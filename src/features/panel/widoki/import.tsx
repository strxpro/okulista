"use client";

import { useState, type ReactNode } from "react";
import { api, BladZapytania } from "@/lib/api";
import { szyna } from "@/lib/szyna";
import type { SalonId } from "@/lib/typy-wspolne";
import { Ik } from "../ikony";
import { ArkRama, Seg, Sw, Ust } from "../kontrolki";
import { POLA, PRZYKLAD, rozpoznaj, wczytajBajty, wierszeDoWyslania, type Pole, type Wczytane, type WynikImportu } from "../import";
import { useP, useSterownik } from "../sterownik";
import type { OdpowiedzZmiany } from "../typy";
import { NAZWA_SALONU, odm } from "../wspolne";

/*
 * Import klientów w czterech krokach: plik (CSV, vCard albo wklejona tabela), kolumny (podgląd i mapowanie),
 * próba na sucho na serwerze (nowi, połączenia z kartami, powtórki, błędy), zapis z możliwością cofnięcia całości.
 * Plik czyta przeglądarka; na serwer salonu idą tylko zmapowane kolumny.
 */
const KROKI = ["Plik", "Kolumny", "Próba", "Gotowe"];
type Bledne = "bez" | "pomin";

export function ArkImport() {
  const s = useSterownik();
  const salony = useP((x) => x.stan.ja.salony);
  const [krok, setKrok] = useState(1);
  const [nazwa, setNazwa] = useState("");
  const [w, setW] = useState<Wczytane | null>(null);
  const [blad, setBlad] = useState("");
  const [wklej, setWklej] = useState("");
  const [bledne, setBledne] = useState<Bledne>("bez");
  const [salon, setSalon] = useState<SalonId>(salony[0]);
  const [wynik, setWynik] = useState<WynikImportu | null>(null);
  const [gotowe, setGotowe] = useState<{ wpis: string | null; nowi: number; laczone: number } | null>(null);
  const [trwa, setTrwa] = useState(false);
  const [nad, setNad] = useState(false);

  const tekst = (t: string, n: string) => {
    const r = rozpoznaj(t);
    if ("blad" in r) {
      setBlad(r.blad);
      return;
    }
    setBlad("");
    setNazwa(n);
    setW(r);
    setKrok(2);
  };
  const wczytajPlik = async (p: File) => {
    const r = wczytajBajty(new Uint8Array(await p.arrayBuffer()), p.name || "plik");
    if ("blad" in r) setBlad(r.blad);
    else tekst(r.tekst, p.name || "plik");
  };
  const proba = async (b: Bledne = bledne) => {
    if (!w) return;
    const wiersze = wierszeDoWyslania(w);
    if (wiersze.length > 400) {
      setBlad("Na raz wczytam do 400 wierszy. Podziel plik na części.");
      return;
    }
    setTrwa(true);
    try {
      const r = await api<{ wynik: WynikImportu }>("/api/panel/klienci/import", { dane: { proba: true, bledne: b, salon, wiersze } });
      setWynik(r.wynik);
      setBlad("");
      setKrok(3);
    } catch (e) {
      setBlad(e instanceof BladZapytania ? e.blad : "Nie udało się sprawdzić pliku.");
    } finally {
      setTrwa(false);
    }
  };
  const zapisz = async () => {
    if (!w) return;
    setTrwa(true);
    try {
      const r = await api<OdpowiedzZmiany & { wynik: WynikImportu }>("/api/panel/klienci/import", { dane: { proba: false, bledne, salon, wiersze: wierszeDoWyslania(w) } });
      s.przyjmij(r.stan, true);
      szyna.emit("dane:zmiana", { kolekcja: "klienci" });
      setGotowe({ wpis: r.wpis?.id ?? null, nowi: r.wynik.nowi.length, laczone: r.wynik.laczone.length });
      setKrok(4);
    } catch (e) {
      setBlad(e instanceof BladZapytania ? e.blad : "Nie udało się zapisać importu.");
    } finally {
      setTrwa(false);
    }
  };

  const kroki = (
    <ol className="pn-kroki" aria-label="Kroki importu">
      {KROKI.map((t, i) => (
        <li key={t} className={i + 1 === krok ? "on" : i + 1 < krok ? "byl" : undefined} aria-current={i + 1 === krok ? "step" : undefined}>
          <i>{i + 1 < krok ? <Ik n="ok" /> : i + 1}</i>
          <span>{t}</span>
        </li>
      ))}
    </ol>
  );

  let h: ReactNode = null;
  if (krok === 1)
    h = (
      <>
        <label
          className={nad ? "pn-zrzut nad" : "pn-zrzut"}
          data-asystent="import-plik"
          onDragEnter={(e) => {
            e.preventDefault();
            setNad(true);
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setNad(true);
          }}
          onDragLeave={() => setNad(false)}
          onDrop={(e) => {
            e.preventDefault();
            setNad(false);
            const p = e.dataTransfer.files[0];
            if (p) void wczytajPlik(p);
          }}
        >
          <input
            type="file"
            accept=".csv,.txt,.tsv,.vcf,.xlsx,.xls"
            className="vh"
            data-fokus
            onChange={(e) => {
              const p = e.target.files?.[0];
              if (p) void wczytajPlik(p);
              e.target.value = "";
            }}
          />
          <Ik n="plik" />
          <b>Wybierz plik albo upuść go tutaj</b>
          <small>CSV z Excela albo ze starego programu, vCard z telefonu</small>
        </label>
        {blad && <p className="pn-blad-f">{blad}</p>}
        <div className="pn-wklej">
          <label className="pn-pole">
            <span>Albo wklej tabelę skopiowaną z Excela</span>
            <textarea rows={4} placeholder="Imię;Nazwisko;Telefon" value={wklej} onChange={(e) => setWklej(e.target.value)} />
          </label>
          <button type="button" className="pn-btn" disabled={!wklej.trim()} onClick={() => tekst(wklej, "Wklejona tabela")}>
            Dalej <Ik n="strz" />
          </button>
        </div>
        <button type="button" className="pn-link" onClick={() => tekst(PRZYKLAD, "eksport-klienci.csv")}>
          Wczytaj przykładowy eksport ze starego programu <Ik n="strz" />
        </button>
        <p className="pn-nota">
          <Ik n="klodka" />
          <span>Plik czyta ta przeglądarka. Na serwer salonu idą tylko kolumny, które wskażesz w następnym kroku.</span>
        </p>
        <p className="pn-nota cicha">
          <Ik n="uwaga" />
          <span>Masz plik .xlsx? W Excelu wybierz Plik, Zapisz jako, „CSV UTF-8”. Programy dla optyków mają zwykle eksport do CSV w menu klientów.</span>
        </p>
      </>
    );
  if (krok === 2 && w) {
    const n = Math.max(...w.wiersze.map((r) => r.length)),
      dane = w.wiersze.slice(w.nag ? 1 : 0);
    h = (
      <>
        <p className="pn-imp-plik">
          <Ik n="plik" />
          <b>{nazwa}</b>
          <span>
            {dane.length} {odm(dane.length, "wiersz", "wiersze", "wierszy")}
          </span>
        </p>
        <Ust u="nag" b="Pierwszy wiersz to nagłówki" s="Wtedy nie trafi do klientów.">
          <Sw on={w.nag} onChange={(v) => setW({ ...w, nag: v })} label="Pierwszy wiersz to nagłówki" />
        </Ust>
        {salony.length > 1 && (
          <Ust u="salon" b="Salon dla nowych kart" s="Gdy w pliku nie ma kolumny z salonem.">
            <Seg opcje={salony.map((x) => [x, NAZWA_SALONU[x]] as const)} v={salon} onChange={(v) => setSalon(v)} label="Salon dla nowych kart" />
          </Ust>
        )}
        <p className="pn-rada">Sprawdź, co jest w której kolumnie. Panel zgadł po nagłówkach.</p>
        <div className="pn-tabela" tabIndex={0} role="region" aria-label="Podgląd pliku">
          <table>
            <thead>
              <tr>
                {Array.from({ length: n }, (_, j) => (
                  <th key={j}>
                    <label className="pn-wybierz">
                      <span className="vh">Kolumna {j + 1}</span>
                      <select
                        value={w.mapa[j] ?? "pomin"}
                        onChange={(e) => {
                          const mapa = [...w.mapa];
                          mapa[j] = e.target.value as Pole;
                          setW({ ...w, mapa });
                        }}
                      >
                        {POLA.map(([v, t]) => (
                          <option key={v} value={v}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </label>
                    {w.nag && <small>{w.wiersze[0][j] ?? ""}</small>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {dane.slice(0, 5).map((r, i) => (
                <tr key={i}>
                  {Array.from({ length: n }, (_, j) => (
                    <td key={j} className={(w.mapa[j] ?? "pomin") === "pomin" ? "pominieta" : undefined}>
                      {r[j] ?? ""}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {blad && <p className="pn-blad-f">{blad}</p>}
        <div className="pn-form-a">
          <button type="button" className="pn-btn cichy" onClick={() => setKrok(1)}>
            Wstecz
          </button>
          <button type="button" className="pn-btn ciemny" disabled={trwa || w.mapa.every((m) => m === "pomin")} onClick={() => void proba()}>
            Sprawdź dane <Ik n="strz" />
          </button>
        </div>
      </>
    );
  }
  if (krok === 3 && wynik) {
    const ile = wynik.nowi.length;
    h = (
      <>
        <p className="pn-proba">
          <Ik n="tarcza" />
          <span>To była próba na sucho. Jeszcze nic nie zapisano.</span>
        </p>
        <div className="pn-podsum">
          <div>
            <b>{ile}</b>
            <span>{odm(ile, "nowy klient", "nowych klientów", "nowych klientów")}</span>
          </div>
          <div>
            <b>{wynik.laczone.length}</b>
            <span>{odm(wynik.laczone.length, "osoba ma już kartę, zostanie uzupełniona", "osoby mają już karty, zostaną uzupełnione", "osób ma już karty, zostaną uzupełnione")}</span>
          </div>
          <div>
            <b>{wynik.powtorki}</b>
            <span>{odm(wynik.powtorki, "wiersz się powtarza, zostanie złączony", "wiersze się powtarzają, zostaną złączone", "wierszy się powtarza, zostaną złączone")}</span>
          </div>
          <div className={wynik.bledy.length ? "uwaga" : undefined}>
            <b>{wynik.bledy.length}</b>
            <span>do poprawy</span>
          </div>
        </div>
        {wynik.bledy.length > 0 && (
          <>
            <details className="pn-szcz" open>
              <summary>Do poprawy</summary>
              <ul>
                {wynik.bledy.map((b) => (
                  <li key={b.wiersz}>
                    <b>
                      Wiersz {b.wiersz}: {[b.imie, b.nazwisko].filter(Boolean).join(" ") || "bez nazwiska"}
                    </b>
                    <span>{b.problemy.join(", ")}</span>
                  </li>
                ))}
              </ul>
            </details>
            <Ust u="bledne" b="Wiersze z błędami" s={bledne === "bez" ? "Zostaną wczytane bez błędnego pola, z notatką do sprawdzenia." : "Zostaną pominięte w całości."}>
              <Seg
                opcje={[
                  ["bez", "Wczytaj bez błędów"],
                  ["pomin", "Pomiń"],
                ]}
                v={bledne}
                onChange={(v) => {
                  setBledne(v);
                  return proba(v);
                }}
                label="Wiersze z błędami"
              />
            </Ust>
          </>
        )}
        {wynik.laczone.length > 0 && (
          <details className="pn-szcz">
            <summary>Połączenia z istniejącymi kartami</summary>
            <ul>
              {wynik.laczone.map((l) => (
                <li key={l.rec.wiersz}>
                  <b>{l.kto}</b>
                  <span>
                    wiersz {l.rec.wiersz}, {l.po}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        )}
        <p className="pn-nota cicha">
          <Ik n="uwaga" />
          <span>Zgód nikt nie zaznacza za klienta. Zgoda na kontakt przychodzi tylko z kolumny ze zgodą, a zgody na dane o wzroku import nie ustawia wcale. Pozostali trafią do filtra „Bez zgody na kontakt”.</span>
        </p>
        {blad && <p className="pn-blad-f">{blad}</p>}
        <div className="pn-form-a">
          <button type="button" className="pn-btn cichy" onClick={() => setKrok(2)}>
            Wstecz
          </button>
          <button type="button" className="pn-btn ciemny" disabled={trwa || !(ile + wynik.laczone.length)} onClick={() => void zapisz()}>
            Importuj {ile} {odm(ile, "klienta", "klientów", "klientów")}
          </button>
        </div>
      </>
    );
  }
  if (krok === 4 && gotowe)
    h = (
      <>
        <div className="pn-gotowe">
          <Ik n="ok" />
          <p>
            <b>Gotowe.</b> Dodano {gotowe.nowi} {odm(gotowe.nowi, "klienta", "klientów", "klientów")}
            {gotowe.laczone ? ` i uzupełniono ${gotowe.laczone} ${odm(gotowe.laczone, "kartę", "karty", "kart")}` : ""}.
          </p>
        </div>
        <div className="pn-form-a">
          {gotowe.wpis && (
            <button
              type="button"
              className="pn-btn cichy"
              onClick={async () => {
                await s.cofnij(gotowe.wpis!);
                s.zamknij();
                if (s.get().ui.kf === "import") s.ustawUi({ kf: "wszyscy" });
              }}
            >
              Cofnij import
            </button>
          )}
          <button
            type="button"
            className="pn-btn ciemny"
            onClick={() => {
              s.zamknij();
              s.idz("klienci", { ui: { kf: "import" } });
            }}
          >
            Zobacz klientów <Ik n="strz" />
          </button>
        </div>
      </>
    );

  return (
    <ArkRama tytul="Import klientów">
      {kroki}
      <div className="pn-imp">{h}</div>
    </ArkRama>
  );
}
