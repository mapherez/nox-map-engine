import type { ServerResponse } from "node:http";
import { readFileSync } from "node:fs";
import { extname, join, resolve } from "node:path";

// Compatibility adapter for the two existing frontends. Map data lives in the Engine.
function serveBundle(res: ServerResponse, path: string, target: "dist" | "dist-studio") {
  const root = resolve("apps/standalone", target);
  if (path === "/" || path === "/index.html") {
    const html = readFileSync(join(root, "index.html"), "utf8");
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    return res.end(
      target === "dist-studio"
        ? html.replace("<head>", '<head><meta name="atlas-mode" content="studio">')
        : html,
    );
  }
  if (/^\/assets\/[a-zA-Z0-9_-]+\.(js|css)$/.test(path)) {
    const file = readFileSync(join(root, path));
    res.writeHead(200, {
      "Content-Type": extname(path) === ".js" ? "text/javascript" : "text/css",
    });
    return res.end(file);
  }
  res.writeHead(404);
  res.end();
}

export function serveViewer(res: ServerResponse, path: string) {
  if (path === "/config.json") {
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    return res.end(
      JSON.stringify({
        provider: "static-http",
        catalogUrl: "./api/v1/public/maps/catalog.json",
        watchCatalog: true,
      }),
    );
  }
  return serveBundle(res, path, "dist");
}

export function serveStudio(res: ServerResponse, path: string) {
  return serveBundle(res, path, "dist-studio");
}
