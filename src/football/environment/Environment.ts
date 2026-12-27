import type { GameplayTuning } from "../gameplay/GameplayTuning";

export type TimeOfDay = "DAY" | "EVENING" | "NIGHT";
export type LightingChoice = TimeOfDay | "RANDOM";
export const LIGHTING_CHOICES: LightingChoice[] = ["RANDOM","DAY","EVENING","NIGHT"];

/** Draw once at kick-off. Explicit sunshine requires daylight or evening. */
export function matchLighting(choice: LightingChoice, weather: WeatherChoice, random = Math.random): TimeOfDay {
  if (choice !== "RANDOM") return choice;
  const times: TimeOfDay[] = weather === "SUNNY" ? ["DAY","EVENING"] : ["DAY","EVENING","NIGHT"];
  return times[Math.floor(random()*times.length)];
}

export type Weather = "SUNNY" | "MILD" | "RAINY" | "SNOWY" | "FOGGY" | "DRIZZLE";
export type WeatherChoice = Weather | "FORECAST";

export interface EnvironmentPreset {
  timeOfDay: TimeOfDay;
  weather: Weather;
  skyColor: string;
  fogColor: number;
  fogNear: number;
  fogFar: number;
  ambientIntensity: number;
  sunIntensity: number;
  floodlightIntensity: number;
  exposure: number;
  precipitation: "none" | "rain" | "snow";
  precipDensity: number;
  pitchWetness: number;
  pitchTint: number;
  pitchRoughness: number;
  ballFrictionMultiplier: number;
  playerGripMultiplier: number;
  firstTouchExtra: number;
  /** Lateral wind drift on lofted balls (m/s²). */
  windZ: number;
  scoreboardEmissive: number;
  highContrastBall: boolean;
}

const TIME: Record<TimeOfDay, Partial<EnvironmentPreset>> = {
  DAY: {
    skyColor: "#9dceef",
    fogColor: 0xb5d8f0,
    fogNear: 170,
    fogFar: 360,
    ambientIntensity: 0.96,
    sunIntensity: 1.28,
    floodlightIntensity: 0.06,
    exposure: 1.26,
    scoreboardEmissive: 0.35,
  },
  EVENING: {
    skyColor: "#1d334c",
    fogColor: 0x1d334c,
    fogNear: 130,
    fogFar: 300,
    ambientIntensity: 0.58,
    sunIntensity: 0.32,
    floodlightIntensity: 0.52,
    exposure: 0.98,
    scoreboardEmissive: 0.7,
  },
  NIGHT: {
    skyColor: "#070b16",
    fogColor: 0x495977,
    fogNear: 37,
    fogFar: 247,
    ambientIntensity: 0.32,
    sunIntensity: 0,
    floodlightIntensity: 0.68,
    exposure: 0.88,
    scoreboardEmissive: 0.9,
  },
};

const WEATHER: Record<Weather, Partial<EnvironmentPreset>> = {
  SUNNY: {
    precipitation: "none",
    precipDensity: 0,
    pitchWetness: 0,
    pitchTint: 0,
    pitchRoughness: 0.82,
    ballFrictionMultiplier: 1,
    playerGripMultiplier: 1,
    firstTouchExtra: 0,
    windZ: 0.15,
    highContrastBall: false,
  },
  MILD: {
    precipitation: "none",
    precipDensity: 0,
    pitchWetness: 0.08,
    pitchTint: -0.04,
    pitchRoughness: 0.86,
    ballFrictionMultiplier: 1,
    playerGripMultiplier: 1,
    firstTouchExtra: 0,
    windZ: 0.55,
    highContrastBall: false,
  },
  FOGGY: {
    fogNear: 21, fogFar: 184,
    pitchWetness: .18, pitchTint: -.05, pitchRoughness: .77,
    windZ: .09,
  },
  DRIZZLE: {
    precipitation: "rain", precipDensity: .42,
    fogNear: 38, fogFar: 218,
    pitchWetness: .38, pitchTint: -.1, pitchRoughness: .84,
    ballFrictionMultiplier: .94, playerGripMultiplier: .97, firstTouchExtra: .05,
    windZ: .8,
  },
  RAINY: {
    precipitation: "rain",
    precipDensity: 1,
    pitchWetness: 0.72,
    pitchTint: -0.18,
    pitchRoughness: 0.81,
    ballFrictionMultiplier: 0.86,
    playerGripMultiplier: 0.92,
    firstTouchExtra: 0.12,
    windZ: 1.15,
    highContrastBall: false,
    fogNear: 70,
    fogFar: 180,
  },
  SNOWY: {
    precipitation: "snow",
    precipDensity: 0.85,
    pitchWetness: 0.35,
    pitchTint: 0.22,
    pitchRoughness: 0.7,
    ballFrictionMultiplier: 0.9,
    playerGripMultiplier: 0.86,
    firstTouchExtra: 0.16,
    windZ: 0.85,
    highContrastBall: true,
    fogNear: 60,
    fogFar: 160,
  },
};

export function weatherAllowedAt(timeOfDay: LightingChoice): Weather[] {
  return (Object.keys(WEATHER) as Weather[]).filter(w => timeOfDay !== "NIGHT" || w !== "SUNNY");
}

export function weatherChoicesAt(timeOfDay: LightingChoice): WeatherChoice[] {
  return ["FORECAST", ...weatherAllowedAt(timeOfDay)];
}

export function clampWeatherForTime(timeOfDay: LightingChoice, weather: WeatherChoice): WeatherChoice {
  if (weather === "FORECAST") return weather;
  const allowed = weatherAllowedAt(timeOfDay);
  return allowed.includes(weather) ? weather : "MILD";
}

/** One forecast draw per fixture. The adverse share stays at 10%
 * regardless of lighting, with sunshine reassigned to mild at night. */
function forecast(time:TimeOfDay):Weather {
  const roll=Math.random();
  if (roll<.01) return "SNOWY";
  if (roll<.03) return "FOGGY";
  if (roll<.06) return "DRIZZLE";
  if (roll<.10) return "RAINY";
  return time!=="NIGHT" && roll<.55 ? "SUNNY" : "MILD";
}

export function resolveEnvironment(timeOfDay: TimeOfDay = "EVENING", choice: WeatherChoice = "MILD"): EnvironmentPreset {
  const selected = clampWeatherForTime(timeOfDay, choice);
  const weather = selected === "FORECAST" ? forecast(timeOfDay) : selected;
  const t = TIME[timeOfDay];
  const w = WEATHER[weather];
  const mist = weather==="FOGGY";
  const drizzle = weather==="DRIZZLE";
  const haze = timeOfDay==="DAY" ? 0xbecdd5 : timeOfDay==="EVENING" ? 0x8591a3 : 0x64748c;
  const sky = mist || drizzle ? (timeOfDay==="DAY" ? "#aebfc9" : "#293647") :
    weather === "RAINY"
      ? timeOfDay === "DAY"
        ? "#6b8498"
        : "#0a121c"
      : weather === "SNOWY"
        ? timeOfDay === "DAY"
          ? "#c5d4e2"
          : "#1a2433"
        : weather === "SUNNY" && timeOfDay === "DAY"
          ? "#7ec4f0"
          : (t.skyColor as string);
  const sunBoost = weather === "SUNNY" && timeOfDay === "DAY" ? 1.14 : timeOfDay === "DAY" ? 1.02 : 0.88;
  const night = timeOfDay === "NIGHT";
  return {
    timeOfDay,
    weather,
    skyColor: sky,
    fogColor: mist || drizzle ? haze : (w.fogNear ? (weather === "SNOWY" ? 0xb8c8d6 : 0x4a5a68) : t.fogColor) as number,
    fogNear: Math.min(w.fogNear ?? Infinity,t.fogNear ?? 110),
    fogFar: w.fogFar ?? t.fogFar ?? 260,
    ambientIntensity: (t.ambientIntensity ?? 0.55) * (weather === "RAINY" ? 0.82 : 1),
    sunIntensity: night ? 0 : (t.sunIntensity ?? 0.7) * sunBoost * (weather === "RAINY" ? 0.45 : mist ? .36 : drizzle ? .68 : 1),
    floodlightIntensity: t.floodlightIntensity ?? 0.8,
    exposure: t.exposure ?? 0.85,
    precipitation: w.precipitation ?? "none",
    precipDensity: w.precipDensity ?? 0,
    pitchWetness: w.pitchWetness ?? 0,
    pitchTint: w.pitchTint ?? 0,
    pitchRoughness: w.pitchRoughness ?? 0.82,
    ballFrictionMultiplier: w.ballFrictionMultiplier ?? 1,
    playerGripMultiplier: w.playerGripMultiplier ?? 1,
    firstTouchExtra: w.firstTouchExtra ?? 0,
    windZ: w.windZ ?? 0,
    scoreboardEmissive: t.scoreboardEmissive ?? 0.7,
    highContrastBall: w.highContrastBall ?? false,
  };
}

export function applyWeatherToTuning(tuning: GameplayTuning, env: EnvironmentPreset): GameplayTuning {
  const arcadeBoost = tuning.id === "ARCADE" ? 1.15 : 1;
  return {
    ...tuning,
    ballFrictionMultiplier: tuning.ballFrictionMultiplier * env.ballFrictionMultiplier,
    firstTouchErrorMultiplier: tuning.firstTouchErrorMultiplier * (1 + env.firstTouchExtra * arcadeBoost),
    maxSpeedMultiplier: tuning.maxSpeedMultiplier * (0.88 + env.playerGripMultiplier * 0.12),
    turnMultiplier: tuning.turnMultiplier * env.playerGripMultiplier,
  };
}

export function lightingFromStadiumPreset(preset: string): TimeOfDay {
  if (preset === "DAY") return "DAY";
  if (preset === "NIGHT") return "NIGHT";
  return "EVENING";
}
