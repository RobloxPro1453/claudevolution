import { useEffect } from "react";
import type { KillSwitchModalProps } from "../../api/types";

export function KillSwitchModal({ open, onClose, onConfirm }: KillSwitchModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" role="presentation">
      <div
        className="modal"
        style={{ width: "min(440px, 100%)" }}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="kill-switch-title"
        aria-describedby="kill-switch-desc"
      >
        <div className="modal-head">
          <h2 className="panel-title" id="kill-switch-title">Tüm işleri durdur</h2>
        </div>

        <div className="modal-body">
          <p className="secondary" id="kill-switch-desc">
            Başmimar dahil bütün motorlar güvenli noktada durur. Devam eden görevler yarıda kalır.
          </p>

          <div className="panel">
            <div className="list">
              <div className="list-row">
                <span className="dot dot-err" aria-hidden="true" />
                <div className="list-main">
                  <div className="list-title">Çalışan görevler durur</div>
                  <div className="list-sub">Yarım kalan dosyalar olduğu gibi bırakılır.</div>
                </div>
              </div>
              <div className="list-row">
                <span className="dot dot-err" aria-hidden="true" />
                <div className="list-main">
                  <div className="list-title">Yeni iş başlamaz</div>
                  <div className="list-sub">Sıradaki görevler başlatılmadan bekler.</div>
                </div>
              </div>
              <div className="list-row">
                <span className="dot dot-warn" aria-hidden="true" />
                <div className="list-main">
                  <div className="list-title">Worktree'ler korunur</div>
                  <div className="list-sub">Durdurduktan sonra işleri tek tek yeniden başlatman gerekir.</div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="modal-foot">
          <button type="button" className="btn" onClick={onClose} autoFocus>
            Vazgeç
          </button>
          <button type="button" className="btn btn-danger" onClick={onConfirm}>
            Durdur
          </button>
        </div>
      </div>
    </div>
  );
}
