import { readPNG } from "./png";
import type { Locator, Page } from "@playwright/test";
import { command, reveal, expect, open, test } from "./fixtures";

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

async function exportPixels(page: Page, button: Locator, points: number[][], keyboard = false) {
  await expect(button).toBeEnabled();
  const pending = page.waitForEvent("download");
  if (keyboard) await button.press("Enter");
  else await button.click();
  return readPNG(page, await pending, points);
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
  await page.getByRole("button", { name: "markers.png", exact: true }).click();
  await page.getByRole("button", { name: "Add to sheet" }).click();
  await page.getByRole("button", { name: "Full screen", exact: true }).click();
  const exit = page.getByRole("button", { name: "Exit full screen" });
  await expect(exit).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("No composition open")).toBeVisible();
  await expect(exit).toBeVisible();
  await exit.click();
  await page.getByRole("button", { name: "Redo" }).click();
  await reveal(page, "Canvas settings");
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

  await page.getByRole("spinbutton", { name: "Width, px", exact: true }).fill("301");
  await page.getByRole("spinbutton", { name: "Height, px", exact: true }).fill("201");
  await page.getByRole("button", { name: "Apply size" }).click();
  await expect(ratio).toHaveValue("");
  await command(page, "Settings");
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

function assembly(page: Page) {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const canvas = page.getByRole("group", { name: "Editor canvas" });
  const input = (name: string) => page.getByRole("spinbutton", { name, exact: true });
  const selection = page.getByRole("combobox", { name: "Compositions", exact: true });
  const at = async (x: number, y: number) => {
    const paper = (await canvas.locator("div").first().boundingBox())!;
    const size = await page.getByLabel("Canvas size", { exact: true }).textContent();
    const [width, height] = size!.split(" × ").map(Number);
    return { x: paper.x + (x * paper.width) / width!, y: paper.y + (y * paper.height) / height! };
  };
  return {
    button,
    canvas,
    input,
    selection,
    at,
    async newSheet(name: string, width: number, height: number) {
      await command(page, "New sheet");
      await page.getByRole("textbox", { name: "Sheet name" }).fill(name);
      await button("Create sheet").click();
      await input("Width, px").fill(String(width));
      await input("Height, px").fill(String(height));
      await button("Apply size").click();
      await expect(page.getByLabel("Canvas size")).toHaveText(`${width} × ${height}`);
    },
    async rect(x: number, y: number, width: number, height: number) {
      await reveal(page, "Geometry");
      for (const [label, value] of [
        ["X, px", x],
        ["Y, px", y],
        ["Frame width, px", width],
        ["Frame height, px", height],
      ] as const) {
        await input(label).fill(String(value));
      }
      await button("Apply frame geometry").click();
    },
    async click(x: number, y: number) {
      const point = await at(x, y);
      await page.mouse.click(point.x, point.y);
    },
    async split(axis: "x" | "y", offset?: number) {
      await reveal(page, "Division");
      if (offset !== undefined) await input("Line offset from left or top, px").fill(String(offset));
      await button(axis === "x" ? "Split vertically" : "Split horizontally").click();
    },
    async divider(from: [number, number], to: [number, number], cancel = false) {
      const start = await at(...from);
      const end = await at(...to);
      await page.mouse.move(start.x, start.y);
      await expect(canvas).toHaveCSS("cursor", from[0] === to[0] ? "ns-resize" : "ew-resize");
      await page.mouse.down();
      await page.mouse.move(end.x, end.y, { steps: 12 });
      if (cancel) await page.keyboard.press("Escape");
      await page.mouse.up();
    },
    async drop(name: string, x: number, y: number, shift?: "before" | "during" | "cancel") {
      const point = await at(x, y);
      const box = (await canvas.boundingBox())!;
      const card = button(name);
      if (!shift) {
        await card.dragTo(canvas, { targetPosition: { x: point.x - box.x, y: point.y - box.y } });
        return;
      }
      await card.scrollIntoViewIfNeeded();
      const source = (await card.boundingBox())!;
      await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2);
      if (shift === "before") await page.keyboard.down("Shift");
      try {
        await page.mouse.down();
        await page.mouse.move(point.x - 1, point.y, { steps: 10 });
        if (shift === "during") await page.keyboard.down("Shift");
        await page.mouse.move(point.x, point.y);
        if (shift === "cancel") await page.keyboard.press("Escape");
        await page.mouse.up();
      } finally {
        await page.keyboard.up("Shift");
      }
    },
    export(points: number[][]) {
      return exportPixels(page, button("Export PNG"), points);
    },
  };
}

test("два именованных листа используют общую библиотеку, сброс и порядок рамок меняют PNG", async ({
  page,
}) => {
  await open(page, "/", { lang: "en", theme: "dark" });
  const files = await page.evaluate(() =>
    ["#de1834", "#1c53da"].map((color) => {
      const raster = document.createElement("canvas");
      raster.width = 100;
      raster.height = 100;
      const context = raster.getContext("2d")!;
      context.fillStyle = color;
      context.fillRect(0, 0, 100, 100);
      return raster.toDataURL().split(",")[1]!;
    }),
  );
  const editor = assembly(page);
  const chooser = page.waitForEvent("filechooser");
  await editor.button("Add images").click();
  await (
    await chooser
  ).setFiles(
    files.map((content, index) => ({
      name: index === 0 ? "red.png" : "blue.png",
      mimeType: "image/png",
      buffer: Buffer.from(content, "base64"),
    })),
  );

  await editor.newSheet("Landscape", 300, 200);
  await editor.button("Add frame").click();
  await editor.rect(15, 20, 100, 100);
  await editor.drop("red.png", 45, 50);
  await expect(page.getByRole("heading", { name: "Frame 01", exact: true })).toBeVisible();
  expect(
    await editor.export([
      [20, 25],
      [170, 35],
    ]),
  ).toEqual({ width: 300, height: 200, pixels: [red, clear] });

  await editor.drop("blue.png", 45, 50, "cancel");
  expect((await editor.export([[20, 25]])).pixels).toEqual([red]);
  await editor.drop("blue.png", 45, 50);
  await reveal(page, "Geometry");
  await expect(editor.input("X, px")).toHaveValue("15");
  await expect(editor.input("Frame width, px")).toHaveValue("100");
  expect((await editor.export([[20, 25]])).pixels).toEqual([blue]);
  const clearFrame = editor.button("Clear frame");
  await clearFrame.hover();
  await expect(page.getByRole("tooltip")).toContainText("keep the frame");
  await expect(clearFrame).toHaveAccessibleDescription(/Delete/);
  await clearFrame.click();
  await editor.button("Delete frame").focus();
  await expect(page.getByRole("tooltip")).toContainText("empty frame");
  await expect(page.getByText("Empty frame", { exact: true })).toBeVisible();
  expect((await editor.export([[20, 25]])).pixels).toEqual([clear]);
  await editor.drop("red.png", 45, 50);

  await editor.drop("blue.png", 70, 70, "before");
  await reveal(page, "Geometry");
  await expect(editor.input("Frame width, px")).toHaveValue("136");
  await editor.button("Undo").click();
  await editor.drop("blue.png", 70, 70, "during");
  expect((await editor.export([[70, 70]])).pixels).toEqual([blue]);
  await editor.click(70, 70);
  await reveal(page, "Geometry");
  await expect(editor.input("Frame width, px")).toHaveValue("136");
  await editor.button("Send to back").click();
  expect((await editor.export([[70, 70]])).pixels).toEqual([red]);
  await editor.click(70, 70);
  await reveal(page, "Geometry");
  await expect(editor.input("Frame width, px")).toHaveValue("100");
  await editor.button("Send to back").click();
  expect((await editor.export([[70, 70]])).pixels).toEqual([blue]);
  await editor.button("Bring to front").click();
  expect((await editor.export([[70, 70]])).pixels).toEqual([red]);
  await editor.button("Send to back").click();
  await editor.click(70, 70);
  await editor.button("Delete frame").click();
  expect((await editor.export([[70, 70]])).pixels).toEqual([red]);

  await editor.newSheet("Portrait", 200, 300);
  await editor.button("red.png").click();
  await editor.button("Add to sheet").click();
  await editor.rect(10, 80, 80, 80);
  await command(page, "Rename sheet");
  await page.getByRole("textbox", { name: "Sheet name" }).fill("Poster");
  await editor.button("Save name").click();
  expect(
    await editor.export([
      [20, 100],
      [100, 100],
    ]),
  ).toEqual({ width: 200, height: 300, pixels: [red, clear] });

  await command(page, "Settings");
  await page.keyboard.press("Control+z");
  await page.getByRole("tab", { name: "Editor" }).click();
  await expect(editor.selection.locator("option:checked")).toHaveText("Poster");
  await reveal(page, "Canvas settings");
  await page.getByRole("combobox", { name: "Aspect ratio" }).selectOption("1:1");
  expect(
    await editor.export([
      [20, 100],
      [75, 100],
    ]),
  ).toEqual({ width: 300, height: 300, pixels: [clear, red] });
  await editor.selection.selectOption({ label: "Landscape" });
  expect(
    await editor.export([
      [20, 25],
      [170, 35],
    ]),
  ).toEqual({ width: 300, height: 200, pixels: [red, clear] });
  await expect(editor.input("X, px")).toBeHidden();
  await expect(editor.button("red.png")).toBeVisible();
  await expect(editor.button("blue.png")).toBeVisible();
});

test("три деления и один общий жест сохраняют выбранные края при двух масштабах", async ({ page }) => {
  await open(page, "/", { lang: "en", theme: "dark" });
  const editor = assembly(page);
  const width = editor.input("Frame width, px");
  await editor.newSheet("Divisions", 300, 200);
  await editor.button("Add frame").click();
  await editor.rect(0, 0, 300, 200);
  await reveal(page, "Division");
  await editor.input("Gap centered on line, px").fill("0");
  await editor.split("x", 100);
  await expect(width).toHaveValue("100");
  await editor.click(155, 40);
  await expect(editor.input("Gap centered on line, px")).toHaveValue("0");
  await editor.split("y", 100);
  await editor.split("x", 100);
  await expect(width).toHaveValue("100");
  await editor.canvas.press("Control+z");
  await expect(width).toHaveValue("200");
  await editor.canvas.press("Control+z");
  await reveal(page, "Geometry");
  await expect(editor.input("Frame height, px")).toHaveValue("200");
  await editor.canvas.press("Control+Shift+z");
  await editor.canvas.press("Control+Shift+z");

  await editor.click(43, 42);
  await editor.divider([100, 52], [120, 52], true);
  await expect(width).toHaveValue("100");
  await editor.divider([100, 52], [120, 52]);
  const moved = Number(await width.inputValue());
  expect(moved).toBeGreaterThan(118);
  expect(moved).toBeLessThan(122);
  await editor.click(150, 40);
  expect(Number(await width.inputValue())).toBeCloseTo(200 - moved, 5);
  await editor.click(150, 140);
  expect(Number(await width.inputValue())).toBeCloseTo(300 - moved, 5);
  await editor.click(250, 40);
  await expect(width).toHaveValue("100");
  await editor.canvas.press("Control+z");
  await editor.click(150, 140);
  await expect(width).toHaveValue("200");

  const pivot = await editor.at(100, 100);
  const fitted = (await editor.at(200, 100)).x - pivot.x;
  await page.mouse.move(pivot.x, pivot.y);
  await page.mouse.wheel(0, -180);
  await expect.poll(async () => (await editor.at(200, 100)).x - pivot.x).toBeGreaterThan(fitted);
  await editor.divider([100, 52], [120, 52]);
  expect(Math.abs(Number(await width.inputValue()) - (300 - moved))).toBeLessThan(1.5);
  await editor.canvas.press("Control+z");
  await expect(width).toHaveValue("200");
  await editor.button("Fit view").click();
  await editor.click(43, 42);
  await editor.divider([100, 52], [246, 52]);
  await expect(width).toHaveValue("199");
});

test("выделенная общая граница доступна по Tab и перемещается одним шагом отмены", async ({ page }) => {
  await open(page, "/", { lang: "en", theme: "dark" });
  const editor = assembly(page);
  await editor.newSheet("Shared boundary", 300, 200);
  await editor.button("Add frame").click();
  await editor.rect(0, 0, 300, 200);
  await editor.split("x");
  await editor.click(35, 40);
  await reveal(page, "Geometry");
  const width = editor.input("Frame width, px");
  await expect(width).toHaveValue("148");
  const canvas = page.getByRole("group", { name: "Editor canvas", exact: true });
  await canvas.focus();
  await page.keyboard.press("Tab");
  const edge = canvas.getByRole("button", { name: "Vertical shared edge", exact: true });
  await expect(edge).toBeFocused();
  await edge.press("ArrowRight");
  await expect(width).toHaveValue("149");
  await edge.press("Control+z");
  await expect(width).toHaveValue("148");
});

test("раскладки 02 и 05 строятся делениями и сохраняют источники и зазор при перетаскивании", async ({
  page,
}) => {
  await open(page, "/", { lang: "en", theme: "light" });
  const editor = assembly(page);
  const colors = ["#de1834", "#1c53da", "#16c735", "#ee961c", "#741bd7"];
  const files = await page.evaluate(
    (colors) =>
      colors.map((color) => {
        const raster = document.createElement("canvas");
        raster.width = raster.height = 100;
        const context = raster.getContext("2d")!;
        context.fillStyle = color;
        context.fillRect(0, 0, 100, 100);
        return raster.toDataURL().split(",")[1]!;
      }),
    colors,
  );
  const chooser = page.waitForEvent("filechooser");
  await editor.button("Add images").click();
  await (
    await chooser
  ).setFiles(
    files.map((content, index) => ({
      name: `source-${index}.png`,
      mimeType: "image/png",
      buffer: Buffer.from(content, "base64"),
    })),
  );
  async function fill(points: [number, number][]) {
    for (const [index, [x, y]] of points.entries()) {
      await editor.click(x, y);
      await editor.button(`source-${index}.png`).click();
      await editor.button("Add to sheet").click();
      await editor.button("Fill frame").click();
    }
  }
  const width = editor.input("Frame width, px");
  const x = editor.input("X, px");
  async function start(name: string) {
    await editor.newSheet(name, 1920, 1080);
    await editor.button("Add frame").click();
    await editor.rect(0, 0, 1920, 1080);
  }

  await start("02");
  await editor.split("x", 784);
  await expect(width).toHaveValue("782");
  await editor.click(1040, 240);
  await editor.split("y", 544);
  await reveal(page, "Geometry");
  await expect(editor.input("Frame height, px")).toHaveValue("542");
  await editor.split("x", 567);
  await expect(width).toHaveValue("565");
  await fill([
    [280, 200],
    [1100, 200],
    [1650, 200],
    [1100, 800],
  ]);
  const samples02 = [
    [200, 120],
    [812, 120],
    [1600, 120],
    [812, 750],
    [784, 120],
  ];
  expect((await editor.export(samples02)).pixels).toEqual([red, blue, green, orange, clear]);
  await editor.divider([784, 140], [840, 140]);
  await editor.click(250, 120);
  const leftWidth = Number(await width.inputValue());
  await editor.click(1100, 200);
  expect(Number(await x.inputValue()) - leftWidth).toBeCloseTo(4, 4);
  await editor.click(1100, 640);
  expect(Number(await x.inputValue()) - leftWidth).toBeCloseTo(4, 4);
  expect(
    (await editor.export(samples02.map((p, index) => (index === 4 ? [Math.ceil(leftWidth) + 1, 120] : p))))
      .pixels,
  ).toEqual([red, red, green, red, clear]);

  await start("05");
  await editor.split("x", 440);
  await editor.click(1040, 240);
  await editor.split("x", 1031);
  await editor.split("y", 470);
  await editor.split("x", 513);
  await fill([
    [200, 200],
    [700, 200],
    [1200, 200],
    [900, 750],
    [1600, 500],
  ]);
  const samples05 = [
    [200, 200],
    [700, 200],
    [974, 200],
    [900, 750],
    [1600, 500],
    [955, 200],
  ];
  expect((await editor.export(samples05)).pixels).toEqual([red, blue, green, orange, purple, clear]);

  await editor.click(700, 200);
  await editor.rect(442, 0, 540, 468);
  await editor.click(1200, 200);
  await expect(x).toHaveValue("957");
  await editor.canvas.press("Control+z");
  await editor.click(700, 200);
  await expect(width).toHaveValue("511");
  await editor.divider([955, 100], [1000, 100]);
  const innerWidth = Number(await width.inputValue());
  expect(innerWidth).toBeGreaterThan(548);
  await editor.click(1200, 200);
  expect(Number(await x.inputValue()) - (442 + innerWidth)).toBeCloseTo(4, 4);
  await editor.click(200, 200);
  await expect(width).toHaveValue("438");
  await editor.click(1600, 500);
  await expect(x).toHaveValue("1475");
  await expect(width).toHaveValue("445");
  await editor.click(900, 750);
  await expect(x).toHaveValue("442");
  await expect(width).toHaveValue("1029");
  const hovered = await editor.at(444 + innerWidth, 100);
  await page.mouse.move(hovered.x, hovered.y);
  await expect(editor.canvas).toHaveCSS("cursor", "ew-resize");
  const next = samples05.map((p, index) => (index === 5 ? [Math.ceil(442 + innerWidth) + 1, 200] : p));
  expect((await exportPixels(page, editor.button("Export PNG"), next, true)).pixels).toEqual([
    red,
    blue,
    blue,
    orange,
    purple,
    clear,
  ]);
});

test("деление фото оставляет прежние пиксели вне зазора и показывает подсказку при смещении", async ({
  page,
}) => {
  await page.goto("/editor/test/fixture.html?sheet=1");
  const editor = assembly(page);
  await editor.click(125, 53);
  const samples = [
    [102, 50],
    [125, 50],
    [139, 50],
    [151, 50],
    [172, 50],
    [102, 20],
  ];
  const before = await editor.export(samples);
  await editor.split("y");
  await expect(page.getByRole("status")).toContainText("Fill the frame first.");
  expect(await editor.export(samples)).toEqual(before);
  await editor.split("x");
  await reveal(page, "Geometry");
  await expect(editor.input("Frame width, px")).toHaveValue("38");
  expect((await editor.export(samples)).pixels).toEqual(
    before.pixels.map((pixel, index) => (index === 2 ? clear : pixel)),
  );
  await editor.canvas.press("Control+z");
  await reveal(page, "Geometry");
  await expect(editor.input("Frame width, px")).toHaveValue("80");
  await editor.button("Fill frame").click();
  const coverSamples = [
    [121, 24],
    [153, 44],
    [122, 49],
    [151, 73],
  ];
  const cover = await editor.export(coverSamples);
  await editor.split("y");
  await reveal(page, "Geometry");
  await expect(editor.input("Frame height, px")).toHaveValue("38");
  expect((await editor.export(coverSamples)).pixels).toEqual(
    cover.pixels.map((pixel, index) => (index === 2 ? clear : pixel)),
  );
});

test("жесты рамки привязываются в координатах полотна, отменяются целиком и не мешают вводу", async ({
  page,
}) => {
  await open(page, "/", { lang: "en", theme: "light" });
  const editor = assembly(page);
  await editor.newSheet("Motion", 300, 200);
  await editor.button("Add frame").click();

  async function drag(
    from: [number, number],
    to: [number, number],
    options: { alt?: boolean; cancel?: boolean } = {},
  ) {
    const start = await editor.at(...from);
    const end = await editor.at(...to);
    if (options.alt) await page.keyboard.down("Alt");
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(end.x, end.y, { steps: 20 });
    if (options.cancel) await page.keyboard.press("Escape");
    await page.mouse.up();
    if (options.alt) await page.keyboard.up("Alt");
  }
  async function value(name: string, expected: number, margin = 1.5) {
    await expect
      .poll(async () => Math.abs(Number(await editor.input(name).inputValue()) - expected))
      .toBeLessThan(margin);
  }

  await editor.button("Grid").click();
  await drag([125, 75], [161, 75]);
  await reveal(page, "Geometry");
  await expect(editor.input("X, px")).toHaveValue("112.5");
  await editor.canvas.press("Control+z");
  await editor.button("Grid").click();
  await drag([125, 75], [198, 75]);
  await reveal(page, "Geometry");
  await expect(editor.input("X, px")).toHaveValue("150");
  await editor.canvas.press("Control+z");
  await reveal(page, "Geometry");
  await expect(editor.input("X, px")).toHaveValue("75");
  await editor.canvas.press("Control+Shift+z");
  await reveal(page, "Geometry");
  await expect(editor.input("X, px")).toHaveValue("150");
  await editor.canvas.press("Control+z");
  await drag([125, 75], [198, 75], { alt: true });
  await value("X, px", 148);
  await editor.canvas.press("Control+z");
  await drag([125, 75], [165, 90], { cancel: true });
  await reveal(page, "Geometry");
  await expect(editor.input("X, px")).toHaveValue("75");
  await reveal(page, "Geometry");
  await expect(editor.input("Y, px")).toHaveValue("50");

  const pointer = await editor.at(150, 100);
  await page.mouse.move(pointer.x, pointer.y);
  await page.mouse.wheel(0, -180);
  await expect
    .poll(async () => (await editor.at(170, 100)).x - (await editor.at(150, 100)).x)
    .toBeGreaterThan(30);
  await drag([125, 75], [198, 75], { alt: true });
  await value("X, px", 148);
  await editor.canvas.press("Control+z");
  await drag([225, 100], [255, 100], { alt: true });
  await value("Frame width, px", 180);
  await value("Frame height, px", 100);
  await reveal(page, "Geometry");
  const width = Number(await editor.input("Frame width, px").inputValue());
  await drag([75 + width, 150], [75 + width + 15, 175], { alt: true });
  await value("Frame width, px", 195);
  await value("Frame height, px", 125);

  const x = editor.input("X, px");
  await x.press("Control+a");
  await x.press("9");
  await expect(x).toHaveValue("9");
  await x.press("Control+z");
  await expect(x).toHaveValue("75");
  await value("Frame width, px", 195);
  await editor.rect(10, 15, 81, 73);
  await page.getByRole("combobox", { name: "Align frame" }).selectOption({ label: "To right edge" });
  await expect(x).toHaveValue("219");

  await editor.button("Editor shortcuts").click();
  const help = page.getByRole("dialog", { name: "Help" });
  await expect(help).toContainText("Hold Alt to pause snapping");
  await expect(help).toContainText("Shift+Z");
  await help.press("Control+z");
  await editor.button("Close").click();
  await expect(x).toHaveValue("219");
  expect(
    await editor.export([
      [220, 20],
      [150, 100],
    ]),
  ).toEqual({ width: 300, height: 200, pixels: [clear, clear] });
});

test("кадрирование независимо у экземпляров, фрагмент из примера изолирован при уменьшении", async ({
  page,
}) => {
  await page.goto("/editor/test/fixture.html?sheet=1&fragments=1");
  const editor = assembly(page);
  await editor.selection.selectOption({ label: "Comparison sheet" });
  await editor.click(170, 50);
  await editor.rect(120, 10, 10, 10);
  const boundary = Array.from({ length: 10 }, (_, i) => [
    [120 + i, 10],
    [120 + i, 19],
    [120, 10 + i],
    [129, 10 + i],
  ]).flat();
  expect((await editor.export(boundary)).pixels).toEqual(boundary.map(() => blue));
  await editor.button("Duplicate frame").click();
  await editor.rect(170, 30, 60, 60);
  await editor.click(125, 15);
  await editor.rect(125, 30, 35, 35);
  const compared = [
    [140, 45],
    [193, 52],
    [178, 40],
  ];
  const baseline = await editor.export(compared);
  expect(baseline.pixels).toEqual([blue, blue, blue]);

  const point = await editor.at(142.5, 47.5);
  await page.mouse.dblclick(point.x, point.y);
  const slider = page.getByRole("slider", { name: "Photo zoom" });
  await expect(slider).toBeVisible();
  await slider.fill("250");
  await slider.press("Escape");
  await expect(slider).toBeHidden();
  expect(await editor.export(compared)).toEqual(baseline);
  await editor.button("Crop").click();
  await slider.fill("350");
  await slider.press("Enter");
  await expect(slider).toBeHidden();
  await editor.button("Crop").click();
  await expect(slider).toHaveValue("350");
  await editor.button("Cancel crop").click();
  await editor.button("Undo").click();
  await editor.button("Crop").click();
  await slider.fill("450");
  const cropCenter = await editor.at(142.5, 47.5);
  await page.mouse.move(cropCenter.x, cropCenter.y);
  await page.mouse.wheel(0, -280);
  await expect.poll(async () => Number(await slider.inputValue())).toBeGreaterThan(450);
  await editor.canvas.press("Escape");
  expect(await editor.export(compared)).toEqual(baseline);

  const redoPoint = await editor.at(142.5, 47.5);
  await page.mouse.dblclick(redoPoint.x, redoPoint.y);
  await slider.fill("800");
  const center = await editor.at(142.5, 47.5);
  const target = await editor.at(140, 45);
  await page.mouse.move(center.x, center.y);
  await page.mouse.down();
  await page.mouse.move(target.x, target.y, { steps: 12 });
  await page.mouse.up();
  await editor.button("Apply crop").click();
  const cropped = await editor.export(compared);
  expect(cropped.pixels).toEqual([[255, 255, 255, 255], blue, blue]);
  await editor.canvas.press("Control+z");
  expect(await editor.export(compared)).toEqual(baseline);
  await editor.canvas.press("Control+y");
  expect(await editor.export(compared)).toEqual(cropped);

  await editor.button("Crop").click();
  await slider.fill("200");
  await editor.button("Slice").click();
  await editor.button("Assemble").click();
  expect(await editor.export(compared)).toEqual(cropped);
  await editor.button("Crop").click();
  await slider.fill("350");
  await editor.selection.selectOption({ label: "Detail sheet" });
  await expect(slider).toBeHidden();
  const detailPoints = [
    [15, 20],
    [250, 35],
  ];
  const detail = { width: 300, height: 200, pixels: [blue, clear] };
  expect(await editor.export(detailPoints)).toEqual(detail);
  await editor.canvas.press("Control+z");
  expect(await editor.export(detailPoints)).toEqual(detail);
  await editor.selection.selectOption({ label: "Comparison sheet" });
  expect(await editor.export(compared)).toEqual(baseline);
  await editor.canvas.press("Control+y");
  expect(await editor.export(compared)).toEqual(cropped);
});

test("неприменённые числа остаются у своего листа и своей рамки при одинаковых размерах", async ({
  page,
}) => {
  await open(page, "/", { lang: "en", theme: "light" });
  const editor = assembly(page);
  await editor.newSheet("A", 300, 200);
  await editor.newSheet("B", 300, 200);
  const width = editor.input("Width, px");
  await width.fill("420");
  await editor.selection.selectOption({ label: "A" });
  await expect(width).toHaveValue("300");
  await editor.button("Add frame").click();
  const x = editor.input("X, px");
  await reveal(page, "Geometry");
  await x.fill("24");
  await editor.button("Add frame").click();
  await expect(x).toHaveValue("75");
});
