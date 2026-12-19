"use client";

import { useState, type FormEvent } from "react";
import { BladZapytania } from "@/lib/api";
import { NAZWY_OBSZAROW, OBSZARY, OPIS_ROL, ROLE, type Obszar, type Rola, type SalonId } from "@/lib/typy-wspolne";
import { ZmienTekst } from "@/components/ui/zmien-tekst";
import { Ik } from "../ikony";
import { ArkRama, Awatar, Pole, PrzyciskPewny, Seg, Sw, Ust } from "../kontrolki";
import { EMAIL } from "../import";
import { tost, useP, useSterownik } from "../sterownik";
import type { PracownikPanelu } from "../typy";
import { NAZWA_SALONU, odm, temu } from "../wspolne";
import { useCzas } from "../zegar";

/* PRACOWNICY: konta, role jako gotowe zestawy uprawnień, macierz "widzi / edytuje", dostęp do salonów, zaproszenia, logowanie dwuetapowe */
type Prawa = Record<Obszar, 0 | 1 | 2>;
const POZ = ["brak", "widzi", "edytuje"] as const;
const POZ_T = ["brak dostępu", "widzi", "widzi i edytuje"] as const;
const salonyTxt = (s: readonly SalonId[]) => (s.length === 2 ? "Oba salony" : s.length ? NAZWA_SALONU[s[0]] : "Bez salonu");
const zmienione = (p: { rola: Rola; prawa: Prawa }) => OBSZARY.some((o) => (p.prawa[o] ?? 0) !== OPIS_ROL[p.rola].prawa[o]);
const pelne = (p: Pick<PracownikPanelu, "imie" | "nazwisko">) => `${p.imie} ${p.nazwisko}`.trim();
export const linkZaproszenia = (kod: string) => `https://panel.optykadobner.pl/zaproszenie/${kod}`;
const STAN: Record<PracownikPanelu["stan"], string> = { aktywny: "Aktywny", zaproszony: "Zaproszony", zablokowany: "Zablokowany" };

export function Pracownicy() {
  const s = useSterownik();
  const PR = useP((x) => x.stan.pracownicy) ?? [];
  const ja = useP((x) => x.stan.ja.id);
  const moze = s.moze("pracownicy", "edytuje");
  return (
    <>
      <div className="pn-pasek pn-lepki">
        <p className="pn-pasek-t">
          <b>
            <ZmienTekst tekst={String(PR.length)} />
          </b>{" "}
          {odm(PR.length, "osoba ma", "osoby mają", "osób ma")} dostęp do panelu
        </p>
        {moze && (
          <button type="button" className="pn-btn ciemny" data-asystent="dodaj-pracownika" onClick={() => s.otworz({ typ: "prac", id: null })}>
            <Ik n="plus" />
            <span>Dodaj pracownika</span>
          </button>
        )}
      </div>
      <div className="pn-lista">
        {PR.map((p) => (
          <button key={p.id} type="button" className={`pn-prac${p.stan === "zablokowany" ? " zablokowany" : ""}`} data-k={`p-${p.id}`} onClick={() => s.otworz({ typ: "prac", id: p.id })}>
            <Awatar imie={pelne(p)} duzy />
            <span className="pn-prac-t">
              <b>
                {pelne(p)}
                {p.id === ja && <em> to Ty</em>}
              </b>
              <small>{p.email}</small>
            </span>
            <span className="pn-prac-m">
              <span className="pn-rola">
                {OPIS_ROL[p.rola].nazwa}
                {zmienione(p) ? " · własne" : ""}
              </span>
              <small>{salonyTxt(p.salony)}</small>
            </span>
            <span className="pn-prac-s">
              <span className={`pn-stan-p ${p.stan}`}>
                <i />
                {STAN[p.stan]}
              </span>
              <small className={p.dwuetapowe ? "tak" : undefined}>
                <Ik n="tarcza" />
                {p.dwuetapowe ? "Logowanie dwuetapowe" : "Bez logowania dwuetapowego"}
              </small>
            </span>
          </button>
        ))}
      </div>
      <section className="pn-karta pn-role">
        <header className="pn-kh">
          <h4>Role</h4>
          <small>Rola to gotowy zestaw uprawnień. Każde można potem zmienić osobno.</small>
        </header>
        <div className="pn-macierz-tab" role="region" aria-label="Uprawnienia ról" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th />
                {OBSZARY.map((o) => (
                  <th key={o}>{NAZWY_OBSZAROW[o]}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ROLE.map((r) => (
                <tr key={r}>
                  <th>
                    <b>{OPIS_ROL[r].nazwa}</b>
                    <small>{OPIS_ROL[r].opis}</small>
                  </th>
                  {OBSZARY.map((o) => {
                    const v = OPIS_ROL[r].prawa[o];
                    return (
                      <td key={o}>
                        <span className={`pn-poziom p${v}`} title={POZ_T[v]}>
                          {POZ[v]}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

export function ArkPrac({ id }: { id: string | null }) {
  const s = useSterownik();
  const stan = useP((x) => x.stan);
  const p0 = id ? (stan.pracownicy?.find((x) => x.id === id) ?? null) : null;
  const ja = stan.ja;
  const ty = !!p0 && p0.id === ja.id;
  const moze = s.moze("pracownicy", "edytuje") && !ty;
  const { teraz } = useCzas();
  const [D, setD] = useState(() => ({
    imie: p0 ? pelne(p0) : "",
    email: p0?.email ?? "",
    rola: (p0?.rola ?? "sprzedawca") as Rola,
    prawa: { ...(p0?.prawa ?? OPIS_ROL.sprzedawca.prawa) } as Prawa,
    salony: [...(p0?.salony ?? ja.salony)] as SalonId[],
    dwuetapowe: p0?.dwuetapowe ?? true,
  }));
  const [blad, setBlad] = useState("");
  const [zapis, setZapis] = useState(false);
  if (id && !p0)
    return (
      <ArkRama tytul="Pracownik">
        <p className="pn-pusto">Tego konta już nie ma.</p>
      </ArkRama>
    );
  /* sufit uprawnień: tyle, ile ma osoba nadająca (właściciel wszystko) */
  const sufit = (o: Obszar) => (ja.rola === "wlasciciel" ? 2 : (ja.prawa[o] ?? 0));
  const role = ja.rola === "wlasciciel" ? ROLE : ROLE.filter((r) => r !== "wlasciciel");
  const ustawPrawo = (o: Obszar, p: 1 | 2, on: boolean) => {
    const v = on ? p : ((p - 1) as 0 | 1);
    const prawa = { ...D.prawa, [o]: v };
    if (o === "wzrok" && v > 0 && !prawa.klienci) prawa.klienci = 1;
    if (o === "klienci" && v === 0 && prawa.wzrok) prawa.wzrok = 0;
    setD({ ...D, prawa });
  };
  const wyslij = async (e: FormEvent) => {
    e.preventDefault();
    if (!moze) return;
    setBlad("");
    const im = D.imie.trim(),
      em = D.email.trim().toLowerCase();
    if (!im) return setBlad("Wpisz imię i nazwisko.");
    if (!EMAIL.test(em)) return setBlad("Potrzebny jest poprawny e-mail, na niego pójdzie zaproszenie.");
    if (!D.salony.length) return setBlad("Zaznacz przynajmniej jeden salon.");
    setZapis(true);
    try {
      const dane = { imie: im, email: em, rola: D.rola, prawa: D.prawa, salony: D.salony, dwuetapowe: D.dwuetapowe };
      const r = await s.wyslij(p0 ? `/api/panel/pracownicy/${p0.id}` : "/api/panel/pracownicy", {
        metoda: p0 ? "PATCH" : "POST",
        dane,
        kolekcja: "pracownicy",
        rzuc: true,
        tost: p0 ? undefined : `Zaproszenie gotowe: ${im}. Skopiuj link i przekaż.`,
      });
      const nowy = r?.stan.pracownicy?.find((x) => x.email === em);
      s.idz("pracownicy");
      if (!p0 && nowy) s.otworz({ typ: "prac", id: nowy.id });
      else s.zamknij();
      if (nowy) s.podswietl(`[data-k="p-${nowy.id}"]`);
    } catch (x) {
      setBlad(x instanceof BladZapytania ? Object.values(x.pola ?? {})[0] || x.blad : "Nie udało się zapisać.");
    } finally {
      setZapis(false);
    }
  };
  const zmien = (dane: Record<string, unknown>, t?: string) => s.wyslij(`/api/panel/pracownicy/${p0!.id}`, { metoda: "PATCH", dane, kolekcja: "pracownicy", tost: t });
  const link = p0?.zaproszenieKod ? linkZaproszenia(p0.zaproszenieKod) : null;

  return (
    <ArkRama tytul={p0 ? pelne(p0) : "Nowy pracownik"}>
      <form className="pn-form" onSubmit={wyslij} noValidate>
        <div className="pn-pola2">
          <Pole etykieta="Imię i nazwisko">
            <input data-fokus={!p0 || undefined} value={D.imie} disabled={!moze} autoComplete="off" onChange={(e) => setD({ ...D, imie: e.target.value })} />
          </Pole>
          <Pole etykieta="E-mail do logowania">
            <input type="email" value={D.email} disabled={!moze} autoComplete="off" onChange={(e) => setD({ ...D, email: e.target.value })} />
          </Pole>
        </div>
        <div className="pn-pole">
          <span>Rola</span>
          {ty ? (
            <p className="pn-rola-opis">
              <b>{OPIS_ROL[D.rola].nazwa}.</b> Własnej roli nie da się tu zmienić.
            </p>
          ) : (
            <>
              <Seg
                opcje={role.map((r) => [r, OPIS_ROL[r].nazwa] as const)}
                v={D.rola}
                onChange={(v) => {
                  if (!moze) return;
                  const prawa = { ...OPIS_ROL[v].prawa } as Prawa;
                  for (const o of OBSZARY) prawa[o] = Math.min(prawa[o], sufit(o)) as 0 | 1 | 2;
                  setD({ ...D, rola: v, prawa });
                }}
                label="Rola"
              />
              <p className="pn-rola-opis">
                <ZmienTekst tekst={OPIS_ROL[D.rola].opis} />
              </p>
            </>
          )}
        </div>
        <div className="pn-pole">
          <span>
            Co widzi i co może zmieniać {zmienione(D) && <em className="pn-wlasne">zmienione względem roli</em>}
          </span>
          <div className="pn-macierz">
            <table>
              <thead>
                <tr>
                  <th />
                  <th>Widzi</th>
                  <th>Edytuje</th>
                </tr>
              </thead>
              <tbody>
                {OBSZARY.map((o) => (
                  <tr key={o}>
                    <th>
                      {NAZWY_OBSZAROW[o]}
                      {o === "wzrok" && <small>wyniki badań</small>}
                    </th>
                    <td>
                      <Sw on={D.prawa[o] >= 1} onChange={(v) => ustawPrawo(o, 1, v)} label={`${NAZWY_OBSZAROW[o]}: widzi`} disabled={!moze || sufit(o) < 1} />
                    </td>
                    <td>
                      <Sw on={D.prawa[o] >= 2} onChange={(v) => ustawPrawo(o, 2, v)} label={`${NAZWY_OBSZAROW[o]}: edytuje`} disabled={!moze || sufit(o) < 2} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="pn-pole">
          <span>Salony</span>
          <div className="pn-chipy" role="group" aria-label="Dostęp do salonów">
            {(ja.rola === "wlasciciel" ? (["skoczow", "wapienica"] as SalonId[]) : ja.salony).map((x) => (
              <button
                key={x}
                type="button"
                className="pn-chip"
                aria-pressed={D.salony.includes(x)}
                disabled={!moze}
                onClick={() => setD({ ...D, salony: D.salony.includes(x) ? D.salony.filter((y) => y !== x) : [...D.salony, x].sort() })}
              >
                {NAZWA_SALONU[x]}
              </button>
            ))}
          </div>
        </div>
        <Ust u="dwa" b="Logowanie dwuetapowe" s="Przy logowaniu panel poprosi jeszcze o kod z telefonu (w demo tylko przełącznik).">
          <Sw on={D.dwuetapowe} onChange={(v) => setD({ ...D, dwuetapowe: v })} label="Logowanie dwuetapowe" disabled={!moze} />
        </Ust>
        {p0 && link && p0.stan === "zaproszony" && (
          <div className="pn-zapr">
            <span>
              Link zaproszenia (demo, nic nie jest wysyłane){p0.zaproszenieDo ? `, ważny do ${new Date(p0.zaproszenieDo).toLocaleString("pl-PL", { timeZone: "Europe/Warsaw", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}` : ""}
            </span>
            <div>
              <code>{link}</code>
              <button
                type="button"
                className="pn-btn drobny"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(link);
                    tost("Link skopiowany");
                  } catch {
                    tost("Nie udało się skopiować. Zaznacz link i skopiuj ręcznie.", { blad: true });
                  }
                }}
              >
                <Ik n="kopiuj" />
                <span>Kopiuj</span>
              </button>
              {moze && (
                <button type="button" className="pn-btn drobny cichy" onClick={() => void zmien({ noweZaproszenie: true }, "Nowy link zaproszenia gotowy")}>
                  Nowy link
                </button>
              )}
            </div>
          </div>
        )}
        {p0 && (
          <p className="pn-rada">
            {p0.ostatnieLogowanie ? `Ostatnie logowanie: ${temu(p0.ostatnieLogowanie, teraz)}.` : p0.stan === "zaproszony" ? "Jeszcze się nie logowano." : ""}
          </p>
        )}
        <p className="pn-blad-f" aria-live="polite">
          {blad}
        </p>
        {moze && (
          <div className="pn-form-a">
            {p0 &&
              (p0.stan === "zablokowany" ? (
                <button type="button" className="pn-btn cichy" onClick={() => void zmien({ stan: "aktywny" })}>
                  Przywróć dostęp
                </button>
              ) : (
                <PrzyciskPewny tekst="Odbierz dostęp" pytanie="Na pewno zablokować?" onClick={() => void zmien({ stan: "zablokowany" })} />
              ))}
            <button type="submit" className="pn-btn ciemny" disabled={zapis}>
              {p0 ? "Zapisz" : "Utwórz zaproszenie"}
            </button>
          </div>
        )}
      </form>
    </ArkRama>
  );
}
