import { useId, useState, type ComponentProps, type CSSProperties } from "react";

const paths = {
  duplicateFrame: "M8 8h12v12H8z M16 4H4v12",
  clearFrame: "M4 5h16v14H4z M8 15l8-6",
  deleteFrame: "M4 6h16 M9 6V3h6v3 M6 6l1 14h10l1-14 M10 10v6 M14 10v6",
  bringFront: "M3 16h18 M12 13V4m-4 4 4-4 4 4 M3 20h18",
  sendBack: "M3 4h18 M3 8h18 M12 11v9m-4-4 4 4 4-4",
  contain: "M3 4h18v16H3z M6 15l3-4 3 3 2-2 4 3 M16 8h.01",
  cover: "M3 4h18v16H3z M3 17l6-8 5 5 2-3 5 6 M16 8h.01",
  cropFrame: "M6 3v15h15 M3 6h15v15",
  more: "M5 12h.01 M12 12h.01 M19 12h.01",
  add: "M12 5v14 M5 12h14",
  library: "M3 4h18v16H3z M9 4v16",
  inspector: "M3 4h18v16H3z M15 4v16",
  undo: "M8 5l-5 5 5 5 M3 10h11a5 5 0 0 1 0 10h-3",
  redo: "M16 5l5 5-5 5 M21 10H10a5 5 0 0 0 0 10h3",
  help: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18 M9.5 9.5a2.5 2.5 0 1 1 4.2 1.8c-1.2.9-1.7 1.1-1.7 2.7 M12 17h.01",
  fitView: "M9 4H4v5 M15 4h5v5 M20 15v5h-5 M4 15v5h5 M8 8h8v8H8z",
  grid: "M4 4h16v16H4z M4 12h16 M12 4v16",
  fullView: "M9 4H4v5 M15 4h5v5 M20 15v5h-5 M4 15v5h5",
  snap: "M5 3v10a7 7 0 0 0 14 0V3h-5v10a2 2 0 0 1-4 0V3z M5 7h5 M14 7h5",
  preview: "M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6",
} as const;

export type Icon = keyof typeof paths;

export function IconButton({
  icon,
  label,
  reason,
  description,
  style,
  onClick,
  ...props
}: Omit<ComponentProps<"button">, "aria-label"> & {
  icon: Icon;
  label: string;
  reason?: string;
  description?: string;
  style: CSSProperties;
}) {
  const hint = useId();
  const detail = reason ?? description;
  const [tooltip, setTooltip] = useState<CSSProperties>();
  function show(button: HTMLButtonElement) {
    const rect = button.getBoundingClientRect();
    const width = Math.min(196, window.innerWidth - 16);
    const left = Math.min(window.innerWidth - width - 8, Math.max(8, rect.x + (rect.width - width) / 2));
    const below = rect.bottom <= window.innerHeight - rect.top;
    setTooltip(below ? { left, top: rect.bottom + 5 } : { left, bottom: window.innerHeight - rect.top + 5 });
  }

  return (
    <span style={{ display: "block", minWidth: 0 }}>
      <button
        type="button"
        aria-label={label}
        aria-describedby={detail ? hint : undefined}
        aria-disabled={reason ? true : undefined}
        {...props}
        style={{
          ...style,
          display: "grid",
          placeItems: "center",
          paddingInline: 0,
          minWidth: 32,
          width: "100%",
          opacity: reason || props.disabled ? 0.6 : undefined,
          boxShadow: props["aria-pressed"] === true ? "inset 0 0 0 1px currentColor" : undefined,
        }}
        onClick={(event) => {
          setTooltip(undefined);
          if (!reason) onClick?.(event);
        }}
        onMouseEnter={(event) => show(event.currentTarget)}
        onMouseLeave={(event) => {
          if (event.currentTarget !== event.currentTarget.ownerDocument.activeElement) setTooltip(undefined);
        }}
        onFocus={(event) => show(event.currentTarget)}
        onBlur={() => setTooltip(undefined)}
        onKeyDown={(event) => {
          props.onKeyDown?.(event);
          if (event.key === "Escape") setTooltip(undefined);
        }}
      >
        <svg
          aria-hidden="true"
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d={paths[icon]} />
        </svg>
      </button>
      {detail && (
        <span id={hint} hidden>
          {detail}
        </span>
      )}
      {tooltip && (
        <span
          role="tooltip"
          style={{
            ...style,
            ...tooltip,
            width: "min(196px, calc(100vw - 16px))",
            boxSizing: "border-box",
            overflowWrap: "anywhere",
            position: "fixed",
            zIndex: 5,
            boxShadow: "0 2px 6px #0004",
            borderColor: "currentColor",
            textAlign: "center",
            pointerEvents: "none",
          }}
        >
          {detail ?? label}
        </span>
      )}
    </span>
  );
}

export function iconRow(columns: number): CSSProperties {
  return { display: "grid", gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap: 5 };
}
