<script lang="ts">
  import { onMount } from "svelte";
  import { newWorld, validateWorld, type World } from "@nox-map/authoring";
  import { studio as en } from "../locales/studio";
  let {
    project,
    persistent = false,
    cancel,
    submit,
  }: {
    project?: World;
    persistent?: boolean;
    cancel: () => void;
    submit: (value: World) => void;
  } = $props();
  let dialog: HTMLDialogElement;
  let error = $state("");
  const seed = Math.floor(Math.random() * 1e8);
  onMount(() => dialog.showModal());
  function apply(event: SubmitEvent & { currentTarget: HTMLFormElement }) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const title = String(values.get("title")).trim();
    const width = Number(values.get("width")),
      height = Number(values.get("height")),
      seed = Number(values.get("seed"));
    try {
      const next = project
        ? validateWorld({
            title,
            width,
            height,
            seed,
            features:
              width === project.width && height === project.height
                ? project.features
                : project.features.map((f) => ({
                    ...f,
                    points: f.points.map(([x, y]) => [
                      (x / project.width) * width,
                      (y / project.height) * height,
                    ]),
                  })),
          })
        : newWorld(title, width, height, seed);
      dialog.close();
      submit(next);
    } catch (e) {
      error = (e as Error).message;
    }
  }
</script>

<dialog bind:this={dialog} id="configure" oncancel={cancel} aria-labelledby="project-heading">
  <form id="project-form" onsubmit={apply}>
    <h2 id="project-heading">{project ? en.worldSettings : persistent ? en.newMap : en.starter}</h2>
    <label
      >{persistent ? en.mapTitle : en.projectTitle}<input
        id="title"
        name="title"
        value={project?.title ?? (persistent ? en.newMap : en.starter)}
        maxlength="100"
        required
      /></label
    >
    <label
      >{en.projectWidth}<input
        type="number"
        step="any"
        min="1"
        max="100000"
        id="width"
        name="width"
        value={project?.width ?? 3000}
        required
      /></label
    >
    <label
      >{en.projectHeight}<input
        type="number"
        step="any"
        min="1"
        max="100000"
        id="height"
        name="height"
        value={project?.height ?? 2000}
        required
      /></label
    >
    <label
      >{en.projectSeed}<input
        type="number"
        id="seed"
        name="seed"
        value={project?.seed ?? seed}
        required
      /></label
    >
    <p id="settings-hint">{en.projectHint}</p>
    <p role="alert" id="settings-error">{error}</p>
    <div class="actions">
      <button type="button" id="dismiss-settings" onclick={cancel}>{en.cancel}</button>
      <button class="primary" id="create">{project ? en.apply : en.create}</button>
    </div>
  </form>
</dialog>
