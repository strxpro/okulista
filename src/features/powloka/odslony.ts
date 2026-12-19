import { clamp, czyMniejRuchu, ss } from "@/lib/ruch";

/*
 * Cztery odsłony tekstu (ruch.js z rozpiski). Czysty DOM:
 *   ost   Ostrość: podwójny obraz każdego słowa schodzi się w jeden, światło między literami się zamyka (duże nagłówki)
 *   kur   Kurtyna: wiersze wysuwają się spod krawędzi (opisy, leady)
 *   tab   Tablica: litery przeskakują po E F P T O Z L D, aż ułożą się w słowo (krótkie tytuły, do 32 znaków)
 *   socz  Soczewka: okrągłe szkło jedzie po nagłówku i go odsłania (tytuły sekcji)
 * Bez rozmycia. Tekst jest cięty dopiero w chwili odsłony i wraca do pierwotnych węzłów zaraz po niej,
 * więc React zawsze widzi swoje węzły (zmiana języka po odsłonie działa normalnie).
 * Przed odsłoną element jest tylko przezroczysty (html.pw-ru .pw-odsl). Bez JS i przy mniejszym ruchu wszystko stoi od razu.
 */
export type TypOdslony = "ost" | "kur" | "tab" | "socz";
export const TYPY_ODSLON: readonly TypOdslony[] = ["ost", "kur", "tab", "socz"];
export type OpcjeOdslony = { tempo?: number; odrazu?: boolean };

type Stan = { typ: TypOdslony; tempo: number; tok: number; gra: boolean; byl: boolean; zap: [Text, Node[]][] };
const STAN = new WeakMap<HTMLElement, Stan>();
const H = () => document.documentElement;
const klatka = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
const czekaj = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/* rampa prędkości w czasie (RAMPA z ruch.js): szybko, prawie stoi (nigdy całkiem), znowu szybko */
const RAMPA = (() => {
  const n = 400,
    v = (t: number) => 0.09 + 1.9 * ss(0, 0.1, t) * (1 - ss(0.2, 0.36, t)) + 2.1 * ss(0.6, 0.74, t) * (1 - ss(0.86, 1, t)),
    a = [0];
  for (let i = 1; i <= n; i++) a.push(a[i - 1] + v((i - 0.5) / n));
  return a.map((x) => x / a[n]);
})();
const rampa = (t: number) => {
  const x = clamp(t) * 400,
    i = Math.min(399, x | 0);
  return RAMPA[i] + (RAMPA[i + 1] - RAMPA[i]) * (x - i);
};

/* cięcie na słowa: spacje zostają tekstem, twarda spacja zostaje w słowie */
const BIALE = /([ \t\n\r]+)/,
  TYLKO_BIALE = /^[ \t\n\r]+$/;
function tnij(el: HTMLElement, s: Stan, slowo: (c: string) => Node) {
  const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT),
    tx: Text[] = [];
  while (tw.nextNode()) tx.push(tw.currentNode as Text);
  for (const t of tx) {
    if (t.parentElement?.closest(".pw-odsl-lupa")) continue;
    const cz = t.data.split(BIALE).filter(Boolean);
    if (!cz.some((c) => !TYLKO_BIALE.test(c))) continue;
    const nowe = cz.map((c) => (TYLKO_BIALE.test(c) ? document.createTextNode(c) : slowo(c)));
    t.replaceWith(...nowe);
    s.zap.push([t, nowe]);
  }
}
function cofnij(el: HTMLElement, s: Stan) {
  el.querySelectorAll(".pw-w").forEach((w) => {
    const wi = w.firstChild;
    if (wi) w.replaceWith(...Array.from(wi.childNodes));
    else w.remove();
  });
  for (const [t, nowe] of s.zap) {
    const a = nowe.find((n) => n.parentNode);
    if (a) {
      a.parentNode!.insertBefore(t, a);
      nowe.forEach((n) => (n as ChildNode).remove());
    }
  }
  s.zap = [];
  el.querySelectorAll(".pw-odsl-lupa").forEach((l) => l.remove());
}

const GRA: Record<TypOdslony, (el: HTMLElement, s: Stan, tok: number) => Promise<void>> = {
  async ost(el, s) {
    let i = 0;
    tnij(el, s, (c) => {
      const sp = document.createElement("span");
      sp.className = "pw-s";
      sp.textContent = c;
      sp.style.setProperty("--n", String([...c].length));
      sp.style.setProperty("--i", String(i++));
      return sp;
    });
    el.style.setProperty("--ls0", (parseFloat(getComputedStyle(el).letterSpacing) || 0).toFixed(2) + "px");
    const krok = Math.min(70, 900 / Math.max(1, i));
    el.style.setProperty("--pw-krok", krok.toFixed(1) + "ms");
    el.classList.add("pw-gra");
    void el.offsetWidth;
    await klatka();
    el.classList.add("pw-jest");
    await czekaj((i - 1) * krok + 1200);
  },
  async kur(el, s) {
    if (document.fonts) await document.fonts.ready;
    const sl: HTMLElement[] = [];
    tnij(el, s, (c) => {
      const sp = document.createElement("span");
      sp.className = "pw-ks";
      sp.textContent = c;
      sl.push(sp);
      return sp;
    });
    const linia = new Map<Node, number>(),
      tops: number[] = [];
    let li = -1,
      top = -1e9;
    for (const sp of sl) {
      const r = sp.getClientRects()[0],
        t = r ? r.top : top;
      if (t > top + 3) {
        li++;
        top = t;
        tops.push(t);
      }
      linia.set(sp, li);
    }
    /* wstawka w środku zdania jedzie w wierszu, w którym się zaczyna */
    const ktora = (n: Node) => {
      const z = linia.get(n);
      if (z !== undefined) return z;
      if (n.nodeType !== 1) return -1;
      const r = (n as Element).getClientRects()[0];
      if (!r) return -1;
      let k = 0;
      tops.forEach((t, i) => {
        if (t <= r.top + 3) k = i;
      });
      return k;
    };
    let cur: HTMLElement | null = null,
      teraz = -1;
    for (const n of Array.from(el.childNodes)) {
      const k = ktora(n);
      if (k >= 0 && k !== teraz) {
        teraz = k;
        const w = document.createElement("span"),
          wi = document.createElement("span");
        w.className = "pw-w";
        wi.className = "pw-wi";
        wi.style.setProperty("--i", String(teraz));
        w.append(wi);
        el.insertBefore(w, n);
        cur = wi;
      }
      if (cur) cur.append(n);
    }
    el.style.setProperty("--pw-t", String(s.tempo));
    el.classList.add("pw-gra");
    void el.offsetWidth;
    await klatka();
    el.classList.add("pw-jest");
    await czekaj((li * 74 + 810) * s.tempo);
  },
  tab(el, s, tok) {
    const zn: (HTMLElement & { _lit?: boolean; _m?: boolean; _f?: number; _k?: number })[] = [],
      ba = getComputedStyle(el).wordBreak === "break-all";
    tnij(el, s, (c) => {
      const w = document.createElement("span");
      w.className = ba ? "pw-zw" : "pw-zw nw";
      for (const ch of c) {
        const sp = document.createElement("span") as (typeof zn)[number];
        sp.className = "pw-z pw-z0";
        sp.textContent = ch;
        sp._lit = /[\p{L}\p{N}]/u.test(ch);
        sp._m = ch !== ch.toUpperCase();
        zn.push(sp);
        w.append(sp);
      }
      return w;
    });
    el.style.setProperty("--pw-c", getComputedStyle(el).color);
    el.classList.add("pw-gra", "pw-jest");
    const n = zn.length,
      krok = Math.min(30, 380 / Math.max(1, n)),
      CZ = 240,
      t0 = performance.now();
    return new Promise((res) => {
      const f = (now: number) => {
        if (s.tok !== tok) return res();
        const t = now - t0;
        let koniec = true;
        zn.forEach((sp, i) => {
          const u = t - i * krok;
          if (u < CZ) koniec = false;
          if (u < 0) return;
          if (u >= CZ || !sp._lit) {
            if (sp._f !== 2) {
              sp._f = 2;
              sp.className = "pw-z";
            }
            return;
          }
          const k = (u / 62) | 0;
          if (sp._k !== k) {
            sp._k = k;
            sp.dataset.z = (sp._m ? "efptozld" : "EFPTOZLD")[(i * 5 + k * 3 + 2) % 8];
            sp.className = "pw-z pw-z1";
          }
        });
        if (koniec) res();
        else requestAnimationFrame(f);
      };
      requestAnimationFrame(f);
    });
  },
  socz(el, s, tok) {
    const r = el.getBoundingClientRect(),
      rg = document.createRange();
    rg.selectNodeContents(el);
    const tr = rg.getBoundingClientRect(),
      h = el.offsetHeight,
      k = r.width / (el.offsetWidth || 1) || 1;
    const R = Math.max(h * 0.62, 40),
      y = h / 2,
      x0 = (tr.left - r.left) / k - R * 1.15,
      x1 = (tr.right - r.left) / k + R * 1.15,
      T = 1400,
      pos = el.style.position,
      L = document.createElement("i");
    L.className = "pw-odsl-lupa";
    L.setAttribute("aria-hidden", "true");
    L.style.width = L.style.height = 2 * R + "px";
    if (getComputedStyle(el).position === "static") el.style.position = "relative";
    el.append(L);
    el.style.transformOrigin = "0 50%";
    const sprzataj = () => {
      L.remove();
      el.style.clipPath = el.style.transform = el.style.transformOrigin = "";
      el.style.position = pos;
    };
    const f1 = (v: number) => v.toFixed(1);
    const ramka = (t: number) => {
      const x = x0 + (x1 - x0) * rampa(t),
        o = clamp(Math.min(t / 0.1, (1 - t) / 0.16)),
        Q = R + 2;
      el.style.clipPath = `path("M-4000 -4000H${f1(x)}V${f1(h + 4000)}H-4000ZM${f1(x + Q)} ${f1(y)}A${f1(Q)} ${f1(Q)} 0 1 1 ${f1(x - Q)} ${f1(y)}A${f1(Q)} ${f1(Q)} 0 1 1 ${f1(x + Q)} ${f1(y)}Z")`;
      el.style.transform = `scale(${(1 + 0.04 * (1 - t) ** 3).toFixed(4)})`;
      L.style.opacity = o.toFixed(3);
      L.style.transform = `translate(${f1(x - R)}px,${f1(y - R)}px) scale(${(0.9 + 0.1 * o).toFixed(3)})`;
    };
    ramka(0);
    el.classList.add("pw-gra", "pw-jest");
    const t0 = performance.now();
    return new Promise((res) => {
      const f = (now: number) => {
        if (s.tok !== tok) {
          sprzataj();
          return res();
        }
        const t = clamp((now - t0) / T);
        ramka(t);
        if (t < 1) requestAnimationFrame(f);
        else {
          sprzataj();
          res();
        }
      };
      requestAnimationFrame(f);
    });
  },
};

async function odslon(el: HTMLElement) {
  const s = STAN.get(el);
  if (!s || s.gra || s.byl) return;
  const tok = ++s.tok;
  s.gra = true;
  await klatka();
  if (s.tok !== tok || !el.isConnected) return;
  try {
    await GRA[s.typ](el, s, tok);
  } catch {
    /* odsłona to ozdoba: przy błędzie tekst po prostu staje */
  }
  if (s.tok === tok) {
    cofnij(el, s);
    el.classList.remove("pw-gra");
    el.classList.add("pw-jest");
    s.gra = false;
    s.byl = true;
  }
}

let io: IntersectionObserver | null = null;
function obserwator() {
  if (!io)
    io = new IntersectionObserver(
      (es) => {
        let k = 0;
        for (const e of es)
          if (e.isIntersecting) {
            io!.unobserve(e.target);
            const el = e.target as HTMLElement,
              d = k++ * 90;
            if (d) setTimeout(() => odslon(el), d);
            else void odslon(el);
          }
      },
      { rootMargin: "0px 0px -8% 0px" },
    );
  return io;
}

/** Czy odsłony działają (html.pw-ru: ruch włączony i JS gotowy). */
export const odslonyWlaczone = () => typeof document !== "undefined" && H().classList.contains("pw-ru");

/** Włącza odsłony na stronie (powłoka robi to raz). Zwraca wyłączenie. */
export function wlaczOdslony(): () => void {
  if (czyMniejRuchu() || !("IntersectionObserver" in window)) return () => {};
  H().classList.add("pw-ru");
  const druk = () => H().classList.remove("pw-ru");
  addEventListener("beforeprint", druk);
  return () => {
    removeEventListener("beforeprint", druk);
    H().classList.remove("pw-ru");
  };
}

/** Dla Kurtyny: tylko zwykły tekst z wstawkami (bez akapitów, list, obrazków, przycisków). */
const ZLOZONE = "br,div,p,ul,ol,img,svg,button,input,select,textarea";

/**
 * Przygotowuje element do odsłony, gdy wjedzie na ekran. Element widoczny już teraz zostaje w spokoju,
 * chyba że odrazu: true (wtedy odsłania się od razu, gdy jest na ekranie). Zwraca sprzątanie.
 */
export function odslona(el: HTMLElement, typ: TypOdslony, o: OpcjeOdslony = {}): () => void {
  if (!odslonyWlaczone() || STAN.has(el)) return () => {};
  if (typ === "tab" && (el.textContent || "").trim().length > 32) return () => {};
  if (typ === "kur" && el.querySelector(ZLOZONE)) return () => {};
  const r = el.getBoundingClientRect();
  if (!r.width && !r.height) return () => {};
  if (!o.odrazu && r.top < innerHeight * 0.92) return () => {};
  const s: Stan = { typ, tempo: o.tempo ?? 1, tok: 0, gra: false, byl: false, zap: [] };
  STAN.set(el, s);
  el.classList.add("pw-odsl", "pw-" + typ);
  obserwator().observe(el);
  return () => {
    io?.unobserve(el);
    s.tok++;
    cofnij(el, s);
    el.classList.remove("pw-odsl", "pw-" + typ, "pw-gra");
    el.classList.add("pw-jest");
    el.style.clipPath = el.style.transform = el.style.transformOrigin = "";
    STAN.delete(el);
  };
}

/* ---------- plan strony: gdzie która odsłona, gdy sekcja sama nie powie (data-odslona) ---------- */
const POZA = "#start,[data-pelny],[data-bez-odslony],[role=dialog],dialog,[aria-hidden=true],.pw-lupa,.pw-menu,.vh,.sr-only";
const PLAN: [string, TypOdslony | "naprzemian", number?][] = [
  ["main [data-sekcja] h2.naglowek, main .sek > .wrap > h2", "naprzemian"],
  ["main [data-sekcja] .lead, main .sek .lead", "kur", 0.8],
  ["main [data-sekcja] h3.tab, main [data-sekcja] .tab-tytul", "tab"],
  [".pw-prawne h1", "ost"],
  [".pw-tresc h2", "kur", 0.8],
];

/**
 * Szuka elementów do odsłony: najpierw [data-odslona="ost|kur|tab|socz"] (data-odslona-tempo, data-odslona-odrazu),
 * potem plan strony. Wywoływane przy wejściu na stronę i gdy w treści pojawi się coś nowego.
 */
export function skanujOdslony(korzen: ParentNode = document) {
  if (!odslonyWlaczone()) return;
  korzen.querySelectorAll<HTMLElement>("[data-odslona]").forEach((el) => {
    const t = el.dataset.odslona as TypOdslony;
    if (!TYPY_ODSLON.includes(t) || STAN.has(el) || el.closest("[data-bez-odslony]")) return;
    odslona(el, t, { tempo: el.dataset.odslonaTempo ? +el.dataset.odslonaTempo : undefined, odrazu: el.dataset.odslonaOdrazu != null });
  });
  let i = 0;
  for (const [sel, typ, tempo] of PLAN)
    korzen.querySelectorAll<HTMLElement>(sel).forEach((el) => {
      if (STAN.has(el) || el.dataset.odslona || el.closest(POZA)) return;
      const t: TypOdslony = typ === "naprzemian" ? (i++ % 2 ? "socz" : "ost") : typ;
      odslona(el, t, { tempo });
    });
}
