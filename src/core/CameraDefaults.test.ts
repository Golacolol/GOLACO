import { expect, it, vi } from "vitest";
import { MatchCamera } from "../football/camera/MatchCamera";
import { SaveManager } from "./SaveManager";

it("opens halfway to the widest zoom and migrates only the previous Medium default", () => {
  let data: string | null = null;
  vi.stubGlobal("localStorage", {
    getItem: () => data,
    setItem: (_key:string, value:string) => { data = value; },
  });
  try {
    const camera = new MatchCamera(16/9);
    expect(camera.viewMode).toBe("WIDE");
    expect(new SaveManager().data.settings.viewMode).toBe("WIDE");
    expect(camera.getCameraZoom()).toBe(.85);
    expect(new SaveManager().data.settings.cameraZoom).toBe(.85);
    for (const [viewMode, cameraZoom, expected] of [
      ["MEDIUM", 1, .85], ["MEDIUM", .7, .7], ["MEDIUM", 1.3, 1.3], ["WIDE", 1, 1],
    ] as const) {
      data = JSON.stringify({settings:{viewMode,cameraZoom}});
      expect(new SaveManager().data.settings).toMatchObject({viewMode, cameraZoom:expected});
    }
    data = null;
    const save = new SaveManager();
    save.data.settings.cameraZoom = 1;
    save.save();
    expect(new SaveManager().data.settings.cameraZoom).toBe(1);
  } finally { vi.unstubAllGlobals(); }
});
