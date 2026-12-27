// Hava: hacimsel bulutlar (yalnız yüksek kalite) ve GPU'da hareket eden polen, toz, yaprak parçacıkları.
import * as THREE from 'three';
import { SUN, shared, NOISE } from './shade.js';
export class Air {
  constructor(scene, lite, sky) {
    const N = lite ? 260 : 1100, g = new THREE.BufferGeometry(), a = new Float32Array(N * 4); for (let i = 0; i < a.length; i++) a[i] = Math.random(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); g.setAttribute('s', new THREE.BufferAttribute(a, 4)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
    // konum tamamen köşe gölgelendiricide: kamerayı saran kutuda rüzgârla sürüklenir, kenardan çıkan öbür kenardan girer
    this.dust = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...shared, scale: { value: 600 } }, vertexShader: `attribute vec4 s; uniform float time, scale; uniform vec3 uEye; varying vec4 vC; varying float vR;
      void main(){ float leaf = step(.90, s.w); vec3 B = vec3(44., 9., 44.); vec3 v = vec3(.55, leaf > .5 ? -.55 : -.03, -.35) * (.5 + s.w); vec3 p = s.xyz * B + v * time; p += vec3(sin(time * .7 + s.x * 40.), sin(time * .9 + s.y * 50.) * .5, cos(time * .6 + s.z * 40.)) * (leaf > .5 ? .7 : .3);
        p = mod(p - uEye + B * .5, B) - B * .5 + uEye; p.y += 3.2; vec4 m = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * m; float d = -m.z; vec3 e = normalize(p - cameraPosition); float bk = pow(max(dot(e, vec3(${SUN.toArray().map(q => q.toFixed(4))})), 0.), 6.);
        gl_PointSize = scale * (leaf > .5 ? .055 : .012 + .012 * s.y) / max(d, .5); float f = smoothstep(.8, 2.5, d) * smoothstep(22., 14., d); vC = leaf > .5 ? vec4(mix(vec3(.25, .30, .06), vec3(.50, .32, .08), s.x), f) : vec4(vec3(1.1, 1., .75) * (.7 + 2.6 * bk), f * (.22 + .6 * bk)); vR = leaf > .5 ? time * (2. + s.x * 3.) + s.y * 9. : -1.; }`,
      fragmentShader: 'varying vec4 vC; varying float vR; void main(){ vec2 q = gl_PointCoord * 2. - 1.; float a; if (vR >= 0.) { float c = cos(vR), s = sin(vR); q = mat2(c, -s, s, c) * q; q.y /= max(.25, abs(sin(vR * .7))); a = step(length(q * vec2(1., 2.1)), .95); } else a = smoothstep(1., .1, length(q)); if (a * vC.a < .01) discard; gl_FragColor = vec4(vC.rgb, a * vC.a); }' })); this.dust.renderOrder = 5; scene.add(this.dust);
    if (!lite) this.clouds(sky);
  }
  clouds(sky) {                   // 32³ gürültü hacmi; gökyüzü küresinin gölgelendiricisinde 1,1–1,9 km katmanı adımlanır
    const S = 32, d = new Uint8Array(S ** 3), h = (x, y, z, p) => { const s = Math.sin(((x % p + p) % p) * 127.1 + ((y % p + p) % p) * 311.7 + ((z % p + p) % p) * 74.7) * 43758.5453; return s - Math.floor(s); }, sm = t => t * t * (3 - 2 * t);
    const n = (x, y, z, p) => { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = sm(x - i), v = sm(y - j), w = sm(z - k); let r = 0; for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) for (let c = 0; c < 2; c++) r += h(i + a, j + b, k + c, p) * (a ? u : 1 - u) * (b ? v : 1 - v) * (c ? w : 1 - w); return r; };
    for (let z = 0, q = 0; z < S; z++) for (let y = 0; y < S; y++) for (let x = 0; x < S; x++, q++) d[q] = 255 * (n(x / 8, y / 8, z / 8, 4) * .53 + n(x / 4, y / 4, z / 4, 8) * .3 + n(x / 2, y / 2, z / 2, 16) * .17);
    const t = new THREE.Data3DTexture(d, S, S, S); t.format = THREE.RedFormat; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true;
    const m = sky.material; m.uniforms.cT = { value: t }; m.uniforms.time = shared.time;
    m.fragmentShader = `precision highp sampler3D; uniform sampler3D cT; uniform float time; float cd(vec3 p){ vec3 q = p * .00016 + vec3(time * .0012, 0., time * .0007); float b = texture(cT, q).r * .68 + texture(cT, q * 3.7 + .3).r * .32; float h = (p.y - 1100.) / 800.; float c = texture(cT, vec3(q.xz * .31, .37)).r; return smoothstep(.0, .22, b - .50 - .22 * (1. - c) + .06 * (1. - h)) * smoothstep(0., .12, h) * smoothstep(1., .45, h); }\n` + m.fragmentShader.replace('gl_FragColor =', `
      if (d.y > .045) { float t0 = 1100. / d.y, dt = 800. / d.y / 24.; float T = 1.; vec3 L = vec3(0.); float j = .5 + .7 * (fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(.06711, .00584)))) - .5); vec3 S = vec3(${SUN.toArray().map(q => q.toFixed(4))});
        for (int i = 0; i < 24; i++) { vec3 p = d * (t0 + (float(i) + j) * dt); float r = cd(p); if (r > .01) { float o = cd(p + S * 90.) + cd(p + S * 230.) * 1.4; float lit = exp(-o * 1.15); vec3 c1 = vec3(.50, .58, .70) * (.75 + .4 * (p.y - 1100.) / 800.) + vec3(1.32, 1.08, .82) * lit * (.75 + 1.4 * pow(s, 10.)); float a = 1. - exp(-r * dt * .0042); L += T * a * c1; T *= 1. - a; if (T < .03) break; } }
        float fd = smoothstep(.045, .16, d.y); c = mix(c, c * T + L * .74, fd); }
      gl_FragColor =`); m.needsUpdate = true;
  }
}
