import type { Toast } from "../../api/types";

interface ToastHostProps {
  toasts: Toast[];
  onDismiss: (id: string) => void;
}

export function ToastHost({ toasts, onDismiss }: ToastHostProps) {
  if (toasts.length === 0) return null;
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((toast) => (
        <div className="toast" key={toast.id} onClick={() => onDismiss(toast.id)}>
          <span>{toast.text}</span>
        </div>
      ))}
    </div>
  );
}
