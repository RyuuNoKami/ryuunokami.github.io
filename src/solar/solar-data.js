export const solarBodies = {
  core: {
    label: "Core Profile",
    orbit: { semiMajor: 0, eccentricity: 0, speed: 0, phase: 0, inclination: 0 },
    color: 0xffd166,
    size: 1.5,
  },
  projects: {
    label: "Projects",
    orbit: { semiMajor: 10.5, eccentricity: 0.24, speed: 0.14, phase: 0.35, inclination: 0.08 },
    color: 0x34e7ff,
    size: 1.05,
  },
  case: {
    label: "Case Study",
    orbit: { semiMajor: 13.5, eccentricity: 0.18, speed: 0.105, phase: 2.45, inclination: -0.06 },
    color: 0xff3d5f,
    size: 1.12,
  },
  skills: {
    label: "Loadout",
    orbit: { semiMajor: 8, eccentricity: 0.32, speed: 0.19, phase: 4.3, inclination: 0.24 },
    color: 0xa58bff,
    size: 0.92,
  },
  signals: {
    label: "Certifications",
    orbit: { semiMajor: 11.5, eccentricity: 0.28, speed: 0.12, phase: 3.45, inclination: 0.18 },
    color: 0x54f2a5,
    size: 0.96,
  },
  contact: {
    label: "Contact",
    orbit: { semiMajor: 15.5, eccentricity: 0.21, speed: 0.085, phase: 5.55, inclination: -0.16 },
    color: 0xff8bd1,
    size: 0.88,
  },
};

export const solarStates = {
  hero: {
    css: { x: 72, y: 27, scale: 1.02, tilt: -18, spin: 0 },
    camera: [0, 7.5, 25],
    lookAt: [0, 0, 0],
    scales: { mercury: 0.8, venus: 0.78, earth: 1.25, mars: 0.78, jupiter: 0.62 },
  },
  proof: {
    css: { x: 64, y: 22, scale: 0.92, tilt: -24, spin: 28 },
    camera: [-5, 7, 28],
    lookAt: [0, 0, 0],
    scales: { mercury: 0.84, venus: 0.88, earth: 1.1, mars: 0.86, jupiter: 0.7 },
  },
  projects: {
    css: { x: 82, y: 39, scale: 1.15, tilt: -10, spin: 76 },
    camera: [12, 4.2, 16],
    lookAt: [7.2, 0.2, -0.5],
    scales: { mercury: 0.72, venus: 0.82, earth: 0.86, mars: 0.92, jupiter: 1.38 },
  },
  case: {
    css: { x: 56, y: 54, scale: 1.08, tilt: -32, spin: 136 },
    camera: [2, -2.5, 14],
    lookAt: [0, -0.2, 6.2],
    scales: { mercury: 0.7, venus: 0.8, earth: 0.86, mars: 1.35, jupiter: 0.72 },
  },
  skills: {
    css: { x: 30, y: 52, scale: 1.12, tilt: -20, spin: 204 },
    camera: [-9, -1.2, 15],
    lookAt: [-5.8, 0, -4.8],
    scales: { mercury: 0.72, venus: 1.34, earth: 0.84, mars: 0.82, jupiter: 0.72 },
  },
  signals: {
    css: { x: 52, y: 30, scale: 0.94, tilt: -28, spin: 266 },
    camera: [-2, 8, 26],
    lookAt: [0, 0, 0],
    scales: { mercury: 0.82, venus: 0.9, earth: 1.12, mars: 0.9, jupiter: 0.82 },
  },
  contact: {
    css: { x: 82, y: 68, scale: 1.18, tilt: -14, spin: 330 },
    camera: [12, -4, 13],
    lookAt: [8.8, 0, 5.8],
    scales: { mercury: 0.7, venus: 0.78, earth: 0.84, mars: 0.86, jupiter: 1.46 },
  },
};

export const sectionFocusMap = {
  hero: "core",
  proof: "core",
  projects: "projects",
  case: "case",
  skills: "skills",
  signals: "signals",
  contact: "contact",
};
