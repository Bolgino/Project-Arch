-- Il magazzino non c'è più dalla versione 2.0: tolgo le sue tabelle, tutte vuote,
-- e due tabelle vecchie che il sito non usa (lista_desideri, richieste_cambusa).
-- Se per caso una non è vuota, la migrazione si ferma e non cancella niente.
do $$
declare
  t text;
  n bigint;
begin
  foreach t in array array['magazzino', 'magazzino_cassoni', 'movimenti_magazzino', 'lista_desideri', 'richieste_cambusa'] loop
    if to_regclass('public.' || t) is not null then
      execute format('select count(*) from public.%I', t) into n;
      if n > 0 then
        raise exception 'La tabella % ha ancora % righe: non la cancello', t, n;
      end if;
    end if;
  end loop;
end $$;

drop table if exists public.movimenti_magazzino;
drop table if exists public.magazzino_cassoni;
drop table if exists public.magazzino;
drop table if exists public.lista_desideri;
drop table if exists public.richieste_cambusa;
