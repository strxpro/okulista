"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent as RKeyboardEvent } from "react";
import { slowaOprawek } from "@/i18n/oprawki";
import { slowaWspolne } from "@/i18n/wspolne";
import { useJezyk } from "@/i18n/klient";
import { t } from "@/i18n/slownik";
import { WarstwySzkla } from "@/components/ui/szklo";
import { Przycisk } from "@/components/ui/przycisk";
import { ZmienTekst } from "@/components/ui/zmien-tekst";
import { clamp, czyMniejRuchu, EXPO } from "@/lib/ruch";
import { stanStrony } from "@/lib/szyna";
import { naPrzewijanie } from "@/lib/przewijanie";
import { bezKlatki, okno, wKlatce, type Zadanie } from "@/lib/klatka";
import { cn } from "@/lib/utils";
import { ileAktywnych, KROK, pustyFiltr, type Dla, type Filtr, type Granice, type Material, type Rodzaj } from "./dane";
import { PolaFiltrow, przelacz } from "./filtry-pola";

/*
 * Szklany pasek filtrów (port galeria.js): pasek u góry galerii, okrągła ikona, gdy wchodzisz głębiej albo przechodzisz
 * na zwykłą siatkę, panel po kliknięciu. Szkło płynnie zmienia szerokość i wysokość między stanami, treść przenika się
 * w środku. Pola panelu są w filtry-pola.tsx. Telefon ma zamiast tego kółko z arkuszem (filtry-telefon.tsx).
 */
type Stan = "pasek" | "ikona" | "panel";
type Chip = "" | "nowosc" | "typ:korekcyjne" | "typ:przeciwsloneczne" | "dla:damskie" | "dla:meskie" | "material:metal" | "material:acetat" | "cena:900";
const CHIPY: Chip[] = ["", "nowosc", "typ:korekcyjne", "typ:przeciwsloneczne", "dla:damskie", "dla:meskie", "material:metal", "material:acetat", "cena:900"];
const CENA_CHIPU = 900;

function przelaczChip(f: Filtr, g: Granice, c: Chip): Filtr {
  if (!c) return pustyFiltr(g);
  if (c === "nowosc") return { ...f, nowosc: !f.nowosc };
  if (c === "cena:900") {
    if (f.od === g.min && f.do === CENA_CHIPU) return { ...f, do: g.max };
    return { ...f, od: g.min, do: clamp(CENA_CHIPU, g.min + KROK, g.max) };
  }
  const [grupa, v] = c.split(":") as ["typ" | "dla" | "material", string];
  if (grupa === "typ") return { ...f, rodzaj: przelacz(f.rodzaj, v as Rodzaj) };
  if (grupa === "dla") return { ...f, dla: przelacz(f.dla, v as Dla) };
  return { ...f, material: przelacz(f.material, v as Material) };
}
function wcisniety(f: Filtr, g: Granice, c: Chip): boolean {
  if (!c) return ileAktywnych(f, g) === 0;
  if (c === "nowosc") return f.nowosc;
  if (c === "cena:900") return f.od === g.min && f.do === CENA_CHIPU;
  const [grupa, v] = c.split(":");
  if (grupa === "typ") return f.rodzaj.includes(v as Rodzaj);
  if (grupa === "dla") return f.dla.includes(v as Dla);
  return f.material.includes(v as Material);
}

/* pasek przewija się w bok: miękki brzeg tam, gdzie jest coś jeszcze */
function brzegi(el: HTMLElement | null) {
  if (!el) return;
  const m = el.scrollWidth - el.clientWidth;
  const ile = (v: number) => `${clamp(v * 1.2, 0, 72).toFixed(1)}px`;
  el.style.setProperty("--l", ile(el.scrollLeft));
  el.style.setProperty("--p", ile(m - el.scrollLeft));
}

export function Filtry({
  filtr,
  granice: g,
  pop,
  ile,
  lista,
  onZmien,
  onSprowadz,
  onPodskok,
}: {
  filtr: Filtr;
  granice: Granice;
  pop: number[];
  ile: number;
  lista: boolean;
  onZmien(f: Filtr): void;
  onSprowadz(): void;
  onPodskok(): void;
}) {
  const jezyk = useJezyk();
  const s = t(slowaOprawek, jezyk);
  const sw = t(slowaWspolne, jezyk);
  const uid = useId();
  const panelId = `${uid}-panel`;
  const [fstan, setFstan] = useState<Stan>("pasek");
  const [otwarty, setOtwarty] = useState(false);
  const fl = useRef<HTMLDivElement>(null);
  const ik = useRef<HTMLButtonElement>(null);
  const ci = useRef<HTMLDivElement>(null);
  const pn = useRef<HTMLDivElement>(null);
  const przed = useRef<DOMRect | null>(null);
  const zPanelu = useRef(false);
  const mt = useRef(0);
  const fstanRef = useRef<Stan>("pasek");
  const otwartyRef = useRef(false);

  const n = ileAktywnych(filtr, g);

  /* ---- wymiary: szerokość paska, panelu i jego wysokość (dół kończy się nad dolnym paskiem strony) ---- */
  const wymiary = useCallback(() => {
    const el = fl.current,
      sk = el?.closest<HTMLElement>(".op-sklep");
    if (!el || !sk) return;
    const cs = getComputedStyle(el),
      m = parseFloat(cs.left) || 20,
      W = sk.clientWidth,
      waski = W < 700;
    const wid = sk.querySelector<HTMLElement>(".op-widok");
    el.style.setProperty("--fmax", `${Math.max(200, W - 2 * m - (waski || lista || fstanRef.current === "panel" ? 0 : wid ? wid.offsetWidth + 14 : 0))}px`);
    el.style.setProperty("--pw", `${Math.min(620, W - 2 * m)}px`);
    el.style.setProperty("--ph", `${Math.max(280, innerHeight - (parseFloat(cs.top) || 90) - 96)}px`);
  }, [lista]);

  /* ---- morf: szerokość i wysokość szkła płyną między stanami ---- */
  const morf = useCallback((nowy: Stan) => {
    if (nowy === fstanRef.current) return;
    zPanelu.current = fstanRef.current === "panel" && nowy === "ikona";
    przed.current = fl.current?.getBoundingClientRect() ?? null;
    fstanRef.current = nowy;
    setFstan(nowy);
  }, []);

  useLayoutEffect(() => {
    const el = fl.current;
    if (!el) return;
    const a = przed.current;
    przed.current = null;
    wymiary();
    const tr = el.querySelector<HTMLElement>(".op-f-tresc");
    if (tr) tr.style.transition = zPanelu.current ? "none" : "";
    el.getAnimations().forEach((q) => {
      if (q.id === "morf") q.cancel();
    });
    const b = el.getBoundingClientRect();
    if (!a || czyMniejRuchu() || !a.width || !b.width) {
      el.removeAttribute("data-ruch");
      return;
    }
    const my = ++mt.current;
    el.setAttribute("data-ruch", "");
    const an = el.animate([{ width: `${a.width}px`, height: `${a.height}px` }, { width: `${b.width}px`, height: `${b.height}px` }], {
      duration: fstan === "panel" ? 720 : 620,
      easing: fstan === "ikona" ? "cubic-bezier(.7,0,.2,1)" : EXPO,
      id: "morf",
    });
    if (fstan === "panel" && pn.current)
      pn.current.animate([{ opacity: 0, filter: "blur(10px)", transform: "translateY(-10px) scale(.98)" }, { opacity: 1, filter: "blur(0)", transform: "none" }], {
        duration: 560,
        delay: 120,
        easing: EXPO,
        fill: "backwards",
      });
    if (fstan === "pasek" && ci.current)
      ci.current.animate([{ opacity: 0, filter: "blur(8px)" }, { opacity: 1, filter: "blur(0)" }], { duration: 480, delay: 140, easing: EXPO, fill: "backwards" });
    ik.current?.animate([{ transform: "scale(.86) rotate(-12deg)" }, { transform: "none" }], { duration: 620, easing: "cubic-bezier(.34,1.56,.64,1)" });
    an.finished
      .catch(() => undefined)
      .then(() => {
        if (my === mt.current) el.removeAttribute("data-ruch");
      });
  }, [fstan, wymiary]);

  /* r: prostokąt sekcji zmierzony w fazie czytaj wspólnej klatki (bez niego mierzy sam) */
  const auto = useCallback(
    (r = fl.current?.closest<HTMLElement>(".op-sklep")?.getBoundingClientRect()): Stan => (lista || (r && r.top < -okno().h * 0.16) ? "ikona" : "pasek"),
    [lista],
  );

  const otworzPanel = useCallback(() => {
    if (otwartyRef.current) return;
    otwartyRef.current = true;
    setOtwarty(true);
    morf("panel");
  }, [morf]);
  const zamknijPanel = useCallback(
    (fokus: boolean) => {
      if (!otwartyRef.current) return;
      const wSrodku = !!fl.current?.contains(document.activeElement);
      otwartyRef.current = false;
      setOtwarty(false);
      morf(auto());
      if (fokus || wSrodku) ik.current?.focus({ preventScroll: true });
    },
    [morf, auto],
  );

  /* koniec sekcji: kółko filtrów gaśnie, zanim dojedzie do niego karta "Oprawki" (stoi w tym samym rogu) */
  const koniec = useCallback(
    (r = fl.current?.closest<HTMLElement>(".op-sklep")?.getBoundingClientRect()) => {
      const el = fl.current;
      if (el && r) el.toggleAttribute("data-znika", !otwartyRef.current && r.bottom < (lista ? 190 : 320));
    },
    [lista],
  );

  /* stan zależny od przewijania i trybu siatki: sekcję mierzy faza czytaj wspólnej klatki, zapis idzie w fazie pisz
     (wcześniej własny requestAnimationFrame mierzył ją po cudzych zapisach i wymuszał układ w każdej klatce przewijania) */
  useEffect(() => {
    if (!otwartyRef.current) morf(auto());
    koniec();
    let r: DOMRect | undefined;
    const zad: Zadanie = {
      czytaj: () => {
        r = fl.current?.closest<HTMLElement>(".op-sklep")?.getBoundingClientRect();
        /* morf tylko mierzy pasek i zmienia stan Reacta, więc może tu */
        if (r && !otwartyRef.current) morf(auto(r));
      },
      pisz: () => {
        if (r) koniec(r);
      },
    };
    const zdejmij = naPrzewijanie(() => wKlatce(zad));
    const odpisz = () => {
      zdejmij();
      bezKlatki(zad);
    };
    const rozmiar = () => {
      wymiary();
      brzegi(ci.current);
    };
    addEventListener("resize", rozmiar);
    void document.fonts?.ready.then(rozmiar);
    return () => {
      odpisz();
      removeEventListener("resize", rozmiar);
    };
  }, [auto, morf, wymiary, koniec]);

  /* klik poza panelem zamyka; Escape zamyka (ale gdy nad nim jest otwarty podgląd, najpierw zamyka się podgląd) */
  useEffect(() => {
    if (!otwarty) return;
    const klik = (e: PointerEvent) => {
      if (fl.current && e.target instanceof Node && !fl.current.contains(e.target)) zamknijPanel(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !stanStrony.pobierz().podglad) {
        e.stopPropagation();
        zamknijPanel(true);
      }
    };
    document.addEventListener("pointerdown", klik);
    addEventListener("keydown", esc, true);
    return () => {
      document.removeEventListener("pointerdown", klik);
      removeEventListener("keydown", esc, true);
    };
  }, [otwarty, zamknijPanel]);

  /* po otwarciu fokus staje na pierwszej grupie */
  useEffect(() => {
    if (!otwarty) return;
    const t = window.setTimeout(
      () => {
        if (otwartyRef.current) pn.current?.querySelector<HTMLElement>(".op-chip")?.focus({ preventScroll: true });
      },
      czyMniejRuchu() ? 0 : 260,
    );
    return () => window.clearTimeout(t);
  }, [otwarty]);
  useEffect(() => brzegi(ci.current), [jezyk]);

  /* pasek przewija się myszą (przeciąganie), kółkiem, palcem (natywnie) i z klawiatury (fokus i strzałki) */
  const jedz = useRef<((l: number, odRazu?: boolean) => void) | null>(null);
  useEffect(() => {
    const el = ci.current;
    if (!el) return;
    const maks = () => Math.max(0, el.scrollWidth - el.clientWidth);
    let raf = 0,
      poz = 0,
      cel = 0,
      ost = 0;
    const krok = (n: number) => {
      const dt = ost ? Math.min(0.05, (n - ost) / 1000) : 0.016;
      ost = n;
      poz += (cel - poz) * (1 - Math.exp(-dt * 11));
      if (Math.abs(cel - poz) < 0.5) poz = cel;
      el.scrollLeft = poz;
      raf = poz === cel ? 0 : requestAnimationFrame(krok);
    };
    const do_ = (l: number, odRazu = false) => {
      cel = clamp(l, 0, maks());
      if (odRazu || czyMniejRuchu()) {
        cancelAnimationFrame(raf);
        raf = 0;
        el.scrollLeft = poz = cel;
      } else if (!raf) {
        poz = el.scrollLeft;
        ost = 0;
        raf = requestAnimationFrame(krok);
      }
    };
    jedz.current = do_;
    const kolko = (e: WheelEvent) => {
      const m = maks();
      if (m < 4 || e.ctrlKey) return;
      const d = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * (e.deltaMode === 1 ? 32 : 1),
        teraz = raf ? cel : el.scrollLeft;
      /* na końcu paska kółko wraca do strony */
      if ((d > 0 && teraz >= m - 1) || (d < 0 && teraz <= 1)) return;
      e.preventDefault();
      e.stopPropagation();
      do_(teraz + d);
    };
    let c: { id: number; x: number; s: number; ruch: boolean; v: number; px: number; t: number } | null = null,
      tlum = false;
    const dol = (e: PointerEvent) => {
      tlum = false;
      if (e.pointerType !== "mouse" || e.button || maks() < 4) return;
      c = { id: e.pointerId, x: e.clientX, s: el.scrollLeft, ruch: false, v: 0, px: e.clientX, t: e.timeStamp };
    };
    const ruch = (e: PointerEvent) => {
      if (!c || e.pointerId !== c.id) return;
      if (!c.ruch && Math.abs(e.clientX - c.x) < 6) return;
      if (!c.ruch) {
        c.ruch = tlum = true;
        el.setPointerCapture(c.id);
      }
      const dt = Math.max(1, e.timeStamp - c.t);
      c.v = c.v * 0.6 + ((e.clientX - c.px) / dt) * 0.4;
      c.px = e.clientX;
      c.t = e.timeStamp;
      do_(c.s - (e.clientX - c.x), true);
    };
    const gora = (e: PointerEvent) => {
      if (!c) return;
      if (c.ruch && e.timeStamp - c.t < 90) do_(el.scrollLeft - c.v * 220);
      c = null;
    };
    /* koniec przeciągania to nie kliknięcie w filtr */
    const klik = (e: MouseEvent) => {
      if (!tlum) return;
      tlum = false;
      e.preventDefault();
      e.stopPropagation();
    };
    let szer = 0;
    const ro = new ResizeObserver(() => {
      /* pasek wraca po ikonie albo panelu: wybrany filtr ma być widoczny */
      if (!szer && el.clientWidth) {
        const w = el.querySelector<HTMLElement>('[aria-pressed="true"]');
        if (w) do_(w.offsetLeft - 60, true);
      }
      szer = el.clientWidth;
      brzegi(el);
    });
    ro.observe(el);
    el.addEventListener("wheel", kolko, { passive: false });
    el.addEventListener("pointerdown", dol);
    el.addEventListener("pointermove", ruch);
    el.addEventListener("pointerup", gora);
    el.addEventListener("pointercancel", gora);
    el.addEventListener("click", klik, true);
    return () => {
      jedz.current = null;
      cancelAnimationFrame(raf);
      ro.disconnect();
      el.removeEventListener("wheel", kolko);
      el.removeEventListener("pointerdown", dol);
      el.removeEventListener("pointermove", ruch);
      el.removeEventListener("pointerup", gora);
      el.removeEventListener("pointercancel", gora);
      el.removeEventListener("click", klik, true);
    };
  }, []);
  const naSrodek = (el: HTMLElement) => {
    const sc = ci.current;
    if (sc) jedz.current?.(el.offsetLeft - (sc.clientWidth + 48 - el.offsetWidth) / 2);
  };
  const klawiszPaska = (e: RKeyboardEvent<HTMLDivElement>) => {
    const l = Array.from(e.currentTarget.querySelectorAll<HTMLElement>(".op-chip")),
      i = l.indexOf(document.activeElement as HTMLElement),
      j = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: l.length - 1 }[e.key];
    if (i < 0 || j === undefined) return;
    e.preventDefault();
    l[clamp(j, 0, l.length - 1)].focus({ preventScroll: true });
  };

  const zmien = (f: Filtr) => {
    onZmien(f);
  };

  const klikChip = (c: Chip, el: HTMLButtonElement) => {
    zmien(przelaczChip(filtr, g, c));
    onPodskok();
    naSrodek(el);
  };

  const etykietaChipu = (c: Chip) =>
    !c
      ? s.chip.wszystkie
      : c === "nowosc"
        ? s.chip.nowosci
        : c === "cena:900"
          ? s.chip.do900
          : s.chip[c.split(":")[1] as "korekcyjne" | "przeciwsloneczne" | "damskie" | "meskie" | "metal" | "acetat"];

  return (
    <div className="op-f-lep">
      <div ref={fl} className={cn("op-chipy glass", n > 0 && "ma-filtry")} data-f={fstan}>
        <WarstwySzkla gladkosc={0.6} />
        <button
          ref={ik}
          type="button"
          className="op-f-ikona"
          aria-expanded={fstan === "panel"}
          aria-controls={panelId}
          aria-label={n ? `${s.filtry} (${n})` : s.filtry}
          onClick={() => (otwartyRef.current ? zamknijPanel(true) : otworzPanel())}
        >
          <svg className="ikona op-f-i1" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 7h9M18 7h2M4 17h3M12 17h8" />
            <circle cx="15.5" cy="7" r="2.3" />
            <circle cx="9.5" cy="17" r="2.3" />
          </svg>
          <svg className="ikona op-f-i2" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
          <b className="op-f-licz" aria-hidden="true">
            {n || ""}
          </b>
        </button>
        <div className="op-f-tresc">
          <div ref={ci} className="op-chipy-in" role="group" aria-label={s.filtryOprawek} onScroll={(e) => brzegi(e.currentTarget)} onFocus={(e) => e.target.matches(":focus-visible") && naSrodek(e.target)} onKeyDown={klawiszPaska}>
            {filtr.q && (
              <button type="button" className="op-chip op-chip-q" aria-pressed="true" aria-label={s.usunSzukanie(filtr.q)} onClick={() => zmien({ ...filtr, q: "" })}>
                &bdquo;{filtr.q}&rdquo;
                <svg className="ikona" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M7 7l10 10M17 7L7 17" />
                </svg>
              </button>
            )}
            {CHIPY.map((c) => (
              <button key={c || "wszystkie"} type="button" className="op-chip" aria-pressed={wcisniety(filtr, g, c)} onClick={(e) => klikChip(c, e.currentTarget)}>
                {etykietaChipu(c)}
              </button>
            ))}
          </div>
          <div ref={pn} id={panelId} className="op-f-panel" role="region" aria-label={s.filtryOprawek} data-lenis-prevent>
            <div className="op-f-glowa">
              <p className="op-f-tytul">{s.filtry}</p>
              <button
                type="button"
                className="op-f-czysc"
                disabled={!n}
                onClick={() => {
                  zmien(pustyFiltr(g));
                  onPodskok();
                }}
              >
                {s.wyczysc}
              </button>
            </div>
            <PolaFiltrow filtr={filtr} granice={g} pop={pop} otwarty={otwarty} onZmien={zmien} onPodskok={onPodskok} />
            <div className="op-f-stopa">
              {ile === 0 && (
                <div className="op-f-brak" role="status">
                  <p>{sw.brakProduktu}</p>
                  <button type="button" className="op-f-sprowadz" onClick={() => {
                      zamknijPanel(false);
                      onSprowadz();
                    }}>
                    {s.zapytajOSprowadzenie}
                  </button>
                </div>
              )}
              <Przycisk rozmiar="maly" wariant="ciemny" className="op-f-pokaz" onClick={() => zamknijPanel(true)}>
                <ZmienTekst tekst={s.pokazIle(ile)} />
              </Przycisk>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
