// Produkcyjny build (next build) z blokadą: kilku agentów pracuje w tym samym folderze, a dwa buildy naraz
// nadpisywałyby sobie katalog .next. Serwer deweloperski pisze do .next/dev, więc build mu nie przeszkadza.
// Użycie: npm run zbuduj   (dodatkowe argumenty idą do next build, np. npm run zbuduj -- --debug-prerender)
import { mkdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";

const BLOKADA = path.join(".logi", "build.lock");
const MAKS_WIEK = 15 * 60_000; // blokada starsza niż 15 minut to ślad po przerwanym buildzie
const MAKS_CZEKANIA = 25 * 60_000;

mkdirSync(".logi", { recursive: true });
const start = Date.now();
let ostatniKomunikat = 0;

for (;;) {
  try {
    mkdirSync(BLOKADA);
    writeFileSync(path.join(BLOKADA, "kto.txt"), `${process.pid} ${new Date().toISOString()}\n`);
    break;
  } catch {
    try {
      if (Date.now() - statSync(BLOKADA).mtimeMs > MAKS_WIEK) {
        rmSync(BLOKADA, { recursive: true, force: true });
        continue;
      }
    } catch {
      continue;
    }
    if (Date.now() - start > MAKS_CZEKANIA) {
      console.error("Inny build trzyma blokadę zbyt długo. Sprawdź .logi/build.lock.");
      process.exit(1);
    }
    if (Date.now() - ostatniKomunikat > 30_000) {
      console.log("Czekam, aż skończy się inny build...");
      ostatniKomunikat = Date.now();
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
}

const zwolnij = () => rmSync(BLOKADA, { recursive: true, force: true });
process.on("SIGINT", () => {
  zwolnij();
  process.exit(130);
});

let kod = 1;
try {
  const wynik = spawnSync(process.execPath, [path.join("node_modules", "next", "dist", "bin", "next"), "build", ...process.argv.slice(2)], {
    stdio: "inherit",
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
  });
  kod = wynik.status ?? 1;
} finally {
  zwolnij();
}
process.exit(kod);
