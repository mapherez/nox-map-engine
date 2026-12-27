<script lang="ts">
  import { connections, kinds, type World, type Shape, type Kind } from "@nox-map/authoring";
  import { studio as en } from "../locales/studio";
  let {
    world,
    draft,
    busy,
    canRemove,
    changeKind,
    cancel,
    remove,
    removeVertex,
    submit,
  }: {
    world: World;
    draft: Shape;
    busy: boolean;
    canRemove: boolean;
    changeKind: (kind: Kind) => void;
    cancel: () => void;
    remove: () => void;
    removeVertex: () => void;
    submit: (feature: Shape, follow: boolean) => void;
  } = $props();
  const types = Object.keys(kinds) as Kind[];
  let current = $derived(world.features.find((f) => f.id === draft.id));
  let links = $derived(current ? connections(world, current) : []);
  let point = $derived(kinds[draft.kind] === "Point");
  function apply(event: SubmitEvent & { currentTarget: HTMLFormElement }) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    submit(
      {
        ...draft,
        name: String(values.get("name")).trim(),
        description: String(values.get("notes")),
      },
      values.has("follow"),
    );
  }
</script>

<form id="feature-form" inert={busy} onsubmit={apply}>
  <h2 id="mode">{current ? en.editFeature : en.addFeature}</h2>
  <label
    >{en.shapeKind}<select id="kind" onchange={(e) => changeKind(e.currentTarget.value as Kind)}>
      {#each types as kind}
        <option
          value={kind}
          selected={kind === draft.kind}
          disabled={current && kinds[kind] !== kinds[current.kind]}>{en[kind]}</option
        >
      {/each}
    </select></label
  >
  <label>{en.name}<input id="name" name="name" maxlength="100" value={draft.name} /></label>
  <label
    >{en.description}<textarea
      id="notes"
      name="notes"
      rows="3"
      maxlength="5000"
      value={draft.description}></textarea></label
  >
  <p id="hint">{point ? en.placeHint : en.drawHint}</p>
  <label id="linked" hidden={!links.length}>
    <input id="follow" type="checkbox" name="follow" checked={!!links.length} />
    <span
      >{en.follow}
      <strong id="linked-features">{links.map((f) => f.name || en[f.kind]).join(", ")}</strong
      ></span
    >
  </label>
  <button
    id="remove-vertex"
    type="button"
    hidden={point}
    disabled={!canRemove}
    onclick={removeVertex}>{en.undoVertex}</button
  >
  <div class="actions">
    <button type="button" id="cancel" onclick={cancel}>{en.cancel}</button>
    <button class="primary" id="apply">{en.apply}</button>
  </div>
  <button id="delete-feature" type="button" hidden={!current} onclick={remove}>{en.remove}</button>
</form>
