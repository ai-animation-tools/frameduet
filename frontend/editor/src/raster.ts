import type { Composition, ProjectDocument } from "./document.js";
import { resolveFrameGeometry, type Point, type Rect, type Size, type Viewport } from "./geometry.js";

interface Layer {
  id: string;
  source: Readonly<Rect>;
  destination: Rect;
  frame: Readonly<Rect>;
}

/** Раскладка слоёв в координатах полотна, общая для экрана и PNG. */
export function sheetLayers(document: ProjectDocument, sheet: Composition): Layer[] {
  const originals = new Map(document.originals.map((original) => [original.id, original]));
  const fragments = new Map(document.fragments.map((fragment) => [fragment.id, fragment]));
  const layers: Layer[] = [];
  for (const { rect, content } of sheet.frames) {
    if (!content) continue;
    const { source, crop, fit } = content;
    const fragment = source.kind === "fragment" ? fragments.get(source.id) : undefined;
    const original = originals.get(fragment?.originalId ?? source.id);
    if (!original) continue;
    const area = crop ?? fragment?.rect ?? { x: 0, y: 0, width: original.width, height: original.height };
    const geometry = resolveFrameGeometry(rect, area, fit);
    layers.push({ id: original.id, source: geometry.original, destination: geometry.canvas, frame: rect });
  }
  return layers;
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
  for (const { id, source, destination, frame } of layers) {
    const image = images.get(id);
    if (!image) continue;
    context.save();
    context.beginPath();
    context.rect(frame.x, frame.y, frame.width, frame.height);
    context.clip();
    context.drawImage(
      image,
      source.x,
      source.y,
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
