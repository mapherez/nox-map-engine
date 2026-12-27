import {
  MemoryDataSource,
  StaticHttpDataSource,
  parseViewState,
  serializeViewState,
  type MapDataSource,
  type StaticCatalog,
} from "@nox-map/browser";
import { startViewer } from "./viewer";
import { en as locale } from "./locales/en";
export type ProviderFactory = (
  config: Record<string, unknown>,
  baseUrl: URL,
) => MapDataSource | Promise<MapDataSource>;
/** Add backend factories here or inject them from an alternate application entry. */
export async function bootstrapViewer(
  providers: Record<string, ProviderFactory> = {},
): Promise<() => void> {
  const configUrl = new URL("./config.json", document.baseURI);
  const response = await fetch(configUrl);
  if (!response.ok) throw new Error(locale.configUnavailable);
  const config = (await response.json()) as Record<string, unknown>;
  // Author previews stay outside public/ so they aren't copied to a release.
  if (import.meta.env.DEV) {
    const preview = new URLSearchParams(location.search).get("preview");
    if (preview !== null) {
      if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(preview)) throw new Error(locale.invalidPreview);
      config.provider = "static-http";
      config.catalogUrl = `./previews/${preview}/catalog.json`;
    }
  }
  if (
    config.gestures !== undefined &&
    !["exclusive", "cooperative"].includes(config.gestures as string)
  )
    throw new Error(locale.invalidGestures);
  const registry: Record<string, ProviderFactory> = {
    "static-http": (settings, base) => {
      if (typeof settings.catalogUrl !== "string") throw new Error(locale.missingCatalogUrl);
      return new StaticHttpDataSource({ catalogUrl: new URL(settings.catalogUrl, base).href });
    },
    ...providers,
  };
  const name = typeof config.provider === "string" ? config.provider : "static-http";
  if (!Object.hasOwn(registry, name)) throw new Error(locale.unknownProvider(name));
  let dataSource = await registry[name](config, configUrl);
  if (import.meta.env.DEV && new URLSearchParams(location.search).has("benchmark")) {
    const { benchmarkSnapshot } = await import("../../../benchmarks/fixture");
    const source = new MemoryDataSource([benchmarkSnapshot()]);
    source.fetchAsset = async (ref, context) => {
      const res = await fetch(ref.uri, { signal: context.signal });
      if (!res.ok) throw new Error(locale.tileNotFound);
      return res.blob();
    };
    dataSource = source;
  }
  const options = {
    dataSource,
    gestures: config.gestures as "exclusive" | "cooperative" | undefined,
  };
  let stopViewer: () => void;
  const stopWatching =
    config.watchCatalog === true && typeof config.catalogUrl === "string"
      ? await watchCatalog(new URL(config.catalogUrl, configUrl), () => {
          stopViewer();
          stopViewer = startViewer(options);
        })
      : undefined;
  stopViewer = startViewer(options);
  return () => {
    stopWatching?.();
    stopViewer();
  };
}

// Only the live service opts in. A withdrawn edition should also leave open tabs.
async function watchCatalog(url: URL, refreshViewer: () => void) {
  const control = new AbortController();
  const { signal } = control;
  async function version() {
    const result = await fetch(url, { signal, cache: "no-store" });
    if (!result.ok) throw new Error(locale.configUnavailable);
    return result.text();
  }
  let current = await version();
  let checking = false;
  async function refresh() {
    if (checking || document.hidden) return;
    checking = true;
    try {
      const next = await version();
      if (next !== current && !signal.aborted) {
        const catalog = JSON.parse(next) as StaticCatalog;
        let hash = "";
        try {
          const { state } = parseViewState(location.hash);
          const item = catalog.maps.find((entry) => entry.mapId === state.mapId);
          if (item)
            hash =
              item.currentSnapshotId === state.snapshotId
                ? location.hash
                : serializeViewState({
                    version: 1,
                    mapId: item.mapId,
                    snapshotId: item.currentSnapshotId,
                  });
        } catch {
          /* No active map or an expired link. */
        }
        history.replaceState(null, "", location.pathname + location.search + hash);
        current = next;
        refreshViewer();
      }
    } catch {
      /* Retry after a temporary network outage. */
    } finally {
      checking = false;
    }
  }
  const timer = window.setInterval(refresh, 15000);
  window.addEventListener("pageshow", refresh, { signal });
  document.addEventListener("visibilitychange", refresh, { signal });
  return () => {
    clearInterval(timer);
    control.abort();
  };
}
