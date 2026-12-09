import { useEffect, useRef, useState } from "react";
import type { GeneralChatDrawerProps } from "../../api/types";

function formatAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("tr-TR", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit"
  });
}

export function GeneralChatDrawer({ open, rules, onClose, onSend }: GeneralChatDrawerProps) {
  const [text, setText] = useState("");
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const trimmed = text.trim();

  const submit = () => {
    if (!trimmed) return;
    onSend(trimmed);
    setText("");
  };

  return (
    <>
      <div
        className="drawer-backdrop"
        role="presentation"
        onMouseDown={() => onClose()}
      />
      <aside className="drawer" role="dialog" aria-modal="true" aria-labelledby="office-chat-title">
        <div className="drawer-head">
          <div>
            <h2 className="panel-title" id="office-chat-title">Ofis sohbeti</h2>
            <p className="small muted" style={{ marginTop: 2 }}>Tüm projeler için geçerli kurallar</p>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            Kapat
          </button>
        </div>

        <div className="drawer-body stack">
          <p className="small secondary">
            Kuralı doğal dille yaz. Örneğin "Büyük veri dosyalarını repoya ekleme, önce örnekle göster."
            Yazdığın kural bütün projelerdeki ajanlara iletilir.
          </p>

          {rules.length === 0 ? (
            <div className="empty">Henüz kural yok. İlk kuralı aşağıdan yaz.</div>
          ) : (
            <div className="panel">
              <div className="list">
                {rules.map((rule) => (
                  <div className="list-row" key={rule.id}>
                    <div className="list-main">
                      <div className="list-title">{rule.text}</div>
                      <div className="list-sub">{formatAt(rule.at)}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="drawer-foot">
          <div className="stack" style={{ gap: 8 }}>
            <label className="label" htmlFor="office-rule">Yeni kural</label>
            <textarea
              id="office-rule"
              ref={inputRef}
              className="textarea"
              value={text}
              placeholder="Örneğin: Her teslimden önce kısa bir değişiklik özeti yaz."
              onChange={(event) => setText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
                  event.preventDefault();
                  submit();
                }
              }}
            />
            <div className="row">
              <span className="hint grow">Ctrl + Enter ile kaydet</span>
              <button
                type="button"
                className="btn btn-primary"
                onClick={submit}
                disabled={!trimmed}
              >
                Kuralı kaydet
              </button>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
