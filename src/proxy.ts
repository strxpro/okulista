import { NextResponse, type NextRequest } from "next/server";

/*
 * Języki w adresie: polski bez przedrostka ("/", "/oprawki/kocie"), angielski "/en/...", włoski "/it/...".
 * Wewnętrznie wszystkie strony leżą w app/[lang]/..., więc polskie adresy przepisujemy na "/pl/...".
 * Adres "/pl/..." wpisany ręcznie przekierowujemy na wersję bez przedrostka (jeden adres na stronę).
 * Panel (/panel), API, pliki statyczne i wewnętrzne ścieżki Next omijamy (matcher niżej).
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const pierwszy = pathname.split("/")[1] ?? "";

  if (pierwszy === "en" || pierwszy === "it") return NextResponse.next();

  if (pierwszy === "pl") {
    const url = request.nextUrl.clone();
    url.pathname = pathname.slice(3) || "/";
    url.search = search;
    return NextResponse.redirect(url, 308);
  }

  const url = request.nextUrl.clone();
  url.pathname = pathname === "/" ? "/pl" : `/pl${pathname}`;
  return NextResponse.rewrite(url);
}

export const config = {
  matcher: ["/((?!api|panel|_next|favicon\\.ico|.*\\.[a-zA-Z0-9]+$).*)"],
};
