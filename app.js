{
const $ = i => document.getElementById(i), KEY = 'pocket-press-1';
const SIZES = [['tn', "Traveler's", 110, 210], ['pp', 'Passport', 89, 124], ['fn', 'Field Notes', 88.9, 139.7, '3.5 × 5.5 in'], ['ql', 'Quarter letter', 107.95, 139.7, '4.25 × 5.5 in'], ['a6', 'A6', 105, 148], ['pk', 'Pocket', 90, 140], ['wk', 'Weeks', 95, 188], ['ps', 'Personal', 95, 171], ['ix', 'Index card', 76.2, 127, '3 × 5 in'], ['a5', 'A5', 148, 210], ['cu', 'Custom', 100, 160, 'Your size']];
const PAPERS = [['letter', 'US Letter', 215.9, 279.4], ['a4', 'A4', 210, 297], ['legal', 'US Legal', 215.9, 355.6], ['tabloid', 'Tabloid 11 × 17', 279.4, 431.8], ['a3', 'A3', 297, 420], ['a5', 'A5', 148, 210]];
const SAMPLE = `# Pocket guide

This sample shows what works. Replace it with your own markdown.

## Before you go

- [x] Passport and one copy
- [ ] Cash in small bills
- [ ] Pen that does not leak
  - and a spare refill

## Phrases

| English | Indonesian |
|---|---|
| Good morning | Selamat pagi |
| Thank you | Terima kasih |
| How much is this? | Berapa harganya? |

> Quotes, **bold**, *italic*, ~~struck~~ and \`code\` all print.

## Greek and Hebrew

<sup>1</sup> Ἐν ἀρχῇ ἦν ὁ λόγος, καὶ ὁ λόγος ἦν πρὸς τὸν θεόν, καὶ θεὸς ἦν ὁ λόγος.

בְּרֵאשִׁית בָּרָא אֱלֹהִים אֵת הַשָּׁמַיִם וְאֵת הָאָרֶץ׃

\\newpage

## Day one

1. Drop bags at the guesthouse
2. Walk to the market before it gets hot
3. Write down three new words

---

A line with only \`\\newpage\` starts a new page, as it did above this heading.
`;
const DEF = { size: 'tn', mode: 'single', paper: 'letter', bk: 'up', pos: 'edge', sig: '0', rep: false, cw: 100, ch: 160, cu: 'mm', fam: 'ser', fs: 9.5, lh: 1.35, mi: 11, mo: 8, mt: 9, mb: 12, pn: 'center', xp: 0, pat: 'dots', h1p: false };
const IDS = Object.keys(DEF).filter(k => k !== 'size' && k !== 'mode');
$('sizes').innerHTML = SIZES.map(([id, n, w, h, l]) => `<label><input type="radio" name="size" id="s-${id}" value="${id}"><i style="width:${w * .5}px;height:${h * .5}px"></i><span><b>${n}</b><small>${l || w + ' × ' + h + ' mm'}</small></span></label>`).join('');
$('paper').innerHTML = PAPERS.map(p => `<option value="${p[0]}">${p[1]}</option>`).join('');
const radio = n => document.querySelector(`input[name=${n}]:checked`)?.value;
const read = () => { const s = { size: radio('size'), mode: radio('mode') }; for (const k of IDS) s[k] = $(k).type === 'checkbox' ? $(k).checked : $(k).value; return s; };
const write = s => { s = { ...DEF, ...s }; ($('s-' + s.size) || $('s-tn')).checked = true; for (const r of document.getElementsByName('mode')) r.checked = r.value === s.mode; for (const k of IDS) $(k).type === 'checkbox' ? $(k).checked = s[k] : $(k).value = s[k]; };
let view = 'pages', cur = null, seq = 0, timer, io;

function options() {
  const s = read(), num = (k, a, b) => { const v = parseFloat(s[k]); return Math.min(b, Math.max(a, isFinite(v) ? v : +DEF[k])); };
  let [, , w, h] = SIZES.find(z => z[0] === s.size);
  if (s.size === 'cu') { const u = s.cu === 'in' ? 25.4 : 1; w = Math.min(500, Math.max(40, (parseFloat(s.cw) || 100) * u)); h = Math.min(700, Math.max(40, (parseFloat(s.ch) || 160) * u)); }
  const o = { ...s, w, h, fs: num('fs', 5, 18), lh: num('lh', 1, 2.5), sig: +s.sig, xp: Math.round(num('xp', 0, 200)) };
  for (const k of ['mi', 'mo', 'mt', 'mb']) o[k] = num(k, 0, 60);
  let f = Math.min(1, (w - 25) / (o.mi + o.mo || 1)); o.mi *= f; o.mo *= f;
  f = Math.min(1, (h - 25) / (o.mt + o.mb || 1)); o.mt *= f; o.mb *= f;
  return o;
}
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const R = v => +v.toFixed(2);
const svgOps = p => p.ops.map(q => q.r ? `<text x="${R(q.x)}" y="${R(q.y)}" font-size="${R(q.r.s)}" font-family="nb-${q.r.f}"${q.r.f[0] === 'h' ? ' direction="rtl" text-anchor="end"' : ''}>${esc(q.r.t)}</text>` : `<rect x="${R(q.x)}" y="${R(q.y)}" width="${R(q.w)}" height="${R(q.h)}" fill="${q.c}"/>`).join('');

async function render() {
  const my = ++seq, o = options(), md = $('md').value;
  $('custom').hidden = o.size !== 'cu'; $('paperbox').hidden = o.mode === 'single'; $('view').hidden = o.mode === 'single'; $('sigl').hidden = o.mode !== 'booklet';
  const need = ['ser-r', 'mon-r', ...['r', 'b', 'i', 'bi'].map(x => o.fam + '-' + x)];
  if (/[\u0591-\u05F4\uFB1D-\uFB4F]/.test(md)) need.push('heb-r', 'heb-b');
  try { await loadFonts([...new Set(need)]); } catch (e) { $('stat').textContent = 'The fonts did not load. Check your connection and reload.'; return; }
  if (my !== seq) return;
  const d = buildPages(md, o), P = d.pages;
  for (let i = 0; i < o.xp; i++) P.push(notePage(o, P.length + 1));
  const before = P.length, q = o.mode === 'booklet' ? 4 : o.mode === 'cut' ? 2 : 1;
  while (P.length % q) P.push(notePage(o, P.length + 1));
  P.forEach((p, i) => number(p, i + 1, o));
  const paper = PAPERS.find(p => p[0] === o.paper), imp = o.mode === 'single' ? null : impose(P.length, o, { w: paper[2], h: paper[3] });
  $('repl').hidden = !(imp && imp.k > 1);
  cur = { o, P, imp, W: d.W, H: d.H };
  const pl = (n, s) => n + ' ' + s + (n === 1 ? '' : 's');
  const bad = imp && !imp.fits;
  $('stat').textContent = bad ? 'Does not fit this paper' : pl(P.length, 'page') + (imp ? ' on ' + pl(imp.sheets, 'sheet') + ' of ' + paper[1] : ' at ' + R(o.w) + ' × ' + R(o.h) + ' mm');
  const m = [];
  if (bad) m.push(`This needs ${R(imp.cw)} × ${R(imp.ch)} mm of paper, which is larger than ${paper[1]}. Choose a bigger paper or a smaller notebook.`);
  if (imp && !bad && o.pos === 'edge' && Math.min(o.mo, o.mt, o.mb) < 6) m.push('Some printers cannot print within 6 mm of the paper edge. Use margins of 6 mm or more, or center the pages on the paper.');
  if (P.length > before && !bad) m.push(`${pl(P.length - before, 'page')} added at the end to fill the last sheet.`);
  if (d.missing.length) m.push(`Left out, because these fonts do not have them: ${d.missing.slice(0, 20).join(' ')}`);
  if (d.images) m.push(`Images are not printed. ${d.images === 1 ? 'Its description appears' : 'Their descriptions appear'} instead.`);
  $('msg').textContent = m.join(' ');
  $('save').disabled = bad;
  draw(); steps(paper);
}
function draw() {
  if (!cur) return;
  const { o, P, imp, W, H } = cur, box = $('pages'), avail = box.clientWidth, figs = [];
  const sheets = imp && imp.fits && view === 'sheets';
  $('v1').setAttribute('aria-pressed', !sheets); $('v2').setAttribute('aria-pressed', !!sheets);
  if (sheets) {
    const w = imp.W * MM, h = imp.H * MM, k = Math.min(1, 400 / h, (avail - 4) / w);
    for (const s of imp.sides) figs.push([`Sheet ${s.sheet}, ${s.side === 'f' ? 'front' : 'back'}`, [[w, h, k, () => {
      const g = s.cells.map(c => `<g transform="translate(${R(c.x * MM)} ${R(c.y * MM)})"><rect width="${R(W)}" height="${R(H)}" fill="none" stroke="#1d3fb8" stroke-width=".7" stroke-dasharray="3 3" opacity=".5"/>${svgOps(P[c.n - 1])}</g>`).join('') + s.marks.map(a => `<path d="M${R(a[0] * MM)} ${R(a[1] * MM)}L${R(a[2] * MM)} ${R(a[3] * MM)}" stroke="#111" stroke-width=".7"${a[4] ? ' stroke-dasharray="2 2"' : ''}/>`).join('');
      return s.rot ? `<g transform="rotate(180 ${R(w / 2)} ${R(h / 2)})">${g}</g>` : g;
    }]]]);
  } else {
    const spread = o.mode === 'booklet', k = Math.min(1.35, 460 / H, (avail - 4) / (W * (spread ? 2 : 1)));
    const one = i => [W, H, k, () => svgOps(P[i])];
    if (spread) { figs.push(['Page 1', [one(0)]]); for (let i = 1; i < P.length; i += 2) figs.push(P[i + 1] ? [`Pages ${i + 1}–${i + 2}`, [one(i), one(i + 1)]] : [`Page ${i + 1}`, [one(i)]]); }
    else P.forEach((p, i) => figs.push([`Page ${i + 1}`, [one(i)]]));
  }
  io?.disconnect();
  io = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { io.unobserve(e.target); e.target.innerHTML = e.target.make(); } }, { root: null, rootMargin: '500px' });
  const sx = box.scrollLeft, fr = document.createDocumentFragment();
  for (const [cap, parts] of figs) {
    const f = document.createElement('figure'), s = document.createElement('div'), c = document.createElement('figcaption'); s.className = 's'; c.textContent = cap;
    for (const [w, h, k, make] of parts) { const v = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); v.setAttribute('viewBox', `0 0 ${R(w)} ${R(h)}`); v.setAttribute('width', R(w * k)); v.setAttribute('height', R(h * k)); v.make = make; s.append(v); io.observe(v); }
    f.append(s, c); fr.append(f);
  }
  box.replaceChildren(fr); box.scrollLeft = sx;
}
function steps(paper) {
  const { o, imp } = cur; let L;
  if (!imp) L = ['In the print dialog choose “Actual size” or 100%, and set the paper size to match the notebook page.', 'If your printer cannot take paper this small, use “Fold-up booklet” or “Loose pages to cut” instead.'];
  else if (!imp.fits) L = [];
  else {
    const book = o.mode === 'booklet', nc = (imp.wx > .8) + (imp.wy > .8), trim = nc > 0, edges = o.pos === 'center' ? 'trimming all the outside edges' : imp.wx > .8 && imp.wy > .8 ? 'trimming the right side and the bottom' : imp.wx > .8 ? 'trimming the right side' : 'trimming the bottom';
    L = [`Print on ${paper[1]}, ${imp.W > imp.H ? 'landscape' : 'portrait'}, at “Actual size” or 100%.`, `Turn on two-sided printing and choose “flip on ${imp.edge} edge”. Try one sheet first. If the back comes out upside down, choose “Turned upside down” under “Back sides” on this page.`];
    if (imp.k > 1) L.push(`Keep the sheets stacked with sheet 1 on top and cut at the solid marks into ${imp.k} piles${trim ? ', ' + edges + ' as you go' : ''}.`, o.rep ? 'Each pile is one complete copy.' : `Put the piles together without turning them over: the top${imp.c > 1 ? '-left' : ''} pile stays on top and each next pile goes under it${imp.c > 1 ? ', reading left to right and down' : ''}.`);
    else if (trim) L.push('With the fronts facing you, cut at the solid lines, ' + edges + '.');
    if (book) L.push(imp.sigs > 1 ? `Count off groups of ${o.sig} sheets from the top. Fold each in half with its lowest page number on the outside, then sew or staple the groups in order.` : 'Fold the stack in half with page 1 on the outside, then staple or sew along the fold.', 'If the inner sheets stick out at the open edge, trim that edge once it is folded.');
  }
  $('how').innerHTML = L.length ? `<h2>${o.mode === 'booklet' ? 'Print, cut and fold' : o.mode === 'cut' ? 'Print and cut' : 'Print it'}</h2><ol>${L.map(x => `<li>${x}</li>`).join('')}</ol>` : '';
}

// --- PDF
const n = v => +v.toFixed(3) + '';
const rgb = c => [1, 3, 5].map(i => n(parseInt(c.slice(i, i + 2), 16) / 255)).join(' ');
function glyphs(q, H) {
  const { l, u } = shape(q.r.f, q.r.t), fk = FONTS[q.r.f].fk; let s = `BT 0 g /${q.r.f} ${n(q.r.s)} Tf ${n(q.x)} ${n(H - q.y)} Td [`, adj = 0, rise = 0;
  l.glyphs.forEach((g, i) => {
    const p = l.positions[i], xo = p.xOffset * u, yo = p.yOffset * u, cp = g.codePoints[0];
    const w = cp !== undefined && fk.glyphForCodePoint(cp).id === g.id ? g.advanceWidth * u : 1000;
    if (Math.abs(yo - rise) > .01) { s += `] TJ ${n(yo / 1000 * q.r.s)} Ts [`; rise = yo; }
    adj -= xo; if (Math.abs(adj) > .01) s += n(adj); s += `<${g.id.toString(16).padStart(4, '0')}>`;
    adj = w + xo - p.xAdvance * u;
  });
  return s + `] TJ ${rise ? '0 Ts ' : ''}ET\n`;
}
const pdfOps = (p, H) => p.ops.map(q => q.r ? glyphs(q, H) : `${rgb(q.c)} rg ${n(q.x)} ${n(H - q.y - q.h)} ${n(q.w)} ${n(q.h)} re f\n`).join('');
async function makePDF() {
  const { o, P, imp, W, H } = cur, L = PDFLib, pdf = await L.PDFDocument.create(); pdf.registerFontkit(fontkit);
  const used = [...new Set(P.flatMap(p => p.ops.filter(q => q.r).map(q => q.r.f)))], ref = {};
  for (const f of used) ref[f] = (await pdf.embedFont(FONTS[f].bytes, { subset: false })).ref;
  pdf.setTitle(title()); pdf.setCreator('Pocket notebook press');
  const add = (w, h, s) => { const pg = pdf.addPage([w, h]); for (const f of used) pg.node.setFontDictionary(L.PDFName.of(f), ref[f]); pg.node.set(L.PDFName.of('Contents'), pdf.context.register(pdf.context.flateStream(s))); };
  const cache = P.map(p => pdfOps(p, H));
  if (!imp) cache.forEach(s => add(W, H, s));
  else for (const s of imp.sides) {
    const w = imp.W * MM, h = imp.H * MM; let t = s.rot ? `-1 0 0 -1 ${n(w)} ${n(h)} cm\n` : '';
    for (const c of s.cells) t += `q 1 0 0 1 ${n(c.x * MM)} ${n(h - (c.y + o.h) * MM)} cm 0 0 ${n(W)} ${n(H)} re W n\n${cache[c.n - 1]}Q\n`;
    t += '0 G 0.4 w\n' + s.marks.map(a => `${a[4] ? '[2 2]' : '[]'} 0 d ${n(a[0] * MM)} ${n(h - a[1] * MM)} m ${n(a[2] * MM)} ${n(h - a[3] * MM)} l S\n`).join('');
    add(w, h, t);
  }
  pdf.catalog.getOrCreateViewerPreferences().setPrintScaling(L.PrintScaling.None);
  return pdf.save();
}
const title = () => ($('md').value.match(/^#{1,6}\s+(.+)$/m)?.[1] || 'Notebook').replace(/<[^>]*>|[*_`~\[\]]/g, '').trim();
async function save() {
  const b = $('save'), was = $('stat').textContent; b.disabled = true; b.textContent = 'Making PDF…';
  try {
    await render(); if (!cur || (cur.imp && !cur.imp.fits)) return;
    const data = new Blob([await makePDF()], { type: 'application/pdf' });
    const name = (title().replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 60) || 'Notebook') + ' ' + SIZES.find(s => s[0] === cur.o.size)[1].replace(/'/g, '') + { single: '', booklet: ' booklet', cut: ' cut sheets' }[cur.o.mode] + '.pdf';
    const d = window.claude?.use ? await window.claude.use('downloads') : null;
    if (d) await d.save({ filename: name, data });
    else if (window.claude?.use) $('msg').textContent = 'Saving files is not available in this view. Open this page in a browser and sign in to Claude.';
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(data); a.download = name; a.click(); }
  } catch (e) { if (e?.code !== 'declined') $('msg').textContent = e?.code === 'host_unavailable' ? 'This app cannot save files. Open the page in a browser instead.' : 'The PDF was not saved. Try again in a moment.'; console.error(e); }
  finally { b.textContent = 'Save PDF'; b.disabled = !!(cur?.imp && !cur.imp.fits); }
}

const state = () => ({ md: $('md').value, s: read() });
const changed = () => { clearTimeout(timer); timer = setTimeout(render, 220); try { localStorage.setItem(KEY, JSON.stringify(state())); } catch {} window.claude?.hot?.snapshot?.(state); };
const insert = t => { const m = $('md'); m.focus(); if (!document.execCommand('insertText', false, t)) { m.setRangeText(t, m.selectionStart, m.selectionEnd, 'end'); changed(); } };
document.addEventListener('input', e => { if (e.target.id !== 'file') changed(); });
$('brk').onclick = () => insert('\n\n\\newpage\n\n');
$('open').onclick = () => $('file').click();
const take = async f => { if (!f) return; const t = await f.text(); $('md').select(); insert(t); $('md').scrollTop = 0; };
$('file').onchange = e => { take(e.target.files[0]); e.target.value = ''; };
$('md').ondragover = e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); };
$('md').ondrop = e => { if (e.dataTransfer.files[0]) { e.preventDefault(); take(e.dataTransfer.files[0]); } };
$('v1').onclick = () => { view = 'pages'; draw(); }; $('v2').onclick = () => { view = 'sheets'; draw(); };
$('save').onclick = save;
if (innerWidth < 900) document.querySelector('details').open = false;
let lastW = 0; const ro = new ResizeObserver(() => { const w = $('pages').clientWidth; if (Math.abs(w - lastW) > 2) { lastW = w; draw(); } }); ro.observe($('pages'));
const start = d => { let v = d; if (!v?.s) try { v = JSON.parse(localStorage.getItem(KEY)); } catch {} write(v?.s || {}); $('md').value = v?.md ?? SAMPLE; render(); };
const hot = window.claude?.hot; hot?.ready ? hot.ready(start) : start(hot?.data);
}
