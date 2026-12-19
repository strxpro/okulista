/* Ikony panelu (rozpiska panel.js, IK): cienka kreska 1.75, zaokrąglone końce. Ścieżki są stałe, więc innerHTML jest bezpieczny. */
const D = {
  pulpit:
    '<rect x="3.5" y="3.5" width="7" height="8" rx="2.2"/><rect x="13.5" y="3.5" width="7" height="5" rx="2.2"/><rect x="3.5" y="14.5" width="7" height="6" rx="2.2"/><rect x="13.5" y="11.5" width="7" height="9" rx="2.2"/>',
  wizyty: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  magazyn: '<path d="M3.5 8.2 12 4l8.5 4.2v8.6L12 21l-8.5-4.2z"/><path d="M3.5 8.2 12 12.4l8.5-4.2M12 12.4V21"/>',
  zamowienia: '<path d="M6 3.5h12a1.5 1.5 0 0 1 1.5 1.5v15.5l-3-2-2.5 2-2.5-2-2.5 2-2.5-2-2 1.5V5A1.5 1.5 0 0 1 6 3.5z"/><path d="M8.5 9h7M8.5 13h5"/>',
  klienci: '<circle cx="9" cy="8.5" r="3.5"/><path d="M2.8 20c.7-3.5 3.2-5.5 6.2-5.5s5.5 2 6.2 5.5"/><path d="M15.5 5.2a3.3 3.3 0 0 1 0 6.6M17.5 14.8c2 .7 3.3 2.4 3.7 5.2"/>',
  pracownicy: '<rect x="4" y="3.5" width="16" height="17" rx="3"/><circle cx="12" cy="10" r="3"/><path d="M7.5 17.5c.8-2 2.4-3 4.5-3s3.7 1 4.5 3"/>',
  statystyki: '<path d="M3.5 20.5h17"/><path d="M6.5 16.5v-5M11 16.5V7M15.5 16.5v-7M19.5 16.5v-12"/>',
  ustawienia: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/>',
  list: '<rect x="3.5" y="5.5" width="17" height="13" rx="3"/><path d="M4.5 7.5l6.2 5.1a2 2 0 0 0 2.6 0l6.2-5.1"/>',
  szukaj: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  x: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  strz: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  ok: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  uwaga: '<path d="M12 4 2.8 19.5h18.4z"/><path d="M12 10v4.5M12 17.2v.3"/>',
  tg: '<path d="M20.5 4.5 3.5 11.2l5.6 2 2 5.8 3.3-3.6 4.4 3.1z"/><path d="M9.1 13.2 20.5 4.5"/>',
  plik: '<path d="M14 3.5H7A1.5 1.5 0 0 0 5.5 5v14A1.5 1.5 0 0 0 7 20.5h10a1.5 1.5 0 0 0 1.5-1.5V8z"/><path d="M14 3.5V8h4.5M12 17v-6M9.5 13.5 12 11l2.5 2.5"/>',
  klodka: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
  auto: '<path d="M19.5 12a7.5 7.5 0 0 1-13.2 4.9M4.5 12a7.5 7.5 0 0 1 13.2-4.9"/><path d="M17.7 3.5v3.6h-3.6M6.3 20.5v-3.6h3.6"/>',
  strona: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.6 3.5 5.4 3.5 8.5s-1.1 5.9-3.5 8.5c-2.4-2.6-3.5-5.4-3.5-8.5s1.1-5.9 3.5-8.5z"/>',
  reka: '<path d="M8 11V5.5a1.5 1.5 0 0 1 3 0V10M11 9.5V4.5a1.5 1.5 0 0 1 3 0V10M14 9.5V6a1.5 1.5 0 0 1 3 0v7.5c0 4-2.5 7-6 7-2.7 0-4.2-1.4-5.6-3.6L3.8 14.2a1.5 1.5 0 0 1 2.4-1.7L8 14.5"/>',
  ciezarowka: '<path d="M3.5 6.5h10v9h-10zM13.5 9.5h4l3 3.2v2.8h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>',
  przesun: '<path d="M12 3.5v17M8 7l4-3.5L16 7M8 17l4 3.5 4-3.5"/>',
  tarcza: '<path d="M12 3.5 5 6v5.5c0 4.3 2.9 7.6 7 9 4.1-1.4 7-4.7 7-9V6z"/><path d="M9 12l2.2 2.2L15.5 10"/>',
  oko: '<path d="M2.8 12c2.4-4 5.5-6 9.2-6s6.8 2 9.2 6c-2.4 4-5.5 6-9.2 6s-6.8-2-9.2-6z"/><circle cx="12" cy="12" r="3"/>',
  tel: '<path d="M6.5 3.5h3l1.5 4-2 1.3a10 10 0 0 0 6.2 6.2l1.3-2 4 1.5v3a2 2 0 0 1-2 2A15 15 0 0 1 4.5 5.5a2 2 0 0 1 2-2z"/>',
  kopiuj: '<rect x="8.5" y="8.5" width="11" height="11" rx="2.5"/><path d="M15.5 8.5V6A1.5 1.5 0 0 0 14 4.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  wyjdz: '<path d="M14 4.5h3.5A1.5 1.5 0 0 1 19 6v12a1.5 1.5 0 0 1-1.5 1.5H14"/><path d="M10.5 16.5 6 12l4.5-4.5M6 12h9"/>',
  cofnij: '<path d="M8 7.5 4.5 11 8 14.5"/><path d="M4.5 11H14a5 5 0 0 1 0 10h-2.5"/>',
  soczewki: '<circle cx="12" cy="12" r="8.5"/><path d="M5.5 9.5c2-2.8 11-2.8 13 0"/>',
  ksiezyc: '<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z"/>',
} as const;
export type NazwaIkony = keyof typeof D;

export function Ik({ n, className }: { n: NazwaIkony; className?: string }) {
  return <svg className={className ? `pn-ik ${className}` : "pn-ik"} viewBox="0 0 24 24" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: D[n] }} />;
}
