import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { backupStudio, restoreStudio } from "./backup";
import { privateServer } from "./http";
import { publicPort, publicServer } from "./public";
import { serveStudio } from "../standalone/files";
import { openStudio } from "./store";
import { maxProjectBytes } from "../studio-api";
import { isMainThread } from "node:worker_threads";
import { publisher } from "./publisher";
import { runRenderer } from "./render";

declare const ATLAS_HEADLESS: boolean;

function privatePath(input: string) {
  function canonical(file: string): string {
    return existsSync(file)
      ? realpathSync(file)
      : join(canonical(dirname(file)), relative(dirname(file), file));
  }
  const path = canonical(resolve(input));
  for (const dir of ["apps", "packages", ".git", "node_modules"]) {
    const folder = canonical(resolve(dir));
    if (path === folder || path.startsWith(folder + sep))
      throw new Error("Keep private Studio data outside code, builds and static directories.");
  }
  if (path === realpathSync(".")) throw new Error("Choose a dedicated Studio data directory.");
  return path;
}

function main() {
  const [command, arg, destination] = process.argv.slice(2);
  const root = privatePath(process.env.ATLAS_DATA_DIR || ".atlas-data");
  if (command === "backup") {
    const target = privatePath(
      arg ?? join(root, "backups", new Date().toISOString().replaceAll(":", "-")),
    );
    backupStudio(root, target);
    console.log("Verified Studio backup", target);
    return;
  }
  if (command === "restore") {
    if (!arg || !destination) throw new Error("Provide a backup and an empty destination.");
    restoreStudio(privatePath(arg), privatePath(destination));
    console.log("Verified restored Studio", destination);
    return;
  }
  if (command === "import") {
    if (!arg || statSync(arg).size > maxProjectBytes)
      throw new Error("Choose an Atlas project under 8 MiB.");
    const project = JSON.parse(readFileSync(arg, "utf8"));
    const store = openStudio(root);
    try {
      const map = store.create(project, destination);
      console.log("Imported a private copy", "/?map=" + map.id);
    } finally {
      store.close();
    }
    return;
  }
  if ((ATLAS_HEADLESS || command !== "serve") && command !== "engine")
    throw new Error("Choose engine, serve, import, backup or restore.");
  const host = process.env.ATLAS_BIND_HOST || "127.0.0.1";
  const port = Number(process.env.ATLAS_STUDIO_PORT || 4175);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid Studio port.");
  const lanPort = process.env.ATLAS_STUDIO_LAN_PORT
    ? Number(process.env.ATLAS_STUDIO_LAN_PORT)
    : undefined;
  if (lanPort !== undefined && (!Number.isInteger(lanPort) || lanPort < 1 || lanPort > 65535))
    throw new Error("Invalid Studio LAN port.");
  const origins = (process.env.ATLAS_STUDIO_ORIGINS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (command === "engine" && host === "127.0.0.1")
    origins.push("http://127.0.0.1:4275", "http://localhost:4275");
  const published = privatePath(process.env.ATLAS_PUBLISHED_DIR || join(root, "published"));
  if (
    root === published ||
    root.startsWith(published + sep) ||
    ["assets", "imports", "database", "backups"].some((dir) =>
      (published + sep).startsWith(join(root, dir) + sep),
    )
  )
    throw new Error("Choose a separate published directory.");
  // Engine mode serves APIs and browser modules. The existing Studio command mounts the UI
  // on the same private API and leaves the public listener to atlas:serve.
  const readerPort = command === "engine" ? publicPort() : undefined;
  if (readerPort === port) throw new Error("Private and public APIs require separate ports.");
  const reader = readerPort
    ? publicServer(published, process.env.ATLAS_BASE_PATH || "/")
    : undefined;
  const store = openStudio(root);
  const writer = privateServer(
    store,
    publisher(store, root, published),
    origins,
    lanPort,
    !ATLAS_HEADLESS && command === "serve" ? serveStudio : undefined,
  );
  writer.once("close", () => store.close());
  function stop() {
    reader?.close();
    writer.close();
  }
  function fail(error: Error) {
    console.error(error.message);
    process.exitCode = 1;
    stop();
  }
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, stop);
  writer.once("error", fail);
  reader?.once("error", fail);
  // Docker gives each listener its own network alias. Never listen on both bridges.
  writer.listen(port, process.env.ATLAS_PRIVATE_HOST || host, () => {
    const name = reader ? "Private Engine API" : "Private Studio";
    console.log(name + " listening at http://" + host + ":" + port);
    if (reader && readerPort)
      reader.listen(readerPort, process.env.ATLAS_PUBLIC_HOST || host, () =>
        console.log("Public Engine API listening at http://" + host + ":" + readerPort),
      );
  });
}

try {
  if (isMainThread) main();
  else await runRenderer();
} catch (error) {
  console.error(error instanceof Error ? error.message : "Studio failed.");
  process.exitCode = 1;
}
