export const MENU_TITLE_LIMIT = 36;

export function cleanMenuTitle(raw: unknown): string {
  return typeof raw === "string" ? Array.from(raw.trim().replace(/\s+/g," ")).slice(0,MENU_TITLE_LIMIT).join("") : "";
}

/** Preserve the existing fullscreen trigger and never treat a saved name as markup. */
export function setGameTitle(heading: HTMLElement, value?: string) {
  const line = heading.querySelector<HTMLElement>(".title-line");
  if (!line) return;
  const title = cleanMenuTitle(value);
  line.classList.toggle("custom-title", !!title);
  if (title) line.textContent = title;
  else {
    const ball = document.createElement("span");
    ball.className = "title-emoji";
    ball.setAttribute("aria-hidden","true");
    ball.textContent = "⚽️";
    line.replaceChildren("GOLAÇO",ball,"SOCCER");
  }
  const name = title || "GOLAÇO SOCCER";
  heading.setAttribute("aria-label",name);
  if (line.getAttribute("role")==="button") line.setAttribute("aria-label",name+", toggle fullscreen");
}

/** Fit the wordmark to the available panel, including the football glyph. */
export function fitGameTitle(heading: HTMLElement, width = heading.clientWidth) {
  const line = heading.querySelector<HTMLElement>(".title-line");
  if (!line || width <= 8) return;
  heading.style.fontSize = "";
  heading.style.letterSpacing = "0px";
  line.style.transform = "";
  line.style.marginInline = "";
  line.style.removeProperty("--title-tracking");
  const measure = () => line.getBoundingClientRect().width || line.offsetWidth || line.scrollWidth;
  const natural = measure();
  if (!natural) return;
  const size = parseFloat(getComputedStyle(heading).fontSize) || 52;
  heading.style.fontSize = `${size * Math.min(1, width / natural)}px`;
  // Keep initials legible instead of stretching one or two letters across a panel.
  const letters = Array.from((line.textContent || "").replace(/⚽️/g, "")).length || 12;
  if (line.classList.contains("custom-title") && width-natural > size*.22*letters) {
    line.style.marginInline = "auto";
    return;
  }
  heading.style.letterSpacing = `${Math.max(0, width - measure()) / letters}px`;
  line.style.setProperty("--title-tracking", heading.style.letterSpacing);
  const fitted = measure();
  if (fitted) line.style.transform = `scaleX(${width / fitted})`;
}
