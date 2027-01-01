export const portfolioCatalog = [
  {
    id: "catalyst", title: "Catalyst Platform", group: "engineering", profileOrder: 1,
    tags: ["Go", "React", "Docker", "Kubernetes"],
    links: [{url: "https://github.com/RyuuNoKami/catalyst#demo", en: "Watch the demo", it: "Guarda la demo"}],
    en: {description: "Web dashboard for managing containers and development services on local Kubernetes.", role: "I built the dashboard and REST API. The demo shows the Subversion workflow, from provisioning to connecting with TortoiseSVN."},
    it: {description: "Pannello web per gestire container e servizi di sviluppo su Kubernetes locale.", role: "Ho realizzato il pannello e le API REST. La demo mostra il flusso Subversion, dalla creazione del servizio all’accesso da TortoiseSVN."},
  },
  {
    id: "fablebound", title: "FableBound", group: "games", event: "Summer Camp 2026", profileOrder: 2,
    en: {description: "Isometric action-adventure. Explore the map to unlock abilities, fight enemies in fast-paced real-time combat, jump across obstacles and solve puzzles to reach the end."},
    it: {description: "Action-adventure isometrico: esplori la mappa, sblocchi abilità, affronti combattimenti frenetici in tempo reale, salti ostacoli e risolvi enigmi per arrivare alla fine."},
    links: [],
  },
  {
    id: "torchlight", title: "Torchlight", group: "games", event: "Winter Game Jam 2024", profileOrder: 3,
    en: {description: "3D platformer where you collect coins and use abilities to reach otherwise inaccessible areas on your way to the end of the level."},
    it: {description: "Platform 3D in cui raccogli monete e usi le abilità del personaggio per raggiungere zone altrimenti inaccessibili e arrivare alla fine del livello."},
    links: [],
  },
  {
    id: "acquamorph", title: "AcquaMorph", group: "games", event: "Summer Camp 2024", profileOrder: 4,
    en: {description: "An endless runner where the goal is to get as far as you can."},
    it: {description: "Un endless runner in cui l’obiettivo è andare il più lontano possibile."},
    links: [{url: "https://www.prometeo-lab.it/lassociazione/gallery-summer-camp/", en: "Event gallery", it: "Galleria dell’evento"}],
  },
];

export const catalogCopy = {
  en: {games: "Game Jams", solo: "Solo project"},
  it: {games: "Game jam", solo: "Sviluppato in autonomia"},
};

export function localizeProject(project, locale) {
  const language = locale === "it" ? "it" : "en";
  return {
    id: project.id, title: project.title, group: project.group, order: project.profileOrder,
    meta: project.event ?? project.tags?.join(" / ") ?? "",
    description: project[language].description,
    role: project[language].role ?? (project.group === "games" ? catalogCopy[language].solo : ""),
    links: project.links.map((link) => ({href: link.url, label: link[language]})),
  };
}

export function projectList(locale, catalog = portfolioCatalog) {
  return catalog.map((project) => localizeProject(project, locale));
}
