import type { Toast, ToastHostProps } from "../../api/types";

const TONE: Record<Toast["kind"], { row: string; dot: string }> = {
  info: { row: "", dot: "dot-run" },
  success: { row: "toast-ok", dot: "dot-ok" },
  warn: { row: "toast-warn", dot: "dot-warn" },
  error: { row: "toast-err", dot: "dot-err" }
};

export function ToastHost({ toasts, onDismiss }: ToastHostProps) {
  if (toasts.length === 0) return null;

  return (
    <div className="toast-host" aria-live="polite" aria-relevant="additions">
      {toasts.map((toast) => {
        const tone = TONE[toast.kind];
        return (
          <div key={toast.id} className={`toast ${tone.row}`}>
            <span className={`dot ${tone.dot}`} aria-hidden="true" />
            <span className="grow">{toast.text}</span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onDismiss(toast.id)}
              aria-label={`Bildirimi kapat: ${toast.text}`}
            >
              Kapat
            </button>
          </div>
        );
      })}
    </div>
  );
}
