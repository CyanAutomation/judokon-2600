import { escapeHtml as esc } from "../utils/escapeHtml";

type SummaryItem = { label: string; value: string; step: string };

/** Group selected values into a compact, labelled set of edit controls. */
export function editableSummary(label: string, items: readonly SummaryItem[]): string {
  return `<div class="setup-context setup-summary" role="group" aria-label="${esc(label)}">${items.map(item =>
    `<button type="button" class="control control--quiet quiet setup-change touch-target" aria-label="Change ${esc(item.label.toLowerCase())}" data-setup-step="${esc(item.step)}"><span class="visually-hidden">${esc(item.label)}: </span><strong>${esc(item.value)}</strong> <span aria-hidden="true">✎</span></button>`
  ).join(" ")}</div>`;
}
