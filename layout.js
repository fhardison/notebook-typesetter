// Markdown -> pages of drawing operations (points, y down from the page top).
// The same operations feed the on-screen preview and the PDF.
const MM = 72 / 25.4, FONTS = {}, wcache = new Map();
const HEB = /[\u0591-\u05F4\uFB1D-\uFB4F]/, IGN = /[\u200B-\u200F\uFE0E\uFE0F\uFEFF\u2060]/;

async function loadFonts(keys) {
  await Promise.all(keys.filter(k => !FONTS[k]).map(async k => {
    const r = await fetch('fonts/' + k + '.ttf');
    if (!r.ok) throw Error('font ' + k);
    const bytes = new Uint8Array(await r.arrayBuffer());
    document.fonts.add(await new FontFace('nb-' + k, bytes.slice().buffer).load());
    FONTS[k] = { bytes, fk: fontkit.create(bytes) };
  }));
}
function shape(f, t) {
  const key = f + '|' + t;
  let v = wcache.get(key);
  if (!v) {
    const fk = FONTS[f].fk, l = fk.layout(t), u = 1000 / fk.unitsPerEm;
    let w = 0; for (const p of l.positions) w += p.xAdvance;
    v = { w: w * u / 1000, l, u };
    if (wcache.size > 60000) wcache.clear();
    wcache.set(key, v);
  }
  return v;
}
const mk = (f, t, s, x = {}) => ({ f, t, s, w: shape(f, t).w * s, ...x });

function buildPages(md, o) {
  const missing = new Set(); let images = 0;
  const W = o.w * MM, H = o.h * MM, fs = o.fs;
  const cw = W - (o.mi + o.mo) * MM, chh = H - (o.mt + o.mb) * MM;
  const ent = document.createElement('textarea');
  const dec = s => /&/.test(s) ? (ent.innerHTML = s.replace(/</g, '&lt;'), ent.value) : s;

  // --- inline tokens -> styled segments
  function inline(toks, st = {}, out = []) {
    let h = { ...st };
    for (const t of toks || []) {
      if (t.type === 'strong') inline(t.tokens, { ...h, b: 1 }, out);
      else if (t.type === 'em') inline(t.tokens, { ...h, i: 1 }, out);
      else if (t.type === 'del') inline(t.tokens, { ...h, del: 1 }, out);
      else if (t.type === 'link') inline(t.tokens, { ...h, u: 1 }, out);
      else if (t.type === 'codespan') out.push({ ...h, code: 1, t: dec(t.text) });
      else if (t.type === 'br') out.push({ br: 1 });
      else if (t.type === 'image') { images++; out.push({ ...h, i: 1, t: t.text ? '[' + dec(t.text) + ']' : '' }); }
      else if (t.type === 'html') {
        const m = /^<(\/?)(sup|sub|u|b|strong|i|em|br|s|del)\b/i.exec(t.raw);
        if (m) {
          const n = m[2].toLowerCase(), k = { strong: 'b', em: 'i', s: 'del' }[n] || n;
          if (k === 'br') out.push({ br: 1 }); else h = { ...h, [k]: m[1] ? st[k] : 1 };
        }
      } else if (t.tokens) inline(t.tokens, h, out);
      else out.push({ ...h, t: dec(t.text ?? t.raw ?? '') });
    }
    return out;
  }
  const face = s => s.code ? 'mon-r' : o.fam + '-' + (s.b ? s.i ? 'bi' : 'b' : s.i ? 'i' : 'r');
  function runs(text, s, size) {
    const base = face(s), z = size * (s.code ? .86 : 1) * (s.sup || s.sub ? .66 : 1);
    const up = s.sup ? size * .34 : s.sub ? -size * .14 : 0, out = [];
    let f = '', buf = '';
    const flush = () => { if (buf) out.push(mk(f, buf, z, { up, u: s.u, del: s.del })); buf = ''; };
    for (const c of text) {
      if (IGN.test(c)) continue;
      const cp = c.codePointAt(0), ok = k => FONTS[k] && FONTS[k].fk.hasGlyphForCodePoint(cp);
      let k = HEB.test(c) ? (s.b ? 'heb-b' : 'heb-r') : /\p{M}/u.test(c) && f && ok(f) ? f : [base, 'ser-r', 'san-r', 'mon-r'].find(ok);
      if (!k) { missing.add(c); continue; }
      if (k !== f) { flush(); f = k; }
      buf += c;
    }
    flush(); return out;
  }
  // --- segments -> words -> lines
  function lines(segs, width, size, opt = {}) {
    const words = []; let cur = [], sp = 0;
    const flush = () => { if (cur.length) { words.push({ r: cur, w: cur.reduce((a, r) => a + r.w, 0), sp }); cur = []; sp = 0; } };
    for (const s of segs) {
      if (s.br) { flush(); words.push({ nl: 1 }); sp = 0; continue; }
      for (const p of s.t.normalize('NFC').split(/([ \t\r\n]+|(?<=[\p{L}\p{N}][-–—/])(?=[\p{L}\p{N}])|(?<=—)(?=\p{L}))/u)) {
        if (p === undefined) continue;
        if (p === '') { flush(); continue; }
        if (/^[ \t\r\n]+$/.test(p)) { flush(); sp = shape(face(s), ' ').w * size * (s.code ? .86 : 1); }
        else cur.push(...runs(p, s, size));
      }
    }
    flush();
    const L = [[]]; let x = 0;
    for (const w of words) {
      if (w.nl) { L.push([]); x = 0; continue; }
      let line = L[L.length - 1];
      if (line.length && x + w.sp + w.w > width + .01) { L.push(line = []); x = 0; }
      if (w.w > width) {              // longer than the whole line: break by character
        for (const r of w.r) for (const c of r.t.match(/\P{M}\p{M}*/gu) || [r.t]) {
          const q = { ...r, t: c, w: shape(r.f, c).w * r.s };
          if (x + q.w > width && L[L.length - 1].length) { L.push([]); x = 0; }
          line = L[L.length - 1];
          const e = line[line.length - 1];
          if (e && e.part === r) { e.r[0].t += c; e.r[0].w = shape(r.f, e.r[0].t).w * r.s; e.w = e.r[0].w; } else line.push({ r: [q], w: q.w, sp: 0, part: r });
          x += q.w;
        }
        continue;
      }
      x += (line.length ? w.sp : 0) + w.w; line.push(w);
    }
    if (L.length > 1 && !L[L.length - 1].length) L.pop();
    const first = segs.map(s => s.t || '').join('').match(/\p{L}/u), rtl = !!first && HEB.test(first[0]);
    return L.map(l => place(l, width, rtl, opt.align));
  }
  // put runs in visual order (Hebrew inside Latin text and the reverse)
  function place(line, width, rtl, align) {
    const it = [];
    line.forEach((w, i) => { if (i && w.sp) it.push({ w: w.sp, d: 'N' }); for (const r of w.r) it.push({ run: r, w: r.w, d: r.f.startsWith('heb') ? 'R' : /[\p{L}\p{N}]/u.test(r.t) ? 'L' : 'N' }); });
    const base = rtl ? 'R' : 'L';
    if (it.some(a => a.d === 'R')) {
      for (let i = 0; i < it.length; i++) if (it[i].d === 'N') {
        let j = i; while (j < it.length && it[j].d === 'N') j++;
        const a = i ? it[i - 1].d : base, b = j < it.length ? it[j].d : base;
        for (; i < j; i++) it[i].d = a === b ? a : base; i--;
      }
      const rev = d => { for (let i = 0; i < it.length; i++) if (it[i].d === d) { let j = i; while (j < it.length && it[j].d === d) j++; it.splice(i, j - i, ...it.slice(i, j).reverse()); i = j; } };
      if (rtl) { rev('L'); it.reverse(); } else rev('R');
      const mir = { '(': ')', ')': '(', '[': ']', ']': '[', '«': '»', '»': '«' };
      for (const a of it) if (a.d === 'R' && a.run && !a.run.f.startsWith('heb')) a.run = mk(a.run.f, [...a.run.t].reverse().map(c => mir[c] || c).join(''), a.run.s, { up: a.run.up });
    }
    const w = it.reduce((a, b) => a + b.w, 0), al = align || (rtl ? 'right' : 'left');
    let x = al === 'right' ? width - w : al === 'center' ? (width - w) / 2 : 0;
    const out = [];
    for (const a of it) { if (a.run) out.push({ x, r: a.run }); x += a.w; }
    out.w = w; return out;
  }
  // --- blocks -> flat list of boxes
  const out = []; let bid = 0;
  const box = (ctx, b) => { out.push({ sp: 0, items: [], rects: [], bars: ctx.bars, ...b }); return out[out.length - 1]; };
  const baseY = (lh, s) => lh / 2 + s * .33;
  function para(segs, ctx, p = {}) {
    const s = p.size || fs, lh = s * (p.lh || o.lh), ls = lines(segs, ctx.w, s, p);
    ls.forEach((l, i) => box(ctx, { h: lh, base: baseY(lh, s), sp: i ? 0 : p.sp ?? fs * .55, keep: p.keep || (ls.length > 1 && (i === 0 || i === ls.length - 2)), items: l.map(a => ({ x: ctx.x + a.x, dy: baseY(lh, s), r: a.r })) }));
  }
  function blocks(toks, ctx, tight) {
    for (const t of toks) {
      const bk = /^\s*(\\(newpage|pagebreak)|<!--\s*(page\s?-?break|newpage)\s*-->)\s*$/i;
      if ((t.type === 'html' || t.type === 'paragraph') && bk.test(t.raw)) { out.push({ brk: 1 }); continue; }
      if (t.type === 'heading') {
        const k = [1.75, 1.35, 1.14, 1, 1, 1][t.depth - 1];
        if (t.depth === 1 && o.h1p) out.push({ brk: 1 });
        para(inline(t.tokens, { b: 1, i: t.depth > 4 }), ctx, { size: fs * k, lh: Math.min(o.lh, 1.18), sp: fs * (t.depth < 3 ? 1.5 : 1.1), keep: 1 });
      } else if (t.type === 'paragraph' || t.type === 'text') para(inline(t.tokens || [t]), ctx, tight ? { sp: fs * .15 } : {});
      else if (t.type === 'html') { const s = dec(t.raw.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, ' ')).trim(); if (s) para([{ t: s }], ctx); }
      else if (t.type === 'hr') box(ctx, { h: fs * 1.2, sp: fs * .3, rects: [{ x: ctx.x + ctx.w * .3, dy: fs * .6, w: ctx.w * .4, h: .6, c: '#111111' }] });
      else if (t.type === 'blockquote') blocks(t.tokens, { ...ctx, x: ctx.x + fs, w: ctx.w - fs, bars: [...ctx.bars, { id: ++bid, x: ctx.x + fs * .15 }] });
      else if (t.type === 'code') {
        const s = fs * .82, lh = s * 1.35, pad = fs * .4, n = Math.max(4, Math.floor((ctx.w - 2 * pad) / (shape('mon-r', 'x').w * s) + .001)), L = [];
        for (const l of t.text.normalize('NFC').replace(/\t/g, '  ').split('\n')) for (let i = 0, c = [...l]; i === 0 || i < c.length; i += n) L.push(c.slice(i, i + n).join(''));
        L.forEach((l, i) => {
          const a = i ? 0 : pad, h = lh + a + (i === L.length - 1 ? pad : 0); let x = ctx.x + pad; const items = [];
          for (const r of runs(l, { code: 1 }, s / .86)) { items.push({ x, dy: a + baseY(lh, s), r }); x += r.w; }
          box(ctx, { h, sp: i ? 0 : fs * .6, items, base: a + baseY(lh, s), rects: [{ x: ctx.x, dy: 0, w: ctx.w, h: h + (i < L.length - 1 ? .3 : 0), c: '#eeeeee' }] });
        });
      } else if (t.type === 'list') {
        const mark = i => t.ordered ? (+t.start || 1) + i + '.' : '•';
        const ind = Math.max(fs * 1.25, t.ordered ? shape(o.fam + '-r', mark(t.items.length - 1)).w * fs + fs * .45 : 0);
        t.items.forEach((it, i) => {
          const at = out.length, c = { ...ctx, x: ctx.x + ind, w: ctx.w - ind, li: 1 };
          blocks(it.tokens.filter(k => k.type !== 'checkbox'), c, !t.loose);
          if (at === out.length) para([{ t: '' }], c);
          const b = out[at]; if (b.brk) return;
          b.sp = i ? t.loose ? fs * .5 : fs * .15 : ctx.li ? fs * .15 : fs * .5;
          if (it.task) {
            const z = fs * .68, y = b.base - z * .95, X = ctx.x + fs * .1, e = .6;
            b.rects.push({ x: X, dy: y, w: z, h: e, c: '#111111' }, { x: X, dy: y + z - e, w: z, h: e, c: '#111111' }, { x: X, dy: y, w: e, h: z, c: '#111111' }, { x: X + z - e, dy: y, w: e, h: z, c: '#111111' });
            if (it.checked) b.rects.push({ x: X + z * .25, dy: y + z * .25, w: z * .5, h: z * .5, c: '#111111' });
          } else { const r = mk(o.fam + '-r', mark(i), fs); b.items.push({ x: ctx.x + (t.ordered ? ind - fs * .45 - r.w : fs * .2), dy: b.base, r }); }
        });
      } else if (t.type === 'table') table(t, ctx);
    }
  }
  function table(t, ctx) {
    const s = fs * .9, g = fs * .7, n = t.header.length, rows = [t.header, ...t.rows], lh = s * Math.min(o.lh, 1.3), av = ctx.w - g * (n - 1);
    const segs = rows.map((r, ri) => r.map(c => inline(c.tokens, ri ? {} : { b: 1 })));
    const mx = Array(n).fill(0), mn = Array(n).fill(0);
    for (const r of segs) r.forEach((c, i) => {
      mx[i] = Math.max(mx[i], ...lines(c, 1e5, s, { align: 'left' }).map(l => l.w));
      for (const q of c) if (q.t) for (const w of q.t.split(/\s+/)) mn[i] = Math.max(mn[i], runs(w, q, s).reduce((a, r) => a + r.w, 0));
    });
    const sum = a => a.reduce((x, y) => x + y, 0); let ws;
    if (sum(mx) <= av) ws = mx; else if (sum(mn) >= av) ws = mn.map(v => v / sum(mn) * av);
    else { const k = (av - sum(mn)) / (sum(mx) - sum(mn)); ws = mn.map((v, i) => v + (mx[i] - v) * k); }
    const tw = sum(ws) + g * (n - 1), p = s * .22;
    segs.forEach((r, ri) => {
      const cs = r.map((c, i) => lines(c, ws[i] + .1, s, { align: t.align[i] || undefined })), m = Math.max(...cs.map(c => c.length));
      for (let k = 0; k < m; k++) {
        const items = []; let x = ctx.x; const a = k ? 0 : p, h = lh + a + (k === m - 1 ? p : 0);
        cs.forEach((c, i) => { for (const q of c[k] || []) items.push({ x: x + q.x, dy: a + baseY(lh, s), r: q.r }); x += ws[i] + g; });
        box(ctx, { h, sp: ri || k ? 0 : fs * .6, items, keep: ri === 0 || k < m - 1, rects: k === m - 1 ? [{ x: ctx.x, dy: h - .3, w: tw, h: ri ? .35 : .9, c: ri ? '#999999' : '#111111' }] : [] });
      }
    });
  }
  blocks(marked.lexer(md.replace(/^\uFEFF?---\n[\s\S]*?\n---\n/, '').replace(/^\\(newpage|pagebreak)\s*$/gm, '\n<!-- pagebreak -->\n'), { gfm: true }), { x: 0, w: cw, bars: [] });

  // --- boxes -> pages, keeping headings with text and avoiding single stranded lines
  const pages = []; let pg = null, y = 0, prev = null;
  const fresh = () => { pages.push(pg = { ops: [] }); y = 0; prev = null; };
  const put = b => {
    let sp = y ? b.sp : 0;
    if (pg && y && y + sp + b.h > chh + .5) { fresh(); sp = 0; }
    if (!pg) fresh();
    const top = y + sp, L = (pages.length % 2 ? o.mi : o.mo) * MM, T = o.mt * MM;
    for (const q of b.bars || []) { const joined = prev && prev.bars?.some(a => a.id === q.id); pg.ops.push({ x: L + q.x, y: T + top - (joined ? sp : 0), w: 1.2, h: b.h + (joined ? sp : 0), c: '#777777' }); }
    for (const q of b.rects) pg.ops.push({ x: L + q.x, y: T + top + q.dy, w: q.w, h: q.h, c: q.c });
    for (const q of b.items) {
      const X = L + q.x, Y = T + top + q.dy;
      pg.ops.push({ x: X, y: Y - (q.r.up || 0), r: q.r });
      if (q.r.u) pg.ops.push({ x: X, y: Y + q.r.s * .13, w: q.r.w, h: .4, c: '#111111' });
      if (q.r.del) pg.ops.push({ x: X, y: Y - q.r.s * .27, w: q.r.w, h: .5, c: '#111111' });
    }
    y = top + b.h; prev = b;
  };
  for (let i = 0; i < out.length;) {
    if (out[i].brk) { if (pg && y) pg = null, y = 0; i++; continue; }
    let j = i, h = y ? out[i].sp + out[i].h : out[i].h;
    while (out[j].keep && out[j + 1] && !out[j + 1].brk) { j++; h += out[j].sp + out[j].h; }
    if (pg && y && y + h > chh + .5 && h <= chh) fresh();
    for (; i <= j; i++) put(out[i]);
  }
  if (!pages.length) fresh();
  const text = pages.length;
  return { pages, text, missing: [...missing], images, W, H };
}
function notePage(o, n) {
  const W = o.w * MM, H = o.h * MM, ops = [], L = (n % 2 ? o.mi : o.mo) * MM, R = W - (n % 2 ? o.mo : o.mi) * MM, T = o.mt * MM, B = H - o.mb * MM, c = '#a8a8a8';
  const g = (o.pat === 'lines' ? 6 : 5) * MM;
  const nx = Math.floor((R - L) / g + .001), ny = Math.floor((B - T) / g + .001), ox = L + (R - L - nx * g) / 2;
  if (o.pat === 'lines') for (let i = 1; i <= ny; i++) ops.push({ x: L, y: T + i * g, w: R - L, h: .4, c });
  if (o.pat === 'grid') { for (let i = 0; i <= ny; i++) ops.push({ x: ox, y: T + i * g, w: nx * g + .3, h: .3, c }); for (let i = 0; i <= nx; i++) ops.push({ x: ox + i * g, y: T, w: .3, h: ny * g, c }); }
  if (o.pat === 'dots') for (let i = 0; i <= ny; i++) for (let j = 0; j <= nx; j++) ops.push({ x: ox + j * g - .35, y: T + i * g - .35, w: .7, h: .7, c });
  return { ops, note: 1 };
}
function number(pg, n, o) {
  if (o.pn === 'none' || o.mb < 3) return;
  const s = Math.min(8, o.fs * .85), r = mk(o.fam + '-r', String(n), s), W = o.w * MM, odd = n % 2;
  const L = (odd ? o.mi : o.mo) * MM, R = W - (odd ? o.mo : o.mi) * MM;
  pg.ops.push({ x: o.pn === 'center' ? (L + R - r.w) / 2 : odd ? R - r.w : L, y: (o.h - o.mb * .5) * MM + s * .33, r });
}

// --- imposition: which notebook page goes where on the printer paper
function impose(count, o, paper) {
  const book = o.mode === 'booklet', cw = o.w * (book ? 2 : 1), ch = o.h, per = book ? 4 : 2;
  const best = [[paper.w, paper.h], [paper.h, paper.w]].map(([W, H]) => { const c = Math.floor((W + .6) / cw), r = Math.floor((H + .6) / ch); return { W, H, c, r, k: c * r, m: Math.min(W - c * cw, H - r * ch) }; }).sort((a, b) => b.k - a.k || b.m - a.m)[0];
  if (!best.k) return { fits: false, cw, ch };
  const leaves = [], total = Math.ceil(count / per);
  if (book) {
    const S = o.sig || total;
    for (let a = 0; a < total; a += S) { const n = Math.min(S, total - a), N = n * 4, p = a * 4; for (let i = 0; i < n; i++) leaves.push({ f: [p + N - 2 * i, p + 2 * i + 1], b: [p + 2 * i + 2, p + N - 2 * i - 1] }); }
  } else for (let i = 0; i < total; i++) leaves.push({ f: [2 * i + 1], b: [2 * i + 2] });
  const { W, H, c, r, k } = best, sheets = o.rep ? total : Math.ceil(total / k), mid = o.pos === 'center', wx = Math.max(0, W - c * cw), wy = Math.max(0, H - r * ch), x0 = mid ? (W - c * cw) / 2 : 0, y0 = mid ? (H - r * ch) / 2 : 0;
  // Backs mirror the fronts left to right, so they line up when the sheet turns like a book page.
  // o.bk 'turn' rotates them for a printer that turns the sheet over its other edge.
  const rot = o.bk === 'turn', edge = (H >= W) !== rot ? 'long' : 'short', sides = [];
  const len = 5, gap = 1.2;
  function marksFor(X0) {          // [x1,y1,x2,y2,dashed]
    const m = [], xs = [...Array(c + 1).keys()].map(i => X0 + i * cw), ys = [...Array(r + 1).keys()].map(i => y0 + i * ch), folds = book ? xs.slice(0, c).map(x => x + o.w) : [];
    const top = y0, bot = H - y0 - r * ch, lft = X0, rgt = W - X0 - c * cw;
    // centered: short ticks. Corner: lines run right across the strip that gets cut off.
    const T = w => mid ? Math.min(len, w - gap) : w - gap;
    const V = (x, d) => { if (top > gap + .8) m.push([x, top - gap - (d ? Math.min(len, top - gap) : T(top)), x, top - gap, d]); if (bot > gap + .8) m.push([x, H - bot + gap, x, H - bot + gap + (d ? Math.min(len, bot - gap) : T(bot)), d]); };
    const Hz = y => { if (lft > gap + .8) m.push([lft - gap - T(lft), y, lft - gap, y]); if (rgt > gap + .8) m.push([W - rgt + gap, y, W - rgt + gap + T(rgt), y]); };
    // No strip to cut off on either side: mark the cut with short ticks inside the page edges.
    const room = w => w > gap + .8, tick = 7;
    if (!room(top) && !room(bot)) xs.forEach(x => { if (x > .5 && x < W - .5) m.push([x, 0, x, tick], [x, H - tick, x, H]); });
    if (!room(lft) && !room(rgt)) ys.forEach(y => { if (y > .5 && y < H - .5) m.push([0, y, tick, y], [W - tick, y, W, y]); });
    xs.forEach(x => { if (x > .5 && x < W - .5) V(x); }); ys.forEach(y => { if (y > .5 && y < H - .5) Hz(y); }); folds.forEach(x => V(x, 1));
    if (!mid) { const e = .1; if (wx > 1) { const x = lft > rgt ? lft - e : W - rgt + e; m.push([x, 0, x, H]); } if (wy > 1) m.push([0, H - bot + e, W, H - bot + e]); }
    return m;
  }
  for (let j = 0; j < sheets; j++) for (const side of ['f', 'b']) {
    const cells = [], X0 = side === 'f' ? x0 : W - c * cw - x0;
    for (let s = 0; s < k; s++) {
      const leaf = leaves[o.rep ? j : s * sheets + j]; if (!leaf) continue;
      const R = Math.floor(s / c), C = side === 'f' ? s % c : c - 1 - s % c;
      leaf[side].forEach((n, i) => cells.push({ n, x: X0 + C * cw + i * o.w, y: y0 + R * ch }));
    }
    sides.push({ cells, marks: marksFor(X0), rot: side === 'b' && rot, sheet: j + 1, side });
  }
  return { fits: true, W, H, c, r, k, x0, y0, wx, wy, edge, sides, sheets, total, sigs: book && o.sig ? Math.ceil(total / o.sig) : 1 };
}
