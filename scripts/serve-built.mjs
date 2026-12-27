import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";
const mime = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".json": "application/json",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
};
function serve(roots, port) {
  createServer(async (req, res) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { Allow: "GET, HEAD" }).end();
      return;
    }
    try {
      const parts = decodeURIComponent(new URL(req.url, "http://localhost").pathname)
        .split("/")
        .filter(Boolean);
      const root = roots.get(parts.shift());
      if (!root) {
        res.writeHead(404).end();
        return;
      }
      let file = resolve(root, ...parts);
      if (!extname(file)) file = resolve(file, "index.html");
      if (!file.startsWith(root + sep)) {
        res.writeHead(403).end();
        return;
      }
      res.setHeader("Content-Type", mime[extname(file)] ?? "application/octet-stream");
      res.end(await readFile(file));
    } catch {
      res.writeHead(404).end();
    }
  }).listen(port, "127.0.0.1");
}
serve(new Map([["atlas", resolve("apps/standalone/dist")]]), 5175);
serve(new Map([["studio", resolve("apps/standalone/dist-studio")]]), 5176);
