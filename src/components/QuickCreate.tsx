import { useEffect, useRef, useState } from "react";
import { useApp } from "../store";
import "../styles/composer.css";

const SWATCHES: [number, number, number][] = [
  [255, 91, 99],
  [248, 154, 67],
  [242, 201, 76],
  [73, 179, 130],
  [49, 182, 201],
  [92, 106, 211],
  [182, 134, 255],
  [232, 82, 152],
  [148, 163, 182],
];

/** "2026-12-13" -> the day number the store keeps. */
function dayNumber(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
}

export function QuickCreate({
  kind,
  team,
  onClose,
}: {
  kind: "label" | "project" | null;
  team: string;
  onClose: () => void;
}) {
  const run = useApp((s) => s.run);
  const store = useApp((s) => s.snap)?.store;
  const inputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [key, setKey] = useState("");
  const [rgb, setRgb] = useState<[number, number, number]>(SWATCHES[5]);
  const [description, setDescription] = useState("");
  const [lead, setLead] = useState("");
  const [start, setStart] = useState("");
  const [target, setTarget] = useState("");

  useEffect(() => {
    if (!kind) return;
    setName("");
    setKey("");
    setRgb(SWATCHES[5]);
    setDescription("");
    setLead("");
    setStart("");
    setTarget("");
    inputRef.current?.focus();
  }, [kind]);

  if (!kind) return null;

  const canSubmit = name.trim().length > 0;

  const submit = () => {
    if (!canSubmit) return;
    if (kind === "label") {
      void run({
        type: "AddLabel",
        name: name.trim(),
        rgb,
        description: "",
        group: null,
      }).then(onClose);
    } else {
      void run({
        type: "CreateProject",
        name: name.trim(),
        key: key.trim(),
        team,
        description,
        lead: lead || null,
        start: start ? dayNumber(start) : null,
        target: target ? dayNumber(target) : null,
      }).then(onClose);
    }
  };

  return (
    <div className="cp-backdrop" onMouseDown={onClose}>
      <div
        className="cp-panel small"
        role="dialog"
        aria-modal="true"
        aria-label={kind === "label" ? "New label" : "New project"}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <input
          ref={inputRef}
          className="cp-title"
          value={name}
          placeholder={kind === "label" ? "Label name" : "Project name"}
          onChange={(e) => {
            setName(e.target.value);
            if (kind === "project") {
              setKey(
                e.target.value
                  .replace(/[^a-zA-Z0-9]/g, "")
                  .slice(0, 3)
                  .toUpperCase(),
              );
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              submit();
            } else if (e.key === "Escape") {
              e.preventDefault();
              onClose();
            }
          }}
        />

        {kind === "label" ? (
          <div className="cp-swatches">
            {SWATCHES.map((s) => (
              <button
                key={s.join(",")}
                className={`cp-swatch${s.join() === rgb.join() ? " on" : ""}`}
                style={{ background: `rgb(${s.join(",")})` }}
                onClick={() => setRgb(s)}
                aria-label={`Colour ${s.join(",")}`}
              />
            ))}
          </div>
        ) : (
          <div className="cp-fields">
            <input
              className="cp-key"
              value={key}
              placeholder="Key"
              onChange={(e) => setKey(e.target.value.toUpperCase())}
            />
            <input
              className="cp-field"
              value={description}
              placeholder="Description"
              onChange={(e) => setDescription(e.target.value)}
            />
            <select className="cp-field" value={lead} onChange={(e) => setLead(e.target.value)}>
              <option value="">No lead</option>
              {(store?.members ?? []).map((m) => (
                <option key={m.name} value={m.name}>
                  {m.name}
                </option>
              ))}
            </select>
            <input
              className="cp-field"
              type="date"
              value={start}
              aria-label="Start date"
              onChange={(e) => setStart(e.target.value)}
            />
            <input
              className="cp-field"
              type="date"
              value={target}
              aria-label="Target date"
              onChange={(e) => setTarget(e.target.value)}
            />
          </div>
        )}

        <div className="cp-footer">
          <button className="cp-create" disabled={!canSubmit} onClick={submit}>
            {kind === "label" ? "Create label" : "Create project"}
          </button>
        </div>
      </div>
    </div>
  );
}
