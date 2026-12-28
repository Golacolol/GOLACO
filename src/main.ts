import { startOnline } from "./online/Online";
import { Game } from "./core/Game";

const canvas = document.querySelector<HTMLCanvasElement>("#game-canvas");
const ui = document.querySelector<HTMLElement>("#ui-root");
if (!canvas || !ui) throw new Error("Missing canvas or UI root");

const online = new URLSearchParams(location.search).get("online") === "1";
const start = online ? startOnline(canvas, ui) : new Game(canvas, ui).start();
start.catch((err) => {
  console.error(err);
  ui.innerHTML = `<div class="boot-error">Failed to start. ${String(err)}</div>`;
});
