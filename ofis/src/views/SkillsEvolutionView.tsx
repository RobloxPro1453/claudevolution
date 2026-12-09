import { useMemo, useRef, useState } from "react";
import type { ChangeEvent, DragEvent } from "react";
import type { ArchiveEntry, EvolutionRound, Skill, ViewProps } from "../api/types";
import { client } from "../api/client";
import { StateGate } from "../components/common/StateGate";

type TabId = "skills" | "evolution" | "archive";

const TABS: Array<{ id: TabId; label: string }> = [
  { id: "skills", label: "Yetenekler" },
  { id: "evolution", label: "Verim Laboratuvarı" },
  { id: "archive", label: "Arşiv ve Geri Alma" }
];

const DEFAULT_CATEGORIES = ["genel", "tasarım", "geliştirme", "test", "dokümantasyon", "süreç"];

const ARCHIVE_KINDS: Record<ArchiveEntry["kind"], { label: string; badge: string }> = {
  setting: { label: "Ayar", badge: "badge-cobalt" },
  doc: { label: "Belge", badge: "badge-warn" },
  evolution: { label: "Evrim", badge: "badge-ok" }
};

function scorePercent(score: number): number {
  const pct = score <= 1 ? score * 100 : score;
  if (!Number.isFinite(pct)) return 0;
  return Math.max(0, Math.min(100, Math.round(pct)));
}

function scoreTone(pct: number): string {
  if (pct >= 80) return "badge-ok";
  if (pct >= 55) return "badge-warn";
  return "badge-err";
}

function barTone(pct: number): string {
  if (pct >= 80) return "ok";
  if (pct >= 55) return "warn";
  return "err";
}

function formatDelta(value: number): string {
  if (!Number.isFinite(value)) return "0%";
  const rounded = Math.round(value * 10) / 10;
  const abs = Math.abs(rounded);
  const body = Number.isInteger(abs) ? String(abs) : abs.toFixed(1);
  const sign = rounded > 0 ? "+" : rounded < 0 ? "-" : "";
  return `${sign}${body}%`;
}

function deltaTone(value: number, goodWhenPositive: boolean): string {
  if (value === 0) return "";
  return (value > 0) === goodWhenPositive ? "badge-ok" : "badge-err";
}

function formatDate(value: string): string {
  const time = Date.parse(value);
  if (Number.isNaN(time)) return value;
  return new Date(time).toLocaleString("tr-TR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function timeValue(value: string): number {
  const time = Date.parse(value);
  return Number.isNaN(time) ? 0 : time;
}

function packageNameFromPath(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean);
  if (parts.length === 0) return "";
  const raw = parts.length > 1 ? parts[0] : parts[0].replace(/\.[^.]+$/, "");
  return raw.replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function SkillCard({ skill }: { skill: Skill }) {
  const pct = scorePercent(skill.score);

  return (
    <article className="panel">
      <div className="panel-head">
        <div className="grow">
          <div className="row-wrap">
            <span className="panel-title">{skill.name}</span>
            <span className="badge">{skill.category}</span>
          </div>
          <p className="list-sub">{skill.description}</p>
        </div>
        <span className={`badge ${scoreTone(pct)}`}>{pct}/100</span>
      </div>
      <div className="panel-body stack">
        <div className="score-row">
          <span className="muted">Kalite puanı</span>
          <div
            className="bar"
            role="progressbar"
            aria-label={`${skill.name} kalite puanı`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
          >
            <div className={`bar-fill ${barTone(pct)}`} style={{ width: `${pct}%` }} />
          </div>
          <span className="mono">{pct}</span>
        </div>
        <div className="row-wrap">
          {skill.triggers.length > 0 ? (
            skill.triggers.map((trigger) => (
              <span className="chip" key={trigger}>
                {trigger}
              </span>
            ))
          ) : (
            <span className="muted small">Tetikleyici tanımlı değil.</span>
          )}
        </div>
      </div>
    </article>
  );
}

function EvolutionCard({ round, latest }: { round: EvolutionRound; latest: boolean }) {
  return (
    <article className="panel">
      <div className="panel-head">
        <div className="grow">
          <div className="panel-title">{round.title}</div>
          <div className="mono small muted">{formatDate(round.at)}</div>
        </div>
        {latest ? <span className="badge badge-cobalt">En yeni tur</span> : null}
      </div>
      <div className="panel-body stack">
        <p className="secondary small">{round.note.trim() || "Bu tur için not girilmemiş."}</p>
        <div className="row-wrap">
          <span className={`badge ${deltaTone(round.delta.tokens, false)}`}>
            Token {formatDelta(round.delta.tokens)}
          </span>
          <span className={`badge ${deltaTone(round.delta.speed, true)}`}>
            Hız {formatDelta(round.delta.speed)}
          </span>
          <span className={`badge ${deltaTone(round.delta.firstTry, true)}`}>
            İlk deneme {formatDelta(round.delta.firstTry)}
          </span>
          <span className={`badge ${round.delta.bench ? "badge-ok" : "badge-warn"}`}>
            {round.delta.bench ? "bench yeşil" : "bench onayı yok"}
          </span>
        </div>
      </div>
    </article>
  );
}

export function SkillsEvolutionView(props: ViewProps) {
  const { snapshot, onSnapshot, toast } = props;

  const [tab, setTab] = useState<TabId>("skills");

  const [search, setSearch] = useState("");
  const [filterCategory, setFilterCategory] = useState("all");
  const [packageName, setPackageName] = useState("");
  const [packageCategory, setPackageCategory] = useState("genel");
  const [pickedPackage, setPickedPackage] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [addBusy, setAddBusy] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [rollbackBusyId, setRollbackBusyId] = useState<string | null>(null);
  const [rollbackError, setRollbackError] = useState<string | null>(null);

  const categoryOptions = useMemo(() => {
    const set = new Set<string>(["genel"]);
    for (const skill of snapshot.skills) {
      if (skill.category.trim()) set.add(skill.category);
    }
    if (set.size === 1) {
      for (const category of DEFAULT_CATEGORIES) set.add(category);
    }
    return Array.from(set);
  }, [snapshot.skills]);

  const filterCategories = useMemo(() => {
    const set = new Set<string>();
    for (const skill of snapshot.skills) {
      if (skill.category.trim()) set.add(skill.category);
    }
    return Array.from(set);
  }, [snapshot.skills]);

  const selectedCategory = categoryOptions.includes(packageCategory) ? packageCategory : "genel";

  const normalizedQuery = search.trim().toLocaleLowerCase("tr-TR");
  const filteredSkills = useMemo(() => {
    return snapshot.skills
      .filter((skill) => {
        if (filterCategory !== "all" && skill.category !== filterCategory) return false;
        if (!normalizedQuery) return true;
        const haystack = [skill.name, skill.category, skill.description, ...skill.triggers]
          .join(" ")
          .toLocaleLowerCase("tr-TR");
        return haystack.includes(normalizedQuery);
      })
      .sort((a, b) => scorePercent(b.score) - scorePercent(a.score));
  }, [snapshot.skills, filterCategory, normalizedQuery]);

  const rounds = useMemo(
    () => [...snapshot.evolution].sort((a, b) => timeValue(b.at) - timeValue(a.at)),
    [snapshot.evolution]
  );
  const benchGreen = rounds.filter((round) => round.delta.bench).length;
  const timeline = useMemo(
    () => [...snapshot.archive].sort((a, b) => timeValue(b.at) - timeValue(a.at)),
    [snapshot.archive]
  );

  const openPicker = () => {
    setAddError(null);
    fileInputRef.current?.click();
  };

  const applyPickedPath = (path: string) => {
    const derived = packageNameFromPath(path);
    if (derived) setPackageName(derived);
    setPickedPackage(path);
    setAddError(null);
  };

  const onPickFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    applyPickedPath(file.webkitRelativePath || file.name);
    event.target.value = "";
  };

  const onDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!dragOver) setDragOver(true);
  };

  const onDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragOver(false);
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragOver(false);
    const firstItem = event.dataTransfer.items?.[0];
    const entry = firstItem && typeof firstItem.webkitGetAsEntry === "function"
      ? firstItem.webkitGetAsEntry()
      : null;
    if (entry) {
      applyPickedPath(entry.name);
      return;
    }
    const file = event.dataTransfer.files?.[0];
    if (file) applyPickedPath(file.name);
  };

  const addSkill = async () => {
    const name = packageName.trim();
    if (!name || addBusy) return;
    setAddBusy(true);
    setAddError(null);
    try {
      const next = await client.addSkillPackage({ name, category: selectedCategory });
      onSnapshot(next);
      setPackageName("");
      setPickedPackage(null);
      setSearch("");
      setFilterCategory("all");
      toast("success", `Beceri eklendi: ${name}`);
    } catch (error) {
      const message = errorMessage(error);
      setAddError(message);
      toast("error", "Beceri eklenemedi.");
    } finally {
      setAddBusy(false);
    }
  };

  const rollback = async (entry: ArchiveEntry) => {
    if (rollbackBusyId) return;
    setRollbackBusyId(entry.id);
    setRollbackError(null);
    try {
      const next = await client.rollbackArchiveEntry(entry.id);
      onSnapshot(next);
      setConfirmId(null);
      toast("success", `Bu sürüme geri dönüldü: ${entry.title}. Mevcut hâl arşivlendi.`);
    } catch (error) {
      const message = errorMessage(error);
      setRollbackError(message);
      toast("error", "Arşivden geri dönülemedi.");
    } finally {
      setRollbackBusyId(null);
    }
  };

  return (
    <div className="view">
      <div className="view-head">
        <div>
          <h1 className="view-title">Yetenekler ve Evrim</h1>
          <p className="view-sub">
            Beceri kataloğu, verim laboratuvarı ve sıfır-silme arşivi aynı yerde. Arşivden geri dönüş
            mevcut hâli silmez, önce arşive ekler.
          </p>
        </div>
        <div className="row-wrap">
          <span className="badge">{snapshot.skills.length} beceri</span>
          <span className="badge">{snapshot.evolution.length} evrim turu</span>
          <span className="badge">{snapshot.archive.length} arşiv kaydı</span>
        </div>
      </div>

      <div className="view-tabs" role="tablist" aria-label="Yetenekler ve evrim bölümleri">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            className={tab === item.id ? "tab active" : "tab"}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "skills" ? (
        <div className="stack">
          <div className="panel">
            <div className="panel-head">
              <div>
                <div className="panel-title">Beceri ekle</div>
                <div className="muted small">Klasörü bırakın veya seçin; adı ve kategoriyi doğrulayıp kataloğa ekleyin.</div>
              </div>
              <span className="badge badge-cobalt">Sıfır-LLM kalite puanı</span>
            </div>
            <div className="panel-body grid grid-2">
              <div
                className="empty"
                role="group"
                onDragOver={onDragOver}
                onDragLeave={onDragLeave}
                onDrop={onDrop}
                aria-label="Beceri paketi bırakma alanı"
              >
                <p className="small">{dragOver ? "Bırakın, paket bilgisini okuyalım." : "Beceri klasörünü buraya sürükleyin."}</p>
                <p className="muted small">
                  {pickedPackage ? `Seçilen paket: ${pickedPackage}` : "Henüz paket seçilmedi; adı elle de girebilirsiniz."}
                </p>
                <button type="button" className="btn btn-sm" onClick={openPicker}>
                  Klasör seç
                </button>
                <input
                  ref={(element) => {
                    fileInputRef.current = element;
                    if (element) element.setAttribute("webkitdirectory", "");
                  }}
                  type="file"
                  className="visually-hidden"
                  tabIndex={-1}
                  aria-hidden="true"
                  onChange={onPickFile}
                />
              </div>

              <div className="stack">
                <div className="field">
                  <label className="label" htmlFor="skill-package-name">Beceri adı</label>
                  <input
                    id="skill-package-name"
                    className="input"
                    value={packageName}
                    placeholder="Örn. ceviri kalite kontrolü"
                    onChange={(event) => {
                      setPackageName(event.target.value);
                      setAddError(null);
                    }}
                  />
                </div>
                <div className="field">
                  <label className="label" htmlFor="skill-package-category">Kategori</label>
                  <select
                    id="skill-package-category"
                    className="select"
                    value={selectedCategory}
                    onChange={(event) => setPackageCategory(event.target.value)}
                  >
                    {categoryOptions.map((category) => (
                      <option key={category} value={category}>
                        {category}
                      </option>
                    ))}
                  </select>
                </div>
                {addError ? <div className="error-box small">{addError}</div> : null}
                <div className="row">
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => void addSkill()}
                    disabled={addBusy || packageName.trim().length === 0}
                    aria-busy={addBusy}
                  >
                    {addBusy ? "Ekleniyor" : "Beceri ekle"}
                  </button>
                  <span className="muted small">Eklenen beceri hemen listeye düşer.</span>
                </div>
              </div>
            </div>
          </div>

          <div className="panel">
            <div className="panel-body tight stack">
              <div className="row-wrap">
                <input
                  className="input grow"
                  value={search}
                  placeholder="Beceri ara: ad, açıklama veya tetikleyici"
                  aria-label="Beceri ara"
                  onChange={(event) => setSearch(event.target.value)}
                />
                <span className="badge">
                  {filteredSkills.length} / {snapshot.skills.length} beceri
                </span>
              </div>
              <div className="row-wrap">
                <button
                  type="button"
                  className={`chip chip-btn ${filterCategory === "all" ? "chip-on" : ""}`}
                  onClick={() => setFilterCategory("all")}
                >
                  Tümü
                </button>
                {filterCategories.map((category) => (
                  <button
                    key={category}
                    type="button"
                    className={`chip chip-btn ${filterCategory === category ? "chip-on" : ""}`}
                    onClick={() => setFilterCategory(category)}
                  >
                    {category}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <StateGate
            empty={filteredSkills.length === 0}
            emptyText={
              normalizedQuery || filterCategory !== "all"
                ? "Bu filtreye uyan beceri yok."
                : "Henüz beceri eklenmedi. Yukarıdan bir paket ekleyin."
            }
          >
            <div className="grid grid-2">
              {filteredSkills.map((skill) => (
                <SkillCard key={skill.id} skill={skill} />
              ))}
            </div>
          </StateGate>
        </div>
      ) : null}

      {tab === "evolution" ? (
        <div className="stack">
          <div className="row-wrap">
            <span className="badge">{rounds.length} tur</span>
            <span className={`badge ${benchGreen > 0 ? "badge-ok" : "badge-warn"}`}>
              {benchGreen} bench yeşil
            </span>
            {rounds[0] ? <span className="badge">Son tur: {rounds[0].title}</span> : null}
            <span className="muted small">Token düşüşü, hız ve ilk deneme artışı olumlu sayılır.</span>
          </div>

          <StateGate empty={rounds.length === 0} emptyText="Henüz evrim turu kaydedilmedi.">
            <div className="grid grid-2">
              {rounds.map((round, index) => (
                <EvolutionCard key={round.id} round={round} latest={index === 0} />
              ))}
            </div>
          </StateGate>
        </div>
      ) : null}

      {tab === "archive" ? (
        <div className="panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Arşiv ve geri alma</div>
              <div className="muted small">Eski ayar, belge ve evrim sürümleri silinmez; geri dönüş yeni bir arşiv kaydı bırakır.</div>
            </div>
            <span className="badge">{timeline.length} kayıt</span>
          </div>

          {rollbackError ? (
            <div className="panel-body tight">
              <div className="error-box small">{rollbackError}</div>
            </div>
          ) : null}

          <StateGate empty={timeline.length === 0} emptyText="Arşivde henüz kayıt yok.">
            <div className="list">
              {timeline.map((entry) => {
                const kind = ARCHIVE_KINDS[entry.kind];
                const confirming = confirmId === entry.id;
                const busy = rollbackBusyId === entry.id;

                return (
                  <div className="list-row" key={entry.id}>
                    <span className={`badge ${kind.badge}`}>{kind.label}</span>
                    <div className="list-main">
                      <div className="row-wrap">
                        <span className="list-title">{entry.title}</span>
                        <span className="mono small muted">{formatDate(entry.at)}</span>
                      </div>
                      <div className="list-sub">{entry.note}</div>
                      {confirming ? (
                        <div className="row-wrap" style={{ marginTop: "var(--space-2)" }}>
                          <span className="small secondary">Mevcut hâl arşivlenerek bu sürüme dönülecek.</span>
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            onClick={() => void rollback(entry)}
                            disabled={rollbackBusyId !== null}
                            aria-busy={busy}
                          >
                            {busy ? "Geri dönülüyor" : "Geri dön"}
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-ghost"
                            onClick={() => setConfirmId(null)}
                            disabled={busy}
                          >
                            Vazgeç
                          </button>
                        </div>
                      ) : null}
                    </div>
                    {confirming ? null : (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => {
                          setRollbackError(null);
                          setConfirmId(entry.id);
                        }}
                        disabled={rollbackBusyId !== null}
                      >
                        Bu sürüme geri dön
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </StateGate>
        </div>
      ) : null}
    </div>
  );
}
