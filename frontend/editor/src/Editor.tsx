import {
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
  type ComponentProps,
} from "react";
import { move, type Layout, type Size, type Target } from "./geometry.js";
import { messages } from "./messages.js";

/** Параметры полотна и оформление от оболочки редактора. */
export interface EditorProps {
  /** Декодированный оригинал, доступный для чтения пикселей и экспорта. */
  image: HTMLImageElement;
  size: Size;
  /** Начальная геометрия целиком внутри полотна и оригинала. */
  initialLayout: Layout;
  theme: { background: string; outline: string };
  language: keyof typeof messages;
  /** Получает PNG полотна или null, если браузер не смог закодировать изображение. */
  onExport: (png: Blob | null) => void;
}

interface CanvasProps extends Pick<EditorProps, "language" | "theme" | "size"> {
  image: HTMLImageElement | HTMLCanvasElement;
  layout: Layout;
  canvas?: RefObject<HTMLCanvasElement | null>;
  controls?: Pick<
    ComponentProps<"canvas">,
    "onKeyDown" | "onPointerDown" | "onPointerMove" | "onLostPointerCapture"
  >;
}

/** Общее полотно для редактора и просмотра листа с управлением из оболочки. */
export function EditorCanvas({ image, size, layout, canvas, language, theme, controls }: CanvasProps) {
  const localCanvas = useRef<HTMLCanvasElement>(null);
  const ref = canvas ?? localCanvas;
  const { frame, crop } = layout;
  const t = (key: keyof (typeof messages)["ru"]) => messages[language][key];
  useLayoutEffect(() => {
    const context = ref.current?.getContext("2d");
    if (!context) return;
    context.clearRect(0, 0, size.width, size.height);
    context.drawImage(
      image,
      crop.x,
      crop.y,
      crop.width,
      crop.height,
      frame.x,
      frame.y,
      frame.width,
      frame.height,
    );
  }, [ref, crop, frame, image, size.height, size.width]);

  return (
    <canvas
      ref={ref}
      width={size.width}
      height={size.height}
      tabIndex={controls ? 0 : undefined}
      role={controls ? undefined : "img"}
      aria-label={t("canvas")}
      aria-description={controls ? t("instructions") : undefined}
      {...controls}
      style={{
        display: "block",
        height: "auto",
        maxWidth: "100%",
        touchAction: controls ? "none" : undefined,
        backgroundColor: theme.background,
        outlineColor: theme.outline,
      }}
    />
  );
}

interface Drag {
  pointerId: number;
  target: Target;
  layout: Layout;
  clientX: number;
  clientY: number;
}

const arrowStep = 10;
const arrows = new Map([
  ["ArrowLeft", [-arrowStep, 0] as const],
  ["ArrowRight", [arrowStep, 0] as const],
  ["ArrowUp", [0, -arrowStep] as const],
  ["ArrowDown", [0, arrowStep] as const],
]);

/** Редактирует одну рамку на Canvas 2D и экспортирует пиксели предпросмотра в PNG. */
export function Editor({ image, size, initialLayout, theme, language, onExport }: EditorProps) {
  const [layout, setLayout] = useState(initialLayout);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<Drag>(null);
  const t = (key: keyof (typeof messages)["ru"]) => messages[language][key];
  const { frame, crop } = layout;
  const bounds = (target: Target) =>
    target === "frame" ? size : { width: image.naturalWidth, height: image.naturalHeight };

  function keyDown(event: KeyboardEvent<HTMLCanvasElement>) {
    const delta = arrows.get(event.key);
    if (!delta || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    event.stopPropagation();
    const target = event.shiftKey ? "crop" : "frame";
    const [dx, dy] = delta;
    setLayout((current) => move(current, target, dx, dy, bounds(target)));
  }

  function pointerDown(event: PointerEvent<HTMLCanvasElement>) {
    if (event.button !== 0 || drag.current) return;
    const element = event.currentTarget;
    const rect = element.getBoundingClientRect();
    const x = ((event.clientX - rect.left) * size.width) / rect.width;
    const y = ((event.clientY - rect.top) * size.height) / rect.height;
    if (x < frame.x || x >= frame.x + frame.width || y < frame.y || y >= frame.y + frame.height) return;
    element.focus();
    element.setPointerCapture(event.pointerId);
    drag.current = {
      pointerId: event.pointerId,
      target: event.shiftKey ? "crop" : "frame",
      layout,
      clientX: event.clientX,
      clientY: event.clientY,
    };
  }

  function pointerMove(event: PointerEvent<HTMLCanvasElement>) {
    const started = drag.current;
    if (started?.pointerId !== event.pointerId) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const dx = ((event.clientX - started.clientX) * size.width) / rect.width;
    const dy = ((event.clientY - started.clientY) * size.height) / rect.height;
    // При перетаскивании изображения вправо окно выреза идёт влево по оригиналу.
    const cropScale = started.target === "crop";
    setLayout(
      move(
        started.layout,
        started.target,
        cropScale ? (-dx * crop.width) / frame.width : dx,
        cropScale ? (-dy * crop.height) / frame.height : dy,
        bounds(started.target),
      ),
    );
  }

  return (
    <div lang={language}>
      <EditorCanvas
        canvas={canvas}
        image={image}
        size={size}
        layout={layout}
        language={language}
        theme={theme}
        controls={{
          onKeyDown: keyDown,
          onPointerDown: pointerDown,
          onPointerMove: pointerMove,
          onLostPointerCapture: (event) => {
            if (drag.current?.pointerId === event.pointerId) drag.current = null;
          },
        }}
      />
      <button type="button" onClick={() => canvas.current?.toBlob(onExport, "image/png")}>
        {t("export")}
      </button>
    </div>
  );
}
