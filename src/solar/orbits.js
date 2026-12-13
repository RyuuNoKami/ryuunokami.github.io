export function getEllipticOrbitPosition(orbit, timeSeconds = 0) {
  if (!orbit.semiMajor) return { x: 0, y: 0, z: 0 };

  const semiMajor = orbit.semiMajor;
  const eccentricity = orbit.eccentricity;
  const semiMinor = semiMajor * Math.sqrt(1 - eccentricity ** 2);
  const theta = orbit.phase + timeSeconds * orbit.speed;
  const focusOffset = semiMajor * eccentricity;
  const x = Math.cos(theta) * semiMajor - focusOffset;
  const z = Math.sin(theta) * semiMinor;
  const y = Math.sin(theta) * semiMinor * orbit.inclination;

  return { x, y, z };
}
