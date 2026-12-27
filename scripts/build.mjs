import { build } from "vite";
import { readFile, writeFile, copyFile, mkdir, rename, readdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
const flags = process.argv.slice(2);
const services = flags.includes("--services");
const targets = flags.filter((flag) => flag !== "--services");
if (
  targets.length > 1 ||
  (targets.length && !["--studio", "--public", "--engine", "--standalone"].includes(targets[0]))
)
  throw new Error("Choose --studio, --public, --engine or --standalone.");
const all = !targets.length;
const engine = all || targets.includes("--engine");
const standalone = targets.includes("--standalone");
const studio = all || targets.includes("--studio");
const reader = all || targets.includes("--public") || standalone;
const packages = !engine
  ? []
  : services
    ? ["core", "data-source-static"]
    : ["core", "data-source-static", "renderer-openlayers", "engine", "controls", "cli"];
for (const name of packages) {
  const root = resolve("packages", name);
  const pkg = JSON.parse(await readFile(resolve(root, "package.json"), "utf8"));
  await build({
    configFile: false,
    root,
    logLevel: "warn",
    build: {
      lib: { entry: resolve(root, "src/index.ts"), formats: ["es"], fileName: () => "index.js" },
      sourcemap: true,
      minify: false,
      rolldownOptions: {
        external: (id) =>
          Object.keys(pkg.dependencies ?? {}).some(
            (dep) => id === dep || id.startsWith(`${dep}/`),
          ) || id.startsWith("node:"),
      },
    },
  });
  if (services) continue;
  const config = {
    extends: "../../tsconfig.json",
    compilerOptions: {
      paths: {},
      noEmit: false,
      declaration: true,
      emitDeclarationOnly: true,
      rootDir: "./src",
      outDir: "./dist",
    },
    include: ["src/**/*.ts"],
    exclude: ["src/**/*.test.ts"],
  };
  const configPath = resolve(root, "tsconfig.build.json");
  await writeFile(configPath, JSON.stringify(config, null, 2) + "\n");
  execFileSync(process.execPath, ["node_modules/typescript/bin/tsc", "-p", configPath], {
    stdio: "inherit",
  });
  if (name === "engine" || name === "controls")
    await copyFile(resolve(root, "src/style.css"), resolve(root, "dist/style.css"));
  if (name === "cli")
    await writeFile(
      resolve(root, "dist/bin.js"),
      '#!/usr/bin/env node\nimport { run } from "./index.js";\nrun(process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 1; });\n',
    );
  console.log(`Built @nox-map/${name}`);
}

// UI-only builds never compile the Engine or copy its runtime modules.
const sdk = resolve("apps/engine/dist");
async function browserModule(name, outDir) {
  await build({
    configFile: false,
    root: resolve("apps/engine"),
    publicDir: false,
    resolve: {
      alias: Object.fromEntries(
        ["core", "engine", "renderer-openlayers", "data-source-static", "controls"].map((pkg) => [
          `@nox-map/${pkg}`,
          resolve("packages", pkg, "src/index.ts"),
        ]),
      ),
    },
    build: {
      target: "es2022",
      outDir,
      emptyOutDir: name === "map",
      lib: {
        entry: resolve("apps/engine", name + ".ts"),
        formats: ["es"],
        fileName: () => name + ".js",
        cssFileName: name,
      },
    },
  });
}

if (engine) {
  await browserModule("map", sdk);
  await browserModule("authoring", sdk);
}

// Offline distributions have no HTTP Engine. Service builds never copy the SDK into a UI.
async function offlineModules(folder, files) {
  if (services || !all) return;
  const target = resolve("apps/standalone", folder, "engine/v1");
  await mkdir(target, { recursive: true });
  for (const file of files) await copyFile(resolve(sdk, file), resolve(target, file));
}

async function host(role) {
  await build({
    configFile: false,
    root: resolve("apps/standalone/host"),
    publicDir: false,
    define: { ATLAS_UI: JSON.stringify(role) },
    build: {
      target: "node24",
      emptyOutDir: false,
      lib: {
        entry: resolve("apps/standalone/host/main.ts"),
        formats: ["es"],
        fileName: () => role + ".mjs",
      },
      rolldownOptions: { external: (id) => id.startsWith("node:") },
    },
  });
}

const configFile = resolve("apps/standalone/vite.config.ts");
if (reader) {
  await build({ configFile, ...((all && !services) || standalone ? {} : { publicDir: false }) });
  // Vite copies public/ verbatim. Reject authoring inputs even if placed there by accident.
  for (const path of await readdir("apps/standalone/dist", { recursive: true })) {
    if (
      path !== "index.html" &&
      /(^|[\\/])(previews|dist-studio|studio)([\\/]|$)|\.(html?|atlas\.json|gpkg|sqlite3?|db|map|zip)$/i.test(
        path,
      )
    ) {
      throw new Error("Unexpected file in public Viewer: " + path);
    }
  }

  if (standalone) await browserModule("map", resolve("apps/standalone/dist/engine/v1"));
  else await offlineModules("dist", ["map.js", "map.css"]);
  if (!standalone) await host("public");
  if (all)
    await build({
      configFile: false,
      root: resolve("apps/reader"),
      publicDir: false,
      build: {
        target: "node24",
        minify: false,
        lib: {
          entry: resolve("apps/reader/main.ts"),
          formats: ["es"],
          fileName: () => "reader.mjs",
        },
        rolldownOptions: { external: (id) => id.startsWith("node:") },
      },
    });
}
if (studio) {
  await build({ configFile, mode: "studio" });
  await rename("apps/standalone/dist-studio/studio.html", "apps/standalone/dist-studio/index.html");

  await offlineModules("dist-studio", ["map.js", "map.css", "authoring.js"]);
  await host("studio");
}
if (engine) {
  await build({
    configFile: false,
    define: { ATLAS_HEADLESS: JSON.stringify(services || !all) },
    root: resolve("apps/server"),
    publicDir: false,
    build: {
      target: "node24",
      minify: false,
      lib: { entry: resolve("apps/server/main.ts"), formats: ["es"], fileName: () => "server.mjs" },
      rolldownOptions: { external: (id) => id.startsWith("node:") || id === "sharp" },
    },
  });
}
