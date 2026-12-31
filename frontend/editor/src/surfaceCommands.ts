export interface SurfaceViewActions {
  fit: () => void;
  preview?: () => void;
}

export interface SliceOutputActions {
  all: () => void;
  selected: () => void;
  fragment: () => void;
}

export const sliceExportAll = 1;
export const sliceExportSelected = 2;
export const sliceExportFragment = 4;
