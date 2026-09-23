/* Gabarits Vitrail — moteur géométrique (sans dépendance)
   DXF -> contours fermés -> pièces -> numérotation -> annotations -> imbrication -> exports */
(function (root) {
'use strict';
const VC = {};

/* ---------------- DXF parsing ---------------- */
VC.parseDXF = function (text) {
  const lines = text.split(/\r?\n/);
  const pairs = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const c = parseInt(lines[i].trim(), 10);
    if (isNaN(c)) { i -= 1; continue; }
    pairs.push([c, lines[i + 1].trim()]);
  }
  let insunits = 0;
  // header
  for (let i = 0; i < pairs.length - 1; i++) {
    if (pairs[i][0] === 9 && pairs[i][1] === '$INSUNITS') { insunits = parseInt(pairs[i + 1][1], 10) || 0; break; }
  }
  // blocks (for INSERT expansion) + entities
  const blocks = {};
  const entities = [];
  let section = null, i = 0, curBlock = null;
  while (i < pairs.length) {
    const [c, v] = pairs[i];
    if (c === 0 && v === 'SECTION') { section = pairs[i + 1] && pairs[i + 1][1]; i += 2; continue; }
    if (c === 0 && v === 'ENDSEC') { section = null; i++; continue; }
    if (c === 0 && (section === 'ENTITIES' || section === 'BLOCKS')) {
      if (v === 'BLOCK') {
        const b = { name: '', bx: 0, by: 0, ents: [] }; i++;
        while (i < pairs.length && pairs[i][0] !== 0) {
          if (pairs[i][0] === 2) b.name = pairs[i][1];
          if (pairs[i][0] === 10) b.bx = +pairs[i][1];
          if (pairs[i][0] === 20) b.by = +pairs[i][1];
          i++;
        }
        curBlock = b; blocks[b.name] = b; continue;
      }
      if (v === 'ENDBLK') { curBlock = null; i++; while (i < pairs.length && pairs[i][0] !== 0) i++; continue; }
      const ent = { type: v, g: [] }; i++;
      while (i < pairs.length && pairs[i][0] !== 0) { ent.g.push(pairs[i]); i++; }
      if (v === 'POLYLINE') {
        ent.vertices = [];
        while (i < pairs.length && pairs[i][1] === 'VERTEX') {
          const vx = { g: [] }; i++;
          while (i < pairs.length && pairs[i][0] !== 0) { vx.g.push(pairs[i]); i++; }
          ent.vertices.push(vx);
        }
        if (i < pairs.length && pairs[i][1] === 'SEQEND') { i++; while (i < pairs.length && pairs[i][0] !== 0) i++; }
      }
      if (section === 'BLOCKS' && curBlock) curBlock.ents.push(ent);
      else if (section === 'ENTITIES') entities.push(ent);
      continue;
    }
    i++;
  }
  return { insunits, entities, blocks };
};

function gv(ent, code, def) { for (const p of ent.g) if (p[0] === code) return +p[1]; return def; }
function gall(ent, code) { const r = []; for (const p of ent.g) if (p[0] === code) r.push(+p[1]); return r; }
function gstr(ent, code, def) { for (const p of ent.g) if (p[0] === code) return p[1]; return def; }

const TOL = 0.02; // chord tolerance in drawing units (converted later) — refined per unit
function arcPts(cx, cy, r, a0, a1, tol) {
  // a0->a1 CCW, radians
  while (a1 <= a0) a1 += Math.PI * 2;
  const sweep = a1 - a0;
  const maxStep = r > tol ? 2 * Math.acos(Math.max(-1, 1 - tol / r)) : sweep;
  const n = Math.max(2, Math.ceil(sweep / Math.max(maxStep, 1e-3)));
  const pts = [];
  for (let k = 0; k <= n; k++) { const a = a0 + sweep * k / n; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
  return pts;
}
function bulgePts(p0, p1, b, tol) {
  if (Math.abs(b) < 1e-9) return [p0, p1];
  const dx = p1[0] - p0[0], dy = p1[1] - p0[1], d = Math.hypot(dx, dy);
  if (d < 1e-12) return [p0];
  const theta = 4 * Math.atan(b); // included angle (signed)
  const r = d / (2 * Math.sin(Math.abs(theta) / 2));
  const mx = (p0[0] + p1[0]) / 2, my = (p0[1] + p1[1]) / 2;
  const h = r * Math.cos(Math.abs(theta) / 2);
  // center is to the left of chord for positive bulge (CCW)
  const nx = -dy / d, ny = dx / d;
  const s = (b > 0 ? 1 : -1) * (Math.abs(theta) > Math.PI ? -1 : 1);
  const cx = mx + nx * h * s, cy = my + ny * h * s;
  const a0 = Math.atan2(p0[1] - cy, p0[0] - cx);
  const maxStep = r > tol ? 2 * Math.acos(1 - tol / r) : Math.abs(theta);
  const n = Math.max(1, Math.ceil(Math.abs(theta) / Math.max(maxStep, 1e-3)));
  const pts = [];
  for (let k = 0; k <= n; k++) { const a = a0 + theta * k / n; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
  pts[0] = p0; pts[pts.length - 1] = p1;
  return pts;
}
function deBoor(k, x, t, c, w, p) {
  // returns point at parameter x for spline degree p (rational aware)
  const d = [];
  for (let j = 0; j <= p; j++) {
    const ci = c[j + k - p], wi = w ? w[j + k - p] : 1;
    d.push([ci[0] * wi, ci[1] * wi, wi]);
  }
  for (let r = 1; r <= p; r++) {
    for (let j = p; j >= r; j--) {
      const den = t[j + 1 + k - r] - t[j + k - p];
      const a = den === 0 ? 0 : (x - t[j + k - p]) / den;
      d[j] = [(1 - a) * d[j - 1][0] + a * d[j][0], (1 - a) * d[j - 1][1] + a * d[j][1], (1 - a) * d[j - 1][2] + a * d[j][2]];
    }
  }
  return [d[p][0] / d[p][2], d[p][1] / d[p][2]];
}
function splinePts(ent, tol) {
  const deg = gv(ent, 71, 3);
  const flags = gv(ent, 70, 0);
  const knots = gall(ent, 40);
  const weights = gall(ent, 41);
  const xs = gall(ent, 10), ys = gall(ent, 20);
  const ctrl = xs.map((x, i) => [x, ys[i]]);
  const fx = gall(ent, 11), fy = gall(ent, 21);
  if (ctrl.length < 2 || knots.length < ctrl.length + deg + 1) {
    // fall back to fit points polyline
    const fit = fx.map((x, i) => [x, fy[i]]);
    return { pts: fit, closed: !!(flags & 1) };
  }
  const w = weights.length === ctrl.length ? weights : null;
  const t0 = knots[deg], t1 = knots[knots.length - deg - 1];
  let len = 0; for (let i = 1; i < ctrl.length; i++) len += Math.hypot(ctrl[i][0] - ctrl[i - 1][0], ctrl[i][1] - ctrl[i - 1][1]);
  const n = Math.min(4000, Math.max(ctrl.length * 12, Math.ceil(len / Math.max(tol * 10, 1e-6))));
  const pts = [];
  let k = deg;
  for (let s = 0; s <= n; s++) {
    const x = t0 + (t1 - t0) * s / n;
    while (k < knots.length - deg - 2 && x >= knots[k + 1]) k++;
    pts.push(deBoor(k, x, knots, ctrl, w, deg));
  }
  return { pts, closed: !!(flags & 1) };
}
function ellipsePts(ent, tol) {
  const cx = gv(ent, 10, 0), cy = gv(ent, 20, 0);
  const mx = gv(ent, 11, 1), my = gv(ent, 21, 0);
  const ratio = gv(ent, 40, 1);
  let s0 = gv(ent, 41, 0), s1 = gv(ent, 42, Math.PI * 2);
  const a = Math.hypot(mx, my), rot = Math.atan2(my, mx), b = a * ratio;
  while (s1 <= s0) s1 += Math.PI * 2;
  const n = Math.max(16, Math.ceil((s1 - s0) / (2 * Math.acos(Math.max(-1, 1 - tol / Math.max(a, 1e-9))))));
  const pts = [];
  for (let k = 0; k <= n; k++) {
    const t = s0 + (s1 - s0) * k / n;
    const x = a * Math.cos(t), y = b * Math.sin(t);
    pts.push([cx + x * Math.cos(rot) - y * Math.sin(rot), cy + x * Math.sin(rot) + y * Math.cos(rot)]);
  }
  const closed = Math.abs((s1 - s0) - Math.PI * 2) < 1e-6;
  return { pts, closed };
}

/* Convert entities to polylines (in drawing units). tol in drawing units */
VC.entitiesToPaths = function (dxf, tol) {
  const out = [], skipped = {};
  function ocsFix(pts, ent) { const ez = gv(ent, 230, 1); return ez < 0 ? pts.map(p => [-p[0], p[1]]) : pts; }
  function handle(ent, xf, depth) {
    let r = null;
    const t = ent.type;
    if (t === 'LINE') r = { pts: [[gv(ent, 10, 0), gv(ent, 20, 0)], [gv(ent, 11, 0), gv(ent, 21, 0)]], closed: false };
    else if (t === 'ARC') {
      const cx = gv(ent, 10, 0), cy = gv(ent, 20, 0), rr = gv(ent, 40, 0);
      r = { pts: ocsFix(arcPts(cx, cy, rr, gv(ent, 50, 0) * Math.PI / 180, gv(ent, 51, 360) * Math.PI / 180, tol), ent), closed: false };
    } else if (t === 'CIRCLE') {
      const cx = gv(ent, 10, 0), cy = gv(ent, 20, 0), rr = gv(ent, 40, 0);
      const p = arcPts(cx, cy, rr, 0, Math.PI * 2, tol); p.pop();
      r = { pts: ocsFix(p, ent), closed: true };
    } else if (t === 'LWPOLYLINE') {
      const flags = gv(ent, 70, 0); const verts = []; let cur = null;
      for (const [c, v] of ent.g) {
        if (c === 10) { cur = [+v, 0, 0]; verts.push(cur); }
        else if (c === 20 && cur) cur[1] = +v;
        else if (c === 42 && cur) cur[2] = +v;
      }
      r = polyFromVerts(verts, !!(flags & 1));
      r.pts = ocsFix(r.pts, ent);
    } else if (t === 'POLYLINE') {
      const flags = gv(ent, 70, 0);
      if (flags & (16 | 64)) { skipped[t + ' (maillage)'] = (skipped[t + ' (maillage)'] || 0) + 1; return; }
      const verts = (ent.vertices || []).map(v => [gv(v, 10, 0), gv(v, 20, 0), gv(v, 42, 0)]);
      r = polyFromVerts(verts, !!(flags & 1));
    } else if (t === 'SPLINE') r = splinePts(ent, tol);
    else if (t === 'ELLIPSE') r = ellipsePts(ent, tol);
    else if (t === 'INSERT' && depth < 4) {
      const b = dxf.blocks[gstr(ent, 2, '')];
      if (!b) return;
      const ix = gv(ent, 10, 0), iy = gv(ent, 20, 0), sx = gv(ent, 41, 1), sy = gv(ent, 42, 1), rot = gv(ent, 50, 0) * Math.PI / 180;
      const c = Math.cos(rot), s = Math.sin(rot);
      const nx = p => { const x = (p[0] - b.bx) * sx, y = (p[1] - b.by) * sy; return xf([ix + x * c - y * s, iy + x * s + y * c]); };
      for (const e of b.ents) handle(e, nx, depth + 1);
      return;
    } else { if (!['TEXT', 'MTEXT', 'POINT', 'DIMENSION', 'HATCH', 'VIEWPORT', 'ATTDEF', 'ATTRIB', 'SOLID', '3DFACE'].includes(t)) skipped[t] = (skipped[t] || 0) + 1; else skipped[t] = (skipped[t] || 0) + 1; return; }
    if (r && r.pts.length >= 2) out.push({ pts: r.pts.map(xf), closed: r.closed, type: t });
  }
  function polyFromVerts(verts, closed) {
    const pts = [];
    const n = verts.length;
    for (let k = 0; k < n; k++) {
      const a = verts[k];
      if (k === n - 1 && !closed) { pts.push([a[0], a[1]]); break; }
      const b = verts[(k + 1) % n];
      const seg = bulgePts([a[0], a[1]], [b[0], b[1]], a[2], tol);
      if (pts.length) seg.shift();
      for (const p of seg) pts.push(p);
    }
    if (closed && pts.length > 1) { const f = pts[0], l = pts[pts.length - 1]; if (Math.hypot(f[0] - l[0], f[1] - l[1]) < 1e-9) pts.pop(); }
    return { pts, closed };
  }
  const id = p => p;
  for (const e of dxf.entities) handle(e, id, 0);
  return { paths: out, skipped };
};

/* ---------------- Loop building ---------------- */
function dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }
VC.buildLoops = function (paths, joinTol) {
  const loops = [], open = [];
  for (const p of paths) {
    if (p.closed) loops.push(p.pts.slice());
    else {
      if (dist(p.pts[0], p.pts[p.pts.length - 1]) <= joinTol && p.pts.length > 2) { const q = p.pts.slice(); q.pop(); loops.push(q); }
      else open.push(p.pts);
    }
  }
  // spatial hash of endpoints
  const cell = Math.max(joinTol * 4, 1e-6);
  const grid = new Map();
  const key = (x, y) => Math.floor(x / cell) + ',' + Math.floor(y / cell);
  const used = new Uint8Array(open.length);
  open.forEach((pts, i) => {
    for (const end of [0, 1]) {
      const p = end ? pts[pts.length - 1] : pts[0];
      const k = key(p[0], p[1]);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push([i, end]);
    }
  });
  function findNear(p, excl) {
    const cx = Math.floor(p[0] / cell), cy = Math.floor(p[1] / cell);
    let best = null, bd = joinTol;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const arr = grid.get((cx + dx) + ',' + (cy + dy)); if (!arr) continue;
      for (const [i, end] of arr) {
        if (used[i] || i === excl) continue;
        const q = end ? open[i][open[i].length - 1] : open[i][0];
        const d = dist(p, q);
        if (d <= bd) { bd = d; best = [i, end]; }
      }
    }
    return best;
  }
  const chainsOpen = [];
  for (let s = 0; s < open.length; s++) {
    if (used[s]) continue;
    used[s] = 1;
    let chain = open[s].slice();
    // extend forward
    for (;;) {
      const nb = findNear(chain[chain.length - 1], -1); if (!nb) break;
      used[nb[0]] = 1;
      let seg = open[nb[0]].slice(); if (nb[1] === 1) seg.reverse();
      seg.shift(); chain = chain.concat(seg);
      if (dist(chain[0], chain[chain.length - 1]) <= joinTol) break;
    }
    if (dist(chain[0], chain[chain.length - 1]) > joinTol) {
      for (;;) {
        const nb = findNear(chain[0], -1); if (!nb) break;
        used[nb[0]] = 1;
        let seg = open[nb[0]].slice(); if (nb[1] === 0) seg.reverse();
        seg.pop(); chain = seg.concat(chain);
        if (dist(chain[0], chain[chain.length - 1]) <= joinTol) break;
      }
    }
    if (dist(chain[0], chain[chain.length - 1]) <= joinTol && chain.length > 3) { chain.pop(); loops.push(chain); }
    else chainsOpen.push(chain);
  }
  return { loops: loops.map(dedupe).filter(l => l.length >= 3 && Math.abs(VC.area(l)) > 1e-9), openChains: chainsOpen };
};
function dedupe(pts) {
  const r = [];
  for (const p of pts) if (!r.length || dist(p, r[r.length - 1]) > 1e-9) r.push(p);
  if (r.length > 1 && dist(r[0], r[r.length - 1]) < 1e-9) r.pop();
  return r;
}

/* ---------------- polygon helpers ---------------- */
VC.area = function (pts) { let a = 0; for (let i = 0, n = pts.length; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
VC.bbox = function (pts) { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of pts) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; } return { x0, y0, x1, y1 }; };
VC.pointInRing = function (pt, ring) {
  let inside = false; const x = pt[0], y = pt[1];
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
    if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) inside = !inside;
  }
  return inside;
};
function segDist2(p, a, b) {
  let x = a[0], y = a[1], dx = b[0] - x, dy = b[1] - y;
  if (dx !== 0 || dy !== 0) { const t = ((p[0] - x) * dx + (p[1] - y) * dy) / (dx * dx + dy * dy); if (t > 1) { x = b[0]; y = b[1]; } else if (t > 0) { x += dx * t; y += dy * t; } }
  dx = p[0] - x; dy = p[1] - y; return dx * dx + dy * dy;
}
function signedDist(pt, rings) {
  let inside = false, md = Infinity;
  for (const ring of rings) {
    if (VC.pointInRing(pt, ring)) inside = !inside;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) md = Math.min(md, segDist2(pt, ring[i], ring[j]));
  }
  return (inside ? 1 : -1) * Math.sqrt(md);
}
VC.signedDist = signedDist;
/* polylabel: pole of inaccessibility */
VC.polylabel = function (rings, precision) {
  const bb = VC.bbox(rings[0]);
  const w = bb.x1 - bb.x0, h = bb.y1 - bb.y0, cs = Math.min(w, h);
  precision = precision || Math.max(cs / 200, 0.1);
  if (cs === 0) return { x: bb.x0, y: bb.y0, d: 0 };
  let hcs = cs / 2;
  const cells = [];
  const mk = (x, y, hh) => { const d = signedDist([x, y], rings); return { x, y, h: hh, d, max: d + hh * Math.SQRT2 }; };
  for (let x = bb.x0; x < bb.x1; x += cs) for (let y = bb.y0; y < bb.y1; y += cs) cells.push(mk(x + hcs, y + hcs, hcs));
  // centroid guess
  const c = VC.centroid(rings[0]);
  let best = mk(c[0], c[1], 0);
  const bc = mk(bb.x0 + w / 2, bb.y0 + h / 2, 0); if (bc.d > best.d) best = bc;
  let iter = 0;
  while (cells.length && iter < 20000) {
    iter++;
    let bi = 0; for (let i = 1; i < cells.length; i++) if (cells[i].max > cells[bi].max) bi = i;
    const cell = cells[bi]; cells[bi] = cells[cells.length - 1]; cells.pop();
    if (cell.d > best.d) best = cell;
    if (cell.max - best.d <= precision) continue;
    const hh = cell.h / 2;
    cells.push(mk(cell.x - hh, cell.y - hh, hh), mk(cell.x + hh, cell.y - hh, hh), mk(cell.x - hh, cell.y + hh, hh), mk(cell.x + hh, cell.y + hh, hh));
  }
  return { x: best.x, y: best.y, d: best.d };
};
VC.centroid = function (pts) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0, n = pts.length; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; const f = p[0] * q[1] - q[0] * p[1]; a += f; cx += (p[0] + q[0]) * f; cy += (p[1] + q[1]) * f; }
  if (Math.abs(a) < 1e-12) { const b = VC.bbox(pts); return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]; }
  return [cx / (3 * a), cy / (3 * a)];
};
/* RDP simplification for closed ring */
VC.simplify = function (pts, tol) {
  if (pts.length < 5) return pts.slice();
  const t2 = tol * tol;
  function rdp(a, b, out) {
    let md = 0, mi = -1;
    for (let i = a + 1; i < b; i++) { const d = segDist2(pts[i], pts[a], pts[b % pts.length]); if (d > md) { md = d; mi = i; } }
    if (md > t2) { rdp(a, mi, out); rdp(mi, b, out); } else out.push(pts[a]);
  }
  // split at farthest point from pts[0]
  let fi = 0, fd = 0; for (let i = 1; i < pts.length; i++) { const d = dist(pts[0], pts[i]); if (d > fd) { fd = d; fi = i; } }
  const out = [];
  rdp(0, fi, out); rdp(fi, pts.length, out);
  return out.length >= 3 ? out : pts.slice();
};

/* ---------------- Pieces ---------------- */
VC.UNIT_MM = { 0: 1, 1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000 };
/* opts: {unitScale (mm per drawing unit), joinTol mm, ignoreOuter:'auto'|true|false} */
VC.loadPieces = function (text, opts) {
  opts = opts || {};
  const dxf = VC.parseDXF(text);
  const us = opts.unitScale || VC.UNIT_MM[dxf.insunits] || 1;
  const tolDU = 0.03 / us; // 0.03 mm chord tolerance
  const { paths, skipped } = VC.entitiesToPaths(dxf, tolDU);
  const scaled = paths.map(p => ({ pts: p.pts.map(q => [q[0] * us, q[1] * us]), closed: p.closed }));
  const { loops, openChains } = VC.buildLoops(scaled, opts.joinTol || 0.05);
  // containment tree
  const L = loops.map(l => ({ pts: l, a: Math.abs(VC.area(l)), bb: VC.bbox(l), parent: -1, depth: 0 }));
  const order = L.map((_, i) => i).sort((a, b) => L[a].a - L[b].a);
  for (let oi = 0; oi < order.length; oi++) {
    const i = order[oi];
    const probe = L[i].pts[0];
    for (let oj = oi + 1; oj < order.length; oj++) {
      const j = order[oj];
      const bj = L[j].bb, bi = L[i].bb;
      if (bi.x0 < bj.x0 || bi.x1 > bj.x1 || bi.y0 < bj.y0 || bi.y1 > bj.y1) continue;
      if (VC.pointInRing(probe, L[j].pts) || VC.pointInRing(midPt(L[i].pts), L[j].pts)) { L[i].parent = j; break; }
    }
  }
  function dep(i) { let d = 0, k = L[i].parent; while (k >= 0) { d++; k = L[k].parent; } return d; }
  L.forEach((l, i) => l.depth = dep(i));
  // detect outer frame: a top-level loop containing all other loops
  let frame = -1;
  const tops = L.map((l, i) => i).filter(i => L[i].depth === 0);
  if (tops.length === 1 && L.length > 2) {
    const t = tops[0];
    const kids = L.filter(l => l.parent === t).length;
    if (kids >= 2) frame = t;
  }
  let ignore = opts.ignoreOuter === 'auto' || opts.ignoreOuter === undefined ? frame >= 0 : !!opts.ignoreOuter && frame >= 0;
  const shift = ignore ? 1 : 0;
  const pieces = [];
  L.forEach((l, i) => {
    if (ignore && i === frame) return;
    const d = l.depth - shift;
    if (d % 2 !== 0) return; // holes
    const outer = orient(l.pts, true);
    const holes = L.filter((h, hi) => h.parent === i && (h.depth - shift) % 2 === 1).map(h => orient(h.pts, false));
    pieces.push(makePiece(outer, holes));
  });
  return { pieces, openChains, skipped, insunits: dxf.insunits, unitScale: us, frameDetected: frame >= 0, frameIgnored: ignore, frame: frame >= 0 ? L[frame].pts : null, loopCount: L.length };
};
function midPt(pts) { const a = pts[0], b = pts[1]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }
function orient(pts, ccw) { const a = VC.area(pts); return (a > 0) === ccw ? pts : pts.slice().reverse(); }
function makePiece(outer, holes) {
  const area = Math.abs(VC.area(outer)) - holes.reduce((s, h) => s + Math.abs(VC.area(h)), 0);
  const bb = VC.bbox(outer);
  const lab = VC.polylabel([outer].concat(holes));
  return { outer, holes, area, bb, cx: (bb.x0 + bb.x1) / 2, cy: (bb.y0 + bb.y1) / 2, label: [lab.x, lab.y], inR: lab.d, num: '', glass: '', grain: null };
}

/* Numbering: zones from top to bottom, then reading order (rows top->bottom, left->right) */
VC.numberPieces = function (pieces, opts) {
  opts = opts || {};
  const nz = Math.max(1, opts.zones || 1);
  const prefix = opts.prefix || '';
  if (!pieces.length) return;
  let y0 = Infinity, y1 = -Infinity;
  for (const p of pieces) { y0 = Math.min(y0, p.bb.y0); y1 = Math.max(y1, p.bb.y1); }
  const H = y1 - y0 || 1;
  const zh = H / nz;
  const rowH = opts.rowH || Math.max(20, H / nz / 12);
  const groups = Array.from({ length: nz }, () => []);
  for (const p of pieces) {
    const z = Math.min(nz - 1, Math.floor((y1 - p.label[1]) / zh));
    p.zone = z; groups[z].push(p);
  }
  groups.forEach((g, z) => {
    // reading order: take topmost remaining piece as row seed; its row = pieces whose label lies within the seed's height
    const rest = g.slice(); const ordered = [];
    while (rest.length) {
      let si = 0; for (let i = 1; i < rest.length; i++) if (rest[i].bb.y1 > rest[si].bb.y1 + 1e-6 || (Math.abs(rest[i].bb.y1 - rest[si].bb.y1) < 1e-6 && rest[i].bb.x0 < rest[si].bb.x0)) si = i;
      const seed = rest[si];
      const row = rest.filter(p => p === seed || (p.label[1] >= seed.bb.y0 && p.label[1] <= seed.bb.y1));
      row.sort((a, b) => a.label[0] - b.label[0]);
      for (const p of row) { ordered.push(p); rest.splice(rest.indexOf(p), 1); }
    }
    const letter = nz > 1 ? String.fromCharCode(65 + z) : prefix;
    ordered.forEach((p, k) => { p.num = letter + (k + 1); });
  });
};

/* ---------------- Single-stroke text ---------------- */
VC.font = null; // {g:{ch:[[x1,y1,x2,y2]...]}, a:{ch:adv}}
function normChar(ch) { return ch.normalize('NFD').replace(/[̀-ͯ]/g, ''); }
VC.textWidth = function (str, h) {
  const k = h / 0.75; let w = 0;
  for (const c0 of str) { const c = normChar(c0); w += (VC.font.a[c] !== undefined ? VC.font.a[c] : VC.font.a['?']); }
  return w * k;
};
/* returns polylines, text centered at (cx,cy) (cap-height centered) */
VC.textPaths = function (str, h, cx, cy) {
  const k = h / 0.75; const W = VC.textWidth(str, h);
  let x = cx - W / 2; const base = cy - h / 2;
  const segs = [];
  for (const c0 of str) {
    const c = normChar(c0);
    const g = VC.font.g[c] || VC.font.g['?'];
    for (const s of g) segs.push([[x + s[0] * k, base + (s[1] - 0.25) * k], [x + s[2] * k, base + (s[3] - 0.25) * k]]);
    x += (VC.font.a[c] !== undefined ? VC.font.a[c] : VC.font.a['?']) * k;
  }
  // join consecutive segments
  const out = [];
  for (const s of segs) {
    const last = out[out.length - 1];
    if (last && dist(last[last.length - 1], s[0]) < 1e-6) last.push(s[1]); else out.push([s[0], s[1]]);
  }
  return out;
};
/* Grain arrow of length len, angle deg (0 = vers le haut du panneau), centered at c */
VC.arrowPaths = function (cx, cy, len, deg) {
  const a = (90 - deg) * Math.PI / 180; // deg measured clockwise from vertical? use: 0 = up, 90 = right
  const ux = Math.cos(a), uy = Math.sin(a);
  const p0 = [cx - ux * len / 2, cy - uy * len / 2], p1 = [cx + ux * len / 2, cy + uy * len / 2];
  const hl = Math.min(len * 0.3, 6), ha = 28 * Math.PI / 180;
  const l = [p1[0] - hl * Math.cos(a - ha), p1[1] - hl * Math.sin(a - ha)];
  const r = [p1[0] - hl * Math.cos(a + ha), p1[1] - hl * Math.sin(a + ha)];
  return [[p0, p1], [l, p1, r]];
};

/* Build annotations (pen paths) for a piece, in panel coordinates.
   opts: {textH, minH, showGlass, glassCode(fn), grainDeg(fn)} */
VC.annotate = function (p, opts) {
  const lines = [p.num];
  const code = opts.glassCode ? opts.glassCode(p) : '';
  if (code) lines.push(code);
  const grain = opts.grainDeg ? opts.grainDeg(p) : null;
  const rings = [p.outer].concat(p.holes);
  let h = opts.textH || 8;
  const minH = opts.minH || 3;
  const gap = 0.45;
  const tryFit = (h) => {
    const tw = Math.max(...lines.map(s => VC.textWidth(s, h)));
    const arrowLen = grain !== null && grain !== undefined ? h * 2.4 : 0;
    const blockH = lines.length * h + (lines.length - 1) * h * gap + (arrowLen ? h * gap + arrowLen * 0.9 : 0);
    const blockW = Math.max(tw, arrowLen ? h * 1.2 : 0);
    return { tw, arrowLen, blockH, blockW };
  };
  // search best center + size: start at polylabel
  const c = p.label;
  let fit, ok = false;
  for (; h >= minH - 1e-9; h *= 0.85) {
    fit = tryFit(h);
    if (boxInside(c, fit.blockW + 1, fit.blockH + 1, rings)) { ok = true; break; }
  }
  if (!ok) { h = minH; fit = tryFit(h); }
  const paths = [];
  let y = c[1] + fit.blockH / 2;
  for (const s of lines) { y -= h / 2; for (const pl of VC.textPaths(s, h, c[0], y)) paths.push(pl); y -= h / 2 + h * gap; }
  if (fit.arrowLen) {
    const alen = fit.arrowLen;
    const ay = y + h * gap - alen * 0.45;
    // arrow length along its direction, but keep it within block; rotate about block point
    for (const pl of VC.arrowPaths(c[0], ay, alen * 0.9, grain)) paths.push(pl);
  }
  return { paths, fits: ok, h };
};
function boxInside(c, w, h, rings) {
  const pts = [[c[0] - w / 2, c[1] - h / 2], [c[0] + w / 2, c[1] - h / 2], [c[0] + w / 2, c[1] + h / 2], [c[0] - w / 2, c[1] + h / 2], [c[0], c[1] + h / 2], [c[0], c[1] - h / 2], [c[0] - w / 2, c[1]], [c[0] + w / 2, c[1]]];
  for (const q of pts) if (signedDist(q, rings) <= 0.5) return false;
  // also no ring vertex inside the box
  for (const r of rings) for (const q of r) if (q[0] > c[0] - w / 2 && q[0] < c[0] + w / 2 && q[1] > c[1] - h / 2 && q[1] < c[1] + h / 2) return false;
  return true;
}

/* ---------------- Nesting (raster bottom-left fill, true shape) ----------------
   items: [{id, rings:[outer,...holes]}]  opts: {W, L, margin, spacing, res, rotations:[deg]}  */
VC.rotPts = function (pts, deg) { const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return pts.map(p => [p[0] * c - p[1] * s, p[0] * s + p[1] * c]); };
function rasterize(rings, res, dil) {
  const bb = VC.bbox(rings[0]);
  const pad = dil + 2;
  const ox = bb.x0 - pad * res, oy = bb.y0 - pad * res;
  const w = Math.ceil((bb.x1 - bb.x0) / res) + 2 * pad + 1, h = Math.ceil((bb.y1 - bb.y0) / res) + 2 * pad + 1;
  const g = new Uint8Array(w * h);
  // scanline at cell centers (even-odd over all rings)
  for (let j = 0; j < h; j++) {
    const y = oy + (j + 0.5) * res;
    const xs = [];
    for (const r of rings) for (let i = 0, k = r.length - 1; i < r.length; k = i++) {
      const a = r[k], b = r[i];
      if ((a[1] > y) !== (b[1] > y)) xs.push(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
    }
    xs.sort((a, b) => a - b);
    for (let q = 0; q + 1 < xs.length; q += 2) {
      const i0 = Math.max(0, Math.floor((xs[q] - ox) / res)), i1 = Math.min(w - 1, Math.floor((xs[q + 1] - ox) / res));
      for (let i = i0; i <= i1; i++) g[j * w + i] = 1;
    }
  }
  // edges (conservative)
  for (const r of rings) for (let i = 0, k = r.length - 1; i < r.length; k = i++) {
    const a = r[k], b = r[i]; const n = Math.ceil(dist(a, b) / (res * 0.25)) + 1;
    for (let t = 0; t <= n; t++) {
      const x = a[0] + (b[0] - a[0]) * t / n, y = a[1] + (b[1] - a[1]) * t / n;
      const ci = Math.floor((x - ox) / res), cj = Math.floor((y - oy) / res);
      if (ci >= 0 && cj >= 0 && ci < w && cj < h) g[cj * w + ci] = 1;
    }
  }
  // dilation (disk radius dil cells)
  let out = g;
  if (dil > 0) {
    out = new Uint8Array(w * h);
    const disk = [];
    for (let dy = -dil; dy <= dil; dy++) for (let dx = -dil; dx <= dil; dx++) if (dx * dx + dy * dy <= dil * dil + dil) disk.push([dx, dy]);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (g[j * w + i]) {
      // only boundary cells need full disk
      const interior = i > 0 && j > 0 && i < w - 1 && j < h - 1 && g[j * w + i - 1] && g[j * w + i + 1] && g[(j - 1) * w + i] && g[(j + 1) * w + i];
      if (interior) { out[j * w + i] = 1; continue; }
      for (const [dx, dy] of disk) { const x = i + dx, y = j + dy; if (x >= 0 && y >= 0 && x < w && y < h) out[y * w + x] = 1; }
    }
  }
  // trim empty rows/cols and build runs
  let minI = w, maxI = -1, minJ = h, maxJ = -1;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (out[j * w + i]) { if (i < minI) minI = i; if (i > maxI) maxI = i; if (j < minJ) minJ = j; if (j > maxJ) maxJ = j; }
  const rows = [];
  for (let j = minJ; j <= maxJ; j++) {
    const runs = []; let s = -1;
    for (let i = minI; i <= maxI + 1; i++) {
      const v = i <= maxI && out[j * w + i];
      if (v && s < 0) s = i; else if (!v && s >= 0) { runs.push(s - minI, i - 1 - minI); s = -1; }
    }
    rows.push(runs);
  }
  return { rows, w: maxI - minI + 1, h: maxJ - minJ + 1, ox: ox + minI * res, oy: oy + minJ * res };
}
VC.nest = function (items, opts, onProgress) {
  const res = opts.res || 2;
  const W = Math.floor((opts.W - 2 * opts.margin) / res), Lc = Math.floor((opts.L - 2 * opts.margin) / res);
  const dil = Math.max(0, Math.ceil((opts.spacing / 2) / res));
  const rots = opts.rotations || [0, 90, 180, 270];
  const prepCache = new Map();
  const prepared = items.map(it => {
    if (it.id != null && prepCache.has(it.id)) return Object.assign({}, prepCache.get(it.id), { it });
    const pr = prepOne(it);
    if (it.id != null) prepCache.set(it.id, pr);
    return pr;
  });
  function prepOne(it) {
    const variants = rots.map(deg => {
      const rr = it.rings.map(r => VC.rotPts(VC.simplify(r, 0.15), deg));
      const ras = rasterize(rr, res, dil);
      return { deg, ras };
    }).filter(v => v.ras.w <= W && v.ras.h <= Lc);
    const a = Math.abs(VC.area(it.rings[0]));
    const bb = VC.bbox(it.rings[0]);
    const cells = variants.length ? variants[0].ras.rows.reduce((t, r) => { for (let k = 0; k < r.length; k += 2) t += r[k + 1] - r[k] + 1; return t; }, 0) : 0;
    return { it, variants, cells, key: Math.max(bb.x1 - bb.x0, bb.y1 - bb.y0) * 0.3 + Math.sqrt(a) };
  }
  const tooBig = prepared.filter(p => !p.variants.length).map(p => p.it.id);
  const order = prepared.filter(p => p.variants.length).sort((a, b) => b.key - a.key);
  const sheets = [];
  function newSheet() {
    const s = { occ: new Uint8Array(W * Lc), pre: new Int32Array((W + 1) * Lc), placements: [], maxY: 0, free: W * Lc };
    sheets.push(s); return s;
  }
  function rowBusy(s, y, x0, x1) { const b = y * (W + 1); return s.pre[b + x1 + 1] - s.pre[b + x0] > 0; }
  // returns -1 if fits, else the next x worth trying
  function fits(s, ras, x, y) {
    for (let r = 0; r < ras.h; r++) {
      const runs = ras.rows[r]; const yy = y + r;
      for (let k = 0; k < runs.length; k += 2) {
        const a = x + runs[k], b = x + runs[k + 1];
        if (rowBusy(s, yy, a, b)) {
          let i = b; const base = yy * W; while (i >= a && !s.occ[base + i]) i--;
          return i - runs[k] + 1;
        }
      }
    }
    return -1;
  }
  function place(s, ras, x, y) {
    for (let r = 0; r < ras.h; r++) {
      const runs = ras.rows[r]; const yy = y + r;
      for (let k = 0; k < runs.length; k += 2) for (let i = x + runs[k]; i <= x + runs[k + 1]; i++) s.occ[yy * W + i] = 1;
      const b = yy * (W + 1); let acc = 0; s.pre[b] = 0;
      for (let i = 0; i < W; i++) { acc += s.occ[yy * W + i]; s.pre[b + i + 1] = acc; }
    }
  }
  function bestOn(s, pr) {
    let best = null;
    if (s.free < pr.cells) return null;
    for (const v of pr.variants) {
      const ras = v.ras;
      const yLimit = best && !opts.score ? Math.min(Lc - ras.h, best.top - ras.h) : Lc - ras.h;
      let found = null;
      // fill mode: occupancy only grows on this sheet, so the first free spot of a variant never moves back
      const y0 = hints ? (v.hy || 0) : 0;
      for (let y = y0; y <= yLimit && !found; y++) {
        for (let x = (hints && y === y0 ? (v.hx || 0) : 0); x <= W - ras.w;) { const nx = fits(s, ras, x, y); if (nx < 0) { found = { x, y }; break; } x = Math.max(x + 1, nx); }
      }
      if (hints) { if (found) { v.hy = found.y; v.hx = found.x; } else if (!best) { v.hy = Math.max(v.hy || 0, Lc); } }
      if (found) {
        const top = found.y + ras.h;
        const sc = opts.score === 'y' ? found.y * 1e6 + found.x : opts.score === 'mix' ? (found.y + top) * 5e5 + found.x : top * 1e6 + found.x;
        if (!best || sc < best.sc) best = { v, x: found.x, y: found.y, top, sc };
      }
    }
    return best;
  }
  let hints = false;
  if (opts.fill) {
    // fill ONE sheet with as many copies as possible (round-robin over the given pieces)
    hints = true;
    const s = newSheet();
    let active = order.slice();
    const maxCopies = opts.maxCopies || 3000;
    let count = 0;
    while (active.length && count < maxCopies) {
      const still = [];
      for (const pr of active) {
        const b = bestOn(s, pr);
        if (b) { commit(s, pr, b); still.push(pr); count++; if (count >= maxCopies) break; }
      }
      active = still;
      if (onProgress) onProgress(Math.min(0.99, 1 - s.free / (W * Lc)));
    }
    if (onProgress) onProgress(1);
    return { sheets: sheets.map(s => ({ placements: s.placements, usedLength: Math.min(opts.L, s.maxY + opts.margin) })), tooBig, fill: true };
  }
  let done = 0;
  for (const pr of order) {
    let placed = false;
    for (const s of sheets) {
      const b = bestOn(s, pr);
      if (b) { commit(s, pr, b); placed = true; break; }
    }
    if (!placed) { const s = newSheet(); const b = bestOn(s, pr); if (b) commit(s, pr, b); else tooBig.push(pr.it.id); }
    done++; if (onProgress) onProgress(done / order.length);
  }
  function commit(s, pr, b) {
    place(s, b.v.ras, b.x, b.y); s.free -= pr.cells;
    // transform: rotate by deg, then translate so that raster origin maps to cell (x,y)
    const tx = opts.margin + b.x * res - b.v.ras.ox, ty = opts.margin + b.y * res - b.v.ras.oy;
    s.placements.push({ id: pr.it.id, deg: b.v.deg, tx, ty });
    s.maxY = Math.max(s.maxY, opts.margin + (b.y + b.v.ras.h) * res);
  }
  return { sheets: sheets.map(s => ({ placements: s.placements, usedLength: Math.min(opts.L, s.maxY + opts.margin) })), tooBig };
};
/* Fill one sheet with as many copies as possible: tries several placement strategies and keeps the best */
VC.fillBest = function (items, opts, onProgress) {
  const base = opts.rotations || [0, 90, 180, 270];
  const rotSets = [base];
  if (base.length === 4) rotSets.push([0, 45, 90, 135, 180, 225, 270, 315]);
  if (base.length === 8) rotSets.push([0, 90, 180, 270]);
  const combos = [];
  for (const rotations of rotSets) for (const score of [undefined, 'y', 'mix']) combos.push({ rotations, score });
  let best = null, k = 0;
  const better = (a, b) => !b || a.n > b.n || (a.n === b.n && a.len < b.len);
  for (const c of combos) {
    const r = VC.nest(items, Object.assign({}, opts, c, { fill: true }));
    const cand = { r, n: r.sheets[0] ? r.sheets[0].placements.length : 0, len: r.sheets[0] ? r.sheets[0].usedLength : 0, c };
    if (better(cand, best)) best = cand;
    k++; if (onProgress) onProgress(k / (combos.length + 1));
  }
  // refine the winning strategy at 1 mm precision when the sheet allows it
  if (best && (opts.res || 2) > 1) {
    const r = VC.nest(items, Object.assign({}, opts, best.c, { fill: true, res: 1 }));
    const cand = { r, n: r.sheets[0] ? r.sheets[0].placements.length : 0, len: r.sheets[0] ? r.sheets[0].usedLength : 0, c: best.c };
    if (better(cand, best)) best = cand;
  }
  if (onProgress) onProgress(1);
  return best.r;
};
/* Normal nesting, trying a few placement strategies; keeps the fewest sheets, then the shortest last sheet */
VC.nestBest = function (items, opts, onProgress) {
  const base = opts.rotations || [0, 90, 180, 270];
  const combos = [{ rotations: base, score: undefined }];
  const extra = items.length <= 400;
  if (extra) {
    combos.push({ rotations: base, score: 'y' }, { rotations: base, score: 'mix' });
    if (base.length === 4) combos.push({ rotations: [0, 45, 90, 135, 180, 225, 270, 315], score: undefined }, { rotations: [0, 45, 90, 135, 180, 225, 270, 315], score: 'y' });
  }
  let best = null;
  combos.forEach((c, k) => {
    const r = VC.nest(items, Object.assign({}, opts, c), p => { if (onProgress) onProgress((k + p) / combos.length); });
    const n = r.sheets.length, last = n ? r.sheets[n - 1].usedLength : 0;
    if (!best || r.tooBig.length < best.r.tooBig.length || (r.tooBig.length === best.r.tooBig.length && (n < best.n || (n === best.n && last < best.last)))) best = { r, n, last };
  });
  if (onProgress) onProgress(1);
  return best.r;
};
VC.xform = function (pts, pl) { const r = VC.rotPts(pts, pl.deg); return r.map(p => [p[0] + pl.tx, p[1] + pl.ty]); };

/* ---------------- DXF writer (R12) ---------------- */
VC.writeDXF = function (layers) {
  // layers: [{name, color, paths:[{pts, closed}]}]
  const o = [];
  const w = (c, v) => { o.push(String(c)); o.push(String(v)); };
  w(0, 'SECTION'); w(2, 'HEADER'); w(9, '$ACADVER'); w(1, 'AC1009'); w(9, '$INSUNITS'); w(70, 4); w(9, '$MEASUREMENT'); w(70, 1); w(0, 'ENDSEC');
  w(0, 'SECTION'); w(2, 'TABLES'); w(0, 'TABLE'); w(2, 'LAYER'); w(70, layers.length);
  for (const L of layers) { w(0, 'LAYER'); w(2, L.name); w(70, 0); w(62, L.color); w(6, 'CONTINUOUS'); }
  w(0, 'ENDTAB'); w(0, 'ENDSEC');
  w(0, 'SECTION'); w(2, 'ENTITIES');
  const f = v => (Math.round(v * 10000) / 10000).toString();
  for (const L of layers) for (const p of L.paths) {
    if (p.pts.length === 2 && !p.closed) {
      w(0, 'LINE'); w(8, L.name); w(62, L.color); w(10, f(p.pts[0][0])); w(20, f(p.pts[0][1])); w(30, 0); w(11, f(p.pts[1][0])); w(21, f(p.pts[1][1])); w(31, 0);
      continue;
    }
    w(0, 'POLYLINE'); w(8, L.name); w(62, L.color); w(66, 1); w(10, 0); w(20, 0); w(30, 0); w(70, p.closed ? 1 : 0);
    for (const q of p.pts) { w(0, 'VERTEX'); w(8, L.name); w(10, f(q[0])); w(20, f(q[1])); w(30, 0); }
    w(0, 'SEQEND'); w(8, L.name);
  }
  w(0, 'ENDSEC'); w(0, 'EOF');
  return o.join('\r\n') + '\r\n';
};

if (typeof module !== 'undefined' && module.exports) module.exports = VC; else root.VC = VC;
})(typeof window !== 'undefined' ? window : globalThis);
