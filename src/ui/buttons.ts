/**
 * Button Components
 * 
 * Primary action button, quiet secondary button, and shortcut hint badge components.
 */

import { escapeHtml } from "./utils/escapeHtml";

export type ActionGroupOptions = {
  label?: string;
  className?: string;
  mobileSticky?: boolean;
};

export type ActionButtonVariant = "primary" | "quiet";

/** Shared action button primitive with a consistent accessible shortcut hint. */
export function actionButton(
  id: string,
  label: string,
  variant: ActionButtonVariant = "quiet",
  disabled = false,
  shortcut?: string
): string {
  const classes = `control control--${variant} action-button touch-target${variant === "primary" ? " primary-action" : " quiet"}`;
  const hint = shortcut ? shortcutHint(shortcut) : "";
  return `<button type="button" class="${classes}" id="${escapeHtml(id)}" ${disabled ? "disabled" : ""}><span>${escapeHtml(label)}</span>${hint}</button>`;
}

/** Shared wrapper for related actions, with an optional sticky mobile layout. */
export function actionGroup(content: string, options: ActionGroupOptions = {}): string {
  const classes = [
    "action-group",
    ...(options.className ? [options.className] : []),
    ...(options.mobileSticky ? ["action-group--mobile-sticky"] : []),
  ]
    .map(escapeHtml)
    .join(" ");
  const label = options.label ? ` role="group" aria-label="${escapeHtml(options.label)}"` : "";
  return `<div class="${classes}"${label}>${content}</div>`;
}

export function shortcutHint(keys: string): string {
  const safeKeys = escapeHtml(keys);
  return `<span class="badge shortcut-hint" aria-hidden="true"><kbd>${safeKeys}</kbd></span><span class="visually-hidden">Shortcut: ${safeKeys}</span>`;
}

export function primaryButton(id: string, label: string, shortcut: string, disabled = false): string {
  return actionButton(id, label, "primary", disabled, shortcut);
}

export function quietButton(id: string, label: string, shortcut?: string): string {
  return actionButton(id, label, "quiet", false, shortcut);
}
