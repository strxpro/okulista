import { stanStrony, stworzMagazyn, type Magazyn } from "@/lib/szyna";
import { clamp, mix, ss } from "@/lib/ruch";
import { api, BladZapytania } from "@/lib/api";
import { wznowPrzewijanie, zatrzymajPrzewijanie } from "@/lib/przewijanie";
import type { Jezyk } from "@/i18n/jezyki";
import { uruchomKrople, type ElementyKropli, type Kropla } from "./kropla";
import { obrysuj, pokazKrok, ukryjDucha } from "./duch";
import type { Zalacznik } from "./zalaczniki";
import {
  LIMITY,
  ZAMIENNIK_ZDROWIA,
  czyDaneZdrowia,
  podzielOdpowiedz,
  type OdpowiedzCzatu,
  type SchematJson,
  type TrybCzatu,
  type WiadomoscCzatu,
  type ZapytanieCzatu,
} from "./wspolne";

/*
 * Silnik jednej rozmowy (strona albo panel), bez Reacta: historia dla Groq, pętla narzędzi, otwieranie i zamykanie
 * (skóra ze szkła wyrasta z kropli i zamienia się w okno; na telefonie arkusz od dołu), kropla, pokaz kroków.
 * React tylko rysuje stan z magazynu (wpisy, podpowiedzi, myślenie) i podpina elementy po zamontowaniu.
 * Przeniesione z rozpiski (czat.js, Rozmowa).
 */
export type Narzedzie = {
  /** opis dla modelu (po polsku) */
  opis: string;
  parametry?: SchematJson;
  wykonaj: (args: Record<string, unknown>, api: ApiRozmowy) => unknown;
  /** wynik widać na ekranie: gdy model napisał już zdanie, nie pytamy go drugi raz */
  wystarczy?: boolean;
  /** panel, "pokaż mi jak": element, który duch pokazuje przed wykonaniem */
  cel?: (args: Record<string, unknown>) => Element | null;
  /** panel: podpis kroku dla ducha */
  krok?: (args: Record<string, unknown>) => string;
};

export type ApiRozmowy = {
  dodajZal(z: Zalacznik): void;
  akcja(tekst: string): void;
  bot(tekst: string): void;
  notatka(tekst: string): void;
  /** telefon: arkusz zasłania stronę, więc przed działaniem na stronie go zamykamy */
  zamknijArkusz(): Promise<void>;
  arkusz(): boolean;
  wyslij(tekst: string): void;
};

export type Teksty = {
  tytul: string;
  podtytul: string;
  powitanie: string;
  podpowiedzi: string[];
  placeholder: string;
  otworz: string;
  zamknij: string;
  odNowa: string;
  wiadomosc: string;
  wyslij: string;
  podpowiedziEtykieta: string;
  uwaga: string;
  pisze: string;
  /** zdania pokazywane po kolei, gdy asystent szuka odpowiedzi */
  mysli: readonly string[];
  nowa: string;
  coDalej: string;
  sprobujJeszcze: string;
  bledy: { siec: string; nieOdpowiada: string; zaDlugo: string };
  zdrowie: { odpowiedz: string; chipA: string; chipB: string; ukryte: string };
  krok: (n: number, opis: string) => string;
};

export type OpcjeRozmowy = {
  tryb: TrybCzatu;
  jezyk: Jezyk;
  teksty: Teksty;
  narzedzia: (api: ApiRozmowy) => Record<string, Narzedzie>;
  kontekst?: () => string;
  /** panel w kontenerze: wszystko w rogu kontenera (position: absolute) */
  kontener: HTMLElement | null;
  mniejRuchu: boolean;
  ukryta: boolean;
  onOtwarte?: (v: boolean) => void;
  onPierwsza?: () => void;
  /** po turze bez żadnego załącznika: tekst asystenta -> załącznik do dołożenia (strona: karty wymienionych modeli) */
  poTurze?: (tekst: string) => Promise<Zalacznik | null>;
};

export type Wpis =
  | { id: number; typ: "powitanie" }
  | { id: number; typ: "bot"; tekst: string }
  | { id: number; typ: "ja"; tekst: string }
  | { id: number; typ: "akcja"; tekst: string }
  | { id: number; typ: "blad"; tekst: string }
  | { id: number; typ: "zal"; zal: Zalacznik };
type BezId<T> = T extends unknown ? Omit<T, "id"> : never;
type NowyWpis = BezId<Wpis>;
export type Chipy ={ rodzaj: "start" } | { rodzaj: "lista"; lista: string[]; ponow?: boolean } | null;
export type StanRozmowy = { wpisy: Wpis[]; chipy: Chipy; mysli: boolean; otwarte: boolean; nowe: boolean; arkusz: boolean };

export type ElementyRozmowy = {
  root: HTMLElement;
  kb: HTMLButtonElement;
  skora: HTMLElement;
  okno: HTMLElement;
  mgla: HTMLElement;
  lista: HTMLElement;
  ta: HTMLTextAreaElement;
  kropla: ElementyKropli;
};

export type UchwytRozmowy = {
  otworz(tekst?: string): Promise<void>;
  zamknij(cicho?: boolean): Promise<void>;
  wyslij(tekst: string): void;
  czyOtwarte(): boolean;
};

const OUT = "cubic-bezier(.16,1,.3,1)",
  IN = "cubic-bezier(.7,0,.84,0)";
const ez = (x: number) => (x < 0.5 ? 16 * x ** 5 : 1 - 16 * (1 - x) ** 5),
  wyj = (x: number) => 1 - (1 - x) ** 4;
const czekaj = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const POKAZ = /poka[zż]\s*(mi\s*)?(,\s*)?jak|jak to zrobi|show me how|mostrami come/i;

type Prost = { l: number; t: number; w: number; h: number; r: number; pod?: number };

export type Silnik = ReturnType<typeof stworzRozmowe>;

export function stworzRozmowe() {
  const magazyn: Magazyn<StanRozmowy> = stworzMagazyn<StanRozmowy>({ wpisy: [], chipy: null, mysli: false, otwarte: false, nowe: false, arkusz: false });
  let o: OpcjeRozmowy | null = null;
  let E: ElementyRozmowy | null = null;
  let kr: Kropla | null = null;
  let krRuch: boolean | null = null;
  let nrWpisu = 0;
  const hist: WiadomoscCzatu[] = [];
  const notatki: string[] = [];
  const S = {
    otwarte: false,
    tok: 0,
    mysli: false,
    abort: null as AbortController | null,
    pokaz: false,
    krok: 0,
    przywitany: false,
    zwiniete: false,
    zatrzymal: false,
    pierwsza: true,
    /* numer rozmowy: rośnie przy "Zacznij od nowa" */
    gen: 0,
  };

  const red = () => !!o?.mniejRuchu;
  const t = (): Teksty => o!.teksty;
  const ustaw = (z: Partial<StanRozmowy> | ((s: StanRozmowy) => Partial<StanRozmowy>)) => magazyn.ustaw(z);

  /* ---------- animacja: klatki z rAF, a gdy karta jest w tle i rAF stoi, zegar i tak domyka ruch ---------- */
  const anim = (ms: number, fn: (u: number) => void, czy?: () => boolean) =>
    new Promise<boolean>((res) => {
      if (red() || ms <= 1) {
        fn(1);
        return res(true);
      }
      const t0 = performance.now();
      let koniec = false;
      const krok = (n?: number) => {
        if (koniec) return;
        if (czy && !czy()) {
          koniec = true;
          return res(false);
        }
        const u = clamp(((n ?? performance.now()) - t0) / ms);
        fn(u);
        if (u < 1) requestAnimationFrame(krok);
        else {
          koniec = true;
          res(true);
        }
      };
      requestAnimationFrame(krok);
      setTimeout(() => {
        if (!koniec) krok(t0 + ms);
      }, ms + 250);
    });

  /* ---------- położenie: kropla, okno, arkusz na telefonie ---------- */
  const absolutnie = () => !!o?.kontener;
  const arkusz = () => !absolutnie() && innerWidth <= 560;
  const baza = () => {
    const k = o?.kontener;
    if (!k) {
      const vv = window.visualViewport;
      return { l: 0, t: vv?.offsetTop ?? 0, w: innerWidth, h: vv ? Math.min(innerHeight, vv.height) : innerHeight };
    }
    const r = k.getBoundingClientRect();
    return { l: r.left, t: r.top, w: k.clientWidth, h: k.clientHeight };
  };
  const rK = (): Prost => {
    const b = baza(),
      el = E!.kb,
      r = el.getBoundingClientRect();
    /*
     * Miejsce spoczynku kropli, nie chwilowy obrys: schowana kropla (podgląd oprawki, wejście) jedzie 120 px w dół
     * przez `translate`, a przy kliknięciu ściska się `scale`. Okno otwarte w trakcie powrotu kropli stało przez to
     * za nisko, wychodziło poza ekran i wchodziło pod lupę. Odejmujemy bieżące przesunięcie, rozmiar bierzemy z układu.
     */
    const [, ty] = getComputedStyle(el).translate.split(" ");
    const dy = parseFloat(ty ?? "") || 0,
      w = el.offsetWidth || r.width,
      h = el.offsetHeight || r.height,
      cx = r.left + r.width / 2,
      cy = r.top + r.height / 2 - dy;
    return { l: cx - w / 2 - b.l, t: cy - h / 2 - b.t, w, h, r: w / 2 };
  };
  const rO = (): Prost => {
    const b = baza(),
      k = rK();
    if (arkusz()) {
      const top = b.h < 530 ? 8 : Math.max(54, b.h * 0.1);
      return { l: 0, t: b.t + top, w: b.w, h: b.h - top, r: 30, pod: 60 };
    }
    if (absolutnie()) {
      const w = Math.min(400, b.w - 28),
        h = Math.min(620, k.t - 12 - 14);
      return { l: b.w - 14 - w, t: k.t - 12 - h, w, h, r: 30 };
    }
    const w = Math.min(420, b.w - 44),
      dolY = k.t - 14,
      h = Math.min(700, dolY - 18);
    return { l: Math.max(22, Math.min(b.w - 22 - w, k.l + k.w - w)), t: dolY - h, w, h, r: 34 };
  };
  const put = (el: HTMLElement, r: Prost) => {
    el.style.left = `${r.l}px`;
    el.style.top = `${r.t}px`;
    el.style.width = `${r.w}px`;
    el.style.height = `${r.h}px`;
    /* --r dziedziczy całe wnętrze skóry (ok. 30 elementów): zapis tylko przy zmianie o cały piksel, nie co klatkę */
    const rr = `${Math.round(r.r)}px`;
    if (el.style.getPropertyValue("--r") !== rr) el.style.setProperty("--r", rr);
  };
  const ulozOkno = () => {
    if (!E) return;
    const r = rO();
    put(E.okno, r);
    put(E.skora, { ...r, h: r.h + (r.pod ?? 0) });
    ustaw({ arkusz: arkusz() });
  };

  /* ---------- lista ---------- */
  let doDolu = 0;
  /* ile załączników pokazano (tura sprawdza, czy model pokazał coś poza tekstem) */
  let zalaczniki = 0;
  const przewin = (odRazu = false) => {
    cancelAnimationFrame(doDolu);
    /* dwie klatki: React zdąży dorysować nowy wpis */
    doDolu = requestAnimationFrame(() => {
      doDolu = requestAnimationFrame(() => {
        const l = E?.lista;
        if (!l) return;
        const y = l.scrollHeight - l.clientHeight;
        if (odRazu || red()) l.scrollTop = y;
        else l.scrollTo({ top: y, behavior: "smooth" });
      });
    });
  };
  const dodaj = (w: NowyWpis) => {
    if (w.typ === "zal") zalaczniki++;
    const wpis = { ...w, id: ++nrWpisu } as Wpis;
    ustaw((s) => ({ wpisy: [...s.wpisy, wpis] }));
    przewin();
    return wpis;
  };
  const bot = (tekst: string) => {
    if (!tekst) return;
    dodaj({ typ: "bot", tekst });
    if (!S.otwarte) {
      ustaw({ nowe: true });
      kr?.puls();
    }
  };
  const ja = (tekst: string) => dodaj({ typ: "ja", tekst });
  const akcja = (tekst: string) => dodaj({ typ: "akcja", tekst });
  const blad = (tekst: string, ponow: boolean) => {
    dodaj({ typ: "blad", tekst });
    if (ponow) ustaw({ chipy: { rodzaj: "lista", lista: [t().sprobujJeszcze], ponow: true } });
  };
  const ustawMysli = (v: boolean) => {
    S.mysli = v;
    ustaw({ mysli: v });
    kr?.ustaw("mysli", v ? 1 : 0);
  };
  const pokazChipy = (lista: string[]) => ustaw({ chipy: lista.length ? { rodzaj: "lista", lista } : null });
  const powitaj = () => {
    S.przywitany = true;
    ustaw({ wpisy: [{ id: ++nrWpisu, typ: "powitanie" }], chipy: { rodzaj: "start" } });
  };

  /* ---------- otwieranie i zamykanie: skóra ze szkła wyrasta z kropli ---------- */
  const otworz = async (tekst?: string) => {
    if (!E || !o) return;
    if (S.otwarte) {
      if (tekst) wyslij(tekst);
      return;
    }
    const { skora, okno, mgla, ta, lista } = E;
    S.otwarte = true;
    const my = ++S.tok;
    if (!S.przywitany) powitaj();
    const ark = arkusz();
    ustaw({ otwarte: true, nowe: false, arkusz: ark });
    o.onOtwarte?.(true);
    if (kr) {
      kr.ustaw("otw", ark ? 1 : 0.35);
      kr.puls();
    }
    const A = rK(),
      Bo = rO(),
      Bs = { ...Bo, h: Bo.h + (Bo.pod ?? 0) };
    put(okno, Bo);
    okno.style.transition = "none";
    okno.style.opacity = "0";
    okno.style.transform = "translateY(12px)";
    okno.setAttribute("data-widac", "");
    skora.setAttribute("data-widac", "");
    skora.setAttribute("data-ruch", "");
    skora.style.opacity = "1";
    if (ark) {
      mgla.setAttribute("data-widac", "");
      requestAnimationFrame(() => mgla.classList.add("on"));
      zatrzymajPrzewijanie();
      S.zatrzymal = true;
    }
    let pokazane = false;
    const ok = await anim(
      640,
      (u) => {
        const y = mix(ez(u), wyj(u), 0.4),
          w = ez(clamp((u - 0.06) / 0.94)),
          h = ez(clamp((u - 0.16) / 0.84));
        const cx = mix(A.l + A.w / 2, Bs.l + Bs.w / 2, mix(y, w, 0.5)),
          cy = mix(A.t + A.h / 2, Bs.t + Bs.h / 2, mix(y, h, 0.5)),
          ww = mix(A.w, Bs.w, w),
          hh = mix(A.h, Bs.h, h);
        put(skora, { l: cx - ww / 2, t: cy - hh / 2, w: ww, h: hh, r: mix(A.r, Bs.r, Math.min(w, h)) });
        if (u > 0.5 && !pokazane) {
          pokazane = true;
          okno.style.transition = red() ? "none" : `opacity .42s ${OUT}, transform .6s ${OUT}`;
          okno.style.opacity = "1";
          okno.style.transform = "none";
        }
      },
      () => my === S.tok,
    );
    if (!ok) return;
    put(skora, Bs);
    skora.removeAttribute("data-ruch");
    okno.style.opacity = "1";
    okno.style.transform = "none";
    if (kr && ark) kr.wlacz(false); /* arkusz zakrywa kroplę: nie liczymy kształtu, którego nie widać */
    /* klatka na zdjęcie inert z okna (React), inaczej fokus nie wejdzie */
    await new Promise<void>((r) => {
      requestAnimationFrame(() => r());
      setTimeout(r, 60);
    });
    if (my !== S.tok) return;
    if (matchMedia("(pointer: fine)").matches) ta.focus({ preventScroll: true });
    else lista.focus({ preventScroll: true });
    if (tekst) wyslij(tekst);
    przewin(true);
  };

  const zamknij = async (cicho = false) => {
    if (!E || !o || !S.otwarte) return;
    const { kb, skora, okno, mgla, root } = E;
    S.otwarte = false;
    const my = ++S.tok;
    ustaw({ otwarte: false });
    o.onOtwarte?.(false);
    const byl = root.contains(document.activeElement);
    mgla.classList.remove("on");
    okno.style.transition = red() ? "none" : `opacity .16s ${IN}, transform .2s ${IN}`;
    okno.style.opacity = "0";
    okno.style.transform = "translateY(8px)";
    const A = rK(),
      B: Prost = {
        l: parseFloat(skora.style.left) || 0,
        t: parseFloat(skora.style.top) || 0,
        w: parseFloat(skora.style.width) || A.w,
        h: parseFloat(skora.style.height) || A.h,
        r: parseFloat(skora.style.getPropertyValue("--r")) || 30,
      };
    if (kr) {
      kr.ustaw("otw", 0);
      if (!o.ukryta) kr.wlacz(true);
    }
    skora.setAttribute("data-ruch", "");
    const ok = await anim(
      480,
      (u) => {
        const k = ez(u),
          w = ez(clamp(u / 0.86)),
          h = ez(clamp((u - 0.1) / 0.9));
        const cx = mix(B.l + B.w / 2, A.l + A.w / 2, mix(k, h, 0.5)),
          cy = mix(B.t + B.h / 2, A.t + A.h / 2, mix(k, w, 0.5)),
          ww = mix(B.w, A.w, h),
          hh = mix(B.h, A.h, w);
        put(skora, { l: cx - ww / 2, t: cy - hh / 2, w: ww, h: hh, r: mix(B.r, A.r, Math.max(w, h)) });
        skora.style.opacity = String(1 - ss(0.82, 1, u));
      },
      () => my === S.tok,
    );
    if (!ok) return;
    /* strona rusza dopiero po zejściu arkusza: oddane przewijanie maluje cały ekran (telefon: ok. 80 ms), co na starcie
       zamykania było szarpnięciem. Podgląd albo lupa otwarte w międzyczasie same trzymają stronę i same ją oddadzą. */
    if (S.zatrzymal) {
      S.zatrzymal = false;
      const q = stanStrony.pobierz();
      if (!q.podglad && !q.lupa) wznowPrzewijanie();
    }
    skora.removeAttribute("data-widac");
    skora.removeAttribute("data-ruch");
    okno.removeAttribute("data-widac");
    mgla.removeAttribute("data-widac");
    kr?.puls();
    if (byl && !cicho) kb.focus({ preventScroll: true });
  };

  /* ---------- rozmowa z serwerem i pętla narzędzi ---------- */
  const apiR = (): ApiRozmowy => ({
    dodajZal: (z) => dodaj({ typ: "zal", zal: z }),
    akcja,
    bot,
    notatka: (n) => {
      notatki.push(n);
      if (notatki.length > 8) notatki.shift();
    },
    zamknijArkusz: async () => {
      if (S.otwarte && arkusz()) await zamknij(true);
    },
    arkusz,
    wyslij: (x) => wyslij(x),
  });
  const narz = () => o?.narzedzia(apiR()) ?? {};

  const kontekst = () => {
    const czesci = [o?.kontekst?.() ?? ""];
    if (notatki.length) czesci.push(`Z tej rozmowy: ${notatki.join(" ")}`);
    return czesci.filter(Boolean).join("\n").slice(0, LIMITY.kontekst);
  };

  const zapytajSerwer = async (sygnal: AbortSignal) => {
    const N = narz();
    const cialo: ZapytanieCzatu = {
      tryb: o!.tryb,
      jezyk: o!.jezyk,
      kontekst: kontekst(),
      wiadomosci: hist.slice(-LIMITY.historia),
      narzedzia: Object.entries(N).map(([name, n]) => ({
        name,
        description: n.opis.slice(0, 900),
        parameters: n.parametry ?? { type: "object", properties: {} },
      })),
    };
    try {
      return (await api<OdpowiedzCzatu>("/api/czat", { metoda: "POST", dane: cialo, sygnal })).wiadomosc;
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") throw e;
      if (e instanceof BladZapytania) throw new Error(e.status === 0 ? t().bledy.siec : e.blad || t().bledy.nieOdpowiada);
      throw new Error(t().bledy.nieOdpowiada);
    }
  };

  const czyBlad = (w: unknown) => !!w && typeof w === "object" && "blad" in w;

  const oknoZaslania = () => {
    if (!E) return false;
    const b = baza();
    return parseFloat(E.okno.style.width) > b.w * 0.6 || arkusz();
  };

  const wykonaj = async (n: Narzedzie, args: Record<string, unknown>, opis: string) => {
    const a = apiR();
    if (o?.tryb !== "panel") {
      /* skok do sekcji (galeria, wizyta) daje fokus nagłówkowi; okno czatu zostaje otwarte, więc fokus wraca do rozmowy */
      const mial = !!E && E.root.contains(document.activeElement);
      const w = await n.wykonaj(args, a);
      if (mial && E && S.otwarte && !E.root.contains(document.activeElement))
        (matchMedia("(pointer: fine)").matches ? E.ta : E.lista).focus({ preventScroll: true });
      return w;
    }
    let el: Element | null = null;
    try {
      el = n.cel ? n.cel(args) : null;
    } catch {
      el = null;
    }
    if (S.pokaz && el) {
      /* okno zasłania panel: chowamy je na czas pokazu i wracamy po nim */
      if (S.otwarte && !S.zwiniete && oknoZaslania()) {
        S.zwiniete = true;
        await zamknij(true);
      }
      const krok = n.krok ? n.krok(args) : opis && S.krok === 0 ? opis : n.opis.split(/[.:]/)[0];
      await pokazKrok(el, { kliknij: true, podpis: t().krok(++S.krok, krok), od: E?.kb });
      const w = await n.wykonaj(args, a);
      await czekaj(380);
      return w;
    }
    if (el) obrysuj(el);
    return n.wykonaj(args, a);
  };

  const tura = async () => {
    const ac = new AbortController();
    const gen = S.gen;
    S.abort = ac;
    const stoper = setTimeout(() => ac.abort(), LIMITY.czasKlienta);
    ustawMysli(true);
    let chipyKonc: string[] = [],
      zrobione = false;
    const zal0 = zalaczniki,
      teksty: string[] = [];
    try {
      for (let i = 0; i < 6; i++) {
        let m: OdpowiedzCzatu["wiadomosc"] | null;
        try {
          m = await zapytajSerwer(ac.signal);
        } catch (e) {
          if (zrobione && !(e instanceof DOMException && e.name === "AbortError")) m = null;
          else throw e;
        }
        if (ac.signal.aborted || gen !== S.gen) return;
        /* narzędzie już pokazało wynik (karty, terminy, formularz), tylko dopowiedzenie nie przyszło: nie straszymy błędem */
        if (!m) {
          pokazChipy(chipyKonc.length ? chipyKonc : [t().coDalej]);
          return;
        }
        hist.push({ role: "assistant", content: m.content, ...(m.tool_calls?.length ? { tool_calls: m.tool_calls } : {}) });
        const { tekst, chipy } = podzielOdpowiedz(m.content);
        if (chipy.length) chipyKonc = chipy;
        const wolania = m.tool_calls ?? [];
        if (tekst) {
          ustawMysli(false);
          bot(tekst);
          teksty.push(tekst);
          if (wolania.length) ustawMysli(true);
        }
        if (!wolania.length) break;
        let dalej = !tekst;
        zrobione = true;
        const N = narz();
        for (const w of wolania) {
          const n = N[w.function.name];
          let args: Record<string, unknown> = {};
          try {
            const p: unknown = JSON.parse(w.function.arguments || "{}");
            if (p && typeof p === "object" && !Array.isArray(p)) args = p as Record<string, unknown>;
          } catch {
            args = {};
          }
          let wynik: unknown;
          try {
            wynik = n ? await wykonaj(n, args, tekst) : { blad: "Nie ma takiego narzędzia." };
          } catch (e) {
            wynik = { blad: String(e instanceof Error ? e.message : e).slice(0, 300) };
          }
          hist.push({ role: "tool", tool_call_id: w.id, content: JSON.stringify(wynik === undefined ? { ok: true } : wynik).slice(0, LIMITY.wynikNarzedzia) });
          if (!n || !n.wystarczy || czyBlad(wynik)) dalej = true;
          if (!n || czyBlad(wynik)) zrobione = false;
        }
        if (gen !== S.gen) return;
        if (!dalej) break;
      }
      /* asystent wymienił modele, ale nic nie pokazał: dokładamy karty (strona) */
      if (o?.poTurze && teksty.length && zalaczniki === zal0) {
        const z = await o.poTurze(teksty.join("\n")).catch(() => null);
        if (z && gen === S.gen && !ac.signal.aborted) dodaj({ typ: "zal", zal: z });
      }
      pokazChipy(chipyKonc);
    } catch (e) {
      /* "Zacznij od nowa" przerwał tę turę: stara rozmowa już nie istnieje */
      if (gen !== S.gen) return;
      /* każde wywołanie narzędzia musi mieć wynik, inaczej następne pytanie się wyłoży */
      const ost = hist[hist.length - 1];
      if (ost && ost.role === "assistant" && ost.tool_calls) {
        for (const c of ost.tool_calls) {
          if (!hist.some((h) => h.role === "tool" && h.tool_call_id === c.id)) hist.push({ role: "tool", tool_call_id: c.id, content: '{"blad":"przerwane"}' });
        }
      }
      const przerwane = e instanceof DOMException && e.name === "AbortError";
      if (!przerwane || S.otwarte) blad(przerwane ? t().bledy.zaDlugo : e instanceof Error ? e.message : t().bledy.nieOdpowiada, true);
    } finally {
      clearTimeout(stoper);
      if (S.abort === ac) S.abort = null;
      if (gen === S.gen) ustawMysli(false);
      if (S.pokaz) {
        S.pokaz = false;
        ukryjDucha();
        if (S.zwiniete) {
          S.zwiniete = false;
          void otworz();
        }
      }
    }
  };

  const wyslij = (surowy: string) => {
    const tekst = String(surowy || "").trim().slice(0, LIMITY.poleTekstowe);
    if (!tekst || !o) return;
    if (!S.otwarte) {
      void otworz(tekst);
      return;
    }
    if (S.mysli) return;
    ustaw({ chipy: null });
    ja(tekst);
    if (S.pierwsza) {
      S.pierwsza = false;
      o.onPierwsza?.();
    }
    /* dane o zdrowiu: odpowiadamy sami, do serwera i do Groq idzie tylko zamiennik */
    if (czyDaneZdrowia(tekst)) {
      const z = t().zdrowie;
      hist.push({ role: "user", content: ZAMIENNIK_ZDROWIA }, { role: "assistant", content: z.odpowiedz });
      akcja(z.ukryte);
      bot(z.odpowiedz);
      pokazChipy([z.chipA, z.chipB]);
      return;
    }
    hist.push({ role: "user", content: tekst });
    S.pokaz = o.tryb === "panel" && POKAZ.test(tekst);
    S.krok = 0;
    void tura();
  };

  const ponow = () => {
    const u = [...hist].reverse().find((h) => h.role === "user");
    if (!u || S.mysli) return;
    ustaw({ chipy: null });
    /* pytanie bez odpowiedzi jest ostatnie w historii: ponawiamy je, bez drugiego dymka */
    if (hist[hist.length - 1] !== u) {
      hist.push({ role: "user", content: u.content });
      ja(u.content === ZAMIENNIK_ZDROWIA ? "…" : u.content);
    }
    void tura();
  };

  const odNowa = () => {
    S.gen++;
    S.abort?.abort();
    hist.length = 0;
    notatki.length = 0;
    S.pierwsza = true;
    ustawMysli(false);
    powitaj();
    E?.ta.focus({ preventScroll: true });
  };

  /* ---------- kropla ---------- */
  const zbudujKrople = () => {
    if (!E || !o) return;
    if (kr && krRuch === o.mniejRuchu) return;
    kr?.zniszcz();
    krRuch = o.mniejRuchu;
    try {
      const root = E.root;
      kr = uruchomKrople(E.kropla, () => root.querySelectorAll<SVGElement>(".cz-ik"), o.mniejRuchu);
      E.kb.setAttribute("data-ksztalt", "");
      kr.ustaw("mysli", S.mysli ? 1 : 0);
      kr.ustaw("otw", S.otwarte ? (arkusz() ? 1 : 0.35) : 0);
      kr.wlacz(!o.ukryta && !(S.otwarte && arkusz()));
    } catch (e) {
      console.warn("[czat] kropla:", e instanceof Error ? e.message : e);
      kr = null;
    }
  };

  return {
    magazyn,
    uchwyt: {
      otworz: (x?: string) => otworz(x),
      zamknij: (c?: boolean) => zamknij(c),
      wyslij: (x: string) => wyslij(x),
      czyOtwarte: () => S.otwarte,
    } satisfies UchwytRozmowy,

    /** Opcje z propsów (co render). */
    ustawOpcje(n: OpcjeRozmowy) {
      const bylaUkryta = o?.ukryta;
      o = n;
      if (E) zbudujKrople();
      if (kr && bylaUkryta !== n.ukryta) kr.wlacz(!n.ukryta && !(S.otwarte && arkusz()));
    },

    /** Elementy po zamontowaniu. Zwraca sprzątanie. */
    podepnij(e: ElementyRozmowy) {
      E = e;
      zbudujKrople();
      const naResize = () => {
        if (S.otwarte) ulozOkno();
      };
      const naVV = () => {
        if (S.otwarte && arkusz()) {
          ulozOkno();
          przewin();
        }
      };
      addEventListener("resize", naResize);
      window.visualViewport?.addEventListener("resize", naVV);
      window.visualViewport?.addEventListener("scroll", naResize);
      return () => {
        removeEventListener("resize", naResize);
        window.visualViewport?.removeEventListener("resize", naVV);
        window.visualViewport?.removeEventListener("scroll", naResize);
        S.abort?.abort();
        kr?.zniszcz();
        kr = null;
        krRuch = null;
        if (S.zatrzymal) {
          S.zatrzymal = false;
          wznowPrzewijanie();
        }
        S.otwarte = false;
        E = null;
      };
    },

    przelacz() {
      if (S.otwarte) void zamknij();
      else void otworz();
    },
    hover(v: boolean) {
      kr?.ustaw("hover", v ? 1 : 0);
    },
    kliknijChip(q: string) {
      const c = magazyn.pobierz().chipy;
      if (c && c.rodzaj === "lista" && c.ponow) ponow();
      else wyslij(q);
    },
    odNowa,
    /** Klik w wolną godzinę: od razu formularz w czacie (bez pytania modelu, mniej czekania i mniej zapytań). */
    wybierzTermin(tekst: string, z: Zalacznik) {
      if (S.mysli) return;
      ustaw({ chipy: null });
      ja(tekst);
      hist.push(
        { role: "user", content: tekst },
        { role: "assistant", content: "Pokazuję formularz rezerwacji tego terminu. Klient sam wpisuje imię i telefon i wysyła formularz." },
      );
      dodaj({ typ: "zal", zal: z });
    },
    /** Escape: zamyka okno (zwraca, czy coś zamknął). */
    escape() {
      if (!S.otwarte) return false;
      void zamknij();
      return true;
    },
    akcja,
    notatka: (n: string) => apiR().notatka(n),
  };
}
