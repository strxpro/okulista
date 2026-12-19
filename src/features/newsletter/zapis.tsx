"use client";

import Link from "next/link";
import { useId, useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { Ikona } from "@/components/ui/ikony";
import { Przycisk } from "@/components/ui/przycisk";
import { WarstwySzkla } from "@/components/ui/szklo";
import { sciezka } from "@/i18n/jezyki";
import { useJezyk, useSlowa } from "@/i18n/klient";
import { slowaNewslettera } from "@/i18n/newsletter";
import { api, BladZapytania } from "@/lib/api";
import { przewinDo } from "@/lib/przewijanie";
import { czyMniejRuchu, EXPO, RAMPA_CSS } from "@/lib/ruch";
import { menuDol } from "@/lib/skocz";
import { useKsztalt } from "./ksztalt";
import { TEMATY, type Temat } from "./tematy";

/*
 * Przycisk, który rozrasta się w formularz. Karta formularza jest od razu w docelowym rozmiarze, a widać z niej
 * najpierw tylko tyle, ile zajmował przycisk (clip-path); ciemna warstwa w kolorze przycisku gaśnie w trakcie.
 * Zwinięcie to ten sam ruch wstecz. Przy mniejszym ruchu widoki zmieniają się od razu.
 */
type Widok = "przycisk" | "formularz" | "gotowe";
type Bledy = { tematy?: string; email?: string; zgoda?: string; ogolny?: string };
const CZAS = 820;

export function Zapis() {
  const s = useSlowa(slowaNewslettera);
  const jezyk = useJezyk();
  const id = useId();
  const [widok, setWidok] = useState<Widok>("przycisk");
  const [tematy, setTematy] = useState<Temat[]>([]);
  const [email, setEmail] = useState("");
  const [zgoda, setZgoda] = useState(false);
  const [bledy, setBledy] = useState<Bledy>({});
  const [trwa, setTrwa] = useState(false);
  const [maly, setMaly] = useState({ w: 220, h: 62 });
  const morf = useRef<HTMLDivElement>(null);
  const karta = useRef<HTMLDivElement>(null);
  const zajete = useRef(false);
  useKsztalt(morf, widok);

  const dzieci = () => Array.from(karta.current?.querySelectorAll<HTMLElement>(".nl-fala") ?? []);
  const fala = (od: number) =>
    dzieci().forEach((el, i) =>
      el.animate([{ opacity: 0, transform: "translateY(16px)" }, { opacity: 1, transform: "none" }], { duration: 640, delay: od + i * 55, easing: EXPO, fill: "backwards" }),
    );
  /** od przycisku (lewy górny róg karty) do całej karty */
  const kadr = (K: HTMLElement, m: { w: number; h: number }) => [
    `inset(0px ${Math.max(0, K.offsetWidth - m.w)}px ${Math.max(0, K.offsetHeight - m.h)}px 0px round 31px)`,
    "inset(0px 0px 0px 0px round 44px)",
  ];

  /** karta ma się zmieścić pod menu, jeśli się da */
  const pokaz = (K: HTMLElement) => {
    const r = K.getBoundingClientRect();
    const doKarty = r.top - menuDol() - 20;
    let dy = Math.min(r.bottom - (innerHeight - 56), doKarty);
    /* nagłówek, który schowałby się pod menu do połowy, schodzi z ekranu cały */
    const h = K.closest("section")?.querySelector("h2")?.getBoundingClientRect();
    if (h && dy > 4 && h.top - dy < menuDol()) dy = doKarty;
    if (dy > 4) przewinDo(scrollY + dy, { natychmiast: czyMniejRuchu() });
  };

  function otworz() {
    const b = morf.current?.querySelector<HTMLElement>(".btn");
    if (!b || zajete.current) return;
    const m = { w: b.offsetWidth, h: b.offsetHeight };
    flushSync(() => {
      setMaly(m);
      setWidok("formularz");
    });
    const M = morf.current,
      K = karta.current;
    if (!M || !K) return;
    pokaz(K);
    if (!czyMniejRuchu()) {
      const o = { duration: CZAS, easing: RAMPA_CSS };
      K.animate({ clipPath: kadr(K, m) }, o);
      M.animate([{ height: `${m.h}px` }, { height: `${K.offsetHeight}px` }], o);
      K.querySelector(".nl-noc")?.animate([{ opacity: 1 }, { opacity: 1, offset: 0.3 }, { opacity: 0, offset: 0.78 }, { opacity: 0 }], { duration: CZAS });
      K.querySelector(".nl-noc span")?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, easing: EXPO, fill: "forwards" });
      K.querySelector(".g-shadow")?.animate([{ opacity: 0 }, { opacity: 0.15 }], { duration: 600, delay: CZAS, easing: EXPO, fill: "backwards" });
      fala(430);
    }
    K.querySelector<HTMLElement>(".nl-temat")?.focus({ preventScroll: true });
  }

  async function zwin() {
    const M = morf.current,
      K = karta.current;
    if (!M || !K || zajete.current) return;
    if (!czyMniejRuchu()) {
      zajete.current = true;
      const o = { duration: 620, easing: RAMPA_CSS, fill: "forwards" as const };
      dzieci().forEach((el) => el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 170, fill: "forwards" }));
      K.querySelector(".nl-noc")?.animate([{ opacity: 0 }, { opacity: 1, offset: 0.7 }, { opacity: 1 }], { duration: 620, fill: "forwards" });
      K.querySelector(".nl-noc span")?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: 360, easing: EXPO, fill: "both" });
      M.animate([{ height: `${K.offsetHeight}px` }, { height: `${maly.h}px` }], o);
      await K.animate({ clipPath: kadr(K, maly).reverse() }, o).finished.catch(() => {});
      zajete.current = false;
    }
    flushSync(() => {
      setBledy({});
      setWidok("przycisk");
    });
    const N = morf.current;
    N?.getAnimations().forEach((a) => a.cancel());
    N?.querySelector<HTMLElement>(".btn")?.focus({ preventScroll: true });
  }

  /** formularz <-> potwierdzenie: treść gaśnie, karta zmienia wysokość, nowa treść wchodzi */
  async function wymien(na: Widok, fokus: string) {
    const ruch = !czyMniejRuchu();
    const a = karta.current?.offsetHeight ?? 0;
    if (ruch) {
      zajete.current = true;
      await Promise.all(dzieci().map((el) => el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: "forwards" }).finished.catch(() => {})));
      zajete.current = false;
    }
    flushSync(() => setWidok(na));
    const K = karta.current;
    if (!K) return;
    if (ruch) {
      K.animate([{ height: `${a}px` }, { height: `${K.offsetHeight}px` }], { duration: 620, easing: RAMPA_CSS });
      fala(260);
    }
    const r = K.getBoundingClientRect();
    if (r.top < menuDol()) przewinDo(scrollY + r.top - menuDol() - 20, { natychmiast: !ruch });
    K.querySelector<HTMLElement>(fokus)?.focus({ preventScroll: true });
  }

  async function wyslij(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (trwa || zajete.current) return;
    const f = e.currentTarget;
    const b: Bledy = {};
    if (!tematy.length) b.tematy = s.blad.tematy;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) b.email = s.blad.email;
    if (!zgoda) b.zgoda = s.blad.zgoda;
    setBledy(b);
    const pierwszy = b.tematy ? ".nl-temat" : b.email ? "input[type=email]" : b.zgoda ? "input[type=checkbox]" : null;
    if (pierwszy) {
      f.querySelector<HTMLElement>(pierwszy)?.focus();
      return;
    }
    setTrwa(true);
    try {
      await api("/api/newsletter", { dane: { email: email.trim(), tematy, zgoda, jezyk } });
    } catch (x) {
      setTrwa(false);
      const z = x instanceof BladZapytania ? x : null;
      if (z?.pola?.email) {
        setBledy({ email: s.blad.email });
        f.querySelector<HTMLElement>("input[type=email]")?.focus();
      } else setBledy({ ogolny: z?.status === 0 ? s.blad.siec : z?.status === 429 ? s.blad.czesto : s.blad.inny });
      return;
    }
    setTrwa(false);
    await wymien("gotowe", ".nl-ok-t");
  }

  if (widok === "przycisk")
    return (
      <div key="przycisk" ref={morf} className="nl-morf">
        <Przycisk wariant="ciemny" ikona={<Ikona nazwa="plus" />} aria-expanded={false} onClick={otworz}>
          {s.przycisk}
        </Przycisk>
      </div>
    );

  return (
    <div key="karta" ref={morf} className="nl-morf">
      <div ref={karta} className="glass solid nl-karta">
        <WarstwySzkla />
        {widok === "formularz" ? (
          <form onSubmit={wyslij} noValidate>
            <fieldset aria-describedby={`${id}-t`}>
              <legend className="nl-fala">{s.pytanie}</legend>
              <div className="nl-tematy nl-fala">
                {TEMATY.map((t) => (
                  <button
                    key={t}
                    type="button"
                    className="nl-temat nl-sq sq"
                    aria-pressed={tematy.includes(t)}
                    onClick={() => {
                      setTematy((x) => TEMATY.filter((y) => (y === t ? !x.includes(y) : x.includes(y))));
                      setBledy((x) => ({ ...x, tematy: undefined }));
                    }}
                  >
                    <svg viewBox="0 0 20 20" aria-hidden="true">
                      <path className="nl-plus" d="M10 4.5v11M4.5 10h11" />
                      <path className="nl-tak" pathLength={1} d="M4.5 10.6l3.8 3.7 7.2-8" />
                    </svg>
                    {s.tematy[t]}
                  </button>
                ))}
              </div>
              <small id={`${id}-t`} className="nl-blad" aria-live="polite">
                {bledy.tematy}
              </small>
            </fieldset>
            <div className="nl-wiersz nl-fala">
              <label htmlFor={`${id}-e`}>{s.email}</label>
              <span className="nl-ramka">
                <span className="nl-pole nl-sq" data-zle={bledy.email ? "" : undefined}>
                  <input
                    id={`${id}-e`}
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    maxLength={200}
                    placeholder={s.emailPrzyklad}
                    value={email}
                    aria-required
                    aria-invalid={bledy.email ? true : undefined}
                    aria-describedby={`${id}-eb`}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setBledy((x) => ({ ...x, email: undefined }));
                    }}
                  />
                  <svg className="nl-kontur" aria-hidden="true">
                    <path />
                  </svg>
                </span>
              </span>
              <small id={`${id}-eb`} className="nl-blad" aria-live="polite">
                {bledy.email}
              </small>
            </div>
            <div className="nl-wiersz nl-fala">
              <label className="nl-zgoda">
                <input
                  type="checkbox"
                  checked={zgoda}
                  aria-required
                  aria-invalid={bledy.zgoda ? true : undefined}
                  aria-describedby={`${id}-z`}
                  onChange={(e) => {
                    setZgoda(e.target.checked);
                    setBledy((x) => ({ ...x, zgoda: undefined }));
                  }}
                />
                <span>{s.zgoda}</span>
              </label>
              <Link className="nl-polityka" href={sciezka(jezyk, "/polityka-prywatnosci")} target="_blank">
                {s.polityka}
              </Link>
              <small id={`${id}-z`} className="nl-blad" aria-live="polite">
                {bledy.zgoda}
              </small>
            </div>
            <div className="nl-akcje nl-fala">
              <Przycisk type="submit" wariant="ciemny" aria-disabled={trwa || undefined}>
                {trwa ? s.zapisuje : s.zapisz}
              </Przycisk>
              <button type="button" className="nl-zwin" onClick={() => void zwin()}>
                {s.zwin}
              </button>
            </div>
            <p className="nl-blad nl-blad-o" role="alert">
              {bledy.ogolny}
            </p>
          </form>
        ) : (
          <div className="nl-ok">
            <svg className="nl-ok-z nl-fala" viewBox="0 0 64 64" aria-hidden="true">
              <circle cx="32" cy="32" r="30" />
              <path pathLength={1} d="M20 33.5l8.2 8L45 23.5" />
            </svg>
            <h3 className="nl-ok-t nl-fala" tabIndex={-1} data-odslona="brak">
              {s.gotowe.tytul}
            </h3>
            <ul className="nl-fala">
              {tematy.map((t) => (
                <li key={t}>{s.tematy[t]}</li>
              ))}
            </ul>
            <p className="cicho nl-fala">{s.gotowe.opis}</p>
            <button type="button" className="nl-zwin nl-fala" onClick={() => void wymien("formularz", ".nl-temat")}>
              {s.gotowe.zmien}
            </button>
          </div>
        )}
        <i className="nl-noc" aria-hidden="true">
          <span style={{ width: maly.w, height: maly.h }}>
            {s.przycisk}
            <Ikona nazwa="plus" />
          </span>
        </i>
      </div>
    </div>
  );
}
