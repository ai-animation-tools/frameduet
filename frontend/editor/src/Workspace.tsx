import { useId, useState, type CSSProperties } from "react";
import type { ProjectDocument } from "./document.js";
import { messages } from "./messages.js";

const modes = ["assemble", "slice"] as const;

const titleStyle: CSSProperties = { margin: 0, fontSize: "1rem", fontWeight: 700 };
const subtitleStyle: CSSProperties = { margin: 0, fontSize: "0.875rem", fontWeight: 500 };

type WorkspaceTheme = Record<"bg" | "paper" | "line" | "text" | "muted" | "primary" | "onPrimary", string>;

export interface WorkspaceProps {
  document: ProjectDocument;
  language: keyof typeof messages;
  theme: WorkspaceTheme;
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
export function Workspace({ document, language, theme }: WorkspaceProps) {
  const [mode, setMode] = useState<(typeof modes)[number]>("assemble");
  const [libraryOpen, setLibraryOpen] = useState(true);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const libraryId = useId();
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
          style={{ ...panelStyle, borderInlineEnd: line }}
        >
          <h2 style={titleStyle}>{t("library")}</h2>
          <div style={{ display: "grid", gap: 20, marginTop: 16 }}>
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
            <LibrarySection
              title={t("materials")}
              entries={[
                ...document.originals.map(({ id, name }) => ({ id: `original:${id}`, name })),
                ...document.fragments.map(({ id, name }) => ({ id: `fragment:${id}`, name })),
              ]}
              empty={t("noMaterials")}
              muted={theme.muted}
            />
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
          <p style={{ margin: "16px 0 0", color: theme.muted }}>{t("noSelection")}</p>
        </aside>
      </div>
    </div>
  );
}
