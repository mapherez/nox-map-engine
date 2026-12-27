<script lang="ts">
  import type { Entity, MapEngine } from "@nox-map/browser";
  import type { Review } from "../../../studio-api";
  import MapCanvas from "../MapCanvas.svelte";
  import { en } from "../locales/en";
  import { studio } from "../locales/studio";
  import type { StudioClient } from "./storage";

  let {
    client,
    review,
    onreview,
  }: {
    client: StudioClient;
    review: Review;
    onreview: (ticket?: string) => void;
  } = $props();

  const source = $derived(client.reviewSource(review.ticket));
  let engine = $state.raw<MapEngine>();
  let layers = $state.raw<ReturnType<MapEngine["getLayers"]>>([]);
  let selected = $state.raw<Entity>();
  let failed = $state(false);

  function connect(instance: MapEngine, _container: HTMLElement, signal: AbortSignal) {
    const { ticket, edition } = review;
    function fail() {
      if (signal.aborted) return;
      failed = true;
      onreview();
    }
    instance.on("error", fail);
    instance.on("layerchange", () => (layers = instance.getLayers()));
    async function open() {
      const maps = await source.listMaps({ signal });
      if (signal.aborted) return;
      if (maps.length !== 1) return fail();
      // The Engine validates both identities before committing the new map.
      await instance.loadMap(maps[0].mapId, { snapshotId: edition.snapshotId });
      if (signal.aborted || failed) return;
      layers = instance.getLayers();
      engine = instance;
      onreview(ticket);
    }
    void open().catch(fail);
  }
</script>

<div class="review-map">
  <div class="surface">
    <MapCanvas
      id="review-map"
      dataSource={source}
      controls
      onready={connect}
      onselect={({ entity }) => (selected = entity)}
    />
    {#if failed}
      <p class="status" role="alert">{studio.previewUnavailable}</p>
    {:else if !engine}
      <p class="status" role="status">{en.openingMap}</p>
    {/if}
  </div>
  {#if engine && !failed}
    <fieldset>
      <legend>{en.layers}</legend>
      {#each layers as layer (layer.id)}
        <label
          ><input
            type="checkbox"
            checked={layer.visible}
            onchange={(e) => engine?.setLayerVisibility(layer.id, e.currentTarget.checked)}
          />
          {layer.title}</label
        >
      {/each}
    </fieldset>
    {#if selected}
      <div class="selection" aria-live="polite">
        <strong>{selected.label}</strong>
        {#if selected.description}<p>{selected.description}</p>{/if}
      </div>
    {/if}
  {/if}
</div>

<style>
  .review-map {
    min-width: 0;
    align-self: start;
    overflow: hidden;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: #10231e;
  }
  .surface {
    position: relative;
    height: min(58dvh, 720px);
    background: #1b312b;
  }
  .status {
    position: absolute;
    inset: 0;
    margin: 0;
    display: grid;
    place-items: center;
    padding: 20px;
    text-align: center;
    background: #10231eee;
  }
  fieldset {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 18px;
    border: 0;
    margin: 12px 16px;
    padding: 0;
    min-width: 0;
    font-size: 13px;
  }
  legend {
    color: var(--gold);
    margin-bottom: 6px;
  }
  label {
    display: flex;
    gap: 6px;
    align-items: center;
    min-height: 28px;
    cursor: pointer;
  }
  input {
    accent-color: var(--mint);
  }
  .selection {
    border-top: 1px solid var(--line);
    padding: 14px 18px;
    overflow-wrap: anywhere;
  }
  .selection p {
    margin: 6px 0 0;
    color: #b9d1c6;
    white-space: pre-wrap;
  }
  @media (max-width: 950px) {
    .surface {
      height: 45dvh;
    }
  }
</style>
