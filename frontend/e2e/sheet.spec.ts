import { readFile } from "node:fs/promises";
import type { Locator, Page } from "@playwright/test";
import { expect, open, test } from "./fixtures";

const samplePoints = [
  [0, 20],
  [12, 20],
  [50, 30],
  [105, 15],
  [111, 51],
  [212, 48],
  [268, 48],
  [281, 48],
  [142, 135],
  [199, 110],
];
const clear = [0, 0, 0, 0];
const red = [222, 24, 52, 255];
const blue = [28, 83, 218, 255];
const green = [22, 199, 53, 255];
const orange = [238, 150, 28, 255];
const purple = [116, 27, 215, 255];

async function exportPixels(page: Page, button: Locator, points: number[][]) {
  await expect(button).toBeEnabled();
  const pending = page.waitForEvent("download");
  await button.click();
  const download = await pending;
  const png = await readFile(await download.path());
  return page.evaluate(
    async ({ base64, points }) => {
      const image = await createImageBitmap(
        new Blob([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))]),
      );
      const canvas = new OffscreenCanvas(image.width, image.height);
      const context = canvas.getContext("2d", { willReadFrequently: true })!;
      context.drawImage(image, 0, 0);
      const pixels = points.map(([x, y]) => Array.from(context.getImageData(x!, y!, 1, 1).data));
      return { width: image.width, height: image.height, pixels };
    },
    { base64: png.toString("base64"), points },
  );
}

test.use({ viewport: { width: 960, height: 600 }, deviceScaleFactor: 2 });

test("геометрия, прозрачность, пустая рамка и сетка при кадрировании и экспорте", async ({ page }) => {
  await page.goto("/editor/test/fixture.html?sheet=1");
  const viewport = page.getByRole("group", { name: "Editor canvas" });
  const canvas = viewport.locator("canvas").first();
  const overlay = viewport.locator("canvas").last();
  const paper = () => viewport.locator("div").first().boundingBox();
  const save = page.getByRole("button", { name: "Export PNG" });
  const grid = page.getByRole("button", { name: "Grid" });
  await expect(save).toBeEnabled();

  const first = (await paper())!;
  const scale = first.width / 300;
  const target = { x: first.x + 103 * scale, y: first.y + 113 * scale };
  await page.mouse.click(target.x, target.y);
  await expect(page.getByText("Empty frame", { exact: true })).toBeVisible();
  expect(
    await canvas.evaluate((element: HTMLCanvasElement) => element.width / element.clientWidth),
  ).toBeCloseTo(2, 1);
  expect(
    await overlay.evaluate((element: HTMLCanvasElement) => {
      const context = element.getContext("2d")!;
      return context
        .getImageData(0, 0, element.width, element.height)
        .data.some((value, i) => i % 4 === 3 && value > 0);
    }),
  ).toBe(true);

  const expected = {
    width: 300,
    height: 200,
    pixels: [red, red, blue, clear, green, orange, purple, clear, clear, clear],
  };
  expect(await exportPixels(page, save, samplePoints)).toEqual(expected);
  await grid.click();
  // Проверяем направляющие на свободных краях, куда не попадает рамка.
  const guides = await overlay.evaluate(
    (element: HTMLCanvasElement, bounds) => {
      const area = element.getBoundingClientRect();
      const copy = new OffscreenCanvas(element.width, element.height);
      const context = copy.getContext("2d", { willReadFrequently: true })!;
      context.drawImage(element, 0, 0);
      const density = window.devicePixelRatio;
      const alpha = (u: number, v: number) => {
        const x = Math.floor((bounds.x - area.x + bounds.width * u) * density);
        const y = Math.floor((bounds.y - area.y + bounds.height * v) * density);
        return context.getImageData(x, y, 1, 1).data[3]!;
      };
      return {
        vertical: Array.from({ length: 15 }, (_, i) => alpha((i + 1) / 16, 0.05)),
        horizontal: Array.from({ length: 8 }, (_, i) => alpha(0.95, (i + 1) / 9)),
        interior: alpha(0.03, 0.05),
      };
    },
    (await paper())!,
  );
  expect(Math.min(...guides.vertical, ...guides.horizontal)).toBeGreaterThan(0);
  expect(guides.interior).toBe(0);
  await viewport.press("g");
  await expect(grid).toHaveAttribute("aria-pressed", "false");
  await viewport.press("g");
  await expect(grid).toHaveAttribute("aria-pressed", "true");
  await page.mouse.move(target.x, target.y);
  await page.mouse.wheel(0, -180);
  await expect.poll(async () => (await paper())!.width).toBeGreaterThan(first.width);
  await viewport.press("Escape");
  await expect(page.getByText("Empty frame", { exact: true })).toBeHidden();
  await page.mouse.click(target.x, target.y);
  await expect(page.getByText("Empty frame", { exact: true })).toBeVisible();

  await page.mouse.move(target.x, target.y);
  await page.mouse.down({ button: "middle" });
  await page.mouse.move(target.x + 40, target.y - 20);
  await page.mouse.up({ button: "middle" });
  await viewport.press("Escape");
  await page.mouse.click(target.x + 40, target.y - 20);
  await expect(page.getByText("Empty frame", { exact: true })).toBeVisible();
  expect(await exportPixels(page, save, samplePoints)).toEqual(expected);

  const density = await page.context().newCDPSession(page);
  // Chromium применяет новую media query при изменении размеров окна в эмуляции.
  await density.send("Emulation.setDeviceMetricsOverride", {
    width: 962,
    height: 600,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await expect
    .poll(() => canvas.evaluate((element: HTMLCanvasElement) => element.width / element.clientWidth))
    .toBeCloseTo(1, 1);
  await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();
  await page.getByRole("button", { name: "Hide properties" }).click();
  expect(await exportPixels(page, save, samplePoints)).toEqual(expected);
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Preview" });
  const preview = dialog.getByRole("group", { name: "Sheet preview" });
  await expect(preview.locator("canvas")).toHaveCount(1);
  const previewPixels = await preview.evaluate((element, points) => {
    const canvas = element.querySelector("canvas")!;
    const sheet = element.querySelector("div")!.getBoundingClientRect();
    const area = element.getBoundingClientRect();
    const density = canvas.width / area.width;
    const copy = new OffscreenCanvas(canvas.width, canvas.height);
    const context = copy.getContext("2d", { willReadFrequently: true })!;
    context.drawImage(canvas, 0, 0);
    return points
      .slice(1)
      .map(([x, y]) =>
        Array.from(
          context.getImageData(
            Math.floor((sheet.x - area.x + (x! * sheet.width) / 300) * density),
            Math.floor((sheet.y - area.y + (y! * sheet.height) / 200) * density),
            1,
            1,
          ).data,
        ),
      );
  }, samplePoints);
  expect(previewPixels).toEqual(expected.pixels.slice(1));
  expect(await exportPixels(page, dialog.getByRole("button", { name: "Export PNG" }), samplePoints)).toEqual(
    expected,
  );
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole("button", { name: "Fit view" }).click();
  const fitted = (await paper())!;
  const emptyPoint = { x: fitted.x + (fitted.width * 103) / 300, y: fitted.y + (fitted.height * 113) / 200 };
  await page.mouse.click(emptyPoint.x, emptyPoint.y);
  await page.getByRole("button", { name: "blue", exact: true }).click();
  await page.getByRole("button", { name: "Add to sheet" }).click();
  expect((await exportPixels(page, save, [[142, 135]])).pixels).toEqual([blue]);
});

test("обычный импорт, размер и фон полотна, отмена и запись PNG на моках", async ({ page }) => {
  await open(page, "/", { lang: "en", theme: "dark" });
  const png = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 120;
    canvas.height = 60;
    const draw = canvas.getContext("2d")!;
    draw.fillStyle = "#de1834";
    draw.fillRect(0, 0, 60, 60);
    draw.fillStyle = "#1c53da";
    draw.fillRect(60, 0, 60, 60);
    return canvas.toDataURL().split(",")[1]!;
  });
  const pending = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add images" }).click();
  await (
    await pending
  ).setFiles({ name: "markers.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await page.getByRole("button", { name: "markers.png" }).click();
  await page.getByRole("button", { name: "Add to sheet" }).click();
  await page.getByRole("button", { name: "Full screen", exact: true }).click();
  const exit = page.getByRole("button", { name: "Exit full screen" });
  await expect(exit).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("No composition open")).toBeVisible();
  await expect(exit).toBeVisible();
  await exit.click();
  await page.getByRole("button", { name: "Redo" }).click();
  const ratio = page.getByRole("combobox", { name: "Aspect ratio" });
  await expect(ratio).toHaveValue("16:9");
  await ratio.selectOption("9:16");
  const points = [
    [0, 0],
    [300, 800],
    [600, 800],
    [300, 600],
  ];
  const save = page.getByRole("button", { name: "Export PNG" });
  const portrait = { width: 900, height: 1600, pixels: [clear, red, blue, clear] };
  expect(await exportPixels(page, save, points)).toEqual(portrait);

  await page.getByRole("button", { name: "Undo" }).click();
  await expect(ratio).toHaveValue("16:9");
  await page.getByRole("button", { name: "Redo" }).click();
  await expect(ratio).toHaveValue("9:16");
  await page.getByRole("checkbox", { name: "Transparent background" }).uncheck();
  await page.getByLabel("Background color").fill("#298c4f");
  expect(await exportPixels(page, save, points)).toEqual({
    ...portrait,
    pixels: [[41, 140, 79, 255], red, blue, [41, 140, 79, 255]],
  });

  await page.getByRole("spinbutton", { name: "Width, px" }).fill("301");
  await page.getByRole("spinbutton", { name: "Height, px" }).fill("201");
  await page.getByRole("button", { name: "Apply size" }).click();
  await expect(ratio).toHaveValue("");
  await page.getByRole("tab", { name: "Settings" }).click();
  await page.getByRole("tab", { name: "Editor" }).click();
  expect(
    await exportPixels(page, save, [
      [0, 0],
      [163, 100],
    ]),
  ).toMatchObject({
    width: 301,
    height: 201,
    pixels: [[41, 140, 79, 255], blue],
  });
});
