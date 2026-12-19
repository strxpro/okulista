"use client";

import type { ChangeEvent, ReactNode, Ref } from "react";
import { cn } from "@/lib/utils";

/*
 * Pola formularzy wizyty, soczewek i kontaktu: przyciemnione tło i wyraźny kontur squircle, przy fokusie pierścień
 * w stałym odstępie od pola (.wz-ramka), przy błędzie gruby czerwony kontur. Komunikat błędu jest pod polem i jest podpięty aria-describedby.
 */
export function Kontur() {
  return (
    <svg className="wz-kontur" aria-hidden="true">
      <path />
    </svg>
  );
}

type PoleProps = {
  id: string;
  nazwa: string;
  etykieta: string;
  wartosc: string;
  onZmiana: (v: string) => void;
  blad?: string;
  /** dopisek przy etykiecie, np. "nieobowiązkowo" */
  dopisek?: string;
  typ?: "text" | "tel" | "email";
  autoComplete?: string;
  inputMode?: "text" | "tel" | "email";
  podpowiedz?: string;
  wielolinijkowe?: boolean;
  wymagane?: boolean;
  poleRef?: Ref<HTMLInputElement & HTMLTextAreaElement>;
  className?: string;
  maks?: number;
};

export function Pole({
  id,
  nazwa,
  etykieta,
  wartosc,
  onZmiana,
  blad,
  dopisek,
  typ = "text",
  autoComplete,
  inputMode,
  podpowiedz,
  wielolinijkowe,
  wymagane,
  poleRef,
  className,
  maks = 200,
}: PoleProps) {
  const zmiana = (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onZmiana(e.target.value);
  const wspolne = {
    id,
    name: nazwa,
    value: wartosc,
    onChange: zmiana,
    placeholder: podpowiedz,
    "aria-invalid": blad ? true : undefined,
    "aria-describedby": `${id}-b`,
    "aria-required": wymagane || undefined,
    maxLength: maks,
  } as const;
  return (
    <div className={className}>
      <label className="wz-et" htmlFor={id}>
        {etykieta}
        {dopisek && <small>{dopisek}</small>}
      </label>
      <span className="wz-ramka">
        <span className="wz-pole sq" data-zle={blad ? "" : undefined}>
          {wielolinijkowe ? (
            <textarea ref={poleRef} rows={5} {...wspolne} />
          ) : (
            <input ref={poleRef} type={typ} autoComplete={autoComplete} inputMode={inputMode} spellCheck={typ === "text" ? undefined : false} {...wspolne} />
          )}
          <Kontur />
        </span>
      </span>
      <small className="wz-blad" id={`${id}-b`} aria-live="polite">
        {blad ?? ""}
      </small>
    </div>
  );
}

export function Zgoda({
  id,
  nazwa,
  zaznaczona,
  onZmiana,
  blad,
  children,
  className,
}: {
  id: string;
  nazwa: string;
  zaznaczona: boolean;
  onZmiana: (v: boolean) => void;
  blad?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <label className="wz-zgoda" htmlFor={id}>
        <input
          id={id}
          name={nazwa}
          type="checkbox"
          checked={zaznaczona}
          onChange={(e) => onZmiana(e.target.checked)}
          aria-invalid={blad ? true : undefined}
          aria-describedby={`${id}-b`}
        />
        <span>{children}</span>
      </label>
      <small className={cn("wz-blad")} id={`${id}-b`} aria-live="polite">
        {blad ?? ""}
      </small>
    </div>
  );
}
