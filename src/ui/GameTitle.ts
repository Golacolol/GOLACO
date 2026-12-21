/** Fit the wordmark to the available panel, including the football glyph. */
export function fitGameTitle(heading: HTMLElement, width = heading.clientWidth) {
  const line = heading.querySelector<HTMLElement>(".title-line");
  if (!line || width <= 8) return;
  heading.style.fontSize = "";
  heading.style.letterSpacing = "0px";
  line.style.transform = "";
  line.style.removeProperty("--title-tracking");
  const measure = () => line.getBoundingClientRect().width || line.offsetWidth || line.scrollWidth;
  const natural = measure();
  if (!natural) return;
  const size = parseFloat(getComputedStyle(heading).fontSize) || 52;
  heading.style.fontSize = `${size * Math.min(1, width / natural)}px`;
  const letters = line.textContent?.replace(/⚽️/g, "").length || 12;
  heading.style.letterSpacing = `${Math.max(0, width - measure()) / letters}px`;
  line.style.setProperty("--title-tracking", heading.style.letterSpacing);
  const fitted = measure();
  if (fitted) line.style.transform = `scaleX(${width / fitted})`;
}
