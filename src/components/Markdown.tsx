import type { ReactNode } from "react";
import { linkAt } from "../markdown";
import "../styles/markdown.css";

/** Only these schemes become links; anything else renders as plain text, so a
 *  description cannot smuggle in a `javascript:` href. */
const SAFE_URL = /^(https?:|mailto:)/i;

function inlineNodes(text: string, next: () => number): ReactNode[] {
  const nodes: ReactNode[] = [];
  let buffer = "";
  const flush = () => {
    if (buffer) {
      nodes.push(buffer);
      buffer = "";
    }
  };
  let i = 0;
  while (i < text.length) {
    const rest = text.slice(i);
    if (rest[0] === "`") {
      const end = rest.indexOf("`", 1);
      if (end > 0) {
        flush();
        nodes.push(<code key={next()}>{rest.slice(1, end)}</code>);
        i += end + 1;
        continue;
      }
    }
    const pair = rest.startsWith("**")
      ? "**"
      : rest.startsWith("__")
        ? "__"
        : rest.startsWith("~~")
          ? "~~"
          : null;
    if (pair) {
      const end = rest.indexOf(pair, 2);
      if (end > 2) {
        flush();
        const inner = inlineNodes(rest.slice(2, end), next);
        nodes.push(
          pair === "~~" ? <del key={next()}>{inner}</del> : <strong key={next()}>{inner}</strong>,
        );
        i += end + 2;
        continue;
      }
    }
    if (rest[0] === "*" || rest[0] === "_") {
      const end = rest.indexOf(rest[0], 1);
      if (end > 1) {
        flush();
        nodes.push(<em key={next()}>{inlineNodes(rest.slice(1, end), next)}</em>);
        i += end + 1;
        continue;
      }
    }
    if (rest[0] === "[") {
      const link = linkAt(rest);
      if (link) {
        flush();
        const label = inlineNodes(link.label, next);
        nodes.push(
          SAFE_URL.test(link.url) ? (
            <a key={next()} href={link.url} target="_blank" rel="noreferrer">
              {label}
            </a>
          ) : (
            label
          ),
        );
        i += link.length;
        continue;
      }
    }
    buffer += rest[0];
    i += 1;
  }
  flush();
  return nodes;
}

/** Renders the Markdown Hoopoe stores for descriptions and comments as React
 *  elements: headings, lists, task items, fenced code, quotes, rules, links and
 *  inline emphasis. Everything else is text, so stored HTML cannot run. */
export function Markdown({ text, className }: { text: string; className?: string }) {
  let key = 0;
  const next = () => key++;
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i += 1;
      continue;
    }
    if (/^\s*```/.test(line)) {
      const code: string[] = [];
      i += 1;
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
        code.push(lines[i]);
        i += 1;
      }
      i += 1;
      blocks.push(
        <pre key={next()}>
          <code>{code.join("\n")}</code>
        </pre>,
      );
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      const content = inlineNodes(heading[2], next);
      const level = heading[1].length;
      blocks.push(
        level === 1 ? (
          <h1 key={next()}>{content}</h1>
        ) : level === 2 ? (
          <h2 key={next()}>{content}</h2>
        ) : level === 3 ? (
          <h3 key={next()}>{content}</h3>
        ) : (
          <h4 key={next()}>{content}</h4>
        ),
      );
      i += 1;
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      blocks.push(<hr key={next()} />);
      i += 1;
      continue;
    }
    if (/^\s*>\s?/.test(line)) {
      const quote: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quote.push(lines[i].replace(/^\s*>\s?/, ""));
        i += 1;
      }
      blocks.push(
        <blockquote key={next()}>
          <Markdown text={quote.join("\n")} />
        </blockquote>,
      );
      continue;
    }
    const unordered = /^\s*[-*+]\s+/.test(line);
    const ordered = /^\s*\d+[.)]\s+/.test(line);
    if (unordered || ordered) {
      const item = unordered ? /^\s*[-*+]\s+(.*)$/ : /^\s*\d+[.)]\s+(.*)$/;
      const items: string[] = [];
      while (i < lines.length && item.test(lines[i])) {
        items.push(item.exec(lines[i])![1]);
        i += 1;
      }
      const rows = items.map((text) => {
        const task = /^\[( |x|X)\]\s+(.*)$/.exec(text);
        if (task) {
          const checked = task[1].toLowerCase() === "x";
          return (
            <li key={next()} className={checked ? "task done" : "task"}>
              <span className="task-box">{checked ? "☑" : "☐"}</span>
              {inlineNodes(task[2], next)}
            </li>
          );
        }
        return <li key={next()}>{inlineNodes(text, next)}</li>;
      });
      blocks.push(unordered ? <ul key={next()}>{rows}</ul> : <ol key={next()}>{rows}</ol>);
      continue;
    }
    const paragraph = [line];
    i += 1;
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^\s*(#{1,6}\s|```|>|[-*+]\s|\d+[.)]\s)/.test(lines[i])
    ) {
      paragraph.push(lines[i]);
      i += 1;
    }
    blocks.push(<p key={next()}>{inlineNodes(paragraph.join(" "), next)}</p>);
  }
  return <div className={className ? `markdown ${className}` : "markdown"}>{blocks}</div>;
}
