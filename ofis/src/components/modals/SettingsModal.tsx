import { useEffect, useState } from "react";
import type { Settings, SettingsModalProps } from "../../api/types";

function ToggleRow(props: {
  title: string;
  hint: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="row" style={{ alignItems: "flex-start", gap: 10, cursor: "pointer" }}>
      <input
        type="checkbox"
        checked={props.checked}
        onChange={(event) => props.onChange(event.target.checked)}
        style={{ marginTop: 2, width: 15, height: 15, accentColor: "var(--signal-cobalt)" }}
      />
      <span className="grow">
        <span className="strong" style={{ display: "block" }}>{props.title}</span>
        <span className="hint" style={{ display: "block" }}>{props.hint}</span>
      </span>
    </label>
  );
}

export function SettingsModal({ open, settings, onClose, onSave }: SettingsModalProps) {
  const [draft, setDraft] = useState<Settings>(settings);

  useEffect(() => {
    if (open) setDraft(settings);
  }, [open, settings]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const save = () => {
    const patch: Partial<Settings> = {};
    if (draft.autoStart !== settings.autoStart) patch.autoStart = draft.autoStart;
    if (draft.sleepPrevention !== settings.sleepPrevention) patch.sleepPrevention = draft.sleepPrevention;
    if (draft.quotaPolicy !== settings.quotaPolicy) patch.quotaPolicy = draft.quotaPolicy;
    if (draft.stuckPolicy !== settings.stuckPolicy) patch.stuckPolicy = draft.stuckPolicy;
    if (draft.notifications !== settings.notifications) patch.notifications = draft.notifications;
    if (draft.theme !== settings.theme) patch.theme = draft.theme;
    onSave(patch);
  };

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="settings-title">
        <div className="modal-head">
          <div>
            <h2 className="panel-title" id="settings-title">Ayarlar</h2>
            <p className="small muted" style={{ marginTop: 2 }}>Ofisin çalışma biçimi</p>
          </div>
        </div>

        <div className="modal-body">
          <ToggleRow
            title="Otomatik başlatma"
            hint="Uygulama açılınca ofis kendiliğinden çalışmaya başlar."
            checked={draft.autoStart}
            onChange={(value) => setDraft({ ...draft, autoStart: value })}
          />
          <ToggleRow
            title="Uyku engelleme"
            hint="Uzun görevler sürerken makine uykuya geçmez."
            checked={draft.sleepPrevention}
            onChange={(value) => setDraft({ ...draft, sleepPrevention: value })}
          />

          <div className="divider" />

          <div className="grid grid-2">
            <div className="field">
              <label className="label" htmlFor="quota-policy">Kota dolunca</label>
              <select
                id="quota-policy"
                className="select"
                value={draft.quotaPolicy}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    quotaPolicy: event.target.value === "api" ? "api" : "wait"
                  })
                }
              >
                <option value="wait">Sıfırlanmayı bekle</option>
                <option value="api">API yedeğine geç</option>
              </select>
              <span className="hint">
                {draft.quotaPolicy === "wait"
                  ? "Motor sıfırlanana kadar bekler, sonra kaldığı yerden devam eder."
                  : "Abonelik kotası dolunca ücretli API anahtarıyla devam eder."}
              </span>
            </div>

            <div className="field">
              <label className="label" htmlFor="stuck-policy">3 denemede</label>
              <select
                id="stuck-policy"
                className="select"
                value={draft.stuckPolicy}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    stuckPolicy: event.target.value === "freeze" ? "freeze" : "skip"
                  })
                }
              >
                <option value="skip">Görevi atla</option>
                <option value="freeze">Görevi dondur</option>
              </select>
              <span className="hint">
                {draft.stuckPolicy === "skip"
                  ? "Üç başarısız denemeden sonra görev atlanır, sıradaki başlar."
                  : "Üç başarısız denemeden sonra görev dondurulur ve senden karar beklenir."}
              </span>
            </div>
          </div>

          <div className="divider" />

          <ToggleRow
            title="Bildirimler"
            hint="Görev bitince, hata olunca ve motor durunca haber ver."
            checked={draft.notifications}
            onChange={(value) => setDraft({ ...draft, notifications: value })}
          />

          <div className="field" style={{ maxWidth: 260 }}>
            <label className="label" htmlFor="theme">Tema</label>
            <select
              id="theme"
              className="select"
              value={draft.theme}
              onChange={(event) =>
                setDraft({ ...draft, theme: event.target.value === "light" ? "light" : "dark" })
              }
            >
              <option value="dark">Koyu</option>
              <option value="light">Aydınlık</option>
            </select>
          </div>
        </div>

        <div className="modal-foot">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Vazgeç
          </button>
          <button type="button" className="btn btn-primary" onClick={save}>
            Kaydet
          </button>
        </div>
      </div>
    </div>
  );
}
