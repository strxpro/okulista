"use client";

import { useState, type FormEvent, type PointerEvent as RPointerEvent } from "react";
import { BladZapytania } from "@/lib/api";
import { clamp } from "@/lib/ruch";
import { dataPl, dodajDni, minuty } from "@/lib/czas";
import { DLUGOSC_WIZYTY_MIN, NAZWY_USLUG, USLUGI, type SalonId, type UslugaId } from "@/lib/typy-wspolne";
import type { Wizyta } from "@/server/typy";
import { ZmienTekst } from "@/components/ui/zmien-tekst";
import { Ik } from "../ikony";
import { ArkRama, Pole, Seg, Szczegoly } from "../kontrolki";
import { odwolaj, przesun, statusWizyty } from "../akcje";
import { usluga, wizytyDnia, zeStrony } from "../liczby";
import { guma, mniej, SPRm } from "../ruch";
import { tost, useP, useSterownik, type Sterownik } from "../sterownik";
import type { StanPanelu } from "../typy";
import { AKTYWNA, LITERA_SALONU, NAZWA_SALONU, dlugi, dzienTxt, odm, slotyDnia, wPolsce, wielka } from "../wspolne";
import { useCzas } from "../zegar";
import { telNorm } from "../import";

/* WIZYTY: oś dnia w obu salonach, przeciąganie na inną godzinę (z "Cofnij"), przesuwanie przez wybór terminu, odwołanie, statusy */
export const sloty = (st: StanPanelu, salon: SalonId, data: string) => slotyDnia(st.salony.find((x) => x.id === salon), data, st.wolne, st.ustawienia);

/** godzina wolna dla tej wizyty (pomija ją samą, nie pozwala w przeszłość) */
export function wolny(st: StanPanelu, data: string, g: string, salon: SalonId, pomin: string | null, dzis: string, min: number) {
  if (!sloty(st, salon, data).includes(g)) return false;
  if (data < dzis || (data === dzis && minuty(g) < min)) return false;
  return !(st.wizyty ?? []).some((w) => w.id !== pomin && w.salon === salon && w.data === data && w.godzina === g && AKTYWNA(w.status));
}

export function dniWizyt(st: StanPanelu, dzis: string): string[] {
  const o: string[] = [];
  for (let i = 0; o.length < 7 && i < 21; i++) {
    const k = dodajDni(dzis, i);
    if (i && !st.ja.salony.some((s) => sloty(st, s, k).length)) continue;
    o.push(k);
  }
  for (const w of st.wizyty ?? []) if (AKTYWNA(w.status) && w.data >= dzis && !o.includes(w.data)) o.push(w.data);
  return o.sort().slice(0, 10);
}

export const ZRODLO: Record<Wizyta["zrodlo"], string> = { strona: "Strona", panel: "Panel", czat: "Czat na stronie", telefon: "Telefon", telegram: "Telegram" };
const STATUS: Record<Wizyta["status"], string> ={ nowa: "Nowa", potwierdzona: "Potwierdzona", odbyta: "Odbyta", odwolana: "Odwołana", nieobecnosc: "Nieobecność" };

export function Wizyty() {
  const s = useSterownik();
  const stan = useP((x) => x.stan);
  const ui = useP((x) => x.ui);
  const { dzis, min } = useCzas();
  const moze = s.moze("wizyty", "edytuje");
  const dni = dniWizyt(stan, dzis);
  const k = ui.dz && dni.includes(ui.dz) ? ui.dz : dni[0];
  const wiele = stan.ja.salony.length > 1;
  const sal: SalonId[] = ui.sal === "oba" || !wiele ? stan.ja.salony : [ui.sal];
  const lista = wizytyDnia(stan, k, wiele ? ui.sal : "oba");
  const tm = k === dzis ? min : -1;
  const godz = [...new Set([...sal.flatMap((x) => sloty(stan, x, k)), ...lista.map((w) => w.godzina)])].sort((a, b) => minuty(a) - minuty(b));
  const otwarte = sal.filter((x) => sloty(stan, x, k).length),
    zamk = sal.filter((x) => !sloty(stan, x, k).length);

  const rzad = (g: string) => {
    const tu = lista.filter((w) => w.godzina === g),
      m = minuty(g),
      minelo = tm >= 0 && m + DLUGOSC_WIZYTY_MIN <= tm,
      teraz = tm >= m && tm < m + DLUGOSC_WIZYTY_MIN;
    const wolnyS = sal.find((x) => wolny(stan, k, g, x, null, dzis, min));
    return (
      <div key={g} className={`pn-slot${minelo ? " minelo" : ""}${teraz ? " teraz" : ""}`} data-g={g} style={teraz ? { "--t": ((tm - m) / DLUGOSC_WIZYTY_MIN).toFixed(3) } : undefined}>
        <time>{g}</time>
        <div className="pn-slot-w">
          {tu.map((w) => (
            <KartaWiz key={w.id} w={w} k={k} moze={moze} />
          ))}
          {!tu.length &&
            (moze && wolnyS && !minelo ? (
              <button
                type="button"
                className="pn-wolne"
                aria-label={`Zapisz wizytę na ${g}`}
                onClick={() => s.otworz({ typ: "nowa-wizyta", salon: wolnyS, data: k, godzina: g })}
              >
                Wolne
              </button>
            ) : (
              <span className="pn-wolne">{minelo ? "Minęło" : teraz ? "Trwa, wolne" : "Wolne"}</span>
            ))}
        </div>
      </div>
    );
  };

  return (
    <>
      <div className="pn-pasek pn-lepki">
        <div className="pn-chipy pn-przewin" role="group" aria-label="Dzień">
          {dni.map((x) => {
            const n = wizytyDnia(stan, x, wiele ? ui.sal : "oba").length;
            return (
              <button key={x} type="button" className="pn-chip pn-dz" aria-pressed={x === k} onClick={() => s.ustawUi({ dz: x, przesun: null })}>
                {dzienTxt(x, dzis)}
                {n > 0 && (
                  <em>
                    <ZmienTekst tekst={String(n)} />
                  </em>
                )}
              </button>
            );
          })}
        </div>
        {wiele && (
          <Seg
            opcje={[["oba", "Oba"], ...stan.ja.salony.map((x) => [x, NAZWA_SALONU[x]] as const)]}
            v={ui.sal}
            onChange={(v) => s.ustawUi({ sal: v, przesun: null })}
            label="Salon"
          />
        )}
      </div>
      <div className="pn-dzien-info">
        <p>
          <b>{wielka(dlugi(k))}</b>
          <span>
            <ZmienTekst tekst={lista.length ? `${lista.length} ${odm(lista.length, "wizyta", "wizyty", "wizyt")}` : "bez wizyt"} />
          </span>
          {zamk.length > 0 && otwarte.length > 0 && <span className="pn-zamk">{zamk.map((x) => NAZWA_SALONU[x]).join(" i ")}: zamknięte</span>}
        </p>
        {moze && <p className="pn-rada">Przeciągnij wizytę na inną godzinę albo użyj „Przesuń”. Kliknij imię, żeby zmienić status.</p>}
      </div>
      <div className="pn-os" data-dzien={k}>
        {godz.length ? (
          godz.map(rzad)
        ) : (
          <div className="pn-pusto duzy">
            <Ik n="wizyty" />
            <p>
              <b>{dataPl(k).getDay() === 0 ? "Niedziela, salony są zamknięte." : "Tego dnia salon jest zamknięty."}</b>
            </p>
          </div>
        )}
      </div>
    </>
  );
}

function KartaWiz({ w, k, moze }: { w: Wizyta; k: string; moze: boolean }) {
  const s = useSterownik();
  const otw = useP((x) => x.ui.przesun === w.id);
  const nowa = zeStrony(w);
  const st = w.status !== "nowa" && w.status !== "potwierdzona" ? STATUS[w.status].toLowerCase() : null;
  return (
    <article
      className={`pn-wiz${nowa ? " pn-nowa" : ""}${otw ? " otwarta" : ""}${w.status === "odbyta" ? " odbyta" : ""}`}
      data-k={`w${w.id}`}
      data-id={w.id}
      aria-label={`${w.godzina}, ${w.imie}, ${usluga(w)}, ${NAZWA_SALONU[w.salon]}`}
      onPointerDown={moze ? (e) => ciagnij(e, w, k, s) : undefined}
    >
      <span className="pn-wiz-sal" aria-hidden="true">
        {LITERA_SALONU[w.salon]}
      </span>
      <button type="button" className="pn-wiz-t" onClick={() => s.otworz({ typ: "wizyta", id: w.id })} aria-label={`${w.imie}: szczegóły i status`}>
        <b>{w.imie}</b>
        <small>
          {usluga(w)} · {NAZWA_SALONU[w.salon]}
          {nowa && (
            <>
              {" · "}
              <em>ze strony</em>
            </>
          )}
          {st && ` · ${st}`}
        </small>
      </button>
      {moze && (
        <div className="pn-wiz-a">
          <button
            type="button"
            className="pn-btn drobny"
            aria-expanded={otw}
            aria-label={`Przesuń: ${w.imie}, ${w.godzina}`}
            title="Przesuń"
            data-asystent={`przesun-wizyte-${w.id}`}
            onClick={() => s.ustawUi({ przesun: otw ? null : w.id, przD: null })}
          >
            <Ik n="przesun" />
            <span>Przesuń</span>
          </button>
          <button
            type="button"
            className="pn-btn drobny cichy"
            aria-label={`Odwołaj: ${w.imie}, ${w.godzina}`}
            data-asystent={`odwolaj-wizyte-${w.id}`}
            onClick={(e) => void odwolaj(s, w, e.currentTarget.closest<HTMLElement>(".pn-wiz"))}
          >
            Odwołaj
          </button>
        </div>
      )}
      {otw && <WyborTerminu w={w} />}
    </article>
  );
}

function WyborTerminu({ w }: { w: Wizyta }) {
  const s = useSterownik();
  const stan = useP((x) => x.stan);
  const przD = useP((x) => x.ui.przD);
  const { dzis, min } = useCzas();
  const dni: string[] = [];
  for (let i = 0; dni.length < 6 && i < 40; i++) {
    const k = dodajDni(dzis, i);
    if (sloty(stan, w.salon, k).some((g) => wolny(stan, k, g, w.salon, w.id, dzis, min))) dni.push(k);
  }
  const dk = przD && dni.includes(przD) ? przD : dni.includes(w.data) ? w.data : dni[0];
  const wolne = dk ? sloty(stan, w.salon, dk).filter((g) => wolny(stan, dk, g, w.salon, w.id, dzis, min)) : [];
  return (
    <div className="pn-wybor">
      <p className="pn-wybor-t">Nowy termin w salonie {NAZWA_SALONU[w.salon]}</p>
      <div className="pn-chipy" role="group" aria-label="Dzień">
        {dni.map((k) => (
          <button key={k} type="button" className="pn-chip" aria-pressed={k === dk} onClick={() => s.ustawUi({ przD: k })}>
            {dzienTxt(k, dzis)}
          </button>
        ))}
      </div>
      <div className="pn-chipy" role="group" aria-label="Godzina">
        {wolne.length ? (
          wolne.map((g) => {
            const ten = g === w.godzina && dk === w.data;
            return (
              <button key={g} type="button" className="pn-chip pn-godz" aria-current={ten || undefined} disabled={ten} onClick={() => dk && void przesun(s, w, dk, g)}>
                {g}
              </button>
            );
          })
        ) : (
          <p className="pn-pusto drobny">{dni.length ? "Ten dzień jest pełny." : "Brak wolnych terminów w najbliższych tygodniach."}</p>
        )}
        <button type="button" className="pn-btn drobny cichy" onClick={() => s.ustawUi({ przesun: null, przD: null })}>
          Zostaw
        </button>
      </div>
    </div>
  );
}

/* przeciąganie wizyty na inną godzinę: po dotyku trzeba chwilę przytrzymać, na krańcach osi kartka stawia gumowy opór */
function ciagnij(e: RPointerEvent<HTMLElement>, w: Wizyta, dz: string, s: Sterownik) {
  const t0 = e.target as HTMLElement;
  /* kartę łapie się w dowolnym miejscu, także za imię (przycisk szczegółów); poza tym przyciski działają normalnie */
  if (e.button || t0.closest("button:not(.pn-wiz-t),a,input,textarea,.pn-wybor")) return;
  const k = e.currentTarget,
    G = s.el.glowna,
    W = s.el.widok,
    A = s.el.korzen;
  if (!G || !W || !A) return;
  const dotyk = e.pointerType !== "mouse",
    x0 = e.clientX,
    y0 = e.clientY,
    st0 = G.scrollTop,
    pid = e.pointerId;
  let akt = false,
    cel: HTMLElement | null = null,
    dy = 0,
    py = y0,
    raf = 0,
    t = 0;
  const rows = () => Array.from(W.querySelectorAll<HTMLElement>(".pn-slot"));
  const kRect0 = k.getBoundingClientRect();
  const wolnaTu = (g: string) => {
    const p = wPolsce(Date.now());
    return wolny(s.get().stan, dz, g, w.salon, w.id, p.data, p.min);
  };
  const start = () => {
    akt = true;
    s.ustawUi({ ciagnie: true });
    k.classList.add("pn-niesiony");
    try {
      k.setPointerCapture(pid);
    } catch {
      /* bez przechwycenia też działa */
    }
    if (dotyk) navigator.vibrate?.(8);
    raf = requestAnimationFrame(petla);
  };
  const ustaw = () => {
    const R = rows();
    if (!R.length) return;
    const ds = G.scrollTop - st0,
      raw = py - y0 + ds,
      r0 = R[0].getBoundingClientRect(),
      rN = R[R.length - 1].getBoundingClientRect(),
      c0 = kRect0.top + kRect0.height / 2 - ds;
    const lo = r0.top + 24 - c0,
      hi = rN.bottom - 24 - c0;
    dy = raw < lo ? lo + guma(raw - lo) : raw > hi ? hi + guma(raw - hi) : raw;
    k.style.transform = `translate3d(0,${dy.toFixed(1)}px,0) scale(1.025) rotate(${clamp((raw - dy) / 400, -0.02, 0.02)}rad)`;
    const cy = c0 + dy;
    let nowy: HTMLElement | null = null;
    for (const r of R) {
      const b = r.getBoundingClientRect();
      if (cy >= b.top && cy < b.bottom) {
        nowy = r;
        break;
      }
    }
    if (nowy !== cel) {
      cel?.classList.remove("cel-ok", "cel-nie");
      cel = nowy;
      if (cel && cel.dataset.g !== w.godzina) cel.classList.add(wolnaTu(cel.dataset.g!) ? "cel-ok" : "cel-nie");
    }
  };
  const petla = () => {
    const g = G.getBoundingClientRect(),
      m = 70,
      gh = parseFloat(getComputedStyle(A).getPropertyValue("--pn-gh")) || 0;
    if (py < g.top + m + gh) G.scrollTop -= Math.min(14, (g.top + m + gh - py) * 0.12);
    else if (py > g.bottom - m) G.scrollTop += Math.min(14, (py - g.bottom + m) * 0.2);
    ustaw();
    raf = requestAnimationFrame(petla);
  };
  const ruch = (ev: PointerEvent) => {
    py = ev.clientY;
    if (!akt) {
      const d = Math.hypot(ev.clientX - x0, ev.clientY - y0);
      if (dotyk) {
        if (d > 8) koniec();
        return;
      }
      if (d > 5) start();
      return;
    }
    ev.preventDefault();
  };
  const tm = (ev: TouchEvent) => {
    if (akt) ev.preventDefault();
  };
  const wrocNaMiejsce = () => {
    k.style.transform = "";
    if (!mniej()) k.animate([{ transform: `translate3d(0,${dy}px,0) scale(1.025)` }, { transform: "none" }], { duration: SPRm.ms, easing: SPRm.e });
  };
  const koniec = () => {
    clearTimeout(t);
    removeEventListener("pointermove", ruch);
    removeEventListener("pointerup", koniec);
    removeEventListener("pointercancel", koniec);
    removeEventListener("touchmove", tm);
    cancelAnimationFrame(raf);
    if (!akt) return;
    /* po przeciągnięciu puszczenie nad imieniem nie otwiera szczegółów */
    const bezKliku = (ev: MouseEvent) => {
      ev.stopPropagation();
      ev.preventDefault();
    };
    addEventListener("click", bezKliku, { capture: true, once: true });
    setTimeout(() => removeEventListener("click", bezKliku, { capture: true }), 0);
    k.classList.remove("pn-niesiony");
    const cg = cel?.dataset.g;
    cel?.classList.remove("cel-ok", "cel-nie");
    const zKad = k.getBoundingClientRect();
    if (cg && cg !== w.godzina && wolnaTu(cg)) {
      void (async () => {
        const r = await przesun(s, w, dz, cg);
        if (!r) {
          wrocNaMiejsce();
          s.ustawUi({ ciagnie: false });
          return;
        }
        await new Promise((ok) => requestAnimationFrame(ok));
        const n = W.querySelector<HTMLElement>(`[data-k="w${w.id}"]`);
        if (n && !mniej()) {
          const b = n.getBoundingClientRect();
          n.animate([{ transform: `translate(${zKad.left - b.left}px,${zKad.top - b.top}px) scale(1.025)` }, { transform: "none" }], { duration: SPRm.ms, easing: SPRm.e });
        }
        s.ustawUi({ ciagnie: false });
      })();
      return;
    }
    if (cg && cg !== w.godzina) tost(`${cg} w salonie ${NAZWA_SALONU[w.salon]} jest już zajęta`, { czas: 2600 });
    wrocNaMiejsce();
    s.ustawUi({ ciagnie: false });
  };
  addEventListener("pointermove", ruch, { passive: false });
  addEventListener("pointerup", koniec);
  addEventListener("pointercancel", koniec);
  addEventListener("touchmove", tm, { passive: false });
  if (dotyk) t = window.setTimeout(start, 340);
}

/* ---------- szuflada: szczegóły wizyty i status ---------- */
export function ArkWizyta({ id }: { id: string }) {
  const s = useSterownik();
  const w = useP((x) => x.stan.wizyty?.find((y) => y.id === id) ?? null);
  const { dzis } = useCzas();
  const moze = s.moze("wizyty", "edytuje");
  const [notatka, setNotatka] = useState(w?.notatka ?? "");
  const [zapis, setZapis] = useState(false);
  if (!w)
    return (
      <ArkRama tytul="Wizyta">
        <p className="pn-pusto">Tej wizyty już nie ma.</p>
      </ArkRama>
    );
  const opcje = (["nowa", "potwierdzona", "odbyta", "nieobecnosc"] as const).map((x) => [x, STATUS[x]] as const);
  const zmieniona = notatka.trim() !== w.notatka;
  return (
    <ArkRama tytul={w.imie}>
      <Szczegoly
        wiersze={[
          ["Termin", `${wielka(dzienTxt(w.data, dzis))}, ${w.godzina}`],
          ["Salon", NAZWA_SALONU[w.salon]],
          ["Usługa", usluga(w)],
          ["Telefon", w.telefon ? <a key="t" href={`tel:+48${w.telefon.replace(/\D/g, "").slice(-9)}`}>{w.telefon}</a> : "brak"],
          !!w.email && ["E-mail", <a key="e" href={`mailto:${w.email}`}>{w.email}</a>],
          ["Skąd", ZRODLO[w.zrodlo]],
          ["Zgoda na kontakt", w.zgodaKontakt ? "Tak" : "Nie"],
        ]}
      />
      {w.status === "odwolana" ? (
        <p className="pn-nota">
          <Ik n="uwaga" />
          <span>Ta wizyta jest odwołana.</span>
        </p>
      ) : (
        <div className="pn-pole">
          <span>Status</span>
          {moze ? (
            <Seg opcje={opcje} v={w.status} onChange={(v) => statusWizyty(s, w, v)} label="Status wizyty" />
          ) : (
            <b>{STATUS[w.status]}</b>
          )}
        </div>
      )}
      <form
        className="pn-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!moze || !zmieniona) return;
          setZapis(true);
          await s.wyslij(`/api/panel/wizyty/${w.id}`, { metoda: "PATCH", dane: { notatka: notatka.trim() }, kolekcja: "wizyty", tost: "Notatka zapisana" });
          setZapis(false);
        }}
      >
        <label className="pn-pole">
          <span>Notatka</span>
          <textarea rows={3} value={notatka} readOnly={!moze} maxLength={500} onChange={(e) => setNotatka(e.target.value)} />
        </label>
        {moze && (
          <div className="pn-form-a">
            {w.status !== "odwolana" && w.data >= dzis && (
              <button
                type="button"
                className="pn-btn cichy"
                onClick={() => {
                  s.zamknij();
                  s.idz("wizyty", { dz: w.data, ui: { przesun: w.id, przD: null, sal: "oba" } });
                  s.podswietl(`[data-k="w${w.id}"]`);
                }}
              >
                <Ik n="przesun" />
                <span>Przesuń</span>
              </button>
            )}
            {w.status !== "odwolana" && (
              <button
                type="button"
                className="pn-btn cichy niebezp"
                onClick={async () => {
                  const r = await odwolaj(s, w);
                  if (r) s.zamknij();
                }}
              >
                Odwołaj
              </button>
            )}
            <button type="submit" className="pn-btn ciemny" disabled={!zmieniona || zapis}>
              Zapisz notatkę
            </button>
          </div>
        )}
      </form>
    </ArkRama>
  );
}

/* ---------- szuflada: nowa wizyta (telefon do salonu) ---------- */
export function ArkNowaWizyta({ salon, data, godzina }: { salon: SalonId; data: string; godzina: string }) {
  const s = useSterownik();
  const stan = useP((x) => x.stan);
  const { dzis, min } = useCzas();
  const wolneS = stan.ja.salony.filter((x) => wolny(stan, data, godzina, x, null, dzis, min));
  const [sal, setSal] = useState<SalonId>(salon);
  const [f, setF] = useState({ imie: "", telefon: "", usluga: "badanie" as UslugaId, notatka: "" });
  const [bledy, setBledy] = useState<Record<string, string>>({});
  const [zapis, setZapis] = useState(false);
  const wyslij = async (e: FormEvent) => {
    e.preventDefault();
    const b: Record<string, string> = {};
    if (!f.imie.trim()) b.imie = "Wpisz imię klienta.";
    if (!telNorm(f.telefon)) b.telefon = "Polski numer ma 9 cyfr.";
    setBledy(b);
    if (Object.keys(b).length) return;
    setZapis(true);
    try {
      await s.wyslij("/api/panel/wizyty", {
        dane: { salon: sal, data, godzina, usluga: f.usluga, imie: f.imie.trim(), telefon: telNorm(f.telefon), notatka: f.notatka.trim() },
        kolekcja: "wizyty",
        rzuc: true,
      });
      s.zamknij();
    } catch (x) {
      if (x instanceof BladZapytania) setBledy({ ...(x.pola ?? {}), ogolny: x.pola ? "" : x.blad });
    } finally {
      setZapis(false);
    }
  };
  return (
    <ArkRama tytul={`Nowa wizyta, ${godzina}`}>
      <form className="pn-form" onSubmit={wyslij} noValidate>
        <p className="pn-nota">
          <Ik n="wizyty" />
          <span>
            {wielka(dlugi(data))}, {godzina}. Zapis przez telefon albo w salonie.
          </span>
        </p>
        {wolneS.length > 1 && (
          <div className="pn-pole">
            <span>Salon</span>
            <Seg opcje={wolneS.map((x) => [x, NAZWA_SALONU[x]] as const)} v={sal} onChange={(v) => setSal(v)} label="Salon" />
          </div>
        )}
        <div className="pn-pola2">
          <Pole etykieta="Imię i nazwisko" blad={bledy.imie}>
            <input data-fokus value={f.imie} autoComplete="off" aria-invalid={!!bledy.imie} onChange={(e) => setF({ ...f, imie: e.target.value })} />
          </Pole>
          <Pole etykieta="Telefon" blad={bledy.telefon}>
            <input
              inputMode="tel"
              value={f.telefon}
              autoComplete="off"
              placeholder="600 000 000"
              aria-invalid={!!bledy.telefon}
              onChange={(e) => setF({ ...f, telefon: e.target.value })}
              onBlur={() => {
                const t = telNorm(f.telefon);
                if (t) setF((x) => ({ ...x, telefon: t }));
              }}
            />
          </Pole>
        </div>
        <label className="pn-pole">
          <span>Usługa</span>
          <select value={f.usluga} onChange={(e) => setF({ ...f, usluga: e.target.value as UslugaId })}>
            {USLUGI.map((u) => (
              <option key={u} value={u}>
                {NAZWY_USLUG[u].pl}
              </option>
            ))}
          </select>
        </label>
        <label className="pn-pole">
          <span>Notatka</span>
          <textarea rows={2} maxLength={500} value={f.notatka} onChange={(e) => setF({ ...f, notatka: e.target.value })} />
        </label>
        <p className="pn-blad-f" aria-live="polite">
          {bledy.ogolny}
        </p>
        <div className="pn-form-a">
          <button type="submit" className="pn-btn ciemny" disabled={zapis || !wolneS.length}>
            Zapisz wizytę
          </button>
        </div>
      </form>
    </ArkRama>
  );
}
