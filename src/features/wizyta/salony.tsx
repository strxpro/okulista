"use client";

import { useEffect, useRef, useState } from "react";
import { PrzyciskLink } from "@/components/ui/przycisk";
import { ZmienTekst } from "@/components/ui/zmien-tekst";
import { Ikona } from "@/components/ui/ikony";
import { useJezyk, useSlowa } from "@/i18n/klient";
import { slowaWizyty } from "@/i18n/wizyta";
import { tekst } from "@/i18n/slownik";
import { zdarzenie } from "@/lib/api";
import { dodajDni, dzisiaj, dzienTygodnia } from "@/lib/czas";
import { godzinyWDniu, nastepneOtwarcie, otwarteTeraz } from "@/lib/godziny";
import type { DzienWolny, Salon } from "@/server/typy";
import { dzienKrotki, dzienMiesiac, telHref } from "./formaty";
import { useGladkie } from "./ruch";

/*
 * Dwa salony (port kart salonów z rozpiski): nazwa miasta krojem tablicy, otwarte teraz (czas polski, odświeżane co 30 s),
 * godziny, najbliższe dni wolne, telefon (tel:) i mapa dojazdu (wyszukiwanie po adresie, bez współrzędnych).
 * Stan "otwarte" liczy się dopiero w przeglądarce (serwer nie zna chwili oglądania), do tego czasu kropka jest szara.
 */
type Status = { stan: "tak" | "nie"; tekst: string };

function godz(g: string) {
  return g.replace(/^0(\d)/, "$1");
}

export function SalonyKarty({ salony, wolne, sobotaSkoczow }: { salony: Salon[]; wolne: DzienWolny[]; sobotaSkoczow: boolean }) {
  const jezyk = useJezyk();
  const s = useSlowa(slowaWizyty).salony;
  const box = useRef<HTMLDivElement>(null);
  useGladkie(box);

  /* status liczony po zamontowaniu, co 30 s i po powrocie do karty */
  const [statusy, setStatusy] = useState<Record<string, Status> | null>(null);
  useEffect(() => {
    const ust = { sobotaSkoczow };
    const licz = () => {
      const dzis = dzisiaj();
      const wynik: Record<string, Status> = {};
      for (const sal of salony) {
        const o = otwarteTeraz(sal, wolne, ust);
        if (o.otwarte && o.godziny) {
          const zostalo = o.doZamkniecia ?? 0;
          wynik[sal.id] = { stan: "tak", tekst: zostalo <= 60 ? s.otwarteJeszcze(zostalo, godz(o.godziny.do)) : s.otwarteDo(godz(o.godziny.do)) };
          continue;
        }
        const n = nastepneOtwarcie(sal, wolne, ust);
        if (!n) {
          wynik[sal.id] = { stan: "nie", tekst: s.zamknieteTeraz };
          continue;
        }
        const kiedy = n.data === dzis ? s.dzis : n.data === dodajDni(dzis, 1) ? s.jutro : s.wDniu(dzienTygodnia(n.data));
        wynik[sal.id] = { stan: "nie", tekst: s.otwieramy(kiedy, godz(n.od)) };
      }
      setStatusy(wynik);
    };
    licz();
    const t = window.setInterval(licz, 30_000);
    const widocznosc = () => document.visibilityState === "visible" && licz();
    document.addEventListener("visibilitychange", widocznosc);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", widocznosc);
    };
  }, [salony, wolne, sobotaSkoczow, s]);

  const dzis = dzisiaj();
  const za21 = dodajDni(dzis, 21);

  return (
    <div ref={box} className="wz-salony">
      {salony.map((sal) => {
        const tydzien = sal.godziny[0];
        const sobota = sal.godziny[5];
        const st = statusy?.[sal.id];
        const tejSoboty = sal.id === "skoczow" && !!sobota && !sobotaSkoczow;
        const najblizsze = wolne
          .filter((w) => (w.salon === "oba" || w.salon === sal.id) && w.data >= dzis && w.data <= za21)
          /* tylko dni, w które salon zwykle jest otwarty (sobota w Wapienicy i tak jest zamknięta) */
          .filter((w) => !!sal.godziny[dzienTygodnia(w.data) - 1] && (godzinyWDniu(sal, w.data, wolne, { sobotaSkoczow }).powod !== null || w.rodzaj === "krotsze"))
          .sort((a, b) => a.data.localeCompare(b.data))
          .slice(0, 3);
        return (
          <article key={sal.id} className="wz-salon sq" aria-labelledby={`salon-${sal.id}`}>
            <h3 id={`salon-${sal.id}`} className="tab razem">
              {sal.miasto}
            </h3>
            <p className="wz-salon-nazwa">{sal.nazwa}</p>
            <p className="stan wz-stan" data-stan={st ? (st.stan === "tak" ? undefined : "nie") : "?"} aria-live="polite">
              {st ? <ZmienTekst tekst={st.tekst} /> : <span aria-hidden="true">&nbsp;</span>}
            </p>
            <dl>
              <dt>{s.adres}</dt>
              <dd>
                {sal.ulica}, <span className="razem">{`${sal.kod} ${sal.miasto}`}</span>
              </dd>
              <dt>{s.tydzien}</dt>
              <dd>{tydzien ? `${godz(tydzien.od)}–${godz(tydzien.do)}` : s.zamkniete}</dd>
              <dt>{s.sobota}</dt>
              <dd>
                {sobota ? `${godz(sobota.od)}–${godz(sobota.do)}` : s.zamkniete}
                {tejSoboty && <small>{s.tejSoboty}</small>}
              </dd>
            </dl>
            {najblizsze.length > 0 && (
              <p className="wz-wolne">
                {s.swieta}:{" "}
                {najblizsze.map((w, i) => (
                  <span key={w.id}>
                    {i > 0 && ", "}
                    <b className="razem">{`${dzienKrotki(w.data, jezyk)} ${dzienMiesiac(w.data)}`}</b> {tekst(w.nazwa, jezyk)}
                    {w.rodzaj === "krotsze" && w.godziny ? ` ${godz(w.godziny.od)}–${godz(w.godziny.do)}` : ""}
                  </span>
                ))}
              </p>
            )}
            <div className="wz-salon-b">
              <PrzyciskLink
                href={telHref(sal.telefon)}
                wariant="ciemny"
                ikonaPrzed={<Ikona nazwa="telefon" />}
                aria-label={s.zadzwon(sal.telefon)}
                onClick={() => zdarzenie("telefon", { salon: sal.id, sekcja: "salony" })}
              >
                <span className="razem">{sal.telefon}</span>
              </PrzyciskLink>
              <PrzyciskLink
                href={sal.mapa}
                target="_blank"
                rel="noopener noreferrer"
                ikonaPrzed={<Ikona nazwa="pinezka" />}
                aria-label={s.mapaOpis(sal.nazwa)}
                onClick={() => zdarzenie("mapa", { salon: sal.id, sekcja: "salony" })}
              >
                {s.mapa}
              </PrzyciskLink>
            </div>
          </article>
        );
      })}
    </div>
  );
}
