import { readFile } from "node:fs/promises";
import type { Download, Page } from "@playwright/test";
import { readPNG, stripeSheet, stripColors } from "./png";
import { command, reveal, expect, open, test } from "./fixtures";

test.use({ viewport: { width: 960, height: 600 } });

const clear = [0, 0, 0, 0];

type Point = [number, number];
type FixtureFile = { name: string; mimeType: string; buffer: Buffer };

function editor(page: Page) {
  const button = (name: string | RegExp) => page.getByRole("button", { name, exact: true });
  const canvas = page.getByRole("group", { name: "Editor canvas", exact: true });
  const compositions = page.getByRole("combobox", { name: "Compositions", exact: true });
  const template = page.getByRole("combobox", { name: "Layout template", exact: true });
  const materials = page.getByRole("region", { name: "Materials", exact: true });
  const input = (name: string) => page.getByRole("spinbutton", { name, exact: true });
  const dialog = (name: string) => page.getByRole("dialog", { name, exact: true });
  const canvasSize = page.getByLabel("Canvas size", { exact: true });

  async function point(x: number, y: number): Promise<Point> {
    const paper = (await canvas.locator("div").first().boundingBox())!;
    const [width, height] = (await canvasSize.innerText()).split(" × ").map(Number);
    return [paper.x + (x * paper.width) / width!, paper.y + (y * paper.height) / height!];
  }

  return {
    button,
    canvas,
    compositions,
    template,
    materials,
    input,
    dialog,
    async import(files: FixtureFile[]) {
      const choose = page.waitForEvent("filechooser");
      await button("Add images").click();
      await (await choose).setFiles(files);
      await expect(materials.getByRole("listitem")).toHaveText(files.map(({ name }) => name));
    },
    async collection(name: string) {
      await command(page, "New collection");
      await page.getByRole("textbox", { name: "Collection name" }).fill(name);
      await button("Create collection").click();
      await expect(button(name)).toHaveAttribute("aria-pressed", "true");
      await button("All library items").click();
    },
    async link(kind: "Material collections" | "Sheet collections", ...names: string[]) {
      await command(page, kind);
      const links = dialog(kind);
      for (const name of names) await links.getByRole("checkbox", { name, exact: true }).check();
      await links.getByRole("button", { name: "Save links" }).click();
    },
    async newSheet(name: string, width: number, height: number) {
      await command(page, "New sheet");
      await page.getByRole("textbox", { name: "Sheet name" }).fill(name);
      await button("Create sheet").click();
      await input("Width, px").fill(String(width));
      await input("Height, px").fill(String(height));
      await button("Apply size").click();
      await expect(canvasSize).toHaveText(`${width} × ${height}`);
    },
    async arrange(...names: string[]) {
      await button("Auto layout").click();
      const options = dialog("Auto layout");
      for (const name of names) await options.getByRole("checkbox", { name, exact: true }).check();
      await options.getByRole("button", { name: "Arrange materials" }).click();
      await expect(options).toBeHidden();
    },
    async saveTemplate(name: string) {
      await reveal(page, "Layout template");
      await button("Save as template").click();
      const form = dialog("Save as template");
      await form.getByRole("textbox", { name: "Template name" }).fill(name);
      await form.getByRole("button", { name: "Save", exact: true }).click();
      await expect(template.locator("option:checked")).toHaveText(name);
    },
    async selectAt(x: number, y: number) {
      await page.mouse.click(...(await point(x, y)));
    },
    async divider(from: Point, to: Point) {
      await page.mouse.move(...(await point(...from)));
      await expect(canvas).toHaveCSS("cursor", "ew-resize");
      await page.mouse.down();
      await page.mouse.move(...(await point(...to)), { steps: 8 });
      await page.mouse.up();
    },
    async exportSheet() {
      const pending = page.waitForEvent("download");
      await button("Export PNG").click();
      const file = await pending;
      return { name: file.suggestedFilename(), png: await readFile(await file.path()) };
    },
  };
}

async function portraits(page: Page): Promise<FixtureFile[]> {
  const files = [
    { name: "red.png", mimeType: "image/png", color: "#de1834" },
    { name: "green.jpg", mimeType: "image/jpeg", color: "#16c735" },
    { name: "blue.webp", mimeType: "image/webp", color: "#1c53da" },
  ];
  return Promise.all(
    files.map(async ({ name, mimeType, color }) => {
      const bytes = await page.evaluate(
        async ({ mimeType, color }) => {
          const canvas = new OffscreenCanvas(120, 120);
          const context = canvas.getContext("2d")!;
          context.fillStyle = color;
          context.fillRect(0, 0, 120, 120);
          context.fillStyle = "#101010";
          context.fillRect(0, 0, 21, 28);
          const blob = await canvas.convertToBlob({ type: mimeType, quality: 1 });
          if (blob.type !== mimeType) throw new Error(`Кодировщик вернул ${blob.type}`);
          return Array.from(new Uint8Array(await blob.arrayBuffer()));
        },
        { mimeType, color },
      );
      return { name, mimeType, buffer: Buffer.from(bytes) };
    }),
  );
}

test("три формата, автораскладка, общая граница, шаблон и два PNG", async ({ page }) => {
  await open(page, "/", { lang: "en", theme: "dark" });
  const ui = editor(page);
  await expect(page.getByText("No composition open")).toBeVisible();

  const files = await portraits(page);
  const names = files.map(({ name }) => name);
  await ui.import(files);
  await ui.collection("Inputs");
  await ui.collection("Results");
  for (const name of names) {
    await ui.button(name).click();
    await ui.link("Material collections", "Inputs");
  }
  await ui.button("Inputs").click();
  const items = ui.materials.getByRole("listitem");
  await expect(items).toHaveText(names);
  await ui.button("green.jpg").press("Enter");
  await command(page, "Move earlier");
  await expect(items).toHaveText(["green.jpg", "red.png", "blue.webp"]);
  await ui.button("green.jpg").press("Control+z");
  await expect(items).toHaveText(names);

  await ui.newSheet("Contact sheet", 360, 120);
  await ui.arrange(...names);
  await ui.selectAt(50, 60);
  await reveal(page, "Geometry");
  const width = ui.input("Frame width, px");
  await expect(width).toHaveValue("117");
  await ui.canvas.press("g");
  await expect(ui.button("Grid")).toHaveAttribute("aria-pressed", "true");
  await ui.canvas.press("g");
  await expect(ui.button("Grid")).toHaveAttribute("aria-pressed", "false");
  await ui.divider([119, 35], [141, 35]);
  const movedWidth = Number(await width.inputValue());
  expect(movedWidth).toBeGreaterThan(135);
  await ui.selectAt(180, 60);
  expect(Number(await width.inputValue())).toBeCloseTo(235 - movedWidth, 3);
  await ui.selectAt(50, 60);
  await ui.canvas.press("Control+z");
  await expect(width).toHaveValue("117");
  await ui.canvas.press("Control+Shift+z");
  await expect(width).toHaveValue(String(movedWidth));

  const uncropped = await ui.exportSheet();
  await ui.button("Crop").click();
  await page.getByRole("slider", { name: "Photo zoom" }).fill("180");
  await ui.canvas.press("Enter");
  await expect(ui.button("Apply crop")).toBeHidden();
  const original = await ui.exportSheet();
  expect(original.png.equals(uncropped.png)).toBe(false);

  await ui.saveTemplate("Triptych");
  await ui.link("Sheet collections", "Results");
  await ui.selectAt(180, 60);
  await ui.button("Duplicate frame").click();
  const repeats = ui.button(/^Repeats/);
  await expect(repeats).toContainText("Extra frames (1)");
  const duplicated = await ui.exportSheet();
  expect(duplicated.png.equals(original.png)).toBe(false);
  await repeats.press("Enter");
  const repeatDialog = ui.dialog("Repeats");
  const candidates = repeatDialog.getByRole("group", { name: "Frames in group" }).getByRole("button");
  await expect(candidates).toHaveText([/^Frame 2/, /^Frame 4/]);
  await repeatDialog.getByRole("button", { name: /^Frame 2 / }).press("Enter");
  await repeatDialog.getByRole("button", { name: "Remove the others (1)", exact: true }).click();
  await expect(repeats).toHaveCount(0);
  expect((await ui.exportSheet()).png.equals(original.png)).toBe(true);
  await ui.canvas.press("Control+z");
  await expect(repeats).toContainText("Extra frames (1)");
  expect((await ui.exportSheet()).png.equals(duplicated.png)).toBe(true);
  await ui.canvas.press("Control+Shift+z");
  await expect(repeats).toHaveCount(0);

  await ui.button("All library items").click();
  await reveal(page, "Layout template");
  await ui.button("Apply to a new sheet").click();
  await expect(ui.compositions.locator("option:checked")).toHaveText("Triptych");
  for (const [x, name] of [
    [50, "blue.webp"],
    [180, "red.png"],
    [300, "green.jpg"],
  ] as const) {
    await ui.selectAt(x, 60);
    await ui.button(name).click();
    await ui.button("Add to sheet").click();
  }
  await ui.link("Sheet collections", "Results");
  await ui.button("Results").click();
  await expect(ui.compositions.getByRole("option")).toHaveText(["Contact sheet", "Triptych"]);
  const second = await ui.exportSheet();
  expect([original.name, second.name]).toEqual(["Sheet.png", "Sheet.png"]);
  const probes: Point[] = [
    [50, 60],
    [180, 60],
    [300, 60],
  ];
  const firstPixels = await readPNG(page, original.png, probes);
  const secondPixels = await readPNG(page, second.png, probes);
  expect(firstPixels).toMatchObject({ width: 360, height: 120 });
  expect(secondPixels).toMatchObject({ width: 360, height: 120 });
  // Центры кадров устойчивы к сглаживанию и возможной разнице каналов JPEG/WebP.
  expect(firstPixels.pixels[0]).toEqual([222, 24, 52, 255]);
  for (const [index, color] of [
    [1, [22, 199, 53, 255]],
    [2, [28, 83, 218, 255]],
  ] as const) {
    expect(firstPixels.pixels[index]!.every((channel, i) => Math.abs(channel - color[i]!) <= 3)).toBe(true);
  }
  expect(secondPixels.pixels).toEqual([firstPixels.pixels[2], firstPixels.pixels[0], firstPixels.pixels[1]]);
  await ui.compositions.selectOption({ label: "Contact sheet" });
  expect((await ui.exportSheet()).png.equals(original.png)).toBe(true);
});

test("нарезка без сохранения, два фрагмента и открытие сохранённых листов без локального шаблона", async ({
  page,
}) => {
  await open(page, "/", { lang: "en" });
  const ui = editor(page);
  await ui.import([
    { name: "stripes.png", mimeType: "image/png", buffer: Buffer.from(await stripeSheet(page)) },
  ]);
  await ui.button("stripes.png").click();
  await ui.button("Slice").click();
  await ui.input("Margins, px").fill("4");
  await ui.input("Spacing, px").fill("10");
  await ui.button("Lay out grid").click();
  const region = (n: number) => page.getByRole("checkbox", { name: `Region ${n}`, exact: true });
  await expect(region(6)).toBeVisible();

  await ui.selectAt(40, 50);
  await reveal(page, "Geometry");
  await reveal(page, "Geometry");
  await expect(ui.input("Frame width, px")).toHaveValue("100");
  await reveal(page, "Division");
  await ui.input("Gap centered on line, px").fill("0");
  await ui.input("Line offset from left or top, px").fill("42");
  await reveal(page, "Division");
  await ui.button("Split vertically").click();
  await expect(region(7)).toBeVisible();
  await ui.divider([46, 27], [56, 27]);
  await ui.selectAt(30, 50);
  await reveal(page, "Geometry");
  await expect.poll(async () => Number(await ui.input("Frame width, px").inputValue())).toBeGreaterThan(49);
  await ui.selectAt(145, 54);
  await reveal(page, "Geometry");
  await reveal(page, "Geometry");
  await expect(ui.input("Frame width, px")).toHaveValue("100");
  await ui.canvas.press("Control+z");
  await ui.canvas.press("Control+z");
  await expect(region(7)).toHaveCount(0);
  await ui.canvas.press("Escape");

  const downloads: Download[] = [];
  page.on("download", (file) => downloads.push(file));
  await command(page, "Export all regions");
  await expect.poll(() => downloads.length).toBe(6);
  for (const [i, file] of downloads.entries()) {
    expect(file.suggestedFilename()).toBe(`stripes-0${i + 1}.png`);
    const hex = Number.parseInt(stripColors[i]!.slice(1), 16);
    const color = [hex >> 16, (hex >> 8) & 255, hex & 255, 255];
    expect(
      await readPNG(page, file, [
        [0, 0],
        [99, 99],
        [10, 15],
        [20, 35],
      ]),
    ).toEqual({
      width: 100,
      height: 100,
      pixels: [color, color, [17, 34, 51, 255], i === 1 ? clear : color],
    });
  }
  await region(2).check();
  await region(5).check();
  await command(page, "Export selected regions");
  await expect.poll(() => downloads.length).toBe(8);
  expect(downloads.slice(6).map((file) => file.suggestedFilename())).toEqual([
    "stripes-02.png",
    "stripes-05.png",
  ]);
  for (const [region, selected] of [
    [1, 6],
    [4, 7],
  ] as const) {
    expect(
      (await readFile(await downloads[selected]!.path())).equals(
        await readFile(await downloads[region]!.path()),
      ),
    ).toBe(true);
  }
  await expect(page.getByText("Untitled project")).toBeVisible();

  await ui.button("Save selected to library").click();
  const names = ui.dialog("Fragment names");
  await names.getByRole("textbox", { name: "Fragment name 1" }).fill("Blue window");
  await names.getByRole("textbox", { name: "Fragment name 2" }).fill("Purple tile");
  await names.getByRole("button", { name: "Add to library" }).click();
  await ui.button("Assemble").click();
  await ui.collection("Details");
  await ui.collection("Selections");
  await ui.newSheet("Recovered tiles", 320, 140);
  await ui.arrange("Blue window", "Purple tile");
  await ui.link("Sheet collections", "Details", "Selections");
  const first = await ui.exportSheet();
  const probes: Point[] = [
    [80, 68],
    [240, 68],
    [159, 68],
  ];
  expect(await readPNG(page, first.png, probes)).toEqual({
    width: 320,
    height: 140,
    pixels: [[23, 137, 212, 255], [197, 119, 221, 255], clear],
  });

  await ui.saveTemplate("Tile pair");
  await reveal(page, "Layout template");
  await ui.button("Apply to a new sheet").click();
  await ui.selectAt(80, 68);
  await ui.button("Blue window").click();
  await ui.button("Add to sheet").click();
  const uncropped = await ui.exportSheet();
  await ui.button("Crop").click();
  await page.getByRole("slider", { name: "Photo zoom" }).fill("200");
  await ui.canvas.press("Enter");
  const second = await ui.exportSheet();
  expect(second.png.equals(uncropped.png)).toBe(false);
  expect((await readPNG(page, second.png, probes)).pixels).toEqual([[23, 137, 212, 255], clear, clear]);
  await ui.compositions.selectOption({ label: "Recovered tiles" });
  expect((await ui.exportSheet()).png.equals(first.png)).toBe(true);

  await ui.canvas.press("Control+s");
  const draft = page.getByText("Unsaved changes. Recovery draft ready.");
  await expect(draft).toBeHidden();
  await expect(page.getByTitle("/mock/project-1/project.frameduet")).toBeVisible();
  await reveal(page, "Layout template");
  await ui.button("Apply to a new sheet").click();
  await ui.selectAt(80, 68);
  await ui.button("Purple tile").click();
  await ui.button("Add to sheet").click();
  await expect(draft).toBeVisible();
  await expect(ui.compositions.getByRole("option")).toHaveCount(3);
  await ui.button("Delete template").click();
  await ui.dialog("Delete template").getByRole("button", { name: "Delete", exact: true }).click();
  await expect(ui.template.getByRole("option", { name: "Tile pair" })).toHaveCount(0);

  await command(page, "New project");
  const unsaved = ui.dialog("Save changes?");
  await expect(unsaved.getByRole("button", { name: "Cancel", exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(unsaved).toBeHidden();
  await expect(draft).toBeVisible();
  await command(page, "New project");
  await unsaved.getByRole("button", { name: "Don’t save", exact: true }).click();
  await expect(ui.button("Blue window")).toHaveCount(0);
  await command(page, "Open project");
  await expect(ui.materials.getByRole("listitem")).toHaveText(["stripes.png", "Blue window", "Purple tile"]);
  await expect(ui.compositions.getByRole("option")).toHaveText(["Recovered tiles", "Tile pair"]);
  await expect(ui.template.getByRole("option", { name: "Tile pair" })).toHaveCount(0);
  await expect(draft).toBeHidden();
  for (const collection of ["Details", "Selections"]) {
    await ui.button(collection).click();
    await expect(ui.compositions.getByRole("option", { name: "Recovered tiles", exact: true })).toHaveCount(
      1,
    );
    await ui.compositions.selectOption({ label: "Recovered tiles" });
    expect((await ui.exportSheet()).png.equals(first.png)).toBe(true);
  }
  await ui.button("All library items").click();
  await ui.compositions.selectOption({ label: "Tile pair" });
  expect((await ui.exportSheet()).png.equals(second.png)).toBe(true);
});
