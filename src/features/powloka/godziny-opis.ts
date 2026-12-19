import type { Salon } from "@/server/typy";

/*
 * Godziny salonu skrótem: kolejne dni z tymi samymi godzinami łączą się w jeden wiersz.
 * [{ dni: "pn.–pt.", godziny: "9:00–17:00" }, { dni: "sob.", godziny: "9:00–13:00" }, { dni: "nd.", godziny: null }]
 * Czysta funkcja (stopka na serwerze, lupa w przeglądarce). dni = "pn.|wt.|...|nd." ze słownika powłoki.
 */
export type WierszGodzin = { dni: string; godziny: string | null; od?: string; do?: string };

export const godzina = (g: string) => g.replace(/^0(\d)/, "$1");

export function godzinyOpis(salon: Pick<Salon, "godziny">, nazwyDni: string): WierszGodzin[] {
  const dni = nazwyDni.split("|");
  const w: WierszGodzin[] = [];
  let i = 0;
  while (i < 7) {
    const g = salon.godziny[i];
    let j = i;
    while (j + 1 < 7) {
      const n = salon.godziny[j + 1];
      if ((n === null && g === null) || (n && g && n.od === g.od && n.do === g.do)) j++;
      else break;
    }
    w.push({
      dni: i === j ? dni[i] : `${dni[i]}–${dni[j]}`,
      godziny: g ? `${godzina(g.od)}–${godzina(g.do)}` : null,
      od: g ? godzina(g.od) : undefined,
      do: g ? godzina(g.do) : undefined,
    });
    i = j + 1;
  }
  return w;
}

/** "tel:+48512008869" z "512 008 869" */
export function hrefTelefonu(numer: string): string {
  const c = numer.replace(/[^\d+]/g, "");
  return `tel:${c.startsWith("+") ? c : "+48" + c}`;
}
