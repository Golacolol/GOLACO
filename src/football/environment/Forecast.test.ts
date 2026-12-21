import { expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "../../core/SaveManager";
import { resolveEnvironment, weatherAllowedAt, weatherChoicesAt } from "./Environment";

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
