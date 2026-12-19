"use client";

import { useEffect, useState } from "react";
import { api, BladZapytania } from "@/lib/api";
import { szyna, useMagazyn } from "@/lib/szyna";
import { ZmienTekst } from "@/components/ui/zmien-tekst";
import { Ik } from "../ikony";
import { ArkRama, Krok, PrzyciskPewny, Seg, Sw, Ust } from "../kontrolki";
import { automat, ustawienia } from "../akcje";
import { spark, statM, tgAkcja, tgM, tgStan, zmianaProc, type TgStan } from "../dane-zdalne";
import { czekajace, magazynAlarm, wizytyDnia } from "../liczby";
import { tost, useP, useSterownik } from "../sterownik";
import type { StanPanelu } from "../typy";
import { fmt, odm, proc, temu } from "../wspolne";
import { useCzas, useSekunda } from "../zegar";

/*
 * USTAWIENIA: połączenie z Telegramem (kod parowania z odliczaniem, link t.me, próbny raport, nowy kod, rozłączenie),
 * raporty (dni, godziny, statystyki, coś miłego, język) z podglądem, magazyn, salony, wygląd, dane przykładowe, historia.
 * Każdy przełącznik ma jedno zdanie opisu. Zapis idzie na serwer salonu (ten sam, z którego czyta bot).
 */
const DNI_L = ["pn", "wt", "śr", "czw", "pt", "sob", "nd"];
const GODZ = ["07:00", "08:00", "12:00", "16:00", "18:00", "20:00"];
const g1 = (g: string) => g.replace(/^0/, "");

type Jezyk = "pl" | "en" | "it";
type Rap = {
  tyt: (d: Date) => string;
  wiz: (n: number, a: number, b: number) => string;
  zam: (n: number) => string;
  mag: (L: string[]) => string;
  str: (o: number, z: number, r: number, p: string) => string;
  mile: string[];
};
const RAP: Record<Jezyk, Rap> = {
  pl: {
    tyt: (d) => `Raport na ${d.toLocaleDateString("pl-PL", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Warsaw" })}`,
    wiz: (n, a, b) => `Wizyty dziś: ${n} (Skoczów ${a}, Bielsko-Biała ${b})`,
    zam: (n) => (n ? `Do zatwierdzenia: ${n} ${odm(n, "zamówienie", "zamówienia", "zamówień")}` : "Zamówienia zatwierdzone"),
    mag: (L) => (L.length ? `Kończy się: ${L.join(", ")}` : "Magazyn w porządku"),
    str: (o, z, r, p) => `Strona przez 7 dni: ${fmt(o)} odwiedzin, ${z} zapytań, ${r} rezerwacji (${p})`,
    mile: ["Trzy osoby wróciły dziś po kolejne okulary. Dobrze im u Was.", "Ktoś dziś pierwszy raz od lat przeczytał tablicę do końca. To Wasza robota.", "Kocie oko oglądano dziś najczęściej. Macie oko do oprawek."],
  },
  en: {
    tyt: (d) => `Report for ${d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Warsaw" })}`,
    wiz: (n, a, b) => `Visits today: ${n} (Skoczów ${a}, Bielsko-Biała ${b})`,
    zam: (n) => (n ? `Waiting for approval: ${n} ${n === 1 ? "order" : "orders"}` : "All orders approved"),
    mag: (L) => (L.length ? `Running low: ${L.join(", ")}` : "Stock is fine"),
    str: (o, z, r, p) => `Website, last 7 days: ${fmt(o)} visits, ${z} enquiries, ${r} bookings (${p})`,
    mile: ["Three people came back today for another pair. They like it with you.", "Someone read the whole eye chart today for the first time in years. That is your work.", "Cat eye was the most viewed frame today. You have an eye for frames."],
  },
  it: {
    tyt: (d) => `Rapporto di ${d.toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Warsaw" })}`,
    wiz: (n, a, b) => `Visite oggi: ${n} (Skoczów ${a}, Bielsko-Biała ${b})`,
    zam: (n) => (n ? `Da approvare: ${n} ${n === 1 ? "ordine" : "ordini"}` : "Ordini tutti approvati"),
    mag: (L) => (L.length ? `In esaurimento: ${L.join(", ")}` : "Magazzino a posto"),
    str: (o, z, r, p) => `Sito, ultimi 7 giorni: ${fmt(o)} visite, ${z} richieste, ${r} prenotazioni (${p})`,
    mile: ["Oggi tre persone sono tornate per un nuovo paio. Si trovano bene da voi.", "Oggi qualcuno ha letto tutta la tavola ottotipica per la prima volta da anni. Merito vostro.", "La montatura più vista oggi è stata Kocie oko. Avete occhio."],
  },
};

export function Ustawienia() {
  const s = useSterownik();
  const stan = useP((x) => x.stan);
  const u = stan.ustawienia,
    t = u.telegram;
  const mozeW = s.moze("ustawienia"),
    mozeE = s.moze("ustawienia", "edytuje"),
    mozeM = s.moze("magazyn", "edytuje");
  const tg = useMagazyn(tgM, (x) => x.stan);
  const zap = (z: Parameters<typeof ustawienia>[1]) => ustawienia(s, z, { tost: false });
  const a = stan.automat;
  const godz = [...new Set([...GODZ, ...t.godziny])].sort();
  const zapisInfo = !mozeE ? "Tylko do odczytu" : tg?.nastepny_opis && t.raporty && tg.polaczony ? `Zapisane, następny raport ${tg.nastepny_opis}` : "Zapisane na serwerze salonu";

  return (
    <>
      {mozeW && <KartaTelegram mozeE={mozeE} />}
      {mozeW && (
        <section className={`pn-karta pn-ustgr${t.raporty ? "" : " wyl"}`} data-k="u-rap" data-u="raporty">
          <header className="pn-kh">
            <h4>Raporty na Telegramie</h4>
            <span className="pn-zapis">
              <ZmienTekst tekst={zapisInfo} />
            </span>
          </header>
          <div className="pn-ust-siatka">
            <div>
              <Ust u="raporty" b="Wysyłaj raporty" s="Krótkie podsumowanie dnia prosto na telefon.">
                <Sw on={t.raporty} onChange={(v) => zap({ telegram: { raporty: v } })} label="Wysyłaj raporty" disabled={!mozeE} asystent="ustawienie-raporty" />
              </Ust>
              <div className="pn-zalezne" inert={!t.raporty || !mozeE}>
                <Ust u="dni" b="Dni" s="W które dni przychodzi raport.">
                  <div className="pn-chipy pn-dni" role="group" aria-label="Dni raportu" data-asystent="ustawienie-dni">
                    {DNI_L.map((l, i) => {
                      const d = i + 1,
                        on = t.dni.includes(d);
                      return (
                        <button
                          key={d}
                          type="button"
                          className="pn-chip okr"
                          aria-pressed={on}
                          onClick={() => {
                            const dni = on ? t.dni.filter((x) => x !== d) : [...t.dni, d].sort();
                            if (!dni.length) return void tost("Zostaw przynajmniej jeden dzień.", { blad: true, czas: 2600 });
                            void zap({ telegram: { dni } });
                          }}
                        >
                          {l}
                        </button>
                      );
                    })}
                  </div>
                </Ust>
                <Ust u="godziny" b="Godzina" s="Można wybrać kilka pór.">
                  <div className="pn-chipy" role="group" aria-label="Godziny raportu" data-asystent="ustawienie-godziny">
                    {godz.map((g) => {
                      const on = t.godziny.includes(g);
                      return (
                        <button
                          key={g}
                          type="button"
                          className="pn-chip"
                          aria-pressed={on}
                          onClick={() => {
                            const godziny = on ? t.godziny.filter((x) => x !== g) : [...t.godziny, g].sort();
                            if (!godziny.length) return void tost("Zostaw przynajmniej jedną godzinę.", { blad: true, czas: 2600 });
                            if (godziny.length > 6) return void tost("Najwyżej sześć pór dziennie.", { blad: true, czas: 2600 });
                            void zap({ telegram: { godziny } });
                          }}
                        >
                          {g1(g)}
                        </button>
                      );
                    })}
                  </div>
                </Ust>
                <Ust u="statystyki" b="Statystyki strony" s="Odwiedziny, zapytania i rezerwacje z małym wykresem.">
                  <Sw on={t.statystyki} onChange={(v) => zap({ telegram: { statystyki: v } })} label="Statystyki w raporcie" asystent="ustawienie-statystyki" />
                </Ust>
                <Ust u="mile" b="Coś miłego na koniec" s="Jedno ciepłe zdanie na dobry koniec dnia.">
                  <Sw on={t.mile} onChange={(v) => zap({ telegram: { mile: v } })} label="Coś miłego na koniec raportu" asystent="ustawienie-mile" />
                </Ust>
                <Ust u="jezyk" b="Język raportu" s="W tym języku pisze bot.">
                  <Seg
                    opcje={[
                      ["pl", "PL"],
                      ["en", "EN"],
                      ["it", "IT"],
                    ]}
                    v={t.jezyk as Jezyk}
                    onChange={(v) => zap({ telegram: { jezyk: v } })}
                    label="Język raportu"
                    asystent="ustawienie-jezyk"
                  />
                </Ust>
              </div>
            </div>
            <div className="pn-podglad-tg" aria-live="polite">
              <Podglad stan={stan} />
            </div>
          </div>
        </section>
      )}
      {a && (
        <section className="pn-karta pn-ustgr" data-k="u-mag">
          <header className="pn-kh">
            <h4>Magazyn</h4>
          </header>
          <Ust u="auto" b="Automatyczne zamówienia" s="Gdy pozycja się kończy, panel układa zamówienie u dostawcy.">
            <Sw on={a.wlaczony} onChange={(v) => automat(s, { wlaczony: v })} label="Automatyczne zamówienia" disabled={!mozeM} asystent="ustawienie-auto" />
          </Ust>
          <Ust u="zgoda" b="Czekaj na moją zgodę" s="Zamówienie od automatu czeka w zakładce Zamówienia na zatwierdzenie.">
            <Sw on={a.zatwierdzanie} onChange={(v) => automat(s, { zatwierdzanie: v })} label="Zamówienia automatu czekają na zgodę" disabled={!mozeM || !a.wlaczony} asystent="ustawienie-zatwierdzanie" />
          </Ust>
          <Ust u="min" b="Minimalny stan" s="Przy tylu sztukach pozycja trafia na listę „kończy się”.">
            <Krok v={a.prog} min={0} max={10} onChange={(v) => automat(s, { prog: v })} label="Minimalny stan" asystent="ustawienie-minimum" />
          </Ust>
          <Ust u="ile" b="Ile domawiać" s="Tyle sztuk idzie do dostawcy za jednym razem.">
            <Krok v={a.ilosc} min={1} max={20} onChange={(v) => automat(s, { ilosc: v })} label="Ile domawiać" asystent="ustawienie-ile_domawiac" />
          </Ust>
        </section>
      )}
      {mozeW && (
        <section className="pn-karta pn-ustgr" data-k="u-sal">
          <header className="pn-kh">
            <h4>Salony i strona</h4>
          </header>
          {stan.ja.salony.includes("skoczow") && (
            <Ust u="sobota" b="Sobota w Skoczowie" s="9:00 do 13:00. Wyłączone zamyka sobotę na stronie i w kalendarzu.">
              <Sw on={u.sobotaSkoczow} onChange={(v) => zap({ sobotaSkoczow: v })} label="Sobota w Skoczowie otwarta" disabled={!mozeE} asystent="ustawienie-sobota" />
            </Ust>
          )}
          <Ust u="czat" b="Asystent AI na stronie" s="Odpowiada klientom o oprawkach i terminach. Wyłączony chowa okienko czatu.">
            <Sw on={u.czatWlaczony} onChange={(v) => zap({ czatWlaczony: v })} label="Asystent AI na stronie" disabled={!mozeE} asystent="ustawienie-czat" />
          </Ust>
        </section>
      )}
      <section className="pn-karta pn-ustgr" data-k="u-wyg">
        <header className="pn-kh">
          <h4>Wygląd i dane</h4>
        </header>
        <Ust u="motyw" b="Ciemny panel" s="Jasny jest domyślny. Ciemny przydaje się wieczorem.">
          <Sw on={u.motywPanelu === "ciemny"} onChange={(v) => s.motyw(v)} label="Ciemny panel" asystent="ustawienie-ciemny" />
        </Ust>
        <Ust u="historia" b="Historia zmian" s="Kto, co i kiedy zmienił w panelu. Ostatnie zmiany można cofnąć.">
          <button type="button" className="pn-btn drobny" onClick={() => s.otworz({ typ: "historia" })}>
            Pokaż
          </button>
        </Ust>
        {mozeE && (
          <Ust u="reset" b="Przykładowe dane" s="Przywraca zmyślone wizyty, klientów, magazyn i pracowników demo.">
            <PrzyciskPewny
              tekst="Przywróć"
              pytanie="Na pewno przywrócić?"
              className="pn-btn drobny"
              onClick={async () => {
                try {
                  await api("/api/dane/reset", { metoda: "POST", dane: {} });
                  szyna.emit("dane:zmiana", { kolekcja: "ustawienia" });
                  await s.odswiez();
                  tost("Przywrócone dane przykładowe");
                } catch (e) {
                  tost(e instanceof BladZapytania ? e.blad : "Nie udało się przywrócić danych.", { blad: true });
                }
              }}
            />
          </Ust>
        )}
      </section>
    </>
  );
}

/* ---------- podgląd raportu (dymek jak w Telegramie) ---------- */
function Podglad({ stan }: { stan: StanPanelu }) {
  const t = stan.ustawienia.telegram;
  const { teraz, dzis } = useCzas();
  const st = useMagazyn(statM, (x) => x.cache["7d"]);
  const T = RAP[(t.jezyk as Jezyk) in RAP ? (t.jezyk as Jezyk) : "pl"];
  const dz = stan.wizyty ? wizytyDnia(stan, dzis) : [];
  const dl = st ? zmianaProc(st) : 0;
  const mag = stan.oprawki ? magazynAlarm(stan).malo.map((o) => o.nazwa).slice(0, 3) : [];
  const L = [
    T.wiz(
      dz.length,
      dz.filter((w) => w.salon === "skoczow").length,
      dz.filter((w) => w.salon === "wapienica").length,
    ),
    T.zam(stan.hurt ? czekajace(stan).hurt.length : 0),
    T.mag(mag),
  ];
  return (
    <>
      <p className="pn-tg-nad">Tak wygląda raport</p>
      <div className={t.raporty ? "pn-tg-dymek" : "pn-tg-dymek wyl"}>
        <b>Dobner Bot</b>
        <p className="pn-tg-t">{T.tyt(new Date(teraz))}</p>
        {L.map((x) => (
          <p key={x}>{x}</p>
        ))}
        {t.statystyki && (
          <>
            <p>{T.str(st ? st.suma.odwiedziny : 812, st ? st.suma.zapytania : 31, st ? st.suma.rezerwacje : 19, (dl >= 0 ? "+" : "") + proc(dl))}</p>
            <svg className="pn-tg-spark" viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true">
              <path d={spark(st ? st.dni.map((x) => x.odwiedziny) : [5, 7, 6, 8, 9, 8, 11])} />
            </svg>
          </>
        )}
        {t.mile && <p className="pn-tg-mile">{T.mile[new Date(teraz).getDate() % 3]}</p>}
        <time>{g1(t.godziny[0] || "18:00")}</time>
      </div>
    </>
  );
}

/* ---------- karta Telegrama ---------- */
const waznosc = (v: string | null | undefined, teraz: number) => {
  const t = v ? Date.parse(v) : NaN;
  if (!Number.isFinite(t)) return "";
  const s = Math.round((t - teraz) / 1000);
  return s <= 0 ? "Kod wygasł, weź nowy" : `Ważny jeszcze ${s >= 120 ? `${Math.ceil(s / 60)} min` : `${s} s`}`;
};

function KartaTelegram({ mozeE }: { mozeE: boolean }) {
  const stT = useP((x) => x.stan.t);
  const tg = useMagazyn(tgM, (x) => x.stan);
  const blad = useMagazyn(tgM, (x) => x.blad);
  const [trwa, setTrwa] = useState<string | null>(null);

  /* stan bota: od razu, a dopóki nie jest połączony, co kilka sekund (panel sam zauważy parowanie) */
  useEffect(() => {
    void tgStan();
    const t = setInterval(() => {
      const x = tgM.pobierz();
      if (document.hidden || x.stan?.polaczony) return;
      if (x.blad && Date.now() - x.ostatnie < 15000) return;
      void tgStan();
    }, 4000);
    return () => clearInterval(t);
  }, []);

  const akcja = async (co: "test" | "kod" | "rozlacz") => {
    setTrwa(co);
    await tgAkcja(co);
    setTrwa(null);
  };
  const st = tg ? (tg.polaczony ? "p" : "n") : blad ? "b" : "l";
  return (
    <section className="pn-karta pn-tg" id="pn-tg" data-k="tg" data-u="tg" data-st={st}>
      {!tg && !blad ? (
        <>
          <header className="pn-kh">
            <span className="pn-tg-ik">
              <Ik n="tg" />
            </span>
            <div>
              <h4>Telegram</h4>
              <small>Sprawdzam połączenie z botem</small>
            </div>
          </header>
          <div className="pn-szkielet" style={{ height: 96 }} />
        </>
      ) : !tg ? (
        <>
          <header className="pn-kh">
            <span className="pn-tg-ik">
              <Ik n="tg" />
            </span>
            <div>
              <h4>Telegram</h4>
              <small>
                <i className="pn-kropka" />
                Serwer nie odpowiada
              </small>
            </div>
          </header>
          <p className="pn-tg-p">Nie da się teraz sprawdzić bota. Ustawienia raportów poniżej i tak zapisują się na serwerze salonu.</p>
          <div className="pn-tg-a">
            <button type="button" className="pn-btn" onClick={() => void tgStan()}>
              Sprawdź jeszcze raz
            </button>
          </div>
        </>
      ) : tg.polaczony ? (
        <Polaczony tg={tg} mozeE={mozeE} trwa={trwa} akcja={akcja} />
      ) : (
        <Parowanie tg={tg} mozeE={mozeE} trwa={trwa} akcja={akcja} stT={stT} />
      )}
      {!mozeE && tg && <p className="pn-rada">Połączenie z Telegramem zmienia osoba z prawem do ustawień.</p>}
    </section>
  );
}

type PropsTg = { tg: TgStan; mozeE: boolean; trwa: string | null; akcja: (co: "test" | "kod" | "rozlacz") => Promise<void> };

function Polaczony({ tg, mozeE, trwa, akcja }: PropsTg) {
  const { teraz } = useCzas();
  return (
    <>
      <header className="pn-kh">
        <span className="pn-tg-ik ok">
          <Ik n="tg" />
        </span>
        <div>
          <h4>Telegram połączony</h4>
          <small>
            <i className="pn-kropka ok" />
            Raporty idą do: {tg.imie || "czatu właściciela"}, bot @{tg.bot}
            {tg.polaczony_od ? `, od ${temu(tg.polaczony_od, teraz)}` : ""}
          </small>
        </div>
      </header>
      {mozeE && (
        <div className="pn-tg-a">
          <button type="button" className="pn-btn ciemny" data-asystent="wyslij-raport" disabled={!!trwa} onClick={() => void akcja("test")}>
            <Ik n="tg" />
            <span>{trwa === "test" ? "Wysyłam" : "Wyślij próbny raport"}</span>
          </button>
          <PrzyciskPewny tekst="Rozłącz" pytanie="Na pewno rozłączyć?" onClick={() => void akcja("rozlacz")} />
        </div>
      )}
    </>
  );
}

function Parowanie({ tg, mozeE, trwa, akcja, stT }: PropsTg & { stT: number }) {
  const sek = useSekunda(stT);
  const kod = tg.kod ?? "";
  const link = tg.link && /^https:\/\/t\.me\//.test(tg.link) ? tg.link : `https://t.me/${tg.bot}${kod ? `?start=${encodeURIComponent(kod)}` : ""}`;
  const w = waznosc(tg.kod_wazny_do, sek);
  const wygasl = w.startsWith("Kod wygasł");
  return (
    <>
      <header className="pn-kh">
        <span className="pn-tg-ik">
          <Ik n="tg" />
        </span>
        <div>
          <h4>Połącz z Telegramem</h4>
          <small>
            <i className="pn-kropka" />
            {tg.token_ok === false ? "Bot czeka na token na serwerze" : "Jeszcze niepołączony"}, bot @{tg.bot}
          </small>
        </div>
      </header>
      {mozeE && (
        <>
          <div className="pn-tg-kod">
            <div className="pn-kod-box">
              <small>Kod parowania</small>
              <b className="pn-kod">
                <ZmienTekst tekst={kod || "brak"} />
              </b>
              <small className={wygasl ? "pn-waznosc nie" : "pn-waznosc"}>{w}</small>
            </div>
            <ol className="pn-tg-kroki">
              <li>
                Otwórz{" "}
                <a href={link} target="_blank" rel="noopener noreferrer">
                  @{tg.bot}
                </a>{" "}
                w Telegramie.
              </li>
              <li>
                Napisz do bota: <code>/start {kod}</code>
                <button
                  type="button"
                  className="pn-btn drobny cichy"
                  aria-label="Kopiuj polecenie"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(`/start ${kod}`);
                      tost("Skopiowane");
                    } catch {
                      tost("Nie udało się skopiować.", { blad: true });
                    }
                  }}
                >
                  <Ik n="kopiuj" />
                </button>
              </li>
              <li>Panel sam zauważy połączenie.</li>
            </ol>
          </div>
          <div className="pn-tg-a">
            <a className="pn-btn ciemny" href={link} target="_blank" rel="noopener noreferrer">
              <Ik n="tg" />
              <span>Otwórz Telegram</span>
            </a>
            <button type="button" className="pn-btn" disabled={!!trwa} onClick={() => void akcja("kod")}>
              Nowy kod
            </button>
            <button type="button" className="pn-btn cichy" data-asystent="wyslij-raport" disabled={!!trwa} onClick={() => void akcja("test")}>
              Wyślij próbny raport
            </button>
          </div>
        </>
      )}
    </>
  );
}

/* ---------- szuflada: historia zmian z "Cofnij" ---------- */
export function ArkHistoria() {
  const s = useSterownik();
  const h = useP((x) => x.stan.historia);
  const { teraz } = useCzas();
  return (
    <ArkRama tytul="Historia zmian">
      <p className="pn-nota cicha">
        <Ik n="cofnij" />
        <span>Ostatnie zmiany w panelu. Dane o wzroku i hasła nie trafiają do historii.</span>
      </p>
      {h.length ? (
        <ol className="pn-hist">
          {h.map((w) => (
            <li key={w.id} className={w.cofnieto ? "cofniete" : undefined}>
              <time>{temu(w.t, teraz)}</time>
              <span>
                <b>{w.opis}</b>
                <small>
                  {w.kto.nazwa}
                  {w.cofnieto ? " · cofnięte" : ""}
                </small>
              </span>
              {w.moznaCofnac && !w.cofnieto ? (
                <button type="button" className="pn-btn drobny cichy" onClick={() => void s.cofnij(w.id)}>
                  Cofnij
                </button>
              ) : (
                <span />
              )}
            </li>
          ))}
        </ol>
      ) : (
        <p className="pn-pusto">Jeszcze nic się nie zmieniło.</p>
      )}
    </ArkRama>
  );
}
