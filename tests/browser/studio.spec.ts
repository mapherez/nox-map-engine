import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("edit, undo and reopen a project locally", async ({ page }, info) => {
  test.setTimeout(60000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/studio.html");
  const save = page.locator("#save");
  await expect(save).toBeEnabled({ timeout: 20000 });
  await page.click("#add");
  await page.selectOption("#kind", "city");
  await page.fill("#name", "City of Glass");
  const map = page.locator("#map");
  const box = (await map.boundingBox())!;
  const position = { x: box.width * 0.5, y: box.height * 0.5 };
  if (info.project.name === "mobile-chromium") await map.tap({ position });
  else await map.click({ position });
  const handle = page.locator("#sketch .active");
  await expect(handle).toBeVisible();
  await page.click("#apply");
  const city = page.locator("#places").getByRole("button", { name: "City of Glass" });
  await expect(city).toBeVisible();
  await city.click();
  await page.click("#edit");
  const grip = (await handle.boundingBox())!;
  await page.mouse.move(grip.x + 7, grip.y + 7);
  await page.mouse.down();
  await page.mouse.move(grip.x + 40, grip.y + 7, { steps: 5 });
  await page.mouse.up();
  expect((await handle.boundingBox())!.x).toBeGreaterThan(grip.x + 20);
  await page.fill("#name", "Capital");
  await page.click("#apply");
  await page.click("#undo");
  await expect(city).toBeVisible();
  await page.click("#redo");
  await expect(city).toHaveCount(0);
  const download = page.waitForEvent("download");
  await save.click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.atlas\.json$/);
  const buffer = await readFile(await file.path());
  const world = JSON.parse(buffer.toString("utf8"));
  expect(world.features[1].properties.name).toBe("Capital");
  expect(world.features[1].geometry.coordinates[0]).toBeGreaterThan(1500000);
  await page.reload();
  await expect(save).toBeEnabled({ timeout: 20000 });
  const open = page.locator("#file");
  await open.setInputFiles({ name: "draft.atlas.json", buffer, mimeType: "application/json" });
  await expect(page.locator("#places")).toHaveText("Capital", { timeout: 12000 });
  await open.setInputFiles({
    name: "broken.json",
    buffer: Buffer.from("{}"),
    mimeType: "application/json",
  });
  await expect(page.locator("#message")).toContainText("Atlas project");
  await expect(page.locator("#places")).toHaveText("Capital");
  await page.click("#elevation");
  await expect(page.locator("#height-key")).toBeVisible();
  expect(errors).toEqual([]);
});

test("edit coastline handles, create a new project and export its full-resolution image", async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.goto("/studio.html");
  await expect(page.locator("#save")).toBeEnabled({ timeout: 20000 });
  await page.click("#new");
  await page.fill("#title", "Sea and sky");
  await page.click("#create");
  await expect(page.locator("#world-title")).toHaveText("Sea and sky", { timeout: 15000 });
  await page.click("#shapes summary");
  await page.click("[data-id=mainland]");
  const vertices = page.locator("#sketch .active,#sketch .handle");
  const count = await vertices.count();
  await page.locator("#sketch .insert").first().click();
  await expect(vertices).toHaveCount(count + 1);
  await page.click("#apply");
  await expect(page.locator("#save")).toBeEnabled({ timeout: 15000 });
  const download = page.waitForEvent("download");
  await page.click("#export");
  const png = await readFile(await (await download).path());
  expect(png.toString("ascii", 1, 4)).toBe("PNG");
  expect(png.readUInt32BE(16)).toBe(2400);
  expect(png.readUInt32BE(20)).toBe(1600);
});
