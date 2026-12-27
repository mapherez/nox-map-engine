<script lang="ts">
  import { tick } from "svelte";
  import {
    type MapEngine,
    type MapSummary,
    type Entity,
    type ContentRef,
    renderEntityDetails,
  } from "@nox-map/browser";
  import { en } from "./locales/en";
  import type { ViewerOptions } from "./viewer";
  import MapCanvas from "./MapCanvas.svelte";
  import Explorer from "./Explorer.svelte";
  import MapTools from "./MapTools.svelte";
  import { mountRuler } from "./ruler";

  let { dataSource, gestures }: ViewerOptions = $props();
  let engine = $state.raw<MapEngine>();
  let catalog = $state.raw<readonly MapSummary[]>([]);
  let map = $state.raw<ReturnType<MapEngine["getMap"]>>();
  let layers = $state.raw<ReturnType<MapEngine["getLayers"]>>([]);
  let entities = $state.raw<Entity[]>([]);
  let selected = $state.raw<Entity>();
  let cluster = $state.raw<readonly Entity[]>([]);
  let loading = $state(true);
  let unavailable = $state(false);
  let coordinates = $state("—");
  let message = $state("");
  let shareUrl = $state("");
  let shareField = $state<HTMLInputElement>();
  let timer: ReturnType<typeof setTimeout>;
  let attribution = $derived(
    [...new Set(map?.sources.map((s) => s.attribution).filter(Boolean))].join(" · "),
  );

  function notify(text: string) {
    clearTimeout(timer);
    shareUrl = "";
    message = text;
    timer = setTimeout(() => (message = ""), 5500);
  }
  function save(push: boolean) {
    if (!engine || loading || !map) return;
    const hash = engine.serializeViewState();
    if (hash !== location.hash) history[push ? "pushState" : "replaceState"](null, "", hash);
  }
  async function share() {
    save(false);
    const url = location.href;
    const active = engine;
    try {
      await navigator.clipboard.writeText(url);
      if (engine === active) notify(en.linkCopied);
    } catch {
      if (engine !== active) return;
      clearTimeout(timer);
      message = "";
      shareUrl = url;
      await tick();
      shareField?.select();
    }
  }
  function openContent(ref: ContentRef) {
    if (ref.type !== "url") return notify(en.externalReference(ref.title ?? ref.ref));
    try {
      const url = new URL(ref.ref);
      if (["http:", "https:"].includes(url.protocol))
        window.open(url.href, "_blank", "noopener,noreferrer");
      else notify(en.unsupportedLink);
    } catch {
      notify(en.invalidReference);
    }
  }
  async function load(id: string, push = true) {
    const active = engine;
    if (!active) return;
    try {
      await active.loadMap(id);
      if (active === engine) save(push);
    } catch (error) {
      if (active === engine && (error as Error).name !== "AbortError") {
        notify((error as Error).message);
      }
    }
  }
  function connect(instance: MapEngine, container: HTMLDivElement, signal: AbortSignal) {
    engine = instance;
    const ruler = mountRuler(instance, signal, container.parentElement!);
    const report = (error: Error) => {
      if (!signal.aborted && error.name !== "AbortError") notify(error.message);
    };
    instance.on("loadingchange", (event) => (loading = event.loading));
    instance.on("mapchange", () => {
      unavailable = false;
      map = instance.getMap();
      entities = instance.getEntities();
      layers = instance.getLayers();
    });
    instance.on("viewchange", ({ camera, settled }) => {
      if (!settled) return;
      coordinates = en.coordinates(camera.center, camera.zoom);
      save(false);
    });
    instance.on("layerchange", () => {
      layers = instance.getLayers();
      save(false);
    });
    instance.on("entitieschange", () => (entities = instance.getEntities()));
    instance.on("warning", (event) => notify(event.message));
    instance.on("clusteractivate", ({ entities: members }) => {
      if (members.every((e) => JSON.stringify(e.geometry) === JSON.stringify(members[0].geometry)))
        cluster = members;
    });
    instance.on("contentactivate", ({ content }) => openContent(content));

    // Browsers can send both events for one history traversal.
    let restoring: string | undefined;
    async function restore() {
      const hash = location.hash;
      if (!hash.includes("noxMap=") || hash === restoring) return;
      restoring = hash;
      try {
        await instance.applyViewState(hash);
      } catch (error) {
        if (!map && !signal.aborted) unavailable = true;
        report(error as Error);
      } finally {
        if (restoring === hash) restoring = undefined;
      }
    }
    window.addEventListener("popstate", restore, { signal });
    window.addEventListener("hashchange", restore, { signal });
    void dataSource
      .listMaps({ signal })
      .then((maps) => {
        if (signal.aborted) return;
        catalog = maps;
        loading = false;
        if (maps.length && location.hash.includes("noxMap=")) return restore();
        if (maps[0]) return load(maps[0].mapId, false);
        notify(en.emptyCatalog);
      })
      .catch(report);
    const dev = window as Window & { noxEngine?: MapEngine };
    if (import.meta.env.DEV) dev.noxEngine = instance;
    return () => {
      if (import.meta.env.DEV && dev.noxEngine === instance) delete dev.noxEngine;
      engine = undefined;
      clearTimeout(timer);
      ruler.destroy();
    };
  }
  // Keep the package's accessible details, distance and content actions in one renderer.
  function details(node: HTMLElement, entity: Entity) {
    node.replaceChildren(renderEntityDetails(engine!, entity));
  }
</script>

<svelte:head><title>{map ? en.mapPageTitle(map.title) : en.pageTitle}</title></svelte:head>
<a class="skip-link" href="#map">{en.skipToMap}</a>
<header class="app-header">
  <a class="brand" href="./" aria-label={en.home}
    ><span class="brand-mark" aria-hidden="true">{en.brandMark}</span><span
      >{en.brandName} <strong>{en.brandAtlas}</strong></span
    ></a
  >
  <span class="header-rule" aria-hidden="true"></span><span class="header-caption"
    >{en.headerCaption}</span
  >
  <button id="share" type="button" class="share-button" disabled={!map} onclick={share}
    >{en.shareLocation} <span aria-hidden="true">↗</span></button
  >
</header>
<main class="workspace">
  <Explorer
    {engine}
    {catalog}
    current={map?.mapId}
    {loading}
    {layers}
    {entities}
    {selected}
    choose={load}
  />
  <section class="map-stage" aria-label={en.mapView}>
    <MapCanvas
      id="map"
      description="map-help"
      controls
      {dataSource}
      {gestures}
      onready={connect}
      onerror={(error) => notify(en.loadError(error.message))}
      onselect={({ entity, cause }) => {
        selected = entity;
        cluster = [];
        if (cause !== "restore") save(true);
      }}
    />
    <div class="map-title">
      <span class="eyebrow">{en.yourView}</span>
      <h2 id="map-title">
        {map?.title ??
          (unavailable
            ? en.unavailableEdition
            : !loading && !catalog.length
              ? en.noEditions
              : en.openingMap)}
      </h2>
      <span id="map-subtitle"
        >{map
          ? map.coordinateSystem.kind === "local"
            ? en.localCoordinates
            : en.geographicCoordinates
          : ""}</span
      >
    </div>
    {#if unavailable && !map}<a class="current-atlas" href="./">{en.latestEdition}</a>{/if}
    <MapTools {coordinates} {attribution} disabled={!map} />
    <aside
      id="details-panel"
      class="details-panel"
      aria-label={en.entityDetails}
      hidden={!selected && !cluster.length}
    >
      <button
        id="close-details"
        type="button"
        class="close-button"
        aria-label={en.closeDetails}
        onclick={() => {
          cluster = [];
          engine?.clearSelection();
        }}>×</button
      >
      {#if cluster.length}
        <div id="details">
          <h2>{en.chooseEntity}</h2>
          {#each cluster as item (item.id)}<button onclick={() => engine?.selectEntity(item.id)}
              >{item.label ?? item.id}</button
            >{/each}
        </div>
      {:else if selected}
        {#key selected}<div id="details" use:details={selected}></div>{/key}
      {/if}
    </aside>
    <div id="message" class="message" role="status" hidden={!message && !shareUrl}>
      {#if shareUrl}<input
          readonly
          value={shareUrl}
          aria-label={en.shareLink}
          bind:this={shareField}
        />{:else}{message}{/if}
    </div>
  </section>
</main>
