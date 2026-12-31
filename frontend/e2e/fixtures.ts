// Общая подготовка сценариев: страница не ходит в сеть и не пишет в консоль
// ошибок и предупреждений (D-036). Нарушение роняет сценарий после его шагов.
import { expect, test as base, type Page } from "@playwright/test";

// Предупреждение рантайма Wails в обычном браузере: штатное для режима моков.
const allowedConsole = [/Browser Environment Detected/];

export const test = base.extend<{ consoleProblems: string[] }>({
  consoleProblems: [
    async ({ page, baseURL }, use) => {
      const problems: string[] = [];
      const origin = new URL(baseURL ?? "http://127.0.0.1").origin;
      await page.route("**/*", (route) => {
        const url = route.request().url();
        if (url.startsWith(origin) || url.startsWith("data:") || url.startsWith("blob:"))
          return route.continue();
        problems.push(`запрос в сеть: ${url}`);
        return route.abort();
      });
      page.on("console", (msg) => {
        if (msg.type() !== "error" && msg.type() !== "warning") return;
        const text = msg.text();
        if (allowedConsole.some((re) => re.test(text))) return;
        problems.push(`console.${msg.type()}: ${text}`);
      });
      page.on("pageerror", (err) => problems.push(`исключение: ${err.message}`));
      await use(problems);
      expect(problems, "консоль и сеть").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/** Открыть страницу route с начальным состоянием моков из параметров params. */
export async function open(page: Page, route: string, params: Record<string, string> = {}) {
  const query = new URLSearchParams({ delay: "50", ...params }).toString();
  await page.goto(`/?${query}#${route}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

/** Открывает раскрываемые свойства перед работой с полями. */
export async function reveal(page: Page, name: string) {
  const summary = page.getByText(name, { exact: true }).and(page.locator("summary"));
  if ((await summary.count()) && (await summary.evaluate((node) => !node.closest("details")?.open))) {
    await summary.click();
  }
}

export async function menuItem(page: Page, menu: string, name: string) {
  await page.getByRole("button", { name: menu, exact: true }).click();
  return page.getByRole("menuitem", { name, exact: true });
}

export async function materialMenu(page: Page, card?: string) {
  const target = card
    ? page.getByRole("button", { name: card, exact: true })
    : page.locator('button[aria-pressed="true"][aria-haspopup="menu"][aria-keyshortcuts]');
  await target.press("Shift+F10");
}

export async function command(page: Page, name: string) {
  const menus = {
    File: ["New project", "Open project", "Save", "Save as…"],
    Файл: ["Новый проект", "Открыть проект", "Сохранить", "Сохранить как…"],
    View: ["Settings"],
    Вид: ["Настройки"],
    "Export PNG": ["Export all regions", "Export selected regions", "Export fragment PNG"],
    "Экспорт PNG": ["Экспорт всех областей", "Экспорт выбранных областей", "Экспорт фрагмента в PNG"],
    "Действия с коллекциями": ["Новая коллекция", "Изменить коллекцию"],
    "Collection actions": ["New collection", "Edit collection"],
    "Действия с композициями": ["Новый лист", "Переименовать лист", "Коллекции листа"],
    "Composition actions": [
      "New sheet",
      "Rename sheet",
      "Sheet collections",
      "Earlier in list",
      "Later in list",
    ],
  };
  if (name === "New sheet" || name === "Новый лист") {
    const empty = page.getByRole("button", { name, exact: true });
    if (await empty.isVisible()) {
      await empty.click();
      return;
    }
  }
  if (
    [
      "Material collections",
      "Коллекции материала",
      "Move earlier",
      "Move later",
      "Remove from library",
    ].includes(name)
  ) {
    await materialMenu(page);
    await page.getByRole("menuitem", { name, exact: true }).click();
    return;
  }
  const menu = Object.entries(menus).find(([, items]) => items.includes(name))?.[0];
  if (!menu) throw new Error(`Укажите меню для команды «${name}»`);
  await (await menuItem(page, menu, name)).click();
  if (name === "Settings" || name === "Настройки") {
    await expect(page.getByRole("heading", { name, level: 1, exact: true })).toBeVisible();
  }
}
