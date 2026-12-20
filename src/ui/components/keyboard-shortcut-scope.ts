import { escapeHtml } from "../utils/escapeHtml";

export type KeyboardShortcutScope = "gameplay";

export const GAMEPLAY_SHORTCUT_SCOPE_SELECTOR = '[data-keyboard-shortcut-scope="gameplay"]';

/** Mark a semantic UI region where the matching single-character shortcuts are available. */
export function keyboardShortcutScope(scope: KeyboardShortcutScope): string {
  return `data-keyboard-shortcut-scope="${escapeHtml(scope)}"`;
}
