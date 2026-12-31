import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { renderApp, ruSettings } from "../../test/render";

describe("SettingsPage", () => {
  it("доступны язык, тема и подсказки", async () => {
    const { source } = await renderApp(undefined, "/settings");
    expect(screen.getByRole("group", { name: "Язык" })).toBeVisible();
    expect(screen.getByRole("group", { name: "Тема" })).toBeVisible();
    const hints = screen.getByRole("switch", { name: "Подсказки редактора" });
    expect(hints).toBeChecked();
    await userEvent.click(hints);
    expect(hints).not.toBeChecked();
    expect(source.saveSettings).toHaveBeenLastCalledWith({ ui: { ...ruSettings.ui, hideHints: true } });
  });

  it("испорченный файл настроек — предупреждение", async () => {
    await renderApp({ settings: ruSettings, broken: true }, "/settings");
    expect(screen.getByText(/Файл настроек повреждён или записан более новой версией/)).toBeInTheDocument();
  });

  it("версия, формат поставки и папка журнала", async () => {
    const { source } = await renderApp({ settings: ruSettings, info: { format: "" } }, "/settings");
    expect(screen.getByText(/Формат поставки: сборка из исходников/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Открыть папку журнала" }));
    expect(source.openLogFolder).toHaveBeenCalledOnce();
  });
});
