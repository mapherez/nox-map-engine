import { mount, unmount } from "svelte";
import type { MapDataSource } from "@nox-map/browser";
import Viewer from "./Viewer.svelte";

export interface ViewerOptions {
  dataSource: MapDataSource;
  gestures?: "exclusive" | "cooperative";
}
export function startViewer(options: ViewerOptions): () => void {
  const viewer = mount(Viewer, { target: document.body, props: options });
  return () => void unmount(viewer);
}
