/*
 * Zdjęcie rozpakowane i zmniejszone w osobnym wątku. Rysowane wprost z <img> rozpakowuje się dopiero przy rysowaniu, a
 * createImageBitmap wołane na stronie zmniejsza je w głównym wątku: na telefonie to 50 do 100 ms postoju na każde zdjęcie,
 * akurat podczas przewijania. Null, gdy przeglądarka nie umie: wtedy dekoduje ten, kto pyta, po swojemu.
 * Wątek jest jeden na całą stronę, więc kolejkę trzymamy tutaj i dajemy mu po kilka zdjęć: pilne (siatka oprawek, na którą
 * ktoś właśnie patrzy) wchodzą przed klatki filmu z tablicą, których jest prawie sto.
 */
const KOD = `onmessage=async e=>{const[n,d,o]=e.data;try{const b=await createImageBitmap(d,o);postMessage([n,b],[b])}catch{postMessage([n,null])}}`;
let robotnik: Worker | null | undefined;
let numer = 0;
const zlecone = new Map<number, (b: ImageBitmap | null) => void>();
/** tyle zdjęć naraz ma wątek; reszta czeka tutaj, żeby pilne mogły je wyprzedzić */
const NARAZ = 3;
type Zlecenie = { dane: Blob; o?: ImageBitmapOptions; ok: (b: ImageBitmap | null) => void };
const pilneK: Zlecenie[] = [],
  zwykleK: Zlecenie[] = [];

function dawaj() {
  while (robotnik && zlecone.size < NARAZ) {
    const z = pilneK.shift() ?? zwykleK.shift();
    if (!z) return;
    zlecone.set(++numer, z.ok);
    robotnik.postMessage([numer, z.dane, z.o]);
  }
}

export function obrazWTle(dane: Blob, o?: ImageBitmapOptions, pilne = false): Promise<ImageBitmap | null> {
  if (robotnik === undefined) {
    try {
      const url = URL.createObjectURL(new Blob([KOD], { type: "text/javascript" }));
      robotnik = new Worker(url);
      robotnik.onmessage = (e: MessageEvent<[number, ImageBitmap | null]>) => {
        const [n, b] = e.data,
          oddaj = zlecone.get(n);
        zlecone.delete(n);
        if (oddaj) oddaj(b);
        else b?.close();
        dawaj();
      };
      /* wątek się nie uruchomił: wszystko, co czeka, dekoduje strona */
      robotnik.onerror = () => {
        robotnik = null;
        for (const oddaj of zlecone.values()) oddaj(null);
        zlecone.clear();
        for (const z of [...pilneK.splice(0), ...zwykleK.splice(0)]) z.ok(null);
      };
    } catch {
      robotnik = null;
    }
  }
  if (!robotnik) return Promise.resolve(null);
  return new Promise((ok) => {
    (pilne ? pilneK : zwykleK).push({ dane, o, ok });
    dawaj();
  });
}
