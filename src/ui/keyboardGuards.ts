/**
 * Keyboard event guard functions - testable utilities for determining if keyboard events should be handled
 */

import { GAMEPLAY_SHORTCUT_SCOPE_SELECTOR } from "./components/keyboard-shortcut-scope";

const CHARACTER_SHORTCUT_KEYS = new Set(["1", "2", "3", "4", "5", "a", "w", "c", "h", "q"]);

function isCharacterShortcutKey(key: string): boolean {
  return key.length === 1 && CHARACTER_SHORTCUT_KEYS.has(key.toLowerCase());
}

/** Native controls own their activation keys; game choice inputs keep the documented shortcuts. */
function isNativeInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest(
    'a[href], button, input:not(.choice-input), select, textarea, summary, [contenteditable]:not([contenteditable="false"]), [role="button"], [role="menuitem"], [tabindex]:not([tabindex="-1"])'
  ));
}

/**
 * Check if keyboard event should be processed by game handlers
 */
export function shouldHandleKeyboardEvent(e: KeyboardEvent): boolean {
  if (e.defaultPrevented || e.isComposing || (e.target as Element | null)?.closest?.(".snackbar, .notification-dock")) return false;
  if (isCharacterShortcutKey(e.key)) return shouldHandleCharacterShortcutEvent(e);
  return !isNativeInteractiveTarget(e.target);
}

/** A character shortcut is available only from a focused gameplay region, never while typing. */
export function shouldHandleCharacterShortcutEvent(e: KeyboardEvent): boolean {
  if (e.defaultPrevented || e.isComposing || !isCharacterShortcutKey(e.key) || e.ctrlKey || e.altKey || e.metaKey) return false;
  if (!(e.target instanceof Element)) return false;
  if (e.target.closest('input:not(.choice-input), select, textarea, [contenteditable]:not([contenteditable="false"]), [role="textbox"]')) return false;
  return Boolean(e.target.closest(GAMEPLAY_SHORTCUT_SCOPE_SELECTOR));
}

/**
 * Check if a key should trigger keyboard tick sound
 */
export function shouldPlayKeyboardTick(key: string): boolean {
  return /^[1-5]$/.test(key) ||
    ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Enter", " ", "Escape"].includes(key) ||
    ["a", "w", "c", "h", "q"].includes(key.toLowerCase());
}
