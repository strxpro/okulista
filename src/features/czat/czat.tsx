"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { stanStrony, szyna, useMagazyn, zarejestruj } from "@/lib/szyna";
import { zdarzenie } from "@/lib/api";
import { naPrzewijanie } from "@/lib/przewijanie";
import { useJezyk, useSlowa } from "@/i18n/klient";
import { slowaCzatu } from "@/i18n/czat";
import { slowaWspolne } from "@/i18n/wspolne";
import { Rozmowa } from "./rozmowa";
import type { ApiRozmowy, Teksty, UchwytRozmowy } from "./silnik";
import { pobierzKatalog, type KatalogCzatu } from "./katalog";
import { kartyZTekstu, kontekstStrony, narzedziaStrony } from "./narzedzia-strony";
import type { Zalacznik } from "./zalaczniki";

/* modele wymienione w tekście bez kart: karty dokłada czat (produkty z katalogu zawsze jako karty) */
const kartyPoTurze = async (tekst: string): Promise<Zalacznik | null> => {
  const ids = await kartyZTekstu(tekst);
  return ids.length ? { rodzaj: "karty", ids } : null;
};
import "./czat.css";

/*
 * Czat na stronie: jedna kropla z jasnego szkła w prawym dolnym rogu każdej strony (jak w rozpisce), na telefonie nad
 * dolnym paskiem (czat.css). Okno rozmowy wyrasta z kropli; na telefonie arkusz od dołu. Wystawia rejestr.czat
 * i słucha czat:otworz. Kropli nie ma tylko wtedy, gdy właściciel wyłączył czat w ustawieniach. Bez klucza Groq kropla
 * zostaje, a serwer odpowiada uprzejmie, że asystent jest niedostępny, i podaje telefon.
 */
export function Czat() {
  const jezyk = useJezyk();
  const s = useSlowa(slowaCzatu);
  const sw = useSlowa(slowaWspolne);
  const router = useRouter();
  const [wlaczony, setWlaczony] = useState<boolean | null>(null);
  const [katalog, setKatalog] = useState<KatalogCzatu | null>(null);
  const [otwarte, setOtwarte] = useState(false);
  const wejscie = useMagazyn(stanStrony, (x) => x.wejscie);
  const innaWarstwa = useMagazyn(stanStrony, (x) => x.lupa || x.podglad || x.menu);
  /* podgląd oprawki chowa dolną grupę (powłoka): kropla chowa się razem z nią, miejsce w grupie zostaje */
  const podglad = useMagazyn(stanStrony, (x) => x.podglad);
  const uchwyt = useRef<UchwytRozmowy | null>(null);

  /* czy właściciel zostawił czat włączony; gdy serwer nie odpowie, kropla i tak jest (błąd pokaże rozmowa) */
  useEffect(() => {
    const ac = new AbortController();
    fetch("/api/czat/stan", { cache: "no-store", signal: ac.signal })
      .then((r) => (r.ok ? (r.json() as Promise<{ wlaczony?: boolean }>) : {}))
      .then((d: { wlaczony?: boolean }) => setWlaczony(d.wlaczony !== false))
      .catch(() => {
        if (!ac.signal.aborted) setWlaczony(true);
      });
    return () => ac.abort();
  }, []);

  /* rejestr.czat i zdarzenie czat:otworz (lupa "zapytaj asystenta", dolny pasek) */
  useEffect(() => {
    if (!wlaczony) return;
    const odpisz = zarejestruj("czat", {
      otworz: (pytanie?: string) => void uchwyt.current?.otworz(pytanie),
      zamknij: () => void uchwyt.current?.zamknij(),
    });
    const odpisz2 = szyna.on("czat:otworz", ({ pytanie }) => void uchwyt.current?.otworz(pytanie));
    return () => {
      odpisz();
      odpisz2();
    };
  }, [wlaczony]);

  /* naraz jedna duża warstwa: lupa, podgląd albo menu zamyka czat */
  useEffect(() => {
    if (innaWarstwa && uchwyt.current?.czyOtwarte()) void uchwyt.current.zamknij(true);
  }, [innaWarstwa]);

  /* okno na komputerze: gość przewinął stronę o jedną trzecią ekranu, więc czat chowa się sam (rozmowa i szkic zostają).
     Liczy się tylko ruch gościa poza oknem czatu, nie przewijanie, które robi asystent, gdy coś pokazuje. Arkusz na
     telefonie zatrzymuje stronę (html.stop), więc tam nic się nie zmienia. */
  useEffect(() => {
    if (!otwarte) return;
    let y = scrollY,
      droga = 0,
      reka = -1e9;
    const gest = (e: Event) => {
      if (e.type === "pointermove" && !(e as PointerEvent).buttons) return;
      if (e.target instanceof Element && e.target.closest(".cz")) return;
      reka = performance.now();
    };
    const odpisz = naPrzewijanie((n) => {
      const d = n - y;
      y = n;
      if (performance.now() - reka > 1400 || document.documentElement.classList.contains("stop")) return;
      droga += d;
      if (Math.abs(droga) > innerHeight * 0.33) void uchwyt.current?.zamknij(true);
    });
    const typy = ["wheel", "touchmove", "keydown", "pointerdown", "pointermove"];
    typy.forEach((t) => addEventListener(t, gest, { passive: true, capture: true }));
    return () => {
      odpisz();
      typy.forEach((t) => removeEventListener(t, gest, { capture: true }));
    };
  }, [otwarte]);

  /* katalog: przy pierwszym otwarciu, potem po zmianie danych (panel, inna karta) */
  useEffect(() => {
    if (!otwarte || katalog) return;
    pobierzKatalog()
      .then(setKatalog)
      .catch(() => {});
  }, [otwarte, katalog]);
  useEffect(
    () =>
      szyna.on("dane:zmiana", ({ kolekcja }) => {
        if (["oprawki", "salony", "wolne", "ustawienia", "magazyn"].includes(kolekcja))
          pobierzKatalog(true)
            .then(setKatalog)
            .catch(() => {});
      }),
    [],
  );

  const widac = !!wlaczony && !wejscie;

  const teksty: Teksty = useMemo(
    () => ({
      ...s,
      mysli: [s.mysli.a, s.mysli.b, s.mysli.c, s.mysli.d],
      podpowiedzi: [s.podpowiedzi.a, s.podpowiedzi.b, s.podpowiedzi.c],
      krok: (_n: number, opis: string) => opis,
    }),
    [s],
  );
  const narzedzia = useCallback(
    (a: ApiRozmowy) => narzedziaStrony({ jezyk, s, sekcje: sw.sekcje, nawiguj: (u) => router.push(u) }, a),
    [jezyk, s, sw, router],
  );
  const naOtwarte = useCallback((v: boolean) => {
    setOtwarte(v);
    stanStrony.ustaw({ czat: v });
  }, []);
  const naPierwsza = useCallback(() => zdarzenie("czat", { jezyk }), [jezyk]);
  const naUchwyt = useCallback((u: UchwytRozmowy | null) => {
    uchwyt.current = u;
  }, []);

  if (wlaczony === false) return null;
  return (
    <Rozmowa
      tryb="strona"
      jezyk={jezyk}
      teksty={teksty}
      slowa={s}
      katalog={katalog}
      narzedzia={narzedzia}
      kontekst={kontekstStrony}
      ukryta={!widac || podglad}
      onOtwarte={naOtwarte}
      onPierwsza={naPierwsza}
      onUchwyt={naUchwyt}
      poTurze={kartyPoTurze}
    />
  );
}
