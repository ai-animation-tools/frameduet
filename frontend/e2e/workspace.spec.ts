import { command, expect, open, test } from "./fixtures";

test("пустой редактор: два режима и независимые панели в минимальном окне", async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 600 });
  await open(page, "/", { lang: "ru", theme: "light" });

  const library = page.getByRole("complementary", { name: "Библиотека" });
  const inspector = page.getByRole("complementary", { name: "Свойства" });
  const canvas = page.getByRole("region", { name: "Рабочий холст" });
  await expect(library.getByText("Нет коллекций")).toBeVisible();
  await expect(library.getByText("Нет композиций")).toBeVisible();
  await expect(library.getByText("Нет материалов")).toBeVisible();
  await expect(inspector.getByText("Ничего не выбрано")).toBeVisible();
  await expect(canvas.getByRole("status")).toHaveText("Нет открытой композиции");

  const slice = page.getByRole("button", { name: "Разделить", exact: true });
  await slice.focus();
  await slice.press("Space");
  await expect(slice).toHaveAttribute("aria-pressed", "true");
  await expect(canvas.getByRole("status")).toHaveText("Нет листа для нарезки");

  const initialWidth = (await canvas.boundingBox())!.width;
  await page.getByRole("button", { name: "Скрыть библиотеку" }).click();
  await expect(library).toBeHidden();
  await expect(inspector).toBeVisible();
  await page.getByRole("button", { name: "Скрыть свойства" }).click();
  await expect(inspector).toBeHidden();
  expect((await canvas.boundingBox())!.width).toBeGreaterThan(initialWidth);
  await page.getByRole("button", { name: "Показать библиотеку" }).click();
  await expect(library).toBeVisible();
  await expect(inspector).toBeHidden();
  await page.getByRole("button", { name: "Показать свойства" }).click();
  await expect(inspector).toBeVisible();

  await page.getByRole("button", { name: "Собрать", exact: true }).click();
  await expect(canvas.getByRole("status")).toHaveText("Нет открытой композиции");
  expect(await page.locator("body").evaluate((body) => body.scrollWidth)).toBe(960);
});

test("режим и панель сохраняются при смене темы и языка в настройках", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, "/", { lang: "ru", theme: "light" });

  await page.getByRole("button", { name: "Разделить", exact: true }).click();
  await page.getByRole("button", { name: "Скрыть свойства" }).click();
  await command(page, "Настройки");
  await expect(page.getByRole("region", { name: "Рабочий холст" })).toBeHidden();
  await page.getByRole("button", { name: "English" }).click();
  await page.getByRole("button", { name: "Dark" }).click();
  await page.getByRole("tab", { name: "Editor" }).click();

  await expect(page.getByRole("heading", { name: "Sheet editor" })).toBeVisible();
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(15, 20, 28)");
  await expect(page.getByRole("button", { name: "Slice" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("status")).toHaveText("No sheet to slice");
  await expect(page.getByRole("complementary", { name: "Library" })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Properties" })).toBeHidden();
  await page.getByRole("button", { name: "Show properties" }).click();
  await expect(page.getByText("Nothing selected")).toBeVisible();
});
