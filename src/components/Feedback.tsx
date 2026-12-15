import { useEffect, useRef } from "react";
import { answerConfirm, dismissToast, useFeedback } from "../feedback";
import "../styles/feedback.css";

/** Toasts and the confirm dialog, drawn once above everything. */
export function FeedbackLayer() {
  const toasts = useFeedback((s) => s.toasts);
  const confirm = useFeedback((s) => s.confirm);
  const goRef = useRef<HTMLButtonElement | null>(null);

  // While the confirm is up it owns the keyboard: Escape stops, Enter presses
  // the focused button (the go-ahead button has focus to start with), Tab moves
  // between the two, and nothing reaches the app's shortcuts underneath.
  // Listening in the capture phase runs before the app's own key handler.
  useEffect(() => {
    if (!confirm) return;
    goRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Tab") return;
      if (e.key === "Escape") {
        e.preventDefault();
        answerConfirm(false);
      }
      e.stopPropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [confirm]);

  return (
    <>
      {confirm ? (
        <div className="confirm-scrim" onMouseDown={() => answerConfirm(false)}>
          <div
            className="confirm-panel"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-title"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <h2 id="confirm-title">{confirm.title}</h2>
            {confirm.body ? <p>{confirm.body}</p> : null}
            <div className="confirm-actions">
              <button className="btn-ghost" onClick={() => answerConfirm(false)}>
                Cancel
              </button>
              <button
                ref={goRef}
                className={confirm.danger ? "btn-primary is-danger" : "btn-primary"}
                onClick={() => answerConfirm(true)}
              >
                {confirm.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {toasts.length > 0 ? (
        <div className="toasts" role="status" aria-live="polite">
          {toasts.map((t) => (
            <div className="toast" key={t.id}>
              <span className="toast-text">{t.text}</span>
              {t.action ? (
                <button
                  className="toast-action"
                  onClick={() => {
                    dismissToast(t.id);
                    t.action?.run();
                  }}
                >
                  {t.action.label}
                </button>
              ) : null}
              <button className="toast-close" title="Dismiss" onClick={() => dismissToast(t.id)}>
                ×
              </button>
            </div>
          ))}
        </div>
      ) : null}
    </>
  );
}
