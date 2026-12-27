import { test, expect } from "@playwright/test";
import type { MapEngine, Entity } from "@nox-map/engine";

test("Svelte mounts an independent map, handles resize, and disposes its resources", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("#map-title")).toHaveText("Emerald Coast");
  const result = await page.evaluate(async () => {
    const entry = "/src/testing.ts";
    const { MapCanvas, MemoryDataSource, mount, unmount } = await import(entry);
    const viewer = window.noxEngine;
    const base = viewer.getMap();
    const snapshot = {
      ...base,
      sources: [],
      layers: base.layers.filter((layer) => layer.type === "vector"),
      entities: viewer.getEntities(),
    };
    const source = new MemoryDataSource([snapshot, { ...snapshot, mapId: "second" }]);
    const host = document.createElement("div");
    host.style.cssText = "width:480px;height:340px;position:fixed;top:0;left:0";
    document.body.append(host);
    const camera = viewer.getState().camera!;
    let engine!: MapEngine;
    let lifetime!: AbortSignal;
    let selected: string | undefined;
    let ready!: () => void;
    const loaded = new Promise<void>((resolve) => (ready = resolve));
    const component = mount(MapCanvas, {
      target: host,
      props: {
        dataSource: source,
        mapId: base.mapId,
        initialView: camera,
        controls: true,
        onready: (instance: MapEngine, _: HTMLElement, signal: AbortSignal) => {
          engine = instance;
          lifetime = signal;
          instance.on("mapchange", ready);
        },
        onselect: ({ entity }: { entity?: Entity }) => (selected = entity?.id),
      },
    });
    await loaded;
    const zoom = engine.getState().camera!.zoom;
    host.style.width = "600px";
    await new Promise<void>((done) =>
      requestAnimationFrame(() => requestAnimationFrame(() => done())),
    );
    const center = engine.mapToScreen(engine.getState().camera!.center)!;
    await engine.loadMap("second");
    engine.selectEntity("harbor");
    const id = engine.getState().mapId;
    const independent = !viewer.getState().selectedEntityId;
    const toolbar = host.querySelectorAll(".nox-toolbar").length;
    await unmount(component);
    const disposed = lifetime.aborted && !host.querySelector(".nox-toolbar,canvas,.ol-viewport");
    host.remove();
    return { zoom, camera, center, id, selected, independent, toolbar, disposed };
  });
  expect(result.zoom).toBeCloseTo(result.camera.zoom);
  expect(result.center[0]).toBeCloseTo(300);
  expect(result.id).toBe("second");
  expect(result.selected).toBe("harbor");
  expect(result.independent).toBe(true);
  expect(result.toolbar).toBe(1);
  expect(result.disposed).toBe(true);
});

test("unmounting Studio during terrain generation terminates the worker", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(page.locator("#map-title")).toHaveText("Emerald Coast");
  const counts = await page.evaluate(async () => {
    const entry = "/src/testing.ts";
    const { Studio, mount, unmount, flushSync } = await import(entry);
    const host = document.createElement("div");
    document.body.append(host);
    const Original = window.Worker;
    let started = 0,
      stopped = 0;
    window.Worker = class extends Original {
      constructor(url: URL | string, options?: WorkerOptions) {
        super(url, options);
        started++;
      }
      override terminate() {
        stopped++;
        super.terminate();
      }
    };
    try {
      const app = mount(Studio, { target: host });
      flushSync();
      const pending = started - stopped;
      await unmount(app);
      await new Promise<void>((done) => requestAnimationFrame(() => done()));
      return { pending, started, stopped };
    } finally {
      window.Worker = Original;
      host.remove();
    }
  });
  expect(counts).toEqual({ pending: 1, started: 1, stopped: 1 });
  expect(errors).toEqual([]);
});
