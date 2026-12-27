import { test as base, chromium, expect, type Page } from "@playwright/test";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { newWorld, readProject, writeProject } from "../../packages/engine/src/authoring/world";

const test = base.extend<{ studio: { origin: string; restart: () => Promise<void> } }>({
  studio: async ({ browserName }, use, info) => {
    async function start() {
      const service = spawn(process.execPath, ["apps/server/dist/server.mjs", "serve"], {
        env: {
          ...process.env,
          ATLAS_DATA_DIR: info.outputPath("private-" + browserName),
          ATLAS_PUBLISHED_DIR: info.outputPath("published"),
          ATLAS_STUDIO_PORT: "5177",
          ATLAS_STUDIO_ORIGINS: "http://studio.atlas.test:5177",
          ATLAS_STUDIO_LAN_PORT: "4275",
        },
        stdio: ["ignore", "pipe", "inherit"],
      });
      const done = once(service, "exit");
      await Promise.race([
        once(service.stdout, "data"),
        done.then(() => {
          throw new Error("Studio exited before listening.");
        }),
      ]);
      return async () => {
        service.kill("SIGTERM");
        await done;
      };
    }
    let stop = await start();
    try {
      await use({
        origin: "http://127.0.0.1:5177",
        restart: async () => {
          await stop();
          stop = await start();
        },
      });
    } finally {
      await stop();
    }
  },
});
test.setTimeout(60000);

async function saved(page: Page, revision: number) {
  await expect(page.locator("#save-state")).toHaveText("Saved · v" + revision, { timeout: 15000 });
}

async function rename(page: Page, value: string) {
  await page.click("#settings");
  await page.fill("#title", value);
  await page.click("#create");
}

async function exported(page: Page) {
  const download = page.waitForEvent("download");
  await page.click("#save");
  return readFile(await (await download).path());
}

function sample() {
  const world = newWorld("Lake", 3000, 2000, 1117);
  world.features.push(
    {
      id: "marker",
      kind: "place",
      name: "Ruin",
      description: "Unpublished note",
      points: [[1450, 900]],
    },
    {
      id: "region",
      kind: "desert",
      name: "Dry hills",
      description: "",
      points: [
        [1450, 900],
        [2600, 510],
        [2400, 1600],
      ],
    },
  );
  return writeProject(world);
}

async function upload(page: Page, buffer = Buffer.from(JSON.stringify(sample()))) {
  const chooser = page.waitForEvent("filechooser");
  await page.click("#open");
  await (await chooser).setFiles({ name: "lake.atlas.json", buffer, mimeType: "application/json" });
  await saved(page, 1);
}

test("Studio accepts private IPv4 addresses on the published port and requires matching writes", async ({
  studio,
  request,
}) => {
  // Connect only to our local fixture. Emulate the Host and Origin seen behind Docker's port mapping.
  for (const host of ["10.0.0.8:4275", "172.16.0.5:4275", "192.168.1.50:4275"]) {
    const response = await request.get(studio.origin, { headers: { Host: host } });
    expect(response.status(), host).toBe(200);
  }
  for (const host of [
    "192.168.1.50:4276",
    "172.32.0.2:4275",
    "192.168.1.50.example:4275",
    "203.0.113.5:4275",
  ]) {
    expect((await request.get(studio.origin, { headers: { Host: host } })).status(), host).toBe(
      403,
    );
  }
  const host = "192.168.1.50:4275";
  const { token } = await (
    await request.get(studio.origin + "/api/v1/private/session", { headers: { Host: host } })
  ).json();
  expect(token).toBeTruthy();
  const save = (origin: string) =>
    request.post(studio.origin + "/api/v1/private/maps", {
      headers: { Host: host, Origin: origin, "X-Atlas-Session": token! },
      data: { project: sample() },
    });
  expect((await save("http://192.168.1.51:4275")).status()).toBe(403);
  expect((await save("http://" + host)).status()).toBe(201);
});

test("Studio saves a new feature over HTTP at an allowed LAN hostname", async ({ studio }) => {
  // Resolve only the test hostname to our isolated service. The browser sees a plain HTTP origin.
  const browser = await chromium.launch({
    args: ["--host-resolver-rules=MAP studio.atlas.test 127.0.0.1", "--no-proxy-server"],
  });
  try {
    const page = await browser.newPage();
    await page.goto(studio.origin.replace("127.0.0.1", "studio.atlas.test"));
    expect(await page.evaluate(() => window.isSecureContext)).toBe(false);
    await upload(page);
    await page.click("#add");
    await page.selectOption("#kind", "city");
    await page.fill("#name", "Ferry Port");
    await page.locator("#map").click();
    await expect(page.locator("#sketch .active")).toBeVisible();
    await page.click("#apply");
    await saved(page, 2);
    await page.reload();
    await expect(page.locator("#places").getByRole("button", { name: "Ferry Port" })).toBeVisible();
  } finally {
    await browser.close();
  }
});

test("a private import, cancelled edit, shared vertex and history survive a full restart", async ({
  page,
  browser,
  studio,
  request,
}) => {
  const { origin, restart } = studio;
  const violations: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") violations.push(message.text());
  });
  const publicMap = "/atlas/maps/catalog.json";
  const before = await (await request.get(publicMap)).text();
  await page.goto(origin);
  await expect(page.locator("#save")).toBeEnabled({ timeout: 15000 });
  await upload(page);
  const link = page.url();
  await page.click("[data-id=marker]");
  await page.click("#edit");
  await page.fill("#notes", "Cancelled");
  await page.click("#cancel");
  await saved(page, 1);
  await page.click("[data-id=marker]");
  await page.click("#edit");
  await expect(page.locator("#follow")).toBeChecked();
  const marker = (await page.locator("#sketch .active").boundingBox())!;
  await page.mouse.move(marker.x + 7, marker.y + 7);
  await page.mouse.down();
  await page.mouse.move(marker.x + 57, marker.y + 7, { steps: 5 });
  await page.mouse.up();
  await page.click("#apply");
  await saved(page, 2);
  expect(violations).toEqual([]);
  await page.close();
  await restart();
  const next = await browser.newPage();
  try {
    await next.goto(origin);
    await saved(next, 2);
    expect(next.url()).toBe(link);
    const [, point, area] = readProject(JSON.parse((await exported(next)).toString())).features;
    expect(point.points[0][0]).toBeGreaterThan(1450);
    expect(point.points[0]).toEqual(area.points[0]);
    expect(point.description).toBe("Unpublished note");
    await expect(next.locator("#undo")).toBeDisabled();
    await next.click("#projects-button");
    await next.getByRole("button", { name: "Versions" }).click();
    next.once("dialog", (dialog) => dialog.accept());
    await next.getByRole("button", { name: "Restore" }).click();
    await saved(next, 3);
    expect(JSON.parse((await exported(next)).toString())).toEqual(sample());
    await expect(next.locator("#undo")).toBeDisabled();
    expect(await (await request.get(publicMap)).text()).toBe(before);
    expect((await request.get("/atlas/api/v1/private/library")).status()).toBe(404);
  } finally {
    await next.close();
  }
});

test("stale tabs can save a copy and failed writes stay downloadable until retry", async ({
  page,
  context,
  studio,
}) => {
  const { origin, restart } = studio;
  await page.goto(origin);
  await upload(page);
  const link = page.url();
  const other = await context.newPage();
  await other.goto(link);
  await saved(other, 1);
  await rename(page, "Rain");
  await saved(page, 2);
  await rename(other, "Snow");
  await expect(other.locator("#save-state")).toHaveText("Version conflict");
  expect(JSON.parse((await exported(other)).toString()).atlas.title).toBe("Snow");
  await other.getByRole("button", { name: "Save as copy" }).click();
  await saved(other, 1);
  expect(other.url()).not.toBe(link);
  await other.reload();
  await expect(other.locator("#world-title")).toHaveText("Snow");
  await page.reload();
  await expect(page.locator("#world-title")).toHaveText("Rain");
  await page.route("**/api/v1/private/maps/*", (route) => route.fulfill({ status: 500 }), {
    times: 1,
  });
  await rename(page, "Morning");
  await expect(page.locator("#save-state")).toHaveText("Save failed");
  expect(JSON.parse((await exported(page)).toString()).atlas.title).toBe("Morning");
  await restart();
  await page.getByRole("button", { name: "Retry" }).click();
  await saved(page, 3);
  await page.click("#undo");
  await saved(page, 4);
  await expect(page.locator("#world-title")).toHaveText("Rain");
  await page.click("#redo");
  await saved(page, 5);
  await page.reload();
  await expect(page.locator("#world-title")).toHaveText("Morning");
});

test("worlds group new maps, duplicates and reimports on a narrow screen", async ({
  page,
  studio,
}) => {
  const { origin } = studio;
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto(origin);
  await page.click("#projects-button");
  await page.getByLabel("New world").fill("Stories");
  await page.getByRole("button", { name: "Create world" }).click();
  await page.getByRole("button", { name: "New map" }).click();
  await page.fill("#title", "Great Sea");
  await page.click("#create");
  await saved(page, 1);
  const link = page.url();
  await expect(page.locator(".studio-title .eyebrow")).toHaveText("Stories");
  await page.click("#projects-button");
  await page.getByRole("button", { name: "Duplicate" }).click();
  await expect(page.locator("#world-title")).toHaveText("Great Sea (copy)");
  await saved(page, 1);
  expect(page.url()).not.toBe(link);
  const buffer = await exported(page);
  const duplicate = page.url();
  await upload(page, buffer);
  await expect(page).not.toHaveURL(duplicate);
  await page.click("#projects-button");
  await expect(page.locator("#projects li")).toHaveCount(3);
  await page.locator("#projects li").last().getByRole("button", { name: "Open" }).click();
  await expect(page).toHaveURL(link);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test("a failed first save can be retried without ever updating the previous map", async ({
  page,
  studio,
}) => {
  await page.goto(studio.origin);
  await upload(page);
  const first = page.url();
  const incoming = writeProject(newWorld("North", 2400, 1600, 25));
  await page.route("**/api/v1/private/maps", (route) => route.abort(), { times: 1 });
  const chooser = page.waitForEvent("filechooser");
  await page.click("#open");
  await (
    await chooser
  ).setFiles({
    name: "north.atlas.json",
    buffer: Buffer.from(JSON.stringify(incoming)),
    mimeType: "application/json",
  });
  await expect(page.locator("#save-state")).toHaveText("Save failed", { timeout: 15000 });
  await expect(page).not.toHaveURL(first);
  expect(JSON.parse((await exported(page)).toString())).toEqual(incoming);
  await page.getByRole("button", { name: "Retry" }).click();
  await saved(page, 1);
  await expect(page).not.toHaveURL(first);
  await page.goto(first);
  await saved(page, 1);
  expect(JSON.parse((await exported(page)).toString())).toEqual(sample());

  const other = await page.context().newPage();
  await other.goto(first);
  await saved(other, 1);
  await rename(other, "Newer");
  await saved(other, 2);
  await rename(page, "Still here");
  await expect(page.locator("#save-state")).toHaveText("Version conflict");
  page.once("dialog", (dialog) => dialog.dismiss());
  await page.getByRole("button", { name: "Reload latest" }).click();
  await expect(page.locator("#world-title")).toHaveText("Still here");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Reload latest" }).click();
  await saved(page, 2);
  await expect(page.locator("#world-title")).toHaveText("Newer");
});

test("private HTTP API limits input and denies untrusted origins, missing tokens and file paths", async ({
  request,
  studio,
}) => {
  const { origin } = studio;
  const { token } = await (await request.get(origin + "/api/v1/private/session")).json();
  expect(token).toBeTruthy();
  const headers = { origin, "x-atlas-session": token! };
  const url = origin + "/api/v1/private/maps";
  const data = { project: sample() };
  expect(
    (await request.post(url, { headers: { ...headers, origin: "null" }, data })).status(),
  ).toBe(403);
  expect((await request.post(url, { headers: { origin }, data })).status()).toBe(403);
  expect((await request.post(url, { headers: { "x-atlas-session": token! }, data })).status()).toBe(
    403,
  );
  expect(
    (
      await request.post(url, { headers: { ...headers, origin: "https://another.invalid" }, data })
    ).status(),
  ).toBe(403);
  expect(
    (
      await request.post(url, { headers: { ...headers, "sec-fetch-site": "cross-site" }, data })
    ).status(),
  ).toBe(403);
  expect((await request.post(url, { headers, data: "text" })).status()).toBe(415);
  expect(
    (
      await request.post(url, {
        headers: { ...headers, "content-type": "application/json" },
        data: "{",
      })
    ).status(),
  ).toBe(400);
  expect((await request.post(url, { headers, data: { project: {} } })).status()).toBe(422);
  expect(
    (
      await request.post(url, { headers, data: { project: "A".repeat(8 * 1024 * 1024 + 2048) } })
    ).status(),
  ).toBe(413);
  expect((await request.get(origin + "/api/v1/private/library")).status()).toBe(403);
  expect(await (await request.get(origin + "/api/v1/private/library", { headers })).json()).toEqual(
    {
      worlds: [],
      maps: [],
    },
  );
  for (const path of [
    "/database/atlas.sqlite",
    "/assets/atlas.sqlite",
    "/previews/secret/world.atlas.json",
    "/maps/catalog.json",
    "/assets/%2e%2e/database/atlas.sqlite",
  ])
    expect((await request.get(origin + path)).status(), path).toBe(404);
});
