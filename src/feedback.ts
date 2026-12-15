import { create } from "zustand";

// What the app tells the person after they act: a short toast (often with an
// Undo or Open) and, before a destructive step, an in-app confirm. Both are
// drawn by <FeedbackLayer />, so every screen asks and answers the same way,
// in the browser build and in the desktop webview alike.

export interface ToastAction {
  label: string;
  run: () => void;
}

export interface Toast {
  id: number;
  text: string;
  action?: ToastAction;
}

export interface ConfirmRequest {
  title: string;
  body?: string;
  /** The button that goes ahead, e.g. "Delete issue". */
  confirmLabel: string;
  /** Draws the button in the danger colour. */
  danger?: boolean;
}

interface FeedbackState {
  toasts: Toast[];
  confirm: (ConfirmRequest & { resolve: (ok: boolean) => void }) | null;
}

export const useFeedback = create<FeedbackState>(() => ({ toasts: [], confirm: null }));

/** How long a toast stays when nothing is done with it. */
const TOAST_MS = 6000;
let toastSeq = 0;

/** Shows a toast; it goes on its own after a few seconds. */
export function showToast(text: string, action?: ToastAction): void {
  toastSeq += 1;
  const id = toastSeq;
  // Newest last; only the three most recent stay on screen.
  useFeedback.setState((s) => ({ toasts: [...s.toasts, { id, text, action }].slice(-3) }));
  setTimeout(() => dismissToast(id), TOAST_MS);
}

export function dismissToast(id: number): void {
  useFeedback.setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
}

/** Asks before a destructive step. Resolves true to go ahead, false to stop.
 *  A second ask while one is open answers the first with false. */
export function askConfirm(request: ConfirmRequest): Promise<boolean> {
  return new Promise((resolve) => {
    useFeedback.getState().confirm?.resolve(false);
    useFeedback.setState({ confirm: { ...request, resolve } });
  });
}

/** Answers the open confirm, if any. */
export function answerConfirm(ok: boolean): void {
  const open = useFeedback.getState().confirm;
  if (!open) return;
  useFeedback.setState({ confirm: null });
  open.resolve(ok);
}
