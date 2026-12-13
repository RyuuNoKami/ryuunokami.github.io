export function setupBackToTop({ documentRef = document, windowRef = window } = {}) {
  const control = documentRef.querySelector("[data-back-to-top]");
  if (!control) return;

  function shouldShow() {
    const threshold = Math.max(360, windowRef.innerHeight * 0.45);
    return windowRef.scrollY > threshold;
  }

  function update() {
    const isVisible = shouldShow();
    control.toggleAttribute("data-visible", isVisible);
    control.setAttribute("aria-hidden", String(!isVisible));
    control.tabIndex = isVisible ? 0 : -1;
  }

  update();
  windowRef.addEventListener("scroll", update, { passive: true });
  windowRef.addEventListener("resize", update);
}
