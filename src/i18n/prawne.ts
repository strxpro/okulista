import { slownik } from "./slownik";

/*
 * Właściciel: funkcja powloka (polityka prywatności i regulamin). Treść w trzech językach.
 * Akapity rozdziela pusta linia, wiersze zaczynające się od "- " to lista. Znaczniki w klamrach wstawia
 * src/features/powloka/prawne.tsx z danych: {salonSkoczow}, {salonWapienica}, {telSkoczow}, {telWapienica},
 * {dni} (ile dni czeka rezerwacja, z ustawień panelu), {polityka} i {regulamin} (linki).
 * Miejsca "do uzupełnienia przez salon" uzupełnia właściciel przed startem strony.
 */
export const slowaPrawne = slownik({
  pl: {
    spis: "Na tej stronie",
    zmiana: "Ostatnia zmiana: 16 grudnia 2026",
    polityka: {
      tytul: "Polityka prywatności",
      opis: "Jak strona Optyka Dobner obchodzi się z danymi: bez ciasteczek śledzących, zbiorcze statystyki, formularze, czat AI i dane o wzroku tylko za zgodą.",
      lead: "Prosto o tym, co dzieje się z Twoimi danymi na tej stronie. Strona nie używa ciasteczek śledzących, więc nie zobaczysz u nas banera z pytaniem o zgodę.",
      sekcje: {
        administrator: {
          t: "Kto odpowiada za Twoje dane",
          p: "Administratorem danych jest salon, z którym się kontaktujesz albo w którym umawiasz wizytę:\n\n- {salonSkoczow}\n- {salonWapienica}\n\nPełna nazwa firmy, NIP i adres e-mail w sprawach danych osobowych: do uzupełnienia przez salon. Do tego czasu w sprawie danych zadzwoń do salonu: {telSkoczow} albo {telWapienica}.",
        },
        ciasteczka: {
          t: "Ciasteczka i pamięć przeglądarki",
          p: "Strona nie używa ciasteczek śledzących ani reklamowych i nie korzysta z narzędzi takich jak Google Analytics czy piksele reklamowe.\n\n- Jedyne ciasteczko to sesja panelu dla pracowników salonu. Klienci go nie dostają.\n- Pamięć przeglądarki (localStorage) zapamiętuje, że animacja wejścia już się wyświetliła, Twoją zgodę na przechylanie zdjęć telefonem (albo jej brak) oraz oprawki dodane do zapytania. Lista oprawek znika po wysłaniu zapytania. Resztę usuniesz, czyszcząc dane strony w przeglądarce.\n- Pamięć sesji (sessionStorage) zapamiętuje tylko miejsce na stronie przy zmianie języka i znika po zamknięciu karty.\n\nTe zapisy zostają na Twoim urządzeniu. Listę oprawek dostajemy dopiero wtedy, gdy wyślesz zapytanie.\n\nDlatego nie pytamy o zgodę na ciasteczka.",
        },
        statystyki: {
          t: "Statystyki odwiedzin",
          p: "Liczymy zbiorcze statystyki, żeby wiedzieć, które części strony są potrzebne: odsłony stron i sekcji, oglądane oprawki, użycie wyszukiwarki i czatu, wysłane formularze. Przy każdym zdarzeniu zapisujemy tylko rodzaj urządzenia (telefon, tablet, komputer), język strony i ogólne źródło wejścia, na przykład wyszukiwarka albo wejście bezpośrednie.\n\nNie zapisujemy adresu IP, identyfikatora przeglądarki ani tego, co wpisujesz w wyszukiwarkę. Adres IP służy tylko przez chwilę do ochrony przed nadużyciami. Z tych statystyk nie da się ustalić, kim jesteś.",
        },
        formularze: {
          t: "Formularze: wizyta, pytanie, rezerwacja",
          p: "Gdy umawiasz wizytę, pytasz o oprawki albo rezerwujesz oprawki lub soczewki, zapisujemy to, co wpiszesz w formularzu:\n\n- imię (i nazwisko, jeśli je podasz), telefon i opcjonalnie e-mail,\n- wybrany salon, usługę, termin albo produkty,\n- treść pytania, jeśli ją napiszesz.\n\nRobimy to, żeby obsłużyć wizytę, odpowiedzieć na pytanie albo przygotować rezerwację (art. 6 ust. 1 lit. b RODO). Zgoda na kontakt pozwala salonowi zadzwonić albo napisać w tej sprawie. Dane trzymamy tak długo, jak trwa obsługa sprawy i rozliczenia, a potem je usuwamy. Dokładne okresy przechowywania: do uzupełnienia przez salon.",
        },
        newsletter: {
          t: "Wiadomości e-mail, które wybierasz",
          p: "W sekcji „Bądź na bieżąco” możesz wybrać, o czym chcesz wiedzieć, i podać adres e-mail. Zapisujemy adres, wybrane tematy, język strony oraz datę i treść zgody. Robimy to na podstawie Twojej zgody (art. 6 ust. 1 lit. a RODO), a pole zgody nigdy nie jest zaznaczone za Ciebie.\n\nJeśli przy zamówieniu soczewek poprosisz o przypomnienie o końcu zapasu, zapisujemy adres, nazwę soczewek i datę przypomnienia, bez mocy.\n\nZgodę możesz wycofać w każdej chwili: linkiem w każdym liście albo w salonie. Wtedy usuwamy adres, wybrane tematy i przypomnienia. Nazwa firmy, która dostarcza listy: do uzupełnienia przez salon.",
        },
        zdrowie: {
          t: "Dane o wzroku",
          p: "Moce soczewek, wyniki badania i inne dane o zdrowiu to dane szczególnej kategorii. Zapisujemy je tylko wtedy, gdy wyraźnie się na to zgodzisz osobnym polem w formularzu (art. 9 ust. 2 lit. a RODO). To pole nigdy nie jest zaznaczone za Ciebie.\n\nDane o zdrowiu nie trafiają do asystenta AI ani do komunikatora Telegram. Zgodę możesz wycofać w każdej chwili w salonie albo telefonicznie, a wtedy te dane usuniemy.",
        },
        czat: {
          t: "Asystent AI w czacie",
          p: "Czat na stronie prowadzi asystent AI, nie człowiek, i mówi o tym na początku rozmowy. Żeby przygotować odpowiedź, treść wiadomości trafia do dostawcy modelu językowego Groq. Dostawca może przetwarzać dane poza Europejskim Obszarem Gospodarczym; podstawę takiego przekazania potwierdza salon.\n\nNie wpisuj w czacie danych o zdrowiu ani danych innych osób. Wiadomości z mocami szkieł i podobnymi danymi serwer zatrzymuje i nie wysyła ich dalej. Czat nie wymaga logowania, a w statystykach zapisujemy tylko to, że rozmowa się odbyła.",
        },
        telegram: {
          t: "Powiadomienia dla salonu",
          p: "Salon może dostawać krótkie raporty w komunikatorze Telegram, na przykład ile jest dziś wizyt. Raporty trafiają tylko do sparowanego konta właściciela salonu i nie zawierają imion klientów ani danych o zdrowiu.",
        },
        odbiorcy: {
          t: "Kto jeszcze widzi dane",
          p: "Dane widzą tylko pracownicy salonu, każdy w zakresie swojej roli: na przykład recepcja nie widzi danych o wzroku. Korzystamy też z firm, które utrzymują serwer strony i bazę danych. Działają na nasze polecenie i nie mogą używać danych do własnych celów. Nazwy tych firm: do uzupełnienia przez salon.\n\nDanych nie sprzedajemy i nie używamy do reklam.",
        },
        prawa: {
          t: "Twoje prawa",
          p: "Masz prawo:\n\n- wiedzieć, jakie dane o Tobie mamy, i dostać ich kopię,\n- poprawić je albo usunąć,\n- ograniczyć ich przetwarzanie albo się mu sprzeciwić,\n- przenieść je do innej firmy,\n- wycofać zgodę w każdej chwili, bez wpływu na to, co zrobiliśmy wcześniej,\n- złożyć skargę do Prezesa Urzędu Ochrony Danych Osobowych (ul. Stawki 2, 00-193 Warszawa).\n\nAby skorzystać z tych praw, przyjdź do salonu albo zadzwoń: {telSkoczow} albo {telWapienica}.",
        },
        zmiany: {
          t: "Zmiany tej polityki",
          p: "Gdy coś się zmieni, zaktualizujemy tę stronę i datę ostatniej zmiany. Zasady korzystania ze strony opisuje {regulamin}.",
        },
      },
    },
    regulamin: {
      tytul: "Regulamin",
      opis: "Zasady strony Optyka Dobner: wizyty, rezerwacja oprawek i soczewek z odbiorem w salonie, płatność na miejscu, bez płatności online.",
      lead: "Krótko o tym, co możesz zrobić przez stronę i jak działa rezerwacja. Przez internet za nic nie płacisz: wszystko rozliczasz w salonie.",
      sekcje: {
        kto: {
          t: "Kto prowadzi stronę",
          p: "Stronę prowadzą salony optyczne:\n\n- {salonSkoczow}\n- {salonWapienica}\n\nDane firmy (pełna nazwa, NIP, wpis do rejestru): do uzupełnienia przez salon.",
        },
        uslugi: {
          t: "Co możesz zrobić przez stronę",
          p: "- obejrzeć oprawki i sprawdzić, w którym salonie są na półce,\n- umówić wizytę: badanie wzroku, dobór soczewek kontaktowych albo przymiarkę oprawek,\n- zapytać o oprawki, zanim przyjedziesz,\n- zarezerwować oprawki albo soczewki z odbiorem w salonie,\n- zadać pytanie asystentowi AI w czacie.\n\nKorzystanie ze strony jest bezpłatne i nie wymaga zakładania konta.",
        },
        wizyty: {
          t: "Wizyty",
          p: "Wizytę umawiasz w wybranym salonie, dniu i godzinie, a potwierdzenie widzisz od razu na stronie. Jeśli nie możesz przyjść, zadzwoń do salonu, żeby zwolnić termin dla innych. Salon może przesunąć wizytę z ważnej przyczyny i wtedy się z Tobą skontaktuje.\n\nBadanie wzroku przeprowadza w salonie osoba z odpowiednimi kwalifikacjami. Nie zastępuje ono pilnej pomocy lekarskiej: przy nagłym pogorszeniu wzroku albo bólu oka zgłoś się od razu do lekarza.",
        },
        rezerwacja: {
          t: "Rezerwacja z odbiorem w salonie",
          p: "Rezerwacja przez stronę nie jest sprzedażą. Salon odkłada dla Ciebie wybrane oprawki albo soczewki na {dni} dni. W tym czasie możesz je obejrzeć, przymierzyć i kupić albo zrezygnować bez żadnych kosztów. Potem rezerwacja wygasa sama.\n\nJeśli czegoś nie ma na półce, salon może to dla Ciebie sprowadzić i zadzwoni, gdy będzie gotowe.",
        },
        platnosc: {
          t: "Ceny i płatność",
          p: "Ceny na stronie są cenami brutto w złotych. Płacisz w salonie, przy odbiorze, w sposób, który salon akceptuje. Strona nie przyjmuje płatności online i nigdy nie prosi o dane karty. Cena okularów korekcyjnych zależy też od szkieł, które dobierzesz w salonie.",
        },
        soczewki: {
          t: "Soczewki kontaktowe",
          p: "Soczewki kontaktowe są wyrobami medycznymi. Używaj ich zgodnie z instrukcją używania lub etykietą.\n\nPonowne zamówienie przez stronę jest dla soczewek, które już nosisz po doborze w salonie. Moce soczewek podajesz tylko wtedy, gdy wyraźnie zgodzisz się na zapis danych o zdrowiu.",
        },
        czat: {
          t: "Asystent AI",
          p: "Odpowiedzi w czacie przygotowuje asystent AI. Mogą zawierać błędy i nie są poradą medyczną. W ważnych sprawach, a zwłaszcza w sprawach zdrowia, zapytaj w salonie.",
        },
        reklamacje: {
          t: "Reklamacje",
          p: "Reklamacje towarów kupionych w salonie przyjmujemy w salonie, zgodnie z przepisami o prawach konsumenta. Uwagi do działania strony zgłoś telefonicznie albo przez formularz kontaktowy.",
        },
        dane: {
          t: "Dane osobowe",
          p: "To, jak przetwarzamy dane z formularzy, czatu i statystyk, opisuje {polityka}.",
        },
        zmiany: {
          t: "Zmiany regulaminu",
          p: "Regulamin może się zmienić, na przykład gdy dojdą nowe usługi. Wizyty i rezerwacje złożone wcześniej obsługujemy na dotychczasowych zasadach.",
        },
      },
    },
  },
  en: {
    spis: "On this page",
    zmiana: "Last updated: 16 December 2026",
    polityka: {
      tytul: "Privacy policy",
      opis: "How the Optyka Dobner site handles data: no tracking cookies, aggregated statistics, forms, AI chat, and eye data only with consent.",
      lead: "A plain account of what happens to your data on this site. The site uses no tracking cookies, so you will not see a consent banner here.",
      sekcje: {
        administrator: {
          t: "Who is responsible for your data",
          p: "The data controller is the shop you contact or book a visit with:\n\n- {salonSkoczow}\n- {salonWapienica}\n\nFull company name, tax number and e-mail address for data protection matters: to be completed by the shop. Until then, call the shop about your data: {telSkoczow} or {telWapienica}.",
        },
        ciasteczka: {
          t: "Cookies and browser storage",
          p: "The site uses no tracking or advertising cookies and no tools such as Google Analytics or advertising pixels.\n\n- The only cookie is the session of the staff panel. Customers never get it.\n- Browser storage (localStorage) remembers that the intro animation has already played, whether you allowed photos to follow the tilt of your phone, and the frames you added to your enquiry. The list of frames is removed once you send the enquiry. You can delete the rest by clearing the site data in your browser.\n- Session storage (sessionStorage) only remembers your place on the page when you switch language and disappears when you close the tab.\n\nThese entries stay on your device. We receive the list of frames only when you send the enquiry.\n\nThat is why we do not ask for cookie consent.",
        },
        statystyki: {
          t: "Visit statistics",
          p: "We count aggregated statistics to know which parts of the site are useful: page and section views, frames viewed, use of search and chat, forms sent. With each event we store only the device type (phone, tablet, computer), the page language and a general source, for example a search engine or a direct visit.\n\nWe do not store your IP address, a browser identifier or what you type into the search. The IP address is used only for a moment to protect against abuse. These statistics cannot tell who you are.",
        },
        formularze: {
          t: "Forms: visit, question, reservation",
          p: "When you book a visit, ask about frames or reserve frames or lenses, we store what you type into the form:\n\n- your first name (and surname, if you give it), phone number and optionally e-mail,\n- the chosen shop, service, date or products,\n- the text of your question, if you write one.\n\nWe do this to handle the visit, answer the question or prepare the reservation (Art. 6(1)(b) GDPR). Consent to contact lets the shop call or write to you about it. We keep the data while the matter and its settlement last, and then delete it. Exact retention periods: to be completed by the shop.",
        },
        newsletter: {
          t: "Emails you choose",
          p: "In the \"Stay in the loop\" section you can choose what you want to hear about and leave your email address. We store the address, the chosen topics, the language of the site, and the date and wording of your consent. We do this on the basis of your consent (Art. 6(1)(a) GDPR), and the consent box is never ticked for you.\n\nIf you ask for a reminder about the end of your supply when ordering lenses, we store the address, the name of the lenses and the reminder date, without the powers.\n\nYou can withdraw your consent at any time: with the link in every email or at the shop. We then delete the address, the topics and the reminders. The name of the company that delivers the emails: to be completed by the shop.",
        },
        zdrowie: {
          t: "Eye data",
          p: "Lens powers, exam results and other health data are a special category of data. We store them only if you clearly agree to it with a separate field in the form (Art. 9(2)(a) GDPR). That field is never ticked for you.\n\nHealth data never goes to the AI assistant or to the Telegram messenger. You can withdraw your consent at any time in the shop or by phone, and we will then delete that data.",
        },
        czat: {
          t: "AI assistant in the chat",
          p: "The chat on this site is run by an AI assistant, not a person, and it says so at the start of the conversation. To prepare an answer, the message is sent to the language model provider Groq. The provider may process data outside the European Economic Area; the shop confirms the legal basis for such a transfer.\n\nDo not type health data or other people's data into the chat. The server holds back messages containing lens powers and similar data and does not send them on. The chat needs no login, and our statistics only record that a conversation took place.",
        },
        telegram: {
          t: "Notifications for the shop",
          p: "The shop can receive short reports in the Telegram messenger, for example how many visits there are today. Reports go only to the paired account of the shop owner and never contain customer names or health data.",
        },
        odbiorcy: {
          t: "Who else sees the data",
          p: "Only shop staff see the data, each within their role: for example the front desk does not see eye data. We also use companies that host the site server and the database. They act on our instructions and may not use the data for their own purposes. Names of these companies: to be completed by the shop.\n\nWe do not sell data and do not use it for advertising.",
        },
        prawa: {
          t: "Your rights",
          p: "You have the right to:\n\n- know what data we hold about you and get a copy,\n- correct it or have it deleted,\n- restrict its processing or object to it,\n- move it to another company,\n- withdraw consent at any time, without affecting what we did before,\n- lodge a complaint with the President of the Personal Data Protection Office (ul. Stawki 2, 00-193 Warszawa, Poland).\n\nTo use these rights, come to the shop or call: {telSkoczow} or {telWapienica}.",
        },
        zmiany: {
          t: "Changes to this policy",
          p: "If anything changes, we will update this page and the date of the last change. The rules for using the site are in the {regulamin}.",
        },
      },
    },
    regulamin: {
      tytul: "Terms",
      opis: "Terms of the Optyka Dobner site: visits, reserving frames and lenses for pickup in the shop, payment on site, no online payment.",
      lead: "A short guide to what you can do on this site and how reservations work. You pay nothing online: everything is settled in the shop.",
      sekcje: {
        kto: {
          t: "Who runs the site",
          p: "The site is run by the optician shops:\n\n- {salonSkoczow}\n- {salonWapienica}\n\nCompany details (full name, tax number, register entry): to be completed by the shop.",
        },
        uslugi: {
          t: "What you can do here",
          p: "- browse frames and see which shop has them on the shelf,\n- book a visit: eye exam, contact lens fitting or frame fitting,\n- ask about frames before you come in,\n- reserve frames or lenses for pickup in the shop,\n- ask the AI assistant a question in the chat.\n\nUsing the site is free and needs no account.",
        },
        wizyty: {
          t: "Visits",
          p: "You book a visit at the shop, day and time you choose, and see the confirmation straight away. If you cannot come, call the shop so the slot is free for others. The shop may move a visit for an important reason and will then contact you.\n\nEye exams are carried out in the shop by a qualified person. They do not replace urgent medical help: if your sight gets worse suddenly or your eye hurts, see a doctor right away.",
        },
        rezerwacja: {
          t: "Reservation with pickup in the shop",
          p: "A reservation on the site is not a sale. The shop sets the chosen frames or lenses aside for you for {dni} days. During that time you can look at them, try them on and buy them, or change your mind at no cost. After that the reservation simply expires.\n\nIf something is not on the shelf, the shop can order it for you and will call when it is ready.",
        },
        platnosc: {
          t: "Prices and payment",
          p: "Prices on the site are gross prices in Polish złoty. You pay in the shop, at pickup, in any way the shop accepts. The site takes no online payments and never asks for card details. The price of prescription glasses also depends on the lenses you choose in the shop.",
        },
        soczewki: {
          t: "Contact lenses",
          p: "Contact lenses are medical devices. Use them according to the instructions for use or the label.\n\nReordering on the site is for lenses you already wear after a fitting in the shop. You enter lens powers only if you clearly agree to your health data being stored.",
        },
        czat: {
          t: "AI assistant",
          p: "Answers in the chat are prepared by an AI assistant. They may contain mistakes and are not medical advice. For important matters, and especially health, ask in the shop.",
        },
        reklamacje: {
          t: "Complaints",
          p: "Complaints about goods bought in the shop are handled in the shop, in line with consumer law. Report problems with the site by phone or through the contact form.",
        },
        dane: {
          t: "Personal data",
          p: "How we process data from forms, the chat and statistics is described in the {polityka}.",
        },
        zmiany: {
          t: "Changes to the terms",
          p: "These terms may change, for example when new services are added. Visits and reservations made earlier are handled under the previous rules.",
        },
      },
    },
  },
  it: {
    spis: "In questa pagina",
    zmiana: "Ultimo aggiornamento: 16 dicembre 2026",
    polityka: {
      tytul: "Informativa sulla privacy",
      opis: "Come il sito Optyka Dobner tratta i dati: nessun cookie di tracciamento, statistiche aggregate, moduli, chat AI e dati sulla vista solo con consenso.",
      lead: "In parole semplici, cosa succede ai tuoi dati su questo sito. Il sito non usa cookie di tracciamento, quindi qui non vedrai banner per il consenso.",
      sekcje: {
        administrator: {
          t: "Chi è responsabile dei tuoi dati",
          p: "Titolare del trattamento è il negozio che contatti o presso cui prenoti una visita:\n\n- {salonSkoczow}\n- {salonWapienica}\n\nRagione sociale completa, partita IVA e indirizzo e-mail per la protezione dei dati: da completare a cura del negozio. Fino ad allora, per i tuoi dati chiama il negozio: {telSkoczow} oppure {telWapienica}.",
        },
        ciasteczka: {
          t: "Cookie e memoria del browser",
          p: "Il sito non usa cookie di tracciamento o pubblicitari e nessuno strumento come Google Analytics o pixel pubblicitari.\n\n- L'unico cookie è la sessione del pannello per il personale del negozio. I clienti non lo ricevono mai.\n- La memoria del browser (localStorage) ricorda che l'animazione d'ingresso è già stata mostrata, se hai permesso alle foto di seguire l'inclinazione del telefono e le montature aggiunte alla richiesta. L'elenco delle montature sparisce dopo l'invio della richiesta. Il resto si elimina cancellando i dati del sito nel browser.\n- La memoria di sessione (sessionStorage) ricorda solo il punto della pagina quando cambi lingua e sparisce chiudendo la scheda.\n\nQuesti dati restano sul tuo dispositivo. L'elenco delle montature ci arriva solo quando invii la richiesta.\n\nPer questo non chiediamo il consenso ai cookie.",
        },
        statystyki: {
          t: "Statistiche delle visite",
          p: "Contiamo statistiche aggregate per capire quali parti del sito servono: visualizzazioni di pagine e sezioni, montature guardate, uso della ricerca e della chat, moduli inviati. Per ogni evento salviamo solo il tipo di dispositivo (telefono, tablet, computer), la lingua della pagina e una provenienza generica, per esempio un motore di ricerca o un accesso diretto.\n\nNon salviamo l'indirizzo IP, un identificativo del browser né ciò che scrivi nella ricerca. L'indirizzo IP serve solo per un attimo a proteggere da abusi. Da queste statistiche non si può capire chi sei.",
        },
        formularze: {
          t: "Moduli: visita, domanda, prenotazione",
          p: "Quando prenoti una visita, chiedi informazioni su una montatura o prenoti montature o lenti, salviamo ciò che scrivi nel modulo:\n\n- nome (e cognome, se lo indichi), telefono e facoltativamente e-mail,\n- negozio, servizio, data o prodotti scelti,\n- il testo della domanda, se la scrivi.\n\nLo facciamo per gestire la visita, rispondere alla domanda o preparare la prenotazione (art. 6, par. 1, lett. b GDPR). Il consenso al contatto permette al negozio di chiamarti o scriverti per questo. Conserviamo i dati per il tempo necessario alla pratica e ai conteggi, poi li cancelliamo. Periodi di conservazione precisi: da completare a cura del negozio.",
        },
        newsletter: {
          t: "Le e-mail che scegli",
          p: "Nella sezione \"Le novità, per te\" puoi scegliere che cosa vuoi sapere e lasciare il tuo indirizzo e-mail. Salviamo l'indirizzo, i temi scelti, la lingua del sito, la data e il testo del consenso. Lo facciamo in base al tuo consenso (art. 6, par. 1, lett. a GDPR) e la casella non è mai selezionata al posto tuo.\n\nSe quando ordini le lenti chiedi un promemoria per la fine della scorta, salviamo l'indirizzo, il nome delle lenti e la data del promemoria, senza le gradazioni.\n\nPuoi revocare il consenso in qualsiasi momento: con il link in ogni e-mail o in negozio. Allora cancelliamo l'indirizzo, i temi e i promemoria. Nome dell'azienda che consegna le e-mail: da completare a cura del negozio.",
        },
        zdrowie: {
          t: "Dati sulla vista",
          p: "Le diottrie delle lenti, i risultati dell'esame e altri dati sanitari sono dati di categoria particolare. Li salviamo solo se acconsenti esplicitamente con un campo separato del modulo (art. 9, par. 2, lett. a GDPR). Quel campo non è mai spuntato al posto tuo.\n\nI dati sanitari non vanno mai all'assistente AI né al messenger Telegram. Puoi revocare il consenso in qualsiasi momento in negozio o per telefono, e allora cancelleremo quei dati.",
        },
        czat: {
          t: "Assistente AI nella chat",
          p: "La chat del sito è gestita da un assistente AI, non da una persona, e lo dice all'inizio della conversazione. Per preparare la risposta, il messaggio viene inviato al fornitore del modello linguistico Groq. Il fornitore può trattare i dati fuori dallo Spazio economico europeo; la base giuridica di tale trasferimento è confermata dal negozio.\n\nNon scrivere nella chat dati sanitari o dati di altre persone. Il server blocca i messaggi con diottrie e dati simili e non li inoltra. La chat non richiede accesso e nelle statistiche registriamo solo che la conversazione è avvenuta.",
        },
        telegram: {
          t: "Notifiche per il negozio",
          p: "Il negozio può ricevere brevi resoconti nel messenger Telegram, per esempio quante visite ci sono oggi. I resoconti arrivano solo all'account associato del titolare del negozio e non contengono nomi dei clienti né dati sanitari.",
        },
        odbiorcy: {
          t: "Chi altro vede i dati",
          p: "I dati li vede solo il personale del negozio, ciascuno secondo il proprio ruolo: per esempio la reception non vede i dati sulla vista. Ci serviamo anche di aziende che gestiscono il server del sito e il database. Agiscono su nostra istruzione e non possono usare i dati per scopi propri. Nomi di queste aziende: da completare a cura del negozio.\n\nNon vendiamo i dati e non li usiamo per la pubblicità.",
        },
        prawa: {
          t: "I tuoi diritti",
          p: "Hai il diritto di:\n\n- sapere quali dati abbiamo su di te e riceverne una copia,\n- correggerli o farli cancellare,\n- limitarne il trattamento od opporti,\n- trasferirli a un'altra azienda,\n- revocare il consenso in qualsiasi momento, senza effetti su quanto fatto prima,\n- presentare reclamo al Presidente dell'Ufficio per la protezione dei dati personali (ul. Stawki 2, 00-193 Varsavia, Polonia).\n\nPer esercitare questi diritti vieni in negozio o chiama: {telSkoczow} oppure {telWapienica}.",
        },
        zmiany: {
          t: "Modifiche a questa informativa",
          p: "Se qualcosa cambia, aggiorneremo questa pagina e la data dell'ultima modifica. Le regole d'uso del sito sono nei {regulamin}.",
        },
      },
    },
    regulamin: {
      tytul: "Termini",
      opis: "Termini del sito Optyka Dobner: visite, prenotazione di montature e lenti con ritiro in negozio, pagamento sul posto, nessun pagamento online.",
      lead: "In breve, cosa puoi fare sul sito e come funziona la prenotazione. Online non paghi nulla: tutto si regola in negozio.",
      sekcje: {
        kto: {
          t: "Chi gestisce il sito",
          p: "Il sito è gestito dai negozi di ottica:\n\n- {salonSkoczow}\n- {salonWapienica}\n\nDati dell'azienda (ragione sociale, partita IVA, iscrizione al registro): da completare a cura del negozio.",
        },
        uslugi: {
          t: "Cosa puoi fare sul sito",
          p: "- guardare le montature e vedere in quale negozio sono disponibili,\n- prenotare una visita: esame della vista, applicazione di lenti a contatto o prova montature,\n- chiedere informazioni sulle montature prima di passare,\n- prenotare montature o lenti da ritirare in negozio,\n- fare una domanda all'assistente AI nella chat.\n\nUsare il sito è gratuito e non serve creare un account.",
        },
        wizyty: {
          t: "Visite",
          p: "Prenoti la visita nel negozio, nel giorno e all'ora che scegli, e vedi subito la conferma. Se non puoi venire, chiama il negozio per liberare l'orario per altri. Il negozio può spostare la visita per un motivo importante e in quel caso ti contatterà.\n\nL'esame della vista è svolto in negozio da una persona qualificata. Non sostituisce un aiuto medico urgente: se la vista peggiora all'improvviso o l'occhio fa male, vai subito da un medico.",
        },
        rezerwacja: {
          t: "Prenotazione con ritiro in negozio",
          p: "La prenotazione sul sito non è una vendita. Il negozio mette da parte per te le montature o le lenti scelte per {dni} giorni. In quel periodo puoi vederle, provarle e comprarle, oppure rinunciare senza alcun costo. Poi la prenotazione scade da sola.\n\nSe qualcosa non è disponibile, il negozio può ordinarlo per te e ti chiamerà quando sarà pronto.",
        },
        platnosc: {
          t: "Prezzi e pagamento",
          p: "I prezzi sul sito sono prezzi lordi in złoty polacchi. Paghi in negozio, al ritiro, nei modi accettati dal negozio. Il sito non accetta pagamenti online e non chiede mai i dati della carta. Il prezzo degli occhiali da vista dipende anche dalle lenti che sceglierai in negozio.",
        },
        soczewki: {
          t: "Lenti a contatto",
          p: "Le lenti a contatto sono dispositivi medici. Usale secondo le istruzioni per l'uso o l'etichetta.\n\nIl riordino sul sito è per le lenti che porti già dopo l'applicazione in negozio. Indichi le diottrie solo se acconsenti esplicitamente al salvataggio dei dati sanitari.",
        },
        czat: {
          t: "Assistente AI",
          p: "Le risposte nella chat sono preparate da un assistente AI. Possono contenere errori e non sono un consiglio medico. Per le questioni importanti, e soprattutto per la salute, chiedi in negozio.",
        },
        reklamacje: {
          t: "Reclami",
          p: "I reclami sui prodotti acquistati in negozio si presentano in negozio, secondo le norme sui diritti dei consumatori. Segnala i problemi del sito per telefono o con il modulo di contatto.",
        },
        dane: {
          t: "Dati personali",
          p: "Come trattiamo i dati dei moduli, della chat e delle statistiche è descritto nell'{polityka}.",
        },
        zmiany: {
          t: "Modifiche ai termini",
          p: "I termini possono cambiare, per esempio quando si aggiungono nuovi servizi. Visite e prenotazioni fatte prima restano regolate dalle condizioni precedenti.",
        },
      },
    },
  },
});
