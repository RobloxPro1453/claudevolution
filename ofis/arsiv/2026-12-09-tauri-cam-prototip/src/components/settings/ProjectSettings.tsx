import { useEffect } from "react";
import { X } from "lucide-react";
import type { EngineId, ProjectSettings as Settings, ProjectSettingsProps } from "../../api/types";

const autonomyNote: Record<Settings["autonomy"], string> = {
  sor: "Her adımda sana sorar; en yavaş, en kontrollü.",
  otomatik: "Kararları kendi verir, yalnız çıkmazda sorar.",
  serbest: "Durmadan ilerler; yalnız bitince özet geçer.",
};

const autonomyOptions: { value: Settings["autonomy"]; label: string }[] = [
  { value: "sor", label: "Sor" },
  { value: "otomatik", label: "Otomatik" },
  { value: "serbest", label: "Serbest" },
];

const quotaOptions: { value: Settings["quotaPolicy"]; label: string }[] = [
  { value: "wait", label: "Bekle" },
  { value: "api", label: "API'ye geç" },
];

const phaseLabel: Record<ProjectSettingsProps["project"]["phase"], string> = {
  running: "Çalışıyor",
  waiting: "Senden bir şey bekliyor",
  paused: "Duraklatıldı",
  done: "Tamamlandı",
};

export function ProjectSettings({ project, engines, onClose, onChange }: ProjectSettingsProps) {
  const settings = project.settings;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <>
      <div className="sheet-backdrop" onClick={onClose} aria-hidden="true" />
      <aside className="side-panel">
        <div className="panel-head">
          <div>
            <div className="panel-title">Proje ayarları</div>
            <div className="setting-note">
              {project.name} · {project.path}
            </div>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Kapat">
            <X size={16} strokeWidth={1.8} />
          </button>
        </div>

        <div className="panel-body">
          <div className="panel-section">
            <div className="panel-label">ÇALIŞMA</div>
            <div className="setting-row">
              <div className="setting-text">
                <div className="setting-title">Otonomi</div>
                <div className="setting-note">{autonomyNote[settings.autonomy]}</div>
              </div>
              <div className="segmented">
                {autonomyOptions.map((option) => (
                  <button
                    key={option.value}
                    className={`segment${settings.autonomy === option.value ? " is-active" : ""}`}
                    onClick={() => onChange({ autonomy: option.value })}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="panel-section">
            <div className="panel-label">MOTOR</div>
            <div className="setting-row">
              <div className="setting-text">
                <div className="setting-title">Varsayılan motor</div>
                <div className="setting-note">Yeni işler bu motorla başlar.</div>
              </div>
              <select
                className="input"
                aria-label="Varsayılan motor"
                value={settings.engine}
                onChange={(event) => onChange({ engine: event.target.value as EngineId })}
              >
                {engines.map((engine) => (
                  <option key={engine.id} value={engine.id}>
                    {engine.name} — {engine.vendor}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="panel-section">
            <div className="panel-label">KOTA</div>
            <div className="setting-row">
              <div className="setting-text">
                <div className="setting-title">Kota dolunca</div>
                <div className="setting-note">Sınır dolunca ne olacağını seç.</div>
              </div>
              <div className="segmented">
                {quotaOptions.map((option) => (
                  <button
                    key={option.value}
                    className={`segment${settings.quotaPolicy === option.value ? " is-active" : ""}`}
                    onClick={() => onChange({ quotaPolicy: option.value })}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="panel-section">
            <div className="panel-label">BİLDİRİM</div>
            <div className="setting-row">
              <div className="setting-text">
                <div className="setting-title">İş bitince haber ver</div>
                <div className="setting-note">Proje tamamlanınca masaüstü bildirimi.</div>
              </div>
              <button
                className={`switch${settings.notifyDone ? " is-on" : ""}`}
                aria-pressed={settings.notifyDone}
                aria-label="İş bitince haber ver"
                onClick={() => onChange({ notifyDone: !settings.notifyDone })}
              >
                <span className="switch-knob" aria-hidden="true" />
              </button>
            </div>
            <div className="setting-row">
              <div className="setting-text">
                <div className="setting-title">Takılınca haber ver</div>
                <div className="setting-note">Mirza senden cevap beklediğinde.</div>
              </div>
              <button
                className={`switch${settings.notifyBlocked ? " is-on" : ""}`}
                aria-pressed={settings.notifyBlocked}
                aria-label="Takılınca haber ver"
                onClick={() => onChange({ notifyBlocked: !settings.notifyBlocked })}
              >
                <span className="switch-knob" aria-hidden="true" />
              </button>
            </div>
            <div className="setting-row">
              <div className="setting-text">
                <div className="setting-title">Uykuya girme</div>
                <div className="setting-note">Çalışırken makine uyanık kalsın.</div>
              </div>
              <button
                className={`switch${settings.keepAwake ? " is-on" : ""}`}
                aria-pressed={settings.keepAwake}
                aria-label="Uykuya girme"
                onClick={() => onChange({ keepAwake: !settings.keepAwake })}
              >
                <span className="switch-knob" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="panel-section">
            <div className="panel-label">PROJE</div>
            <div className="hint-line">
              <span>Klasör</span>
              <span className="project-path">{project.path}</span>
            </div>
            <div className="hint-line">
              <span>Başlangıç</span>
              <span>{project.days} gün</span>
            </div>
            <div className="hint-line">
              <span>Durum</span>
              <span>{phaseLabel[project.phase]}</span>
            </div>
          </div>

          <div className="panel-section">
            <div className="setting-note">Ayarlar anında uygulanır; motor bir sonraki adımda okur.</div>
          </div>
        </div>
      </aside>
    </>
  );
}
