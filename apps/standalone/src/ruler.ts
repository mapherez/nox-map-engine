import {
  type MapEngine,
  coordinateToScreen,
  screenToCoordinate,
  measureLine,
  type Camera,
  type Position,
  formatDistance,
} from "@nox-map/browser";
import { en as locale } from "./locales/en";

// The sketch belongs to this viewer only. It never becomes a searchable or shared entity.
export function mountRuler(engine: MapEngine, signal: AbortSignal, stage: HTMLElement) {
  const map = stage.querySelector<HTMLElement>("#map")!;
  const toggle = stage.querySelector<HTMLButtonElement>("#measure")!;
  const undo = stage.querySelector<HTMLButtonElement>("#undo-measure")!;
  const status = stage.querySelector<HTMLElement>("#distance")!;
  const panel = stage.querySelector<HTMLElement>("#ruler")!;
  const help = stage.querySelector<HTMLElement>("#map-help")!;
  const scale = stage.querySelector<HTMLElement>("#map-scale")!;
  const scaleLine = stage.querySelector<HTMLElement>("#scale-line")!;
  const scaleValue = stage.querySelector<HTMLElement>("#scale-value")!;
  const line = stage.querySelector<SVGSVGElement>("#ruler-line")!;
  const nodes = line.querySelector("g")!;
  const points: Position[] = [];
  let active = false;
  let model: ReturnType<MapEngine["getMap"]> | undefined;
  const drawScale = (camera: Camera) => {
    if (!model) return;
    const cs = model.coordinateSystem;
    const size: Position = [map.clientWidth, map.clientHeight];
    // Sample one CSS pixel at the centre so geographic scale follows latitude.
    const adjacent = screenToCoordinate([size[0] / 2 + 1, size[1] / 2], camera, size, cs);
    const { length: perPixel, units } = measureLine(
      { type: "LineString", coordinates: [camera.center, adjacent] },
      cs,
    );
    const limit = 112 * perPixel;
    scale.hidden = !Number.isFinite(limit) || limit <= 0;
    if (scale.hidden) return;
    const power = 10 ** Math.floor(Math.log10(limit));
    const length = power * (limit >= 5 * power ? 5 : limit >= 2 * power ? 2 : 1);
    scaleLine.style.width = `${length / perPixel}px`;
    scaleValue.textContent = formatDistance({ length, units });
  };
  const draw = (camera?: Camera) => {
    if (!model || !camera || !active) return;
    const size: Position = [map.clientWidth, map.clientHeight];
    const cs = model.coordinateSystem;
    const pixels = points.map((p) => coordinateToScreen(p, camera, size, cs));
    const coords = pixels.map((pair) => pair.join(",")).join(" ");
    for (const path of line.querySelectorAll("polyline")) path.setAttribute("points", coords);
    pixels.forEach(([x, y], i) => {
      const circle = nodes.children[i];
      circle.setAttribute("cx", String(x));
      circle.setAttribute("cy", String(y));
    });
  };
  const update = () => {
    if (!model) return;
    undo.disabled = !points.length;
    status.textContent =
      points.length < 2
        ? points.length
          ? locale.nextPoint
          : locale.startPoint
        : formatDistance(
            measureLine({ type: "LineString", coordinates: points }, model.coordinateSystem),
          );
    draw(engine.getState().camera);
  };
  const setActive = (value: boolean) => {
    active = value;
    toggle.setAttribute("aria-pressed", String(active));
    toggle.querySelector("span")!.textContent = active ? locale.finishMeasure : locale.measure;
    toggle.setAttribute("aria-label", active ? locale.finishMeasure : locale.measureDistance);
    map.classList.toggle("measuring", active);
    help.hidden = active;
    panel.hidden = !active;
    line.style.display = active ? "" : "none";
    nodes.replaceChildren();
    points.length = 0;
    if (active) {
      map.setAttribute("aria-describedby", "measure-help");
      engine.clearSelection();
      update();
      map.focus({ preventScroll: true });
    } else map.setAttribute("aria-describedby", help.id);
  };
  const add = (point: Position) => {
    if (!model) return;
    const [x, y] = point,
      [x0, y0, x1, y1] = model.bounds;
    if (x < x0 || y < y0 || x > x1 || y > y1) {
      status.textContent = locale.outsideBounds;
      return;
    }
    const last = points.at(-1);
    if (last && model.coordinateSystem.kind === "geographic" && Math.abs(last[0] - x) > 180) {
      status.textContent = locale.crossDateLine;
      return;
    }
    points.push(point);
    const dot = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    dot.setAttribute("r", "5");
    nodes.append(dot);
    update();
  };
  toggle.addEventListener("click", () => setActive(!active), { signal });
  undo.addEventListener(
    "click",
    () => {
      points.pop();
      nodes.lastElementChild?.remove();
      update();
    },
    { signal },
  );
  document.addEventListener(
    "keydown",
    (event) => {
      if (!active) return;
      if (event.key === "Escape") setActive(false);
      if (event.target === map && event.key === "Enter" && !event.repeat) {
        event.preventDefault();
        const camera = engine.getState().camera;
        if (camera) add(camera.center);
      }
    },
    { signal },
  );
  const observer = new ResizeObserver(() => {
    if (active) draw(engine.getState().camera);
  });
  observer.observe(map);
  const cleanup = [
    engine.on("mapchange", () => {
      model = engine.getMap();
      setActive(false);
    }),
    engine.on("selectionchange", ({ entity }) => {
      if (active && entity) setActive(false);
    }),
    engine.on("mapclick", (event) => {
      if (!active) return;
      event.preventDefault();
      const hit = event.hits[0];
      const shape = hit && !hit.cluster ? engine.getEntity(hit.entityIds[0])?.geometry : undefined;
      add(shape?.type === "Point" ? shape.coordinates : event.position);
    }),
    engine.on("viewchange", ({ camera, settled }) => {
      if (settled) drawScale(camera);
      draw(camera);
    }),
  ];
  function destroy() {
    observer.disconnect();
    cleanup.forEach((fn) => fn());
    setActive(false);
  }
  return { destroy, finish: () => setActive(false) };
}
