import { test, expect } from "@playwright/test";
test("static production viewer opens under a subdirectory and restores links", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/atlas/");
  await expect(page.locator("#map-title")).toHaveText("Emerald Coast");
  await page.getByRole("button", { name: "Observatory", exact: false }).click();
  await expect(page.locator("#details h2")).toHaveText("Observatory");
  const url = page.url();
  await page.reload();
  await expect(page.locator("#details h2")).toHaveText("Observatory");
  expect(page.url()).toBe(url);
  expect(errors).toEqual([]);
});
test("the published atlas opens the GIS map from a link and ignores local preview folders", async ({
  page,
}) => {
  const hash = encodeURIComponent(
    JSON.stringify({ version: 1, mapId: "quiet-coast", snapshotId: "base" }),
  );
  const background = page.waitForResponse("**/atlas/maps/quiet-coast/background.webp");
  await page.goto(`/atlas/?preview=unpublished#noxMap=${hash}`);
  await expect(page.locator("#map-title")).toHaveText("The Quiet Coast");
  expect((await background).ok()).toBe(true);
  await page.getByRole("button", { name: "Lantern Trail" }).click();
  await expect(page.locator(".nox-distance dd")).toHaveText("73.11 km");
});
test("the public build serves no editor or draft and accepts no writes", async ({
  page,
  request,
}) => {
  await page.goto("/atlas/?draft=unpublished");
  await expect(page.locator("#map-title")).toHaveText("Emerald Coast");
  await expect(
    page.locator('a[href*="studio"], #save, #add, #open, #export, #feature-form'),
  ).toHaveCount(0);
  const catalog = "/atlas/maps/catalog.json";
  const previous = await (await request.get(catalog)).text();
  for (const path of [
    "/studio/",
    "/atlas/studio.html",
    "/atlas/studio/",
    "/atlas/previews/unpublished/world.atlas.json",
    "/atlas/api/admin",
  ]) {
    expect((await request.get(path)).status(), path).toBe(404);
  }
  for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
    expect((await request.fetch(catalog, { method })).status()).toBe(405);
  }
  expect(await (await request.get(catalog)).text()).toBe(previous);
});
test("the public reader measures and restores a GIS location through history", async ({ page }) => {
  await page.goto("/atlas/");
  await page.selectOption("#map-select", "quiet-coast");
  await expect(page.locator("#map-title")).toHaveText("The Quiet Coast");
  await page.click("#measure");
  const map = page.locator("#map");
  await map.click({ position: { x: 350, y: 260 } });
  await expect(page.locator("#ruler-line circle")).toHaveCount(1);
  await map.click({ position: { x: 500, y: 260 } });
  await expect(page.locator("#distance")).toHaveText(/[0-9]+.*km/);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Lantern Trail" }).click();
  const url = page.url();
  await page.reload();
  await expect(page.locator("#details h2")).toHaveText("Lantern Trail");
  await page.click("#close-details");
  await page.goBack();
  await expect(page).toHaveURL(url);
  await expect(page.locator("#details h2")).toHaveText("Lantern Trail");
});
