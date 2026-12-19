// Klucz magazynowy zawiera model oraz liczbę sztuk. Nie podstawiamy zdjęcia innego wariantu.
const zdjecia: Record<string, string> = {
  "acuvue-oasys-1day-30": "2429/81686",
  "acuvue-oasys-1day-90": "2430/81689",
  "acuvue-oasys-2week-6": "339/82091",
  "acuvue-oasys-astig-6": "446/245",
  "dailies-total1-30": "1431/107475",
  "dailies-total1-90": "1557/110159",
  "dailies-total1-multifocal-30": "2826/107480",
  "dailies-total1-multifocal-90": "2918/107482",
  "air-optix-hydraglyde-6": "2092/62587",
  "air-optix-hydraglyde-astig-6": "16385/107602",
  "biofinity-6": "468/49249",
  "biofinity-toric-6": "1631/104190",
  "myday-30": "1432/59812",
  "myday-90": "2002/59804",
  "myday-toric-30": "11055/61392",
  "myday-toric-90": "https://pics.walgreens.com/prodimg/612694/900.jpg",
  "biotrue-oneday-30": "1567/73854",
  "biotrue-oneday-90": "2501/74082",
  "ultra-6": "2529/67453",
  "ultra-presbyopia-6": "16379/115157",
};

export function zdjecieOpakowania(id: string, sztuk: number) {
  const kod = zdjecia[`${id}-${sztuk}`];
  if (!kod || kod.startsWith("https://")) return kod;
  return `https://cdn.alensa.pl/imagesCdn/${kod}-800x600.${kod === "446/245" ? "jpg" : "png"}`;
}
