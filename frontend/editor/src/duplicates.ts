import type { Composition, Frame } from "./document.js";
import type { Rect } from "./geometry.js";
import { visibleLayerSource, type FrameLayer } from "./raster.js";

type Bounds = readonly [left: number, top: number, right: number, bottom: number];

export interface RepeatFrame {
  frame: Frame;
  position: number;
  layer: FrameLayer;
  visible: Rect;
}

interface CropGroup {
  bounds: Bounds;
  frames: RepeatFrame[];
}

export interface RepeatMatch {
  kind: "exact" | "similar";
  key: string;
  crops: readonly CropGroup[];
  overlap: number;
  accepted: boolean;
}

// Квантуем края с точностью прототипа. Сравнение целых отсчётов
// сохраняет порог для вырезов, сдвинутых на дробное число пикселей.
function quantize(rect: Rect): Bounds | undefined {
  const scale = 1e5;
  const left = Math.round(rect.x * scale);
  const top = Math.round(rect.y * scale);
  const right = Math.round((rect.x + rect.width) * scale);
  const bottom = Math.round((rect.y + rect.height) * scale);
  if ([left, top, right, bottom].every(Number.isFinite) && right > left && bottom > top)
    return [left, top, right, bottom];
}

function overlap([ax, ay, ar, ab]: Bounds, [bx, by, br, bb]: Bounds) {
  const shared =
    Math.max(0, Math.min(ar, br) - Math.max(ax, bx)) * Math.max(0, Math.min(ab, bb) - Math.max(ay, by));
  return shared / ((ar - ax) * (ab - ay) + (br - bx) * (bb - by) - shared);
}

/** Сравнивает независимые от порядка слоёв вырезы текущего листа. */
export function findRepeats(
  sheet: Composition,
  layers: readonly FrameLayer[],
  identity: ReadonlyMap<string, string>,
): RepeatMatch[] {
  const originals = new Map<string, Map<string, CropGroup>>();
  for (const layer of layers) {
    const frame = sheet.frames[layer.frameIndex];
    const visible = visibleLayerSource(layer, sheet.canvas);
    const bounds = visible && quantize(visible);
    if (!frame || !visible || !bounds) continue;
    const fingerprint = identity.get(layer.id);
    // Внешняя оболочка может не знать байты. Ссылка на тот же оригинал
    // годится, а имя, путь и размеры двух разных оригиналов — нет.
    const source = fingerprint ? `bytes:${fingerprint}` : `original:${layer.id}`;
    const crops = originals.get(source) ?? new Map<string, CropGroup>();
    originals.set(source, crops);
    const key = bounds.join("/");
    const crop = crops.get(key) ?? { bounds, frames: [] };
    crops.set(key, crop);
    crop.frames.push({ frame, position: layer.frameIndex + 1, layer, visible });
  }

  const exact: RepeatMatch[] = [];
  const similar: RepeatMatch[] = [];
  const accepted = new Set(sheet.acceptedRepeats);
  function match(kind: RepeatMatch["kind"], crops: readonly CropGroup[], overlap: number): RepeatMatch {
    // Отметка действует на этот лист, этот состав группы и эти вырезы.
    // Порядок слоёв меняется независимо от намерения пользователя.
    const marks = crops.flatMap(({ bounds, frames }) =>
      frames.map(({ frame, layer }) => JSON.stringify([frame.id, layer.id, bounds])),
    );
    const key = JSON.stringify([sheet.id, ...marks.sort()]);
    return { kind, crops, overlap, key, accepted: accepted.has(key) };
  }

  for (const crops of originals.values()) {
    const previous: CropGroup[] = [];
    for (const crop of crops.values()) {
      if (crop.frames.length > 1) exact.push(match("exact", [crop], 1));
      for (const other of previous) {
        const similarity = overlap(crop.bounds, other.bounds);
        if (similarity >= 0.9) similar.push(match("similar", [other, crop], similarity));
      }
      previous.push(crop);
    }
  }
  return [...exact, ...similar];
}

/** Сохраняет порядок и геометрию, удаляя только остальные рамки точного повтора. */
export function keepRepeatFrame(sheet: Composition, match: RepeatMatch, frame: Frame): Composition {
  const frames = match.crops[0]?.frames;
  if (match.kind !== "exact" || !frames?.some((item) => item.frame === frame)) return sheet;
  const removed = new Set(frames.filter((item) => item.frame !== frame).map((item) => item.frame));
  return { ...sheet, frames: sheet.frames.filter((item) => !removed.has(item)) };
}

/** Меняет решение об этой группе отдельной правкой листа. */
export function toggleRepeatAcceptance(sheet: Composition, match: RepeatMatch): Composition {
  const acceptedRepeats = sheet.acceptedRepeats ?? [];
  if (!match.accepted) return { ...sheet, acceptedRepeats: [...acceptedRepeats, match.key] };
  const remaining = acceptedRepeats.filter((key) => key !== match.key);
  if (remaining.length > 0) return { ...sheet, acceptedRepeats: remaining };
  const updated = { ...sheet };
  delete updated.acceptedRepeats;
  return updated;
}
