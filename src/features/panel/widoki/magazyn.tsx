"use client";

import { zdjecieKafla } from "@/lib/galeria";
import type { SalonId } from "@/lib/typy-wspolne";
import { ZmienTekst } from "@/components/ui/zmien-tekst";
import { Ik } from "../ikony";
import { Krok, Seg, Sw, Ust } from "../kontrolki";
import { automat, domow, sprzedaj } from "../akcje";
import { stanW } from "../liczby";
import { useP, useSterownik } from "../sterownik";
import type { OprawkaPanelu, PozycjaPanelu } from "../typy";
import { NAZWA_SALONU, fmt, odm, zl } from "../wspolne";

/* MAGAZYN: stan w salonie, sprzedaż jednej sztuki, domawianie, reguły automatu (próg i ilość) */
type Stan = "brak" | "malo" | "ok";
const stanOf = (n: number, prog: number): Stan => (!n ? "brak" : n <= prog ? "malo" : "ok");
const RODZAJ: Record<PozycjaPanelu["rodzaj"], string> = { soczewki: "Soczewki", plyn: "Płyn", akcesoria: "Akcesoria" };

export function Magazyn() {
  const s = useSterownik();
  const stan = useP((x) => x.stan);
  const mf = useP((x) => x.ui.mf);
  const msal = useP((x) => x.ui.msal);
  const moze = s.moze("magazyn", "edytuje");
  const salony = stan.ja.salony;
  const sal: SalonId = salony.includes(msal) ? msal : salony[0];
  const a = stan.automat ?? { wlaczony: false, prog: 2, ilosc: 3, zatwierdzanie: true };
  const opr = (stan.oprawki ?? []).filter((o) => o.aktywna);
  const poz = stan.pozycje ?? [];
  const n = (st: Partial<Record<SalonId, number>>) => stanW(st, sal);
  const filtr = (st: Partial<Record<SalonId, number>>) => (mf === "malo" ? n(st) > 0 && n(st) <= a.prog : mf === "brak" ? !n(st) : true);
  const wszystkie = [...opr.map((o) => o.stan), ...poz.map((p) => p.stan)];
  const malo = wszystkie.filter((st) => n(st) > 0 && n(st) <= a.prog).length,
    brak = wszystkie.filter((st) => !n(st)).length;
  const szt = opr.reduce((x, o) => x + n(o.stan), 0) + poz.reduce((x, p) => x + n(p.stan), 0),
    war = opr.reduce((x, o) => x + n(o.stan) * o.cena, 0) + poz.reduce((x, p) => x + n(p.stan) * p.cena, 0);
  const LO = opr.filter((o) => filtr(o.stan)),
    LP = poz.filter((p) => filtr(p.stan));

  return (
    <>
      <div className="pn-pasek pn-lepki">
        {salony.length > 1 && <Seg opcje={salony.map((x) => [x, NAZWA_SALONU[x]] as const)} v={sal} onChange={(v) => s.ustawUi({ msal: v })} label="Salon" />}
        <Seg
          opcje={[
            ["wszystkie", <>Wszystkie <em>{wszystkie.length}</em></>],
            ["malo", <>Kończą się <em><ZmienTekst tekst={String(malo)} /></em></>],
            ["brak", <>Brak <em><ZmienTekst tekst={String(brak)} /></em></>],
          ]}
          v={mf}
          onChange={(v) => s.ustawUi({ mf: v })}
          label="Pokaż pozycje"
        />
        <span className="pn-suma">
          <ZmienTekst tekst={`${fmt(szt)} ${odm(szt, "sztuka", "sztuki", "sztuk")} na półkach, ${zl(war)}`} />
        </span>
      </div>
      {stan.automat && (
        <section className="pn-karta pn-reguly" data-k="reguly">
          <Ust
            u="auto"
            b="Pilnuj stanu za mnie"
            s={
              <>
                Gdy zostanie <ZmienTekst tekst={String(a.prog)} /> lub mniej, panel sam układa zamówienie u dostawcy.
              </>
            }
          >
            <Sw on={a.wlaczony} onChange={(v) => automat(s, { wlaczony: v })} label="Automatyczne zamówienia" disabled={!moze} asystent="ustawienie-auto" />
          </Ust>
          <Ust u="zgoda" b="Czekaj na moją zgodę" s="Zamówienie od automatu trafia do zakładki Zamówienia i czeka na zatwierdzenie.">
            <Sw on={a.zatwierdzanie} onChange={(v) => automat(s, { zatwierdzanie: v })} label="Zamówienia automatu czekają na zgodę" disabled={!moze || !a.wlaczony} asystent="ustawienie-zatwierdzanie" />
          </Ust>
          <Ust u="min" b="Kiedy domawiać" s="Przy tylu sztukach pozycja trafia na listę „kończy się”.">
            <Krok v={a.prog} min={0} max={10} onChange={(v) => automat(s, { prog: v })} label="Próg magazynu" asystent="ustawienie-minimum" />
          </Ust>
          <Ust u="ile" b="Ile domawiać" s="Tyle sztuk idzie do dostawcy za jednym razem.">
            <Krok v={a.ilosc} min={1} max={20} onChange={(v) => automat(s, { ilosc: v })} label="Ile domawiać" asystent="ustawienie-ile_domawiac" />
          </Ust>
        </section>
      )}
      <h5 className="pn-sekcja-t">Oprawki</h5>
      <div className="pn-lista">
        {LO.length ? (
          LO.map((o) => <WierszOpr key={o.id} o={o} sal={sal} prog={a.prog} ile={a.ilosc} moze={moze} inne={salony.filter((x) => x !== sal)} />)
        ) : (
          <Pusto mf={mf} />
        )}
      </div>
      {poz.length > 0 && (
        <>
          <h5 className="pn-sekcja-t">Soczewki, płyny i akcesoria</h5>
          <div className="pn-lista">
            {LP.length ? LP.map((p) => <WierszPoz key={p.id} p={p} sal={sal} prog={a.prog} ile={a.ilosc} moze={moze} inne={salony.filter((x) => x !== sal)} />) : <Pusto mf={mf} />}
          </div>
        </>
      )}
    </>
  );
}

function Pusto({ mf }: { mf: string }) {
  return (
    <div className="pn-pusto duzy">
      <Ik n="ok" />
      <p>
        <b>{mf === "brak" ? "Wszystko jest na półce." : mf === "malo" ? "Nic się nie kończy." : "Pusto."}</b>
      </p>
    </div>
  );
}

function StanBox({ n, st, inne, stany }: { n: number; st: Stan; inne: SalonId[]; stany: Partial<Record<SalonId, number>> }) {
  return (
    <div className="pn-stan">
      <span className="pn-paski" aria-hidden="true">
        {Array.from({ length: 8 }, (_, i) => (
          <i key={i} className={i < n ? "p" : undefined} />
        ))}
      </span>
      <span className="pn-ile">
        <ZmienTekst tekst={n ? `${n} ${odm(n, "sztuka", "sztuki", "sztuk")}` : "Brak na półce"} stan={st === "brak" ? "nie" : undefined} />
      </span>
      {inne.length > 0 && <small>{inne.map((x) => `${NAZWA_SALONU[x]}: ${stanW(stany, x)}`).join(" · ")}</small>}
    </div>
  );
}

function WierszOpr({ o, sal, prog, ile, moze, inne }: { o: OprawkaPanelu; sal: SalonId; prog: number; ile: number; moze: boolean; inne: SalonId[] }) {
  const s = useSterownik();
  const n = stanW(o.stan, sal),
    st = stanOf(n, prog);
  return (
    <article className={`pn-poz pn-opr ${st}`} data-k={`o-${o.id}`} data-id={o.id}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={zdjecieKafla(o)} alt="" loading="lazy" width={80} height={54} />
      <div className="pn-poz-t">
        <b>{o.nazwa}</b>
        <small>
          {o.materialOpis} · {zl(o.cena)}
          {o.nowosc ? " · nowość" : ""}
        </small>
      </div>
      <StanBox n={n} st={st} inne={inne} stany={o.stan} />
      {moze ? (
        <div className="pn-poz-a">
          <button type="button" className="pn-btn drobny" disabled={!n} aria-label={`Sprzedaj 1 sztukę, ${o.nazwa}`} onClick={() => void sprzedaj(s, "oprawka", o.id, sal)}>
            Sprzedaj 1
          </button>
          <button type="button" className="pn-btn drobny ciemny" data-asystent={`domow-${o.id}`} aria-label={`Domów ${ile} ${odm(ile, "sztukę", "sztuki", "sztuk")}, ${o.nazwa}`} onClick={() => void domow(s, "oprawka", o.id, sal, ile)}>
            Domów {ile}
          </button>
        </div>
      ) : (
        <span />
      )}
    </article>
  );
}

function WierszPoz({ p, sal, prog, ile, moze, inne }: { p: PozycjaPanelu; sal: SalonId; prog: number; ile: number; moze: boolean; inne: SalonId[] }) {
  const s = useSterownik();
  const n = stanW(p.stan, sal),
    st = stanOf(n, prog);
  return (
    <article className={`pn-poz pn-opr ${st}`} data-k={`p-${p.id}`} data-id={p.id}>
      <span className="pn-poz-ik" aria-hidden="true">
        <Ik n={p.rodzaj === "soczewki" ? "soczewki" : p.rodzaj === "plyn" ? "magazyn" : "plik"} />
      </span>
      <div className="pn-poz-t">
        <b>{p.nazwa}</b>
        <small>
          {RODZAJ[p.rodzaj]} · {p.producent} · {p.opakowanie} · {zl(p.cena)}
        </small>
      </div>
      <StanBox n={n} st={st} inne={inne} stany={p.stan} />
      {moze ? (
        <div className="pn-poz-a">
          <button type="button" className="pn-btn drobny" disabled={!n} aria-label={`Sprzedaj 1, ${p.nazwa}`} onClick={() => void sprzedaj(s, "pozycja", p.id, sal)}>
            Sprzedaj 1
          </button>
          <button type="button" className="pn-btn drobny ciemny" data-asystent={`domow-${p.id}`} aria-label={`Domów ${ile}, ${p.nazwa}`} onClick={() => void domow(s, "pozycja", p.id, sal, ile)}>
            Domów {ile}
          </button>
        </div>
      ) : (
        <span />
      )}
    </article>
  );
}

