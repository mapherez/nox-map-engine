import { DatabaseSync } from "node:sqlite";
import { readFile, writeFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import WKB from "ol/format/WKB.js";
import GeoJSON from "ol/format/GeoJSON.js";
import { readGeoPackage } from "../packages/cli/src/geopackage.js";
import { readProject, writeProject } from "../packages/engine/src/authoring/world.js";

// GeoPackage 1.4 simple 2D features. World settings travel as a non-spatial
// attributes table so a single .gpkg is enough to return to Studio.
const layers = { places: "Point", paths: "LineString", terrain: "Polygon" };
const srs = 100000;
const [, , input, output] = process.argv;

async function toGIS(project: ReturnType<typeof writeProject>) {
  const temp = await mkdtemp(join(tmpdir(), "nox-studio-"));
  const file = join(temp, "world.gpkg");
  try {
    const db = new DatabaseSync(file);
    try {
      db.exec(`PRAGMA application_id=1196444487;
        PRAGMA user_version=10400;
        BEGIN;
        CREATE TABLE gpkg_spatial_ref_sys(
          srs_name TEXT NOT NULL, srs_id INTEGER PRIMARY KEY,
          organization TEXT NOT NULL, organization_coordsys_id INTEGER NOT NULL,
          definition TEXT NOT NULL, description TEXT);
        INSERT INTO gpkg_spatial_ref_sys VALUES
          ('Undefined Cartesian',-1,'NONE',-1,'undefined',NULL),
          ('Undefined geographic',0,'NONE',0,'undefined',NULL),
          ('WGS 84',4326,'EPSG',4326,'GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433],AUTHORITY["EPSG","4326"]]',NULL),
          ('Atlas',${srs},'NONE',${srs},'LOCAL_CS["Atlas",LOCAL_DATUM["Atlas",32767],UNIT["metre",1],AXIS["Easting",EAST],AXIS["Northing",NORTH]]',NULL);
        CREATE TABLE gpkg_contents(
          table_name TEXT PRIMARY KEY NOT NULL, data_type TEXT NOT NULL, identifier TEXT UNIQUE,
          description TEXT DEFAULT '',last_change DATETIME NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
          min_x DOUBLE,min_y DOUBLE,max_x DOUBLE,max_y DOUBLE,srs_id INTEGER REFERENCES gpkg_spatial_ref_sys(srs_id));
        CREATE TABLE gpkg_geometry_columns(
          table_name TEXT NOT NULL UNIQUE REFERENCES gpkg_contents(table_name),column_name TEXT NOT NULL,
          geometry_type_name TEXT NOT NULL,srs_id INTEGER NOT NULL REFERENCES gpkg_spatial_ref_sys(srs_id),
          z TINYINT NOT NULL,m TINYINT NOT NULL,PRIMARY KEY(table_name,column_name));
        CREATE TABLE atlas_project(fid INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL,
          width DOUBLE NOT NULL,height DOUBLE NOT NULL,seed INTEGER NOT NULL);
        INSERT INTO gpkg_contents(table_name,data_type,identifier) VALUES('atlas_project','attributes','atlas_project');`);
      const { title, width, height, seed } = project.atlas;
      db.prepare("INSERT INTO atlas_project(title,width,height,seed) VALUES(?,?,?,?)").run(
        title,
        width,
        height,
        seed,
      );
      const json = new GeoJSON(),
        wkb = new WKB({ hex: false, ewkb: false, geometryLayout: "XY" });
      // Little endian, non-empty, standard binary, with the envelope omitted.
      const header = Buffer.from([0x47, 0x50, 0, 1, 0, 0, 0, 0]);
      header.writeInt32LE(srs, 4);
      for (const [table, type] of Object.entries(layers)) {
        db.exec(`CREATE TABLE ${table}(fid INTEGER PRIMARY KEY AUTOINCREMENT, geom ${type.toUpperCase()} NOT NULL,
          atlas_id TEXT NOT NULL UNIQUE, kind TEXT NOT NULL, name TEXT, description TEXT, ordinal INTEGER);`);
        db.prepare(
          "INSERT INTO gpkg_contents(table_name,data_type,identifier,srs_id) VALUES(?,'features',?,?)",
        ).run(table, table, srs);
        db.prepare("INSERT INTO gpkg_geometry_columns VALUES(?,'geom',?,?,0,0)").run(
          table,
          type.toUpperCase(),
          srs,
        );
        const insert = db.prepare(
          `INSERT INTO ${table}(geom,atlas_id,kind,name,description,ordinal) VALUES(?,?,?,?,?,?)`,
        );
        for (const [index, f] of project.features.entries()) {
          if (f.geometry.type !== type) continue;
          const { atlas_id, kind, name, description } = f.properties;
          const bytes = wkb.writeGeometry(json.readGeometry(f.geometry)) as ArrayBuffer;
          insert.run(
            Buffer.concat([header, Buffer.from(bytes)]),
            atlas_id,
            kind,
            name,
            description,
            index,
          );
        }
      }
      db.exec("COMMIT");
    } finally {
      db.close();
    }
    await writeFile(output, await readFile(file), { flag: "wx" });
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

async function fromGIS() {
  const db = new DatabaseSync(input, { readOnly: true });
  let atlas;
  try {
    db.exec("PRAGMA trusted_schema = OFF");
    atlas = db.prepare("SELECT title,width,height,seed FROM atlas_project LIMIT 1").get();
    const grids = db
      .prepare(
        "SELECT srs_id FROM gpkg_geometry_columns WHERE table_name IN ('places','paths','terrain')",
      )
      .all();
    if (!atlas || grids.length !== 3 || grids.some((row) => row.srs_id !== srs))
      throw new Error("Use a Studio GeoPackage in the original local grid.");
  } finally {
    db.close();
  }
  const parts = await readGeoPackage(
    input,
    Object.keys(layers).map((table) => ({
      table,
      fields: ["atlas_id", "kind", "name", "description", "ordinal"],
    })),
  );
  const features = parts
    .flatMap((p) => p.features)
    .sort(
      (a, b) => Number(a.properties.ordinal ?? Infinity) - Number(b.properties.ordinal ?? Infinity),
    );
  const project = readProject({
    type: "FeatureCollection",
    atlas: { ...atlas, version: 1 },
    features,
  });
  await writeFile(output, JSON.stringify(writeProject(project), null, 2) + "\n", { flag: "wx" });
}
if (input?.endsWith(".json") && output?.endsWith(".gpkg"))
  await toGIS(writeProject(readProject(JSON.parse(await readFile(input, "utf8")))));
else if (input?.endsWith(".gpkg") && output?.endsWith(".json")) await fromGIS();
else throw new Error("Pass an .atlas.json and a new .gpkg path or the reverse.");
console.log(`Converted ${input} to ${output}`);
