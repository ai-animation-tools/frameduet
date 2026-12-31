import { command, expect, open, test } from "./fixtures";

test("фильтр, несколько связей, порядок и удаление коллекции", async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 600 });
  await open(page, "/", { lang: "en", theme: "dark" });

  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const tree = page.getByRole("region", { name: "Collections", exact: true });
  const branch = (name: string) => tree.getByRole("button", { name, exact: true });
  const materials = page.getByRole("region", { name: "Materials", exact: true });
  const compositions = page.getByRole("combobox", { name: "Compositions", exact: true });
  const parentField = page.getByRole("combobox", { name: "Parent collection" });

  async function createCollection(name: string) {
    await command(page, "New collection");
    await page.getByRole("textbox", { name: "Collection name" }).fill(name);
    await button("Create collection").click();
    await expect(branch(name)).toHaveAttribute("aria-pressed", "true");
  }

  await branch("Collections").click();
  await command(page, "New collection");
  await expect(page.getByRole("textbox", { name: "Collection name" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(branch("Collection actions")).toBeFocused();
  await branch("Collections").click();
  await createCollection("Parent");
  await button("Slice").click();
  await button("Undo project change").click();
  await expect(branch("Parent")).toHaveCount(0);
  await button("Redo project change").click();
  await expect(branch("Parent")).toHaveAttribute("aria-pressed", "true");
  await button("Assemble").click();

  await createCollection("First");
  await branch("Parent").click();
  await createCollection("Second");
  await branch("First").click();
  await command(page, "Edit collection");
  await parentField.selectOption({ label: "Parent / Second" });
  await button("Save collection").click();
  await branch("Parent").click();
  await command(page, "Edit collection");
  await expect(parentField.getByRole("option")).toHaveText(["Top level"]);
  await page.getByRole("textbox", { name: "Collection name" }).fill("Renamed parent");
  await button("Save collection").click();
  await branch("First").click();
  await command(page, "Edit collection");
  await parentField.selectOption({ label: "Renamed parent" });
  await button("Save collection").click();

  const png = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(300, 200);
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#385c8a";
    context.fillRect(0, 0, 300, 200);
    return Array.from(new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer()));
  });
  const chooser = page.waitForEvent("filechooser");
  await button("Add images").click();
  await (await chooser).setFiles({ name: "Photo.png", mimeType: "image/png", buffer: Buffer.from(png) });
  await branch("All library items").click();
  await button("Photo.png").click();

  async function setLinks(
    item: "Material collections" | "Sheet collections",
    changes: Record<string, boolean>,
  ) {
    await command(page, item);
    const dialog = page.getByRole("dialog", { name: item });
    for (const [label, selected] of Object.entries(changes)) {
      await dialog.getByRole("checkbox", { name: label, exact: true }).setChecked(selected);
    }
    await dialog.getByRole("button", { name: "Save links" }).click();
  }

  await setLinks("Material collections", { "Renamed parent": true, "Renamed parent / First": true });
  await branch("Renamed parent").click();
  await expect(button("Photo.png")).toBeVisible();

  await button("Slice").click();
  await button("Lay out grid").click();
  const region = page.getByRole("checkbox", { name: "Region 1", exact: true });
  await region.check();
  await button("Save selected to library").click();
  await page.getByRole("textbox", { name: "Fragment name 1" }).fill("Detail");
  await button("Add to library").click();
  await branch("Second").click();
  await expect(region).toBeChecked();
  await expect(button("Photo.png")).toHaveCount(0);
  await branch("All library items").click();
  await button("Detail").click();
  await setLinks("Material collections", { "Renamed parent / First": true, "Renamed parent / Second": true });
  await setLinks("Material collections", { "Renamed parent / First": true, "Renamed parent / Second": true });

  await button("Assemble").click();
  await button("Add to sheet").click();
  await setLinks("Sheet collections", { "Renamed parent / First": true, "Renamed parent / Second": true });
  await branch("First").click();
  await expect(compositions.locator("option")).toHaveText(["Sheet 1"]);
  await expect(materials.getByRole("listitem")).toHaveText(["Photo.png", "Detail"]);
  await command(page, "Move earlier");
  await expect(materials.getByRole("listitem")).toHaveText(["Detail", "Photo.png"]);
  await setLinks("Material collections", { "Renamed parent / First": false });
  await setLinks("Sheet collections", { "Renamed parent / First": false });
  await expect(button("Detail")).toHaveCount(0);
  await expect(page.getByText("No compositions")).toBeVisible();
  await expect(page.getByText("Sheet 1 (outside this collection)", { exact: true })).toBeVisible();
  await expect(materials.getByText("Detail (outside this collection)", { exact: true })).toBeVisible();
  await branch("Second").click();
  await expect(button("Detail")).toBeVisible();
  await expect(compositions.locator("option")).toHaveText(["Sheet 1"]);
  await command(page, "New sheet");
  await page.getByRole("textbox", { name: "Sheet name" }).fill("Other sheet");
  await button("Create sheet").click();
  await expect(compositions.locator("option:checked")).toHaveText("Other sheet (outside this collection)");
  await button("Detail").click();
  await button("Add to sheet").click();
  await expect(button("Crop")).toBeVisible();
  await compositions.selectOption({ label: "Sheet 1" });
  await expect(button("Export PNG")).toBeEnabled();
  await expect(materials.getByRole("listitem")).toHaveText(["Detail"]);

  await branch("Renamed parent").click();
  await command(page, "Edit collection");
  await button("Delete collection").click();
  const confirmation = page.getByRole("dialog", { name: "Delete collection" });
  await expect(confirmation).toContainText("Materials and sheets will stay in the library.");
  await expect(confirmation).toContainText("Subcollections will move up one level");
  await confirmation.getByRole("button", { name: "Delete collection" }).click();
  await expect(branch("Renamed parent")).toHaveCount(0);
  await expect(branch("All library items")).toHaveAttribute("aria-pressed", "true");
  await expect(compositions.locator("option")).toHaveText(["Sheet 1", "Other sheet"]);
  await expect(materials.getByRole("listitem")).toHaveText(["Photo.png", "Detail"]);
  await branch("All library items").press("Control+z");
  await expect(branch("Renamed parent")).toHaveAttribute("aria-pressed", "true");
  await expect(materials.getByRole("listitem")).toHaveText(["Photo.png"]);
  await branch("Renamed parent").press("Control+Shift+z");
  await expect(branch("Renamed parent")).toHaveCount(0);
  await expect(tree.getByRole("listitem")).toHaveText(["Second", "First"]);
  expect(await page.locator("body").evaluate((body) => body.scrollWidth)).toBe(960);
});
