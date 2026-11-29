/**
 * Input/Choice Components
 * 
 * Radio choice cards and button choice options for setup and stat selection.
 */

import { escapeHtml } from "./utils/escapeHtml";
import { shortcutHint } from "./buttons";

export type RadioChoice = {
  id: string;
  name: string;
  label: string;
  compactLabel?: string;
  description: string;
  shortcut: string;
  checked: boolean;
  active?: boolean;
  disabled?: boolean;
  data?: Record<string, string>;
};

export type ButtonChoiceConfig = {
  label: string;
  shortcut: string;
  value: string;
  data: string;
  disabled?: boolean;
  selected?: boolean;
  strongest?: boolean;
};

const attributes = (values: Record<string, string> = {}): string =>
  Object.entries(values)
    .map(([name, value]) => ` ${escapeHtml(name)}="${escapeHtml(value)}"`)
    .join("");

export function buttonChoice(config: ButtonChoiceConfig): string {
  const { label, shortcut, value, data, disabled = false, selected = false, strongest = false } = config;
  return `<button type="button" class="control control--choice action-button touch-target option-card ${selected ? "is-selected" : ""} ${strongest ? "is-strongest" : ""}" ${data} ${disabled ? "disabled" : ""} aria-pressed="${selected}"><span class="choice-primary"><span class="choice-label">${escapeHtml(label)}</span><strong class="choice-value">${escapeHtml(value)}</strong></span><span class="choice-meta">${strongest ? '<em class="choice-marker">Your best</em>' : ""}${shortcutHint(shortcut)}</span></button>`;
}

export function utilityButton(id: string, label: string, pressed?: boolean): string {
  return `<button type="button" class="control control--utility utility-button touch-target" id="${escapeHtml(id)}"${pressed === undefined ? "" : ` aria-pressed="${pressed}"`}><span>${escapeHtml(label)}</span></button>`;
}

/**
 * Format choice label with optional compact variant
 */
function formatChoiceLabel(compactLabel?: string, label?: string): string {
  return compactLabel && label
    ? `<span class="choice-label-full">${escapeHtml(label)}</span><span class="choice-label-compact" aria-hidden="true">${escapeHtml(compactLabel)}</span>`
    : label
      ? escapeHtml(label)
      : "";
}

/** A visual card backed by a native radio input for one-of-many setup choices. */
export function radioChoice({
  id,
  name,
  label,
  compactLabel,
  description,
  shortcut,
  checked,
  active = false,
  disabled = false,
  data,
}: RadioChoice): string {
  const choiceLabel = formatChoiceLabel(compactLabel, label);
  return `<label class="control control--choice choice-card ${checked ? "is-selected" : ""} ${active ? "is-active" : ""}" for="${escapeHtml(id)}"><span class="menu-caret" aria-hidden="true">${active ? ">" : "&nbsp;"}</span><input class="choice-input" id="${escapeHtml(id)}" name="${escapeHtml(name)}" type="radio"${attributes(data)} ${checked ? "checked" : ""} ${disabled ? "disabled" : ""}/><span class="choice-label">${choiceLabel}</span><small>${escapeHtml(description)}</small>${shortcutHint(shortcut)}</label>`;
}
