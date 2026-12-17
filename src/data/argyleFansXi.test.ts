import { describe, expect, it } from "vitest";
import {
  ARGYLE_FANS_BENCH,
  ARGYLE_FANS_FORMATION,
  ARGYLE_FANS_LINEUP,
  ARGYLE_FANS_MEMBERSHIPS,
  ARGYLE_FANS_NAME,
  ARGYLE_FANS_PLAYERS,
  ARGYLE_FANS_XI,
} from "./argyleFansXi";

describe("Argyle Fans XI", () => {
  it("uses the fair skin palette for the full Fans squad including reserves", () => {
    expect(ARGYLE_FANS_PLAYERS).toHaveLength(20);
    for (const player of ARGYLE_FANS_PLAYERS) {
      expect(player.appearance?.skinTone).toBeGreaterThanOrEqual(.9);
    }
  });
  it("uses the Plymouth Argyle Fans display name", () => {
    expect(ARGYLE_FANS_NAME).toBe("Plymouth Argyle Fans");
  });
  it("starts the named 4-4-2-W eleven with the listed shirt numbers", () => {
    expect(ARGYLE_FANS_LINEUP.formation).toBe(ARGYLE_FANS_FORMATION);
    expect(ARGYLE_FANS_XI).toHaveLength(11);
    const byShirt = new Map(ARGYLE_FANS_MEMBERSHIPS.map((m) => [m.shirtNumber, m.playerId]));
    expect(ARGYLE_FANS_PLAYERS.find((p) => p.id === byShirt.get(1))?.displayName).toBe("CD-PAFC");
    expect(ARGYLE_FANS_PLAYERS.find((p) => p.id === byShirt.get(2))?.displayName).toBe("A. Tweets");
    expect(ARGYLE_FANS_PLAYERS.find((p) => p.id === byShirt.get(3))?.displayName).toBe("T. Bones");
    expect(ARGYLE_FANS_PLAYERS.find((p) => p.id === byShirt.get(5))?.displayName).toBe("V. Doo");
    expect(ARGYLE_FANS_PLAYERS.find((p) => p.id === byShirt.get(4))?.displayName).toBe("A. Memes");
    expect(ARGYLE_FANS_PLAYERS.find((p) => p.id === byShirt.get(11))?.displayName).toBe("S. ArgoTweets");
    expect(ARGYLE_FANS_PLAYERS.find((p) => p.id === byShirt.get(32))?.displayName).toBe("G. Sparks");
    expect(ARGYLE_FANS_PLAYERS.find((p) => p.id === byShirt.get(9))?.displayName).toBe("C. Pilgrim");
    expect(ARGYLE_FANS_PLAYERS.find((p) => p.id === byShirt.get(7))?.displayName).toBe("L. Days");
    expect(ARGYLE_FANS_PLAYERS.find((p) => p.id === byShirt.get(10))?.displayName).toBe("S. Down");
    expect(ARGYLE_FANS_PLAYERS.find((p) => p.id === byShirt.get(8))?.displayName).toBe("P. Face");
    expect(ARGYLE_FANS_XI.find((s) => s.id === "player_fan_v_doo")?.slot).toBe("RCM");
    expect(ARGYLE_FANS_XI.find((s) => s.id === "player_fan_g_sparks")?.slot).toBe("LCB");
    expect(ARGYLE_FANS_LINEUP.starters.map((s) => s.playerId)).toEqual(ARGYLE_FANS_XI.map((s) => s.id));
  });

  it("keeps the named substitutes on unique shirts", () => {
    expect(ARGYLE_FANS_BENCH.map((b) => b.shirtNumber)).toEqual([12, 6, 13, 14, 22, 17, 19, 76, 96]);
    expect(ARGYLE_FANS_BENCH[0]?.id).toBe("player_fan_p_petey");
    expect(ARGYLE_FANS_PLAYERS.find((p) => p.id === "player_fan_a_bradderz")?.displayName).toBe("A. Bradderz");
    expect(ARGYLE_FANS_PLAYERS.find((p) => p.id === "player_fan_p_petey")?.displayName).toBe("P. Petey");
    expect(ARGYLE_FANS_MEMBERSHIPS.find((m) => m.playerId === "player_fan_a_bradderz")?.shirtNumber).toBe(13);
    expect(ARGYLE_FANS_MEMBERSHIPS.find((m) => m.playerId === "player_fan_p_petey")?.shirtNumber).toBe(12);
    expect(ARGYLE_FANS_PLAYERS.find((p) => p.id === "player_fan_c_pilgrim_14")?.displayName).toBe("Rotolok");
    expect(ARGYLE_FANS_PLAYERS.find((p) => p.id === "player_fan_c_pilgrim_14")?.primaryPosition).toBe("RM");
    expect(ARGYLE_FANS_PLAYERS.find((p) => p.id === "player_fan_a_capman")?.displayName).toBe("A CapMan");
    expect(ARGYLE_FANS_PLAYERS.find((p) => p.id === "player_fan_g_bobby")?.displayName).toBe("G Bobby");
    expect(ARGYLE_FANS_PLAYERS.find((p) => p.id === "player_fan_alfie_greenwood")?.displayName).toBe("Alfie Greenwood");
    expect(ARGYLE_FANS_PLAYERS.find((p) => p.id === "player_fan_a_life")?.displayName).toBe("A. Life");
    expect(ARGYLE_FANS_BENCH.some((b) => b.id === "player_fan_a_life")).toBe(true);
    expect(ARGYLE_FANS_PLAYERS.find((p) => p.id === "player_fan_argyle_usa")?.displayName).toBe("ARGYLEUSA");
    expect(ARGYLE_FANS_PLAYERS.find((p) => p.id === "player_fan_pasoti")?.displayName).toBe("PASOTI");
    const numbers = ARGYLE_FANS_MEMBERSHIPS.map((m) => m.shirtNumber);
    expect(new Set(numbers).size).toBe(numbers.length);
  });

  it("assigns Fans XI starter portraits from images/", () => {
    const byId = new Map(ARGYLE_FANS_PLAYERS.map((p) => [p.id, p.appearance?.portraitAsset]));
    expect(byId.get("player_fan_cd_pafc")).toBe("/images/l8.png");
    expect(byId.get("player_fan_t_bones")).toBe("/images/l7.png");
    expect(byId.get("player_fan_c_pilgrim")).toBe("/images/l6.png");
    expect(byId.get("player_fan_v_doo")).toBe("/images/l4.png");
    expect(byId.get("player_fan_a_tweets")).toBe("/images/l3.png");
    expect(byId.get("player_fan_a_life")).toBe("/images/l23.png");
    expect(byId.get("player_fan_s_argotweets")).toBe("/images/l1.png");
    expect(byId.get("player_fan_argyletweet")).toBe("/images/l2.png");
    expect(byId.get("player_fan_l_days")).toBe("/images/l12.png");
    expect(byId.get("player_fan_p_face")).toBe("/images/l26.png");
    expect(byId.get("player_fan_s_down")).toBe("/images/l23.png");
    expect(byId.get("player_fan_p_petey")).toBe("/images/l13.png");
    expect(byId.get("player_fan_a_capman")).toBe("/images/l11.png");
    expect(byId.get("player_fan_g_bobby")).toBe("/images/l17.png");
    expect(byId.get("player_fan_alfie_greenwood")).toBe("/images/l19.png");
    expect(byId.get("player_fan_g_sparks")).toBe("/images/l10.png");
    expect(byId.get("player_fan_argyle_usa")).toBe("/images/l9.png");
    expect(byId.get("player_fan_pasoti")).toBe("/images/l15.png");
    expect(byId.get("player_fan_c_pilgrim_14")).toBe("/images/l21.png");
  });

  it("profiles Doo as a CM and Rotolok as an RM", () => {
    const doo = ARGYLE_FANS_PLAYERS.find((p) => p.id === "player_fan_v_doo")!;
    const rotolok = ARGYLE_FANS_PLAYERS.find((p) => p.id === "player_fan_c_pilgrim_14")!;
    const life = ARGYLE_FANS_PLAYERS.find((p) => p.id === "player_fan_a_life")!;
    expect(doo.primaryPosition).toBe("CM");
    expect(doo.passing!).toBeGreaterThanOrEqual(68);
    expect(doo.defending!).toBeLessThan(70);
    expect(doo.passing!).toBeGreaterThanOrEqual(life.passing! - 5);
    expect(rotolok.primaryPosition).toBe("RM");
    expect(rotolok.displayName).toBe("Rotolok");
    expect(rotolok.pace!).toBeGreaterThanOrEqual(70);
  });

  it("profiles new bench players relative to the Fans XI band", () => {
    const capman = ARGYLE_FANS_PLAYERS.find((p) => p.id === "player_fan_a_capman")!;
    const bobby = ARGYLE_FANS_PLAYERS.find((p) => p.id === "player_fan_g_bobby")!;
    const alfie = ARGYLE_FANS_PLAYERS.find((p) => p.id === "player_fan_alfie_greenwood")!;
    const life = ARGYLE_FANS_PLAYERS.find((p) => p.id === "player_fan_a_life")!;
    const argo = ARGYLE_FANS_PLAYERS.find((p) => p.id === "player_fan_s_argotweets")!;
    const face = ARGYLE_FANS_PLAYERS.find((p) => p.id === "player_fan_p_face")!;
    const sparks = ARGYLE_FANS_PLAYERS.find((p) => p.id === "player_fan_g_sparks")!;
    const usa = ARGYLE_FANS_PLAYERS.find((p) => p.id === "player_fan_argyle_usa")!;
    const pasoti = ARGYLE_FANS_PLAYERS.find((p) => p.id === "player_fan_pasoti")!;
    const bones = ARGYLE_FANS_PLAYERS.find((p) => p.id === "player_fan_t_bones")!;
    const bradderz = ARGYLE_FANS_PLAYERS.find((p) => p.id === "player_fan_a_bradderz")!;
    expect(capman.primaryPosition).toBe("CM");
    expect(capman.passing).toBeLessThanOrEqual(life.passing!);
    expect(bobby.primaryPosition).toBe("RM");
    expect(bobby.dribbling).toBeLessThanOrEqual(argo.dribbling!);
    expect(alfie.primaryPosition).toBe("ST");
    expect(alfie.finishing!).toBeLessThanOrEqual(face.finishing!);
    expect(sparks.primaryPosition).toBe("CB");
    expect(sparks.defending!).toBeGreaterThan(bones.defending!);
    expect(sparks.defending!).toBeGreaterThan(bradderz.defending!);
    expect(usa.primaryPosition).toBe("CM");
    expect(usa.passing!).toBeLessThanOrEqual(life.passing!);
    expect(pasoti.primaryPosition).toBe("ST");
    expect(pasoti.finishing!).toBeGreaterThan(face.finishing!);
    expect(pasoti.pace!).toBeLessThan(face.pace!);
  });

  it("profiles A. Tweets and A. Memes as full-backs", () => {
    const lb = ARGYLE_FANS_PLAYERS.find((p) => p.id === "player_fan_argyletweet")!;
    const rb = ARGYLE_FANS_PLAYERS.find((p) => p.id === "player_fan_a_tweets")!;
    expect(lb.displayName).toBe("A. Tweets");
    expect(rb.displayName).toBe("A. Memes");
    expect(lb.primaryPosition).toBe("LB");
    expect(rb.primaryPosition).toBe("RB");
    expect(lb.defending).toBeGreaterThanOrEqual(65);
    expect(rb.defending).toBeGreaterThanOrEqual(65);
    expect(lb.shooting).toBeLessThan(50);
    expect(rb.shooting).toBeLessThan(50);
    expect(ARGYLE_FANS_XI.find((s) => s.id === lb.id)?.slot).toBe("LB");
    expect(ARGYLE_FANS_XI.find((s) => s.id === rb.id)?.slot).toBe("RB");
  });
});
