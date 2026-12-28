import type { StadiumRecord } from "./schema";

// Shared geometry, era-specific signage. Keep the original record for Classics.
const modern: Record<string, string> = {
  camp_nou: "Spotify Camp Nou",
  stadio_san_paolo: "Stadio Diego Armando Maradona",
  juventus_stadium: "Allianz Stadium",
};

export function namedVenue(ground: StadiumRecord, clubId?: string) {
  const name = clubId?.endsWith("_current") && modern[ground.id];
  return name ? { ...ground, name } : ground;
}
