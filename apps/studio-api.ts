import type { Kind, writeProject } from "../packages/engine/src/authoring/world";

export const maxProjectBytes = 8 * 1024 * 1024;
export const apiRoot = "/api/studio";
export const privateApiRoot = "/api/v1/private";

export interface AtlasWorld {
  id: string;
  name: string;
}

export interface MapInfo {
  id: string;
  worldId: string;
  worldName: string;
  title: string;
  revision: number;
  updatedAt: number;
}

export interface Catalog {
  worlds: AtlasWorld[];
  maps: MapInfo[];
}

export interface Revision {
  revision: number;
  title: string;
  updatedAt: number;
  restoredFrom: number | null;
}

export interface SavedMap extends MapInfo {
  project: ReturnType<typeof writeProject>;
}

export interface PublicFeature {
  id: string;
  kind: Kind;
  label: string;
  description: string;
}

export interface Selection {
  title: string;
  elevation: boolean;
  features: PublicFeature[];
}

export interface Edition {
  snapshotId: string;
  revision: number;
  createdAt: number;
  title: string;
  count: number;
}

export interface PublishingState {
  current: string | null;
  selection?: Selection;
  editions: Edition[];
}

export interface Review {
  ticket: string;
  edition: Edition;
  added: string[];
  changed: string[];
  removed: string[];
  mapChanged: boolean;
}
