import { useEffect, useRef, useState } from "react";
import { ArrowUp, FileText, Image, Paperclip, X } from "lucide-react";
import type { Attachment, ChatPanelProps } from "../../api/types";

type Phase = ChatPanelProps["project"]["phase"];

const statusLabel: Record<Phase, string> = {
  running: "Çalışıyor",
  waiting: "Senden cevap bekliyor",
  paused: "Duraklatıldı",
  done: "Proje tamamlandı",
};

const statusDot: Record<Phase, string | null> = {
  running: "is-working",
  waiting: "is-waiting",
  paused: "",
  done: null,
};

const placeholder: Record<Phase, string> = {
  waiting: "Cevabını yaz…",
  done: "Devam etmek için yaz…",
  paused: "Notunu yaz…",
  running: "Mirza'ya bir not bırak…",
};

const hint: Record<Phase, string> = {
  waiting: "Cevabın Mirza'yı yeniden başlatır.",
  done: "Devam etmek istersen yaz; kaldığı yerden açar.",
  paused: "Notun işi durdurmaz, plana eklenir.",
  running: "Notun işi durdurmaz, plana eklenir.",
};

export function ChatPanel({ project, onSend, busy, wide, onClose }: ChatPanelProps) {
  const [text, setText] = useState("");
  const [files, setFiles] = useState<Attachment[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [project.id, project.chat.length]);

  const canSend = !busy && (text.trim().length > 0 || files.length > 0);

  const send = () => {
    if (!canSend) return;
    onSend(text.trim(), files);
    setText("");
    setFiles([]);
  };

  const addFiles = (list: FileList | null) => {
    if (!list || list.length === 0) return;
    const next: Attachment[] = Array.from(list).map((file) => ({
      id: crypto.randomUUID(),
      name: file.name,
      kind: file.type.startsWith("image/") ? "image" : "file",
    }));
    setFiles((prev) => [...prev, ...next]);
  };

  const dot = statusDot[project.phase];

  return (
    <aside className={wide ? "chat is-wide" : "chat"}>
      <div className="chat-head">
        <div className="desk-avatar" aria-hidden="true">
          M
        </div>
        <div className="chat-who">
          <div className="chat-name">Mirza</div>
          <div className="chat-status">
            {dot !== null ? (
              <span className={`status-dot${dot ? ` ${dot}` : ""}`} />
            ) : null}
            <span>
              {statusLabel[project.phase]} · {project.name}
              {wide ? ` · ${project.days} gün` : ""}
            </span>
          </div>
        </div>
        {onClose ? (
          <div className="chat-actions">
            <button
              type="button"
              className="icon-btn"
              onClick={onClose}
              title="Kapat"
              aria-label="Kapat"
            >
              <X size={16} strokeWidth={1.8} />
            </button>
          </div>
        ) : null}
      </div>

      <div className="chat-scroll" ref={scrollRef}>
        {project.chat.length === 0 ? (
          <div className="chat-empty">
            <p>Mirza henüz yazmadı.</p>
            <p>İş başlayınca buradan özet geçer.</p>
          </div>
        ) : (
          project.chat.map((m) => (
            <div
              key={m.id}
              className={`msg${m.from === "user" ? " is-user" : ""}`}
            >
              <div className="msg-body">{m.text}</div>
              {m.attachments && m.attachments.length > 0 ? (
                <div className="msg-attachments">
                  {m.attachments.map((a) => (
                    <span key={a.id} className="attach-chip">
                      {a.kind === "image" ? (
                        <Image size={12} strokeWidth={1.8} />
                      ) : (
                        <FileText size={12} strokeWidth={1.8} />
                      )}
                      {a.name}
                    </span>
                  ))}
                </div>
              ) : null}
              <div className="msg-meta">{m.at}</div>
            </div>
          ))
        )}
      </div>

      <div className="composer">
        {files.length > 0 ? (
          <div className="msg-attachments">
            {files.map((a) => (
              <button
                key={a.id}
                type="button"
                className="attach-chip"
                onClick={() =>
                  setFiles((prev) => prev.filter((f) => f.id !== a.id))
                }
                title="Kaldır"
                aria-label={`${a.name} ekini kaldır`}
              >
                {a.kind === "image" ? (
                  <Image size={12} strokeWidth={1.8} />
                ) : (
                  <FileText size={12} strokeWidth={1.8} />
                )}
                {a.name}
                <X size={12} strokeWidth={1.8} />
              </button>
            ))}
          </div>
        ) : null}

        <div className="composer-box">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/*,.pdf,.txt,.md,.doc,.docx"
            hidden
            onChange={(e) => {
              addFiles(e.currentTarget.files);
              e.currentTarget.value = "";
            }}
          />
          <button
            type="button"
            className="icon-btn"
            onClick={() => fileInputRef.current?.click()}
            title="Dosya ekle"
            aria-label="Dosya ekle"
          >
            <Paperclip size={15} strokeWidth={1.8} />
          </button>
          <textarea
            className="composer-input"
            rows={1}
            value={text}
            placeholder={placeholder[project.phase]}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
          />
          <button
            type="button"
            className="send-btn"
            onClick={send}
            disabled={!canSend}
            title="Gönder"
            aria-label="Gönder"
          >
            <ArrowUp size={15} strokeWidth={1.8} />
          </button>
        </div>

        <div className="composer-hint">
          {busy ? "Gönderiliyor…" : hint[project.phase]}
        </div>
      </div>
    </aside>
  );
}
