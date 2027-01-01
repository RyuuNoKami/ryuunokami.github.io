export function applySiteConfig(config, documentRef = document) {
  const bindings = {
    "launch-profile": config.links.launchProfile,
    "steam-dino-vr": config.links.steamDinoVr,
    github: config.links.github,
    "virgo-conference": config.links.virgoConference,
    "virgo-repository": config.links.virgoRepository,
    "human-body-publisher": config.links.humanBodyPublisher,
    "solar-system-publisher": config.links.solarSystemPublisher,
    "securkey-publisher": config.links.securKeyPublisher,
    email: config.links.email,
    telegram: config.links.telegram,
    linkedin: config.links.linkedin,
  };

  for (const [key, value] of Object.entries(bindings)) {
    documentRef.querySelectorAll(`[data-config-href="${key}"]`).forEach((element) => {
      element.setAttribute("href", value);
    });
  }

  const imageBindings = {
    "badge-technical-art": config.assets.badges.technicalArt,
    "badge-summer-camp": config.assets.badges.summerCamp,
    "badge-winter-game-jam": config.assets.badges.winterGameJam,
    "telegram-qr": config.assets.telegramQr,
  };

  for (const [key, value] of Object.entries(imageBindings)) {
    documentRef.querySelectorAll(`[data-config-src="${key}"]`).forEach((element) => {
      element.setAttribute("src", value);
    });
  }
}
