import { useEffect, useState } from "react";
import type { Snapshot, Task, ViewProps } from "../api/types";
import { client } from "../api/client";
import { PageHead } from "../components/common/PageHead";
import { Sheet } from "../components/common/Sheet";

function engineName(snapshot: Snapshot, task: Task): string {
  return snapshot.engines.find((e) => e.id === task.engineId)?.name ?? "Motor yok";
}

function projectName(snapshot: Snapshot, projectId: string): string {
  return snapshot.projects.find((p) => p.id === projectId)?.name ?? "Proje";
}

function decisionTitle(count: number): string {
  if (count === 0) return "Sırada karar yok.";
  if (count === 1) return "Bir karar bekliyor.";
  if (count === 2) return "İki karar bekliyor.";
  return `${count} karar bekliyor.`;
}

export function TodayView({ snapshot, onSnapshot, navigate, toast }: ViewProps) {
  const [busy, setBusy] = useState<string | null>(null);

  const reviews = snapshot.tasks.filter((t) => t.status === "review");
  const active = snapshot.projects.find((p) => p.id === snapshot.activeProjectId);
  const working = snapshot.engines.filter((e) => e.status === "working");

  const openTask = (taskId: string) => {
    void client.openTask(taskId).then(onSnapshot);
    navigate("task");
  };

  const approve = (task: Task) => {
    setBusy(task.id);
    void client
      .reviewTask(task.id, "approve")
      .then((next) => {
        onSnapshot(next);
        toast(`${task.id} onaylandı ve birleştirildi.`, true);
      })
      .finally(() => setBusy(null));
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLTextAreaElement ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey
      ) {
        return;
      }
      const active = document.activeElement as HTMLElement | null;
      if (event.key === "a" || event.key === "A") {
        if (reviews[0] && !busy) {
          event.preventDefault();
          approve(reviews[0]);
        }
        return;
      }
      if (event.key === "Enter" && reviews.length > 0) {
        if (active?.tagName === "BUTTON") return;
        const row = active?.closest(".decision") ?? null;
        event.preventDefault();
        openTask(row?.getAttribute("data-task") ?? reviews[0].id);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <div className="page">
      <Sheet index="01" kicker="Bugün">
        <PageHead
          title={decisionTitle(reviews.length)}
          lede={
            reviews.length > 0 ? (
              <>
                {active?.name} açık
                {working[0] ? (
                  <>
                    ; {working[0].name} {working[0].taskTitle ?? "bir görev"} üzerinde çalışıyor
                  </>
                ) : null}
                . Onaylamadığın hiçbir iş projeye işlenmiyor.
              </>
            ) : (
              <>
                {active?.name} açık. Motorlar kendi başına ilerliyor; sana takılan bir iş yok.
              </>
            )
          }
        />

        <div className="ledger">
          <div className="ledger-cell">
            <div className="ledger-label">Gün</div>
            <div className="ledger-value">{snapshot.folio}</div>
            <div className="ledger-note">Bu ofisin açık olduğu gün sayısı</div>
          </div>
          <div className="ledger-cell">
            <div className="ledger-label">Bugünkü harcama</div>
            <div className="ledger-value">
              ${snapshot.quota.spendToday.toFixed(2)}
            </div>
            <div className="ledger-note">
              Günlük sınır ${snapshot.quota.dailyCap.toFixed(2)}
            </div>
          </div>
          <div className="ledger-cell">
            <div className="ledger-label">Beş saatlik kota</div>
            <div className="ledger-value">%{snapshot.quota.five}</div>
            <div className="ledger-note">{snapshot.quota.fiveReset}'de sıfırlanır</div>
          </div>
        </div>

        <section className="section" aria-labelledby="decisions-title">
          <div className="section-head">
            <h2 className="section-title" id="decisions-title">
              Kararlar
            </h2>
            <span className="section-note">
              {reviews.length > 0 ? "A onaylar, Enter inceler." : "Şu an boş."}
            </span>
          </div>

          {reviews.length === 0 ? (
            <div className="section-quiet">
              <p className="row-meta">
                Motorlar sonuçları doğrudan projeye işlemiyor. Yeni iş tarif etmek istersen üç
                soruyu yanıtla.
              </p>
              <span className="section-actions">
                <button className="btn" onClick={() => navigate("brief")}>
                  Brief aç
                </button>
              </span>
            </div>
          ) : (
            reviews.map((task) => (
              <article
                className="decision"
                key={task.id}
                tabIndex={0}
                data-task={task.id}
              >
                <span className="decision-mark" aria-hidden="true" />
                <div>
                  <h3 className="decision-title">{task.title}</h3>
                  <p className="decision-meta num">
                    {projectName(snapshot, task.projectId)} · {task.id} ·{" "}
                    {engineName(snapshot, task)} · {task.requestedAt} geldi
                  </p>
                  <p className="decision-summary">{task.summary}</p>
                </div>
                <div className="decision-actions">
                  <button className="btn" onClick={() => openTask(task.id)}>
                    İncele
                  </button>
                  <button
                    className="btn btn--primary"
                    disabled={busy === task.id}
                    onClick={() => approve(task)}
                  >
                    {busy === task.id ? "Onaylanıyor…" : "Onayla"}
                  </button>
                </div>
              </article>
            ))
          )}
        </section>

        <section className="section" aria-labelledby="engines-title">
          <div className="section-head">
            <h2 className="section-title" id="engines-title">
              Motorlar
            </h2>
            <span className="section-note">{working.length} tanesi çalışıyor</span>
          </div>
          <ul className="rows">
            {snapshot.engines.map((engine) => (
              <li className="row" key={engine.id}>
                <div>
                  <span className="row-title">{engine.name}</span>
                  <p className="row-meta">
                    {engine.status === "working"
                      ? engine.taskTitle
                      : engine.status === "waiting"
                        ? "Kota doldu, sırasını bekliyor"
                        : engine.status === "paused"
                          ? "Elle duraklatıldı"
                          : "Boşta, iş bekliyor"}
                  </p>
                </div>
                <div className="row-side">
                  <span className="num">5s %{engine.quotaFive}</span>
                  <span
                    className={
                      engine.status === "working"
                        ? "t-ok nowrap"
                        : engine.status === "waiting"
                          ? "t-attention nowrap"
                          : "t-mute nowrap"
                    }
                  >
                    {engine.status === "working"
                      ? "Çalışıyor"
                      : engine.status === "waiting"
                        ? "Kota bekliyor"
                        : engine.status === "paused"
                          ? "Duraklatıldı"
                          : "Boşta"}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="section" aria-labelledby="events-title">
          <div className="section-head">
            <h2 className="section-title" id="events-title">
              Bugün olanlar
            </h2>
            <span className="section-note">
              <span className="num">{snapshot.events.length}</span> kayıt
            </span>
          </div>
          <ul className="rows">
            {snapshot.events.map((event) => (
              <li className="row" key={event.id}>
                <div>
                  <span className="row-title">{event.text}</span>
                  <p className="row-meta">{projectName(snapshot, event.projectId)}</p>
                </div>
                <div className="row-side">
                  <span className={`num ${event.kind === "review" ? "t-attention" : "t-mute"}`}>
                    {event.at}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <div className="hints" aria-hidden="true">
          <span className="hints-item">
            <span className="key">A</span> onayla
          </span>
          <span className="hints-item">
            <span className="key">↵</span> incele
          </span>
          <span className="hints-item">
            <span className="key">Esc</span> geri
          </span>
        </div>
      </Sheet>
    </div>
  );
}
