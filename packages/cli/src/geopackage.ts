import type { DatabaseSync } from "node:sqlite";
import WKB from "ol/format/WKB.js";
import GeoJSON from "ol/format/GeoJSON.js";

const wkb = new WKB();
const json = new GeoJSON();

// OGC GeoPackage 1.4, section 2.1.3. The nested WKB has its own byte order.
function geometry(value: unknown, srs: number) {
  if (
    !(value instanceof Uint8Array) ||
    value.length < 8 ||
    value[0] !== 0x47 ||
    value[1] !== 0x50 ||
    value[2] !== 0
  )
    throw new Error("Missing geometry or invalid GeoPackage header");
  const flags = value[3];
  const envelope = [0, 32, 48, 48, 64][(flags >> 1) & 7];
  if ((flags & 0xf0) !== 0 || envelope === undefined || value.length < 8 + envelope + 5)
    throw new Error("Invalid, empty or extended GeoPackage geometry");
  const view = new DataView(value.buffer, value.byteOffset, value.byteLength);
  if (view.getInt32(4, (flags & 1) !== 0) !== srs)
    throw new Error("Geometry SRS differs from its layer");
  return json.writeGeometryObject(wkb.readGeometry(value.subarray(8 + envelope)));
}

interface TableRequest {
  table: string;
  fields: string[];
}

function identifier(name: string) {
  return '"' + name.replaceAll('"', '""') + '"';
}

function readTable(db: DatabaseSync, { table, fields }: TableRequest, expectedSrs?: number) {
  const column = db
    .prepare("SELECT column_name, srs_id FROM gpkg_geometry_columns WHERE table_name = ?")
    .get(table);
  if (!column || typeof column.column_name !== "string" || typeof column.srs_id !== "number")
    throw new Error(`Missing GeoPackage feature table: ${table}`);
  const { column_name: name, srs_id: srs } = column;
  if (expectedSrs !== undefined && srs !== expectedSrs)
    throw new Error(
      `Layer ${table} uses a different SRS. Reproject the layers into one grid first.`,
    );
  // Leave notes, attachments and other unrequested columns in the source database.
  const columns = new Set(
    db
      .prepare("SELECT name FROM pragma_table_info(?)")
      .all(table)
      .map((c) => c.name),
  );
  const selected = new Set([name, ...fields.filter((field) => columns.has(field))]);
  const query = `SELECT ${Array.from(selected, identifier).join(", ")} FROM ${identifier(table)}`;
  const features = [];
  for (const row of db.prepare(query).iterate()) {
    try {
      const shape = geometry(row[name], srs);
      delete row[name];
      features.push({ type: "Feature", geometry: shape, properties: row });
    } catch (error) {
      throw new Error(`${table}, row ${features.length + 1}: ${(error as Error).message}`, {
        cause: error,
      });
    }
  }
  return { srs, collection: { type: "FeatureCollection", features } };
}

export async function readGeoPackage(input: string, tables: TableRequest[]) {
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(input, { readOnly: true });
  try {
    db.exec("PRAGMA trusted_schema = OFF; BEGIN");
    let srs: number | undefined;
    return tables.map((table) => {
      const result = readTable(db, table, srs);
      srs = result.srs;
      return result.collection;
    });
  } finally {
    db.close();
  }
}
