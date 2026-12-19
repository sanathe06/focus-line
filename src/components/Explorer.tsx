import type { FileNode } from '../lib/workspace';
import { ChevronIcon, FolderIcon, PlusIcon } from './icons';

interface Props {
  folder: string;
  nodes: FileNode[];
  open: Record<string, boolean>;
  current: string | null;
  note: boolean;
  onOpenFolder(): void;
  onNew(): void;
  onToggle(id: string): void;
  onPick(id: string): void;
}

export function Explorer(p: Props) {
  const byId = new Map(p.nodes.map((n) => [n.id, n]));
  const visible = p.nodes.filter((n) => {
    for (let id = n.parent; id; id = byId.get(id)?.parent ?? null) {
      if (!p.open[id]) return false;
    }
    return true;
  });

  return (
    <aside className="explorer" aria-label="Files">
      <div className="explorer-head">
        <button type="button" className="zb zrow folder" title="Open folder" onClick={p.onOpenFolder}>
          <FolderIcon />
          <span className="ellipsis">{p.folder}</span>
        </button>
        <button type="button" className="zb zrow icon" aria-label="New file" onClick={p.onNew}>
          <PlusIcon />
        </button>
      </div>
      {p.note && <p className="folder-note">The desktop app opens the system folder dialog here.</p>}
      <div className="tree zthin">
        {visible.map((n) =>
          n.dir ? (
            <button
              key={n.id}
              type="button"
              className="zb zrow node is-dir"
              aria-expanded={!!p.open[n.id]}
              style={{ paddingLeft: 8 + n.depth * 18 }}
              onClick={() => p.onToggle(n.id)}
            >
              <ChevronIcon open={!!p.open[n.id]} />
              <span className="ellipsis">{n.name}</span>
            </button>
          ) : (
            <button
              key={n.id}
              type="button"
              className="zb zrow node"
              aria-current={n.id === p.current ? 'page' : undefined}
              style={{ paddingLeft: 26 + n.depth * 18 }}
              onClick={() => p.onPick(n.id)}
            >
              <span className="ellipsis">{n.name}</span>
            </button>
          ),
        )}
      </div>
    </aside>
  );
}
