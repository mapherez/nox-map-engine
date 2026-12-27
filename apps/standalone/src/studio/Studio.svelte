<script lang="ts">
  import { tick } from "svelte";
  import {
    type MapEngine,
    formatDistance,
    isLineGeometry,
    measureLine,
    screenToCoordinate,
    type MapDataSource,
    type Position,
    type Entity,
  } from "@nox-map/browser";
  import { en as common } from "../locales/en";
  import { studio as en } from "../locales/studio";
  import MapCanvas from "../MapCanvas.svelte";
  import MapTools from "../MapTools.svelte";
  import { mountRuler } from "../ruler";
  import { mountSketch } from "./sketch";
  import {
    inkPaths,
    kinds,
    putShape,
    newWorld,
    readProject,
    validateWorld,
    writeProject,
    type World,
    type Shape,
    type Kind,
  } from "@nox-map/authoring";
  import { materials, snapshot, type Materials } from "./materials";
  import { printWorld } from "./print";
  import Library from "./Library.svelte";
  import ProjectLibrary from "./ProjectLibrary.svelte";
  import Publish from "./Publish.svelte";
  import { Persistence } from "./persistence.svelte";
  import { maxProjectBytes } from "../../../studio-api";
  import ProjectSettings from "./ProjectSettings.svelte";
  import FeatureForm from "./FeatureForm.svelte";

  let { embedded = "", session }: { embedded?: string; session?: string } = $props();
  let storage = $state.raw<Persistence>();
  let library = $state(false);
  let publishing = $state(false);
  let targetWorld: string | undefined;
  let requestedMap: string | undefined;
  let sidebar: HTMLElement;
  let fileInput: HTMLInputElement;
  let map: HTMLDivElement;
  let engine: MapEngine;
  let signal: AbortSignal;
  let sketch: ReturnType<typeof mountSketch>;
  let ruler: ReturnType<typeof mountRuler>;
  let cache: Materials | undefined;
  let source: MapDataSource;
  const dataSource: MapDataSource = {
    listMaps: (ctx) => source.listMaps(ctx),
    getSnapshot: (request, ctx) => source.getSnapshot(request, ctx),
    fetchAsset: (ref, ctx) => source.fetchAsset(ref, ctx),
  };

  let world = $state.raw<World>();
  let original = $state.raw<World>();
  let undo = $state.raw<World[]>([]);
  let redo = $state.raw<World[]>([]);
  let draft = $state.raw<Shape>();
  let selected = $state.raw<Shape>();
  let distance = $state<string>();
  let coordinates = $state("—");
  let rendering = $state(false);
  let busy = $derived(rendering || !!storage?.loading || !!storage?.saving);
  let blocked = $derived(storage?.failure === "save" || storage?.failure === "conflict");
  let savingImage = $state(false);
  let labels = $state(true);
  let elevation = $state(false);
  let canRemove = $state(false);
  let settings = $state<"new" | "edit">();
  let message = $state("");
  let downloaded = $state(false);
  let locked = $derived(busy || !!draft || blocked);
  let dirty = $derived(
    !!draft || world !== original || !!storage?.saving || (rendering && !storage?.loading),
  );
  let timer: number;
  function notify(text: string) {
    clearTimeout(timer);
    message = text;
    timer = window.setTimeout(() => (message = ""), 5000);
  }
  function report(error: unknown) {
    if (!signal.aborted) notify(error instanceof Error ? error.message : en.openError);
  }
  function setMode(value: boolean) {
    elevation = value;
    engine.setLayerVisibility("elevation", value);
  }
  function setLabels(value: boolean) {
    labels = value;
    for (const id of ["regions", "places"]) engine.setLayerVisibility(id, value);
  }
  function inspect(entity?: Entity) {
    selected = world?.features.find((f) => f.id === entity?.id);
    distance =
      entity && isLineGeometry(entity.geometry)
        ? formatDistance(measureLine(entity.geometry, engine.getMap().coordinateSystem))
        : undefined;
  }
  function select(f: Shape) {
    if (!f.name) return begin(f);
    setLabels(true);
    engine.selectEntity(f.id);
    if (kinds[f.kind] === "Point") {
      const p = engine.mapToScreen(f.points[0]);
      if (
        !p ||
        p[0] < 60 ||
        p[1] < 80 ||
        p[0] > map.clientWidth - 60 ||
        p[1] > map.clientHeight - 45
      )
        engine.focusEntity(f.id);
    } else if (kinds[f.kind] === "LineString") engine.focusEntity(f.id);
  }
  function position([x, y]: Position) {
    if (!world || !cache) return;
    if (x < 0 || y < 0 || x > world.width || y > world.height) {
      coordinates = "—";
      return;
    }
    const { width, height, metres } = cache.relief;
    const i = Math.min(width - 1, Math.floor((x / world.width) * width));
    const j = Math.min(height - 1, Math.floor((y / world.height) * height));
    coordinates = x.toFixed(1) + " / " + y.toFixed(1) + " km · " + metres[j * width + i] + " m";
  }

  type Change = "open" | "new" | "commit" | "undo" | "redo";
  async function apply(next: World, change: Change, parent?: string) {
    if (rendering || storage?.saving) return false;
    const previous = world;
    const before = source;
    rendering = true;
    try {
      validateWorld(next);
      if (
        change !== "open" &&
        new Blob([JSON.stringify(writeProject(next))]).size > maxProjectBytes
      )
        throw new Error(en.fieldLimit);
      const fresh = change === "open" || change === "new";
      const prepared = inkPaths(next);
      const result = await materials(prepared, signal, cache);
      signal.throwIfAborted();
      source = snapshot(
        prepared,
        result.relief,
        result.assets,
        map.clientWidth < 650,
        !fresh && elevation,
      );
      const resized =
        previous && (previous.width !== next.width || previous.height !== next.height);
      await engine.loadMap("studio", {
        initialView: fresh || resized ? undefined : engine.getState().camera,
      });
      signal.throwIfAborted();
      cache = result;
      if (fresh) {
        undo = [];
        redo = [];
        original = change === "open" ? next : undefined;
      } else if (previous) {
        if (change === "undo") {
          undo = undo.slice(0, -1);
          redo = [...redo, previous];
        } else {
          redo = change === "commit" ? [] : redo.slice(0, -1);
          undo = [...undo.slice(-29), previous];
        }
      }
      downloaded = false;
      world = next;
      setLabels(fresh || labels);
      setMode(!fresh && elevation);
      finish();
      if (fresh || resized) engine.fitBounds(undefined, 0);
      position(engine.getState().camera!.center);
      if (storage && change !== "open") {
        if (change === "new") storage.startMap(parent);
        rendering = false;
        if (await storage.save(next)) original = next;
      }
      return true;
    } catch (error) {
      source = before;
      report(error);
      return false;
    } finally {
      rendering = false;
    }
  }
  function step(forward: boolean) {
    if (locked) return;
    const next = (forward ? redo : undo).at(-1);
    if (next) void apply(next, forward ? "redo" : "undo");
  }
  // Browsers on an HTTP LAN can use getRandomValues even when randomUUID is unavailable.
  function featureId() {
    if (crypto.randomUUID) return crypto.randomUUID();
    return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
  }
  async function begin(f?: Shape) {
    ruler.finish();
    engine.clearSelection();
    draft = f
      ? structuredClone(f)
      : { id: featureId(), kind: "place", name: "", description: "", points: [] };
    await tick();
    if (signal.aborted || !draft) return;
    sketch.edit(draft);
    sidebar.scrollTop = 0;
    if (matchMedia("(max-width:720px)").matches) window.scrollTo(0, 0);
  }
  function changeKind(kind: Kind) {
    if (!draft) return;
    draft = { ...draft, kind, points: kinds[draft.kind] === kinds[kind] ? draft.points : [] };
    sketch.edit(draft);
  }
  function finish() {
    draft = undefined;
    sketch.edit();
  }
  function submit(feature: Shape, follow: boolean) {
    if (!world || busy) return;
    if (kinds[feature.kind] === "Point" && !feature.name) return notify(en.unnamedPoint);
    try {
      void apply(putShape(world, feature, follow), "commit");
    } catch (e) {
      report(e);
    }
  }
  function remove() {
    if (world)
      void apply(
        { ...world, features: world.features.filter((f) => f.id !== draft?.id) },
        "commit",
      );
  }
  function keydown(event: KeyboardEvent) {
    if (event.key === "Escape" && draft && !busy) finish();
    if (
      (event.ctrlKey || event.metaKey) &&
      event.key.toLowerCase() === "z" &&
      !settings &&
      !library &&
      !publishing &&
      !draft
    ) {
      event.preventDefault();
      step(event.shiftKey);
    }
  }
  function canReplace() {
    return !dirty || confirm(en.discard);
  }
  async function open() {
    const file = fileInput.files?.[0];
    fileInput.value = "";
    if (!file || locked) return;
    try {
      if (file.size > maxProjectBytes) throw new Error(en.fieldLimit);
      const parent = targetWorld;
      const next = readProject(JSON.parse(await file.text()));
      if (!signal.aborted && !locked && canReplace())
        await apply(next, storage ? "new" : "open", parent);
    } catch (e) {
      report(e);
    }
  }
  function save() {
    if (!world) return;
    const project = writeProject(world);
    const pretty = new Blob([JSON.stringify(project, null, 2)], { type: "application/json" });
    download(
      world,
      pretty.size <= maxProjectBytes
        ? pretty
        : new Blob([JSON.stringify(project)], { type: "application/json" }),
      ".atlas.json",
    );
    if (!storage) original = world;
    downloaded = true;
  }
  async function exportImage() {
    if (!cache || !world) return;
    const current = world;
    savingImage = true;
    try {
      const png = await printWorld(inkPaths(current), cache.relief, elevation, labels);
      if (!signal.aborted) {
        download(current, png, ".png");
        notify(en.download);
      }
    } catch (e) {
      report(e);
    } finally {
      savingImage = false;
    }
  }
  function download(world: World, blob: Blob, extension: string) {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download =
      (world.title.replace(/[^\p{L}\p{N}_-]+/gu, "-").toLowerCase() || "map") + extension;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }

  function create(parent: string | undefined, fromFile: boolean) {
    library = false;
    if (locked || (!fromFile && !canReplace())) return;
    targetWorld = parent;
    if (fromFile) fileInput.click();
    else settings = "new";
  }
  function openMap(id?: string, target?: number) {
    library = false;
    if (busy || !storage || (dirty && !confirm(en.reloadConfirm))) return;
    requestedMap = id;
    return storage.load(
      (data) => apply(data ? readProject(data.project) : starter(), "open"),
      id,
      target,
    );
  }
  function duplicate() {
    library = false;
    if (!world || !storage?.active) return;
    const title = world.title.slice(0, 100 - en.copy.length) + en.copy;
    void apply({ ...world, title }, "new", storage.active.worldId);
  }
  async function recover(copy: boolean) {
    if (!storage || !world || busy) return;
    if (await storage.save(world, copy)) {
      original = world;
      if (copy) {
        undo = [];
        redo = [];
      }
    }
  }
  function starter() {
    return newWorld(en.starter, 3000, 2000, 1117);
  }
  async function start() {
    if (embedded) return apply(readProject(JSON.parse(embedded)), "open");
    if (session) {
      storage = new Persistence(session, signal);
      return openMap(new URLSearchParams(location.search).get("map") ?? undefined);
    }
    if (import.meta.env.DEV) {
      const name = new URLSearchParams(location.search).get("draft");
      if (name) {
        if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(name)) throw new Error(common.invalidPreview);
        const response = await fetch("./previews/" + name + "/world.atlas.json", { signal });
        if (!response.ok) throw new Error(en.openError);
        const next = readProject(await response.json());
        if (!signal.aborted) return apply(next, "open");
        return;
      }
    }
    return apply(starter(), "open");
  }
  function connect(instance: MapEngine, container: HTMLDivElement, lifetime: AbortSignal) {
    engine = instance;
    map = container;
    signal = lifetime;
    const stage = map.parentElement!;
    ruler = mountRuler(engine, signal, stage);
    sketch = mountSketch(
      engine,
      stage.querySelector<SVGSVGElement>("#sketch")!,
      signal,
      notify,
      (value) => (canRemove = value),
    );
    map.addEventListener(
      "pointermove",
      (e) => {
        if (!world || busy || e.buttons) return;
        const camera = engine.getState().camera;
        if (!camera) return;
        const { left, top, width, height } = map.getBoundingClientRect();
        position(
          screenToCoordinate([e.clientX - left, e.clientY - top], camera, [width, height], {
            kind: "local",
            units: "km",
          }),
        );
      },
      { signal },
    );
    engine.on("viewchange", ({ camera, settled }) => {
      if (settled && !busy) position(camera.center);
    });
    void start().catch(report);
    return () => {
      ruler.destroy();
      clearTimeout(timer);
      cache = undefined;
    };
  }
</script>

<svelte:head><title>{world ? common.mapPageTitle(world.title) : en.studioTitle}</title></svelte:head
>
<svelte:window
  onkeydown={keydown}
  onbeforeunload={(e) => {
    if (dirty) e.preventDefault();
  }}
/>
<div class="studio" class:editing={!!draft} class:persistent={!!session}>
  <a class="skip-link" href="#map">{common.skipToMap}</a>
  <header class="studio-header">
    <span class="brand" id="home"
      ><span class="brand-mark" aria-hidden="true">{common.brandMark}</span>
      <span>{common.brandName} <strong>{common.brandAtlas}</strong></span></span
    >
    <span class="section-name">{en.studio}</span>
    <div class="history">
      <button
        id="undo"
        aria-label={en.undo}
        title={en.undo}
        disabled={locked || !undo.length}
        onclick={() => step(false)}>↶</button
      >
      <button
        id="redo"
        aria-label={en.redo}
        title={en.redo}
        disabled={locked || !redo.length}
        onclick={() => step(true)}>↷</button
      >
    </div>
    <span id="save-state" role="status"
      >{storage
        ? rendering
          ? en.projectLoading
          : storage.status(!!draft)
        : dirty
          ? en.edited
          : downloaded
            ? en.saved
            : en.localDraft}</span
    >
    <div class="actions">
      {#if storage}
        <button id="projects-button" disabled={locked} onclick={() => (library = true)}
          >{en.library}</button
        >
      {/if}
      <button id="new" disabled={locked} onclick={() => create(storage?.active?.worldId, false)}
        >{en.projectNew}</button
      >
      <input
        id="file"
        type="file"
        accept=".json,.geojson"
        hidden
        bind:this={fileInput}
        onchange={open}
      />
      <button id="open" disabled={locked} onclick={() => create(storage?.active?.worldId, true)}
        >{storage ? en.projectImport : en.projectOpen}</button
      >
      <button id="export" disabled={locked || !world || savingImage} onclick={exportImage}
        >{en.projectPng}</button
      >
      <button id="save" class:primary={!storage} disabled={busy || !!draft || !world} onclick={save}
        >{storage ? en.projectExport : en.projectSave}</button
      >
      {#if storage}
        <button
          id="publish"
          class="primary"
          disabled={locked || !storage.active || !!storage.failure}
          onclick={() => (publishing = true)}>{en.publish}</button
        >
      {/if}
    </div>
  </header>
  <main>
    <aside class="studio-panel" aria-label={common.exploreMaps} bind:this={sidebar}>
      {#if storage?.failure}
        <div class="save-problem" role="alert">
          {#if storage.failure === "load"}
            <p>{en.loadProblem}</p>
            <button disabled={busy} onclick={() => openMap(requestedMap)}>{en.retry}</button>
          {:else}
            <p>{storage.failure === "conflict" ? en.versionProblem : en.saveProblem}</p>
            {#if storage.failure === "save"}
              <button disabled={busy} onclick={() => recover(false)}>{en.retry}</button>
            {/if}
            {#if storage.active}
              <button disabled={busy} onclick={() => recover(true)}>{en.saveCopy}</button>
            {/if}
            <button disabled={busy} onclick={() => openMap(storage?.active?.id)}>{en.reload}</button
            >
          {/if}
        </div>
      {/if}
      <Library
        {world}
        busy={busy || blocked}
        persistent={!!session}
        worldName={storage?.active?.worldName}
        editing={!!draft}
        {selected}
        {distance}
        {select}
        {begin}
        settings={() => (settings = "edit")}
        dismiss={() => engine.clearSelection()}
      />
      {#if world && draft}
        <FeatureForm
          {world}
          {draft}
          {busy}
          {canRemove}
          {changeKind}
          {submit}
          {remove}
          cancel={finish}
          removeVertex={() => sketch.removeVertex()}
        />
      {/if}
    </aside>
    <section class="map-stage" aria-label={common.mapView}>
      <MapCanvas
        id="map"
        controls
        {dataSource}
        description="map-help"
        inert={busy}
        onready={connect}
        onselect={({ entity }) => inspect(entity)}
        onerror={report}
      />
      <svg id="sketch" aria-hidden="true" style:visibility={busy ? "hidden" : undefined}></svg>
      <div class="modes">
        <button
          id="physical"
          aria-pressed={!elevation}
          disabled={locked || !world}
          onclick={() => setMode(false)}>{en.physical}</button
        >
        <button
          id="elevation"
          aria-pressed={elevation}
          disabled={locked || !world}
          onclick={() => setMode(true)}>{en.elevation}</button
        >
        <button
          id="labels"
          aria-pressed={labels}
          disabled={locked || !world}
          onclick={() => setLabels(!labels)}>{en.overlays}</button
        >
      </div>
      <div id="height-key" hidden={!elevation}>
        <span>{en.relativeHeight}</span> 0 <i></i> 5500+ m
      </div>
      <svg class="compass" viewBox="0 0 64 92" aria-hidden="true">
        <text
          x="32"
          y="16"
          text-anchor="middle"
          fill="currentColor"
          font-family="Georgia"
          font-size="16"
        >
          N
        </text>
        <g stroke="currentColor" stroke-width="1" fill="none">
          <circle cx="32" cy="55" r="21" />
          <circle cx="32" cy="55" r="18" opacity=".55" />
          <path d="M17 40 47 70M17 70 47 40M4 55H60" />
          <path fill="#142d28" d="M32 22 38 55 32 86 26 55Z" />
          <path fill="currentColor" d="M32 22V55H26ZM32 86V55H38Z" />
          <circle cx="32" cy="55" r="3" fill="#192523" />
        </g>
      </svg>

      <MapTools {coordinates} coordinateHint={en.relativeHeight} disabled={locked || !world} />
      <div id="message" role="status" hidden={!message}>{message}</div>
      <div id="progress" role="status" hidden={!rendering}>{en.projectLoading}</div>
    </section>
  </main>
  {#if publishing && storage?.active && world}
    <Publish
      client={storage.client}
      active={storage.active}
      {world}
      close={() => (publishing = false)}
    />
  {/if}
  {#if library && storage}
    <ProjectLibrary
      client={storage.client}
      active={storage.active}
      close={() => (library = false)}
      open={openMap}
      {create}
      {duplicate}
      restore={(revision) => openMap(storage?.active?.id, revision)}
    />
  {/if}
  {#if settings}
    <ProjectSettings
      persistent={!!session}
      project={settings === "edit" ? world : undefined}
      cancel={() => (settings = undefined)}
      submit={(value) => {
        const action = settings === "new" ? "new" : "commit";
        settings = undefined;
        void apply(value, action, targetWorld);
      }}
    />
  {/if}
</div>
