import type { Download, Page } from "@playwright/test";
import { readPNG } from "./png";
import { command, reveal, expect, open, test } from "./fixtures";

const labels = {
  en: {
    host: "External host",
    name: "Name",
    hide: "Hide editor",
    show: "Show editor",
    settings: "Settings",
    editor: "Editor",
    canvas: "Editor canvas",
    add: "Add images",
    start: "Assemble a sheet",
    openProject: "Open project",
    help: "Help",
    quickStart: "Get started",
    autoLayout: "Auto layout",
    template: "Layout template",
    compositions: "Compositions",
    newSheet: "New sheet",
    sheetName: "Sheet name",
    create: "Create sheet",
    canvasSize: "Canvas size",
    width: "Width, px",
    height: "Height, px",
    size: "Apply size",
    place: "Add to sheet",
    frameWidth: "Frame width, px",
    frameHeight: "Frame height, px",
    geometry: "Apply frame geometry",
    crop: "Crop",
    zoom: "Photo zoom",
    applyCrop: "Apply crop",
    save: "Export PNG",
    slice: "Slice",
    region: "Region",
    offset: "Line offset from left or top, px",
    gap: "Gap centered on line, px",
    divide: "Split vertically",
    exportAll: "Export all regions",
  },
  ru: {
    host: "Внешняя оболочка",
    name: "Имя",
    hide: "Скрыть редактор",
    show: "Открыть редактор",
    settings: "Настройки",
    editor: "Редактор",
    canvas: "Полотно редактора",
    add: "Добавить изображения",
    start: "Собрать лист",
    openProject: "Открыть проект",
    help: "Справка",
    quickStart: "С чего начать",
    autoLayout: "Автораскладка",
    template: "Шаблон раскладки",
    compositions: "Композиции",
    newSheet: "Новый лист",
    sheetName: "Название листа",
    create: "Создать лист",
    canvasSize: "Размер полотна",
    width: "Ширина, px",
    height: "Высота, px",
    size: "Применить размер",
    place: "Добавить на лист",
    frameWidth: "Ширина рамки, px",
    frameHeight: "Высота рамки, px",
    geometry: "Применить геометрию",
    crop: "Кадрировать",
    zoom: "Масштаб фото",
    applyCrop: "Применить вырез",
    save: "Экспорт PNG",
    slice: "Разделить",
    region: "Область",
    offset: "Отступ линии слева или сверху, px",
    gap: "Зазор по центру линии, px",
    divide: "Разделить вертикально",
    exportAll: "Экспорт всех областей",
  },
};

const sourceName = "marks.png";
const clear = [0, 0, 0, 0];
const red = [210, 41, 58, 255];
const green = [36, 177, 108, 255];
const blue = [36, 91, 214, 255];
const white = [255, 255, 255, 255];

async function marksPNG(page: Page) {
  const png = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 120;
    canvas.height = 60;
    const context = canvas.getContext("2d")!;
    for (const [index, color] of ["#d2293a", "#24b16c", "#245bd6"].entries()) {
      context.fillStyle = color;
      context.fillRect(index * 40, 0, 40, 60);
    }
    context.fillStyle = "#ffffff";
    context.fillRect(54, 27, 12, 12);
    context.clearRect(93, 6, 8, 8);
    return canvas.toDataURL("image/png").split(",")[1]!;
  });
  return Buffer.from(png, "base64");
}

test.use({ viewport: { width: 960, height: 600 }, deviceScaleFactor: 2 });

const themes = [
  { theme: "light", appBackground: "rgb(245, 246, 248)", hostBackground: "rgb(255, 255, 255)" },
  { theme: "dark", appBackground: "rgb(15, 20, 28)", hostBackground: "rgb(18, 18, 18)" },
];

for (const language of ["ru", "en"] as const) {
  const t = labels[language];
  for (const { theme, appBackground, hostBackground } of themes) {
    test(`пакет редактора в оболочке (${language}, ${theme})`, async ({ page }, testInfo) => {
      const external = process.env.E2E_EXTERNAL_PORT !== undefined;
      const host = page.getByRole("region", { name: t.host });
      if (external) {
        await page.goto(`/editor/test/workspace.html?lang=${language}&theme=${theme}`);
        await expect(host).toBeVisible();
      } else {
        await open(page, "/", { lang: language, theme });
      }
      await expect(page.locator("html")).toHaveAttribute("lang", language);
      await expect(page.locator("body")).toHaveCSS(
        "background-color",
        external ? hostBackground : appBackground,
      );

      const button = (name: string) => page.getByRole("button", { name, exact: true });
      const number = (name: string) => page.getByRole("spinbutton", { name, exact: true });
      const geometryFields = ["X, px", "Y, px", t.frameWidth, t.frameHeight];
      const geometry = language === "ru" ? "Геометрия" : "Geometry";
      const assertRect = async (rect: number[]) => {
        await reveal(page, geometry);
        for (const [index, value] of rect.entries()) {
          await expect(number(geometryFields[index]!)).toHaveValue(String(value));
        }
      };
      const viewport = page.getByRole("group", { name: t.canvas });
      const point = async (x: number, y: number, width: number, height: number) => {
        const area = (await viewport.locator("div").first().boundingBox())!;
        return { x: area.x + (x * area.width) / width, y: area.y + (y * area.height) / height };
      };

      const buffer = await marksPNG(page);
      const help = page.getByRole("dialog", { name: t.help, exact: true });
      if (external) {
        await expect(button(t.openProject)).toHaveCount(0);
        await button(t.start).focus();
        await page.keyboard.press("F1");
        await expect(help.getByRole("heading", { name: t.quickStart, exact: true })).toBeVisible();
        await expect(help.getByRole("article")).not.toContainText(".frameduet");
        await page.screenshot({ path: testInfo.outputPath("Help.png") });
        await help.getByRole("button", { name: t.autoLayout, exact: true }).click();
        await expect(help.getByRole("article")).not.toContainText(t.template);
        await page.keyboard.press("Escape");
        await expect(button(t.start)).toBeFocused();
      }
      const choose = page.waitForEvent("filechooser");
      await button(external ? t.start : t.add).click();
      await (await choose).setFiles({ name: sourceName, mimeType: "image/png", buffer });
      await expect(button(sourceName)).toBeVisible();
      const createSheet = async (rect: number[]) => {
        await command(page, t.newSheet);
        await page.getByRole("textbox", { name: t.sheetName }).fill("Workspace");
        await button(t.create).click();
        await number(t.width).fill("300");
        await number(t.height).fill("200");
        await button(t.size).click();
        await expect(page.getByLabel(t.canvasSize, { exact: true })).toHaveText("300 × 200");
        await button(sourceName).click();
        await button(t.place).click();
        await reveal(page, geometry);
        for (const [index, value] of rect.entries()) {
          await number(geometryFields[index]!).fill(String(value));
        }
        await button(t.geometry).click();
      };
      await createSheet([40, 30, 120, 60]);
      await assertRect([40, 30, 120, 60]);

      const from = await point(100, 60, 300, 200);
      const to = await point(150, 100, 300, 200);
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps: 8 });
      await page.mouse.up();
      await expect(viewport).toBeFocused();
      await assertRect([90, 70, 120, 60]);
      await viewport.press("Control+z");
      await assertRect([40, 30, 120, 60]);
      await viewport.press("Control+Shift+z");
      await assertRect([90, 70, 120, 60]);

      const save = button(t.save);
      const sheetPoints: [number, number][] = [
        [89, 80],
        [90, 80],
        [115, 98],
        [149, 100],
        [183, 98],
        [209, 98],
        [210, 98],
      ];
      const saveSheet = async () => {
        await expect(save).toBeEnabled();
        const pending = page.waitForEvent("download");
        await save.click();
        return pending;
      };
      expect(await readPNG(page, await saveSheet(), sheetPoints)).toEqual({
        width: 300,
        height: 200,
        pixels: [clear, red, red, white, blue, blue, clear],
      });
      await button(t.crop).click();
      await page.getByRole("slider", { name: t.zoom }).fill("200");
      await button(t.applyCrop).click();

      if (external) {
        const input = host.getByRole("textbox", { name: t.name });
        await input.pressSequentially("marks");
        await input.press("Control+z");
        await expect(input).toHaveValue("");
        await host.getByRole("button", { name: t.hide }).click();
        await expect(viewport).toBeHidden();
        await page.keyboard.press("F1");
        await expect(help).toBeHidden();
        await page.keyboard.press("Control+z");
        await host.getByRole("button", { name: t.show }).click();
      } else {
        await command(page, t.settings);
        await expect(viewport).toBeHidden();
        await page.keyboard.press("Control+z");
        await page.getByRole("tab", { name: t.editor }).click();
      }
      await assertRect([90, 70, 120, 60]);

      const compositions = page.getByRole("combobox", { name: t.compositions, exact: true });
      const firstId = await compositions.inputValue();
      await createSheet([10, 10, 120, 60]);
      const secondId = await compositions.inputValue();
      expect(firstId).toBeTruthy();
      expect(secondId).toBeTruthy();
      expect(secondId).not.toBe(firstId);
      await expect(compositions.locator("option")).toHaveText(["Workspace", "Workspace"]);

      const savedContext = host.locator("output[data-sheet-export]");
      const expectedDocument = {
        formatVersion: 1,
        originals: [{ name: sourceName, width: 120, height: 60 }],
        compositions: [
          {
            id: firstId,
            name: "Workspace",
            frames: [
              {
                rect: { x: 90, y: 70, width: 120, height: 60 },
                content: { crop: { x: 30, y: 15, width: 60, height: 30 } },
              },
            ],
          },
          {
            id: secondId,
            name: "Workspace",
            frames: [{ rect: { x: 10, y: 10, width: 120, height: 60 }, content: { crop: null } }],
          },
        ],
      };
      const assertContext = async (compositionId: string) => {
        if (!external) return;
        await expect
          .poll(async () => JSON.parse((await savedContext.getAttribute("data-sheet-export")) ?? "null"))
          .toMatchObject({ compositionId, document: expectedDocument });
      };

      await compositions.selectOption({ value: firstId });
      const sheet = await saveSheet();
      await assertContext(firstId);
      expect(await readPNG(page, sheet, sheetPoints)).toEqual({
        width: 300,
        height: 200,
        pixels: [clear, red, green, white, green, blue, clear],
      });
      await sheet.saveAs(testInfo.outputPath("Workspace.png"));

      await compositions.selectOption({ value: secondId });
      const secondSheet = await saveSheet();
      await assertContext(secondId);
      expect(
        await readPNG(page, secondSheet, [
          [9, 20],
          [10, 20],
          [55, 20],
          [95, 20],
          [130, 20],
          [149, 100],
        ]),
      ).toEqual({ width: 300, height: 200, pixels: [clear, red, green, blue, clear, clear] });
      await secondSheet.saveAs(testInfo.outputPath("Workspace-2.png"));

      await button(sourceName).click();
      await button(t.slice).click();
      await reveal(page, language === "ru" ? "Деление" : "Division");
      await number(t.offset).fill("50");
      await number(t.gap).fill("4");
      await button(t.divide).click();
      await expect(page.getByRole("checkbox", { name: `${t.region} 2`, exact: true })).toBeVisible();
      for (const [centerX, rect] of [
        [24, [0, 0, 48, 60]],
        [86, [52, 0, 68, 60]],
      ] as const) {
        const center = await point(centerX, 30, 120, 60);
        await page.mouse.click(center.x, center.y);
        await assertRect([...rect]);
      }
      const downloads: Download[] = [];
      page.on("download", (download) => downloads.push(download));
      await command(page, t.exportAll);
      await expect
        .poll(() => downloads.map((download) => download.suggestedFilename()).sort())
        .toEqual(["marks-01.png", "marks-02.png"]);
      const left = downloads.find((download) => download.suggestedFilename() === "marks-01.png")!;
      const right = downloads.find((download) => download.suggestedFilename() === "marks-02.png")!;
      expect(
        await readPNG(page, left, [
          [0, 0],
          [39, 30],
          [40, 30],
          [47, 59],
        ]),
      ).toEqual({
        width: 48,
        height: 60,
        pixels: [red, red, green, green],
      });
      expect(
        await readPNG(page, right, [
          [0, 0],
          [4, 30],
          [27, 30],
          [28, 30],
          [45, 10],
          [67, 59],
        ]),
      ).toEqual({
        width: 68,
        height: 60,
        pixels: [green, white, green, blue, clear, blue],
      });
      await left.saveAs(testInfo.outputPath("marks-01.png"));
      await right.saveAs(testInfo.outputPath("marks-02.png"));
    });
  }
}
