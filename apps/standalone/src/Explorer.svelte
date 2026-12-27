<script lang="ts">
  import { isLineGeometry, type Entity, type MapSummary, type MapEngine } from "@nox-map/browser";
  import { en } from "./locales/en";
  let {
    engine,
    catalog,
    current,
    loading,
    layers,
    entities,
    selected,
    choose,
  }: {
    engine?: MapEngine;
    catalog: readonly MapSummary[];
    current?: string;
    loading: boolean;
    layers: ReturnType<MapEngine["getLayers"]>;
    entities: Entity[];
    selected?: Entity;
    choose: (id: string) => Promise<void>;
  } = $props();

  const size = 25;
  let search = $state("");
  let requested = $state(0);
  let filtered = $derived.by(() => {
    const query = search.toLocaleLowerCase(en.language);
    const visible = new Set(layers.filter((l) => l.visible).map((l) => l.id));
    return entities.filter(
      (e) =>
        visible.has(e.layerId) &&
        (!query ||
          [e.label, e.id, e.description].join(" ").toLocaleLowerCase(en.language).includes(query)),
    );
  });
  let pages = $derived(Math.ceil(filtered.length / size));
  let page = $derived(Math.max(0, Math.min(requested, pages - 1)));
  function select(id: string) {
    engine?.focusEntity(id);
    engine?.selectEntity(id);
  }
</script>

<aside class="sidebar" aria-label={en.exploreMaps}>
  <div class="sidebar-top">
    <span class="eyebrow">{en.explore}</span>
    <h1>{en.yourMaps}</h1>
    <p>{en.findPoint}<br />{en.discoverSurroundings}</p>
  </div>
  <div class="map-picker">
    <label for="map-select">{en.activeMap}</label>
    <select
      id="map-select"
      disabled={loading || !catalog.length}
      onchange={async (event) => {
        const picker = event.currentTarget;
        requested = 0;
        await choose(picker.value);
        if (current) picker.value = current;
      }}
    >
      {#each catalog as map (map.mapId)}
        <option value={map.mapId} selected={map.mapId === current}>{map.title}</option>
      {:else}
        <option>{loading ? en.loading : en.noEditions}</option>
      {/each}
    </select>
  </div>
  <section class="layer-section">
    <h2>{en.layers} <span id="layer-count" class="count">{layers.length}</span></h2>
    <div id="layers">
      {#each layers as layer (layer.id)}
        {@const id = "layer-" + encodeURIComponent(layer.id)}
        {@const line = !!layer.style?.stroke && !layer.style.fill}
        <div class="layer-row">
          <input
            type="checkbox"
            {id}
            checked={layer.visible}
            onchange={(e) => engine?.setLayerVisibility(layer.id, e.currentTarget.checked)}
          />
          <label for={id}>{layer.title}</label>
          <span
            class="layer-symbol"
            class:line-symbol={line}
            aria-hidden="true"
            style:border-color={line ? layer.style?.stroke : undefined}
            style:border-style={line && layer.style?.strokeDash?.length
              ? "dashed none none"
              : undefined}
            style:background-color={line
              ? undefined
              : (layer.style?.fill ?? (layer.type === "raster" ? "#9cafa0" : "#9ae5c3"))}
          ></span>
        </div>
      {/each}
    </div>
  </section>
  <section class="entity-section">
    <h2>{en.entities} <span id="entity-count" class="count">{filtered.length}</span></h2>
    <label class="visually-hidden" for="search">{en.searchEntities}</label>
    <input
      id="search"
      type="search"
      placeholder={en.searchPlaceholder}
      autocomplete="off"
      bind:value={search}
      oninput={() => (requested = 0)}
    />
    <ul id="entities" class="entity-list">
      {#each filtered.slice(page * size, (page + 1) * size) as entity (entity.id)}
        <li>
          <button
            type="button"
            aria-current={entity.id === selected?.id}
            onclick={() => select(entity.id)}
          >
            <span class="entity-glyph" aria-hidden="true"
              >{entity.geometry.type === "Point"
                ? "◉"
                : isLineGeometry(entity.geometry)
                  ? "〰"
                  : "◇"}</span
            >
            <span>{entity.label ?? entity.id}</span>
            <span class="entity-arrow" aria-hidden="true">↗</span>
          </button>
        </li>
      {:else}
        <li>{en.noEntities}</li>
      {/each}
    </ul>
    <div class="pagination">
      <button
        id="previous"
        type="button"
        aria-label={en.previousPage}
        disabled={!page}
        onclick={() => (requested = page - 1)}>←</button
      >
      <span id="page-count">{en.pagination(pages ? page + 1 : 0, pages)}</span>
      <button
        id="next"
        type="button"
        aria-label={en.nextPage}
        disabled={page + 1 >= pages}
        onclick={() => (requested = page + 1)}>→</button
      >
    </div>
  </section>
  <footer class="sidebar-footer">
    <span class="status-dot" aria-hidden="true"></span><span id="catalog-status"
      >{en.availableMaps(catalog.length)}</span
    >
  </footer>
</aside>
