import { projectMedia } from "./project-media.js?v=dino-multimedia1";
import { escapeHtml as e } from "./escape-html.js";

const copy = {
  en: { gallery: "Project gallery", prev: "Previous image", next: "Next image", enlarge: "Open full-size image", playVideo: "Play video", closeVideo: "Close video", videoFallback: "Watch on Steam", play: "Play demo", pause: "Stop demo" },
  it: { gallery: "Galleria del progetto", prev: "Immagine precedente", next: "Immagine successiva", enlarge: "Apri immagine a grandezza intera", playVideo: "Riproduci video", closeVideo: "Chiudi video", videoFallback: "Guarda su Steam", play: "Riproduci demo", pause: "Ferma demo" },
};

export function renderProjectGallery(id, locale) {
  const slides = projectMedia[id];
  if (!Array.isArray(slides) || !slides.length) return "";
  const lang = locale === "it" ? "it" : "en";
  const { gallery, prev, next, enlarge, play, pause, playVideo, closeVideo, videoFallback } = copy[lang];
  const frames = slides.map(({src, poster, detail, video, [lang]: caption}) => {
    const img = `<img src="${e(poster ?? src)}" alt="${e(caption)}" loading="lazy" decoding="async" draggable="false">`;
    return `<figure class="project-gallery-slide"><div class="project-gallery-frame">${detail ? `<a class="project-gallery-image-link" href="${e(src)}" target="_blank" rel="noopener noreferrer" title="${e(enlarge)}" aria-label="${e(enlarge + ": " + caption)}">${img}</a>` : img}${poster ? `<button type="button" class="project-gallery-demo" tabindex="-1" data-gallery-demo="${e(src)}" data-still="${e(poster)}" data-play="${e(play)}" data-pause="${e(pause)}" aria-pressed="false">${e(play)}</button>` : ""}${video ? `<button type="button" class="project-gallery-demo" data-gallery-video="${e(video)}" data-close-video="${e(closeVideo)}" data-video-fallback="${e(videoFallback)}" aria-label="${e(playVideo + ": " + caption)}">${e(playVideo)}</button>` : ""}</div></figure>`;
  }).join("");
  const controls = slides.length > 1 ? `<div class="project-gallery-controls"><button type="button" data-gallery-step="-1" aria-controls="gallery-${e(id)}" aria-label="${e(prev)}" disabled>&larr;</button><output aria-live="polite">1 / ${slides.length}</output><button type="button" data-gallery-step="1" aria-controls="gallery-${e(id)}" aria-label="${e(next)}">&rarr;</button></div>` : "";
  return `<div class="project-gallery" role="group" aria-label="${e(gallery)}"><div class="project-gallery-track" id="gallery-${e(id)}"${controls ? ' tabindex="0"' : ""}>${frames}</div>${controls}</div>`;
}
