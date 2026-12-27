import "./validation-policy";
import "../../packages/engine/src/style.css";
import "../../packages/controls/src/style.css";

// Browser API v1. Keep application state, Svelte and authoring out of this entry.
export const version = 1;
export {
  createMapEngine,
  type MapEngine,
  type EngineOptions,
  type LoadOptions,
} from "@nox-map/engine";
export {
  MemoryDataSource,
  StaticHttpDataSource,
  type StaticCatalog,
} from "@nox-map/data-source-static";
export { formatDistance, mountControls, renderEntityDetails } from "@nox-map/controls";
export {
  coordinateToScreen,
  screenToCoordinate,
  isLineGeometry,
  measureLine,
  parseViewState,
  serializeViewState,
} from "@nox-map/core";
export type * from "@nox-map/core";
