import type { MapInfo, SavedMap } from "../../../studio-api";
import { studio as en } from "../locales/studio";
import { Conflict, studioClient, type StudioClient } from "./storage";
import type { World } from "@nox-map/authoring";

export class Persistence {
  client: StudioClient;
  active = $state.raw<MapInfo>();
  saving = $state(false);
  loading = $state(false);
  failure = $state<"save" | "conflict" | "load">();
  private parent?: string;
  private signal: AbortSignal;

  constructor(session: string, signal: AbortSignal) {
    this.client = studioClient(session, signal);
    this.signal = signal;
  }

  status(editing: boolean) {
    if (this.saving) return en.saving;
    if (this.loading) return en.loading;
    if (this.failure === "conflict") return en.conflict;
    if (this.failure === "save") return en.saveFailed;
    if (this.failure === "load") return en.openError;
    if (editing) return en.unsavedDraft;
    return this.active ? en.savedVersion(this.active.revision) : en.pendingFirstSave;
  }

  private select(map?: MapInfo) {
    this.active = map;
    this.failure = undefined;
    const url = new URL(location.href);
    if (map) url.searchParams.set("map", map.id);
    else url.searchParams.delete("map");
    window.history.replaceState(window.history.state, "", url);
  }

  async load(display: (data?: SavedMap) => Promise<boolean>, id?: string, target?: number) {
    this.loading = true;
    const failed = this.failure ?? "load";
    try {
      if (!id) id = (await this.client.catalog()).maps[0]?.id;
      const data =
        this.active && target !== undefined
          ? await this.client.restore(this.active, target)
          : id
            ? await this.client.load(id)
            : undefined;
      if (this.signal.aborted) return;
      if (await display(data)) {
        this.select(data);
        this.parent = data?.worldId;
      } else this.failure = failed;
    } catch (error) {
      this.failure = error instanceof Conflict ? "conflict" : failed;
    } finally {
      this.loading = false;
    }
  }

  // An import never updates the previously open map, even if its first save fails.
  startMap(worldId?: string) {
    this.parent = worldId;
    this.select();
  }

  async save(world: World, copy = false) {
    this.saving = true;
    try {
      const current = this.active;
      const map =
        current && !copy
          ? await this.client.save(current, world)
          : await this.client.create(world, this.parent);
      if (this.signal.aborted) return false;
      this.select(map);
      this.parent = map.worldId;
      return true;
    } catch (error) {
      this.failure = error instanceof Conflict || this.failure === "conflict" ? "conflict" : "save";
      return false;
    } finally {
      this.saving = false;
    }
  }
}
