import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { AppError } from "../api";
import { renderApp } from "../test/render";

test("отмена и отказ записи оставляют правки, а отмена команды возвращает сохранённый снимок", async () => {
  const { source, store } = await renderApp();
  const user = userEvent.setup();
  await user.keyboard("{Control>}s{/Control}");
  await waitFor(() =>
    expect(source.saveProject).toHaveBeenLastCalledWith(0, 0, expect.anything(), false, expect.any(String)),
  );

  const saved = store.getState().document;
  act(() => store.getState().applyDocument((doc) => ({ ...doc })));
  await screen.findByText("Изменения не сохранены. Черновик готов.");
  expect(source.writeProjectDraft).toHaveBeenLastCalledWith(0, 1, store.getState().document);

  await user.click(screen.getByRole("button", { name: "Файл" }));
  await user.click(screen.getByRole("menuitem", { name: "Открыть проект" }));
  const dialog = screen.getByRole("dialog", { name: "Сохранить изменения?" });
  source.saveProject.mockResolvedValueOnce({ path: "", recoveryFailed: false });
  await user.click(within(dialog).getByRole("button", { name: "Сохранить" }));
  expect(source.openProject).not.toHaveBeenCalled();
  expect(store.getState().projectDirty).toBe(true);

  source.saveProject.mockRejectedValueOnce(new AppError("project.save-failed"));
  await user.keyboard("{Control>}{Shift>}S{/Shift}{/Control}");
  expect(await screen.findByRole("alert")).toHaveTextContent("Не удалось записать проект");
  expect(source.saveProject).toHaveBeenLastCalledWith(
    0,
    1,
    store.getState().document,
    true,
    expect.any(String),
  );
  expect(store.getState().projectDirty).toBe(true);

  act(() => store.getState().undoDocument());
  expect(store.getState().document).toBe(saved);
  expect(store.getState().projectDirty).toBe(false);
  await waitFor(() => expect(source.writeProjectDraft).toHaveBeenLastCalledWith(0, 2, null));
});

test("из настроек редактор возвращается к листам только после успешного внешнего открытия", async () => {
  const { source, store, emitProjectOpenRequested } = await renderApp(undefined, "/settings");
  const user = userEvent.setup();
  const saved = store.getState().document;
  act(() => store.getState().applyDocument((doc) => ({ ...doc })));
  const request = async () => {
    source.hasRequestedOpen.mockResolvedValueOnce(true);
    act(emitProjectOpenRequested);
    return screen.findByRole("dialog", { name: "Сохранить изменения?" });
  };
  const dialog = await request();
  expect(dialog).toHaveTextContent("перед открытием выбранного файла");
  await user.keyboard("{Escape}");
  await waitFor(() => expect(dialog).not.toBeInTheDocument());
  expect(source.resolveRequestedOpen).toHaveBeenCalledWith(false);
  expect(screen.getByRole("heading", { name: "Настройки", level: 1 })).toBeVisible();
  expect(store.getState().projectDirty).toBe(true);

  source.resolveRequestedOpen.mockResolvedValueOnce({
    path: "/Лист Б.frameduet",
    generation: 1,
    document: saved,
    originals: [],
  });
  await user.click(within(await request()).getByRole("button", { name: "Не сохранять" }));
  expect(await screen.findByRole("heading", { name: "Редактор листов", level: 1 })).toBeVisible();
  expect(store.getState().projectPath).toBe("/Лист Б.frameduet");
  expect(source.openProject).not.toHaveBeenCalled();
});

test("закрытие из настроек ждёт решения и отбрасывает черновик только после подтверждения", async () => {
  const { source, store, emitProjectClosing } = await renderApp(undefined, "/settings");
  const user = userEvent.setup();
  act(() => store.getState().applyDocument((doc) => ({ ...doc })));

  act(emitProjectClosing);
  const dialog = await screen.findByRole("dialog", { name: "Сохранить изменения?" });
  await user.click(within(dialog).getByRole("button", { name: "Отменить" }));
  expect(source.closeProject).not.toHaveBeenCalled();
  expect(store.getState().projectDirty).toBe(true);

  act(emitProjectClosing);
  await user.click(within(dialog).getByRole("button", { name: "Не сохранять" }));
  expect(source.closeProject).toHaveBeenCalledWith(0, 1, false);
});
