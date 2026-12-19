"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api, BladZapytania } from "@/lib/api";
import { Szklo } from "@/components/ui/szklo";
import { Przycisk } from "@/components/ui/przycisk";
import { Ikona } from "@/components/ui/ikony";

export function FormularzLogowania() {
  const router = useRouter();
  const [blad, setBlad] = useState<string | null>(null);
  const [trwa, setTrwa] = useState(false);

  async function zaloguj(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setTrwa(true);
    setBlad(null);
    try {
      await api("/api/auth/logowanie", { metoda: "POST", dane: { email: f.get("email"), haslo: f.get("haslo") } });
      router.replace("/panel");
      router.refresh();
    } catch (err) {
      setBlad(err instanceof BladZapytania ? err.blad : "Nie udało się zalogować. Spróbuj jeszcze raz.");
      setTrwa(false);
    }
  }

  return (
    <Szklo className="w-full max-w-[460px] p-[clamp(28px,5vw,48px)]" style={{ "--r": "44px", "--ring": "1.8px" }}>
      <p className="tab text-[clamp(44px,9vw,64px)] leading-[0.8]">
        OPTYKA
        <br />
        DOBNER
      </p>
      <h1 className="podnaglowek mt-8">Panel salonu</h1>
      <p className="cicho mt-3">Zaloguj się kontem pracownika.</p>
      <form className="mt-8 grid gap-5" onSubmit={zaloguj} noValidate>
        <div>
          <label className="etykieta" htmlFor="email">
            E-mail
          </label>
          <input id="email" name="email" type="email" autoComplete="username" required className="pole" aria-invalid={blad ? true : undefined} />
        </div>
        <div>
          <label className="etykieta" htmlFor="haslo">
            Hasło
          </label>
          <input id="haslo" name="haslo" type="password" autoComplete="current-password" required className="pole" aria-invalid={blad ? true : undefined} />
        </div>
        <p className="komunikat-bledu min-h-[1.6em]" role="alert" aria-live="assertive">
          {blad}
        </p>
        <Przycisk type="submit" wariant="ciemny" disabled={trwa} ikona={<Ikona nazwa="strzalka" />}>
          {trwa ? "Loguję" : "Zaloguj"}
        </Przycisk>
      </form>
    </Szklo>
  );
}
