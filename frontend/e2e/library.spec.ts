import { rename, writeFile } from "node:fs/promises";
import { expect, open, test } from "./fixtures";

// Синтетический полупрозрачный PNG 3×2.
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAYAAACddGYaAAAAE0lEQVR4nGN8z2DUwAAFTAxIAAAnIwGlHJtiswAAAABJRU5ErkJggg==",
  "base64",
);

test("библиотека импортирует файлы, сохраняет выбор и отклоняет оборванный PNG", async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 600 });
  await open(page, "/", { lang: "en", theme: "dark" });

  const library = page.getByRole("complementary", { name: "Library" });
  const inspector = page.getByRole("complementary", { name: "Properties" });
  const add = library.getByRole("button", { name: "Add images" });
  const pick = page.waitForEvent("filechooser");
  await add.click();
  const chooser = await pick;
  expect(chooser.isMultiple()).toBe(true);
  await chooser.setFiles([
    { name: "alpha.png", mimeType: "image/png", buffer: png },
    { name: "truncated.png", mimeType: "image/png", buffer: png.subarray(0, 50) },
  ]);

  const card = library.getByRole("button", { name: "alpha.png" });
  await expect(page.getByRole("alert")).toContainText("truncated.png");
  await expect(library.getByRole("button", { name: "truncated.png" })).toHaveCount(0);
  await card.press("Enter");
  await expect(card).toHaveAttribute("aria-pressed", "true");
  await expect(inspector.getByText("3 × 2")).toBeVisible();
  await expect(inspector.locator("img")).toHaveJSProperty("naturalWidth", 3);
  await page.getByRole("tab", { name: "Settings" }).click();
  await page.getByRole("tab", { name: "Editor" }).click();
  await expect(card).toHaveAttribute("aria-pressed", "true");

  const transfer = await page.evaluateHandle(
    (bytes) => {
      const data = new DataTransfer();
      data.items.add(new File([new Uint8Array(bytes)], "dropped.png", { type: "image/png" }));
      return data;
    },
    [...png],
  );
  await library.dispatchEvent("drop", { dataTransfer: transfer });
  await expect(library.getByRole("button", { name: "dropped.png" })).toBeVisible();

  const cancel = page.waitForEvent("filechooser");
  await add.click();
  await (await cancel).setFiles([]);
  await expect(add).toBeEnabled();
  await expect(library.getByRole("button", { name: /\.png$/ })).toHaveCount(2);
  await expect(card).toHaveAttribute("aria-pressed", "true");
});

test("оригинал можно прочитать заново после перемещения выбранного файла", async ({ page }, info) => {
  const path = info.outputPath("original.png");
  await writeFile(path, png);
  await open(page, "/", { lang: "ru", theme: "light" });
  const pick = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Добавить изображения" }).click();
  await (await pick).setFiles(path);
  const card = page.getByRole("button", { name: "original.png" });
  await expect(card).toBeVisible();
  await rename(path, info.outputPath("moved.png"));
  await card.click();
  // Декодированная миниатюра может остаться в кэше даже при потере доступа к файлу.
  const preview = page.getByRole("complementary", { name: "Свойства" }).locator("img");
  const bytes = await preview.evaluate(async (img: HTMLImageElement) => {
    const response = await fetch(img.src);
    return Array.from(new Uint8Array(await response.arrayBuffer()));
  });
  expect(bytes).toEqual([...png]);
});

test("сохранённый проект возвращает лист и библиотеку, отмена сохраняет правки", async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 600 });
  await open(page, "/", { lang: "ru", theme: "dark" });
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const picker = page.waitForEvent("filechooser");
  await button("Добавить изображения").click();
  await (await picker).setFiles({ name: "alpha.png", mimeType: "image/png", buffer: png });
  await button("alpha.png").click();
  await button("Добавить на лист").click();
  const draft = page.getByText("Изменения не сохранены. Черновик готов.");
  await expect(draft).toBeVisible();
  await page.keyboard.press("Control+s");
  await expect(draft).toBeHidden();
  await button("Новый проект").click();
  await expect(button("alpha.png")).toHaveCount(0);
  await button("Открыть проект").click();
  await expect(button("alpha.png")).toBeVisible();
  await expect(page.locator("canvas").first()).toBeVisible();
  await button("Добавить рамку").click();
  await button("Новый проект").click();
  const prompt = page.getByRole("dialog", { name: "Сохранить изменения?" });
  await expect(prompt.getByRole("button", { name: "Отменить" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(prompt).toBeHidden();
  await expect(draft).toBeVisible();
  await button("Отменить").click();
  await expect(draft).toBeHidden();
  await expect(button("alpha.png")).toBeVisible();
});

test("Delete различает карточку и рамку, удержание не удаляет очищенную рамку", async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 600 });
  await open(page, "/", { lang: "ru", theme: "dark" });
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const pick = page.waitForEvent("filechooser");
  await button("Добавить изображения").click();
  await (
    await pick
  ).setFiles(["alpha.png", "copy.png"].map((name) => ({ name, mimeType: "image/png", buffer: png })));
  const card = button("alpha.png");
  const other = button("copy.png");
  const remove = button("Удалить из библиотеки");
  await card.click();
  await button("Добавить на лист").click();
  await expect(remove).toBeDisabled();
  await expect(remove).toHaveAccessibleDescription(
    "Сначала очистите рамки с этим материалом на листе «Лист 1».",
  );
  await card.click();
  await page.keyboard.press("Delete");
  await expect(card).toBeVisible();
  await expect(button("Очистить рамку")).toBeEnabled();
  await other.click();
  await page.keyboard.press("Delete");
  await expect(other).toHaveCount(0);
  await expect(button("Очистить рамку")).toBeEnabled();
  await page.keyboard.press("Control+z");
  await expect(other).toBeVisible();
  await remove.click();
  await expect(other).toHaveCount(0);

  const canvas = page.getByRole("group", { name: "Полотно редактора" });
  await button("Кадрировать").click();
  await canvas.press("Delete");
  await expect(button("Отменить кадрирование")).toBeVisible();
  await canvas.press("Escape");
  const field = page.getByRole("spinbutton", { name: "X, px", exact: true });
  await field.press("Delete");
  await expect(button("Очистить рамку")).toBeEnabled();
  await canvas.focus();
  await page.keyboard.down("Delete");
  await page.keyboard.down("Delete");
  await page.keyboard.up("Delete");
  await expect(button("Очистить рамку")).toBeDisabled();
  await expect(button("Удалить рамку")).toBeEnabled();
  await page.keyboard.press("Delete");
  await expect(button("Удалить рамку")).toHaveCount(0);
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  await card.click();
  await expect(remove).toBeDisabled();
  await page.keyboard.press("Control+y");
  await expect(remove).toBeEnabled();
  await page.keyboard.press("Delete");
  await expect(card).toHaveCount(0);
  await page.keyboard.press("Control+s");
  await expect(page.getByText("Изменения не сохранены.", { exact: false })).toHaveCount(0);
  await button("Новый проект").click();
  await button("Открыть проект").click();
  await expect(canvas).toBeVisible();
  await expect(card).toHaveCount(0);
  await expect(other).toHaveCount(0);
});
