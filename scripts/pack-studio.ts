import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { build } from "vite";
import { en as common } from "../apps/standalone/src/locales/en.js";
import { studio } from "../apps/standalone/src/locales/studio.js";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { readProject, writeProject } from "../packages/engine/src/authoring/world.js";

const [, , input, out] = process.argv;
if (!input || !out?.endsWith(".html"))
  throw new Error("Usage: npm run studio:pack -- project.atlas.json new-file.html");
const project = writeProject(readProject(JSON.parse(await readFile(input, "utf8"))));
const root = resolve("apps/standalone");
const en = { ...common, ...studio };
// Resolve the same workspace sources as the standalone viewer, without copying public/.
const result = await build({
  configFile: false,
  root,
  publicDir: false,
  plugins: [svelte({ configFile: false })],
  logLevel: "warn",
  resolve: {
    alias: {
      "@nox-map/browser": resolve("apps/engine/map.ts"),
      "@nox-map/authoring": resolve("apps/engine/authoring.ts"),
      ...Object.fromEntries(
        ["core", "engine", "controls", "data-source-static", "renderer-openlayers"].map((name) => [
          `@nox-map/${name}`,
          resolve(`packages/${name}/src/index.ts`),
        ]),
      ),
    },
  },
  build: {
    write: false,
    lib: { entry: resolve(root, "src/studio/main.ts"), formats: ["iife"], name: "NoxStudio" },
  },
});
const items = (Array.isArray(result) ? result : [result]).flatMap((result) => {
  if (!("output" in result)) throw new Error("Unexpected build mode");
  return result.output;
});
const code = items.find((i) => i.type === "chunk" && i.isEntry);
const css = items.find((i) => i.type === "asset" && i.fileName.endsWith(".css"));
if (code?.type !== "chunk" || css?.type !== "asset" || items.length !== 2)
  throw new Error("The offline build requires one stylesheet and one script.");
const shell = await readFile(resolve(root, "studio.html"), "utf8");
const html = shell
  .replace(/%locale\.(\w+)%/g, (_, key: keyof typeof en) => {
    const label = en[key];
    if (typeof label !== "string") throw new Error("Unknown locale key");
    return label.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");
  })
  .replace("</head>", () => `<style>${Buffer.from(css.source).toString("utf8")}</style></head>`)
  .replace(
    'id="embedded-project"></script>',
    () => `id="embedded-project">${JSON.stringify(project).replaceAll("<", "\\u003c")}</script>`,
  )
  .replace(
    '<script type="module" src="./src/studio/main.ts"></script>',
    () => `<script>${code.code.replaceAll(/<\/script/gi, "<\\/script")}</script>`,
  );
if (html.includes('src="./src/') || html.includes('id="embedded-project"></script>'))
  throw new Error("Unexpected Studio template.");
await writeFile(out, html, { flag: "wx" });
console.log(`Offline project saved to ${out}`);
