import { expect, open, test } from "./fixtures";

test("испорченный файл: предупреждение и ошибка сохранения из словаря", async ({ page }) => {
  await open(page, "/settings", { lang: "ru", broken: "1" });
  await expect(page.getByText(/Файл настроек повреждён или записан более новой версией/)).toBeVisible();
  await page.getByRole("button", { name: "Тёмная" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "изменения не сохранятся" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Тёмная" })).toHaveAttribute("aria-pressed", "false");
});

test("сведения о сборке", async ({ page }) => {
  await open(page, "/settings", { lang: "en", format: "nsis" });
  await expect(page.getByText("Version v1.0.0")).toBeVisible();
  await expect(page.getByText("Package format: nsis")).toBeVisible();
});
