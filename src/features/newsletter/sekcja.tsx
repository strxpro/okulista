import { slowaNewslettera } from "@/i18n/newsletter";
import { slowaSerwera } from "@/i18n/serwer";
import { Foto } from "./foto";
import { Zapis } from "./zapis";
import "./newsletter.css";

/*
 * Sekcja "Bądź na bieżąco", ostatnia przed stopką: duże zdjęcie, nagłówek i jeden przycisk, który rozrasta się
 * w krótki formularz (zapis.tsx).
 */
export async function Newsletter() {
  const s = await slowaSerwera(slowaNewslettera);
  return (
    <section id="newsletter" data-sekcja className="sek nl-sek" aria-labelledby="nl-t">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/sciany/sciana-b-l.webp" alt="" aria-hidden="true" className="mur l" width={888} height={1350} loading="lazy" decoding="async" style={{ top: "2%" }} />
      <div className="wrap nl-uklad">
        <Foto alt={s.alt} />
        <div className="nl-kol">
          <h2 id="nl-t" className="podnaglowek nl-h">
            {s.tytul}
          </h2>
          <p className="lead cicho nl-lead">{s.lead}</p>
          <Zapis />
        </div>
      </div>
    </section>
  );
}