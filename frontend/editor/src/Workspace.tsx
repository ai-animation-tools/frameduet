import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent,
  type HTMLAttributes,
  type KeyboardEvent as ReactKeyboardEvent,
  type ComponentType,
} from "react";
import {
  sourceArea,
  type Composition,
  type Frame,
  type FrameContent,
  type MemberKind,
  type Original,
  type ProjectDocument,
  type Reference,
  type SourceKind,
} from "./document.js";
import { CropControls, FrameControls, frameActions, type FrameAction } from "./FrameControls.js";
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
import { CommandMenu, type Command, type MenuAnchor } from "./CommandMenu.js";
import { HelpDialog, type HelpTopic } from "./HelpDialog.js";
import { IconButton } from "./IconButton.js";
import { LibrarySection } from "./LibrarySection.js";
import { MaterialButton } from "./MaterialButton.js";
import type { MaterialTarget } from "./SheetCanvas.js";
import { SheetControls } from "./SheetControls.js";
import { SheetSurface, type SheetOutput } from "./SheetSurface.js";
import type { WorkspaceImage } from "./sheetImages.js";
import { SliceControls } from "./SliceControls.js";
import type { SliceOutput } from "./SliceExport.js";
import { SliceSurface } from "./SliceSurface.js";
import {
  sliceExportAll,
  sliceExportFragment,
  sliceExportSelected,
  type SliceOutputActions,
  type SurfaceViewActions,
} from "./surfaceCommands.js";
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
  membersInSection,
  moveMember,
  sameMember,
} from "./collections.js";
import { CollectionPanel } from "./CollectionPanel.js";
import { CollectionMembership } from "./CollectionMembership.js";

const modes = ["assemble", "slice"] as const;

const titleStyle: CSSProperties = { margin: 0, fontSize: "1rem", fontWeight: 700 };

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

export interface WorkspaceMenus {
  edit: readonly Command[];
  view: readonly Command[];
  help: readonly Command[];
  files: readonly Command[];
}

export interface WorkspaceProps {
  /** Оболочка может добавить меню приложения рядом с общими командами. */
  menuBar?: ComponentType<{ menus: WorkspaceMenus; active: boolean }>;
  document: ProjectDocument;
  language: keyof typeof messages;
  theme: WorkspaceTheme;
  editing?: WorkspaceEditing;
  /** Открытие проекта и настройки принадлежат оболочке. */
  openProject?: Command;
  desktopHelp?: boolean;
  /** Подсказки не входят в документ, предпочтение хранит оболочка. */
  showHints?: boolean;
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
export function Workspace({
  document,
  language,
  theme,
  library,
  editing,
  openProject,
  desktopHelp,
  showHints = true,
  active = true,
  menuBar: MenuBar,
}: WorkspaceProps) {
  const [mode, setMode] = useState<(typeof modes)[number]>("assemble");
  const [libraryOpen, setLibraryOpen] = useState(true);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [collectionId, selectCollection] = useState<string>();
  const [material, selectMaterial] = useState<Reference<SourceKind>>();
  const materialTarget = useRef<MaterialTarget>(null);
  const [materialMenu, setMaterialMenu] = useState<{ source: Reference<SourceKind>; anchor: MenuAnchor }>();
  const [membership, setMembership] = useState<Reference<MemberKind>>();
  const [sheetMenu, setSheetMenu] = useState<MenuAnchor>();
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
  const [gridView, setGridView] = useState<{ target?: string; enabled: boolean }>();
  const [canExport, setCanExport] = useState(false);
  const [repeatCaption, setRepeatCaption] = useState("");
  const repeatAction = useRef<() => void>(null);
  const [sliceExportMask, setSliceExportMask] = useState(0);
  const [exportMenu, setExportMenu] = useState<MenuAnchor>();
  const helpAction = useRef<(topic?: HelpTopic) => void>(null);
  const startId = useId();
  const viewActions = useRef<SurfaceViewActions>(null);
  const exportAction = useRef<() => void>(null);
  const sliceExportActions = useRef<SliceOutputActions>(null);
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
  const frameArea = shownFrame?.content && sourceArea(document, shownFrame.content.source);
  const area = material && sourceArea(document, material);
  const selected = area?.fragment ?? area?.original;
  const selectedImage = !area?.fragment && area && library?.imageSource(area.original.id);
  const sliceOriginal = area?.original ?? document.originals[0];
  const slice = useSlice(sliceOriginal);
  const gridTarget = mode === "assemble" ? sheet?.id : sliceOriginal?.id;
  const grid = gridView?.target === gridTarget && !!gridView?.enabled;
  const toggleGrid = () => setGridView({ target: gridTarget, enabled: !grid });
  const collection = document.collections.find(({ id }) => id === collectionId);
  const tree = collectionTree(document.collections);
  const choices = collectionChoices(tree);
  const contents = libraryContents(document, collection);
  const sheetOutside = sheet && !contents.compositions.includes(sheet);
  const materialOutside = collection && selected && !contents.materials.some(({ item }) => item === selected);
  const usage = material && selected && !materialOutside && materialUsage(document, material);
  const selectedCard = useRef<HTMLButtonElement>(null);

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

  function switchMode(value: (typeof modes)[number]) {
    if (value !== mode) {
      cancelEdits();
      slice?.cancel();
    }
    setMode(value);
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

  function usageReason(reason: ReturnType<typeof materialUsage>) {
    return (
      reason &&
      t(reason.kind === "sheet" ? "usedOnSheet" : "usedByFragment").replace("{name}", () => reason.name)
    );
  }

  function removeMaterial(source = material) {
    if (
      !active ||
      !editing ||
      !source ||
      !contents.materials.some(({ item, kind }) => item.id === source.id && kind === source.kind)
    )
      return;
    if (materialUsage(document, source)) return;
    editing.apply(deleteMaterial(source));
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
      // Кнопка в свойствах исчезает вместе с рамкой. Фокус на холсте сохраняет доступ к отмене.
      canvasPanel.current?.focus({ preventScroll: true });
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
      event.target.closest("input, textarea, select, [contenteditable], dialog, [role=menu]")
    )
      return;
    const inLibrary = libraryPanel.current?.contains(event.target);
    const mod = event.ctrlKey || event.metaKey;
    if (event.key === "Delete") {
      if (
        mode === "slice" &&
        !inLibrary &&
        slice &&
        !mod &&
        !event.altKey &&
        !event.shiftKey &&
        !event.repeat
      ) {
        event.preventDefault();
        slice.deleteSelected();
        return;
      }
      if (mod || event.altKey || event.shiftKey || event.repeat) return;
      if (event.target === selectedCard.current) {
        event.preventDefault();
        if (usage && material)
          setMaterialMenu({ source: material, anchor: { element: selectedCard.current! } });
        else removeMaterial();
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

  const cropControls = crop && cropSource && (
    <CropControls
      frame={crop.base}
      source={cropSource.rect}
      content={crop.content}
      button={buttonStyle}
      t={t}
      onChange={previewCrop}
      onFit={changeFit}
      onFinish={(accept) => {
        endCrop(accept);
        canvasPanel.current?.focus({ preventScroll: true });
      }}
    />
  );
  const menuSource = materialMenu?.source;
  const menuUsage = menuSource && materialUsage(document, menuSource);
  const menuSection = collection && menuSource ? membersInSection(collection, menuSource.kind) : [];
  const menuIndex = menuSource ? menuSection.findIndex((entry) => sameMember(entry, menuSource)) : -1;
  const membershipArea =
    membership &&
    (membership.kind === "composition"
      ? document.compositions.find(({ id }) => id === membership.id)
      : sourceArea(document, { kind: membership.kind, id: membership.id }));
  const membershipName =
    membershipArea &&
    ("original" in membershipArea
      ? (membershipArea.fragment ?? membershipArea.original).name
      : membershipArea.name);
  const sheetMembers = collection ? membersInSection(collection, "composition") : [];
  const sheetMember = sheet && { kind: "composition" as const, id: sheet.id };
  const sheetIndex = sheetMember ? sheetMembers.findIndex((entry) => sameMember(entry, sheetMember)) : -1;
  function editSheet(current?: Composition) {
    cancelEdits();
    setNaming(current ? { sheet: current, name: current.name } : { name: sheet ? "" : t("firstSheet") });
  }

  const showLibrary = libraryOpen && !full;
  const showInspector = inspectorOpen && !full;
  const toggleLibrary = () => setLibraryOpen((open) => !open);
  const toggleInspector = () => setInspectorOpen((open) => !open);
  const undoCommand = {
    label: t(mode === "slice" ? "undoProject" : "undo"),
    disabled: !editing?.canUndo && !crop,
    run: () => history("undo"),
    shortcut: mode === "assemble" ? "Ctrl/⌘+Z" : undefined,
  };
  const redoCommand = {
    label: t(mode === "slice" ? "redoProject" : "redo"),
    disabled: !editing?.canRedo || !!crop,
    run: () => history("redo"),
    shortcut: mode === "assemble" ? "Ctrl/⌘+Shift+Z" : undefined,
  };
  const edit: Command[] = [undoCommand, redoCommand];
  if (mode === "slice" && slice) {
    edit.push(
      {
        label: t("undoMarkup"),
        disabled: !slice.canUndo,
        run: () => slice.history("undo"),
        shortcut: "Ctrl/⌘+Z",
      },
      {
        label: t("redoMarkup"),
        disabled: !slice.canRedo,
        run: () => slice.history("redo"),
        shortcut: "Ctrl/⌘+Shift+Z",
      },
      {
        label: t("deleteRegions"),
        disabled: !slice.selectedIds.size,
        run: slice.deleteSelected,
        shortcut: "Delete",
      },
    );
  } else if (mode === "assemble") {
    edit.push(
      ...frameActions.map((action) => ({
        label: t(action),
        disabled: !selectedFrame || !!crop || (action === "clearFrame" && !selectedFrame.content),
        run: () => frameAction(action),
      })),
    );
  }
  const exportSheet = { label: t("export"), disabled: !canExport, run: () => exportAction.current?.() };
  const fragmentExport = {
    label: t("exportFragment"),
    disabled: !(sliceExportMask & sliceExportFragment),
    run: () => sliceExportActions.current?.fragment(),
  };
  const sliceExports: Command[] = [
    {
      label: t("exportAllRegions"),
      disabled: !(sliceExportMask & sliceExportAll),
      run: () => sliceExportActions.current?.all(),
    },
    {
      label: t("exportSelectedRegions"),
      disabled: !(sliceExportMask & sliceExportSelected),
      run: () => sliceExportActions.current?.selected(),
    },
    ...(area?.fragment ? [fragmentExport] : []),
  ];
  const empty = !sheet && !sliceOriginal;
  const helpTopic = empty ? "start" : mode === "slice" ? "slice" : selectedFrame ? "frames" : "assemble";
  const starts = [
    ...(library && editing
      ? modes.map((value) => ({
          label: t(value === "assemble" ? "startAssembly" : "startSlice"),
          description: t(value === "assemble" ? "startAssemblyDetail" : "startSliceDetail"),
          disabled: library.busy,
          run: () => {
            switchMode(value);
            library.onPick();
          },
        }))
      : []),
    ...(openProject ? [{ ...openProject, description: t("startProjectDetail") }] : []),
  ];
  let hint: string | undefined;
  if (showHints && editing) {
    if (mode === "slice" && slice) {
      hint = t(slice.drawing ? "hintDraw" : slice.sheet.frames.length ? "hintRegions" : "hintMarkup");
    } else if (mode === "assemble") {
      if (crop) hint = t("hintCrop");
      else if (selectedFrame?.content) hint = t("hintSelectedFrame");
      else if (selectedFrame) hint = t(document.originals.length ? "hintEmptyFrame" : "hintBlank");
      else if (!sheet && document.originals.length > 1) hint = t("hintArrange");
      else if (document.originals.length) hint = t("hintImported");
    }
  }
  const menus: WorkspaceMenus = {
    edit,
    view: [
      { label: t("library"), pressed: showLibrary, run: toggleLibrary },
      { label: t("inspector"), pressed: showInspector, run: toggleInspector },
      { label: t("fitView"), disabled: !gridTarget, run: () => viewActions.current?.fit() },
      { label: t("grid"), pressed: grid, disabled: !gridTarget, run: toggleGrid, shortcut: "G" },
      { label: t("snap"), pressed: snap, disabled: !editing, run: () => setSnap((value) => !value) },
      { label: t(full ? "exitFullView" : "fullView"), run: toggleFull },
      ...(mode === "assemble"
        ? [
            {
              label: t("preview"),
              disabled: !sheet || !!crop || !!draft,
              run: () => viewActions.current?.preview?.(),
            },
          ]
        : []),
    ],
    help: [{ label: t("help"), run: () => helpAction.current?.(), shortcut: "F1" }],
    files: [
      ...(library ? [{ label: t("addImages"), disabled: library.busy, run: library.onPick }] : []),
      ...(mode === "assemble"
        ? editing?.output
          ? [exportSheet]
          : []
        : editing?.sliceOutput
          ? sliceExports
          : []),
    ],
  };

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
      <header>
        {MenuBar && (
          <div hidden={full}>
            <MenuBar menus={menus} active={active} />
          </div>
        )}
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
          <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
            <IconButton
              icon="library"
              label={t(libraryOpen ? "hideLibrary" : "showLibrary")}
              style={buttonStyle}
              aria-expanded={showLibrary}
              aria-controls={libraryId}
              onClick={toggleLibrary}
              disabled={full}
            />
            {editing && (
              <>
                <IconButton
                  icon="undo"
                  label={undoCommand.label}
                  style={buttonStyle}
                  disabled={undoCommand.disabled}
                  onClick={undoCommand.run}
                />
                <IconButton
                  icon="redo"
                  label={redoCommand.label}
                  style={buttonStyle}
                  disabled={redoCommand.disabled}
                  onClick={redoCommand.run}
                />
              </>
            )}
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
                onClick={() => switchMode(value)}
              >
                {t(value)}
              </button>
            ))}
          </div>
          <div style={{ display: "flex", justifyContent: "end", gap: 5 }}>
            {mode === "assemble" && editing?.output && (
              <button
                type="button"
                style={buttonStyle}
                disabled={exportSheet.disabled}
                onClick={exportSheet.run}
              >
                {exportSheet.label}
              </button>
            )}
            {mode === "slice" && editing?.sliceOutput && (
              <button
                type="button"
                style={buttonStyle}
                disabled={!sliceExportMask}
                aria-haspopup="menu"
                aria-expanded={!!exportMenu}
                onClick={(event) => setExportMenu({ element: event.currentTarget })}
              >
                {t("export")}
              </button>
            )}
            <IconButton
              icon="help"
              label={t("keyboardHelp")}
              style={buttonStyle}
              onClick={() => helpAction.current?.("keys")}
            />
            <IconButton
              icon="inspector"
              label={t(inspectorOpen ? "hideInspector" : "showInspector")}
              style={buttonStyle}
              aria-expanded={showInspector}
              aria-controls={inspectorId}
              onClick={toggleInspector}
              disabled={full}
            />
          </div>
        </div>
      </header>
      <div
        style={{
          display: "grid",
          gridTemplateRows: "minmax(0, 1fr)",
          gridTemplateColumns: [
            showLibrary ? "clamp(194px, 21vw, 276px)" : "",
            "minmax(0, 1fr)",
            showInspector ? "clamp(209px, 22vw, 284px)" : "",
          ].join(" "),
        }}
      >
        <aside
          ref={libraryPanel}
          tabIndex={-1}
          id={libraryId}
          hidden={!showLibrary}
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
          style={{
            ...panelStyle,
            display: showLibrary ? "grid" : undefined,
            gridTemplateRows: "auto minmax(0, 1fr) auto",
            gap: 8,
            overflow: "hidden",
            padding: 10,
            borderInlineEnd: line,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
            <h2 style={titleStyle}>{t("library")}</h2>
            {library && (
              <IconButton
                icon="add"
                label={t(library.busy ? "importBusy" : "addImages")}
                style={buttonStyle}
                disabled={library.busy}
                onClick={library.onPick}
              />
            )}
          </div>
          <div style={{ display: "grid", gap: 8, alignContent: "start", overflow: "auto", padding: 3 }}>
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
            <LibrarySection
              title={t("compositions")}
              button={buttonStyle}
              action={
                editing && (
                  <IconButton
                    icon="more"
                    label={t("compositionActions")}
                    style={buttonStyle}
                    aria-haspopup="menu"
                    aria-expanded={!!sheetMenu}
                    onClick={(event) => setSheetMenu({ element: event.currentTarget })}
                  />
                )
              }
            >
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
            </LibrarySection>
            <LibrarySection title={t("materials")} button={buttonStyle}>
              {contents.materials.length === 0 && (
                <p style={{ margin: 0, color: theme.muted }}>{t("noMaterials")}</p>
              )}
              {library && (collection || contents.materials.length === 0) && (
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
                      <li
                        key={`${kind}:${item.id}`}
                        style={{
                          minWidth: 0,
                          display: "grid",
                          gridTemplateColumns: editing ? "minmax(0, 1fr) 32px" : "minmax(0, 1fr)",
                          gap: 3,
                        }}
                      >
                        <MaterialButton
                          name={item.name}
                          selected={pressed}
                          ref={pressed && editing ? selectedCard : undefined}
                          target={
                            active && editing && mode === "assemble" && sheet ? materialTarget : undefined
                          }
                          onPlace={(point, forceNew) => place({ kind, id: item.id }, { point, forceNew })}
                          onMenu={
                            editing
                              ? (anchor) => setMaterialMenu({ source: { kind, id: item.id }, anchor })
                              : undefined
                          }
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
                        {editing && (
                          <IconButton
                            icon="more"
                            label={`${t("materialActions")} · ${item.name}`}
                            style={buttonStyle}
                            aria-haspopup="menu"
                            aria-expanded={menuSource?.id === item.id && menuSource.kind === kind}
                            onClick={(event) =>
                              setMaterialMenu({
                                source: { kind, id: item.id },
                                anchor: { element: event.currentTarget },
                              })
                            }
                          />
                        )}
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
            </LibrarySection>
          </div>
          {selected && area && (
            <div style={{ display: "grid", gap: 4, borderTop: line, paddingTop: 8 }}>
              <span style={{ color: theme.muted }}>{t("selectedMaterial")}</span>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 5 }}>
                <strong>{selected.name}</strong>
                {editing && material && materialOutside && (
                  <IconButton
                    icon="more"
                    label={`${t("materialActions")} · ${selected.name}`}
                    style={buttonStyle}
                    aria-haspopup="menu"
                    onClick={(event) =>
                      setMaterialMenu({ source: material, anchor: { element: event.currentTarget } })
                    }
                  />
                )}
              </div>
              <small aria-label={t("imageDimensions")}>
                {area.rect.width} × {area.rect.height}
              </small>
              {editing && material && mode === "assemble" && (
                <button type="button" style={buttonStyle} onClick={() => place(material)}>
                  {t("placeImage")}
                </button>
              )}
              {noSpace && mode === "assemble" && <p role="status">{t("noSpace")}</p>}
            </div>
          )}
        </aside>
        <section
          ref={canvasPanel}
          tabIndex={-1}
          aria-label={t("workspaceCanvas")}
          style={{
            display: "grid",
            gridTemplateRows: hint ? "minmax(0, 1fr) auto" : "minmax(0, 1fr)",
            minWidth: 0,
            minHeight: 0,
          }}
        >
          {sheet && shownSheet && mode === "assemble" ? (
            <div
              style={{
                display: "grid",
                gridTemplateRows:
                  showInspector || !crop ? "auto minmax(0, 1fr) auto" : "auto auto minmax(0, 1fr) auto",
                minHeight: 0,
              }}
            >
              {!showInspector && cropControls}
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
                grid={grid}
                toggleGrid={toggleGrid}
                viewActions={viewActions}
                exportAction={exportAction}
                exportAvailable={setCanExport}
                repeatAction={repeatAction}
                reportRepeatCaption={setRepeatCaption}
                showRepeatButton={!showInspector}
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
              grid={grid}
              toggleGrid={toggleGrid}
              viewActions={viewActions}
              exportActions={sliceExportActions}
              onExportMask={setSliceExportMask}
            />
          ) : (
            <div
              style={{
                display: "grid",
                placeItems: "safe center",
                overflow: "auto",
                margin: 16,
                padding: 16,
                border: `1px dashed ${theme.line}`,
                borderRadius: 8,
                color: theme.muted,
                textAlign: "center",
              }}
            >
              <div>
                {empty && starts.length > 0 && (
                  <div aria-labelledby={startId} style={{ maxWidth: 380, marginInline: "auto" }}>
                    <h2 id={startId} style={{ ...titleStyle, color: theme.text, marginBlockEnd: 10 }}>
                      {t("quickStart")}
                    </h2>
                    <div style={{ display: "grid", gap: 6, marginBlockEnd: 12 }}>
                      {starts.map(({ label, description, disabled, run }, index) => (
                        <button
                          key={label}
                          type="button"
                          aria-label={label}
                          aria-describedby={`${startId}-${index}`}
                          disabled={!active || disabled}
                          onClick={run}
                          style={{ ...buttonStyle, textAlign: "start", paddingBlock: 7 }}
                        >
                          {label}
                          <span
                            id={`${startId}-${index}`}
                            style={{
                              display: "block",
                              color: theme.muted,
                              fontSize: "0.82rem",
                              fontWeight: 400,
                            }}
                          >
                            {description}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <p role="status">{t(mode === "assemble" ? "noComposition" : "noSheet")}</p>
                {editing && active && mode === "assemble" && (
                  <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 5 }}>
                    <button type="button" style={buttonStyle} onClick={() => editSheet()}>
                      {t("newSheet")}
                    </button>
                    <button type="button" style={buttonStyle} onClick={addBlankFrame}>
                      {t("addFrame")}
                    </button>
                  </div>
                )}
                {full && (
                  <button type="button" style={buttonStyle} onClick={toggleFull}>
                    {t("exitFullView")}
                  </button>
                )}
              </div>
            </div>
          )}
          {hint && (
            <p
              style={{
                margin: 0,
                padding: "6px 12px",
                borderTop: line,
                color: theme.muted,
                fontSize: "0.82rem",
                background: theme.paper,
              }}
            >
              {hint}
            </p>
          )}
        </section>
        <aside
          id={inspectorId}
          hidden={!showInspector}
          aria-label={t("inspector")}
          style={{ ...panelStyle, borderInlineStart: line }}
        >
          <h2 style={titleStyle}>{t("inspector")}</h2>
          {mode === "assemble" && showInspector && cropControls}
          {editing && mode === "assemble" && (
            <div hidden={!!crop} style={crop ? undefined : { display: "grid", gap: 12, marginTop: 12 }}>
              {selectedFrame && shownFrame && sheet && !crop && (
                <FrameControls
                  frame={shownFrame}
                  button={buttonStyle}
                  t={t}
                  number={sheet.frames.indexOf(selectedFrame) + 1}
                  name={frameArea ? (frameArea.fragment ?? frameArea.original).name : undefined}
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
              {sheet && (
                <details open={!selectedFrame} key={selectedFrame ? "frame" : "canvas"}>
                  <summary>{t("sheetSettings")}</summary>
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
                </details>
              )}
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
              {editing.layouts && (
                <details>
                  <summary>{t("layoutTemplate")}</summary>
                  <TemplateControls
                    active={active}
                    sheet={sheet}
                    library={editing.layouts}
                    button={buttonStyle}
                    t={t}
                    newSheet={!!sheet?.frames.length}
                    apply={applyTemplate}
                  />
                </details>
              )}
            </div>
          )}
          {mode === "assemble" && !crop && repeatCaption && (
            <button
              type="button"
              style={{ ...buttonStyle, width: "100%", marginTop: 10 }}
              disabled={!!draft}
              onClick={() => repeatAction.current?.()}
            >
              {repeatCaption}
            </button>
          )}
          {mode === "slice" && sliceOriginal && slice ? (
            <div style={{ marginTop: 16 }}>
              <p style={{ margin: 0 }}>{sliceOriginal.name}</p>
              {area?.fragment && editing?.sliceOutput && (
                <button
                  type="button"
                  style={{ ...buttonStyle, width: "100%", marginTop: 6 }}
                  disabled={fragmentExport.disabled}
                  onClick={fragmentExport.run}
                >
                  {fragmentExport.label}
                </button>
              )}
              {editing && (
                <div key={sliceOriginal.id} style={{ marginTop: 16 }}>
                  {editing.layouts && (
                    <details>
                      <summary>{t("layoutTemplate")}</summary>
                      <TemplateControls
                        active={active}
                        sheet={slice.sheet}
                        library={editing.layouts}
                        button={buttonStyle}
                        t={t}
                        newSheet={false}
                        apply={applyTemplate}
                      />
                    </details>
                  )}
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
          ) : selected && area && !selectedFrame ? (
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
      {exportMenu && (
        <CommandMenu
          label={t("export")}
          anchor={exportMenu}
          commands={sliceExports}
          button={buttonStyle}
          onClose={() => setExportMenu(undefined)}
        />
      )}
      <HelpDialog
        action={helpAction}
        active={active && !library?.busy}
        scope={root}
        context={helpTopic}
        language={language}
        palette={theme}
        editing={!!editing}
        importing={!!library}
        project={desktopHelp}
        openProject={!!openProject}
        templates={!!editing?.layouts}
        sheetOutput={!!editing?.output}
        sliceOutput={!!editing?.sliceOutput}
        settings={desktopHelp}
      />
      {editing && sheetMenu && (
        <CommandMenu
          label={t("compositionActions")}
          anchor={sheetMenu}
          button={buttonStyle}
          onClose={() => setSheetMenu(undefined)}
          commands={[
            { label: t("newSheet"), run: () => editSheet() },
            { label: t("renameSheet"), disabled: !sheet, run: () => editSheet(sheet) },
            ...(sheetMember && choices.length
              ? [{ label: t("sheetMembership"), run: () => setMembership(sheetMember) }]
              : []),
            ...(sheetMember && collection && sheetMembers.length > 1 && sheetIndex >= 0
              ? [
                  {
                    label: t("memberEarlier"),
                    disabled: sheetIndex === 0,
                    run: () => editing.apply(moveMember(collection.id, sheetMember, -1)),
                  },
                  {
                    label: t("memberLater"),
                    disabled: sheetIndex === sheetMembers.length - 1,
                    run: () => editing.apply(moveMember(collection.id, sheetMember, 1)),
                  },
                ]
              : []),
          ]}
        />
      )}
      {editing && menuSource && (
        <CommandMenu
          label={t("materialActions")}
          anchor={materialMenu.anchor}
          button={buttonStyle}
          onClose={() => setMaterialMenu(undefined)}
          commands={[
            ...(mode === "assemble" ? [{ label: t("placeImage"), run: () => place(menuSource) }] : []),
            ...(choices.length
              ? [{ label: t("materialMembership"), run: () => setMembership(menuSource) }]
              : []),
            ...(collection && menuSection.length > 1 && menuIndex >= 0
              ? [
                  {
                    label: t("memberEarlier"),
                    disabled: menuIndex === 0,
                    run: () => editing.apply(moveMember(collection.id, menuSource, -1)),
                  },
                  {
                    label: t("memberLater"),
                    disabled: menuIndex === menuSection.length - 1,
                    run: () => editing.apply(moveMember(collection.id, menuSource, 1)),
                  },
                ]
              : []),
            ...(contents.materials.some(
              ({ item, kind }) => item.id === menuSource.id && kind === menuSource.kind,
            )
              ? [
                  {
                    label: t("deleteMaterial"),
                    reason: usageReason(menuUsage),
                    run: () => removeMaterial(menuSource),
                  },
                ]
              : []),
          ]}
        />
      )}
      {editing && membership && membershipName && (
        <CollectionMembership
          collections={document.collections}
          choices={choices}
          member={membership}
          name={membershipName}
          active={active}
          apply={editing.apply}
          button={buttonStyle}
          t={t}
          onClosed={() => setMembership(undefined)}
        />
      )}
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
