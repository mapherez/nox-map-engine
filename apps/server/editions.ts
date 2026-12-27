import { createHash, randomUUID } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { editionFile, entry, readCatalog, snapshotPattern } from "./maps";
import type { RecordInfo } from "./projection";
import { validateFiles, type Files } from "./render";
import { StudioError } from "./store";

export interface Bundle {
  info: RecordInfo;
  files: Files;
}

function digest(files: Files) {
  const hash = createHash("sha256");
  for (const name of [...files.keys()].sort()) {
    const bytes = files.get(name)!;
    hash.update(JSON.stringify([name, bytes.byteLength])).update(bytes);
  }
  return hash.digest("hex");
}

function readFiles(folder: string): Files {
  const files: Files = new Map();
  for (const name of readdirSync(folder)) {
    if (!editionFile.test(name)) throw new Error("Unexpected edition file.");
    files.set(name, readFileSync(join(folder, name)));
  }
  return files;
}

function writeFiles(folder: string, files: Files) {
  mkdirSync(folder);
  for (const [file, bytes] of files) {
    if (!editionFile.test(file)) throw new Error("Unexpected edition file.");
    writeFileSync(join(folder, file), bytes, { flag: "wx", flush: true });
  }
  if (digest(readFiles(folder)) !== digest(files)) throw new Error("Incomplete edition copy.");
}

export function catalogItem(info: RecordInfo) {
  return entry(info.mapId, info.edition.snapshotId, info.edition.title);
}

// The private archive is included in normal Studio backups. Only the active catalog
// lives on the public mount. Restoring a Studio backup never republishes an edition.
export function editions(root: string, publicRoot: string) {
  const archive = join(root, "assets", "editions");
  const maps = join(publicRoot, "maps");
  function directory(mapId: string, id: string) {
    if (!snapshotPattern.test(id) || !/^map-[0-9a-f]{32}$/.test(mapId))
      throw new StudioError(400, "Invalid edition.");
    return join(archive, mapId, id);
  }
  function metadata(mapId: string, id: string) {
    const path = join(directory(mapId, id), "record.json");
    if (!existsSync(path)) throw new StudioError(404, "Edition archive not found.");
    const { info, checksum } = JSON.parse(readFileSync(path, "utf8")) as {
      info: RecordInfo;
      checksum: string;
    };
    if (info.mapId !== mapId || info.edition.snapshotId !== id)
      throw new Error("Invalid edition record.");
    return { info, checksum };
  }

  function current(mapId: string) {
    return (
      readCatalog(publicRoot).maps.find((item) => item.mapId === mapId)?.currentSnapshotId ?? null
    );
  }

  function check(mapId: string, previous: unknown) {
    if (current(mapId) !== previous) throw new StudioError(409, "The live edition changed.");
  }

  function activate(mapId: string, previous: string | null, bundle?: Bundle) {
    const catalog = readCatalog(publicRoot);
    const index = catalog.maps.findIndex((item) => item.mapId === mapId);
    if ((catalog.maps[index]?.currentSnapshotId ?? null) !== previous)
      throw new StudioError(409, "The live edition changed.");
    mkdirSync(maps, { recursive: true });
    const pending = join(maps, ".catalog-" + randomUUID());
    let newFolder: string | undefined, newArchive: string | undefined;
    try {
      if (bundle) {
        const { info, files } = bundle;
        const id = info.edition.snapshotId;
        if (info.mapId !== mapId || previous === id) throw new StudioError(409, "Already active.");
        const dest = directory(mapId, id);
        if (!existsSync(dest)) {
          mkdirSync(dest, { recursive: true });
          newArchive = dest;
          writeFiles(join(dest, "files"), files);
          writeFileSync(
            join(dest, "record.json"),
            JSON.stringify({ info, checksum: digest(files) }),
            { flag: "wx", flush: true },
          );
        }
        const target = join(maps, id);
        if (existsSync(target)) {
          if (digest(readFiles(target)) !== digest(files)) throw new Error("Edition ID collision.");
        } else {
          newFolder = target;
          writeFiles(target, files);
        }
        const item = catalogItem(info);
        if (index < 0) catalog.maps.push(item);
        else catalog.maps[index] = item;
      } else {
        if (index < 0) throw new StudioError(409, "No active edition.");
        catalog.maps.splice(index, 1);
      }
      writeFileSync(pending, JSON.stringify(catalog), { flag: "wx", flush: true });
      // One atomic switch. The reader never serves any snapshot outside this catalog.
      renameSync(pending, join(maps, "catalog.json"));
    } catch (error) {
      rmSync(pending, { force: true });
      for (const folder of [newFolder, newArchive])
        if (folder) rmSync(folder, { recursive: true, force: true });
      throw error;
    }
    if (previous && snapshotPattern.test(previous)) {
      try {
        rmSync(join(maps, previous), { recursive: true, force: true });
      } catch {
        console.warn("Retired edition is blocked. Check published volume permissions.");
      }
    }
  }

  return {
    current,
    check,
    activate,
    list(mapId: string) {
      const folder = join(archive, mapId);
      if (!existsSync(folder)) return [];
      return readdirSync(folder)
        .filter((id) => snapshotPattern.test(id) && existsSync(join(folder, id, "record.json")))
        .map((id) => metadata(mapId, id).info.edition)
        .sort((a, b) => b.createdAt - a.createdAt);
    },
    info: (mapId: string, id: string) => metadata(mapId, id).info,
    load(mapId: string, id: string): Bundle {
      const { info, checksum } = metadata(mapId, id);
      const files = readFiles(join(directory(mapId, id), "files"));
      if (digest(files) !== checksum) throw new Error("Archived edition failed verification.");
      validateFiles({ mapId, snapshotId: id, world: { title: info.edition.title } }, files);
      return { info, files };
    },
  };
}
