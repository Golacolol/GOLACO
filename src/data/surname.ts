/**
 * Particles that belong with the following surname token(s) on a kit
 * ("van der Sar", "Del Piero", "de Boer", "Di Livio", …).
 */
const SURNAME_PARTICLES = new Set([
  "mac",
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
  while (i>0 && (isSurnameParticle(tokens[i-1]!) ||
    (/^[’']?t$/i.test(tokens[i-1]!) && /^van$/i.test(tokens[i-2] ?? "")))) i--;
  return tokens.slice(i).join(" ");
}

// Older database snapshots shortened e.g. "Marco van Basten" to "Basten".
// Only repair known compound surname suffixes, preserving unrelated nicknames.
export function restoreCompoundSurname(name:string, display:string) {
  const parts=name.trim().split(/\s+/);
  const surname=surnameTokens(parts);
  if (!/^(mac|van|de|den|der|ten|ter) /i.test(surname)) return display;
  const shortened=display.replace(/^[A-Z]\.\s*/i,"").toLowerCase();
  return surname.toLowerCase().endsWith(" "+shortened) ? surname : display;
}
