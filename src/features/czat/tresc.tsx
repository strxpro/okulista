import type { ReactNode } from "react";

/*
 * Tekst odpowiedzi asystenta jako węzły Reacta (bez innerHTML): akapity, nowe linie, punkty "• ",
 * **pogrubienie** i polskie numery telefonów jako linki tel:.
 */
const WZOR = /\*\*(.+?)\*\*|(\+48\s?)?\b(5\d{2})[ -]?(\d{3})[ -]?(\d{3})\b/g;

function wLinii(linia: string, klucz: string): ReactNode[] {
  const out: ReactNode[] = [];
  let i = 0,
    n = 0;
  for (const m of linia.matchAll(WZOR)) {
    const p = m.index ?? 0;
    if (p > i) out.push(linia.slice(i, p));
    if (m[1] !== undefined) out.push(<b key={`${klucz}b${n++}`}>{m[1]}</b>);
    else {
      const nr = `${m[3]}${m[4]}${m[5]}`;
      out.push(
        <a key={`${klucz}t${n++}`} href={`tel:+48${nr}`}>
          {`${m[3]} ${m[4]} ${m[5]}`}
        </a>,
      );
    }
    i = p + m[0].length;
  }
  if (i < linia.length) out.push(linia.slice(i));
  return out;
}

export function Tresc({ tekst }: { tekst: string }) {
  const akapity = tekst
    .replace(/(^|\n)\s*[-*•]\s+/g, "$1• ")
    .split(/\n{2,}/)
    .filter((a) => a.trim());
  return (
    <>
      {akapity.map((a, i) => {
        const linie = a.split("\n");
        return (
          <p key={i}>
            {linie.map((l, j) => (
              <span key={j}>
                {j > 0 && <br />}
                {wLinii(l, `${i}-${j}-`)}
              </span>
            ))}
          </p>
        );
      })}
    </>
  );
}
