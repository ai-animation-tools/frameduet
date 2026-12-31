import type { Locator, Page } from "@playwright/test";
import { command, reveal, expect, open, test } from "./fixtures";

test.use({ viewport: { width: 960, height: 600 } });

function button(scope: Page | Locator, name: string | RegExp) {
  return scope.getByRole("button", { name, exact: typeof name === "string" });
}

async function syntheticPng(page: Page, grid: boolean) {
  const bytes = await page.evaluate(async (grid) => {
    const canvas = new OffscreenCanvas(grid ? 328 : 100, grid ? 218 : 100);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#101010";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const colors = grid ? ["#d02d31", "#20a452", "#373bd1", "#efe058", "#bc38ad", "#39f6e1"] : ["#236bc9"];
    colors.forEach((color, i) => {
      const x = grid ? 4 + (i % 3) * 110 : 0;
      const y = grid ? 4 + Math.floor(i / 3) * 110 : 0;
      ctx.fillStyle = color;
      ctx.fillRect(x, y, 100, 100);
      if (!grid) {
        ctx.fillStyle = "#121b22";
        ctx.fillRect(x + 9, y + 13, 6, 8);
      }
    });
    return Array.from(new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer()));
  }, grid);
  return Buffer.from(bytes);
}

async function importImages(page: Page, buffer: Buffer, ...names: string[]) {
  const chooser = page.waitForEvent("filechooser");
  await button(page, "Add images").click();
  await (await chooser).setFiles(names.map((name) => ({ name, buffer, mimeType: "image/png" })));
  await expect(button(page, names[0]!)).toBeVisible();
}

async function newSheet(page: Page, name: string) {
  await command(page, "New sheet");
  await page.getByRole("textbox", { name: "Sheet name" }).fill(name);
  await button(page, "Create sheet").click();
}

async function sheetPixels(surface: Locator) {
  return surface.evaluate((element) => {
    const canvas = element.querySelector("canvas")!;
    if (!canvas.width || !canvas.height) return [];
    const area = element.getBoundingClientRect();
    const sheet = element.querySelector("div")!.getBoundingClientRect();
    const scale = canvas.width / area.width;
    const copy = new OffscreenCanvas(canvas.width, canvas.height);
    const context = copy.getContext("2d", { willReadFrequently: true })!;
    context.drawImage(canvas, 0, 0);
    return [0.09, 0.17, 0.27, 0.39, 0.61, 0.72, 0.84].flatMap((y) =>
      [0.11, 0.22, 0.33, 0.43, 0.54, 0.61, 0.73, 0.89].map((x) =>
        Array.from(
          context.getImageData(
            Math.floor((sheet.x - area.x + x * sheet.width) * scale),
            Math.floor((sheet.y - area.y + y * sheet.height) * scale),
            1,
            1,
          ).data,
        ),
      ),
    );
  });
}

test("шесть вырезов, четыре копии и любой выбор остающейся рамки", async ({ page }) => {
  await open(page, "/", { lang: "en", theme: "dark" });
  await importImages(page, await syntheticPng(page, true), "tile-strip.png");
  await button(page, "tile-strip.png").click();
  await button(page, "Slice").click();
  await page.getByRole("spinbutton", { name: "Margins, px" }).fill("4");
  await page.getByRole("spinbutton", { name: "Spacing, px" }).fill("10");
  await button(page, "Lay out grid").click();
  await button(page, "Save all to library").click();
  const names = page.getByRole("dialog", { name: "Fragment names" });
  for (let i = 1; i <= 6; i++)
    await names.getByRole("textbox", { name: `Fragment name ${i}` }).fill(`Tile ${i}`);
  await button(names, "Add to library").click();
  await button(page, "Assemble").click();
  await button(page, "Auto layout").click();
  const layout = page.getByRole("dialog", { name: "Auto layout" });
  for (let i = 1; i <= 6; i++) await layout.getByRole("checkbox", { name: `Tile ${i}` }).check();
  await button(layout, "Arrange materials").click();
  const repeats = button(page, /^Repeats/);
  await expect(repeats).toHaveCount(0);
  const surface = page.getByRole("group", { name: "Editor canvas" });
  const point = async (x: number, y: number) => {
    const bounds = (await surface.locator("div").first().boundingBox())!;
    await page.mouse.click(bounds.x + x * bounds.width, bounds.y + y * bounds.height);
  };
  await point(0.5, 0.13);
  const copy = button(page, "Duplicate frame");
  for (let i = 0; i < 4; i++) await copy.click();
  await expect(repeats).toContainText("Extra frames (4)");
  await point(0.11, 0.12);
  await copy.click();
  await expect(repeats).toContainText("Extra frames (5)");

  const sheets = page.getByRole("combobox", { name: "Compositions" });
  await newSheet(page, "Separate composition");
  await button(page, "Tile 6").click();
  await button(page, "Add to sheet").click();
  await expect(repeats).toHaveCount(0);
  const separate = await sheetPixels(surface);
  await sheets.selectOption({ label: "Auto layout" });

  const dialog = page.getByRole("dialog", { name: "Repeats" });
  const group = dialog.getByRole("combobox", { name: "Repeat group" });
  const undo = button(page, "Undo");
  const baseline = await sheetPixels(surface);
  const locations = new Set<string>();
  for (const index of [2, 7, 8, 9, 10]) {
    await repeats.click();
    await group.selectOption({ index: 1 });
    const candidate = button(dialog, new RegExp(`^Frame ${index} `));
    await candidate.click();
    await expect(candidate).toHaveAttribute("aria-pressed", "true");
    const location = await candidate.locator("small").innerText();
    locations.add(location);
    const preview = dialog.getByRole("group", { name: "Sheet after removal" });
    await expect.poll(() => sheetPixels(preview)).not.toEqual(baseline);
    const pixels = await sheetPixels(preview);
    await button(dialog, "Remove the others (4)").click();
    await expect(repeats).toContainText("Extra frames (1)");
    await expect.poll(() => sheetPixels(surface)).toEqual(pixels);
    const [x, y] = location.match(/[\d,.]+/g)!.map((n) => n.replace(/,/g, ""));
    await reveal(page, "Geometry");
    await expect(page.getByRole("spinbutton", { name: "X, px" })).toHaveValue(x!);
    await expect(page.getByRole("spinbutton", { name: "Y, px" })).toHaveValue(y!);
    await undo.click();
    await expect(repeats).toContainText("Extra frames (5)");
    await expect.poll(() => sheetPixels(surface)).toEqual(baseline);
  }
  expect(locations.size).toBe(5);
  await sheets.selectOption({ label: "Separate composition" });
  await expect.poll(() => sheetPixels(surface)).toEqual(separate);
  for (let i = 1; i <= 6; i++) await expect(button(page, `Tile ${i}`)).toBeVisible();

  await sheets.selectOption({ label: "Auto layout" });
  await command(page, "Save");
  await command(page, "New project");
  await expect(button(page, "tile-strip.png")).toHaveCount(0);
  await command(page, "Open project");
  await expect(repeats).toContainText("Extra frames (5)");
  await expect.poll(() => sheetPixels(surface)).toEqual(baseline);
});

test("совпадение байтов под разными именами, порог 90% и отметка после открытия", async ({ page }) => {
  await open(page, "/", { lang: "en" });
  await importImages(page, await syntheticPng(page, false), "square.png", "another-name.png");
  for (const name of ["square.png", "another-name.png"]) {
    await button(page, name).click();
    await button(page, "Add to sheet").click();
  }
  const repeats = button(page, /^Repeats/);
  const dialog = page.getByRole("dialog", { name: "Repeats" });
  await expect(repeats).toContainText("Extra frames (1)");
  await repeats.click();
  await button(dialog, /^Frame 2 /).click();
  await button(dialog, "Remove the others (1)").click();
  await expect(repeats).toHaveCount(0);
  await page.keyboard.press("Control+z");
  await expect(repeats).toContainText("Extra frames (1)");
  const setWidth = async (width: string) => {
    await reveal(page, "Geometry");
    await page.getByRole("spinbutton", { name: "Frame width, px" }).fill(width);
    await page.getByRole("spinbutton", { name: "Frame height, px" }).fill("200");
    await reveal(page, "Geometry");
    await button(page, "Apply frame geometry").click();
  };
  await button(page, "Fill frame").click();
  await setWidth("178");
  await expect(repeats).toHaveCount(0);
  await setWidth("180");
  await expect(repeats).toContainText("Similar crops (1)");
  await repeats.click();
  await expect(dialog.getByRole("option", { name: /90/ })).toHaveCount(1);
  await expect(dialog.getByText("Frame 1 · 100 × 100")).toBeVisible();
  await expect(dialog.getByText("Frame 2 · 90 × 100")).toBeVisible();
  for (const name of ["Frame 1", "Frame 2"]) {
    const crop = dialog.getByRole("group", { name, exact: true });
    await expect.poll(() => sheetPixels(crop)).toContainEqual([35, 107, 201, 255]);
  }
  await expect(button(dialog, /^Remove the others/)).toHaveCount(0);
  await button(dialog, /^Frame 2 /).click();
  await button(dialog, "Go to frame").click();
  await reveal(page, "Geometry");
  await expect(page.getByRole("spinbutton", { name: "Frame width, px" })).toHaveValue("180");
  await repeats.click();
  await button(dialog, "Keep all").click();
  await expect(repeats).toContainText("Kept groups (1)");

  await command(page, "Save");
  await command(page, "New project");
  await expect(repeats).toHaveCount(0);
  await command(page, "Open project");
  await expect(repeats).toContainText("Kept groups (1)");
  await repeats.click();
  await button(dialog, "Restore warning").click();
  await expect(repeats).toContainText("Similar crops (1)");
});
