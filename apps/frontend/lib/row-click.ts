/** The parts of a click event that matter here. A real MouseEvent fits. */
export type RowClickEvent = {
  defaultPrevented: boolean;
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  target: EventTarget | null;
};

/** Anything in a row that already does something when clicked. */
const INTERACTIVE =
  "a, button, input, select, textarea, label, [role='button'], [role='link'], [role='menu'], [role='menuitem'], [role='dialog']";

/**
 * True when a click on a table row (or card) should open that row.
 * It stays out of the way when the click was meant for something else:
 * - a link, button or form control inside the row (they handle their own click);
 * - a modified click (Ctrl, Cmd, Shift, Alt, or a non-left button), for "open in new tab" etc.;
 * - dragging to select text, so copying a shop code does not navigate away.
 */
export function shouldOpenRowOnClick(event: RowClickEvent, selectedText = ""): boolean {
  if (event.defaultPrevented || event.button !== 0) return false;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
  if (selectedText.trim() !== "") return false;

  const target = event.target as { closest?: (selector: string) => unknown } | null;
  if (typeof target?.closest === "function" && target.closest(INTERACTIVE)) return false;

  return true;
}
