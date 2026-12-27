import "@nox-map/browser";
import "./base.css";
import "./style.css";
import { bootstrapViewer } from "./bootstrap";
void bootstrapViewer()
  .then((dispose) => {
    if (import.meta.hot) import.meta.hot.dispose(dispose);
  })
  .catch((error) => {
    const message = document.createElement("div");
    message.id = "message";
    message.setAttribute("role", "alert");
    message.textContent = error.message;
    document.body.append(message);
  });
