-- Optyka Dobner: jedna tabela na dane strony. Dostęp ma tylko serwer strony (klucz sb_secret albo service_role).
create table if not exists public.kolekcje (
  nazwa text primary key,
  dane jsonb not null,
  wersja bigint not null default 1,
  zmieniono timestamptz not null default now()
);
alter table public.kolekcje enable row level security;
revoke all on public.kolekcje from anon, authenticated;
grant select, insert, update, delete on public.kolekcje to service_role;
