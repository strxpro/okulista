/*
 * Rysunek tkaniny w WebGL2, bez bibliotek. Fizyka (tkanina.ts) ma rzadką siatkę punktów; tu idzie ona do małej tekstury
 * float, a gęsta siatka rysunku liczy z niej w shaderze gładką powierzchnię (Catmull-Rom) i jej normalne. Dwa przebiegi:
 * cień (ta sama siatka rzucona na ścianę, przesunięta o wysokość punktów i rozmyta brzegiem kształtu), potem tkanina:
 * zdjęcie, narożniki squircle liczone w shaderze, światło z normalnych. Płaska tkanina daje dokładnie kolory zdjęcia
 * (światło liczone względem płaskiej), więc w spoczynku nie różni się od <img>.
 */

const VS = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
layout(location=0) in vec2 aUv;
uniform sampler2D uPoz;
uniform vec2 uN;
uniform vec2 uPl;
uniform vec2 uC;
uniform float uF;
uniform int uCien;
uniform vec2 uCienO;
uniform vec2 uCienPod;
uniform float uCienR;
uniform vec2 uPrz;
out vec2 vUv;
out vec3 vN;
out float vZ;
vec3 p(ivec2 k) { return texelFetch(uPoz, k, 0).xyz; }
void cr(float t, out vec4 w, out vec4 d) {
  float t2 = t * t, t3 = t2 * t;
  w = 0.5 * vec4(-t3 + 2.0 * t2 - t, 3.0 * t3 - 5.0 * t2 + 2.0, -3.0 * t3 + 4.0 * t2 + t, t3 - t2);
  d = 0.5 * vec4(-3.0 * t2 + 4.0 * t - 1.0, 9.0 * t2 - 10.0 * t, -9.0 * t2 + 8.0 * t + 1.0, 3.0 * t2 - 2.0 * t);
}
/* jeden rząd czterech punktów: wartość i pochodna w poprzek */
void rzad(ivec2 k, vec4 wx, vec4 dx, out vec3 rw, out vec3 rd) {
  vec3 a = p(k), b = p(k + ivec2(1, 0)), c = p(k + ivec2(2, 0)), d = p(k + ivec2(3, 0));
  rw = wx.x * a + wx.y * b + wx.z * c + wx.w * d;
  rd = dx.x * a + dx.y * b + dx.z * c + dx.w * d;
}
void main() {
  vec2 g = aUv * (uN - 1.0);
  vec2 b = min(floor(g), uN - 2.0);
  vec2 f = g - b;
  vec4 wx, dx, wy, dy;
  cr(f.x, wx, dx);
  cr(f.y, wy, dy);
  ivec2 bi = ivec2(b);
  vec3 w0, d0, w1, d1, w2, d2, w3, d3;
  rzad(bi, wx, dx, w0, d0);
  rzad(bi + ivec2(0, 1), wx, dx, w1, d1);
  rzad(bi + ivec2(0, 2), wx, dx, w2, d2);
  rzad(bi + ivec2(0, 3), wx, dx, w3, d3);
  vec3 P = wy.x * w0 + wy.y * w1 + wy.z * w2 + wy.w * w3;
  vec3 Pu = wy.x * d0 + wy.y * d1 + wy.z * d2 + wy.w * d3;
  vec3 Pv = dy.x * w0 + dy.y * w1 + dy.z * w2 + dy.w * w3;
  vN = normalize(cross(Pu, Pv));
  vZ = P.z;
  vUv = aUv;
  vec2 s;
  float glab = 0.0;
  if (uCien == 1) {
    s = P.xy + uCienO * max(P.z, 0.0) + uCienPod + (aUv - 0.5) * 2.0 * uCienR;
  } else {
    s = uC + (P.xy - uC) * (uF / max(uF - P.z, uF * 0.2));
    glab = clamp(-P.z / uF, -0.99, 0.99);
  }
  s += uPrz;
  gl_Position = vec4(s.x / uPl.x * 2.0 - 1.0, 1.0 - s.y / uPl.y * 2.0, glab, 1.0);
}`;

const FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uTex;
uniform sampler2D uTex2;
uniform float uMix;
uniform vec4 uKadr;
uniform vec2 uRozm;
uniform float uRog;
uniform vec3 uKursor;
uniform int uCien;
uniform float uCienR;
uniform float uCienSila;
uniform float uCienBaza;
uniform float uKrycie;
in vec2 vUv;
in vec3 vN;
in float vZ;
out vec4 o;
/* narożnik jak squircle() z lib/squircle.ts (gładkość .6): superelipsa o wykładniku 3,4 na odcinku 1,6 r */
float sq(vec2 p, vec2 b, float a) {
  vec2 q = abs(p) - (b - a);
  vec2 m = max(q, 0.0) / a + 1e-5;
  float l = pow(pow(m.x, 3.4) + pow(m.y, 3.4), 1.0 / 3.4) * a;
  return l + min(max(q.x, q.y), 0.0) - a;
}
const vec3 L = vec3(-0.4, -0.56, 0.726);
const vec3 HV = vec3(-0.2153, -0.3014, 0.9289);
void main() {
  if (uCien == 1) {
    vec2 p = (vUv - 0.5) * (uRozm + 2.0 * uCienR);
    float d = sq(p, uRozm * 0.5, uRog);
    float a = (1.0 - smoothstep(-uCienR, uCienR, d)) * clamp(uCienBaza + vZ / (0.1 * uRozm.y), 0.0, 1.0) * uCienSila * uKrycie;
    o = vec4(vec3(0.086, 0.082, 0.078) * a, a);
    return;
  }
  vec2 p = (vUv - 0.5) * uRozm;
  float d = sq(p, uRozm * 0.5, uRog);
  float a = clamp(0.5 - d / max(fwidth(d), 1e-3), 0.0, 1.0) * uKrycie;
  if (a <= 0.0) discard;
  vec2 t = uKadr.xy + vUv * uKadr.zw;
  /* przesunięcie mipmapy o -0,5: tekstura jest o ok. 30% większa niż zdjęcie na ekranie, a filtr trójliniowy mieszałby
     wtedy pół rozdzielczości i płótno byłoby miększe niż <img> (widać to przy samym najechaniu myszą) */
  vec3 c = texture(uTex, t, -0.5).rgb;
  if (uMix > 0.0) c = mix(c, texture(uTex2, t, -0.5).rgb, uMix);
  vec3 n = normalize(vN);
  if (n.z < 0.0) n = -n;
  /* płasko = dokładnie kolory zdjęcia; fałdy ciemnieją, a strony do światła jaśnieją bez wybielania (jak satyna, nie folia) */
  float dif = dot(n, L) / L.z;
  float sp = max(pow(max(dot(n, HV), 0.0), 40.0) - pow(HV.z, 40.0), 0.0);
  c *= clamp(mix(1.0, dif, 0.88), 0.52, 1.0);
  c += (1.0 - c) * (clamp((dif - 1.0) * 0.5, 0.0, 0.16) + sp * 0.14);
  vec2 dk = (p - uKursor.xy) / (0.2 * uRozm.y);
  c += uKursor.z * 0.05 * exp(-dot(dk, dk));
  o = vec4(c * a, a);
}`;

export type KlatkaTkaniny = {
  /** płótno w px CSS i gęstość (px urządzenia na px CSS) */
  W: number;
  H: number;
  gestosc: number;
  /** przesunięcie rysunku w płótnie (px CSS): płótno stoi na całym pikselu ekranu, a tkanina tam, gdzie zdjęcie */
  prz: [number, number];
  /** rozmiar materiału w px (kształt narożników) i odcinek narożnika (1,6 promienia) */
  rozm: [number, number];
  rog: number;
  /** współrzędne zdjęcia: t = kadr.xy + uv * kadr.zw */
  kadr: [number, number, number, number];
  /** przenikanie do ostrzejszego zdjęcia (druga tekstura) */
  mix: number;
  /** środek perspektywy (px płótna) i ogniskowa (px) */
  C: [number, number];
  F: number;
  /** światło kursora w px materiału od środka, siła */
  kursor: [number, number, number];
  cien: { sila: number; baza: number; r: number; o: [number, number]; pod: [number, number] };
  krycie: number;
};

export type TkaninaGL = Exclude<Awaited<ReturnType<typeof stworzTkanineGL>>, null | "przerwane">;

/** wgrywanie zdjęcia paskami: dalej(budżet ms) wgrywa kolejne paski; 1 = tekstura gotowa, 0 = jeszcze nie, -1 = przerwane */
export type Wgrywanie = { readonly szer: number; dalej(budzet: number): -1 | 0 | 1 };

/** pikseli na jeden pasek: 1920 px szerokości to ok. 50 wierszy, ok. 1,5 ms na telefonie (CPU x4) */
const PAS = 98304;

/**
 * null, gdy nie ma WebGL2 (albo tylko programowy): wtedy zostaje zwykłe zdjęcie; "przerwane", gdy czekaj() dało false
 * (odjechano od sekcji) albo kontekst zginął w trakcie. czekaj() to wolna chwila strony: kompilacja shaderów idzie w tle sterownika (KHR_parallel_shader_compile), a
 * strona tylko pyta, czy już gotowe. Pytanie o wynik linkowania od razu czekało na całą kompilację: kilkadziesiąt ms
 * postoju w jednym zadaniu, akurat gdy ktoś przewija do sekcji.
 */
export async function stworzTkanineGL(cv: HTMLCanvasElement, nx: number, ny: number, podzial: number, naUtrate: () => void, czekaj: () => Promise<boolean>) {
  const gl = cv.getContext("webgl2", {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: true,
    stencil: false,
    failIfMajorPerformanceCaveat: true,
  });
  if (!gl) return null;
  const porzuc = () => gl.getExtension("WEBGL_lose_context")?.loseContext();
  const rownolegle = gl.getExtension("KHR_parallel_shader_compile");
  const cien = (typ: number, src: string) => {
    const s = gl.createShader(typ)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  };
  const pr = gl.createProgram(),
    vs = cien(gl.VERTEX_SHADER, VS),
    fs = cien(gl.FRAGMENT_SHADER, FS);
  gl.attachShader(pr, vs);
  gl.attachShader(pr, fs);
  gl.linkProgram(pr);
  if (rownolegle)
    while (!gl.getProgramParameter(pr, rownolegle.COMPLETION_STATUS_KHR)) {
      if (!(await czekaj()) || gl.isContextLost()) {
        porzuc();
        return "przerwane" as const;
      }
    }
  else if (!(await czekaj())) {
    porzuc();
    return "przerwane" as const;
  }
  if (gl.isContextLost()) return "przerwane" as const;
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) {
    if (!gl.isContextLost()) console.warn("Tkanina:", gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs), gl.getProgramInfoLog(pr));
    porzuc();
    return null;
  }
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  gl.useProgram(pr);
  const U: Record<string, WebGLUniformLocation | null> = {};
  for (const n of ["uPoz", "uN", "uPl", "uPrz", "uC", "uF", "uCien", "uCienO", "uCienPod", "uCienR", "uTex", "uTex2", "uMix", "uKadr", "uRozm", "uRog", "uKursor", "uCienSila", "uCienBaza", "uKrycie"])
    U[n] = gl.getUniformLocation(pr, n);
  gl.uniform1i(U.uPoz, 0);
  gl.uniform1i(U.uTex, 1);
  gl.uniform1i(U.uTex2, 2);
  gl.uniform2f(U.uN, nx, ny);

  /* gęsta siatka rysunku: podzial odcinków na każde oczko fizyki */
  const mx = (nx - 1) * podzial + 1,
    my = (ny - 1) * podzial + 1;
  const uv = new Float32Array(mx * my * 2);
  for (let j = 0; j < my; j++)
    for (let i = 0; i < mx; i++) {
      uv[(j * mx + i) * 2] = i / (mx - 1);
      uv[(j * mx + i) * 2 + 1] = j / (my - 1);
    }
  const ind = new Uint16Array((mx - 1) * (my - 1) * 6);
  let q = 0;
  for (let j = 0; j < my - 1; j++)
    for (let i = 0; i < mx - 1; i++) {
      const a = j * mx + i;
      ind.set([a, a + 1, a + mx, a + 1, a + mx + 1, a + mx], q);
      q += 6;
    }
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const vb = gl.createBuffer(),
    ib = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vb);
  gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ind, gl.STATIC_DRAW);
  const ileInd = ind.length;

  /* pozycje punktów z obwódką: (nx + 2) x (ny + 2) RGBA float */
  const tw = nx + 2,
    th = ny + 2;
  const poz = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, poz);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, tw, th, 0, gl.RGBA, gl.FLOAT, null);
  for (const [k, w] of [
    [gl.TEXTURE_MIN_FILTER, gl.NEAREST],
    [gl.TEXTURE_MAG_FILTER, gl.NEAREST],
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
  ])
    gl.texParameteri(gl.TEXTURE_2D, k, w);

  const aniz = gl.getExtension("EXT_texture_filter_anisotropic");
  const zdjecia: (WebGLTexture | null)[] = [null, null];
  /** tekstury w trakcie wgrywania (jeszcze nieużywane w rysunku) i ich źródła */
  const wgrywane: ({ t: WebGLTexture; zr: ImageBitmap | HTMLImageElement } | null)[] = [null, null];
  const jednostka = (ktore: 0 | 1) => gl.activeTexture(ktore ? gl.TEXTURE2 : gl.TEXTURE1);
  const zamknijZrodlo = (zr: ImageBitmap | HTMLImageElement) => {
    if ("close" in zr) zr.close();
  };
  const przerwij = (ktore: 0 | 1) => {
    const w = wgrywane[ktore];
    if (!w) return;
    wgrywane[ktore] = null;
    if (zyje) gl.deleteTexture(w.t);
    zamknijZrodlo(w.zr);
  };
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.depthFunc(gl.LESS);

  let zyje = true;
  const utrata = (e: Event) => {
    e.preventDefault();
    if (!zyje) return;
    zyje = false;
    naUtrate();
  };
  cv.addEventListener("webglcontextlost", utrata);
  /* bez isContextLost() w każdej klatce: to synchroniczne pytanie procesu GPU; utratę zgłasza zdarzenie */
  const dziala = () => zyje;

  return {
    dziala,
    /** pozycje z Tkanina.doTekstury() */
    pozycje(dane: Float32Array) {
      if (!dziala()) return;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, poz);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, tw, th, gl.RGBA, gl.FLOAT, dane);
    },
    /**
     * Zdjęcie do tekstury (0 = zwykłe, 1 = ostrzejsze do dużego widoku), paskami: texStorage2D od razu rezerwuje całą
     * piramidę mipmap, potem texSubImage2D po kilkadziesiąt wierszy (UNPACK_SKIP_ROWS wybiera pasek z ImageBitmap), a na
     * końcu generateMipmap. Całe 1920 px naraz to 36 ms w jednym zadaniu (telefon, CPU x4), czyli zgubione klatki lotu.
     * Do końca wgrywania rysunek używa poprzedniej tekstury. Źródło zamyka się po wgraniu albo przerwaniu.
     */
    wgraj(zr: ImageBitmap | HTMLImageElement, ktore: 0 | 1): Wgrywanie | null {
      przerwij(ktore);
      if (!dziala()) {
        zamknijZrodlo(zr);
        return null;
      }
      const obraz = !("close" in zr),
        w = obraz ? zr.naturalWidth : zr.width,
        h = obraz ? zr.naturalHeight : zr.height;
      const t = gl.createTexture();
      jednostka(ktore);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(w, h, 1))) + 1, gl.RGBA8, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (aniz) gl.texParameterf(gl.TEXTURE_2D, aniz.TEXTURE_MAX_ANISOTROPY_EXT, 4);
      const moje = { t, zr };
      wgrywane[ktore] = moje;
      let y = 0;
      const wiersze = Math.max(8, Math.floor(PAS / Math.max(w, 1)));
      return {
        szer: w,
        dalej(budzet) {
          if (wgrywane[ktore] !== moje || !dziala()) return -1;
          const t0 = performance.now();
          jednostka(ktore);
          gl.bindTexture(gl.TEXTURE_2D, t);
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
          if (obraz) {
            /* <img> (bez wątku do dekodowania): paski z obrazu za każdym razem rozpakowują go całego, więc naraz */
            gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, zr);
            y = h;
          } else {
            do {
              const n = Math.min(wiersze, h - y);
              gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y);
              gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, w, n, gl.RGBA, gl.UNSIGNED_BYTE, zr);
              y += n;
            } while (y < h && performance.now() - t0 < budzet);
            gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
          }
          if (y < h) return 0;
          gl.generateMipmap(gl.TEXTURE_2D);
          if (zdjecia[ktore]) gl.deleteTexture(zdjecia[ktore]);
          zdjecia[ktore] = t;
          wgrywane[ktore] = null;
          zamknijZrodlo(zr);
          return 1;
        },
      };
    },
    maZdjecie: (ktore: 0 | 1) => !!zdjecia[ktore],
    /** wgrywa się albo już jest */
    maLubWgrywa: (ktore: 0 | 1) => !!zdjecia[ktore] || !!wgrywane[ktore],
    zwolnijZdjecie(ktore: 0 | 1) {
      przerwij(ktore);
      if (zdjecia[ktore] && dziala()) gl.deleteTexture(zdjecia[ktore]);
      zdjecia[ktore] = null;
    },
    rysuj(k: KlatkaTkaniny) {
      if (!dziala() || !zdjecia[0]) return false;
      const w = Math.max(1, Math.round(k.W * k.gestosc)),
        h = Math.max(1, Math.round(k.H * k.gestosc));
      if (cv.width !== w || cv.height !== h) {
        cv.width = w;
        cv.height = h;
      }
      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 0);
      gl.depthMask(true);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(pr);
      gl.bindVertexArray(vao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, poz);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, zdjecia[0]);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, zdjecia[1] ?? zdjecia[0]);
      gl.uniform2f(U.uPl, k.W, k.H);
      gl.uniform2f(U.uPrz, k.prz[0], k.prz[1]);
      gl.uniform2f(U.uC, k.C[0], k.C[1]);
      gl.uniform1f(U.uF, k.F);
      gl.uniform2f(U.uRozm, k.rozm[0], k.rozm[1]);
      gl.uniform1f(U.uRog, Math.min(k.rog, Math.min(k.rozm[0], k.rozm[1]) * 0.5));
      gl.uniform4f(U.uKadr, k.kadr[0], k.kadr[1], k.kadr[2], k.kadr[3]);
      gl.uniform1f(U.uMix, zdjecia[1] ? k.mix : 0);
      gl.uniform3f(U.uKursor, k.kursor[0], k.kursor[1], k.kursor[2]);
      gl.uniform1f(U.uKrycie, k.krycie);
      gl.uniform1f(U.uCienR, k.cien.r);
      gl.uniform2f(U.uCienO, k.cien.o[0], k.cien.o[1]);
      gl.uniform2f(U.uCienPod, k.cien.pod[0], k.cien.pod[1]);
      gl.uniform1f(U.uCienSila, k.cien.sila);
      gl.uniform1f(U.uCienBaza, k.cien.baza);
      if (k.cien.sila > 0.002) {
        gl.disable(gl.DEPTH_TEST);
        gl.depthMask(false);
        gl.uniform1i(U.uCien, 1);
        gl.drawElements(gl.TRIANGLES, ileInd, gl.UNSIGNED_SHORT, 0);
        gl.depthMask(true);
      }
      gl.enable(gl.DEPTH_TEST);
      gl.uniform1i(U.uCien, 0);
      gl.drawElements(gl.TRIANGLES, ileInd, gl.UNSIGNED_SHORT, 0);
      return true;
    },
    /** płótno oddaje pamięć (tkanina śpi płasko); wraca z pierwszym rysunkiem */
    odpocznij() {
      if (cv.width > 1) cv.width = cv.height = 1;
    },
    /**
     * Rozmiar płótna zawczasu (px urządzenia), w wolnej chwili: zmiana rozmiaru czeka na procesor graficzny (GetError
     * i sprawdzenie bufora), więc w pierwszej klatce ruchu doliczała się do niej cała praca, która jeszcze tam czekała.
     */
    rozmiar(w: number, h: number) {
      if (!dziala()) return;
      w = Math.max(1, Math.round(w));
      h = Math.max(1, Math.round(h));
      if (cv.width !== w || cv.height !== h) {
        cv.width = w;
        cv.height = h;
      }
    },
    zniszcz() {
      przerwij(0);
      przerwij(1);
      if (!zyje) {
        cv.removeEventListener("webglcontextlost", utrata);
        return;
      }
      zyje = false;
      cv.removeEventListener("webglcontextlost", utrata);
      if (!gl.isContextLost()) {
        zdjecia.forEach((t) => t && gl.deleteTexture(t));
        gl.deleteTexture(poz);
        gl.deleteBuffer(vb);
        gl.deleteBuffer(ib);
        gl.deleteVertexArray(vao);
        gl.deleteProgram(pr);
      }
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
