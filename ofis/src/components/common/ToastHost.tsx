import type { Toast } from "../../api/types";

interface ToastHostProps {
  toasts: Toast[];
  onDismiss: (id: string) => void;
  onUndo: () => void;
}

export function ToastHost({ toasts, onDismiss, onUndo }: ToastHostProps) {
  if (toasts.length === 0) return null;
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((toast) => (
        <div className="toast" key={toast.id}>
          <span>{toast.text}</span>
          {toast.undo ? (
            <button
              className="toast-undo"
              onClick={() => {
                onUndo();
                onDismiss(toast.id);
              }}
            >
              Geri al
            </button>
          ) : null}
        </div>
      ))}
    </div>
  );
}
