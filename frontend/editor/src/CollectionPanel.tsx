import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { CommandMenu, type MenuAnchor } from "./CommandMenu.js";
import { IconButton } from "./IconButton.js";
import { LibrarySection } from "./LibrarySection.js";
import { collectionChoices, deleteCollection, saveCollection, type CollectionBranch } from "./collections.js";
import type { Collection } from "./document.js";
import type { DocumentChange } from "./history.js";
import { newId } from "./sheet.js";
import type { Translate } from "./SheetControls.js";

type Palette = Record<"paper" | "line" | "text" | "muted" | "primary" | "onPrimary", string>;

interface TreeStyle {
  theme: Palette;
  button: CSSProperties;
}

const listStyle: CSSProperties = { listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 3 };

function filterStyle({ theme, button }: TreeStyle, selected: boolean, depth = 0): CSSProperties {
  return {
    ...button,
    width: "100%",
    paddingInlineStart: 8 + Math.min(depth, 5) * 10,
    textAlign: "start",
    overflowWrap: "anywhere",
    color: selected ? theme.onPrimary : theme.text,
    background: selected ? theme.primary : theme.paper,
  };
}

function Branches({
  branches,
  selected,
  select,
  style,
  depth = 0,
}: {
  branches: readonly CollectionBranch[];
  selected?: Collection;
  select: (id?: string) => void;
  style: TreeStyle;
  depth?: number;
}) {
  return (
    <ul role="list" style={listStyle}>
      {branches.map(({ collection, children }) => (
        <li key={collection.id} style={{ display: "grid", gap: 3, minWidth: 0 }}>
          <button
            type="button"
            style={filterStyle(style, selected === collection, depth)}
            aria-pressed={selected === collection}
            onClick={() => select(collection.id)}
          >
            {collection.name}
          </button>
          {children.length > 0 && (
            <Branches
              branches={children}
              selected={selected}
              select={select}
              style={style}
              depth={depth + 1}
            />
          )}
        </li>
      ))}
    </ul>
  );
}

interface CollectionForm {
  id?: string;
  name: string;
  parentId: string | null;
}

export function CollectionPanel({
  tree,
  selected,
  select,
  active,
  apply,
  theme,
  button,
  t,
}: TreeStyle & {
  tree: readonly CollectionBranch[];
  selected?: Collection;
  select: (id?: string) => void;
  active: boolean;
  apply?: (change: DocumentChange) => void;
  t: Translate;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const allItems = useRef<HTMLButtonElement>(null);
  const [form, setForm] = useState<CollectionForm>();
  const [menu, setMenu] = useState<MenuAnchor>();
  const [deleting, setDeleting] = useState(false);
  const descriptionId = useId();
  const deletingCollection = deleting && selected?.id === form?.id ? selected : undefined;
  const title = t(deletingCollection ? "deleteCollection" : form?.id ? "editCollection" : "newCollection");
  const style = { theme, button };
  useEffect(() => {
    const element = dialog.current;
    if (!active && element?.open) element.close();
    else if (active && form && !element?.open) element?.showModal();
  }, [active, form]);

  return (
    <>
      <LibrarySection
        title={t("collections")}
        button={button}
        action={
          apply && (
            <IconButton
              icon="more"
              label={t("collectionActions")}
              style={button}
              aria-haspopup="menu"
              aria-expanded={!!menu}
              onClick={(event) => setMenu({ element: event.currentTarget })}
            />
          )
        }
      >
        <button
          ref={allItems}
          type="button"
          style={filterStyle(style, !selected)}
          aria-pressed={!selected}
          onClick={() => select()}
        >
          {t("allLibrary")}
        </button>
        {tree.length ? (
          <div style={{ overflow: "auto", maxHeight: 145, padding: 2 }}>
            <Branches branches={tree} selected={selected} select={select} style={style} />
          </div>
        ) : (
          <p style={{ margin: 0, color: theme.muted }}>{t("noCollections")}</p>
        )}
      </LibrarySection>
      {menu && (
        <CommandMenu
          label={t("collectionActions")}
          anchor={menu}
          button={button}
          onClose={() => setMenu(undefined)}
          commands={[
            { label: t("newCollection"), run: () => setForm({ name: "", parentId: selected?.id ?? null }) },
            { label: t("editCollection"), disabled: !selected, run: () => setForm(selected) },
          ]}
        />
      )}
      <dialog
        ref={dialog}
        aria-label={title}
        aria-describedby={deletingCollection ? descriptionId : undefined}
        onClose={() => {
          setForm(undefined);
          setDeleting(false);
        }}
        style={{ border: button.border, borderRadius: 8, background: theme.paper, color: theme.text }}
      >
        {deletingCollection && apply ? (
          <div style={{ display: "grid", gap: 12, width: 340, maxWidth: "100%", overflowWrap: "anywhere" }}>
            <div id={descriptionId}>
              <strong>{deletingCollection.name}</strong>
              <p>{t("deleteCollectionHelp")}</p>
              {treeHasChildren(tree, deletingCollection.id) && <p>{t("promoteCollectionsHelp")}</p>}
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              <button type="button" autoFocus style={button} onClick={() => dialog.current?.close()}>
                {t("cancel")}
              </button>
              <button
                type="button"
                style={button}
                onClick={() => {
                  apply(deleteCollection(deletingCollection.id));
                  dialog.current?.close();
                  allItems.current?.focus();
                }}
              >
                {t("deleteCollection")}
              </button>
            </div>
          </div>
        ) : form && apply ? (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const name = form.name.trim();
              if (!name) return;
              const id = form.id ?? newId();
              apply(saveCollection(id, name, form.parentId));
              select(id);
              dialog.current?.close();
            }}
            style={{ display: "grid", gap: 12, width: 340, maxWidth: "100%" }}
          >
            <label style={{ display: "grid", gap: 4 }}>
              {t("collectionName")}
              <input
                autoFocus
                required
                value={form.name}
                style={{ ...button, minWidth: 0 }}
                onChange={(event) => setForm({ ...form, name: event.currentTarget.value })}
              />
            </label>
            <label style={{ display: "grid", gap: 4 }}>
              {t("collectionParent")}
              <select
                style={{ ...button, minWidth: 0 }}
                value={form.parentId ?? ""}
                onChange={(event) => setForm({ ...form, parentId: event.currentTarget.value || null })}
              >
                <option value="">{t("rootCollection")}</option>
                {collectionChoices(tree, form.id).map(({ id, label }) => (
                  <option value={id} key={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              <button type="submit" style={button} disabled={!form.name.trim()}>
                {t(form.id ? "saveCollection" : "createCollection")}
              </button>
              <button type="button" style={button} onClick={() => dialog.current?.close()}>
                {t("cancel")}
              </button>
              {form.id && (
                <button type="button" style={button} onClick={() => setDeleting(true)}>
                  {t("deleteCollection")}
                </button>
              )}
            </div>
          </form>
        ) : null}
      </dialog>
    </>
  );
}

function treeHasChildren(tree: readonly CollectionBranch[], id: string): boolean {
  return tree.some(({ collection, children }) =>
    collection.id === id ? children.length > 0 : treeHasChildren(children, id),
  );
}
