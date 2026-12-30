import { expect, open, test } from "./fixtures";

const languages = {
  ru: {
    title: "Листы экспедиции",
    demo: "Демо · без записи",
    tab: "Макет",
    settings: "Настройки",
    light: "Светлая",
    dark: "Тёмная",
    library: "Библиотека",
    hideLibrary: "Скрыть библиотеку",
    showLibrary: "Показать библиотеку",
    inspector: "Свойства",
    hideInspector: "Скрыть свойства",
    showInspector: "Показать свойства",
    landscapes: "Пейзажи",
    expedition: "Экспедиция",
    route: "Путь к вершине",
    observatory: "Обсерватория",
    emptyFrame: "Рамка 2, пустая",
    frame: "Рамка 2",
    station: "Станция",
    material: "Материал: Станция",
    place: "Поместить в рамку",
    source: "Исходный лист",
    openSheet: "Открыть для нарезки",
    assemble: "Собрать",
    slice: "Разделить",
    vertical: "Разделить вертикально",
    horizontal: "Разделить горизонтально",
    second: "Область 2",
    preview: "Предпросмотр PNG",
    noFiles: "Имитация экспорта. Файлы PNG не создаются и не записываются.",
    firstSize: "Фрагмент 1 · 580 × 710 пикс.",
    secondSize: "Фрагмент 2 · 580 × 355 пикс.",
  },
  en: {
    title: "Expedition sheets",
    demo: "Demo · no files written",
    tab: "Mockup",
    settings: "Settings",
    light: "Light",
    dark: "Dark",
    library: "Library",
    hideLibrary: "Hide library",
    showLibrary: "Show library",
    inspector: "Properties",
    hideInspector: "Hide properties",
    showInspector: "Show properties",
    landscapes: "Landscapes",
    expedition: "Expedition",
    route: "Summit route",
    observatory: "Observatory",
    emptyFrame: "Frame 2, empty",
    frame: "Frame 2",
    station: "Station",
    material: "Material: Station",
    place: "Place in frame",
    source: "Source sheet",
    openSheet: "Open for slicing",
    assemble: "Assemble",
    slice: "Slice",
    vertical: "Split vertically",
    horizontal: "Split horizontally",
    second: "Area 2",
    preview: "PNG preview",
    noFiles: "This simulates export. No PNG files are created or written.",
    firstSize: "Fragment 1 · 580 × 710 px",
    secondSize: "Fragment 2 · 580 × 355 px",
  },
};
const background = { light: "rgb(245, 246, 248)", dark: "rgb(15, 20, 28)" };

test("без флага макет недоступен даже по прямому адресу", async ({ page }) => {
  await open(page, "/workspace");
  await expect(page).toHaveURL(/#\/$/);
  await expect(page.getByRole("tab", { name: languages.ru.tab })).toHaveCount(0);
  await expect(page.locator("canvas")).toHaveCount(0);
});

for (const viewport of [
  { width: 960, height: 600 },
  { width: 1440, height: 900 },
]) {
  for (const [lang, labels] of Object.entries(languages)) {
    for (const theme of ["light", "dark"] as const) {
      test(`макет: оба маршрута, панели и настройки (${viewport.width}, ${lang}, ${theme})`, async ({
        page,
        context,
      }) => {
        await page.setViewportSize(viewport);
        const downloads: string[] = [];
        page.on("download", (download) => downloads.push(download.suggestedFilename()));
        const button = (name: string) => page.getByRole("button", { name, exact: true });
        const tab = (name: string) => page.getByRole("tab", { name, exact: true });
        const pixels = () => canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL());
        const canvas = page.locator("canvas");
        const library = page.getByRole("complementary", { name: labels.library });
        const inspector = page.getByRole("complementary", { name: labels.inspector });

        await open(page, "/workspace", { demo: "workspace", lang, theme });
        await expect(page.getByRole("heading", { name: labels.title })).toBeVisible();
        await expect(page.getByText(labels.demo)).toBeVisible();
        await expect(page.locator("html")).toHaveAttribute("lang", lang);
        await expect(page.locator("body")).toHaveCSS("background-color", background[theme]);
        const sessionBefore = await page.evaluate(() => JSON.stringify(sessionStorage));
        expect(
          await page.evaluate(() => ({
            width: document.documentElement.scrollWidth,
            height: document.documentElement.scrollHeight,
          })),
        ).toEqual(viewport);

        const initialWidth = (await canvas.boundingBox())!.width;
        await tab(labels.tab).focus();
        await page.keyboard.press("Tab");
        await expect(button(labels.hideLibrary)).toBeFocused();
        await page.keyboard.press("Enter");
        await expect(library).toBeHidden();
        await expect(inspector).toBeVisible();
        await button(labels.hideInspector).click();
        await expect(inspector).toBeHidden();
        expect((await canvas.boundingBox())!.width).toBeGreaterThan(initialWidth);
        await button(labels.showLibrary).click();
        await expect(library).toBeVisible();
        await expect(inspector).toBeHidden();
        await button(labels.showInspector).click();
        await expect(inspector).toBeVisible();
        expect((await canvas.boundingBox())!.width).toBeCloseTo(initialWidth);

        await library.getByRole("button", { name: labels.landscapes }).click();
        await expect(library.getByRole("button", { name: labels.station })).toHaveCount(0);
        await library.getByRole("button", { name: labels.expedition }).click();
        await library.getByRole("button", { name: labels.observatory }).click();
        await library.getByRole("button", { name: labels.route }).click();
        await button(labels.emptyFrame).click();
        const beforeFill = await pixels();
        await library.getByRole("button", { name: labels.station }).click();
        await button(labels.place).click();
        await expect(inspector.getByText(labels.material)).toBeVisible();
        const filled = await pixels();
        expect(filled === beforeFill).toBe(false);

        await library.getByRole("button", { name: labels.source }).click();
        await button(labels.openSheet).click();
        await expect(button(labels.slice)).toHaveAttribute("aria-pressed", "true");
        const source = await pixels();
        await button(labels.vertical).click();
        await button(labels.second).click();
        await button(labels.horizontal).click();
        await button(labels.preview).click();
        const result = page.getByRole("dialog", { name: labels.preview });
        await expect(result.getByText(labels.noFiles)).toBeVisible();
        await expect(result.getByText(labels.firstSize)).toBeVisible();
        await expect(result.getByText(labels.secondSize)).toBeVisible();
        const fragments = await result
          .getByRole("img")
          .evaluateAll((images) => images.map((image) => (image as HTMLImageElement).src));
        expect(new Set(fragments).size).toBe(3);
        await page.keyboard.press("Escape");
        await expect(result).toBeHidden();
        await expect(button(labels.preview)).toBeFocused();
        expect((await pixels()) === source).toBe(true);

        await button(labels.assemble).click();
        await expect(button(labels.frame)).toHaveAttribute("aria-pressed", "true");
        await expect(inspector.getByText(labels.material)).toBeVisible();
        expect((await pixels()) === filled).toBe(true);

        await tab(labels.settings).click();
        await expect(page.getByRole("heading", { name: labels.settings })).toBeVisible();
        const nextTheme = theme === "light" ? "dark" : "light";
        await button(labels[nextTheme]).click();
        await tab(labels.tab).click();
        await expect(page.locator("body")).toHaveCSS("background-color", background[nextTheme]);
        await expect(button(labels.frame)).toHaveAttribute("aria-pressed", "true");
        await expect(inspector.getByText(labels.material)).toBeVisible();
        await button(labels.slice).click();
        await expect(button(labels.second)).toHaveAttribute("aria-pressed", "true");
        expect((await pixels()) === source).toBe(true);

        expect(downloads).toEqual([]);
        expect(await context.storageState({ indexedDB: true })).toEqual({ cookies: [], origins: [] });
        expect(await page.evaluate(() => JSON.stringify(sessionStorage))).toBe(sessionBefore);
      });
    }
  }
}
