import type { SalonId } from "@/lib/typy-wspolne";

/*
 * Import klientów ze starego programu (czysty plik: przeglądarka czyta plik i mapuje kolumny, serwer sprawdza i zapisuje).
 * Przeglądarka: wczytajBajty -> parseCSV / parseVCF -> zgadnij (mapa kolumn) -> wierszeDoWyslania.
 * Serwer: sprawdzImport(wiersze, istniejący klienci) = próba na sucho, ten sam wynik przy zapisie.
 * Zgód nigdy nie zaznaczamy za klienta: zgoda na kontakt tylko z kolumny ze zgodą, zgoda na dane o wzroku nigdy z importu.
 */
export const EMAIL = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

/** polski numer: 9 cyfr, bez 0048 / 48 / 0 z przodu -> "601 204 118"; zły -> null */
export function telNorm(s: unknown): string | null {
  let d = String(s ?? "").replace(/\D/g, "");
  if (d.startsWith("0048")) d = d.slice(4);
  else if (d.length === 11 && d.startsWith("48")) d = d.slice(2);
  else if (d.length === 10 && d.startsWith("0")) d = d.slice(1);
  return d.length === 9 ? d.replace(/(\d{3})(\d{3})(\d{3})/, "$1 $2 $3") : null;
}
export const cyfry = (s: string) => s.replace(/\D/g, "");

export const bo = (s: unknown) =>
  String(s ?? "")
    .toLowerCase()
    .replace(/ł/g, "l")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");

export const POLA = [
  ["pomin", "Pomiń"],
  ["imie", "Imię"],
  ["nazwisko", "Nazwisko"],
  ["pelne", "Imię i nazwisko"],
  ["pelneN", "Nazwisko i imię"],
  ["tel", "Telefon"],
  ["email", "E-mail"],
  ["ostatnia", "Ostatnia wizyta"],
  ["notatka", "Notatka"],
  ["salon", "Salon"],
  ["zgoda", "Zgoda na kontakt"],
] as const;
export type Pole = (typeof POLA)[number][0];

export function zgadnij(h: string): Pole {
  const x = bo(h).trim();
  if (/nazwisko i imi|nazwisko, imi/.test(x)) return "pelneN";
  if (/imie i nazw|imie, nazw|klient|osoba|full ?name|^nazwa/.test(x)) return "pelne";
  if (/^imi|first/.test(x)) return "imie";
  if (/nazwis|last|surname/.test(x)) return "nazwisko";
  if (/tel|kom[oó]r|phone|gsm|mobile/.test(x)) return "tel";
  if (/mail/.test(x)) return "email";
  if (/wizyt|ostatn|badani|data/.test(x)) return "ostatnia";
  if (/uwag|notat|opis|note|koment/.test(x)) return "notatka";
  if (/salon|oddzia|sklep|punkt/.test(x)) return "salon";
  if (/zgod|rodo|marketing|sms/.test(x)) return "zgoda";
  return "pomin";
}

export function parseCSV(t: string): string[][] {
  t = t.replace(/^﻿/, "");
  const l1 = t.split(/\r?\n/).find((l) => l.trim()) || "";
  const sep = [";", ",", "\t", "|"].map((s) => [s, l1.split(s).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const R: string[][] = [];
  let w: string[] = [],
    p = "",
    q = false;
  const wiersz = () => {
    w.push(p);
    p = "";
    if (w.some((x) => x.trim())) R.push(w.map((x) => x.trim()));
    w = [];
  };
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) {
      if (c === '"') {
        if (t[i + 1] === '"') {
          p += '"';
          i++;
        } else q = false;
      } else p += c;
    } else if (c === '"' && !p.trim()) q = true;
    else if (c === sep) {
      w.push(p);
      p = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && t[i + 1] === "\n") i++;
      wiersz();
    } else p += c;
  }
  wiersz();
  const n = Math.max(0, ...R.map((r) => r.length));
  return R.map((r) => r.concat(Array(n - r.length).fill("")));
}

export function parseVCF(t: string): string[][] {
  const R: string[][] = [["Imię i nazwisko", "Telefon", "E-mail", "Notatka"]];
  t.replace(/\r?\n[ \t]/g, "")
    .split(/BEGIN:VCARD/i)
    .slice(1)
    .forEach((b) => {
      const g = (k: string) => {
        const m = new RegExp("^(?:item\\d+\\.)?" + k + "(?:;[^:\\n]*)?:(.*)$", "im").exec(b);
        return m ? m[1].trim() : "";
      };
      let fn = g("FN");
      if (!fn) {
        const n = g("N").split(";");
        fn = [n[1], n[0]].filter(Boolean).join(" ");
      }
      R.push([fn.replace(/\\,/g, ","), g("TEL"), g("EMAIL"), g("NOTE").replace(/\\n/g, " ")]);
    });
  return R;
}

/** Bajty pliku -> tekst (UTF-8, a gdy się nie da: Windows-1250 ze starych programów) albo komunikat o Excelu. */
export function wczytajBajty(b: Uint8Array, nazwa: string): { tekst: string } | { blad: string } {
  if (/\.xlsx?$/i.test(nazwa) || (b[0] === 0x50 && b[1] === 0x4b) || (b[0] === 0xd0 && b[1] === 0xcf))
    return { blad: "To plik Excela. Otwórz go w Excelu, wybierz Plik, Zapisz jako i typ „CSV UTF-8”, a potem wczytaj ten plik tutaj." };
  try {
    return { tekst: new TextDecoder("utf-8", { fatal: true }).decode(b) };
  } catch {
    return { tekst: new TextDecoder("windows-1250").decode(b) };
  }
}

export type Wczytane = { wiersze: string[][]; nag: boolean; mapa: Pole[] };
export function rozpoznaj(t: string): Wczytane | { blad: string } {
  const vcf = /BEGIN:VCARD/i.test(t);
  const w = vcf ? parseVCF(t) : parseCSV(t);
  if (w.length < 1 || (w.length === 1 && !vcf)) return { blad: "Nie widzę tu wierszy z klientami. Sprawdź, czy to dobry plik." };
  const nag = w[0].some((c) => zgadnij(c) !== "pomin") && !w[0].some((c) => telNorm(c) || EMAIL.test(c));
  let mapa: Pole[] = w[0].map((c) => (nag ? zgadnij(c) : "pomin"));
  if (!nag) {
    mapa = w[0].map((_, j) => {
      const kol = w.map((r) => r[j] || "");
      return kol.filter((c) => telNorm(c)).length > kol.length / 2 ? "tel" : kol.filter((c) => /@/.test(c)).length > kol.length / 2 ? "email" : "pomin";
    });
    const i = mapa.indexOf("pomin");
    if (i >= 0) mapa[i] = "pelne";
  }
  return { wiersze: w, nag, mapa };
}

/** wiersz po mapowaniu kolumn: surowe wartości (serwer je sprawdza i poprawia) */
export type WierszImportu = Partial<Record<Exclude<Pole, "pomin">, string>> & { wiersz: number };

export function wierszeDoWyslania(w: Wczytane): WierszImportu[] {
  const rows = w.nag ? w.wiersze.slice(1) : w.wiersze;
  return rows.map((r, i) => {
    const v: WierszImportu = { wiersz: i + (w.nag ? 2 : 1) };
    w.mapa.forEach((p, j) => {
      const c = (r[j] || "").trim();
      if (p !== "pomin" && c) v[p] = v[p] ? `${v[p]} ${c}` : c;
    });
    return v;
  });
}

const p2 = (n: number | string) => String(n).padStart(2, "0");
export const nazwaLadna = (s: unknown) => {
  const t = String(s || "")
    .trim()
    .replace(/\s+/g, " ");
  return t && t === t.toUpperCase() ? t.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_m, a: string, b: string) => a + b.toUpperCase()) : t;
};
export const dataNorm = (s: unknown) => {
  const t = String(s || "").trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t);
  if (m) return `${m[1]}-${p2(m[2])}-${p2(m[3])}`;
  m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})/.exec(t);
  return m ? `${m[3]}-${p2(m[2])}-${p2(m[1])}` : null;
};

export type Rekord = {
  imie: string;
  nazwisko: string;
  telefon: string;
  email: string;
  notatka: string;
  ostatnia: string | null;
  salon: SalonId;
  zgodaKontakt: boolean;
  wiersz: number;
};
export type KlientDoPorownania = { id: string; imie: string; nazwisko: string; telefon: string; email: string };
export type WynikImportu = {
  nowi: Rekord[];
  laczone: { rec: Rekord; id: string; kto: string; po: string }[];
  bledy: (Rekord & { problemy: string[] })[];
  powtorki: number;
};

export const pasuje = (k: { telefon: string; email: string }, x: { telefon: string; email: string }) =>
  (!!x.telefon && !!k.telefon && cyfry(k.telefon) === cyfry(x.telefon)) || (!!x.email && !!k.email && k.email.toLowerCase() === x.email.toLowerCase());

/** Próba na sucho: nowi, połączenia z istniejącymi kartami, powtórki w pliku, wiersze z błędami. */
export function sprawdzImport(wiersze: WierszImportu[], istniejacy: KlientDoPorownania[], bledne: "bez" | "pomin", salonDomyslny: SalonId): WynikImportu {
  const out: WynikImportu = { nowi: [], laczone: [], bledy: [], powtorki: 0 };
  const wP = new Map<string, Rekord>();
  const klucze = (r: Rekord) => [r.telefon && "t" + cyfry(r.telefon), r.email && "e" + r.email].filter(Boolean) as string[];
  for (const v of wiersze) {
    let imie = nazwaLadna(v.imie),
      nazwisko = nazwaLadna(v.nazwisko);
    const pe = nazwaLadna(v.pelne || v.pelneN || "")
      .split(" ")
      .filter(Boolean);
    if (pe.length && !imie && !nazwisko) {
      if (v.pelneN) {
        nazwisko = pe.shift() || "";
        imie = pe.join(" ");
      } else {
        imie = pe.shift() || "";
        nazwisko = pe.join(" ");
      }
    }
    const tel = v.tel ? telNorm(v.tel) : "",
      em = (v.email || "").toLowerCase().trim(),
      pr: string[] = [],
      notki: string[] = [];
    if (v.tel && !tel) {
      pr.push(`telefon „${v.tel}” ma złą liczbę cyfr`);
      notki.push(`Telefon z importu do sprawdzenia: ${v.tel}`);
    }
    if (em && !EMAIL.test(em)) {
      pr.push(`e-mail „${em}” jest niepełny`);
      notki.push(`E-mail z importu do sprawdzenia: ${em}`);
    }
    if (!imie && !nazwisko) pr.push("brak imienia i nazwiska");
    const sal = bo(v.salon);
    const rec: Rekord = {
      imie: imie.slice(0, 80),
      nazwisko: nazwisko.slice(0, 80),
      telefon: tel || "",
      email: EMAIL.test(em) ? em.slice(0, 200) : "",
      notatka: [v.notatka, ...notki].filter(Boolean).join(". ").slice(0, 500),
      ostatnia: dataNorm(v.ostatnia),
      salon: /biel|wapien/.test(sal) ? "wapienica" : /skocz/.test(sal) ? "skoczow" : salonDomyslny,
      zgodaKontakt: /^(tak|t|1|yes|y|x|zgoda)$/.test(bo(v.zgoda).trim()),
      wiersz: v.wiersz,
    };
    if (pr.length) {
      out.bledy.push({ ...rec, problemy: pr });
      if ((!imie && !nazwisko) || bledne === "pomin") continue;
    }
    const kl = klucze(rec),
      juz = istniejacy.find((k) => pasuje(k, rec));
    if (juz) {
      out.laczone.push({ rec, id: juz.id, kto: `${juz.imie} ${juz.nazwisko}`.trim(), po: juz.telefon && rec.telefon && cyfry(juz.telefon) === cyfry(rec.telefon) ? "ten sam telefon" : "ten sam e-mail" });
      continue;
    }
    const dup = kl.map((x) => wP.get(x)).find(Boolean);
    if (dup) {
      if (!dup.imie && rec.imie) dup.imie = rec.imie;
      if (!dup.nazwisko && rec.nazwisko) dup.nazwisko = rec.nazwisko;
      if (!dup.telefon && rec.telefon) dup.telefon = rec.telefon;
      if (!dup.email && rec.email) dup.email = rec.email;
      if (!dup.ostatnia && rec.ostatnia) dup.ostatnia = rec.ostatnia;
      if (rec.notatka && !dup.notatka.includes(rec.notatka)) dup.notatka = [dup.notatka, rec.notatka].filter(Boolean).join(". ").slice(0, 500);
      dup.zgodaKontakt = dup.zgodaKontakt || rec.zgodaKontakt;
      out.powtorki++;
      kl.forEach((x) => wP.set(x, dup));
      continue;
    }
    out.nowi.push(rec);
    kl.forEach((x) => wP.set(x, rec));
  }
  return out;
}

export const PRZYKLAD = `Nazwisko i imię;Telefon komórkowy;E-mail;Ostatnia wizyta;Uwagi;Zgoda SMS
KOWALCZYK ANNA;601-204-118;anna.kowalczyk@example.com;02.11.2026;;tak
Nowicka Teresa;+48 604 556 201;t.nowicka@example.com;14.10.2026;Szkła progresywne;tak
Grzybek Stanisław;33 853 12 40;;30.06.2025;Telefon stacjonarny;nie
Wieczorek Halina;698 220 13;halina.w@example;08.03.2026;;tak
Bury Mateusz;0048 517 330 994;mateusz.bury@example.com;21.09.2026;Soczewki toryczne;tak
Gajdzica Renata;663 908 117;renata.g@example.com;01.12.2024;;
Kubiczek Adam;692 001 455;;19.07.2026;Odbiera w Bielsku;nie
Nowicka Teresa;604556201;;14.10.2026;;tak
Tomica Irena;509 776 302;irena.tomica@example.com;27.01.2026;Okulary do pracy;tak
Chrapek Józef;;;11.05.2023;;
Polok Beata;785 641 029;beata.polok@example.com;03.12.2026;;tak
Śliwka Dariusz;600 212 780;d.sliwka@example.com;15.08.2026;;nie`;
