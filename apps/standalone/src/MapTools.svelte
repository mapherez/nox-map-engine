<script lang="ts">
  import { en } from "./locales/en";
  let {
    coordinates,
    coordinateHint,
    attribution = "",
    disabled,
  }: {
    coordinates: string;
    coordinateHint?: string;
    attribution?: string;
    disabled: boolean;
  } = $props();
</script>

<span class="visually-hidden" id="measure-help">{en.measureHelp}</span>
<svg id="ruler-line" aria-hidden="true">
  <polyline stroke="#143232" stroke-width="6" />
  <polyline stroke="#ffdb74" stroke-width="3" />
  <g></g>
</svg>
<div class="map-tools">
  <button
    type="button"
    id="measure"
    {disabled}
    aria-pressed="false"
    aria-label={en.measureDistance}
  >
    <svg
      width="20"
      height="16"
      viewBox="0 0 20 16"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
    >
      <rect x="1" y="3" width="18" height="10" rx="1.5" />
      <path d="M5 3v4m5-4v6m5-6v4" />
    </svg>
    <span>{en.measure}</span>
  </button>
  <div id="map-help" class="map-help">
    {en.dragHelp} <span aria-hidden="true">·</span>
    {en.zoomHelp}
  </div>
  <div id="ruler" hidden>
    <output id="distance" aria-live="polite"></output>
    <button type="button" id="undo-measure" aria-label={en.undoMeasure}>↶</button>
  </div>
</div>
<div class="map-bottom">
  <span id="coordinates" title={coordinateHint}>{coordinates}</span>
  <span id="map-scale" hidden>
    <span class="visually-hidden">{en.mapScale}</span>
    <span id="scale-line"></span>
    <span id="scale-value"></span>
  </span>
  <span id="attribution">{attribution}</span>
</div>
