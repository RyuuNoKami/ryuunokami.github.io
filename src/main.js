import { setupProjectGalleries } from "./ui/project-gallery.js?v=dino-multimedia1";
import { renderCatalog } from "./content/render-portfolio.js?v=dino-multimedia1";
import { SITE_CONFIG } from "./config/site-config.js";
import { applySiteConfig } from "./config/apply-site-config.js";
import { setupLocale } from "./i18n/locale.js";
import { updateFallbackGalaxy } from "./solar/scroll-state.js";
import { setupThreeSolarSystem } from "./solar/three-solar-system.js";
import { setupActiveNav } from "./ui/active-nav.js";
import { setupBackToTop } from "./ui/back-to-top.js";
import { setupTelegramQr } from "./ui/telegram-qr.js";
import { setupTilt } from "./ui/tilt.js";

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

async function boot() {
  applySiteConfig(SITE_CONFIG);
  window.addEventListener("portfolio:localechange", ({detail}) => renderCatalog(document, detail.locale));
  setupLocale();
  setupProjectGalleries();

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
    setupTilt();
  }

  setupActiveNav();
  setupBackToTop();
  setupTelegramQr();
}

boot();
