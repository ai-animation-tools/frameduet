import { useId, useState, type CSSProperties, type DragEvent, type HTMLAttributes } from "react";
import type { Original, ProjectDocument } from "./document.js";
import { messages } from "./messages.js";

const modes = ["assemble", "slice"] as const;

const titleStyle: CSSProperties = { margin: 0, fontSize: "1rem", fontWeight: 700 };
const subtitleStyle: CSSProperties = { margin: 0, fontSize: "0.875rem", fontWeight: 500 };

type WorkspaceTheme = Record<"bg" | "paper" | "line" | "text" | "muted" | "primary" | "onPrimary", string>;

interface WorkspaceImage {
  url: string;
  orientation?: "from-image" | "none";
}

export interface WorkspaceProps {
  document: ProjectDocument;
  language: keyof typeof messages;
  theme: WorkspaceTheme;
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
export function Workspace({ document, language, theme, library }: WorkspaceProps) {
  const [mode, setMode] = useState<(typeof modes)[number]>("assemble");
  const [libraryOpen, setLibraryOpen] = useState(true);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [selectedId, setSelectedId] = useState<string>();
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

  return (
    <div
      lang={language}
      onDragOver={preventFileNavigation}
      onDrop={preventFileNavigation}
      style={{
        height: "100%",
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
                          onClick={() => setSelectedId(original.id)}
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
          <p role="status">{t(mode === "assemble" ? "noComposition" : "noSheet")}</p>
        </section>
        <aside
          id={inspectorId}
          hidden={!inspectorOpen}
          aria-label={t("inspector")}
          style={{ ...panelStyle, borderInlineStart: line }}
        >
          <h2 style={titleStyle}>{t("inspector")}</h2>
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
            <p style={{ margin: "16px 0 0", color: theme.muted }}>{t("noSelection")}</p>
          )}
        </aside>
      </div>
    </div>
  );
}
