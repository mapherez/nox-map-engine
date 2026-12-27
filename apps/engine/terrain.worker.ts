import { terrain } from "../../packages/engine/src/authoring/terrain";
import type { World } from "../../packages/engine/src/authoring/world";

self.onmessage = ({ data }: MessageEvent<World>) => {
  const relief = terrain(data);
  self.postMessage(relief, { transfer: [relief.rgba.buffer, relief.metres.buffer] });
};
