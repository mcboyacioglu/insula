// Ortak ışık ve malzeme kuralları: pişmiş uzak gölge + ortam örtmesi, hava perspektifi, sıkıştırılmış normal/pürüz dokusu.
import * as THREE from 'three';
export const SUN = new THREE.Vector3(-.7467, .4741, .4667).normalize();      // tools/prep3d.py ile aynı yön
export const shared = { uLM: { value: null }, uHalf: { value: 1160 }, time: { value: 0 }, uEye: { value: new THREE.Vector3() } };
const C = THREE.ShaderChunk, sun = `vec3(${SUN.x.toFixed(4)}, ${SUN.y.toFixed(4)}, ${SUN.z.toFixed(4)})`;
C.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vWP;\n#endif'; C.fog_vertex = '#ifdef USE_FOG\n vWP = cameraPosition + transpose(mat3(viewMatrix)) * mvPosition.xyz;\n#endif';
C.fog_pars_fragment = '#ifdef USE_FOG\n uniform vec3 fogColor; varying vec3 vWP; uniform float fogDensity;\n#endif';
C.fog_fragment = `#ifdef USE_FOG
 vec3 fgd = vWP - cameraPosition; float fgl = length(fgd); fgd /= max(fgl, .001);
 float fgf = 1. - exp(-pow(fgl * fogDensity, 1.35)); float fgs = pow(max(dot(fgd, ${sun}), 0.), 5.);
 gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(fogColor, vec3(1.45, 1.10, .74), fgs * .6), fgf);
#endif`;
// yönlü ışık: gölge haritasının dışında pişmiş gölgeye geç, malzemenin kendi gölgesini uygula
C.lights_fragment_begin = 'float bakeAO = 1.;\n#ifdef LM\n vec4 lmT = texture2D(uLM, vWP.xz / (2. * uHalf) + .5); float lmH = LM; bakeAO = mix(.42 + .58 * lmT.g, 1., lmH); float lmS = mix(lmT.r, 1., lmH); float lmD = smoothstep(52., 68., length(vWP.xz - uEye.xz));\n#endif\n' + C.lights_fragment_begin.replace(/(directLight\.color \*= \( directLight\.visible && receiveShadow \) \? getShadow\( directional[^;]+;)/, (m) => m + '\n#ifdef LM\n directLight.color *= mix(1., lmS, lmD);\n#endif\n#ifdef SELFSH\n directLight.color *= selfSh;\n#endif');
C.aomap_fragment += '\n#ifdef LM\n reflectedLight.indirectDiffuse *= bakeAO; reflectedLight.indirectSpecular *= bakeAO;\n#endif\n';
const NZ = C.normal_fragment_maps.replace('texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;\n\n\t#if', 'texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0; mapN.z = sqrt(saturate(1. - dot(mapN.xy, mapN.xy)));\n\n\t#if');
export const NOISE = `float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ return vn(p) * .55 + vn(p * 2.13 + 7.1) * .28 + vn(p * 4.7 + 3.3) * .17; }`;
// o: { packed, lm: '0.' ya da yüksekliğe bağlı ifade, vpars, vert, pars, map, normal, light, key }
export function fx(mat, o = {}) {
  mat.defines = { ...(mat.defines || {}), STANDARD: '' }; if (o.lm) mat.defines.LM = '(' + o.lm + ')'; if (o.selfSh) mat.defines.SELFSH = '';
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, shared, o.uniforms || {});
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float time; uniform vec3 uEye;\n' + (o.vpars || '')); if (o.vnormal) s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + o.vnormal); if (o.vert) s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + o.vert); if (o.vcolor) s.vertexShader = s.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\n' + o.vcolor);
    let f = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uLM; uniform float uHalf, time; uniform vec3 uEye; float selfSh = 1.;\n' + NOISE + (o.pars || ''));
    if (o.mapReplace) f = f.replace('#include <map_fragment>', o.mapReplace); if (o.map) f = f.replace('#include <map_fragment>', '#include <map_fragment>\n' + o.map); if (o.color) f = f.replace('#include <color_fragment>', '#include <color_fragment>\n' + o.color);
    if (o.packed) f = f.replace('#include <normal_fragment_maps>', NZ).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * mix(1., texture2D(normalMap, vNormalMapUv).b, .85);');
    if (o.rough) f = f.replace('#include <metalnessmap_fragment>', o.rough + '\n#include <metalnessmap_fragment>'); if (o.flat) f = f.replace('#include <normal_fragment_begin>', C.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
    if (o.normal) f = f.replace('#include <clearcoat_normal_fragment_begin>', o.normal + '\n#include <clearcoat_normal_fragment_begin>'); if (o.light) f = f.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + o.light); if (o.emit) f = f.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + o.emit);
    s.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => (o.key || '') + JSON.stringify([o.lm, o.map, o.color, o.vert, o.packed, o.flat, o.rough, o.normal, o.light, o.vcolor, !!o.mapReplace]); return mat;
}
// fotoğraf dokulu malzeme; size: dokunun metre cinsinden kenarı
export function pbr(T, name, size, p = {}, o = {}) {
  const c = t => { const q = t.clone(); q.repeat.setScalar(1 / size); q.rotation = p.rot || 0; q.needsUpdate = true; return q; };
  const { rot, ...q } = p; p = q;
  return fx(new THREE.MeshStandardMaterial({ map: c(T[name + '_d']), normalMap: c(T[name + '_n']), roughness: 1, metalness: 0, ...p }), { packed: true, lm: '0.', key: name, ...o });
}
// yaprak: arkadan gelen güneş geçsin
export const leafLight = `{ float bk = max(dot(-geometryViewDir, directionalLights[0].direction), 0.); reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.1, 1.05, .5) * directionalLights[0].color * (.03 + .24 * bk * bk * bk) * vColor.g; }`;
// yaprak rengi: doygunluğu kır, tona göre zeytine kaydır
export const leafTone = 'diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(.3, .6, .1))), diffuseColor.rgb, .74) * vec3(.80, .91, .80);';
