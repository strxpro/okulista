"use client";

import type { ReactNode } from "react";
import { zdjecieKafla } from "@/lib/galeria";
import { Ik } from "../ikony";
import { Awatar } from "../kontrolki";
import { bo } from "../import";
import { opisHurt, opisRez, usluga } from "../liczby";
import { useP, useSterownik, type Sterownik } from "../sterownik";
import { NAZWY_ZAKLADEK, ZAKLADKI, type StanPanelu, type Zakladka } from "../typy";
import { AKTYWNA, NAZWA_SALONU, dzienTxt } from "../wspolne";
import { useCzas } from "../zegar";

/*
 * Szukanie w całym panelu ("/" z każdego miejsca): klienci, wizyty, magazyn, zamówienia, pracownicy, ustawienia.
 * Szuka bez polskich znaków i wielkości liter; Enter otwiera pierwszy wynik. Tylko w tym, co pracownik i tak widzi.
 */
type Wynik = { g: Zakladka; id: string; t: string; s: string; img?: string; av?: string; idz: (s: Sterownik) => void };

const USTAW: [string, string, string][] = [
  ["raporty", "Raporty na Telegramie", "dni godziny statystyki coś miłego język"],
  ["tg", "Połączenie z Telegramem", "bot kod rozłącz połącz parowanie"],
  ["auto", "Automatyczne zamówienia", "magazyn automat"],
  ["min", "Minimalny stan", "próg minimum stan magazyn domawiać"],
  ["sobota", "Sobota w Skoczowie", "godziny otwarcia salon"],
  ["czat", "Asystent AI na stronie", "czat ai"],
  ["motyw", "Ciemny panel", "wygląd jasny"],
  ["historia", "Historia zmian", "cofnij kto zmienił"],
  ["reset", "Przykładowe dane", "przywróć demo"],
];

export function wyniki(q: string, st: StanPanelu, dzis: string, moze: (z: Zakladka) => boolean): Wynik[] {
  const t = bo(q).trim().split(/\s+/).filter(Boolean);
  if (!t.length) return [];
  const cyfry = q.replace(/\D/g, "");
  const pas = (...pola: (string | undefined | null)[]) => {
    const h = bo(pola.filter(Boolean).join(" "));
    const hc = pola.join(" ").replace(/\D/g, "");
    return t.every((w) => h.includes(w)) || (cyfry.length >= 3 && hc.includes(cyfry));
  };
  const R: Wynik[] = [];
  for (const k of st.klienci ?? []) {
    const n = `${k.imie} ${k.nazwisko}`.trim();
    if (pas(n, k.telefon, k.email, k.notatka))
      R.push({
        g: "klienci",
        id: k.id,
        t: n,
        s: [k.telefon, k.email, NAZWA_SALONU[k.salon]].filter(Boolean).join(" · "),
        av: n,
        idz: (s) => {
          s.idz("klienci", { ui: { kf: "wszyscy" } });
          s.podswietl(`[data-k="k-${k.id}"]`);
          s.otworz({ typ: "klient", id: k.id });
        },
      });
  }
  for (const w of st.wizyty ?? [])
    if (AKTYWNA(w.status) && w.data >= dzis && pas(w.imie, w.telefon, w.godzina, usluga(w), NAZWA_SALONU[w.salon]))
      R.push({
        g: "wizyty",
        id: w.id,
        t: `${w.imie}, ${w.godzina}`,
        s: `${dzienTxt(w.data, dzis)}, ${usluga(w)}, ${NAZWA_SALONU[w.salon]}`,
        idz: (s) => {
          s.idz("wizyty", { dz: w.data, ui: { sal: "oba" } });
          s.podswietl(`[data-k="w${w.id}"]`);
        },
      });
  for (const o of st.oprawki ?? [])
    if (pas(o.nazwa, o.linia, o.materialOpis, o.id))
      R.push({
        g: "magazyn",
        id: o.id,
        t: o.nazwa,
        s: `${o.materialOpis}, ${Object.entries(o.stan)
          .map(([k, v]) => `${NAZWA_SALONU[k as keyof typeof NAZWA_SALONU]} ${v}`)
          .join(", ")}`,
        img: zdjecieKafla(o),
        idz: (s) => {
          s.idz("magazyn", { ui: { mf: "wszystkie" } });
          s.podswietl(`[data-k="o-${o.id}"]`);
        },
      });
  for (const p of st.pozycje ?? [])
    if (pas(p.nazwa, p.producent))
      R.push({
        g: "magazyn",
        id: p.id,
        t: p.nazwa,
        s: `${p.producent} · ${p.opakowanie}`,
        idz: (s) => {
          s.idz("magazyn", { ui: { mf: "wszystkie" } });
          s.podswietl(`[data-k="p-${p.id}"]`);
        },
      });
  for (const r of st.rezerwacje ?? [])
    if (pas(r.numer, r.imie, r.telefon, opisRez(r)))
      R.push({
        g: "zamowienia",
        id: r.id,
        t: `${r.numer}: ${opisRez(r)}`,
        s: `${r.imie} · ${NAZWA_SALONU[r.salon]}`,
        idz: (s) => {
          s.idz("zamowienia", { ui: { zf: "klienci" } });
          s.podswietl(`[data-k="r-${r.id}"]`);
          s.otworz({ typ: "rezerwacja", id: r.id });
        },
      });
  for (const h of st.hurt ?? [])
    if (pas(opisHurt(h), h.dostawca))
      R.push({
        g: "zamowienia",
        id: h.id,
        t: opisHurt(h),
        s: `${h.dostawca} · ${NAZWA_SALONU[h.salon]}`,
        idz: (s) => {
          s.idz("zamowienia", { ui: { zf: "dostawcy" } });
          s.podswietl(`[data-k="h-${h.id}"]`);
        },
      });
  for (const z of st.zapytania ?? [])
    if (pas(z.imie, z.telefon, z.email, z.wiadomosc))
      R.push({
        g: "zamowienia",
        id: z.id,
        t: `Pytanie: ${z.imie}`,
        s: z.wiadomosc.slice(0, 80),
        idz: (s) => {
          s.idz("zamowienia", { ui: { zf: "zapytania" } });
          s.podswietl(`[data-k="q-${z.id}"]`);
          s.otworz({ typ: "zapytanie", id: z.id });
        },
      });
  for (const p of st.pracownicy ?? []) {
    const n = `${p.imie} ${p.nazwisko}`.trim();
    if (pas(n, p.email))
      R.push({
        g: "pracownicy",
        id: p.id,
        t: n,
        s: p.email,
        av: n,
        idz: (s) => {
          s.idz("pracownicy");
          s.podswietl(`[data-k="p-${p.id}"]`);
          s.otworz({ typ: "prac", id: p.id });
        },
      });
  }
  for (const [id, n, sl] of USTAW)
    if (pas(n, sl))
      R.push({
        g: "ustawienia",
        id,
        t: n,
        s: "Ustawienia",
        idz: (s) => {
          s.idz("ustawienia");
          if (id === "historia") s.otworz({ typ: "historia" });
          else s.podswietl(id === "tg" ? "#pn-tg" : `[data-u="${id}"]`);
        },
      });
  for (const z of ZAKLADKI)
    if (moze(z) && pas(NAZWY_ZAKLADEK[z]) && !R.some((r) => r.g === "ustawienia" && z === "ustawienia"))
      R.push({ g: z, id: `zak-${z}`, t: NAZWY_ZAKLADEK[z], s: "Zakładka", idz: (s) => s.idz(z) });
  return R.filter((r) => moze(r.g));
}

/** zaznacza w tekście trafione słowa (bez polskich znaków i wielkości liter) */
function Podkresl({ s, q }: { s: string; q: string }) {
  const t = bo(q).trim().split(/\s+/).filter(Boolean);
  if (!t.length) return <>{s}</>;
  const b = bo(s);
  const zak: [number, number][] = [];
  for (const w of t) {
    const i = b.indexOf(w);
    if (i >= 0) zak.push([i, i + w.length]);
  }
  if (!zak.length) return <>{s}</>;
  zak.sort((a, c) => a[0] - c[0]);
  const o: ReactNode[] = [];
  let p = 0;
  zak.forEach(([a, z], i) => {
    if (a < p) return;
    o.push(s.slice(p, a), <mark key={i}>{s.slice(a, z)}</mark>);
    p = z;
  });
  o.push(s.slice(p));
  return <>{o}</>;
}

const IKONY: Record<Zakladka, Parameters<typeof Ik>[0]["n"]> = {
  pulpit: "pulpit",
  wizyty: "wizyty",
  magazyn: "magazyn",
  zamowienia: "zamowienia",
  klienci: "klienci",
  newsletter: "list",
  pracownicy: "pracownicy",
  statystyki: "statystyki",
  ustawienia: "ustawienia",
};

export function Szukaj() {
  const s = useSterownik();
  const q = useP((x) => x.ui.q);
  const stan = useP((x) => x.stan);
  const { dzis } = useCzas();
  const dost = s.dostepne();
  const R = wyniki(q, stan, dzis, (z) => dost.includes(z));
  if (!R.length)
    return (
      <div className="pn-pusto duzy">
        <Ik n="szukaj" />
        <p>
          <b>Nic nie ma dla „{q.trim()}”.</b>
          <br />
          Spróbuj nazwiska, numeru telefonu, nazwy oprawki albo godziny, na przykład 10:30.
        </p>
      </div>
    );
  const gr = ZAKLADKI.map((z) => [z, R.filter((r) => r.g === z)] as const).filter((x) => x[1].length);
  return (
    <>
      <p className="pn-wyn-n">Znalezione: {R.length}</p>
      {gr.map(([z, a]) => (
        <section key={z} className="pn-wyn-gr">
          <h5 className="pn-litera">{NAZWY_ZAKLADEK[z]}</h5>
          {a.slice(0, 12).map((r) => (
            <button key={`${r.g}-${r.id}`} type="button" className="pn-wynik" data-k={`r-${r.g}-${r.id}`} onClick={() => r.idz(s)}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {r.img ? <img src={r.img} alt="" width={48} height={32} /> : r.av ? <Awatar imie={r.av} /> : <span className="pn-wyn-ik"><Ik n={IKONY[z]} /></span>}
              <span>
                <b>
                  <Podkresl s={r.t} q={q} />
                </b>
                <small>
                  <Podkresl s={r.s} q={q} />
                </small>
              </span>
              <Ik n="strz" />
            </button>
          ))}
        </section>
      ))}
    </>
  );
}
