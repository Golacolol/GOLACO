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
    pool.forEach((weather,i)=>{
      random.mockReturnValue((i+.5)/pool.length);
      expect(resolveEnvironment(time,"FORECAST").weather).toBe(weather);
      expect(resolveEnvironment(time,weather).weather).toBe(weather);
    });
    expect(random).toHaveBeenCalledTimes(pool.length);
  } finally {random.mockRestore();}
});

it("defaults to random match lighting and respects explicit weather and lighting",()=>{
  expect(DEFAULT_SETTINGS.timeOfDay).toBe("RANDOM");
  expect([.01,.48,.99].map(n=>matchLighting("RANDOM","FORECAST",()=>n))).toEqual(["DAY","EVENING","NIGHT"]);
  expect(matchLighting("RANDOM","SUNNY",()=>.99)).toBe("EVENING");
  expect(matchLighting("NIGHT","MILD",()=>0)).toBe("NIGHT");
});
