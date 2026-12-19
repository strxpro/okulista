/*
 * Publiczne API funkcji czat. Layout strony montuje Czat, layout panelu montuje CzatPanelu (przed treścią).
 * Ekran panelu może zamontować asystenta w swoim kontenerze: zamontujWPanelu(el, { narzedzia, kontekst })
 * albo rejestr.czat?.zamontujWPanelu(...). Klasy CSS: .cz-kropla, .cz-w-panelu (asystent w kontenerze).
 */
export { Czat } from "./czat";
export { CzatPanelu, zamontujWPanelu, type OpcjeMontazu } from "./panel-czat";
export { ZnakCzatu, ZnakWSzkle } from "./znak";
