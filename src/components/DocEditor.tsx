import { useLayoutEffect, useRef, useState } from "react";
import type { JSX } from "react";
import { BLOCKS, insertBlock, link, slashQuery, wrap } from "../format";
import type { BlockId, Edit } from "../format";

const MARKS: [string, string, string, string][] = [
  ["b", "B", "**", "Bold (Ctrl B)"],
  ["i", "I", "_", "Italic (Ctrl I)"],
  ["e", "<>", "`", "Code (Ctrl E)"],
];

/** The document body while it is edited: Markdown with a toolbar, the usual
 *  keys and a "/" menu for blocks. */
export function DocEditor({
  value,
  onChange,
  onDone,
  onCancel,
  onComment,
}: {
  value: string;
  onChange: (next: string) => void;
  onDone: () => void;
  onCancel: () => void;
  /** Starts a comment on the selected passage. */
  onComment: (quote: string) => void;
}): JSX.Element {
  const area = useRef<HTMLTextAreaElement>(null);
  const [slash, setSlash] = useState<{ from: number; query: string } | null>(null);
  const [cursor, setCursor] = useState(0);
  const select = useRef<Edit | null>(null);
  const blocks = slash ? BLOCKS.filter((b) => b.label.toLowerCase().includes(slash.query)) : [];

  // A formatting step leaves the selection where the next one expects it.
  useLayoutEffect(() => {
    const next = select.current;
    const node = area.current;
    if (!next || !node) return;
    select.current = null;
    node.focus();
    node.setSelectionRange(next.start, next.end);
  }, [value]);

  const apply = (next: Edit) => {
    select.current = next;
    onChange(next.text);
  };
  const selection = () => {
    const node = area.current!;
    return [node.selectionStart, node.selectionEnd] as const;
  };
  const pick = (id: BlockId) => {
    if (!slash) return;
    apply(insertBlock(value, slash.from, selection()[0], id));
    setSlash(null);
  };

  return (
    <div className="doc-editor">
      {/* Keeps the textarea focused while a button is pressed. */}
      <div className="doc-toolbar" role="toolbar" aria-label="Formatting" onMouseDown={(e) => e.preventDefault()}>
        {MARKS.map(([, text, mark, title]) => (
          <button key={mark} title={title} onClick={() => apply(wrap(value, ...selection(), mark))}>
            {text}
          </button>
        ))}
        <button title="Link (Ctrl K)" onClick={() => apply(link(value, ...selection()))}>
          Link
        </button>
        <button
          title="Comment on the selection"
          onClick={() => {
            const [start, end] = selection();
            onComment(value.slice(start, end));
          }}
        >
          Comment
        </button>
        <span className="doc-toolbar-hint">Type / for blocks</span>
      </div>
      <textarea
        ref={area}
        className="doc-body"
        aria-label="Document body"
        placeholder="Start writing..."
        autoFocus
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setSlash(slashQuery(e.target.value, e.target.selectionStart));
          setCursor(0);
        }}
        onBlur={() => {
          setSlash(null);
          onDone();
        }}
        onKeyDown={(e) => {
          if (slash && blocks.length > 0) {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              setCursor((c) => (c + (e.key === "ArrowDown" ? 1 : -1) + blocks.length) % blocks.length);
              return;
            }
            if (e.key === "Enter" || e.key === "Tab") {
              e.preventDefault();
              pick(blocks[Math.min(cursor, blocks.length - 1)].id);
              return;
            }
          }
          if (e.ctrlKey || e.metaKey) {
            const key = e.key.toLowerCase();
            const mark = MARKS.find(([k]) => k === key);
            if (mark || key === "k") {
              e.preventDefault();
              e.stopPropagation();
              apply(mark ? wrap(value, ...selection(), mark[2]) : link(value, ...selection()));
              return;
            }
          }
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            (e.target as HTMLTextAreaElement).blur();
          }
          if (e.key === "Escape") {
            e.preventDefault();
            if (slash) setSlash(null);
            else onCancel();
          }
        }}
      />
      {slash && blocks.length > 0 ? (
        <div className="doc-slash" role="listbox" aria-label="Insert a block" onMouseDown={(e) => e.preventDefault()}>
          {blocks.map((b, i) => (
            <button
              key={b.id}
              role="option"
              aria-selected={i === cursor}
              className={i === cursor ? "on" : ""}
              onClick={() => pick(b.id)}
            >
              {b.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
