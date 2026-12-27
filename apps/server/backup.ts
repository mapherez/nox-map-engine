import { createHash } from "node:crypto";
import {
  constants,
  copyFileSync,
  closeSync,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  readdirSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { databasePath, schemaVersion } from "./store";
import { readProject } from "../../packages/engine/src/authoring/world";

function checkDatabase(root: string) {
  const db = new DatabaseSync(databasePath(root), { readOnly: true });
  try {
    if (
      schemaVersion(db) !== 1 ||
      db.prepare("PRAGMA integrity_check").get()?.integrity_check !== "ok" ||
      db.prepare("PRAGMA foreign_key_check").get()
    )
      throw new Error("Invalid Studio database.");
    db.prepare("SELECT name FROM worlds").all();
    db.prepare("SELECT id, revision FROM maps").all();
    for (const row of db.prepare("SELECT project FROM revisions").iterate())
      readProject(JSON.parse(String(row.project)));
  } finally {
    db.close();
  }
}

function empty(directory: string) {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  if (lstatSync(directory).isSymbolicLink() || readdirSync(directory).length)
    throw new Error("Choose an empty destination directory.");
}

function hash(path: string) {
  const digest = createHash("sha256");
  const buffer = Buffer.alloc(65536);
  const fd = openSync(path, "r");
  try {
    for (;;) {
      const size = readSync(fd, buffer);
      if (!size) break;
      digest.update(buffer.subarray(0, size));
    }
    return digest.digest("hex");
  } finally {
    closeSync(fd);
  }
}

function files(root: string) {
  const names: string[] = [];
  function visit(name: string) {
    const path = join(root, name);
    const stat = lstatSync(path);
    if (stat.isFile()) names.push(name);
    else if (stat.isDirectory()) {
      for (const child of readdirSync(path)) visit(name + "/" + child);
    } else throw new Error("Only ordinary files and directories can be backed up.");
  }
  for (const sub of ["assets", "imports"]) visit(sub);
  return names.sort();
}

function copy(source: string, destination: string, names: string[]) {
  for (const folder of ["database", "imports", "assets"])
    mkdirSync(join(destination, folder), { mode: 0o700 });
  for (const file of names) {
    const target = join(destination, file);
    mkdirSync(dirname(target), { recursive: true, mode: 0o700 });
    copyFileSync(join(source, file), target, constants.COPYFILE_EXCL);
  }
}

function manifest(root: string) {
  if (
    !lstatSync(join(root, "database")).isDirectory() ||
    !lstatSync(databasePath(root)).isFile() ||
    readdirSync(join(root, "database")).length !== 1
  )
    throw new Error("Expected a single SQLite snapshot.");
  return (
    JSON.stringify(
      {
        version: 1,
        files: ["database/atlas.sqlite", ...files(root)].map((file) => [
          file,
          hash(join(root, file)),
        ]),
      },
      null,
      2,
    ) + "\n"
  );
}

function contains(root: string, dir: string) {
  const path = relative(realpathSync(root), realpathSync(dir));
  return path !== ".." && !path.startsWith(".." + sep);
}

export function backupStudio(root: string, destination: string) {
  if (!existsSync(databasePath(root))) throw new Error("Studio database not found.");
  empty(destination);
  if (
    contains(root, destination) &&
    (!existsSync(join(root, "backups")) || !contains(join(root, "backups"), destination))
  )
    throw new Error("Inside the data directory use backups/ only.");
  const writer = new DatabaseSync(databasePath(root));
  try {
    // Serialize the snapshot with the same write lock as revisions. Never copy a live WAL.
    writer.exec("PRAGMA busy_timeout = 5000; BEGIN IMMEDIATE;");
    const reader = new DatabaseSync(databasePath(root), { readOnly: true });
    try {
      if (schemaVersion(reader) !== 1) throw new Error("Unsupported Studio database version.");
      copy(root, destination, files(root));
      reader.prepare("VACUUM INTO ?").run(resolve(databasePath(destination)));
    } finally {
      reader.close();
    }
  } finally {
    writer.close();
  }
  checkDatabase(destination);
  writeFileSync(join(destination, "manifest.json"), manifest(destination), { flag: "wx" });
}

export function restoreStudio(snapshot: string, destination: string) {
  const expected = readFileSync(join(snapshot, "manifest.json"), "utf8");
  if (manifest(snapshot) !== expected) throw new Error("Backup integrity check failed.");
  checkDatabase(snapshot);
  empty(destination);
  if (contains(snapshot, destination)) throw new Error("Choose a destination outside the backup.");
  copy(snapshot, destination, ["database/atlas.sqlite", ...files(snapshot)]);
  if (manifest(destination) !== expected) throw new Error("Restored file integrity check failed.");
  checkDatabase(destination);
}
