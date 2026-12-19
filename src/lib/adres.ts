/*
 * Zmiana adresu w pasku (np. ?oprawka=kocie&kolor=bordo, #zakladka) bez udziału routera Next.
 *
 * Next podmienia history.replaceState: zwykłe wywołanie mówi routerowi o nowych parametrach, więc najbliższy
 * router.refresh() (zdarzenie "dane:zmiana" po rezerwacji albo zmianie w panelu) traktuje stronę jak inną,
 * przewija na samą górę i montuje ją od nowa. Przekazanie bieżącego history.state omija tę podmianę.
 *
 * Uwaga: router.refresh() wpisuje z powrotem adres, który zna router. Kto trzyma swój stan w adresie, ustawia go
 * jeszcze raz po odświeżeniu danych (useEffect na świeżych propsach).
 */
export function podmienAdres(adres: string) {
  history.replaceState(history.state, "", adres);
}
