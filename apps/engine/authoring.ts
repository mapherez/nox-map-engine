import "./validation-policy";

export const version = 1;
export { default as TerrainWorker } from "./terrain.worker?worker&inline";
export type { Relief } from "../../packages/engine/src/authoring/terrain";
export {
  cartography,
  elevationPixels,
  inkPaths,
  palette,
} from "../../packages/engine/src/authoring/cartography";
export { symbol } from "../../packages/engine/src/authoring/symbols";
export {
  connections,
  kinds,
  newWorld,
  putShape,
  readProject,
  validateWorld,
  writeProject,
  type Kind,
  type Shape,
  type World,
} from "../../packages/engine/src/authoring/world";
