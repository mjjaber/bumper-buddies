// The floor. Every tile lives in one mesh; a small uniform array tells the shader which
// tiles are shaking, hot or falling, so a floor of seventy tiles costs one draw call.

import { THREE, canvasTexture, hex } from './kit.js';
import { tileOutline } from '../sim/arenas.js';
import { WARN, HZ } from '../sim/config.js';

const THICK = 1.5;
const BEVEL = 0.07;

export class Deck {
  /**
   * look: {
   *   paint(ctx, A)   draws the top of the floor. Units are world units, (0, 0) is the middle,
   *                   x to the right and z down, exactly as seen from above.
   *   side, under     colours of a tile's sides (top and bottom of the blend)
   *   joint           colour of the lines between tiles, or null for none
   *   thick           how deep a tile is
   * }
   */
  constructor(A, look, texSize = 1024) {
    this.A = A;
    const S = Math.max(A.ax, A.az) * 1.03;
    const map = canvasTexture(texSize, texSize, (ctx, w) => {
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, w, w);
      ctx.save();
      ctx.translate(w / 2, w / 2);
      ctx.scale(w / (S * 2), w / (S * 2));
      look.paint(ctx, A);
      if (look.joint) {
        ctx.lineJoin = 'round';
        for (const t of A.tiles) {
          const pts = tileOutline(A, t);
          ctx.beginPath();
          pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
          ctx.closePath();
          ctx.strokeStyle = look.joint;
          ctx.lineWidth = 0.09;
          ctx.stroke();
        }
      }
      ctx.restore();
      ctx.fillStyle = '#fff'; // the sides sample this corner, so their own colour shows
      ctx.fillRect(0, 0, 10, 10);
    }, { anisotropy: 4 });

    const geo = this.build(A, look, S);
    this.state = new Float32Array(A.tiles.length * 4); // drop, tilt x, tilt z, heat
    this.uniform = { value: this.state };
    // Sides seen almost edge on, between two tiles, would shine through where they meet the rim.
    const mat = new THREE.MeshLambertMaterial({ map, vertexColors: true, polygonOffset: true, polygonOffsetFactor: 1 });
    mat.onBeforeCompile = (s) => {
      s.uniforms.uTile = this.uniform;
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>
          uniform vec4 uTile[${A.tiles.length}];
          attribute vec3 aTile;
          varying float vHeat;`)
        .replace('#include <beginnormal_vertex>', `vec4 tile = uTile[int(aTile.z + .5)];
          vHeat = tile.w;
          float cx = cos(tile.y), sx = sin(tile.y), cz = cos(tile.z), sz = sin(tile.z);
          mat3 tip = mat3(cz, sz, 0., -sz, cz, 0., 0., 0., 1.) * mat3(1., 0., 0., 0., cx, sx, 0., -sx, cx);
          vec3 objectNormal = tip * vec3(normal);`)
        .replace('#include <begin_vertex>', `vec3 mid = vec3(aTile.x, 0., aTile.y);
          vec3 transformed = tip * (position - mid) + mid;
          transformed.y += tile.x;`);
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vHeat;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1., .12, .03) * (.55 + .45 * dot(diffuseColor.rgb, vec3(.33))), min(1., vHeat * 1.05));`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          totalEmissiveRadiance += vec3(.6, .06, .01) * vHeat * .5;`);
    };
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -2; // first, so that marks drawn just under it (-1) end at its edges
    // Each tile tumbles its own way.
    this.spinX = A.tiles.map((t, i) => (((i * 37) % 11) / 5 - 1) * 1.5);
    this.spinZ = A.tiles.map((t, i) => (((i * 53) % 13) / 6 - 1) * 1.5);
  }

  build(A, look, S) {
    const pos = [];
    const nor = [];
    const col = [];
    const uv = [];
    const id = [];
    const thick = look.thick || THICK;
    const c1 = new THREE.Color(look.side);
    const c0 = new THREE.Color(look.under ?? look.side);
    const white = new THREE.Color(1, 1, 1);
    const push = (t, x, y, z, nx, ny, nz, c, top) => {
      pos.push(x, y, z);
      nor.push(nx, ny, nz);
      col.push(c.r, c.g, c.b);
      if (top) uv.push(x / (S * 2) + 0.5, 0.5 - z / (S * 2));
      else uv.push(0.004, 0.996);
      id.push(t.x, t.z, t.i);
    };
    const tri = (t, a, b, c, n, colr, top) => {
      for (const p of [a, b, c]) push(t, p[0], p[1], p[2], n[0], n[1], n[2], colr, top);
    };
    for (const t of A.tiles) {
      const out = tileOutline(A, t);
      const n = out.length;
      // Pull the top in a little all round, for an edge that catches the light.
      const inn = out.map((p, i) => {
        const a = out[(i + n - 1) % n];
        const b = out[(i + 1) % n];
        const e1 = norm(p[0] - a[0], p[1] - a[1]);
        const e2 = norm(b[0] - p[0], b[1] - p[1]);
        // Outlines run clockwise seen from above (x right, z down), so inward is (-dz, dx).
        const nx = -(e1[1] + e2[1]);
        const nz = e1[0] + e2[0];
        const l = Math.max(0.6, Math.hypot(nx, nz) ** 2 / 2);
        return [p[0] + (nx / l) * BEVEL, p[1] + (nz / l) * BEVEL];
      });
      const up = [0, 1, 0];
      const down = [0, -1, 0];
      for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(inn.map((p) => new THREE.Vector2(p[0], p[1])), [])) {
        // Winding: counter-clockwise from above in a y-up, z-down-the-page view.
        const A1 = inn[a];
        const B1 = inn[b];
        const C1 = inn[c];
        const flip = (B1[0] - A1[0]) * (C1[1] - A1[1]) - (B1[1] - A1[1]) * (C1[0] - A1[0]) > 0;
        const P = [A1, flip ? C1 : B1, flip ? B1 : C1];
        tri(t, [P[0][0], 0, P[0][1]], [P[1][0], 0, P[1][1]], [P[2][0], 0, P[2][1]], up, white, true);
        tri(t, [P[0][0], -thick, P[0][1]], [P[2][0], -thick, P[2][1]], [P[1][0], -thick, P[1][1]], down, c0, false);
      }
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const p = out[i];
        const q = out[j];
        const e = norm(q[0] - p[0], q[1] - p[1]);
        const o = [e[1], 0, -e[0]]; // outward
        const s = [o[0] * 0.7, 0.72, o[2] * 0.7];
        const pi = inn[i];
        const qi = inn[j];
        // bevel, then the side
        const quad = (a, b, c, d, nn, ca, cb, top) => {
          push(t, a[0], a[1], a[2], nn[0], nn[1], nn[2], ca, top);
          push(t, b[0], b[1], b[2], nn[0], nn[1], nn[2], ca, top);
          push(t, c[0], c[1], c[2], nn[0], nn[1], nn[2], cb, top);
          push(t, a[0], a[1], a[2], nn[0], nn[1], nn[2], ca, top);
          push(t, c[0], c[1], c[2], nn[0], nn[1], nn[2], cb, top);
          push(t, d[0], d[1], d[2], nn[0], nn[1], nn[2], cb, top);
        };
        quad([pi[0], 0, pi[1]], [qi[0], 0, qi[1]], [q[0], -BEVEL, q[1]], [p[0], -BEVEL, p[1]], s, white, white, true);
        quad([p[0], -BEVEL, p[1]], [q[0], -BEVEL, q[1]], [q[0], -thick, q[1]], [p[0], -thick, p[1]], o, c1, c0, false);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('aTile', new THREE.Float32BufferAttribute(id, 3));
    return g;
  }

  /** `tick` may be fractional. */
  update(tick, theta) {
    this.mesh.rotation.y = -theta;
    const s = this.state;
    for (const t of this.A.tiles) {
      const o = t.i * 4;
      const left = t.fall - tick;
      if (left > WARN) {
        s[o] = s[o + 1] = s[o + 2] = s[o + 3] = 0;
      } else if (left > 0) {
        const k = 1 - left / WARN; // 0..1 as it gets closer
        const beat = 0.5 + 0.5 * Math.sin(k * k * 46);
        s[o] = -0.03 + Math.sin(tick * 1.7 + t.i) * 0.035 * (0.3 + k);
        s[o + 1] = Math.sin(tick * 1.3 + t.i * 2) * 0.012 * k;
        s[o + 2] = Math.cos(tick * 1.5 + t.i) * 0.012 * k;
        s[o + 3] = (0.66 + 0.34 * k) * (0.64 + 0.36 * beat);
      } else {
        const f = -left / HZ;
        s[o] = -0.06 - Math.min(90, 0.5 * 30 * f * f);
        s[o + 1] = this.spinX[t.i] * f;
        s[o + 2] = this.spinZ[t.i] * f;
        s[o + 3] = Math.max(0, 1 - f * 1.4);
      }
    }
  }
}

const norm = (x, z) => {
  const l = Math.hypot(x, z) || 1;
  return [x / l, z / l];
};
export { hex };
