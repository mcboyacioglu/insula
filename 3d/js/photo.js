// Gerçek fotoğraf modu: ~12 m arayla çekilmiş sokak fotoğrafları basit bir yol modeline (zemin, iki yan duvar, uzak perde) yansıtılır;
// kamera ilerledikçe her piksel o an en uygun fotoğraftan okunur, komşu fotoğraflar arasında yumuşak geçilir.
import * as THREE from 'three';
const lerp = (a, b, t) => a + (b - a) * t, ease = t => t * t * (3 - 2 * t);
export class PhotoRide {
  static async load() { const r = await fetch('photos/photos.json'); if (!r.ok) throw new Error('fotoğraf listesi ' + r.status); return new PhotoRide(await r.json()); }
  constructor(d) {
    this.d = d; this.n = d.p.length; this.len = d.p.at(-1)[2]; this.img = new Map(); this.strips = new Map(); this.s = 0; this.i = 0;
    const none = new THREE.DataTexture(new Uint8Array([120, 130, 140, 255]), 1, 1); none.needsUpdate = true; this.none = none;
    const S = this.scene = new THREE.Scene(), U = this.u = { a: { value: none }, b: { value: none }, c: { value: none }, inv: { value: new THREE.Matrix3() }, st: { value: new THREE.Vector4() }, yw: { value: new THREE.Vector3() }, eye: { value: new THREE.Vector2() }, cam: { value: new THREE.Vector4(d.f, d.w / d.h, d.cx, d.cy) }, ok: { value: new THREE.Vector3() } };
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: U, vertexShader: 'varying vec2 vN; void main(){ vN = position.xy; gl_Position = vec4(position.xy, 1., 1.); }', fragmentShader: `uniform sampler2D a, b, c; uniform mat3 inv; uniform vec4 st, cam; uniform vec3 yw, ok; uniform vec2 eye; varying vec2 vN;
      // P: güncel fotoğraf çerçevesinde nokta (x sağ, y yukarı, z ileri); zemin y = -1,25
      vec3 rot(vec3 p, float t){ float s = sin(t), k = cos(t); return vec3(p.x * k - p.z * s, p.y, p.x * s + p.z * k); }
      vec4 look(sampler2D t, vec3 p){ if (p.z < .3) return vec4(0.); vec2 u = vec2(cam.z + p.x / p.z * cam.x, cam.w - p.y / p.z * cam.x * cam.y); vec2 e = smoothstep(vec2(0.), vec2(.07), u) * smoothstep(vec2(1., .905), vec2(.93, .80), u); u = clamp(u, vec2(.002), vec2(.998, .915)); return vec4(texture2D(t, vec2(u.x, 1. - u.y)).rgb, max(e.x * e.y, 0.)); }
      void main(){ vec3 d = normalize(inv * vec3(vN, 1.)); vec3 o = vec3(eye.x, eye.y - 1.25, 0.); float t = 90. / max(abs(d.z), .02); if (d.y < -.001) t = min(t, eye.y / -d.y); if (d.x < -.001) t = min(t, 11. / -d.x); if (d.x > .001) t = min(t, 7.5 / d.x);
        vec3 P = o + d * t; vec3 g = rot(P, -st.w); g.z += st.x; vec3 q = rot(g - vec3(0., 0., st.y), yw.y); vec3 r = rot(g, -yw.x) + vec3(0., 0., st.z);
        vec4 A = look(a, r), B = look(b, g), C = look(c, q); float f = smoothstep(.30, .80, st.x / st.y); float wC = C.a * f * ok.z, wB = B.a * (1. - wC) * ok.y, wA = A.a * max(0., 1. - wC - wB) * ok.x; vec4 F = vec4(B.rgb, 1.) * .002 * ok.y + vec4(C.rgb, 1.) * .001 * ok.z + vec4(.10, .10, .11, .00001); vec3 k = (A.rgb * wA + B.rgb * wB + C.rgb * wC + F.rgb) / (wA + wB + wC + F.a);
        float gl = step(eye.y / max(-d.y, 1e-4), t + .01) * step(d.y, -.001), lu = dot(k, vec3(.3, .59, .11)); k = mix(k, vec3(lu) * vec3(.98, 1., 1.03), gl * smoothstep(1.05, 1.5, k.b / max(k.g, .001)) * .85); vec3 q2 = sqrt(max(k - .006, 0.)); q2 = mix(q2, q2 * q2 * (3. - 2. * q2), .55); k = q2 * q2 * mix(vec3(1.08, 1.01, .88), vec3(1.), smoothstep(.02, .5, dot(k, vec3(.33)))); gl_FragColor = vec4(k, 1.); }` })); q.frustumCulled = false; q.renderOrder = -10; S.add(q);
    // sürücü ışığı ve gölgesi: güneş çekim yönünün sol arkasında
    S.add(new THREE.HemisphereLight(0xcfe0f5, 0x55534e, .9)); const L = this.light = new THREE.DirectionalLight(0xffe6c2, 2.3); L.castShadow = true; L.shadow.mapSize.setScalar(1024); Object.assign(L.shadow.camera, { left: -2.5, right: 2.5, top: 2.5, bottom: -2.5, near: 1, far: 30 }); L.shadow.normalBias = .02; S.add(L, L.target);
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: .55 })); this.floor.receiveShadow = true; S.add(this.floor);
  }
  strip(j) {                      // fotoğraflar altışarlı dikey şerit halinde iner
    let p = this.strips.get(j); if (!p) { this.strips.set(j, p = new Promise((ok, no) => { const m = new Image(); m.onload = () => ok(m); m.onerror = () => { this.strips.delete(j); no(new Error('şerit ' + j)); }; m.src = `photos/s${String(j).padStart(2, '0')}.webp`; })); for (const k of this.strips.keys()) if (Math.abs(k - j) > 2) this.strips.delete(k); }
    return p;
  }
  tex(i) { const e = this.img.get(i); return e?.t || null; }
  need(i, ahead) {                // yakın fotoğrafları indir, geride kalanları bırak
    for (let k = Math.max(0, i - 1); k <= Math.min(this.n - 1, i + ahead); k++) if (!this.img.has(k)) { const e = { t: null }; this.img.set(k, e); e.p = this.strip(Math.floor(k / this.d.n)).then(b => { if (this.img.get(k) !== e) return; const c = document.createElement('canvas'); c.width = this.d.w; c.height = this.d.h; c.getContext('2d').drawImage(b, 0, -(k % this.d.n) * this.d.h); const t = new THREE.Texture(c); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.needsUpdate = true; e.t = t; }).catch(() => { this.img.delete(k); }); }
    for (const [k, e] of this.img) if (k < i - 3 || k > i + ahead + 3) { e.t?.dispose(); this.img.delete(k); }
    return Promise.all([i, i + 1].map(k => this.img.get(k)?.p));
  }
  // s: güzergâhta gidilen yol (m). Kameranın fotoğraf ilerlemesi bununla aynıdır; sürücü kameranın önünde durur.
  place(s, camera, rider, fp, h, lean) {
    const P = this.d.p; s = this.s = Math.max(0, Math.min(this.len - .5, s)); let i = this.i; if (P[i][2] > s) i = 0; while (i < this.n - 2 && P[i + 1][2] <= s) i++; this.i = i; this.need(i, 7);
    const D = P[i + 1][2] - P[i][2], x = s - P[i][2], f = x / D, rad = Math.PI / 180, y1 = this.d.yaw[i] * rad, y0 = (this.d.yaw[i - 1] || 0) * rad, U = this.u, a = this.tex(i - 1), b = this.tex(i), c = this.tex(i + 1); this.ready = !!b;
    U.a.value = a || b || this.none; U.b.value = b || c || this.none; U.c.value = c || b || this.none; U.ok.value.set(a ? 1 : 0, b ? 1 : 0, c ? 1 : 0); U.st.value.set(x, D, i ? P[i][2] - P[i - 1][2] : 12, y1 * ease(f)); U.yw.value.set(y0, y1, 0); const hy = fp ? 1.5 : 1.85; U.eye.value.set(0, hy);
    camera.position.set(0, hy, 0); camera.up.set(0, 1, 0); camera.rotation.set(fp ? -.02 : -.05, 0, fp ? -lean * .4 : 0); camera.updateMatrixWorld(); camera.updateProjectionMatrix(); const e = camera.projectionMatrix.elements, m = new THREE.Matrix4().makeRotationFromEuler(camera.rotation).elements, sx = 1 / e[0], sy = 1 / e[5], ox = e[8] * sx, oy = e[9] * sy, V = (a) => a;
    // (ndc.x, ndc.y, 1) → fotoğraf çerçevesi yönü (x sağ, y yukarı, z ileri)
    const col = (vx, vy, vz) => V([m[0] * vx + m[4] * vy + m[8] * vz, m[1] * vx + m[5] * vy + m[9] * vz, -(m[2] * vx + m[6] * vy + m[10] * vz)]), A = col(sx, 0, 0), B = col(0, sy, 0), C = col(ox, oy, -1); U.inv.value.set(A[0], B[0], C[0], A[1], B[1], C[1], A[2], B[2], C[2]);
    const z = fp ? -.12 : -5.1, g = rider.group; g.position.set(fp ? 0 : .15, 0, z); g.rotation.set(0, 0, -lean, 'YXZ'); this.floor.position.set(0, .005, z); this.light.position.set(-5, 6, z + 7); this.light.target.position.set(0, .5, z); this.light.target.updateMatrixWorld();
    const p = P[i], q = P[i + 1]; return { x: lerp(p[0], q[0], f), z: lerp(p[1], q[1], f), h: Math.atan2(q[0] - p[0], -(q[1] - p[1])), i };
  }
}
