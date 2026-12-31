import { command, expect, menuItem, open, reveal, test } from "./fixtures";
import { readPNG, stripeSheet } from "./png";

const labels = {
  ru: {
    start: "С чего начать",
    startAssembly: "Собрать лист",
    startSlice: "Разделить изображение",
    openProject: "Открыть проект",
    fileManager: "дважды щёлкните по файлу в файловом менеджере",
    newProject: "Новый проект",
    discard: "Не сохранять",
    newSheet: "Новый лист",
    sheetName: "Название листа",
    create: "Создать лист",
    help: "Справка",
    assembly: "Сборка листа",
    sliceHelp: "Разделение изображения",
    settingsHelp: "Настройки редактора",
    settings: "Настройки",
    editor: "Редактор",
    hints: "Подсказки редактора",
    keys: "Клавиши редактора",
    importHint: "Чтобы собрать несколько фото на одном листе, нажмите «Автораскладка» в свойствах.",
    layout: "Автораскладка",
    arrange: "Разместить материалы",
    split: "Разделить",
    assemble: "Собрать",
    grid: "Разметка сеткой",
    mark: "Разметить сеткой",
    margin: "Поля, px",
    gap: "Промежуток, px",
    columns: "Столбцы",
    rows: "Строки",
    png: "Экспорт PNG",
    exportRegions: "Экспорт всех областей",
    region: "Область",
    keep: "Сохранить выбранные в библиотеку",
    confirm: "Добавить в библиотеку",
    noComposition: "Нет открытой композиции",
    modified: "Черновик готов",
  },
  en: {
    start: "Get started",
    startAssembly: "Assemble a sheet",
    startSlice: "Split an image",
    openProject: "Open project",
    fileManager: "double-click the file in your file manager",
    newProject: "New project",
    discard: "Don’t save",
    newSheet: "New sheet",
    sheetName: "Sheet name",
    create: "Create sheet",
    help: "Help",
    assembly: "Assembling a sheet",
    sliceHelp: "Splitting an image",
    settingsHelp: "Editor settings",
    settings: "Settings",
    editor: "Editor",
    hints: "Editor tips",
    keys: "Editor shortcuts",
    importHint: "To put several photos on one sheet, click Auto layout in Properties.",
    layout: "Auto layout",
    arrange: "Arrange materials",
    split: "Slice",
    assemble: "Assemble",
    grid: "Grid layout",
    mark: "Lay out grid",
    margin: "Margins, px",
    gap: "Spacing, px",
    columns: "Columns",
    rows: "Rows",
    png: "Export PNG",
    exportRegions: "Export all regions",
    region: "Region",
    keep: "Save selected to library",
    confirm: "Add to library",
    noComposition: "No composition open",
    modified: "Recovery draft ready",
  },
};

test.use({ viewport: { width: 960, height: 600 } });

for (const lang of ["ru", "en"] as const) {
  const t = labels[lang];
  for (const theme of ["light", "dark"] as const) {
    test(`быстрый старт и справка ведут до PNG (${lang}, ${theme})`, async ({ page }, testInfo) => {
      await open(page, "/", { lang, theme });
      const button = (name: string) => page.getByRole("button", { name, exact: true });
      const heading = (name: string) => page.getByRole("heading", { name, exact: true });
      const dialog = (name: string) => page.getByRole("dialog", { name, exact: true });
      const help = dialog(t.help);
      const closeHelp = async () => {
        await page.keyboard.press("Escape");
        await expect(help).toBeHidden();
      };
      const image = {
        name: "stripes.png",
        mimeType: "image/png",
        buffer: Buffer.from(await stripeSheet(page)),
      };
      const pick = async (label: string, files: (typeof image)[]) => {
        const chooser = page.waitForEvent("filechooser");
        await button(label).click();
        await (await chooser).setFiles(files);
      };
      for (const entry of [t.startAssembly, t.startSlice, t.openProject])
        await expect(button(entry)).toBeInViewport();
      await page.screenshot({ path: testInfo.outputPath("start.png") });
      await button(t.startAssembly).focus();
      await page.keyboard.press("F1");
      await expect(help.getByRole("heading", { name: t.start, exact: true })).toBeVisible();
      await expect(help.getByRole("article")).toContainText(t.fileManager);
      await help.getByRole("button", { name: t.keys, exact: true }).click();
      await closeHelp();
      await expect(button(t.startAssembly)).toBeFocused();
      await page.keyboard.press("F1");
      await expect(help.getByRole("button", { name: t.start, exact: true })).toBeInViewport({ ratio: 1 });
      await closeHelp();

      await pick(t.startAssembly, []);
      await expect(button(t.startAssembly)).toBeEnabled();
      await expect(page.getByText(t.noComposition)).toBeVisible();
      await pick(t.startAssembly, [image, { ...image, name: "second.png" }]);
      await expect(page.getByText(t.importHint)).toBeVisible();
      await button(t.layout).click();
      await page.keyboard.press("F1");
      await expect(help).toBeHidden();
      for (const name of ["stripes.png", "second.png"])
        await dialog(t.layout).getByRole("checkbox", { name, exact: true }).check();
      await dialog(t.layout).getByRole("button", { name: t.arrange, exact: true }).click();
      await expect(button(t.png)).toBeEnabled();
      await (await menuItem(page, t.help, t.help)).click();
      await expect(help.getByRole("heading", { name: t.assembly })).toBeVisible();
      await expect(help.locator("figure figcaption")).toBeVisible();
      await page.keyboard.press("Control+s");
      await page.keyboard.press("Control+Shift+s");
      await expect(help).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath("assemble.png") });
      await closeHelp();
      await expect(button(t.help)).toBeFocused();
      const assembled = page.waitForEvent("download");
      await button(t.png).click();
      expect(await readPNG(page, await assembled, [])).toMatchObject({ width: 1600, height: 900 });

      await command(page, t.settings);
      const hints = page.getByRole("switch", { name: t.hints });
      await hints.focus();
      await page.keyboard.press("F1");
      await expect(help.getByRole("heading", { name: t.settingsHelp })).toBeVisible();
      await closeHelp();
      await expect(hints).toBeFocused();
      await hints.uncheck();
      await page.getByRole("tab", { name: t.editor }).click();
      await expect(button(t.png)).toBeEnabled();
      await expect(page.getByText(t.modified)).toBeVisible();
      await button(t.png).press("Control+z");
      await expect(page.getByText(t.noComposition)).toBeVisible();
      await expect(page.getByText(t.importHint)).toBeHidden();
      await button(t.assemble).press("Control+Shift+z");
      await expect(button(t.png)).toBeEnabled();

      await command(page, t.newProject);
      await page.keyboard.press("F1");
      await expect(help).toBeHidden();
      await button(t.discard).click();
      await expect(heading(t.start)).toBeVisible();
      await pick(t.startSlice, [image]);
      await expect(button(t.split)).toHaveAttribute("aria-pressed", "true");
      await button(t.split).focus();
      await page.keyboard.press("F1");
      await expect(help.getByRole("heading", { name: t.sliceHelp })).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath("slice.png") });
      await closeHelp();
      await expect(button(t.split)).toBeFocused();
      await reveal(page, t.grid);
      for (const [label, value] of [
        [t.columns, "3"],
        [t.rows, "2"],
        [t.margin, "4"],
        [t.gap, "10"],
      ]) {
        await page.getByRole("spinbutton", { name: label, exact: true }).fill(value!);
      }
      await button(t.mark).click();
      const cut = page.waitForEvent("download");
      await command(page, t.exportRegions);
      expect(await readPNG(page, await cut, [[2, 2]])).toMatchObject({
        width: 100,
        height: 100,
        pixels: [[219, 38, 55, 255]],
      });
      await page.getByRole("checkbox", { name: `${t.region} 1`, exact: true }).check();
      await page.getByRole("checkbox", { name: `${t.region} 2`, exact: true }).check();
      await button(t.keep).click();
      const fragments = page.getByRole("dialog");
      const names = ["Sample A", "Sample B"];
      for (const [index, name] of names.entries()) await fragments.getByRole("textbox").nth(index).fill(name);
      await fragments.getByRole("button", { name: t.confirm }).click();
      await button(t.assemble).click();
      await button(t.layout).click();
      for (const name of names) await dialog(t.layout).getByRole("checkbox", { name, exact: true }).check();
      await dialog(t.layout).getByRole("button", { name: t.arrange, exact: true }).click();
      await expect(button(t.png)).toBeEnabled();
    });
  }
}

test("пустой лист, отмена открытия и повторный вход через карточку проекта", async ({ page }) => {
  const t = labels.en;
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await open(page, "/", { lang: "en", theme: "light" });
  await button(t.openProject).click();
  await expect(button(t.startAssembly)).toBeVisible();
  await button(t.newSheet).click();
  await page.getByRole("textbox", { name: t.sheetName }).fill("Blank sheet");
  await button(t.create).click();
  await expect(page.getByRole("combobox", { name: "Compositions" })).toHaveValue(/.+/);
  await command(page, "Save");
  await expect(page.getByText("project-1", { exact: true })).toBeVisible();
  await command(page, t.newProject);
  await expect(button(t.openProject)).toBeVisible();
  await button(t.openProject).click();
  await expect(page.getByRole("combobox", { name: "Compositions" }).locator("option:checked")).toHaveText(
    "Blank sheet",
  );
});
