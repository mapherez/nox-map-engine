import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { rm } from "node:fs/promises";
import { importGis } from "../../packages/cli/src/index.js";

test("open a freshly imported local catalog without changing the public one", async ({ page }) => {
  const preview = `test-${randomUUID()}`;
  const out = `apps/standalone/previews/${preview}`;
  await importGis({
    input: "tests/fixtures/quiet-coast.gpkg",
    config: "tests/fixtures/quiet-coast.json",
    out,
  });
  try {
    await page.goto("/?preview=../invalid");
    await expect(page.locator("#message")).toContainText("preview folder");
    const background = `**/previews/${preview}/background.webp`;
    const image = page.waitForResponse(background);
    await page.goto(`/?preview=${preview}`);
    await expect(page.locator("#map-title")).toHaveText("The Quiet Coast");
    await expect(page.locator("#map-select option")).toHaveCount(1);
    expect((await image).headers()["content-type"]).toMatch(/^image\/webp/);
    expect(await (await image).finished()).toBeNull();
    await page.getByRole("button", { name: "Lantern Trail" }).click();
    const margins = await page.evaluate(() => {
      const e = window.noxEngine;
      const width = document.getElementById("map")!.clientWidth;
      return [e.mapToScreen([17.7, 23.4])![0], width - e.mapToScreen([76.1, 28])![0]];
    });
    expect(Math.min(...margins)).toBeGreaterThanOrEqual(70);
    const restored = page.waitForResponse(background);
    await page.reload();
    await expect(page.locator(".nox-distance dd")).toHaveText("73.11 km");
    expect(await (await restored).finished()).toBeNull();
    await expect(page.locator("#message")).toBeHidden();
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});

test("explore a GIS route, restore it, then hide it to expose the road", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(page.locator("#map-title")).toHaveText("Emerald Coast");
  const image = page.waitForResponse("**/quiet-coast/background.webp");
  await page.selectOption("#map-select", "quiet-coast");
  await expect(page.locator("#map-title")).toHaveText("The Quiet Coast");
  expect((await image).ok()).toBe(true);
  await expect(page.locator("#entity-count")).toHaveText("10");
  const map = page.locator("#map");
  await map.scrollIntoViewIfNeeded();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const e = window.noxEngine;
        return e.pick(e.mapToScreen([35.5, 37.4])!).flatMap((h) => h.entityIds);
      }),
    )
    .toEqual(["journeys:lantern", "roads:roads"]);
  // Picking is ready before the asynchronous background has necessarily been painted.
  await expect
    .poll(() =>
      map.locator("canvas").evaluateAll((canvases) =>
        canvases.some((element) => {
          const canvas = element as HTMLCanvasElement;
          const ctx = canvas.getContext("2d");
          return (
            ctx &&
            [0.33, 0.5].every(
              (n) => ctx.getImageData(n * canvas.width, n * canvas.height, 1, 1).data[3] === 255,
            )
          );
        }),
      ),
    )
    .toBe(true);
  const [x, y] = await page.evaluate(() => window.noxEngine.mapToScreen([35.5, 37.4])!);
  await map.click({ position: { x, y } });
  await expect(page.locator("#details h2")).toHaveText("Lantern Trail");
  await expect(page.locator(".nox-distance dd")).toHaveText("73.11 km");
  await page.reload();
  await expect(page.locator("#details h2")).toHaveText("Lantern Trail");
  await page.getByRole("checkbox", { name: "Journeys" }).uncheck();
  await expect(page.locator("#details-panel")).toBeHidden();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const e = window.noxEngine;
        return e.pick(e.mapToScreen([35.5, 37.4])!).flatMap((h) => h.entityIds);
      }),
    )
    .toEqual(["roads:roads"]);
  await page.getByRole("button", { name: "Coastal roads" }).click();
  await expect(page.locator(".nox-distance dd")).toHaveText("253.88 km");
  expect(errors).toEqual([]);
});

test("supports horizontal lines in clustered layers and geometry changes", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#map-title")).toHaveText("Emerald Coast");
  const state = await page.evaluate(() => {
    const engine = window.noxEngine;
    const entity = { id: "new-path", layerId: "points", label: "Crossing" };
    engine.upsertEntities([
      {
        ...entity,
        geometry: {
          type: "LineString",
          coordinates: [
            [380, 450],
            [620, 450],
          ],
        },
      },
    ]);
    engine.focusEntity(entity.id);
    engine.selectEntity(entity.id);
    const center = engine.getState().camera?.center;
    const hits = () => engine.pick(engine.mapToScreen([500, 450])!).flatMap((h) => h.entityIds);
    const line = hits();
    engine.upsertEntities([{ ...entity, geometry: { type: "Point", coordinates: [500, 450] } }]);
    const point = hits();
    engine.removeEntities([entity.id]);
    return { center, line, point, removed: hits(), selected: engine.getState().selectedEntityId };
  });
  expect(state.center).toEqual([500, 450]);
  expect(state.line).toContain("new-path");
  expect(state.point).toContain("new-path");
  expect(state.removed).not.toContain("new-path");
  expect(state.selected).toBeUndefined();
});

test("measure a temporary trip between towns without altering the map or the share link", async ({
  page,
}, info) => {
  await page.goto("/");
  await expect(page.locator("#map-title")).toHaveText("Emerald Coast");
  await page.selectOption("#map-select", "quiet-coast");
  await expect(page.locator("#map-title")).toHaveText("The Quiet Coast");
  const map = page.locator("#map");
  await map.scrollIntoViewIfNeeded();
  await page.getByRole("button", { name: "Measure distance" }).click();
  const url = page.url();
  const points = page.locator("#ruler-line circle");
  for (const [i, id] of ["places:watch", "places:orchard", "places:harbour"].entries()) {
    const [x, y] = await page.evaluate((id) => {
      const e = window.noxEngine;
      const shape = e.getEntity(id)!.geometry;
      if (shape.type !== "Point") throw new Error("Missing town");
      return e.mapToScreen(shape.coordinates)!;
    }, id);
    if (info.project.name === "mobile-chromium") await map.tap({ position: { x, y } });
    else await map.click({ position: { x, y } });
    await expect(points).toHaveCount(i + 1);
  }
  await expect(page.locator("#details-panel")).toBeHidden();
  await expect(page.locator("#entity-count")).toHaveText("10");
  expect(page.url()).toBe(url);
  await page.getByRole("button", { name: "Undo last point" }).click();
  await expect(page.locator("#distance")).toHaveText("31.34 km");
  await expect(points).toHaveCount(2);
  const x = await points.first().getAttribute("cx");
  const scale = page.locator("#scale-value");
  await expect(scale).toHaveText(/^[0-9]+ km$/);
  const original = await scale.innerText();
  const pixels = (await page.locator("#scale-line").boundingBox())!.width;
  const zoom = await page.evaluate(() => window.noxEngine.getState().camera!.zoom);
  expect(pixels / 2 ** zoom).toBeCloseTo(parseFloat(original), 1);
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await expect(points.first()).not.toHaveAttribute("cx", x!);
  await expect(scale).not.toHaveText(original);
  await page.keyboard.press("Escape");
  await expect(page.locator("#ruler")).toBeHidden();
  await page.getByRole("button", { name: "Measure distance" }).click();
  await map.press("Enter");
  await expect(points).toHaveCount(1);
  await page.selectOption("#map-select", "local");
  await expect(page.locator("#map-title")).toHaveText("Emerald Coast");
  await expect(page.locator("#ruler")).toBeHidden();
  await expect(points).toHaveCount(0);
});
