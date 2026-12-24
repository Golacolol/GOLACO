/**
 * Particles that belong with the following surname token(s) on a kit
 * ("van der Sar", "Del Piero", "de Boer", "Di Livio", …).
 */
const SURNAME_PARTICLES = new Set([
  "van",
  "von",
  "der",
  "den",
  "de",
  "da",
  "das",
  "dos",
  "do",
  "del",
  "della",
  "delle",
  "dei",
  "degli",
  "di",
  "du",
  "des",
  "la",
  "le",
  "les",
  "lo",
  "los",
  "las",
  "ter",
  "ten",
  "te",
  "op",
  "aan",
  "af",
  "av",
  "zu",
  "zum",
  "zur",
  "vom",
  "y",
  "al",
  "el",
  "bin",
  "ibn",
  "bint",
  "ben",
  "st",
  "saint",
  "san",
]);

export function isSurnameParticle(token: string): boolean {
  return SURNAME_PARTICLES.has(token.toLowerCase().replace(/['’]/g, ""));
}

export function surnameTokens(tokens: string[]): string {
  let i=tokens.length-1;
  while (i>0 && isSurnameParticle(tokens[i-1]!)) i--;
  return tokens.slice(i).join(" ");
}
