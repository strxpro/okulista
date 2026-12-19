"use client";

import { useEffect, useState, useRef, type CSSProperties, type PointerEvent as ZdarzenieWskaznika } from "react";
import { zdjecieOpakowania } from "./opakowania";
import Image from "next/image";
import { Ikona } from "@/components/ui/ikony";
import { ZmienTekst } from "@/components/ui/zmien-tekst";
import { useSlowa } from "@/i18n/klient";
import { slowaSoczewek } from "@/i18n/soczewki";
import { useWidoczny } from "@/lib/hooki";
import { clamp, czyMniejRuchu, czyMyszka } from "@/lib/ruch";
import { producent, type Soczewka } from "./katalog";

/*
 * Pudełko soczewek w 3D (sześć ścian w CSS, własny neutralny projekt w barwie firmy, bez logotypów i wzorów producenta).
 * Unosi się, lekko patrzy za kursorem, daje się obracać palcem i myszą, a po chwili wraca przodem. Światło na ścianach
 * liczy się z obrotu. Wymiary zależą od liczby soczewek w środku. Etykieta zmienia się razem z wyborem.
 * Gdy salon doda własne zdjęcie (pole `zdjecie` pozycji w magazynie), zamiast pudełka widać zdjęcie.
 * Bez soczewek (pytanie o inne) stoi neutralne pudełko "Twoje soczewki, na zamówienie", bez mocy i bez liczby sztuk.
 */
const NEUTRALNE = { barwa: "#8b877e", ciemna: "#5d5a53" } as const;
const YAW = -27,
  PITCH = -13;
const WYMIARY: Record<number, [w: number, h: number, d: number]> = { 6: [300, 186, 84], 30: [300, 206, 132], 90: [306, 246, 196] };
const SCIANY = [
  ["przod", 0, 0, 1],
  ["tyl", 0, 0, -1],
  ["prawa", 1, 0, 0],
  ["lewa", -1, 0, 0],
  ["gora", 0, -1, 0],
  ["dol", 0, 1, 0],
] as const;
/* światło: z lewej, z góry, od widza */
const SW = [-0.36, -0.6, 0.72] as const;

export type Etykieta = { prawe: string; lewe: string; bc: string; dia: string };

export function Pudelko({ soczewka: x, sztuk, ile, etykieta, zdjecie: wlasne }: { soczewka: Soczewka | null; sztuk: number; ile: number; etykieta: Etykieta; zdjecie?: string }) {
  const [bledy, setBledy] = useState<string[]>([]);
  const zdjecie = [wlasne, x && zdjecieOpakowania(x.id, sztuk)].find((url) => url && !bledy.includes(url));
  const s = useSlowa(slowaSoczewek);
  const { barwa, ciemna } = x ? producent(x.producent) : NEUTRALNE;
  const firma = x ? producent(x.producent).nazwa : "Optyka Dobner";
  const nazwa = x?.nazwa ?? s.twojeSoczewki;
  const klucz = x?.id ?? "";
  const scena = useRef<HTMLDivElement>(null);
  const bryla = useRef<HTMLDivElement>(null);
  const cien = useRef<HTMLDivElement>(null);
  const st = useRef({ yaw: YAW, pitch: PITCH, vy: 0, vp: 0, chwyt: false, cofnij: 0, zamiar: null as number | null, mx: 0, my: 0, t: 0 });
  const [w, h, d] = WYMIARY[sztuk] ?? WYMIARY[6];

  const rysuj = (yaw: number, pitch: number, y: number) => {
    const b = bryla.current;
    if (!b) return;
    b.style.transform = `translate3d(0,${y.toFixed(2)}px,0) rotateX(${pitch.toFixed(2)}deg) rotateY(${yaw.toFixed(2)}deg)`;
    const a = (yaw * Math.PI) / 180,
      q = (pitch * Math.PI) / 180;
    for (const el of b.querySelectorAll<HTMLElement>(":scope > .so-sciana")) {
      const n = SCIANY.find((z) => z[0] === el.dataset.s);
      if (!n) continue;
      const x1 = n[1] * Math.cos(a) + n[3] * Math.sin(a),
        z1 = -n[1] * Math.sin(a) + n[3] * Math.cos(a);
      const y2 = n[2] * Math.cos(q) - z1 * Math.sin(q),
        z2 = n[2] * Math.sin(q) + z1 * Math.cos(q);
      const m = x1 * SW[0] + y2 * SW[1] + z2 * SW[2];
      const c = el.lastElementChild as HTMLElement | null;
      if (c) c.style.opacity = clamp(0.36 - m * 0.46, 0, 0.42).toFixed(3);
    }
    if (cien.current) {
      cien.current.style.transform = `translateX(-50%) scale(${(1 - y * 0.006).toFixed(3)}, 1)`;
      cien.current.style.opacity = (0.82 + y * 0.016).toFixed(3);
    }
  };

  useWidoczny(scena, (t) => {
    const o = st.current;
    const dt = Math.min(0.05, o.t ? (t - o.t) / 1000 : 0.016);
    o.t = t;
    if (czyMniejRuchu()) {
      if (o.zamiar !== null) o.yaw = o.zamiar;
      o.zamiar = null;
      rysuj(o.yaw, o.pitch, 0);
      return;
    }
    if (!o.chwyt) {
      if (o.zamiar !== null && t < o.cofnij) {
        o.yaw += (o.zamiar - o.yaw) * (1 - Math.exp(-dt * 5));
        o.pitch += (PITCH - o.pitch) * (1 - Math.exp(-dt * 3));
      } else if (t < o.cofnij) {
        o.yaw += o.vy * dt;
        o.pitch = clamp(o.pitch + o.vp * dt, -42, 30);
        o.vy *= Math.exp(-dt * 2.6);
        o.vp *= Math.exp(-dt * 3.4);
      } else {
        o.zamiar = null;
        const cel = Math.round((o.yaw - YAW) / 360) * 360 + YAW + o.mx * 13 + Math.sin(t / 2900) * 2.2;
        o.yaw += (cel - o.yaw) * (1 - Math.exp(-dt * 3.2));
        o.pitch += (PITCH + o.my * -7 - o.pitch) * (1 - Math.exp(-dt * 3.2));
      }
    }
    rysuj(o.yaw, o.pitch, Math.sin(t / 1250) * 6);
  });

  /* kursor: cała strona delikatnie steruje obrotem, najmocniej nad sceną */
  useEffect(() => {
    if (!czyMyszka()) return;
    const ruch = (e: PointerEvent) => {
      const el = scena.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight) return;
      st.current.mx = clamp((e.clientX - r.left - r.width / 2) / (r.width * 0.9), -1, 1);
      st.current.my = clamp((e.clientY - r.top - r.height / 2) / (r.height * 0.9), -1, 1);
    };
    addEventListener("pointermove", ruch, { passive: true });
    return () => removeEventListener("pointermove", ruch);
  }, []);

  /* nowe soczewki: pudełko robi jeden pełny obrót i staje przodem */
  const poprzednia = useRef(klucz);
  useEffect(() => {
    if (poprzednia.current === klucz) return;
    poprzednia.current = klucz;
    if (czyMniejRuchu()) return;
    const o = st.current;
    o.yaw -= 300;
    o.cofnij = 0;
    o.zamiar = null;
  }, [klucz]);

  const ost = useRef({ x: 0, y: 0, t: 0 });
  const chwyc = (e: ZdarzenieWskaznika<HTMLDivElement>) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    Object.assign(st.current, { chwyt: true, vy: 0, vp: 0, zamiar: null });
    ost.current = { x: e.clientX, y: e.clientY, t: e.timeStamp };
  };
  const ciagnij = (e: ZdarzenieWskaznika<HTMLDivElement>) => {
    const o = st.current;
    if (!o.chwyt) return;
    const l = ost.current,
      dx = e.clientX - l.x,
      dy = e.clientY - l.y,
      dt = Math.max(8, e.timeStamp - l.t) / 1000;
    o.yaw += dx * 0.42;
    o.pitch = clamp(o.pitch - dy * 0.24, -42, 30);
    o.vy = clamp((dx * 0.42) / dt, -520, 520);
    o.vp = clamp((-dy * 0.24) / dt, -160, 160);
    ost.current = { x: e.clientX, y: e.clientY, t: e.timeStamp };
  };
  const pusc = () => {
    const o = st.current;
    if (!o.chwyt) return;
    o.chwyt = false;
    o.cofnij = performance.now() + 2600;
  };
  const obroc = () => {
    const o = st.current;
    o.zamiar = (o.zamiar ?? Math.round((o.yaw - YAW) / 90) * 90 + YAW) + 90;
    o.cofnij = performance.now() + 4200;
  };

  const tresc = (sciana: (typeof SCIANY)[number][0]) => {
    if (sciana === "przod")
      return (
        <>
          <i className="so-krag" />
          <span className="so-f-firma">{firma}</span>
          <span className="so-f-nazwa" data-dluga={nazwa.length > 24 ? "" : undefined}>
            {/* człon z łącznikiem (1-Day) nie łamie się w połowie */}
            {nazwa.split(" ").map((czlon, i) => (
              <span key={i}>
                {i ? " " : ""}
                <span>{czlon}</span>
              </span>
            ))}
          </span>
          {x ? (
            <>
              <span className="so-f-opis">
                <ZmienTekst tekst={s.soczewekW(sztuk)} />
                <br />
                {s.okresyOpis[x.okres]}
              </span>
              <span className="so-nalepka">
                <span>
                  <em>{s.p}</em> <ZmienTekst tekst={etykieta.prawe} />
                </span>
                <span>
                  <em>{s.l}</em> <ZmienTekst tekst={etykieta.lewe} />
                </span>
                <span className="so-nalepka-d">
                  BC <ZmienTekst tekst={etykieta.bc} /> DIA <ZmienTekst tekst={etykieta.dia} />
                </span>
              </span>
            </>
          ) : (
            <span className="so-f-opis">{s.naZamowienie}</span>
          )}
        </>
      );
    if (sciana === "tyl")
      return (
        <>
          <i className="so-krag" />
          <span className="so-f-firma">Optyka Dobner</span>
          <span className="so-f-tyl">{s.tylPudelka}</span>
        </>
      );
    if (sciana === "gora" || sciana === "dol") return null;
    return (
      <span className="so-f-bok">
        <b className="tab">{x ? sztuk : ""}</b>
        <span>{firma}</span>
      </span>
    );
  };

  return (
    <div
      ref={scena}
      className="so-scena"
      data-kursor-ciagnij={zdjecie ? undefined : ""}
      onPointerDown={zdjecie ? undefined : chwyc}
      onPointerMove={ciagnij}
      onPointerUp={pusc}
      onPointerCancel={pusc}
      style={{ "--barwa": barwa, "--ciemna": ciemna, "--W": w, "--H": h, "--D": d, "--skala": sztuk > 60 ? 0.72 : sztuk > 6 ? 0.9 : 1 } as CSSProperties}
    >
      {zdjecie ? (
        <Image key={zdjecie} referrerPolicy="no-referrer" unoptimized={zdjecie.startsWith("https://")} onError={() => setBledy((lista) => [...lista, zdjecie])} className="so-foto" src={zdjecie} alt={s.zdjecieOpis(nazwa)} width={900} height={620} sizes="(max-width: 940px) 90vw, 600px" draggable={false} />
      ) : (
        <div className="so-3d" role="img" aria-label={x ? s.pudelkoOpis(nazwa, `${s.p} ${etykieta.prawe}, ${s.l} ${etykieta.lewe}`, `${s.pudelek(ile)}, ${s.soczewekW(sztuk)}`) : `${nazwa}, ${s.naZamowienie}`}>
          <div ref={cien} className="so-cien" />
          <div ref={bryla} className="so-bryla" style={{ transform: `rotateX(${PITCH}deg) rotateY(${YAW}deg)` }}>
            {SCIANY.map(([n]) => (
              <div key={n} className="so-sciana" data-s={n}>
                {tresc(n)}
                <i className="so-cieniuj" />
              </div>
            ))}
          </div>
        </div>
      )}
      {/* liczba sztuk i podpis trzymają się pudełka: wąsko jeden blok tuż obok, szeroko liczba z boku, podpis pod spodem */}
      <div className="so-opis">
        <div className="so-ile tab" aria-hidden="true">
          <ZmienTekst tekst={x ? `${ile}×` : ""} />
        </div>
        {!zdjecie && (
          <p className="so-podpis">
            <button type="button" className="so-obroc" onClick={obroc} aria-label={s.obrot} title={s.obrot}>
              <Ikona nazwa="powtorz" />
            </button>
            {s.pogladowe}
          </p>
        )}
      </div>
    </div>
  );
}