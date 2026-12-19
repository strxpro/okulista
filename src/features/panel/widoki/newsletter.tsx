"use client";

import "./newsletter.css";
import { useEffect, useRef, useState } from "react";
import { ZmienTekst } from "@/components/ui/zmien-tekst";
import { csv } from "@/features/newsletter/csv";
import type { AbonentPanelu, PrzypomnieniePanelu } from "@/features/newsletter/serwer";
import { NAZWY_TEMATOW, TEMATY, type Temat } from "@/features/newsletter/tematy";
import { Ik } from "../ikony";
import { useP } from "../sterownik";
import { odm, wPolsce } from "../wspolne";

/*
 * NEWSLETTER (tylko do odczytu): kto i na jakie tematy się zapisał, przypomnienia o soczewkach z datą i stanem, plik CSV.
 * Wiersze to div, nie li ani p: asystent AI czyta z ekranu listy i akapity, a adresów e-mail ma nie widzieć.
 */
const STANY: Record<PrzypomnieniePanelu["stan"], [tekst: string, klasa: string, opis: string]> = {
  czeka: ["Czeka", "", "Wyjdzie w dniu wysłania."],
  wysylane: ["Przerwane", "nie", "Wysyłka zaczęła się i nie dobiegła końca. Nie ponawiamy jej, żeby nikt nie dostał listu dwa razy."],
  wyslane: ["Wysłane", "ok", "Dostawca poczty przyjął list."],
  blad: ["Błąd", "nie", "Nie wiadomo, czy list doszedł. Nie ponawiamy go."],
  wypisane: ["Wypisane", "", "Klient zrezygnował."],
};
const JEZYKI = { pl: "polski", en: "angielski", it: "włoski" } as const;
const dzien = (d: string) => d.slice(0, 10).split("-").reverse().join(".");
const dzienZnacznika = (iso: string) => dzien(wPolsce(Date.parse(iso)).data);

function pobierz(lista: AbonentPanelu[]) {
  const tresc = csv([
    ["E-mail", "Tematy", "Język", "Zgoda z dnia", "Pierwszy zapis"],
    ...lista.map((a) => [a.email, a.tematy.map((t) => NAZWY_TEMATOW[t]).join(", "), JEZYKI[a.jezyk], dzienZnacznika(a.zgoda), dzienZnacznika(a.utworzono)]),
  ]);
  const url = URL.createObjectURL(new Blob([tresc], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `newsletter-${wPolsce(Date.now()).data}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function Newsletter() {
  const n = useP((x) => x.stan.newsletter);
  const [temat, setTemat] = useState<Temat | null>(null);
  if (!n) return <div className="pn-pusto duzy">Nie masz dostępu do tej części panelu.</div>;
  const lista = temat ? n.abonenci.filter((a) => a.tematy.includes(temat)) : n.abonenci;
  const czeka = n.przypomnienia.filter((p) => p.stan === "czeka").length;
  return (
    <>
      <div className="pn-pasek pn-lepki">
        <div className="pn-chipy pn-przewin" role="group" aria-label="Filtr tematów">
          {([null, ...TEMATY] as const).map((t) => (
            <button key={t ?? "w"} type="button" className="pn-chip" aria-pressed={temat === t} onClick={() => setTemat(t)}>
              {t ? NAZWY_TEMATOW[t] : "Wszyscy"}
              <em>
                <ZmienTekst tekst={String(t ? n.abonenci.filter((a) => a.tematy.includes(t)).length : n.abonenci.length)} />
              </em>
            </button>
          ))}
        </div>
        <div className="pn-akcje">
          <button type="button" className="pn-btn" data-asystent="newsletter-csv" disabled={!lista.length} onClick={() => pobierz(lista)}>
            <Ik n="plik" />
            <span>Pobierz CSV</span>
          </button>
        </div>
      </div>
      <p className="pn-nota">
        <Ik n={n.poczta ? "ok" : "uwaga"} />
        <span>
          {n.poczta
            ? "Poczta jest ustawiona. Przypomnienia o soczewkach wychodzą raz dziennie, same."
            : "Poczta nie jest jeszcze podłączona. Wybory klientów i przypomnienia się zapisują, ale listy nie wychodzą."}
        </span>
      </p>

      <section className="pn-nl-cz" aria-labelledby="pn-nl-a">
        <h4 id="pn-nl-a">Zapisani</h4>
        {lista.length ? (
          <div role="list" className="pn-nl-l">
            {lista.map((a) => (
              <div role="listitem" key={a.id} className="pn-nl-w" data-k={`nl-${a.id}`}>
                <span className="pn-nl-g">
                  <b>{a.email}</b>
                  <small>
                    Zgoda {dzienZnacznika(a.zgoda)}, język {JEZYKI[a.jezyk]}
                  </small>
                </span>
                <span className="pn-nl-t">
                  {a.tematy.map((t) => (
                    <i key={t}>{NAZWY_TEMATOW[t]}</i>
                  ))}
                </span>
                {a.wypis && <KopiujWypis link={a.wypis} />}
              </div>
            ))}
          </div>
        ) : (
          <div className="pn-pusto duzy">
            <Ik n="list" />
            <div>
              <b>{temat ? "Nikt nie wybrał tego tematu." : "Jeszcze nikt się nie zapisał."}</b>
              <br />
              Adresy przychodzą z sekcji „Bądź na bieżąco” na dole strony.
            </div>
          </div>
        )}
      </section>

      <section className="pn-nl-cz" aria-labelledby="pn-nl-p">
        <h4 id="pn-nl-p">
          Przypomnienia o soczewkach
          {czeka > 0 && (
            <small>
              {czeka} {odm(czeka, "czeka", "czekają", "czeka")}
            </small>
          )}
        </h4>
        {n.przypomnienia.length ? (
          <div role="list" className="pn-nl-l">
            {n.przypomnienia.map((p) => (
              <div role="listitem" key={p.id} className="pn-nl-w przyp" data-k={`np-${p.id}`}>
                <span className="pn-nl-g">
                  <b>{p.email}</b>
                  <small>{p.produkt}</small>
                </span>
                <span className="pn-nl-d">
                  <small>Wysłanie</small>
                  {dzien(p.wyslijDnia)}
                </span>
                <span className="pn-nl-d">
                  <small>Koniec zapasu</small>
                  {dzien(p.koniec)}
                </span>
                <span className={`pn-stan-z ${STANY[p.stan][1]}`} title={STANY[p.stan][2]}>
                  {STANY[p.stan][0]}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="pn-pusto drobny">Nikt jeszcze nie poprosił o przypomnienie przy zamówieniu soczewek.</div>
        )}
      </section>
    </>
  );
}

/** Gdy klient prosi o usunięcie w salonie: pracownik otwiera ten link i potwierdza na stronie. */
function KopiujWypis({ link }: { link: string }) {
  const [ok, setOk] = useState(false);
  const t = useRef(0);
  useEffect(() => () => clearTimeout(t.current), []);
  return (
    <button
      type="button"
      className="pn-btn pn-nl-k"
      title="Otwórz ten link, gdy klient prosi o usunięcie adresu"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(location.origin + link);
        } catch {
          return;
        }
        setOk(true);
        clearTimeout(t.current);
        t.current = window.setTimeout(() => setOk(false), 2200);
      }}
    >
      <Ik n={ok ? "ok" : "link"} />
      <span aria-live="polite">{ok ? "Skopiowano" : "Link wypisania"}</span>
    </button>
  );
}