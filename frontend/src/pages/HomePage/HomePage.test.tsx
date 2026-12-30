import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import type { LibraryItem } from "../../api";
import { renderApp } from "../../test/render";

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

  source.pickImages.mockResolvedValueOnce({ accepted: [item], rejected: [] });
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
      accepted: [],
      rejected: [{ name: "defect.png", code: "library.image-invalid" }],
    }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent("«defect.png» повреждён");
  expect(store.getState().document.originals).toEqual([item.original]);
});
