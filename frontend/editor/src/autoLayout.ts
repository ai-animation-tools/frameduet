import { sourceArea, type Frame, type ProjectDocument, type Reference, type SourceKind } from "./document.js";
import type { Size } from "./geometry.js";
import { newId } from "./sheet.js";

interface Material {
  source: Reference<SourceKind>;
  aspect: number;
}

/** Подбирает соседние группы с близкой суммой пропорций за один проход. */
function chooseRows(materials: readonly Material[], { width, height }: Size): Material[][] {
  const count = materials.length;
  let remainingAspect = materials.reduce((sum, { aspect }) => sum + aspect, 0);
  const idealRows = Math.round(Math.sqrt((height * remainingAspect) / width));
  const rowCount = Math.min(count, height, Math.max(Math.ceil(count / width), idealRows));
  const rows: Material[][] = [];
  let start = 0;
  for (let rowsLeft = rowCount; rowsLeft > 0; rowsLeft--) {
    const target = remainingAspect / rowsLeft;
    const minEnd = Math.max(start + 1, count - (rowsLeft - 1) * width);
    const maxEnd = Math.min(start + width, count - (rowsLeft - 1));
    let end = minEnd;
    let sum = materials.slice(start, end).reduce((total, { aspect }) => total + aspect, 0);
    while (end < maxEnd && sum + materials[end]!.aspect / 2 < target) {
      sum += materials[end]!.aspect;
      end++;
    }
    rows.push(materials.slice(start, end));
    start = end;
    remainingAspect -= sum;
  }
  return rows;
}

/** Делит ось по весам, резервируя хотя бы пиксель для каждого элемента. */
function segments(weights: readonly number[], size: number, preferredGap: number) {
  const gap =
    weights.length === 1
      ? 0
      : Math.min(preferredGap, Math.floor((size - weights.length) / (weights.length - 1)));
  const available = size - (weights.length - 1) * gap;
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let consumed = 0;
  let end = 0;
  return weights.map((weight, i) => {
    const start = end;
    const remaining = weights.length - i - 1;
    consumed += weight;
    end =
      remaining === 0
        ? available
        : Math.max(start + 1, Math.min(available - remaining, Math.round((consumed / total) * available)));
    return { start: start + i * gap, length: end - start };
  });
}

/** Раскладывает явный набор материалов по рядам текущего полотна. */
export function autoLayoutFrames(
  document: ProjectDocument,
  sources: readonly Reference<SourceKind>[],
  canvas: Size,
): Frame[] | undefined {
  if (!sources.length || sources.length > canvas.width * canvas.height) return;
  const materials: Material[] = [];
  for (const source of sources) {
    const area = sourceArea(document, source)?.rect;
    if (!area) return;
    // Крайние пропорции не должны сжимать соседей до полосы. Само фото вписывается целиком.
    materials.push({ source, aspect: Math.max(0.25, Math.min(4, area.width / area.height)) });
  }
  const rows = chooseRows(materials, canvas);
  const gap = 4;
  const rowPositions = segments(
    rows.map((row) => canvas.width / row.reduce((sum, { aspect }) => sum + aspect, 0)),
    canvas.height,
    gap,
  );
  return rows.flatMap((row, i) => {
    const { start: y, length: height } = rowPositions[i]!;
    const columns = segments(
      row.map(({ aspect }) => aspect),
      canvas.width,
      gap,
    );
    return row.map(({ source }, j) => {
      const { start: x, length: width } = columns[j]!;
      return { id: newId(), rect: { x, y, width, height }, content: { source, fit: "contain", crop: null } };
    });
  });
}
