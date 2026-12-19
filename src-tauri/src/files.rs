//! Markdown files under the folder the writer opened.

use serde::Serialize;
use std::fs;
use std::io::Write;
use std::path::{Component, Path, PathBuf};

const EXTENSIONS: [&str; 3] = ["md", "markdown", "txt"];
const MAX_DEPTH: usize = 8;
const BOM: &str = "\u{feff}";

#[derive(Serialize, Debug, PartialEq)]
pub struct Node {
    /// Path relative to the root, with `/` separators.
    pub id: String,
    pub name: String,
    pub dir: bool,
    pub depth: usize,
    pub parent: Option<String>,
}

fn is_markdown(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| EXTENSIONS.iter().any(|x| x.eq_ignore_ascii_case(e)))
}

/// Joins `rel` to `root`, refusing anything that could leave it.
fn resolve(root: &str, rel: &str) -> Result<PathBuf, String> {
    let rel_path = Path::new(rel);
    let plain = rel_path.components().all(|c| matches!(c, Component::Normal(_)));
    if rel.is_empty() || !plain {
        return Err(format!("Not a path inside the folder: {rel}"));
    }
    Ok(Path::new(root).join(rel_path))
}

fn file_name(name: &str) -> Result<String, String> {
    let name = name.trim();
    let bad = name.is_empty()
        || name.starts_with('.')
        || name.ends_with('.')
        || name.chars().any(|c| c.is_control() || "<>:\"/\\|?*".contains(c));
    if bad {
        return Err(format!("Not a valid file name: {name}"));
    }
    Ok(if is_markdown(Path::new(name)) {
        name.to_string()
    } else {
        format!("{name}.md")
    })
}

fn walk(dir: &Path, parent: Option<&str>, depth: usize, out: &mut Vec<Node>) -> std::io::Result<()> {
    let mut entries: Vec<(bool, String, PathBuf)> = fs::read_dir(dir)?
        .filter_map(Result::ok)
        .filter_map(|e| {
            let kind = e.file_type().ok()?;
            let name = e.file_name().to_str()?.to_string();
            // symlinks are skipped so the tree cannot loop or leave the folder
            if kind.is_symlink() || name.starts_with('.') {
                return None;
            }
            Some((kind.is_dir(), name, e.path()))
        })
        .collect();
    entries.sort_by_key(|(is_dir, name, _)| (!is_dir, name.to_lowercase()));

    for (is_dir, name, path) in entries {
        let id = match parent {
            Some(p) => format!("{p}/{name}"),
            None => name.clone(),
        };
        let node = Node {
            id: id.clone(),
            name: name.clone(),
            dir: is_dir,
            depth,
            parent: parent.map(str::to_string),
        };
        if is_dir {
            if depth >= MAX_DEPTH || name == "node_modules" || name == "target" {
                continue;
            }
            let at = out.len();
            out.push(node);
            // an unreadable subfolder is left out rather than failing the list
            let _ = walk(&path, Some(&id), depth + 1, out);
            if out.len() == at + 1 {
                out.pop();
            }
        } else if is_markdown(&path) {
            out.push(node);
        }
    }
    Ok(())
}

pub fn list(root: &str) -> Result<Vec<Node>, String> {
    let mut out = Vec::new();
    walk(Path::new(root), None, 0, &mut out).map_err(|e| e.to_string())?;
    Ok(out)
}

/// Returned when a file no longer holds what the app last read or wrote.
pub const CONFLICT: &str = "conflict: the file changed outside the app";

fn strip_bom(text: &str) -> &str {
    text.strip_prefix(BOM).unwrap_or(text)
}

pub fn read(root: &str, rel: &str) -> Result<String, String> {
    let text = fs::read_to_string(resolve(root, rel)?).map_err(|e| e.to_string())?;
    Ok(strip_bom(&text).to_string())
}

/// Replaces the file through a temporary one, keeping its line endings and BOM.
/// With `expected`, refuses if the file no longer reads as that, so changes
/// made by another program are not overwritten. Returns the file as `read` would.
pub fn write(root: &str, rel: &str, text: &str, expected: Option<&str>) -> Result<String, String> {
    let path = resolve(root, rel)?;
    let old = match fs::read_to_string(&path) {
        Ok(t) => Some(t),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => None,
        Err(e) => return Err(e.to_string()),
    };
    if let Some(expected) = expected {
        if old.as_deref().map(strip_bom) != Some(expected) {
            return Err(CONFLICT.to_string());
        }
    }
    let old = old.unwrap_or_default();
    let mut out = if old.contains("\r\n") {
        text.replace("\r\n", "\n").replace('\n', "\r\n")
    } else {
        text.to_string()
    };
    if old.starts_with(BOM) {
        out.insert_str(0, BOM);
    }
    let mut tmp = path.clone().into_os_string();
    tmp.push(".zen-tmp");
    let tmp = PathBuf::from(tmp);
    let result = fs::File::create(&tmp)
        .and_then(|mut f| {
            f.write_all(out.as_bytes())?;
            f.sync_all()
        })
        .and_then(|_| fs::rename(&tmp, &path));
    if result.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    result.map_err(|e| e.to_string())?;
    Ok(strip_bom(&out).to_string())
}

fn sibling(folder: &str, name: &str) -> String {
    if folder.is_empty() {
        name.to_string()
    } else {
        format!("{folder}/{name}")
    }
}

fn folder_of(rel: &str) -> &str {
    rel.rsplit_once('/').map_or("", |(folder, _)| folder)
}

/// Creates a file in the folder of `beside`, numbering the name if it is taken.
pub fn create(root: &str, beside: Option<&str>, name: &str, text: &str) -> Result<String, String> {
    let name = file_name(name)?;
    let folder = beside.map_or("", folder_of);
    let (stem, ext) = name.rsplit_once('.').unwrap_or((&name, "md"));
    for n in 1..1000 {
        let candidate = if n == 1 { name.clone() } else { format!("{stem}-{n}.{ext}") };
        let rel = sibling(folder, &candidate);
        match fs::OpenOptions::new().write(true).create_new(true).open(resolve(root, &rel)?) {
            Ok(mut f) => {
                f.write_all(text.as_bytes()).map_err(|e| e.to_string())?;
                return Ok(rel);
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e.to_string()),
        }
    }
    Err(format!("Too many files named {name}"))
}

pub fn rename(root: &str, rel: &str, name: &str) -> Result<String, String> {
    let name = file_name(name)?;
    let next = sibling(folder_of(rel), &name);
    let from = resolve(root, rel)?;
    let to = resolve(root, &next)?;
    // a change of letter case names the same file on Windows and macOS
    let case_only = next.to_lowercase() == rel.to_lowercase();
    if to.exists() && !case_only {
        return Err(format!("{name} already exists"));
    }
    fs::rename(from, to).map_err(|e| e.to_string())?;
    Ok(next)
}

/// Writes to a path the user chose in the save dialog.
pub fn export(path: &str, text: &str) -> Result<(), String> {
    if !is_markdown(Path::new(path)) {
        return Err("Export to a .md, .markdown or .txt file".to_string());
    }
    fs::write(path, text).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn folder(tag: &str) -> String {
        let dir = std::env::temp_dir().join(format!("zen-writer-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir.to_str().unwrap().to_string()
    }

    #[test]
    fn lists_markdown_with_folders_first() {
        let root = folder("list");
        for d in ["drafts", "empty", ".git"] {
            fs::create_dir(Path::new(&root).join(d)).unwrap();
        }
        for f in ["b.md", "image.png", "drafts/a.md", ".git/x.md"] {
            fs::write(Path::new(&root).join(f), "").unwrap();
        }
        let ids: Vec<String> = list(&root).unwrap().into_iter().map(|n| n.id).collect();
        assert_eq!(ids, ["drafts", "drafts/a.md", "b.md"]);
    }

    #[test]
    fn refuses_paths_outside_the_folder() {
        let root = folder("escape");
        for rel in ["../x.md", "a/../../x.md", "/x.md", "C:\\x.md", ""] {
            assert!(read(&root, rel).is_err(), "{rel}");
            assert!(write(&root, rel, "x", None).is_err(), "{rel}");
        }
        assert!(create(&root, None, "../x", "").is_err());
    }

    #[test]
    fn write_keeps_line_endings_and_bom() {
        let root = folder("write");
        fs::write(Path::new(&root).join("a.md"), "\u{feff}one\r\ntwo\r\n").unwrap();
        assert_eq!(read(&root, "a.md").unwrap(), "one\r\ntwo\r\n");
        let now = write(&root, "a.md", "one\nthree\n", Some("one\r\ntwo\r\n")).unwrap();
        assert_eq!(now, "one\r\nthree\r\n");
        assert_eq!(fs::read_to_string(Path::new(&root).join("a.md")).unwrap(), "\u{feff}one\r\nthree\r\n");
        assert_eq!(list(&root).unwrap().len(), 1);
    }

    #[test]
    fn write_refuses_outside_changes() {
        let root = folder("conflict");
        let path = Path::new(&root).join("a.md");
        fs::write(&path, "mine").unwrap();
        assert_eq!(write(&root, "a.md", "next", Some("mine")).unwrap(), "next");
        fs::write(&path, "theirs").unwrap();
        assert_eq!(write(&root, "a.md", "again", Some("next")).unwrap_err(), CONFLICT);
        assert_eq!(fs::read_to_string(&path).unwrap(), "theirs");
        fs::remove_file(&path).unwrap();
        assert_eq!(write(&root, "a.md", "again", Some("theirs")).unwrap_err(), CONFLICT);
        assert_eq!(write(&root, "a.md", "again", None).unwrap(), "again");
    }

    #[test]
    fn create_and_rename_never_overwrite() {
        let root = folder("create");
        assert_eq!(create(&root, None, "untitled.md", "a").unwrap(), "untitled.md");
        assert_eq!(create(&root, None, "untitled.md", "b").unwrap(), "untitled-2.md");
        assert!(rename(&root, "untitled-2.md", "untitled.md").is_err());
        assert_eq!(rename(&root, "untitled-2.md", "notes").unwrap(), "notes.md");
        assert_eq!(rename(&root, "notes.md", "Notes.md").unwrap(), "Notes.md");
        assert_eq!(read(&root, "untitled.md").unwrap(), "a");
    }
}
