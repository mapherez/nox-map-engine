import { test, expect, type Page } from "@playwright/test";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { readFile, writeFile, readdir } from "node:fs/promises";
import { newWorld, writeProject } from "../../packages/engine/src/authoring/world";

const privateAPI = "http://127.0.0.1:5184";
const publicAPI = "http://127.0.0.1:5185";
const author = "http://127.0.0.1:5182";
const root = "http://127.0.0.1:5183";
const reader = root + "/book/atlas";

async function start(args: string[], env: NodeJS.ProcessEnv) {
  const instance = spawn(process.execPath, args, { env, stdio: ["ignore", "pipe", "inherit"] });
  const done = once(instance, "exit");
  await Promise.race([
    once(instance.stdout, "data"),
    done.then(() => {
      throw new Error("Server failed to start.");
    }),
  ]);
  return async () => {
    instance.kill();
    await done;
  };
}

async function review(page: Page, title: string) {
  const panel = page.locator("#publication");
  await expect(panel.locator("#activate-edition")).toBeEnabled({ timeout: 30000 });
  await expect(panel.locator(".summary h3")).toHaveText(title);
  await expect(panel.locator("#review-map canvas").first()).toBeVisible();
  await expect(panel.locator("iframe")).toHaveCount(0);
}

// A blank page supplies only a container. Its map, CSS and all data come directly
// from the public Engine listener, without either UI or an author session.
async function independentClient(client: Page, expectedSnapshot: string) {
  await client.route(publicAPI + "/client", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: '<link rel="stylesheet" href="/engine/v1/map.css"><main style="width:640px;height:420px"></main>',
    }),
  );
  const origins = new Set<string>();
  client.on("request", (r) => {
    if (r.url().startsWith("http")) origins.add(new URL(r.url()).origin);
  });
  await client.goto(publicAPI + "/client");
  const result = await client.evaluate(async (url) => {
    const api: typeof import("../../apps/engine/map") = await import(url);
    const dataSource = new api.StaticHttpDataSource({
      catalogUrl: "/api/v1/public/maps/catalog.json",
    });
    const [item] = await dataSource.listMaps({ signal: new AbortController().signal });
    const engine = api.createMapEngine({ container: document.querySelector("main")!, dataSource });
    try {
      await engine.loadMap(item.mapId);
      const place = engine.getEntities().find((item) => item.label === "Northhaven")!;
      engine.focusEntity(place.id);
      engine.selectEntity(place.id);
      const state = engine.getState();
      return {
        version: api.version,
        name: item.title,
        snapshotId: engine.getMap().snapshotId,
        label: place.label,
        selected: state.selectedEntityId === place.id,
        canvas: !!document.querySelector("main canvas"),
      };
    } finally {
      engine.destroy();
    }
  }, publicAPI + "/engine/v1/map.js");
  expect(result).toEqual({
    version: 1,
    name: "The Quiet Coast",
    snapshotId: expectedSnapshot,
    label: "Northhaven",
    selected: true,
    canvas: true,
  });
  expect([...origins]).toEqual([publicAPI]);
  await client.close();
}

test("The Quiet Coast across Engine, Studio, Public and an independent map client", async ({
  page,
  context,
  request,
}, info) => {
  test.setTimeout(110000);
  const env = {
    ...process.env,
    ATLAS_DATA_DIR: info.outputPath("studio"),
    ATLAS_PUBLISHED_DIR: info.outputPath("published"),
    ATLAS_STUDIO_PORT: "5184",
    ATLAS_VIEWER_PORT: "5185",
    ATLAS_BIND_HOST: "127.0.0.1",
    ATLAS_BASE_PATH: "/",
    ATLAS_STUDIO_ORIGINS: author,
  };
  const studio = () =>
    start(["apps/standalone/host/dist/studio.mjs"], {
      ...env,
      ATLAS_UI_PORT: "5182",
      ATLAS_ENGINE_URL: privateAPI,
    });
  const stopEngine = await start(["apps/server/dist/server.mjs", "engine"], env);
  const stopReader = await start(["apps/standalone/host/dist/public.mjs"], {
    ...env,
    ATLAS_UI_PORT: "5183",
    ATLAS_ENGINE_URL: publicAPI,
    ATLAS_BASE_PATH: "/book/atlas/",
  });
  let stopStudio = await studio();
  const catalog = async () =>
    (await (await request.get(reader + "/api/v1/public/maps/catalog.json")).json()).maps;
  const publicFile = (id: string, name: string) =>
    reader + "/api/v1/public/maps/" + id + "/" + name;
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    for (const service of [root, author, privateAPI, publicAPI])
      expect((await request.get(service + "/healthz")).status()).toBe(204);
    expect((await request.get(root + "/maps/catalog.json")).status()).toBe(404);
    const redirect = await request.get(reader + "?map=example", { maxRedirects: 0 });
    expect(redirect.status()).toBe(308);
    expect(redirect.headers().location).toBe("/book/atlas/?map=example");
    expect(await catalog()).toEqual([]);
    for (const service of [privateAPI, publicAPI])
      expect((await request.get(service)).status()).toBe(404);
    for (const path of [
      "/api/v1/private/session",
      "/api/v1/private/library",
      "/engine/v1/authoring.js",
    ]) {
      expect((await request.get(publicAPI + path)).status()).toBe(404);
      expect((await request.get(reader + path)).status()).toBe(404);
    }
    const coast = JSON.parse(
      await readFile("apps/standalone/public/maps/quiet-coast/entities.json", "utf8"),
    );
    const harbour = coast.find((entity: { id: string }) => entity.id === "places:harbour");
    const world = newWorld("Private map title", 100, 80, 352);
    world.features.push(
      {
        id: "hidden-city-code",
        name: "Draft City",
        kind: "city",
        description: "Unpublished murder plot",
        points: [harbour.geometry.coordinates],
      },
      {
        id: "volcano",
        name: "Secret Monument",
        kind: "pillar",
        description: "Unwritten chapter",
        points: [[42.7, 42.3]],
      },
    );
    await writeFile(info.outputPath("studio/assets/secret.png"), "secret illustration");
    await page.goto(author);
    await expect(page.locator("#save")).toBeEnabled({ timeout: 15000 });
    await page.locator("#file").setInputFiles({
      name: "private.atlas.json",
      buffer: Buffer.from(JSON.stringify(writeProject(world))),
      mimeType: "application/json",
    });
    await expect(page.locator("#save-state")).toHaveText("Saved · v1", { timeout: 15000 });
    await page.click("#publish");
    const panel = page.locator("#publication");
    await expect(panel.locator("#build-preview")).toBeDisabled();
    await expect(panel.locator("[data-include]:checked")).toHaveCount(0);
    await panel.locator("#public-title").fill("The Quiet Coast");
    await panel.locator("[data-include=mainland]").check();
    await panel.locator("[data-include=hidden-city-code]").check();
    await panel
      .locator(".feature")
      .filter({ hasText: "Draft City" })
      .getByRole("button", { name: "Label & text" })
      .click();
    await panel.getByLabel("Public label").fill(harbour.label);
    await panel.getByLabel("Reader description").fill(harbour.description);
    const candidate = page.waitForResponse(
      (response) => response.url().endsWith("/preview") && response.request().method() === "POST",
    );
    await panel.locator("#build-preview").click();
    await review(page, "The Quiet Coast");
    const { ticket } = await (await candidate).json();
    const preview = new URL("/api/v1/private/reviews/" + ticket + "/maps/", author);
    const { token } = await (await request.get(author + "/api/v1/private/session")).json();
    const candidateFile = (name: string) =>
      request.get(new URL(name, preview).href, {
        headers: { "X-Atlas-Session": token },
      });
    expect((await request.get(new URL("catalog.json", preview).href)).status()).toBe(403);
    expect(await catalog()).toEqual([]);
    const previewMap = (await (await candidateFile("catalog.json")).json()).maps[0];
    const a = previewMap.currentSnapshotId;
    const files = ["map.json", "entities.json", "thumbnail.webp", "physical.webp", "city.svg"];
    const expected = new Map<string, Buffer>();
    for (const file of files) {
      const response = await candidateFile(a + "/" + file);
      expect(response.status(), file).toBe(200);
      expected.set(file, await response.body());
    }
    await panel.locator("#activate-edition").click();
    await expect(panel.locator(".success")).toBeVisible();
    expect((await candidateFile("catalog.json")).status()).toBe(410);
    expect(await catalog()).toEqual([previewMap]);
    expect((await readdir(info.outputPath("published/maps/" + a))).sort()).toEqual(
      [...files].sort(),
    );
    for (const file of files) {
      const response = await request.get(publicFile(a, file));
      expect(response.headers()["cache-control"]).toBe("no-store");
      expect((await response.body()).equals(expected.get(file)!)).toBe(true);
    }
    const data =
      JSON.stringify(await catalog()) + expected.get("entities.json") + expected.get("map.json");
    expect(data).toContain(harbour.description);
    expect(data).not.toMatch(
      /hidden-city-code|Draft City|Unpublished|Secret Monument|Unwritten|volcano|Private map title|pillar|secret.png/,
    );
    for (const url of [
      "/studio.html",
      "/database/atlas.sqlite",
      "/api/v1/private/library",
      "/engine/v1/authoring.js",
      "/assets/secret.png",
      "/maps/local/map.json",
      "/maps/" + a + "/pillar.svg",
      "/maps/" + a + "/record.json",
      "/maps/" + a + "/world.atlas.json",
      "/maps/" + a + "/map.gpkg",
      preview.pathname,
    ])
      expect((await request.get(reader + url)).status(), url).toBe(404);
    expect((await request.post(reader + "/api/v1/private/maps")).status()).toBe(405);
    await page.keyboard.press("Escape");
    await page.click("#settings");
    await page.fill("#title", "Future name");
    await page.click("#create");
    await expect(page.locator("#save-state")).toHaveText("Saved · v2");
    await stopStudio();
    await independentClient(await context.newPage(), a);
    const live = await context.newPage();
    await live.goto(reader);
    await expect(live.locator("#map-title")).toHaveText("The Quiet Coast");
    await live.fill("#search", "Secret Monument");
    await expect(live.locator("#entity-count")).toHaveText("0");
    await live.fill("#search", "North");
    await live.getByRole("button", { name: "Northhaven" }).click();
    await expect(live.locator("#details")).toContainText(harbour.description);
    const share = live.url();
    expect(share.startsWith(reader + "/")).toBeTruthy();
    stopStudio = await studio();
    await page.reload();
    await expect(page.locator("#world-title")).toHaveText("Future name");
    await page.click("#publish");
    await panel.locator("#public-title").fill("Second edition");
    await panel.locator("[data-include=hidden-city-code]").uncheck();
    await panel.locator("#build-preview").click();
    await review(page, "Second edition");
    await expect(panel.locator(".summary")).toContainText("Northhaven");
    await panel.locator("#activate-edition").click();
    await expect(panel.locator(".success")).toBeVisible();
    const b = (await catalog())[0].currentSnapshotId;
    expect(b).not.toBe(a);
    for (const file of files) expect((await request.get(publicFile(a, file))).status()).toBe(404);
    await live.goto(share);
    await live.reload();
    await expect(live.locator("#map-title")).toHaveText("This edition is no longer available.");
    await live.goto(reader);
    await expect(live.locator("#map-title")).toHaveText("Second edition");
    await expect(live.locator("#entity-count")).toHaveText("0");
    await panel
      .locator(".edition")
      .filter({ hasText: "The Quiet Coast" })
      .getByRole("button")
      .click();
    await review(page, "The Quiet Coast");
    await panel.locator("#activate-edition").click();
    await expect(panel.locator(".success")).toBeVisible();
    expect(await catalog()).toEqual([previewMap]);
    expect((await request.get(publicFile(b, "map.json"))).status()).toBe(404);
    expect(
      (await (await request.get(publicFile(a, "entities.json"))).body()).equals(
        expected.get("entities.json")!,
      ),
    ).toBe(true);
    await live.goto(reader);
    await live.reload();
    await expect(live.locator("#map-title")).toHaveText("The Quiet Coast");
    page.once("dialog", (dialog) => dialog.accept());
    await panel.getByRole("button", { name: "Withdraw map" }).click();
    await expect(panel.locator(".success")).toContainText("withdrawn");
    expect(await catalog()).toEqual([]);
    expect((await request.get(publicFile(a, "map.json"))).status()).toBe(404);
    await live.bringToFront();
    await live.evaluate(() => window.dispatchEvent(new Event("pageshow")));
    await expect(live.locator("#map-title")).toHaveText("No maps published yet");
    await expect(page.locator("#save-state")).toHaveText("Saved · v2");
    expect(errors).toEqual([]);
  } finally {
    await stopStudio();
    await stopReader();
    await stopEngine();
  }
});
