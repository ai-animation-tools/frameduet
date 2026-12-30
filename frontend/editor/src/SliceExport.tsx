import { useState, type CSSProperties } from "react";
import type { Composition, Fragment } from "./document.js";
import { encodeRegion } from "./raster.js";
import type { Translate } from "./SheetControls.js";

export interface SlicePNG {
  name: string;
  png: Blob;
}

export interface SliceExportResult {
  canceled: boolean;
  written: readonly string[];
  failed: readonly { name: string; code: string }[];
}

export interface SliceOutput {
  /** Оболочка выбирает каталог и подтверждает замену. False означает показанную ошибку вызова. */
  savePNGs: (files: readonly SlicePNG[]) => Promise<SliceExportResult | false>;
  failureText?: (code: string) => string;
}

interface SliceExportProps {
  sheet: Composition;
  fragment?: Fragment;
  images: ReadonlyMap<string, CanvasImageSource>;
  selected: ReadonlySet<string>;
  available: boolean;
  output: SliceOutput;
  button: CSSProperties;
  t: Translate;
}

function exportStem(name: string) {
  const stem = name.replace(/[^\p{L}\p{N}_. -]/gu, "-").replace(/^[. ]+|[. ]+$/g, "");
  return Array.from(stem).slice(0, 48).join("") || "slice";
}

export function SliceExport({
  sheet,
  fragment,
  images,
  selected,
  available,
  output,
  button,
  t,
}: SliceExportProps) {
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<"encodeFailed" | "saveFailed">();
  const [result, setResult] = useState<SliceExportResult>();

  function saveRegions(onlySelected: boolean) {
    const stem = exportStem(sheet.name.replace(/\.[^.]+$/, ""));
    const digits = Math.max(2, String(sheet.frames.length).length);
    return save(
      sheet.frames.flatMap(({ id, rect }, index) => {
        if (onlySelected && !selected.has(id)) return [];
        return [{ name: stem + "-" + String(index + 1).padStart(digits, "0") + ".png", rect }];
      }),
    );
  }

  async function save(regions: Pick<Fragment, "name" | "rect">[]) {
    if (!available || saving) return;
    setSaving(true);
    setProblem(undefined);
    setResult(undefined);
    try {
      const files: SlicePNG[] = [];
      try {
        for (const { name, rect } of regions) {
          files.push({ name, png: await encodeRegion(sheet.id, rect, images) });
        }
      } catch {
        setProblem("encodeFailed");
        return;
      }
      const report = await output.savePNGs(files);
      if (report) setResult(report);
    } catch {
      setProblem("saveFailed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div style={{ display: "grid", gap: 6, padding: "0 8px 8px" }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
        <button
          type="button"
          style={button}
          disabled={!available || saving || !sheet.frames.length}
          onClick={() => void saveRegions(false)}
        >
          {t("exportAllRegions")}
        </button>
        <button
          type="button"
          style={button}
          disabled={!available || saving || !selected.size}
          onClick={() => void saveRegions(true)}
        >
          {t("exportSelectedRegions")}
        </button>
        {fragment && (
          <button
            type="button"
            style={button}
            disabled={!available || saving}
            onClick={() =>
              void save([
                { name: exportStem(fragment.name.replace(/\.png$/i, "")) + ".png", rect: fragment.rect },
              ])
            }
          >
            {t("exportFragment")}
          </button>
        )}
        {saving && <span role="status">{t("saving")}</span>}
      </div>
      {problem && <span role="alert">{t(problem)}</span>}
      {result?.canceled && <span role="status">{t("regionExportCanceled")}</span>}
      {result && !result.canceled && (
        <div
          role={result.failed.length ? "alert" : "status"}
          style={{ maxHeight: 108, overflow: "auto", overflowWrap: "anywhere" }}
        >
          {result.written.length > 0 ? (
            <p style={{ margin: 0 }}>
              {t("regionsWritten")} {result.written.join(", ")}
            </p>
          ) : (
            <p style={{ margin: 0 }}>{t("noRegionsWritten")}</p>
          )}
          {result.failed.length > 0 && (
            <>
              <p style={{ margin: 0 }}>{t("regionsFailed")}</p>
              <ul style={{ margin: 0, paddingInlineStart: 20 }}>
                {result.failed.map(({ name, code }) => (
                  <li key={name}>
                    {name} — {output.failureText?.(code) ?? t("saveFailed")}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}
