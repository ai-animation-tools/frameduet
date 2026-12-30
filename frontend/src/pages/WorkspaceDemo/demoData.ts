import type { Rect } from "../../../editor/src/index";
import type { MessageKey } from "../../i18n";

export const sheetSize = { width: 1200, height: 750 };
export const wholeSheet: Rect = { x: 0, y: 0, ...sheetSize };

export const materialNames = {
  source: "workspace.material.source",
  summit: "workspace.material.summit",
  station: "workspace.material.station",
  river: "workspace.material.river",
  dish: "workspace.material.dish",
} as const satisfies Record<string, MessageKey>;

export type Material = keyof typeof materialNames;

export const compositionNames = {
  route: "workspace.composition.route",
  observatory: "workspace.composition.observatory",
} as const satisfies Record<string, MessageKey>;

export type Composition = keyof typeof compositionNames;

export const shelves = {
  expedition: {
    materials: ["source", "summit", "station", "river", "dish"],
    compositions: ["route", "observatory"],
  },
  landscapes: { materials: ["summit", "river"], compositions: ["route"] },
  facilities: { materials: ["dish", "station"], compositions: ["observatory"] },
} as const satisfies Record<string, { materials: Material[]; compositions: Composition[] }>;

export type Shelf = keyof typeof shelves;

export interface Area extends Rect {
  id: number;
}

export interface Frame extends Area {
  material?: Material;
}

export const initialFrames: Record<Composition, Frame[]> = {
  route: [
    { id: 1, x: 0, y: 0, width: 490, height: 750, material: "summit" },
    { id: 2, x: 498, y: 0, width: 347, height: 382 },
    { id: 3, x: 853, y: 0, width: 347, height: 382, material: "dish" },
    { id: 4, x: 498, y: 390, width: 702, height: 360, material: "river" },
  ],
  observatory: [
    { id: 1, x: 0, y: 0, width: 596, height: 750, material: "dish" },
    { id: 2, x: 604, y: 0, width: 596, height: 750, material: "station" },
  ],
};

export const initialAreas: Area[] = [{ id: 1, x: 20, y: 20, width: 1160, height: 710 }];

export type SplitAxis = "width" | "height";

/** Разрезает выбранную область пополам, оставляя соседние области на месте. */
export function splitArea(areas: Area[], selected: Area, axis: SplitAxis): Area[] {
  const size = selected[axis];
  if (size < 2) return areas;
  const half = Math.floor(size / 2);
  const position = axis === "width" ? "x" : "y";
  const first = { ...selected, [axis]: half };
  const second = {
    ...selected,
    id: areas.length + 1,
    [position]: selected[position] + half,
    [axis]: size - half,
  };
  return areas.flatMap((area) => (area.id === selected.id ? [first, second] : [area]));
}
