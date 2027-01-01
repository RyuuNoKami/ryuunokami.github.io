import { updateFallbackGalaxy } from "./scroll-state.js";
import { setupThreeSolarSystem } from "./three-solar-system.js";

export async function setupAmbientScene() {
  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const root = document.documentElement;
  const fallbackGalaxy = document.querySelector(".galaxy-scene");
  const galaxyCanvas = document.querySelector("#galaxy-webgl");

  let ticking = false;
  let solarScene = null;

  function updateGalaxyFallback() {
    updateFallbackGalaxy({ root, fallbackGalaxy, prefersReducedMotion });
  }

  function requestSolarUpdate() {
    if (ticking) return;

    ticking = true;
    requestAnimationFrame(() => {
      updateGalaxyFallback();
      solarScene?.applyState();
      ticking = false;
    });
  }
  if (!prefersReducedMotion) {
    updateGalaxyFallback();
    solarScene = await setupThreeSolarSystem({
      canvas: galaxyCanvas,
      prefersReducedMotion,
      onFallback: updateGalaxyFallback,
    });

    window.addEventListener("scroll", requestSolarUpdate, { passive: true });
    window.addEventListener("scrollend", requestSolarUpdate);
    window.addEventListener("resize", requestSolarUpdate);
    window.addEventListener("pageshow", requestSolarUpdate);
  }
  return !prefersReducedMotion;
}
