import type { StateGateProps } from "../../api/types";

const SKELETON_WIDTHS = ["42%", "100%", "94%", "68%"];

export function StateGate({ loading, error, empty, emptyText, onRetry, children }: StateGateProps) {
  if (loading) {
    return (
      <div className="stack" role="status" aria-label="Yükleniyor">
        {SKELETON_WIDTHS.map((width, index) => (
          <div
            key={width}
            className="skeleton"
            style={{ width, height: index === 0 ? 16 : 12 }}
          />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="error-box" role="alert">
        <div className="stack" style={{ gap: 10 }}>
          <div>
            <div className="strong">Bir sorun oldu</div>
            <div className="small" style={{ marginTop: 4 }}>{error}</div>
          </div>
          {onRetry ? (
            <button
              type="button"
              className="btn btn-sm"
              onClick={onRetry}
              style={{ alignSelf: "flex-start" }}
            >
              Yeniden dene
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  if (empty) {
    return <div className="empty">{emptyText ?? "Gösterilecek içerik yok."}</div>;
  }

  return <>{children}</>;
}
