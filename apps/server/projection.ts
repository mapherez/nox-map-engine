import { createHash, createHmac, randomUUID } from "node:crypto";
import { z } from "zod";
import type { Edition, Review, SavedMap, Selection } from "../studio-api";
import { kinds, readProject, type World } from "../../packages/engine/src/authoring/world";
import { inkPaths } from "../../packages/engine/src/authoring/cartography";
import { StudioError } from "./store";

const selectionSchema = z.strictObject({
  title: z.string().trim().min(1).max(100),
  elevation: z.boolean(),
  features: z
    .array(
      z.strictObject({
        id: z.string().min(1),
        kind: z.enum(Object.keys(kinds) as (keyof typeof kinds)[]),
        label: z.string().trim().max(100),
        description: z.string().trim().max(500),
      }),
    )
    .min(1)
    .max(2000),
});

export function publicId(id: string) {
  return "map-" + createHash("sha256").update(id).digest("hex").slice(0, 32);
}

function fingerprint(input: unknown) {
  return createHash("sha256").update(JSON.stringify(input)).digest("hex");
}

export interface RecordInfo {
  mapId: string;
  edition: Edition;
  selection: Selection;
  shapes: string[];
  settings: string;
}

export function projectEdition(draft: SavedMap, input: unknown) {
  const validated = selectionSchema.safeParse(input);
  if (!validated.success) throw new StudioError(422, "Choose a title and valid public features.");
  const { title, elevation, features } = validated.data;
  const included = new Map(features.map((f) => [f.id, f]));
  const { width, height, seed, features: source } = readProject(draft.project);
  const selection: Selection = { title, elevation, features: [] };
  const draftShapes = source.filter((f) => included.has(f.id));
  if (draftShapes.length !== features.length)
    throw new StudioError(422, "Duplicate or missing public feature.");
  const filtered: World = {
    title,
    width,
    height,
    seed,
    features: draftShapes.map(({ id, kind, points }) => {
      const field = included.get(id)!;
      if (field.kind !== kind || (!field.label && (kinds[kind] !== "Polygon" || field.description)))
        throw new StudioError(422, "Check the type and public label of each selected feature.");
      selection.features.push(field);
      return { id, kind, points, name: field.label, description: field.description };
    }),
  };
  // Preserve the artist's river path, then replace draft IDs (which may contain spoilers).
  const world = inkPaths(filtered);
  for (const [index, feature] of world.features.entries()) {
    world.features[index] = {
      ...feature,
      id: "feature-" + createHmac("sha256", draft.id).update(feature.id).digest("hex").slice(0, 32),
    };
  }
  const mapId = publicId(draft.id);
  const snapshotId = randomUUID();
  const record: RecordInfo = {
    mapId,
    selection,
    edition: {
      title,
      revision: draft.revision,
      createdAt: Date.now(),
      snapshotId,
      count: features.length,
    },
    shapes: world.features.map(fingerprint),
    settings: fingerprint([title, width, height, seed, elevation, world.features.map((f) => f.id)]),
  };
  return { record, approved: { mapId, snapshotId, world, elevation } };
}

export function compareEditions(ticket: string, after: RecordInfo, before?: RecordInfo): Review {
  const old = new Map(before?.selection.features.map((f, i) => [f.id, before.shapes[i]]));
  const added: string[] = [],
    changed: string[] = [],
    removed: string[] = [];
  for (const [index, feature] of after.selection.features.entries()) {
    const name = feature.label || feature.kind;
    if (!old.has(feature.id)) added.push(name);
    else if (old.get(feature.id) !== after.shapes[index]) changed.push(name);
    old.delete(feature.id);
  }
  for (const feature of before?.selection.features ?? [])
    if (old.has(feature.id)) removed.push(feature.label || feature.kind);
  return {
    ticket,
    edition: after.edition,
    added,
    changed,
    removed,
    mapChanged: !!before && before.settings !== after.settings,
  };
}
