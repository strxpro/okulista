import { notFound } from "next/navigation";

/* Każdy nieznany adres strony trafia na przetłumaczoną stronę "Tu nic nie ma" w layoucie strony. */
export default function Nieznany() {
  notFound();
}
