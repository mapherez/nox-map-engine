import { randomBytes } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { BlockList, isIPv4 } from "node:net";
import { apiRoot, maxProjectBytes, privateApiRoot } from "../studio-api";
import { StudioError, type StudioStore } from "./store";
import type { Publisher } from "./publisher";
import { serveBrowserModule } from "./browser";
import { serveMapData } from "./maps";

const maxBody = maxProjectBytes + 1024;
const privateIPv4 = new BlockList();
privateIPv4.addSubnet("10.0.0.0", 8);
privateIPv4.addSubnet("172.16.0.0", 12);
privateIPv4.addSubnet("192.168.0.0", 16);

// Compose supplies the published port. Trust literal private IPv4 addresses on that
// port only. DNS names and HTTPS proxies still need an explicit origin.
function isLanOrigin(value: string, port?: number) {
  if (!port || !value.startsWith("http://")) return false;
  const host = value.slice(7).split(":")[0];
  if (value !== "http://" + host + (port === 80 ? "" : ":" + port)) return false;
  return host === "localhost" || host === "127.0.0.1" || (isIPv4(host) && privateIPv4.check(host));
}
const mapRoute =
  /^\/maps\/([a-f0-9-]{36})(?:\/(history|restore|editions|preview|publish|withdraw))?$/;

function respond(res: ServerResponse, status: number, data: unknown) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(data));
}

async function body(req: IncomingMessage) {
  const type = req.headers["content-type"]?.split(";")[0].trim();
  if (type !== "application/json" || req.headers["content-encoding"])
    throw new StudioError(415, "Expected JSON.");
  if (Number(req.headers["content-length"]) > maxBody)
    throw new StudioError(413, "Request too large.");
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBody) throw new StudioError(413, "Request too large.");
    chunks.push(chunk);
  }
  try {
    const data = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)),
    );
    if (data && typeof data === "object" && !Array.isArray(data))
      return data as Record<string, unknown>;
  } catch {
    /* Invalid UTF-8 or JSON */
  }
  throw new StudioError(400, "Invalid request.");
}

async function api(
  db: StudioStore,
  editions: Publisher,
  route: string,
  req: IncomingMessage,
  res: ServerResponse,
) {
  const match = route.match(mapRoute);
  if (req.method === "GET") {
    if (route === "/library") return respond(res, 200, db.catalog());
    if (match && !match[2]) return respond(res, 200, db.load(match[1]));
    if (match && match[2] === "history") return respond(res, 200, db.history(match[1]));
    if (match?.[2] === "editions") return respond(res, 200, editions.state(match[1]));
  }
  if (req.method === "POST") {
    if (match?.[2] === "preview")
      return respond(res, 201, await editions.preview(match[1], await body(req)));
    if (match?.[2] === "publish" || match?.[2] === "withdraw") {
      editions[match[2]](match[1], await body(req));
      return respond(res, 200, { ok: true });
    }
    if (route === "/worlds") return respond(res, 201, db.addWorld((await body(req)).name));
    if (route === "/maps") {
      const { project, worldId } = await body(req);
      return respond(res, 201, db.create(project, worldId));
    }
    if (match?.[2] === "restore") {
      const { base, revision } = await body(req);
      return respond(res, 200, db.restore(match[1], base, revision));
    }
  }
  if (req.method === "PUT" && match && !match[2]) {
    const { project, base } = await body(req);
    return respond(res, 200, db.save(match[1], base, project));
  }
  throw new StudioError(404, "Unknown Studio route.");
}

export function privateServer(
  db: StudioStore,
  editions: Publisher,
  extraOrigins: string[] = [],
  lanPort?: number,
  ui?: (res: ServerResponse, path: string) => void,
) {
  const origins = new Set(
    extraOrigins.map((value) => {
      const url = new URL(value);
      if (!/^https?:$/.test(url.protocol) || url.origin !== value)
        throw new Error("Use exact Studio origins, including the scheme and port.");
      return value;
    }),
  );
  const token = randomBytes(32).toString("hex");
  async function handle(req: IncomingMessage, res: ServerResponse) {
    const { host, origin } = req.headers;
    const site = req.headers["sec-fetch-site"];
    const port = req.socket.localPort;
    const trusted = (value: string) =>
      value === "http://127.0.0.1:" + port ||
      value === "http://localhost:" + port ||
      isLanOrigin(value, lanPort) ||
      origins.has(value);
    const writing = req.method === "POST" || req.method === "PUT";
    const navigation =
      req.method === "GET" &&
      req.headers["sec-fetch-mode"] === "navigate" &&
      req.headers["sec-fetch-dest"] === "document" &&
      !origin &&
      !req.url?.startsWith("/api/");
    if (
      !host ||
      (!trusted("http://" + host) && !trusted("https://" + host)) ||
      (!navigation && site && site !== "same-origin" && site !== "none") ||
      ((writing || origin !== undefined) &&
        (!origin || !trusted(origin) || new URL(origin).host !== host))
    )
      throw new StudioError(403, "Untrusted origin.");
    const path = req.url?.split("?")[0] ?? "";
    if (path.startsWith("/engine/v1/") && (req.method === "GET" || req.method === "HEAD"))
      return serveBrowserModule(res, path, "private");
    if (!writing && req.method !== "GET") throw new StudioError(405, "Method not allowed.");
    const v1 = path.startsWith(privateApiRoot + "/");
    if (v1 || (ui && path.startsWith(apiRoot + "/"))) {
      const route = path.slice(v1 ? privateApiRoot.length : apiRoot.length);
      // Session bootstrap has the same host and origin restrictions as the private page.
      if (v1 && req.method === "GET" && route === "/session") {
        return respond(res, 200, { token });
      }
      if (req.headers["x-atlas-session"] !== token) throw new StudioError(403, "Session expired.");
      if (v1 && req.method === "GET") {
        const review = route.match(/^\/reviews\/([a-f0-9-]{36})(\/maps\/.*)$/);
        if (review) return serveMapData(res, review[2], editions.view(review[1]));
      }
      return api(db, editions, route, req, res);
    }
    if (writing) throw new StudioError(405, "Method not allowed.");
    if (path === "/healthz") {
      res.writeHead(db.ready() ? 204 : 503);
      return res.end();
    }
    if (!ui) throw new StudioError(404, "Not found.");
    return ui(res, path);
  }
  const policy =
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; worker-src 'self' blob: data:; frame-ancestors 'none'; frame-src 'none'; base-uri 'none'; object-src 'none'";
  return createServer({ requestTimeout: 15000, headersTimeout: 10000 }, (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader("Content-Security-Policy", policy);
    void handle(req, res).catch((error) => {
      if (error instanceof StudioError) respond(res, error.status, { error: error.message });
      else if ((error as NodeJS.ErrnoException).code === "ENOENT")
        respond(res, 404, { error: "Asset not found." });
      else {
        console.error(
          "Studio request failed",
          error instanceof Error ? error.name : "Unknown error",
        );
        respond(res, 500, { error: "Studio storage unavailable." });
      }
    });
  });
}
