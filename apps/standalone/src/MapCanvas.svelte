<script lang="ts">
  import { untrack } from "svelte";
  import {
    createMapEngine,
    type MapEngine,
    type EngineOptions,
    type LoadOptions,
    mountControls,
    type EngineEvents,
  } from "@nox-map/browser";

  type Props = Pick<EngineOptions, "dataSource" | "gestures"> & {
    id?: string;
    description?: string;
    inert?: boolean;
    controls?: boolean;
    mapId?: string;
    initialView?: LoadOptions["initialView"];
    viewState?: LoadOptions["viewState"];
    onready?: (
      engine: MapEngine,
      container: HTMLDivElement,
      signal: AbortSignal,
    ) => void | (() => void);
    onselect?: (event: EngineEvents["selectionchange"]) => void;
    onerror?: (error: Error) => void;
  };
  let {
    id,
    description,
    inert = false,
    dataSource,
    gestures = "exclusive",
    controls = false,
    mapId,
    initialView,
    viewState,
    onready,
    onselect,
    onerror,
  }: Props = $props();
  let container: HTMLDivElement;
  let engine = $state.raw<MapEngine>();
  let loading = $state(false);

  // The host can either supply a map ID or control loading itself (history and editing).
  $effect(() => {
    const instance = createMapEngine({ container, dataSource, gestures });
    const lifetime = new AbortController();
    const cleanControls = controls ? mountControls(instance, { container }) : undefined;
    instance.on("selectionchange", (event) => onselect?.(event));
    instance.on("loadingchange", (event) => (loading = event.loading));
    instance.on("error", (event) => onerror?.(event.error));
    const dispose = untrack(() => onready?.(instance, container, lifetime.signal));
    engine = instance;
    return () => {
      lifetime.abort();
      dispose?.();
      cleanControls?.();
      instance.destroy();
    };
  });

  $effect(() => {
    if (!engine || !mapId) return;
    const pending = engine.loadMap(mapId, { initialView, viewState });
    // Real failures are reported through the engine's error event. Superseded loads are normal.
    void pending.catch(() => {});
  });
</script>

<div bind:this={container} {id} aria-describedby={description} aria-busy={loading} {inert}></div>

<style>
  div {
    width: 100%;
    height: 100%;
  }
</style>
