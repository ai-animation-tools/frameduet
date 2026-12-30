import { readFile } from "node:fs/promises";
import { expect, test } from "./fixtures";

const variants = [
  {
    lang: "ru",
    canvas: "Полотно редактора",
    panel: "Панель оболочки",
    input: "Имя",
    theme: "Сменить тему редактора",
    export: "Экспорт PNG",
  },
  {
    lang: "en",
    canvas: "Editor canvas",
    panel: "Host panel",
    input: "Name",
    theme: "Switch editor theme",
    export: "Export PNG",
  },
];

test.use({ viewport: { width: 960, height: 600 } });

for (const labels of variants) {
  for (const theme of ["light", "dark"]) {
    test(`перемещение, вырез и экспорт редактора (${labels.lang}, ${theme})`, async ({ page }) => {
      await page.goto(`/editor/test/fixture.html?lang=${labels.lang}&theme=${theme}`);
      const canvas = page.locator("canvas");
      await expect(canvas).toHaveAccessibleName(labels.canvas);
      const input = page.getByRole("textbox", { name: labels.input });
      const panel = page.getByRole("region", { name: labels.panel });
      const pixel = (x: number, y: number) =>
        canvas.evaluate(
          (element: HTMLCanvasElement, { x, y }) => {
            const ctx = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true })!;
            ctx.drawImage(element, x, y, 1, 1, 0, 0, 1, 1);
            return Array.from(ctx.getImageData(0, 0, 1, 1).data);
          },
          { x, y },
        );

      await input.fill("abc");
      await input.press("ArrowRight");
      await input.press("Shift+ArrowRight");
      expect(await pixel(40, 30)).toEqual([226, 24, 24, 255]);
      expect(await pixel(127, 34)).toEqual([0, 0, 0, 0]);
      expect(await pixel(114, 34)).toEqual([226, 24, 24, 255]);

      const rect = (await canvas.boundingBox())!;
      await page.mouse.move(rect.x + 70, rect.y + 60);
      await page.mouse.down();
      await page.mouse.move(rect.x + 80, rect.y + 60);
      await page.mouse.up();
      await expect(canvas).toBeFocused();
      expect(await pixel(49, 30)).toEqual([0, 0, 0, 0]);
      expect(await pixel(50, 30)).toEqual([226, 24, 24, 255]);
      expect(await pixel(124, 34)).toEqual([226, 24, 24, 255]);
      await canvas.press("ArrowLeft");
      expect(await pixel(40, 30)).toEqual([226, 24, 24, 255]);
      await canvas.press("ArrowRight");
      await page.keyboard.down("Shift");
      await page.mouse.move(rect.x + 80, rect.y + 60);
      await page.mouse.down();
      await page.mouse.move(rect.x + 70, rect.y + 60);
      await page.mouse.up();
      await page.keyboard.up("Shift");
      expect(await pixel(124, 34)).toEqual([35, 220, 223, 255]);
      await canvas.press("Shift+ArrowLeft");
      expect(await pixel(124, 34)).toEqual([226, 24, 24, 255]);
      await canvas.press("Shift+ArrowRight");
      expect(await pixel(124, 34)).toEqual([35, 220, 223, 255]);

      const panelColor = await panel.evaluate((element) => getComputedStyle(element).backgroundColor);
      const canvasColor = await canvas.evaluate((element) => getComputedStyle(element).backgroundColor);
      await panel.getByRole("button", { name: labels.theme }).click();
      await expect(panel).toHaveCSS("background-color", panelColor);
      await expect(canvas).not.toHaveCSS("background-color", canvasColor);
      await expect(input).toHaveValue("abc");

      const downloading = page.waitForEvent("download");
      await page.getByRole("button", { name: labels.export }).click();
      const download = await downloading;
      const png = await readFile(await download.path());
      const result = await page.evaluate(async (data) => {
        const image = await createImageBitmap(
          new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))]),
        );
        const canvas = new OffscreenCanvas(image.width, image.height);
        const context = canvas.getContext("2d", { willReadFrequently: true })!;
        context.drawImage(image, 0, 0);
        const points = [
          [49, 30],
          [50, 30],
          [57, 57],
          [58, 84],
          [119, 45],
          [120, 45],
          [124, 34],
          [129, 109],
          [130, 109],
          [129, 110],
        ] as const;
        const pixels = points.map(([x, y]) => Array.from(context.getImageData(x, y, 1, 1).data));
        return { width: image.width, height: image.height, pixels };
      }, png.toString("base64"));
      expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
      expect(result).toEqual({
        width: 320,
        height: 220,
        pixels: [
          [0, 0, 0, 0],
          [226, 24, 24, 255],
          [0, 0, 0, 0],
          [223, 22, 143, 255],
          [226, 24, 24, 255],
          [22, 183, 76, 255],
          [35, 220, 223, 255],
          [22, 183, 76, 255],
          [0, 0, 0, 0],
          [0, 0, 0, 0],
        ],
      });
    });
  }
}
