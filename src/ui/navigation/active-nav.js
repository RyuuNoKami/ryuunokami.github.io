export function setupActiveNav(documentRef = document) {
  const sections = [...documentRef.querySelectorAll("section[id]")];
  const links = [...documentRef.querySelectorAll(".nav a")];

  const observer = new IntersectionObserver(
    (entries) => {
      const visible = entries
        .filter((entry) => entry.isIntersecting)
        .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];

      if (!visible) return;

      links.forEach((link) => {
        const isActive = link.getAttribute("href") === `#${visible.target.id}`;
        link.toggleAttribute("aria-current", isActive);
      });
    },
    { rootMargin: "-20% 0px -60% 0px", threshold: [0.2, 0.4, 0.6] },
  );

  sections.forEach((section) => observer.observe(section));
}
