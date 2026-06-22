import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import Robot from "./Robot.js";
import Environment from "./Environment.js";

/**
 * Per-section stage config. Matches the [data-section]/[data-accent]/[data-robot]
 * attributes in index.html. The robot walks from waypoint to waypoint as the
 * global scroll progress (0..1) advances.
 *
 *  px/pz .... robot world position at this section
 *  face ..... preferred facing when idle (0 = toward camera, +1 = right, -1 = left)
 *  cam ...... camera position
 *  look ..... camera target
 */
const SECTIONS = [
  { id: "hero",     accent: "#47e0ff", gesture: "wave",      px: 0.2,  pz: 0.6, face: 0,  cam: [0, 2.4, 10.6],  look: [0.2, 1.45, 0.6] },
  { id: "features", accent: "#46f0c0", gesture: "present",   px: -2.7, pz: 0.2, face: 1,  cam: [0.5, 2.3, 10.0], look: [-1.2, 1.4, 0.3] },
  { id: "how",      accent: "#9b8cff", gesture: "walk",      px: 2.9,  pz: 0.4, face: -1, cam: [-0.5, 2.3, 10.0], look: [1.2, 1.4, 0.4] },
  { id: "stats",    accent: "#ff7ad9", gesture: "proud",     px: 0.0,  pz: 1.4, face: 0,  cam: [0, 2.7, 9.2],    look: [0, 1.5, 1.0] },
  { id: "showcase", accent: "#5b9dff", gesture: "point",     px: -3.0, pz: 0.1, face: 1,  cam: [0.7, 2.3, 10.2], look: [-1.4, 1.45, 0.2] },
  { id: "cta",      accent: "#47e0ff", gesture: "celebrate", px: 0.0,  pz: 0.4, face: 0,  cam: [0, 2.4, 10.2],   look: [0, 1.5, 0.4] },
];

const ROBOT_BASE_Y = -0.15; // group y so feet ~touch ground

export default class Experience {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this._onReady = opts.onReady;
    this._ready = false;
    this.scrollProgress = 0;
    this.mouse = new THREE.Vector2(0, 0);
    this.mouseSmooth = new THREE.Vector2(0, 0);
    this.clock = new THREE.Clock();
    this._tmpColor = new THREE.Color();
    this._tmpColor2 = new THREE.Color();

    this._initRenderer();
    this._initScene();
    this._initLights();
    this._initShadowCatcher();

    this.environment = new Environment(this.scene);
    this.robot = new Robot();
    this.robot.group.position.set(SECTIONS[0].px, ROBOT_BASE_Y, SECTIONS[0].pz);
    this.scene.add(this.robot.group);

    this._initPost();

    // smoothed runtime values
    this._robotPos = new THREE.Vector3(SECTIONS[0].px, ROBOT_BASE_Y, SECTIONS[0].pz);
    this._robotPrev = this._robotPos.clone();
    this._target = new THREE.Vector3();
    this._facing = 0;
    this._camPos = new THREE.Vector3();
    this._camLook = new THREE.Vector3();

    this._addListeners();
    this._onResize();
  }

  /* --------------------------------------------------- renderer + scene */
  _initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  }

  _initScene() {
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2("#05060f", 0.045);
  }

  _initLights() {
    this.scene.add(new THREE.AmbientLight(0x4a5478, 0.7));

    const hemi = new THREE.HemisphereLight(0x9fb6ff, 0x0a0a16, 0.55);
    this.scene.add(hemi);

    // key
    this.keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
    this.keyLight.position.set(4.5, 9, 6);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 0.5;
    this.keyLight.shadow.camera.far = 30;
    this.keyLight.shadow.camera.left = -8;
    this.keyLight.shadow.camera.right = 8;
    this.keyLight.shadow.camera.top = 8;
    this.keyLight.shadow.camera.bottom = -8;
    this.keyLight.shadow.bias = -0.0004;
    this.keyLight.shadow.radius = 4;
    this.scene.add(this.keyLight);

    // cool rim from behind
    const rim = new THREE.DirectionalLight(0x6f8cff, 1.1);
    rim.position.set(-5, 5, -6);
    this.scene.add(rim);

    // accent point light that follows the robot chest
    this.accentLight = new THREE.PointLight("#47e0ff", 6, 9, 1.6);
    this.accentLight.position.set(0, 1.6, 0.4);
    this.scene.add(this.accentLight);

    // subtle floor-up glow
    this.fillLight = new THREE.PointLight("#9b8cff", 2.2, 14, 2);
    this.fillLight.position.set(0, 0.6, 3);
    this.scene.add(this.fillLight);
  }

  _initShadowCatcher() {
    const geo = new THREE.PlaneGeometry(40, 40);
    const mat = new THREE.ShadowMaterial({ opacity: 0.34 });
    this.shadowCatcher = new THREE.Mesh(geo, mat);
    this.shadowCatcher.rotation.x = -Math.PI / 2;
    this.shadowCatcher.position.y = 0.015;
    this.shadowCatcher.receiveShadow = true;
    this.scene.add(this.shadowCatcher);
  }

  /* --------------------------------------------------- post processing */
  _initPost() {
    this.composer = new EffectComposer(this.renderer);
    this.composer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.composer.setSize(window.innerWidth, window.innerHeight);

    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);

    this.bloom = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.62, // strength
      0.7,  // radius
      0.78  // threshold (only emissive glows bloom)
    );
    this.composer.addPass(this.bloom);

    this.composer.addPass(new OutputPass());
  }

  /* the camera is created lazily so RenderPass can grab it */
  get camera() {
    if (!this._camera) {
      this._camera = new THREE.PerspectiveCamera(
        38,
        window.innerWidth / window.innerHeight,
        0.1,
        100
      );
      this._camera.position.set(0, 2.4, 10.6);
    }
    return this._camera;
  }

  /* --------------------------------------------------- events */
  _addListeners() {
    window.addEventListener("resize", () => this._onResize());
    window.addEventListener("pointermove", (e) => {
      this.mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
      this.mouse.y = -((e.clientY / window.innerHeight) * 2 - 1);
    });
  }

  _onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setSize(w, h);
      this.bloom.setSize(w, h);
    }
  }

  /* --------------------------------------------------- public API */
  setScrollProgress(p) {
    this.scrollProgress = Math.min(1, Math.max(0, p));
  }

  /** sample interpolated section + local fraction at a given progress */
  _sampleSections(p) {
    const n = SECTIONS.length;
    const idxF = p * (n - 1);
    const i = Math.min(n - 2, Math.max(0, Math.floor(idxF)));
    const f = Math.min(1, Math.max(0, idxF - i));
    return { i, f, a: SECTIONS[i], b: SECTIONS[Math.min(n - 1, i + 1)] };
  }

  _lerpVec3(out, a, b, f) {
    out.x = a[0] + (b[0] - a[0]) * f;
    out.y = a[1] + (b[1] - a[1]) * f;
    out.z = a[2] + (b[2] - a[2]) * f;
    return out;
  }

  /* --------------------------------------------------- per-frame */
  update() {
    const dt = Math.min(0.05, this.clock.getDelta());
    const t = this.clock.elapsedTime;
    const p = this.scrollProgress;

    // --- target robot position along the path ---
    const { i, f, a, b } = this._sampleSections(p);
    const targetX = a.px + (b.px - a.px) * f;
    const targetZ = a.pz + (b.pz - a.pz) * f;
    this._target.set(targetX, ROBOT_BASE_Y, targetZ);

    // smooth-move robot toward target
    const k = 1 - Math.exp(-7 * dt);
    this._robotPrev.copy(this._robotPos);
    this._robotPos.lerp(this._target, k);
    this.robot.group.position.copy(this._robotPos);

    // velocity → walk intensity + facing
    const vx = (this._robotPos.x - this._robotPrev.x) / Math.max(dt, 1e-4);
    const speed = Math.abs(vx);
    const moving = speed > 0.18;

    let faceTarget;
    if (moving) {
      faceTarget = vx > 0 ? Math.PI / 2 : -Math.PI / 2;
    } else {
      // idle: use nearest section preference (0 / ±PI/2)
      const idleSec = f < 0.5 ? a : b;
      faceTarget = idleSec.face > 0 ? Math.PI / 2 : idleSec.face < 0 ? -Math.PI / 2 : 0;
    }
    // shortest-arc lerp
    let d = faceTarget - this._facing;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    this._facing += d * (1 - Math.exp(-8 * dt));
    this.robot.group.rotation.y = this._facing;

    // --- colors (blend between neighbouring sections) ---
    this._tmpColor.set(a.accent);
    this._tmpColor2.set(b.accent);
    const accent = this._tmpColor.clone().lerp(this._tmpColor2, f);
    const accentHex = "#" + accent.getHexString();
    this.robot.setAccent(accentHex);
    this.environment.setAccent(accentHex);

    // fog + lights tinted toward accent
    this._tmpColor.multiplyScalar(0.06).lerp(new THREE.Color("#05060f"), 0.55);
    this.scene.fog.color.copy(this._tmpColor);
    this.accentLight.color.copy(accent);
    this.fillLight.color.copy(this._tmpColor2).lerp(accent, 0.5);

    // accent light follows robot chest (account for facing)
    this.accentLight.position.set(this._robotPos.x, 1.7, this._robotPos.z + 0.5);

    // --- camera (blend + mouse parallax + idle sway) ---
    this.mouseSmooth.lerp(this.mouse, 1 - Math.exp(-4 * dt));
    this._lerpVec3(this._camPos, a.cam, b.cam, f);
    this._lerpVec3(this._camLook, a.look, b.look, f);
    const swayX = Math.sin(t * 0.25) * 0.25;
    const swayY = Math.cos(t * 0.2) * 0.12;
    this.camera.position.x += (this._camPos.x + this.mouseSmooth.x * 0.9 + swayX - this.camera.position.x) * (1 - Math.exp(-5 * dt));
    this.camera.position.y += (this._camPos.y + this.mouseSmooth.y * 0.5 + swayY - this.camera.position.y) * (1 - Math.exp(-5 * dt));
    this.camera.position.z += (this._camPos.z - this.camera.position.z) * (1 - Math.exp(-5 * dt));
    this.camera.lookAt(this._camLook.x, this._camLook.y, this._camLook.z);

    // --- animate actors ---
    const gesture = (f < 0.5 ? a : b).gesture;
    this.robot.update(dt, {
      moving,
      moveAmount: Math.min(1, speed / 2.2),
      gesture,
      look: { x: this.mouseSmooth.x, y: this.mouseSmooth.y },
    });
    this.environment.update(t, dt);

    if (!this._ready) {
      this._ready = true;
      if (this._onReady) this._onReady();
    }

    this.composer.render();
  }

  start() {
    this._raf = () => {
      this.update();
      this._rafId = requestAnimationFrame(this._raf);
    };
    this._raf();
  }

  dispose() {
    cancelAnimationFrame(this._rafId);
    this.robot.dispose();
    this.renderer.dispose();
  }
}
