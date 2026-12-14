/** Moves focus through a menu's items with the arrow keys, so the row under
 *  the keyboard cursor looks like the row under the pointer. */
export function arrowMenuKeys(e: KeyboardEvent, menu: Element | null): boolean {
  if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return false;
  if (!menu) return false;
  // A field being typed into keeps its own arrow keys.
  if (document.activeElement instanceof HTMLInputElement) return false;
  const items = [
    ...menu.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled)"),
  ];
  if (items.length === 0) return false;
  const at = items.indexOf(document.activeElement as HTMLElement);
  const step = e.key === "ArrowDown" ? 1 : -1;
  const next =
    at < 0 ? (step > 0 ? 0 : items.length - 1) : (at + step + items.length) % items.length;
  items[next].focus();
  e.preventDefault();
  e.stopPropagation();
  return true;
}
