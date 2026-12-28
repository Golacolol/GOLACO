/** @vitest-environment jsdom */
import { expect, it, vi } from "vitest";
import { Game } from "./Game";
import { GameLoop } from "./Loop";
vi.mock("./AudioManager");

vi.mock("three",async importOriginal=>({
  ...await importOriginal<typeof import("three")>(),
  WebGLRenderer:class {shadowMap={}; setPixelRatio(){} setSize(){} }
}));

it("restarts the countdown after Play Next Fixture and Back",async()=>{
  let now=1000;
  vi.spyOn(performance,"now").mockImplementation(()=>now);
  vi.spyOn(GameLoop.prototype,"start").mockImplementation(()=>{});
  const ui=document.createElement("div");
  document.body.append(ui);
  const game=new Game(document.createElement("canvas"),ui);
  Object.assign(game,{buildMenuWorld:vi.fn(),refreshCharacterPreview:vi.fn()});
  await game.start();
  const tick=(ms:number)=>{
    now+=ms;
    game["update"](1/60);
    return ui.querySelector(".sim-clock time")?.textContent;
  };
  expect(tick(10000)).toBe("0:50");
  const openFixture=()=>ui.querySelector<HTMLButtonElement>('[data-id="next"]')!.click();
  const back=()=>ui.querySelector<HTMLButtonElement>('[data-char="back"]')!.click();
  openFixture();
  tick(5000);
  back();
  expect(tick(2000)).toBe("0:58");
  openFixture();
  window.dispatchEvent(new KeyboardEvent("keydown",{code:"ShiftLeft"}));
  tick(75000);
  back();
  expect(tick(0)).toBe("1:00");
  expect(tick(1000)).toBe("0:59");
  window.dispatchEvent(new KeyboardEvent("keyup",{code:"ShiftLeft"}));
  const start=vi.fn();
  Object.assign(game,{startSimulator:start});
  expect(tick(58000)).toBe("0:01");
  expect(start).not.toHaveBeenCalled();
  tick(1000);
  expect(start).toHaveBeenCalledOnce();
  ui.remove();
  vi.restoreAllMocks();
});
