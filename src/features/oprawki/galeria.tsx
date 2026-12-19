"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import type { ManifestGalerii, Oprawka } from "@/server/typy";
import { slowaOprawek } from "@/i18n/oprawki";
import { slowaWspolne } from "@/i18n/wspolne";
import { useJezyk } from "@/i18n/klient";
import { sciezka } from "@/i18n/jezyki";
import { t, tekst, zl } from "@/i18n/slownik";
import { WarstwySzkla } from "@/components/ui/szklo";
import { Przycisk } from "@/components/ui/przycisk";
import { Przelacznik } from "@/components/ui/przelacznik";
import { Zakladki } from "@/components/ui/zakladki";
import { ZmienTekst } from "@/components/ui/zmien-tekst";
import { zdjecieKafla } from "@/lib/galeria";
import { podmienAdres } from "@/lib/adres";
import { czyMniejRuchu, EXPO, RAMPA_CSS } from "@/lib/ruch";
import { squircle } from "@/lib/squircle";
import { rejestr, szyna, zarejestruj, type FiltrGalerii } from "@/lib/szyna";
import { przewinDo } from "@/lib/przewijanie";
import { skocz } from "@/lib/skocz";
import { useMyszka } from "@/lib/hooki";
import { useTelefon } from "./telefon";
import { cn } from "@/lib/utils";
import { granice, kolejnosc, pasuje, popularnosc, pustyFiltr, STRONA, sumaStanu, zFiltraGalerii, type Filtr } from "./dane";
import { Filtry } from "./filtry";
import { FiltryTelefon } from "./filtry-telefon";
import { Podglad, type ApiPodgladu } from "./podglad";
import { PunktInfo } from "./punkt-info";
import { Reka } from "./reka";
import { zapamietaj as rekaWidziana } from "./reka-ruch";
import { SiatkaSzkla, MAKS_KAFLI, type Prostokat, type Przeszkoda, type Zrodlo } from "./siatka-gl";
import { ramka, widac } from "./podglad-ruch";
import { chowaj, gladz, klatka, podskokLupy, puscGladz } from "./pomoc";
import type { SalonKrotki } from "./opis";

/*
 * Sklep z oprawkami (port grid.js + galeria.js): nieskończona siatka szklanych kafli w WebGL albo zwykła siatka kart,
 * szklane filtry, "Pokaż więcej", podgląd z rezerwacją. Wystawia rejestr.galeria i słucha galeria:otworz / galeria:filtruj.
 * Adres strony zna otwartą oprawkę (?oprawka=id&kolor=slug), więc link do podglądu można komuś wysłać.
 */
type Props = {
  oprawki: Oprawka[];
  manifest: ManifestGalerii;
  salony: SalonKrotki[];
  dniRezerwacji: number;
};

type Lot = { i: number; r: Prostokat & { rad?: number } };
const RAD_KARTY = 26;

export function Galeria({ oprawki, manifest, salony, dniRezerwacji }: Props) {
  const jezyk = useJezyk();
  const s = t(slowaOprawek, jezyk);
  const sw = t(slowaWspolne, jezyk);
  const myszka = useMyszka();
  const telefon = useTelefon();

  const g = useMemo(() => granice(oprawki), [oprawki]);
  const pop = useMemo(() => popularnosc(oprawki, g), [oprawki, g]);
  const kol = useMemo(() => kolejnosc(oprawki), [oprawki]);
  const [filtr, setFiltr] = useState<Filtr>(() => pustyFiltr(g));
  const [wyborListy, setLista] = useState<boolean | null>(null);
  const lista = wyborListy ?? telefon;
  const [widocznosc, setScenaWidac] = useState<boolean | null>(null);
  const scenaWidac = widocznosc ?? !lista;
  const [bezGL, setBezGL] = useState(false);
  const [gestosc, setGestosc] = useState<"2" | "1">("2");
  const [pokaz, setPokaz] = useState(STRONA);
  const [szkielety, setSzkielety] = useState(0);

  /* granice ceny się zmieniły (panel zmienił ceny): zakres zostaje pełny albo przycina się do nowych granic */
  const [g0, setG0] = useState(g);
  if (g0.min !== g.min || g0.max !== g.max) {
    setG0(g);
    const pelny = filtr.od === g0.min && filtr.do === g0.max;
    setFiltr(pelny ? { ...filtr, od: g.min, do: g.max } : { ...filtr, od: Math.min(Math.max(filtr.od, g.min), g.max - 50), do: Math.max(Math.min(filtr.do, g.max), filtr.od + 50) });
  }

  const wyniki = useMemo(() => kol.filter((i) => pasuje(oprawki[i], filtr)), [kol, oprawki, filtr]);
  const widoczne = wyniki.slice(0, pokaz);

  const sk = useRef<HTMLElement>(null);
  const scena = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const karty = useRef<HTMLDivElement>(null);
  const odchodza = useRef<HTMLDivElement>(null);
  const wiecejW = useRef<HTMLDivElement>(null);
  const wiecej = () => wiecejW.current?.querySelector("button") ?? null;
  const podglad = useRef<ApiPodgladu>(null);
  const siatka = useRef<SiatkaSzkla | null>(null);
  const [gotowaGL, setGotowaGL] = useState(false);
  const zajety = useRef(false);
  const flip = useRef<{ przed: Map<string, DOMRect>; nowe: string[] } | null>(null);
  const wchodza = useRef<{ ids: string[]; klawiatura: boolean } | null>(null);
  const stan = useRef({ oprawki, wyniki, filtr, g, lista });
  const jezykRef = useRef(jezyk);
  useLayoutEffect(() => {
    jezykRef.current = jezyk;
  });
  useLayoutEffect(() => {
    stan.current = { oprawki, wyniki, filtr, g, lista };
  });

  /* ---------- szklana siatka (WebGL) ---------- */
  const idsKlucz = oprawki
    .slice(0, MAKS_KAFLI)
    .map((o) => o.id)
    .join(",");
  const kafle = useMemo(() => oprawki.slice(0, MAKS_KAFLI).map((o) => ({ zdjecie: zdjecieKafla(o), nazwa: o.nazwa, cena: zl(o.cena), nowosc: o.nowosc })), [oprawki]);
  const podpisAtlasu = JSON.stringify(kafle) + s.nowosc;
  const kafleRef = useRef({ kafle, napis: s.nowosc, podpis: podpisAtlasu });
  const wgranyAtlas = useRef("");
  useLayoutEffect(() => {
    kafleRef.current = { kafle, napis: s.nowosc, podpis: podpisAtlasu };
  });

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    wgranyAtlas.current = kafleRef.current.podpis;
    const sz = new SiatkaSzkla(c, {
      kafle: kafleRef.current.kafle,
      napisNowosc: kafleRef.current.napis,
      onOtworz: (i, zrodlo) => {
        const o = stan.current.oprawki[i];
        if (!o || zajety.current) return;
        /* kto otworzył oprawkę z siatki, wie, że siatka żyje: podpowiedź z dłonią już się nie pokaże */
        rekaWidziana();
        podglad.current?.otworz(o.id, zrodlo);
      },
      przeszkody: () => przeszkody(scena.current),
      onSen: (spi) => setGotowaGL(!spi),
      onZlapana: (tak) => void sk.current?.querySelector(".op-linia")?.toggleAttribute("data-zlapana", tak),
      onPrzesunieta: rekaWidziana,
      onBrakGL: () => {
        setBezGL(true);
        setLista(true);
        setScenaWidac(false);
      },
    });
    siatka.current = sz;
    let zyje = true;
    /* atlas zdjęć (około 360 KB) i WebGL dopiero, gdy galeria jest dwa ekrany stąd: pierwszy widok strony go nie potrzebuje */
    const ruszaj = () => void sz.start().then((w) => {
      if (!zyje) return;
      if (w === "brak") {
        setBezGL(true);
        setLista(true);
        setScenaWidac(false);
        return;
      }
      if (w === "ok") setGotowaGL(true);
    });
    const blisko = new IntersectionObserver(
      (es) => {
        if (!es.some((q) => q.isIntersecting)) return;
        blisko.disconnect();
        ruszaj();
      },
      { rootMargin: "200% 0px" },
    );
    blisko.observe(c);
    return () => {
      zyje = false;
      blisko.disconnect();
      sz.zniszcz();
      if (siatka.current === sz) siatka.current = null;
      setGotowaGL(false);
    };
  }, [idsKlucz]);

  /* nowy atlas, gdy zmieniły się nazwy, ceny albo język znaku "Nowość" */
  useEffect(() => {
    if (!gotowaGL || wgranyAtlas.current === podpisAtlasu) return;
    wgranyAtlas.current = podpisAtlasu;
    void siatka.current?.wgraj(kafleRef.current.kafle, kafleRef.current.napis);
  }, [podpisAtlasu, gotowaGL]);
  /* filtry -> widoczność kafli (szary <-> kolor powoli) */
  useEffect(() => {
    if (!gotowaGL) return;
    const w = new Set(wyniki);
    siatka.current?.ustaw(oprawki.slice(0, MAKS_KAFLI).map((_, i) => w.has(i)));
  }, [wyniki, oprawki, gotowaGL]);

  /* ---------- filtry ---------- */
  const zastosuj = useCallback(
    (f: Filtr) => {
      const S = stan.current;
      /* zwykła siatka: zapamiętujemy, gdzie stały karty, żeby zostające pojechały na nowe miejsca, a znikające zgasły */
      if (S.lista && karty.current && !czyMniejRuchu()) {
        const nowe = kol.filter((i) => pasuje(S.oprawki[i], f)).slice(0, STRONA);
        const noweId = new Set(nowe.map((i) => S.oprawki[i].id));
        const przed = new Map<string, DOMRect>();
        const kr = karty.current.getBoundingClientRect();
        bezKotwicy();
        odchodza.current?.replaceChildren();
        karty.current.querySelectorAll<HTMLElement>(".op-oprawka[data-id]").forEach((d) => {
          const id = d.dataset.id!;
          const r = d.getBoundingClientRect();
          przed.set(id, r);
          d.getAnimations().forEach((a) => a.cancel());
          if (!noweId.has(id) && odchodza.current) {
            const k = d.cloneNode(true) as HTMLElement;
            k.removeAttribute("data-id");
            k.setAttribute("aria-hidden", "true");
            k.querySelectorAll("button").forEach((b) => b.setAttribute("tabindex", "-1"));
            Object.assign(k.style, { position: "absolute", left: `${r.left - kr.left}px`, top: `${r.top - kr.top}px`, width: `${r.width}px`, margin: "0", pointerEvents: "none", transformOrigin: "50% 40%" });
            odchodza.current.append(k);
            k.animate(
              [
                { opacity: 1, transform: "none", filter: "blur(0) grayscale(0)" },
                { opacity: 0, transform: "scale(.9)", filter: "blur(8px) grayscale(1)" },
              ],
              { duration: 420, easing: EXPO, fill: "forwards" },
            ).finished.then(
              () => k.remove(),
              () => k.remove(),
            );
          }
        });
        flip.current = { przed, nowe: nowe.map((i) => S.oprawki[i].id).filter((id) => !przed.has(id)) };
      }
      setFiltr(f);
      setPokaz(STRONA);
      setSzkielety(0);
    },
    [kol],
  );

  useLayoutEffect(() => {
    const F = flip.current;
    flip.current = null;
    if (!F || !karty.current) return;
    const el = Array.from(karty.current.querySelectorAll<HTMLElement>(".op-oprawka[data-id]"));
    let k = 0;
    for (const d of el) {
      const id = d.dataset.id!;
      const a = F.przed.get(id);
      if (a) {
        const b = d.getBoundingClientRect(),
          dx = a.left - b.left,
          dy = a.top - b.top,
          sc = a.width / b.width;
        if (Math.abs(dx) + Math.abs(dy) + Math.abs(1 - sc) * 100 < 1) continue;
        d.animate([{ transform: `translate(${dx}px,${dy}px) scale(${sc})` }, { transform: "none" }], { duration: 680, easing: RAMPA_CSS });
      } else {
        d.animate(
          [
            { opacity: 0, transform: "translateY(28px) scale(.96)", filter: "grayscale(1)" },
            { opacity: 1, transform: "none", filter: "grayscale(0)" },
          ],
          { duration: 900, delay: 160 + k++ * 50, easing: EXPO, fill: "backwards" },
        );
      }
    }
  }, [filtr]);

  /* "Pokaż więcej": krótki szkielet, potem karty po kolei */
  const pokazWiecej = async () => {
    if (szkielety || pokaz >= wyniki.length) return;
    const od = pokaz,
      ile = Math.min(STRONA, wyniki.length - od),
      klaw = !!document.activeElement && document.activeElement === wiecej(),
      f0 = filtr;
    bezKotwicy();
    setSzkielety(ile);
    await new Promise((r) => setTimeout(r, czyMniejRuchu() ? 0 : 560));
    if (stan.current.filtr !== f0) return;
    wchodza.current = { ids: wyniki.slice(od, od + ile).map((i) => oprawki[i].id), klawiatura: klaw };
    setSzkielety(0);
    setPokaz(od + ile);
  };
  useLayoutEffect(() => {
    if (!szkielety || czyMniejRuchu()) return;
    karty.current?.querySelectorAll<HTMLElement>(".op-szkielet").forEach((d, k) =>
      d.animate([{ opacity: 0, transform: "translateY(18px)" }, { opacity: 1, transform: "none" }], { duration: 420, delay: k * 40, easing: EXPO, fill: "backwards" }),
    );
  }, [szkielety]);
  useLayoutEffect(() => {
    const W = wchodza.current;
    wchodza.current = null;
    if (!W || !karty.current) return;
    const el = W.ids.map((id) => karty.current!.querySelector<HTMLElement>(`.op-oprawka[data-id="${CSS.escape(id)}"]`)).filter((x): x is HTMLElement => !!x);
    if (!czyMniejRuchu())
      el.forEach((d, k) =>
        d.animate(
          [
            { opacity: 0, transform: "translateY(26px) scale(.97)", filter: "blur(6px)" },
            { opacity: 1, transform: "none", filter: "blur(0)" },
          ],
          { duration: 680, delay: k * 60, easing: EXPO, fill: "backwards" },
        ),
      );
    if (W.klawiatura && el[0] && !wiecej()) el[0].querySelector<HTMLElement>(".op-foto")?.focus({ preventScroll: true });
  }, [pokaz]);

  /* gęstość: dwie albo jedna w rzędzie; karta, na którą patrzysz, zostaje na miejscu */
  const zmienGestosc = (v: "2" | "1") => {
    if (v === gestosc || zajety.current || !karty.current) return;
    bezKotwicy();
    const el = Array.from(karty.current.querySelectorAll<HTMLElement>(".op-oprawka[data-id]"));
    const przed = el.map((d) => d.getBoundingClientRect());
    const k = el.findIndex((_, j) => przed[j].bottom > innerHeight * 0.25),
      kot = el[k];
    flushSync(() => setGestosc(v));
    if (kot) {
      const d = kot.getBoundingClientRect().top - przed[k].top;
      if (Math.abs(d) > 1) przewinDo(scrollY + d, { natychmiast: true });
    }
    if (czyMniejRuchu()) return;
    el.forEach((d, j) => {
      const a = przed[j],
        b = d.getBoundingClientRect();
      if (!widac(a) && !widac(b)) return;
      d.animate([{ transform: `translate(${a.left - b.left}px,${a.top - b.top}px) scale(${a.width / b.width})` }, { transform: "none" }], {
        duration: 720,
        delay: Math.max(0, j - k) * 30,
        easing: RAMPA_CSS,
        fill: "backwards",
      });
    });
  };

  /* ---------- przejście szkło <-> siatka: każdy widoczny kafel leci do komórki (i z powrotem) ---------- */
  const tryb = async (v: boolean) => {
    if (zajety.current || v === lista) return;
    zajety.current = true;
    try {
      await (v ? naSiatke() : naSzklo());
    } finally {
      zajety.current = false;
    }
  };

  const naSiatke = async () => {
    bezKotwicy();
    doGory();
    const sz = siatka.current,
      reduced = czyMniejRuchu(),
      sc = scena.current,
      sekcja = sk.current;
    const w = new Set(wyniki);
    const kafle = sz && !reduced && sc?.offsetWidth ? sz.tiles().filter((q) => q.widok > 0.5 && w.has(q.i)).map((q): Lot => ({ i: q.i, r: q })) : [];
    sz?.hold(true);
    if (sc && sekcja) {
      const sr = sc.getBoundingClientRect(),
        kr = sekcja.getBoundingClientRect();
      Object.assign(sc.style, { position: "absolute", left: "0", right: "0", top: `${sr.top - kr.top}px`, zIndex: "3", pointerEvents: "none" });
    }
    flushSync(() => {
      setLista(true);
      setPokaz(STRONA);
    });
    const kk = Array.from(karty.current?.querySelectorAll<HTMLElement>(".op-oprawka[data-id]") ?? []).map((d) => {
      const f = d.querySelector<HTMLElement>(".op-foto")!;
      return { d, f, i: oprawki.findIndex((o) => o.id === d.dataset.id), r: ramka(f.getBoundingClientRect()) };
    });
    const pary = new Map(paruj(kk.filter((z) => widac(z.r)), kafle));
    const loty: Promise<unknown>[] = [];
    if (!reduced)
      kk.forEach((z, k) => {
        const c = pary.get(z);
        z.d.querySelector(".op-opis-k")?.animate([{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: 560, delay: 320 + k * 50, easing: EXPO, fill: "backwards" });
        if (!c) {
          z.d.animate([{ opacity: 0, transform: "translateY(30px) scale(.96)" }, { opacity: 1, transform: "none" }], { duration: 660, delay: 180 + k * 50, easing: EXPO, fill: "backwards" });
          return;
        }
        z.f.style.visibility = "hidden";
        const l = klon(oprawki, c.i, z.i, c.r, c.r.rad ?? RAD_KARTY);
        loty.push(
          lec(l, c.r, c.r.rad ?? RAD_KARTY, z.r, RAD_KARTY, k).then(() => {
            z.f.style.visibility = "";
            l.remove();
          }),
        );
      });
    const zg = reduced || !sc ? null : sc.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 460, delay: 90, easing: EXPO, fill: "forwards" });
    await Promise.all([...loty, zg ? zg.finished.catch(() => undefined) : undefined]);
    flushSync(() => setScenaWidac(false));
    zg?.cancel();
    sc?.removeAttribute("style");
    sz?.hold(false);
  };

  const naSzklo = async () => {
    bezKotwicy();
    const sz = siatka.current,
      reduced = czyMniejRuchu(),
      zr: Lot[] = [];
    if (!reduced)
      karty.current?.querySelectorAll<HTMLElement>(".op-oprawka[data-id]").forEach((d) => {
        const r = d.querySelector(".op-foto")?.getBoundingClientRect();
        if (r && widac(r) && zr.length < 8) zr.push({ i: oprawki.findIndex((o) => o.id === d.dataset.id), r: ramka(r) });
      });
    const kl = zr.map((z) => klon(oprawki, z.i, null, z.r, RAD_KARTY));
    flushSync(() => {
      setLista(false);
      setScenaWidac(true);
    });
    doGory();
    sz?.hold(true);
    const wj = reduced || !scena.current ? null : scena.current.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 560, delay: 60, easing: EXPO, fill: "backwards" });
    await klatka();
    const w = new Set(wyniki);
    const kafle = sz && zr.length ? sz.tiles().filter((q) => q.widok > 0.6 && w.has(q.i)).map((q): Lot => ({ i: q.i, r: q })) : [];
    const loty = paruj(zr, kafle).map(([z, c], k) => {
      const l = kl[k];
      if (!c)
        return l
          .animate([{ opacity: 1, transform: l.style.transform }, { opacity: 0, transform: `${l.style.transform} scale(.9)` }], { duration: 380, delay: k * 40, easing: EXPO, fill: "forwards" })
          .finished.catch(() => undefined)
          .then(() => l.remove());
      przenik(oprawki, l, z.i, c.i);
      return lec(l, z.r, RAD_KARTY, c.r, c.r.rad ?? RAD_KARTY, k)
        .then(() => l.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 280, easing: EXPO, fill: "forwards" }).finished.catch(() => undefined))
        .then(() => l.remove());
    });
    await Promise.all([...loty, wj ? wj.finished.catch(() => undefined) : undefined]);
    sz?.hold(false);
  };

  const doGory = () => {
    const r = sk.current?.getBoundingClientRect();
    if (r && (r.top < -2 || r.top > innerHeight * 0.4)) przewinDo(scrollY + r.top, { natychmiast: true });
  };

  /* ---------- źródła podglądu ---------- */
  const zrodloKarty = (d: HTMLElement): Zrodlo | null => {
    const f = d.querySelector<HTMLElement>(".op-foto");
    if (!f) return null;
    return {
      rad: RAD_KARTY,
      rect: () => {
        if (!d.isConnected || !f.offsetWidth) return null;
        const r = f.getBoundingClientRect();
        return widac(r) ? ramka(r) : null;
      },
      hide: chowaj(f),
    };
  };
  const zrodloDla = useCallback((id: string): Zrodlo | null => {
    const S = stan.current;
    if (S.lista) {
      const d = karty.current?.querySelector<HTMLElement>(`.op-oprawka[data-id="${CSS.escape(id)}"]`);
      const f = d?.querySelector<HTMLElement>(".op-foto");
      if (d && f && widac(f.getBoundingClientRect())) return zrodloKarty(d);
      return null;
    }
    const i = S.oprawki.findIndex((o) => o.id === id);
    const sc = scena.current;
    const t = i >= 0 && siatka.current && sc?.offsetWidth ? siatka.current.nearest(i) : null;
    return t ? siatka.current!.zrodlo(t.col, t.row) : null;
  }, []);

  const otworzZ = useCallback(
    (id: string, kolor?: string, ujecie?: string, skad?: HTMLElement | null) => {
      const api = podglad.current;
      if (!api) return;
      if (api.teraz() === id) {
        if (kolor) api.kolor(kolor);
        return;
      }
      /* fokus wróci na kliknięty kafel (Safari sam nie daje fokusu przyciskowi po kliknięciu) */
      if (skad && !skad.contains(document.activeElement)) skad.focus({ preventScroll: true });
      const z = skad ? zrodloElementu(skad) : api.teraz() ? null : zrodloDla(id);
      api.otworz(id, z && ujecie ? { ...z, ujecie } : z, kolor);
    },
    [zrodloDla],
  );

  /* ---------- adres: ?oprawka=id&kolor=slug ---------- */
  const wAdresie = useRef<{ id: string | null; kolor: string | null }>({ id: null, kolor: null });
  const onZmiana = useCallback((id: string | null, kolor: string | null) => {
    wAdresie.current = { id, kolor };
    const u = new URL(location.href);
    if (id) {
      u.searchParams.set("oprawka", id);
      if (kolor) u.searchParams.set("kolor", kolor);
      else u.searchParams.delete("kolor");
    } else {
      u.searchParams.delete("oprawka");
      u.searchParams.delete("kolor");
    }
    if (u.href !== location.href) podmienAdres(u.pathname + u.search + u.hash);
  }, []);
  /* świeże dane z serwera (router.refresh) przywracają adres znany routerowi: wpisujemy z powrotem to, co widać */
  const daneAdresu = useRef(oprawki);
  useEffect(() => {
    if (daneAdresu.current === oprawki) return;
    daneAdresu.current = oprawki;
    onZmiana(wAdresie.current.id, wAdresie.current.kolor);
  }, [oprawki, onZmiana]);

  useEffect(() => {
    const q = new URLSearchParams(location.search),
      id = q.get("oprawka");
    if (!id || !stan.current.oprawki.some((o) => o.id === id)) return;
    let zyje = true;
    skocz("oprawki", { natychmiast: true });
    void (async () => {
      await klatka();
      await klatka();
      if (zyje) otworzZ(id, q.get("kolor") ?? undefined);
    })();
    return () => {
      zyje = false;
    };
  }, [otworzZ]);

  /* ---------- rejestr i szyna ---------- */
  const filtruj = useCallback(
    (f: FiltrGalerii) => {
      const nowy = zFiltraGalerii(f, stan.current.g);
      zastosuj(nowy);
      return nowy;
    },
    [zastosuj],
  );
  useEffect(() => {
    const aktywne = () => {
      const S = stan.current;
      return { rodzaj: [...S.filtr.rodzaj], dla: [...S.filtr.dla], material: [...S.filtr.material], nowosc: S.filtr.nowosc, cenaOd: S.filtr.od, cenaDo: S.filtr.do, szukaj: S.filtr.q, ile: S.wyniki.length };
    };
    const off = zarejestruj("galeria", {
      otworz: (id, kolor) => otworzZ(id, kolor),
      filtruj: (f) => {
        filtruj(f);
      },
      widoczne: () =>
        stan.current.wyniki.map((i) => {
          const o = stan.current.oprawki[i];
          return { id: o.id, nazwa: o.nazwa, cena: o.cena, kolory: o.kolory.map((k) => k.slug), stan: sumaStanu(o) };
        }),
      aktywne,
    });
    const o1 = szyna.on("galeria:otworz", ({ id, kolor, ujecie, zrodlo }) => otworzZ(id, kolor, ujecie, zrodlo));
    const o2 = szyna.on("galeria:filtruj", (f) => {
      filtruj(f);
      const r = sk.current?.getBoundingClientRect();
      const daleko = r ? Math.abs(r.top) > innerHeight * 2 : false;
      skocz("oprawki", daleko ? { etykieta: slowaOprawek[jezykRef.current].tytul } : {});
    });
    return () => {
      off();
      o1();
      o2();
    };
  }, [otworzZ, filtruj]);
  /* pusty wynik: nigdy "nie ma", zawsze "sprowadzimy" */
  const sprowadz = () => {
    const f = stan.current.filtr;
    const czesci = [
      ...f.rodzaj.map((v) => s.chip[v]),
      ...f.dla.map((v) => s.chip[v]),
      ...f.material.map((v) => s.chip[v]),
      ...(f.nowosc ? [s.chip.nowosci] : []),
      ...(f.od > g.min || f.do < g.max ? [s.zakres(zl(f.od), zl(f.do))] : []),
      ...(f.q ? [f.q] : []),
    ];
    const fraza = czesci.join(", ").toLowerCase() || s.tytul.toLowerCase();
    if (rejestr.czat) szyna.emit("czat:otworz", { pytanie: s.pytanieOSprowadzenie(fraza) });
    /* bez czatu: formularz kontaktu sam przewija i wpisuje prośbę (rejestr.kontakt.sprowadz, "Szukam oprawek spoza katalogu: ...") */
    else if (rejestr.kontakt) rejestr.kontakt.sprowadz(fraza);
    else skocz("kontakt", { etykieta: sw.sekcje.kontakt });
  };

  const brak = wyniki.length === 0;
  const brakRef = useRef<HTMLDivElement>(null);
  const bylBrak = useRef(brak);
  useLayoutEffect(() => {
    if (brak && !bylBrak.current && brakRef.current && !czyMniejRuchu())
      brakRef.current.animate([{ opacity: 0, transform: "translateY(16px) scale(.97)" }, { opacity: 1, transform: "none" }], { duration: 560, easing: EXPO });
    bylBrak.current = brak;
  }, [brak]);

  const zakladkiGestosci = (
    <Zakladki
      className="op-gestosc"
      etykieta={s.ileWRzedzie}
      wartosc={gestosc}
      onZmiana={zmienGestosc}
      opcje={[
        {
          wartosc: "2",
          etykieta: (
            <>
              <svg className="ikona" viewBox="0 0 24 24" aria-hidden="true">
                <rect x="3.5" y="5" width="7" height="14" rx="2.5" />
                <rect x="13.5" y="5" width="7" height="14" rx="2.5" />
              </svg>
              <span className="vh">{s.dwieWRzedzie}</span>
            </>
          ),
        },
        {
          wartosc: "1",
          etykieta: (
            <>
              <svg className="ikona" viewBox="0 0 24 24" aria-hidden="true">
                <rect x="4" y="5" width="16" height="14" rx="3" />
              </svg>
              <span className="vh">{s.jednaWRzedzie}</span>
            </>
          ),
        },
      ]}
    />
  );

  return (
    <section ref={sk} id="oprawki" data-sekcja data-pelny className="op-sklep" data-plaska={lista || undefined} data-gl={gotowaGL || undefined} aria-labelledby="oprawki-tytul">
      {telefon ? (
        <FiltryTelefon
          filtr={filtr}
          granice={g}
          pop={pop}
          ile={wyniki.length}
          lista={lista}
          mozeSzklo={!bezGL}
          gestosc={lista ? zakladkiGestosci : null}
          onZmien={zastosuj}
          onSprowadz={sprowadz}
          onTryb={(v) => void tryb(v)}
        />
      ) : (
        <>
          <Filtry
            filtr={filtr}
            granice={g}
            pop={pop}
            ile={wyniki.length}
            lista={lista}
            onZmien={zastosuj}
            onSprowadz={sprowadz}
            onPodskok={() => podskokLupy(s.tuZnajdziesz)}
          />
          <div className="op-filtry">
            <div className="op-widok glass">
              <WarstwySzkla />
              <span className="op-ile" aria-live="polite">
                <ZmienTekst tekst={s.ile(wyniki.length)} />
              </span>
              {!bezGL && (
                <Przelacznik className="op-swl" wlaczony={lista} onZmiana={(v) => void tryb(v)}>
                  {s.zwyklaSiatka}
                </Przelacznik>
              )}
              {lista && zakladkiGestosci}
            </div>
          </div>
        </>
      )}
      <div ref={scena} className="op-galeria" hidden={!scenaWidac}>
        <canvas ref={canvas} tabIndex={0} aria-label={s.canvas} />
        {/* podpowiedź: po 3 s spokoju dłoń pokazuje, że siatkę da się przesuwać (raz na wizytę) */}
        <Reka siatka={siatka} wlaczona={gotowaGL && !lista && !bezGL} />
        {/* telefon: co tu można zrobić, mówi linia nad siatką, a tytuł sekcji jest w menu */}
        {!telefon && <PunktInfo tytulId={lista ? undefined : "oprawki-tytul"} tytul={s.tytul} opis={myszka ? s.podpis : s.podpisDotyk} etykieta={s.punkt} />}
      </div>
      {(lista || telefon) && (
        <h2 id="oprawki-tytul" className="vh">
          {s.tytul}
        </h2>
      )}
      {brak && (
        <div ref={brakRef} className="op-brak glass solid" role="status">
          <WarstwySzkla />
          <p>{sw.brakProduktu}</p>
          <Przycisk rozmiar="maly" wariant="ciemny" onClick={sprowadz}>
            {s.zapytajOSprowadzenie}
          </Przycisk>
        </div>
      )}

      <div className="op-siatka" hidden={!lista}>
        <div ref={karty} className={cn("op-karty", gestosc === "1" && "jedna")} role="list" aria-label={s.tytul}>
          {lista &&
            widoczne.map((i) => {
              const o = oprawki[i];
              return (
                <div key={o.id} className="op-oprawka" role="listitem" data-id={o.id}>
                  <button
                    type="button"
                    className="op-foto sq"
                    ref={(el) => {
                      gladz(el);
                      return () => puscGladz(el);
                    }}
                    aria-label={`${o.nazwa}, ${zl(o.cena)}${o.nowosc ? `, ${s.nowoscMala}` : ""}. ${s.pokazSzczegoly}`}
                    onClick={(e) => {
                      const d = e.currentTarget.closest<HTMLElement>(".op-oprawka");
                      if (!d || zajety.current) return;
                      podglad.current?.otworz(o.id, zrodloKarty(d));
                    }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={zdjecieKafla(o)} alt="" loading="lazy" decoding="async" draggable={false} />
                    {o.nowosc && <span className="op-znak">{s.nowosc}</span>}
                  </button>
                  <p className="op-opis-k">
                    <b>{o.nazwa}</b>
                    <span className="op-cena">{zl(o.cena)}</span>
                    <span className="op-mat">{tekst(o.materialOpis, jezyk)}</span>
                  </p>
                </div>
              );
            })}
          {lista &&
            Array.from({ length: szkielety }, (_, k) => (
              <div key={`sz${k}`} className="op-oprawka op-szkielet" aria-hidden="true">
                <span
                  className="op-foto sq"
                  ref={(el) => {
                    gladz(el);
                    return () => puscGladz(el);
                  }}
                />
                <p className="op-opis-k">
                  <i />
                  <i />
                </p>
              </div>
            ))}
          <div ref={odchodza} className="op-odchodza" aria-hidden="true" />
        </div>
        {lista && pokaz < wyniki.length && (
          <div ref={wiecejW} className="op-wiecej-w">
            <Przycisk className="op-wiecej" aria-busy={szkielety > 0} onClick={() => void pokazWiecej()}>
              {s.pokazWiecej}
            </Przycisk>
          </div>
        )}
      </div>

      {/* lista dla czytników ekranu i wyszukiwarek: każda oprawka ma własną stronę */}
      <ul className="vh">
        {oprawki.map((o) => (
          <li key={o.id}>
            <Link href={sciezka(jezyk, `/oprawki/${o.id}`)} tabIndex={-1}>
              {o.nazwa}, {zl(o.cena)}
            </Link>
          </li>
        ))}
      </ul>

      <Podglad ref={podglad} oprawki={oprawki} manifest={manifest} salony={salony} dniRezerwacji={dniRezerwacji} celZamkniecia={zrodloDla} onZmiana={onZmiana} />
    </section>
  );
}

/**
 * Co leży na szklanej scenie, gdy sekcja stoi w oknie (px względem sceny). Siatka w spoczynku ustawia wiersze tak, żeby
 * nic z tego nie stało na nazwie ani cenie. Rozmiary z układu, nie z ekranu: pasek filtrów może być właśnie zwinięty.
 */
function przeszkody(scena: HTMLElement | null): Przeszkoda[] {
  const sekcja = scena?.parentElement;
  if (!scena || !sekcja) return [];
  const b = scena.getBoundingClientRect(),
    W = scena.clientWidth,
    lista: Przeszkoda[] = [];
  const chipy = sekcja.querySelector<HTMLElement>(".op-chipy"),
    linia = sekcja.querySelectorAll<HTMLElement>(".op-linia > *"),
    widok = sekcja.querySelector<HTMLElement>(".op-widok"),
    punkt = scena.querySelector<HTMLElement>(".op-punkt"),
    menu = document.querySelector<HTMLElement>("[data-menu-pasek]");
  const doda = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    if (r.width) lista.push({ left: r.left - b.left, top: r.top - b.top, width: r.width, height: r.height, waga: 1 });
  };
  if (chipy) lista.push({ left: chipy.offsetLeft, top: parseFloat(getComputedStyle(chipy).top) || 0, width: chipy.offsetWidth, height: 58, waga: 1 });
  linia.forEach(doda);
  if (widok) doda(widok);
  if (punkt) lista.push({ left: punkt.offsetLeft, top: punkt.offsetTop + punkt.offsetHeight - 62, width: 62, height: 62, waga: 1 });
  /* menu strony stoi nad zanikającą górą sceny: napis pod nim i tak ledwo widać, więc liczy się mniej */
  if (menu?.offsetHeight) lista.push({ left: 0, top: 18, width: W, height: menu.offsetHeight, waga: 0.4 });
  return lista;
}

/** kafel spoza galerii (mur nowości): zdjęcie z [data-foto] wylatuje i wraca, a gaśnie całe szkło [data-chowaj] */
function zrodloElementu(el: HTMLElement): Zrodlo {
  const f = el.querySelector<HTMLElement>("[data-foto]") ?? el;
  return {
    rad: parseFloat(getComputedStyle(f).getPropertyValue("--r")) || RAD_KARTY,
    foto: f.querySelector("img")?.currentSrc || undefined,
    rect: () => {
      if (!f.isConnected || !f.offsetWidth) return null;
      const r = f.getBoundingClientRect();
      return widac(r) ? ramka(r) : null;
    },
    hide: chowaj(el.closest<HTMLElement>("[data-chowaj]") ?? el),
  };
}

/* ---------- pomocnicze przejścia szkło <-> siatka ---------- */
let bk = 0;
function bezKotwicy() {
  const h = document.documentElement.style;
  h.overflowAnchor = "none";
  window.clearTimeout(bk);
  bk = window.setTimeout(() => {
    h.overflowAnchor = "";
  }, 1600);
}

function klon(oprawki: Oprawka[], z: number, na: number | null, r: Prostokat, rad: number): HTMLElement {
  const c = document.createElement("div");
  c.className = "op-lot";
  c.setAttribute("aria-hidden", "true");
  const im = document.createElement("img");
  im.src = zdjecieKafla(oprawki[z]);
  im.alt = "";
  c.append(im);
  if (na != null) przenik(oprawki, c, z, na);
  poloz(c, r, rad);
  document.body.append(c);
  return c;
}
function przenik(oprawki: Oprawka[], c: HTMLElement, z: number, na: number) {
  if (na === z || c.querySelector(".do")) return;
  const im = document.createElement("img");
  im.className = "do";
  im.src = zdjecieKafla(oprawki[na]);
  im.alt = "";
  c.append(im);
}
function poloz(c: HTMLElement, r: Prostokat, rad: number) {
  Object.assign(c.style, { width: `${r.width}px`, height: `${r.height}px`, transform: `translate(${r.left}px,${r.top}px)`, clipPath: `path("${squircle(r.width, r.height, rad)}")` });
}
function lec(c: HTMLElement, a: Prostokat, ra: number, b: Prostokat, rb: number, k: number): Promise<unknown> {
  poloz(c, b, rb);
  const sx = a.width / b.width,
    sy = a.height / b.height,
    o: KeyframeAnimationOptions = { duration: 800, delay: k * 50, fill: "backwards" },
    d = c.querySelector(".do");
  if (d)
    d.animate(
      [
        { opacity: 0, easing: EXPO },
        { opacity: 0, offset: 0.22, easing: EXPO },
        { opacity: 1, offset: 0.72 },
        { opacity: 1 },
      ],
      { ...o, fill: "both" },
    );
  return c
    .animate(
      [
        { transform: `translate(${a.left}px,${a.top}px) scale(${sx},${sy})`, clipPath: `path("${squircle(b.width, b.height, ra / sx)}")` },
        { transform: `translate(${b.left}px,${b.top}px)`, clipPath: `path("${squircle(b.width, b.height, rb)}")` },
      ],
      { ...o, easing: RAMPA_CSS },
    )
    .finished.catch(() => undefined);
}
const srodek = (r: Prostokat) => [r.left + r.width / 2, r.top + r.height / 2];
const odl = (a: Prostokat, b: Prostokat) => {
  const [ax, ay] = srodek(a),
    [bx, by] = srodek(b);
  return Math.hypot(ax - bx, ay - by);
};
/** ten sam model trafia do siebie, reszta do najbliższego wolnego miejsca */
function paruj<Z extends { i: number; r: Prostokat }>(zr: Z[], cele: Lot[]): [Z, Lot | null][] {
  const wolne = cele.slice(),
    pary = new Map<Z, Lot | null>();
  const bierz = (z: Z, war: (c: Lot) => boolean) => {
    let k = -1,
      m = 1e9;
    wolne.forEach((c, j) => {
      if (!war(c)) return;
      const d = odl(z.r, c.r);
      if (d < m) {
        m = d;
        k = j;
      }
    });
    return k < 0 ? null : wolne.splice(k, 1)[0];
  };
  zr.forEach((z) => {
    const c = bierz(z, (c) => c.i === z.i);
    if (c) pary.set(z, c);
  });
  zr.forEach((z) => {
    if (!pary.has(z)) pary.set(z, bierz(z, () => true));
  });
  return zr.map((z) => [z, pary.get(z) ?? null]);
}
