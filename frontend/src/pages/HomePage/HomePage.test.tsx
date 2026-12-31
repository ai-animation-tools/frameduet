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

  await user.click(screen.getByRole("button", { name: "Вид" }));
  await user.click(screen.getByRole("menuitem", { name: "Настройки" }));
  await user.click(await screen.findByRole("tab", { name: "Редактор" }));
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

test("передаёт в библиотеку шаблонов только имя и геометрию", async () => {
  const { source, store } = await renderApp();
  const rect = { x: 10, y: 20, width: 100, height: 110 };
  act(() =>
    store.getState().applyDocument((document) => ({
      ...document,
      originals: [item.original],
      compositions: [
        {
          id: "sheet",
          name: "Исходный лист",
          canvas: { width: 400, height: 250, background: "#103f57" },
          frames: [
            {
              id: "with-photo",
              rect,
              content: { source: { kind: "original", id: item.original.id }, fit: "cover", crop: null },
            },
          ],
        },
      ],
    })),
  );
  const before = store.getState().document;
  // В jsdom нет методов модального окна. Нативный фокус и закрытие проверяет Chromium.
  const modal = document.querySelector<HTMLDialogElement>('dialog[aria-label="Сохранить как шаблон"]')!;
  modal.showModal = () => modal.setAttribute("open", "");
  modal.close = () => {
    modal.removeAttribute("open");
    modal.dispatchEvent(new Event("close"));
  };
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Сохранить как шаблон" }));
  const dialog = within(screen.getByRole("dialog", { name: "Сохранить как шаблон" }));
  await user.type(dialog.getByRole("textbox", { name: "Имя шаблона" }), "Общая раскладка");
  await user.click(dialog.getByRole("button", { name: "Сохранить" }));
  expect(source.addLayout).toHaveBeenCalledOnce();
  expect(source.addLayout).toHaveBeenCalledWith("Общая раскладка", {
    canvas: { width: 400, height: 250 },
    rectangles: [rect],
  });
  expect(screen.getByRole("combobox", { name: "Шаблон раскладки" })).toHaveDisplayValue("Общая раскладка");
  expect(store.getState().document).toBe(before);
});
