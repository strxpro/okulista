"use client";

import Image from "next/image";
import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent as KE, type ReactNode } from "react";
import { Przycisk } from "@/components/ui/przycisk";
import { WarstwySzkla } from "@/components/ui/szklo";
import { Zakladki } from "@/components/ui/zakladki";
import { ZmienTekst } from "@/components/ui/zmien-tekst";
import { Ikona } from "@/components/ui/ikony";
import { useJezyk, useSlowa } from "@/i18n/klient";
import { slowaWizyty } from "@/i18n/wizyta";
import { slowaWspolne } from "@/i18n/wspolne";
import { tekst, zl } from "@/i18n/slownik";
import { api, BladZapytania } from "@/lib/api";
import { zdjecieKafla } from "@/lib/galeria";
import { odslaniaj } from "@/lib/odslon";
import { RAMPA_CSS } from "@/lib/ruch";
import { skocz } from "@/lib/skocz";
import { stanStrony, szyna, zarejestruj } from "@/lib/szyna";
import type { SalonId } from "@/lib/typy-wspolne";
import { emailPoprawny, lacz, telefonPoprawny } from "./formaty";
import { Kontur, Pole, Zgoda } from "./pola";
import { morf, nowyKlucz, ruchOk, tnijWszystko, useGladkie, WYJSCIE } from "./ruch";
import type { OprawkaMala, Prostokat, SalonMaly } from "./typy";

/*
 * "Zapytaj, zanim przyjedziesz" (port kontakt.js): lista oprawek, o które klient pyta (z podglądu, strony oprawki,
 * czatu albo z wyboru tutaj), formularz z salonem i zgodą, potwierdzenie. Lista żyje w localStorage "dobner-kontakt"
 * (tylko w przeglądarce klienta, bez ciasteczek), czyści się po wysłaniu.
 * Kontrakty: szyna "kontakt:dodaj" (z teleportem tutaj), rejestr.kontakt { dodaj, lista, sprowadz },
 * oraz klik w dowolny element z atrybutem data-sprowadz="szukana fraza" ("Zapytaj o sprowadzenie" w galerii).
 */
type Pozycja = { id: string; kolor?: string };
type Bledy = Partial<Record<"imie" | "kto" | "wiadomosc" | "zgoda", string>>;
type Wynik = { salon: SalonId; oprawki: Pozycja[] };

const KLUCZ = "dobner-kontakt";
const MAKS = 12;

const bezOgonkow = (t: string) =>
  t
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ł/g, "l");

function czytaj(): Pozycja[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KLUCZ) ?? "[]");
    if (!Array.isArray(v)) return [];
    return v
      .filter((x): x is Pozycja => !!x && typeof x === "object" && typeof (x as Pozycja).id === "string")
      .map((x) => (typeof x.kolor === "string" ? { id: x.id, kolor: x.kolor } : { id: x.id }))
      .slice(0, MAKS);
  } catch {
    return [];
  }
}

export function KontaktFormularz({ oprawki, salony, children }: { oprawki: OprawkaMala[]; salony: SalonMaly[]; children?: ReactNode }) {
  const jezyk = useJezyk();
  const S = useSlowa(slowaWizyty);
  const s = S.kontakt;
  const sw = useSlowa(slowaWspolne);
  const id = useId();

  const [lista, setLista] = useState<Pozycja[]>([]);
  /* zawsze najnowsza lista: kilka dodań w jednym takcie (czat, szyna) nie gubi się na starym stanie */
  const listaRef = useRef<Pozycja[]>([]);
  const ustawListe = (n: Pozycja[]) => {
    listaRef.current = n;
    setLista(n);
  };
  const [wczytana, setWczytana] = useState(false);
  const [wyborOn, setWyborOn] = useState(false);
  const [q, setQ] = useState("");
  const [sprowadz, setSprowadz] = useState("");
  const [komunikat, setKomunikat] = useState("");
  const [widok, setWidok] = useState<"form" | "ok">("form");
  const [wynik, setWynik] = useState<Wynik | null>(null);
  const [imie, setImie] = useState("");
  const [kto, setKto] = useState("");
  const [salon, setSalon] = useState<SalonId>("skoczow");
  const [wiadomosc, setWiadomosc] = useState("");
  const [recznie, setRecznie] = useState(false);
  const [zgoda, setZgoda] = useState(false);
  const [proba, setProba] = useState(false);
  const [bledySerwera, setBledySerwera] = useState<Bledy>({});
  const [blad, setBlad] = useState("");
  const [wysyla, setWysyla] = useState(false);
  const klucz = useRef("");

  const pytam = useRef<HTMLDivElement>(null);
  const ul = useRef<HTMLUListElement>(null);
  const wybor = useRef<HTMLDivElement>(null);
  const karta = useRef<HTMLDivElement>(null);
  const wiadRef = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const wyzwalacz = useRef<HTMLElement | null>(null);
  const doFokusu = useRef<string | null>(null);
  const przed = useRef<Map<string, DOMRect> | null>(null);
  const nowa = useRef<{ id: string; zrodlo?: Prostokat } | null>(null);
  useGladkie(pytam);
  useGladkie(karta);

  const opr = (oid: string) => oprawki.find((o) => o.id === oid);
  const nazwaPozycji = (p: Pozycja) => {
    const o = opr(p.id);
    if (!o) return "";
    const kn = p.kolor ? o.kolory.find((c) => c.slug === p.kolor)?.nazwa : undefined;
    const k = kn ? tekst(kn, jezyk) : undefined;
    return k ? `${o.nazwa} (${k})` : o.nazwa;
  };
  const widoczne = lista.filter((p) => opr(p.id));

  /* wiadomość podpowiada się sama z listy, dopóki klient nie zacznie pisać */
  const auto = [widoczne.length ? s.tekst(lacz(widoczne.map(nazwaPozycji), s.i)) : "", sprowadz ? `${s.spozaKatalogu} ${sprowadz}` : ""]
    .filter(Boolean)
    .join("\n");
  const tresc = recznie ? wiadomosc : auto;

  /* ---------- lista: wczytanie, zapis ---------- */
  useEffect(() => {
    const zapisana = czytaj();
    listaRef.current = zapisana;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage istnieje tylko w przeglądarce
    setLista(zapisana);
    setWczytana(true);
  }, []);
  useEffect(() => {
    if (!wczytana) return;
    try {
      if (lista.length) localStorage.setItem(KLUCZ, JSON.stringify(lista));
      else localStorage.removeItem(KLUCZ);
    } catch {
      /* tryb prywatny bez localStorage: lista żyje do zamknięcia karty */
    }
  }, [lista, wczytana]);

  const zdjecie = () => {
    const m = new Map<string, DOMRect>();
    ul.current?.querySelectorAll<HTMLElement>(":scope > li[data-id]").forEach((li) => m.set(li.dataset.id ?? "", li.getBoundingClientRect()));
    przed.current = m;
  };

  /* FLIP kart po dodaniu i usunięciu; nowa karta przylatuje zdjęciem albo wyrasta z pulsem */
  useLayoutEffect(() => {
    const m = przed.current;
    const n = nowa.current;
    przed.current = null;
    nowa.current = null;
    const u = ul.current;
    if (!u) return;
    tnijWszystko(u);
    const cel = doFokusu.current;
    if (cel) {
      doFokusu.current = null;
      pytam.current?.querySelector<HTMLElement>(cel)?.focus({ preventScroll: true });
    }
    if (!m || !ruchOk(u)) return;
    u.querySelectorAll<HTMLElement>(":scope > li[data-id]").forEach((li) => {
      const lid = li.dataset.id ?? "";
      const a = m.get(lid);
      const b = li.getBoundingClientRect();
      if (a) {
        const dx = a.left - b.left,
          dy = a.top - b.top;
        if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5)
          li.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: "none" }], { duration: 620, easing: RAMPA_CSS });
        return;
      }
      if (n?.id !== lid) return;
      const foto = li.querySelector<HTMLElement>(".wz-kt-foto");
      const img = foto?.querySelector("img");
      const pulsuj = () => {
        li.classList.add("wz-swieze");
        window.setTimeout(() => li.classList.remove("wz-swieze"), 420);
      };
      if (n.zrodlo && foto && img && n.zrodlo.width > 0) {
        const r = foto.getBoundingClientRect();
        const lot = document.createElement("div");
        lot.className = "wz-kt-lot";
        lot.setAttribute("aria-hidden", "true");
        const kopia = img.cloneNode(true) as HTMLImageElement;
        kopia.removeAttribute("srcset");
        kopia.src = img.currentSrc || img.src;
        lot.append(kopia);
        Object.assign(lot.style, { width: r.width + "px", height: r.height + "px", transformOrigin: "0 0" });
        document.body.append(lot);
        const sx = n.zrodlo.width / r.width,
          sy = n.zrodlo.height / r.height;
        foto.style.opacity = "0";
        lot
          .animate(
            [
              { transform: `translate(${n.zrodlo.left}px,${n.zrodlo.top}px) scale(${sx},${sy})`, borderRadius: "14px" },
              { transform: `translate(${r.left}px,${r.top}px) scale(1,1)`, borderRadius: "18px" },
            ],
            { duration: 760, easing: RAMPA_CSS },
          )
          .finished.then(
            () => {
              foto.style.opacity = "";
              lot.remove();
              pulsuj();
            },
            () => {
              foto.style.opacity = "";
              lot.remove();
            },
          );
        li.animate([{ opacity: 0.4 }, { opacity: 1 }], { duration: 500, easing: "cubic-bezier(.16,1,.3,1)" });
      } else {
        li.animate(
          [
            { opacity: 0, transform: "scale(.82)", filter: "blur(8px)" },
            { opacity: 1, transform: "none", filter: "blur(0)" },
          ],
          { duration: 620, easing: "cubic-bezier(.16,1,.3,1)" },
        );
        pulsuj();
      }
    });
  }, [lista]);

  const dodaj = (p: Pozycja, zrodlo?: Prostokat) => {
    const o = opr(p.id);
    if (!o) return false;
    const kolor = p.kolor && o.kolory.some((k) => k.slug === p.kolor) ? p.kolor : undefined;
    const l = listaRef.current;
    const jest = l.findIndex((x) => x.id === p.id);
    if (widok === "ok") setWidok("form");
    if (jest >= 0) {
      /* już jest: najwyżej zmienia się kolor, karta mrugnie */
      if (kolor && l[jest].kolor !== kolor) ustawListe(l.map((x, i) => (i === jest ? { id: x.id, kolor } : x)));
      const li = ul.current?.querySelector<HTMLElement>(`:scope > li[data-id="${CSS.escape(p.id)}"]`);
      if (li) {
        li.classList.add("wz-swieze");
        window.setTimeout(() => li.classList.remove("wz-swieze"), 420);
      }
      setKomunikat(s.dodano(o.nazwa));
      return true;
    }
    if (l.length >= MAKS) return false;
    zdjecie();
    nowa.current = { id: p.id, zrodlo };
    ustawListe([...l, kolor ? { id: p.id, kolor } : { id: p.id }]);
    setKomunikat(s.dodano(o.nazwa));
    return true;
  };

  const usun = (oid: string) => {
    const u = ul.current;
    const li = u?.querySelector<HTMLElement>(`:scope > li[data-id="${CSS.escape(oid)}"]`);
    const l = listaRef.current;
    const i = l.findIndex((x) => x.id === oid);
    if (li && u && ruchOk(u)) {
      const duch = li.cloneNode(true) as HTMLElement;
      duch.removeAttribute("data-id");
      duch.setAttribute("aria-hidden", "true");
      duch.inert = true;
      Object.assign(duch.style, {
        position: "absolute",
        left: li.offsetLeft + "px",
        top: li.offsetTop + "px",
        width: li.offsetWidth + "px",
        height: li.offsetHeight + "px",
        margin: "0",
        pointerEvents: "none",
        zIndex: "1",
      });
      u.append(duch);
      duch
        .animate(
          [
            { opacity: 1, transform: "none", filter: "blur(0)" },
            { opacity: 0, transform: "scale(.86)", filter: "blur(8px)" },
          ],
          { duration: 300, easing: WYJSCIE, fill: "forwards" },
        )
        .finished.then(
          () => duch.remove(),
          () => duch.remove(),
        );
    }
    zdjecie();
    const zostaje = l.filter((x) => x.id !== oid);
    const nast = zostaje[Math.min(i, zostaje.length - 1)];
    doFokusu.current = nast ? `li[data-id="${CSS.escape(nast.id)}"] .wz-kt-x` : zostaje.length ? ".wz-kt-dodaj" : ".wz-kt-pusto button";
    ustawListe(zostaje);
    setKomunikat(s.usunieto(opr(oid)?.nazwa ?? ""));
  };

  /* ---------- wybór z katalogu ---------- */
  const wyzwalaczTeraz = () => pytam.current?.querySelector<HTMLElement>(`[aria-controls="${CSS.escape(`${id}-wybor`)}"]`) ?? null;
  const otworzWybor = (el: HTMLElement) => {
    wyzwalacz.current = el;
    setQ("");
    setWyborOn(true);
  };
  const zamknijWybor = (fokus: boolean) => {
    const w = wybor.current;
    const koniec = () => {
      setWyborOn(false);
      if (fokus) (wyzwalaczTeraz() ?? wyzwalacz.current)?.focus({ preventScroll: true });
    };
    if (!w || !ruchOk(w)) return koniec();
    w.animate(
      [
        { opacity: 1, transform: "none", filter: "blur(0)" },
        { opacity: 0, transform: "translateY(-6px) scale(.96)", filter: "blur(6px)" },
      ],
      { duration: 220, easing: WYJSCIE, fill: "forwards" },
    ).finished.then(koniec, koniec);
  };

  const zamknijRef = useRef(zamknijWybor);
  useEffect(() => {
    zamknijRef.current = zamknijWybor;
  });
  /* wybór stoi pod przyciskiem, który go otworzył (po dodaniu karty przycisk "Dodaj" przesuwa się, wybór za nim) */
  useLayoutEffect(() => {
    if (!wyborOn) return;
    const w = wybor.current,
      p = pytam.current,
      t = wyzwalaczTeraz();
    if (!w || !p) return;
    wyzwalacz.current = t;
    const pr = p.getBoundingClientRect();
    const tr = t?.getBoundingClientRect() ?? pr;
    const szer = Math.min(440, pr.width);
    const left = Math.max(0, Math.min(tr.left - pr.left, pr.width - szer));
    w.style.left = left + "px";
    w.style.top = tr.bottom - pr.top + 10 + "px";
    w.style.setProperty("--ox", `${tr.left - pr.left - left + tr.width / 2}px`);
  });
  useLayoutEffect(() => {
    if (!wyborOn) return;
    const w = wybor.current;
    if (!w) return;
    tnijWszystko(w);
    w.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true });
    if (ruchOk(w))
      w.animate(
        [
          { opacity: 0, transform: "translateY(-8px) scale(.95)", filter: "blur(8px)" },
          { opacity: 1, transform: "none", filter: "blur(0)" },
        ],
        { duration: 480, easing: "cubic-bezier(.16,1,.3,1)" },
      );
    const poza = (e: PointerEvent) => {
      const cel = e.target as Element;
      if (w.contains(cel) || cel.closest?.(`[aria-controls="${CSS.escape(w.id)}"]`)) return;
      zamknijRef.current(false);
    };
    document.addEventListener("pointerdown", poza);
    return () => document.removeEventListener("pointerdown", poza);
  }, [wyborOn]);

  const fraza = bezOgonkow(q.trim());
  const wyniki = fraza ? oprawki.filter((o) => bezOgonkow(`${o.nazwa} ${o.linia} ${o.slowa}`).includes(fraza)) : oprawki;

  const klawiszWyboru = (e: KE<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      zamknijWybor(true);
    }
  };

  const zapytajOSprowadzenie = (fr: string) => {
    setSprowadz(fr.trim());
    setRecznie(false);
    if (widok === "ok") setWidok("form");
    if (wyborOn) zamknijWybor(false);
    doFokusu.current = null;
    requestAnimationFrame(() => wiadRef.current?.focus({ preventScroll: true }));
  };

  /* ---------- kontrakty dla reszty strony ---------- */
  const st = useRef({ dodaj, zapytajOSprowadzenie, lista, sw });
  useEffect(() => {
    st.current = { dodaj, zapytajOSprowadzenie, lista, sw };
  });
  useEffect(() => {
    const doSekcji = (zrodlo?: Element | null) => {
      const sek = document.getElementById("kontakt");
      const r = sek?.getBoundingClientRect();
      if (r && r.top < innerHeight * 0.5 && r.bottom > innerHeight * 0.5) return false;
      skocz("kontakt", { etykieta: st.current.sw.sekcje.kontakt, zrodlo: zrodlo ?? null });
      return true;
    };
    const naWierzchu = () => {
      const w = stanStrony.pobierz();
      return w.podglad || w.lupa || (w.czat && innerWidth < 760);
    };
    const odpisz = szyna.on("kontakt:dodaj", (d) => {
      const skok = naWierzchu() ? false : doSekcji(document.activeElement);
      st.current.dodaj({ id: d.oprawkaId, kolor: d.kolor }, skok ? undefined : d.zrodlo);
    });
    const wyrejestruj = zarejestruj("kontakt", {
      dodaj: (oid, kolor) => void st.current.dodaj({ id: oid, kolor }),
      lista: () => listaRef.current.map((p) => p.id),
      sprowadz: (fr) => {
        doSekcji(null);
        st.current.zapytajOSprowadzenie(fr ?? "");
      },
    });
    const klik = (e: MouseEvent) => {
      const el = (e.target as Element | null)?.closest?.<HTMLElement>("[data-sprowadz]");
      if (!el || e.defaultPrevented) return;
      e.preventDefault();
      doSekcji(el);
      st.current.zapytajOSprowadzenie(el.dataset.sprowadz ?? "");
    };
    document.addEventListener("click", klik);
    return () => {
      odpisz();
      wyrejestruj();
      document.removeEventListener("click", klik);
    };
  }, []);

  /* ---------- formularz ---------- */
  const sprawdz = (): Bledy => {
    const b: Bledy = {};
    if (imie.trim().length < 2) b.imie = s.bledy.imie;
    const k = kto.trim();
    if (!k) b.kto = s.bledy.ktoPusto;
    else if (k.includes("@") ? !emailPoprawny(k) : !telefonPoprawny(k)) b.kto = s.bledy.ktoZly;
    if (!tresc.trim() && !widoczne.length) b.wiadomosc = s.bledy.wiadomosc;
    if (!zgoda) b.zgoda = s.bledy.zgoda;
    return b;
  };
  const bledy: Bledy = proba ? { ...bledySerwera, ...sprawdz() } : bledySerwera;
  const pole =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      setBledySerwera({});
    };

  const wyslij = async (e: FormEvent) => {
    e.preventDefault();
    if (wysyla) return;
    setProba(true);
    setBledySerwera({});
    setBlad("");
    const b = sprawdz();
    const pierwszy = (["imie", "kto", "wiadomosc", "zgoda"] as const).find((k) => b[k]);
    if (pierwszy) {
      karta.current?.querySelector<HTMLElement>(`[name="${pierwszy}"]`)?.focus();
      return;
    }
    setWysyla(true);
    if (!klucz.current) klucz.current = nowyKlucz();
    try {
      await api<{ zapytanie: { id: string } }>("/api/zapytania", {
        dane: {
          salon,
          oprawki: widoczne,
          imie: imie.trim(),
          kontakt: kto.trim(),
          wiadomosc: tresc.trim(),
          zgodaKontakt: true,
          jezyk,
          zrodlo: "strona",
          klucz: klucz.current,
        },
      });
      klucz.current = "";
      szyna.emit("dane:zmiana", { kolekcja: "zapytania" });
      const mial = !!karta.current?.contains(document.activeElement);
      const wyslane = widoczne;
      await morf(
        karta.current,
        () => {
          setWynik({ salon, oprawki: wyslane });
          setWidok("ok");
          setProba(false);
          setZgoda(false);
          setRecznie(false);
          setWiadomosc("");
          setSprowadz("");
          zdjecie();
          ustawListe([]);
          if (mial) doFokusu.current = null;
        },
        { naGore: true },
      );
      if (mial) karta.current?.querySelector<HTMLElement>(".wz-ok .stan")?.focus({ preventScroll: true });
    } catch (err) {
      if (err instanceof BladZapytania) {
        const p = err.pola ?? {};
        const nb: Bledy = {};
        if (p.imie) nb.imie = s.bledy.imie;
        if (p.kontakt || p.telefon || p.email) nb.kto = s.bledy.ktoZly;
        if (p.wiadomosc) nb.wiadomosc = s.bledy.wiadomosc;
        if (p.zgodaKontakt) nb.zgoda = s.bledy.zgoda;
        setBledySerwera(nb);
        setBlad(Object.keys(nb).length ? "" : err.status === 0 ? S.ogolne.siec : err.status === 429 ? S.ogolne.zaDuzo : jezyk === "pl" ? err.blad : S.ogolne.blad);
      } else setBlad(S.ogolne.blad);
    } finally {
      setWysyla(false);
    }
  };

  const kolejne = () =>
    void morf(karta.current, () => {
      setWidok("form");
      requestAnimationFrame(() => karta.current?.querySelector<HTMLElement>('[name="wiadomosc"]')?.focus({ preventScroll: true }));
    });

  const salonW = (sid: SalonId) => tekst(salony.find((x) => x.id === sid)?.miastoMiejscownik ?? { pl: "", en: "", it: "" }, jezyk);

  /* ---------- widok ---------- */
  const dodajPrzycisk = (pusto: boolean) => (
    <Przycisk
      wariant="ciemny"
      rozmiar="maly"
      aria-expanded={wyborOn}
      aria-controls={`${id}-wybor`}
      onClick={(e) => (wyborOn ? zamknijWybor(true) : otworzWybor(e.currentTarget))}
      ikonaPrzed={<Ikona nazwa="plus" />}
    >
      {pusto ? s.wybierz : s.dodaj}
    </Przycisk>
  );

  return (
    <div className="wz-para wz-gora">
      <div className="wz-kt-lewa">
        {children}
        <div ref={pytam} className="wz-kt-pytam">
          <div className="wz-kt-glowa">
            <p id={`${id}-pytam`}>{s.pytam}</p>
            <ZmienTekst className="cicho" tekst={s.modeli(widoczne.length)} />
          </div>
          {widoczne.length ? (
            <ul ref={ul} className="wz-kt-karty" aria-labelledby={`${id}-pytam`}>
              {widoczne.map((p) => {
                const o = opr(p.id);
                if (!o) return null;
                const kn = p.kolor ? o.kolory.find((c) => c.slug === p.kolor)?.nazwa : undefined;
                const kolor = kn ? tekst(kn, jezyk) : undefined;
                return (
                  <li key={p.id} data-id={p.id} className="wz-kt-karta sq">
                    <span className="wz-kt-foto sq">
                      <Image src={zdjecieKafla(o)} alt="" width={360} height={270} sizes="(max-width: 560px) 45vw, 180px" />
                    </span>
                    <b>{o.nazwa}</b>
                    <span>{kolor ? `${kolor}, ${zl(o.cena)}` : zl(o.cena)}</span>
                    <button type="button" className="wz-kt-x" aria-label={s.usun(o.nazwa)} onClick={() => usun(p.id)}>
                      <Ikona nazwa="x" />
                    </button>
                    <Kontur />
                  </li>
                );
              })}
              {widoczne.length < MAKS && (
                <li data-id="+">
                  <button
                    type="button"
                    className="wz-kt-dodaj sq"
                    aria-label={s.dodajOpis}
                    aria-expanded={wyborOn}
                    aria-controls={`${id}-wybor`}
                    onClick={(e) => (wyborOn ? zamknijWybor(true) : otworzWybor(e.currentTarget))}
                  >
                    <span className="wz-kt-plus" aria-hidden="true">
                      <Ikona nazwa="plus" />
                    </span>
                    {s.dodaj}
                    <Kontur />
                  </button>
                </li>
              )}
            </ul>
          ) : (
            <div className="wz-kt-pusto sq">
              <p>{s.pusto}</p>
              {dodajPrzycisk(true)}
              <Kontur />
            </div>
          )}
          {wyborOn && (
            <div
              ref={wybor}
              id={`${id}-wybor`}
              className="wz-kt-wybor glass"
              role="dialog"
              aria-label={s.wybierz}
              onKeyDown={klawiszWyboru}
            >
              <WarstwySzkla />
              <div className="wz-kt-w-in">
                <label className="wz-kt-szukaj sq">
                  <Ikona nazwa="szukaj" />
                  <span className="vh">{s.szukajOpis}</span>
                  <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={s.szukaj} autoComplete="off" spellCheck={false} />
                  <Kontur />
                </label>
                <div className="wz-kt-siatka" data-wlasny-scroll="">
                  {wyniki.length ? (
                    wyniki.map((o) => {
                      const jest = lista.some((x) => x.id === o.id);
                      return (
                        <button
                          key={o.id}
                          type="button"
                          className="wz-kt-opcja"
                          aria-pressed={jest}
                          disabled={!jest && widoczne.length >= MAKS}
                          onClick={(e) => {
                            if (jest) return usun(o.id);
                            const img = e.currentTarget.querySelector("img")?.getBoundingClientRect();
                            dodaj({ id: o.id }, img ? { left: img.left, top: img.top, width: img.width, height: img.height } : undefined);
                          }}
                        >
                          <Image src={zdjecieKafla(o)} alt="" width={280} height={210} sizes="140px" />
                          <b>{o.nazwa}</b>
                          <small>{zl(o.cena)}</small>
                        </button>
                      );
                    })
                  ) : (
                    <div className="wz-kt-brak">
                      <p>{sw.brakProduktu}</p>
                      <Przycisk wariant="ciemny" rozmiar="maly" onClick={() => zapytajOSprowadzenie(q)}>
                        {s.sprowadz}
                      </Przycisk>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
          <p className="vh" aria-live="polite">
            {komunikat}
          </p>
        </div>
      </div>

      <div ref={karta} className="glass solid wz-karta wz-kt-form">
        <WarstwySzkla />
        <div className="wz-tresc" key={widok}>
          {widok === "ok" && wynik ? (
            <div className="wz-ok">
              <p className="stan" tabIndex={-1}>
                {s.wyslane(salonW(wynik.salon))}
              </p>
              <div className="tab wz-kt-duze">{s.dziekujemy}</div>
              <p className="lead">{s.odpisze}</p>
              {wynik.oprawki.length > 0 && (
                <>
                  <p className="maly cicho">{s.wPytaniu}</p>
                  <ul className="wz-kt-mini">
                    {wynik.oprawki.map((p) => {
                      const o = opr(p.id);
                      return o ? (
                        <li key={p.id}>
                          <Image src={zdjecieKafla(o)} alt={o.nazwa} width={152} height={114} sizes="76px" />
                        </li>
                      ) : null;
                    })}
                  </ul>
                </>
              )}
              <div className="wz-ok-b">
                <Przycisk onClick={kolejne}>{s.kolejne}</Przycisk>
              </div>
            </div>
          ) : (
            <form onSubmit={wyslij} noValidate aria-label={s.tytul} className="wz-pola">
              <div className="wz-dwa">
                <Pole id={`${id}-imie`} nazwa="imie" etykieta={s.imie} wartosc={imie} onZmiana={pole(setImie)} blad={bledy.imie} autoComplete="name" wymagane maks={120} />
                <Pole id={`${id}-kto`} nazwa="kto" etykieta={s.kto} wartosc={kto} onZmiana={pole(setKto)} blad={bledy.kto} autoComplete="email" wymagane maks={120} />
              </div>
              <div>
                <p className="wz-et" id={`${id}-salon`}>
                  {s.salon}
                </p>
                <Zakladki etykieta={s.salon} opcje={salony.map((x) => ({ wartosc: x.id, etykieta: x.miasto }))} wartosc={salon} onZmiana={setSalon} rozciagnij />
              </div>
              <Pole
                id={`${id}-wiad`}
                nazwa="wiadomosc"
                etykieta={s.wiadomosc}
                wartosc={tresc}
                onZmiana={pole((v: string) => {
                  setWiadomosc(v);
                  setRecznie(true);
                })}
                blad={bledy.wiadomosc}
                podpowiedz={s.wiadomoscPodpowiedz}
                wielolinijkowe
                poleRef={wiadRef}
                maks={2000}
              />
              <Zgoda id={`${id}-zgoda`} nazwa="zgoda" zaznaczona={zgoda} onZmiana={pole(setZgoda)} blad={bledy.zgoda}>
                {s.zgoda}
              </Zgoda>
              <p className="maly cicho">{s.bezZdrowia}</p>
              <p className="komunikat-bledu wz-blad-ogolny" role="alert">
                {blad}
              </p>
              <Przycisk ref={odslaniaj} type="submit" wariant="ciemny" className="wz-akcja" aria-disabled={wysyla || undefined} ikona={<Ikona nazwa="wyslij" />}>
                <ZmienTekst tekst={wysyla ? s.wysylam : s.wyslij} />
              </Przycisk>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
