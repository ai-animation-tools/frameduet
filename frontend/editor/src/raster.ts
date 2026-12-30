import { sourceArea, type Composition, type Original, type ProjectDocument } from "./document.js";
import {
  resolveFrameGeometry,
  roundPixelBounds,
  type Point,
  type Rect,
  type Size,
  type Viewport,
} from "./geometry.js";

interface Layer {
  id: string;
  source: Readonly<Rect>;
  destination: Rect;
  frame: Readonly<Rect>;
  fragment?: Readonly<Rect>;
}

export interface FrameLayer extends Layer {
  frameIndex: number;
}

/** Показывает ориентированный оригинал единым слоем в его исходных координатах. */
export function wholeImageLayers(original: Original): Layer[] {
  const rect = { x: 0, y: 0, width: original.width, height: original.height };
  return [{ id: original.id, source: rect, destination: rect, frame: rect }];
}

/** Раскладка слоёв в координатах полотна, общая для экрана и PNG. */
export function sheetLayers(document: ProjectDocument, sheet: Composition): FrameLayer[] {
  const layers: FrameLayer[] = [];
  for (const [frameIndex, { rect, content }] of sheet.frames.entries()) {
    if (!content) continue;
    const { source, crop, fit } = content;
    const area = sourceArea(document, source);
    if (!area) continue;
    const geometry = resolveFrameGeometry(rect, crop ?? area.rect, fit);
    layers.push({
      id: area.original.id,
      source: geometry.original,
      destination: geometry.canvas,
      frame: rect,
      frameIndex,
      fragment: area.fragment?.rect,
    });
  }
  return layers;
}

function intersection(rect: Readonly<Rect>, bounds: Readonly<Rect>): Rect | undefined {
  const x = Math.max(rect.x, bounds.x);
  const y = Math.max(rect.y, bounds.y);
  const right = Math.min(rect.x + rect.width, bounds.x + bounds.width);
  const bottom = Math.min(rect.y + rect.height, bounds.y + bounds.height);
  if (right > x && bottom > y) return { x, y, width: right - x, height: bottom - y };
}

/** Видимый участок в координатах оригинала до перекрытия другими слоями. */
export function visibleLayerSource({ source, destination, frame, fragment }: Layer, canvas: Size) {
  const onCanvas = intersection(frame, { x: 0, y: 0, ...canvas });
  const visible = onCanvas && intersection(destination, onCanvas);
  if (!visible) return;
  const scaleX = source.width / destination.width;
  const scaleY = source.height / destination.height;
  const original = {
    x: source.x + (visible.x - destination.x) * scaleX,
    y: source.y + (visible.y - destination.y) * scaleY,
    width: visible.width * scaleX,
    height: visible.height * scaleY,
  };
  return fragment ? intersection(original, roundPixelBounds(fragment)) : original;
}

const isolated = new WeakMap<Readonly<Rect>, { image: CanvasImageSource; canvas: HTMLCanvasElement }>();

function fragmentRaster(image: CanvasImageSource, fragment: Readonly<Rect>, extent: Rect) {
  const cached = isolated.get(fragment);
  if (cached?.image === image) return cached.canvas;
  const canvas = document.createElement("canvas");
  canvas.width = extent.width;
  canvas.height = extent.height;
  const context = canvas.getContext("2d");
  if (!context) return;
  // Фильтр drawImage может читать за краем исходного прямоугольника. Вырезаем
  // фрагмент в масштабе 1:1, чтобы экран и PNG не захватывали соседние пиксели.
  context.imageSmoothingEnabled = false;
  context.drawImage(image, -extent.x, -extent.y);
  isolated.set(fragment, { image, canvas });
  return canvas;
}

/** Рисует только данные листа. Контекст уже приведён к координатам полотна. */
export function drawSheet(
  context: CanvasRenderingContext2D,
  canvas: Composition["canvas"],
  layers: readonly Layer[],
  images: ReadonlyMap<string, CanvasImageSource>,
): void {
  context.save();
  context.beginPath();
  context.rect(0, 0, canvas.width, canvas.height);
  context.clip();
  if (canvas.background !== null) {
    context.fillStyle = canvas.background;
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  context.imageSmoothingQuality = "high";
  for (const { id, source, destination, frame, fragment } of layers) {
    let image = images.get(id);
    if (!image) continue;
    const extent = fragment ? roundPixelBounds(fragment) : undefined;
    if (fragment && extent) {
      if (extent.width === 0 || extent.height === 0) continue;
      image = fragmentRaster(image, fragment, extent);
      if (!image) continue;
    }
    context.save();
    context.beginPath();
    context.rect(frame.x, frame.y, frame.width, frame.height);
    context.clip();
    context.drawImage(
      image,
      source.x - (extent?.x ?? 0),
      source.y - (extent?.y ?? 0),
      source.width,
      source.height,
      destination.x,
      destination.y,
      destination.width,
      destination.height,
    );
    context.restore();
  }
  context.restore();
}

export async function encodeSheet(
  canvas: Composition["canvas"],
  layers: readonly Layer[],
  images: ReadonlyMap<string, CanvasImageSource>,
): Promise<Blob> {
  const output = document.createElement("canvas");
  output.width = canvas.width;
  output.height = canvas.height;
  const context = output.getContext("2d");
  if (!context || output.width !== canvas.width || output.height !== canvas.height) {
    throw new Error("Недоступен размер полотна");
  }
  try {
    drawSheet(context, canvas, layers, images);
    return await new Promise<Blob>((resolve, reject) => {
      output.toBlob((png) => {
        if (png) resolve(png);
        else reject(new Error("Не удалось закодировать PNG"));
      }, "image/png");
    });
  } finally {
    output.width = 0;
    output.height = 0;
  }
}

/** Кодирует область исходными пикселями и прозрачностью отдельно от разметки. */
export function encodeRegion(
  originalId: string,
  rect: Readonly<Rect>,
  images: ReadonlyMap<string, CanvasImageSource>,
) {
  const source = roundPixelBounds(rect);
  const { width, height } = source;
  const destination = { x: 0, y: 0, width, height };
  return encodeSheet(
    { width, height, background: null },
    [{ id: originalId, source, destination, frame: destination }],
    images,
  );
}

export function fitViewport(canvas: Size, area: Size): Viewport {
  const scale = Math.min(
    Math.max(1, area.width - 32) / canvas.width,
    Math.max(1, area.height - 32) / canvas.height,
  );
  return {
    origin: { x: (area.width - canvas.width * scale) / 2, y: (area.height - canvas.height * scale) / 2 },
    scale,
  };
}

export function zoomViewport(view: Viewport, point: Point, factor: number, fit: number): Viewport {
  const scale = Math.max(fit / 8, Math.min(Math.max(16, fit), view.scale * factor));
  const relative = scale / view.scale;
  return {
    scale,
    origin: {
      x: point.x - (point.x - view.origin.x) * relative,
      y: point.y - (point.y - view.origin.y) * relative,
    },
  };
}
