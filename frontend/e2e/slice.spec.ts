import { readPNG, stripeSheet, stripColors } from "./png";
import type { Download, Page } from "@playwright/test";
import { command, materialMenu, menuItem, reveal, expect, open, test } from "./fixtures";

async function importMarks(page: Page, width: number, height: number, name: string) {
  const encoded = await page.evaluate(
    ({ width, height }) => {
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext("2d")!;
      context.fillStyle = "#0e7bb3";
      context.fillRect(0, 0, width, height);
      context.fillStyle = "#ed4b32";
      context.fillRect(23, 24, 53, 38);
      return canvas
        .convertToBlob()
        .then((blob) => blob.arrayBuffer())
        .then((data) => Array.from(new Uint8Array(data)));
    },
    { width, height },
  );
  await importSlice(page, name, encoded);
}

async function importSlice(page: Page, name: string, encoded: number[]) {
  const choose = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add images" }).click();
  await (await choose).setFiles({ name, mimeType: "image/png", buffer: Buffer.from(encoded) });
  await page.getByRole("button", { name, exact: true }).click();
  await page.getByRole("button", { name: "Slice", exact: true }).click();
}

test.use({ viewport: { width: 960, height: 600 }, deviceScaleFactor: 2 });

test("перекрывающиеся области редактируются поверх неподвижного оригинала", async ({ page }) => {
  await open(page, "/", { lang: "en" });
  await importMarks(page, 300, 200, "marks.png");
  const viewport = page.getByRole("group", { name: "Editor canvas" });
  const paper = () => viewport.locator("div").first().boundingBox();
  const draw = page.getByRole("button", { name: "Draw region" });
  const snap = page.getByRole("button", { name: "Snap" });
  const before = (await paper())!;
  const point = (x: number, y: number) =>
    [before.x + (x * before.width) / 300, before.y + (y * before.height) / 200] as const;
  const drag = async (x: number, y: number, endX: number, endY: number) => {
    await page.mouse.move(...point(x, y));
    await page.mouse.down();
    await page.mouse.move(...point(endX, endY), { steps: 4 });
    await page.mouse.up();
  };
  await expect(draw).toBeEnabled();
  await snap.click();
  await draw.click();
  await drag(10, 10, 180, 160);
  await draw.click();
  await drag(30, 30, 75, 65);
  const portrait = page.getByRole("checkbox", { name: "Region 1" });
  const detail = page.getByRole("checkbox", { name: "Region 2" });
  await expect(detail).toBeChecked();
  await portrait.check();
  await expect(detail).toBeChecked();
  await expect(portrait).toBeChecked();
  await drag(50, 45, 70, 55);
  await expect(detail).toBeChecked();
  await expect(portrait).not.toBeChecked();
  const fieldX = page.getByRole("spinbutton", { name: "X, px" });
  await reveal(page, "Geometry");
  expect(Number(await fieldX.inputValue())).toBeCloseTo(50, 0);
  expect(await paper()).toEqual(before);
  await page.mouse.click(...point(100, 100));
  await reveal(page, "Geometry");
  expect(Number(await fieldX.inputValue())).toBeCloseTo(10, 0);

  const pointer = point(52, 48);
  const getPixel = () =>
    viewport
      .locator("canvas")
      .first()
      .evaluate((element: HTMLCanvasElement, [x, y]) => {
        const box = element.getBoundingClientRect();
        const copy = new OffscreenCanvas(1, 1);
        const context = copy.getContext("2d")!;
        const sourceX = Math.round(((x - box.x) * element.width) / box.width);
        const sourceY = Math.round(((y - box.y) * element.height) / box.height);
        context.drawImage(element, sourceX, sourceY, 1, 1, 0, 0, 1, 1);
        return Array.from(context.getImageData(0, 0, 1, 1).data);
      }, pointer);
  expect(await getPixel()).toEqual([237, 75, 50, 255]);
  await page.mouse.move(...pointer);
  await page.mouse.wheel(0, -180);
  await expect.poll(async () => (await paper())!.width).toBeGreaterThan(before.width);
  expect(await getPixel()).toEqual([237, 75, 50, 255]);
  await page.mouse.wheel(0, 180);
  await expect.poll(async () => (await paper())!.width).toBeCloseTo(before.width, 2);
  expect(await getPixel()).toEqual([237, 75, 50, 255]);

  await page.getByRole("button", { name: "Delete selected regions" }).click();
  await expect(detail).toHaveCount(0);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(portrait).toBeChecked();
  await expect(detail).not.toBeChecked();
});

test("три локальных деления и перетаскивание составного стыка", async ({ page }) => {
  await open(page, "/", { lang: "en" });
  await importMarks(page, 300, 200, "thirds.png");
  const viewport = page.getByRole("group", { name: "Editor canvas" });
  const paper = (await viewport.locator("div").first().boundingBox())!;
  const point = (x: number, y: number) =>
    [paper.x + (x * paper.width) / 300, paper.y + (y * paper.height) / 200] as const;
  const offset = page.getByRole("spinbutton", { name: "Line offset from left or top, px" });
  const gap = page.getByRole("spinbutton", { name: "Gap centered on line, px" });
  const vertical = page.getByRole("button", { name: "Split vertically", exact: true });
  const horizontal = page.getByRole("button", { name: "Split horizontally", exact: true });
  const width = page.getByRole("spinbutton", { name: "Frame width, px" });
  const height = page.getByRole("spinbutton", { name: "Frame height, px" });
  const region = (n: number) => page.getByRole("checkbox", { name: "Region " + n, exact: true });

  await reveal(page, "Division");
  await gap.fill("0");
  await reveal(page, "Division");
  await offset.fill("100");
  await vertical.click();
  await expect(region(2)).toBeVisible();
  await page.mouse.click(...point(150, 43));
  await reveal(page, "Division");
  await offset.fill("100");
  await horizontal.click();
  await expect(region(3)).toBeVisible();
  await reveal(page, "Division");
  await offset.fill("100");
  await vertical.click();
  await expect(region(4)).toBeVisible();
  for (const [x, y, w, h] of [
    [35, 40, 100, 200],
    [150, 40, 100, 100],
    [250, 40, 100, 100],
    [150, 150, 200, 100],
  ] as const) {
    await page.mouse.click(...point(x, y));
    await reveal(page, "Geometry");
    await expect(width).toHaveValue(String(w));
    await expect(height).toHaveValue(String(h));
  }
  await page.mouse.move(...point(100, 72));
  await expect(viewport).toHaveCSS("cursor", "ew-resize");
  await page.mouse.down();
  await page.mouse.move(...point(120, 72), { steps: 4 });
  await page.mouse.up();
  for (const [x, y, expected] of [
    [35, 40, 120],
    [150, 40, 80],
    [250, 40, 100],
    [150, 150, 180],
  ] as const) {
    await page.mouse.click(...point(x, y));
    await reveal(page, "Geometry");
    expect(Number(await width.inputValue())).toBeCloseTo(expected, 0);
  }
  await viewport.press("Control+z");
  await expect(width).toHaveValue("200");
  await viewport.press("Control+z");
  await viewport.press("Control+z");
  await expect(region(3)).toHaveCount(0);
  await page.mouse.click(...point(150, 150));
  await reveal(page, "Geometry");
  await expect(height).toHaveValue("200");
});

async function importStripes(page: Page) {
  await importSlice(page, "stripes.png", await stripeSheet(page));
  await page.getByRole("spinbutton", { name: "Margins, px" }).fill("4");
  await page.getByRole("spinbutton", { name: "Spacing, px" }).fill("10");
  await page.getByRole("button", { name: "Lay out grid" }).click();
}

test("небольшое движение при выборе области не сдвигает сетку и не добавляет шаг отмены", async ({
  page,
}) => {
  await open(page, "/", { lang: "en" });
  await importStripes(page);
  const viewport = page.getByRole("group", { name: "Editor canvas" });
  const paper = (await viewport.locator("div").first().boundingBox())!;
  const x = paper.x + paper.width / 2;
  const y = paper.y + paper.height / 4;
  const field = page.getByRole("spinbutton", { name: "X, px" });
  const second = page.getByRole("checkbox", { name: "Region 2", exact: true });

  // Пока кнопка нажата, рука может чуть сместиться и при первом, и при повторном выборе.
  for (const dx of [-2, -10]) {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y);
    await page.mouse.up();
    await expect(second).toBeChecked();
    await reveal(page, "Geometry");
    await expect(field).toHaveValue("114");
  }
  await viewport.press("Control+z");
  await expect(second).toHaveCount(0);
});

test("сохраняет два именованных фрагмента и использует их после открытия проекта", async ({ page }) => {
  await open(page, "/", { lang: "en" });
  await importStripes(page);
  await page.getByRole("checkbox", { name: "Region 2", exact: true }).check();
  await page.getByRole("checkbox", { name: "Region 5", exact: true }).check();
  await page.getByRole("button", { name: "Save selected to library" }).click();
  const names = page.getByRole("dialog", { name: "Fragment names" });
  await names.getByRole("textbox", { name: "Fragment name 1" }).fill("Blue window");
  await names.getByRole("textbox", { name: "Fragment name 2" }).fill("Purple tile");
  await names.getByRole("button", { name: "Add to library" }).click();
  const fragment = (name: string) => page.getByRole("button", { name, exact: true });
  await expect(fragment("Blue window")).toBeVisible();
  await expect(fragment("Purple tile")).toBeVisible();
  await fragment("Assemble").click();
  await fragment("Blue window").click();
  await fragment("Add to sheet").click();
  await fragment("Purple tile").click();
  await fragment("Add to sheet").click();
  const samples: [number, number][] = [
    [700, 400],
    [246, 450],
    [1340, 450],
    [30, 30],
  ];
  async function compositionPixels() {
    const pending = page.waitForEvent("download");
    await fragment("Export PNG").click();
    return readPNG(page, await pending, samples);
  }
  const before = await compositionPixels();
  expect(before).toMatchObject({ width: 1600, height: 900 });
  expect(before.pixels[0]).toEqual([23, 137, 212, 255]);
  expect(before.pixels).toContainEqual([197, 119, 221, 255]);
  expect(before.pixels[3]).toEqual([0, 0, 0, 0]);
  await fragment("Slice").click();
  await expect(page.getByRole("checkbox", { name: "Region 6" })).toBeVisible();
  await fragment("Assemble").click();
  expect(await compositionPixels()).toEqual(before);
  await page.keyboard.press("Control+s");
  await expect(await menuItem(page, "File", "Open project")).toBeEnabled();
  await page.keyboard.press("Escape");
  await command(page, "New project");
  await expect(fragment("Blue window")).toHaveCount(0);
  await command(page, "Open project");
  await expect(fragment("Blue window")).toBeVisible();
  await expect(fragment("Purple tile")).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Compositions" })).toBeVisible();
  expect(await compositionPixels()).toEqual(before);

  await fragment("Blue window").click();
  await fragment("Slice").click();
  const exportFragment = page.getByRole("menuitem", { name: "Export fragment PNG", exact: true });
  await page.getByRole("button", { name: "Export PNG", exact: true }).click();
  await expect(exportFragment).toBeEnabled();
  const download = page.waitForEvent("download");
  await exportFragment.click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("Blue window.png");
  const blue = [23, 137, 212, 255];
  const clear = [0, 0, 0, 0];
  expect(
    await readPNG(page, file, [
      [0, 0],
      [20, 35],
      [99, 99],
    ]),
  ).toEqual({
    width: 100,
    height: 100,
    pixels: [blue, clear, blue],
  });

  await fragment("Assemble").click();
  await command(page, "New sheet");
  await page.getByRole("textbox", { name: "Sheet name" }).fill("Close-up");
  await fragment("Create sheet").click();
  await fragment("Blue window").click();
  await fragment("Add to sheet").click();
  // На полотне 1600×900 квадрат занимает 612×612, левый верхний угол (494, 144).
  samples.push([616, 358], [495, 145], [1104, 754]);
  expect((await compositionPixels()).pixels.slice(-3)).toEqual([clear, blue, blue]);
  await fragment("Crop").click();
  await page.getByRole("slider", { name: "Photo zoom" }).fill("200");
  await fragment("Apply crop").click();
  expect((await compositionPixels()).pixels.slice(-3)).toEqual([blue, blue, blue]);
  await page.getByRole("combobox", { name: "Compositions" }).selectOption({ index: 0 });
  expect((await compositionPixels()).pixels).toEqual([...before.pixels, clear, blue, blue]);
});

test("выгружает все или выбранные PNG без проекта, полос и наложений", async ({ page }) => {
  await open(page, "/", { lang: "en", theme: "dark" });
  await importStripes(page);
  await page.getByRole("button", { name: "Grid", exact: true }).click();
  const downloads: Download[] = [];
  page.on("download", (file) => downloads.push(file));
  await command(page, "Export all regions");
  await expect.poll(() => downloads.length).toBe(6);
  expect(downloads.map((file) => file.suggestedFilename())).toEqual(
    stripColors.map((_, i) => "stripes-0" + (i + 1) + ".png"),
  );
  for (const [i, file] of downloads.entries()) {
    const color = stripColors[i]!.slice(1)
      .match(/../g)!
      .map((byte) => Number.parseInt(byte, 16))
      .concat(255);
    const decoded = await readPNG(page, file, [
      [0, 0],
      [99, 99],
      [10, 15],
      [78, 81],
      [20, 35],
    ]);
    expect(decoded).toEqual({
      width: 100,
      height: 100,
      pixels: [color, color, [17, 34, 51, 255], [102, 85, 68, 255], i === 1 ? [0, 0, 0, 0] : color],
    });
  }
  await page.getByRole("checkbox", { name: "Region 2", exact: true }).check();
  await page.getByRole("checkbox", { name: "Region 5", exact: true }).check();
  await command(page, "Export selected regions");
  await expect.poll(() => downloads.length).toBe(8);
  expect(downloads.slice(6).map((file) => file.suggestedFilename())).toEqual([
    "stripes-02.png",
    "stripes-05.png",
  ]);
  await expect(page.getByText("Untitled project")).toBeVisible();
});

test("Delete в библиотеке не удаляет область, оригинал защищён до удаления фрагмента", async ({ page }) => {
  await open(page, "/", { lang: "en", theme: "light" });
  await importStripes(page);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const first = page.getByRole("checkbox", { name: "Region 1", exact: true });
  await first.check();
  await button("Save selected to library").click();
  await page.getByRole("textbox", { name: "Fragment name 1" }).fill("Detail");
  await button("Add to library").click();
  const original = button("stripes.png");
  const detail = button("Detail");
  await original.click();
  await page.keyboard.press("Delete");
  await expect(original).toBeVisible();
  await materialMenu(page);
  const remove = page.getByRole("menuitem", { name: "Remove from library", exact: true });
  await expect(remove).toBeDisabled();
  await expect(remove).toHaveAccessibleDescription("First remove the linked fragment “Detail”.");
  await page.keyboard.press("Escape");
  await detail.click();
  await page.keyboard.press("Delete");
  await expect(detail).toHaveCount(0);
  await expect(first).toBeChecked();
  await page.keyboard.press("Control+z");
  await expect(detail).toBeVisible();
  await page.getByRole("group", { name: "Editor canvas" }).press("Delete");
  await expect(page.getByRole("checkbox", { name: "Region 6" })).toHaveCount(0);
  await expect(detail).toBeVisible();
});
