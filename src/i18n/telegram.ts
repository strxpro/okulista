import { odmiana, slownik } from "./slownik";

/*
 * Słowa bota Telegram (funkcja telegram). Język bierzemy z ustawień raportów (ustawienia.telegram.jezyk, panel:
 * "Język raportu"), więc właściciel może czytać raporty i przyciski po polsku, angielsku albo włosku.
 * Teksty są w HTML Telegrama (<b>, <i>, <code>); wartości z danych (nazwy) wstawia kod już po ucieczce HTML.
 * Zasady: bez emoji, bez imion klientów, bez danych o zdrowiu, zwroty neutralne płciowo, "Badanie wzroku".
 */
const PL_DNI_KR = ["pn.", "wt.", "śr.", "czw.", "pt.", "sob.", "nd."];
const PL_DNI_PRZ = ["Pn", "Wt", "Śr", "Cz", "Pt", "So", "Nd"];
const PL_DNI = ["poniedziałek", "wtorek", "środa", "czwartek", "piątek", "sobota", "niedziela"];
const PL_DNI_B = ["poniedziałek", "wtorek", "środę", "czwartek", "piątek", "sobotę", "niedzielę"];
const PL_DNI_W = ["w poniedziałek", "we wtorek", "w środę", "w czwartek", "w piątek", "w sobotę", "w niedzielę"];
const PL_MIES = ["stycznia", "lutego", "marca", "kwietnia", "maja", "czerwca", "lipca", "sierpnia", "września", "października", "listopada", "grudnia"];

const EN_DNI_KR = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const EN_DNI = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const EN_MIES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const IT_DNI_KR = ["lun", "mar", "mer", "gio", "ven", "sab", "dom"];
const IT_DNI_PRZ = ["Lu", "Ma", "Me", "Gi", "Ve", "Sa", "Do"];
const IT_DNI = ["lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato", "domenica"];
const IT_MIES = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];

const pl = (n: number, one: string, few: string, many: string) => odmiana(n, "pl", { one, few, many });
const en = (n: number, one: string, other: string) => odmiana(n, "en", { one, other });
const it = (n: number, one: string, other: string) => odmiana(n, "it", { one, other });

const PL_MILE = [
  "Spokojnego dnia w salonie.",
  "Udanego dnia. Kawa przed pierwszą wizytą jak najbardziej wskazana.",
  "{top} od kilku dni ogląda się na stronie najczęściej. Warto mieć ten model pod ręką w witrynie.",
  "Najwięcej osób przegląda oprawki wieczorem. Rano dobrze odpisać na zapytania z nocy.",
  "{drugi} też często wraca na ekrany. Może ktoś dziś przyjdzie przymierzyć.",
  "Dziś spokojniejszy kalendarz, dobry moment na porządki w gablocie.",
  "Dobrego dnia. Gdyby coś trzeba było zmienić na stronie, wystarczy napisać.",
  "Strona ma się dobrze, a reszta zależy już od dobrej rozmowy przy ladzie.",
];
const EN_MILE = [
  "Have a calm day at the shop.",
  "Have a good day. Coffee before the first visit is highly recommended.",
  "{top} has been the most viewed frame for a few days. Worth keeping it close in the window.",
  "Most people browse frames in the evening. Mornings are a good time to answer the night's questions.",
  "{drugi} keeps coming back on screens too. Someone may drop in to try it today.",
  "A quieter calendar today, a good moment to tidy the display case.",
  "Have a good day. If anything on the website needs changing, just write.",
  "The website is doing well, the rest is a good conversation at the counter.",
];
const IT_MILE = [
  "Buona giornata tranquilla in negozio.",
  "Buona giornata. Un caffè prima della prima visita è caldamente consigliato.",
  "{top} è da qualche giorno la montatura più vista. Conviene tenerla a portata di mano in vetrina.",
  "La maggior parte delle persone guarda le montature la sera. Al mattino conviene rispondere alle domande della notte.",
  "Anche {drugi} torna spesso sugli schermi. Forse oggi qualcuno passa a provarla.",
  "Oggi il calendario è più calmo, buon momento per riordinare la vetrina.",
  "Buona giornata. Se serve cambiare qualcosa sul sito, basta scrivere.",
  "Il sito va bene, il resto lo fa una buona chiacchierata al banco.",
];
const mila = (lista: string[]) => (i: number, top: string, drugi: string) =>
  lista[((i % lista.length) + lista.length) % lista.length].replace("{top}", top).replace("{drugi}", drugi);

export const slowaTelegrama = slownik({
  pl: {
    menu: {
      raport: "Raport teraz",
      wizyty: "Wizyty dziś",
      magazyn: "Magazyn",
      zamowienia: "Zamówienia do zgody",
      statystyki: "Statystyki strony",
      ustawienia: "Ustawienia raportów",
      cofnij: "Cofnij ostatnią zmianę",
      pole: "Wybierz albo napisz zmianę",
    },
    czas: {
      dzienKrotki: (i: number) => PL_DNI_KR[i] ?? "",
      dzienPrzycisk: (i: number) => PL_DNI_PRZ[i] ?? "",
      dzien: (i: number) => PL_DNI[i] ?? "",
      dzienDuzy: (i: number) => (PL_DNI[i] ?? "").replace(/^./, (c) => c.toUpperCase()),
      dzienBiernik: (i: number) => PL_DNI_B[i] ?? "",
      wDzien: (i: number) => PL_DNI_W[i] ?? "",
      data: (dzien: number, miesiac: number) => `${dzien} ${PL_MIES[miesiac] ?? ""}`,
      dzis: "dziś",
      jutro: "jutro",
      oGodzinie: (kiedy: string, godzina: string) => `${kiedy} o ${godzina}`,
    },
    przykladowe: "dane przykładowe",
    bezImion: "Imiona klientów są tylko w panelu, nie wysyłam ich przez Telegram.",
    polaczenie: {
      polaczono: (imie: string) =>
        `<b>Połączone.</b> ${imie ? `Cześć, ${imie}. ` : ""}Ten czat jest teraz połączony z panelem salonu Optyka Dobner.\n\n` +
        "Przyciski pod polem wiadomości dają szybki podgląd: raport, wizyty, magazyn, zamówienia i statystyki strony. " +
        "Możesz też napisać zmianę, na przykład „Kryształ za 690” albo „w sobotę zamknięte”, a pokażę ją do zatwierdzenia. " +
        "Nową oprawkę dodasz, wysyłając jej zdjęcie.",
      start: "Jestem. Wybierz, co pokazać, przyciskami pod polem wiadomości.",
      rozlaczono: "Bot został odłączony w panelu. Nie będę już tu pisać. Żeby wrócić, weź nowy kod w panelu.",
    },
    pomoc:
      "<b>Co umiem</b>\n" +
      "Raport teraz: wizyty, magazyn, zamówienia i strona w jednej wiadomości.\n" +
      "Wizyty dziś: godziny i usługi w obu salonach, bez imion klientów.\n" +
      "Magazyn: co się kończy, z przyciskiem do domówienia.\n" +
      "Zamówienia do zgody: zatwierdzasz jednym kliknięciem.\n" +
      "Statystyki strony: wejścia, rezerwacje, zapytania, czat.\n" +
      "Ustawienia raportów: w które dni i o której mam pisać sam.\n" +
      "Cofnij ostatnią zmianę: odwraca ostatnią zmianę zrobioną tutaj.\n\n" +
      "Zmiany na stronie piszesz zwykłym zdaniem: „Kryształ za 690”, „Kocie oko 3 sztuki w Skoczowie”, „w sobotę zamknięte”, " +
      "„24.12 zamknięte w Wapienicy”, „ukryj Dymne XL”. Każdą najpierw pokazuję do zatwierdzenia.\n\n" +
      "<b>Nowa oprawka ze zdjęcia</b>\n" +
      "Wyślij 1-4 zdjęcia oprawki (album), najlepiej na jasnym, gładkim tle (kartka, jasny blat), bez innych rzeczy obok: takie tło zamienię na tło jak na zdjęciach z pracowni. W podpisie dopisz, co wiesz: „Ray-Ban Clubmaster 590 zł, dwie w Skoczowie, 49□21 145”. " +
      "Kadruję i wyrównuję zdjęcie, rozpoznaję typ, materiał i kolor, piszę opis i pokazuję kartę. Na karcie zmieniasz cenę, stan, nowość i opis przyciskami " +
      "albo odpowiedzią („650”, „opis: …”, „nazwa: …”). „✓ Dodaj na stronę” zapisuje oprawkę, „Cofnij” pod kartą ją zdejmuje. Karta bez decyzji wygasa po 24 godzinach.\n" +
      "Sama nazwa oprawki, np. „Kryształ”, pokazuje jej kartę: cena, stan, nowość, ukrycie i opis, zapisane jednym „Zapisz zmiany”.",
    wizyty: {
      naglowek: (dzien: string, data: string) => `<b>Wizyty dziś, ${dzien} ${data}</b>`,
      liczba: (n: number) => `${n} ${pl(n, "wizyta", "wizyty", "wizyt")}`,
      zamkniete: (powod: string) => `Dziś ${powod}, oba salony są zamknięte.`,
      niedziela: "niedziela",
      wolne: "dzień wolny",
      kolejny: (dzien: string, ile: string, pierwsza: string) => (pierwsza ? `${dzien}: ${ile}, pierwsza o ${pierwsza}.` : `${dzien}: na razie bez wizyt.`),
      brak: "Na dziś nie ma umówionych wizyt.",
      sobota: "W sobotę pracuje tylko Skoczów.",
    },
    magazyn: {
      naglowek: "<b>Magazyn</b>",
      podsumowanie: (modele: number, sztuki: number) =>
        `${modele} ${pl(modele, "model", "modele", "modeli")} oprawek, ${sztuki} ${pl(sztuki, "sztuka", "sztuki", "sztuk")} na półkach`,
      konczySie: "<b>Kończy się</b>",
      brak: "<b>Brak</b>",
      szt: (n: number) => `${n} szt.`,
      domowione: "domówione",
      czekaNaZgode: "zamówienie czeka na zgodę",
      nicNieBrakuje: "Niczego nie brakuje.",
      automat: (ilosc: number, prog: number) => `Automat domawia ${ilosc} szt., gdy w salonie zostają ${prog} lub mniej.`,
      automatWylaczony: "Automat jest wyłączony, domawiasz przyciskiem.",
      przyciskDomow: (ilosc: number, nazwa: string, salon: string) => `Domów ${ilosc}: ${nazwa}, ${salon}`,
      domowiono: (nazwa: string, ilosc: number) => `${nazwa}: ${ilosc} szt. zamówione.`,
      juzZamowione: "To już jest zamówione.",
      nieMa: "Tego produktu nie ma już w magazynie.",
    },
    zamowienia: {
      naglowek: "<b>Zamówienia do zgody</b>",
      czeka: (n: number) => `${n} ${pl(n, "czeka", "czekają", "czeka")} na Twoją zgodę.`,
      nic: "Wszystko zatwierdzone, nic nie czeka.",
      ostatnio: "<b>Zatwierdzone ostatnio</b>",
      przycisk: (opis: string) => `Zatwierdź: ${opis}`,
      wszystkie: (n: number) => `Zatwierdź wszystkie (${n})`,
      ok: "Zatwierdzone, idzie do dostawcy.",
      okWiele: (n: number) => `Zatwierdzone: ${n}.`,
      juz: "To już było zatwierdzone.",
      powod: (p: string) => (p === "automat" ? "z automatu" : p === "klient" ? "dla klienta" : "ręczne"),
    },
    statystyki: {
      naglowek: (n: number) => `<b>Strona, ostatnie ${n} dni</b>`,
      wejscia: "Wejścia na stronę",
      odslony: "Odsłony stron",
      tygodniami: "tygodniami",
      rezerwacje: "Rezerwacje wizyt",
      zapytania: "Zapytania o oprawki",
      odbior: "Rezerwacje z odbiorem",
      czat: (n: string, doSalonu: number) => `Rozmowy z czatem: <b>${n}</b>, ${doSalonu} ${pl(doSalonu, "przekazana", "przekazane", "przekazanych")} do salonu`,
      konwersja: (p: string) => `Konwersja: <b>${p}</b> wejść kończy się rezerwacją wizyty`,
      skad: "<b>Skąd przychodzą</b>",
      naCzym: "<b>Na czym</b>",
      najczesciej: "<b>Najczęściej oglądane</b>",
      wyswietlen: (n: number) => pl(n, "wyświetlenie", "wyświetlenia", "wyświetleń"),
      najwiecej: (dzien: string, od: string, doG: string) => `Najwięcej wizyt umawiają na <b>${dzien}</b>, na ${od}–${doG}.`,
      zakres: (n: number) => `${n} dni`,
      zrodla: { google: "Google", mapy: "Mapy Google", wprost: "Bezpośrednio", facebook: "Facebook", instagram: "Instagram", inne: "Inne" },
      urzadzenia: { telefon: "telefon", komputer: "komputer", tablet: "tablet" },
    },
    raport: {
      plan: (dzien: string, data: string) => `<b>Raport na ${dzien}, ${data}</b>`,
      test: (data: string, godz: string) => `<b>Próbny raport, ${data}, ${godz}</b>\nTak będzie wyglądał raport o ustalonej porze.`,
      teraz: (data: string, godz: string) => `<b>Raport, ${data}, ${godz}</b>`,
      dzis: "<b>Dziś</b>",
      wizyty: (ile: string, salony: string) => `${ile} (${salony})`,
      skrajne: (a: string, b: string) => `, pierwsza o ${a}, ostatnia o ${b}.`,
      zamkniete: (dzien: string, ile: string) => `Salony zamknięte. ${dzien}: ${ile}.`,
      magazyn: "<b>Magazyn</b>",
      brak: (lista: string) => `Brak: ${lista}.`,
      konczySie: (lista: string) => `Kończy się: ${lista}.`,
      iJeszcze: (n: number) => ` i jeszcze ${n}`,
      doZgody: "<b>Do zgody</b>",
      czeka: (n: number, lista: string) => `${n} ${pl(n, "zamówienie czeka", "zamówienia czekają", "zamówień czeka")}: ${lista}`,
      nicNieCzeka: "Nic nie czeka.",
      zeStrony: "<b>Ze strony od wczoraj</b>",
      nowe: (wizyty: number, zapytania: number, rezerwacje: number) => {
        const c = [
          wizyty ? `${wizyty} ${pl(wizyty, "wizyta", "wizyty", "wizyt")}` : "",
          zapytania ? `${zapytania} ${pl(zapytania, "zapytanie", "zapytania", "zapytań")}` : "",
          rezerwacje ? `${rezerwacje} ${pl(rezerwacje, "rezerwacja", "rezerwacje", "rezerwacji")} z odbiorem` : "",
        ].filter(Boolean);
        return c.length ? `${c.join(", ")}.` : "Nic nowego.";
      },
      strona: (wejscia: string, zmiana: string, rez: number, zap: number, czat: number) =>
        `<b>Strona, ostatnie 7 dni</b>\nWejścia ${wejscia} (${zmiana}), rezerwacje wizyt ${rez}, zapytania ${zap}, rozmowy z czatem ${czat}.`,
      najczesciej: (lista: string) => `Najczęściej oglądane: ${lista}.`,
      mile: mila(PL_MILE),
      mileWolne: (kiedy: string) => `Dziś salony odpoczywają. Do usłyszenia ${kiedy}.`,
      milePoniedzialek: "Dobrego tygodnia.",
      mileSobota: "Dziś krótszy dzień w Skoczowie, do 13:00. Udanej soboty.",
    },
    ustawienia: {
      naglowek: "<b>Ustawienia raportów</b>",
      raporty: (wl: boolean) => `Raporty: <b>${wl ? "włączone" : "wyłączone"}</b>`,
      dni: (lista: string) => `Dni: ${lista}`,
      zaden: "żaden",
      godziny: (lista: string) => `Godziny: ${lista}`,
      wRaporcie: (lista: string) => `W raporcie: ${lista}`,
      elementy: { wizyty: "wizyty", magazyn: "magazyn", zamowienia: "zamówienia", statystyki: "statystyki strony", mile: "miłe zdanie na koniec" },
      nastepny: (opis: string) => `Następny: ${opis}`,
      nastepnyWylaczone: "Następny: brak, raporty są wyłączone",
      nastepnyBrakDni: "Następny: wybierz przynajmniej jeden dzień",
      powiadomienia: (wl: boolean) => `Powiadomienia o nowych wizytach i zapytaniach ze strony: <b>${wl ? "tak" : "nie"}</b>`,
      jezyk: (nazwa: string) => `Język raportu: ${nazwa}`,
      info: "Kliknij, żeby włączyć albo wyłączyć. To samo ustawisz w panelu.",
      przyciskWlaczone: "Raporty: włączone, wyłącz",
      przyciskWylaczone: "Raporty: wyłączone, włącz",
      przyciskStatystyki: "Statystyki",
      przyciskMile: "Miłe zdanie",
      przyciskPowiadomienia: "Powiadomienia",
      przyciskTest: "Wyślij próbny raport",
      raportyWl: "Raporty włączone.",
      raportyWyl: "Raporty wyłączone.",
      statystykiWl: "Statystyki będą w raporcie.",
      statystykiWyl: "Raport bez statystyk.",
      mileWl: "Miłe zdanie na koniec: tak.",
      mileWyl: "Bez miłego zdania.",
      powiadomieniaWl: "Powiadomienia włączone.",
      powiadomieniaWyl: "Powiadomienia wyłączone.",
      jednaGodzina: "Zostaw przynajmniej jedną godzinę.",
      szescGodzin: "Najwyżej 6 godzin.",
      jedenDzien: "Zostaw przynajmniej jeden dzień.",
      wysylamTest: "Wysyłam próbny raport.",
      zapisane: "Zapisane.",
    },
    propozycje: {
      naglowek: (n: number) => (n === 1 ? "<b>Zmiana na stronie</b>" : "<b>Zmiany na stronie</b>"),
      pytanie: "Zatwierdzić?",
      cena: (nazwa: string, z: string, na: string) => `<b>${nazwa}</b>: ${z} → ${na}`,
      obnizka: "Nowa cena pojawi się bez przekreślonej starej, więc nie trzeba podawać najniższej ceny z 30 dni.",
      duzaZmiana: (p: number) => `Uwaga, to zmiana aż o ${p}%.`,
      stan: (nazwa: string, salon: string, z: number, na: number) => `<b>${nazwa}</b>, ${salon}: ${z} → ${na} szt.`,
      ukryj: (nazwa: string) => `<b>${nazwa}</b>: zniknie ze strony (zostaje w panelu).`,
      pokaz: (nazwa: string) => `<b>${nazwa}</b>: wróci na stronę.`,
      nowoscTak: (nazwa: string) => `<b>${nazwa}</b>: oznaczę jako nowość.`,
      nowoscNie: (nazwa: string) => `<b>${nazwa}</b>: zdejmę oznaczenie nowości.`,
      sobotaZamknij: (data: string) => `Sobota ${data} w Skoczowie: zamknięte. Wolne terminy na ten dzień znikną z rezerwacji.`,
      sobotaOtworz: (data: string) => `Sobota ${data} w Skoczowie: otwarte, 9:00–13:00.`,
      zamkniete: (salon: string, data: string) => `${salon}, ${data}: zamknięte.`,
      krotsze: (salon: string, data: string, od: string, doG: string) => `${salon}, ${data}: tylko ${od}–${doG}.`,
      otwarte: (salon: string, data: string) => `${salon}, ${data}: zwykłe godziny.`,
      umowione: (n: number) => `Na ten dzień ${pl(n, "jest umówiona", "są umówione", "jest umówionych")} ${n} ${pl(n, "wizyta", "wizyty", "wizyt")}. Lista z telefonami jest w panelu.`,
      przyciskTak: "Zatwierdź",
      przyciskNie: "Odrzuć",
      przyciskCofnij: "Cofnij",
      zatwierdzone: "<b>Zatwierdzone.</b> Strona już to pokazuje.",
      odrzucone: "<i>Odrzucone, nic nie zmieniam.</i>",
      wygasla: "Ta propozycja już wygasła. Napisz zmianę jeszcze raz.",
      zalatwiona: "Ta propozycja jest już załatwiona.",
      bezZmian: "Tak już jest, nie ma czego zmieniać.",
      nieRozumiem:
        "Nie wiem, co zmienić. Napisz na przykład „Kryształ za 690”, „w sobotę zamknięte” albo „24.12 zamknięte w Skoczowie”. Raport, wizyty i magazyn są pod przyciskami.",
      zdrowie: "Danych o zdrowiu (moce szkieł, recepty, wyniki badań) nie przetwarzam przez Telegram. Zapisz je w karcie klienta w panelu.",
      przeszlosc: "Ta data już minęła.",
      swieto: (nazwa: string) => `To święto (${nazwa}), oba salony są wtedy zamknięte.`,
      blad: "Nie udało się zapisać zmiany. Spróbuj jeszcze raz albo zmień to w panelu.",
      nieMaProduktu: (fraza: string) => `Nie ma w katalogu: „${fraza}”.`,
      sobotaJuz: (otwarta: boolean) => (otwarta ? "Najbliższa sobota w Skoczowie już jest otwarta." : "Najbliższa sobota w Skoczowie już jest zamknięta."),
      oba: "Oba salony",
      niejasne: "Tego nie umiem jednoznacznie ustalić. Napisz nazwę modelu i salon, na przykład „Kocie oko 3 sztuki w Skoczowie”.",
    },
    cofanie: {
      cofniete: (opis: string) => `<b>Cofnięte:</b> ${opis}.`,
      nic: "Nie ma czego cofać.",
      pozniej: "Te dane zmieniły się później (na przykład w panelu), więc nie cofam, żeby niczego nie nadpisać.",
    },
    powiadomienia: {
      wizyta: "<b>Nowa wizyta ze strony</b>",
      zapytanie: "<b>Nowe zapytanie ze strony</b>",
      zapytanieSoczewki: "<b>Nowe pytanie o soczewki na zamówienie</b>",
      rezerwacja: "<b>Nowa rezerwacja z odbiorem</b>",
      soczewki: "<b>Nowe zamówienie soczewek</b>",
      wizytaOpis: (salon: string, data: string, godzina: string, usluga: string) => `${salon}, ${data}, ${godzina}. ${usluga}.`,
      zapytanieOpis: (salon: string, oprawki: string) => (oprawki ? `${salon}. Pytanie o: ${oprawki}.` : `${salon}.`),
      rezerwacjaOpis: (salon: string, numer: string, co: string) => `${salon}, ${numer}: ${co}.`,
      soczewkiOpis: (salon: string, numer: string) => `${salon}, ${numer}.`,
      dowolnySalon: "salon do wyboru",
      wPanelu: "Dane kontaktowe są w panelu.",
    },
  },
  en: {
    menu: {
      raport: "Report now",
      wizyty: "Today's visits",
      magazyn: "Stock",
      zamowienia: "Orders to approve",
      statystyki: "Website stats",
      ustawienia: "Report settings",
      cofnij: "Undo last change",
      pole: "Choose or write a change",
    },
    czas: {
      dzienKrotki: (i: number) => EN_DNI_KR[i] ?? "",
      dzienPrzycisk: (i: number) => EN_DNI_KR[i] ?? "",
      dzien: (i: number) => EN_DNI[i] ?? "",
      dzienDuzy: (i: number) => EN_DNI[i] ?? "",
      dzienBiernik: (i: number) => EN_DNI[i] ?? "",
      wDzien: (i: number) => `on ${EN_DNI[i] ?? ""}`,
      data: (dzien: number, miesiac: number) => `${dzien} ${EN_MIES[miesiac] ?? ""}`,
      dzis: "today",
      jutro: "tomorrow",
      oGodzinie: (kiedy: string, godzina: string) => `${kiedy} at ${godzina}`,
    },
    przykladowe: "sample data",
    bezImion: "Customer names stay in the panel, I do not send them over Telegram.",
    polaczenie: {
      polaczono: (imie: string) =>
        `<b>Connected.</b> ${imie ? `Hi, ${imie}. ` : ""}This chat is now linked to the Optyka Dobner panel.\n\n` +
        "The buttons under the message field give a quick view: report, visits, stock, orders and website stats. " +
        "You can also write a change, for example “Kryształ for 690” or “closed on Saturday”, and I will show it for approval. " +
        "To add a new frame, send its photo.",
      start: "I am here. Pick what to show with the buttons under the message field.",
      rozlaczono: "The bot was disconnected in the panel. I will not write here anymore. To come back, get a new code in the panel.",
    },
    pomoc:
      "<b>What I can do</b>\n" +
      "Report now: visits, stock, orders and the website in one message.\n" +
      "Today's visits: times and services in both shops, without customer names.\n" +
      "Stock: what is running low, with a button to reorder.\n" +
      "Orders to approve: one tap to approve.\n" +
      "Website stats: visits, bookings, enquiries, chat.\n" +
      "Report settings: on which days and at what time I write on my own.\n" +
      "Undo last change: reverses the last change made here.\n\n" +
      "Write website changes as a plain sentence: “Kryształ for 690”, “Kocie oko 3 pieces in Skoczów”, “closed on Saturday”, " +
      "“24.12 closed in Wapienica”, “hide Dymne XL”. I always show each one for approval first.\n\n" +
      "<b>New frame from a photo</b>\n" +
      "Send 1-4 photos of the frame (an album), ideally on a light, plain background (a sheet of paper, a light worktop) with nothing else next to it: I will replace such a background with one like in the studio photos. In the caption add what you know: “Ray-Ban Clubmaster 590 zł, two in Skoczów, 49□21 145”. " +
      "I crop and even out the photo, recognise type, material and colour, write a description and show a card. On the card you change price, stock, new-in and description with the buttons " +
      "or by replying (“650”, “opis: …”, “nazwa: …”). “✓ Add to website” saves the frame, “Undo” under the card takes it down. A card without a decision expires after 24 hours.\n" +
      "A frame name alone, e.g. “Kryształ”, shows its card: price, stock, new-in, hiding and description, saved with one “Save changes”.",
    wizyty: {
      naglowek: (dzien: string, data: string) => `<b>Today's visits, ${dzien} ${data}</b>`,
      liczba: (n: number) => `${n} ${en(n, "visit", "visits")}`,
      zamkniete: (powod: string) => `Today is ${powod}, both shops are closed.`,
      niedziela: "Sunday",
      wolne: "a day off",
      kolejny: (dzien: string, ile: string, pierwsza: string) => (pierwsza ? `${dzien}: ${ile}, the first at ${pierwsza}.` : `${dzien}: no visits yet.`),
      brak: "No visits booked for today.",
      sobota: "On Saturday only Skoczów is open.",
    },
    magazyn: {
      naglowek: "<b>Stock</b>",
      podsumowanie: (modele: number, sztuki: number) => `${modele} frame ${en(modele, "model", "models")}, ${sztuki} ${en(sztuki, "piece", "pieces")} on the shelves`,
      konczySie: "<b>Running low</b>",
      brak: "<b>Out of stock</b>",
      szt: (n: number) => `${n} pcs`,
      domowione: "reordered",
      czekaNaZgode: "order waiting for approval",
      nicNieBrakuje: "Nothing is missing.",
      automat: (ilosc: number, prog: number) => `Auto reorder orders ${ilosc} pcs when a shop has ${prog} or fewer left.`,
      automatWylaczony: "Auto reorder is off, reorder with the button.",
      przyciskDomow: (ilosc: number, nazwa: string, salon: string) => `Reorder ${ilosc}: ${nazwa}, ${salon}`,
      domowiono: (nazwa: string, ilosc: number) => `${nazwa}: ${ilosc} pcs ordered.`,
      juzZamowione: "This is already ordered.",
      nieMa: "This product is no longer in stock records.",
    },
    zamowienia: {
      naglowek: "<b>Orders to approve</b>",
      czeka: (n: number) => `${n} ${en(n, "order is", "orders are")} waiting for your approval.`,
      nic: "Everything is approved, nothing is waiting.",
      ostatnio: "<b>Recently approved</b>",
      przycisk: (opis: string) => `Approve: ${opis}`,
      wszystkie: (n: number) => `Approve all (${n})`,
      ok: "Approved, going to the supplier.",
      okWiele: (n: number) => `Approved: ${n}.`,
      juz: "This was already approved.",
      powod: (p: string) => (p === "automat" ? "auto reorder" : p === "klient" ? "for a customer" : "manual"),
    },
    statystyki: {
      naglowek: (n: number) => `<b>Website, last ${n} days</b>`,
      wejscia: "Visits",
      odslony: "Page views",
      tygodniami: "by week",
      rezerwacje: "Visit bookings",
      zapytania: "Frame enquiries",
      odbior: "Pickup reservations",
      czat: (n: string, doSalonu: number) => `Chat conversations: <b>${n}</b>, ${doSalonu} passed to the shop`,
      konwersja: (p: string) => `Conversion: <b>${p}</b> of visits end with a booking`,
      skad: "<b>Where they come from</b>",
      naCzym: "<b>Devices</b>",
      najczesciej: "<b>Most viewed</b>",
      wyswietlen: (n: number) => en(n, "view", "views"),
      najwiecej: (dzien: string, od: string, doG: string) => `Most visits are booked for <b>${dzien}</b>, at ${od}–${doG}.`,
      zakres: (n: number) => `${n} days`,
      zrodla: { google: "Google", mapy: "Google Maps", wprost: "Direct", facebook: "Facebook", instagram: "Instagram", inne: "Other" },
      urzadzenia: { telefon: "phone", komputer: "computer", tablet: "tablet" },
    },
    raport: {
      plan: (dzien: string, data: string) => `<b>Report for ${dzien}, ${data}</b>`,
      test: (data: string, godz: string) => `<b>Test report, ${data}, ${godz}</b>\nThis is how the scheduled report will look.`,
      teraz: (data: string, godz: string) => `<b>Report, ${data}, ${godz}</b>`,
      dzis: "<b>Today</b>",
      wizyty: (ile: string, salony: string) => `${ile} (${salony})`,
      skrajne: (a: string, b: string) => `, the first at ${a}, the last at ${b}.`,
      zamkniete: (dzien: string, ile: string) => `The shops are closed. ${dzien}: ${ile}.`,
      magazyn: "<b>Stock</b>",
      brak: (lista: string) => `Out of stock: ${lista}.`,
      konczySie: (lista: string) => `Running low: ${lista}.`,
      iJeszcze: (n: number) => ` and ${n} more`,
      doZgody: "<b>To approve</b>",
      czeka: (n: number, lista: string) => `${n} ${en(n, "order is", "orders are")} waiting: ${lista}`,
      nicNieCzeka: "Nothing is waiting.",
      zeStrony: "<b>From the website since yesterday</b>",
      nowe: (wizyty: number, zapytania: number, rezerwacje: number) => {
        const c = [
          wizyty ? `${wizyty} ${en(wizyty, "visit", "visits")}` : "",
          zapytania ? `${zapytania} ${en(zapytania, "enquiry", "enquiries")}` : "",
          rezerwacje ? `${rezerwacje} pickup ${en(rezerwacje, "reservation", "reservations")}` : "",
        ].filter(Boolean);
        return c.length ? `${c.join(", ")}.` : "Nothing new.";
      },
      strona: (wejscia: string, zmiana: string, rez: number, zap: number, czat: number) =>
        `<b>Website, last 7 days</b>\nVisits ${wejscia} (${zmiana}), visit bookings ${rez}, enquiries ${zap}, chat conversations ${czat}.`,
      najczesciej: (lista: string) => `Most viewed: ${lista}.`,
      mile: mila(EN_MILE),
      mileWolne: (kiedy: string) => `The shops are resting today. Talk to you ${kiedy}.`,
      milePoniedzialek: "Have a good week.",
      mileSobota: "A shorter day in Skoczów today, until 13:00. Have a good Saturday.",
    },
    ustawienia: {
      naglowek: "<b>Report settings</b>",
      raporty: (wl: boolean) => `Reports: <b>${wl ? "on" : "off"}</b>`,
      dni: (lista: string) => `Days: ${lista}`,
      zaden: "none",
      godziny: (lista: string) => `Times: ${lista}`,
      wRaporcie: (lista: string) => `In the report: ${lista}`,
      elementy: { wizyty: "visits", magazyn: "stock", zamowienia: "orders", statystyki: "website stats", mile: "a kind word at the end" },
      nastepny: (opis: string) => `Next: ${opis}`,
      nastepnyWylaczone: "Next: none, reports are off",
      nastepnyBrakDni: "Next: pick at least one day",
      powiadomienia: (wl: boolean) => `Notifications about new visits and enquiries from the website: <b>${wl ? "yes" : "no"}</b>`,
      jezyk: (nazwa: string) => `Report language: ${nazwa}`,
      info: "Tap to switch on or off. You can set the same in the panel.",
      przyciskWlaczone: "Reports: on, switch off",
      przyciskWylaczone: "Reports: off, switch on",
      przyciskStatystyki: "Stats",
      przyciskMile: "Kind word",
      przyciskPowiadomienia: "Notifications",
      przyciskTest: "Send a test report",
      raportyWl: "Reports on.",
      raportyWyl: "Reports off.",
      statystykiWl: "Stats will be in the report.",
      statystykiWyl: "Report without stats.",
      mileWl: "Kind word at the end: yes.",
      mileWyl: "No kind word.",
      powiadomieniaWl: "Notifications on.",
      powiadomieniaWyl: "Notifications off.",
      jednaGodzina: "Keep at least one time.",
      szescGodzin: "At most 6 times.",
      jedenDzien: "Keep at least one day.",
      wysylamTest: "Sending a test report.",
      zapisane: "Saved.",
    },
    propozycje: {
      naglowek: (n: number) => (n === 1 ? "<b>Website change</b>" : "<b>Website changes</b>"),
      pytanie: "Approve?",
      cena: (nazwa: string, z: string, na: string) => `<b>${nazwa}</b>: ${z} → ${na}`,
      obnizka: "The new price will appear without the old one crossed out, so the lowest price of the last 30 days is not needed.",
      duzaZmiana: (p: number) => `Note, this is a ${p}% change.`,
      stan: (nazwa: string, salon: string, z: number, na: number) => `<b>${nazwa}</b>, ${salon}: ${z} → ${na} pcs`,
      ukryj: (nazwa: string) => `<b>${nazwa}</b>: will disappear from the website (stays in the panel).`,
      pokaz: (nazwa: string) => `<b>${nazwa}</b>: will be back on the website.`,
      nowoscTak: (nazwa: string) => `<b>${nazwa}</b>: I will mark it as new.`,
      nowoscNie: (nazwa: string) => `<b>${nazwa}</b>: I will remove the new label.`,
      sobotaZamknij: (data: string) => `Saturday ${data} in Skoczów: closed. Free slots for that day will disappear from booking.`,
      sobotaOtworz: (data: string) => `Saturday ${data} in Skoczów: open, 9:00–13:00.`,
      zamkniete: (salon: string, data: string) => `${salon}, ${data}: closed.`,
      krotsze: (salon: string, data: string, od: string, doG: string) => `${salon}, ${data}: only ${od}–${doG}.`,
      otwarte: (salon: string, data: string) => `${salon}, ${data}: usual hours.`,
      umowione: (n: number) => `${n} ${en(n, "visit is", "visits are")} booked for that day. The list with phone numbers is in the panel.`,
      przyciskTak: "Approve",
      przyciskNie: "Reject",
      przyciskCofnij: "Undo",
      zatwierdzone: "<b>Approved.</b> The website shows it already.",
      odrzucone: "<i>Rejected, nothing changes.</i>",
      wygasla: "This proposal has expired. Please write the change again.",
      zalatwiona: "This proposal is already handled.",
      bezZmian: "It is already like that, nothing to change.",
      nieRozumiem:
        "I do not know what to change. Write for example “Kryształ for 690”, “closed on Saturday” or “24.12 closed in Skoczów”. Report, visits and stock are under the buttons.",
      zdrowie: "I do not process health data (lens powers, prescriptions, exam results) over Telegram. Save it in the customer card in the panel.",
      przeszlosc: "This date has already passed.",
      swieto: (nazwa: string) => `This is a public holiday (${nazwa}), both shops are closed then.`,
      blad: "The change could not be saved. Try again or change it in the panel.",
      nieMaProduktu: (fraza: string) => `Not in the catalogue: “${fraza}”.`,
      sobotaJuz: (otwarta: boolean) => (otwarta ? "The next Saturday in Skoczów is already open." : "The next Saturday in Skoczów is already closed."),
      oba: "Both shops",
      niejasne: "I cannot tell this for sure. Write the model name and the shop, for example “Kocie oko 3 pieces in Skoczów”.",
    },
    cofanie: {
      cofniete: (opis: string) => `<b>Undone:</b> ${opis}.`,
      nic: "There is nothing to undo.",
      pozniej: "This data changed later (for example in the panel), so I am not undoing it, to avoid overwriting anything.",
    },
    powiadomienia: {
      wizyta: "<b>New visit from the website</b>",
      zapytanie: "<b>New enquiry from the website</b>",
      zapytanieSoczewki: "<b>New question about lenses to order</b>",
      rezerwacja: "<b>New pickup reservation</b>",
      soczewki: "<b>New contact lens order</b>",
      wizytaOpis: (salon: string, data: string, godzina: string, usluga: string) => `${salon}, ${data}, ${godzina}. ${usluga}.`,
      zapytanieOpis: (salon: string, oprawki: string) => (oprawki ? `${salon}. About: ${oprawki}.` : `${salon}.`),
      rezerwacjaOpis: (salon: string, numer: string, co: string) => `${salon}, ${numer}: ${co}.`,
      soczewkiOpis: (salon: string, numer: string) => `${salon}, ${numer}.`,
      dowolnySalon: "any shop",
      wPanelu: "Contact details are in the panel.",
    },
  },
  it: {
    menu: {
      raport: "Rapporto ora",
      wizyty: "Visite di oggi",
      magazyn: "Magazzino",
      zamowienia: "Ordini da approvare",
      statystyki: "Statistiche del sito",
      ustawienia: "Impostazioni rapporti",
      cofnij: "Annulla l'ultima modifica",
      pole: "Scegli o scrivi una modifica",
    },
    czas: {
      dzienKrotki: (i: number) => IT_DNI_KR[i] ?? "",
      dzienPrzycisk: (i: number) => IT_DNI_PRZ[i] ?? "",
      dzien: (i: number) => IT_DNI[i] ?? "",
      dzienDuzy: (i: number) => (IT_DNI[i] ?? "").replace(/^./, (c) => c.toUpperCase()),
      dzienBiernik: (i: number) => IT_DNI[i] ?? "",
      wDzien: (i: number) => IT_DNI[i] ?? "",
      data: (dzien: number, miesiac: number) => `${dzien} ${IT_MIES[miesiac] ?? ""}`,
      dzis: "oggi",
      jutro: "domani",
      oGodzinie: (kiedy: string, godzina: string) => `${kiedy} alle ${godzina}`,
    },
    przykladowe: "dati di esempio",
    bezImion: "I nomi dei clienti restano nel pannello, non li invio su Telegram.",
    polaczenie: {
      polaczono: (imie: string) =>
        `<b>Collegato.</b> ${imie ? `Ciao, ${imie}. ` : ""}Questa chat ora è collegata al pannello di Optyka Dobner.\n\n` +
        "I pulsanti sotto il campo del messaggio danno una vista rapida: rapporto, visite, magazzino, ordini e statistiche del sito. " +
        "Puoi anche scrivere una modifica, per esempio “Kryształ a 690” o “sabato chiuso”, e te la mostro da approvare. " +
        "Per aggiungere una nuova montatura, inviane la foto.",
      start: "Ci sono. Scegli cosa mostrare con i pulsanti sotto il campo del messaggio.",
      rozlaczono: "Il bot è stato scollegato nel pannello. Non scriverò più qui. Per tornare, prendi un nuovo codice nel pannello.",
    },
    pomoc:
      "<b>Cosa so fare</b>\n" +
      "Rapporto ora: visite, magazzino, ordini e sito in un solo messaggio.\n" +
      "Visite di oggi: orari e servizi in entrambi i negozi, senza nomi dei clienti.\n" +
      "Magazzino: cosa sta finendo, con un pulsante per riordinare.\n" +
      "Ordini da approvare: approvi con un tocco.\n" +
      "Statistiche del sito: visite, prenotazioni, richieste, chat.\n" +
      "Impostazioni rapporti: in quali giorni e a che ora scrivo da solo.\n" +
      "Annulla l'ultima modifica: annulla l'ultima modifica fatta qui.\n\n" +
      "Le modifiche al sito si scrivono con una frase normale: “Kryształ a 690”, “Kocie oko 3 pezzi a Skoczów”, “sabato chiuso”, " +
      "“24.12 chiuso a Wapienica”, “nascondi Dymne XL”. Ognuna la mostro prima da approvare.\n\n" +
      "<b>Nuova montatura da una foto</b>\n" +
      "Invia 1-4 foto della montatura (un album), meglio su uno sfondo chiaro e liscio (un foglio, un piano chiaro) senza altri oggetti vicino: uno sfondo così lo sostituisco con uno come nelle foto dello studio. Nella didascalia aggiungi quello che sai: “Ray-Ban Clubmaster 590 zł, due a Skoczów, 49□21 145”. " +
      "Ritaglio e uniformo la foto, riconosco tipo, materiale e colore, scrivo una descrizione e mostro una scheda. Sulla scheda cambi prezzo, disponibilità, novità e descrizione con i pulsanti " +
      "o rispondendo (“650”, “opis: …”, “nazwa: …”). “✓ Aggiungi al sito” salva la montatura, “Annulla” sotto la scheda la toglie. Una scheda senza decisione scade dopo 24 ore.\n" +
      "Il solo nome di una montatura, es. “Kryształ”, mostra la sua scheda: prezzo, disponibilità, novità, visibilità e descrizione, salvati con un solo “Salva modifiche”.",
    wizyty: {
      naglowek: (dzien: string, data: string) => `<b>Visite di oggi, ${dzien} ${data}</b>`,
      liczba: (n: number) => `${n} ${it(n, "visita", "visite")}`,
      zamkniete: (powod: string) => `Oggi è ${powod}, entrambi i negozi sono chiusi.`,
      niedziela: "domenica",
      wolne: "un giorno di chiusura",
      kolejny: (dzien: string, ile: string, pierwsza: string) => (pierwsza ? `${dzien}: ${ile}, la prima alle ${pierwsza}.` : `${dzien}: ancora nessuna visita.`),
      brak: "Per oggi non ci sono visite prenotate.",
      sobota: "Il sabato è aperto solo Skoczów.",
    },
    magazyn: {
      naglowek: "<b>Magazzino</b>",
      podsumowanie: (modele: number, sztuki: number) => `${modele} ${it(modele, "modello", "modelli")} di montature, ${sztuki} ${it(sztuki, "pezzo", "pezzi")} sugli scaffali`,
      konczySie: "<b>Sta finendo</b>",
      brak: "<b>Esaurito</b>",
      szt: (n: number) => `${n} pz.`,
      domowione: "riordinato",
      czekaNaZgode: "ordine in attesa di approvazione",
      nicNieBrakuje: "Non manca niente.",
      automat: (ilosc: number, prog: number) => `Il riordino automatico ordina ${ilosc} pz. quando in un negozio ne restano ${prog} o meno.`,
      automatWylaczony: "Il riordino automatico è spento, riordini con il pulsante.",
      przyciskDomow: (ilosc: number, nazwa: string, salon: string) => `Riordina ${ilosc}: ${nazwa}, ${salon}`,
      domowiono: (nazwa: string, ilosc: number) => `${nazwa}: ${ilosc} pz. ordinati.`,
      juzZamowione: "È già ordinato.",
      nieMa: "Questo prodotto non è più in magazzino.",
    },
    zamowienia: {
      naglowek: "<b>Ordini da approvare</b>",
      czeka: (n: number) => `${n} ${it(n, "ordine attende", "ordini attendono")} la tua approvazione.`,
      nic: "Tutto approvato, non c'è niente in attesa.",
      ostatnio: "<b>Approvati di recente</b>",
      przycisk: (opis: string) => `Approva: ${opis}`,
      wszystkie: (n: number) => `Approva tutti (${n})`,
      ok: "Approvato, va al fornitore.",
      okWiele: (n: number) => `Approvati: ${n}.`,
      juz: "Era già approvato.",
      powod: (p: string) => (p === "automat" ? "riordino automatico" : p === "klient" ? "per un cliente" : "manuale"),
    },
    statystyki: {
      naglowek: (n: number) => `<b>Sito, ultimi ${n} giorni</b>`,
      wejscia: "Visite",
      odslony: "Pagine viste",
      tygodniami: "per settimana",
      rezerwacje: "Prenotazioni di visite",
      zapytania: "Richieste sulle montature",
      odbior: "Prenotazioni con ritiro",
      czat: (n: string, doSalonu: number) => `Conversazioni in chat: <b>${n}</b>, ${doSalonu} passate al negozio`,
      konwersja: (p: string) => `Conversione: <b>${p}</b> delle visite finisce con una prenotazione`,
      skad: "<b>Da dove arrivano</b>",
      naCzym: "<b>Dispositivi</b>",
      najczesciej: "<b>Le più viste</b>",
      wyswietlen: (n: number) => it(n, "visualizzazione", "visualizzazioni"),
      najwiecej: (dzien: string, od: string, doG: string) => `Le visite si prenotano soprattutto per <b>${dzien}</b>, alle ${od}–${doG}.`,
      zakres: (n: number) => `${n} giorni`,
      zrodla: { google: "Google", mapy: "Google Maps", wprost: "Diretto", facebook: "Facebook", instagram: "Instagram", inne: "Altro" },
      urzadzenia: { telefon: "telefono", komputer: "computer", tablet: "tablet" },
    },
    raport: {
      plan: (dzien: string, data: string) => `<b>Rapporto per ${dzien}, ${data}</b>`,
      test: (data: string, godz: string) => `<b>Rapporto di prova, ${data}, ${godz}</b>\nCosì sarà il rapporto all'ora stabilita.`,
      teraz: (data: string, godz: string) => `<b>Rapporto, ${data}, ${godz}</b>`,
      dzis: "<b>Oggi</b>",
      wizyty: (ile: string, salony: string) => `${ile} (${salony})`,
      skrajne: (a: string, b: string) => `, la prima alle ${a}, l'ultima alle ${b}.`,
      zamkniete: (dzien: string, ile: string) => `I negozi sono chiusi. ${dzien}: ${ile}.`,
      magazyn: "<b>Magazzino</b>",
      brak: (lista: string) => `Esaurito: ${lista}.`,
      konczySie: (lista: string) => `Sta finendo: ${lista}.`,
      iJeszcze: (n: number) => ` e altri ${n}`,
      doZgody: "<b>Da approvare</b>",
      czeka: (n: number, lista: string) => `${n} ${it(n, "ordine in attesa", "ordini in attesa")}: ${lista}`,
      nicNieCzeka: "Niente in attesa.",
      zeStrony: "<b>Dal sito da ieri</b>",
      nowe: (wizyty: number, zapytania: number, rezerwacje: number) => {
        const c = [
          wizyty ? `${wizyty} ${it(wizyty, "visita", "visite")}` : "",
          zapytania ? `${zapytania} ${it(zapytania, "richiesta", "richieste")}` : "",
          rezerwacje ? `${rezerwacje} ${it(rezerwacje, "prenotazione", "prenotazioni")} con ritiro` : "",
        ].filter(Boolean);
        return c.length ? `${c.join(", ")}.` : "Niente di nuovo.";
      },
      strona: (wejscia: string, zmiana: string, rez: number, zap: number, czat: number) =>
        `<b>Sito, ultimi 7 giorni</b>\nVisite ${wejscia} (${zmiana}), prenotazioni ${rez}, richieste ${zap}, conversazioni in chat ${czat}.`,
      najczesciej: (lista: string) => `Le più viste: ${lista}.`,
      mile: mila(IT_MILE),
      mileWolne: (kiedy: string) => `Oggi i negozi riposano. A ${kiedy}.`,
      milePoniedzialek: "Buona settimana.",
      mileSobota: "Oggi giornata più corta a Skoczów, fino alle 13:00. Buon sabato.",
    },
    ustawienia: {
      naglowek: "<b>Impostazioni rapporti</b>",
      raporty: (wl: boolean) => `Rapporti: <b>${wl ? "attivi" : "spenti"}</b>`,
      dni: (lista: string) => `Giorni: ${lista}`,
      zaden: "nessuno",
      godziny: (lista: string) => `Orari: ${lista}`,
      wRaporcie: (lista: string) => `Nel rapporto: ${lista}`,
      elementy: { wizyty: "visite", magazyn: "magazzino", zamowienia: "ordini", statystyki: "statistiche del sito", mile: "una frase gentile alla fine" },
      nastepny: (opis: string) => `Prossimo: ${opis}`,
      nastepnyWylaczone: "Prossimo: nessuno, i rapporti sono spenti",
      nastepnyBrakDni: "Prossimo: scegli almeno un giorno",
      powiadomienia: (wl: boolean) => `Avvisi di nuove visite e richieste dal sito: <b>${wl ? "sì" : "no"}</b>`,
      jezyk: (nazwa: string) => `Lingua del rapporto: ${nazwa}`,
      info: "Tocca per attivare o spegnere. Lo stesso si imposta nel pannello.",
      przyciskWlaczone: "Rapporti: attivi, spegni",
      przyciskWylaczone: "Rapporti: spenti, attiva",
      przyciskStatystyki: "Statistiche",
      przyciskMile: "Frase gentile",
      przyciskPowiadomienia: "Avvisi",
      przyciskTest: "Invia un rapporto di prova",
      raportyWl: "Rapporti attivi.",
      raportyWyl: "Rapporti spenti.",
      statystykiWl: "Le statistiche saranno nel rapporto.",
      statystykiWyl: "Rapporto senza statistiche.",
      mileWl: "Frase gentile alla fine: sì.",
      mileWyl: "Senza frase gentile.",
      powiadomieniaWl: "Avvisi attivi.",
      powiadomieniaWyl: "Avvisi spenti.",
      jednaGodzina: "Lascia almeno un orario.",
      szescGodzin: "Al massimo 6 orari.",
      jedenDzien: "Lascia almeno un giorno.",
      wysylamTest: "Invio un rapporto di prova.",
      zapisane: "Salvato.",
    },
    propozycje: {
      naglowek: (n: number) => (n === 1 ? "<b>Modifica al sito</b>" : "<b>Modifiche al sito</b>"),
      pytanie: "Approvare?",
      cena: (nazwa: string, z: string, na: string) => `<b>${nazwa}</b>: ${z} → ${na}`,
      obnizka: "Il nuovo prezzo apparirà senza il vecchio barrato, quindi non serve indicare il prezzo più basso degli ultimi 30 giorni.",
      duzaZmiana: (p: number) => `Attenzione, è una variazione del ${p}%.`,
      stan: (nazwa: string, salon: string, z: number, na: number) => `<b>${nazwa}</b>, ${salon}: ${z} → ${na} pz.`,
      ukryj: (nazwa: string) => `<b>${nazwa}</b>: sparirà dal sito (resta nel pannello).`,
      pokaz: (nazwa: string) => `<b>${nazwa}</b>: tornerà sul sito.`,
      nowoscTak: (nazwa: string) => `<b>${nazwa}</b>: la segno come novità.`,
      nowoscNie: (nazwa: string) => `<b>${nazwa}</b>: tolgo l'etichetta di novità.`,
      sobotaZamknij: (data: string) => `Sabato ${data} a Skoczów: chiuso. Gli orari liberi di quel giorno spariranno dalle prenotazioni.`,
      sobotaOtworz: (data: string) => `Sabato ${data} a Skoczów: aperto, 9:00–13:00.`,
      zamkniete: (salon: string, data: string) => `${salon}, ${data}: chiuso.`,
      krotsze: (salon: string, data: string, od: string, doG: string) => `${salon}, ${data}: solo ${od}–${doG}.`,
      otwarte: (salon: string, data: string) => `${salon}, ${data}: orario normale.`,
      umowione: (n: number) => `Per quel giorno ${it(n, "è prenotata", "sono prenotate")} ${n} ${it(n, "visita", "visite")}. L'elenco con i telefoni è nel pannello.`,
      przyciskTak: "Approva",
      przyciskNie: "Rifiuta",
      przyciskCofnij: "Annulla",
      zatwierdzone: "<b>Approvato.</b> Il sito lo mostra già.",
      odrzucone: "<i>Rifiutato, non cambio niente.</i>",
      wygasla: "Questa proposta è scaduta. Scrivi di nuovo la modifica.",
      zalatwiona: "Questa proposta è già stata gestita.",
      bezZmian: "È già così, non c'è niente da cambiare.",
      nieRozumiem:
        "Non so cosa cambiare. Scrivi per esempio “Kryształ a 690”, “sabato chiuso” o “24.12 chiuso a Skoczów”. Rapporto, visite e magazzino sono sotto i pulsanti.",
      zdrowie: "Non tratto dati sanitari (gradazioni, prescrizioni, risultati degli esami) su Telegram. Salvali nella scheda del cliente nel pannello.",
      przeszlosc: "Questa data è già passata.",
      swieto: (nazwa: string) => `È un giorno festivo (${nazwa}), entrambi i negozi sono chiusi.`,
      blad: "Non è stato possibile salvare la modifica. Riprova o cambiala nel pannello.",
      nieMaProduktu: (fraza: string) => `Non è nel catalogo: “${fraza}”.`,
      sobotaJuz: (otwarta: boolean) => (otwarta ? "Il prossimo sabato a Skoczów è già aperto." : "Il prossimo sabato a Skoczów è già chiuso."),
      oba: "Entrambi i negozi",
      niejasne: "Non riesco a capirlo con certezza. Scrivi il nome del modello e il negozio, per esempio “Kocie oko 3 pezzi a Skoczów”.",
    },
    cofanie: {
      cofniete: (opis: string) => `<b>Annullato:</b> ${opis}.`,
      nic: "Non c'è niente da annullare.",
      pozniej: "Questi dati sono cambiati dopo (per esempio nel pannello), quindi non annullo, per non sovrascrivere niente.",
    },
    powiadomienia: {
      wizyta: "<b>Nuova visita dal sito</b>",
      zapytanie: "<b>Nuova richiesta dal sito</b>",
      zapytanieSoczewki: "<b>Nuova domanda su lenti da ordinare</b>",
      rezerwacja: "<b>Nuova prenotazione con ritiro</b>",
      soczewki: "<b>Nuovo ordine di lenti a contatto</b>",
      wizytaOpis: (salon: string, data: string, godzina: string, usluga: string) => `${salon}, ${data}, ${godzina}. ${usluga}.`,
      zapytanieOpis: (salon: string, oprawki: string) => (oprawki ? `${salon}. Riguarda: ${oprawki}.` : `${salon}.`),
      rezerwacjaOpis: (salon: string, numer: string, co: string) => `${salon}, ${numer}: ${co}.`,
      soczewkiOpis: (salon: string, numer: string) => `${salon}, ${numer}.`,
      dowolnySalon: "negozio a scelta",
      wPanelu: "I contatti sono nel pannello.",
    },
  },
});
