import { useId, useRef, type CSSProperties, type FormEvent } from "react";
import type { Composition } from "./document.js";
import type { Size } from "./geometry.js";
import type { Message } from "./messages.js";
import { ratios, sizeForRatio } from "./sheet.js";

export type Translate = (key: Message) => string;

export function SheetControls({
  canvas,
  button,
  t,
  onSize,
  onBackground,
}: {
  canvas: Composition["canvas"];
  button: CSSProperties;
  t: Translate;
  onSize: (size: Size) => void;
  onBackground: (background: string | null) => void;
}) {
  const titleId = useId();
  const widthInput = useRef<HTMLInputElement>(null);
  const dimensions = `${canvas.width} × ${canvas.height}`;
  const ratio = ratios.find(([w, h]) => canvas.width / canvas.height === w / h);
  const preset = ratio ? ratio.join(":") : "";
  const widthKey = "width";
  const heightKey = "height";

  function applySize(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    onSize({ width: Number(data.get(widthKey)), height: Number(data.get(heightKey)) });
  }

  return (
    <section aria-labelledby={titleId} style={{ display: "grid", gap: 8 }}>
      <h3 id={titleId} style={{ margin: 0, fontSize: "0.875rem" }}>
        {t("sheetSettings")}
      </h3>
      <label style={{ display: "grid", gap: 4 }}>
        {t("ratio")}
        <select
          value={preset}
          onChange={(event) => {
            const chosen = ratios.find((item) => item.join(":") === event.target.value);
            if (chosen) onSize(sizeForRatio(canvas, chosen));
            else widthInput.current?.focus();
          }}
          style={{ ...button, width: "100%" }}
        >
          <option value="">{t("customRatio")}</option>
          {ratios.map((item) => {
            const value = item.join(":");
            return (
              <option key={value} value={value}>
                {value}
              </option>
            );
          })}
        </select>
      </label>
      <form key={dimensions} onSubmit={applySize} style={{ display: "grid", gap: 8 }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 6 }}>
          <label style={{ display: "grid", gap: 4 }}>
            {t("width")}
            <input
              ref={widthInput}
              name={widthKey}
              type="number"
              min={1}
              max={Number.MAX_SAFE_INTEGER}
              step={1}
              required
              defaultValue={canvas.width}
              style={{ ...button, width: "100%", boxSizing: "border-box", paddingInline: 4 }}
            />
          </label>
          <label style={{ display: "grid", gap: 4 }}>
            {t("height")}
            <input
              name={heightKey}
              type="number"
              min={1}
              max={Number.MAX_SAFE_INTEGER}
              step={1}
              required
              defaultValue={canvas.height}
              style={{ ...button, width: "100%", boxSizing: "border-box", paddingInline: 4 }}
            />
          </label>
        </div>
        <button type="submit" style={button}>
          {t("applySize")}
        </button>
      </form>
      <label>
        <input
          type="checkbox"
          checked={canvas.background === null}
          onChange={(event) => onBackground(event.target.checked ? null : "#ffffff")}
        />{" "}
        {t("transparent")}
      </label>
      <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
        {t("background")}
        <input
          type="color"
          value={canvas.background ?? "#ffffff"}
          disabled={canvas.background === null}
          onChange={(event) => onBackground(event.target.value)}
        />
      </label>
    </section>
  );
}
