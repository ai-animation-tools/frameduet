import { useEffect, useRef, type CSSProperties } from "react";
import { sameMember, setMembership } from "./collections.js";
import type { Collection, MemberKind, Reference } from "./document.js";
import type { DocumentChange } from "./history.js";
import type { Translate } from "./SheetControls.js";

export function CollectionMembership({
  collections,
  choices,
  member,
  name,
  active,
  apply,
  button,
  t,
  onClosed,
}: {
  collections: readonly Collection[];
  choices: readonly { id: string; label: string }[];
  member: Reference<MemberKind>;
  name: string;
  active: boolean;
  apply: (change: DocumentChange) => void;
  button: CSSProperties;
  t: Translate;
  onClosed: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = t(member.kind === "composition" ? "sheetMembership" : "materialMembership");

  useEffect(() => {
    const element = dialog.current;
    if (!active && element?.open) element.close();
    else if (active && !element?.open) element?.showModal();
  }, [active]);

  if (!choices.length) return null;
  const linked = new Set(
    collections.filter(({ members }) => members.some((item) => sameMember(item, member))).map(({ id }) => id),
  );
  return (
    <dialog
      ref={dialog}
      aria-label={title}
      onClose={onClosed}
      style={{ border: button.border, borderRadius: 8, background: button.background, color: button.color }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const ids = new FormData(event.currentTarget).getAll("collection").map(String);
          apply(setMembership(member, ids));
          dialog.current?.close();
        }}
        style={{ display: "grid", gap: 12, width: 340, maxWidth: "100%", overflowWrap: "anywhere" }}
      >
        <strong>{name}</strong>
        <p style={{ margin: 0 }}>{t("membershipHelp")}</p>
        <div style={{ display: "grid", gap: 4, maxHeight: "40vh", overflow: "auto", padding: 2 }}>
          {choices.map(({ id, label }) => (
            <label key={id} style={{ display: "flex", alignItems: "start", gap: 4 }}>
              <input type="checkbox" name="collection" value={id} defaultChecked={linked.has(id)} />
              {label}
            </label>
          ))}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          <button type="submit" style={button}>
            {t("saveMembership")}
          </button>
          <button type="button" style={button} onClick={() => dialog.current?.close()}>
            {t("cancel")}
          </button>
        </div>
      </form>
    </dialog>
  );
}
