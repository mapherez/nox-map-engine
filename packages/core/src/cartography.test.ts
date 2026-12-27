import { describe, it, expect } from "vite-plus/test";
import { fixture } from "../../../tests/fixtures.js";
import {
  entityBounds,
  importGeoJSON,
  importLocalFeatures,
  measureLine,
  validateSnapshot,
  validateEntities,
  type Entity,
  type LineGeometry,
} from "./index.js";

const local = { kind: "local", units: "km" } as const;
const geo = { kind: "geographic", crs: "EPSG:4326" } as const;
const multi: LineGeometry = {
  type: "MultiLineString",
  coordinates: [
    [
      [10, 2],
      [13, 6],
    ],
    [
      [200, 30],
      [205, 42],
    ],
  ],
};
const road: Entity = { id: "road", layerId: "regions", geometry: multi };
const collection = (geometry: unknown) => ({
  type: "FeatureCollection",
  features: [{ id: "a", type: "Feature", properties: { name: "Path" }, geometry }],
});

describe("paths", () => {
  it("measures and bounds the paths independently of raster resolution or gaps", () => {
    expect(entityBounds(road)).toEqual([10, 2, 205, 42]);
    expect(measureLine(multi, local)).toEqual({ length: 18, units: "km" });
    expect(
      measureLine(
        {
          type: "LineString",
          coordinates: [
            [0, 60],
            [1, 60],
          ],
        },
        geo,
      ).length,
    ).toBeCloseTo(55597, 0);
    expect(
      measureLine(
        {
          type: "LineString",
          coordinates: [
            [0, 0],
            [0, 1],
          ],
        },
        geo,
      ).units,
    ).toBe("m");
  });
  it("applies the same rules to styles and lines in a snapshot and upserts", () => {
    const style: Entity["style"] = {
      strokeDash: [6, 2],
      casingColor: "#333",
      casingWidth: 1,
      labelOffset: [0, 5],
      labelPlacement: "line",
      selected: { strokeDash: [], textHaloWidth: 0 },
    };
    const map = fixture();
    const entity = { ...road, style };
    expect(validateSnapshot({ ...map, entities: [entity] }).entities).toEqual([entity]);
    expect(validateEntities([entity], map)).toEqual([entity]);
    for (const bad of [
      { strokeDash: [0, -2] },
      { casingWidth: -1 },
      { textHaloWidth: NaN },
      { labelPlacement: "anywhere" },
    ])
      expect(() => validateSnapshot({ ...map, entities: [{ ...entity, style: bad }] })).toThrow();
  });
  it.each([
    { type: "LineString", coordinates: [[2, 1]] },
    {
      type: "LineString",
      coordinates: [
        [2, 1],
        [4, Infinity],
      ],
    },
    { type: "MultiLineString", coordinates: [] },
    {
      type: "MultiLineString",
      coordinates: [
        [
          [2, 1],
          [3, 4],
        ],
        [],
      ],
    },
  ])("rejects malformed $type", (geometry) => {
    expect(() => validateSnapshot({ ...fixture(), entities: [{ ...road, geometry }] })).toThrow();
    expect(() => importGeoJSON(collection(geometry), { layerId: "a" })).toThrow();
  });
  it("checks antimeridian and latitude within each part, never between them", () => {
    const valid = {
      type: "MultiLineString",
      coordinates: [
        [
          [177, 0],
          [178, 1],
        ],
        [
          [-177, 0],
          [-178, 1],
        ],
      ],
    };
    const map = {
      ...fixture(),
      coordinateSystem: geo,
      bounds: [-180, -70, 180, 70],
      initialView: undefined,
    };
    expect(importGeoJSON(collection(valid), { layerId: "a" })[0].geometry).toEqual(valid);
    expect(
      validateSnapshot({ ...map, entities: [{ ...road, geometry: valid }] }).entities,
    ).toHaveLength(1);
    const bad = {
      ...valid,
      coordinates: [
        [
          [177, 0],
          [-178, 1],
        ],
      ],
    };
    expect(() => importGeoJSON(collection(bad), { layerId: "a" })).toThrow("antimeridian");
    expect(() =>
      validateEntities([{ ...road, geometry: bad } as Entity], {
        ...fixture(),
        coordinateSystem: geo,
      }),
    ).toThrow("antimeridian");
    expect(() =>
      importGeoJSON(
        collection({
          type: "LineString",
          coordinates: [
            [0, 70],
            [0, 89],
          ],
        }),
        { layerId: "a" },
      ),
    ).toThrow("Mercator");
  });
});

describe("explicit local import", () => {
  it("preserves input, names and path boundaries while converting orientation and scale", () => {
    const data = collection(multi);
    const original = structuredClone(data);
    const [entity] = importLocalFeatures(data, {
      layerId: "a",
      origin: [10, 50],
      scale: 0.5,
      yAxis: "up",
    });
    expect(entity.geometry.coordinates).toEqual([
      [
        [0, 24],
        [1.5, 22],
      ],
      [
        [95, 10],
        [97.5, 4],
      ],
    ]);
    expect(entity.label).toBe("Path");
    expect(data).toEqual(original);
    expect(importLocalFeatures(data, { layerId: "a", yAxis: "down" })[0].geometry).toEqual(multi);
    expect(() => importGeoJSON(data, { layerId: "a" })).toThrow("Mercator");
    expect(() => importGeoJSON({ ...data, crs: {} }, { layerId: "a" })).toThrow("CRS");
    expect(() => importLocalFeatures(data, { layerId: "a", scale: 0, yAxis: "up" })).toThrow(
      "scale",
    );
  });
  it("maps holes and multipolygons using the same transform", () => {
    const geometry = fixture().entities[1].geometry;
    const [e] = importLocalFeatures(
      collection({ type: "MultiPolygon", coordinates: [geometry.coordinates] }),
      { layerId: "a", origin: [0, 400], yAxis: "up" },
    );
    expect(entityBounds(e)).toEqual([100, 100, 300, 300]);
    expect(e.geometry.coordinates).toMatchObject([
      [
        expect.any(Array),
        [
          [150, 250],
          [250, 250],
          [250, 150],
          [150, 150],
          [150, 250],
        ],
      ],
    ]);
  });
});
