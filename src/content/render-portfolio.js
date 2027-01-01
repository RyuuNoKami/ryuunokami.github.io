import { catalogCopy, portfolioCatalog, projectList } from "./portfolio-catalog.js";

import { escapeHtml } from "./escape-html.js";
import { renderProjectGallery } from "./render-gallery.js?v=dino-multimedia1";
export { escapeHtml };

const safeHref = (href) => {
  const url = new URL(href);
  if (url.protocol !== "https:" || url.username || url.password) throw new Error("Expected a public HTTPS project link");
  return escapeHtml(url.href);
};

function card(project, locale) {
  const { id, title, meta, description, role, links } = project;
  const e = escapeHtml;
  const linkMarkup = links.map(({href,label}) => `<a href="${safeHref(href)}" target="_blank" rel="noopener noreferrer">${e(label)}</a>`).join("");
  return `<article id="project-${e(id)}" class="project-card"><div class="project-meta"><span>${e(meta)}</span></div><h3>${e(title)}</h3>${renderProjectGallery(id, locale)}<p>${e(description)}</p>${role ? `<p class="project-proof">${e(role)}</p>` : ""}${linkMarkup ? `<div class="project-links">${linkMarkup}</div>` : ""}</article>`;
}

export function sections(locale, catalog = portfolioCatalog) {
  const list = projectList(locale,catalog);
  const title = catalogCopy[locale === "it" ? "it" : "en"].games;
  return {
    engineering: list.filter((p)=>p.group==="engineering").map((project) => card(project, locale)).join("\n"),
    games: `<h3 class="catalog-heading">${escapeHtml(title)}</h3><div class="project-grid">${list.filter((p)=>p.group==="games").map((project) => card(project, locale)).join("\n")}</div>`,
  };
}

export function renderCatalog(root, locale) {
  root.querySelectorAll("[data-project-gallery]").forEach((target) => {
    target.innerHTML = renderProjectGallery(target.dataset.projectGallery, locale);
  });
  for (const [group, markup] of Object.entries(sections(locale))) {
    const target = root.getElementById(`catalog-${group}`);
    if (target) target.innerHTML = markup;
  }
}
