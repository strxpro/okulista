"use client";

import { forwardRef, useRef, type KeyboardEvent } from "react";
import { WarstwySzkla } from "@/components/ui/szklo";
import type { Jezyk } from "@/i18n/jezyki";
import { dodajDni, dzienTygodnia } from "@/lib/czas";
import { dataDluga, naglowekDnia, nazwaMiesiaca } from "./formaty";
import { roznicaDni, zKalendarza, type KalendarzSalonu } from "./dostepnosc";
import { useWymiana, wejdz, type OpcjeWymiany } from "./ruch";

/*
 * Kalendarz miesiąca (port htmlSiatka, kalPo i klawiatury z wizyta.js): wolne dni z zieloną kropką, pełne z pustym
 * kółkiem, zamknięte wyblakłe. Jeden dzień w kolejności Tab (roving tabindex). Strzałki o dzień i tydzień, Home i End
 * w tygodniu, PageUp i PageDown o miesiąc, Escape zamyka. Przy zmianie miesiąca stara siatka odjeżdża w bok,
 * nowa przyjeżdża rzędami.
 */
type Slowa = {
  poprzedni: string;
  nastepny: string;
  wolne: string;
  pelne: string;
  zamkniete: string;
  dzis: string;
  wolnych: (n: number) => string;
};

export type StanKomorki = "wolny" | "pelny" | "zamk";

export function stanKomorki(k: KalendarzSalonu, data: string): { st: StanKomorki; wolnych: number } {
  const d = zKalendarza(k, data);
  if (!d.otwarte) return { st: "zamk", wolnych: 0 };
  const n = d.godziny.filter((g) => g.wolne).length;
  return { st: n ? "wolny" : "pelny", wolnych: n };
}

/** "2026-12-01" + n miesięcy */
export function dodajMiesiace(mies: string, n: number): string {
  const [r, m] = mies.split("-").map(Number);
  const d = new Date(Date.UTC(r, m - 1 + n, 1));
  return d.toISOString().slice(0, 10);
}
const dniWMiesiacu = (mies: string) => {
  const [r, m] = mies.split("-").map(Number);
  return new Date(Date.UTC(r, m, 0)).getUTCDate();
};

type Props = {
  jezyk: Jezyk;
  s: Slowa;
  kal: KalendarzSalonu;
  /** klucz wymiany siatki (salon + miesiąc) */
  klucz: string;
  opcje: React.RefObject<OpcjeWymiany>;
  mies: string;
  minMies: string;
  maxMies: string;
  dzis: string;
  jutro: string;
  granica: string;
  wybrany: string | null;
  /** dzień, który ma tabindex=0 (fokus klawiatury) */
  fokus: string | null;
  onMiesiac: (kier: number, fokus?: string) => void;
  onWybierz: (data: string) => void;
  /** przenies: fokus klawiatury ma przejść na ten dzień */
  onFokus: (data: string, przenies?: boolean) => void;
  onZamknij: () => void;
  ukryty: boolean;
};

function Szewron({ kier }: { kier: number }) {
  return (
    <svg className="ikona" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d={kier < 0 ? "M14.5 6l-6 6 6 6" : "M9.5 6l6 6-6 6"} />
    </svg>
  );
}

export const Kalendarz = forwardRef<HTMLDivElement, Props>(function Kalendarz(p, ref) {
  const { jezyk, s, kal, mies, wybrany } = p;
  const siatka = useRef<HTMLDivElement>(null);
  /* nowa siatka przyjeżdża rzędami: nagłówek i każdy tydzień z małym opóźnieniem */
  useWymiana(siatka, p.klucz, p.opcje, (box, kier, d0) => {
    box.querySelectorAll(":scope > table tr").forEach((r, i) => wejdz(r.querySelectorAll("th,.wz-d"), kier, d0 + i * 30, 7));
  });

  const przes = dzienTygodnia(mies) - 1;
  const ile = dniWMiesiacu(mies);
  const komorki = Math.ceil((przes + ile) / 7) * 7;
  const dni: { data: string; n: number; st: StanKomorki; wolnych: number }[] = [];
  for (let n = 1; n <= ile; n++) {
    const data = `${mies.slice(0, 8)}${String(n).padStart(2, "0")}`;
    const poza = data < p.jutro || data > p.granica || roznicaDni(kal.od, data) < 0;
    const z = poza ? { st: "zamk" as const, wolnych: 0 } : stanKomorki(kal, data);
    dni.push({ data, n, ...z });
  }
  /* dzień w kolejności Tab: ostatnio fokusowany, wybrany, pierwszy wolny, pierwszy w miesiącu */
  const wMiesiacu = (d: string | null) => !!d && d.startsWith(mies.slice(0, 8));
  const tab = (wMiesiacu(p.fokus) && p.fokus) || (wMiesiacu(wybrany) && wybrany) || dni.find((d) => d.st === "wolny")?.data || dni[0]?.data;

  const klawisz = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      p.onZamknij();
      return;
    }
    const b = (e.target as HTMLElement).closest<HTMLElement>(".wz-d");
    if (!b?.dataset.k) return;
    const d = b.dataset.k,
      pn = dzienTygodnia(d) - 1;
    const kroki: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    let n: string;
    if (e.key in kroki) n = dodajDni(d, kroki[e.key]);
    else if (e.key === "Home") n = dodajDni(d, -pn);
    else if (e.key === "End") n = dodajDni(d, 6 - pn);
    else if (e.key === "PageUp" || e.key === "PageDown") {
      const k = e.key === "PageUp" ? -1 : 1;
      const m = dodajMiesiace(d.slice(0, 8) + "01", k);
      n = `${m.slice(0, 8)}${String(Math.min(Number(d.slice(8)), dniWMiesiacu(m))).padStart(2, "0")}`;
    } else return;
    e.preventDefault();
    const lo = p.minMies,
      hi = `${p.maxMies.slice(0, 8)}${String(dniWMiesiacu(p.maxMies)).padStart(2, "0")}`;
    if (n < lo) n = lo;
    if (n > hi) n = hi;
    if (!n.startsWith(mies.slice(0, 8))) p.onMiesiac(n > mies ? 1 : -1, n);
    else p.onFokus(n, true);
  };

  return (
    <div ref={ref} className="wz-kal glass solid" id="wz-kal" hidden={p.ukryty} onKeyDown={klawisz}>
      <WarstwySzkla gladkosc={0.6} />
      <div className="wz-mies">
        <button type="button" className="wz-strz" aria-label={s.poprzedni} disabled={mies <= p.minMies} onClick={() => p.onMiesiac(-1)}>
          <Szewron kier={-1} />
        </button>
        <b aria-live="polite">{nazwaMiesiaca(mies, jezyk)}</b>
        <button type="button" className="wz-strz" aria-label={s.nastepny} disabled={mies >= p.maxMies} onClick={() => p.onMiesiac(1)}>
          <Szewron kier={1} />
        </button>
      </div>
      <div className="wz-siatka" ref={siatka}>
        <table role="grid" aria-label={nazwaMiesiaca(mies, jezyk)}>
          <thead>
            <tr>
              {[1, 2, 3, 4, 5, 6, 7].map((w) => (
                <th key={w} scope="col">
                  {naglowekDnia(w, jezyk)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: komorki / 7 }, (_, r) => (
              <tr key={r}>
                {Array.from({ length: 7 }, (_, c) => {
                  const i = r * 7 + c - przes;
                  const d = dni[i];
                  if (!d) return <td key={c} />;
                  const dzis = d.data === p.dzis;
                  const opis = d.st === "wolny" ? s.wolnych(d.wolnych) : d.st === "pelny" ? s.pelne : s.zamkniete;
                  return (
                    <td key={c}>
                      <button
                        type="button"
                        className={`wz-d ${d.st}${dzis ? " dzis" : ""}`}
                        data-k={d.data}
                        tabIndex={d.data === tab ? 0 : -1}
                        aria-disabled={d.st === "wolny" ? undefined : true}
                        aria-pressed={d.data === wybrany}
                        aria-label={`${dataDluga(d.data, jezyk)}, ${opis}${dzis ? `, ${s.dzis}` : ""}`}
                        onClick={() => d.st === "wolny" && p.onWybierz(d.data)}
                        onFocus={() => p.onFokus(d.data)}
                      >
                        {d.n}
                        <i aria-hidden="true" />
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="wz-leg" aria-hidden="true">
        <span>
          <i />
          {s.wolne}
        </span>
        <span>
          <i className="p" />
          {s.pelne}
        </span>
        <span>
          <i className="z" />
          {s.zamkniete}
        </span>
      </p>
    </div>
  );
});
