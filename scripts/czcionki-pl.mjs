// Małe pliki czcionek z polskimi literami (i kursywą haseł) dla src/fonts. Bez bibliotek: WOFF2 -> tabele -> WOFF2.
// Po co: każdy krój ma plik "latin-ext" (Fraunces 59 i 71 KB, Hanken 20 KB), a strona potrzebuje z niego tylko 16 liter
// (ą ć ę ł ń ś ź ż i wielkie). Kursywa Fraunces latin (82 KB) służy tylko hasłom sceny z literami.
// Podzbiór zachowuje numery glifów: niepotrzebne glify są puste (glyf i gvar), a GSUB, GPOS, HVAR i cmap zostają bez zmian,
// więc kształty, kerning i osie (opsz, wght) są dokładnie te same co w pełnym pliku (sprawdzone porównaniem zrzutów piksel w piksel).
// Źródła to pełne pliki krojów (lista `wyjscie` niżej), więc małe pliki są zawsze z tej samej wersji kroju co reszta tekstu.
// Po podmianie kroju w src/fonts: node scripts/czcionki-pl.mjs (zapisuje małe pliki), potem nowe SHA-256 do PRZYPIETE.
// node scripts/czcionki-pl.mjs --sprawdz: tylko sprawdza (część `npm run sprawdz`): SHA-256 przypiętych plików i zgodność
// małych plików ze źródłami. Budowa nie pobiera krojów z sieci, więc to, co tu przypięte, jest dokładnie tym, co dostaje strona.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const PL = [0x104, 0x105, 0x106, 0x107, 0x118, 0x119, 0x141, 0x142, 0x143, 0x144, 0x15a, 0x15b, 0x179, 0x17a, 0x17b, 0x17c];
/* znaki haseł w kursywie (src/i18n/kino.ts, część b, pl/en/it): spacja, kropka, a-z, è; polskie litery bierze plik PL */
const KURSYWA = [0x20, 0x2e, ...Array.from({ length: 26 }, (_, i) => 0x61 + i), 0xe8];

/* znane tabele WOFF2 (indeks = numer w katalogu), każda nazwa ma dokładnie 4 znaki */
const TAGI = "cmap,head,hhea,hmtx,maxp,name,OS/2,post,cvt ,fpgm,glyf,loca,prep,CFF ,VORG,EBDT,EBLC,gasp,hdmx,kern,LTSH,PCLT,VDMX,vhea,vmtx,BASE,GDEF,GPOS,GSUB,EBSC,JSTF,MATH,CBDT,CBLC,COLR,CPAL,SVG ,sbix,acnt,avar,bdat,bloc,bsln,cvar,fdsc,feat,fmtx,fvar,gvar,hsty,just,lcar,mort,morx,opbd,prop,trak,Zapf,Silf,Glat,Gloc,Feat,Sill".split(",");

class Czytnik {
  constructor(b, o = 0) {
    this.b = b;
    this.o = o;
  }
  u8() {
    return this.b[this.o++];
  }
  u16() {
    const v = this.b.readUInt16BE(this.o);
    this.o += 2;
    return v;
  }
  i16() {
    const v = this.b.readInt16BE(this.o);
    this.o += 2;
    return v;
  }
  u32() {
    const v = this.b.readUInt32BE(this.o);
    this.o += 4;
    return v;
  }
  base128() {
    let v = 0;
    for (let i = 0; i < 5; i++) {
      const c = this.u8();
      v = v * 128 + (c & 0x7f);
      if (!(c & 0x80)) return v;
    }
    throw new Error("UIntBase128");
  }
  u255() {
    const c = this.u8();
    if (c === 253) return this.u16();
    if (c === 255) return 253 + this.u8();
    if (c === 254) return 506 + this.u8();
    return c;
  }
  bajty(n) {
    const s = this.b.subarray(this.o, this.o + n);
    this.o += n;
    return s;
  }
}

const bit = (mapa, i) => mapa[i >> 3] & (0x80 >> (i & 7));
const zSprawnym = (f, v) => (f & 1 ? v : -v);

function naglowek(nc, bb) {
  const h = Buffer.alloc(10);
  h.writeInt16BE(nc, 0);
  bb.forEach((v, i) => h.writeInt16BE(v, 2 + 2 * i));
  return h;
}

function prostyGlif(nc, bb, konce, instr, pkt, nakladka) {
  const k = Buffer.alloc(2 * nc + 2);
  konce.forEach((v, i) => k.writeUInt16BE(v, 2 * i));
  k.writeUInt16BE(instr.length, 2 * nc);
  const flagi = [];
  const xs = [];
  const ys = [];
  let px = 0;
  let py = 0;
  pkt.forEach(([x, y, na], i) => {
    let f = na ? 1 : 0;
    if (i === 0 && nakladka) f |= 0x40;
    for (const [d, krotki, dodatni, out] of [
      [x - px, 0x02, 0x10, xs],
      [y - py, 0x04, 0x20, ys],
    ]) {
      if (d === 0) f |= dodatni;
      else if (d >= -255 && d <= 255) {
        f |= krotki | (d > 0 ? dodatni : 0);
        out.push(Math.abs(d));
      } else {
        const t = Buffer.alloc(2);
        t.writeInt16BE(d);
        out.push(t[0], t[1]);
      }
    }
    px = x;
    py = y;
    flagi.push(f);
  });
  const fl = [];
  for (let i = 0; i < flagi.length; ) {
    let j = i + 1;
    while (j < flagi.length && flagi[j] === flagi[i] && j - i < 256) j++;
    if (j - i > 1) fl.push(flagi[i] | 0x08, j - i - 1);
    else fl.push(flagi[i]);
    i = j;
  }
  return Buffer.concat([naglowek(nc, bb), k, Buffer.from(instr), Buffer.from(fl), Buffer.from(xs), Buffer.from(ys)]);
}

function sklejGlify(glify) {
  const loca = Buffer.alloc(4 * (glify.length + 1));
  const cz = [];
  let o = 0;
  glify.forEach((g, i) => {
    loca.writeUInt32BE(o, 4 * i);
    const p = (4 - (g.length & 3)) & 3;
    cz.push(g, Buffer.alloc(p));
    o += g.length + p;
  });
  loca.writeUInt32BE(o, 4 * glify.length);
  return { glyf: Buffer.concat(cz), loca };
}

/* odwrotność transformacji glyf z WOFF2 (rozdział 5.1 specyfikacji) */
function odtworzGlyf(b) {
  const r = new Czytnik(b);
  r.u16();
  const opcje = r.u16();
  const ng = r.u16();
  r.u16();
  const rozm = Array.from({ length: 7 }, () => r.u32());
  let o = r.o;
  const [nKont, nPkt, flagi, glifS, kompS, bboxS, instrS] = rozm.map((s) => {
    const c = new Czytnik(b, o);
    o += s;
    return c;
  });
  const bbox = bboxS.bajty(((ng + 31) >> 5) << 2);
  const nakladki = opcje & 1 ? b.subarray(o, o + ((ng + 7) >> 3)) : null;
  const glify = [];
  for (let g = 0; g < ng; g++) {
    const nc = nKont.i16();
    if (nc === 0) {
      glify.push(Buffer.alloc(0));
      continue;
    }
    if (nc > 0) {
      const konce = [];
      let suma = 0;
      for (let c = 0; c < nc; c++) {
        suma += nPkt.u255();
        konce.push(suma - 1);
      }
      const pkt = [];
      let x = 0;
      let y = 0;
      for (const bajt of flagi.bajty(suma)) {
        const f = bajt & 0x7f;
        const d = glifS;
        let dx;
        let dy;
        if (f < 10) {
          dx = 0;
          dy = zSprawnym(f, ((f & 14) << 7) + d.u8());
        } else if (f < 20) {
          dx = zSprawnym(f, (((f - 10) & 14) << 7) + d.u8());
          dy = 0;
        } else if (f < 84) {
          const b0 = f - 20;
          const b1 = d.u8();
          dx = zSprawnym(f, 1 + (b0 & 0x30) + (b1 >> 4));
          dy = zSprawnym(f >> 1, 1 + ((b0 & 0x0c) << 2) + (b1 & 0x0f));
        } else if (f < 120) {
          const b0 = f - 84;
          const a = d.u8();
          const c = d.u8();
          dx = zSprawnym(f, 1 + (Math.floor(b0 / 12) << 8) + a);
          dy = zSprawnym(f >> 1, 1 + (((b0 % 12) >> 2) << 8) + c);
        } else if (f < 124) {
          const a = d.u8();
          const b2 = d.u8();
          const c = d.u8();
          dx = zSprawnym(f, (a << 4) + (b2 >> 4));
          dy = zSprawnym(f >> 1, ((b2 & 0x0f) << 8) + c);
        } else {
          const a = d.u16();
          dx = zSprawnym(f, a);
          dy = zSprawnym(f >> 1, d.u16());
        }
        x += dx;
        y += dy;
        pkt.push([x, y, !(bajt >> 7)]);
      }
      const instr = instrS.bajty(glifS.u255());
      let bb;
      if (bit(bbox, g)) bb = [bboxS.i16(), bboxS.i16(), bboxS.i16(), bboxS.i16()];
      else {
        const X = pkt.map((p) => p[0]);
        const Y = pkt.map((p) => p[1]);
        bb = [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)];
      }
      glify.push(prostyGlif(nc, bb, konce, instr, pkt, nakladki && bit(nakladki, g)));
    } else {
      const start = kompS.o;
      let maInstr = false;
      for (;;) {
        const f = kompS.u16();
        kompS.o += 2 + (f & 1 ? 4 : 2) + (f & 8 ? 2 : f & 0x40 ? 4 : f & 0x80 ? 8 : 0);
        if (f & 0x100) maInstr = true;
        if (!(f & 0x20)) break;
      }
      const czesci = [naglowek(-1, [bboxS.i16(), bboxS.i16(), bboxS.i16(), bboxS.i16()]), Buffer.from(b.subarray(start, kompS.o))];
      if (maInstr) {
        const dl = glifS.u255();
        const h = Buffer.alloc(2);
        h.writeUInt16BE(dl);
        czesci.push(h, Buffer.from(instrS.bajty(dl)));
      }
      glify.push(Buffer.concat(czesci));
    }
  }
  return sklejGlify(glify);
}

function glifyZTabel(t) {
  const ng = t.maxp.readUInt16BE(4);
  const off = (i) => (t.head.readInt16BE(50) === 1 ? t.loca.readUInt32BE(4 * i) : 2 * t.loca.readUInt16BE(2 * i));
  return Array.from({ length: ng }, (_, i) => t.glyf.subarray(off(i), off(i + 1)));
}

function odtworzHmtx(b, t) {
  const r = new Czytnik(b);
  const f = r.u8();
  const nh = t.hhea.readUInt16BE(34);
  const ng = t.maxp.readUInt16BE(4);
  const xMin = glifyZTabel(t).map((g) => (g.length ? g.readInt16BE(2) : 0));
  const adv = Array.from({ length: nh }, () => r.u16());
  const lsb = [];
  for (let i = 0; i < ng; i++) lsb.push((i < nh ? f & 1 : f & 2) ? xMin[i] : r.i16());
  const o = Buffer.alloc(4 * nh + 2 * (ng - nh));
  let p = 0;
  for (let i = 0; i < ng; i++) {
    if (i < nh) {
      o.writeUInt16BE(adv[i], p);
      p += 2;
    }
    o.writeInt16BE(lsb[i], p);
    p += 2;
  }
  return o;
}

function dekoduj(plik) {
  const r = new Czytnik(plik);
  if (r.u32() !== 0x774f4632) throw new Error("to nie WOFF2");
  const flavor = r.u32();
  r.o = 12;
  const n = r.u16();
  r.o = 20;
  const dlSkomp = r.u32();
  r.o = 48;
  const wpisy = [];
  for (let i = 0; i < n; i++) {
    const f = r.u8();
    const tag = (f & 63) === 63 ? plik.toString("latin1", r.o, (r.o += 4)) : TAGI[f & 63];
    const orig = r.base128();
    const transf = tag === "glyf" || tag === "loca" ? f >> 6 === 0 : f >> 6 !== 0;
    wpisy.push({ tag, dl: transf ? r.base128() : orig, transf });
  }
  const dane = zlib.brotliDecompressSync(plik.subarray(r.o, r.o + dlSkomp));
  const t = {};
  let o = 0;
  for (const w of wpisy) {
    w.dane = dane.subarray(o, (o += w.dl));
    if (!w.transf) t[w.tag] = Buffer.from(w.dane);
  }
  const W = Object.fromEntries(wpisy.map((w) => [w.tag, w]));
  if (W.glyf?.transf) {
    Object.assign(t, odtworzGlyf(W.glyf.dane));
    t.head = Buffer.from(t.head);
    t.head.writeInt16BE(1, 50);
  }
  if (W.hmtx?.transf) t.hmtx = odtworzHmtx(W.hmtx.dane, t);
  return { flavor, tabele: t, kolejnosc: wpisy.map((w) => w.tag) };
}

function suma(b) {
  let s = 0;
  const p = Buffer.concat([b, Buffer.alloc((4 - (b.length & 3)) & 3)]);
  for (let i = 0; i < p.length; i += 4) s = (s + p.readUInt32BE(i)) >>> 0;
  return s;
}

/* checkSumAdjustment w head liczony jak dla zwykłego pliku sfnt */
function poprawHead(flavor, tabele) {
  const tagi = Object.keys(tabele).sort();
  const n = tagi.length;
  const head = Buffer.from(tabele.head);
  head.writeUInt32BE(0, 8);
  const t = { ...tabele, head };
  let es = 0;
  while (2 << es <= n) es++;
  const h = Buffer.alloc(12 + 16 * n);
  h.writeUInt32BE(flavor, 0);
  h.writeUInt16BE(n, 4);
  h.writeUInt16BE(16 << es, 6);
  h.writeUInt16BE(es, 8);
  h.writeUInt16BE(n * 16 - (16 << es), 10);
  let o = h.length;
  const cz = [h];
  tagi.forEach((tag, i) => {
    const d = t[tag];
    h.write(tag.padEnd(4, " "), 12 + 16 * i, "latin1");
    h.writeUInt32BE(suma(d), 16 + 16 * i);
    h.writeUInt32BE(o, 20 + 16 * i);
    h.writeUInt32BE(d.length, 24 + 16 * i);
    cz.push(d, Buffer.alloc((4 - (d.length & 3)) & 3));
    o += (d.length + 3) & ~3;
  });
  head.writeUInt32BE((0xb1b0afba - suma(Buffer.concat(cz))) >>> 0, 8);
  return t;
}

function koduj(flavor, tabele, kolejnosc) {
  const t = poprawHead(flavor, tabele);
  const porz = kolejnosc.filter((x) => t[x]);
  const kat = [];
  for (const tag of porz) {
    const idx = TAGI.indexOf(tag);
    kat.push((idx < 0 ? 63 : idx) | (tag === "glyf" || tag === "loca" ? 3 << 6 : 0));
    if (idx < 0) kat.push(...Buffer.from(tag.padEnd(4, " "), "latin1"));
    const b = [];
    let v = t[tag].length;
    do {
      b.unshift(v & 0x7f);
      v = Math.floor(v / 128);
    } while (v > 0);
    kat.push(...b.map((x, i) => (i < b.length - 1 ? x | 0x80 : x)));
  }
  const surowe = Buffer.concat(porz.map((x) => t[x]));
  const C = zlib.constants;
  const skomp = zlib.brotliCompressSync(surowe, {
    params: { [C.BROTLI_PARAM_QUALITY]: 11, [C.BROTLI_PARAM_MODE]: C.BROTLI_MODE_FONT, [C.BROTLI_PARAM_SIZE_HINT]: surowe.length },
  });
  const sfntDl = 12 + 16 * porz.length + porz.reduce((a, x) => a + ((t[x].length + 3) & ~3), 0);
  const bez = 48 + kat.length + skomp.length;
  const dl = (bez + 3) & ~3;
  const h = Buffer.alloc(48);
  h.writeUInt32BE(0x774f4632, 0);
  h.writeUInt32BE(flavor, 4);
  h.writeUInt32BE(dl, 8);
  h.writeUInt16BE(porz.length, 12);
  h.writeUInt32BE(sfntDl, 16);
  h.writeUInt32BE(skomp.length, 20);
  h.writeUInt16BE(1, 24);
  return Buffer.concat([h, Buffer.from(kat), skomp, Buffer.alloc(dl - bez)]);
}

function cmapMapa(cmap) {
  const m = new Map();
  const n = cmap.readUInt16BE(2);
  for (let i = 0; i < n; i++) {
    const o = cmap.readUInt32BE(8 + 8 * i);
    const f = cmap.readUInt16BE(o);
    if (f === 4) {
      const s = cmap.readUInt16BE(o + 6) / 2;
      const el = (k, j) => o + 14 + k * (2 * s) + (k > 0 ? 2 : 0) + 2 * j;
      for (let j = 0; j < s; j++) {
        const koniec = cmap.readUInt16BE(el(0, j));
        const pocz = cmap.readUInt16BE(el(1, j));
        const delta = cmap.readInt16BE(el(2, j));
        const ro = cmap.readUInt16BE(el(3, j));
        for (let c = pocz; c <= koniec && c !== 0xffff; c++) {
          let g = ro === 0 ? (c + delta) & 0xffff : cmap.readUInt16BE(el(3, j) + ro + 2 * (c - pocz));
          if (ro !== 0 && g) g = (g + delta) & 0xffff;
          if (g && !m.has(c)) m.set(c, g);
        }
      }
    } else if (f === 12) {
      const ng = cmap.readUInt32BE(o + 12);
      for (let j = 0; j < ng; j++) {
        const [a, z, g] = [0, 4, 8].map((d) => cmap.readUInt32BE(o + 16 + 12 * j + d));
        for (let c = a; c <= z; c++) if (!m.has(c)) m.set(c, g + c - a);
      }
    }
  }
  return m;
}

function pokrycie(b, o) {
  const f = b.readUInt16BE(o);
  const n = b.readUInt16BE(o + 2);
  const out = [];
  for (let i = 0; i < n; i++) {
    if (f === 1) out.push(b.readUInt16BE(o + 4 + 2 * i));
    else for (let g = b.readUInt16BE(o + 4 + 6 * i); g <= b.readUInt16BE(o + 6 + 6 * i); g++) out.push(g);
  }
  return out;
}

/* domknięcie przez GSUB, nadmiarowo: wyjścia każdego podstawienia (wszystkie cechy), którego wejście zostaje */
function domknijGSUB(g, keep) {
  let zmiana = false;
  const dodaj = (x) => {
    if (!keep.has(x)) {
      keep.add(x);
      zmiana = true;
    }
  };
  const lista = (o) => Array.from({ length: g.readUInt16BE(o) }, (_, k) => g.readUInt16BE(o + 2 + 2 * k));
  const pod = (typ, o) => {
    if (typ === 7) return pod(g.readUInt16BE(o + 2), o + g.readUInt32BE(o + 4));
    if (![1, 2, 3, 4, 8].includes(typ)) return;
    const cov = pokrycie(g, o + g.readUInt16BE(o + 2));
    if (typ === 1 && g.readUInt16BE(o) === 1) cov.forEach((x) => keep.has(x) && dodaj((x + g.readInt16BE(o + 4)) & 0xffff));
    else if (typ === 1) cov.forEach((x, i) => keep.has(x) && dodaj(g.readUInt16BE(o + 6 + 2 * i)));
    else if (typ === 2 || typ === 3) cov.forEach((x, i) => keep.has(x) && lista(o + g.readUInt16BE(o + 6 + 2 * i)).forEach(dodaj));
    else if (typ === 4)
      cov.forEach((x, i) => {
        if (!keep.has(x)) return;
        const so = o + g.readUInt16BE(o + 6 + 2 * i);
        for (const lo of lista(so)) {
          const l = so + lo;
          const nc = g.readUInt16BE(l + 2);
          if (Array.from({ length: nc - 1 }, (_, c) => g.readUInt16BE(l + 4 + 2 * c)).every((y) => keep.has(y))) dodaj(g.readUInt16BE(l));
        }
      });
    else {
      let p = o + 4;
      p += 2 + 2 * g.readUInt16BE(p);
      p += 2 + 2 * g.readUInt16BE(p);
      const wyj = lista(p);
      cov.forEach((x, i) => keep.has(x) && i < wyj.length && dodaj(wyj[i]));
    }
  };
  const ll = g.readUInt16BE(8);
  for (const lo of lista(ll)) {
    const l = ll + lo;
    for (const so of lista(l + 4)) pod(g.readUInt16BE(l), l + so);
  }
  return zmiana;
}

function skladniki(g) {
  if (g.length < 10 || g.readInt16BE(0) >= 0) return [];
  const out = [];
  for (let o = 10; ; ) {
    const f = g.readUInt16BE(o);
    out.push(g.readUInt16BE(o + 2));
    o += 4 + (f & 1 ? 4 : 2) + (f & 8 ? 2 : f & 0x40 ? 4 : f & 0x80 ? 8 : 0);
    if (!(f & 0x20)) return out;
  }
}

function przytnijGvar(b, keep) {
  const osi = b.readUInt16BE(4);
  const nst = b.readUInt16BE(6);
  const sto = b.readUInt32BE(8);
  const ng = b.readUInt16BE(12);
  const dlugie = b.readUInt16BE(14) & 1;
  const dao = b.readUInt32BE(16);
  const off = (i) => (dlugie ? b.readUInt32BE(20 + 4 * i) : 2 * b.readUInt16BE(20 + 2 * i));
  const wsp = b.subarray(sto, sto + osi * 2 * nst);
  const h = Buffer.alloc(20 + 4 * (ng + 1));
  const dane = [];
  let o = 0;
  for (let i = 0; i < ng; i++) {
    h.writeUInt32BE(o, 20 + 4 * i);
    let d = keep.has(i) ? b.subarray(dao + off(i), dao + off(i + 1)) : Buffer.alloc(0);
    if (d.length & 1) d = Buffer.concat([d, Buffer.alloc(1)]);
    dane.push(d);
    o += d.length;
  }
  h.writeUInt32BE(o, 20 + 4 * ng);
  h.writeUInt16BE(1, 0);
  h.writeUInt16BE(osi, 4);
  h.writeUInt16BE(nst, 6);
  h.writeUInt32BE(h.length, 8);
  h.writeUInt16BE(ng, 12);
  h.writeUInt16BE(1, 14);
  h.writeUInt32BE(h.length + wsp.length, 16);
  return Buffer.concat([h, wsp, ...dane]);
}

function podzbior(plik, znaki) {
  const { flavor, tabele, kolejnosc } = dekoduj(plik);
  const mapa = cmapMapa(tabele.cmap);
  const glify = glifyZTabel(tabele);
  const keep = new Set([0]);
  for (const c of znaki) {
    if (!mapa.has(c)) throw new Error(`brak znaku U+${c.toString(16)}`);
    keep.add(mapa.get(c));
  }
  for (let z = true; z; ) {
    z = tabele.GSUB ? domknijGSUB(tabele.GSUB, keep) : false;
    for (const g of [...keep]) for (const s of skladniki(glify[g])) if (!keep.has(s)) z = keep.add(s) && true;
  }
  const t = { ...tabele, ...sklejGlify(glify.map((g, i) => (keep.has(i) ? g : Buffer.alloc(0)))), head: Buffer.from(tabele.head) };
  t.head.writeInt16BE(1, 50);
  if (t.gvar) t.gvar = przytnijGvar(tabele.gvar, keep);
  /* post 3.0: bez nazw glifów, przeglądarka ich nie używa */
  if (t.post.length > 32) {
    t.post = Buffer.from(t.post.subarray(0, 32));
    t.post.writeUInt32BE(0x00030000, 0);
  }
  return koduj(flavor, t, kolejnosc);
}

/*
 * Źródła: pełne pliki krojów z src/fonts (bajt w bajt te, które next/font/google dawał wersji b32728a, src/app/fonty.ts).
 * Wyjątek: hanken-pl.woff2 jest z instancji Hanken Grotesk 3.013 z osią wght 400-600 (Google dawał ją przy budowach 18.12.2026,
 * plik scripts/czcionki-zrodla/), a strona od wtedy ma tak polskie litery. Pełne pliki Hankena w src/fonts to ta sama wersja
 * 3.013 z osią 100-900 (Google zmienił, który plik daje). Glify przy 400 i 600 są te same, przy 500 instancja 400-600 jest
 * o ok. 0,06% szersza; zostaje, bo strona ma wyglądać piksel w piksel jak przed przypięciem. Po podmianie Hankena: źródłem
 * hanken-pl staje się src/fonts/hanken-latin-ext.woff2, a plik z czcionki-zrodla do usunięcia.
 */
const FONTY = path.join("src", "fonts");
const ZRODLA = path.join("scripts", "czcionki-zrodla");
const wyjscie = [
  ["fraunces-pl.woff2", path.join(FONTY, "fraunces-latin-ext.woff2"), PL],
  ["fraunces-pl-kursywa.woff2", path.join(FONTY, "fraunces-kursywa-latin-ext.woff2"), PL],
  ["fraunces-kursywa-hasla.woff2", path.join(FONTY, "fraunces-kursywa-latin.woff2"), KURSYWA],
  ["hanken-pl.woff2", path.join(ZRODLA, "hanken-latin-ext-wght400-600.woff2"), PL],
];

/* przypięte wersje (SHA-256): pliki, które dostaje strona, i źródło hanken-pl. Inny skrót = ktoś podmienił krój. */
const PRZYPIETE = {
  "src/fonts/fraunces-latin.woff2": "a13be4a478091af9a71cf3dbeef2c8e94ef1f7a4e26cea745eb1cb9114faae98",
  "src/fonts/fraunces-latin-ext.woff2": "5a2abd49b2fa1aa3bf5453983e30635f1da81a91f62b0ab1011bd8cef4b662ce",
  "src/fonts/fraunces-vietnamese.woff2": "e79be4461a22dd6b4dc4638c164d8eb520da3cae36763175bbcafc48fade28ed",
  "src/fonts/fraunces-kursywa-latin.woff2": "f778a593416db3991b96e334cea313e3f46e632c1187a670512cc786a9a23d0c",
  "src/fonts/fraunces-kursywa-latin-ext.woff2": "0b3e31280aa8ef745aaa5d1b134495140eb5b8f2a3f56abb5383bdd9f3475512",
  "src/fonts/fraunces-kursywa-vietnamese.woff2": "3398d82f9ff1a8d41bf913dec9a6c4b607c576d31a0eb7715f28e81eb3896281",
  "src/fonts/hanken-latin.woff2": "1f21c6eaa0000f3329cfcfac966b43d5bebf5aa610303e33294ac31bc6f4bb59",
  "src/fonts/hanken-latin-ext.woff2": "a1376a563717f1efa2f5286ab23da2b61ae8dec827a77b97adfa01cad4ec4ee2",
  "src/fonts/hanken-vietnamese.woff2": "2f467719b2167cc4778b5780a2fb42fadf5203b29d0fb5f1482bbab32b1b7999",
  "src/fonts/hanken-cyrillic-ext.woff2": "2f52020a90793104e4178b0ae3ccd30eea28cac27e0fea8fcf4f246151777f74",
  "src/fonts/fraunces-pl.woff2": "156add52978e4866de5bd40ecafe40a1563a9bff0a3da38b8c52a1c8d97088e2",
  "src/fonts/fraunces-pl-kursywa.woff2": "8e320197bdfa03a166087960e47aade6776c181adef25e4e2151fa58a1714189",
  "src/fonts/fraunces-kursywa-hasla.woff2": "1a0fe1b4c6c3be837a248035e8b3b64e9247cc9f3d4e0ec99e5b9b93877cd570",
  "src/fonts/hanken-pl.woff2": "16220a7d4296918c26758ca0caa1a91d800c2a21fdfb1e5bd77a0d1b7db253c4",
  "scripts/czcionki-zrodla/hanken-latin-ext-wght400-600.woff2": "038824c7b1992ace470d0ac867710080877590d4474d5712e478130668f5e0f4",
};

/* tabele pliku po rozpakowaniu: dwa pliki o tych samych tabelach rysują to samo, nawet gdy inny Brotli spakował je inaczej */
const tabeleRowne = (a, b) => {
  const x = dekoduj(a).tabele;
  const y = dekoduj(b).tabele;
  const k = Object.keys(x).sort();
  return k.join() === Object.keys(y).sort().join() && k.every((t) => x[t].equals(y[t]));
};

/* --sprawdz: nic nie zapisuje; SHA-256 przypiętych plików, potem małe pliki wobec tego, co dałyby obecne źródła */
const sprawdz = process.argv.includes("--sprawdz");
let zle = 0;
if (sprawdz) {
  for (const [plik, sha] of Object.entries(PRZYPIETE)) {
    let teraz = "brak pliku";
    try {
      teraz = createHash("sha256").update(readFileSync(plik)).digest("hex");
    } catch {}
    if (teraz !== sha) {
      zle++;
      console.error(`${plik}: SHA-256 ${teraz.slice(0, 16)}, przypięty ${sha.slice(0, 16)}. Kroje są przypięte (scripts/czcionki-pl.mjs, PRZYPIETE):`);
      console.error("  celowa podmiana kroju = nowe pliki, node scripts/czcionki-pl.mjs, nowe skróty w PRZYPIETE i zrzuty strony przed/po.");
    }
  }
}
for (const [nazwa, zrodlo, znaki] of wyjscie) {
  const z = readFileSync(zrodlo);
  const w = podzbior(z, znaki);
  if (sprawdz) {
    const teraz = readFileSync(path.join(FONTY, nazwa));
    if (!teraz.equals(w) && !tabeleRowne(teraz, w)) {
      zle++;
      console.error(`src/fonts/${nazwa} nie pasuje do ${zrodlo}: uruchom node scripts/czcionki-pl.mjs`);
    }
    continue;
  }
  writeFileSync(path.join(FONTY, nazwa), w);
  console.log(`${nazwa}: ${zrodlo} ${z.length} -> ${w.length} B`);
}
if (sprawdz) {
  if (zle) process.exit(1);
  console.log(`czcionki-pl: ${Object.keys(PRZYPIETE).length} plików krojów zgodnych z przypiętymi SHA-256, ${wyjscie.length} małe pliki zgodne ze źródłami`);
}
