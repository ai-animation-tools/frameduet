import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { documentFormatVersion } from "./document.js";
import { Workspace } from "./Workspace.js";

test("принимает тестовый источник изображений без оболочки приложения", async () => {
  const original = {
    id: "marked",
    name: "marked.png",
    path: "originals/marked.png",
    width: 300,
    height: 200,
  };
  const pick = vi.fn();
  const read = vi.fn(() => ({ url: "blob:marked" }));
  render(
    <Workspace
      document={{
        formatVersion: documentFormatVersion,
        originals: [original],
        collections: [],
        compositions: [],
        fragments: [],
      }}
      language="en"
      theme={{
        bg: "#fff",
        paper: "#fff",
        line: "#666",
        text: "#000",
        muted: "#333",
        primary: "#236",
        onPrimary: "#fff",
      }}
      library={{ busy: false, imageSource: read, onPick: pick, onImageError: vi.fn() }}
    />,
  );
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Add images" }));
  expect(pick).toHaveBeenCalledOnce();
  const card = screen.getByRole("button", { name: "marked.png" });
  card.focus();
  await user.keyboard("{Enter}");
  const inspector = screen.getByRole("complementary", { name: "Properties" });
  expect(card).toHaveAttribute("aria-pressed", "true");
  expect(within(inspector).getByText("300 × 200")).toBeVisible();
  expect(inspector.querySelector("img")).toHaveAttribute("src", "blob:marked");
  expect(read).toHaveBeenCalledWith(original.id);
});
