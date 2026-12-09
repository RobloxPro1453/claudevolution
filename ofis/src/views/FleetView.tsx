import type { Engine, EngineStatus, ViewProps } from "../api/types";
import { client } from "../api/client";
import { PageHead } from "../components/common/PageHead";
import { Sheet } from "../components/common/Sheet";

const statusLabel: Record<EngineStatus, string> = {
  working: "Çalışıyor",
  idle: "Boşta",
  waiting: "Kota bekliyor",
  paused: "Duraklatıldı",
};

const statusTone: Record<EngineStatus, string> = {
  working: "t-ok",
  idle: "t-mute",
  waiting: "t-attention",
  paused: "t-mute",
};

/** Yüzdeyi 0–100 aralığına sıkıştırır; bar genişliği için. */
function fill(value: number): number {
  return Math.min(100, Math.max(0, value));
}

export function FleetView({ snapshot, onSnapshot, navigate, toast }: ViewProps) {
  const { quota } = snapshot;
  const spendToday = quota.spendToday.toFixed(2);
  const dailyCap = quota.dailyCap.toFixed(2);
  const working = snapshot.engines.filter((e) => e.status === "working").length;
  const open = snapshot.engines.filter((e) => e.status !== "paused").length;
  const capFill = quota.dailyCap > 0 ? fill((quota.spendToday / quota.dailyCap) * 100) : 0;
  const queued = snapshot.tasks.filter((t) => t.status === "queued");

  const toggleEngine = (engine: Engine) => {
    const resuming = engine.status === "paused";
    void client
      .setEngineStatus(engine.id, resuming ? "resume" : "pause")
      .then((next) => {
        onSnapshot(next);
        toast(`${engine.name} ${resuming ? "sürdürüldü" : "duraklatıldı"}.`);
      });
  };

  return (
    <div className="page">
      <Sheet index="04" kicker="Filo">
        <PageHead
          title="Bugünün hesabı."
          lede={`Bugün $${spendToday} harcandı; günlük sınır $${dailyCap}. Beş saatlik kota %${quota.five}, haftalık kota %${quota.week}.`}
          meta={
            <>
              <span className="num">
                5 saat %{quota.five} · {quota.fiveReset}&apos;de sıfırlanır
              </span>
              <span className="num">
                Hafta %{quota.week} · {quota.weekReset}
              </span>
              <span className="num">{working} motor çalışıyor</span>
            </>
          }
        />

        <section className="section" aria-labelledby="fleet-engines-title">
          <div className="section-head">
            <h2 className="section-title" id="fleet-engines-title">
              Motorlar
            </h2>
            <span className="section-note">
              {open} / {snapshot.engines.length} açık
            </span>
          </div>
          <div role="list">
            {snapshot.engines.map((engine) => (
              <div className="engine-row" role="listitem" key={engine.id}>
                <div>
                  <span className="row-title">{engine.name}</span>
                  <p className="row-meta">
                    <span className={statusTone[engine.status]}>{statusLabel[engine.status]}</span>
                    {engine.taskTitle ? ` · ${engine.taskTitle}` : ""}
                  </p>
                </div>
                <span
                  className={`engine-quota${engine.quotaFive > 80 ? " is-high" : ""}`}
                  title="Beş saatlik kota"
                >
                  5s %{engine.quotaFive}
                </span>
                <span
                  className={`engine-quota${engine.quotaWeek > 80 ? " is-high" : ""}`}
                  title="Haftalık kota"
                >
                  hafta %{engine.quotaWeek}
                </span>
                <button className="btn btn--quiet" onClick={() => toggleEngine(engine)}>
                  {engine.status === "paused" ? "Sürdür" : "Duraklat"}
                </button>
              </div>
            ))}
          </div>
        </section>

        <section className="section" aria-labelledby="fleet-cap-title">
          <div className="section-head">
            <h2 className="section-title" id="fleet-cap-title">
              Günlük sınır
            </h2>
          </div>
          <div className="meter meter--wide">
            <div className="bar">
              <div className="bar-fill" style={{ width: `${capFill}%` }} />
            </div>
            <span className="num">
              ${spendToday} / ${dailyCap}
            </span>
          </div>
          <p className="row-meta">
            Sınır dolunca yeni iş başlamaz; sıradaki iş kotanın açılmasını bekler.
          </p>
          <div className="row">
            <div>
              <span className="row-title">Kota politikası</span>
              <p className="row-meta">
                Şu an: {snapshot.settings.quotaPolicy === "wait" ? "bekle" : "API'ye geç"}
              </p>
            </div>
            <button className="btn btn--quiet" onClick={() => navigate("settings")}>
              Ayarlar
            </button>
          </div>
        </section>

        {queued.length > 0 ? (
          <section className="section" aria-labelledby="fleet-queue-title">
            <div className="section-head">
              <h2 className="section-title" id="fleet-queue-title">
                Bekleyen iş
              </h2>
            </div>
            <ul className="rows">
              {queued.map((task) => (
                <li className="row" key={task.id}>
                  <div>
                    <span className="row-title">{task.title}</span>
                    <p className="row-meta">Kota açılınca başlar</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </Sheet>
    </div>
  );
}
