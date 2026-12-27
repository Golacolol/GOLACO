import { expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "../../core/SaveManager";
import { matchLighting, resolveEnvironment, weatherAllowedAt, weatherChoicesAt } from "./Environment";

it.each(["DAY","EVENING","NIGHT"] as const)("rolls only valid conditions for %s", time=>{
  expect(DEFAULT_SETTINGS.weather).toBe("FORECAST");
  const pool=weatherAllowedAt(time);
  expect(weatherChoicesAt(time)).toEqual(["FORECAST",...pool]);
  expect(pool.includes("SUNNY")).toBe(time!=="NIGHT");
  const random=vi.spyOn(Math,"random");
  try {
    const counts:Record<string,number>={};
    for (let i=0;i<1000;i++){
      random.mockReturnValue((i+.5)/1000);
      const weather=resolveEnvironment(time,"FORECAST").weather;
      counts[weather]=(counts[weather]??0)+1;
    }
    expect(counts).toEqual({SNOWY:10,FOGGY:20,DRIZZLE:30,RAINY:40,
      ...(time==="NIGHT"?{MILD:900}:{SUNNY:450,MILD:450})});
    random.mockReturnValue(.10);
    expect(["MILD","SUNNY"]).toContain(resolveEnvironment(time,"FORECAST").weather);
    for (const weather of pool) expect(resolveEnvironment(time,weather).weather).toBe(weather);
    expect(random).toHaveBeenCalledTimes(1001);
  } finally {random.mockRestore();}
});

it("defaults to random match lighting and respects explicit weather and lighting",()=>{
  expect(DEFAULT_SETTINGS.timeOfDay).toBe("RANDOM");
  expect([.01,.48,.99].map(n=>matchLighting("RANDOM","FORECAST",()=>n))).toEqual(["DAY","EVENING","NIGHT"]);
  expect(matchLighting("RANDOM","SUNNY",()=>.99)).toBe("EVENING");
  expect(matchLighting("NIGHT","MILD",()=>0)).toBe("NIGHT");
});
