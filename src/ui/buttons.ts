/**
 * Button Components
 * 
 * Primary action button, quiet secondary button, and shortcut hint badge components.
 */

import { escapeHtml } from "./utils/escapeHtml";

export type ActionGroupOptions = {
  label?: string;
  className?: string;
};

export type ActionButtonVariant = "primary" | "quiet";
export type ActionButtonOptions = {
  type?: "button" | "submit" | "reset";
  value?: string;
  describedBy?: string;
};

/** Shared action button primitive with a consistent accessible shortcut hint. */
export function actionButton(
  id: string,
  label: string,
  variant: ActionButtonVariant = "quiet",
  disabled = false,
  shortcut?: string,
  options: ActionButtonOptions = {}
): string {
  const classes = `control control--${variant} action-button touch-target${variant === "primary" ? " primary-action" : " quiet"}`;
  const hint = shortcut ? shortcutHint(shortcut) : "";
  const value = options.value === undefined ? "" : ` value="${escapeHtml(options.value)}"`;
  const description = options.describedBy ? ` aria-describedby="${escapeHtml(options.describedBy)}"` : "";
  return `<button type="${options.type ?? "button"}"${value}${description} class="${classes}" id="${escapeHtml(id)}" ${disabled ? "disabled" : ""}><span>${escapeHtml(label)}</span>${hint}</button>`;
}

/** Shared wrapper for related actions. */
export function actionGroup(content: string, options: ActionGroupOptions = {}): string {
  const classes = [
    "action-group",
    ...(options.className ? [options.className] : []),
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

export function primaryButton(id: string, label: string, shortcut: string, disabled = false, options?: ActionButtonOptions): string {
  return actionButton(id, label, "primary", disabled, shortcut, options);
}

export function quietButton(id: string, label: string, shortcut?: string, options?: ActionButtonOptions): string {
  return actionButton(id, label, "quiet", false, shortcut, options);
}
