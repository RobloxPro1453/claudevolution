import { useEffect, useState } from "react";
import type { KeyboardEvent } from "react";
import type { Snapshot, Task, TaskStatus, Verdict, ViewProps } from "../api/types";
import { client } from "../api/client";
import { PageHead } from "../components/common/PageHead";
import { Sheet } from "../components/common/Sheet";

const statusInfo: Record<TaskStatus, { label: string; tone: string }> = {
  queued: { label: "Sırada", tone: "t-mute" },
  running: { label: "Sürüyor", tone: "t-mute" },
  review: { label: "Onay bekliyor", tone: "t-attention" },
  done: { label: "Tamamlandı", tone: "t-mute" },
  rejected: { label: "Reddedildi", tone: "t-attention" },
};

function engineName(snapshot: Snapshot, task: Task): string {
  return snapshot.engines.find((e) => e.id === task.engineId)?.name ?? "Motor yok";
}

function projectName(snapshot: Snapshot, projectId: string): string {
  return snapshot.projects.find((p) => p.id === projectId)?.name ?? "Proje";
}

export function TaskView({ snapshot, onSnapshot, navigate, toast }: ViewProps) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const task =
    snapshot.tasks.find((t) => t.id === snapshot.selectedTaskId) ??
    snapshot.tasks.find((t) => t.status === "review") ??
    snapshot.tasks[0];

  useEffect(() => {
    setNote("");
  }, [task?.id]);

  if (!task) {
    return (
      <div className="page">
        <Sheet index="03" kicker="Görev">
          <div className="empty">
            <h3 className="empty-title">Bugün görev yok.</h3>
            <button className="btn" onClick={() => navigate("brief")}>
              Brief aç
            </button>
          </div>
        </Sheet>
      </div>
    );
  }

  const reviews = snapshot.tasks.filter((t) => t.status === "review");
  const others = reviews.filter((t) => t.id !== task.id);
  const status = statusInfo[task.status];
  const passed = task.checks.filter((check) => check.ok).length;

  const openTask = (taskId: string) => {
    void client.openTask(taskId).then(onSnapshot);
  };

  const submitReview = (verdict: Verdict) => {
    if (busy) return;
    setBusy(true);
    void client
      .reviewTask(task.id, verdict, note)
      .then((next) => {
        onSnapshot(next);
        setNote("");
        toast(
          verdict === "approve"
            ? `${task.id} onaylandı.`
            : `${task.id} reddedildi; not motora iletildi.`,
          true,
        );
      })
      .finally(() => setBusy(false));
  };

  const stepReview = (delta: 1 | -1) => {
    if (reviews.length === 0) return;
    const current = reviews.findIndex((t) => t.id === task.id);
    const target =
      current === -1
        ? reviews[delta === 1 ? 0 : reviews.length - 1]
        : reviews[(current + delta + reviews.length) % reviews.length];
    if (target) openTask(target.id);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target instanceof HTMLTextAreaElement) return;
    if (event.target instanceof HTMLInputElement) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;

    const key = event.key.toLowerCase();

    if (task.status === "review" && (key === "a" || key === "r")) {
      event.preventDefault();
      submitReview(key === "a" ? "approve" : "reject");
      return;
    }

    if (key === "j" || key === "k") {
      event.preventDefault();
      stepReview(key === "j" ? 1 : -1);
    }
  };

  return (
    <div className="page" onKeyDown={onKeyDown} tabIndex={-1}>
      <Sheet index="03" kicker="Görev">
        <PageHead
          title={task.title}
          lede={task.summary}
          meta={
            <>
              <span>
                {projectName(snapshot, task.projectId)} ·{" "}
                <span className="num">{task.id}</span> · {engineName(snapshot, task)}
              </span>
              <span>
                <span className="num">{task.requestedAt}</span> geldi
              </span>
              <span className={status.tone}>{status.label}</span>
            </>
          }
        />

        {task.checks.length > 0 ? (
          <section className="section" aria-labelledby="task-checks-title">
            <div className="section-head">
              <h2 className="section-title" id="task-checks-title">
                Kontroller
              </h2>
              <span className="section-note num">
                {passed} / {task.checks.length} geçti
              </span>
            </div>
            <ul className="checks">
              {task.checks.map((check) => (
                <li className="check" key={check.label}>
                  <span>{check.label}</span>
                  <span className={`check-state ${check.ok ? "t-ok" : "t-attention"}`}>
                    {check.ok ? "Geçti" : "Kaldı"}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section className="section" aria-labelledby="task-files-title">
          <div className="section-head">
            <h2 className="section-title" id="task-files-title">
              Değişen dosyalar
            </h2>
          </div>
          {task.files.length === 0 ? (
            <p className="row-meta">Motor henüz dosya değiştirmedi.</p>
          ) : (
            task.files.map((file) => (
              <div className="diff diff-file" key={file.path}>
                <div className="diff-head">
                  <code>{file.path}</code>
                  <span className="diff-count num">
                    +{file.additions} −{file.deletions}
                  </span>
                </div>
                {file.lines.map((line, index) => (
                  <div
                    className={
                      line.kind === "add"
                        ? "dline dline--add"
                        : line.kind === "del"
                          ? "dline dline--del"
                          : "dline"
                    }
                    key={`${file.path}-${index}`}
                  >
                    <span className="dline-sign" aria-hidden="true">
                      {line.kind === "add" ? "+" : line.kind === "del" ? "−" : " "}
                    </span>
                    <span className="dline-text">{line.text || " "}</span>
                  </div>
                ))}
              </div>
            ))
          )}
        </section>

        <section className="section" aria-labelledby="task-notes-title">
          <div className="section-head">
            <h2 className="section-title" id="task-notes-title">
              Notlar
            </h2>
          </div>
          {task.comments.length === 0 ? (
            <p className="row-meta">Henüz not yok.</p>
          ) : (
            task.comments.map((comment) => (
              <div className="comment" key={comment.id}>
                <div className="comment-meta">
                  <span>{comment.author}</span>
                  <span className="num">{comment.at}</span>
                </div>
                <p className="comment-text">{comment.text}</p>
              </div>
            ))
          )}
          {task.status === "review" ? (
            <div className="field">
              <label className="field-label" htmlFor="task-note">
                Reddetmeden önce bir not bırak (isteğe bağlı)
              </label>
              <textarea
                id="task-note"
                className="input input--area"
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            </div>
          ) : null}
        </section>

        {reviews.length > 1 ? (
          <section className="section" aria-labelledby="task-other-title">
            <div className="section-head">
              <h2 className="section-title" id="task-other-title">
                Diğer kararlar
              </h2>
            </div>
            <ul className="rows">
              {others.map((other) => (
                <li className="row" key={other.id}>
                  <div>
                    <span className="row-title">{other.title}</span>
                    <p className="row-meta">
                      {projectName(snapshot, other.projectId)} · {other.id} ·{" "}
                      {engineName(snapshot, other)}
                    </p>
                  </div>
                  <div className="row-side">
                    <button className="btn btn--quiet" onClick={() => openTask(other.id)}>
                      Aç
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {task.status === "review" ? (
          <div className="task-actions">
            <p className="task-actions-note">
              Onaylamak işi projeye işler; yanlışsa geri alabilirsin.
            </p>
            <div className="btn-row">
              <button
                className="btn btn--danger"
                disabled={busy}
                onClick={() => submitReview("reject")}
              >
                Reddet
              </button>
              <button
                className="btn btn--primary"
                disabled={busy}
                onClick={() => submitReview("approve")}
              >
                Onayla
              </button>
            </div>
          </div>
        ) : (
          <p className="settings-note">Bu görev kapandı; geçmiş kayıtta duruyor.</p>
        )}

        <div className="hints" aria-hidden="true">
          <span className="hints-item">
            <span className="key">A</span> onayla
          </span>
          <span className="hints-item">
            <span className="key">R</span> reddet
          </span>
          <span className="hints-item">
            <span className="key">J/K</span> gezin
          </span>
        </div>
      </Sheet>
    </div>
  );
}
