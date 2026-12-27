import type { ServerResponse } from "node:http";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Serve the same map module on both listeners, independently of any UI.
// Only exact filenames can resolve to disk, even if a private build is present.
export function serveBrowserModule(
  res: ServerResponse,
  route: string,
  access: "public" | "private",
) {
  const name = route.slice("/engine/v1/".length);
  if (
    name !== "map.js" &&
    name !== "map.css" &&
    !(access === "private" && name === "authoring.js")
  ) {
    res.writeHead(404);
    return res.end();
  }
  const bytes = readFileSync(resolve("apps/engine/dist", name));
  res.writeHead(200, {
    "Content-Type": name === "map.css" ? "text/css" : "text/javascript",
    "Content-Length": bytes.length,
  });
  res.end(bytes);
}
