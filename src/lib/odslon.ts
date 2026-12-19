/*
 * Główny przycisk formularza nie może leżeć pod dolnym paskiem strony (kontakt, lupa, czat). Gdy przycisk przejeżdża przez
 * dolny pas ekranu, <html> dostaje data-odslon, a pasek zjeżdża w dół (powloka.css, czat.css) i wraca, gdy przycisk go minie.
 * Użycie: <Przycisk ref={odslaniaj}>.
 */
const pod = new Set<Element>();

export function odslaniaj(el: Element | null) {
  if (!el) return;
  const zmien = (jest: boolean) => {
    if (jest) pod.add(el);
    else pod.delete(el);
    document.documentElement.toggleAttribute("data-odslon", pod.size > 0);
  };
  const io = new IntersectionObserver(
    ([w]) => {
      /* szeroki ekran: przycisk obok paska nie przeszkadza */
      const p = document.querySelector("[data-dolny-pasek]")?.getBoundingClientRect(),
        r = w.boundingClientRect,
        telefon = innerWidth <= 560;
      zmien(w.isIntersecting && (telefon || (!!p && r.left < p.right + 12 && r.right > p.left - 12)));
    },
    { rootMargin: "-86% 0px 0px 0px" },
  );
  io.observe(el);
  return () => {
    io.disconnect();
    zmien(false);
  };
}
