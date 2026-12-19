import { cn } from "@/lib/utils";

/* Okulary w dymku. Iskra pulsuje podczas odpowiedzi. */
export function ZnakCzatu({ className }: { className?: string }) {
  return (
    <svg className={cn("cz-ik", className)} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M15 4H9a8 8 0 0 0-5.8 13.5L2 22l5-2.2q1 .2 2 .2h5a8 8 0 0 0 7.6-10.5" />
      <circle cx="8" cy="12" r="2.8" />
      <circle cx="16" cy="12" r="2.8" />
      <path d="M10.8 12q1.2-1.6 2.4 0" />
      <path className="cz-ik-iskra" d="M19.4 1.9c.3 1.6 1 2.3 2.6 2.6-1.6.3-2.3 1-2.6 2.6-.3-1.6-1-2.3-2.6-2.6 1.6-.3 2.3-1 2.6-2.6z" />
    </svg>
  );
}

/** Mały znak w jasnym szkle z krawędzią z tęczą (nagłówek okna, wynik w lupie). */
export function ZnakWSzkle({ className }: { className?: string }) {
  return (
    <span className={cn("cz-znak", className)} aria-hidden="true">
      <ZnakCzatu />
    </span>
  );
}
