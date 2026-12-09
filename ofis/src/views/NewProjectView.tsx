import { useEffect, useState } from "react";
import { Check, X } from "lucide-react";
import type { NewProjectInput, NewProjectWizardProps } from "../api/types";

interface Choice {
  label: string;
  note: string;
}

const audienceChoices: Choice[] = [
  { label: "Sadece ben", note: "Tek elle, hızlı kullanım" },
  { label: "Küçük ekip", note: "2–10 kişi, ortak görevler" },
  { label: "Müşteriler", note: "Dışarıya açık, daha çok kontrol" },
];

const scopeChoices: Choice[] = [
  { label: "Tek ekran, tek iş", note: "En küçük çalışan dilim" },
  { label: "Liste ve detay", note: "Kayıtları gez, birini aç" },
  { label: "Panel ve rapor", note: "Sayılar, grafikler, dışa aktarma" },
];

const turkishLetters: Record<string, string> = {
  ç: "c",
  ğ: "g",
  ı: "i",
  ö: "o",
  ş: "s",
  ü: "u",
};

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[çğıöşü]/g, (letter) => turkishLetters[letter] ?? letter)
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export function NewProjectWizard({ engines, onClose, onCreate }: NewProjectWizardProps) {
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [path, setPath] = useState("~/projeler/");
  const [pathTouched, setPathTouched] = useState(false);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const canNext =
    step === 0
      ? name.trim().length > 0
      : step === 1
        ? Boolean(answers.kitle)
        : step === 2
          ? Boolean(answers.kapsam)
          : step === 3
            ? Boolean(answers.motor)
            : true;

  const pick = (key: string, value: string) => {
    setAnswers((current) => ({ ...current, [key]: value }));
  };

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    const input: NewProjectInput = {
      name: name.trim(),
      path: path.trim(),
      answers,
      note: note.trim() || undefined,
    };
    try {
      await onCreate(input);
    } catch {
      setBusy(false);
    }
  };

  const choices = (items: Choice[], key: string) => (
    <div className="choice-grid">
      {items.map((item) => {
        const picked = answers[key] === item.label;
        return (
          <button
            key={item.label}
            type="button"
            className={`choice-card${picked ? " is-picked" : ""}`}
            aria-pressed={picked}
            onClick={() => pick(key, item.label)}
          >
            <span className="choice-check">{picked ? <Check size={12} strokeWidth={1.8} /> : null}</span>
            <div>
              <div className="choice-label">{item.label}</div>
              <div className="choice-note">{item.note}</div>
            </div>
          </button>
        );
      })}
    </div>
  );

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="wizard" role="dialog" aria-modal="true" aria-label="Yeni proje">
        <div className="wizard-head">
          <span className="wizard-brand">
            <span className="brand-mark" aria-hidden="true" />
            Yeni proje
          </span>
          <div className="wizard-dots">
            {Array.from({ length: 5 }, (_, index) => (
              <span key={index} className={`dot${index <= step ? " is-on" : ""}`} />
            ))}
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Kapat">
            <X size={16} strokeWidth={1.8} />
          </button>
        </div>

        <div className="wizard-step" key={step}>
          {step === 0 ? (
            <>
              <h2 className="wizard-question">Yeni bir iş açalım.</h2>
              <p className="wizard-sub">
                Adı ve klasörü ver; üç soruda kapsamı çıkarıp işi başlatayım.
              </p>

              <label className="field">
                <span className="field-label">Proje adı</span>
                <input
                  className="input"
                  value={name}
                  autoFocus
                  placeholder="örn. Saha 2"
                  onChange={(event) => {
                    const value = event.target.value;
                    setName(value);
                    if (!pathTouched) setPath(`~/projeler/${slugify(value)}`);
                  }}
                />
              </label>

              <label className="field">
                <span className="field-label">Klasör</span>
                <input
                  className="input"
                  value={path}
                  onChange={(event) => {
                    setPathTouched(true);
                    setPath(event.target.value);
                  }}
                />
              </label>

              <p className="wizard-note">Klasör yoksa oluşturulur; ilk commit'i Mirza atar.</p>
            </>
          ) : null}

          {step === 1 ? (
            <>
              <h2 className="wizard-question">Bu işi kim kullanacak?</h2>
              {choices(audienceChoices, "kitle")}
            </>
          ) : null}

          {step === 2 ? (
            <>
              <h2 className="wizard-question">İlk sürümde ne görünsün?</h2>
              {choices(scopeChoices, "kapsam")}
            </>
          ) : null}

          {step === 3 ? (
            <>
              <h2 className="wizard-question">Hangi motor başlasın?</h2>
              <div className="choice-grid">
                {engines.map((engine) => {
                  const picked = answers.motor === engine.name;
                  return (
                    <button
                      key={engine.id}
                      type="button"
                      className={`choice-card${picked ? " is-picked" : ""}`}
                      aria-pressed={picked}
                      onClick={() => pick("motor", engine.name)}
                    >
                      <span className="choice-check">
                        {picked ? <Check size={12} strokeWidth={1.8} /> : null}
                      </span>
                      <div>
                        <div className="choice-label">{engine.name}</div>
                        <div className="choice-note">{engine.vendor}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          ) : null}

          {step === 4 ? (
            <>
              <h2 className="wizard-question">Eklemek istediğin bir şey var mı?</h2>

              <div className="field">
                <span className="field-label">Özet</span>
                <span className="hint-line">Proje: {name.trim()}</span>
                <span className="hint-line">Klasör: {path.trim()}</span>
                <span className="hint-line">Kim kullanacak: {answers.kitle}</span>
                <span className="hint-line">İlk sürüm: {answers.kapsam}</span>
                <span className="hint-line">Motor: {answers.motor}</span>
              </div>

              <label className="field">
                <span className="field-label">Ek not</span>
                <textarea
                  className="input input--area"
                  value={note}
                  placeholder="Örn. müşteri imzası şart, fotoğraf sonradan eklenebilsin…"
                  onChange={(event) => setNote(event.target.value)}
                />
              </label>
            </>
          ) : null}
        </div>

        <div className="wizard-foot">
          <button
            className="btn btn--ghost"
            onClick={() => (step === 0 ? onClose() : setStep(step - 1))}
          >
            {step === 0 ? "Vazgeç" : "Geri"}
          </button>
          <span className="wizard-note">Adım {step + 1} / 5</span>
          {step < 4 ? (
            <button className="btn btn--primary" disabled={!canNext} onClick={() => setStep(step + 1)}>
              Devam
            </button>
          ) : (
            <button className="btn btn--primary" disabled={busy} onClick={() => void submit()}>
              {busy ? "Kuruluyor…" : "Projeyi başlat"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
