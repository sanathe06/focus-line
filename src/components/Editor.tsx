import { EditorView } from '@codemirror/view';
import { useLayoutEffect, useRef } from 'react';
import type { Zen } from '../useZen';

/** The page: one CodeMirror editor holding the file's Markdown. */
export function Editor({ zen }: { zen: Zen }) {
  const host = useRef<HTMLDivElement>(null);
  const { attach } = zen;

  useLayoutEffect(() => {
    const view = new EditorView({ parent: host.current! });
    attach(view);
    return () => {
      attach(null);
      view.destroy();
    };
  }, [attach]);

  return <div ref={host} className="scroller zthin" />;
}
