import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import * as raster from "../../../editor/src/raster";
import { AppError } from "../../api";
import type { LibraryItem } from "../../api";
import { renderApp } from "../../test/render";

// Пиксели проверяются в Chromium и WebKitGTK. Здесь проверяется передача результата оболочке.
vi.mock("../../../editor/src/SheetCanvas", () => ({ SheetCanvas: () => null }));

afterEach(() => {
  vi.restoreAllMocks();
});

const item = {
  original: { id: "original", name: "marks.png", path: "originals/original.png", width: 300, height: 200 },
  url: "/library/originals/original",
  mediaType: "image/png",
  fingerprint: "test",
} satisfies LibraryItem;

test("передаёт выбор источнику и хранит библиотеку при переходе в настройки", async () => {
  const { source, emitImported, store } = await renderApp();
  const user = userEvent.setup();
  const library = screen.getByRole("complementary", { name: "Библиотека" });
  const button = within(library).getByRole("button", { name: "Добавить изображения" });

  await user.click(button);
  expect(source.pickImages).toHaveBeenCalledWith("Добавить изображения", "Изображения PNG, JPEG и WebP");
  expect(within(library).getByText("Нет материалов")).toBeVisible();

  source.pickImages.mockResolvedValueOnce({ accepted: [item], rejected: [], generation: 0 });
  await user.click(button);
  const card = await within(library).findByRole("button", { name: "marks.png" });
  const inspector = screen.getByRole("complementary", { name: "Свойства" });
  await user.click(card);
  expect(card).toHaveAttribute("aria-pressed", "true");
  expect(within(inspector).getByText("300 × 200")).toBeVisible();
  expect(store.getState().document.originals).toEqual([item.original]);

  await user.click(screen.getByRole("tab", { name: "Настройки" }));
  await user.click(screen.getByRole("tab", { name: "Редактор" }));
  expect(card).toBeVisible();
  expect(card).toHaveAttribute("aria-pressed", "true");

  act(() =>
    emitImported({
      generation: 0,
      accepted: [],
      rejected: [{ name: "defect.png", code: "library.image-invalid" }],
    }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent("«defect.png» повреждён");
  expect(store.getState().document.originals).toEqual([item.original]);
});

test("передаёт PNG оболочке и сохраняет историю при отказе записи", async () => {
  const { source, store } = await renderApp();
  const encoded = new Blob([], { type: "image/png" });
  vi.spyOn(raster, "encodeSheet").mockResolvedValue(encoded);
  act(() =>
    store.getState().applyDocument((document) => ({
      ...document,
      compositions: [
        { id: "sheet", name: "Лист", canvas: { width: 900, height: 1600, background: null }, frames: [] },
      ],
    })),
  );
  const before = store.getState().document;
  const save = await screen.findByRole("button", { name: "Экспорт PNG" });
  await waitFor(() => expect(save).toBeEnabled());
  source.savePNG.mockRejectedValueOnce(new AppError("export.write-failed"));
  await userEvent.click(save);

  expect(source.savePNG).toHaveBeenCalledWith(encoded, "Экспорт PNG", "Лист.png");
  expect(await screen.findByRole("alert")).toHaveTextContent("Не удалось записать PNG");
  expect(store.getState().document).toBe(before);
  expect(store.getState().canUndo).toBe(true);
  expect(store.getState().canRedo).toBe(false);
  await waitFor(() => expect(save).toBeEnabled());
});
