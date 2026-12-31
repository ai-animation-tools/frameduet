import type { Point, Rect } from "./geometry.js";

type Axis = keyof Point;
const dimensions = { x: "width", y: "height" } as const;
const perpendicular = { x: "y", y: "x" } as const;
// Сохранённые дробные координаты могут дать погрешность при сложении края.
const precision = 1e-8;

/** Делит прямоугольник по координате полотна, оставляя один зазор вокруг линии. */
export function splitRect(
  rect: Readonly<Rect>,
  axis: Axis,
  at: number,
  gap: number,
): [Rect, Rect] | undefined {
  const dimension = dimensions[axis];
  const before = at - gap / 2;
  const after = at + gap / 2;
  const end = rect[axis] + rect[dimension];
  if (!Number.isFinite(gap) || gap < 0 || !(before > rect[axis] && after < end)) return;
  return [
    { ...rect, [dimension]: before - rect[axis] },
    { ...rect, [axis]: after, [dimension]: end - after },
  ];
}

interface Edge {
  index: number;
  at: number;
  from: number;
  to: number;
}

export interface Divider {
  axis: Axis;
  before: readonly number[];
  after: readonly number[];
  at: number;
  from: number;
  to: number;
}

function overlaps(left: Edge, right: Edge) {
  return Math.min(left.to, right.to) - Math.max(left.from, right.from) > precision;
}

function connectedEdges(
  edges: readonly Edge[],
  opposite: readonly Edge[],
  first: Edge,
  second: Edge,
): [Edge[], Edge[]] {
  const before = new Set([first]);
  const after = new Set([second]);
  const pending: [Edge, "before" | "after"][] = [
    [first, "before"],
    [second, "after"],
  ];
  for (const [edge, side] of pending) {
    const [candidates, included, next] =
      side === "before" ? ([opposite, after, "after"] as const) : ([edges, before, "before"] as const);
    for (const neighbor of candidates) {
      if (included.has(neighbor) || !overlaps(edge, neighbor)) continue;
      included.add(neighbor);
      pending.push([neighbor, next]);
    }
  }
  return [[...before], [...after]];
}

function interval(edges: Edge[]) {
  const sorted = edges.sort((a, b) => a.from - b.from);
  let end = -Infinity;
  for (const edge of sorted) {
    if (edge.from < end - precision) return;
    end = edge.to;
  }
  return { from: sorted[0]!.from, to: end };
}

/** Ищет ближайший видимый стык. Допуск нужен лишь для попадания указателем. */
export function hitDivider(rects: readonly Readonly<Rect>[], point: Point, tolerance: number) {
  let nearest = tolerance;
  let picked: Divider | undefined;
  for (const axis of ["x", "y"] as const) {
    const cross = perpendicular[axis];
    const bounds = rects.map((rect) => ({
      start: rect[axis],
      end: rect[axis] + rect[dimensions[axis]],
      from: rect[cross],
      to: rect[cross] + rect[dimensions[cross]],
    }));
    const low = bounds.map(({ end, from, to }, index) => ({ index, at: end, from, to }));
    const high = bounds.map(({ start, from, to }, index) => ({ index, at: start, from, to }));
    const underPointer = ({ from, to }: Edge) => point[cross] >= from && point[cross] < to;
    const highUnderPointer = high.filter(underPointer);
    for (const first of low) {
      for (const second of underPointer(first) ? high : highUnderPointer) {
        if (second.at < first.at - precision || !overlaps(first, second)) continue;
        const at = (first.at + second.at) / 2;
        const distance = Math.abs(point[axis] - at);
        if (distance >= nearest) continue;
        if (
          bounds.some(
            ({ start, end, from, to }, index) =>
              index !== first.index &&
              index !== second.index &&
              point[cross] >= from &&
              point[cross] < to &&
              start < second.at + precision &&
              end > first.at - precision,
          )
        )
          continue;

        const [before, after] = connectedEdges(
          low.filter((edge) => Math.abs(edge.at - first.at) < precision),
          high.filter((edge) => Math.abs(edge.at - second.at) < precision),
          first,
          second,
        );
        const left = interval(before);
        const right = interval(after);
        if (!left || !right) continue;
        const from = Math.max(left.from, right.from);
        const to = Math.min(left.to, right.to);
        if (point[cross] < from || point[cross] >= to) continue;
        picked = {
          axis,
          before: before.map(({ index }) => index),
          after: after.map(({ index }) => index),
          at,
          from,
          to,
        };
        nearest = distance;
      }
    }
  }
  return picked;
}

/** Находит доступные стыки выделенной рамки с тем же допуском, что у указателя. */
export function frameDividers(rects: readonly Readonly<Rect>[], selected: number, tolerance: number) {
  const frame = rects[selected];
  if (!frame) return [];
  const found = new Map<string, Divider>();
  for (const axis of ["x", "y"] as const) {
    const cross = perpendicular[axis];
    const dimension = dimensions[axis];
    const length = dimensions[cross];
    for (const [index, other] of rects.entries()) {
      if (index === selected) continue;
      const from = Math.max(frame[cross], other[cross]);
      const to = Math.min(frame[cross] + frame[length], other[cross] + other[length]);
      if (to - from <= precision) continue;
      const before = frame[axis] < other[axis] ? frame : other;
      const after = before === frame ? other : frame;
      const end = before[axis] + before[dimension];
      if (after[axis] < end - precision || after[axis] - end >= 2 * tolerance) continue;
      const at = (end + after[axis]) / 2;
      const point = axis === "x" ? { x: at, y: (from + to) / 2 } : { x: (from + to) / 2, y: at };
      const divider = hitDivider(rects, point, tolerance);
      if (divider?.axis === axis && (divider.before.includes(selected) || divider.after.includes(selected))) {
        found.set(
          `${axis}:${[...divider.before].sort().join(",")}:${[...divider.after].sort().join(",")}`,
          divider,
        );
      }
    }
  }
  return [...found];
}

/** Сдвигает только участвующие края и сохраняет зазор и внешние координаты. */
export function moveDivider(rects: readonly Readonly<Rect>[], divider: Divider, delta: number) {
  const { axis, before, after } = divider;
  const dimension = dimensions[axis];
  let min = -Infinity;
  let max = Infinity;
  for (const index of before) {
    const length = rects[index]![dimension];
    min = Math.max(min, Math.min(1, length) - length);
  }
  for (const index of after) {
    const length = rects[index]![dimension];
    max = Math.min(max, length - Math.min(1, length));
  }
  const shift = Math.min(max, Math.max(min, delta));
  return {
    divider: shift === 0 ? divider : { ...divider, at: divider.at + shift },
    rects: rects.map((rect, index) => {
      if (shift === 0) return rect;
      if (before.includes(index)) return { ...rect, [dimension]: rect[dimension] + shift };
      if (after.includes(index))
        return { ...rect, [axis]: rect[axis] + shift, [dimension]: rect[dimension] - shift };
      return rect;
    }),
  };
}
