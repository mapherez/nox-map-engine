import {
  privateApiRoot,
  type Catalog,
  type AtlasWorld,
  type Revision,
  type MapInfo,
  type SavedMap,
  type PublishingState,
  type Selection,
  type Review,
} from "../../../studio-api";
import { writeProject, type World } from "@nox-map/authoring";
import { StaticHttpDataSource } from "@nox-map/browser";

export async function getSession(signal = AbortSignal.timeout(15000)): Promise<string> {
  const response = await fetch(privateApiRoot + "/session", {
    mode: "same-origin",
    redirect: "error",
    cache: "no-store",
    signal,
  });
  if (!response.ok) throw new Error("Studio session unavailable.");
  const { token } = await response.json();
  if (typeof token !== "string" || !token) throw new Error("Invalid Studio session.");
  return token;
}

export class Conflict extends Error {}

export function studioClient(session: string, signal: AbortSignal) {
  async function authorized(url: string, timeout: AbortSignal, data?: unknown, method = "POST") {
    const send = () =>
      fetch(url, {
        method: data ? method : "GET",
        mode: "same-origin",
        // Firefox and WebKit otherwise send Origin: null on writes under no-referrer.
        referrerPolicy: "same-origin",
        redirect: "error",
        cache: "no-store",
        headers: {
          "X-Atlas-Session": session,
          ...(data ? { "Content-Type": "application/json" } : {}),
        },
        body: data ? JSON.stringify(data) : undefined,
        signal: timeout,
      });
    const attempted = session;
    const response = await send();
    if (response.status !== 403) return response;
    // A restart invalidates the session. Only retry a request rejected before a write.
    const next = await getSession(timeout);
    if (next === attempted) return response;
    session = next;
    return send();
  }

  async function request<T>(path: string, data?: unknown, method = "POST"): Promise<T> {
    const timeout = AbortSignal.any([
      signal,
      AbortSignal.timeout(path.endsWith("/preview") ? 75000 : 15000),
    ]);
    const response = await authorized(privateApiRoot + path, timeout, data, method);
    if (response.status === 409) throw new Conflict();
    if (!response.ok) throw new Error("Studio request failed.");
    return response.json();
  }
  return {
    catalog: () => request<Catalog>("/library"),
    editions: (id: string) => request<PublishingState>("/maps/" + id + "/editions"),
    preview: (
      map: MapInfo,
      previous: string | null,
      action: { selection: Selection } | { restore: string },
    ) =>
      request<Review>("/maps/" + map.id + "/preview", { base: map.revision, previous, ...action }),
    reviewSource(ticket: string) {
      if (!/^[a-f0-9-]{36}$/.test(ticket)) throw new Error("Invalid review.");
      const base = new URL(privateApiRoot + "/reviews/" + ticket + "/maps/", location.origin);
      return new StaticHttpDataSource({
        catalogUrl: new URL("catalog.json", base).href,
        request: async (url, loadSignal) => {
          // A URL in a snapshot must never forward the session to a different resource.
          const resource = new URL(url);
          if (resource.origin !== base.origin || !resource.pathname.startsWith(base.pathname))
            throw new Error("Invalid review asset.");
          return authorized(
            resource.href,
            AbortSignal.any([signal, loadSignal, AbortSignal.timeout(30000)]),
          );
        },
      });
    },
    publish: (id: string, ticket: string) => request("/maps/" + id + "/publish", { ticket }),
    withdraw: (map: MapInfo, previous: string) =>
      request("/maps/" + map.id + "/withdraw", { base: map.revision, previous }),
    addWorld: (name: string) => request<AtlasWorld>("/worlds", { name }),
    load(id: string) {
      if (!/^[a-f0-9-]{36}$/.test(id)) throw new Error("Invalid map link.");
      return request<SavedMap>("/maps/" + id);
    },
    history: (id: string) => request<Revision[]>("/maps/" + id + "/history"),
    restore: (map: MapInfo, revision: number) =>
      request<SavedMap>("/maps/" + map.id + "/restore", { base: map.revision, revision }),
    create: (world: World, worldId?: string) =>
      request<MapInfo>("/maps", { project: writeProject(world), worldId }),
    save: (map: MapInfo, world: World) =>
      request<MapInfo>(
        "/maps/" + map.id,
        { project: writeProject(world), base: map.revision },
        "PUT",
      ),
  };
}
export type StudioClient = ReturnType<typeof studioClient>;
