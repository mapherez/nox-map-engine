<script lang="ts">
  import { onMount, tick } from "svelte";
  import type { MapInfo, PublicFeature, PublishingState, Review } from "../../../studio-api";
  import { studio as en } from "../locales/studio";
  import ReviewMap from "./ReviewMap.svelte";
  import { Conflict, type StudioClient } from "./storage";
  import { kinds, type World, palette } from "@nox-map/authoring";

  let {
    client,
    active,
    world,
    close,
  }: {
    client: StudioClient;
    active: MapInfo;
    world: World;
    close: () => void;
  } = $props();

  type Row = PublicFeature & { checked: boolean; name: string };
  const groups = [
    { type: "Polygon", name: en.terrainGroup },
    { type: "LineString", name: en.pathsGroup },
    { type: "Point", name: en.placesGroup },
  ] as const;
  const date = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
  let dialog: HTMLDialogElement;
  let body: HTMLDivElement;
  let publication = $state.raw<PublishingState>();
  let rows = $state<Row[]>([]);
  let title = $state("");
  let elevation = $state(false);
  let history = $state(false);
  let review = $state.raw<Review>();
  let reviewedTicket = $state<string>();
  let rollback = $state(false);
  let pending = $state(false);
  let error = $state("");
  let notice = $state("");
  let editing = $state<string>();
  let selected = $derived(rows.filter((f) => f.checked));
  let live = $derived(publication?.editions.find((e) => e.snapshotId === publication?.current));
  let valid = $derived(
    !!title.trim() &&
      !!selected.length &&
      selected.every(
        (f) => f.label.trim() || (kinds[f.kind] === "Polygon" && !f.description.trim()),
      ),
  );

  async function run(action: () => Promise<void>, failure: string = en.editionError) {
    if (pending) return;
    pending = true;
    error = "";
    notice = "";
    try {
      await action();
    } catch (e) {
      error = e instanceof Conflict ? en.editionConflict : failure;
    } finally {
      pending = false;
      await tick();
      if (body) body.scrollTop = 0;
    }
  }

  async function refresh() {
    publication = await client.editions(active.id);
    title = publication.selection?.title ?? "";
    elevation = publication.selection?.elevation ?? false;
    const approved = new Map(publication.selection?.features.map((f) => [f.id, f]));
    const counts = new Map<string, number>();
    rows = world.features.map(({ id, kind, name }) => {
      const n = (counts.get(kind) ?? 0) + 1;
      counts.set(kind, n);
      const old = approved.get(id);
      const prior = old?.kind === kind ? old : undefined;
      const fallback = en[kind] + " " + n;
      return {
        id,
        kind,
        name: name || fallback,
        checked: !!prior,
        // Editor numbering can count hidden features. Never copy those ordinals into an edition.
        label: prior?.label ?? (name || (kinds[kind] === "Polygon" ? "" : en[kind])),
        description: prior?.description ?? "",
      };
    });
  }

  function preview(restore?: string) {
    if (!publication || (!restore && !valid)) return;
    const previous = publication.current;
    void run(async () => {
      const selection = {
        title,
        elevation,
        features: selected.map(({ id, kind, label, description }) => ({
          id,
          kind,
          label,
          description,
        })),
      };
      rollback = !!restore;
      reviewedTicket = undefined;
      review = await client.preview(active, previous, restore ? { restore } : { selection });
    }, en.reviewFailed);
  }

  function commit() {
    const ticket = review?.ticket;
    if (!ticket || ticket !== reviewedTicket) return;
    void run(async () => {
      try {
        await client.publish(active.id, ticket);
      } catch (e) {
        review = undefined;
        throw e;
      }
      review = undefined;
      history = true;
      await refresh();
      notice = en.editionPublished;
    });
  }

  function withdraw() {
    const previous = publication?.current;
    if (!previous || !confirm(en.withdrawConfirm)) return;
    void run(async () => {
      await client.withdraw(active, previous);
      await refresh();
      notice = en.editionWithdrawn;
    });
  }

  function switchTo(value: boolean) {
    history = value;
    error = notice = "";
    review = undefined;
    body.scrollTop = 0;
  }
  onMount(() => {
    dialog.showModal();
    void run(refresh);
  });
</script>

<dialog
  id="publication"
  bind:this={dialog}
  oncancel={(event) => {
    if (pending) event.preventDefault();
    else close();
  }}
  aria-labelledby="publication-title"
  class:reviewing={!!review}
>
  <header>
    <div>
      <span class="overline">{active.title} · v{active.revision}</span>
      <h2 id="publication-title">{review ? en.previewTitle : en.publishMap}</h2>
    </div>
    {#if publication}
      <span class="badge" class:live={!!publication.current}
        >{publication.current
          ? en.live + (live ? " · v" + live.revision : "")
          : en.unpublished}</span
      >
    {/if}
    <button class="dismiss" aria-label={en.close} disabled={pending} onclick={close}>×</button>
  </header>
  {#if !review && publication}
    <nav>
      <button aria-pressed={!history} disabled={pending} onclick={() => switchTo(false)}
        >{en.selection}</button
      >
      <button aria-pressed={history} disabled={pending} onclick={() => switchTo(true)}
        >{en.editions} · {publication.editions.length}</button
      >
    </nav>
  {/if}
  <div class="body" bind:this={body}>
    {#if error}<p class="problem" role="alert">{error}</p>{/if}
    {#if notice}<p class="success" role="status">{notice}</p>{/if}
    {#if pending}
      <p class="waiting" role="status">
        {publication && !review ? en.buildingPreview : en.loading}
      </p>
    {:else if review}
      <div class="preview-content">
        {#key review.ticket}
          <ReviewMap {client} {review} onreview={(ticket) => (reviewedTicket = ticket)} />
        {/key}
        <section class="summary">
          <h3>{review.edition.title}</h3>
          <small
            >v{review.edition.revision} · {en.editionCount(review.edition.count)} · {review.edition.snapshotId.slice(
              0,
              8,
            )}</small
          >
          <p>
            {rollback
              ? en.rollbackHint
              : publication?.current
                ? en.approveHint
                : en.firstEditionHint}
          </p>
          {#each [{ name: en.added, list: review.added }, { name: en.changed, list: review.changed }, { name: en.removed, list: review.removed }] as change}
            <details open={change.list.length > 0 && change.list.length <= 6}>
              <summary>{change.name} · {change.list.length}</summary>
              <ul>
                {#each change.list as label}<li>{label}</li>{/each}
              </ul>
            </details>
          {/each}
          {#if review.mapChanged}<p>{en.mapChanged}</p>{/if}
        </section>
      </div>
    {:else if publication && history}
      <p>{en.rollbackHint}</p>
      {#each publication.editions as item (item.snapshotId)}
        <div class="edition">
          <div>
            <h3>{item.title}</h3>
            <small
              >v{item.revision} · {date.format(item.createdAt)} · {item.snapshotId.slice(
                0,
                8,
              )}</small
            >
          </div>
          {#if item.snapshotId === publication.current}
            <span class="badge live">{en.live}</span>
          {:else}
            <button onclick={() => preview(item.snapshotId)}>{en.preview}</button>
          {/if}
        </div>
      {:else}
        <p>{en.noEditions}</p>
      {/each}
    {:else if publication}
      <div class="fields">
        <label>{en.publicTitle}<input id="public-title" maxlength="100" bind:value={title} /></label
        >
        <button onclick={() => (title = world.title)}>{en.useTitle}</button>
      </div>
      <label class="check height"
        ><input type="checkbox" bind:checked={elevation} />{en.elevationOption}</label
      >
      <p>{en.layersHint} {en.privacyHint}</p>
      {#each groups as group}
        {@const list = rows.filter((f) => kinds[f.kind] === group.type)}
        {@const count = list.filter((f) => f.checked).length}
        {#if list.length}
          <section class="group">
            <label class="check group-title">
              <input
                type="checkbox"
                checked={count === list.length}
                indeterminate={count > 0 && count < list.length}
                onchange={(e) => {
                  for (const row of list) row.checked = e.currentTarget.checked;
                }}
              />
              {group.name}<small>{count} / {list.length}</small>
            </label>
            {#each list as row (row.id)}
              <div class="feature" class:included={row.checked}>
                <label class="check">
                  <input type="checkbox" data-include={row.id} bind:checked={row.checked} />
                  <i style:background={palette[row.kind]}></i>
                  <span>{row.name}</span>
                </label>
                {#if row.checked}
                  <button
                    class="text-button"
                    aria-label={en.editLabel + " · " + row.name}
                    aria-expanded={editing === row.id}
                    onclick={() => (editing = editing === row.id ? undefined : row.id)}
                    >{en.editLabel}</button
                  >
                  {#if editing === row.id}
                    <div class="copy">
                      <label>{en.publicLabel}<input bind:value={row.label} maxlength="100" /></label
                      >
                      <label
                        >{en.publicText}<textarea
                          rows="2"
                          bind:value={row.description}
                          maxlength="500"></textarea></label
                      >
                    </div>
                  {:else if row.label && row.label !== row.name}
                    <small class="copy">{en.publicLabel} · {row.label}</small>
                  {/if}
                {/if}
              </div>
            {/each}
          </section>
        {/if}
      {/each}
      {#if selected.length && !selected.some((f) => f.kind === "land")}<p class="problem">
          {en.noCoast}
        </p>{/if}
      {#if !valid}<p>{en.selectionHint}</p>{/if}
    {/if}
  </div>
  {#if publication}
    <footer>
      {#if review}
        <button disabled={pending} onclick={() => switchTo(history)}>{en.back}</button>
        <button
          id="activate-edition"
          class="primary"
          disabled={pending || review.ticket !== reviewedTicket}
          onclick={commit}>{rollback ? en.republish : en.publishEdition}</button
        >
      {:else if history}
        {#if publication.current}<button class="withdraw" disabled={pending} onclick={withdraw}
            >{en.withdraw}</button
          >{/if}
        <button disabled={pending} onclick={close}>{en.close}</button>
      {:else}
        <small>{en.selectedCount(selected.length, rows.length)}</small>
        <button
          class="primary"
          id="build-preview"
          disabled={pending || !valid}
          onclick={() => preview()}>{en.preview} →</button
        >
      {/if}
    </footer>
  {/if}
</dialog>

<style>
  #publication {
    display: flex;
    flex-direction: column;
    width: min(660px, 96vw);
    max-height: 92dvh;
    padding: 0;
    overflow: hidden;
    --pad: clamp(14px, 3vw, 26px);
    color: #ecf4ec;
    font-size: 14px;
    box-shadow: 0 20px 70px #030e0ca8;
  }
  #publication.reviewing {
    width: min(1380px, 96vw);
  }
  #publication::backdrop {
    background: #061614bb;
    backdrop-filter: blur(4px);
  }
  header,
  footer,
  nav,
  .fields,
  .check,
  .edition,
  .feature {
    display: flex;
    gap: 12px;
    align-items: center;
  }
  header,
  footer,
  nav,
  .body {
    padding-inline: var(--pad);
  }
  header {
    padding-block: 20px 12px;
  }
  header div,
  .edition div,
  .feature label {
    min-width: 0;
    flex: 1;
  }
  #publication h2 {
    font:
      29px Georgia,
      serif;
    color: #fff4d9;
    margin-top: 3px;
  }
  .overline {
    font-size: 11px;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--gold);
    overflow-wrap: anywhere;
  }
  #publication .dismiss {
    background: none;
    border: none;
    padding: 3px 6px;
    font-size: 23px;
  }
  .badge {
    background: #33473d;
    color: #d5e0dc;
    font-size: 12px;
    border-radius: 20px;
    padding: 5px 10px;
    white-space: nowrap;
  }
  .live,
  .success {
    background: #224e40;
    color: #adf2d4;
  }
  nav {
    border-bottom: 1px solid var(--line);
    gap: 22px;
  }
  #publication nav button {
    padding: 10px 0 12px;
    border-radius: 0;
    border: none;
    background: none;
    color: #b8cec5;
  }
  #publication nav [aria-pressed="true"] {
    color: var(--mint);
    box-shadow: inset 0 -2px var(--mint);
  }
  .body {
    overflow-y: auto;
    overscroll-behavior: contain;
    padding-block: 16px;
    scrollbar-color: #50665a transparent;
  }
  footer {
    border-top: 1px solid var(--line);
    justify-content: space-between;
    padding-block: 14px;
    background: #10241e;
  }
  footer button:last-child {
    margin-left: auto;
  }
  p,
  small {
    line-height: 1.55;
    color: #b9d1c6;
  }
  p {
    font-size: 13px;
    margin: 6px 0 15px;
  }
  .success,
  .problem {
    padding: 12px;
    border-radius: 6px;
  }
  .problem,
  #publication .withdraw {
    color: #ffd2af;
    background: #3c2920;
  }
  .waiting {
    margin: 38px;
    text-align: center;
  }
  .fields {
    align-items: end;
  }
  .fields label,
  .copy label {
    flex: 1;
    min-width: 0;
    display: grid;
    gap: 6px;
    font-size: 13px;
    color: #c5dace;
  }
  #publication input:not([type="checkbox"]),
  textarea {
    min-width: 0;
    width: 100%;
    padding: 9px 10px;
    border: 1px solid #557467;
    border-radius: 7px;
    background: #0d211d;
    color: #eef8ec;
    font: inherit;
  }
  textarea {
    font: inherit;
    resize: vertical;
  }
  .check {
    cursor: pointer;
    line-height: 1.4;
    overflow-wrap: anywhere;
  }
  input[type="checkbox"] {
    width: 16px;
    height: 16px;
    accent-color: var(--mint);
    margin: 0;
    flex: none;
  }
  .height {
    margin: 14px 0;
    font-size: 13px;
  }
  .group {
    border: 1px solid #36554a;
    border-radius: 10px;
    overflow: hidden;
    margin-top: 14px;
  }
  .group-title {
    background: #203d32;
    color: #fce8bc;
    font-weight: 600;
    padding: 11px 14px;
  }
  .group-title small {
    margin-left: auto;
    font-weight: 400;
  }
  .feature {
    padding: 7px 14px;
    min-height: 40px;
    border-top: 1px solid #31483e;
    flex-wrap: wrap;
    color: #b9cbc2;
  }
  .feature.included {
    color: #f3f5ef;
  }
  .feature i {
    width: 8px;
    height: 8px;
    flex-shrink: 0;
    transform: rotate(45deg);
  }
  .copy {
    display: grid;
    gap: 10px;
    width: 100%;
    padding: 0 0 5px 28px;
    overflow-wrap: anywhere;
  }
  #publication .text-button {
    border: none;
    background: none;
    color: var(--mint);
    padding: 4px;
    font-size: 12px;
  }
  #publication .text-button:hover {
    text-decoration: underline;
  }
  .edition {
    padding-block: 14px;
    border-top: 1px solid var(--line);
  }
  h3 {
    margin: 0 0 5px;
    font-size: 15px;
    overflow-wrap: anywhere;
  }
  .summary h3 {
    font:
      24px Georgia,
      serif;
    color: #fff4d9;
  }
  .preview-content {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(200px, 21%);
    gap: 20px;
  }
  details {
    border-block-start: 1px solid var(--line);
    padding-block: 12px;
    overflow-wrap: anywhere;
  }
  summary {
    cursor: pointer;
  }
  ul {
    padding-left: 22px;
    font-size: 13px;
    color: #c2d7cd;
    line-height: 1.6;
  }
  @media (max-width: 950px) {
    .preview-content {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  @media (max-width: 460px) {
    #publication h2 {
      font-size: 23px;
    }
    .fields {
      gap: 6px;
    }
    .feature,
    .group-title {
      padding-inline: 10px;
    }
    .overline {
      font-size: 10px;
    }
  }
</style>
