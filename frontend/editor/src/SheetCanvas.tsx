import {
  useEffect,
  useLayoutEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type Ref,
  type RefObject,
  type PointerEvent,
} from "react";
import { changeCrop, cropZoom } from "./crop.js";
import { frameDividers, hitDivider, moveDivider, type Divider } from "./division.js";
import type { Composition, Frame, FrameContent } from "./document.js";
import {
  drawRegion,
  gridLines,
  gripPoints,
  hitGrip,
  moveFrame,
  withRect,
  type Grip,
  type Guides,
} from "./frameMotion.js";
import {
  canvasToScreen,
  screenToCanvas,
  type Point,
  type Rect,
  type Size,
  type Viewport,
} from "./geometry.js";
import { drawSheet, fitViewport, zoomViewport } from "./raster.js";
import { hitFrame, newId, updateFrame } from "./sheet.js";

export interface SheetPalette {
  paper: string;
  line: string;
  text: string;
  primary: string;
}

/** Переводит положение карточки на экране в координаты видимой части листа. */
export type MaterialTarget = (event?: PointerEvent<HTMLButtonElement>) => Point | undefined;

interface MotionEditing {
  snap: boolean;
  previewMotion: (base: Composition, next: Composition) => void;
  finishMotion: (base: Composition, next: Composition) => void;
  cancelMotion: () => void;
}

export interface CanvasEditing extends MotionEditing {
  crop?: { frame: Frame; source: Readonly<Rect> };
  beginCrop: (frame: Frame) => void;
  previewCrop: (content: FrameContent) => void;
  endCrop: (accept: boolean) => void;
  materialTarget: Ref<MaterialTarget>;
}

export interface SliceCanvasEditing extends MotionEditing {
  draw: boolean;
}

interface Tools {
  grid: boolean;
  toggleGrid: () => void;
  fitRequest: number;
  selectedId?: string;
  select: (frame: Frame | undefined, extend?: boolean) => void;
  editing?: CanvasEditing;
  slice?: { selected: ReadonlySet<string>; editing?: SliceCanvasEditing };
}

interface SheetCanvasProps {
  active?: boolean;
  sheet: Composition;
  layers: Parameters<typeof drawSheet>[2];
  images: ReadonlyMap<string, CanvasImageSource>;
  palette: SheetPalette;
  label: string;
  instructions?: string;
  dividerLabel?: readonly [string, string];
  tools?: Tools;
  highlight?: Readonly<Rect>;
  elementRef?: RefObject<HTMLDivElement | null>;
}

type Drag = {
  id: number;
  point: Point;
  view: Viewport;
} & (
  | { kind: "pan"; panning: boolean }
  | { kind: "frame"; sheet: Composition; frame: Frame; grip?: Grip; updated?: Composition }
  | { kind: "divider"; sheet: Composition; divider: Divider; frame?: Frame; updated?: Composition }
  | { kind: "draw"; sheet: Composition; regionId: string; updated?: Composition }
  | { kind: "crop"; frame: Frame; content: FrameContent }
);

const canvasStyle: CSSProperties = {
  position: "absolute",
  inset: 0,
  display: "block",
  width: "100%",
  height: "100%",
};

function clientPoint(element: HTMLElement, clientX: number, clientY: number): Point {
  const bounds = element.getBoundingClientRect();
  return { x: clientX - bounds.left, y: clientY - bounds.top };
}

function sizeCanvases(size: Size, density: number) {
  return { width: Math.round(size.width * density), height: Math.round(size.height * density) };
}

function drawTools(
  context: CanvasRenderingContext2D,
  sheet: Composition,
  view: Viewport,
  tools: Tools,
  palette: SheetPalette,
  guides: Guides,
  dropId: string | undefined,
  divider: Divider | undefined,
  focusVisible: boolean,
) {
  const { x, y } = view.origin;
  const width = sheet.canvas.width * view.scale;
  const height = sheet.canvas.height * view.scale;
  context.save();
  context.beginPath();
  context.rect(x, y, width, height);
  context.clip();
  if (tools.grid) {
    context.beginPath();
    for (const column of gridLines(sheet.canvas.width, "x")) {
      const left = x + column * view.scale;
      context.moveTo(left, y);
      context.lineTo(left, y + height);
    }
    for (const row of gridLines(sheet.canvas.height, "y")) {
      const top = y + row * view.scale;
      context.moveTo(x, top);
      context.lineTo(x + width, top);
    }
    context.strokeStyle = palette.text;
    context.globalAlpha = 0.6;
    context.stroke();
  }
  context.globalAlpha = 1;
  const selectedFrames = sheet.frames.filter(
    ({ id }) => id === tools.selectedId || tools.slice?.selected.has(id),
  );
  for (const [index, { id, rect, content }] of sheet.frames.entries()) {
    const selected = selectedFrames.some((frame) => frame.id === id);
    if (content !== null && !selected) continue;
    const left = canvasToScreen(rect, view);
    const w = rect.width * view.scale;
    const h = rect.height * view.scale;
    if (tools.slice) {
      if (!selected && selectedFrames.length) {
        context.fillStyle = "#000";
        context.globalAlpha = 0.13;
        context.fillRect(left.x, left.y, w, h);
        context.globalAlpha = 1;
      }
      if (!selected && w >= 28 && h >= 24) drawNumber(left, index + 1, false);
    } else if (content === null) {
      context.fillStyle = palette.paper;
      context.globalAlpha = 0.65;
      context.fillRect(left.x, left.y, w, h);
      context.globalAlpha = 1;
      if (w >= 20 && h >= 20) {
        context.font = "16px sans-serif";
        context.textAlign = "center";
        context.textBaseline = "middle";
        context.fillStyle = palette.text;
        context.fillText("+", left.x + w / 2, left.y + h / 2);
      }
    }
    if (selected) continue;
    context.setLineDash([5, 4]);
    context.strokeStyle = palette.text;
    context.lineWidth = 1;
    context.strokeRect(left.x, left.y, w, h);
  }
  context.setLineDash([]);
  // Поверх всех рамок: перекрывающий объект не закрывает контур выделения.
  for (const { id, rect } of selectedFrames) {
    const left = canvasToScreen(rect, view);
    const w = rect.width * view.scale;
    const h = rect.height * view.scale;
    context.strokeStyle = "#222530";
    context.lineWidth = 6;
    context.strokeRect(left.x, left.y, w, h);
    context.strokeStyle = "#ffda68";
    context.lineWidth = 3;
    context.strokeRect(left.x, left.y, w, h);
    if (focusVisible) {
      context.setLineDash([4, 3]);
      context.strokeStyle = "#fff";
      context.lineWidth = 2;
      context.strokeRect(left.x + 4, left.y + 4, Math.max(0, w - 8), Math.max(0, h - 8));
      context.setLineDash([]);
    }
    if (w >= 48 && h >= 26 && !tools.editing?.crop) {
      drawNumber(left, sheet.frames.findIndex((frame) => frame.id === id) + 1, true);
    }
  }

  function drawNumber(left: Point, number: number, selected: boolean) {
    const labelWidth = selected ? 38 : 22;
    context.fillStyle = selected ? "#ffda68" : palette.paper;
    context.fillRect(left.x + 7, left.y + 7, labelWidth, 16);
    context.fillStyle = selected ? "#222530" : palette.text;
    context.font = "12px sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(
      selected ? `✓ ${number}` : String(number),
      left.x + 7 + labelWidth / 2,
      left.y + 15,
      labelWidth - 2,
    );
  }
  const selected = sheet.frames.find(({ id }) => id === tools.selectedId);
  context.setLineDash([]);
  if (
    selected &&
    (tools.editing || tools.slice?.editing) &&
    !tools.editing?.crop &&
    !tools.slice?.editing?.draw
  ) {
    context.fillStyle = palette.primary;
    for (const { point } of gripPoints(selected.rect, view)) {
      context.fillRect(point.x - 4, point.y - 4, 8, 8);
    }
  }
  if (tools.editing?.crop && selected) {
    const { x, y } = canvasToScreen(selected.rect, view);
    const w = selected.rect.width * view.scale;
    const h = selected.rect.height * view.scale;
    context.strokeStyle = palette.primary;
    context.lineWidth = 1;
    context.setLineDash([3, 3]);
    context.beginPath();
    for (const part of [1 / 3, 2 / 3]) {
      context.moveTo(x + part * w, y);
      context.lineTo(x + part * w, y + h);
      context.moveTo(x, y + part * h);
      context.lineTo(x + w, y + part * h);
    }
    context.stroke();
  }
  const dropFrame = sheet.frames.find(({ id }) => id === dropId);
  if (dropFrame) {
    const { x, y } = canvasToScreen(dropFrame.rect, view);
    context.strokeStyle = palette.primary;
    context.lineWidth = 3;
    context.setLineDash([]);
    context.strokeRect(x, y, dropFrame.rect.width * view.scale, dropFrame.rect.height * view.scale);
  }
  context.strokeStyle = palette.primary;
  context.lineWidth = 1;
  context.setLineDash([4, 3]);
  context.beginPath();
  if (guides.x !== undefined) {
    const left = x + guides.x * view.scale;
    context.moveTo(left, y);
    context.lineTo(left, y + height);
  }
  if (guides.y !== undefined) {
    const top = y + guides.y * view.scale;
    context.moveTo(x, top);
    context.lineTo(x + width, top);
  }
  context.stroke();
  if (divider) {
    const { axis, at, from, to } = divider;
    const start = canvasToScreen(axis === "x" ? { x: at, y: from } : { x: from, y: at }, view);
    const end = canvasToScreen(axis === "x" ? { x: at, y: to } : { x: to, y: at }, view);
    context.lineWidth = 3;
    context.setLineDash([]);
    context.beginPath();
    context.moveTo(start.x, start.y);
    context.lineTo(end.x, end.y);
    context.strokeStyle = "#222530";
    context.lineWidth = 6;
    context.stroke();
    context.strokeStyle = "#ffda68";
    context.lineWidth = 3;
    context.stroke();
    context.beginPath();
    context.arc((start.x + end.x) / 2, (start.y + end.y) / 2, 6, 0, Math.PI * 2);
    context.fillStyle = "#ffda68";
    context.fill();
    context.strokeStyle = "#222530";
    context.lineWidth = 2;
    context.stroke();
  }
  context.restore();
}

/** Рисует экранную проекцию и применяет навигацию в CSS-пикселях. */
export function SheetCanvas({
  active = true,
  sheet,
  layers,
  images,
  palette,
  label,
  instructions,
  dividerLabel,
  tools,
  highlight,
  elementRef,
}: SheetCanvasProps) {
  const defaultElement = useRef<HTMLDivElement>(null);
  const element = elementRef ?? defaultElement;
  const art = useRef<HTMLCanvasElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const [area, setArea] = useState({ width: 0, height: 0 });
  const [density, setDensity] = useState(1);
  const fitRequest = tools?.fitRequest ?? 0;
  const [manual, setManual] = useState<{ view: Viewport; fitRequest: number }>();
  const fit = useMemo(() => fitViewport(sheet.canvas, area), [sheet.canvas, area]);
  const view = manual?.fitRequest === fitRequest ? manual.view : fit;
  const drag = useRef<Drag>(null);
  const space = useRef(false);
  const [focusVisible, setFocusVisible] = useState(false);
  const [focusedDivider, setFocusedDivider] = useState<string>();
  const [guides, setGuides] = useState<Guides>({});
  const [dropId, setDropId] = useState<string>();
  const [hover, setHover] = useState<{ divider: Divider; view: Viewport; sheet: Composition }>();
  const hoveredDivider = hover?.view === view && hover.sheet === sheet ? hover.divider : undefined;
  const selected = sheet.frames.find(({ id }) => id === tools?.selectedId);
  const editing = tools?.editing;
  const slicing = tools?.slice?.editing;
  const motion = editing ?? slicing;
  const crop = editing?.crop;
  const canDivide = !!motion && !crop && !slicing?.draw;
  const selectedIndex = sheet.frames.findIndex(({ id }) => id === tools?.selectedId);
  const dividers = useMemo(
    () =>
      selectedIndex < 0 || !canDivide || view.scale <= 0
        ? []
        : frameDividers(
            sheet.frames.map(({ rect }) => rect),
            selectedIndex,
            5 / view.scale,
          ),
    [selectedIndex, canDivide, view.scale, sheet.frames],
  );
  const divider = hoveredDivider ?? dividers.find(([id]) => id === focusedDivider)?.[1];
  const backing = sizeCanvases(area, density);

  useLayoutEffect(() => {
    if (!element.current) return;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) setArea({ width, height });
    });
    observer.observe(element.current);
    return () => observer.disconnect();
  }, [element]);

  useEffect(() => {
    function refresh() {
      const value = window.devicePixelRatio || 1;
      setDensity(value);
      media?.removeEventListener("change", refresh);
      media = window.matchMedia(`(resolution: ${value}dppx)`);
      media.addEventListener("change", refresh);
    }
    let media: MediaQueryList | undefined;
    refresh();
    return () => media?.removeEventListener("change", refresh);
  }, []);

  useLayoutEffect(() => {
    const context = art.current?.getContext("2d");
    if (!context || backing.width === 0 || backing.height === 0) return;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, backing.width, backing.height);
    const { origin, scale } = view;
    context.setTransform(scale * density, 0, 0, scale * density, origin.x * density, origin.y * density);
    drawSheet(context, sheet.canvas, layers, images);
  }, [backing.height, backing.width, density, images, layers, sheet.canvas, view]);

  useLayoutEffect(() => {
    const context = overlay.current?.getContext("2d");
    if (!context || backing.width === 0 || backing.height === 0) return;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, backing.width, backing.height);
    context.setTransform(density, 0, 0, density, 0, 0);
    if (tools) drawTools(context, sheet, view, tools, palette, guides, dropId, divider, focusVisible);
    if (highlight) {
      const { x, y } = canvasToScreen(highlight, view);
      context.strokeStyle = palette.primary;
      context.lineWidth = 3;
      context.strokeRect(x, y, highlight.width * view.scale, highlight.height * view.scale);
    }
  }, [
    backing.height,
    backing.width,
    density,
    divider,
    dropId,
    focusVisible,
    guides,
    highlight,
    palette,
    sheet,
    tools,
    view,
  ]);

  const interactive = active && tools !== undefined;

  // Обработчик колеса непассивный, чтобы прокрутка не ушла в оболочку.
  useEffect(() => {
    const target = element.current;
    if (!target || !interactive) return;
    function wheel(event: WheelEvent) {
      if (!target) return;
      event.preventDefault();
      if (drag.current) return;
      const point = clientPoint(target, event.clientX, event.clientY);
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? area.height : 1);
      const factor = Math.exp(-Math.max(-450, Math.min(450, delta)) * 0.002);
      if (crop?.frame.content && editing) {
        const { rect, content } = crop.frame;
        editing.previewCrop(
          changeCrop(rect, crop.source, content, {
            zoom: cropZoom(rect, crop.source, content) * factor,
            pivot: screenToCanvas(point, view),
          }),
        );
      } else {
        setManual((current) => ({
          fitRequest,
          view: zoomViewport(
            current?.fitRequest === fitRequest ? current.view : fit,
            point,
            factor,
            fit.scale,
          ),
        }));
      }
    }
    target.addEventListener("wheel", wheel, { passive: false });
    return () => target.removeEventListener("wheel", wheel);
  }, [area.height, crop, editing, element, fit, fitRequest, interactive, view]);

  function stopPointer(complete = false) {
    const start = drag.current;
    if (!start) return;
    drag.current = null;
    setGuides({});
    if (complete && start.kind === "divider" && start.updated) {
      setHover((value) => (value?.sheet === start.updated ? value : undefined));
    } else setHover(undefined);
    const target = element.current;
    if (target?.hasPointerCapture(start.id)) target.releasePointerCapture(start.id);
    if (start.kind === "frame" || start.kind === "divider" || start.kind === "draw") {
      if (complete && start.updated) motion?.finishMotion(start.sheet, start.updated);
      else if (complete && start.kind === "divider") tools?.select(start.frame);
      else motion?.cancelMotion();
    }
    if (!complete && start.kind === "crop") editing?.previewCrop(start.content);
  }

  useEffect(() => {
    function blur() {
      space.current = false;
      stopPointer();
    }
    if (!interactive && drag.current) blur();
    window.addEventListener("blur", blur);
    return () => window.removeEventListener("blur", blur);
  });

  function hitTarget(point: Point) {
    const location = screenToCanvas(point, view);
    const grip = motion && !crop && selected ? hitGrip(selected.rect, view, point) : undefined;
    if (motion && !crop && hoveredDivider) {
      const { at, axis, from, to } = hoveredDivider;
      const cross = (from + to) / 2;
      const center = canvasToScreen(axis === "x" ? { x: at, y: cross } : { x: cross, y: at }, view);
      if (Math.hypot(center.x - point.x, center.y - point.y) <= 7) {
        return { grip: undefined, divider: hoveredDivider, frame: hitFrame(sheet, location) };
      }
    }
    const divider =
      motion && !crop && !grip
        ? hitDivider(
            sheet.frames.map(({ rect }) => rect),
            location,
            5 / view.scale,
          )
        : undefined;
    return { grip, divider, frame: grip ? selected : hitFrame(sheet, location) };
  }

  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!interactive || !tools || drag.current || (event.button !== 0 && event.button !== 1)) return;
    event.preventDefault();
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = clientPoint(event.currentTarget, event.clientX, event.clientY);
    const base = { id: event.pointerId, point, view };

    if (event.button === 1 || space.current) {
      setHover(undefined);
      drag.current = { ...base, kind: "pan", panning: true };
    } else if (slicing?.draw) {
      const { x, y } = screenToCanvas(point, view);
      if (x >= 0 && y >= 0 && x <= sheet.canvas.width && y <= sheet.canvas.height) {
        drag.current = { ...base, kind: "draw", sheet, regionId: newId() };
      }
    } else if (crop?.frame.content) {
      drag.current = { ...base, kind: "crop", frame: crop.frame, content: crop.frame.content };
    } else {
      const { grip, divider, frame } = hitTarget(point);
      if (tools.slice && (event.shiftKey || event.ctrlKey || event.metaKey)) {
        tools.select(frame, true);
        return;
      }
      if (divider) {
        drag.current = { ...base, kind: "divider", sheet, divider, frame };
        setHover({ divider, view, sheet });
        return;
      }
      tools.select(frame);
      drag.current =
        motion && frame
          ? { ...base, kind: "frame", sheet, frame, grip }
          : { ...base, kind: "pan", panning: false };
    }
  }

  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!interactive) return;
    const point = clientPoint(event.currentTarget, event.clientX, event.clientY);
    const start = drag.current;
    if (!start) {
      const { grip, divider, frame } = hitTarget(point);
      setHover(divider && !space.current && !slicing?.draw ? { divider, view, sheet } : undefined);
      event.currentTarget.style.cursor = space.current
        ? "grab"
        : slicing?.draw
          ? "crosshair"
          : grip
            ? `${grip}-resize`
            : divider
              ? divider.axis === "x"
                ? "ew-resize"
                : "ns-resize"
              : crop || (motion && frame)
                ? "move"
                : "default";
      return;
    }
    if (start.id !== event.pointerId) return;
    const x = point.x - start.point.x;
    const y = point.y - start.point.y;
    if (start.kind === "pan") {
      if (!start.panning && Math.hypot(x, y) < 4) return;
      start.panning = true;
      setManual({
        fitRequest,
        view: {
          scale: start.view.scale,
          origin: { x: start.view.origin.x + x, y: start.view.origin.y + y },
        },
      });
    } else if (start.kind === "draw" && slicing) {
      const { rect, guides } = drawRegion(
        start.sheet,
        screenToCanvas(start.point, start.view),
        screenToCanvas(point, start.view),
        start.view.scale,
        slicing.snap && !event.altKey,
        tools?.grid ?? false,
      );
      start.updated =
        rect.width >= 1 && rect.height >= 1
          ? { ...start.sheet, frames: [...start.sheet.frames, { id: start.regionId, rect, content: null }] }
          : undefined;
      setGuides(guides);
      slicing.previewMotion(start.sheet, start.updated ?? start.sheet);
    } else if (start.kind === "frame" && motion) {
      // При выборе области даже лёгкое движение мыши может замкнуть зазор из-за привязки.
      // Порог измеряем на экране до привязки. Маркеры сохраняют точность коротких движений.
      const distance = Math.hypot(x, y);
      if (!start.updated && (slicing && !start.grip ? distance <= 10 : distance < 2)) return;
      const { scale } = start.view;
      const { rect, guides } = moveFrame(
        start.sheet,
        start.frame,
        { x: x / scale, y: y / scale },
        start.grip,
        scale,
        motion.snap && !event.altKey,
        tools?.grid ?? false,
      );
      start.updated = updateFrame(start.sheet, start.frame, withRect(start.frame, rect));
      setGuides(guides);
      motion.previewMotion(start.sheet, start.updated);
    } else if (start.kind === "divider" && motion) {
      const delta = start.divider.axis === "x" ? x : y;
      if (!start.updated && Math.abs(delta) < 2) return;
      const { rects, divider } = moveDivider(
        start.sheet.frames.map(({ rect }) => rect),
        start.divider,
        delta / start.view.scale,
      );
      const frames = start.sheet.frames.map((frame, index) => withRect(frame, rects[index] ?? frame.rect));
      const updated = divider === start.divider ? start.sheet : { ...start.sheet, frames };
      start.updated = updated;
      setHover({ divider, view: start.view, sheet: updated });
      motion.previewMotion(start.sheet, updated);
    } else if (start.kind === "crop" && crop && editing) {
      const { rect } = start.frame;
      editing.previewCrop(
        changeCrop(rect, crop.source, start.content, {
          zoom: cropZoom(rect, crop.source, start.content),
          pivot: screenToCanvas(start.point, start.view),
          target: screenToCanvas(point, start.view),
        }),
      );
    }
  }

  useImperativeHandle(editing?.materialTarget, () => (event) => {
    const target = element.current;
    let point: Point | undefined;
    if (event && interactive && target) {
      const cursor = clientPoint(target, event.clientX, event.clientY);
      if (cursor.x >= 0 && cursor.y >= 0 && cursor.x < area.width && cursor.y < area.height) {
        const { x, y } = screenToCanvas(cursor, view);
        if (x >= 0 && y >= 0 && x < sheet.canvas.width && y < sheet.canvas.height) point = { x, y };
      }
    }
    setDropId(point && !event?.shiftKey ? hitFrame(sheet, point)?.id : undefined);
    return point;
  });

  return (
    <div
      ref={element}
      role="group"
      aria-label={label}
      aria-description={instructions}
      tabIndex={interactive ? 0 : undefined}
      onPointerDown={pointerDown}
      onPointerMove={pointerMove}
      onPointerLeave={() => {
        if (!drag.current) setHover(undefined);
      }}
      onPointerUp={(event) => {
        if (drag.current?.id === event.pointerId) stopPointer(interactive);
      }}
      onPointerCancel={(event) => {
        if (drag.current?.id === event.pointerId) stopPointer();
      }}
      onLostPointerCapture={(event) => {
        if (drag.current?.id === event.pointerId) stopPointer();
      }}
      onDoubleClick={(event) => {
        if (!interactive || !editing) return;
        const point = clientPoint(event.currentTarget, event.clientX, event.clientY);
        const frame = hitFrame(sheet, screenToCanvas(point, view));
        if (crop && frame) editing.endCrop(true);
        else if (frame?.content) editing.beginCrop(frame);
      }}
      onFocus={(event) => {
        setFocusVisible(
          event.target === event.currentTarget && event.currentTarget.matches(":focus-visible"),
        );
      }}
      onBlur={() => {
        setFocusVisible(false);
        space.current = false;
        stopPointer();
      }}
      onKeyUp={(event) => {
        if (event.code === "Space") space.current = false;
      }}
      onKeyDown={(event) => {
        if (!interactive || event.defaultPrevented) return;
        if (event.target === event.currentTarget)
          setFocusVisible(event.currentTarget.matches(":focus-visible"));
        if (
          drag.current &&
          (event.ctrlKey || event.metaKey) &&
          (event.code === "KeyZ" || event.code === "KeyY")
        ) {
          stopPointer();
          event.preventDefault();
          return;
        }
        if (event.key === "Delete" && drag.current) {
          event.preventDefault();
          return;
        }
        if (event.key === "Escape") {
          const hadDrag = drag.current !== null;
          stopPointer();
          if (crop) editing?.endCrop(false);
          else if (!hadDrag) tools?.select(undefined);
        }
        if (event.key === "Enter" && crop) editing?.endCrop(true);
        if (event.code === "Space" && !event.ctrlKey && !event.altKey && !event.metaKey) {
          event.preventDefault();
          space.current = true;
          setHover(undefined);
        }
        if (event.code === "KeyG" && !event.repeat && !event.ctrlKey && !event.altKey && !event.metaKey) {
          tools?.toggleGrid();
        }
      }}
      style={{
        position: "relative",
        minHeight: 0,
        overflow: "hidden",
        touchAction: "none",
        outlineOffset: -2,
      }}
    >
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          pointerEvents: "none",
          left: view.origin.x,
          top: view.origin.y,
          width: sheet.canvas.width * view.scale,
          height: sheet.canvas.height * view.scale,
          backgroundColor: palette.paper,
          backgroundImage: `conic-gradient(${palette.line} 25%, transparent 0 50%, ${palette.line} 0 75%, transparent 0)`,
          backgroundSize: "16px 16px",
          boxShadow: `0 0 0 1px ${palette.line}`,
        }}
      />
      {interactive &&
        dividerLabel &&
        dividers.map(([id, edge]) => {
          const cross = (edge.from + edge.to) / 2;
          const { x, y } = canvasToScreen(
            edge.axis === "x" ? { x: edge.at, y: cross } : { x: cross, y: edge.at },
            view,
          );
          if (x < 0 || y < 0 || x > area.width || y > area.height) return null;
          return (
            <button
              key={id}
              type="button"
              aria-label={dividerLabel[edge.axis === "x" ? 0 : 1]}
              aria-keyshortcuts={edge.axis === "x" ? "ArrowLeft ArrowRight" : "ArrowUp ArrowDown"}
              onFocus={() => setFocusedDivider(id)}
              onBlur={() => setFocusedDivider(undefined)}
              onKeyDown={(event) => {
                const backward = edge.axis === "x" ? "ArrowLeft" : "ArrowUp";
                const forward = edge.axis === "x" ? "ArrowRight" : "ArrowDown";
                if (
                  event.ctrlKey ||
                  event.metaKey ||
                  event.altKey ||
                  (event.key !== backward && event.key !== forward)
                )
                  return;
                event.preventDefault();
                const delta = (event.key === backward ? -1 : 1) * (event.shiftKey ? 10 : 1);
                const { rects, divider } = moveDivider(
                  sheet.frames.map(({ rect }) => rect),
                  edge,
                  delta,
                );
                if (divider === edge) return;
                motion?.finishMotion(sheet, {
                  ...sheet,
                  frames: sheet.frames.map((frame, index) => withRect(frame, rects[index] ?? frame.rect)),
                });
              }}
              style={{
                position: "absolute",
                left: x - 9,
                top: y - 9,
                width: 18,
                height: 18,
                border: 0,
                borderRadius: "50%",
                zIndex: 1,
                pointerEvents: "none",
                background: "transparent",
                outline: focusedDivider === id ? "2px dashed white" : "none",
              }}
            />
          );
        })}
      <canvas ref={art} aria-hidden="true" {...backing} style={canvasStyle} />
      {(tools || highlight) && <canvas ref={overlay} aria-hidden="true" {...backing} style={canvasStyle} />}
    </div>
  );
}
