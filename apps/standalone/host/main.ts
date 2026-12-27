import {
  createServer,
  request,
  type IncomingHttpHeaders,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { serveStudio, serveViewer } from "../files";

// One fixed role and one upstream per build. No project files or DB access here.
declare const ATLAS_UI: "studio" | "public";
const studio = ATLAS_UI === "studio";
const port = Number(process.env.ATLAS_UI_PORT || (studio ? 4275 : 4276));
const prefix = studio ? "" : (process.env.ATLAS_BASE_PATH || "/").replace(/\/$/, "");
const upstream = new URL(
  process.env.ATLAS_ENGINE_URL || (studio ? "http://127.0.0.1:4175" : "http://127.0.0.1:4176"),
);
if (
  upstream.protocol !== "http:" ||
  upstream.username ||
  upstream.password ||
  upstream.search ||
  upstream.hash ||
  !/^(?:\/[a-zA-Z0-9_-]+)*\/?$/.test(upstream.pathname) ||
  !/^(?:\/[a-zA-Z0-9_-]+)*$/.test(prefix)
)
  throw new Error("Invalid Engine URL or public base path.");
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid UI port.");

function forward(req: IncomingMessage, res: ServerResponse, route: string) {
  const headers: IncomingHttpHeaders = {};
  if (studio) {
    // The private Engine validates the original browser origin and session.
    for (const name of [
      "host",
      "origin",
      "sec-fetch-site",
      "sec-fetch-mode",
      "sec-fetch-dest",
      "x-atlas-session",
      "content-type",
      "content-length",
      "content-encoding",
    ]) {
      const value = req.headers[name];
      if (value !== undefined) headers[name] = value;
    }
  }
  const proxy = request(
    upstream,
    {
      method: req.method,
      path: upstream.pathname.replace(/\/$/, "") + route,
      headers,
      timeout: 85000,
    },
    (reply) => {
      res.statusCode = reply.statusCode ?? 502;
      for (const key of ["content-type", "content-length", "allow"]) {
        const value = reply.headers[key];
        if (value !== undefined) res.setHeader(key, value);
      }
      reply.on("error", () => res.destroy());
      reply.pipe(res);
    },
  );
  proxy.on("timeout", () => proxy.destroy(new Error("Engine timeout")));
  proxy.on("error", () => {
    if (res.headersSent) return res.destroy();
    res.writeHead(503).end();
  });
  res.on("close", () => proxy.destroy());
  req.on("error", () => proxy.destroy());
  req.pipe(proxy);
}

const server = createServer({ requestTimeout: 15000, headersTimeout: 10000 }, (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; frame-ancestors 'none'; frame-src 'none'; base-uri 'none'; object-src 'none'" +
      (studio ? "; worker-src 'self' blob: data:" : ""),
  );
  const read = req.method === "GET" || req.method === "HEAD";
  const url = req.url ?? "";
  const path = url.split("?")[0];
  if (!read && !(studio && (req.method === "POST" || req.method === "PUT")))
    return res.writeHead(405).end();
  if (read && path === "/healthz") return res.writeHead(204).end();
  if (read && prefix && path === prefix)
    return res.writeHead(308, { Location: prefix + "/" + url.slice(path.length) }).end();
  if (!path.startsWith(prefix + "/")) return res.writeHead(404).end();
  const route = path.slice(prefix.length);
  if (route.startsWith(studio ? "/api/v1/private/" : "/api/v1/public/"))
    return forward(req, res, route);
  if (!read) return res.writeHead(405).end();
  if (
    route === "/engine/v1/map.js" ||
    route === "/engine/v1/map.css" ||
    (studio && route === "/engine/v1/authoring.js")
  )
    return forward(req, res, route);
  if (!studio && route.startsWith("/maps/")) return forward(req, res, "/api/v1/public" + route);
  try {
    if (studio) serveStudio(res, route);
    else serveViewer(res, route);
  } catch (error) {
    res.writeHead((error as NodeJS.ErrnoException).code === "ENOENT" ? 404 : 503).end();
  }
});
server.listen(port, process.env.ATLAS_BIND_HOST || "127.0.0.1", () =>
  console.log("Atlas", ATLAS_UI, "listening on", port),
);
for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => server.close());
