<script lang="ts">
  import { studio as en } from "../locales/studio";
  import { en as common } from "../locales/en";
  import { type World, type Shape, type Kind, palette, symbol } from "@nox-map/authoring";
  let {
    world,
    worldName,
    persistent = false,
    busy,
    editing,
    selected,
    distance,
    settings,
    select,
    begin,
    dismiss,
  }: {
    world?: World;
    worldName?: string;
    persistent?: boolean;
    busy: boolean;
    editing: boolean;
    selected?: Shape;
    distance?: string;
    settings: () => void;
    select: (f: Shape) => void;
    begin: (f?: Shape) => void;
    dismiss: () => void;
  } = $props();
  let rows = $derived.by(() => {
    const totals = new Map<Kind, number>();
    return (world?.features ?? []).map((feature) => {
      const index = (totals.get(feature.kind) ?? 0) + 1;
      totals.set(feature.kind, index);
      const icon = symbol(feature.kind);
      const image = icon ? 'url("data:image/svg+xml,' + encodeURIComponent(icon) + '")' : undefined;
      return { feature, label: feature.name || en[feature.kind] + " " + index, image };
    });
  });
  let places = $derived(rows.filter((row) => row.feature.name));
  let terrain = $derived(rows.filter((row) => !row.feature.name));
</script>

{#snippet list(items: typeof rows)}
  {#each items as row (row.feature.id)}
    <button
      data-id={row.feature.id}
      aria-current={row.feature.id === selected?.id}
      onclick={() => select(row.feature)}
    >
      <span
        class="swatch"
        style:background-image={row.image}
        style:--color={palette[row.feature.kind]}
      ></span>{row.label}
    </button>
  {/each}
{/snippet}
<div id="library" inert={busy} hidden={editing}>
  <div class="studio-title">
    <div class="eyebrow">
      {persistent
        ? worldName && worldName !== world?.title
          ? worldName
          : en.privateDraft
        : en.draft}
    </div>
    <h1 id="world-title">{world?.title ?? "…"}</h1>
    <span id="dimensions">{world ? world.width + " × " + world.height + " km" : ""}</span>
    <button
      type="button"
      class="settings"
      id="settings"
      aria-label={en.worldSettings}
      title={en.worldSettings}
      disabled={busy || !world}
      onclick={settings}>⚙</button
    >
  </div>
  <div class="section-title">
    <h2>{en.places}</h2>
    <span id="place-count">{places.length}</span>
  </div>
  <p id="empty" hidden={!!places.length}>{en.starterHint}</p>
  <div id="places">{@render list(places)}</div>
  {#if selected}
    <section id="info">
      <button id="dismiss" aria-label={common.closeDetails} onclick={dismiss}>×</button>
      <h2 id="feature-title">{selected.name || en[selected.kind]}</h2>
      <p id="feature-notes">{selected.description}</p>
      <span id="feature-meta">{[en[selected.kind], distance].filter(Boolean).join(" · ")}</span>
      <button id="edit" onclick={() => begin(selected)}>{en.editFeature}</button>
    </section>
  {/if}
  <details id="shapes">
    <summary>{en.terrain}<span id="terrain-count">{terrain.length}</span></summary>
    <div id="geography">{@render list(terrain)}</div>
  </details>
  <button id="add" disabled={busy || !world} onclick={() => begin()}
    ><span aria-hidden="true">＋</span> {en.addFeature}</button
  >
  <p class="footnote">{persistent ? en.privateHint : en.draftHint}</p>
</div>
