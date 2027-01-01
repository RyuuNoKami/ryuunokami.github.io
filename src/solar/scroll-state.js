import { solarStates } from "./solar-data.js";

export function getActiveSolarKey(documentRef = document, windowRef = window) {
  const sections = [...documentRef.querySelectorAll("[data-galaxy]")];
  const viewportAnchor = windowRef.innerHeight * 0.46;
  let active = sections[0];
  let bestDistance = Infinity;

  for (const section of sections) {
    const rect = section.getBoundingClientRect();
    const center = rect.top + rect.height / 2;
    const distance = Math.abs(center - viewportAnchor);

    if (distance < bestDistance) {
      bestDistance = distance;
      active = section;
    }
  }

  return active?.dataset.galaxy || "hero";
}

export function getActiveSolarState(documentRef = document, windowRef = window) {
  return solarStates[getActiveSolarKey(documentRef, windowRef)] || solarStates.hero;
}

export function getScrollProgress(documentRef = document, windowRef = window) {
  const maxScroll = Math.max(documentRef.documentElement.scrollHeight - windowRef.innerHeight, 1);
  return Math.min(Math.max(windowRef.scrollY / maxScroll, 0), 1);
}

export function updateFallbackGalaxy({ root, fallbackGalaxy, prefersReducedMotion }) {
  if (!fallbackGalaxy || prefersReducedMotion) return;

  const progress = getScrollProgress();
  const state = getActiveSolarState();
  const drift = Math.sin(progress * Math.PI * 2) * 5;

  root.style.setProperty("--galaxy-x", `${state.css.x + drift * 0.35}vw`);
  root.style.setProperty("--galaxy-y", `${state.css.y}vh`);
  root.style.setProperty("--galaxy-scale", state.css.scale);
  root.style.setProperty("--galaxy-tilt", `${state.css.tilt}deg`);
  root.style.setProperty("--galaxy-spin", `${state.css.spin + progress * 38}deg`);
  root.style.setProperty("--planet-hero-scale", state.scales.earth);
  root.style.setProperty("--planet-projects-scale", state.scales.jupiter);
  root.style.setProperty("--planet-case-scale", state.scales.mars);
  root.style.setProperty("--planet-skills-scale", state.scales.venus);
  root.style.setProperty("--planet-contact-scale", state.scales.jupiter);
}
