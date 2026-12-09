import { useEffect, useState } from "react";
import { client } from "../api/client";
import type { Engine, EngineScore, Project, Settings, ViewProps } from "../api/types";
import { StateGate } from "../components/common/StateGate";

const SCORE_PARTS: Array<{ key: keyof EngineScore; label: string }> = [
  { key: "intelligence", label: "Zekâ" },
  { key: "efficiency", label: "Verim" },
  { key: "quota", label: "Kota" },
  { key: "warmContext", label: "Sıcak bağlam" }
];

type ShareMode = "priority" | "equal";

function useNow(intervalMs = 30000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}

function clampPct(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

function quotaTone(pct: number): "ok" | "warn" | "err" {
  if (pct >= 85) return "err";
  if (pct >= 70) return "warn";
  return "ok";
}

function countdownLabel(iso: string, now: number): string {
  const target = Date.parse(iso);
  if (Number.isNaN(target)) return "bilinmiyor";
  const diff = target - now;
  if (diff <= 0) return "sıfırlandı";
  const totalMinutes = Math.ceil(diff / 60000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `${days} gün ${hours} sa`;
  if (hours > 0) return `${hours} sa ${minutes} dk`;
  return `${minutes} dk`;
}

function authLabel(auth: Engine["auth"]): string {
  return auth === "subscription" ? "Abonelik CLI" : "API yedeği";
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function QuotaBlock(props: { label: string; pct: number; resetsAt: string; now: number }) {
  const { label, pct, resetsAt, now } = props;
  const rounded = Math.round(pct);
  return (
    <div className="field">
      <div className="between">
        <span className="label">{label}</span>
        <span className="mono tabular small strong">{rounded}%</span>
      </div>
      <div
        className="bar"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={rounded}
      >
        <div className={`bar-fill ${quotaTone(pct)}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="tiny muted">
        Sıfırlanma: <span className="mono tabular">{countdownLabel(resetsAt, now)}</span>
      </span>
    </div>
  );
}

function ChoiceButton(props: {
  active: boolean;
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  const { active, label, onClick, disabled } = props;
  return (
    <button
      type="button"
      className={`btn btn-sm${active ? " btn-primary" : ""}`}
      aria-pressed={active}
      disabled={active || disabled}
      onClick={onClick}
    >
      {label}
    </button>
  );
}

export function FleetQuotaView({ snapshot, onSnapshot, navigate, toast, openEngine }: ViewProps) {
  const [busy, setBusy] = useState<string | null>(null);
  const now = useNow();

  const { engines, projects, settings, activeProjectId } = snapshot;
  const enabledCount = engines.filter((engine) => engine.enabled).length;
  const priorityProject = projects.find((project) => project.priority) ?? null;
  const shareMode: ShareMode = priorityProject ? "priority" : "equal";

  async function perform(key: string, action: () => Promise<void>, failureMessage: string) {
    if (busy !== null) return;
    setBusy(key);
    try {
      await action();
    } catch (error) {
      toast("error", `${failureMessage}: ${errorText(error)}`);
    } finally {
      setBusy(null);
    }
  }

  function toggleEngine(engine: Engine) {
    void perform(
      `engine:${engine.id}`,
      async () => {
        const next = await client.updateEngineConfig(engine.id, { enabled: !engine.enabled });
        onSnapshot(next);
        toast(
          "success",
          engine.enabled ? `${engine.name} devre dışı bırakıldı.` : `${engine.name} etkinleştirildi.`
        );
      },
      `${engine.name} güncellenemedi`
    );
  }

  function toggleProjectPriority(project: Project) {
    void perform(
      `project:${project.id}`,
      async () => {
        let next = snapshot;
        if (!project.priority) {
          for (const other of projects.filter((item) => item.priority && item.id !== project.id)) {
            next = await client.togglePriorityProject(other.id);
          }
        }
        next = await client.togglePriorityProject(project.id);
        onSnapshot(next);
        toast(
          "success",
          project.priority
            ? `${project.name} önceliği kaldırıldı.`
            : `${project.name} öncelikli proje olarak işaretlendi.`
        );
      },
      `${project.name} önceliği değiştirilemedi`
    );
  }

  function chooseShareMode(mode: ShareMode) {
    if (mode === shareMode) return;
    void perform(
      "policy:share",
      async () => {
        if (mode === "equal") {
          const marked = projects.filter((project) => project.priority);
          if (marked.length === 0) return;
          let next = snapshot;
          for (const project of marked) {
            next = await client.togglePriorityProject(project.id);
          }
          onSnapshot(next);
          toast("success", "Kota tüm projeler arasında eşit bölünecek.");
          return;
        }

        const target = projects.find((project) => project.id === activeProjectId) ?? projects[0];
        if (!target) {
          toast("warn", "Öncelik verilecek proje yok.");
          return;
        }
        const next = await client.togglePriorityProject(target.id);
        onSnapshot(next);
        toast("success", `${target.name} öncelikli proje olarak işaretlendi.`);
      },
      "Proje kota paylaşımı değiştirilemedi"
    );
  }

  function chooseQuotaPolicy(policy: Settings["quotaPolicy"]) {
    if (policy === settings.quotaPolicy) return;
    void perform(
      "settings:quota",
      async () => {
        const next = await client.updateSettings({ quotaPolicy: policy });
        onSnapshot(next);
        toast(
          "success",
          policy === "wait"
            ? "Kota dolunca motor sıfırlanmayı bekleyecek."
            : "Kota dolunca iş API yedeğine geçecek."
        );
      },
      "Kota davranışı kaydedilemedi"
    );
  }

  function chooseStuckPolicy(policy: Settings["stuckPolicy"]) {
    if (policy === settings.stuckPolicy) return;
    void perform(
      "settings:stuck",
      async () => {
        const next = await client.updateSettings({ stuckPolicy: policy });
        onSnapshot(next);
        toast(
          "success",
          policy === "skip"
            ? "Üç denemede çözülmezse görev atlanacak."
            : "Üç denemede çözülmezse görev dondurulacak."
        );
      },
      "Deneme davranışı kaydedilemedi"
    );
  }

  const locked = busy !== null;

  return (
    <div className="view">
      <header className="view-head">
        <div>
          <h1 className="view-title">Kota ve Filo</h1>
          <p className="view-sub">
            Dört motorun abonelik/API tercihi, 5 saatlik ve 7 günlük kota tüketimi ile Başmimar skoru.
            Proje kota paylaşımı ve davranış politikaları bu ekrandan yönetilir.
          </p>
        </div>
        <div className="row-wrap">
          <span className="chip">
            <span className="mono tabular">{enabledCount}</span> motor etkin
          </span>
          {priorityProject ? (
            <span className="chip chip-on">Öncelikli proje: {priorityProject.name}</span>
          ) : (
            <span className="chip">Eşit paylaşım</span>
          )}
        </div>
      </header>

      <StateGate
        empty={engines.length === 0}
        emptyText="Henüz motor kaydı yok. Kurulum taraması tamamlanınca motorlar burada listelenecek."
      >
        <section className="grid grid-2" aria-label="Motorlar">
          {engines.map((engine) => {
            const five = clampPct(engine.quota.five);
            const week = clampPct(engine.quota.week);
            const engineBusy = busy === `engine:${engine.id}`;
            return (
              <article className="panel" key={engine.id}>
                <div className="panel-head">
                  <div className="stack" style={{ gap: 6 }}>
                    <div className="row-wrap">
                      <span className="strong">{engine.name}</span>
                      {engine.isMaster ? <span className="badge badge-cobalt">Başmimar</span> : null}
                      <span className={`badge ${engine.enabled ? "badge-ok" : "badge-warn"}`}>
                        {engine.enabled ? "Etkin" : "Devre dışı"}
                      </span>
                    </div>
                    <span className="badge">{authLabel(engine.auth)}</span>
                  </div>
                  <button
                    type="button"
                    className={`btn btn-sm${engine.enabled ? "" : " btn-primary"}`}
                    disabled={locked}
                    aria-busy={engineBusy}
                    onClick={() => toggleEngine(engine)}
                  >
                    {engineBusy ? "Kaydediliyor" : engine.enabled ? "Devre dışı bırak" : "Etkinleştir"}
                  </button>
                </div>

                <div className="panel-body stack">
                  <div className="grid grid-2">
                    <QuotaBlock
                      label="5 saat kotası"
                      pct={five}
                      resetsAt={engine.quota.fiveResetsAt}
                      now={now}
                    />
                    <QuotaBlock
                      label="7 gün kotası"
                      pct={week}
                      resetsAt={engine.quota.weekResetsAt}
                      now={now}
                    />
                  </div>

                  <hr className="divider" />

                  <div className="stack" style={{ gap: 6 }}>
                    <div className="between">
                      <span className="label">Başmimar skoru</span>
                      <span className="mono tabular strong">{Math.round(engine.score.total)} / 100</span>
                    </div>
                    {SCORE_PARTS.map((part) => {
                      const value = clampPct(engine.score[part.key]);
                      return (
                        <div className="score-row" key={part.key}>
                          <span className="muted">{part.label}</span>
                          <div
                            className="score-bar"
                            role="progressbar"
                            aria-label={`${part.label} puanı`}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-valuenow={Math.round(value)}
                          >
                            <div className="score-fill" style={{ width: `${value}%` }} />
                          </div>
                          <span className="mono tabular secondary">{Math.round(value)}</span>
                        </div>
                      );
                    })}
                  </div>

                  <div className="row" style={{ justifyContent: "flex-end" }}>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => {
                        openEngine(engine.id);
                        navigate("office");
                      }}
                    >
                      Şu an ne yapıyor?
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      </StateGate>

      <section className="grid grid-2">
        <div className="panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Proje kota paylaşımı</div>
              <div className="tiny muted">
                {priorityProject ? `Öncelikli proje: ${priorityProject.name}` : "Projeler kotayı eşit paylaşır"}
              </div>
            </div>
          </div>
          <div className="panel-body stack">
            <div className="row-wrap">
              <ChoiceButton
                active={shareMode === "priority"}
                label="Öncelikli proje"
                disabled={locked || projects.length === 0}
                onClick={() => chooseShareMode("priority")}
              />
              <ChoiceButton
                active={shareMode === "equal"}
                label="Eşit böl"
                disabled={locked || projects.length === 0}
                onClick={() => chooseShareMode("equal")}
              />
            </div>
            <p className="hint">
              {shareMode === "priority"
                ? "Öncelikli proje kotayı önce kullanır; diğer projeler kalan payı bekler."
                : "Motor kotası tüm projeler arasında eşit bölünür."}
            </p>

            <hr className="divider" />

            {projects.length === 0 ? (
              <div className="empty">
                <div>Henüz proje yok. Kota paylaşımı için önce bir proje başlatın.</div>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ marginTop: 10 }}
                  onClick={() => navigate("interview")}
                >
                  Mülakat ekranına git
                </button>
              </div>
            ) : (
              <div className="list">
                {projects.map((project) => {
                  const projectBusy = busy === `project:${project.id}`;
                  return (
                    <div className="list-row" key={project.id}>
                      <div className="list-main">
                        <div className="row-wrap">
                          <span className="list-title">{project.name}</span>
                          {project.id === activeProjectId ? <span className="badge">Aktif</span> : null}
                          <span className={`chip${project.priority ? " chip-on" : ""}`}>
                            {project.priority
                              ? "Öncelikli pay"
                              : shareMode === "equal"
                                ? "Eşit pay"
                                : "Kalan pay"}
                          </span>
                        </div>
                        <div
                          className="list-sub mono"
                          title={project.path}
                          style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                        >
                          {project.path || "Yol belirtilmedi"}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={locked}
                        aria-busy={projectBusy}
                        onClick={() => toggleProjectPriority(project)}
                      >
                        {projectBusy ? "Kaydediliyor" : project.priority ? "Önceliği kaldır" : "Öncelikli yap"}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Kota ve deneme davranışı</div>
              <div className="tiny muted">Tüm projeler için geçerli</div>
            </div>
          </div>
          <div className="panel-body stack">
            <div className="field">
              <span className="label">Kota dolunca ne olsun?</span>
              <div className="row-wrap">
                <ChoiceButton
                  active={settings.quotaPolicy === "wait"}
                  label="Sıfırlanmayı bekle"
                  disabled={locked}
                  onClick={() => chooseQuotaPolicy("wait")}
                />
                <ChoiceButton
                  active={settings.quotaPolicy === "api"}
                  label="API yedeğine geç"
                  disabled={locked}
                  onClick={() => chooseQuotaPolicy("api")}
                />
              </div>
              <p className="hint">
                {settings.quotaPolicy === "wait"
                  ? "Motor kota sıfırlanana kadar bekler, sonra iş kaldığı yerden devam eder."
                  : "İş API yedeğine aktarılır; abonelik kotası zorlanmaz."}
              </p>
            </div>

            <hr className="divider" />

            <div className="field">
              <span className="label">3 denemede çözülmezse ne olsun?</span>
              <div className="row-wrap">
                <ChoiceButton
                  active={settings.stuckPolicy === "skip"}
                  label="Atla"
                  disabled={locked}
                  onClick={() => chooseStuckPolicy("skip")}
                />
                <ChoiceButton
                  active={settings.stuckPolicy === "freeze"}
                  label="Dondur"
                  disabled={locked}
                  onClick={() => chooseStuckPolicy("freeze")}
                />
              </div>
              <p className="hint">
                {settings.stuckPolicy === "skip"
                  ? "Görev atlanır ve sıradaki göreve geçilir."
                  : "Görev dondurulur; Başmimar karar verene kadar beklemede kalır."}
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
