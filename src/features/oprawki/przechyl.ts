import { stworzMagazyn } from "@/lib/szyna";
import { czyMniejRuchu } from "@/lib/ruch";

/*
 * Głębia zdjęcia z przechyłu telefonu (scena.ts). Położenie telefonu to kwaternion, więc działa tak samo, gdy telefon
 * leży na stole i gdy ktoś trzyma go pionowo (same kąty beta i gamma przy pionie skaczą). Liczy się tylko obrót względem
 * środka: środek to położenie z chwili otwarcia, które powoli idzie za telefonem, więc zdjęcie zawsze wraca do zera.
 * Android czyta czujnik od razu (najpierw sprawdzamy, czy odczyty same przychodzą, bo nowy Chrome też ma requestPermission).
 * iPhone pyta o zgodę i tylko w odpowiedzi na dotknięcie, dlatego na zdjęciu stoi tam
 * mały przycisk (przechyl-przycisk.tsx), a wybór zostaje w przeglądarce.
 */
const KLUCZ = "dobner:przechyl",
  RAD = Math.PI / 180,
  /** przechył (w radianach), przy którym głębia jest już wyraźna; dalej rośnie coraz wolniej */
  ZASIEG = 13 * RAD,
  /** ile sekund środek dogania telefon; po dużej zmianie chwytu szybciej */
  SRODEK = 5,
  DUZY = 28 * RAD;

type Wynik = "granted" | "denied" | "default";
type Klasa = { requestPermission?: () => Promise<Wynik> };
/** brak: jeszcze nie wiadomo albo nie ma czujnika, pytaj: pokaż przycisk, jest: czujnik działa, nie: nie pytamy więcej */
export const zgodaPrzechylu = stworzMagazyn({ stan: "brak" as "brak" | "pytaj" | "jest" | "nie" });

const klasa = () => (typeof DeviceOrientationEvent === "undefined" ? null : (DeviceOrientationEvent as unknown as Klasa));
const zapamietaj = (v: "tak" | "nie") => {
  try {
    localStorage.setItem(KLUCZ, v);
  } catch {
    /* tryb prywatny: wybór żyje do zamknięcia strony */
  }
};
const zapisane = () => {
  try {
    return localStorage.getItem(KLUCZ);
  } catch {
    return null;
  }
};

/** czy odczyty przychodzą bez pytania o zgodę */
const samo = () =>
  new Promise<boolean>((res) => {
    const koniec = (v: boolean) => {
      clearTimeout(z);
      removeEventListener("deviceorientation", f);
      res(v);
    };
    const f = (e: DeviceOrientationEvent) => e.beta != null && koniec(true),
      z = setTimeout(() => koniec(false), 700);
    addEventListener("deviceorientation", f);
  });

/** Scena chce czujnika: ustala, czy wolno od razu, czy trzeba zapytać przyciskiem. Sama nigdy nie pokazuje okna systemu. */
async function sprawdzZgode() {
  const K = klasa();
  if (!K || zgodaPrzechylu.pobierz().stan !== "brak") return;
  if (typeof K.requestPermission !== "function" || (await samo())) {
    zgodaPrzechylu.ustaw({ stan: "jest" });
    return;
  }
  if (zgodaPrzechylu.pobierz().stan !== "brak") return;
  const z = zapisane();
  if (z === "tak") {
    /* zgoda z tej samej sesji przeglądarki działa bez pytania; po jej zamknięciu iPhone zapomina i wraca przycisk */
    const w = await K.requestPermission().catch(() => "default" as const);
    zgodaPrzechylu.ustaw({ stan: w === "granted" ? "jest" : "pytaj" });
  } else zgodaPrzechylu.ustaw({ stan: z === "nie" ? "nie" : "pytaj" });
}

/** Przycisk na zdjęciu: pytanie systemu. Musi być wywołane prosto z dotknięcia. */
export async function poprosOZgode() {
  let w: Wynik = "default";
  try {
    w = (await klasa()?.requestPermission?.()) ?? "default";
  } catch {
    /* przeglądarka nie pozwoliła zapytać: przycisk znika do następnego wejścia */
  }
  if (w !== "default") zapamietaj(w === "granted" ? "tak" : "nie");
  zgodaPrzechylu.ustaw({ stan: w === "granted" ? "jest" : "nie" });
}

type Q = [number, number, number, number];
/** kąty z czujnika (Z, X', Y'') na kwaternion [w, x, y, z] */
function kwat(a: number, b: number, g: number): Q {
  const cx = Math.cos((b * RAD) / 2),
    sx = Math.sin((b * RAD) / 2),
    cy = Math.cos((g * RAD) / 2),
    sy = Math.sin((g * RAD) / 2),
    cz = Math.cos((a * RAD) / 2),
    sz = Math.sin((a * RAD) / 2);
  return [cx * cy * cz - sx * sy * sz, sx * cy * cz - cx * sy * sz, cx * sy * cz + sx * cy * sz, cx * cy * sz + sx * sy * cz];
}
/** obrót od a do b widziany z telefonu w położeniu a: wektor (oś razy kąt), składowe x i y */
function obrot(a: Q, b: Q): [number, number] {
  let w = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3],
    x = a[0] * b[1] - a[1] * b[0] - a[2] * b[3] + a[3] * b[2],
    y = a[0] * b[2] + a[1] * b[3] - a[2] * b[0] - a[3] * b[1];
  if (w < 0) {
    w = -w;
    x = -x;
    y = -y;
  }
  const p = Math.acos(Math.min(1, w)),
    k = p < 1e-4 ? 2 : (2 * p) / Math.sin(p);
  return [x * k, y * k];
}
function blizej(a: Q, b: Q, t: number): Q {
  const z = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1,
    q = a.map((v, i) => v + (b[i] * z - v) * t) as Q,
    d = Math.hypot(...q) || 1;
  return q.map((v) => v / d) as Q;
}
const miekko = (v: number) => v / Math.sqrt(1 + v * v);

export class Przechyl {
  /** to samo co kursor nad zdjęciem: -1..1, plus to patrzenie z prawej i z dołu */
  x = 0;
  y = 0;
  jest = false;
  private q0: Q | null = null;
  private t = 0;
  private wl = false;
  private slucha = false;
  private odpisz: (() => void) | null = null;

  wlacz() {
    if (this.wl || czyMniejRuchu() || !klasa() || !matchMedia("(hover: none)").matches) return;
    this.wl = true;
    this.odpisz = zgodaPrzechylu.subskrybuj(this.sluchaj);
    void sprawdzZgode();
    this.sluchaj();
  }

  wylacz() {
    this.wl = false;
    this.odpisz?.();
    this.odpisz = null;
    if (this.slucha) removeEventListener("deviceorientation", this.ruch);
    this.slucha = this.jest = false;
    this.q0 = null;
    this.x = this.y = 0;
  }

  private sluchaj = () => {
    if (!this.wl || this.slucha || zgodaPrzechylu.pobierz().stan !== "jest") return;
    this.slucha = true;
    addEventListener("deviceorientation", this.ruch);
  };

  private ruch = (e: DeviceOrientationEvent) => {
    if (e.beta == null || e.gamma == null) return;
    const n = performance.now(),
      dt = Math.min(0.1, (n - this.t) / 1000),
      q = kwat(e.alpha ?? 0, e.beta, e.gamma);
    /* długa przerwa (telefon leżał, karta była w tle): nowy środek, bez skoku */
    if (!this.q0 || n - this.t > 1500) this.q0 = q;
    this.t = n;
    const [rx, ry] = obrot(this.q0, q);
    this.q0 = blizej(this.q0, q, 1 - Math.exp(-dt / (Math.hypot(rx, ry) > DUZY ? 0.9 : SRODEK)));
    /* osie telefonu na osie ekranu: poziomo ekran jest obrócony względem telefonu */
    const k = (screen.orientation?.angle ?? (window as unknown as { orientation?: number }).orientation ?? 0) * RAD,
      c = Math.cos(k),
      s = Math.sin(k),
      gladko = this.jest ? 1 - Math.exp(-dt / 0.06) : 1;
    /* zdjęcie jest oknem: prawy brzeg telefonu w głąb to patrzenie z lewej, więc bliższe rzeczy idą w prawo */
    this.x += (-1.1 * miekko((s * rx + c * ry) / ZASIEG) - this.x) * gladko;
    this.y += (-1.1 * miekko((c * rx - s * ry) / ZASIEG) - this.y) * gladko;
    this.jest = true;
  };
}
