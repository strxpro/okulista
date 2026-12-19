"use client";

import { useEffect, useId, useLayoutEffect, useRef, type CSSProperties, type PointerEvent as RPointerEvent, type KeyboardEvent as RKeyboardEvent } from "react";
import { slowaOprawek } from "@/i18n/oprawki";
import { useJezyk } from "@/i18n/klient";
import { t, zl } from "@/i18n/slownik";
import { ZmienTekst } from "@/components/ui/zmien-tekst";
import { clamp, czyMniejRuchu, EXPO } from "@/lib/ruch";
import { cn } from "@/lib/utils";
import { KROK, type Dla, type Filtr, type Granice, type Material, type Rodzaj } from "./dane";

/*
 * Pola filtrów: grupy (w grupie "lub", między grupami "i") i cena z histogramem (słupki z popularności, nigdy zerowe,
 * klik wybiera przedział, przeciąganie rozciąga zakres) z dwoma uchwytami, także z klawiatury. Te same pola stoją
 * w panelu na komputerze (filtry.tsx) i w arkuszu na telefonie (filtry-telefon.tsx).
 */
export function przelacz<T>(lista: T[], v: T): T[] {
  return lista.includes(v) ? lista.filter((x) => x !== v) : [...lista, v];
}

/* podpis "najczęściej wybierane" dokładnie pod szczytem, ale nigdy na cenach z brzegów */
function ustawSzczyt(sk: HTMLElement | null, pop: number[]) {
  const q = sk?.querySelector<HTMLElement>(".op-f-szczyt");
  if (!sk || !q || !sk.clientWidth || !pop.length) return;
  const a = sk.firstElementChild as HTMLElement,
    b = sk.lastElementChild as HTMLElement,
    cw = sk.clientWidth,
    lw = q.offsetWidth,
    c = ((pop.indexOf(Math.max(...pop)) + 0.5) / pop.length) * cw;
  q.style.left = `${Math.min(Math.max(c, a.offsetWidth + 10 + lw / 2), cw - b.offsetWidth - 10 - lw / 2)}px`;
}

export function PolaFiltrow({
  filtr,
  granice: g,
  pop,
  otwarty,
  onZmien,
  onPodskok,
}: {
  filtr: Filtr;
  granice: Granice;
  pop: number[];
  /** pola właśnie się pokazały: słupki rosną, a podpis szuka swojego miejsca */
  otwarty: boolean;
  onZmien(f: Filtr): void;
  /** skończona zmiana (na komputerze podskakuje wtedy lupa) */
  onPodskok?(): void;
}) {
  const jezyk = useJezyk();
  const s = t(slowaOprawek, jezyk);
  const uid = useId();
  const hist = useRef<HTMLDivElement>(null);
  const skala = useRef<HTMLDivElement>(null);
  const filtrRef = useRef(filtr);
  const popRef = useRef(pop);
  useLayoutEffect(() => {
    filtrRef.current = filtr;
    popRef.current = pop;
  }, [filtr, pop]);
  const kub = pop.length;

  /* po otwarciu: słupki rosną po kolei, podpis "najczęściej wybierane" staje pod szczytem */
  useLayoutEffect(() => {
    if (!otwarty) return;
    const rozmiar = () => ustawSzczyt(skala.current, popRef.current);
    rozmiar();
    if (!czyMniejRuchu())
      hist.current?.querySelectorAll("i").forEach((q, j) =>
        q.animate([{ transform: "scaleY(0)" }, { transform: "scaleY(1)" }], { duration: 760, delay: 220 + j * 22, easing: EXPO, fill: "backwards" }),
      );
    addEventListener("resize", rozmiar);
    return () => removeEventListener("resize", rozmiar);
  }, [otwarty]);
  useEffect(() => {
    if (otwarty) ustawSzczyt(skala.current, pop);
  }, [otwarty, pop]);

  /* ---- zakres ceny ---- */
  const ustawCene = (od: number, d: number) => {
    const f = filtrRef.current;
    od = clamp(Math.round((od - g.min) / KROK) * KROK + g.min, g.min, g.max - KROK);
    d = clamp(Math.round((d - g.min) / KROK) * KROK + g.min, od + KROK, g.max);
    if (od === f.od && d === f.do) return;
    const nowy = { ...f, od, do: d };
    filtrRef.current = nowy;
    onZmien(nowy);
  };
  const ulamek = (x: number) => {
    const r = hist.current?.getBoundingClientRect();
    return r ? clamp((x - r.left) / r.width) : 0;
  };
  const ciag = useRef<{ u?: "od" | "do"; j0?: number; ruch?: boolean; bylo?: boolean } | null>(null);
  const wDol = (e: RPointerEvent<HTMLDivElement>) => {
    const t = e.target as Element;
    const h = t.closest(".op-f-hist"),
      u = t.closest<HTMLElement>(".op-f-u");
    if (!h && !u) return;
    e.preventDefault();
    try {
      (h ?? u)?.setPointerCapture(e.pointerId);
    } catch {
      /* wskaźnik już zniknął */
    }
    if (u) {
      ciag.current = { u: u.dataset.u as "od" | "do" };
      u.focus({ preventScroll: true });
      return;
    }
    const f = filtrRef.current;
    const j = Math.min(kub - 1, Math.floor(ulamek(e.clientX) * kub));
    ciag.current = { j0: j, ruch: false, bylo: f.od === g.min + j * KROK && f.do === g.min + (j + 1) * KROK };
    ustawCene(g.min + j * KROK, g.min + (j + 1) * KROK);
  };
  const wRuchu = (e: RPointerEvent<HTMLDivElement>) => {
    const c = ciag.current;
    if (!c) return;
    const f = filtrRef.current,
      q = ulamek(e.clientX);
    if (c.u) {
      const v = g.min + Math.round(q * kub) * KROK;
      if (c.u === "od") ustawCene(Math.min(v, f.do - KROK), f.do);
      else ustawCene(f.od, Math.max(v, f.od + KROK));
      return;
    }
    const j = Math.min(kub - 1, Math.floor(q * kub));
    if (j !== c.j0) c.ruch = true;
    const j0 = c.j0 ?? j;
    ustawCene(g.min + Math.min(j, j0) * KROK, g.min + (Math.max(j, j0) + 1) * KROK);
  };
  const wGore = () => {
    const c = ciag.current;
    if (c && !c.u && !c.ruch && c.bylo) {
      const nowy = { ...filtrRef.current, od: g.min, do: g.max };
      filtrRef.current = nowy;
      onZmien(nowy);
    }
    if (c) onPodskok?.();
    ciag.current = null;
  };
  const klawiszUchwytu = (e: RKeyboardEvent<HTMLSpanElement>, ktory: "od" | "do") => {
    const k = ({ ArrowLeft: -KROK, ArrowDown: -KROK, ArrowRight: KROK, ArrowUp: KROK, PageDown: -2 * KROK, PageUp: 2 * KROK } as Record<string, number>)[e.key];
    const f = filtrRef.current;
    const od = ktory === "od";
    let v = od ? f.od : f.do;
    if (k) v += k;
    else if (e.key === "Home") v = od ? g.min : f.od + KROK;
    else if (e.key === "End") v = od ? f.do - KROK : g.max;
    else return;
    e.preventDefault();
    if (od) ustawCene(Math.min(v, f.do - KROK), f.do);
    else ustawCene(f.od, Math.max(v, f.od + KROK));
  };

  const a = (filtr.od - g.min) / (g.max - g.min),
    b = (filtr.do - g.min) / (g.max - g.min);
  const bezZl = (v: number) => zl(v).replace(/\s*zł$/, "");
  const grupy: { k: "rodzaj" | "dla" | "material" | "nowosc"; t: string; v: { v: string; t: string; on: boolean; klik: () => Filtr }[] }[] = [
    {
      k: "rodzaj",
      t: s.grupa.rodzaj,
      v: (["korekcyjne", "przeciwsloneczne"] as Rodzaj[]).map((v) => ({ v, t: s.chip[v], on: filtr.rodzaj.includes(v), klik: () => ({ ...filtr, rodzaj: przelacz(filtr.rodzaj, v) }) })),
    },
    {
      k: "dla",
      t: s.grupa.dla,
      v: (["damskie", "meskie", "unisex"] as Dla[]).map((v) => ({ v, t: s.chip[v], on: filtr.dla.includes(v), klik: () => ({ ...filtr, dla: przelacz(filtr.dla, v) }) })),
    },
    {
      k: "material",
      t: s.grupa.material,
      v: (["metal", "acetat"] as Material[]).map((v) => ({ v, t: s.chip[v], on: filtr.material.includes(v), klik: () => ({ ...filtr, material: przelacz(filtr.material, v) }) })),
    },
    { k: "nowosc", t: s.grupa.nowosci, v: [{ v: "1", t: s.chip.tylkoNowosci, on: filtr.nowosc, klik: () => ({ ...filtr, nowosc: !filtr.nowosc }) }] },
  ];

  return (
    <div className="op-f-grupy">
      {grupy.map((gr) => (
        <div key={gr.k} className="op-f-gr" role="group" aria-labelledby={`${uid}-${gr.k}`}>
          <p className="op-f-et" id={`${uid}-${gr.k}`}>
            {gr.t}
          </p>
          <div className="op-f-ch">
            {gr.v.map((v) => (
              <button
                key={v.v}
                type="button"
                className="op-chip"
                aria-pressed={v.on}
                onClick={() => {
                  onZmien(v.klik());
                  onPodskok?.();
                }}
              >
                {v.t}
              </button>
            ))}
          </div>
        </div>
      ))}
      <div className="op-f-gr op-f-gr-cena" role="group" aria-labelledby={`${uid}-cena`}>
        <p className="op-f-et" id={`${uid}-cena`}>
          {s.grupa.cena}
          <ZmienTekst className="op-f-zakr" tekst={s.zakres(bezZl(filtr.od), zl(filtr.do))} />
        </p>
        <div className="op-f-cena" onPointerDown={wDol} onPointerMove={wRuchu} onPointerUp={wGore} onPointerCancel={() => (ciag.current = null)}>
          <div ref={hist} className="op-f-hist" aria-hidden="true">
            {pop.map((h, j) => (
              <i key={j} className={cn(g.min + j * KROK >= filtr.od && g.min + (j + 1) * KROK <= filtr.do && "w")} style={{ "--h": h.toFixed(3) } as CSSProperties} />
            ))}
          </div>
          <div className="op-f-tor" style={{ "--a": a, "--b": b } as CSSProperties}>
            <i className="op-f-zak" />
            {(["od", "do"] as const).map((u) => (
              <span
                key={u}
                className="op-f-u"
                role="slider"
                tabIndex={0}
                data-u={u}
                aria-label={u === "od" ? s.cenaOd : s.cenaDo}
                aria-valuemin={g.min}
                aria-valuemax={g.max}
                aria-valuenow={u === "od" ? filtr.od : filtr.do}
                aria-valuetext={zl(u === "od" ? filtr.od : filtr.do)}
                onKeyDown={(e) => klawiszUchwytu(e, u)}
                onKeyUp={(e) => {
                  if (e.key.startsWith("Arrow") || e.key.startsWith("Page") || e.key === "Home" || e.key === "End") onPodskok?.();
                }}
              />
            ))}
          </div>
          <div ref={skala} className="op-f-skala" aria-hidden="true">
            <span>{zl(g.min)}</span>
            <span className="op-f-szczyt">{s.najczesciej}</span>
            <span>{zl(g.max)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
