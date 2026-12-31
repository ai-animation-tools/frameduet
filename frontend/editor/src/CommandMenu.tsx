import { useLayoutEffect, useRef, type CSSProperties } from "react";

export interface MenuAnchor {
  element: HTMLElement;
  point?: { x: number; y: number };
}

export interface Command {
  label: string;
  run: () => void;
  disabled?: boolean;
  reason?: string;
  shortcut?: string;
  pressed?: boolean;
}

export function CommandMenu({
  anchor,
  label,
  commands,
  button,
  onClose,
}: {
  anchor?: MenuAnchor;
  label: string;
  commands: readonly Command[];
  button: CSSProperties;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const menu = ref.current;
    if (!menu || !anchor) return;
    if (!menu.open) menu.showModal();
    const rect = anchor.element.getBoundingClientRect();
    const box = menu.getBoundingClientRect();
    const maxLeft = Math.max(8, window.innerWidth - box.width - 8);
    const maxTop = Math.max(8, window.innerHeight - box.height - 8);
    menu.style.left = `${Math.min(maxLeft, anchor.point?.x ?? rect.left)}px`;
    const preferred = anchor.point?.y ?? rect.bottom + 4;
    menu.style.top = `${preferred <= maxTop ? preferred : Math.max(8, anchor.point ? maxTop : rect.top - box.height - 4)}px`;
    menu.querySelector<HTMLButtonElement>('[role^="menuitem"]')?.focus();
  }, [anchor]);

  function close() {
    ref.current?.close();
    anchor?.element.focus({ preventScroll: true });
    onClose();
  }

  return (
    <dialog
      ref={ref}
      aria-label={label}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
      onKeyDown={(event) => {
        const items = Array.from(
          event.currentTarget.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]'),
        );
        const current = items.indexOf(event.target as HTMLButtonElement);
        const delta =
          event.key === "ArrowDown" || (event.key === "Tab" && !event.shiftKey)
            ? 1
            : event.key === "ArrowUp" || event.key === "Tab"
              ? -1
              : 0;
        const next =
          event.key === "Home"
            ? 0
            : event.key === "End"
              ? items.length - 1
              : delta
                ? (current + delta + items.length) % items.length
                : undefined;
        if (next !== undefined) {
          event.preventDefault();
          items[next]?.focus();
        }
      }}
      style={{
        position: "fixed",
        inset: "auto",
        margin: 0,
        padding: 4,
        width: "max-content",
        minWidth: 168,
        maxWidth: "min(360px, calc(100vw - 16px))",
        maxHeight: "calc(100vh - 16px)",
        overflow: "auto",
        background: button.background,
        color: button.color,
        border: button.border,
        borderRadius: 8,
        boxShadow: "0 6px 24px #0005",
        fontSize: "0.875rem",
      }}
    >
      {anchor && (
        <div role="menu" aria-label={label} style={{ display: "grid", gap: 2 }}>
          {commands.map(({ label, run, disabled, reason, shortcut, pressed }) => (
            <button
              type="button"
              role={pressed === undefined ? "menuitem" : "menuitemcheckbox"}
              aria-checked={pressed}
              aria-disabled={disabled || !!reason || undefined}
              aria-label={label}
              aria-description={reason}
              key={label}
              style={{
                ...button,
                textAlign: "start",
                opacity: disabled || reason ? 0.6 : 1,
                borderColor: "transparent",
                paddingInline: 8,
              }}
              onClick={() => {
                if (disabled || reason) return;
                close();
                run();
              }}
            >
              <span style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                {label}
                {shortcut && <kbd>{shortcut}</kbd>}
                {pressed && <span aria-hidden="true">{"✓"}</span>}
              </span>
              {reason && <small style={{ display: "block" }}>{reason}</small>}
            </button>
          ))}
        </div>
      )}
    </dialog>
  );
}
