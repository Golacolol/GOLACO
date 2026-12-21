import { expect, it } from "vitest";
import { packArtScale } from "./MiTeamBuilder";

it.each([[346, 184], [405, 241], [308, 420], [260, 530], [520, 670]])(
  "keeps foil and card inside a %i by %i panel with room for actions", (width, height) => {
    const scale = packArtScale(width, height);
    expect(scale).toBeGreaterThan(0);
    expect(scale).toBeLessThanOrEqual(1);
    expect(320 * scale + 10).toBeLessThanOrEqual(width);
    expect(458 * scale + 54).toBeLessThanOrEqual(height);
    expect(312 * scale * 1.39 + 54).toBeLessThan(height);
    if (height >= 600) expect(scale).toBe(1);
  },
);
