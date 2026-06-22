import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

/**
 * Procedurally-built premium robot mascot "Atom".
 * Built entirely from primitives (no external model) so it always loads.
 * Exposes a walk cycle (legs + arms + body bob/sway) driven by an internal
 * phase that advances only while moving, plus per-section idle gestures.
 */
export default class Robot {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = "robot";

    // ---- materials ----
    this.accentHex = "#47e0ff";
    this.mats = {};
    this._makeMaterials();

    // ---- build hierarchy ----
    // `root` moves along the path. `bob` handles vertical bob.
    this.bob = new THREE.Group();
    this.group.add(this.bob);
    this._buildBody();

    // ---- animation state ----
    this.phase = 0; // walk cycle phase
    this.t = 0; // idle time accumulator

    // current & target limb rotations (Vector3-ish refs)
    this.cur = {};
    this._initPoseState();
  }

  /* --------------------------------------------------------- materials */
  _makeMaterials() {
    this.mats.shell = new THREE.MeshStandardMaterial({
      color: "#eaeefb",
      metalness: 0.45,
      roughness: 0.32,
    });
    this.mats.shellDim = new THREE.MeshStandardMaterial({
      color: "#c4cbe3",
      metalness: 0.5,
      roughness: 0.4,
    });
    this.mats.dark = new THREE.MeshStandardMaterial({
      color: "#11141f",
      metalness: 0.7,
      roughness: 0.35,
    });
    this.mats.visor = new THREE.MeshStandardMaterial({
      color: "#05070d",
      metalness: 0.4,
      roughness: 0.15,
    });
    this.mats.accent = new THREE.MeshStandardMaterial({
      color: "#021018",
      emissive: new THREE.Color(this.accentHex),
      emissiveIntensity: 2.4,
      metalness: 0,
      roughness: 0.4,
    });
    this.mats.accentSoft = new THREE.MeshStandardMaterial({
      color: "#0a1418",
      emissive: new THREE.Color(this.accentHex),
      emissiveIntensity: 1.1,
      roughness: 0.6,
    });
    this._accentMats = [this.mats.accent, this.mats.accentSoft];
  }

  /** Recolour every glowing accent part (called per section). */
  setAccent(hex) {
    this.accentHex = hex;
    const c = new THREE.Color(hex);
    for (const m of this._accentMats) m.emissive.copy(c);
  }

  /* --------------------------------------------------------- geometry helpers */
  _rounded(w, h, d, r = 0.06, seg = 4) {
    return new RoundedBoxGeometry(w, h, d, seg, r);
  }

  _mesh(geo, mat, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  /** joint sphere (dark) */
  _joint(r, x, y, z) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 16), this.mats.dark);
    m.position.set(x, y, z);
    m.castShadow = true;
    return m;
  }

  /** glowing ring trim on a joint */
  _trim(r, x, y, z) {
    const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.025, 10, 28), this.mats.accentSoft);
    m.position.set(x, y, z);
    return m;
  }

  /* --------------------------------------------------------- build */
  _buildBody() {
    const hips = new THREE.Group();
    hips.position.y = 1.5;
    this.bob.add(hips);
    this.hips = hips;

    // pelvis
    hips.add(this._mesh(this._rounded(0.78, 0.42, 0.5, 0.16), this.mats.shellDim, 0, 0, 0));
    hips.add(this._trim(0.27, 0, 0.04, 0.26));

    // ---- torso ----
    const torso = new THREE.Group();
    torso.position.y = 0.34;
    hips.add(torso);
    this.torso = torso;

    const chest = this._mesh(this._rounded(0.92, 1.02, 0.6, 0.2), this.mats.shell, 0, 0.5, 0);
    torso.add(chest);
    // subtle belly panel
    torso.add(this._mesh(this._rounded(0.6, 0.6, 0.62, 0.18), this.mats.shellDim, 0, 0.18, 0.0));

    // glowing chest core
    const coreRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.16, 0.03, 12, 32),
      this.mats.accentSoft
    );
    coreRing.position.set(0, 0.66, 0.31);
    torso.add(coreRing);
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.12, 24, 18), this.mats.accent);
    core.position.set(0, 0.66, 0.33);
    torso.add(core);
    this.core = core;

    // collar trim
    torso.add(this._trim(0.34, 0, 0.98, 0));

    // ---- neck + head ----
    const neck = new THREE.Group();
    neck.position.set(0, 1.02, 0);
    torso.add(neck);
    neck.add(this._mesh(new THREE.CylinderGeometry(0.13, 0.16, 0.16, 16), this.mats.dark, 0, 0.08, 0));

    const head = new THREE.Group();
    head.position.set(0, 0.32, 0);
    neck.add(head);
    this.head = head;

    const skull = this._mesh(this._rounded(0.66, 0.6, 0.6, 0.18), this.mats.shell, 0, 0, 0);
    head.add(skull);
    // visor
    const visor = this._mesh(this._rounded(0.5, 0.34, 0.12, 0.08), this.mats.visor, 0, 0.02, 0.27);
    head.add(visor);
    // eyes
    const eyeGeo = new THREE.SphereGeometry(0.052, 18, 14);
    const eyeL = new THREE.Mesh(eyeGeo, this.mats.accent);
    eyeL.position.set(-0.12, 0.04, 0.34);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.12;
    head.add(eyeL, eyeR);
    this.eyes = [eyeL, eyeR];

    // ear pods
    const podGeo = new THREE.CylinderGeometry(0.1, 0.1, 0.1, 16);
    const podL = new THREE.Mesh(podGeo, this.mats.dark);
    podL.rotation.z = Math.PI / 2;
    podL.position.set(-0.36, 0.02, 0);
    const podR = podL.clone();
    podR.position.x = 0.36;
    head.add(podL, podR);

    // antenna
    const ant = new THREE.Group();
    ant.position.set(0, 0.34, -0.02);
    head.add(ant);
    const stalk = this._mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.3, 10), this.mats.dark, 0, 0.15, 0);
    ant.add(stalk);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 12), this.mats.accent);
    tip.position.y = 0.32;
    ant.add(tip);
    this.antenna = ant;
    this.antennaTip = tip;

    // ---- shoulders ----
    this.shoulders = {};
    this.arms = {};
    for (const side of ["L", "R"]) {
      const sgn = side === "L" ? -1 : 1;
      // shoulder joint + pivot
      const shoulder = new THREE.Group();
      shoulder.position.set(sgn * 0.56, 0.9, 0);
      torso.add(shoulder);
      shoulder.add(this._joint(0.17, 0, 0, 0));
      shoulder.add(this._trim(0.19, 0, 0, 0));

      // upper arm
      const upperLen = 0.46;
      const upper = this._mesh(this._rounded(0.2, upperLen, 0.2, 0.08), this.mats.shell, 0, -upperLen / 2, 0);
      shoulder.add(upper);

      // elbow pivot
      const elbow = new THREE.Group();
      elbow.position.set(0, -upperLen, 0);
      shoulder.add(elbow);
      elbow.add(this._joint(0.12, 0, 0, 0));

      // forearm + hand
      const foreLen = 0.42;
      const fore = this._mesh(this._rounded(0.17, foreLen, 0.17, 0.07), this.mats.shellDim, 0, -foreLen / 2, 0);
      elbow.add(fore);
      const hand = this._mesh(this._rounded(0.2, 0.16, 0.24, 0.08), this.mats.dark, 0, -foreLen - 0.04, 0.02);
      elbow.add(hand);

      this.shoulders[side] = shoulder;
      this.arms[side] = { shoulder, elbow, hand };
    }

    // ---- hips / legs ----
    this.legs = {};
    for (const side of ["L", "R"]) {
      const sgn = side === "L" ? -1 : 1;
      const hip = new THREE.Group();
      hip.position.set(sgn * 0.22, -0.05, 0);
      hips.add(hip);
      hip.add(this._joint(0.16, 0, 0, 0));

      const thighLen = 0.6;
      const thigh = this._mesh(this._rounded(0.22, thighLen, 0.22, 0.09), this.mats.shell, 0, -thighLen / 2, 0);
      hip.add(thigh);

      const knee = new THREE.Group();
      knee.position.set(0, -thighLen, 0);
      hip.add(knee);
      knee.add(this._joint(0.14, 0, 0, 0));
      knee.add(this._trim(0.16, 0, 0, 0));

      const shinLen = 0.6;
      const shin = this._mesh(this._rounded(0.19, shinLen, 0.19, 0.08), this.mats.shellDim, 0, -shinLen / 2, 0);
      knee.add(shin);

      const ankle = new THREE.Group();
      ankle.position.set(0, -shinLen, 0);
      knee.add(ankle);
      const foot = this._mesh(this._rounded(0.24, 0.12, 0.4, 0.06), this.mats.dark, 0, -0.04, 0.08);
      ankle.add(foot);

      this.legs[side] = { hip, knee, ankle, foot };
    }

    // ground contact helpers (feet world positions) — for shadow plausibility not required
  }

  /* --------------------------------------------------------- pose state */
  _initPoseState() {
    // each entry: current euler + target euler. Order: x,y,z (radians)
    const z = () => ({ x: 0, y: 0, z: 0 });
    this.cur = {
      shoulderL: z(), elbowL: z(), shoulderR: z(), elbowR: z(),
      hipL: z(), kneeL: z(), hipR: z(), kneeR: z(),
      head: z(), body: z(),
    };
  }

  /* --------------------------------------------------------- update */
  /**
   * @param {number} dt delta seconds
   * @param {object} o  { moving, moveAmount (0..1), gesture, look:{x,y} }
   */
  update(dt, o = {}) {
    const moving = !!o.moving;
    const moveAmt = o.moveAmount || 0;
    const gesture = o.gesture || "idle";
    this.t += dt;

    // advance walk phase only while moving
    const cadence = 7.5;
    if (moving) this.phase += dt * cadence * (0.6 + moveAmt);
    else this.phase += dt * 1.0; // drift slowly so idle pose can settle

    const p = this.phase;
    const amp = (moving ? 0.55 : 0) * (0.5 + moveAmt * 0.5);
    const kneeAmp = (moving ? 0.7 : 0);

    // ---------- legs (walk cycle) ----------
    const walkL = Math.sin(p) * amp;
    const walkR = Math.sin(p + Math.PI) * amp;
    // target knee bend: bends when swinging forward/back
    const kneeTargetL = Math.max(0, Math.sin(p + Math.PI * 0.5)) * kneeAmp + (moving ? 0.12 : 0);
    const kneeTargetR = Math.max(0, Math.sin(p + Math.PI * 1.5)) * kneeAmp + (moving ? 0.12 : 0);

    // ---------- arms ----------
    // default: arms counter-swing with legs while walking; else gesture pose
    const armSwing = amp * 0.9;
    let sL = { x: Math.sin(p + Math.PI) * armSwing, y: 0, z: 0.12 };
    let sR = { x: Math.sin(p) * armSwing, y: 0, z: -0.12 };
    let eL = { x: 0.25, y: 0, z: 0 };
    let eR = { x: 0.25, y: 0, z: 0 };

    if (!moving) {
      const g = this._gesture(gesture, p);
      sL = g.sL; sR = g.sR; eL = g.eL; eR = g.eR;
    }

    // ---------- head look ----------
    const lx = (o.look ? o.look.x : 0);
    const ly = (o.look ? o.look.y : 0);
    const headTarget = {
      x: -0.05 + ly * 0.3 + Math.sin(this.t * 0.7) * 0.03,
      y: lx * 0.4 + Math.sin(this.t * 0.5) * 0.05,
      z: 0,
    };

    // ---------- body lean / sway ----------
    const bodyTarget = {
      x: moving ? 0.06 + Math.sin(p * 2) * 0.0 : 0.0,
      y: 0,
      z: Math.sin(p) * 0.04 * (moving ? 1 : 0),
    };

    // ---------- smooth toward targets ----------
    const k = 1 - Math.exp(-9 * dt);
    const lerp = (a, b) => a + (b - a) * k;
    const apply = (obj, tgt) => { obj.x = lerp(obj.x, tgt.x); obj.y = lerp(obj.y, tgt.y); obj.z = lerp(obj.z, tgt.z); };

    apply(this.cur.hipL, { x: walkL, y: 0, z: 0 });
    apply(this.cur.hipR, { x: walkR, y: 0, z: 0 });
    apply(this.cur.kneeL, { x: kneeTargetL, y: 0, z: 0 });
    apply(this.cur.kneeR, { x: kneeTargetR, y: 0, z: 0 });
    apply(this.cur.shoulderL, sL);
    apply(this.cur.shoulderR, sR);
    apply(this.cur.elbowL, eL);
    apply(this.cur.elbowR, eR);
    apply(this.cur.head, headTarget);
    apply(this.cur.body, bodyTarget);

    // ---------- commit ----------
    const a = this.arms, lg = this.legs;
    a.L.shoulder.rotation.set(this.cur.shoulderL.x, this.cur.shoulderL.y, this.cur.shoulderL.z);
    a.R.shoulder.rotation.set(this.cur.shoulderR.x, this.cur.shoulderR.y, this.cur.shoulderR.z);
    a.L.elbow.rotation.set(this.cur.elbowL.x, this.cur.elbowL.y, this.cur.elbowL.z);
    a.R.elbow.rotation.set(this.cur.elbowR.x, this.cur.elbowR.y, this.cur.elbowR.z);
    lg.L.hip.rotation.set(this.cur.hipL.x, this.cur.hipL.y, this.cur.hipL.z);
    lg.R.hip.rotation.set(this.cur.hipR.x, this.cur.hipR.y, this.cur.hipR.z);
    lg.L.knee.rotation.set(this.cur.kneeL.x, this.cur.kneeL.y, this.cur.kneeL.z);
    lg.R.knee.rotation.set(this.cur.kneeR.x, this.cur.kneeR.y, this.cur.kneeR.z);
    this.head.rotation.set(this.cur.head.x, this.cur.head.y, this.cur.head.z);
    this.bob.rotation.set(this.cur.body.x, this.cur.body.y, this.cur.body.z);

    // ---------- vertical bob + breathing ----------
    const bob = moving ? Math.abs(Math.sin(p)) * 0.09 : Math.sin(this.t * 1.6) * 0.012;
    this.bob.position.y = bob;
    this.torso.scale.y = 1 + Math.sin(this.t * 1.6) * 0.012;

    // ---------- antenna wobble + tip pulse ----------
    this.antenna.rotation.x = Math.sin(this.t * 3) * 0.18;
    const pulse = 0.7 + Math.sin(this.t * 4) * 0.3;
    this.mats.accent.emissiveIntensity = 2.0 + pulse * 0.6;

    // ---------- eye blink ----------
    const blink = (Math.sin(this.t * 0.9) > 0.97 || (this.t % 4 < 0.12)) ? 0.1 : 1;
    for (const e of this.eyes) e.scale.y = blink;
  }

  /** Returns pose target for a given gesture (only used when idle). */
  _gesture(g, p) {
    const wave = Math.sin(this.t * 8) * 0.5;
    switch (g) {
      case "wave":
        return {
          sL: { x: 0.15, y: 0, z: 0.18 },
          eL: { x: 0.35, y: 0, z: 0 },
          sR: { x: -2.4, y: -0.2, z: -0.5 }, // raised, out to side
          eR: { x: 0.4 + wave, y: 0, z: 0 },
        };
      case "present":
        return {
          sL: { x: -1.25, y: 0, z: 0.5 },
          eL: { x: 0.7, y: 0, z: 0 },
          sR: { x: -1.25, y: 0, z: -0.5 },
          eR: { x: 0.7, y: 0, z: 0 },
        };
      case "proud": // hands on hips
        return {
          sL: { x: -0.5, y: 0, z: 0.75 },
          eL: { x: 1.6, y: 0, z: 0 },
          sR: { x: -0.5, y: 0, z: -0.75 },
          eR: { x: 1.6, y: 0, z: 0 },
        };
      case "point":
        return {
          sL: { x: 0.12, y: 0, z: 0.16 },
          eL: { x: 0.3, y: 0, z: 0 },
          sR: { x: -1.55, y: -0.25, z: -0.1 }, // point forward/up
          eR: { x: 0.1, y: 0, z: 0 },
        };
      case "celebrate":
        return {
          sL: { x: -2.6, y: 0.1, z: 0.5 },
          eL: { x: 0.3, y: 0, z: 0 },
          sR: { x: -2.6, y: -0.1, z: -0.5 },
          eR: { x: 0.3, y: 0, z: 0 },
        };
      case "walk":
      case "idle":
      default:
        return {
          sL: { x: 0.1, y: 0, z: 0.14 },
          eL: { x: 0.28, y: 0, z: 0 },
          sR: { x: 0.1, y: 0, z: -0.14 },
          eR: { x: 0.28, y: 0, z: 0 },
        };
    }
  }

  dispose() {
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
    });
  }
}
