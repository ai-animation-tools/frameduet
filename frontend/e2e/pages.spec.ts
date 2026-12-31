import { command, reveal, expect, open, test } from "./fixtures";

const themes = [
  { theme: "light", bg: "rgb(245, 246, 248)" },
  { theme: "dark", bg: "rgb(15, 20, 28)" },
];
const langs = [
  {
    lang: "ru",
    editor: "Редактор",
    settings: "Настройки",
    title: "Редактор листов",
    template: "Шаблон раскладки",
  },
  { lang: "en", editor: "Editor", settings: "Settings", title: "Sheet editor", template: "Layout template" },
];

for (const { theme, bg } of themes) {
  for (const l of langs) {
    test(`страницы: тема ${theme}, язык ${l.lang}`, async ({ page }) => {
      await open(page, "/", { theme, lang: l.lang });
      await expect(page.locator("html")).toHaveAttribute("lang", l.lang);
      await expect(page.locator("body")).toHaveCSS("background-color", bg);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(l.title);
      await reveal(page, l.template);
      await expect(page.getByRole("combobox", { name: l.template })).toHaveCSS("color-scheme", theme);

      await command(page, l.settings);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(l.settings);
      await expect(page).toHaveURL(/#\/settings$/);

      await page.getByRole("tab", { name: l.editor }).click();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(l.title);
    });
  }
}

test("смена языка и темы применяется сразу", async ({ page }) => {
  await open(page, "/settings", { lang: "ru", theme: "light" });
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.getByRole("button", { name: "Dark" }).click();
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(15, 20, 28)");
  await expect(page.getByRole("button", { name: "Dark" })).toHaveAttribute("aria-pressed", "true");
});

test("неизвестный адрес ведёт на главную", async ({ page }) => {
  await page.goto("/?lang=ru#/nope");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Редактор листов");
});
