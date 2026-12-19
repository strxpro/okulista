import { Panel } from "@/features/panel";
import { budujStan } from "@/features/panel/serwer";
import { wymagajLogowania } from "@/server/auth";

/* /panel: tylko po zalogowaniu (inaczej przekierowanie na /panel/logowanie). Stan budowany na serwerze dla tej osoby. */
export default async function StronaPanelu() {
  const ja = await wymagajLogowania();
  return <Panel poczatek={await budujStan(ja)} />;
}
