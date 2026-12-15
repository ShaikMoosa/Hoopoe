// Pieces of the Markdown reader that need no React, so they can be tested.

/** A Markdown link at the very start of `text`: its label, its URL and how
 *  many characters it spans; null when `text` does not start with one.
 *
 *  The URL may hold balanced parentheses, as CommonMark allows, so
 *  `[x](https://en.wikipedia.org/wiki/Hoopoe_(bird))` keeps its last `)`.
 *  A URL cannot hold whitespace. */
export function linkAt(text: string): { label: string; url: string; length: number } | null {
  const head = /^\[([^\]]*)\]\(/.exec(text);
  if (!head) return null;
  const start = head[0].length;
  let depth = 0;
  for (let j = start; j < text.length; j += 1) {
    const c = text[j];
    if (/\s/.test(c)) return null;
    if (c === "(") {
      depth += 1;
    } else if (c === ")") {
      if (depth === 0) {
        const url = text.slice(start, j);
        return url ? { label: head[1], url, length: j + 1 } : null;
      }
      depth -= 1;
    }
  }
  return null;
}
