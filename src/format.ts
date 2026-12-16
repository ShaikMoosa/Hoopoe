// Markdown editing for the document editor: what a key or the "/" menu does to
// the text. Plain functions, so they can be tested without a window.

export interface Edit {
  text: string;
  start: number;
  end: number;
}

export const BLOCKS = [
  { id: "h1", label: "Heading 1", prefix: "# " },
  { id: "h2", label: "Heading 2", prefix: "## " },
  { id: "h3", label: "Heading 3", prefix: "### " },
  { id: "bullet", label: "Bulleted list", prefix: "- " },
  { id: "number", label: "Numbered list", prefix: "1. " },
  { id: "check", label: "Checklist", prefix: "- [ ] " },
  { id: "quote", label: "Quote", prefix: "> " },
  { id: "code", label: "Code block", prefix: "```\n" },
  { id: "divider", label: "Divider", prefix: "---\n" },
] as const;

export type BlockId = (typeof BLOCKS)[number]["id"];

/** Wraps the selection in a mark such as `**`, or takes the mark off again. */
export function wrap(text: string, start: number, end: number, mark: string): Edit {
  const n = mark.length;
  if (text.slice(start - n, start) === mark && text.slice(end, end + n) === mark) {
    return {
      text: text.slice(0, start - n) + text.slice(start, end) + text.slice(end + n),
      start: start - n,
      end: end - n,
    };
  }
  return {
    text: text.slice(0, start) + mark + text.slice(start, end) + mark + text.slice(end),
    start: start + n,
    end: end + n,
  };
}

/** A link around the selection, with the address selected to type over. */
export function link(text: string, start: number, end: number): Edit {
  const label = text.slice(start, end) || "link";
  const head = `${text.slice(0, start)}[${label}](`;
  return { text: `${head}url)${text.slice(end)}`, start: head.length, end: head.length + 3 };
}

/** The "/word" being typed just before the caret, at the start of a line or
 *  after a space. */
export function slashQuery(text: string, caret: number): { from: number; query: string } | null {
  const match = /(^|\s)\/([a-z0-9 ]{0,16})$/i.exec(text.slice(0, caret));
  if (!match) return null;
  return { from: caret - match[2].length - 1, query: match[2].toLowerCase() };
}

/** Replaces the "/word" with a block: the line it is on takes the block's
 *  prefix. A code block or divider starts on a line of its own. */
export function insertBlock(text: string, from: number, caret: number, id: BlockId): Edit {
  const block = BLOCKS.find((b) => b.id === id)!;
  const rest = text.slice(0, from) + text.slice(caret);
  const lineStart = rest.lastIndexOf("\n", from - 1) + 1;
  if (id === "code" || id === "divider") {
    const lead = from > lineStart ? "\n" : "";
    const tail = id === "code" ? "\n```" : "";
    const at = from + lead.length + block.prefix.length;
    return { text: rest.slice(0, from) + lead + block.prefix + tail + rest.slice(from), start: at, end: at };
  }
  const at = from + block.prefix.length;
  return { text: rest.slice(0, lineStart) + block.prefix + rest.slice(lineStart), start: at, end: at };
}
