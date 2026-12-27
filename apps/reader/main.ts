import { resolve } from "node:path";
import { publicPort, publicServer } from "../server/public";
import { serveViewer } from "../standalone/files";

// Compatibility entry for the read-only container. It never imports the private store.
const root = resolve(process.env.ATLAS_PUBLISHED_DIR || ".atlas-data/published");
const host = process.env.ATLAS_BIND_HOST || "127.0.0.1";
const port = publicPort();
const base = process.env.ATLAS_BASE_PATH || "/";
const server = publicServer(root, base, serveViewer);
server.listen(port, host, () =>
  console.log("Published Atlas listening at http://" + host + ":" + port + base),
);
for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => server.close());
