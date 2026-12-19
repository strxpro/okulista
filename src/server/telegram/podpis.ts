import "server-only";
import type { Oprawka } from "@/server/typy";
import { plasko } from "./wspolne";

/*
 * Podpis pod zdjęciem i odpowiedzi na kartę oprawki, bez sieci:
 * "Nowa Ray-Ban Clubmaster 590 zł, 2 w Skoczowie", "cena 650, 3 w Wapienicy, wymiar 50□20 140", "na zamówienie",
 * "opis: Cienki tytan...", "nazwa: Panto złote", "waga 22", "nowość", "przeciwsłoneczne damskie acetat",
 * "cena 700 i dwie sztuki w Skoczowie" (liczebniki słowami 1-5 po polsku, angielsku i włosku przed sztukami/salonem).
 * Nazwa z pierwszego kawałka podpisu zostaje w całości ("Okrągłe tytanowe 590" -> "Okrągłe tytanowe", materiał metal
 * i tytan osobno); liczba 2-3 cyfrowa na końcu nazwy to cena, gdy podpis nie ma innej ceny ("Ray-Ban 3025" zostaje nazwą).
 * To, co napisał właściciel, wygrywa z rozpoznaniem zdjęcia.
 */
export type ZPodpisu = {
  nazwa?: string;
  cena?: number;
  stan?: { skoczow?: number; wapienica?: number };
  naZamowienie?: boolean;
  wSalonie?: boolean;
  wymiar?: string;
  waga?: number;
  typ?: Oprawka["typ"];
  dla?: Oprawka["dla"];
  material?: Oprawka["material"];
  tytan?: boolean;
  nowosc?: boolean;
  opis?: string;
  /** części tekstu, z których nic nie wyszło */
  reszta: string[];
};

const WYMIAR = /(?:wymiar\w*\s*[:=]?\s*)?\b(\d{2})\s*(?:□|☐|▢|x|×|\/|-|\s)\s*(\d{2})\s*(?:[-/,]\s*|\s+)(1[2-6]\d)\b/i;
const salonZ = (s: string): "skoczow" | "wapienica" | null => (/skocz/.test(s) ? "skoczow" : /wapien|bielsk|regera/.test(s) ? "wapienica" : null);

/* liczebniki słowami 1-5 (pl w rodzajach i przypadkach, en, it) w zapisie bez ogonków ("pięć" -> "piec");
   zamieniane na cyfry tylko przy sztukach w salonie */
const LICZEBNIKI: Record<string, number> = {
  ...Object.fromEntries(["jedna", "jeden", "jedno", "jednej", "one", "una", "uno"].map((s) => [s, 1])),
  ...Object.fromEntries(["dwie", "dwa", "dwoch", "two", "due"].map((s) => [s, 2])),
  ...Object.fromEntries(["trzy", "trzech", "three", "tre"].map((s) => [s, 3])),
  ...Object.fromEntries(["cztery", "czterech", "four", "quattro"].map((s) => [s, 4])),
  ...Object.fromEntries(["piec", "pieciu", "five", "cinque"].map((s) => [s, 5])),
};
const SLOWO_LICZBY = `(${Object.keys(LICZEBNIKI).join("|")})`;
/* przed sztukami i salonem ("dwie sztuki w Skoczowie", "two in Skoczów", "po dwie w obu") albo po salonie ("Skoczów: dwie") */
const LICZBA_PRZED = new RegExp(`(?<![\\p{L}\\d])${SLOWO_LICZBY}(?![\\p{L}\\d])(?=\\s*(?:szt\\w*\\.?|sztuk\\w*|pcs|pieces?|pezz\\w*|pz)?\\s*(?:w|we|in|a|na)\\s+(?:skocz|wapien|bielsk|obu|kazdym|obydwu|dwoch))`, "gu");
const LICZBA_PO = new RegExp(`(?<=(?:skocz|wapien|bielsk)\\w*\\s*[:=-]?\\s*)${SLOWO_LICZBY}(?![\\p{L}\\d])`, "gu");

/** Liczebniki słowami przy sztukach -> cyfry (dopasowanie na tekście bez ogonków, zamiana w oryginale tej samej długości). */
function liczebniki(t: string): string {
  const p = plasko(t);
  const trafienia = [...p.matchAll(LICZBA_PRZED), ...p.matchAll(LICZBA_PO)].sort((a, b) => (b.index ?? 0) - (a.index ?? 0));
  let wynik = t;
  let ostatni = Infinity;
  for (const m of trafienia) {
    const i = m.index ?? 0;
    if (i + m[0].length > ostatni) continue;
    const n = LICZEBNIKI[m[1]];
    if (!n) continue;
    wynik = wynik.slice(0, i) + String(n) + wynik.slice(i + m[0].length);
    ostatni = i;
  }
  return wynik;
}

/** Jeden kawałek tekstu (między przecinkami). Zwraca false, gdy nic z niego nie wyszło. */
function kawalek(oryg: string, w: ZPodpisu, karta: boolean, pierwszy: boolean, ctx: { cenaWNazwie?: { nazwa: string; cena: number } }): boolean {
  let t = liczebniki(oryg.normalize("NFC").trim());
  let p = plasko(t);
  let cos = false;
  const usun = (re: RegExp) => {
    const m = re.exec(p);
    if (!m) return null;
    /* ta sama pozycja w oryginale (plasko nie zmienia długości poza "ł", które i tak ma jedną literę) */
    t = (t.slice(0, m.index) + " " + t.slice(m.index + m[0].length)).trim();
    p = plasko(t);
    cos = true;
    return m;
  };
  /* materiał z pierwszego kawałka podpisu zdjęcia zostaje w nazwie ("Okrągłe tytanowe"), a i tak trafia do pola materiał */
  const wNazwie = pierwszy && !karta;
  const znajdz = (re: RegExp) => {
    if (!wNazwie) return usun(re);
    const m = re.exec(p);
    if (m) cos = true;
    return m;
  };

  let m = usun(WYMIAR);
  if (m) w.wymiar = `${m[1]}□${m[2]} ${m[3]}`;
  if ((m = usun(/\b(?:na\s+zamowieni\w*|do\s+zamowieni\w*|brak\s+w\s+salon\w*|tylko\s+na\s+zamowieni\w*|to\s+order|su\s+ordinazione)\b/))) w.naZamowienie = true;
  if ((m = usun(/\b(?:jest\s+)?w\s+salon\w*\b/))) w.wSalonie = true;
  if ((m = usun(/\bpo\s+(\d{1,3})\s*(?:szt\w*\.?\s*)?(?:w|we)\s+(?:obu|kazdym|obydwu|dwoch)\b(?:\s+salon\w*)?/))) {
    const n = Number(m[1]);
    w.stan = { skoczow: n, wapienica: n };
  }
  for (;;) {
    m = usun(/\b(\d{1,3})\s*(?:szt\w*\.?|sztuk\w*|pcs|pz)?\s*(?:w|we|in|a)\s+(skocz\w*|wapien\w*|bielsk\w*)/);
    if (!m) m = usun(/\b(skocz\w*|wapien\w*|bielsk\w*)\s*[:=-]?\s*(\d{1,3})\b(?:\s*szt\w*\.?)?/);
    if (!m) break;
    const [n, s] = /^\d/.test(m[1]) ? [Number(m[1]), salonZ(m[2])] : [Number(m[2]), salonZ(m[1])];
    if (s) w.stan = { ...w.stan, [s]: n };
  }
  if ((m = usun(/\bwag[ai]\w*\s*[:=]?\s*(\d{1,3})\s*(?:g|gr|gram\w*)?\b/)) || (m = usun(/\b(\d{1,3})\s*(?:g|gr|gram\w*)\b/))) {
    const g = Number(m[1]);
    if (g >= 3 && g <= 150) w.waga = g;
  }
  if ((m = usun(/\b(?:bez\s+nowosci|nie\s+nowosc\w*|nowosc\s*[:=]?\s*nie|zdejmij\s+nowosc\w*)\b/))) w.nowosc = false;
  else if ((m = usun(/\b(?:nowosc\w*|nowa\s+kolekcj\w*|new\s+in|novita)\b(?:\s*[:=]?\s*tak)?/))) w.nowosc = true;
  if ((m = usun(/\b(?:okulary\s+)?(?:przeciwslon\w*|slonecz\w*|sunglass\w*|da\s+sole)\b/))) w.typ = "przeciwsloneczne";
  if ((m = usun(/\b(?:korekcyjn\w*|optyczn\w*|optical|da\s+vista)\b/))) w.typ = "korekcyjne";
  if ((m = usun(/\b(?:damsk\w*|women|donna)\b/))) w.dla = "damskie";
  if ((m = usun(/\b(?:mesk\w*|men|uomo)\b/))) w.dla = "meskie";
  if ((m = usun(/\bunisex\b/))) w.dla = "unisex";
  if ((m = znajdz(/\b(?:tytan\w*|titan\w*)\b/))) {
    w.material = "metal";
    w.tytan = true;
  }
  if ((m = znajdz(/\b(?:metal\w*|metallo|drut\w*)\b/))) w.material = "metal";
  if ((m = znajdz(/\b(?:acetat\w*|octan\w*|acetate|acetato|plastik\w*)\b/))) w.material = "acetat";
  m = usun(/\b(?:cena|za|price|prezzo)\s*[:=]?\s*(\d{1,3}(?:[  .]\d{3})+|\d{2,6})(?:[,.]\d{1,2})?\s*(?:zl|pln)?\b/) ?? usun(/\b(\d{1,3}(?:[  .]\d{3})+|\d{2,6})(?:[,.]\d{1,2})?\s*(?:zl|pln|zloty)\b/);
  if (m) {
    const c = Number(m[1].replace(/[  .]/g, ""));
    if (c >= 1 && c <= 200_000) w.cena = c;
  } else if (karta && /^\s*\d{2,6}\s*$/.test(p)) {
    w.cena = Number(p.trim());
    t = "";
    cos = true;
  }

  /* nazwa: tylko z pierwszego kawałka podpisu pod zdjęciem, po zdjęciu "nowa", "dodaj oprawkę" i liczb */
  if (pierwszy && !karta) {
    const n = t
      .replace(/^\s*(?:dodaj(?:\s+mi)?|nowe?[ayą]?|nowość|nowosc|oprawk[aęeiy]|okulary|model|proszę|prosze|please)(?![\p{L}\d])[\s:,-]*/iu, "")
      .replace(/^\s*(?:now[aąey]|oprawk[aęeiy]|okulary)(?![\p{L}\d])[\s:,-]*/iu, "")
      .replace(/^\s*(?:now[aąey]|oprawk[aęeiy]|okulary)(?![\p{L}\d])[\s:,-]*/iu, "")
      .replace(/[\s,.;:–—-]+$/g, "")
      .replace(/^[\s,.;:–—-]+/g, "")
      .replace(/\s{2,}/g, " ")
      .trim();
    if (n.length >= 2 && n.length <= 50 && /\p{L}/u.test(n) && !/^\d/.test(n)) {
      w.nazwa = n.charAt(0).toUpperCase() + n.slice(1);
      cos = true;
      /* "Okrągłe tytanowe 590": liczba na końcu to cena, jeśli podpis nie poda jej inaczej (zPodpisu rozstrzyga na końcu).
         Tylko 2-3 cyfry: cztery to częściej model ("Ray-Ban 3025") niż cena, a cenę 1290 właściciel pisze zwykle z "zł";
         bez ceny karta i tak o nią zapyta, a zła cena łatwo przeszłaby niezauważona */
      const k = /^(.*[\p{L}].*?)\s+(\d{2,3})$/u.exec(w.nazwa);
      if (k && w.cena === undefined && Number(k[2]) >= 20) ctx.cenaWNazwie = { nazwa: k[1].trim(), cena: Number(k[2]) };
    }
  }
  return cos;
}

export function zPodpisu(tekst: string, karta = false): ZPodpisu {
  const w: ZPodpisu = { reszta: [] };
  const caly = tekst.trim().slice(0, 1000);
  if (!caly) return w;
  /* "opis: ..." i "nazwa: ..." biorą resztę wiersza (opis może mieć przecinki) */
  const linie: string[] = [];
  for (const l of caly.split(/\n+/)) {
    const o = /^\s*(opis|description|descrizione)\s*[:=-]\s*(.+)$/i.exec(l);
    const n = /^\s*(nazwa|name|nome)\s*[:=-]\s*(.+)$/i.exec(l);
    if (o) w.opis = o[2].trim().slice(0, 400);
    else if (n) w.nazwa = n[2].trim().replace(/\s{2,}/g, " ").slice(0, 60);
    else linie.push(l);
  }
  const kawalki = linie.join(", ").split(/\s*[,;]\s+|\s*;\s*|\n/).filter((x) => x.trim().length);
  const ctx: { cenaWNazwie?: { nazwa: string; cena: number } } = {};
  kawalki.forEach((k, i) => {
    if (!kawalek(k, w, karta, i === 0 && !w.nazwa, ctx)) w.reszta.push(k.trim());
  });
  if (ctx.cenaWNazwie && w.cena === undefined && ctx.cenaWNazwie.nazwa.length >= 2) {
    w.cena = ctx.cenaWNazwie.cena;
    w.nazwa = ctx.cenaWNazwie.nazwa;
  }
  return w;
}

/** Czy wiadomość to prośba o dodanie oprawki ("dodaj oprawkę", "nowa oprawka ..."), także bez zdjęcia. */
export const czyDodawanie = (tekst: string) => /^\s*(dodaj\s+(now[aąey]\s+)?(oprawk|okular|model)|now[aey]\s+(oprawk|okular)|add\s+(a\s+)?(new\s+)?frame|aggiungi\s+(una\s+)?montatura)/i.test(plasko(tekst));
