import { setupProjectGalleries } from "./ui/gallery/project-gallery.js?v=dino-multimedia1";
import { renderCatalog } from "./content/render-portfolio.js?v=dino-multimedia1";
import { SITE_CONFIG } from "./config/site-config.js";
import { applySiteConfig } from "./config/apply-site-config.js";
import { setupLocale } from "./i18n/locale.js";
import { setupAmbientScene } from "./solar/ambient-scene.js";
import { setupActiveNav } from "./ui/navigation/active-nav.js";
import { setupBackToTop } from "./ui/navigation/back-to-top.js";
import { setupTelegramQr } from "./ui/interactions/telegram-qr.js";
import { setupTilt } from "./ui/interactions/tilt.js";

async function boot() {
  applySiteConfig(SITE_CONFIG);
  window.addEventListener("portfolio:localechange", ({detail}) => renderCatalog(document, detail.locale));
  setupLocale();
  setupProjectGalleries();

  if (await setupAmbientScene()) setupTilt();

  setupActiveNav();
  setupBackToTop();
  setupTelegramQr();
}

boot();
