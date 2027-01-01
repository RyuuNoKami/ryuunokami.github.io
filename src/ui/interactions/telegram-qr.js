export function setupTelegramQr(documentRef = document) {
  const toggle = documentRef.querySelector(".qr-toggle");
  const panel = documentRef.querySelector("#telegram-qr");

  if (!toggle || !panel) return;

  toggle.addEventListener("click", () => {
    const willOpen = panel.hasAttribute("hidden");
    panel.toggleAttribute("hidden", !willOpen);
    toggle.setAttribute("aria-expanded", String(willOpen));
  });
}
