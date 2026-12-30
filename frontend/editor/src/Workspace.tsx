import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent,
  type HTMLAttributes,
} from "react";
import type { Original, ProjectDocument } from "./document.js";
import { messages } from "./messages.js";
import type { DocumentChange } from "./history.js";
import { changeSheet, placeOriginal, resizeSheet } from "./sheet.js";
import { SheetControls } from "./SheetControls.js";
import { SheetSurface, type SheetOutput } from "./SheetSurface.js";
import type { WorkspaceImage } from "./sheetImages.js";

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
}

export interface WorkspaceProps {
  document: ProjectDocument;
  language: keyof typeof messages;
  theme: WorkspaceTheme;
  editing?: WorkspaceEditing;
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

function LibrarySection({
  title,
  entries,
  empty,
  muted,
}: {
  title: string;
  entries: readonly { id: string; name: string }[];
  empty: string;
  muted: string;
}) {
  return (
    <section>
      <h3 style={subtitleStyle}>{title}</h3>
      {entries.length === 0 ? (
        <p style={{ margin: "4px 0 0", color: muted }}>{empty}</p>
      ) : (
        <ul style={{ margin: "4px 0 0", paddingInlineStart: 20 }}>
          {entries.map((item) => (
            <li key={item.id}>{item.name}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Общая компоновка редактора. Режим и открытые панели не входят в документ. */
export function Workspace({ document, language, theme, library, editing }: WorkspaceProps) {
  const [mode, setMode] = useState<(typeof modes)[number]>("assemble");
  const [libraryOpen, setLibraryOpen] = useState(true);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [selectedId, setSelectedId] = useState<string>();
  const [selectedFrameId, selectFrame] = useState<string>();
  const [noSpace, setNoSpace] = useState(false);
  const [full, setFull] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const sheet = document.compositions[0];
  const selectedFrame = sheet?.frames.find(({ id }) => id === selectedFrameId);
  const selected = document.originals.find((item) => item.id === selectedId);
  const selectedImage = selected && library?.imageSource(selected.id);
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

  function placeSelected() {
    if (!selected || !editing) return;
    let placed: { frameId?: string } = {};
    editing.apply((current) => {
      const original = current.originals.find(({ id }) => id === selected.id);
      if (!original) return current;
      const next = placeOriginal(current, original, t("firstSheet"), selectedFrame?.id);
      placed = next;
      return next.document;
    });
    setNoSpace(placed.frameId === undefined);
    if (placed.frameId) selectFrame(placed.frameId);
  }

  return (
    <div
      ref={root}
      lang={language}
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
              onClick={() => setMode(value)}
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
            <LibrarySection
              title={t("collections")}
              entries={document.collections}
              empty={t("noCollections")}
              muted={theme.muted}
            />
            <LibrarySection
              title={t("compositions")}
              entries={document.compositions}
              empty={t("noCompositions")}
              muted={theme.muted}
            />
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
              {document.originals.length === 0 && document.fragments.length === 0 && (
                <p style={{ margin: 0, color: theme.muted }}>{t("noMaterials")}</p>
              )}
              {library && <p style={{ margin: 0, color: theme.muted }}>{t("dropImages")}</p>}
              {document.originals.length > 0 && (
                <ul role="list" style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 4 }}>
                  {document.originals.map((original) => {
                    const imageSource = library?.imageSource(original.id);
                    return (
                      <li key={original.id} style={{ minWidth: 0 }}>
                        <button
                          type="button"
                          title={original.name}
                          aria-pressed={selectedId === original.id}
                          onClick={() => {
                            setSelectedId(original.id);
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
                            color: selectedId === original.id ? theme.onPrimary : theme.text,
                            background: selectedId === original.id ? theme.primary : theme.paper,
                          }}
                        >
                          {imageSource && library && (
                            <MaterialImage
                              original={original}
                              source={imageSource}
                              onError={library.onImageError}
                            />
                          )}
                          <span style={{ overflowWrap: "anywhere", minWidth: 0 }}>{original.name}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
              {editing && selected && mode === "assemble" && (
                <button type="button" style={buttonStyle} onClick={placeSelected}>
                  {t("placeImage")}
                </button>
              )}
              {noSpace && mode === "assemble" && <p role="status">{t("noSpace")}</p>}
              {document.fragments.length > 0 && (
                <ul style={{ margin: 0, paddingInlineStart: 20 }}>
                  {document.fragments.map((item) => (
                    <li key={item.id}>{item.name}</li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </aside>
        <section
          aria-label={t("workspaceCanvas")}
          style={{ display: "grid", gridTemplateRows: "minmax(0, 1fr)", minWidth: 0, minHeight: 0 }}
        >
          {sheet && mode === "assemble" ? (
            <div style={{ display: "grid", gridTemplateRows: "auto minmax(0, 1fr) auto", minHeight: 0 }}>
              <SheetSurface
                document={document}
                sheet={sheet}
                palette={theme}
                button={buttonStyle}
                t={t}
                imageSource={library?.imageSource}
                output={editing?.output}
                selectedId={selectedFrame?.id}
                select={(frame) => selectFrame(frame?.id)}
                toggleFull={toggleFull}
                full={full}
              />
            </div>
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
          {editing && mode === "assemble" && (sheet || editing.canRedo) && (
            <div style={{ display: "grid", gap: 8, marginTop: 16 }}>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                <button
                  type="button"
                  style={buttonStyle}
                  disabled={!editing.canUndo}
                  onClick={() => {
                    setNoSpace(false);
                    editing.undo();
                  }}
                >
                  {t("undo")}
                </button>
                <button type="button" style={buttonStyle} disabled={!editing.canRedo} onClick={editing.redo}>
                  {t("redo")}
                </button>
              </div>
              {sheet && (
                <SheetControls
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
              {selectedFrame && (
                <p role="status" style={{ margin: 0 }}>
                  {t(selectedFrame.content === null ? "emptyFrame" : "chosenFrame")}
                </p>
              )}
            </div>
          )}
          {selected ? (
            <div style={{ display: "grid", gap: 8, marginTop: 16 }}>
              {selectedImage && library && (
                <MaterialImage
                  key={selected.id}
                  original={selected}
                  source={selectedImage}
                  preview
                  onError={library.onImageError}
                />
              )}
              <p style={{ margin: 0 }}>{selected.name}</p>
              <p style={{ margin: 0, color: theme.muted }} title={t("imageDimensions")}>
                {selected.width} × {selected.height}
              </p>
            </div>
          ) : (
            !selectedFrame && <p style={{ margin: "16px 0 0", color: theme.muted }}>{t("noSelection")}</p>
          )}
        </aside>
      </div>
    </div>
  );
}
