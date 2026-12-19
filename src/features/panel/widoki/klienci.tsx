"use client";

import { useState, type FormEvent } from "react";
import { BladZapytania } from "@/lib/api";
import { dataPl, dodajDni } from "@/lib/czas";
import type { SalonId } from "@/lib/typy-wspolne";
import { ZmienTekst } from "@/components/ui/zmien-tekst";
import { Ik } from "../ikony";
import { ArkRama, Awatar, Pole, PrzyciskPewny, Seg, Sw, Szczegoly, Ust } from "../kontrolki";
import { EMAIL, telNorm } from "../import";
import { usluga } from "../liczby";
import { useP, useSterownik } from "../sterownik";
import type { Badanie, KlientPanelu, StanPanelu } from "../typy";
import { AKTYWNA, NAZWA_SALONU, dzienTxt, p2, zl } from "../wspolne";
import { useCzas } from "../zegar";

/* KLIENCI: karty pogrupowane po literze nazwiska, filtry, zgody, historia; dodawanie, edycja, import z pliku */
type Filtr = "wszyscy" | "miesiac" | "zgody" | "import";

/** ostatnia wizyta: z karty i z kalendarza (wizyty powiązane z klientem) */
export function ostatnia(k: KlientPanelu, st: StanPanelu, dzis: string): string | null {
  const a = k.wizyty.map((w) => w.data).filter((d) => d <= dzis);
  for (const w of st.wizyty ?? []) if (w.klientId === k.id && AKTYWNA(w.status) && w.data <= dzis) a.push(w.data);
  return a.sort().pop() ?? null;
}
export function kiedy(d: string | null, dzis: string) {
  if (!d) return "brak";
  const n = Math.round((dataPl(dzis).getTime() - dataPl(d).getTime()) / 864e5);
  const x = dataPl(d);
  return n <= 0 ? "dziś" : n === 1 ? "wczoraj" : n < 31 ? `${n} dni temu` : n < 365 ? `${Math.round(n / 30.4)} mies. temu` : `${x.getDate()}.${p2(x.getMonth() + 1)}.${x.getFullYear()}`;
}
const pelne = (k: Pick<KlientPanelu, "imie" | "nazwisko">) => `${k.imie} ${k.nazwisko}`.trim();

export function Klienci() {
  const s = useSterownik();
  const stan = useP((x) => x.stan);
  const kf = useP((x) => x.ui.kf);
  const { dzis } = useCzas();
  const moze = s.moze("klienci", "edytuje");
  const KL = stan.klienci ?? [];
  const miesiac = dodajDni(dzis, -31);
  const F: Record<Filtr, (k: KlientPanelu) => boolean> = {
    wszyscy: () => true,
    miesiac: (k) => (ostatnia(k, stan, dzis) ?? "") >= miesiac,
    zgody: (k) => !k.zgody.kontakt.zgoda,
    import: (k) => k.zrodlo === "import",
  };
  const filtry = (
    [
      ["wszyscy", "Wszyscy"],
      ["miesiac", "Byli w tym miesiącu"],
      ["zgody", "Bez zgody na kontakt"],
      ["import", "Z importu"],
    ] as const
  )
    .map(([v, t]) => [v, t, KL.filter(F[v]).length] as const)
    .filter((x) => x[0] !== "import" || x[2]);
  const L = KL.filter(F[kf] ?? F.wszyscy).sort((a, b) => a.nazwisko.localeCompare(b.nazwisko, "pl") || a.imie.localeCompare(b.imie, "pl"));
  const gr: [string, KlientPanelu[]][] = [];
  for (const k of L) {
    const l = (k.nazwisko || k.imie || "#").charAt(0).toLocaleUpperCase("pl");
    const g = gr[gr.length - 1];
    if (g && g[0] === l) g[1].push(k);
    else gr.push([l, [k]]);
  }
  return (
    <>
      <div className="pn-pasek pn-lepki">
        <div className="pn-chipy pn-przewin" role="group" aria-label="Filtr klientów">
          {filtry.map(([v, t, n]) => (
            <button key={v} type="button" className="pn-chip" aria-pressed={kf === v} onClick={() => s.ustawUi({ kf: v })}>
              {t}
              <em>
                <ZmienTekst tekst={String(n)} />
              </em>
            </button>
          ))}
        </div>
        {moze && (
          <div className="pn-akcje">
            <button type="button" className="pn-btn" data-asystent="import-klientow" onClick={() => s.otworz({ typ: "import" })}>
              <Ik n="plik" />
              <span>Importuj</span>
            </button>
            <button type="button" className="pn-btn ciemny" data-asystent="dodaj-klienta" onClick={() => s.otworz({ typ: "klient", id: null })}>
              <Ik n="plus" />
              <span>Dodaj klienta</span>
            </button>
          </div>
        )}
      </div>
      <p className="pn-nota">
        <Ik n="klodka" />
        <span>Karty klientów są na serwerze salonu. Wyniki badań wzroku widzą tylko osoby z tym uprawnieniem i tylko za zgodą klienta.</span>
      </p>
      <div className="pn-klienci">
        {gr.length ? (
          gr.map(([l, a]) => (
            <section key={l} className="pn-grupa" aria-label={l}>
              <h5 className="pn-litera" aria-hidden="true">
                {l}
              </h5>
              {a.map((k) => (
                <WierszKl key={k.id} k={k} stan={stan} dzis={dzis} />
              ))}
            </section>
          ))
        ) : (
          <div className="pn-pusto duzy">
            <Ik n="klienci" />
            <p>
              <b>Nikogo tu nie ma.</b>
              <br />
              Zmień filtr albo dodaj klienta.
            </p>
          </div>
        )}
      </div>
    </>
  );
}

function WierszKl({ k, stan, dzis }: { k: KlientPanelu; stan: StanPanelu; dzis: string }) {
  const s = useSterownik();
  const ost = ostatnia(k, stan, dzis),
    suma = k.zakupy.reduce((a, z) => a + (z.kwota || 0), 0);
  const zk = k.zgody.kontakt.zgoda,
    zw = k.zgody.wzrok.zgoda;
  return (
    <button type="button" className="pn-kl" data-k={`k-${k.id}`} onClick={() => s.otworz({ typ: "klient", id: k.id })}>
      <Awatar imie={pelne(k)} />
      <span className="pn-kl-t">
        <b>{pelne(k)}</b>
        <small>{k.telefon || k.email || "bez telefonu i e-maila"}</small>
      </span>
      <span className="pn-kl-k">
        <small>Ostatnio</small>
        {kiedy(ost, dzis)}
      </span>
      <span className="pn-kl-k">
        <small>Zakupy</small>
        {suma ? zl(suma) : "brak"}
      </span>
      <span className="pn-zgody">
        <i className={zk ? "tak" : undefined} title={zk ? "Jest zgoda na kontakt" : "Brak zgody na kontakt"}>
          <Ik n="tel" />
          <span className="vh">{zk ? "Jest zgoda na kontakt." : "Brak zgody na kontakt."}</span>
        </i>
        <i className={zw ? "tak" : undefined} title={zw ? "Jest zgoda na dane o wzroku" : "Brak zgody na dane o wzroku"}>
          <Ik n="oko" />
          <span className="vh">{zw ? "Jest zgoda na dane o wzroku." : "Brak zgody na dane o wzroku."}</span>
        </i>
      </span>
    </button>
  );
}

type Hist = { d: string; t: string; typ: "wizyta" | "zakup" };
function historia(k: KlientPanelu, st: StanPanelu): Hist[] {
  const h: Hist[] = k.wizyty.map((w) => ({ d: w.data, t: w.usluga, typ: "wizyta" as const }));
  for (const w of st.wizyty ?? []) if (w.klientId === k.id && AKTYWNA(w.status)) h.push({ d: w.data, t: `${usluga(w)}, ${w.godzina}, ${NAZWA_SALONU[w.salon]}`, typ: "wizyta" });
  for (const z of k.zakupy) h.push({ d: z.data, t: `${z.co}, ${zl(z.kwota || 0)}`, typ: "zakup" });
  return h.sort((a, b) => b.d.localeCompare(a.d));
}

const oko = (o: Badanie["prawe"]) => [`sfera ${o.sfera}`, o.cylinder && `cylinder ${o.cylinder}`, o.os !== undefined && `oś ${o.os}`, o.dodatek && `dodatek ${o.dodatek}`].filter(Boolean).join(", ");

export function ArkKlient({ id }: { id: string | null }) {
  const s = useSterownik();
  const stan = useP((x) => x.stan);
  const k0 = id ? (stan.klienci?.find((x) => x.id === id) ?? null) : null;
  const { dzis } = useCzas();
  const moze = s.moze("klienci", "edytuje");
  const mozeWzrok = s.moze("wzrok", "edytuje");
  const salony = stan.ja.salony;
  const [f, setF] = useState(() => ({
    imie: k0?.imie ?? "",
    nazwisko: k0?.nazwisko ?? "",
    telefon: k0?.telefon ?? "",
    email: k0?.email ?? "",
    salon: (k0?.salon ?? salony[0]) as SalonId,
    zgodaKontakt: k0?.zgody.kontakt.zgoda ?? false,
    zgodaWzrok: k0?.zgody.wzrok.zgoda ?? false,
    notatka: k0?.notatka ?? "",
  }));
  const [bledy, setBledy] = useState<Record<string, string>>({});
  const [istnieje, setIstnieje] = useState<string | null>(null);
  const [zapis, setZapis] = useState(false);
  if (id && !k0)
    return (
      <ArkRama tytul="Klient">
        <p className="pn-pusto">Tej karty już nie ma.</p>
      </ArkRama>
    );
  const spr = (n: "telefon" | "email", v: string) => (n === "telefon" && v.trim() && !telNorm(v) ? "Polski numer ma 9 cyfr." : n === "email" && v.trim() && !EMAIL.test(v.trim()) ? "Brakuje czegoś w adresie." : "");
  const wyslij = async (e: FormEvent) => {
    e.preventDefault();
    if (!moze) return;
    const b: Record<string, string> = {};
    const t = spr("telefon", f.telefon),
      m = spr("email", f.email);
    if (t) b.telefon = t;
    if (m) b.email = m;
    if (!f.imie.trim() && !f.nazwisko.trim()) b.ogolny = "Wpisz imię albo nazwisko.";
    setBledy(b);
    setIstnieje(null);
    if (Object.keys(b).length) return;
    setZapis(true);
    try {
      const dane = { ...f, imie: f.imie.trim(), nazwisko: f.nazwisko.trim(), telefon: f.telefon.trim() ? (telNorm(f.telefon) ?? "") : "", email: f.email.trim().toLowerCase(), notatka: f.notatka.trim() };
      const r = await s.wyslij(k0 ? `/api/panel/klienci/${k0.id}` : "/api/panel/klienci", { metoda: k0 ? "PATCH" : "POST", dane, kolekcja: "klienci", rzuc: true });
      s.zamknij();
      const nowy = !k0 && r ? r.stan.klienci?.find((x) => (dane.telefon && x.telefon === dane.telefon) || (dane.email && x.email === dane.email) || (x.imie === dane.imie && x.nazwisko === dane.nazwisko)) : k0;
      if (!k0) s.ustawUi({ kf: "wszyscy" });
      s.idz("klienci");
      if (nowy) s.podswietl(`[data-k="k-${nowy.id}"]`);
    } catch (x) {
      if (x instanceof BladZapytania) {
        const pola = { ...(x.pola ?? {}) };
        if (pola.istnieje) {
          setIstnieje(pola.istnieje);
          delete pola.istnieje;
        }
        setBledy({ ...pola, ogolny: Object.keys(pola).length ? "" : x.blad });
      }
    } finally {
      setZapis(false);
    }
  };
  const h = k0 ? historia(k0, stan) : [];
  return (
    <ArkRama tytul={k0 ? pelne(k0) || "Klient" : "Nowy klient"}>
      <form className="pn-form" onSubmit={wyslij} noValidate>
        <fieldset disabled={!moze} style={{ display: "contents" }}>
          <div className="pn-pola2">
            <Pole etykieta="Imię">
              <input data-fokus={!k0 || undefined} value={f.imie} autoComplete="off" data-asystent="klient-imie" onChange={(e) => setF({ ...f, imie: e.target.value })} />
            </Pole>
            <Pole etykieta="Nazwisko">
              <input value={f.nazwisko} autoComplete="off" onChange={(e) => setF({ ...f, nazwisko: e.target.value })} />
            </Pole>
          </div>
          <div className="pn-pola2">
            <Pole etykieta="Telefon" blad={bledy.telefon}>
              <input
                inputMode="tel"
                value={f.telefon}
                autoComplete="off"
                placeholder="600 000 000"
                aria-invalid={!!bledy.telefon}
                onChange={(e) => {
                  setF({ ...f, telefon: e.target.value });
                  if (bledy.telefon && !spr("telefon", e.target.value)) setBledy({ ...bledy, telefon: "" });
                }}
                onBlur={() => {
                  const t = telNorm(f.telefon);
                  if (t) setF((x) => ({ ...x, telefon: t }));
                  setBledy((b) => ({ ...b, telefon: spr("telefon", f.telefon) }));
                }}
              />
            </Pole>
            <Pole etykieta="E-mail" blad={bledy.email}>
              <input
                type="email"
                value={f.email}
                autoComplete="off"
                aria-invalid={!!bledy.email}
                onChange={(e) => {
                  setF({ ...f, email: e.target.value });
                  if (bledy.email && !spr("email", e.target.value)) setBledy({ ...bledy, email: "" });
                }}
                onBlur={() => setBledy((b) => ({ ...b, email: spr("email", f.email) }))}
              />
            </Pole>
          </div>
          {salony.length > 1 && (
            <div className="pn-pole">
              <span>Salon</span>
              <Seg opcje={salony.map((x) => [x, NAZWA_SALONU[x]] as const)} v={f.salon} onChange={(v) => setF({ ...f, salon: v })} label="Salon klienta" />
            </div>
          )}
          <div className="pn-grupa-f">
            <Ust u="zk" b="Zgoda na kontakt" s="SMS i e-mail o odbiorze okularów i przypomnienie o badaniu.">
              <Sw on={f.zgodaKontakt} onChange={(v) => setF({ ...f, zgodaKontakt: v })} label="Zgoda na kontakt" disabled={!moze} />
            </Ust>
            <Ust
              u="zw"
              b="Zgoda na dane o wzroku"
              s={
                k0 && !mozeWzrok
                  ? "Zmienia ją osoba z uprawnieniem do danych o wzroku."
                  : k0?.zgody.wzrok.zgoda && !f.zgodaWzrok && (k0.wzrok?.length ?? 0) > 0
                    ? "Po zapisaniu wyniki badań z tej karty zostaną usunięte. Tego nie da się cofnąć."
                    : "Pozwala trzymać wyniki badań w tej karcie."
              }
            >
              <Sw on={f.zgodaWzrok} onChange={(v) => setF({ ...f, zgodaWzrok: v })} label="Zgoda na przechowywanie danych o wzroku" disabled={!moze || (!!k0 && !mozeWzrok)} />
            </Ust>
          </div>
          <label className="pn-pole">
            <span>Notatka</span>
            <textarea rows={2} maxLength={500} value={f.notatka} onChange={(e) => setF({ ...f, notatka: e.target.value })} />
          </label>
        </fieldset>
        {k0 && <Wzrok k={k0} />}
        {k0 && (
          <div className="pn-historia">
            <h5>Historia</h5>
            {h.length ? (
              <ol>
                {h.map((x, i) => (
                  <li key={i} className={`${x.typ}${x.d > dzis ? " przyszla" : ""}`}>
                    <time>{x.d > dzis ? `umówiona, ${dzienTxt(x.d, dzis).toLowerCase()}` : kiedy(x.d, dzis)}</time>
                    <span>{x.t}</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="pn-pusto drobny">Jeszcze nic.</p>
            )}
          </div>
        )}
        {k0 && (
          <Szczegoly
            wiersze={[
              ["Skąd karta", k0.zrodlo === "import" ? "Import z pliku" : k0.zrodlo === "strona" ? "Strona" : "Dodana w panelu"],
              ["Założona", kiedy(k0.utworzono.slice(0, 10), dzis)],
            ]}
          />
        )}
        <p className="pn-blad-f" aria-live="polite">
          {bledy.ogolny}
          {istnieje && (
            <>
              {" "}
              <button type="button" className="pn-link" onClick={() => s.otworz({ typ: "klient", id: istnieje })}>
                Otwórz kartę
              </button>
            </>
          )}
        </p>
        {moze && (
          <div className="pn-form-a">
            {k0 && (
              <PrzyciskPewny
                tekst="Usuń kartę"
                pytanie="Na pewno usunąć?"
                onClick={async () => {
                  const r = await s.wyslij(`/api/panel/klienci/${k0.id}`, { metoda: "DELETE", kolekcja: "klienci" });
                  if (r) s.zamknij();
                }}
              />
            )}
            <button type="submit" className="pn-btn ciemny" disabled={zapis}>
              {k0 ? "Zapisz zmiany" : "Dodaj klienta"}
            </button>
          </div>
        )}
      </form>
    </ArkRama>
  );
}

/* wyniki badań: tylko z prawem "wzrok" i tylko za zgodą klienta (serwer ich nie wysyła w innym wypadku) */
function Wzrok({ k }: { k: KlientPanelu }) {
  if (k.wzrokUkryty)
    return (
      <p className="pn-nota">
        <Ik n="klodka" />
        <span>Wyniki badań wzroku widzą osoby z uprawnieniem do danych o wzroku.</span>
      </p>
    );
  if (!k.wzrok) return null;
  if (!k.zgody.wzrok.zgoda) return null;
  return (
    <div className="pn-wzrok-b">
      <h5 className="pn-sekcja-t">Badanie wzroku</h5>
      {k.wzrok.length ? (
        k.wzrok
          .slice()
          .sort((a, b) => b.data.localeCompare(a.data))
          .map((b) => (
            <div className="pn-wzrok" key={b.data}>
              <div>
                <small>Data</small>
                {b.data.split("-").reverse().join(".")}
              </div>
              <div>
                <small>Rozstaw źrenic</small>
                {b.pd !== undefined ? `${b.pd} mm` : "brak"}
              </div>
              <div>
                <small>Prawe oko</small>
                {oko(b.prawe)}
              </div>
              <div>
                <small>Lewe oko</small>
                {oko(b.lewe)}
              </div>
              {b.uwagi && (
                <div className="cale">
                  <small>Uwagi</small>
                  {b.uwagi}
                </div>
              )}
            </div>
          ))
      ) : (
        <p className="pn-pusto drobny">Brak zapisanych badań.</p>
      )}
    </div>
  );
}
