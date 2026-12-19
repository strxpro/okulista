"use client";

import { useEffect, useRef } from "react";
import { programWTle } from "@/lib/gl-program";
import { useReduced } from "@/lib/hooki";
import { obrazWTle } from "@/lib/obraz-w-tle";
import { czyDotyk } from "@/lib/ruch";
import { stanStrony } from "@/lib/szyna";

/*
 * Oprawka unosząca się nad znakiem w stopce: 72 klatki pełnego obrotu (public/stopka, co 5 stopni) rysowane w WebGL.
 * Między klatkami nie ma przenikania (widać by było podwójny obrys), tylko prawdziwy ruch: public/stopka/ruch.json trzyma
 * dla każdej pary sąsiednich klatek siatkę przesunięć, a shader przesuwa obie klatki do chwili pośredniej. Obrót jest więc
 * płynny w każdej klatce ekranu. Pliki ładują się dopiero, gdy stopka jest blisko, poza ekranem wszystko stoi.
 * Mniej ruchu, oszczędzanie danych albo brak WebGL: jedna klatka, bez ruchu.
 * Telefon: pełny obrót to ok. 25 MB pamięci grafiki, więc gdy stopka odjedzie na dłużej, zostaje jedna klatka, a reszta
 * wczytuje się przy powrocie. Pod otwartą lupą, czatem i kartą oprawki obrót stoi.
 */
const FOLDER = "/stopka/";
const OBROT = 20_000;
const START = 4;
/** telefon: tyle ms po odjechaniu stopki oddajemy klatki obrotu */
const ODDAJ = 2500;
type Klatka = { tex: WebGLTexture | null; kadr: [number, number, number, number] };
type Opis = { klatki: [string, number, number, number, number][]; kadr: [number, number] };
/** siatka: węzły w poziomie i pionie; krok: ile szerokości kadru to jedna jednostka; dane: base64, Int8 (dx, dy) */
type Ruch = { siatka: [number, number]; krok: number; dane: string };

const WIERZCHOLKI = "attribute vec2 a;varying vec2 p;void main(){p=vec2(a.x*.5+.5,.5-a.y*.5);gl_Position=vec4(a,0.,1.);}";
const PIKSELE = `precision highp float;
varying vec2 p;uniform sampler2D A,B,R;uniform vec4 ka,kb;uniform vec2 n;uniform float t,krok,prop;
vec4 k(sampler2D s,vec2 q,vec4 c){vec2 u=(q-c.xy)/c.zw;vec2 w=step(vec2(0.),u)*step(u,vec2(1.));return texture2D(s,u)*w.x*w.y;}
void main(){vec2 d=(texture2D(R,(p*(n-1.)+.5)/n).ra*255.-128.)*krok;d.y*=prop;
gl_FragColor=k(A,p-d*t,ka)*(1.-t)+k(B,p+d*(1.-t),kb)*t;}`;

/** Rysowanie klatek w WebGL; null, gdy przeglądarka go nie ma. Shader kompiluje się w tle (lib/gl-program.ts). */
async function malarz(c: HTMLCanvasElement, przerwij: () => boolean) {
  const g = c.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false });
  if (!g) return null;
  const pr = await programWTle(g, WIERZCHOLKI, PIKSELE, "stopka", przerwij);
  if (!pr) return null;
  g.useProgram(pr);
  g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
  g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
  const a = g.getAttribLocation(pr, "a");
  g.enableVertexAttribArray(a);
  g.vertexAttribPointer(a, 2, g.FLOAT, false, 0, 0);
  const u = (x: string) => g.getUniformLocation(pr, x);
  const U = { ka: u("ka"), kb: u("kb"), n: u("n"), t: u("t"), krok: u("krok"), prop: u("prop") };
  g.uniform1i(u("A"), 0);
  g.uniform1i(u("B"), 1);
  g.uniform1i(u("R"), 2);
  const nowa = () => {
    const x = g.createTexture();
    g.activeTexture(g.TEXTURE3);
    g.bindTexture(g.TEXTURE_2D, x);
    for (const [k, v] of [
      [g.TEXTURE_MIN_FILTER, g.LINEAR],
      [g.TEXTURE_MAG_FILTER, g.LINEAR],
      [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE],
      [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE],
    ])
      g.texParameteri(g.TEXTURE_2D, k, v);
    return x;
  };
  /* bez pola ruchu: zero przesunięcia (128 w Uint8) */
  const pusty = nowa();
  g.texImage2D(g.TEXTURE_2D, 0, g.LUMINANCE_ALPHA, 1, 1, 0, g.LUMINANCE_ALPHA, g.UNSIGNED_BYTE, new Uint8Array([128, 128]));
  let pola: (WebGLTexture | null)[] = [],
    siatka: [number, number] = [1, 1];
  return {
    tekstura(zrodlo: TexImageSource) {
      const x = nowa();
      g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, zrodlo);
      g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      return x;
    },
    ruch(r: Ruch, prop: number) {
      /* zwykła pętla zamiast Uint8Array.from z funkcją na 200 tys. znaków: na telefonie ok. 80 ms mniej przy dojeździe do stopki */
      const s = atob(r.dane),
        b = new Uint8Array(s.length);
      for (let i = 0; i < s.length; i++) b[i] = (s.charCodeAt(i) + 128) & 255;
      const [nx, ny] = (siatka = r.siatka);
      const ile = nx * ny * 2;
      g.pixelStorei(g.UNPACK_ALIGNMENT, 1);
      pola = Array.from({ length: b.length / ile }, (_, i) => {
        const x = nowa();
        g.texImage2D(g.TEXTURE_2D, 0, g.LUMINANCE_ALPHA, nx, ny, 0, g.LUMINANCE_ALPHA, g.UNSIGNED_BYTE, b.subarray(i * ile, (i + 1) * ile));
        return x;
      });
      g.uniform1f(U.krok, r.krok);
      g.uniform1f(U.prop, prop);
    },
    usun(x: Klatka | undefined) {
      if (x) g.deleteTexture(x.tex);
    },
    rysuj(x: Klatka, y: Klatka, para: number, t: number) {
      const r = pola[para];
      [x.tex, y.tex, r ?? pusty].forEach((q, i) => {
        g.activeTexture(g.TEXTURE0 + i);
        g.bindTexture(g.TEXTURE_2D, q);
      });
      g.viewport(0, 0, c.width, c.height);
      g.uniform4fv(U.ka, x.kadr);
      g.uniform4fv(U.kb, y.kadr);
      g.uniform2fv(U.n, r ? siatka : [1, 1]);
      g.uniform1f(U.t, t);
      g.drawArrays(g.TRIANGLES, 0, 3);
    },
    zniszcz() {
      /* sam kontekst zostaje: w trybie deweloperskim efekt rusza drugi raz na tym samym płótnie */
      pola.forEach((x) => g.deleteTexture(x));
      g.deleteTexture(pusty);
      g.deleteProgram(pr);
    },
  };
}

async function wczytaj(src: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.decoding = "async";
  img.src = src;
  await img.decode();
  return img;
}

export function LewitujacaOprawka() {
  const pudlo = useRef<HTMLDivElement>(null);
  const plotno = useRef<HTMLCanvasElement>(null);
  const red = useReduced();

  useEffect(() => {
    const el = pudlo.current,
      c = plotno.current;
    if (!el || !c) return;
    const siec = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    const stoi = red || !!siec?.saveData,
      dotyk = czyDotyk();
    let m: Awaited<ReturnType<typeof malarz>> = null;
    let zyje = true,
      zaczete = false,
      widac = false,
      przykryta = false,
      /* numer wczytywania obrotu: oddanie klatek go zmienia, więc te, które przyszły po nim, od razu znikają */
      tura = 0,
      obrot: (() => Promise<void>) | null = null,
      /* klatki obrotu są albo właśnie się wczytują */
      pelny = false,
      /* 0: stopka blisko, więcej: odlicza do oddania klatek, -1: oddane */
      zegar = 0,
      raf = 0,
      ost = 0,
      faza = START,
      kadr: [number, number] = [799, 362],
      klatki: Klatka[] = [];

    const rysuj = () => {
      const N = klatki.length;
      if (!N || !m) return;
      const i = Math.floor(faza) % N;
      m.rysuj(klatki[i], klatki[(i + 1) % N], i, N > 1 ? faza - Math.floor(faza) : 0);
    };
    const petla = (n: number) => {
      raf = 0;
      if (!widac || !zyje || przykryta || klatki.length < 2) return;
      const dt = ost ? Math.min(50, n - ost) : 16;
      ost = n;
      faza = (faza + (dt / OBROT) * klatki.length) % klatki.length;
      rysuj();
      raf = requestAnimationFrame(petla);
    };
    const graj = () => {
      const ma = widac && !stoi && !przykryta && klatki.length > 1;
      el.classList.toggle("gra", ma);
      if (ma && !raf) {
        ost = 0;
        raf = requestAnimationFrame(petla);
      }
    };
    const rozmiar = () => {
      const w = Math.round(el.offsetWidth * Math.min(2, devicePixelRatio || 1));
      if (w && w !== c.width) {
        c.width = w;
        c.height = Math.round((w * kadr[1]) / kadr[0]);
        rysuj();
      }
    };
    const zgubiony = () => {
      zyje = false;
      el.classList.remove("gotowa", "gra");
    };
    c.addEventListener("webglcontextlost", zgubiony);
    const laduj = async () => {
      m = await malarz(c, () => !zyje);
      if (!m || !zyje) return;
      const json = async (plik: string): Promise<unknown> => (await fetch(FOLDER + plik)).json();
      const d = (await json("karuzela-panto-havana-m.json")) as Opis;
      if (!zyje) return;
      kadr = d.kadr;
      const [KW, KH] = kadr;
      /* tekstury w rozmiarze, w jakim je widać: mniej pamięci i bez ząbków po zmniejszeniu */
      const skala = Math.min(1, (Math.max(el.offsetWidth, 200) * Math.min(2, devicePixelRatio || 1) * 1.1) / KW);
      const jedna = async (j: number, t = tura): Promise<Klatka> => {
        const [plik, kx, ky, w, h] = d.klatki[j];
        const pw = Math.ceil(w * skala),
          ph = Math.ceil(h * skala);
        /* klatka rozpakowana i zmniejszona w wątku (lib/obraz-w-tle.ts): rozpakowanie, płótno 2D i wgranie z niego
           zajmowały główny wątek akurat wtedy, gdy ktoś przewija do stopki (na telefonie ok. 1 s na cały obrót) */
        const b = await fetch(FOLDER + plik)
          .then((r) => (r.ok ? r.blob() : null))
          .then((x) => x && obrazWTle(x, { resizeWidth: pw, resizeHeight: ph, resizeQuality: "high", premultiplyAlpha: "premultiply" }))
          .catch(() => null);
        let p: HTMLCanvasElement | null = null;
        if (!b) {
          const img = await wczytaj(FOLDER + plik);
          p = document.createElement("canvas");
          p.width = pw;
          p.height = ph;
          const x = p.getContext("2d");
          if (x) {
            x.imageSmoothingQuality = "high";
            x.drawImage(img, 0, 0, p.width, p.height);
          }
        }
        const zrodlo = b ?? p;
        const tex = zrodlo && zyje && (j === START || t === tura) && m ? m.tekstura(zrodlo) : null;
        b?.close();
        /* Safari trzyma płótno aż do sprzątania pamięci, a takich płócien jest 72 */
        if (p) p.width = p.height = 0;
        return { tex, kadr: [kx / KW, ky / KH, w / KW, h / KH] };
      };
      const pierwsza = await jedna(START);
      if (!zyje) return;
      klatki = [pierwsza];
      rozmiar();
      rysuj();
      el.classList.add("gotowa");
      if (stoi) return;
      m.ruch((await json("ruch.json")) as Ruch, KW / KH);
      /* reszta po kilka naraz; obrót rusza, gdy są wszystkie */
      obrot = async () => {
        pelny = true;
        const t = ++tura,
          wszystkie = new Array<Klatka>(d.klatki.length);
        wszystkie[START] = pierwsza;
        let nast = 0;
        await Promise.all(
          Array.from({ length: dotyk ? 2 : 6 }, async () => {
            while (zyje && t === tura && nast < wszystkie.length) {
              const j = nast++;
              if (!wszystkie[j]) wszystkie[j] = await jedna(j, t);
            }
          }),
        ).catch(() => {
          /* zerwane połączenie: spróbuje przy następnym powrocie */
          if (t === tura) oddaj();
        });
        if (!zyje || t !== tura) {
          wszystkie.forEach((x) => x !== pierwsza && m?.usun(x));
          return;
        }
        klatki = wszystkie;
        faza = START;
        graj();
      };
      if (zyje && !zegar) await obrot();
    };
    const oddaj = () => {
      if (zegar) zegar = -1;
      pelny = false;
      tura++;
      const zostaje = klatki[START];
      if (klatki.length < 2) return;
      klatki.forEach((x) => x !== zostaje && m?.usun(x));
      klatki = [zostaje];
      graj();
      rysuj();
    };

    const blisko = new IntersectionObserver(
      (es) => {
        const jest = es[es.length - 1].isIntersecting;
        if (zaczete) {
          if (jest) {
            clearTimeout(zegar);
            zegar = 0;
            if (!pelny) void obrot?.();
          } else if (!zegar) zegar = window.setTimeout(oddaj, ODDAJ);
          return;
        }
        if (!jest) return;
        zaczete = true;
        if (!dotyk || stoi) blisko.disconnect();
        laduj().catch(() => {
          /* bez klatek stopka wygląda jak dotąd */
        });
      },
      { rootMargin: "500px" },
    );
    const naEkranie = new IntersectionObserver((es) => {
      widac = es[es.length - 1].isIntersecting;
      graj();
    });
    const warstwy = () => {
      const s = stanStrony.pobierz(),
        teraz = dotyk && (s.lupa || s.podglad || s.czat);
      if (teraz === przykryta) return;
      przykryta = teraz;
      graj();
    };
    const odpisz = stanStrony.subskrybuj(warstwy);
    const ro = new ResizeObserver(rozmiar);
    blisko.observe(el);
    naEkranie.observe(el);
    ro.observe(el);
    return () => {
      zyje = false;
      odpisz();
      clearTimeout(zegar);
      cancelAnimationFrame(raf);
      blisko.disconnect();
      naEkranie.disconnect();
      ro.disconnect();
      c.removeEventListener("webglcontextlost", zgubiony);
      klatki.forEach((x) => m?.usun(x));
      m?.zniszcz();
    };
  }, [red]);

  return (
    <div ref={pudlo} className="pw-lewit" aria-hidden="true">
      <i />
      <canvas ref={plotno} />
    </div>
  );
}