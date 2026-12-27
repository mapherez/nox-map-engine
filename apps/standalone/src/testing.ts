/** Dev-server entry for browser contract tests; not included in the production app. */
export { createMapEngine } from "@nox-map/engine";
export { MemoryDataSource, StaticHttpDataSource } from "@nox-map/data-source-static";
export { benchmarkSnapshot } from "../../../benchmarks/fixture";
export { mount, unmount, flushSync } from "svelte";
export { default as MapCanvas } from "./MapCanvas.svelte";
export { default as Studio } from "./studio/Studio.svelte";
