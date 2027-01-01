
const steamUrl = "https://store.steampowered.com/app/4318300/Dino_VR_Experience/";
const hlsUrl = "https://cdn.jsdelivr.net/npm/hls.js@1.6.13/dist/hls.light.min.js";
const integrity = "sha384-6zVopFZ6MnadnshQ07Vs8phFH+j+4/Ug+8qEZUIrwOiEv3+rW6ndNweevq1hUH93";
let library, active;

function getHls() {
  library ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = hlsUrl;
    script.integrity = integrity;
    script.crossOrigin = "anonymous";
    script.onload = () => resolve(window.Hls);
    script.onerror = () => { library = null; script.remove(); reject(new Error("HLS player unavailable")); };
    document.head.append(script);
  });
  return library;
}

export async function playGalleryVideo(button) {
  active?.();
  const url = new URL(button.dataset.galleryVideo);
  if (url.origin !== "https://video.akamai.steamstatic.com" || !url.pathname.startsWith("/store_trailers/4318300/")) return;
  const frame = button.closest(".project-gallery-frame");
  const poster = frame.querySelector("img");
  const video = document.createElement("video");
  video.className = "project-gallery-video";
  video.controls = true;
  video.playsInline = true;
  video.preload = "none";
  video.setAttribute("aria-label", poster.alt);
  const close = document.createElement("button");
  close.className = "project-gallery-video-close";
  close.textContent = "×";
  close.type = "button";
  close.setAttribute("aria-label", button.dataset.closeVideo);
  let hls, ended = false;
  function stop() {
    if (ended) return;
    ended = true;
    video.pause();
    hls?.destroy();
    video.removeAttribute("src");
    video.load();
    video.remove();
    close.remove();
    button.hidden = false;
    poster.hidden = false;
    frame.removeEventListener("gallery:exit", stop);
    window.removeEventListener("portfolio:localechange", stop);
    if (active === stop) active = undefined;
  }
  function failed() {
    if (ended) return;
    stop();
    const fallback = document.createElement("a");
    fallback.href = steamUrl;
    fallback.target = "_blank";
    fallback.rel = "noopener noreferrer";
    fallback.className = "project-gallery-demo project-gallery-video-fallback";
    fallback.textContent = button.dataset.videoFallback;
    button.replaceWith(fallback);
    fallback.focus();
  }
  active = stop;
  frame.addEventListener("gallery:exit", stop);
  window.addEventListener("portfolio:localechange", stop);
  close.addEventListener("click", () => { stop(); button.focus(); });
  video.addEventListener("error", failed, { once: true });
  button.hidden = true;
  poster.hidden = true;
  frame.append(video, close);
  video.focus();
  try {
    if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = url.href;
    } else {
      const Hls = await getHls();
      if (ended) return;
      if (!Hls?.isSupported()) return failed();
      hls = new Hls({ capLevelToPlayerSize: true, startLevel: 0 });
      hls.on(Hls.Events.ERROR, (_, data) => { if (data.fatal) failed(); });
      hls.loadSource(url.href);
      hls.attachMedia(video);
    }
    // A blocked autoplay policy still leaves the native Play control available.
    video.play().catch(() => {});
  } catch {
    failed();
  }
}
