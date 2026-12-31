import { useId, useState, type CSSProperties, type ReactNode } from "react";

export function LibrarySection({
  title,
  button,
  action,
  children,
}: {
  title: string;
  button: CSSProperties;
  action?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  const [expanded, setExpanded] = useState(true);
  return (
    <section aria-label={title} style={{ borderBottom: button.border, paddingBottom: 8, minWidth: 0 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={id}
          onClick={() => setExpanded(!expanded)}
          style={{ ...button, flex: 1, textAlign: "start", fontWeight: 700, paddingInline: 4, border: 0 }}
        >
          <span aria-hidden="true" style={{ marginInlineEnd: 6 }}>
            {expanded ? "▾" : "▸"}
          </span>
          {title}
        </button>
        {action}
      </div>
      <div id={id} hidden={!expanded} style={expanded ? { display: "grid", gap: 5 } : undefined}>
        {children}
      </div>
    </section>
  );
}
