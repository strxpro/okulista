/*
 * CSV dla Excela: średnik, BOM, CRLF, każda komórka w cudzysłowie. Komórka zaczynająca się jak formuła (= + - @, także po
 * odstępie, tabulator, nowy wiersz) dostaje z przodu apostrof, więc arkusz pokaże ją jako tekst, a nie wykona.
 */
export const komorka = (v: string) => `"${(/^[\s\u0000-\u001f]*[=+\-@]|^[\t\r\n]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
export const csv = (wiersze: readonly (readonly string[])[]) => `\uFEFF${wiersze.map((w) => w.map(komorka).join(";")).join("\r\n")}\r\n`;