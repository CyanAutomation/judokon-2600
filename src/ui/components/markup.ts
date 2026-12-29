import { escapeHtml } from "../utils/escapeHtml";

export interface MetricItem {
  label: string;
  value: string;
}

/** Compose a labelled native fieldset for related controls. */
export function setupFieldsetComponent(legend: string, content: string): string {
  return `<fieldset class="setup-group setup-stage"><legend>${escapeHtml(legend)}</legend>${content}</fieldset>`;
}

export type ModalDialogComponentOptions = {
  id: string;
  labelledBy: string;
  className: string;
  content: string;
};

/** Compose a native modal dialog; the caller opens it with showModal(). */
export function modalDialogComponent({ id, labelledBy, className, content }: ModalDialogComponentOptions): string {
  return `<dialog id="${escapeHtml(id)}" class="${escapeHtml(className)}" aria-labelledby="${escapeHtml(labelledBy)}">${content}</dialog>`;
}

/** Reusable semantic metric primitive shared by profile and match reward surfaces. */
export function metricGridComponent(metrics: readonly MetricItem[], className = "metric-grid"): string {
  return `<dl class="${escapeHtml(className)}">${metrics.map(({ label, value }) => `<div class="metric"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join("")}</dl>`;
}
