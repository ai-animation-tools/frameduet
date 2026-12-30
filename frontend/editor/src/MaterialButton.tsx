import { useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import type { Point } from "./geometry.js";
import type { MaterialTarget } from "./SheetCanvas.js";

interface MaterialButtonProps {
  name: string;
  selected: boolean;
  target?: RefObject<MaterialTarget | null>;
  onPlace: (point: Point, forceNew: boolean) => void;
  onClick: () => void;
  ref?: RefObject<HTMLButtonElement | null>;
  style: CSSProperties;
  children: ReactNode;
}

/** WebKit может не начать HTML-перенос при зажатом Shift. Захват указателя
 * позволяет выбрать между новой рамкой и заменой в момент отпускания кнопки. */
export function MaterialButton({
  name,
  selected,
  target,
  onPlace,
  onClick,
  ref,
  style,
  children,
}: MaterialButtonProps) {
  const pointer = useRef<number | null>(null);
  const [cursor, setCursor] = useState<Point>();

  function cancel() {
    if (pointer.current === null) return;
    pointer.current = null;
    setCursor(undefined);
    target?.current?.();
  }

  return (
    <button
      type="button"
      ref={ref}
      title={name}
      aria-pressed={selected}
      aria-keyshortcuts={ref ? "Delete" : undefined}
      onClick={onClick}
      onPointerDown={(event) => {
        if (event.button !== 0 || !event.isPrimary) return;
        // WebKit не всегда передаёт фокус кнопке при щелчке мышью.
        event.currentTarget.focus({ preventScroll: true });
        if (!target?.current) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        pointer.current = event.pointerId;
      }}
      onPointerMove={(event) => {
        if (pointer.current !== event.pointerId) return;
        target?.current?.(event);
        setCursor({ x: event.clientX, y: event.clientY });
      }}
      onPointerUp={(event) => {
        if (pointer.current !== event.pointerId) return;
        const point = target?.current?.(event);
        cancel();
        if (point) onPlace(point, event.shiftKey);
      }}
      onBlur={cancel}
      onLostPointerCapture={cancel}
      onPointerCancel={cancel}
      onKeyDown={(event) => {
        if (event.key === "Escape") cancel();
        if (event.key === "Delete" && pointer.current !== null) event.preventDefault();
      }}
      style={{ ...style, userSelect: "none", cursor: cursor ? "grabbing" : target ? "grab" : style.cursor }}
    >
      {children}
      <span style={{ overflowWrap: "anywhere", minWidth: 0 }}>{name}</span>
      {cursor && (
        <span
          aria-hidden="true"
          style={{
            ...style,
            position: "fixed",
            left: cursor.x + 10,
            top: cursor.y + 10,
            width: "auto",
            maxWidth: 180,
            minHeight: 0,
            pointerEvents: "none",
            zIndex: 1,
            overflowWrap: "anywhere",
          }}
        >
          {name}
        </span>
      )}
    </button>
  );
}
