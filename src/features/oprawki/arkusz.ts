import { clamp, czyMniejRuchu } from "@/lib/ruch";

/*
 * Karta oprawki na telefonie zachowuje się jak arkusz w iPhonie: pociągnięta w dół idzie za palcem 1:1, tło pod nią
 * jaśnieje razem z ruchem, a puszczona dalej niż PROG wysokości albo machnięta zjeżdża i się zamyka. Inaczej wraca
 * na sprężynie, którą można złapać w locie.
 * Skąd można ciągnąć: z uchwytu, ze zdjęcia i z miniatur (ruch w bok należy do karuzeli) oraz z opisu, gdy stoi na górze.
 * Opis przewija przeglądarka. Gdy w trakcie gestu dojedzie do góry, a palec idzie dalej w dół, kartę przejmujemy od tego
 * miejsca, więc nic nie skacze. Od przejęcia do puszczenia przewijanie opisu stoi (overflow: hidden) i prowadzi je palec
 * przez ten kod: Safari nie pozwala już wtedy zatrzymać swojego przewijania przez preventDefault.
 * Tylko zdarzenia dotyku, bez przechwytywania wskaźnika; w ruchu zmienia się tylko transform i opacity, raz na klatkę.
 */
const PROG = 0.28,
  /** px/ms, od których krótkie machnięcie w dół zamyka */
  MACH = 0.5,
  /** sprężyna powrotu: częstość i tłumienie */
  W = 15.5,
  Z = 0.84;

export type OpcjeArkusza = {
  /** warstwa z klasą op-w-ruchu na czas ruchu */
  warstwa: HTMLElement;
  /** to, co jedzie */
  ark: HTMLElement;
  /** tło pod kartą */
  tlo: HTMLElement;
  /** przewijany opis */
  tresc(): HTMLElement | null;
  /** karta stoi i da się ją schować */
  wolno(): boolean;
  /** palec zabrał kartę */
  onRusz(): void;
  /** karta wróciła na miejsce */
  onPowrot(): void;
  /** karta zjechała z ekranu */
  onSchowana(): void;
};

type Stan = "nic" | "czeka" | "przewija" | "ciagnie";

export class Arkusz {
  /** o ile px karta jest zsunięta */
  y = 0;
  private v = 0;
  private stan: Stan = "nic";
  private id = 0;
  private x0 = 0;
  private y0 = 0;
  private ost = 0;
  private baza = 0;
  private wTresci = false;
  private ruszylPalec = false;
  private ruszona = false;
  private zjezdza = false;
  private slad: { t: number; y: number }[] = [];
  private raf = 0;
  private rys = 0;
  private H = 1;
  private stop = new AbortController();

  constructor(private o: OpcjeArkusza) {
    const s = { signal: this.stop.signal },
      a = o.ark;
    a.addEventListener("touchstart", this.start, { passive: true, ...s });
    a.addEventListener("touchmove", this.ruch, { passive: false, ...s });
    a.addEventListener("touchend", this.koniec, { passive: false, ...s });
    a.addEventListener("touchcancel", this.koniec, { passive: false, ...s });
  }

  private start = (e: TouchEvent) => {
    if (e.touches.length > 1 || !this.o.wolno()) {
      if (this.stan === "ciagnie") this.pusc(0);
      this.stan = "nic";
      return;
    }
    const t = e.changedTouches[0];
    this.id = t.identifier;
    this.x0 = t.clientX;
    this.y0 = this.ost = t.clientY;
    this.H = innerHeight;
    this.ruszylPalec = false;
    this.wTresci = !!this.o.tresc()?.contains(e.target as Node);
    this.slad = [{ t: e.timeStamp, y: t.clientY }];
    const wLocie = this.raf && this.ruszona;
    this.staje();
    if (wLocie) {
      /* złapana w locie: od razu idzie za palcem */
      this.zjezdza = false;
      this.stan = "ciagnie";
      this.baza = (this.y > 0 || !this.wTresci ? this.y : -(this.o.tresc()?.scrollTop ?? 0)) - t.clientY;
    } else this.stan = "czeka";
  };

  private ruch = (e: TouchEvent) => {
    if (this.stan === "nic") return;
    if (e.touches.length > 1) {
      if (this.stan === "ciagnie") this.pusc(0);
      this.stan = "nic";
      return;
    }
    const t = e.touches[0];
    if (t.identifier !== this.id) return;
    const dx = t.clientX - this.x0,
      dy = t.clientY - this.y0,
      el = this.o.tresc();
    this.slad.push({ t: e.timeStamp, y: t.clientY });
    if (this.slad.length > 24) this.slad.shift();

    if (this.stan === "czeka") {
      if (!this.wTresci) {
        /* kciuk zatacza łuk: ruch, który zaczął się w bok albo na ukos, a potem poszedł w dół, dalej należy do karty.
           Karuzela bierze tylko wyraźnie poziomy (scena.ts), więc nigdy nie zrobią obu rzeczy naraz */
        const d = Math.hypot(dx, dy);
        if (d < 7) return;
        if (dy > Math.abs(dx) * (d < 24 ? 1.15 : 0.9)) this.wez(t.clientY);
      } else if (el) {
        const naGorze = el.scrollTop <= 0,
          dlugi = el.scrollHeight > el.clientHeight + 1;
        if (naGorze && dy > 2 && dy >= Math.abs(dx)) {
          /* Safari pyta tylko na samym początku ruchu, czy wolno mu przewijać (drgnięcie palca przy stuknięciu zostaje jego) */
          if (e.cancelable) e.preventDefault();
          if (dy >= 5) this.wez(t.clientY);
        } else if (!dlugi) {
          /* nie ma czego przewijać: ruch nie może przejść na stronę pod kartą */
          if (e.cancelable && Math.abs(dy) > Math.abs(dx)) e.preventDefault();
        } else if (Math.hypot(dx, dy) > 2) this.stan = "przewija";
      }
    } else if (this.stan === "przewija" && el && el.scrollTop <= 0 && t.clientY > this.ost && dy > Math.abs(dx)) this.wez(t.clientY);

    this.ost = t.clientY;
    if (Math.hypot(dx, dy) > 8) this.ruszylPalec = true;
    if (this.stan !== "ciagnie") return;
    if (e.cancelable) e.preventDefault();
    this.ustaw(this.baza + t.clientY);
  };

  private koniec = (e: TouchEvent) => {
    if (this.stan !== "ciagnie") {
      if (!e.touches.length) this.stan = "nic";
      return;
    }
    /* samo dotknięcie karty w ruchu (np. krzyżyka) zostaje kliknięciem */
    if (e.type === "touchend" && e.cancelable && this.ruszylPalec) e.preventDefault();
    const s = this.slad,
      b = s[s.length - 1],
      a = s.find((q) => b.t - q.t < 90) ?? b;
    this.pusc(e.type === "touchcancel" || e.timeStamp - b.t > 80 || b.t - a.t < 8 ? 0 : (b.y - a.y) / (b.t - a.t));
  };

  private wez(cy: number) {
    this.stan = "ciagnie";
    this.baza = this.y - cy;
    this.slad = this.slad.slice(-3);
    const el = this.o.tresc();
    if (el) el.style.overflowY = "hidden";
    this.ruszaj();
  }

  private ruszaj() {
    if (this.ruszona) return;
    this.ruszona = true;
    this.o.warstwa.classList.add("op-w-ruchu");
    this.o.onRusz();
  }

  private ustaw(v: number) {
    const el = this.wTresci ? this.o.tresc() : null;
    if (el) el.scrollTop = Math.max(0, -v);
    this.y = Math.max(0, v);
    this.plan();
  }

  private plan() {
    this.rys ||= requestAnimationFrame(this.rysuj);
  }
  private rysuj = () => {
    this.rys = 0;
    const { ark, tlo } = this.o;
    ark.style.transform = this.y ? `translate3d(0,${this.y.toFixed(1)}px,0)` : "";
    tlo.style.opacity = this.y > 0 ? clamp(1 - this.y / this.H).toFixed(3) : "";
  };

  private staje() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  private pusc(v: number) {
    this.stan = "nic";
    const el = this.o.tresc();
    if (this.y <= 0) {
      /* karta stoi na miejscu, a palec pchnął opis w górę: opis dojeżdża sam */
      if (this.wTresci && el && el.scrollTop > 0 && v < -0.1 && !czyMniejRuchu()) this.rozped(el, -v);
      else this.naMiejscu();
      return;
    }
    if (v > -0.15 && (this.y > this.H * PROG || (v > MACH && this.y > 12))) this.schowaj(v);
    else this.wroc(v);
  }

  /** zjeżdża w dół i zamyka (puszczona palcem albo krzyżyk naciśnięty w trakcie ruchu) */
  schowaj(v = 0) {
    this.staje();
    this.ruszaj();
    this.zjezdza = true;
    this.H = innerHeight;
    if (czyMniejRuchu()) {
      const a = this.o.warstwa.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, easing: "linear", fill: "forwards" });
      void a.finished
        .catch(() => undefined)
        .then(() => {
          this.o.onSchowana();
          a.cancel();
        });
      return;
    }
    /* rusza z prędkością palca, ale nie wolniej niż spokojny zjazd */
    this.v = Math.max(v, 0.9) * 1000;
    const cel = this.H + 40;
    this.lec((dt) => {
      const przysp = (cel - this.y) * 14 - this.v * 2;
      this.v = Math.max(700, this.v + przysp * dt);
      this.y += this.v * dt;
      return this.y >= cel;
    }, this.o.onSchowana);
  }

  private wroc(v: number) {
    if (czyMniejRuchu()) {
      this.y = 0;
      this.rysuj();
      this.naMiejscu();
      return;
    }
    this.v = v * 1000;
    this.lec(
      (dt) => {
        this.v += (-W * W * this.y - 2 * Z * W * this.v) * dt;
        /* mocne pchnięcie w górę: karta odbija się najwyżej o kilka pikseli, pod spodem ma zapas koloru */
        this.y = Math.max(-14, this.y + this.v * dt);
        return Math.abs(this.y) < 0.3 && Math.abs(this.v) < 12;
      },
      () => {
        this.y = 0;
        this.rysuj();
        this.naMiejscu();
      },
    );
  }

  /** krótki rozpęd opisu po tym, jak palec prowadził go razem z kartą */
  private rozped(el: HTMLElement, v: number) {
    this.v = Math.min(v, 3) * 1000;
    let s = el.scrollTop;
    this.lec(
      (dt) => {
        s += this.v * dt;
        this.v *= Math.exp(-dt / 0.3);
        el.scrollTop = s;
        return this.v < 20 || s > el.scrollHeight - el.clientHeight;
      },
      () => this.naMiejscu(),
    );
  }

  private naMiejscu() {
    const el = this.o.tresc();
    if (el) el.style.overflowY = "";
    if (!this.ruszona) return;
    this.ruszona = this.zjezdza = false;
    this.o.warstwa.classList.remove("op-w-ruchu");
    this.o.onPowrot();
  }

  /** ruch po puszczeniu: krok dostaje czas w małych porcjach, true kończy */
  private lec(krok: (dt: number) => boolean, potem: () => void) {
    let t0 = performance.now();
    const f = (t: number) => {
      let dt = clamp((t - t0) / 1000, 0.001, 0.05),
        gotowe = false;
      t0 = t;
      while (dt > 0 && !gotowe) {
        gotowe = krok(Math.min(dt, 0.004));
        dt -= 0.004;
      }
      cancelAnimationFrame(this.rys);
      this.rysuj();
      if (gotowe) {
        this.raf = 0;
        potem();
      } else this.raf = requestAnimationFrame(f);
    };
    this.raf = requestAnimationFrame(f);
  }

  /** karta jest teraz w ruchu albo zsunięta */
  get wRuchu() {
    return this.ruszona;
  }
  get schodzi() {
    return this.zjezdza;
  }

  /** od razu na miejsce, bez ruchu (warstwa jest już schowana) */
  zeruj() {
    this.staje();
    cancelAnimationFrame(this.rys);
    this.stan = "nic";
    this.y = 0;
    this.rysuj();
    const el = this.o.tresc();
    if (el) el.style.overflowY = "";
    this.ruszona = this.zjezdza = false;
    this.o.warstwa.classList.remove("op-w-ruchu");
  }

  zniszcz() {
    this.stop.abort();
    this.zeruj();
  }
}
