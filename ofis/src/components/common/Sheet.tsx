import type { ReactNode } from "react";

interface SheetProps {
  /** Sol kenar boşluğundaki büyük dizgi numarası, ör. "01". */
  index: string;
  /** Numaranın altındaki tek kelimelik bölüm adı. */
  kicker: string;
  children: ReactNode;
}

export function Sheet({ index, kicker, children }: SheetProps) {
  return (
    <div className="sheet">
      <div className="sheet-margin" aria-hidden="true">
        <div className="sheet-index">{index}</div>
        <div className="sheet-kicker">{kicker}</div>
      </div>
      <div className="sheet-body">{children}</div>
    </div>
  );
}
