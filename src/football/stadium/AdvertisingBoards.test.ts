/** @vitest-environment jsdom */
import type { Mesh, BoxGeometry, MeshBasicMaterial } from "three";
import { describe, expect, it, vi } from "vitest";
import { GOAL_DEPTH, HALF_LENGTH, HALF_WIDTH, PITCH_LENGTH, PITCH_WIDTH } from "../constants";
import { AdvertisingBoards, BOARD, pitchAdSpans, venueBoards } from "./AdvertisingBoards";

describe("pitch advertising boards", () => {
  it("runs the full length of both touchlines and the full width of both goal lines", () => {
    const spans = pitchAdSpans();
    expect(spans.length).toBeGreaterThan(8);

    const touch = spans.filter((s) => Math.abs(s.z) > HALF_WIDTH);
    const ends = spans.filter((s) => Math.abs(s.x) > HALF_LENGTH);
    expect(touch.length).toBeGreaterThan(4);
    expect(ends.length).toBeGreaterThan(4);

    const northLen = touch.filter((s) => s.z > 0).reduce((n, s) => n + s.w, 0);
    const southLen = touch.filter((s) => s.z < 0).reduce((n, s) => n + s.w, 0);
    expect(northLen).toBeGreaterThan(PITCH_LENGTH - 6);
    expect(southLen).toBeGreaterThan(PITCH_LENGTH - 6);

    const eastLen = ends.filter((s) => s.x > 0).reduce((n, s) => n + s.w, 0);
    const westLen = ends.filter((s) => s.x < 0).reduce((n, s) => n + s.w, 0);
    expect(eastLen).toBeGreaterThan(PITCH_WIDTH - 6);
    expect(westLen).toBeGreaterThan(PITCH_WIDTH - 6);
  });
});

it.each([90,105,110])("clears both flexing nets on a %i metre pitch",length=>{
  const ends=pitchAdSpans(length,68).filter(s=>Math.abs(s.x)>length/2);
  expect(ends.some(s=>s.x<0)).toBe(true);
  expect(ends.some(s=>s.x>0)).toBe(true);
  for(const end of ends) {
    expect(Math.abs(end.x)-BOARD.thickness/2).toBeGreaterThan(length/2+GOAL_DEPTH+.68);
  }
});

it("localises stock boards without changing custom advertising", () => {
  const park = venueBoards([], {id:"home_park",name:"Home Park",accent:"#007a3d"});
  const custom = {...park[1],label:"SPONSOR",color:"#123456"};
  const boards = venueBoards([park[0],custom], {id:"anfield",name:"Anfield",accent:"#cc0000"});
  expect(park[0].label).toBe("GREEN ARMY");
  expect(boards[0]).toMatchObject({label:"ANFIELD",color:"#cc0000"});
  expect(boards[1]).toEqual(custom);
});

it("scrolls successive screens from the same atlas and freezes static boards",()=>{
  const ctx = {fillRect:()=>{}, fillText:vi.fn()};
  type Screen = Mesh<BoxGeometry,MeshBasicMaterial>;
  const stub = vi.spyOn(HTMLCanvasElement.prototype,"getContext")
    .mockImplementation((() => ctx) as unknown as HTMLCanvasElement["getContext"]);
  const screens = new AdvertisingBoards([]);
  try {
    const maps = screens.group.children.map(child=>(child as Screen).material.map!);
    expect(maps[0].source).toBe(maps[1].source);
    const second = maps[1].offset.y;
    screens.update(7);
    expect(maps[0].offset.y).toBeCloseTo(second);
    expect(ctx.fillText).toHaveBeenCalledTimes(9);
    screens.applyRecords([{board:1,label:"A",color:"#111",digital:false},{board:2,label:"B",color:"#222",digital:false}]);
    const first = screens.group.children[0] as Screen;
    const before = first.material.map!.offset.y;
    screens.update(7);
    expect(first.material.map!.offset.y).toBe(before);
  } finally { screens.dispose(); stub.mockRestore(); }
});
