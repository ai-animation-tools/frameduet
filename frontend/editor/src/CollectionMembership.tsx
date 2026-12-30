import { useEffect, useRef, useState, type CSSProperties } from "react";
import { membersInSection, moveMember, sameMember, setMembership } from "./collections.js";
import type { Collection, MemberKind, Reference } from "./document.js";
import type { DocumentChange } from "./history.js";
import type { Translate } from "./SheetControls.js";

export function CollectionMembership({
  collections,
  choices,
  selected,
  member,
  name,
  active,
  apply,
  button,
  t,
}: {
  collections: readonly Collection[];
  choices: readonly { id: string; label: string }[];
  selected?: Collection;
  member: Reference<MemberKind>;
  name: string;
  active: boolean;
  apply: (change: DocumentChange) => void;
  button: CSSProperties;
  t: Translate;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const title = t(member.kind === "composition" ? "sheetMembership" : "materialMembership");
  const section = selected ? membersInSection(selected, member.kind) : [];
  const index = section.findIndex((item) => sameMember(item, member));

  useEffect(() => {
    const element = dialog.current;
    if (!active && element?.open) element.close();
    else if (active && open && !element?.open) element?.showModal();
  }, [active, open]);

  if (!choices.length) return null;
  const linked = new Set(
    collections.filter(({ members }) => members.some((item) => sameMember(item, member))).map(({ id }) => id),
  );
  return (
    <>
      <button type="button" style={button} onClick={() => setOpen(true)}>
        {title}
      </button>
      {selected && index >= 0 && section.length > 1 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
          <button
            type="button"
            style={button}
            disabled={index === 0}
            onClick={() => apply(moveMember(selected.id, member, -1))}
          >
            {t("memberEarlier")}
          </button>
          <button
            type="button"
            style={button}
            disabled={index === section.length - 1}
            onClick={() => apply(moveMember(selected.id, member, 1))}
          >
            {t("memberLater")}
          </button>
        </div>
      )}
      <dialog
        ref={dialog}
        aria-label={title}
        onClose={() => setOpen(false)}
        style={{ border: button.border, borderRadius: 8, background: button.background, color: button.color }}
      >
        {open && (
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
        )}
      </dialog>
    </>
  );
}
