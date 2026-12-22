-- =====================================================================
-- Project Arch · Migrazione 5: inventario veloce ("Conta")
-- L'admin conta l'armadio e salva tutte le differenze in un solo movimento.
-- Per ogni oggetto si manda quanto ha contato e quanto segnava il sito in
-- quel momento (base): si applica solo la differenza, così i prelievi fatti
-- mentre si contava non vanno persi.
-- Le correzioni (anche quelle vecchie dalla scheda oggetto) ora si possono annullare.
-- =====================================================================

create or replace function public.conta_armadio(p_voci jsonb, p_nota text default null)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_voci jsonb;
  v_id bigint;
  v_nome text;
begin
  if not public.is_admin() then
    raise exception 'Solo l''admin può fare l''inventario';
  end if;
  if p_voci is null or jsonb_typeof(p_voci) <> 'array' or jsonb_array_length(p_voci) = 0 then
    raise exception 'Niente da salvare';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_voci) e
    where coalesce(e->>'contato', '') !~ '^[0-9]{1,5}$'
       or coalesce(e->>'base', '') !~ '^-?[0-9]{1,6}$'
       or coalesce(e->>'oggetto_id', '') !~ '^[0-9a-fA-F-]{36}$'
  ) then
    raise exception 'Numeri non validi';
  end if;

  with n as (
    select distinct on ((e->>'oggetto_id')::uuid)
           (e->>'oggetto_id')::uuid oggetto_id, (e->>'contato')::int contato, (e->>'base')::int base
      from jsonb_array_elements(p_voci) e
  ), prima as (
    select o.id, o.nome, coalesce(o.quantita_disponibile, 0) da,
           greatest(0, coalesce(o.quantita_disponibile, 0) + n.contato - n.base) a
      from oggetti o join n on n.oggetto_id = o.id
     for update of o
  ), upd as (
    update oggetti o set quantita_disponibile = p.a
      from prima p
     where o.id = p.id and p.a <> p.da
    returning o.id
  )
  select jsonb_agg(jsonb_build_object('oggetto_id', p.id, 'nome', p.nome, 'qty', p.a - p.da, 'da', p.da, 'a', p.a) order by p.nome)
    into v_voci
    from prima p where p.a <> p.da and p.id in (select id from upd);

  if v_voci is null then
    return jsonb_build_object('id', null, 'voci', '[]'::jsonb);
  end if;

  select coalesce(nullif(nome, ''), 'Admin') into v_nome from profili where id = auth.uid();

  insert into movimenti_armadio (utente, dettagli, tipo, voci)
  values (coalesce(v_nome, 'Admin'),
          coalesce(nullif(btrim(left(coalesce(p_nota, ''), 200)), ''), 'Inventario')
            || ': ' || jsonb_array_length(v_voci) || ' oggetti corretti',
          'rettifica', v_voci)
  returning id into v_id;

  return jsonb_build_object('id', v_id, 'voci', v_voci);
end;
$$;

revoke all on function public.conta_armadio(jsonb, text) from public, anon;
grant execute on function public.conta_armadio(jsonb, text) to authenticated;

-- ---------- Annulla: anche le correzioni ----------
create or replace function public.annulla_movimento_armadio(p_id bigint)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  m movimenti_armadio%rowtype;
  v_segno int;
  v_mancanti text;
begin
  if not public.is_admin() then
    raise exception 'Solo l''admin può annullare un movimento';
  end if;

  select * into m from movimenti_armadio where id = p_id for update;
  if not found then raise exception 'Movimento non trovato'; end if;
  if m.annullato_il is not null then raise exception 'Movimento già annullato'; end if;
  if m.voci is null or m.tipo not in ('prelievo', 'carico', 'rettifica') or (m.tipo = 'prelievo' and m.righe is null) then
    raise exception 'Questo movimento è vecchio e non si può annullare in automatico';
  end if;

  v_segno := case when m.tipo = 'prelievo' then 1 else -1 end;

  -- Correzione: si toglie la differenza applicata (senza andare sotto zero)
  if m.tipo = 'rettifica' then
    perform 1 from oggetti
    where id in (select (e->>'oggetto_id')::uuid from jsonb_array_elements(m.voci) e)
    order by id for update;
    update oggetti o
       set quantita_disponibile = greatest(0, coalesce(o.quantita_disponibile, 0) - (e->>'qty')::int)
      from jsonb_array_elements(m.voci) e
     where o.id = (e->>'oggetto_id')::uuid;
    update movimenti_armadio set annullato_il = now() where id = p_id;
    return jsonb_build_object('id', p_id, 'tipo', m.tipo);
  end if;

  perform 1 from oggetti
  where id in (select (e->>'oggetto_id')::uuid from jsonb_array_elements(m.voci) e)
  order by id for update;

  if v_segno = -1 then
    select string_agg(o.nome, ', ') into v_mancanti
    from jsonb_array_elements(m.voci) e
    join oggetti o on o.id = (e->>'oggetto_id')::uuid
    where coalesce(o.quantita_disponibile, 0) < (e->>'qty')::int;
    if v_mancanti is not null then
      raise exception 'Alcuni pezzi di questo carico sono già stati presi: %', v_mancanti;
    end if;
  end if;

  update oggetti o
     set quantita_disponibile = coalesce(o.quantita_disponibile, 0) + v_segno * (e->>'qty')::int
    from jsonb_array_elements(m.voci) e
   where o.id = (e->>'oggetto_id')::uuid;

  update movimenti_armadio set annullato_il = now() where id = p_id;

  if m.tipo = 'carico' and m.ordine_id is not null then
    update ordini_forniture set stato = 'inviato', arrivato_il = null where id = m.ordine_id;
  end if;

  return jsonb_build_object('id', p_id, 'tipo', m.tipo);
end;
$$;

