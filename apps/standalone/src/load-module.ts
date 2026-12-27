import { en } from "./locales/en";

export function startupError(message: string) {
  if (document.getElementById("startup-error")) return;
  const alert = document.createElement("div");
  alert.id = "startup-error";
  alert.setAttribute("role", "alert");
  alert.textContent = message;
  const retry = document.createElement("button");
  retry.textContent = en.retryEngine;
  retry.onclick = () => location.reload();
  alert.append(retry);
  document.body.append(alert);
}

function loadStylesheet(url: URL) {
  return new Promise<void>((resolve, reject) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = url.href;
    link.onload = () => resolve();
    link.onerror = () => reject(new Error(en.engineUnavailable));
    document.head.prepend(link);
  });
}

type Modules = {
  map: typeof import("../../engine/map");
  authoring: typeof import("../../engine/authoring");
};

// Resolve against the application URL, including any public mount prefix.
// Only published API versions can be loaded. Never fall back to another origin.
export async function loadModule<M extends keyof Modules>(
  name: M,
  required: (keyof Modules[M])[],
): Promise<Modules[M]> {
  const base = new URL("./engine/v1/", document.baseURI);
  const url = new URL(name + ".js", base);
  let api;
  try {
    [api] = await Promise.all([
      import(/* @vite-ignore */ url.href),
      name === "map" && loadStylesheet(new URL("map.css", base)),
    ]);
  } catch (error) {
    startupError(en.engineUnavailable);
    throw error;
  }
  if (api.version !== 1 || required.some((key) => api[key] == null)) {
    startupError(en.incompatibleEngine);
    throw new Error(en.incompatibleEngine);
  }
  return api;
}
