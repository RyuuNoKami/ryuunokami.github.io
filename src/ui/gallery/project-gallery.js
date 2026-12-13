// Native horizontal scrolling provides touch swipes without intercepting page scrolling.
export function setupProjectGalleries(root = document) {
  const current = (track) => Math.round(track.scrollLeft / (track.clientWidth || 1));
  function stop(button) {
    button.closest("figure").querySelector("img").src = button.dataset.still;
    button.setAttribute("aria-pressed", "false");
    button.textContent = button.dataset.play;
  }
  function sync(track) {
    const gallery = track.closest(".project-gallery");
    const output = gallery.querySelector("output");
    if (!output) return;
    const index = Math.max(0, Math.min(current(track), track.children.length - 1));
    const label = `${index + 1} / ${track.children.length}`;
    if (output.value !== label) output.value = label;
    const prev = gallery.querySelector('[data-gallery-step="-1"]');
    const next = gallery.querySelector('[data-gallery-step="1"]');
    prev.disabled = index === 0;
    next.disabled = index === track.children.length - 1;
    track.querySelectorAll("video").forEach((video) => {
      if (video.closest("figure") !== track.children[index]) video.closest(".project-gallery-frame").dispatchEvent(new Event("gallery:exit"));
    });
    track.querySelectorAll("[data-gallery-demo]").forEach((button) => {
      const active = button.closest("figure") === track.children[index];
      button.tabIndex = active ? 0 : -1;
      if (!active && button.getAttribute("aria-pressed") === "true") stop(button);
    });
  }
  function move(track, step) {
    const index = Math.max(0, Math.min(current(track) + step, track.children.length - 1));
    track.scrollTo({left: track.clientWidth * index});
  }
  root.addEventListener("keydown", (event) => {
    const { target, key } = event;
    if (target.matches?.(".project-gallery-track[tabindex]") && (key === "ArrowLeft" || key === "ArrowRight")) {
      event.preventDefault();
      move(target, key === "ArrowLeft" ? -1 : 1);
    }
  });
  root.addEventListener("scroll", ({target}) => {
    if (target.matches?.(".project-gallery-track")) sync(target);
  }, {capture: true, passive: true});
  root.addEventListener("click", ({target}) => {
    const step = target.closest("[data-gallery-step]");
    const demo = target.closest("[data-gallery-demo]");
    const video = target.closest("[data-gallery-video]");
    if (video) {
      import("./project-gallery-video.js").then(({ playGalleryVideo }) => {
        if (video.isConnected && video.closest("figure") === video.closest(".project-gallery-track").children[current(video.closest(".project-gallery-track"))]) playGalleryVideo(video);
      });
      return;
    }
    if (step) {
      const track = step.closest(".project-gallery").querySelector(".project-gallery-track");
      move(track, Number(step.dataset.galleryStep));
    } else if (demo) {
      if (demo.getAttribute("aria-pressed") === "true") {
        stop(demo);
      } else {
        demo.closest("figure").querySelector("img").src = demo.dataset.galleryDemo;
        demo.setAttribute("aria-pressed", "true");
        demo.textContent = demo.dataset.pause;
      }
    }
  });
}
