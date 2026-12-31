import {
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type Ref,
  type RefObject,
} from "react";
import { messages } from "./messages.js";

type Language = keyof typeof messages;
type Key = keyof typeof messages.ru;
export type HelpTopic =
  | "start"
  | "assemble"
  | "slice"
  | "frames"
  | "layouts"
  | "collections"
  | "repeats"
  | "project"
  | "export"
  | "settings"
  | "keys";

type Palette = Record<"bg" | "paper" | "line" | "text" | "primary", string>;

interface HelpDialogProps {
  language: Language;
  palette: Palette;
  context: HelpTopic;
  action: Ref<(topic?: HelpTopic) => void>;
  scope?: RefObject<HTMLElement | null>;
  active: boolean;
  editing: boolean;
  importing?: boolean;
  templates?: boolean;
  project?: boolean;
  openProject?: boolean;
  sheetOutput?: boolean;
  sliceOutput?: boolean;
  settings?: boolean;
}

interface Topic {
  id: HelpTopic;
  label: Key;
  steps: readonly (Key | false | undefined)[];
  figure?: "assemble" | "slice" | "frames";
}

function helpTopics({
  editing,
  importing,
  templates,
  project,
  openProject,
  settings,
  sheetOutput,
  sliceOutput,
}: HelpDialogProps): [Topic, ...Topic[]] {
  const keys: Topic = {
    id: "keys",
    label: "keyboardHelp",
    steps: [
      "helpKeyboardOpen",
      editing ? "sheetNavigation" : "sheetReadNavigation",
      editing && "sliceNavigation",
      editing && "frameShortcuts",
      editing && "splitShortcuts",
      editing && "cropShortcuts",
      editing && "historyShortcuts",
    ],
  };
  if (!editing) return [keys];
  const exportRegions = sliceOutput && (project ? "helpSliceExport" : "helpSliceExportHost");
  const exportSheet = sheetOutput && (project ? "helpExportSheet" : "helpExportSheetHost");
  return [
    {
      id: "start",
      label: "quickStart",
      steps: [
        importing ? "helpStartImport" : "helpStartHost",
        "helpStartBlank",
        openProject && "helpStartProject",
        project && "helpProjectFileManager",
      ],
    },
    {
      id: "assemble",
      label: "helpAssembly",
      steps: [
        "helpAssemblyPlace",
        "helpAssemblyArrange",
        "helpAssemblyMove",
        sheetOutput && "helpAssemblyExport",
      ],
      figure: "assemble",
    },
    {
      id: "slice",
      label: "helpSlice",
      steps: ["helpSliceGrid", exportRegions, "helpSliceReuse"],
      figure: "slice",
    },
    {
      id: "frames",
      label: "helpFrames",
      steps: [
        "helpFrameCrop",
        "helpFrameDelete",
        "helpLibraryDelete",
        "frameShortcuts",
        "splitShortcuts",
        "cropShortcuts",
      ],
      figure: "frames",
    },
    {
      id: "layouts",
      label: templates ? "helpLayouts" : "autoLayout",
      steps: [templates && "helpLayoutsApply", templates && "helpLayoutsSave", "helpAssemblyArrange"],
    },
    { id: "collections", label: "collections", steps: ["helpCollectionsCreate", "helpCollectionsUse"] },
    { id: "repeats", label: "repeats", steps: ["helpRepeatsFind", "helpRepeatsReview"] },
    ...(project
      ? [
          {
            id: "project",
            label: "helpProject",
            steps: ["helpProjectSave", "helpProjectFileManager", "helpProjectRestore"],
          } as const,
        ]
      : []),
    ...(sheetOutput || sliceOutput
      ? [
          {
            id: "export",
            label: "helpExport",
            steps: [exportSheet, exportRegions, sliceOutput && "helpExportFragment"],
          } as const,
        ]
      : []),
    ...(settings ? [{ id: "settings", label: "helpSettings", steps: ["helpSettingsUse"] } as const] : []),
    keys,
  ];
}

const figures = {
  assemble: "helpFigureAssemble",
  slice: "helpFigureSlice",
  frames: "helpFigureCrop",
} as const;

function HelpFigure({
  figure,
  description,
  palette,
}: {
  figure: keyof typeof figures;
  description: string;
  palette: Palette;
}) {
  const panel: CSSProperties = {
    border: `1px solid ${palette.line}`,
    background: palette.bg,
    padding: 8,
    minWidth: 0,
  };
  const picture = (landscape: number): CSSProperties => ({
    minHeight: 34,
    background: `linear-gradient(${[160, 202, 148][landscape]}deg, ${palette.bg} 0% 40%, ${palette.line} 40% 54%, ${palette.primary} 54% 76%, ${palette.paper} 76%)`,
  });
  return (
    <figure
      aria-label={description}
      style={{
        display: "grid",
        gridTemplateColumns: figure === "slice" ? "1fr auto 1fr" : "minmax(0, 1fr)",
        alignItems: "center",
        gap: 12,
        margin: "0 0 16px",
        maxWidth: 460,
      }}
    >
      {figure === "assemble" && (
        <div aria-hidden="true" style={{ ...panel, display: "grid", gap: 5, gridTemplateColumns: "2fr 1fr" }}>
          <div style={{ ...picture(0), gridRow: "span 2" }} />
          <div style={picture(1)} />
          <div style={picture(2)} />
        </div>
      )}
      {figure === "slice" && (
        <>
          <div
            aria-hidden="true"
            style={{ ...panel, display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 4 }}
          >
            {[0, 1, 2, 0].map((landscape, i) => (
              <div
                key={i}
                style={{ ...picture(landscape), outline: `1px dashed ${palette.text}`, outlineOffset: -2 }}
              />
            ))}
          </div>
          <span aria-hidden="true">{"→"}</span>
          <div aria-hidden="true" style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 10 }}>
            {[0, 1, 2, 0].map((landscape, i) => (
              <div key={i} style={{ ...picture(landscape), border: `1px solid ${palette.line}` }} />
            ))}
          </div>
        </>
      )}
      {figure === "frames" && (
        <div aria-hidden="true" style={{ ...panel, position: "relative", height: 88 }}>
          <div style={{ ...picture(1), position: "absolute", inset: "16% 12%" }} />
          <div
            style={{
              position: "absolute",
              inset: "8% 30%",
              border: `2px solid ${palette.text}`,
              boxShadow: `0 0 0 4px ${palette.paper}`,
            }}
          />
          <div
            style={{
              position: "absolute",
              inset: "16% 12% 16% 12%",
              background: `linear-gradient(90deg, color-mix(in srgb, ${palette.bg} 66%, transparent) 0% 23%, transparent 23% 77%, color-mix(in srgb, ${palette.bg} 66%, transparent) 77%)`,
            }}
          />
        </div>
      )}
      <figcaption style={{ gridColumn: "1 / -1", fontSize: "0.875rem" }}>{description}</figcaption>
    </figure>
  );
}

function modalIsOpen() {
  return (
    document.querySelector(
      'dialog[open], [role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"]',
    ) !== null
  );
}

/** Локальная справка открывается с текущей темы и не меняет состояние редактора. */
export function HelpDialog(props: HelpDialogProps) {
  const { active, action, scope, context, language, palette } = props;
  const [selected, select] = useState<HelpTopic>();
  const ref = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const article = useRef<HTMLElement>(null);
  const previous = useRef<HTMLElement>(null);
  const titleId = useId();
  const topicTitleId = useId();
  const topics = helpTopics(props);
  const topic = topics.find(({ id }) => id === selected) ?? topics[0];
  const t = messages[language];

  const open = useCallback(
    (target = context) => {
      if (!active || modalIsOpen() || !ref.current) return;
      previous.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      select(target);
      ref.current.showModal();
      closeButton.current?.focus();
    },
    [active, context],
  );
  useImperativeHandle(action, () => open);

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog?.open) return;
    if (!active) {
      dialog.close();
      return;
    }
    // После перехода от клавиш к быстрому старту текущая тема может быть за краем списка.
    dialog.querySelector("nav [aria-current]")?.scrollIntoView({ block: "nearest" });
    article.current?.scrollTo(0, 0);
  }, [active, selected]);

  useEffect(() => {
    if (!active) return;
    function keyDown(event: KeyboardEvent) {
      if (
        event.key !== "F1" ||
        event.ctrlKey ||
        event.altKey ||
        event.metaKey ||
        event.shiftKey ||
        event.defaultPrevented
      )
        return;
      if (scope) {
        const root = scope.current;
        if (
          !root?.getClientRects().length ||
          (document.activeElement !== document.body && !root.contains(document.activeElement))
        )
          return;
      }
      event.preventDefault();
      if (!event.repeat && !(event.target instanceof Element && event.target.closest('[role="menu"]')))
        open();
    }
    window.addEventListener("keydown", keyDown);
    return () => window.removeEventListener("keydown", keyDown);
  }, [active, open, scope]);

  const button: CSSProperties = {
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: palette.line,
    borderRadius: 6,
    color: palette.text,
    background: palette.paper,
    font: "inherit",
    cursor: "pointer",
    minHeight: 32,
    padding: "4px 8px",
  };

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      lang={language}
      onKeyDown={(event) => {
        // Команда сохранения окна не должна открывать выбор папки поверх справки.
        if ((event.ctrlKey || event.metaKey) && event.code === "KeyS") {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
      onClose={() => {
        // Событие close приходит асинхронно. Пользователь уже мог снова нажать F1.
        if (ref.current?.open) return;
        select(undefined);
        if (active && previous.current?.isConnected) previous.current.focus({ preventScroll: true });
        previous.current = null;
      }}
      style={{
        width: "min(760px, calc(100% - 32px))",
        maxHeight: "calc(100% - 24px)",
        padding: 0,
        border: `1px solid ${palette.line}`,
        borderRadius: 8,
        color: palette.text,
        background: palette.paper,
      }}
    >
      <div
        style={{
          display: "grid",
          gridTemplateRows: "auto minmax(0, 1fr)",
          height: "min(500px, calc(100dvh - 26px))",
        }}
      >
        <header
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            padding: "10px 16px",
            borderBottom: `1px solid ${palette.line}`,
          }}
        >
          <h2 id={titleId} style={{ margin: 0, fontSize: "1.1rem" }}>
            {t.help}
          </h2>
          <button ref={closeButton} type="button" style={button} onClick={() => ref.current?.close()}>
            {t.closePreview}
          </button>
        </header>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "clamp(124px, 30%, 208px) minmax(0, 1fr)",
            minHeight: 0,
          }}
        >
          <nav
            aria-label={t.helpTopics}
            style={{
              display: "grid",
              alignContent: "start",
              gridAutoRows: "max-content",
              gap: 4,
              padding: 8,
              borderInlineEnd: `1px solid ${palette.line}`,
              overflow: "auto",
            }}
          >
            {topics.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                aria-current={id === topic.id || undefined}
                style={{
                  ...button,
                  textAlign: "start",
                  background: id === topic.id ? palette.bg : palette.paper,
                  borderColor: id === topic.id ? palette.primary : "transparent",
                }}
                onClick={() => select(id)}
              >
                {t[label]}
              </button>
            ))}
          </nav>
          <article
            ref={article}
            tabIndex={0}
            aria-labelledby={topicTitleId}
            style={{ overflow: "auto", padding: 16, minWidth: 0, lineHeight: 1.5 }}
          >
            <h3 id={topicTitleId} style={{ margin: "0 0 12px", fontSize: "1rem" }}>
              {t[topic.label]}
            </h3>
            {topic.figure && (
              <HelpFigure figure={topic.figure} description={t[figures[topic.figure]]} palette={palette} />
            )}
            {topic.id === "keys" ? (
              topic.steps.map((step) => step && <p key={step}>{t[step]}</p>)
            ) : (
              <ol style={{ margin: 0, paddingInlineStart: 22 }}>
                {topic.steps.map(
                  (step) =>
                    step && (
                      <li key={step} style={{ marginBlockEnd: 8 }}>
                        {t[step]}
                      </li>
                    ),
                )}
              </ol>
            )}
          </article>
        </div>
      </div>
    </dialog>
  );
}
