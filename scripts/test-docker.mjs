// End to end with real Linux containers. No host paths, credentials or application data.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:net";

const arch = process.argv[2] ?? (process.arch === "x64" ? "amd64" : process.arch);
assert.ok(["amd64", "arm64"].includes(arch), "Choose amd64 or arm64.");
const id = "atlas-test-" + randomUUID();
const privateVolume = id + "_private";
const published = id + "_published";
const recovered = id + "_recovered";
const tag = "local-" + arch;
const targets = JSON.parse(process.env.ATLAS_CI_COMPONENTS ?? '["engine","studio","public"]');
assert.ok(
  Array.isArray(targets) &&
    targets.length &&
    new Set(targets).size === targets.length &&
    targets.every((target) => ["engine", "studio", "public"].includes(target)),
);
const env = {
  ...process.env,
  DOCKER_DEFAULT_PLATFORM: "linux/" + arch,
  COMPOSE_PROFILES: "",
  APP_IMAGE_TAG: tag,
  ATLAS_ENGINE_IMAGE: "",
  ATLAS_PUBLIC_IMAGE: "",
  ATLAS_STUDIO_NETWORK: id + "-studio-api",
  ATLAS_PUBLIC_NETWORK: id + "-public-api",
  ATLAS_STUDIO_IMAGE: "",
  ATLAS_PRIVATE_VOLUME: "",
  ATLAS_PUBLISHED_VOLUME: "",
  PUBLIC_BIND_IP: "127.0.0.1",
  STUDIO_BIND_IP: "127.0.0.1",
  PUBLIC_PORT: "0",
  ATLAS_STUDIO_ORIGINS: "https://studio.example.test",
  ATLAS_BASE_PATH: "/atlas",
};

function docker(...args) {
  return execFileSync("docker", args, { env, encoding: "utf8", stdio: "pipe" }).trim();
}

function compose(args, service = "engine") {
  return docker(
    "compose",
    "-p",
    id + "-" + service,
    "--env-file",
    ".env.example",
    "-f",
    "compose." + service + ".yaml",
    ...args,
  );
}

// The private service must know the external port before validating Host and Origin.
async function studioPort() {
  const probe = createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const { port } = probe.address();
  probe.close();
  await once(probe, "close");
  return String(port);
}

function build() {
  for (const service of targets) {
    // Yard imports each file on its own with no .env, override or profile.
    const file = "compose." + service + ".yaml";
    const standalone = JSON.parse(
      execFileSync(
        "docker",
        ["compose", "--env-file", ".env.example", "-f", file, "config", "--format", "json"],
        {
          env: {
            ...env,
            STUDIO_BIND_IP: "",
            PUBLIC_BIND_IP: "",
            STUDIO_PORT: "",
            PUBLIC_PORT: "",
            ATLAS_PULL_POLICY: "",
          },
          encoding: "utf8",
        },
      ),
    );
    assert.deepEqual(Object.keys(standalone.services), [service]);
    const settings = standalone.services[service];
    assert.equal(settings.build, undefined);
    assert.equal(settings.profiles, undefined);
    assert.equal(settings.image, "ghcr.io/mapherez/nox-map-" + service + ":" + tag);
    if (service === "engine") {
      assert.equal(settings.ports, undefined);
      assert.equal(standalone.volumes.published.name, "nox-map-engine_published");
      assert.equal(standalone.volumes.private.name, "nox-map-engine_private");
    } else {
      assert.equal(settings.ports[0].host_ip, "0.0.0.0");
      assert.equal(settings.ports[0].published, service === "studio" ? "4275" : "4276");
      assert.equal(settings.volumes, undefined);
      assert.equal(standalone.networks[service].external, true);
    }
  }

  for (const service of targets) {
    const image = "nox-map-" + service + ":" + tag;
    docker(
      "buildx",
      "build",
      "--load",
      "--platform",
      env.DOCKER_DEFAULT_PLATFORM,
      "--target",
      service,
      "-t",
      image,
      ".",
    );
    assert.equal(
      docker("image", "inspect", "-f", "{{.Os}}/{{.Architecture}}", image),
      env.DOCKER_DEFAULT_PLATFORM,
    );
    // Exercise the standalone deployment file against the images we just built.
    env["ATLAS_" + service.toUpperCase() + "_IMAGE"] = image;
  }
}

// Compose can replace a container on the same address while execFileSync blocks socket events.
// Give each probe a fresh connection, including the first one after a restart.
async function requestHttp(url, options = {}) {
  try {
    return await fetch(url, {
      ...options,
      headers: { ...options.headers, connection: "close" },
      signal: AbortSignal.timeout(60000),
    });
  } catch (cause) {
    throw new Error((options.method ?? "GET") + " " + url + " failed", { cause });
  }
}

async function start(service, port) {
  compose(["up", "--no-build", "--pull", "never", "--wait", "--wait-timeout", "90"], service);
  const container = compose(["ps", "-q", service], service);
  let origin = "";
  if (service !== "engine") {
    const address = compose(["port", service, String(port)], service);
    assert.match(address, /^127\.0\.0\.1:\d+$/);
    origin = "http://" + address;
    assert.equal((await requestHttp(origin + "/healthz")).status, 204);
  }
  assert.equal(docker("exec", container, "id", "-u"), "1000");
  const state = JSON.parse(docker("inspect", container))[0];
  assert.equal(state.State.Health.Status, "healthy");
  assert.equal(state.HostConfig.ReadonlyRootfs, true);
  const networks = service === "engine" ? ["public", "studio"] : [service];
  assert.deepEqual(
    Object.keys(state.NetworkSettings.Networks).sort(),
    networks.map((name) => id + "-" + name + "-api"),
  );
  const mounts = state.Mounts.filter((m) => m.Type === "volume");
  if (service === "engine") {
    assert.equal(mounts.length, 2);
    assert.equal(mounts.find((m) => m.Destination === "/data/published").Name, published);
    assert.equal(
      mounts.find((m) => m.Destination === "/data/studio").Name,
      env.ATLAS_PRIVATE_VOLUME,
    );
    assert.ok(mounts.every((m) => m.RW));
  } else assert.equal(mounts.length, 0);
  return { origin, container, service };
}

function stop({ container, service }) {
  compose(["stop", "-t", "8", service], service);
  assert.equal(docker("inspect", "-f", "{{.State.ExitCode}}", container), "0");
  compose(["rm", "-f", service], service);
}

async function editor() {
  const service = await start("studio", 4175);
  const api = service.origin + "/api/v1/private/";
  const { token } = await (await requestHttp(api + "session")).json();
  assert.ok(token);
  assert.equal((await requestHttp(api + "library")).status, 403);
  const headers = {
    origin: service.origin,
    "x-atlas-session": token,
    "content-type": "application/json",
  };
  assert.equal(
    (
      await requestHttp(api + "library", {
        headers: { ...headers, origin: "https://other.invalid" },
      })
    ).status,
    403,
  );
  return {
    ...service,
    async request(path, data, method = data ? "POST" : "GET") {
      const result = await requestHttp(api + path, { method, headers, body: JSON.stringify(data) });
      const json = await result.json();
      assert.ok(result.ok, path + " failed: " + json.error);
      return json;
    },
  };
}

const reader = () => start("public", 4176);
const project = {
  type: "FeatureCollection",
  atlas: { version: 1, title: "Private draft", seed: 259, width: 1200, height: 900 },
  features: [
    {
      type: "Feature",
      properties: { atlas_id: "mainland", kind: "land", name: "Private island" },
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [100000, 100000],
            [800000, 100000],
            [600000, 700000],
            [100000, 100000],
          ],
        ],
      },
    },
  ],
};
const island = { id: "mainland", kind: "land", label: "", description: "" };

async function publish(author, map) {
  const review = await author.request(map + "/preview", {
    base: 1,
    previous: null,
    selection: { title: "Test island", elevation: false, features: [island] },
  });
  return () => author.request(map + "/publish", { ticket: review.ticket });
}

async function exercise() {
  let engine = await start("engine");
  let author = await editor();
  let live = await reader();
  const url = (path) => live.origin + "/atlas/" + path;
  const catalog = async () => (await (await requestHttp(url("maps/catalog.json"))).json()).maps;
  assert.deepEqual(await catalog(), []);
  assert.equal((await requestHttp(live.origin + "/maps/catalog.json")).status, 404);
  assert.equal((await requestHttp(url("api/v1/private/library"))).status, 404);
  assert.equal((await requestHttp(url("engine/v1/authoring.js"))).status, 404);
  assert.equal((await requestHttp(url("engine/v1/map.js"))).status, 200);
  assert.equal((await requestHttp(author.origin + "/engine/v1/authoring.js")).status, 200);
  assert.equal((await requestHttp(author.origin + "/api/v1/public/maps/catalog.json")).status, 404);
  assert.equal((await requestHttp(url("maps/catalog.json"), { method: "PUT" })).status, 405);
  docker(
    "exec",
    live.container,
    "sh",
    "-ec",
    "test ! -e /data/studio && test ! -e apps/server && test ! -e apps/standalone/dist-studio && test ! -e node_modules && test ! -e apps/standalone/dist/maps && test ! -e /data/published && test ! -e apps/engine",
  );
  const index = await (await requestHttp(url(""))).text();
  const asset = index.match(/src="\.\/(assets\/[^"]+\.js)"/)?.[1];
  assert.ok(asset);
  assert.equal((await requestHttp(url(asset))).status, 200);
  assert.deepEqual((await author.request("library")).maps, []);
  const { id: mapId } = await author.request("maps", { project });
  const map = "maps/" + mapId;
  const activate = await publish(author, map);
  assert.deepEqual(await catalog(), []);
  await activate();
  const active = await catalog();
  assert.equal(active.length, 1);
  assert.equal(active[0].title, "Test island");
  const snapshot = active[0].currentSnapshotId;
  project.atlas.title = "Private revision";
  await author.request(map, { base: 1, project }, "PUT");
  stop(author);
  for (const name of ["map.json", "entities.json", "thumbnail.webp", "physical.webp"]) {
    const response = await requestHttp(url("maps/" + snapshot + "/" + name));
    assert.equal(response.status, 200, name);
    if (name.endsWith(".json")) assert.doesNotMatch(await response.text(), /Private|mainland/);
    else assert.equal(Buffer.from(await response.arrayBuffer()).toString("ascii", 8, 12), "WEBP");
  }
  stop(live);
  assert.equal(compose(["ps", "-q", "studio"], "studio"), "");
  live = await reader();
  assert.deepEqual(await catalog(), active);
  author = await editor();
  const draft = await author.request(map);
  assert.equal(draft.revision, 2);
  assert.equal(draft.title, project.atlas.title);
  assert.equal((await author.request(map + "/editions")).current, snapshot);
  stop(author);
  console.log(
    "Verified private revision, selective publishing, independent reader and container replacement.",
  );

  stop(engine);
  // Exercise an incompatible migration only in this test's disposable volume.
  const cli = ["run", "--rm", "--no-deps", "-T", "--pull", "never"];
  compose([...cli, "engine", "backup", "/data/studio/backups/before"]);
  compose([
    ...cli,
    "--entrypoint",
    "node",
    "engine",
    "-e",
    "new (require('node:sqlite').DatabaseSync)('/data/studio/database/atlas.sqlite').exec('PRAGMA user_version=999')",
  ]);
  assert.throws(
    () => compose([...cli, "engine", "backup", "/data/studio/backups/after"]),
    /Unsupported Studio database version/,
  );
  env.ATLAS_PRIVATE_VOLUME = recovered;
  compose([
    ...cli,
    "-v",
    privateVolume + ":/source:ro",
    "engine",
    "restore",
    "/source/backups/before",
    "/data/studio",
  ]);
  engine = await start("engine");
  author = await editor();
  assert.deepEqual(await author.request(map), draft);
  assert.equal((await author.request(map + "/editions")).editions.length, 1);
  assert.deepEqual(await catalog(), active);
  await author.request(map + "/withdraw", { base: 2, previous: snapshot });
  assert.deepEqual(await catalog(), []);
  assert.equal((await requestHttp(url("maps/" + snapshot + "/map.json"))).status, 404);
  stop(author);
  stop(live);
  stop(engine);
  console.log("Verified recovery into a clean volume and withdrawal on linux/" + arch + ".");
}

env.STUDIO_PORT = await studioPort();
build();
env.ATLAS_PRIVATE_VOLUME = privateVolume;
env.ATLAS_PUBLISHED_VOLUME = published;
env.ATLAS_PULL_POLICY = "never";
// A component-only push starts only that image, without pulling or building siblings.
function checkIsolated(service) {
  const ui = service !== "engine";
  const image = env["ATLAS_" + service.toUpperCase() + "_IMAGE"];
  const port = service === "public" ? 4176 : 4175;
  const container = docker(
    "run",
    "--rm",
    "-d",
    "--network",
    "none",
    "--read-only",
    "--tmpfs",
    "/tmp",
    ...(ui ? [] : ["--tmpfs", "/data/studio:uid=1000", "--tmpfs", "/data/published:uid=1000"]),
    image,
  );
  try {
    docker(
      "exec",
      container,
      "node",
      "-e",
      `
      const fs=require("node:fs"), assert=require("node:assert/strict");
      assert.equal(fs.existsSync("apps/server/dist/server.mjs"),${!ui});
      assert.equal(fs.existsSync("apps/engine/dist/map.js"),${!ui});
      assert.equal(fs.existsSync("apps/standalone/dist/index.html"),${service === "public"});
      assert.equal(fs.existsSync("apps/standalone/dist-studio/index.html"),${service === "studio"});
      const get = async (port,path) => {
        for(let i=0;i<60;i++){
          try {return (await fetch("http://127.0.0.1:"+port+path)).status}
          catch {await new Promise(r=>setTimeout(r,500))}
        }
        throw new Error("Unreachable service");
      };
      (async()=>{
        assert.equal(await get(${port},"/healthz"),204);
        assert.equal(await get(${port},"/"),${ui ? 200 : 404});
        if(${!ui}){
          assert.equal(await get(4176,"/api/v1/public/maps/catalog.json"),200);
          assert.equal(await get(4176,"/api/v1/private/session"),404);
          assert.equal(await get(4176,"/engine/v1/authoring.js"),404);
          assert.equal(await get(4175,"/api/v1/private/session"),200);
        }
      })().catch(error=>{console.error(error);process.exit(1)});
    `,
    );
  } finally {
    docker("stop", container);
  }
}
if (targets.length < 3) {
  for (const service of targets) checkIsolated(service);
  process.exit(0);
}
try {
  await exercise();
} catch (error) {
  for (const service of targets) {
    console.error(compose(["logs", "--no-color", "--tail", "40"], service));
  }
  throw error;
} finally {
  compose(["down"], "public");
  compose(["down"], "studio");
  compose(["down"]);
  // A restore uses a second private volume. Only remove volumes owned by this test project.
  const owned = docker(
    "volume",
    "ls",
    "-q",
    "--filter",
    "label=com.docker.compose.project=" + id + "-engine",
  ).split("\n");
  for (const volume of [privateVolume, published, recovered]) {
    if (owned.includes(volume)) docker("volume", "rm", volume);
  }
}
