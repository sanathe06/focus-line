mod files;

#[tauri::command]
fn list_tree(root: String) -> Result<Vec<files::Node>, String> {
    files::list(&root)
}

#[tauri::command]
fn read_doc(root: String, path: String) -> Result<String, String> {
    files::read(&root, &path)
}

#[tauri::command]
fn write_doc(root: String, path: String, text: String, expected: Option<String>) -> Result<String, String> {
    files::write(&root, &path, &text, expected.as_deref())
}

#[tauri::command]
fn create_doc(root: String, beside: Option<String>, name: String, text: String) -> Result<String, String> {
    files::create(&root, beside.as_deref(), &name, &text)
}

#[tauri::command]
fn rename_doc(root: String, path: String, name: String) -> Result<String, String> {
    files::rename(&root, &path, &name)
}

#[tauri::command]
fn export_doc(path: String, text: String) -> Result<(), String> {
    files::export(&path, &text)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            list_tree, read_doc, write_doc, create_doc, rename_doc, export_doc
        ])
        .run(tauri::generate_context!())
        .expect("error while running Zen writer");
}
