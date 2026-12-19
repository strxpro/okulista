import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pobierzPracownika } from "@/server/auth";
import { FormularzLogowania } from "./formularz";

export const metadata: Metadata = { title: "Logowanie" };

/* Logowanie do panelu: jasne szkło na tynku. Zalogowany od razu idzie do /panel. Właściciel: architekt. */
export default async function Logowanie() {
  if (await pobierzPracownika()) redirect("/panel");
  return (
    <main className="relative grid min-h-svh place-items-center overflow-hidden px-5 py-16">
      {/* tynk tylko przy brzegach, miękko gaśnie do środka (dekoracja: zwykły img, maska w CSS .mur) */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/sciany/sciana-b-l-2.webp" alt="" aria-hidden="true" className="mur l" style={{ top: "50%", translate: "0 -50%" }} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/sciany/sciana-b-p-2.webp" alt="" aria-hidden="true" className="mur p" style={{ top: "50%", translate: "0 -50%" }} />
      <FormularzLogowania />
    </main>
  );
}
