import "@nox-map/browser";
import "../base.css";
import "./studio.css";
import { mount, unmount } from "svelte";
import Studio from "./Studio.svelte";
import { startupError } from "../load-module";
import { getSession } from "./storage";
import { studio as en } from "../locales/studio";

async function start() {
  const embedded = document.getElementById("embedded-project")?.textContent?.trim();
  const hosted = document.querySelector('meta[name="atlas-mode"][content="studio"]');
  let session: string | undefined;
  if (hosted) {
    try {
      session = await getSession();
    } catch {
      startupError(en.sessionUnavailable);
      return;
    }
  }
  const studio = mount(Studio, { target: document.body, props: { embedded, session } });
  if (import.meta.hot) import.meta.hot.dispose(() => void unmount(studio));
}
void start();
