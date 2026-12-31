import type { Page } from "@playwright/test";
import { command, reveal, expect, open, test } from "./fixtures";

async function importImage(page: Page, name: string, width: number, height: number) {
  const encoded = await page.evaluate(
    async ({ width, height }) => {
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext("2d")!;
      context.fillStyle = "#0e7bb3";
      context.fillRect(0, 0, width, height);
      context.fillStyle = "#ed4b32";
      context.fillRect(23, 24, 53, 38);
      return Array.from(new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer()));
    },
    { width, height },
  );
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add images" }).click();
  await (await chooser).setFiles({ name, mimeType: "image/png", buffer: Buffer.from(encoded) });
  await expect(page.getByRole("button", { name, exact: true })).toBeVisible();
}

async function newSheet(page: Page, name: string) {
  await command(page, "New sheet");
  const dialog = page.getByRole("dialog", { name: "New sheet" });
  await dialog.getByRole("textbox", { name: "Sheet name" }).fill(name);
  await dialog.getByRole("button", { name: "Create sheet" }).click();
}

async function setSize(page: Page, width: number, height: number) {
  const canvas = page.getByRole("region", { name: "Canvas settings" });
  await canvas.getByRole("spinbutton", { name: "Width, px", exact: true }).fill(String(width));
  await canvas.getByRole("spinbutton", { name: "Height, px", exact: true }).fill(String(height));
  await canvas.getByRole("button", { name: "Apply size" }).click();
}

test.use({ viewport: { width: 960, height: 600 } });

test("шаблоны добавляют пустые рамки и области; отмена возвращает активный лист и разметку", async ({
  page,
}) => {
  await open(page, "/", { lang: "en" });
  await importImage(page, "marks.png", 1920, 1080);
  await newSheet(page, "First");
  await newSheet(page, "Second");
  await setSize(page, 1920, 1080);
  await reveal(page, "Layout template");
  const properties = page.getByRole("complementary", { name: "Properties" });
  const overflow = () => properties.evaluate((panel) => panel.scrollWidth - panel.clientWidth);
  expect(await overflow()).toBe(0);
  const template = page.getByRole("combobox", { name: "Layout template" });
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  const redo = page.getByRole("button", { name: "Redo", exact: true });
  const compositions = page.getByRole("combobox", { name: "Compositions" });
  const viewport = page.getByRole("group", { name: "Editor canvas" });
  const width = page.getByRole("spinbutton", { name: "Frame width, px" });
  const clickAt = async (x: number, y: number) => {
    const area = (await viewport.locator("div").first().boundingBox())!;
    await page.mouse.click(area.x + (x * area.width) / 1920, area.y + (y * area.height) / 1080);
  };
  await reveal(page, "Layout template");
  await page.getByRole("button", { name: "Apply template", exact: true }).click();
  await clickAt(300, 350);
  await reveal(page, "Geometry");
  await expect(width).toHaveValue("782");
  await expect(page.getByText("Empty frame", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "marks.png", exact: true }).click();
  await page.getByRole("button", { name: "Add to sheet" }).click();
  const priorSheet = await compositions.inputValue();
  await reveal(page, "Layout template");
  await template.selectOption({ label: "Side columns" });
  await page.getByRole("button", { name: "Apply to a new sheet" }).click();
  await expect(compositions).not.toHaveValue(priorSheet);
  await clickAt(300, 350);
  await reveal(page, "Geometry");
  await expect(width).toHaveValue("438");
  await undo.click();
  await expect(compositions).toHaveValue(priorSheet);
  await clickAt(300, 350);
  await reveal(page, "Geometry");
  await expect(width).toHaveValue("782");
  await expect(page.getByText("Empty frame", { exact: true })).toBeHidden();
  await redo.click();
  await expect(compositions).not.toHaveValue(priorSheet);

  await page.getByRole("button", { name: "Slice", exact: true }).click();
  const original = viewport.locator("canvas").first();
  const pixels = () => original.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
  await expect.poll(() => pixels()).not.toBe("data:,");
  await page.getByRole("button", { name: "Lay out grid" }).click();
  const before = await pixels();
  await reveal(page, "Layout template");
  expect(await overflow()).toBe(0);
  await page.getByRole("button", { name: "Apply template", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Region 10", exact: true })).toBeVisible();
  await page.getByRole("checkbox", { name: "Region 7", exact: true }).check();
  await reveal(page, "Geometry");
  await expect(width).toHaveValue("782");
  expect(await pixels()).toBe(before);
  await undo.click();
  await expect(page.getByRole("checkbox", { name: "Region 7", exact: true })).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: "Region 6", exact: true })).toBeVisible();
});

test("локальный шаблон переживает смену проекта и оставляет применённую раскладку после удаления", async ({
  page,
}) => {
  await open(page, "/", { lang: "en" });
  await reveal(page, "Layout template");
  await page.getByRole("button", { name: "Apply template", exact: true }).click();
  await reveal(page, "Layout template");
  await page.getByRole("button", { name: "Save as template" }).click();
  const save = page.getByRole("dialog", { name: "Save as template" });
  await save.getByRole("textbox", { name: "Template name" }).fill("First layout");
  await save.getByRole("button", { name: "Save", exact: true }).click();
  await expect(save).toBeHidden();
  await reveal(page, "Layout template");
  const template = page.getByRole("combobox", { name: "Layout template" });
  await expect(template.locator("option:checked")).toHaveText("First layout");
  await command(page, "New project");
  await page.getByRole("button", { name: "Don’t save" }).click();
  await expect(page.getByText("No composition open")).toBeVisible();
  await reveal(page, "Layout template");
  await template.selectOption({ label: "First layout" });
  await reveal(page, "Layout template");
  await page.getByRole("button", { name: "Apply template", exact: true }).click();
  await page.getByRole("button", { name: "Rename template" }).click();
  const rename = page.getByRole("dialog", { name: "Rename template" });
  await rename.getByRole("textbox", { name: "Template name" }).fill("Renamed layout");
  await rename.getByRole("button", { name: "Save", exact: true }).click();
  await expect(template.locator("option:checked")).toHaveText("Renamed layout");
  await page.getByRole("button", { name: "Delete template" }).click();
  const remove = page.getByRole("dialog", { name: "Delete template" });
  await expect(remove.getByText(/Renamed layout/)).toBeVisible();
  await remove.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(template.getByRole("option", { name: "Renamed layout" })).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Compositions" }).locator("option:checked")).toHaveText(
    "First layout",
  );
  // Одна отмена убирает применение: библиотечные команды не меняют историю документа.
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByText("No composition open")).toBeVisible();
});

test("автораскладка использует только отмеченные материалы и отменяется целиком", async ({ page }) => {
  await open(page, "/", { lang: "en", theme: "dark" });
  await importImage(page, "source.png", 300, 200);
  await page.getByRole("button", { name: "Slice", exact: true }).click();
  await page.getByRole("button", { name: "Lay out grid" }).click();
  await page.getByRole("checkbox", { name: "Region 1", exact: true }).check();
  await page.getByRole("button", { name: "Save selected to library" }).click();
  const nameFragment = page.getByRole("dialog", { name: "Fragment names" });
  await nameFragment.getByRole("textbox").fill("Detail");
  await nameFragment.getByRole("button", { name: "Add to library" }).click();
  await page.getByRole("button", { name: "Assemble", exact: true }).click();
  await newSheet(page, "Working sheet");
  await setSize(page, 1, 1);
  const pack = page.getByRole("button", { name: "Auto layout", exact: true });
  const dialog = page.getByRole("dialog", { name: "Auto layout" });
  const apply = dialog.getByRole("button", { name: "Arrange materials" });
  await pack.click();
  await expect(apply).toBeDisabled();
  await dialog.getByRole("button", { name: "Select all materials" }).click();
  await apply.click();
  await expect(dialog.getByRole("status")).toHaveText("Enlarge the canvas or select fewer materials.");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByLabel("Canvas size")).toHaveText("1 × 1");
  await setSize(page, 1080, 1920);
  await pack.click();
  await dialog.getByRole("checkbox", { name: "Detail" }).check();
  await expect(dialog.getByRole("checkbox", { name: "source.png" })).not.toBeChecked();
  await apply.click();
  await expect(dialog).toBeHidden();
  await reveal(page, "Layout template");
  await expect(page.getByRole("button", { name: "Apply to a new sheet" })).toBeVisible();
  await expect(page.getByLabel("Canvas size")).toHaveText("1080 × 1920");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await reveal(page, "Layout template");
  await expect(page.getByRole("button", { name: "Apply template", exact: true })).toBeVisible();
  await expect(page.getByLabel("Canvas size")).toHaveText("1080 × 1920");
});
