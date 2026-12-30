import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from "react";
import type { Composition, Frame } from "./document.js";
import { canvasToScreen, screenToCanvas, type Point, type Size, type Viewport } from "./geometry.js";
import { drawSheet, fitViewport, zoomViewport, type sheetLayers } from "./raster.js";
import { hitFrame } from "./sheet.js";

export interface SheetPalette {
  paper: string;
  line: string;
  text: string;
  primary: string;
}

interface Tools {
  grid: boolean;
  toggleGrid: () => void;
  fitRequest: number;
  selectedId?: string;
  select: (frame: Frame | undefined) => void;
}

interface SheetCanvasProps {
  sheet: Composition;
  layers: ReturnType<typeof sheetLayers>;
  images: ReadonlyMap<string, CanvasImageSource>;
  palette: SheetPalette;
  label: string;
  instructions?: string;
  tools?: Tools;
}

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
    for (let column = 1; column < 16; column++) {
      const left = x + (width * column) / 16;
      context.moveTo(left, y);
      context.lineTo(left, y + height);
    }
    for (let row = 1; row < 9; row++) {
      const top = y + (height * row) / 9;
      context.moveTo(x, top);
      context.lineTo(x + width, top);
    }
    context.strokeStyle = palette.text;
    context.globalAlpha = 0.6;
    context.stroke();
  }
  context.globalAlpha = 1;
  for (const { id, rect, content } of sheet.frames) {
    if (content !== null && id !== tools.selectedId) continue;
    const left = canvasToScreen(rect, view);
    const w = rect.width * view.scale;
    const h = rect.height * view.scale;
    if (content === null) {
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
    context.strokeStyle = id === tools.selectedId ? palette.primary : palette.text;
    context.lineWidth = id === tools.selectedId ? 2 : 1;
    context.setLineDash(content === null ? [5, 4] : []);
    context.strokeRect(left.x, left.y, w, h);
  }
  context.restore();
}

/** Рисует экранную проекцию и применяет навигацию в CSS-пикселях. */
export function SheetCanvas({
  sheet,
  layers,
  images,
  palette,
  label,
  instructions,
  tools,
}: SheetCanvasProps) {
  const element = useRef<HTMLDivElement>(null);
  const art = useRef<HTMLCanvasElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const [area, setArea] = useState({ width: 0, height: 0 });
  const [density, setDensity] = useState(1);
  const fitRequest = tools?.fitRequest ?? 0;
  const [manual, setManual] = useState<{ view: Viewport; fitRequest: number }>();
  const fit = useMemo(() => fitViewport(sheet.canvas, area), [sheet.canvas, area]);
  const view = manual?.fitRequest === fitRequest ? manual.view : fit;
  const drag = useRef<{ id: number; point: Point; view: Viewport; panning: boolean }>(null);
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
  }, []);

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
    if (!tools || !context || backing.width === 0 || backing.height === 0) return;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, backing.width, backing.height);
    context.setTransform(density, 0, 0, density, 0, 0);
    drawTools(context, sheet, view, tools, palette);
  }, [backing.height, backing.width, density, palette, sheet, tools, view]);

  const interactive = tools !== undefined;
  useEffect(() => {
    const target = element.current;
    if (!target || !interactive) return;
    function wheel(event: WheelEvent) {
      if (!target) return;
      event.preventDefault();
      const point = clientPoint(target, event.clientX, event.clientY);
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? area.height : 1);
      const factor = Math.exp(-Math.max(-450, Math.min(450, delta)) * 0.002);
      setManual((current) => ({
        fitRequest,
        view: zoomViewport(current?.fitRequest === fitRequest ? current.view : fit, point, factor, fit.scale),
      }));
    }
    target.addEventListener("wheel", wheel, { passive: false });
    return () => target.removeEventListener("wheel", wheel);
  }, [area.height, fit, fitRequest, interactive]);

  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!tools || drag.current || (event.button !== 0 && event.button !== 1)) return;
    event.preventDefault();
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      id: event.pointerId,
      point: clientPoint(event.currentTarget, event.clientX, event.clientY),
      view,
      panning: event.button === 1,
    };
  }

  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (start?.id !== event.pointerId) return;
    const point = clientPoint(event.currentTarget, event.clientX, event.clientY);
    const x = point.x - start.point.x;
    const y = point.y - start.point.y;
    if (!start.panning && Math.hypot(x, y) < 4) return;
    start.panning = true;
    setManual({
      fitRequest,
      view: {
        scale: start.view.scale,
        origin: {
          x: start.view.origin.x + x,
          y: start.view.origin.y + y,
        },
      },
    });
  }

  function pointerUp(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (start?.id !== event.pointerId) return;
    if (!start.panning) tools?.select(hitFrame(sheet, screenToCanvas(start.point, view)));
    drag.current = null;
  }

  return (
    <div
      ref={element}
      role="group"
      aria-label={label}
      aria-description={instructions}
      tabIndex={interactive ? 0 : undefined}
      onPointerDown={pointerDown}
      onPointerMove={pointerMove}
      onPointerUp={pointerUp}
      onLostPointerCapture={() => {
        drag.current = null;
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") tools?.select(undefined);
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
      <canvas ref={art} aria-hidden="true" {...backing} style={canvasStyle} />
      {tools && <canvas ref={overlay} aria-hidden="true" {...backing} style={canvasStyle} />}
    </div>
  );
}
