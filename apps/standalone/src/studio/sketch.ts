import {
  coordinateToScreen,
  screenToCoordinate,
  type Position,
  type MapEngine,
} from "@nox-map/browser";
import { kinds, type Shape } from "@nox-map/authoring";
import { studio as en } from "../locales/studio";

const svg = "http://www.w3.org/2000/svg";
export function mountSketch(
  engine: MapEngine,
  panel: SVGSVGElement,
  signal: AbortSignal,
  message: (text: string) => void,
  canRemove: (value: boolean) => void,
) {
  const cs = { kind: "local", units: "km" } as const;
  let shape: Shape | undefined;
  let selected = -1,
    drag: number | undefined;
  const draw = () => {
    panel.replaceChildren();
    const camera = engine.getState().camera;
    if (!shape || !camera) return;
    canRemove(!!shape.points.length);
    const rect = panel.getBoundingClientRect();
    const type = kinds[shape.kind];
    const points = shape.points.map((p) =>
      coordinateToScreen(p, camera, [rect.width, rect.height], cs),
    );
    const line = document.createElementNS(svg, type === "Polygon" ? "polygon" : "polyline");
    line.setAttribute("points", points.map((p) => p.join(",")).join(" "));
    if (type !== "Polygon") line.style.fill = "none";
    panel.append(line);
    const handle = ([x, y]: Position, i: number, insert: boolean) => {
      if (x < -12 || y < -12 || x > rect.width + 12 || y > rect.height + 12) return;
      const circle = document.createElementNS(svg, "circle");
      circle.setAttribute("cx", String(x));
      circle.setAttribute("cy", String(y));
      circle.setAttribute("r", insert ? "4" : "7");
      circle.classList.add(insert ? "insert" : i === selected ? "active" : "handle");
      circle.onpointerdown = (event) => {
        if (!shape || drag !== undefined) return;
        event.preventDefault();
        drag = event.pointerId;
        panel.setPointerCapture(drag);
        selected = i;
        if (insert)
          shape.points.splice(
            i,
            0,
            screenToCoordinate([x, y], camera, [rect.width, rect.height], cs),
          );
        draw();
      };
      panel.append(circle);
    };
    points.forEach(([x, y], i) => {
      const next = points[i + 1] ?? (type === "Polygon" ? points[0] : undefined);
      if (next && Math.hypot(next[0] - x, next[1] - y) > 34)
        handle([(x + next[0]) / 2, (y + next[1]) / 2], i + 1, true);
    });
    points.forEach((point, i) => handle(point, i, false));
  };
  panel.onpointermove = (event) => {
    if (!shape || drag !== event.pointerId) return;
    const { left, top, width, height } = panel.getBoundingClientRect();
    const p = screenToCoordinate(
      [event.clientX - left, event.clientY - top],
      engine.getState().camera!,
      [width, height],
      cs,
    );
    const bounds = engine.getMap().bounds;
    shape.points[selected] = [
      Math.min(bounds[2], Math.max(0, p[0])),
      Math.min(bounds[3], Math.max(0, p[1])),
    ];
    draw();
  };
  panel.onlostpointercapture = () => {
    drag = undefined;
  };
  const removeVertex = () => {
    if (!shape) return;
    shape.points.splice(selected, 1);
    selected = shape.points.length - 1;
    draw();
  };
  const offClick = engine.on("mapclick", (event) => {
    if (!shape) return;
    event.preventDefault();
    const [x, y] = event.position,
      bounds = engine.getMap().bounds;
    if (x < 0 || x > bounds[2] || y < 0 || y > bounds[3]) return message(en.outside);
    if (kinds[shape.kind] === "Point") shape.points = [event.position];
    else shape.points.push(event.position);
    selected = shape.points.length - 1;
    draw();
  });
  const offView = engine.on("viewchange", () => {
    if (shape) draw();
  });
  const observer = new ResizeObserver(() => {
    if (shape) draw();
  });
  observer.observe(panel);
  signal.addEventListener(
    "abort",
    () => {
      observer.disconnect();
      offClick();
      offView();
      panel.onpointermove = null;
      panel.onlostpointercapture = null;
      panel.replaceChildren();
      shape = undefined;
    },
    { once: true },
  );
  const edit = (value?: Shape) => {
    shape = value;
    selected = (shape?.points.length ?? 0) - 1;
    drag = undefined;
    draw();
  };
  return { edit, removeVertex };
}
