/*
 * PRELOADER "Wejście": rusza z pierwszym malowaniem strony i nie czeka na Reacta ani na paczki JS.
 *
 * Rozmyte OPTYKA DOBNER, z prawego dołu wpadają okulary (te same z szylkretu co w hero), obracają się przodem i stają na
 * logo. Litery rozsuwają się przy tym na dwie połówki, po jednej na szkło, i przez szkła są ostre. Krótki oddech, okulary
 * mijają widza, połówki schodzą się w locie i każdy wiersz siada dokładnie na swoim wierszu h1.
 *
 * Warstwy zamiast filmu: litery to krzywe z czcionki, okulary to przezroczyste AVIF z Blendera (blender/wejscie4.py):
 * jedno ostre zdjęcie z przodu i arkusz 12 ujęć skrętu, 5 ujęć przelotu i miękkiego cienia. Razem 116 KB, telefon 81 KB.
 * Obrys szkieł pochodzi z tej samej sceny (wejscie-okulary.ts), więc maska ostrych liter pasuje do oprawy w każdym ujęciu.
 * Każda litera istnieje raz: poza szkłami rozmyta, w szkle ostra, w tym samym miejscu. Gdy okulary staną, wszystkie litery
 * są w szkłach, więc podmiana maski na samodzielne ostre logo niczego nie zmienia na ekranie.
 *
 * Ruch jest policzony z góry i zapisany w Web Animations (tylko transform i opacity), więc gra na wątku składania i nie
 * tnie się, gdy telefon w tym samym czasie rozpakowuje stronę. Animowany blur() zatrzymałby go na głównym wątku, dlatego
 * rozmycie logo maleje skalą: pudełko ze stałym blurem się zmniejsza, a litery w nim rosną tyle samo.
 * Ruch poprzedza próba (PROBA): karta graficzna rysuje wszystko zawczasu, niewidocznie, pod stojącym logo.
 * Z tego samego powodu każda animacja działa od zera (fill: both) i ma na elemencie własną właściwość: ujęcia przełączają
 * skokowe klucze na wspólnej osi czasu (widac). Sprawdzone z głównym wątkiem zatrzymanym na 2 s: całość gra do końca.
 * Zdjęcia nie zdążyły w CZEKA ms, oszczędzanie danych, 2g albo przeglądarka bez AVIF: samo logo łapie ostrość i leci do h1,
 * bez żadnych okularów. Oceny "3g" nie słuchamy: Chrome zgaduje ją z opóźnień i podaje także na szybkim łączu (tak było na
 * komputerze właściciela), więc decyduje zegar, a nie szacunek. Pomiń (guzik, Esc, Enter, spacja, kółko, palec): wszystko
 * przyspiesza i logo siada na miejscu.
 *
 * Napisy i guziki hero też wchodzą z tego planu (data-pod; "guziki": szkło guzików już się rysuje), więc pojawiają się o czasie
 * nawet wtedy, gdy React akurat pracuje.
 *
 * Stany sekcji hero: data-wejscie = "gra" | "pokaz" (strona się pokazuje, logo jeszcze leci) | "koniec";
 * data-logo="czeka": h1 czeka pod lecącym logo (a gdy czcionka się spóźnia, także pod tym, które już usiadło);
 * data-siec: łącze wolne dla klatek karuzeli; data-wolne: hero stoi, WebGL galerii pod spodem może ruszyć. Zdarzenia na sekcji: wejscie:pokaz, wejscie:koniec, wejscie:siec. React tylko ich słucha (podepnijWejscie).
 */
import { ARKUSZE, CZASY, SZKLA, SZKLO, UJECIA } from "./wejscie-okulary";

/**
 * Preloader gra przy każdym pełnym wczytaniu strony (także po odświeżeniu; życzenie właściciela z 18.12). Nie gra przy
 * prefers-reduced-motion, przy wejściu z linku do sekcji (#wizyta), gdy strona jest już przewinięta, ani przy nawigacji
 * wewnątrz strony (wtedy skrypt w HTML się nie wykonuje). Ten klucz w localStorage pomija go tylko w testach automatycznych.
 */
export const KLUCZ_BEZ_WEJSCIA = "dobner:bez-wejscia";

/** ms od pierwszego malowania: dłużej na zdjęcia okularów nie czekamy */
const CZEKA = 1400;

/** ms od pierwszego malowania do wylądowania logo: spóźniony start przyspiesza ruch (najwyżej 1,25 raza), żeby się zmieścić */
const CALOSC = 2300;

/** ms od pierwszego malowania: wcześniej plan nie rusza, żeby rozmyte logo było widać, zanim wpadną okulary */
const OKO = 50;

/**
 * Próba: plan zaczyna się od PROBA ms, w których wszystko, co zaraz zagra, leży na środku ekranu z kryciem 0,002 (na ekranie nie
 * zmienia to ani jednego piksela). Karta graficzna robi wtedy całą wolną robotę pod stojącym logo: rysuje warstwy w docelowej
 * wielkości i przygotowuje swoje programy. Bez próby robiła to w trakcie wjazdu i okulary stawały w pół drogi na 0,2-0,4 s.
 * Gdy SPOKOJNE klatek z rzędu przejdzie bez zacięcia, resztę próby przeskakujemy (zostaje ROZBIEG ms); gdy zdjęcia się spóźniły,
 * próba jest krótsza o to spóźnienie. Gdy główny wątek jest
 * akurat zajęty hydratacją, plan dochodzi do wjazdu sam.
 *
 * Klatki stoją ponad 100 ms, a główny wątek żyje (serce bije): karta graficzna jest "zimna" (nowa przeglądarka albo świeża
 * aktualizacja) i każde nowe szkło zatrzyma obraz. Szkło guzików rysujemy więc, gdy okulary stoją, a przy zimnej karcie menu,
 * pasek i guziki pokazują się dopiero w chwili lądowania, żeby nie zatrzymać logo w locie.
 */
const PROBA = 400,
  SPOKOJNE = 4,
  ROZBIEG = 30;

/**
 * Zakładka (ms): gdy okulary ruszają na widza, ostry przód zostaje chwilę w pół krycia pod pierwszym ujęciem przelotu. Przeglądarka
 * bywa spóźniona z nową warstwą o klatkę albo dwie i bez zakładki okulary czasem mrugały w tym miejscu.
 */
const ZAKLADKA = 34;

/** ms od startu okularów: stają na logo, ruszają na widza (do tej chwili czyta się logo przez szkła) */
const STAJA = 640,
  RUSZAJA = 950;

/** ms lotu logo na tytuł */
const LOT = 560;

/** ms po wylądowaniu: dopiero wtedy rusza WebGL galerii pod hero (data-wolne, reguła w kino.css); ruch odwiedzającego zwalnia go od razu */
const SPOKOJ = 1800;

/**
 * Decyzja przed pierwszym malowaniem; zdjęcia zaczynają się pobierać i dekodować od razu, obok CSS i czcionek. Jedna obietnica na
 * oba zdjęcia: start okularów to jedno zadanie głównego wątku, a nie kilka, z których każde czekałoby za hydratacją.
 */
export const SKRYPT_DECYZJI = `<script>(function(){try{var s=document.currentScript.closest("section"),m=matchMedia;if(!s||m("(prefers-reduced-motion: reduce)").matches||!Element.prototype.animate)return;if(location.search.indexOf("wejscie")<0){if(location.hash.length>1||scrollY>40||localStorage.getItem("${KLUCZ_BEZ_WEJSCIA}"))return}s.setAttribute("data-wejscie","gra");var c=navigator.connection||{},t=m("(max-width: 640px), (max-height: 480px)").matches?"m":"d";s.__okulary={t:t,i:c.saveData||/2g/.test(c.effectiveType||"")?[]:["przod","skret"].map(function(n){var i=new Image;i.alt="";i.fetchPriority="high";i.src="/kino/wejscie4-"+n+(t=="m"?"-m":"")+".avif";return i})};s.__okulary.p=s.__okulary.i.length?Promise.all(s.__okulary.i.map(function(i){return i.decode()})):Promise.reject();s.__okulary.p.catch(function(){})}catch(e){}})()</script>`;

/**
 * Połówki logo: krzywe z dobner-tablica.ttf w 1/1000 em. W hero wiersze mają szerokość 3630 i 3820, a ich linie bazowe dzieli
 * 640 (line-height .64), więc na kartce stoją dokładnie tak samo, tylko mniejsze.
 */
const OPT = "M50 -250Q50 -306 70 -354Q89 -402 124 -436Q158 -471 206 -490Q254 -510 310 -510Q366 -510 414 -490Q462 -471 497 -436Q531 -402 551 -354Q570 -306 570 -250Q570 -194 551 -146Q531 -98 497 -63Q462 -29 414 -9Q366 10 310 10Q254 10 206 -9Q158 -29 124 -63Q89 -98 70 -146Q50 -194 50 -250ZM155 -250Q155 -214 167 -184Q178 -154 199 -132Q219 -110 248 -97Q276 -85 310 -85Q344 -85 373 -97Q401 -110 422 -132Q442 -154 454 -184Q465 -214 465 -250Q465 -286 454 -316Q442 -346 422 -368Q401 -390 373 -402Q344 -415 310 -415Q276 -415 248 -402Q219 -390 199 -368Q178 -346 167 -316Q155 -286 155 -250ZM1205 -350Q1205 -285 1164 -245Q1123 -205 1055 -205L795 -205L795 0L695 0L695 -500L1055 -500Q1123 -500 1164 -459Q1205 -418 1205 -350ZM1105 -360Q1105 -383 1092 -396Q1078 -410 1055 -410L795 -410L795 -295L1055 -295Q1078 -295 1092 -308Q1105 -322 1105 -345ZM1270 -500L1770 -500L1770 -410L1570 -410L1570 0L1470 0L1470 -410L1270 -410Z";
const YKA = "M2043 -350Q2067 -312 2078 -286Q2085 -272 2089 -260L2091 -260Q2095 -272 2102 -286Q2108 -299 2117 -315Q2125 -331 2137 -350L2234 -500L2350 -500L2140 -175L2140 0L2040 0L2040 -175L1830 -500L1945 -500ZM2445 -500L2545 -500L2545 -259L2814 -500L2956 -500L2723 -291L2956 0L2834 0L2652 -227L2545 -131L2545 0L2445 0ZM3472 0L3431 -100L3167 -100L3126 0L3020 0L3225 -500L3375 -500L3580 0ZM3304 -410L3294 -410L3204 -190L3394 -190Z";
const DOB = "M325 -500Q381 -500 429 -481Q477 -463 512 -429Q546 -396 566 -350Q585 -304 585 -250Q585 -196 566 -150Q546 -104 512 -71Q477 -38 429 -19Q381 0 325 0L75 0L75 -500ZM175 -90L325 -90Q359 -90 388 -102Q416 -114 437 -135Q457 -156 469 -185Q480 -215 480 -250Q480 -285 469 -314Q457 -343 437 -364Q416 -386 388 -398Q359 -410 325 -410L175 -410ZM685 -250Q685 -306 705 -354Q724 -402 759 -436Q793 -471 841 -490Q889 -510 945 -510Q1001 -510 1049 -490Q1097 -471 1132 -436Q1166 -402 1186 -354Q1205 -306 1205 -250Q1205 -194 1186 -146Q1166 -98 1132 -63Q1097 -29 1049 -9Q1001 10 945 10Q889 10 841 -9Q793 -29 759 -63Q724 -98 705 -146Q685 -194 685 -250ZM790 -250Q790 -214 802 -184Q813 -154 834 -132Q854 -110 883 -97Q911 -85 945 -85Q979 -85 1008 -97Q1036 -110 1057 -132Q1077 -154 1089 -184Q1100 -214 1100 -250Q1100 -286 1089 -316Q1077 -346 1057 -368Q1036 -390 1008 -402Q979 -415 945 -415Q911 -415 883 -402Q854 -390 834 -368Q813 -346 802 -316Q790 -286 790 -250ZM1765 -256Q1796 -240 1813 -213Q1830 -186 1830 -150Q1830 -82 1789 -41Q1748 0 1680 0L1330 0L1330 -500L1660 -500Q1728 -500 1769 -459Q1810 -418 1810 -350Q1810 -290 1765 -256ZM1680 -205L1430 -205L1430 -90L1680 -90Q1703 -90 1717 -103Q1730 -117 1730 -140L1730 -155Q1730 -178 1717 -191Q1703 -205 1680 -205ZM1660 -410L1430 -410L1430 -295L1660 -295Q1683 -295 1697 -308Q1710 -322 1710 -345L1710 -360Q1710 -383 1697 -396Q1683 -410 1660 -410Z";
const NER = "M2050 -500L2360 -155L2360 -500L2460 -500L2460 0L2370 0L2060 -345L2060 0L1960 0L1960 -500ZM2610 -500L3100 -500L3100 -410L2710 -410L2710 -295L3000 -295L3000 -205L2710 -205L2710 -90L3100 -90L3100 0L2610 0ZM3614 -206Q3626 -192 3632 -182L3745 0L3632 0L3505 -205L3335 -205L3335 0L3235 0L3235 -500L3595 -500Q3663 -500 3704 -459Q3745 -418 3745 -350Q3745 -290 3710 -251Q3674 -212 3614 -206ZM3595 -410L3335 -410L3335 -295L3595 -295Q3618 -295 3632 -308Q3645 -322 3645 -345L3645 -360Q3645 -383 3632 -396Q3618 -410 3595 -410Z";
/** środki wierszy i linie bazowe względem środka logo */
const SRODKI = [1815, 1910],
  BAZY = [-70, 570];
/** szerokości wierszy w czcionce: z nich liczy się miejsce na h1, gdy czcionka jeszcze się pobiera */
const SZEROKOSCI = [3610, 3800];
/** wielkość liter: ile szerokości frontu okularów ma jedna jednostka em/1000 (połówka mieści się w szkle z oddechem) */
const JEDN = 0.000145;
/** o tyle (w szerokościach frontu) rozsuwają się połówki: stają w połowie drogi między zausznikiem a nosem, z tym samym oddechem po obu stronach */
const ROZSUN = [-0.0917, 0.093];

/** połówka z dwoma wierszami; pole rysunku ma środek w środku logo, więc skalowanie od środka elementu nic nie przesuwa */
const polowka = (a: string, b: string) =>
  `<svg class="kw-pol" viewBox="-1840 -585 3680 1170"><use href="#${a}" x="-${SRODKI[0]}" y="${BAZY[0]}"/><use href="#${b}" x="-${SRODKI[1]}" y="${BAZY[1]}"/></svg>`;
const POLOWKI = polowka("kw-opt", "kw-dob") + polowka("kw-yka", "kw-ner");
/** cztery kawałki lecącego logo: [krzywa, wiersz, lewy brzeg, szerokość] */
const KAWALKI: [string, number, number, number][] = [
  ["kw-opt", 0, 40, 1740],
  ["kw-yka", 0, 1820, 1770],
  ["kw-dob", 1, 65, 1775],
  ["kw-ner", 1, 1950, 1805],
];

/* przygotuj(): ujęcia wycięte z arkusza leżą na płótnach w zwykłej pamięci (willReadFrequently). Płótna w karcie graficznej
   zakładały przy pierwszym kontekst GPU i czekały na kartę (na telefonie ok. 0,3 s postoju tuż przed startem okularów). */
const SKRYPT = `(function(){
var l=document.currentScript.parentNode,s=l.closest("section");if(!s||s.getAttribute("data-wejscie")!=="gra")return;
var q=function(c){return l.querySelector(c)},F=s.__okulary,A=[],ile=0,szer=l.offsetWidth,gra=0,kon=0,szybko=0,film=0,t0=0,ost=0,plyn=0,bicie=0,zimna=0,ruszyl=0,gotowe=0,brak=!F,pismo=0,G,
U=${JSON.stringify(UJECIA)},R=${JSON.stringify(ARKUSZE)},B=${JSON.stringify(SZKLO)},M=${JSON.stringify(SZKLA)},N=M.length,P=U.length-N-2,
Kl=${CZASY.skret},C=${JSON.stringify(CZASY.przelot)},Bl=${JSON.stringify(CZASY.blisko)},K=${JSON.stringify(KAWALKI)},Sr=${JSON.stringify(SRODKI)},Ba=${JSON.stringify(BAZY)},Sz=${JSON.stringify(SZEROKOSCI)},Ro=${JSON.stringify(ROZSUN)},J=${JEDN},
T1=${STAJA},T2=${RUSZAJA},T3=T2+C[2],O=0,Pz=T2+C[0],H=T1+20,Tk,z0,x0,y0,uj=[],okna=[],
Z="cubic-bezier(.55,0,.1,1)",X="cubic-bezier(.16,1,.3,1)";
function wyslij(n){s.dispatchEvent(new CustomEvent("wejscie:"+n))}
function siec(){if(!s.hasAttribute("data-siec")){s.setAttribute("data-siec","");wyslij("siec")}}
function an(e,k,a,b,z){var x=e.animate(k,{duration:b-a,delay:a+O,easing:z||"linear",fill:"both"});A.push(x);return x}
function plan(e,k,b){for(var i=0;i<k.length;i++)k[i].offset=Math.min(1,Math.max(0,(O+k[i].offset)/(O+b)));an(e,k,-O,b)}
function widac(e,a,b,c,p,z){var S="step-end",k=[];O&&k.push({opacity:p||.002,offset:-O,easing:S});k.push({opacity:a>0?0:1,offset:0,easing:S});a>0&&k.push({opacity:1,offset:a,easing:S});c&&k.push({opacity:1,offset:c});z&&k.push({opacity:.5,offset:b,easing:S});b<Tk&&k.push({opacity:0,offset:b+(z||0),easing:S});k.push({opacity:b<Tk?0:1,offset:Tk});plan(e,k,Tk)}
function tor(e,a,b,f){var k=[],m=Math.ceil((b-a)/12),i;O&&k.push({transform:"none",offset:-O,easing:"step-end"});a>0&&k.push({transform:f(a),offset:0});for(i=0;i<=m;i++)k.push({transform:f(a+(b-a)*i/m),offset:a+(b-a)*i/m});plan(e,k,b)}
function znak(t,f){an(q(".kw-defs"),[{opacity:1},{opacity:1}],-O,t).onfinish=f}
function pokaz(){if(s.getAttribute("data-wejscie")!=="gra")return;s.setAttribute("data-logo","czeka");s.setAttribute("data-wejscie","pokaz");
siec();wyslij("pokaz")}
function wolne(){s.setAttribute("data-wolne","")}
function koniec(){if(kon)return;kon=1;zdejmij();pokaz();s.removeAttribute("data-logo");s.setAttribute("data-wejscie","koniec");
setTimeout(sprzataj,300);function sprzataj(){if(l.hidden)return;l.hidden=true;removeEventListener("scroll",dosc);A.forEach(function(x){x.cancel()});uj.concat(okna).forEach(function(e){e.remove()})}
wyslij("koniec");if(!gra||!l.animate){sprzataj();wolne();return}
var o=q(".kw-logo").animate([{opacity:1},{opacity:0}],{duration:120,delay:40,fill:"both"}),dosc=function(){o.finish()};
setTimeout(wolne,${SPOKOJ});["scroll","wheel","touchstart","pointerdown","keydown"].forEach(function(n){addEventListener(n,wolne,{once:true,passive:true,capture:true})});
addEventListener("scroll",dosc,{once:true,passive:true});
o.onfinish=sprzataj}
function poza(t){var u=1-Math.min(1,t/T1),w=Math.min(1,Math.max(0,(t-T1+140)/(T2-T1+140))),a=1+.16*u*u*u+.03*(1-Math.cos(w*Math.PI))/2,y=y0*u*u*u;
if(t>T2){a=1/(1-Bl[0]-(Bl[1]-Bl[0])*Math.pow((t-T2)/C[2],Bl[2]));y-=.05*(a-1.03)}return[x0*u*u*u*u*G,y*G,a]}
function rozsun(t){var u=Math.min(1,Math.max(0,(t-60)/(T1-120)));return 1-Math.pow(1-u,3)*(1+3*u)}
function pudlo(e,b,g){e.style.left=b[0]*g+"px";e.style.top=b[1]*g+"px";e.style.width=b[2]*g+"px";e.style.height=b[3]*g+"px"}
function obrys(m){for(var d="",j=0;j<2;j++)for(var i=0,c=m[j];i<B.length;i++){var x=j?-B[i][0]:B[i][0],y=B[i][1];
d+=(i?"L":"M")+(((c[0]*x+c[2]*y)/1e4+c[4])*G/1e4+.6*G).toFixed(1)+" "+(((c[1]*x+c[3]*y)/1e4+c[5])*G/1e4+.3*G).toFixed(1)+(i==B.length-1?"Z":"")}return'path("'+d+'")'}
function proba(){G=q(".kw-oprawa").offsetWidth;if(!G||okna.length)return;var w=q(".kw-okna"),b=q(".kw-blask"),j=[1e4,0,0,1e4,0,0],k,e;
for(k=2;k<=N;k++){e=document.createElement("div");e.className="kw-okno";e.innerHTML=q(".kw-dech").innerHTML;e.style.clipPath=obrys(M[k]||[j,j]);w.insertBefore(e,b);okna.push(e)}
b.style.clipPath=obrys([j,j]);l.setAttribute("data-proba","");s.setAttribute("data-pod","")}
function przygotuj(o){proba();var r=R[F.t],p=q(".kw-oprawa");if(!G)throw 0;
for(var k=0;k<U.length;k++){var e;if(k==U.length-1)e=o[0];else{var a=r[k];e=document.createElement("canvas");e.width=a[2];e.height=a[3];e.getContext("2d",{willReadFrequently:true}).drawImage(o[1],a[0],a[1],a[2],a[3],0,0,a[2],a[3])}
pudlo(e,U[k],G/1e4);uj.push(e);(k==N+P?q(".kw-cien"):p).appendChild(e)}}
function ostro(d){var f=function(t){return Math.max(.02,Math.pow((1+Math.cos(Math.PI*t/d))/2,1.5))},m=q(".kw-mgla");tor(m,0,d,function(t){return"scale("+f(t)+")"});tor(m.firstChild,0,d,function(t){return"scale("+1/f(t)+")"})}
function cele(){var h=s.querySelectorAll(".kn-h1 .kn-w"),b=l.getBoundingClientRect(),o=[];G=q(".kw-oprawa").offsetWidth;
K.forEach(function(c,i){var e=q(".kw-logo").children[i],u=J*G,sx=b.width/2+(c[2]-Sr[c[1]])*u,sy=b.height*.475+(Ba[c[1]]-520)*u,
g=h[c[1]],st=getComputedStyle(g),z=g.getBoundingClientRect(),k=parseFloat(st.fontSize)/1e3,d=devicePixelRatio,r=document.createRange(),lewo=st.textAlign=="center"?z.left+z.width/2-Sz[c[1]]*k/2:z.left,up;
function em(n){return Math.round(n*k*d)/d}
if(pismo){r.selectNodeContents(g);r=r.getBoundingClientRect();lewo=r.left;if(Math.abs(Math.round(700*k)+Math.round(200*k)-r.height)<.02)d=1;up=r.top}
else up=z.top+Math.floor((z.height-em(700)-em(200))/2*d)/d;
var x=lewo-b.left+c[2]*k,y=Math.round((up-b.top+em(700))*d)/d-520*k,
X=Math.floor(x),Y=Math.floor(y),w=Math.ceil(c[3]*k)+1,v=Math.ceil(540*k)+1;
e.setAttribute("viewBox",[c[2]+(X-x)/k,(Y-y)/k-520,w/k,v/k].join(" "));e.style.cssText="left:"+X+"px;top:"+Y+"px;width:"+w+"px;height:"+v+"px";
o.push(function(d){return"translate("+(sx-X-(x-X)*u/k+d*G)+"px,"+(sy-Y-(y-Y)*u/k)+"px) scale("+u/k+")"})});return o}
function graj(f,od){if(gra||kon)return;gra=1;film=f;ruszyl=f?0:1;if(!f&&F)F.i.forEach(function(x){x.src=""});var c=cele(),i,k,m=q(".kw-mgla"),g=q(".kw-logo"),g4=g.children,D=q(".kw-dech"),p0=0,z1;
z0=f?T2+200:400;z1=Tk=z0+${LOT};
if(f){O=${PROBA};x0=l.offsetWidth/2/G+.64;y0=Math.min(.72,.14+.3*l.offsetHeight/l.offsetWidth);
var W=function(t){var p=poza(t);return"translate("+p[0]+"px,"+p[1]+"px) scale("+p[2]+")"},
S=function(t,j){return Ro[j]*rozsun(t)*G},pr=q(".kw-oprawa"),cn=q(".kw-cien"),bl=q(".kw-blask");
tor(q(".kw-okna"),0,Pz,W);tor(pr,0,T3,W);
for(i=0;i<2;i++)tor(D.children[i],0,H,function(t){return"translate("+S(t,i)+"px,0)"});
for(k=0;k<N;k++)widac(uj[k],k*Kl,(k+1)*Kl);
widac(uj[N+P+1],N*Kl,Pz,0,0,${ZAKLADKA});
for(k=0;k<P;k++)widac(uj[N+k],Pz+k*C[1],k==P-1?T3:Pz+(k+1)*C[1]);
an(pr,[{opacity:1},{opacity:0}],T3-70,T3);
okna.forEach(function(e,n){var a=(n+2)*Kl,b=n==okna.length-1?H+170:a+Kl;widac(e,a,b,b>H?H:0);
for(i=0;i<2;i++)tor(e.children[i],a,b,function(t){var p=poza(t);return"scale("+1/p[2]+") translate("+(S(t,i)-p[0])+"px,"+-p[1]+"px)"})});
tor(cn,0,T3,function(t){var p=poza(t),u=1-Math.min(1,t/T1),a=t>T2?(t-T2)/C[2]:0;return"translate("+(p[0]+.02*G)+"px,"+(p[1]+(.29+.12*u+.25*a)*G)+"px) scale("+p[2]*(.94+.1*u)+")"});
plan(uj[N+P],[{opacity:.002,offset:-O,easing:"step-end"},{opacity:0,offset:0},{opacity:0,offset:.16*T3},{opacity:.2,offset:.5*T3},{opacity:.2,offset:.78*T3},{opacity:0,offset:.93*T3},{opacity:0,offset:T3}],T3);
an(bl.firstChild,[{transform:"translateX(-60%) rotate(18deg)"},{transform:"translateX(60%) rotate(18deg)"}],T1-190,T2+70,"cubic-bezier(.45,0,.4,1)");widac(bl,T1-190,Pz);
p0=1}
else{H=420;ostro(H)}
widac(m,0,H,0,1);
siec();
for(i=0;i<4;i++){widac(g4[i],H,z1);an(g4[i],[{transform:c[i](p0*Ro[i%2])},{transform:"none"}],z0,z1,Z)}
plan(q(".kw-tlo"),[{opacity:O?.999:1,offset:-O,easing:"step-end"},{opacity:1,offset:0},{opacity:1,offset:z0+50,easing:"cubic-bezier(.3,0,.2,1)"},{opacity:0,offset:z1-60}],z1-60);
s.setAttribute("data-pod",f?"":"guziki");l.removeAttribute("data-proba");s.querySelectorAll(".kn-wejdz").forEach(function(e,i){var d=z0+250+i*60;an(e,[{opacity:.002,transform:"translateY(18px)"},{opacity:1,transform:"none"}],d,d+850,X)});
an(s.querySelector(".kn-pomin"),[{opacity:1},{opacity:0}],z0,z0+180);
if(f){znak(0,rusz);znak(T1,function(){zimna||guziki()})}znak(z0+(z1-z0)*.3,function(){zimna||pokaz()});znak(z1,function(){pisze.then(koniec);setTimeout(koniec,1500)});ile=A.length;
if(od)tempo(1.9);else if(f)naczas(Math.min(O-150,performance.now()-t0-600))}
function naczas(d){var e=A[ile-1].currentTime||0;if(e<d){e=d;A.slice(0,ile).forEach(function(x){x.currentTime=d})}return e}
function rusz(){if(kon||ruszyl||szybko)return;ruszyl=1;var e=naczas(O-${ROZBIEG});
tempo(Math.min(1.25,Math.max(1,(O+Tk-e)/Math.max(1,${CALOSC}-performance.now()+t0))))}
function guziki(){s.setAttribute("data-pod","guziki")}
function pomin(){if(szybko||kon)return;szybko=1;setTimeout(koniec,800);if(!gra){graj(0,1);return}
if(film){[".kw-okna",".kw-oprawa",".kw-cien"].forEach(function(c){q(c).animate([{opacity:getComputedStyle(q(c)).opacity},{opacity:0}],{duration:150,fill:"both",easing:X})})}
var n=(A[ile-1].currentTime||0)-O,r=Math.max(2,(z0-n)/180);tempo(r);if(film&&n<H)q(".kw-mgla").animate([{},{filter:"blur(0px)"}],{duration:Math.min(170,(H-n)/r),fill:"both"});setTimeout(function(){tempo(1.9)},(z0-n)/r)}
function tempo(r){A.slice(0,ile).forEach(function(x){try{x.updatePlaybackRate(r)}catch(e){}})}
function rozmiar(){if(kon||l.offsetWidth===szer)return;szer=l.offsetWidth;if(!gra){gotowe=0;brak=1;return}l.animate([{opacity:1},{opacity:0}],{duration:160,fill:"both"});A.forEach(function(x){x.finish()});koniec()}
function klaw(e){if(e.key==="Escape"||e.key==="Enter"||e.key===" "||e.key==="ArrowDown"){e.preventDefault();pomin()}
else if(e.key==="Tab"){e.preventDefault();var b=s.querySelector(".kn-pomin");b&&b.focus({preventScroll:true})}
else if(/^(ArrowUp|Page|Home|End)/.test(e.key))e.preventDefault()}
function kolko(e){if(e.cancelable)e.preventDefault();e.stopImmediatePropagation();if(t0&&performance.now()-t0>500)pomin()}
function klik(e){if(e.target.closest&&e.target.closest(".kn-pomin")){e.preventDefault();pomin()}}
var L=[["keydown",klaw],["wheel",kolko],["touchmove",kolko],["click",klik],["resize",rozmiar]];
function zdejmij(){L.forEach(function(n){removeEventListener(n[0],n[1],{capture:true})})}
L.forEach(function(n){addEventListener(n[0],n[1],{capture:true,passive:false})});
setTimeout(koniec,4600);
if(!l.animate){koniec();return}
q(".kw-dech").animate([{opacity:0,easing:"ease-out"},{opacity:1,offset:.14,easing:"cubic-bezier(.45,0,.55,1)"},{opacity:.78,offset:.6,easing:"cubic-bezier(.45,0,.55,1)"},{opacity:1}],{duration:1900,fill:"both"});
function start(){if(!gra&&t0&&(gotowe||brak)&&performance.now()-t0>=${OKO})graj(gotowe)}
function serce(){bicie++;kon||setTimeout(serce,20)}
function tik(n){if(kon||s.getAttribute("data-wejscie")!=="gra")return;var d=n-ost;ost=n;if(d>100&&bicie>2)zimna=1;bicie=0;plyn=gra&&d<45?plyn+1:0;if(plyn>${SPOKOJNE})rusz();requestAnimationFrame(tik)}
var h=s.querySelector(".kn-w");var pisze=(h&&document.fonts?document.fonts.load("40px "+getComputedStyle(h).fontFamily.split(",")[0],"OPTYKA"):Promise.resolve([])).catch(function(){return[]}).then(function(x){pismo=x.length>0});
F&&F.p.then(function(){if(gra||kon)return;przygotuj(F.i);gotowe=1;start()}).catch(function(){brak=1;start()});
requestAnimationFrame(function(){if(kon)return;t0=performance.now();if(!brak&&F.i.length)requestAnimationFrame(function(){gra||proba()});ost=t0;serce();requestAnimationFrame(tik);setTimeout(start,${OKO}+5);setTimeout(function(){if(!gotowe&&!brak&&F.i.every(function(x){return x.complete}))setTimeout(function(){graj(gotowe)},500);else graj(gotowe)},${CZEKA})})
})()`.replace(/\n/g, "");

/** warstwa preloadera jako gotowy HTML: skrypt w środku wykonuje się przy wczytaniu strony, przed Reactem */
export const WARSTWA_WEJSCIA =
  `<div class="kw-tlo"><i></i></div>` +
  `<svg class="kw-defs" width="0" height="0"><defs><path id="kw-opt" d="${OPT}"/><path id="kw-yka" d="${YKA}"/><path id="kw-dob" d="${DOB}"/><path id="kw-ner" d="${NER}"/></defs></svg>` +
  `<div class="kw-cien"></div>` +
  `<div class="kw-mgla"><div class="kw-dech">${POLOWKI}</div></div>` +
  `<div class="kw-okna"><div class="kw-blask"><i></i></div></div>` +
  `<div class="kw-logo">${KAWALKI.map(([id, , x, w]) => `<svg viewBox="${x} -520 ${w} 540"><use href="#${id}"/></svg>`).join("")}</div>` +
  `<div class="kw-oprawa"></div><script>${SKRYPT}</script>`;

export type SluchaczeWejscia = {
  /** strona pod spodem właśnie się pokazuje (logo jeszcze leci) */
  pokaz: () => void;
  /** logo wylądowało */
  koniec: () => void;
  /** zdjęcia wejścia pobrane albo odpuszczone: łącze wolne dla reszty hero */
  siec: () => void;
};

/**
 * React podpina się do wejścia, które już trwa (albo zdążyło się skończyć przed hydratacją). Bez wejścia (kolejna wizyta,
 * link do sekcji, mniej ruchu, nawigacja w aplikacji) od razu woła siec i koniec. Zwraca sprzątanie.
 */
export function podepnijWejscie(sekcja: HTMLElement, s: SluchaczeWejscia): { trwa: boolean; odepnij: () => void } {
  const stan = sekcja.getAttribute("data-wejscie");
  if (stan !== "gra" && stan !== "pokaz") {
    s.siec();
    s.koniec();
    return { trwa: false, odepnij: () => {} };
  }
  if (sekcja.hasAttribute("data-siec")) s.siec();
  const naSiec = () => s.siec(),
    naPokaz = () => s.pokaz(),
    naKoniec = () => s.koniec();
  sekcja.addEventListener("wejscie:siec", naSiec, { once: true });
  sekcja.addEventListener("wejscie:pokaz", naPokaz, { once: true });
  sekcja.addEventListener("wejscie:koniec", naKoniec, { once: true });
  return {
    trwa: stan === "gra",
    odepnij: () => {
      sekcja.removeEventListener("wejscie:siec", naSiec);
      sekcja.removeEventListener("wejscie:pokaz", naPokaz);
      sekcja.removeEventListener("wejscie:koniec", naKoniec);
    },
  };
}
