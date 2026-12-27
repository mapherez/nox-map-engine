import { createServer, type ServerResponse } from "node:http";
import { serveBrowserModule } from "./browser";
import { publishedMaps, readCatalog, serveMapData } from "./maps";

const publicRoot = "/api/v1/public";

function readerHeaders(res: ServerResponse) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
  );
}

export function publicPort() {
  const port = Number(process.env.ATLAS_VIEWER_PORT || 4176);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid Viewer port.");

  return port;
}

export function publicServer(
  root: string,
  base: string,
  viewer?: (res: ServerResponse, path: string) => void,
) {
  if (!/^(?:\/[a-zA-Z0-9_-]+)*\/?$/.test(base)) throw new Error("Invalid Viewer base path.");
  const prefix = base.replace(/\/$/, "");

  return createServer((req, res) => {
    readerHeaders(res);
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { Allow: "GET, HEAD" });
      res.end();
      return;
    }
    try {
      const url = req.url ?? "";
      const path = url.split("?")[0];
      if (path === "/healthz") {
        readCatalog(root);
        res.writeHead(204);
        return res.end();
      }
      if (viewer && prefix && path === prefix) {
        res.writeHead(308, { Location: prefix + "/" + url.slice(path.length) });
        return res.end();
      }
      if (!path.startsWith(prefix + "/")) {
        res.writeHead(404);
        return res.end();
      }

      const route = path.slice(prefix.length);
      if (route.startsWith("/engine/v1/")) return serveBrowserModule(res, route, "public");
      if (route.startsWith(publicRoot + "/")) {
        return serveMapData(res, route.slice(publicRoot.length), publishedMaps(root));
      }
      // Keep old /maps links working on the standalone reader.
      if (viewer) {
        if (route.startsWith("/maps/")) return serveMapData(res, route, publishedMaps(root));
        return viewer(res, route);
      }
      res.writeHead(404);
      res.end();
    } catch (error) {
      res.writeHead((error as NodeJS.ErrnoException).code === "ENOENT" ? 404 : 503);
      res.end();
    }
  });
}
