import type { ReactNode } from "react";

interface PageHeadProps {
  title: ReactNode;
  lede?: ReactNode;
  meta?: ReactNode;
}

export function PageHead({ title, lede, meta }: PageHeadProps) {
  return (
    <header>
      <h1 className="page-title">{title}</h1>
      {lede ? <p className="page-lede">{lede}</p> : null}
      {meta ? <div className="page-meta">{meta}</div> : null}
      <div className="page-rule" />
    </header>
  );
}
