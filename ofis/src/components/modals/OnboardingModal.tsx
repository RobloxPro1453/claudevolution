import { useEffect } from "react";
import type { OnboardingModalProps } from "../../api/types";
import { APP_NAME } from "../../config/app";

export function OnboardingModal({ open, snapshot, onClose, onRescan, onFinish }: OnboardingModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const engines = snapshot.onboarding.engines;
  const installed = engines.filter((engine) => engine.installed).length;
  const allInstalled = engines.length > 0 && installed === engines.length;

  return (
    <div className="modal-backdrop" role="presentation">
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="onboarding-title">
        <div className="modal-head">
          <div>
            <h2 className="panel-title" id="onboarding-title">İlk kurulum</h2>
            <p className="small muted" style={{ marginTop: 2 }}>
              {APP_NAME} bu makinedeki motorları tarar, kurulu olanları ofise alır.
            </p>
          </div>
          <span className={`badge ${allInstalled ? "badge-ok" : ""}`}>
            {installed} / {engines.length} kurulu
          </span>
        </div>

        <div className="modal-body">
          <p className="secondary">
            Motorlar ayrı kurulur. Kurulu olan yeşil görünür; olmayanı buradan kurmuyoruz,
            kurduktan sonra Yeniden tara ile algılarız.
          </p>

          {engines.length === 0 ? (
            <div className="empty">
              Motor listesi boş. Yeniden tara ile tekrar dene.
            </div>
          ) : (
            <div className="panel">
              <div className="list">
                {engines.map((engine) => (
                  <div className="list-row" key={engine.id}>
                    <span
                      className={`dot ${engine.installed ? "dot-ok" : "dot-err"}`}
                      aria-hidden="true"
                    />
                    <div className="list-main">
                      <div className="list-title">{engine.name}</div>
                      {!engine.installed ? (
                        <div className="list-sub">
                          Kurulu değil. Bu makinede bulunamadı; kurduktan sonra Yeniden tara ile algılanır.
                        </div>
                      ) : null}
                    </div>
                    <span className={`badge ${engine.installed ? "badge-ok" : "badge-err"}`}>
                      {engine.installed ? "kurulu" : "kurulu değil"}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {engines.length > 0 && !allInstalled ? (
            <p className="hint">
              {installed === 0
                ? "Hiç motor kurulu değil. Yine de başlayabilirsin; kurulumdan sonra Yeniden tara ile algılanır."
                : "Eksik motorlar sorun değil. Kurulu olanlardan biriyle ofis çalışır."}
            </p>
          ) : null}
        </div>

        <div className="modal-foot">
          <button
            type="button"
            className="btn"
            onClick={onRescan}
            style={{ marginRight: "auto" }}
          >
            Yeniden tara
          </button>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Kapat
          </button>
          <button type="button" className="btn btn-primary" onClick={onFinish}>
            Başla
          </button>
        </div>
      </div>
    </div>
  );
}
