// Bisiklet ve sürücü. -Z ileri. Pedal çeviren bacaklar iki kemikli ters kinematikle bulunur.
import * as THREE from 'three';
const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
export class Rider {
  constructor() {
    const G = this.group = new THREE.Group(), M = (c, r = .5, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
    const fr = M(0x1b2036, .3, .4), blk = M(0x17181b, .6), al = M(0xb9bec4, .3, .85), jer = M(0xb4e832, .75), bib = M(0x15171c, .8), skin = M(0xc98f6b, .7), wht = M(0xf3f3f3, .5), pink = M(0xff2e88, .45);
    const add = (g, m, p = G) => { const q = new THREE.Mesh(g, m); q.castShadow = true; p.add(q); return q; };
    const limb = (r0, r1, m, p = G) => { const q = add(new THREE.CylinderGeometry(r1, r0, 1, 10), m, p); q.userData.set = (a, b) => { const d = b.clone().sub(a); q.position.copy(a).addScaledVector(d, .5); q.scale.set(1, d.length(), 1); q.quaternion.setFromUnitVectors(UP, d.normalize()); return q; }; return q; };
    const tube = (a, b, r, m, p) => limb(r, r, m, p).userData.set(a, b);
    // ölçüler (m): tekerlek yarıçapı .34, aks arası .99
    const R = .34, rear = V(0, R, .42), front = V(0, R, -.57), bb = this.bb = V(0, .28, 0), seat = V(0, .93, .17), st = V(0, .78, .13), h1 = V(0, .85, -.4), h0 = V(0, .7, -.44);
    this.wheels = [rear, front].map(p => { const w = new THREE.Group(); w.position.copy(p); G.add(w); add(new THREE.TorusGeometry(R - .014, .015, 8, 40).rotateY(Math.PI / 2), blk, w); add(new THREE.TorusGeometry(R - .042, .017, 6, 40).rotateY(Math.PI / 2), fr, w); add(new THREE.CylinderGeometry(.022, .022, .1, 10).rotateZ(Math.PI / 2), al, w); for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283; tube(V(i % 2 ? .02 : -.02, 0, 0), V(0, Math.sin(a) * (R - .05), Math.cos(a) * (R - .05)), .0016, al, w); } return w; });
    tube(bb, st, .018, fr); tube(st, h1, .016, fr); tube(bb, h0, .021, fr); tube(h0, h1, .021, fr); tube(st, seat, .013, blk); for (const s of [-1, 1]) { const o = V(.045 * s, 0, 0); tube(bb.clone().addScaledVector(o, .6), rear.clone().add(o), .009, fr); tube(st, rear.clone().add(o), .008, fr); tube(h0, front.clone().add(o), .011, fr); }
    const sd = add(new THREE.CapsuleGeometry(.05, .17, 4, 10).rotateX(Math.PI / 2), blk); sd.scale.set(1.15, .5, 1); sd.position.set(0, .95, .17);
    // gidon
    const bar = this.bar = new THREE.Group(); G.add(bar); tube(h1, V(0, .92, -.42), .015, blk, bar); tube(V(0, .92, -.42), V(0, .93, -.5), .015, blk, bar); tube(V(-.21, .93, -.5), V(.21, .93, -.5), .014, blk, bar);
    for (const s of [-1, 1]) { tube(V(.21 * s, .93, -.5), V(.215 * s, .925, -.58), .015, blk, bar); tube(V(.215 * s, .925, -.58), V(.22 * s, .84, -.59), .014, blk, bar); tube(V(.22 * s, .84, -.59), V(.225 * s, .79, -.5), .014, blk, bar); tube(V(.215 * s, .925, -.58), V(.215 * s, .985, -.62), .016, blk, bar); }
    const gps = add(new THREE.BoxGeometry(.055, .012, .085), blk, bar); gps.position.set(0, .955, -.54); const sc = add(new THREE.PlaneGeometry(.044, .066).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xb8d8a0 }), bar); sc.position.set(0, .9625, -.54);
    add(new THREE.TorusGeometry(.095, .007, 6, 32).rotateY(Math.PI / 2), al).position.set(.055, bb.y, 0);
    this.cr = [1, -1].map(s => ({ s, arm: limb(.011, .011, blk), ped: add(new THREE.BoxGeometry(.075, .015, .07), blk) }));
    // sürücü
    const B = this.body = new THREE.Group(); G.add(B); const hip = this.hip = V(0, .99, .15), sh = V(0, 1.38, -.24);
    const torso = add(new THREE.CapsuleGeometry(.135, .4, 6, 14), jer, B); torso.scale.set(1.18, 1, .82); torso.position.copy(hip).lerp(sh, .52); torso.quaternion.setFromUnitVectors(UP, sh.clone().sub(hip).normalize());
    const stripe = add(new THREE.CapsuleGeometry(.1375, .035, 4, 14), pink, B); stripe.scale.set(1.18, 1, .82); stripe.position.copy(hip).lerp(sh, .5); stripe.quaternion.copy(torso.quaternion); stripe.scale.y = .62;
    const but = add(new THREE.SphereGeometry(.15, 14, 10), bib, B); but.scale.set(1.05, .8, 1); but.position.copy(hip).add(V(0, -.005, .015));
    const H = this.head = new THREE.Group(); H.position.set(0, 1.53, -.35); B.add(H); tube(V(0, -.15, .1), V(0, -.03, .02), .05, skin, H); const face = add(new THREE.SphereGeometry(.092, 16, 14), skin, H); face.scale.set(.88, 1.15, 1); const hel = add(new THREE.SphereGeometry(.122, 18, 12, 0, 6.3, 0, 1.75), wht, H); hel.scale.set(.92, .92, 1.22); hel.position.set(0, .035, .015); hel.rotation.x = .12; for (const x of [-.045, 0, .045]) { const v = add(new THREE.BoxGeometry(.014, .012, .2), blk, H); v.position.set(x, .143 - Math.abs(x) * .3, .02); } const gl = add(new THREE.BoxGeometry(.145, .035, .02), blk, H); gl.position.set(0, .02, -.088);
    this.arms = [];
    for (const s of [-1, 1]) { const S = V(.17 * s, 1.36, -.22), Ha = V(.215 * s, .965, -.585), El = V(.245 * s, 1.13, -.33); add(new THREE.SphereGeometry(.062, 10, 8), jer, B).position.copy(S); this.arms.push(tube(S, S.clone().lerp(El, .62), .05, jer, B), tube(S.clone().lerp(El, .55), El, .038, skin, B), tube(El, Ha, .032, skin, B)); const hd = add(new THREE.SphereGeometry(.04, 10, 8), blk, B); hd.scale.set(.85, 1, 1.4); hd.position.copy(Ha); this.arms.push(hd); }
    this.legs = [1, -1].map(s => ({ s, th: limb(.078, .056, bib), kn: add(new THREE.SphereGeometry(.053, 10, 8), skin), ca: limb(.05, .032, skin), so: limb(.034, .034, wht), sh: add(new THREE.CapsuleGeometry(.036, .17, 4, 8).rotateX(Math.PI / 2), wht) }));
    this.a = 0; this.roll = 0; this.pedal(0);
  }
  first(on) { this.body.children.forEach(c => { c.visible = !on; }); if (on) this.arms.forEach((a, i) => { a.visible = i % 4 > 1; }); }
  pedal(da) {
    this.a += da; const L1 = .43, L2 = .45;
    this.legs.forEach((l, i) => {
      const a = this.a + (i ? Math.PI : 0), p = V(.095 * l.s, this.bb.y + Math.cos(a) * .17, -Math.sin(a) * .17), c = this.cr[i]; c.arm.userData.set(V(.07 * l.s, this.bb.y, 0), V(.075 * l.s, p.y, p.z)); c.ped.position.set(.115 * l.s, p.y, p.z);
      const an = V(.105 * l.s, p.y + .095, p.z + .07), h = V(.09 * l.s, this.hip.y - .02, this.hip.z), d = an.clone().sub(h), D = Math.min(d.length(), L1 + L2 - .002), k = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + D * D - L2 * L2) / (2 * L1 * D)))), b = Math.atan2(-d.z, -d.y) + k, kn = V(.1 * l.s, h.y - Math.cos(b) * L1, h.z - Math.sin(b) * L1);
      l.th.userData.set(h, kn); l.kn.position.copy(kn); const mid = kn.clone().lerp(an, .72); l.ca.userData.set(kn, an); l.so.userData.set(mid, an); l.sh.position.set(.108 * l.s, p.y + .045, p.z - .0); l.sh.rotation.x = -.12 + Math.sin(a) * .15;
    });
  }
  roll_(d) { this.wheels.forEach(w => { w.rotation.x -= d / .34; }); }
}
