-- =====================================================================
-- Project Arch · Migrazione 4: richieste con quantità
-- Si può chiedere qualsiasi oggetto dell'armadio (anche se non è esaurito)
-- dicendo quanti pezzi servono. Se l'oggetto è già richiesto, i pezzi si
-- sommano alla richiesta aperta invece di crearne un'altra.
-- Solo aggiunte: compatibile con il sito già online.
-- =====================================================================

alter table public.richieste add column if not exists quantita int;
alter table public.richieste drop constraint if exists richieste_quantita_valida;
alter table public.richieste add constraint richieste_quantita_valida check (quantita is null or quantita between 1 and 9999);

-- p_voci: [{ "oggetto_id": uuid, "qty": n }]  oppure  [{ "oggetto": "testo libero", "qty": n }]
create or replace function public.richiedi_armadio(p_voci jsonb, p_richiedente text default null, p_note text default null)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v jsonb;
  v_qty int;
  v_id uuid;
  v_nome text;
  v_chi text := nullif(btrim(left(coalesce(p_richiedente, ''), 60)), '');
  v_note text := nullif(btrim(left(coalesce(p_note, ''), 500)), '');
  v_esistente richieste%rowtype;
  v_esito jsonb := '[]'::jsonb;
begin
  if p_voci is null or jsonb_typeof(p_voci) <> 'array' or jsonb_array_length(p_voci) = 0 then
    raise exception 'Niente da richiedere';
  end if;
  if jsonb_array_length(p_voci) > 50 then
    raise exception 'Troppe voci in una richiesta';
  end if;

  for v in select * from jsonb_array_elements(p_voci) loop
    if coalesce(v->>'qty', '') !~ '^[0-9]{1,4}$' or (v->>'qty')::int < 1 then
      raise exception 'Quantità non valida';
    end if;
    v_qty := (v->>'qty')::int;

    if coalesce(v->>'oggetto_id', '') <> '' then
      if (v->>'oggetto_id') !~ '^[0-9a-fA-F-]{36}$' then raise exception 'Oggetto non valido'; end if;
      v_id := (v->>'oggetto_id')::uuid;
      select nome into v_nome from oggetti where id = v_id;
      if v_nome is null then raise exception 'Oggetto non trovato'; end if;

      select * into v_esistente from richieste
       where oggetto_id = v_id and completato = false for update;
      if found then
        update richieste
           set quantita = least(coalesce(quantita, 0) + v_qty, 9999),
               richiedente = case
                 when v_chi is null or position(lower(v_chi) in lower(coalesce(richiedente, ''))) > 0 then richiedente
                 when richiedente is null then v_chi
                 else left(richiedente || ', ' || v_chi, 60) end,
               note = coalesce(v_note, note)
         where id = v_esistente.id;
        v_esito := v_esito || jsonb_build_object('oggetto', v_nome, 'qty', v_qty, 'nuova', false);
      else
        insert into richieste (oggetto, oggetto_id, quantita, richiedente, note, tipo, completato)
        values (v_nome, v_id, v_qty, v_chi, v_note, 'armadio', false);
        v_esito := v_esito || jsonb_build_object('oggetto', v_nome, 'qty', v_qty, 'nuova', true);
      end if;
    else
      v_nome := nullif(btrim(left(coalesce(v->>'oggetto', ''), 200)), '');
      if v_nome is null then raise exception 'Scrivi cosa serve'; end if;
      insert into richieste (oggetto, quantita, richiedente, note, tipo, completato)
      values (v_nome, v_qty, v_chi, v_note, 'armadio', false);
      v_esito := v_esito || jsonb_build_object('oggetto', v_nome, 'qty', v_qty, 'nuova', true);
    end if;
  end loop;

  return v_esito;
end;
$$;

revoke all on function public.richiedi_armadio(jsonb, text, text) from public;
grant execute on function public.richiedi_armadio(jsonb, text, text) to anon, authenticated;
