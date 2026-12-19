import { rejestr } from "@/lib/szyna";
import { czyMniejRuchu } from "@/lib/ruch";

/*
 * Pokazywanie kroków ("pokaż mi jak") w panelu i na stronie. Najpierw kursor-duch powłoki (rejestr.kursor.duch),
 * a gdy go nie ma (panel ma własny layout bez powłoki), zapasowy duch czatu: strzałka leci łukiem do elementu
 * z rampą (wolno, bardzo szybko, wolno), wokół celu pojawia się obrys, obok podpis kroku, potem "kliknięcie".
 * Sam duch niczego nie klika naprawdę: działanie wykonuje narzędzie.
 */
type Warstwa = { el: HTMLElement; strzalka: HTMLElement; podpis: HTMLElement; rama: HTMLElement };
let w: Warstwa | null = null;
let poz = { x: -100, y: -100 };
let tok = 0;
let przypiety: Element | null = null;
let raf = 0;

function warstwa(): Warstwa {
  if (w && w.el.isConnected) return w;
  const el = document.createElement("div");
  el.className = "cz-duch";
  el.setAttribute("aria-hidden", "true");
  el.innerHTML =
    '<i class="cz-duch-rama"></i><div class="cz-duch-k"><svg viewBox="0 0 30 30"><path d="M6 3.6l16.4 9.9-7 1.7 4.2 7.8-3.3 1.8-4.2-7.9-5.2 4.9z"/></svg><span class="cz-duch-podpis"></span></div>';
  document.body.append(el);
  w = {
    el,
    strzalka: el.querySelector<HTMLElement>(".cz-duch-k")!,
    podpis: el.querySelector<HTMLElement>(".cz-duch-podpis")!,
    rama: el.querySelector<HTMLElement>(".cz-duch-rama")!,
  };
  return w;
}

const czekaj = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const punktNa = (el: Element) => {
  const r = el.getBoundingClientRect();
  return { x: r.left + Math.min(r.width / 2, 34), y: r.top + Math.min(r.height / 2, 26) };
};

function rysuj() {
  if (!w) return;
  w.strzalka.style.transform = `translate3d(${poz.x.toFixed(1)}px,${poz.y.toFixed(1)}px,0)`;
  w.podpis.classList.toggle("lewo", poz.x > innerWidth - 300);
}

function ramaNa(el: Element | null) {
  if (!w) return;
  if (!el) {
    w.rama.classList.remove("on");
    return;
  }
  const r = el.getBoundingClientRect(),
    pad = 6;
  const rad = Math.min(26, parseFloat(getComputedStyle(el).borderRadius) + pad || 14);
  Object.assign(w.rama.style, {
    left: `${r.left - pad}px`,
    top: `${r.top - pad}px`,
    width: `${r.width + 2 * pad}px`,
    height: `${r.height + 2 * pad}px`,
    borderRadius: `${rad}px`,
  });
  w.rama.classList.add("on");
}

/* po dojściu duch trzyma się celu: gdy strona albo panel się przewinie, idzie razem z nim */
function trzymaj() {
  cancelAnimationFrame(raf);
  const f = () => {
    if (!przypiety || !przypiety.isConnected) return;
    const q = punktNa(przypiety);
    poz = q;
    rysuj();
    ramaNa(przypiety);
    raf = requestAnimationFrame(f);
  };
  raf = requestAnimationFrame(f);
}

function przewijak(el: Element): HTMLElement | null {
  for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) {
    const s = getComputedStyle(e);
    if (/(auto|scroll)/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 2) return e;
  }
  return null;
}

async function pokazElement(el: Element, red: boolean) {
  const sc = przewijak(el);
  if (sc) {
    const a = sc.getBoundingClientRect(),
      r = el.getBoundingClientRect();
    if (r.top < a.top + 8 || r.bottom > a.bottom - 8) {
      sc.scrollTo({ top: sc.scrollTop + r.top - a.top - (a.height - r.height) / 2, behavior: red ? "auto" : "smooth" });
      await czekaj(red ? 30 : 520);
    }
  }
  const r = el.getBoundingClientRect();
  if (r.top < 70 || r.bottom > innerHeight - 70) {
    el.scrollIntoView({ block: "center", behavior: red ? "auto" : "smooth" });
    await czekaj(red ? 40 : 700);
  }
}

function ruch(ms: number, fn: (u: number) => void, red: boolean) {
  return new Promise<void>((res) => {
    if (red) {
      fn(1);
      return res();
    }
    const t0 = performance.now();
    let koniec = false;
    const f = (n: number) => {
      if (koniec) return;
      const u = Math.min(1, (n - t0) / ms);
      fn(u);
      if (u < 1) requestAnimationFrame(f);
      else {
        koniec = true;
        res();
      }
    };
    requestAnimationFrame(f);
    setTimeout(() => {
      if (!koniec) f(t0 + ms);
    }, ms + 300);
  });
}

/** Zapasowy duch: leci do elementu, obrysowuje go, pokazuje podpis i "klika". */
export async function duchZapasowy(cel: Element, o: { kliknij?: boolean; podpis?: string; od?: Element | null } = {}): Promise<void> {
  const red = czyMniejRuchu();
  const my = ++tok;
  const L = warstwa();
  przypiety = null;
  L.podpis.classList.remove("on");
  await pokazElement(cel, red);
  if (my !== tok) return;
  if (!L.el.classList.contains("on")) {
    const od = o.od?.getBoundingClientRect();
    poz = od ? { x: od.left + od.width / 2, y: od.top + od.height / 2 } : { x: innerWidth - 70, y: innerHeight - 70 };
    rysuj();
    L.el.classList.add("on");
  }
  const A = { ...poz },
    B0 = punktNa(cel),
    dist = Math.hypot(B0.x - A.x, B0.y - A.y),
    nx = -(B0.y - A.y) / (dist || 1),
    ny = (B0.x - A.x) / (dist || 1),
    luk = Math.min(90, dist * 0.18);
  ramaNa(null);
  await ruch(
    Math.min(1050, 420 + dist * 0.55),
    (u) => {
      const k = u < 0.5 ? 8 * u ** 4 : 1 - 8 * (1 - u) ** 4,
        B = punktNa(cel),
        cx = (A.x + B.x) / 2 + nx * luk,
        cy = (A.y + B.y) / 2 + ny * luk;
      poz = { x: (1 - k) ** 2 * A.x + 2 * (1 - k) * k * cx + k * k * B.x, y: (1 - k) ** 2 * A.y + 2 * (1 - k) * k * cy + k * k * B.y };
      rysuj();
    },
    red,
  );
  if (my !== tok) return;
  przypiety = cel;
  trzymaj();
  if (o.podpis) {
    L.podpis.textContent = o.podpis;
    L.podpis.classList.add("on");
  }
  await czekaj(red ? 200 : 520);
  if (o.kliknij && my === tok) {
    if (!red) L.strzalka.animate([{ scale: 1 }, { scale: 0.8, offset: 0.35 }, { scale: 1 }], { duration: 380, easing: "cubic-bezier(.7,0,.3,1)" });
    L.rama.classList.remove("klik");
    void L.rama.offsetWidth;
    L.rama.classList.add("klik");
    await czekaj(red ? 120 : 420);
  }
}

/** Chowa zapasowego ducha (koniec pokazu). */
export function ukryjDucha() {
  ++tok;
  przypiety = null;
  cancelAnimationFrame(raf);
  if (!w) return;
  w.podpis.classList.remove("on");
  w.rama.classList.remove("on", "klik");
  w.el.classList.remove("on");
}

/** Krótki obrys elementu (narzędzie zrobiło coś na ekranie bez pokazu krok po kroku). */
export function obrysuj(el: Element) {
  const L = warstwa();
  ramaNa(el);
  L.el.classList.add("rama");
  L.rama.classList.remove("klik");
  void L.rama.offsetWidth;
  L.rama.classList.add("klik");
  window.setTimeout(() => {
    if (przypiety) return;
    L.rama.classList.remove("on", "klik");
    L.el.classList.remove("rama");
  }, 900);
}

/** Pokaz kroku: duch powłoki, jeśli jest, inaczej zapasowy. */
export async function pokazKrok(cel: Element, o: { kliknij?: boolean; podpis?: string; od?: Element | null }) {
  const d = rejestr.kursor?.duch;
  if (d) {
    try {
      await d(cel, { kliknij: o.kliknij, podpis: o.podpis });
      return;
    } catch {
      /* zapasowy niżej */
    }
  }
  await duchZapasowy(cel, o);
}
