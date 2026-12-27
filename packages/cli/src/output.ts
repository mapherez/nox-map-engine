import sharp from "sharp";
import { mkdir, mkdtemp, writeFile, rename, readdir, rm, stat } from "node:fs/promises";
import { dirname, join, basename } from "node:path";
import { validateSnapshot, type MapSnapshot } from "@nox-map/core";

export async function rasterSize(input: string) {
  const metadata = await sharp(input, { limitInputPixels: 2_500_000_000 }).metadata();
  if (!metadata.width || !metadata.height || (metadata.pages ?? 1) > 1)
    throw new Error("Expected a single raster image");
  const rotated = [5, 6, 7, 8].includes(metadata.orientation ?? 1);
  const width = rotated ? metadata.height : metadata.width,
    height = rotated ? metadata.width : metadata.height;
  return { width, height };
}

async function writePyramid(input: string, temporary: string, format: "png" | "jpeg") {
  const pipeline = sharp(input, { limitInputPixels: 2_500_000_000 }).autoOrient();
  const formatted = format === "jpeg" ? pipeline.jpeg({ quality: 90 }) : pipeline.png();
  const generated = join(temporary, "tiles-generated");
  await formatted
    .tile({
      layout: "google",
      size: 256,
      overlap: 0,
      depth: "onetile",
      centre: false,
      skipBlanks: -1,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .toFile(generated);
  // Inspect generated levels instead of relying on a decoder's rounding convention.
  const levels = (await readdir(generated)).filter((n) => /^\d+$/.test(n)).map(Number);
  if (!levels.length) throw new Error("Tile generator produced no pyramid");
  // libvips google layout is z/y/x; the public engine format is z/x/y.
  for (const level of levels) {
    for (const y of (await readdir(join(generated, String(level)))).filter((n) =>
      /^\d+$/.test(n),
    )) {
      for (const file of await readdir(join(generated, String(level), y))) {
        const match = /^(\d+)\.(png|jpg)$/.exec(file);
        if (!match) continue;
        const destination = join(temporary, "tiles", String(level), match[1]);
        await mkdir(destination, { recursive: true });
        await rename(
          join(generated, String(level), y, file),
          join(destination, `${y}.${match[2]}`),
        );
      }
    }
  }
  if (dirname(generated) === temporary && basename(generated) === "tiles-generated")
    await rm(generated, { recursive: true, force: true });
  return Math.max(...levels);
}

/** Publish a complete catalog in one rename. A failed conversion leaves the destination untouched. */
export async function publishMap(
  out: string,
  value: MapSnapshot,
  input?: string,
): Promise<MapSnapshot> {
  const snapshot = validateSnapshot(value);
  if (
    await stat(out).then(
      () => true,
      (error) => {
        if (error.code === "ENOENT") return false;
        throw error;
      },
    )
  )
    throw new Error("Output already exists; choose a new directory");
  await mkdir(dirname(out), { recursive: true });
  const temporary = await mkdtemp(join(dirname(out), ".prepare-"));
  try {
    if (input) {
      const source = snapshot.sources[0];
      if (source.type === "raster-pyramid") {
        source.maxLevel = await writePyramid(
          input,
          temporary,
          source.template.endsWith(".jpg") ? "jpeg" : "png",
        );
      } else if (source.type === "image") {
        await sharp(input)
          .autoOrient()
          .webp({ quality: 92 })
          .toFile(join(temporary, "background.webp"));
      }
      await sharp(input, { limitInputPixels: 2_500_000_000 })
        .autoOrient()
        .resize({ width: 480, height: 320, fit: "inside", withoutEnlargement: true })
        .png()
        .toFile(join(temporary, "thumbnail.png"));
    }
    const { entities, ...manifest } = snapshot;
    await writeFile(join(temporary, "entities.json"), JSON.stringify(entities, null, 2) + "\n");
    await writeFile(
      join(temporary, "map.json"),
      JSON.stringify({ ...manifest, entitiesUrl: "./entities.json" }, null, 2) + "\n",
    );
    await writeFile(
      join(temporary, "catalog.json"),
      JSON.stringify(
        {
          maps: [
            {
              mapId: snapshot.mapId,
              title: snapshot.title,
              thumbnail: input ? { uri: "./thumbnail.png" } : undefined,
              currentSnapshotId: snapshot.snapshotId,
              snapshots: { [snapshot.snapshotId]: "./map.json" },
            },
          ],
        },
        null,
        2,
      ) + "\n",
    );
    await rename(temporary, out);
    return snapshot;
  } catch (error) {
    // This path is created by mkdtemp, and must remain inside the checked output parent.
    if (dirname(temporary) === dirname(out) && basename(temporary).startsWith(".prepare-"))
      await rm(temporary, { recursive: true, force: true });
    throw error;
  }
}
