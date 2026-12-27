import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { PublishingState } from "../studio-api";
import type { MapFiles } from "./maps";
import { editions, catalogItem, type Bundle } from "./editions";
import { compareEditions, projectEdition, publicId } from "./projection";
import { renderOffThread } from "./render";
import { StudioError, type StudioStore } from "./store";

const base = z.number().int().positive();
const previous = z.uuid().nullable();
const previewInput = z.union([
  z.strictObject({ base, previous, selection: z.unknown() }),
  z.strictObject({ base, previous, restore: z.uuid() }),
]);
const withdrawInput = z.strictObject({ base, previous: z.uuid() });
const confirmInput = z.strictObject({ ticket: z.uuid() });

interface Ticket {
  map: string;
  revision: number;
  previous: string | null;
  bundle: Bundle;
  expires: number;
}

export function publisher(
  store: StudioStore,
  root: string,
  published: string,
  render = renderOffThread,
) {
  const archive = editions(root, published);
  const pending = new Map<string, Ticket>();
  let building = false;
  function lookup(ticket: string) {
    const item = pending.get(ticket);
    if (!item || Date.now() >= item.expires) {
      pending.delete(ticket);
      throw new StudioError(410, "Review expired.");
    }
    return item;
  }

  return {
    state(id: string): PublishingState {
      store.load(id);
      const mapId = publicId(id);
      const current = archive.current(mapId);
      const editions = archive.list(mapId);
      return {
        current,
        editions,
        selection:
          current && editions.some((e) => e.snapshotId === current)
            ? archive.info(mapId, current).selection
            : undefined,
      };
    },
    async preview(id: string, data: unknown) {
      const parsed = previewInput.safeParse(data);
      if (!parsed.success) throw new StudioError(400, "Invalid review.");
      const request = parsed.data;
      if (building) throw new StudioError(429, "A review is being rendered.");
      const draft = store.load(id);
      const mapId = publicId(id);
      if (draft.revision !== request.base) throw new StudioError(409, "The draft changed.");
      archive.check(mapId, request.previous);
      const before = request.previous ? archive.info(mapId, request.previous) : undefined;
      let bundle: Bundle;
      if ("restore" in request) {
        if (request.restore === request.previous)
          throw new StudioError(409, "Edition already active.");
        bundle = archive.load(mapId, request.restore);
      } else {
        const { record, approved } = projectEdition(draft, request.selection);
        building = true;
        try {
          bundle = { info: record, files: await render(approved) };
        } finally {
          building = false;
        }
      }
      // A save or withdrawal may have completed while the renderer was running.
      store.withRevision(id, request.base, () => archive.check(mapId, request.previous));
      const ticket = randomUUID();
      while (pending.size >= 4) pending.delete(pending.keys().next().value!);
      pending.set(ticket, {
        map: id,
        revision: request.base,
        previous: request.previous,
        bundle,
        expires: Date.now() + 20 * 60 * 1000,
      });
      return compareEditions(ticket, bundle.info, before);
    },
    view(ticket: string): MapFiles {
      const { bundle } = lookup(ticket);
      return {
        catalog: { maps: [catalogItem(bundle.info)] },
        read: (_id, name) => bundle.files.get(name),
      };
    },
    publish(id: string, data: unknown) {
      const parsed = confirmInput.safeParse(data);
      if (!parsed.success) throw new StudioError(400, "Review the edition before publishing.");
      const ticket = parsed.data.ticket;
      const item = lookup(ticket);
      if (item.map !== id) throw new StudioError(404, "Unknown review.");
      store.withRevision(id, item.revision, () =>
        archive.activate(publicId(id), item.previous, item.bundle),
      );
      pending.delete(ticket);
    },
    withdraw(id: string, data: unknown) {
      const parsed = withdrawInput.safeParse(data);
      if (!parsed.success) throw new StudioError(400, "Invalid withdrawal.");
      store.withRevision(id, parsed.data.base, () =>
        archive.activate(publicId(id), parsed.data.previous),
      );
      for (const [ticket, item] of pending) if (item.map === id) pending.delete(ticket);
    },
  };
}

export type Publisher = ReturnType<typeof publisher>;
