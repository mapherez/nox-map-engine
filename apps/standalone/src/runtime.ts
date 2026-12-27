import { loadModule } from "./load-module";

export const {
  createMapEngine,
  MemoryDataSource,
  StaticHttpDataSource,
  formatDistance,
  mountControls,
  renderEntityDetails,
  coordinateToScreen,
  screenToCoordinate,
  isLineGeometry,
  measureLine,
  parseViewState,
  serializeViewState,
} = await loadModule("map", [
  "createMapEngine",
  "MemoryDataSource",
  "StaticHttpDataSource",
  "formatDistance",
  "mountControls",
  "renderEntityDetails",
  "coordinateToScreen",
  "screenToCoordinate",
  "isLineGeometry",
  "measureLine",
  "parseViewState",
  "serializeViewState",
]);
