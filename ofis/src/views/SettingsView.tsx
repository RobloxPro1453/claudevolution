import { useState } from "react";
import type { Settings, ViewProps } from "../api/types";
import { client } from "../api/client";
import { PageHead } from "../components/common/PageHead";
import { Sheet } from "../components/common/Sheet";

type ToggleKey = "notifyOnDone" | "keepAwake";

const toggleToast: Record<ToggleKey, [string, string]> = {
  notifyOnDone: ["İş bitince haber verme açıldı.", "İş bitince haber verme kapatıldı."],
  keepAwake: ["Uykuya girme açıldı.", "Uykuya girme kapatıldı."],
};

export function SettingsView({ snapshot, onSnapshot, toast }: ViewProps) {
  const [saving, setSaving] = useState<string | null>(null);
  const [pausing, setPausing] = useState(false);

  const { settings } = snapshot;
  const pausable = snapshot.engines.filter(
    (engine) => engine.status === "working" || engine.status === "waiting",
  );

  const setQuotaPolicy = (quotaPolicy: Settings["quotaPolicy"]) => {
    if (saving !== null || settings.quotaPolicy === quotaPolicy) return;
    setSaving("quotaPolicy");
    void client
      .updateSettings({ quotaPolicy })
      .then((next) => {
        onSnapshot(next);
        toast("Kota politikası güncellendi.");
      })
      .finally(() => setSaving(null));
  };

  const toggle = (key: ToggleKey) => {
    if (saving !== null) return;
    const next = !settings[key];
    setSaving(key);
    void client
      .updateSettings(key === "notifyOnDone" ? { notifyOnDone: next } : { keepAwake: next })
      .then((fresh) => {
        onSnapshot(fresh);
        toast(toggleToast[key][next ? 0 : 1]);
      })
      .finally(() => setSaving(null));
  };

  const pauseAll = async () => {
    if (pausable.length === 0) {
      toast("Duraklatılacak motor yok.");
      return;
    }
    setPausing(true);
    try {
      let next = snapshot;
      for (const engine of pausable) {
        next = await client.setEngineStatus(engine.id, "pause");
      }
      onSnapshot(next);
      toast("Tüm motorlar duraklatıldı.");
    } finally {
      setPausing(false);
    }
  };

  return (
    <div className="page">
      <Sheet index="05" kicker="Ayarlar">
        <PageHead
          title="Ofis nasıl çalışsın."
          lede="Politika, bildirim ve kayıt. Değişiklik anında uygulanır."
          meta={
            <>
              <span>Kota politikası: {settings.quotaPolicy === "wait" ? "bekle" : "API'ye geç"}</span>
              <span>Veri: demo istemci</span>
            </>
          }
        />

        <section className="section" aria-labelledby="settings-quota-title">
          <div className="section-head">
            <h2 className="section-title" id="settings-quota-title">
              Kota politikası
            </h2>
            <span className="section-note num">Haftalık kota %{snapshot.quota.week}</span>
          </div>

          <div className="choices" role="radiogroup" aria-labelledby="settings-quota-title">
            <button
              type="button"
              role="radio"
              aria-checked={settings.quotaPolicy === "wait"}
              className={`choice${settings.quotaPolicy === "wait" ? " is-picked" : ""}`}
              disabled={saving !== null}
              onClick={() => setQuotaPolicy("wait")}
            >
              <span className="choice-mark" aria-hidden="true" />
              <div>
                <div className="choice-label">Kota dolunca bekle</div>
                <div className="choice-note">
                  Sıradaki iş, kota açılana kadar kuyrukta durur. Ek ücret yok.
                </div>
              </div>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={settings.quotaPolicy === "api"}
              className={`choice${settings.quotaPolicy === "api" ? " is-picked" : ""}`}
              disabled={saving !== null}
              onClick={() => setQuotaPolicy("api")}
            >
              <span className="choice-mark" aria-hidden="true" />
              <div>
                <div className="choice-label">Kota dolunca API anahtarına geç</div>
                <div className="choice-note">
                  Ücretli API ile devam eder; günlük sınır yine geçerli.
                </div>
              </div>
            </button>
          </div>
        </section>

        <section className="section" aria-labelledby="settings-behavior-title">
          <div className="section-head">
            <h2 className="section-title" id="settings-behavior-title">
              Davranış
            </h2>
            <span className="section-note">Anında uygulanır.</span>
          </div>

          <div className="switch-row">
            <div className="switch-text">
              <div className="switch-title">İş bitince haber ver</div>
              <div className="switch-note">
                Görev onaya hazır olduğunda masaüstü bildirimi çıkar.
              </div>
            </div>
            <button
              type="button"
              className="btn"
              disabled={saving !== null}
              aria-pressed={settings.notifyOnDone}
              onClick={() => toggle("notifyOnDone")}
            >
              {settings.notifyOnDone ? "Açık" : "Kapalı"}
            </button>
          </div>

          <div className="switch-row">
            <div className="switch-text">
              <div className="switch-title">Uykuya girme</div>
              <div className="switch-note">
                Motorlar çalışırken ekran ve sistem uyanık kalır.
              </div>
            </div>
            <button
              type="button"
              className="btn"
              disabled={saving !== null}
              aria-pressed={settings.keepAwake}
              onClick={() => toggle("keepAwake")}
            >
              {settings.keepAwake ? "Açık" : "Kapalı"}
            </button>
          </div>
        </section>

        <section className="section" aria-labelledby="settings-archive-title">
          <div className="section-head">
            <h2 className="section-title" id="settings-archive-title">
              Kayıt
            </h2>
            <span className="section-note num">{snapshot.archive.length} kayıt</span>
          </div>

          {snapshot.archive.length === 0 ? (
            <p className="row-meta">Kayıt yok.</p>
          ) : (
            <ul className="rows">
              {snapshot.archive.map((entry) => (
                <li className="row" key={entry.id}>
                  <div>
                    <span className="row-title">{entry.title}</span>
                    <p className="row-meta">{entry.note}</p>
                  </div>
                  <span className="num t-mute">{entry.at}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="section" aria-labelledby="settings-danger-title">
          <div className="section-head">
            <h2 className="section-title" id="settings-danger-title">
              Tehlike
            </h2>
            <span className="section-note num">{pausable.length} motor çalışıyor</span>
          </div>

          <div className="switch-row">
            <div className="switch-text">
              <div className="switch-title">Tüm motorları duraklat</div>
              <div className="switch-note">
                Çalışan işler güvenli noktada durur; onay bekleyenler yerinde kalır.
              </div>
            </div>
            <button
              type="button"
              className="btn btn--danger"
              disabled={pausing}
              onClick={() => void pauseAll()}
            >
              {pausing ? "Duraklatılıyor…" : "Duraklat"}
            </button>
          </div>
        </section>

        <p className="settings-note">
          Veri kaynağı şu an demo istemci; gerçek motor bağlanınca bu ekranlar aynı yerden okur.
          Ölçüm ve kota değerleri claudevolution'dan gelecek.
        </p>
      </Sheet>
    </div>
  );
}
