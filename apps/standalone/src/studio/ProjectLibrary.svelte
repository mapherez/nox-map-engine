<script lang="ts">
  import { onMount } from "svelte";
  import { studio as en } from "../locales/studio";
  import type { Catalog, MapInfo, Revision } from "../../../studio-api";
  import type { StudioClient } from "./storage";

  let {
    client,
    active,
    close,
    open,
    create,
    duplicate,
    restore,
  }: {
    client: StudioClient;
    active?: MapInfo;
    close: () => void;
    open: (id: string) => void;
    create: (worldId: string, fromFile: boolean) => void;
    duplicate: () => void;
    restore: (revision: number) => void;
  } = $props();

  let dialog: HTMLDialogElement;
  let catalog = $state.raw<Catalog>({ worlds: [], maps: [] });
  let history = $state.raw<Revision[]>();
  let worldId = $state("");
  let adding = $state(false);
  let name = $state("");
  let pending = $state(true);
  let error = $state(false);
  let maps = $derived(catalog.maps.filter((item) => item.worldId === worldId));
  const date = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "medium" });

  async function run(load: () => Promise<void>) {
    pending = true;
    error = false;
    try {
      await load();
    } catch {
      error = true;
    } finally {
      pending = false;
    }
  }

  function library() {
    void run(async () => {
      catalog = await client.catalog();
      worldId = worldId || active?.worldId || catalog.worlds[0]?.id || "";
      history = undefined;
      adding = !worldId;
    });
  }

  function versions() {
    void run(async () => {
      if (active) history = await client.history(active.id);
    });
  }

  function add(event: SubmitEvent) {
    event.preventDefault();
    if (pending || !name.trim()) return;
    void run(async () => {
      const world = await client.addWorld(name.trim());
      catalog = { ...catalog, worlds: [...catalog.worlds, world] };
      worldId = world.id;
      adding = false;
      name = "";
    });
  }

  onMount(() => {
    dialog.showModal();
    library();
  });
</script>

<dialog id="projects" bind:this={dialog} oncancel={close} aria-labelledby="library-title">
  <header>
    <h2 id="library-title">{en.library}</h2>
    <button class="dismiss" aria-label={en.close} onclick={close}>×</button>
  </header>
  <div class="switch">
    <button aria-pressed={!history} onclick={library} disabled={pending}>{en.maps}</button>
    <button aria-pressed={!!history} onclick={versions} disabled={pending || !active}
      >{en.versions}</button
    >
  </div>
  {#if error}
    <p role="alert">{en.libraryProblem}</p>
  {/if}
  {#if pending}
    <p role="status">{en.loading}</p>
  {:else if history && active}
    <h3>{active.title}</h3>
    <p>{en.versionHint}</p>
    <ol>
      {#each history as item (item.revision)}
        <li>
          <div>
            <strong>v{item.revision} · {item.title}</strong>
            <small
              >{date.format(item.updatedAt)}{item.restoredFrom
                ? " · " + en.restoredFrom + item.restoredFrom
                : ""}</small
            >
          </div>
          {#if item.revision === history[0].revision}
            <span>{en.active}</span>
          {:else}
            <button
              onclick={() => {
                if (confirm(en.restoreConfirm(item.revision))) restore(item.revision);
              }}>{en.restore}</button
            >
          {/if}
        </li>
      {/each}
    </ol>
  {:else}
    {#if adding}
      {#if !worldId}<p>{en.noWorlds}</p>{/if}
      <form onsubmit={add}>
        <label>{en.newWorld}<input bind:value={name} maxlength="100" required /></label>
        <div class="actions">
          {#if worldId}<button type="button" onclick={() => (adding = false)}>{en.cancel}</button
            >{/if}
          <button type="submit" class="primary" disabled={!name.trim()}>{en.addWorld}</button>
        </div>
      </form>
    {:else if worldId}
      <div class="chooser">
        <select aria-label={en.worlds} bind:value={worldId}>
          {#each catalog.worlds as group (group.id)}
            <option value={group.id}
              >{group.name}{catalog.worlds.some((w) => w.id !== group.id && w.name === group.name)
                ? " · " + group.id.slice(0, 8)
                : ""}</option
            >
          {/each}
        </select>
        <button onclick={() => (adding = true)}>＋ {en.newWorld}</button>
      </div>
      <ol>
        {#each maps as item (item.id)}
          <li aria-current={active?.id === item.id}>
            <div>
              <strong>{item.title}</strong>
              <small>v{item.revision} · {date.format(item.updatedAt)} · {item.id.slice(0, 8)}</small
              >
            </div>
            {#if item.id === active?.id && active.revision === item.revision}
              <button onclick={duplicate}>{en.duplicate}</button>
            {:else}
              <button onclick={() => open(item.id)}>{en.projectOpen}</button>
            {/if}
          </li>
        {:else}
          <li>{en.emptyWorld}</li>
        {/each}
      </ol>
      <footer>
        <button onclick={() => create(worldId, true)}>{en.projectImport}</button>
        <button class="primary" onclick={() => create(worldId, false)}>＋ {en.newMap}</button>
      </footer>
    {/if}
  {/if}
</dialog>

<style>
  #projects {
    width: min(520px, 94vw);
    padding: clamp(16px, 4vw, 27px);
    max-height: 85dvh;
  }
  header,
  li,
  footer,
  .chooser,
  .switch {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  #projects h2 {
    font:
      30px Georgia,
      serif;
    color: #fff4d9;
  }
  #projects .dismiss {
    font-size: 24px;
    padding: 1px 9px;
    background: transparent;
    border: 0;
  }
  h3 {
    margin: 0 0 6px;
    overflow-wrap: anywhere;
  }
  p,
  small {
    color: #b7cec2;
    line-height: 1.5;
    margin: 0 0 15px;
  }
  p[role="alert"] {
    color: #ffc1a8;
  }
  .switch {
    justify-content: start;
    border-bottom: 1px solid var(--line);
    margin: 15px 0 20px;
  }
  #projects .switch button {
    background: transparent;
    border: 0;
    border-radius: 0;
    padding: 9px 3px 12px;
    color: #c9dbd2;
  }
  #projects .switch button[aria-pressed="true"] {
    color: var(--mint);
    box-shadow: inset 0 -2px var(--mint);
  }
  select {
    min-width: 0;
    flex: 1;
    padding: 8px;
  }
  ol {
    padding: 0;
    margin: 16px 0 0;
  }
  li {
    border-top: 1px solid var(--line);
    padding: 13px 0;
  }
  strong {
    display: block;
    overflow-wrap: anywhere;
  }
  li[aria-current="true"] strong,
  span {
    color: var(--mint);
  }
  small {
    display: block;
    margin: 4px 0 0;
  }
  footer {
    padding-top: 18px;
    border-top: 1px solid var(--line);
    justify-content: end;
  }
</style>
