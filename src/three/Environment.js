import * as THREE from "three";

/**
 * Builds the static-ish stage the robot walks through:
 *  - a shader-based grid floor with radial fade
 *  - drifting glowing particle field
 *  - a few floating accent shapes for depth
 */
export default class Environment {
  constructor(scene) {
    this.scene = scene;
    this.accent = new THREE.Color("#47e0ff");
    this._buildGround();
    this._buildParticles();
    this._buildFloaters();
  }

  _buildGround() {
    const geo = new THREE.PlaneGeometry(80, 80, 1, 1);
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uAccent: { value: this.accent.clone() },
        uTime: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec3 vWorld;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorld = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec3 vWorld;
        uniform vec3 uAccent;
        uniform float uTime;

        float gridMask(vec2 p, float scale) {
          vec2 g = abs(fract(p * scale - 0.5) - 0.5) / fwidth(p * scale);
          float l = min(g.x, g.y);
          return 1.0 - min(l, 1.0);
        }

        void main() {
          vec2 p = vWorld.xz;
          float d = length(p);

          float fine = gridMask(p, 1.0) * 0.35;
          float coarse = gridMask(p, 0.2) * 0.9;
          float grid = max(fine, coarse);

          float radial = smoothstep(22.0, 1.5, d);
          float fade = smoothstep(30.0, 6.0, d);

          vec3 base = vec3(0.015, 0.02, 0.045);
          vec3 glow = uAccent * (0.25 + 0.75 * coarse);
          vec3 col = base + glow * grid * radial;

          // soft accent bloom toward the horizon line
          col += uAccent * 0.04 * smoothstep(18.0, 4.0, d);

          float alpha = fade;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    this.ground = new THREE.Mesh(geo, mat);
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.position.y = 0;
    this.scene.add(this.ground);
    this.groundMat = mat;
  }

  _spriteTexture() {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const ctx = c.getContext("2d");
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.25, "rgba(255,255,255,0.7)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    return tex;
  }

  _buildParticles() {
    const N = 260;
    const pos = new Float32Array(N * 3);
    const spd = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      pos[i * 3 + 0] = (Math.random() - 0.5) * 26;
      pos[i * 3 + 1] = Math.random() * 9 + 0.4;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 16 + 2;
      spd[i] = 0.2 + Math.random() * 0.8;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.particleSpeed = spd;

    const mat = new THREE.PointsMaterial({
      size: 0.09,
      map: this._spriteTexture(),
      color: new THREE.Color("#9fd8ff"),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.9,
    });
    this.particles = new THREE.Points(geo, mat);
    this.particles.frustumCulled = false;
    this.scene.add(this.particles);
    this.particleMat = mat;
  }

  _buildFloaters() {
    this.floaters = new THREE.Group();
    const shapes = [
      new THREE.IcosahedronGeometry(0.32, 0),
      new THREE.OctahedronGeometry(0.34, 0),
      new THREE.TorusGeometry(0.28, 0.08, 10, 20),
    ];
    const mat = new THREE.MeshStandardMaterial({
      color: "#0a1430",
      metalness: 0.6,
      roughness: 0.25,
      emissive: this.accent.clone(),
      emissiveIntensity: 0.35,
    });
    this.floaterMat = mat;
    for (let i = 0; i < 9; i++) {
      const m = new THREE.Mesh(shapes[i % shapes.length], mat);
      const side = i % 2 === 0 ? 1 : -1;
      m.position.set(
        side * (3.5 + Math.random() * 3.5),
        1.0 + Math.random() * 3.5,
        (Math.random() - 0.5) * 8
      );
      m.userData = {
        spin: new THREE.Vector3(Math.random() * 0.4, Math.random() * 0.4, Math.random() * 0.4),
        bobSpeed: 0.4 + Math.random() * 0.6,
        bobAmp: 0.2 + Math.random() * 0.4,
        baseY: m.position.y,
        phase: Math.random() * Math.PI * 2,
      };
      this.floaters.add(m);
    }
    this.scene.add(this.floaters);
  }

  setAccent(hex) {
    const c = new THREE.Color(hex);
    this.accent.copy(c);
    this.groundMat.uniforms.uAccent.value.copy(c);
    this.particleMat.color.copy(c).lerp(new THREE.Color("#ffffff"), 0.4);
    this.floaterMat.emissive.copy(c);
  }

  update(t, dt) {
    this.groundMat.uniforms.uTime.value = t;

    // particle drift
    const arr = this.particles.geometry.attributes.position.array;
    const spd = this.particleSpeed;
    for (let i = 0; i < spd.length; i++) {
      arr[i * 3 + 1] += spd[i] * dt * 0.3;
      if (arr[i * 3 + 1] > 9.5) arr[i * 3 + 1] = 0.4;
    }
    this.particles.geometry.attributes.position.needsUpdate = true;

    // floaters spin + bob
    this.floaters.children.forEach((m) => {
      const u = m.userData;
      m.rotation.x += u.spin.x * dt;
      m.rotation.y += u.spin.y * dt;
      m.rotation.z += u.spin.z * dt;
      m.position.y = u.baseY + Math.sin(t * u.bobSpeed + u.phase) * u.bobAmp;
    });
  }
}
