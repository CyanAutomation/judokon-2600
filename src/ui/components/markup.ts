import { escapeHtml } from "../utils/escapeHtml";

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
