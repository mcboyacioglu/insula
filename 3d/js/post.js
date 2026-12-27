// Son işlem: HDR sahne → (yüksek kalitede) hareket bulanıklığı + ışıma → ton eşleme ve renk düzeni.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
const V = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 1., 1.); }';
const GRADE = `uniform sampler2D tDiffuse; uniform vec2 px; uniform float expo, sharp, t, raw; varying vec2 vUv;
vec3 aces(vec3 c){ const mat3 A = mat3(.59719, .076, .0284, .35458, .90834, .13383, .04823, .01566, .83777), B = mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602); c = A * c; c = (c * (c + .0245786) - .000090537) / (c * (.983729 * c + .4329510) + .238081); return clamp(B * c, 0., 1.); }
void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb; if (sharp > 0.) { vec3 b = min(texture2D(tDiffuse, vUv + vec2(px.x, 0.)).rgb, vec3(4.)) + min(texture2D(tDiffuse, vUv - vec2(px.x, 0.)).rgb, vec3(4.)) + min(texture2D(tDiffuse, vUv + vec2(0., px.y)).rgb, vec3(4.)) + min(texture2D(tDiffuse, vUv - vec2(0., px.y)).rgb, vec3(4.)); c = max(c + (min(c, vec3(4.)) - b * .25) * sharp, 0.); }
  vec2 q = vUv - .5; if (raw > .5) { c = mix(c, .8 + .2 * (1. - exp(-(c - .8) / .2)), step(.8, c)); } else { c *= 1. - dot(q, q) * .42; c = aces(c * expo / .6); vec3 r = sqrt(c); r = mix(r, r * r * (3. - 2. * r), .42); c = r * r; float l = dot(c, vec3(.2126, .7152, .0722)); c = mix(vec3(l), c, 1.16); c = mix(c * vec3(.965, .99, 1.045), c * vec3(1.03, 1.005, .955), smoothstep(.1, .75, l)); }
  c = mix(12.92 * c, 1.055 * pow(max(c, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, c)); c += (fract(sin(dot(gl_FragCoord.xy + t, vec2(12.9898, 78.233))) * 43758.5453) - .5) * .012; gl_FragColor = vec4(c, 1.); }`;
// kamera hareketinden bulanıklık: derinlikten önceki karedeki yeri bulunur, bisikletçi ekranın ortasında net kalır
const BLUR = `uniform sampler2D tDiffuse, tDepth; uniform mat4 inv, prev; uniform float amt; uniform vec2 foc; varying vec2 vUv;
void main(){ float d = texture2D(tDepth, vUv).r; vec4 p = inv * vec4(vec3(vUv, d) * 2. - 1., 1.); p /= p.w; vec4 q = prev * p; vec2 v = (vUv - (q.xy / q.w * .5 + .5)) * amt; float l = length(v); v *= min(1., .022 / max(l, 1e-5)); vec2 e = (vUv - foc) * vec2(1.6, .9); v *= smoothstep(.10, .34, length(e)); vec3 c = vec3(0.); float n = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584)))); for (int i = 0; i < 7; i++) c += min(texture2D(tDiffuse, vUv - v * ((float(i) + n) / 7. - .5)).rgb, vec3(12.)); gl_FragColor = vec4(c / 7., 1.); }`;
export class Post {
  constructor(renderer, scene, camera, high) {
    this.r = renderer; this.cam = camera; this.high = high; renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: high ? 4 : 2 }); if (high) rt.depthTexture = new THREE.DepthTexture(4, 4); const C = this.c = new EffectComposer(renderer, rt); C.addPass(this.main = new RenderPass(scene, camera));
    if (high) { this.blur = new ShaderPass(new THREE.ShaderMaterial({ uniforms: { tDiffuse: { value: null }, tDepth: { value: null }, inv: { value: new THREE.Matrix4() }, prev: { value: new THREE.Matrix4() }, amt: { value: 0 }, foc: { value: new THREE.Vector2(.5, .4) } }, vertexShader: V, fragmentShader: BLUR })); C.addPass(this.blur); C.addPass(this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .13, .55, 2.2)); }
    this.grade = new ShaderPass(new THREE.ShaderMaterial({ uniforms: { tDiffuse: { value: null }, px: { value: new THREE.Vector2() }, expo: { value: .92 }, sharp: { value: high ? .22 : .12 }, t: { value: 0 }, raw: { value: 0 } }, vertexShader: V, fragmentShader: GRADE })); C.addPass(this.grade); this.vp = new THREE.Matrix4(); this.on = true;
  }
  scene(s, raw = 0) { this.main.scene = s; this.grade.uniforms.raw.value = raw; this.first = undefined; }
  size(w, h, ratio) { this.c.setPixelRatio(ratio); this.c.setSize(w, h); this.grade.uniforms.px.value.set(1 / (w * ratio), 1 / (h * ratio)); }
  render(dt = .016) {
    if (this.blur) { const m = new THREE.Matrix4().multiplyMatrices(this.cam.projectionMatrix, this.cam.matrixWorldInverse), u = this.blur.uniforms; u.prev.value.copy(this.vp); u.inv.value.copy(m).invert(); u.tDepth.value = this.c.readBuffer.depthTexture; u.amt.value = this.first === false && this.on ? .42 * Math.min(1.5, .0167 / Math.max(dt, .004)) : 0; this.first = false; this.vp.copy(m); }
    this.grade.uniforms.t.value = Math.random() * 50; this.c.render(dt);
  }
}
