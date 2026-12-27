// Cephe gölgelendiricisi: her pencere duvarın içine gömülüdür (derinlik, söve, perde, cam yansıması piksel başına hesaplanır).
import { fx, pbr, SUN } from './shade.js';
const S = `vec3(${SUN.x.toFixed(4)}, ${SUN.y.toFixed(4)}, ${SUN.z.toFixed(4)})`;
const vpars = 'attribute vec4 a1; attribute vec4 a2; varying vec4 vA; varying vec4 vB; varying vec3 vWN;', vert = 'vA = a1 * .01; vB = vec4(a2.x * .01, a2.y, a2.z, a2.w * .01); vWN = normal;';
const pars = `varying vec4 vA; varying vec4 vB; varying vec3 vWN; vec3 fcN = vec3(0.); float fcOn = 0., fcRough = 1.; vec3 fcGlow = vec3(0.);
float bandAA(float d, float w){ float a = max(fwidth(d), .0005); return 1. - smoothstep(w - a, w + a, abs(d)); }`;
// vA: x yerel (m), y kat içi yükseklik, yarı genişlik, pencere yüksekliği. vB: denizlik, tür, tohum, zeminden kat kotu
const map = `
vec3 wN = normalize(vWN), wT = normalize(cross(vec3(0., 1., 0.), wN)); vec3 vd = normalize(vWP - cameraPosition); float vn_ = max(-dot(vd, wN), .06); vec2 vdir = vec2(dot(vd, wT), vd.y) / vn_;
float sd_ = floor(vB.z + .5); float hg = vA.y + vB.w; vec2 fq = vec2(vA.x, vA.y - vB.x); float ty = vB.y;
float st = fbm(vec2(vMapUv.x * 1.1 + sd_, hg * .22)); diffuseColor.rgb *= .93 + .12 * st; diffuseColor.rgb *= mix(vec3(.80, .77, .71), vec3(1.), smoothstep(-.1, .35 + st * .7, hg));
if (ty > .5) {
  float hw = vA.z, wh = vA.w; float un = step(abs(fq.x), hw); diffuseColor.rgb *= 1. - un * step(fq.y, 0.) * .14 * smoothstep(.35, .8, vn(vec2(vMapUv.x * 26., 3.))) * exp(fq.y * 1.1);
  float o = max(abs(fq.x) - hw, max(fq.y - wh, -fq.y)); vec3 trim = ty > 3.5 && ty < 4.5 ? vec3(.055, .057, .062) : vec3(.74, .73, .70);
  if (o > 0. && o < .085 && ty < 2.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.72, .70, .65), .75);
  if (o <= 0.) {
    float D = ty > 2.5 && ty < 3.5 ? .28 : .17; vec2 q = vec2(fq.x, fq.y), dr = vdir + vec2(1e-4);
    float tx = ((dr.x > 0. ? hw : -hw) - q.x) / dr.x, tY = ((dr.y > 0. ? wh : 0.) - q.y) / dr.y, t = min(tx, tY); fcOn = 1.;
    vec3 sl = vec3(dot(${S}, wT), ${S}.y, max(dot(${S}, wN), .02));
    if (t < D) { fcN = tx < tY ? vec3(-sign(dr.x) * wT) : vec3(0., -sign(dr.y), 0.); diffuseColor.rgb *= .82; fcRough = .95; vec2 e = q + dr * t + sl.xy / sl.z * t; if (abs(e.x) > hw + .01 || e.y > wh + .01) selfSh = 0.; }
    else {
      vec2 w = q + dr * D, e = w + sl.xy / sl.z * D; float hs = smoothstep(-.02, .02, min(hw - abs(e.x), wh - e.y)); selfSh = hs; fcN = wN;
      float n = ty < 1.5 ? (hw > .95 ? 3. : 2.) : ty < 2.5 ? 2. : ty < 3.5 ? max(2., floor(hw / .8)) : ty < 4.5 ? max(2., floor(hw / .75)) : 1.;
      float cw = 2. * hw / n, cx = mod(w.x + hw, cw), dx = min(cx, cw - cx), dy = min(w.y, wh - w.y), fw = ty > 3.5 && ty < 4.5 ? .045 : ty > 4.5 ? .09 : .06, aa = max(fwidth(w.x), fwidth(w.y)) + .001;
      float fr = 1. - smoothstep(fw - aa, fw + aa, min(dx, dy)); float id = h21(vec2(sd_, floor((w.x + hw) / cw) * .0 + 3.7));
      if (ty > 4.5) { float g = ty > 5.5 ? smoothstep(.02, .0, abs(mod(w.y, .5) - .25) - .235) * .0 + 1. : 1.; float pl = ty > 5.5 ? bandAA(mod(w.y, .52) - .26, .012) : max(bandAA(mod(w.y + .1, wh * .5) - wh * .25, .012), bandAA(abs(w.x) - hw * .55, .012)); vec3 dc = ty > 5.5 ? vec3(.52, .51, .48) : mix(vec3(.10, .045, .022), vec3(.16, .085, .045), h21(vec2(sd_, 1.))); diffuseColor.rgb = dc * (1. - pl * .5) * (.85 + .15 * g); fcRough = .5; if (ty < 5.5 && abs(w.x - hw + .22) < .02 && abs(w.y - 1.05) < .16) diffuseColor.rgb = vec3(.6); }
      else {
        // camın ardı: perde ya da loş oda
        vec2 rp = w + dr * .22; float cur = step(.28, id); float side = mix(.32, .98, h21(vec2(sd_, 9.1)) * h21(vec2(sd_, 5.))); float inC = cur * smoothstep(-.02, .02, abs(rp.x) - hw * (1. - side)); if (ty > 2.5 && ty < 3.5) inC = 0.;
        float fold = .84 + .16 * sin(rp.x * 24. + sin(rp.x * 5.) * 2.) * smoothstep(.12, .03, aa); vec3 cc = mix(vec3(.62, .60, .55), vec3(.50, .43, .33), h21(vec2(sd_, 2.2))) * fold;
        vec2 rb = w + dr * 3.2; vec3 room = vec3(.030, .028, .026) + vec3(.07, .055, .035) * step(1.6, ty) * step(rb.y, .9) * .4; if (ty > 2.5 && ty < 3.5) { float sh = step(.5, fract(rb.y * 1.4)) * (.4 + .6 * h21(floor(vec2(rb.x * 3., rb.y * 1.4)))); room = vec3(.10, .085, .06) + sh * vec3(.26, .2, .13); fcGlow = vec3(.10, .075, .04) * (1. - fr); }
        vec3 gl = mix(room, cc * .55, inC); vec3 rf = reflect(vd, normalize(wN + .010 * vec3(sin(w.y * 3. + sd_), cos(w.x * 2.3 + sd_ * 3.), sin(w.x * 2.))));
        float up = rf.y; vec3 sky = mix(vec3(.52, .60, .68), vec3(.16, .28, .50), smoothstep(.02, .6, up)); sky = mix(vec3(.055, .07, .04), sky, smoothstep(-.02, .14, up - .12 * fbm(vec2(atan(rf.x, rf.z) * 9., 1.))));
        float F = .10 + .90 * pow(1. - clamp(vn_, 0., 1.), 4.); fcGlow += sky * F * (1. - fr) * 1.25; diffuseColor.rgb = mix(gl * (1. - F), trim, fr); fcRough = mix(.55, .42, fr); if (fr < .5) selfSh *= .6;
        // yarı inik panjur
        float rl = h21(vec2(sd_, 31.7)); if ((ty < 2.5 || ty > 3.5) && rl > .66) { float cut = wh * (rl > .93 ? .04 : mix(.45, .86, h21(vec2(sd_, 12.3)))); float sh = smoothstep(cut - aa, cut + aa, w.y); float slt = fract(w.y / .055); vec3 pc = (h21(vec2(sd_ * .01, 4.)) > .3 ? vec3(.60, .59, .55) : vec3(.20, .17, .14)) * mix(.62, 1.05, smoothstep(.0, .35, slt)); pc = mix(pc, vec3(.45), step(cut, w.y) * step(w.y, cut + .035)); diffuseColor.rgb = mix(diffuseColor.rgb, pc, sh); fcGlow *= 1. - sh; fcRough = mix(fcRough, .6, sh); if (sh > .5) selfSh = hs; }
      }
    }
  }
}`;
const normal = 'if (fcOn > .5) normal = normalize((viewMatrix * vec4(fcN, 0.)).xyz);', rough = 'if (fcOn > .5) roughnessFactor = fcRough;';
export const facade = (T, name, size, p) => pbr(T, name, size, { vertexColors: true, ...p }, { vpars, vert, pars, map: name === 'plaster' ? 'diffuseColor.rgb = mix(vec3(.33, .327, .318), diffuseColor.rgb / diffuse, .22) * diffuse;' : '', color: map, normal, rough, emit: 'totalEmissiveRadiance += fcGlow;', selfSh: true, lm: 'clamp((vA.y + vB.w) / 5., .0, 1.)', key: 'fc' + name });
