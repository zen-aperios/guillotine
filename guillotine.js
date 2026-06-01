import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";

const cfg = {
  panelHeight: 0.235,
  bottomY: -0.74,
  amplitude: 0.26,
  segments: 51,
  speed: 1.57,
  smooth: 0,
  chaos: 0.46,
  jaggedness: 1.26,
  featureCount: 3,
  featureWidth: 0.054,
  featureStrength: 0.61,
  densityBias: 2.59,
  roundPasses: 0,
  panelColor: "#1b1c1e"
};

function initMenuBlur() {
  const targets = ".menu-text";
  const button = document.querySelector(".nav-button");
  if (!button || !window.gsap) return;

  let wasActive = button.classList.contains("active");

  const sync = () => {
    const isActive = button.classList.contains("active");
    if (isActive === wasActive) return;

    wasActive = isActive;

    if (isActive) {
      gsap.killTweensOf(targets);
      gsap.set(targets, { filter: "blur(10px)", opacity: 0 });
      gsap.to(targets, {
        filter: "blur(0px)",
        opacity: 1,
        duration: 2.5,
        delay: 0.8,
        ease: "power3.out",
        stagger: 0.15
      });
      return;
    }

    gsap.killTweensOf(targets);
    gsap.to(targets, {
      filter: "blur(10px)",
      opacity: 0,
      duration: 0.35,
      ease: "power2.in",
      stagger: { each: 0.05, from: "end" }
    });
  };

  button.addEventListener("click", () => {
    const next = !button.classList.contains("active");
    button.classList.toggle("active", next);
    button.setAttribute("aria-pressed", String(next));
    requestAnimationFrame(sync);
  });

  new MutationObserver(sync).observe(button, {
    attributes: true,
    attributeFilter: ["class"]
  });
}

function initFollower() {
  if (window.matchMedia("(max-width: 767px)").matches) return;

  const follower = document.querySelector(".list-follower");
  const links = Array.from(document.querySelectorAll(".menu-text"));
  const container = document.querySelector(".container.u-position-relative");
  if (!follower || !links.length || !container) return;

  const baseLink = document.querySelector(".menu-text.w--current") || links[0];

  const getY = (element) => {
    const c = container.getBoundingClientRect();
    const r = element.getBoundingClientRect();
    return r.top - c.top + (r.height - follower.offsetHeight) / 2;
  };

  const moveTo = (element) => {
    follower.style.transform = `translateY(${getY(element)}px)`;
  };

  moveTo(baseLink);

  links.forEach((link) => {
    link.addEventListener("mouseenter", () => moveTo(link));
    link.addEventListener("mouseleave", () => moveTo(baseLink));
  });

  const sync = () => {
    const hovered = links.find((link) => link.matches(":hover"));
    moveTo(hovered || baseLink);
  };

  window.addEventListener("resize", sync, { passive: true });
  window.addEventListener("scroll", sync, { passive: true });
}

function initGuillotine() {
  const wrapper = document.querySelector(".jagged-wrap");
  const canvas = document.getElementById("stage");
  if (!wrapper || !canvas) return;

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
  camera.position.z = 2;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);

  let segmentSeeds = [];
  let driftSeeds = [];
  let segmentTs = [];
  let featureCenters = [];
  let featureSigns = [];

  function clamp01(value) {
    return Math.max(0, Math.min(1, value));
  }

  function gauss(x, center, width) {
    const d = (x - center) / Math.max(0.0001, width);
    return Math.exp(-(d * d) * 0.5);
  }

  function buildFeatureLayout() {
    const count = Math.max(1, Math.round(cfg.featureCount));
    const centers = [];

    if (count === 1) {
      centers.push(0.5);
    } else {
      for (let i = 0; i < count; i += 1) {
        const base = (i + 1) / (count + 1);
        const jitter = (Math.random() * 2 - 1) * 0.045;
        centers.push(clamp01(base + jitter));
      }
    }

    featureCenters = centers.sort((a, b) => a - b);
    featureSigns = featureCenters.map((_, i) => (i % 2 === 0 ? 1 : 0.7));
  }

  function densityAt(t) {
    let density = 1;
    for (let i = 0; i < featureCenters.length; i += 1) {
      density += gauss(t, featureCenters[i], cfg.featureWidth) * cfg.densityBias;
    }
    return density;
  }

  function buildAdaptiveTs(segmentCount) {
    const samples = 512;
    const cumulative = [];
    let total = 0;

    for (let i = 0; i <= samples; i += 1) {
      const t = i / samples;
      total += densityAt(t);
      cumulative.push(total);
    }

    return Array.from({ length: segmentCount + 1 }, (_, i) => {
      if (i === 0) return 0;
      if (i === segmentCount) return 1;

      const target = (i / segmentCount) * total;
      let idx = 0;

      while (idx < cumulative.length - 1 && cumulative[idx] < target) {
        idx += 1;
      }

      const prevVal = cumulative[Math.max(0, idx - 1)] || 0;
      const nextVal = cumulative[idx];
      const localT = nextVal === prevVal ? 0 : (target - prevVal) / (nextVal - prevVal);
      const baseIdx = Math.max(0, idx - 1);

      return (baseIdx + localT) / samples;
    });
  }

  function buildSeeds() {
    const segmentCount = Math.max(8, Math.round(cfg.segments));

    buildFeatureLayout();
    segmentTs = buildAdaptiveTs(segmentCount);

    segmentSeeds = Array.from({ length: segmentCount + 1 }, (_, i) => {
      const t = segmentTs[i];

      let macro = 0;
      for (let j = 0; j < featureCenters.length; j += 1) {
        macro += gauss(t, featureCenters[j], cfg.featureWidth) * featureSigns[j] * cfg.featureStrength;
      }

      const regional =
        Math.sin(t * Math.PI * 1.6 + 0.4) * 0.18 +
        Math.sin(t * Math.PI * 4.4 + 1.1) * 0.08;

      return (Math.random() * 2 - 1) * 0.42 + macro + regional;
    });

    driftSeeds = Array.from({ length: segmentCount + 1 }, (_, i) => {
      const t = segmentTs[i];
      const zone = 0.7 + densityAt(t) * 0.08;

      return {
        a: Math.random() * Math.PI * 2,
        b: Math.random() * Math.PI * 2,
        c: Math.random() * Math.PI * 2,
        r1: (0.08 + Math.random() * 0.18) * zone,
        r2: (0.04 + Math.random() * 0.09) * zone,
        r3: (0.02 + Math.random() * 0.05) * zone
      };
    });
  }

  function roundPoints(points, passes) {
    let pts = points.slice();

    for (let p = 0; p < passes; p += 1) {
      if (pts.length < 3) break;

      const next = [pts[0]];

      for (let i = 0; i < pts.length - 1; i += 1) {
        const a = pts[i];
        const b = pts[i + 1];

        const q = new THREE.Vector2(a.x * 0.75 + b.x * 0.25, a.y * 0.75 + b.y * 0.25);
        const r = new THREE.Vector2(a.x * 0.25 + b.x * 0.75, a.y * 0.25 + b.y * 0.75);

        next.push(q, r);
      }

      next.push(pts[pts.length - 1]);
      pts = next;
    }

    return pts;
  }

  let geom = new THREE.BufferGeometry();
  const material = new THREE.MeshBasicMaterial({
    color: cfg.panelColor,
    side: THREE.DoubleSide
  });
  const mesh = new THREE.Mesh(geom, material);
  scene.add(mesh);

  function buildShapePoints(time = 0) {
    const pts = [];
    const bottomPts = [];
    const halfW = camera.right;
    const fullWidth = halfW * 2;
    const baseY = -0.94;
    const topY = THREE.MathUtils.clamp(baseY + cfg.panelHeight * 2, -0.9, 0.98);

    pts.push(new THREE.Vector2(-halfW, topY));
    pts.push(new THREE.Vector2(halfW, topY));

    const segmentCount = Math.max(8, Math.round(cfg.segments));
    if (
      segmentSeeds.length !== segmentCount + 1 ||
      driftSeeds.length !== segmentCount + 1 ||
      segmentTs.length !== segmentCount + 1
    ) {
      buildSeeds();
    }

    for (let i = 0; i <= segmentCount; i += 1) {
      const t = segmentTs[i];
      const x = halfW - t * fullWidth;
      const seed = segmentSeeds[i];
      const driftSeed = driftSeeds[i];

      let featureField = 0;
      for (let j = 0; j < featureCenters.length; j += 1) {
        featureField += gauss(t, featureCenters[j], cfg.featureWidth) * featureSigns[j];
      }

      const localAmp =
        cfg.amplitude *
        (0.55 + featureField * cfg.featureStrength * 0.65 + 0.15 * Math.sin(t * Math.PI * 2.4 + 0.3));

      const jag = cfg.jaggedness;
      const wobbleA =
        Math.sin(t * 4.1 + time * cfg.speed * 0.22 + driftSeed.a) * localAmp * (0.02 + jag * 0.09);
      const wobbleB =
        Math.sin(t * 7.4 - time * cfg.speed * 0.16 + driftSeed.b) * localAmp * (0.01 + jag * 0.06);
      const wobbleC =
        Math.sin(t * 11.8 + time * cfg.speed * 0.12 + driftSeed.c) * localAmp * (0.008 + jag * 0.04);

      const jagOffset = seed * localAmp * cfg.chaos * (0.14 + jag * 0.46);
      const drift =
        Math.sin(time * cfg.speed * driftSeed.r1 + driftSeed.a) * localAmp * cfg.chaos * (0.05 + jag * 0.16) +
        Math.sin(time * cfg.speed * driftSeed.r2 + driftSeed.b) * localAmp * cfg.chaos * (0.03 + jag * 0.1) +
        Math.sin(time * cfg.speed * driftSeed.r3 + driftSeed.c) * localAmp * cfg.chaos * (0.02 + jag * 0.06);

      let y = baseY + wobbleA + wobbleB + wobbleC + jagOffset + drift;
      y = THREE.MathUtils.lerp(baseY + wobbleA, y, 1 - cfg.smooth * 0.52);

      bottomPts.push(new THREE.Vector2(x, y));
    }

    const roundedBottom = roundPoints(bottomPts, Math.max(0, Math.round(cfg.roundPasses)));
    for (let i = 0; i < roundedBottom.length; i += 1) {
      pts.push(roundedBottom[i]);
    }

    return pts;
  }

  function rebuild() {
    buildSeeds();
    const shape = new THREE.Shape(buildShapePoints(0));
    const next = new THREE.ShapeGeometry(shape);
    geom.dispose();
    geom = next;
    mesh.geometry = geom;
  }

  function update(timeSec) {
    const shape = new THREE.Shape(buildShapePoints(timeSec));
    const next = new THREE.ShapeGeometry(shape);
    geom.dispose();
    geom = next;
    mesh.geometry = geom;
  }

  function layoutWrapper() {
    const vh = window.innerHeight;
    const normBottom = (cfg.bottomY + 1) / 2;
    const normTop = (cfg.bottomY + cfg.panelHeight + 1) / 2;
    const bottomPx = normBottom * vh;
    const topPx = normTop * vh;
    const padPx = Math.max(10, cfg.amplitude * vh * 0.9);
    const wrapBottom = Math.max(0, bottomPx - padPx);
    const wrapTop = Math.min(vh, topPx + padPx);
    const wrapHeight = Math.max(60, wrapTop - wrapBottom);

    wrapper.style.bottom = `${wrapBottom.toFixed(1)}px`;
    wrapper.style.height = `${wrapHeight.toFixed(1)}px`;
  }

  function resize() {
    layoutWrapper();

    const width = Math.max(1, wrapper.clientWidth || window.innerWidth);
    const height = Math.max(1, wrapper.clientHeight || window.innerHeight);
    const aspect = width / height;

    camera.left = -aspect;
    camera.right = aspect;
    camera.top = 1;
    camera.bottom = -1;
    camera.updateProjectionMatrix();

    renderer.setSize(width, height, false);
  }

  window.addEventListener("resize", resize);

  buildSeeds();
  rebuild();
  resize();

  function tick(ms) {
    update(ms * 0.001);
    renderer.render(scene, camera);
    requestAnimationFrame(tick);
  }

  requestAnimationFrame(tick);
}

document.addEventListener("DOMContentLoaded", () => {
  initMenuBlur();
  initFollower();
  initGuillotine();
});
