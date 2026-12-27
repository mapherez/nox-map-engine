import { defineConfig, lazyPlugins, type ViteDevServer, type Plugin } from "vite-plus";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";
import { localeHtml } from "../../scripts/locale-html.js";
import { en } from "./src/locales/en.js";
import { studio } from "./src/locales/studio.js";
const root = fileURLToPath(new URL(".", import.meta.url));
const names = ["core", "engine", "renderer-openlayers", "data-source-static", "controls"];
export default defineConfig(({ mode, command }) => {
  const authoring = mode === "studio";
  return {
    root,
    base: "./",
    appType: "mpa",
    publicDir: authoring ? false : "public",
    plugins: lazyPlugins(async () => [
      svelte({ configFile: false }),
      localeHtml(command === "serve" || authoring ? { ...en, ...studio } : en),
      {
        name: "atlas-client-boundary",
        apply: "build",
        generateBundle(_options, bundle) {
          for (const chunk of Object.values(bundle)) {
            if (chunk.type !== "chunk") continue;
            for (const id of chunk.moduleIds) {
              const path = id.replaceAll("\\", "/");
              if (/\/(?:apps\/engine|packages\/[^/]+\/src|node_modules\/ol)\//.test(path))
                this.error("Engine code bundled in a UI: " + id);
              if (authoring) {
                if (/\/(Viewer|Explorer)\.svelte$/.test(path))
                  this.error("Public UI bundled in Studio: " + id);
                continue;
              }
              if (
                /\/apps\/(?:server\/|studio-api\.ts|standalone\/(?:previews\/|src\/(?:studio\/|locales\/studio\.ts)))/.test(
                  path,
                )
              ) {
                this.error("Private module in public Viewer: " + id);
              }
            }
          }
        },
      } satisfies Plugin,
      {
        name: "synthetic-benchmark-tiles",
        configureServer(server: ViteDevServer) {
          server.middlewares.use("/benchmark/tiles", async (_req, res) => {
            try {
              res.setHeader("Content-Type", "image/png");
              res.end(
                await readFile(
                  fileURLToPath(new URL("./public/maps/local/benchmark-tile.png", import.meta.url)),
                ),
              );
            } catch {
              res.statusCode = 404;
              res.end();
            }
          });
        },
      },
    ]),
    resolve: {
      alias: {
        "@nox-map/browser": root + (command === "build" ? "src/runtime.ts" : "../engine/map.ts"),
        "@nox-map/authoring":
          root + (command === "build" ? "src/studio/authoring.ts" : "../engine/authoring.ts"),
        ...Object.fromEntries(
          names.map((name) => [
            `@nox-map/${name}`,
            fileURLToPath(new URL(`../../packages/${name}/src/index.ts`, import.meta.url)),
          ]),
        ),
      },
    },
    server: {
      host: "127.0.0.1",
      port: 5173,
      strictPort: true,
      fs: {
        allow: [fileURLToPath(new URL("../..", import.meta.url))],
        deny: [
          ".env",
          ".env.*",
          "*.{crt,pem}",
          "**/.git/**",
          "**/.atlas-data/**",
          "**/output/**",
          "**/*.sqlite*",
        ],
      },
    },
    build: {
      target: "es2022",
      outDir: authoring ? "dist-studio" : "dist",
      rolldownOptions: {
        input: root + (authoring ? "studio.html" : "index.html"),
      },
    },
  };
});
