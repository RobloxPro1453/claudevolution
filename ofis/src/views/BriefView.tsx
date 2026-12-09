import { useState } from "react";
import type { BriefQuestion, BriefState, Snapshot, ViewProps } from "../api/types";
import { client } from "../api/client";
import { PageHead } from "../components/common/PageHead";
import { Sheet } from "../components/common/Sheet";

function projectName(snapshot: Snapshot, projectId: string): string {
  return snapshot.projects.find((project) => project.id === projectId)?.name ?? "Proje";
}

function answerLabel(question: BriefQuestion): string {
  return question.options.find((option) => option.id === question.answer)?.label ?? question.answer ?? "";
}

export function BriefView({ snapshot, onSnapshot, navigate, toast }: ViewProps) {
  const [name, setName] = useState("");
  const [mode, setMode] = useState<"new" | "adopt">("new");
  const [busy, setBusy] = useState(false);
  const [reopenId, setReopenId] = useState<string | null>(null);

  const brief =
    snapshot.brief && snapshot.brief.projectId === snapshot.activeProjectId
      ? snapshot.brief
      : null;

  const questions = brief?.questions ?? [];
  const firstOpen = questions.find((question) => !question.answer);
  const current = reopenId
    ? questions.find((question) => question.id === reopenId) ?? firstOpen
    : firstOpen;

  const start = () => {
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    void client
      .startProject(trimmed, mode)
      .then((next) => {
        onSnapshot(next);
        toast(`'${trimmed}' için brief açıldı.`);
      })
      .finally(() => setBusy(false));
  };

  const answer = (questionId: string, optionId: string) => {
    void client.answerQuestion(questionId, optionId).then((next) => {
      onSnapshot(next);
      setReopenId(null);
    });
  };

  const toggle = (itemId: string) => {
    void client.toggleScope(itemId).then(onSnapshot);
  };

  const lock = () => {
    if (busy) return;
    setBusy(true);
    void client
      .lockBrief()
      .then((next) => {
        onSnapshot(next);
        toast("Brief kilitlendi; ilk görev Codex'e verildi.");
        navigate("today");
      })
      .finally(() => setBusy(false));
  };

  const renderStart = () => (
    <>
      <PageHead
        title="Yeni işi tarif et."
        lede="Proje adını yaz; üç soruda kapsamı çıkaralım. Kilitlenene kadar her cevap değişebilir."
      />
      <div className="field">
        <label className="field-label" htmlFor="brief-project-name">
          Proje adı
        </label>
        <input
          className="input"
          id="brief-project-name"
          placeholder="örn. Saha 2"
          value={name}
          autoComplete="off"
          onChange={(event) => setName(event.target.value)}
        />
      </div>
      <div className="choices" role="radiogroup" aria-label="Proje türü">
        <button
          type="button"
          role="radio"
          aria-checked={mode === "new"}
          className={`choice${mode === "new" ? " is-picked" : ""}`}
          onClick={() => setMode("new")}
        >
          <span className="choice-mark" aria-hidden="true" />
          <div>
            <div className="choice-label">Sıfırdan yeni proje</div>
            <div className="choice-note">Boş klasör, ilk sürüm</div>
          </div>
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={mode === "adopt"}
          className={`choice${mode === "adopt" ? " is-picked" : ""}`}
          onClick={() => setMode("adopt")}
        >
          <span className="choice-mark" aria-hidden="true" />
          <div>
            <div className="choice-label">Var olan projeyi devral</div>
            <div className="choice-note">Kod okunur, kapsam çalışan koddan çıkarılır</div>
          </div>
        </button>
      </div>
      <div className="btn-row">
        <button className="btn btn--primary" disabled={!name.trim() || busy} onClick={start}>
          Brief'i aç
        </button>
      </div>
    </>
  );

  const renderQuestion = (state: BriefState, question: BriefQuestion) => {
    const stepNumber = state.questions.indexOf(question) + 1;
    const answered = state.questions.filter(
      (item) => item.answer && item.id !== question.id,
    );

    return (
      <>
        <PageHead
          title={question.text}
          lede={
            <>
              {projectName(snapshot, state.projectId)} · Adım {stepNumber} / 3 · Kilitlenene
              kadar değişebilir.
            </>
          }
        />
        <div className="step-line" aria-hidden="true">
          {[0, 1, 2].map((dot) => (
            <span
              key={dot}
              className={`step-dot${
                dot < stepNumber - 1 ? " is-on" : dot === stepNumber - 1 ? " is-now" : ""
              }`}
            />
          ))}
        </div>
        {answered.length > 0 ? (
          <ul className="answers">
            {answered.map((item) => (
              <li className="answer" key={item.id}>
                <span>
                  {item.text} — <span className="t-mute">{answerLabel(item)}</span>
                </span>
                <button type="button" onClick={() => setReopenId(item.id)}>
                  değiştir
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="choices" role="radiogroup" aria-label={question.text}>
          {question.options.map((option) => (
            <button
              type="button"
              role="radio"
              aria-checked={question.answer === option.id}
              key={option.id}
              className={`choice${question.answer === option.id ? " is-picked" : ""}`}
              onClick={() => answer(question.id, option.id)}
            >
              <span className="choice-mark" aria-hidden="true" />
              <div>
                <div className="choice-label">{option.label}</div>
                {option.note ? <div className="choice-note">{option.note}</div> : null}
              </div>
            </button>
          ))}
        </div>
      </>
    );
  };

  const renderScope = (state: BriefState) => {
    const first = state.scope.filter((item) => item.selected);
    const later = state.scope.filter((item) => !item.selected);

    const group = (title: string, items: BriefState["scope"]) => (
      <div className="scope-group" key={title}>
        <div className="scope-group-head">
          <span className="scope-group-title">{title}</span>
          <span className="scope-group-note">
            <span className="num">{items.length}</span> madde
          </span>
        </div>
        <div className="scope">
          {items.map((item) => (
            <button
              type="button"
              key={item.id}
              aria-pressed={item.selected}
              className={`scope-item${item.selected ? " is-on" : ""}`}
              onClick={() => toggle(item.id)}
            >
              <span className="scope-check" aria-hidden="true" />
              <div>
                <div className="scope-label">{item.label}</div>
                {item.note ? <div className="scope-note">{item.note}</div> : null}
              </div>
            </button>
          ))}
        </div>
      </div>
    );

    return (
      <>
        <PageHead
          title="Kapsamı kilitle."
          lede="İşaretli maddeler ilk sürüme girer. Kalanlar sonraki turlara kalır; kilitlendikten sonra değişmez."
        />
        {group("İlk sürüm", first)}
        {group("Sonraki turlar", later)}
        <div className="task-actions">
          <span className="task-actions-note">Seçili işler ilk sürüme girer.</span>
          <div className="btn-row">
            <button className="btn btn--primary" disabled={busy} onClick={lock}>
              Kilitle ve başlat
            </button>
          </div>
        </div>
      </>
    );
  };

  const renderLocked = (state: BriefState) => {
    const selected = state.scope.filter((item) => item.selected);

    return (
      <>
        <PageHead
          title={`${projectName(snapshot, state.projectId)} brief'i kilitli.`}
          lede="Bu brief ile çalışılıyor. Kapsamı değiştirmek için görevi reddedip not bırak."
        />
        <ul className="rows">
          {selected.map((item) => (
            <li className="row" key={item.id}>
              <div>
                <span className="row-title">{item.label}</span>
                {item.note ? <p className="row-meta">{item.note}</p> : null}
              </div>
              <div className="row-side">
                <span className="t-mute">ilk sürüm</span>
              </div>
            </li>
          ))}
        </ul>
        <div className="btn-row">
          <button className="btn" onClick={() => navigate("task")}>
            Görevlere git
          </button>
        </div>
      </>
    );
  };

  return (
    <div className="page">
      <Sheet index="02" kicker="Brief">
        {!brief
          ? renderStart()
          : brief.locked
            ? renderLocked(brief)
            : brief.step === 3 || !current
              ? renderScope(brief)
              : renderQuestion(brief, current)}
      </Sheet>
    </div>
  );
}
