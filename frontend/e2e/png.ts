import { readFile } from "node:fs/promises";
import { expect, type Download, type Page } from "@playwright/test";

export const stripColors = ["#db2637", "#1789d4", "#d8bf24", "#6ac232", "#c577dd", "#157a72"];

/** Шесть областей 100×100 с метками, прозрачным окном и контрастными промежутками. */
export async function stripeSheet(page: Page) {
  return page.evaluate(async (colors) => {
    const canvas = new OffscreenCanvas(328, 218);
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#f42a9b";
    context.fillRect(0, 0, 328, 218);
    colors.forEach((color, i) => {
      const x = 4 + 110 * (i % 3);
      const y = 4 + 110 * Math.floor(i / 3);
      context.fillStyle = color;
      context.fillRect(x, y, 100, 100);
      context.fillStyle = "#112233";
      context.fillRect(x + 8, y + 12, 15, 15);
      context.fillStyle = "#665544";
      context.fillRect(x + 74, y + 78, 7, 14);
    });
    context.clearRect(132, 35, 11, 24);
    return Array.from(new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer()));
  }, stripColors);
}

/** Проверяет формат экспортированного файла и читает контрольные пиксели в его исходном размере. */
export async function readPNG(page: Page, file: Download | Buffer, points: number[][]) {
  const png = Buffer.isBuffer(file) ? file : await readFile(await file.path());
  expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  return page.evaluate(
    async ({ base64, points }) => {
      const image = await createImageBitmap(
        new Blob([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))]),
      );
      const canvas = new OffscreenCanvas(image.width, image.height);
      const context = canvas.getContext("2d", { willReadFrequently: true })!;
      context.drawImage(image, 0, 0);
      image.close();
      const pixels = points.map(([x, y]) => Array.from(context.getImageData(x!, y!, 1, 1).data));
      return { width: canvas.width, height: canvas.height, pixels };
    },
    { base64: png.toString("base64"), points },
  );
}
