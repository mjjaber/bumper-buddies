// Small helpers for building low-poly models in code. A model is a list of painted
// pieces merged into one geometry, so a whole car or a whole skyline is one draw call.

import * as THREE from '../../vendor/three.module.min.js';

export { THREE };

const tmpColor = new THREE.Color();

/** Gives every vertex of `geo` one colour, or a bottom-to-top blend when `top` is given. */
export function paint(geo, color, top) {
  const n = geo.attributes.position.count;
  const out = new Float32Array(n * 3);
  const a = new THREE.Color(color);
  const b = top === undefined ? a : new THREE.Color(top);
  geo.computeBoundingBox();
  const { min, max } = geo.boundingBox;
  const h = max.y - min.y || 1;
  for (let i = 0; i < n; i++) {
    tmpColor.copy(a).lerp(b, (geo.attributes.position.getY(i) - min.y) / h);
    tmpColor.toArray(out, i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(out, 3));
  return geo;
}

/** Moves, turns and scales a geometry in place. All arguments but `geo` are optional. */
export function put(geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    Array.isArray(s) ? new THREE.Vector3(...s) : new THREE.Vector3(s, s, s),
  );
  return geo.applyMatrix4(m);
}

/** Joins painted pieces into one geometry with position, normal and colour. Frees the pieces. */
export function merge(pieces) {
  let n = 0;
  const flat = pieces.map((g) => {
    const f = g.index ? g.toNonIndexed() : g;
    if (f !== g) g.dispose();
    if (!f.attributes.color) paint(f, 0xffffff);
    n += f.attributes.position.count;
    return f;
  });
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'color']) {
    const arr = new Float32Array(n * 3);
    let o = 0;
    for (const f of flat) {
      arr.set(f.attributes[name].array, o);
      o += f.attributes[name].array.length;
    }
    out.setAttribute(name, new THREE.BufferAttribute(arr, 3));
  }
  for (const f of flat) f.dispose();
  out.computeBoundingSphere();
  return out;
}

export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
export const ball = (r, w = 14, h = 10) => new THREE.SphereGeometry(r, w, h);
export const tube = (r0, r1, h, seg = 14, open = false) => new THREE.CylinderGeometry(r0, r1, h, seg, 1, open);
export const cone = (r, h, seg = 12) => new THREE.ConeGeometry(r, h, seg);
export const ring = (r, t, seg = 24, side = 8) => new THREE.TorusGeometry(r, t, side, seg).rotateX(Math.PI / 2); // lies flat
export const lathe = (pts, seg = 20) => new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), seg);

/** A box with rounded upright edges, centred on x and z, standing on y = 0. */
export function slab(w, h, d, r = 0.2, bevel = 0.05, seg = 3) {
  const s = new THREE.Shape();
  const x = w / 2 - bevel;
  const y = d / 2 - bevel;
  r = Math.min(r, x, y);
  s.moveTo(-x + r, -y);
  s.lineTo(x - r, -y);
  s.quadraticCurveTo(x, -y, x, -y + r);
  s.lineTo(x, y - r);
  s.quadraticCurveTo(x, y, x - r, y);
  s.lineTo(-x + r, y);
  s.quadraticCurveTo(-x, y, -x, y - r);
  s.lineTo(-x, -y + r);
  s.quadraticCurveTo(-x, -y, -x + r, -y);
  const g = new THREE.ExtrudeGeometry(s, { depth: h - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, curveSegments: seg });
  g.rotateX(-Math.PI / 2);
  g.translate(0, bevel, 0);
  g.deleteAttribute('uv');
  return g;
}

let shared = null;
/** Materials everything shares: `matte` for scenery, `shiny` for cars and toys. */
export function mats() {
  if (!shared) {
    shared = {
      matte: new THREE.MeshLambertMaterial({ vertexColors: true }),
      flat: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
      shiny: new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 55, specular: 0x4a4a4a }),
      glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
    };
  }
  return shared;
}

/** A canvas texture. `draw(ctx, w, h)` paints it. */
export function canvasTexture(w, h, draw, opts = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = opts.anisotropy || 1;
  t.generateMipmaps = opts.mipmaps !== false;
  t.minFilter = opts.mipmaps === false ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter;
  return t;
}

/** Frees everything under `root` except the shared materials. */
export function free(root) {
  const keep = shared ? new Set(Object.values(shared)) : new Set();
  root.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.isInstancedMesh) o.dispose();
    for (const m of [].concat(o.material || [])) {
      if (keep.has(m)) continue;
      for (const k in m) if (m[k] && m[k].isTexture) m[k].dispose();
      if (m.uniforms) for (const k in m.uniforms) if (m.uniforms[k].value?.isTexture) m.uniforms[k].value.dispose();
      m.dispose();
    }
  });
  root.removeFromParent();
}

export const hex = (n) => '#' + n.toString(16).padStart(6, '0');
export const lerp = (a, b, k) => a + (b - a) * k;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
/** Frame-rate independent easing: move `a` toward `b`, `rate` per second. */
export const ease = (a, b, rate, dt) => b + (a - b) * Math.exp(-rate * dt);
export const lerpAngle = (a, b, k) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * k;
};
