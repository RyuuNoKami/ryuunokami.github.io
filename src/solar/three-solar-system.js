import { getEllipticOrbitPosition } from "./orbits.js";
import { sectionFocusMap, solarBodies, solarStates } from "./solar-data.js";
import { getActiveSolarKey, getActiveSolarState } from "./scroll-state.js";

export async function setupThreeSolarSystem({ canvas, prefersReducedMotion, onFallback }) {
  if (!canvas || prefersReducedMotion) return null;

  let THREE;
  try {
    THREE = await import("three");
  } catch {
    onFallback?.();
    return null;
  }

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.03, 220);
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.8));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  document.body.classList.add("webgl-ready");
  scene.add(camera);

  const solarGroup = createSolarGroup(THREE, scene);
  const stars = createStars(THREE, scene);
  const { sun, corona } = createSun(THREE, solarGroup);
  const planets = createPlanets(THREE, solarGroup);
  const scaleTarget = new THREE.Vector3(1, 1, 1);
  const targetCamera = new THREE.Vector3(...solarStates.hero.camera);
  const targetLook = new THREE.Vector3(...solarStates.hero.lookAt);
  const currentLook = new THREE.Vector3(...solarStates.hero.lookAt);

  camera.position.set(...solarStates.hero.camera);

  function applyState() {
    const state = getActiveSolarState();
    const focusedBody = sectionFocusMap[getActiveSolarKey()] || "core";

    targetCamera.set(...state.camera);
    targetLook.set(...state.lookAt);

    for (const [key, planet] of Object.entries(planets)) {
      const scale = focusedBody === key ? 1.24 : 0.92;
      scaleTarget.set(scale, scale, scale);
      planet.group.scale.lerp(scaleTarget, 0.08);
    }
  }

  function resize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  }

  function updatePlanetOrbits(timeSeconds) {
    for (const planet of Object.values(planets)) {
      const position = getEllipticOrbitPosition(planet.orbit, timeSeconds);
      planet.group.position.set(position.x, position.y, position.z);
    }
  }

  function animate(time = 0) {
    updatePlanetOrbits(time * 0.001);
    applyState();
    camera.position.lerp(targetCamera, 0.038);
    currentLook.lerp(targetLook, 0.05);
    camera.lookAt(currentLook);

    solarGroup.rotation.y = Math.sin(time * 0.00016) * 0.08;
    sun.rotation.y += 0.004;
    corona.rotation.y -= 0.002;
    stars.rotation.y = time * 0.000018;

    for (const [key, planet] of Object.entries(planets)) {
      planet.planet.rotation.y += key === "core" ? 0.003 : 0.006;
      planet.halo.rotation.z += 0.002;
    }

    renderer.render(scene, camera);
    requestAnimationFrame(animate);
  }

  window.addEventListener("resize", resize);
  applyState();
  animate();

  return { applyState, resize };
}

function createSolarGroup(THREE, scene) {
  const solarGroup = new THREE.Group();
  solarGroup.rotation.x = -0.2;
  scene.add(solarGroup);

  const ambient = new THREE.AmbientLight(0x9bdfff, 0.18);
  const sunLight = new THREE.PointLight(0xffd166, 42, 110);
  sunLight.position.set(0, 0, 0);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1024, 1024);
  const rimLight = new THREE.PointLight(0x34e7ff, 8, 70);
  rimLight.position.set(-12, 8, 16);
  scene.add(ambient, sunLight, rimLight);

  return solarGroup;
}

function createStars(THREE, scene) {
  const starGeometry = new THREE.BufferGeometry();
  const starCount = 2200;
  const starPositions = new Float32Array(starCount * 3);
  const starColors = new Float32Array(starCount * 3);
  const cool = new THREE.Color(0x34e7ff);
  const warm = new THREE.Color(0xffd166);
  const hot = new THREE.Color(0xff3d5f);

  for (let i = 0; i < starCount; i += 1) {
    const index = i * 3;
    starPositions[index] = (Math.random() - 0.5) * 150;
    starPositions[index + 1] = (Math.random() - 0.5) * 90;
    starPositions[index + 2] = (Math.random() - 0.5) * 150;

    const color = cool.clone().lerp(i % 5 === 0 ? hot : warm, Math.random() * 0.45);
    starColors[index] = color.r;
    starColors[index + 1] = color.g;
    starColors[index + 2] = color.b;
  }

  starGeometry.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
  starGeometry.setAttribute("color", new THREE.BufferAttribute(starColors, 3));

  const stars = new THREE.Points(
    starGeometry,
    new THREE.PointsMaterial({
      size: 0.05,
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  scene.add(stars);
  return stars;
}

function createSun(THREE, solarGroup) {
  const sun = new THREE.Mesh(
    new THREE.SphereGeometry(1.55, 64, 64),
    new THREE.MeshStandardMaterial({
      color: 0xffd166,
      emissive: 0xff7a18,
      emissiveIntensity: 2.2,
      roughness: 0.22,
    }),
  );
  sun.castShadow = false;
  sun.receiveShadow = false;
  solarGroup.add(sun);

  const corona = new THREE.Mesh(
    new THREE.SphereGeometry(2.1, 64, 64),
    new THREE.MeshBasicMaterial({
      color: 0xff8f2d,
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  solarGroup.add(corona);

  return { sun, corona };
}

function createOrbitPath(THREE, orbit, orbitMaterial) {
  const points = [];
  const semiMajor = orbit.semiMajor;
  const semiMinor = semiMajor * Math.sqrt(1 - orbit.eccentricity ** 2);
  const focusOffset = semiMajor * orbit.eccentricity;

  for (let i = 0; i < 192; i += 1) {
    const theta = (i / 192) * Math.PI * 2;
    const x = Math.cos(theta) * semiMajor - focusOffset;
    const z = Math.sin(theta) * semiMinor;
    points.push(new THREE.Vector3(x, z * orbit.inclination, z));
  }

  return new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points), orbitMaterial);
}

function createPlanets(THREE, solarGroup) {
  const planets = {};
  const orbitMaterial = new THREE.LineBasicMaterial({ color: 0x7deeff, transparent: true, opacity: 0.18 });

  for (const [key, data] of Object.entries(solarBodies)) {
    const group = new THREE.Group();
    const initialPosition = getEllipticOrbitPosition(data.orbit, 0);
    group.position.set(initialPosition.x, initialPosition.y, initialPosition.z);

    if (data.orbit.semiMajor) {
      solarGroup.add(createOrbitPath(THREE, data.orbit, orbitMaterial));
    }

    const planet = new THREE.Mesh(
      new THREE.SphereGeometry(data.size, 56, 56),
      new THREE.MeshStandardMaterial({
        color: data.color,
        emissive: data.color,
        emissiveIntensity: key === "core" ? 0.75 : 0.08,
        roughness: 0.42,
        metalness: 0.06,
      }),
    );
    planet.castShadow = true;
    planet.receiveShadow = true;
    group.add(planet);

    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(data.size * 1.75, 0.015, 8, 120),
      new THREE.MeshBasicMaterial({ color: data.color, transparent: true, opacity: 0.34 }),
    );
    halo.rotation.x = Math.PI * 0.62;
    group.add(halo);

    planets[key] = { ...data, group, planet, halo };
    solarGroup.add(group);
  }

  return planets;
}
