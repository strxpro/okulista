/*
 * Palec na szklanej siatce: czyj jest ten gest. Siatka jedzie w każdą stronę, ale stoi w środku strony, którą przewija
 * się w pionie, więc o każdym geście decyduje jego początek:
 *   - prosto w górę albo w dół: strona, natywnie i z jej rozpędem, w każdym miejscu siatki,
 *   - w bok i na ukos (do KAT stopni od poziomu): siatka, i od tej chwili aż do puszczenia pod każdym kątem,
 *   - krótkie przytrzymanie (TRZYMA ms): siatka, także prosto w pionie,
 *   - siatka jeszcze jedzie po poprzednim ruchu: ten też należy do niej.
 * Decyzja zapada po PROG px w zdarzeniach dotyku, nie w pointer events: Safari przewija stronę od około 10 px ruchu i
 * wtedy odwołuje wskaźnik, a zatrzymuje ją tylko preventDefault w nieuśpionym touchmove, wywołany, zanim ruszy. Ruchów
 * sprzed progu nie wolno zatrzymać, bo Safari nie przewinęłoby już strony do końca gestu. Dlatego też nic tu nie zależy
 * od fokusu ani od przechwycenia wskaźnika, a samo touch-action w CSS jest tylko drugim zabezpieczeniem.
 */
export const PROG = 7;
const KAT = 62;
const TRZYMA = 200;
/** tyle px palec może drgnąć, trzymając; kto rusza powoli, przewija stronę, a nie łapie siatkę */
const DRGA = 3;
/** strona jechała tak niedawno, że dotknięcie tylko ją zatrzymało */
const PO_STRONIE = 150;
/** dłuższe przytrzymanie bez ruchu to już nie stuknięcie */
const STUK = 700;

export type OpcjePalca = {
  /** czy siatka jeszcze jedzie po puszczeniu palca */
  jedzie(): boolean;
  /** palec leży na siatce (nie wiadomo jeszcze, czyj to gest): siatka staje */
  onDotyk(): void;
  /** siatka idzie za palcem od tego miejsca; trzyma: złapana przytrzymaniem */
  onZlap(x: number, y: number, trzyma: boolean): void;
  onRuch(x: number, y: number, t: number): void;
  /** koniec: rzut = palec puścił siatkę w ruchu, false = gest należał do strony, był stuknięciem albo go przerwano */
  onKoniec(rzut: boolean, t: number): void;
  onStuk(x: number, y: number): void;
};

type Kto = "nikt" | "czeka" | "siatka" | "strona";

export function palecNaSiatce(el: HTMLElement, o: OpcjePalca): () => void {
  const skos = Math.tan((KAT * Math.PI) / 180);
  let kto: Kto = "nikt",
    id = 0,
    x0 = 0,
    y0 = 0,
    x = 0,
    y = 0,
    xs = 0,
    ys = 0,
    t0 = 0,
    /* miejsce, od którego siatka ruszyła, i ile jeszcze ma do palca */
    gx = 0,
    gy = 0,
    zx = 0,
    zy = 0,
    rusza = false,
    dalej = 0,
    stuk = false,
    zegar = 0,
    strona = -1e9;

  const zlap = (ax: number, ay: number, trzyma: boolean) => {
    kto = "siatka";
    gx = ax;
    gy = ay;
    rusza = true;
    o.onZlap(ax, ay, trzyma);
  };
  /* przycięta strona: zegar dzwoni, zanim dojdą ruchy, które palec zrobił w tym czasie. Spóźniony pyta więc jeszcze raz. */
  const przytrzymany = (nastawiony: number, ms: number) => {
    zegar = window.setTimeout(() => {
      if (kto !== "czeka") return;
      const teraz = performance.now();
      if (teraz - nastawiony > ms + 40) return przytrzymany(teraz, 60);
      zlap(x, y, true);
    }, ms);
  };
  const oddaj = () => {
    window.clearTimeout(zegar);
    const bylo = kto;
    kto = "strona";
    if (bylo === "czeka" || bylo === "siatka") o.onKoniec(false, 0);
  };
  const moj = (e: TouchEvent) => Array.from(e.changedTouches).find((q) => q.identifier === id);

  const dol = (e: TouchEvent) => {
    /* dwa palce przybliżają stronę: to robi przeglądarka, nawet gdy pierwszy palec prowadził już siatkę */
    if (e.touches.length > 1) return oddaj();
    const q = e.changedTouches[0],
      n = performance.now();
    window.clearTimeout(zegar);
    id = q.identifier;
    x0 = x = xs = q.clientX;
    y0 = y = ys = q.clientY;
    t0 = n;
    dalej = 0;
    const jedzie = o.jedzie(),
      zatrzymana = n - strona < PO_STRONIE;
    /* dotknięcie, które zatrzymało siatkę albo stronę, niczego nie otwiera */
    stuk = !jedzie && !zatrzymana;
    kto = "czeka";
    o.onDotyk();
    /* powiększona strona: palec przesuwa powiększenie, siatka tylko się otwiera */
    if (powiekszona()) return;
    if (jedzie) {
      zlap(x, y, false);
      /* kto zatrzymał przewijaną stronę, zwykle zaraz przewija ją dalej, więc przytrzymanie wtedy nic nie łapie */
    } else if (!zatrzymana) przytrzymany(n, TRZYMA);
    else zegar = 0;
  };

  const ruch = (e: TouchEvent) => {
    if (kto !== "czeka" && kto !== "siatka") return;
    const q = moj(e);
    if (!q) return;
    x = q.clientX;
    y = q.clientY;
    const dx = x - x0,
      dy = y - y0,
      l = Math.hypot(dx, dy);
    dalej = Math.max(dalej, l);
    if (kto === "czeka" && l < PROG) {
      if (zegar && Math.hypot(x - xs, y - ys) > DRGA) {
        xs = x;
        ys = y;
        window.clearTimeout(zegar);
        przytrzymany(performance.now(), TRZYMA);
      }
      return;
    }
    /* przeglądarka już przewija albo palec idzie prosto w pionie */
    if (!e.cancelable || (kto === "czeka" && (powiekszona() || Math.abs(dy) > skos * Math.abs(dx)))) return oddaj();
    e.preventDefault();
    if (kto === "czeka") {
      window.clearTimeout(zegar);
      /* siatka rusza od miejsca, w którym palec przekroczył próg */
      zlap(x0 + (dx * PROG) / l, y0 + (dy * PROG) / l, false);
    }
    /* Android oddaje pierwszy ruch dopiero po około 15 px: siatka dochodzi do palca w kilku krokach, a nie skokiem */
    if (rusza) {
      rusza = false;
      zx = x - gx;
      zy = y - gy;
    }
    zx = Math.abs(zx) < 0.5 ? 0 : zx * 0.6;
    zy = Math.abs(zy) < 0.5 ? 0 : zy * 0.6;
    o.onRuch(x - zx, y - zy, e.timeStamp);
  };

  const gora = (e: TouchEvent) => {
    const q = moj(e);
    if (q && (kto === "czeka" || kto === "siatka")) {
      window.clearTimeout(zegar);
      const rzut = kto === "siatka" && e.type === "touchend" && dalej >= PROG,
        klik = e.type === "touchend" && stuk && dalej < PROG && performance.now() - t0 < STUK;
      kto = "strona";
      o.onKoniec(rzut, e.timeStamp);
      /* przeglądarka dosyła po dotknięciu jeszcze kliknięcie, a ono trafiłoby już w otwarty podgląd */
      if ((rzut || klik) && e.cancelable) e.preventDefault();
      if (klik) o.onStuk(q.clientX, q.clientY);
    }
    if (!e.touches.length) kto = "nikt";
  };

  /* przytrzymany palec nie otwiera menu przeglądarki */
  const menu = (e: Event) => {
    if (kto !== "nikt") e.preventDefault();
  };
  const przewija = () => {
    strona = performance.now();
  };

  el.addEventListener("touchstart", dol, { passive: true });
  el.addEventListener("touchmove", ruch, { passive: false });
  el.addEventListener("touchend", gora, { passive: false });
  el.addEventListener("touchcancel", gora);
  el.addEventListener("contextmenu", menu);
  addEventListener("scroll", przewija, { passive: true });
  return () => {
    window.clearTimeout(zegar);
    el.removeEventListener("touchstart", dol);
    el.removeEventListener("touchmove", ruch);
    el.removeEventListener("touchend", gora);
    el.removeEventListener("touchcancel", gora);
    el.removeEventListener("contextmenu", menu);
    removeEventListener("scroll", przewija);
  };
}

const powiekszona = () => (visualViewport?.scale ?? 1) > 1.05;
