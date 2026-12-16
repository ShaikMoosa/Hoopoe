import { useEffect, useRef, useState } from "react";
import type { JSX } from "react";
import { useApp } from "../store";
import type { Document } from "../backend/types";
import { Markdown } from "./Markdown";

const day = (d: number) =>
  new Date(d * 86400000).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** A document's comments and its earlier versions. `quote` is the passage a
 *  new comment was started on; `ask` changes each time one is. */
export function DocNotes({
  doc,
  quote,
  ask,
  onRestored,
}: {
  doc: Document;
  quote: string;
  ask: number;
  onRestored: (body: string) => void;
}): JSX.Element {
  const run = useApp((s) => s.run);
  const [text, setText] = useState("");
  const [about, setAbout] = useState("");
  const [showResolved, setShowResolved] = useState(false);
  const [history, setHistory] = useState(false);
  const [preview, setPreview] = useState<number | null>(null);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ask === 0) return;
    setAbout(quote);
    field.current?.focus();
  }, [ask, quote]);

  const comments = (doc.comments ?? []).map((c, index) => ({ ...c, index }));
  const shown = comments.filter((c) => showResolved || !c.resolved);
  const resolved = comments.length - comments.filter((c) => !c.resolved).length;
  const versions = (doc.versions ?? []).map((v, index) => ({ ...v, index })).reverse();
  const send = () => {
    if (!text.trim()) return;
    void run({ type: "AddDocumentComment", id: doc.id, body: text, quote: about });
    setText("");
    setAbout("");
  };

  return (
    <section className="doc-notes">
      <div className="doc-links-head">
        <span>Comments</span>
        {resolved > 0 ? (
          <button className="btn-ghost" onClick={() => setShowResolved((v) => !v)}>
            {showResolved ? "Hide" : "Show"} {resolved} resolved
          </button>
        ) : null}
      </div>
      {shown.map((c) => (
        <div className={c.resolved ? "doc-comment resolved" : "doc-comment"} key={c.index}>
          {c.quote ? <blockquote>{c.quote}</blockquote> : null}
          <p>
            <strong>{c.author}</strong> <span className="doc-dot">{day(c.day)}</span>
          </p>
          <p>{c.body}</p>
          <button
            className="btn-ghost"
            onClick={() =>
              void run({ type: "ResolveDocumentComment", id: doc.id, index: c.index, resolved: !c.resolved })
            }
          >
            {c.resolved ? "Reopen" : "Resolve"}
          </button>
        </div>
      ))}
      {about ? (
        <p className="doc-about">
          On “{about}”{" "}
          <button className="btn-ghost" onClick={() => setAbout("")}>
            Whole page instead
          </button>
        </p>
      ) : null}
      <div className="doc-comment-form">
        <input
          ref={field}
          aria-label="Add a comment"
          placeholder="Add a comment..."
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              send();
            }
          }}
        />
        <button className="btn-ghost" disabled={!text.trim()} onClick={send}>
          Comment
        </button>
      </div>

      {versions.length > 0 ? (
        <>
          <button className="btn-ghost" aria-expanded={history} onClick={() => setHistory((v) => !v)}>
            {history ? "Hide" : "Show"} {versions.length} earlier{" "}
            {versions.length === 1 ? "version" : "versions"}
          </button>
          {history
            ? versions.map((v) => (
                <div className="doc-version" key={v.index}>
                  <button className="btn-ghost" onClick={() => setPreview(preview === v.index ? null : v.index)}>
                    {v.author}, replaced {day(v.day)}
                  </button>
                  <button
                    className="btn-ghost"
                    onClick={() => {
                      void run({ type: "RestoreDocumentVersion", id: doc.id, index: v.index });
                      setPreview(null);
                      onRestored(v.body);
                    }}
                  >
                    Restore
                  </button>
                  {preview === v.index ? <Markdown text={v.body} /> : null}
                </div>
              ))
            : null}
        </>
      ) : null}
    </section>
  );
}
