"use client";

import { useRef, useState, type JSX } from "react";
import type { ZamowienieHurt, Zapytanie } from "@/server/typy";
import { ZmienTekst } from "@/components/ui/zmien-tekst";
import { Ik, type NazwaIkony } from "../ikony";
import { ArkRama, Krok, PrzyciskPewny, Seg, Szczegoly } from "../kontrolki";
import { hurtZmien, rezStatus, zapStatus, zatwierdzHurt, zatwierdzWszystkie } from "../akcje";
import { czekajace, opisHurt, opisRez } from "../liczby";
import { useP, useSterownik } from "../sterownik";
import type { RezerwacjaPanelu, StanPanelu, ZapytaniePanelu } from "../typy";
import { NAZWA_SALONU, dzienTxt, temu, wielka, zl } from "../wspolne";
import { useCzas } from "../zegar";
import { ZRODLO } from "./wizyty";

/*
 * ZAMÓWIENIA: rezerwacje produktów ze strony (klienci), zamówienia u dostawców (automat i ręczne) i pytania o oprawki.
 * "Czekają" zbiera wszystko, co wymaga ruchu; "Zatwierdź wszystkie" wysyła naraz zamówienia czekające na zgodę.
 */
const POWOD: Record<ZamowienieHurt["powod"], [NazwaIkony, string, string]> = {
  automat: ["auto", "zr-auto", "Automat"],
  reczne: ["reka", "zr-reka", "Ręcznie"],
  klient: ["strona", "zr-strona", "Dla klienta"],
};
const ST_HURT: Record<ZamowienieHurt["status"], string> = { czeka: "Czeka na zgodę", zatwierdzone: "Wysłane do dostawcy", wyslane: "W drodze", dostarczone: "Na półce", odrzucone: "Odrzucone" };
const ST_REZ: Record<RezerwacjaPanelu["status"], string> = { nowe: "Nowe", potwierdzone: "Potwierdzone", gotowe: "Gotowe do odbioru", odebrane: "Odebrane", anulowane: "Anulowane" };
const ST_ZAP: Record<Zapytanie["status"], string> = { nowe: "Nowe", "w-toku": "W toku", zalatwione: "Załatwione" };

type Wiersz = { t: string; k: string; el: JSX.Element };

export function Zamowienia() {
  const s = useSterownik();
  const stan = useP((x) => x.stan);
  const zf = useP((x) => x.ui.zf);
  const moze = s.moze("zamowienia", "edytuje");
  const cz = czekajace(stan);
  const hurt = stan.hurt ?? [],
    rez = stan.rezerwacje ?? [],
    zap = stan.zapytania ?? [];
  const lista = useRef<HTMLDivElement>(null);

  const wH = (h: ZamowienieHurt): Wiersz => ({ t: h.utworzono, k: `h-${h.id}`, el: <WierszHurt key={`h-${h.id}`} h={h} moze={moze} /> });
  const wR = (r: RezerwacjaPanelu): Wiersz => ({ t: r.utworzono, k: `r-${r.id}`, el: <WierszRez key={`r-${r.id}`} r={r} moze={moze} /> });
  const wZ = (z: ZapytaniePanelu): Wiersz => ({ t: z.utworzono, k: `q-${z.id}`, el: <WierszZap key={`q-${z.id}`} z={z} moze={moze} stan={stan} /> });
  const aktywnaRez = (r: RezerwacjaPanelu) => (r.status === "odebrane" || r.status === "anulowane" ? 1 : 0);
  const L: Wiersz[] =
    zf === "czekaja"
      ? [...cz.hurt.map(wH), ...cz.rezerwacje.map(wR), ...cz.zapytania.map(wZ)].sort((a, b) => b.t.localeCompare(a.t))
      : zf === "klienci"
        ? [...rez].sort((a, b) => aktywnaRez(a) - aktywnaRez(b) || b.utworzono.localeCompare(a.utworzono)).map(wR)
        : zf === "dostawcy"
          ? [...hurt].sort((a, b) => b.utworzono.localeCompare(a.utworzono)).map(wH)
          : [...zap].sort((a, b) => (a.status === "zalatwione" ? 1 : 0) - (b.status === "zalatwione" ? 1 : 0) || b.utworzono.localeCompare(a.utworzono)).map(wZ);

  const n = (v: number) => (
    <em>
      <ZmienTekst tekst={String(v)} />
    </em>
  );
  return (
    <>
      <div className="pn-pasek pn-lepki">
        <Seg
          opcje={[
            ["czekaja", <>Czekają {n(cz.razem)}</>],
            ["klienci", <>Klienci {n(rez.length)}</>],
            ["dostawcy", <>Dostawcy {n(hurt.length)}</>],
            ["zapytania", <>Pytania {n(zap.length)}</>],
          ]}
          v={zf}
          onChange={(v) => s.ustawUi({ zf: v })}
          label="Pokaż zamówienia"
          className="pn-przewin"
        />
        {moze && cz.hurt.length > 1 && (zf === "czekaja" || zf === "dostawcy") && (
          <button
            type="button"
            className="pn-btn ciemny"
            data-asystent="zatwierdz-wszystkie"
            onClick={() => {
              const w = Array.from(lista.current?.querySelectorAll<HTMLElement>(".pn-zam.czeka[data-hurt]") ?? []);
              void zatwierdzWszystkie(s, zf === "czekaja" ? w : []);
            }}
          >
            <Ik n="ok" />
            <span>Zatwierdź wszystkie</span>
          </button>
        )}
      </div>
      <div className="pn-lista" ref={lista}>
        {L.length ? (
          L.map((x) => x.el)
        ) : (
          <div className="pn-pusto duzy">
            <Ik n="ok" />
            <p>
              <b>{zf === "czekaja" ? "Wszystko załatwione." : "Na razie pusto."}</b>
              <br />
              Nowe rezerwacje ze strony, pytania i zamówienia automatu pojawią się tutaj.
            </p>
          </div>
        )}
      </div>
    </>
  );
}

function WierszHurt({ h, moze }: { h: ZamowienieHurt; moze: boolean }) {
  const s = useSterownik();
  const { teraz } = useCzas();
  const [ik, kl, tx] = POWOD[h.powod];
  const czeka = h.status === "czeka";
  const ref = useRef<HTMLElement>(null);
  const zf = useP((x) => x.ui.zf);
  return (
    <article ref={ref} className={`pn-poz pn-zam ${czeka ? "czeka" : "gotowe"}`} data-k={`h-${h.id}`} data-id={h.id} data-hurt="">
      <span className={`pn-zr ${kl}`} aria-hidden="true">
        <Ik n={ik} />
      </span>
      <div className="pn-poz-t">
        <b>
          <ZmienTekst tekst={opisHurt(h)} />
        </b>
        <small>
          {tx} · {h.dostawca} · {NAZWA_SALONU[h.salon]} · {temu(h.utworzono, teraz)}
        </small>
      </div>
      {czeka && moze && h.pozycje.length === 1 ? (
        <Krok v={h.pozycje[0].ilosc} min={1} max={50} drobny label="Ile sztuk" onChange={(v) => hurtZmien(s, h, { ilosc: v }, `${h.pozycje[0].nazwa}: ${v} szt.`)} />
      ) : (
        <span />
      )}
      <div className="pn-poz-a">
        {czeka ? (
          moze ? (
            <>
              <button type="button" className="pn-btn drobny cichy" onClick={() => void hurtZmien(s, h, { status: "odrzucone" })}>
                Odrzuć
              </button>
              <button
                type="button"
                className="pn-btn drobny ciemny"
                data-zatwierdz=""
                data-asystent={`zatwierdz-${h.id}`}
                onClick={() => void zatwierdzHurt(s, h, ref.current, zf === "czekaja")}
              >
                Zatwierdź
              </button>
            </>
          ) : (
            <span className="pn-stan-z">{ST_HURT[h.status]}</span>
          )
        ) : (
          <>
            <span className={`pn-stan-z${h.status === "dostarczone" ? " ok" : h.status === "odrzucone" ? " nie" : ""}`}>
              <ZmienTekst tekst={ST_HURT[h.status]} />
            </span>
            {moze && (h.status === "zatwierdzone" || h.status === "wyslane") && (
              <button type="button" className="pn-btn drobny" onClick={() => void hurtZmien(s, h, { status: "dostarczone" })}>
                Przyjmij na stan
              </button>
            )}
          </>
        )}
      </div>
    </article>
  );
}

const NASTEPNY: Partial<Record<RezerwacjaPanelu["status"], [RezerwacjaPanelu["status"], string]>> = {
  nowe: ["potwierdzone", "Potwierdź"],
  potwierdzone: ["gotowe", "Gotowe do odbioru"],
  gotowe: ["odebrane", "Odebrane"],
};

function WierszRez({ r, moze }: { r: RezerwacjaPanelu; moze: boolean }) {
  const s = useSterownik();
  const { teraz } = useCzas();
  const nast = NASTEPNY[r.status];
  const koniec = r.status === "odebrane" || r.status === "anulowane";
  const suma = r.pozycje.reduce((a, p) => a + p.cena * p.ilosc, 0);
  return (
    <article className={`pn-poz pn-zam ${r.status === "nowe" ? "czeka" : "gotowe"}`} data-k={`r-${r.id}`} data-id={r.id}>
      <span className="pn-zr zr-strona" aria-hidden="true">
        <Ik n="strona" />
      </span>
      <button type="button" className="pn-poz-t" onClick={() => s.otworz({ typ: "rezerwacja", id: r.id })} aria-label={`Rezerwacja ${r.numer}: szczegóły`}>
        <b>{opisRez(r)}</b>
        <small>
          {r.imie} · {r.numer} · {NAZWA_SALONU[r.salon]} · {zl(suma)} · {temu(r.utworzono, teraz)}
        </small>
      </button>
      <span />
      <div className="pn-poz-a">
        {(!nast || !moze || r.status !== "nowe") && (
          <span className={`pn-stan-z${r.status === "gotowe" || r.status === "odebrane" ? " ok" : r.status === "anulowane" ? " nie" : ""}`}>
            <ZmienTekst tekst={ST_REZ[r.status]} />
          </span>
        )}
        {moze && nast && !koniec && (
          <button
            type="button"
            className={r.status === "nowe" ? "pn-btn drobny ciemny" : "pn-btn drobny"}
            data-asystent={r.status === "nowe" ? `zatwierdz-${r.id}` : undefined}
            onClick={() => void rezStatus(s, r, nast[0])}
          >
            {nast[1]}
          </button>
        )}
      </div>
    </article>
  );
}

function WierszZap({ z, moze, stan }: { z: ZapytaniePanelu; moze: boolean; stan: StanPanelu }) {
  const s = useSterownik();
  const { teraz } = useCzas();
  const nazwy = z.oprawki.map((o) => stan.katalog.find((k) => k.id === o.id)?.nazwa ?? o.id);
  return (
    <article className={`pn-poz pn-zam ${z.status === "nowe" ? "czeka" : "gotowe"}`} data-k={`q-${z.id}`} data-id={z.id}>
      <span className="pn-zr zr-reka" aria-hidden="true">
        <Ik n="tel" />
      </span>
      <button type="button" className="pn-poz-t" onClick={() => s.otworz({ typ: "zapytanie", id: z.id })} aria-label={`Pytanie od ${z.imie}: szczegóły`}>
        <b>{z.rodzaj === "soczewki" ? "Pytanie o soczewki na zamówienie" : nazwy.length ? `Pytanie o ${nazwy.join(", ")}` : "Pytanie ze strony"}</b>
        <small>
          {z.imie} · {z.salon ? NAZWA_SALONU[z.salon] : "dowolny salon"} · {temu(z.utworzono, teraz)}
        </small>
      </button>
      <span />
      <div className="pn-poz-a">
        <span className={`pn-stan-z${z.status === "zalatwione" ? " ok" : ""}`}>
          <ZmienTekst tekst={ST_ZAP[z.status]} />
        </span>
        {moze && z.status !== "zalatwione" && (
          <button type="button" className="pn-btn drobny" onClick={() => void zapStatus(s, z, z.status === "nowe" ? "w-toku" : "zalatwione")}>
            {z.status === "nowe" ? "Biorę" : "Załatwione"}
          </button>
        )}
      </div>
    </article>
  );
}

/* ---------- szuflady ---------- */
/** cylinder i oś albo dodatek do bliży, pod mocą oka */
function DalszeMoce({ o }: { o?: { cylinder?: string; os?: number; dodatek?: string } }) {
  if (!o || (!o.cylinder && !o.dodatek)) return null;
  return <small>{o.cylinder ? `cyl. ${o.cylinder}, oś ${o.os ?? "?"}°` : `ADD ${o.dodatek}`}</small>;
}

export function ArkRezerwacja({ id }: { id: string }) {
  const s = useSterownik();
  const r = useP((x) => x.stan.rezerwacje?.find((y) => y.id === id) ?? null);
  const { dzis } = useCzas();
  const moze = s.moze("zamowienia", "edytuje");
  const [uwagi, setUwagi] = useState(r?.uwagi ?? "");
  if (!r)
    return (
      <ArkRama tytul="Rezerwacja">
        <p className="pn-pusto">Tej rezerwacji już nie ma.</p>
      </ArkRama>
    );
  const suma = r.pozycje.reduce((a, p) => a + p.cena * p.ilosc, 0);
  const nast = NASTEPNY[r.status];
  return (
    <ArkRama tytul={`Rezerwacja ${r.numer}`}>
      <Szczegoly
        wiersze={[
          ["Klient", r.imie],
          ["Telefon", <a key="t" href={`tel:+48${r.telefon.replace(/\D/g, "").slice(-9)}`}>{r.telefon}</a>],
          !!r.email && ["E-mail", <a key="e" href={`mailto:${r.email}`}>{r.email}</a>],
          ["Salon", NAZWA_SALONU[r.salon]],
          ["Status", ST_REZ[r.status]],
          ["Trzymamy do", wielka(dzienTxt(r.wazneDo, dzis))],
          ["Skąd", ZRODLO[r.zrodlo]],
          ["Zgoda na kontakt", r.zgodaKontakt ? "Tak" : "Nie"],
        ]}
      />
      <div className="pn-historia">
        <h5>Pozycje</h5>
        <ol>
          {r.pozycje.map((p, i) => (
            <li key={i}>
              <time>{p.ilosc} szt.</time>
              <span>
                {p.nazwa}
                {p.kolor ? `, ${p.kolor}` : ""}, {zl(p.cena * p.ilosc)}
              </span>
            </li>
          ))}
          <li>
            <time>Razem</time>
            <span>
              <b>{zl(suma)}</b>
            </span>
          </li>
        </ol>
      </div>
      {r.soczewki && (
        <Szczegoly
          wiersze={[
            ["Zapas", `${r.soczewki.miesiace} mies. (${r.soczewki.dni} dni noszenia)`],
            ["Wystarczy do", r.soczewki.koniec.split("-").reverse().join(".")],
            ["Parametry", `BC ${r.soczewki.bc.toFixed(1)}, DIA ${r.soczewki.srednica.toFixed(1)}`],
          ]}
        />
      )}
      {r.moce ? (
        <div className="pn-wzrok-b">
          <h5 className="pn-sekcja-t">Moce soczewek (za zgodą klienta)</h5>
          <div className="pn-wzrok">
            <div>
              <small>Prawe oko</small>
              {r.moce.prawe ?? "brak"}
              <DalszeMoce o={r.moce.szczegoly?.prawe} />
            </div>
            <div>
              <small>Lewe oko</small>
              {r.moce.lewe ?? "brak"}
              <DalszeMoce o={r.moce.szczegoly?.lewe} />
            </div>
          </div>
        </div>
      ) : r.moceUkryte ? (
        <p className="pn-nota">
          <Ik n="klodka" />
          <span>Moce soczewek widzą osoby z uprawnieniem do danych o wzroku.</span>
        </p>
      ) : null}
      <form
        className="pn-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!moze) return;
          await s.wyslij(`/api/panel/zamowienia/${r.id}`, { metoda: "PATCH", dane: { uwagi: uwagi.trim() }, kolekcja: "zamowienia", tost: "Uwagi zapisane" });
        }}
      >
        <label className="pn-pole">
          <span>Uwagi salonu</span>
          <textarea rows={2} maxLength={500} value={uwagi} readOnly={!moze} onChange={(e) => setUwagi(e.target.value)} />
        </label>
        {moze && (
          <div className="pn-form-a">
            {r.status !== "anulowane" && r.status !== "odebrane" && (
              <PrzyciskPewny tekst="Anuluj rezerwację" pytanie="Na pewno anulować?" onClick={() => void rezStatus(s, r, "anulowane")} />
            )}
            {uwagi.trim() !== r.uwagi && (
              <button type="submit" className="pn-btn">
                Zapisz uwagi
              </button>
            )}
            {nast && r.status !== "anulowane" && (
              <button type="button" className="pn-btn ciemny" onClick={() => void rezStatus(s, r, nast[0])}>
                {nast[1]}
              </button>
            )}
          </div>
        )}
      </form>
    </ArkRama>
  );
}

export function ArkZapytanie({ id }: { id: string }) {
  const s = useSterownik();
  const z = useP((x) => x.stan.zapytania?.find((y) => y.id === id) ?? null);
  const katalog = useP((x) => x.stan.katalog);
  const moze = s.moze("zamowienia", "edytuje");
  const [odp, setOdp] = useState(z?.odpowiedz ?? "");
  if (!z)
    return (
      <ArkRama tytul="Pytanie">
        <p className="pn-pusto">Tego pytania już nie ma.</p>
      </ArkRama>
    );
  const nazwy = z.oprawki.map((o) => `${katalog.find((k) => k.id === o.id)?.nazwa ?? o.id}${o.kolor ? `, ${o.kolor}` : ""}`);
  return (
    <ArkRama tytul={`Pytanie: ${z.imie}`}>
      <Szczegoly
        wiersze={[
          z.rodzaj === "soczewki" ? ["Temat", "Soczewki na zamówienie"] : ["Oprawki", nazwy.length ? nazwy.join("; ") : "bez wskazania"],
          ["Salon", z.salon ? NAZWA_SALONU[z.salon] : "dowolny"],
          !!z.telefon && ["Telefon", <a key="t" href={`tel:+48${z.telefon.replace(/\D/g, "").slice(-9)}`}>{z.telefon}</a>],
          !!z.email && ["E-mail", <a key="e" href={`mailto:${z.email}`}>{z.email}</a>],
          ["Status", ST_ZAP[z.status]],
        ]}
      />
      {z.wiadomosc && <blockquote className="pn-cytat">{z.rodzaj === "soczewki" ? z.wiadomosc.replace(/^Soczewki na zamówienie: /, "") : z.wiadomosc}</blockquote>}
      {z.moce ? (
        <div className="pn-wzrok-b">
          <h5 className="pn-sekcja-t">Moce soczewek (za zgodą klienta)</h5>
          <div className="pn-wzrok">
            <div>
              <small>Prawe oko</small>
              {z.moce.prawe}
            </div>
            <div>
              <small>Lewe oko</small>
              {z.moce.lewe}
            </div>
          </div>
        </div>
      ) : z.moceUkryte ? (
        <p className="pn-nota">
          <Ik n="klodka" />
          <span>Moce soczewek widzą osoby z uprawnieniem do danych o wzroku.</span>
        </p>
      ) : null}
      <form
        className="pn-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!moze) return;
          const r = await zapStatus(s, z, "zalatwione", odp.trim() || undefined);
          if (r) s.zamknij();
        }}
      >
        <label className="pn-pole">
          <span>Co odpowiedzieliśmy (notatka dla zespołu)</span>
          <textarea rows={3} maxLength={1000} value={odp} readOnly={!moze} onChange={(e) => setOdp(e.target.value)} />
        </label>
        {moze && (
          <div className="pn-form-a">
            {z.status === "nowe" && (
              <button type="button" className="pn-btn" onClick={() => void zapStatus(s, z, "w-toku", odp.trim() || undefined)}>
                Biorę to
              </button>
            )}
            <button type="submit" className="pn-btn ciemny">
              {z.status === "zalatwione" ? "Zapisz" : "Załatwione"}
            </button>
          </div>
        )}
      </form>
    </ArkRama>
  );
}
