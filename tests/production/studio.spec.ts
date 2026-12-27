import { test, expect } from "@playwright/test";
import { readFile, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { newWorld, writeProject, readProject } from "../../packages/engine/src/authoring/world";
test("private Studio edits and reopens a project without public maps or private draft URLs", async ({
  page,
  request,
}) => {
  const url = "http://127.0.0.1:5176/studio/";
  const unexpected: string[] = [];
  page.on("request", (r) => {
    if (/\/(previews|maps)\//.test(r.url())) unexpected.push(r.url());
  });
  await page.goto(url + "?draft=unpublished");
  await expect(page.locator("#save")).toBeEnabled({ timeout: 15000 });
  await expect(page.locator("#world-title")).toHaveText("New world");
  expect((await request.get(url + "maps/catalog.json")).status()).toBe(404);
  await page.click("#settings");
  await page.fill("#title", "Wind & Water");
  await page.click("#create");
  await expect(page.locator("#world-title")).toHaveText("Wind & Water");
  const download = page.waitForEvent("download");
  await page.click("#save");
  const buffer = await readFile(await (await download).path());
  await page.reload();
  await expect(page.locator("#open")).toBeEnabled({ timeout: 15000 });
  await page
    .locator("#file")
    .setInputFiles({ name: "world.atlas.json", buffer, mimeType: "application/json" });
  await expect(page.locator("#world-title")).toHaveText("Wind & Water");
  await expect(page.locator("#map canvas").first()).toBeVisible();
  expect(unexpected).toEqual([]);
});

test("portable Studio runs offline and preserves linked vertices and notes", async ({
  page,
}, info) => {
  test.setTimeout(60000);
  const input = info.outputPath("draft.atlas.json");
  const file = info.outputPath("portable.html");
  const world = newWorld("Offline Atlas", 3000, 2000, 1117);
  const note = "A </script> & <b>story</b>";
  world.features.push(
    { id: "tower", name: "Tower", description: note, kind: "pillar", points: [[1500, 1000]] },
    {
      id: "sands",
      name: "Wastes",
      description: "",
      kind: "desert",
      points: [
        [1500, 1000],
        [2700, 400],
        [2700, 1600],
      ],
    },
  );
  await writeFile(input, JSON.stringify(writeProject(world)));
  execFileSync(resolve("node_modules/.bin/vpx"), ["scripts/pack-studio.ts", input, file]);
  const requests: string[] = [];
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (r) => {
    if (/^https?:/.test(r.url())) requests.push(r.url());
  });
  await page.context().setOffline(true);
  await page.goto(pathToFileURL(file).href);
  await expect(page.locator("#save")).toBeEnabled({ timeout: 15000 });
  await page.click("[data-id=tower]");
  await expect(page.locator("#feature-notes")).toHaveText(note);
  await page.click("#edit");
  await expect(page.locator("#follow")).toBeChecked();
  const marker = (await page.locator("#sketch .active").boundingBox())!;
  await page.mouse.move(marker.x + 7, marker.y + 7);
  await page.mouse.down();
  await page.mouse.move(marker.x + 47, marker.y + 7, { steps: 5 });
  await page.mouse.up();
  await page.click("#apply");
  const download = page.waitForEvent("download");
  await page.click("#save");
  const revised = readProject(JSON.parse(await readFile(await (await download).path(), "utf8")));
  const [, tower, desert] = revised.features;
  expect(tower.description).toBe(note);
  expect(tower.points[0][0]).toBeGreaterThan(1500);
  expect(tower.points[0]).toEqual(desert.points[0]);
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});
