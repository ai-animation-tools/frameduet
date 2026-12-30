import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent,
  type HTMLAttributes,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import {
  sourceArea,
  type Composition,
  type Frame,
  type FrameContent,
  type Original,
  type ProjectDocument,
  type Reference,
  type SourceKind,
} from "./document.js";
import { FrameControls, type FrameAction } from "./FrameControls.js";
import { alignFrame, fitFrame, withRect } from "./frameMotion.js";
import type { Fit, Point } from "./geometry.js";
import { messages } from "./messages.js";
import type { DocumentChange, FrameSelection } from "./history.js";
import {
  changeSheet,
  defaultCanvas,
  copyFrame,
  newFrame,
  newSheet,
  orderFrame,
  placeMaterial,
  resizeSheet,
  splitFrame,
  updateFrame,
} from "./sheet.js";
import { MaterialButton } from "./MaterialButton.js";
import type { MaterialTarget } from "./SheetCanvas.js";
import { SheetControls } from "./SheetControls.js";
import { SheetSurface, type SheetOutput } from "./SheetSurface.js";
import type { WorkspaceImage } from "./sheetImages.js";
import { SliceControls } from "./SliceControls.js";
import type { SliceOutput } from "./SliceExport.js";
import { SliceSurface } from "./SliceSurface.js";
import { useSlice } from "./slice.js";
import { layoutFrames, type LayoutGeometry } from "./layouts.js";
import { AutoLayoutControls } from "./AutoLayoutControls.js";
import { autoLayoutFrames } from "./autoLayout.js";
import { TemplateControls, type TemplateLibrary } from "./TemplateControls.js";
import {
  collectionChoices,
  collectionTree,
  deleteMaterial,
  libraryContents,
  materialUsage,
} from "./collections.js";
import { CollectionPanel } from "./CollectionPanel.js";
import { CollectionMembership } from "./CollectionMembership.js";

const modes = ["assemble", "slice"] as const;

const titleStyle: CSSProperties = { margin: 0, fontSize: "1rem", fontWeight: 700 };
const subtitleStyle: CSSProperties = { margin: 0, fontSize: "0.875rem", fontWeight: 500 };

type WorkspaceTheme = Record<"bg" | "paper" | "line" | "text" | "muted" | "primary" | "onPrimary", string>;

export interface WorkspaceEditing {
  /** Применяет команду синхронно к актуальному снимку редактора. */
  apply: (change: DocumentChange) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  output?: SheetOutput;
  sliceOutput?: SliceOutput;
  layouts?: TemplateLibrary;
}

export interface WorkspaceProps {
  document: ProjectDocument;
  language: keyof typeof messages;
  theme: WorkspaceTheme;
  editing?: WorkspaceEditing;
  /** Оболочка может скрыть редактор, сохранив открытый документ. */
  active?: boolean;
  library?: {
    imageSource: (id: string) => WorkspaceImage | undefined;
    onPick: () => void;
    onDropFiles?: (files: File[]) => void;
    onImageError: (name: string) => void;
    busy: boolean;
    dropTargetProps?: HTMLAttributes<HTMLElement>;
  };
}

function preventFileNavigation(event: DragEvent) {
  if (event.dataTransfer.types.includes("Files")) event.preventDefault();
}

function MaterialImage({
  original,
  source,
  preview,
  onError,
}: {
  original: Original;
  source: WorkspaceImage;
  preview?: boolean;
  onError: (name: string) => void;
}) {
  return (
    <img
      src={source.url}
      alt=""
      draggable={false}
      loading={preview ? "eager" : "lazy"}
      onError={preview ? () => onError(original.name) : undefined}
      style={{
        display: "block",
        width: preview ? "100%" : 48,
        height: preview ? "auto" : 48,
        maxHeight: preview ? 200 : undefined,
        objectFit: "contain",
        imageOrientation: source.orientation,
      }}
    />
  );
}

/** Общая компоновка редактора. Режим и открытые панели не входят в документ. */
export function Workspace({ document, language, theme, library, editing, active = true }: WorkspaceProps) {
  const [mode, setMode] = useState<(typeof modes)[number]>("assemble");
  const [libraryOpen, setLibraryOpen] = useState(true);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [collectionId, selectCollection] = useState<string>();
  const [material, selectMaterial] = useState<Reference<SourceKind>>();
  const materialTarget = useRef<MaterialTarget>(null);
  const [compositionId, selectComposition] = useState<string>();
  const [layoutPredecessors, setLayoutPredecessors] = useState<ReadonlyMap<string, string>>(() => new Map());
  const [frameSelection, selectFrame] = useState<FrameSelection>();
  const [draft, setDraft] = useState<{ base: Composition; sheet: Composition }>();
  const [cropDraft, setCropDraft] = useState<{ base: Frame; content: FrameContent }>();
  const [snap, setSnap] = useState(true);
  const [splitGap, setSplitGap] = useState("4");
  const nameDialog = useRef<HTMLDialogElement>(null);
  const [naming, setNaming] = useState<{ sheet?: Composition; name: string }>();
  const [wasActive, setWasActive] = useState(active);
  if (wasActive !== active) {
    setWasActive(active);
    setDraft(undefined);
    setCropDraft(undefined);
  }
  const [noSpace, setNoSpace] = useState(false);
  const [full, setFull] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  let shownCompositionId = compositionId;
  let selectedSheet: Composition | undefined;
  while (shownCompositionId) {
    selectedSheet = document.compositions.find(({ id }) => id === shownCompositionId);
    if (selectedSheet) break;
    shownCompositionId = layoutPredecessors.get(shownCompositionId);
  }
  const sheet = selectedSheet ?? document.compositions[0];
  const selectedFrame =
    sheet && frameSelection?.compositionId === sheet.id
      ? sheet.frames.find(({ id }) => id === frameSelection.frameId)
      : undefined;
  const crop = cropDraft && selectedFrame === cropDraft.base ? cropDraft : undefined;
  const cropSource = crop && sourceArea(document, crop.content.source);
  const shownSheet =
    sheet && crop
      ? updateFrame(sheet, crop.base, { ...crop.base, content: crop.content })
      : draft && draft.base === sheet
        ? draft.sheet
        : sheet;
  const shownFrame = shownSheet?.frames.find(({ id }) => id === selectedFrame?.id);
  const area = material && sourceArea(document, material);
  const selected = area?.fragment ?? area?.original;
  const selectedImage = !area?.fragment && area && library?.imageSource(area.original.id);
  const sliceOriginal = area?.original ?? document.originals[0];
  const slice = useSlice(sliceOriginal);
  const collection = document.collections.find(({ id }) => id === collectionId);
  const tree = collectionTree(document.collections);
  const choices = collectionChoices(tree);
  const contents = libraryContents(document, collection);
  const sheetOutside = sheet && !contents.compositions.includes(sheet);
  const materialOutside = collection && selected && !contents.materials.some(({ item }) => item === selected);
  const usage = material && selected && !materialOutside && materialUsage(document, material);
  const selectedCard = useRef<HTMLButtonElement>(null);
  const usageId = useId();
  const usageNote = useRef<HTMLParagraphElement>(null);
  const libraryPanel = useRef<HTMLElement>(null);
  const canvasPanel = useRef<HTMLElement>(null);
  const generatedLibraryId = useId();
  const libraryId = library?.dropTargetProps?.id ?? generatedLibraryId;
  const inspectorId = useId();
  const t = (key: keyof (typeof messages)["ru"]) => messages[language][key];
  const line = `1px solid ${theme.line}`;
  const buttonStyle: CSSProperties = {
    background: theme.paper,
    color: theme.text,
    border: line,
    borderRadius: 6,
    font: "inherit",
    fontWeight: 500,
    minHeight: 34,
    padding: "4px 12px",
    cursor: "pointer",
  };
  const panelStyle: CSSProperties = {
    minWidth: 0,
    overflow: "auto",
    overflowWrap: "anywhere",
    padding: 16,
    background: theme.paper,
    fontSize: "0.875rem",
  };

  useEffect(() => {
    const current = root.current;
    const update = () => setFull(window.document.fullscreenElement === current);
    window.document.addEventListener("fullscreenchange", update);
    return () => window.document.removeEventListener("fullscreenchange", update);
  }, []);

  useEffect(() => {
    if (!full) return;
    function leave(event: KeyboardEvent) {
      if (event.key === "Escape" && window.document.fullscreenElement === null) setFull(false);
    }
    window.document.addEventListener("keydown", leave);
    return () => window.document.removeEventListener("keydown", leave);
  }, [full]);

  function toggleFull() {
    const current = root.current;
    if (full) {
      if (window.document.fullscreenElement === current) void window.document.exitFullscreen();
      else setFull(false);
    } else if (current?.requestFullscreen) {
      void current.requestFullscreen().catch(() => setFull(true));
    } else {
      setFull(true);
    }
  }

  useEffect(() => {
    const target = nameDialog.current;
    if (naming && active && !target?.open) target?.showModal();
    else if (!active && target?.open) target.close();
  }, [active, naming]);

  function cancelEdits() {
    setDraft(undefined);
    setCropDraft(undefined);
  }

  function switchSheet(id: string) {
    cancelEdits();
    selectComposition(id);
    selectFrame(undefined);
    setNoSpace(false);
  }

  function chooseFrame(frame: Frame | undefined) {
    cancelEdits();
    selectFrame(sheet && frame ? { compositionId: sheet.id, frameId: frame.id } : undefined);
  }

  function applyFrame(base: Frame, next: Frame | null) {
    if (sheet && editing) editing.apply(changeSheet(sheet.id, (current) => updateFrame(current, base, next)));
  }

  function applySplit(axis: keyof Point, offset: number | undefined, gap: number) {
    if (!sheet || !editing || !selectedFrame || crop) return;
    const result = splitFrame(document, sheet, selectedFrame, axis, offset, gap);
    if ("problem" in result) return result.problem;
    editing.apply(changeSheet(sheet.id, (current) => (current === sheet ? result.sheet : current)));
    setNoSpace(false);
  }

  function removeMaterial() {
    if (!active || !editing || !material || !selected || materialOutside) return;
    if (usage) {
      usageNote.current?.scrollIntoView({ block: "nearest" });
      return;
    }
    editing.apply(deleteMaterial(material));
    setNoSpace(false);
    // Карточка исчезнет. Фокус в библиотеке оставляет Ctrl+Z в истории проекта даже при нарезке.
    libraryPanel.current?.focus({ preventScroll: true });
  }

  function place(source: Reference<SourceKind>, drop?: { point: Point; forceNew: boolean }) {
    if (!editing) return;
    cancelEdits();
    const target = sheet ?? newSheet(t("firstSheet"));
    let frameId: string | undefined;
    editing.apply((current) => {
      const currentSheet = sheet ? current.compositions.find(({ id }) => id === sheet.id) : target;
      if (!currentSheet) return current;
      const next = placeMaterial(current, source, currentSheet, { selectedId: selectedFrame?.id, drop });
      frameId = next.frameId;
      return next.document;
    });
    setNoSpace(!drop && frameId === undefined);
    if (frameId) {
      selectComposition(target.id);
      selectFrame({ compositionId: target.id, frameId });
      canvasPanel.current?.focus({ preventScroll: true });
    }
  }

  function addBlankFrame() {
    if (!editing) return;
    const target = sheet ?? newSheet(t("firstSheet"));
    const frame = newFrame(target);
    editing.apply(
      sheet
        ? changeSheet(sheet.id, (current) => ({ ...current, frames: [...current.frames, frame] }))
        : (current) => ({
            ...current,
            compositions: [...current.compositions, { ...target, frames: [frame] }],
          }),
    );
    selectComposition(target.id);
    selectFrame({ compositionId: target.id, frameId: frame.id });
    canvasPanel.current?.focus({ preventScroll: true });
    setNoSpace(false);
  }

  function applyLayoutToSheet(name: string, frames: readonly Frame[]) {
    if (!editing) return;
    if (sheet && !sheet.frames.length) {
      editing.apply(changeSheet(sheet.id, (current) => ({ ...current, frames })));
      switchSheet(sheet.id);
      return;
    }
    const composition = { ...newSheet(name), ...(sheet && { canvas: sheet.canvas }), frames };
    editing.apply((current) => ({ ...current, compositions: [...current.compositions, composition] }));
    if (sheet) setLayoutPredecessors((current) => new Map(current).set(composition.id, sheet.id));
    switchSheet(composition.id);
  }

  function applyTemplate(geometry: LayoutGeometry, name: string) {
    if (mode === "slice") {
      if (!slice) return false;
      const frames = layoutFrames(geometry, slice.sheet.canvas);
      if (!frames) return false;
      slice.cancel();
      slice.commit(slice.sheet, { ...slice.sheet, frames: [...slice.sheet.frames, ...frames] });
    } else {
      const frames = layoutFrames(geometry, sheet?.canvas ?? defaultCanvas);
      if (!frames) return false;
      applyLayoutToSheet(name, frames);
    }
    return true;
  }

  function arrangeMaterials(sources: readonly Reference<SourceKind>[]) {
    const frames = autoLayoutFrames(document, sources, sheet?.canvas ?? defaultCanvas);
    if (!frames) return false;
    applyLayoutToSheet(t("autoLayout"), frames);
    return true;
  }

  function nameSheet() {
    const name = naming?.name.trim();
    if (!name || !editing) return;
    if (naming?.sheet) {
      editing.apply(
        changeSheet(naming.sheet.id, (current) => (current.name === name ? current : { ...current, name })),
      );
    } else {
      const composition = newSheet(name);
      editing.apply((current) => ({ ...current, compositions: [...current.compositions, composition] }));
      switchSheet(composition.id);
    }
    nameDialog.current?.close();
  }

  function frameAction(action: FrameAction) {
    if (!sheet || !editing || !selectedFrame || crop) return;
    if (action === "duplicateFrame") {
      const copy = copyFrame(sheet, selectedFrame);
      editing.apply(changeSheet(sheet.id, (current) => ({ ...current, frames: [...current.frames, copy] })));
      chooseFrame(copy);
    } else if (action === "deleteFrame") {
      applyFrame(selectedFrame, null);
      chooseFrame(undefined);
    } else if (action === "clearFrame" && selectedFrame.content) {
      applyFrame(selectedFrame, { ...selectedFrame, content: null });
    } else if (action === "bringFront" || action === "sendBack") {
      editing.apply(
        changeSheet(sheet.id, (current) =>
          orderFrame(current, selectedFrame, action === "bringFront" ? "front" : "back"),
        ),
      );
    }
  }

  function beginCrop(frame: Frame) {
    if (!sheet || !frame.content || !sheet.frames.includes(frame)) return;
    chooseFrame(frame);
    setCropDraft({ base: frame, content: frame.content });
  }

  function endCrop(accept: boolean) {
    if (crop && accept && crop.content !== crop.base.content) {
      applyFrame(crop.base, { ...crop.base, content: crop.content });
    }
    setCropDraft(undefined);
  }

  function previewCrop(content: FrameContent) {
    setCropDraft((current) => (current ? { ...current, content } : current));
  }

  function changeFit(fit: Fit) {
    const content = shownFrame?.content;
    if (!selectedFrame || !content || (fit === content.fit && content.crop === null)) return;
    const changed = { ...content, fit, crop: null };
    if (crop) previewCrop(changed);
    else applyFrame(selectedFrame, { ...selectedFrame, content: changed });
  }

  function history(direction: "undo" | "redo") {
    if (!editing) return;
    if (crop) {
      if (direction === "undo") endCrop(false);
      return;
    }
    cancelEdits();
    setNoSpace(false);
    editing[direction]();
  }

  function workspaceKeys(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (
      !active ||
      !editing ||
      event.defaultPrevented ||
      !(event.target instanceof Element) ||
      event.target.closest("input, textarea, select, [contenteditable], dialog")
    )
      return;
    const inLibrary = libraryPanel.current?.contains(event.target);
    const mod = event.ctrlKey || event.metaKey;
    if (event.key === "Delete") {
      if (mode === "slice" && !inLibrary && slice) {
        event.preventDefault();
        slice.deleteSelected();
        return;
      }
      if (mod || event.altKey || event.shiftKey || event.repeat) return;
      if (event.target === selectedCard.current) {
        event.preventDefault();
        removeMaterial();
      } else if (
        mode === "assemble" &&
        selectedFrame &&
        !crop &&
        !draft &&
        canvasPanel.current?.contains(event.target)
      ) {
        event.preventDefault();
        frameAction(selectedFrame.content ? "clearFrame" : "deleteFrame");
      }
      return;
    }
    if (mod && !event.altKey && (event.code === "KeyZ" || event.code === "KeyY")) {
      event.preventDefault();
      const direction = event.code === "KeyY" || event.shiftKey ? "redo" : "undo";
      if (mode === "slice" && !inLibrary) slice?.history(direction);
      else history(direction);
    }
  }

  return (
    <div
      ref={root}
      lang={language}
      onKeyDown={workspaceKeys}
      onDragOver={preventFileNavigation}
      onDrop={preventFileNavigation}
      style={{
        height: "100%",
        ...(full && { position: "fixed", inset: 0, zIndex: 2 }),
        display: "grid",
        gridTemplateRows: "auto minmax(0, 1fr)",
        color: theme.text,
        background: theme.bg,
      }}
    >
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 1fr) auto minmax(0, 1fr)",
          alignItems: "center",
          gap: 12,
          padding: "8px 12px",
          background: theme.paper,
          borderBottom: line,
          fontSize: "0.875rem",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <button
            type="button"
            style={buttonStyle}
            aria-expanded={libraryOpen}
            aria-controls={libraryId}
            onClick={() => setLibraryOpen((open) => !open)}
          >
            {t(libraryOpen ? "hideLibrary" : "showLibrary")}
          </button>
          <h1 style={titleStyle}>{t("workspace")}</h1>
        </div>
        <div role="group" aria-label={t("mode")} style={{ display: "flex", gap: 4 }}>
          {modes.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              style={{
                ...buttonStyle,
                color: mode === value ? theme.onPrimary : theme.text,
                background: mode === value ? theme.primary : theme.paper,
              }}
              onClick={() => {
                if (value !== mode) {
                  cancelEdits();
                  slice?.cancel();
                }
                setMode(value);
              }}
            >
              {t(value)}
            </button>
          ))}
        </div>
        <button
          type="button"
          style={{ ...buttonStyle, justifySelf: "end" }}
          aria-expanded={inspectorOpen}
          aria-controls={inspectorId}
          onClick={() => setInspectorOpen((open) => !open)}
        >
          {t(inspectorOpen ? "hideInspector" : "showInspector")}
        </button>
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateRows: "minmax(0, 1fr)",
          gridTemplateColumns: [
            libraryOpen ? "clamp(194px, 21vw, 276px)" : "",
            "minmax(0, 1fr)",
            inspectorOpen ? "clamp(209px, 22vw, 284px)" : "",
          ].join(" "),
        }}
      >
        <aside
          ref={libraryPanel}
          tabIndex={-1}
          id={libraryId}
          hidden={!libraryOpen}
          aria-label={t("library")}
          {...library?.dropTargetProps}
          onDragOver={(event) => {
            if (!library?.onDropFiles || !event.dataTransfer.types.includes("Files")) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = "copy";
          }}
          onDrop={(event) => {
            if (!library?.onDropFiles || event.dataTransfer.files.length === 0) return;
            event.preventDefault();
            library.onDropFiles(Array.from(event.dataTransfer.files));
          }}
          style={{ ...panelStyle, borderInlineEnd: line }}
        >
          <h2 style={titleStyle}>{t("library")}</h2>
          <div style={{ display: "grid", gap: 16, marginTop: 16 }}>
            <CollectionPanel
              tree={tree}
              selected={collection}
              select={selectCollection}
              active={active}
              apply={editing?.apply}
              theme={theme}
              button={buttonStyle}
              t={t}
            />
            <section aria-label={t("compositions")} style={{ display: "grid", gap: 6 }}>
              <h3 style={subtitleStyle}>{t("compositions")}</h3>
              {contents.compositions.length === 0 ? (
                <>
                  <p style={{ margin: 0, color: theme.muted }}>{t("noCompositions")}</p>
                  {sheetOutside && (
                    <span>
                      {sheet.name} ({t("outsideCollection")})
                    </span>
                  )}
                </>
              ) : (
                <select
                  aria-label={t("compositions")}
                  style={{ ...buttonStyle, width: "100%", minWidth: 0 }}
                  value={sheet?.id}
                  onChange={(event) => switchSheet(event.target.value)}
                >
                  {sheetOutside && (
                    <option value={sheet.id} disabled>
                      {sheet.name} ({t("outsideCollection")})
                    </option>
                  )}
                  {contents.compositions.map(({ id, name }) => (
                    <option value={id} key={id}>
                      {name}
                    </option>
                  ))}
                </select>
              )}
              {editing && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                  <button
                    type="button"
                    style={buttonStyle}
                    onClick={() => {
                      cancelEdits();
                      setNaming({ name: sheet ? "" : t("firstSheet") });
                    }}
                  >
                    {t("newSheet")}
                  </button>
                  {sheet && (
                    <button
                      type="button"
                      style={buttonStyle}
                      onClick={() => {
                        cancelEdits();
                        setNaming({ sheet, name: sheet.name });
                      }}
                    >
                      {t("renameSheet")}
                    </button>
                  )}
                </div>
              )}
              {editing && sheet && (
                <CollectionMembership
                  key={sheet.id}
                  collections={document.collections}
                  choices={choices}
                  selected={collection}
                  member={{ kind: "composition", id: sheet.id }}
                  name={sheet.name}
                  active={active}
                  apply={editing.apply}
                  button={buttonStyle}
                  t={t}
                />
              )}
            </section>
            <section
              aria-label={t("materials")}
              style={{
                display: "grid",
                gap: 8,
                minHeight: 140,
                alignContent: "start",
                padding: 8,
                border: `1px dashed ${theme.line}`,
                borderRadius: 6,
              }}
            >
              <h3 style={subtitleStyle}>{t("materials")}</h3>
              {library && (
                <button type="button" style={buttonStyle} onClick={library.onPick} disabled={library.busy}>
                  {t(library.busy ? "importBusy" : "addImages")}
                </button>
              )}
              {contents.materials.length === 0 && (
                <p style={{ margin: 0, color: theme.muted }}>{t("noMaterials")}</p>
              )}
              {library && (
                <p style={{ margin: 0, color: theme.muted }}>
                  {t(collection ? "collectionImport" : "dropImages")}
                </p>
              )}
              {contents.materials.length > 0 && (
                <ul role="list" style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 4 }}>
                  {contents.materials.map(({ item, kind }) => {
                    const imageSource = kind === "original" ? library?.imageSource(item.id) : undefined;
                    const pressed = material?.id === item.id && material.kind === kind;
                    return (
                      <li key={`${kind}:${item.id}`} style={{ minWidth: 0 }}>
                        <MaterialButton
                          name={item.name}
                          selected={pressed}
                          ref={pressed && editing ? selectedCard : undefined}
                          target={
                            active && editing && mode === "assemble" && sheet ? materialTarget : undefined
                          }
                          onPlace={(point, forceNew) => place({ kind, id: item.id }, { point, forceNew })}
                          onClick={() => {
                            selectMaterial({ kind, id: item.id });
                            setNoSpace(false);
                          }}
                          style={{
                            ...buttonStyle,
                            display: "flex",
                            width: "100%",
                            alignItems: "center",
                            gap: 8,
                            paddingInline: 4,
                            textAlign: "start",
                            color: pressed ? theme.onPrimary : theme.text,
                            background: pressed ? theme.primary : theme.paper,
                          }}
                        >
                          {imageSource && library && "path" in item && (
                            <MaterialImage
                              original={item}
                              source={imageSource}
                              onError={library.onImageError}
                            />
                          )}
                        </MaterialButton>
                      </li>
                    );
                  })}
                </ul>
              )}
              {materialOutside && (
                <span>
                  {selected.name} ({t("outsideCollection")})
                </span>
              )}
              {editing && material && selected && mode === "assemble" && (
                <button type="button" style={buttonStyle} onClick={() => place(material)}>
                  {t("placeImage")}
                </button>
              )}
              {editing && material && selected && (
                <CollectionMembership
                  key={`${material.kind}:${material.id}`}
                  collections={document.collections}
                  choices={choices}
                  selected={collection}
                  member={material}
                  name={selected.name}
                  active={active}
                  apply={editing.apply}
                  button={buttonStyle}
                  t={t}
                />
              )}
              {editing && selected && !materialOutside && (
                <>
                  <button
                    type="button"
                    style={buttonStyle}
                    disabled={!!usage}
                    aria-describedby={usage ? usageId : undefined}
                    onClick={removeMaterial}
                  >
                    {t("deleteMaterial")}
                  </button>
                  {usage && (
                    <p id={usageId} ref={usageNote} style={{ margin: 0, color: theme.muted }}>
                      {t(usage.kind === "sheet" ? "usedOnSheet" : "usedByFragment").replace(
                        "{name}",
                        () => usage.name,
                      )}
                    </p>
                  )}
                </>
              )}
              {noSpace && mode === "assemble" && <p role="status">{t("noSpace")}</p>}
            </section>
          </div>
        </aside>
        <section
          ref={canvasPanel}
          tabIndex={-1}
          aria-label={t("workspaceCanvas")}
          style={{ display: "grid", gridTemplateRows: "minmax(0, 1fr)", minWidth: 0, minHeight: 0 }}
        >
          {sheet && shownSheet && mode === "assemble" ? (
            <div style={{ display: "grid", gridTemplateRows: "auto minmax(0, 1fr) auto", minHeight: 0 }}>
              <SheetSurface
                key={sheet.id}
                active={active}
                document={document}
                sheet={sheet}
                shownSheet={shownSheet}
                palette={theme}
                button={buttonStyle}
                t={t}
                language={language}
                imageSource={library?.imageSource}
                output={editing?.output}
                selectedId={selectedFrame?.id}
                select={chooseFrame}
                applyRepeat={
                  editing &&
                  ((next, frame) => {
                    let applied = false;
                    editing.apply(
                      changeSheet(sheet.id, (current) => {
                        if (current !== sheet) return current;
                        applied = true;
                        return next;
                      }),
                    );
                    if (applied && frame) chooseFrame(frame);
                  })
                }
                addFrame={editing && addBlankFrame}
                toggleSnap={() => setSnap((value) => !value)}
                canvasEditing={
                  editing && {
                    snap,
                    crop:
                      shownFrame && cropSource ? { frame: shownFrame, source: cropSource.rect } : undefined,
                    previewMotion: (base, next) => setDraft({ base, sheet: next }),
                    finishMotion: (base, next) => {
                      setDraft(undefined);
                      editing.apply(changeSheet(base.id, (current) => (current === base ? next : current)));
                      setNoSpace(false);
                    },
                    cancelMotion: () => setDraft(undefined),
                    beginCrop,
                    previewCrop,
                    endCrop,
                    materialTarget,
                  }
                }
                toggleFull={toggleFull}
                full={full}
              />
            </div>
          ) : mode === "slice" && sliceOriginal && slice ? (
            <SliceSurface
              key={sliceOriginal.id}
              active={active}
              original={sliceOriginal}
              fragment={area?.fragment}
              source={library?.imageSource(sliceOriginal.id)}
              markup={slice}
              editing={!!editing}
              palette={theme}
              button={buttonStyle}
              t={t}
              full={full}
              toggleFull={toggleFull}
              snap={snap}
              toggleSnap={() => setSnap((value) => !value)}
              output={editing?.sliceOutput}
            />
          ) : (
            <div
              style={{
                display: "grid",
                placeItems: "center",
                margin: 16,
                padding: 16,
                border: `1px dashed ${theme.line}`,
                borderRadius: 8,
                color: theme.muted,
                textAlign: "center",
              }}
            >
              <div>
                <p role="status">{t(mode === "assemble" ? "noComposition" : "noSheet")}</p>
                {editing && active && mode === "assemble" && (
                  <button type="button" style={buttonStyle} onClick={addBlankFrame}>
                    {t("addFrame")}
                  </button>
                )}
                {full && (
                  <button type="button" style={buttonStyle} onClick={toggleFull}>
                    {t("exitFullView")}
                  </button>
                )}
              </div>
            </div>
          )}
        </section>
        <aside
          id={inspectorId}
          hidden={!inspectorOpen}
          aria-label={t("inspector")}
          style={{ ...panelStyle, borderInlineStart: line }}
        >
          <h2 style={titleStyle}>{t("inspector")}</h2>
          {editing && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 16 }}>
              <button
                type="button"
                style={buttonStyle}
                disabled={!editing.canUndo && !crop}
                onClick={() => history("undo")}
              >
                {t(mode === "slice" ? "undoProject" : "undo")}
              </button>
              <button
                type="button"
                style={buttonStyle}
                disabled={!editing.canRedo || !!crop}
                onClick={() => history("redo")}
              >
                {t(mode === "slice" ? "redoProject" : "redo")}
              </button>
            </div>
          )}
          {editing && mode === "assemble" && (
            <div style={{ display: "grid", gap: 8, marginTop: 16 }}>
              <TemplateControls
                active={active}
                sheet={sheet}
                library={editing.layouts}
                button={buttonStyle}
                t={t}
                newSheet={!!sheet?.frames.length}
                apply={applyTemplate}
              />
              {(document.originals.length > 0 || document.fragments.length > 0) && (
                <AutoLayoutControls
                  document={document}
                  active={active}
                  newSheet={!!sheet?.frames.length}
                  button={buttonStyle}
                  t={t}
                  apply={arrangeMaterials}
                />
              )}
              {sheet && (
                <SheetControls
                  key={sheet.id}
                  canvas={sheet.canvas}
                  button={buttonStyle}
                  t={t}
                  onSize={(size) =>
                    editing.apply(changeSheet(sheet.id, (current) => resizeSheet(current, size)))
                  }
                  onBackground={(background) =>
                    editing.apply(
                      changeSheet(sheet.id, (current) =>
                        current.canvas.background === background
                          ? current
                          : { ...current, canvas: { ...current.canvas, background } },
                      ),
                    )
                  }
                />
              )}
              {selectedFrame && shownFrame && sheet && (
                <FrameControls
                  key={selectedFrame.id}
                  frame={shownFrame}
                  button={buttonStyle}
                  t={t}
                  cropping={!!crop}
                  gap={splitGap}
                  setGap={setSplitGap}
                  onSplit={applySplit}
                  onRect={(rect) =>
                    applyFrame(selectedFrame, withRect(selectedFrame, fitFrame(rect, sheet.canvas)))
                  }
                  onAlign={(alignment) =>
                    applyFrame(
                      selectedFrame,
                      withRect(selectedFrame, alignFrame(selectedFrame.rect, sheet.canvas, alignment)),
                    )
                  }
                  onFit={changeFit}
                  onAction={frameAction}
                  onCrop={() => beginCrop(selectedFrame)}
                />
              )}
            </div>
          )}
          {mode === "slice" && sliceOriginal && slice ? (
            <div style={{ marginTop: 16 }}>
              <p style={{ margin: 0 }}>{sliceOriginal.name}</p>
              {editing && (
                <div key={sliceOriginal.id} style={{ marginTop: 16 }}>
                  <TemplateControls
                    active={active}
                    sheet={slice.sheet}
                    library={editing.layouts}
                    button={buttonStyle}
                    t={t}
                    newSheet={false}
                    apply={applyTemplate}
                  />
                  <SliceControls
                    active={active}
                    markup={slice}
                    apply={editing.apply}
                    button={buttonStyle}
                    t={t}
                  />
                </div>
              )}
            </div>
          ) : selected && area ? (
            <div style={{ display: "grid", gap: 8, marginTop: 16 }}>
              {selectedImage && library && (
                <MaterialImage
                  key={selected.id}
                  original={area.original}
                  source={selectedImage}
                  preview
                  onError={library.onImageError}
                />
              )}
              <p style={{ margin: 0 }}>{selected.name}</p>
              <p style={{ margin: 0, color: theme.muted }} title={t("imageDimensions")}>
                {area.rect.width} × {area.rect.height}
              </p>
            </div>
          ) : (
            !selectedFrame && <p style={{ margin: "16px 0 0", color: theme.muted }}>{t("noSelection")}</p>
          )}
        </aside>
      </div>
      <dialog
        ref={nameDialog}
        aria-label={t(naming?.sheet ? "renameSheet" : "newSheet")}
        onClose={() => setNaming(undefined)}
        style={{ border: line, borderRadius: 8, background: theme.paper, color: theme.text }}
      >
        {naming && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              nameSheet();
            }}
            style={{ display: "grid", gap: 12 }}
          >
            <label style={{ display: "grid", gap: 4 }}>
              {t("sheetName")}
              <input
                type="text"
                autoFocus
                required
                value={naming.name}
                style={buttonStyle}
                onChange={(event) => setNaming({ ...naming, name: event.target.value })}
              />
            </label>
            <div style={{ display: "flex", gap: 6 }}>
              <button type="submit" style={buttonStyle} disabled={!naming.name.trim()}>
                {t(naming.sheet ? "saveSheetName" : "createSheet")}
              </button>
              <button type="button" style={buttonStyle} onClick={() => nameDialog.current?.close()}>
                {t("cancel")}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </div>
  );
}
