-- =====================================================================
-- Project Arch · Migrazione 3: i capi
-- Due livelli di accesso nella tabella profili:
--   ruolo = 'admin'  → super admin: può fare tutto (come prima)
--   ruolo = 'capo'   → può solo caricare nell'armadio il materiale comprato
--   altro / nessuno  → nessun permesso (es. 'sospeso')
-- I capi li crea l'admin dal portale (funzione crea-capo).
-- Solo aggiunte: compatibile con il sito già online.
-- =====================================================================

-- ---------- Chi è capo (admin compreso) ----------
create or replace function public.is_capo()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (select 1 from public.profili where id = auth.uid() and ruolo in ('admin', 'capo'));
$$;

-- Ruolo di chi è collegato: 'admin', 'capo' o null
create or replace function public.mio_ruolo()
returns text
language sql stable security definer
set search_path = public
as $$
  select ruolo from public.profili where id = auth.uid() and ruolo in ('admin', 'capo');
$$;

-- Ognuno vede il proprio profilo, l'admin li vede tutti
drop policy if exists "Vedo il mio profilo" on public.profili;
create policy "Vedo il mio profilo" on public.profili for select to authenticated
  using (id = auth.uid() or public.is_admin());

-- ---------- Elenco dei capi (solo admin) ----------
create or replace function public.lista_capi()
returns table (id uuid, nome text, email text, ruolo text, ultimo_accesso timestamptz)
language plpgsql stable security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Solo l''admin può vedere i capi';
  end if;
  return query
    select p.id, p.nome, u.email::text, p.ruolo, u.last_sign_in_at
      from public.profili p join auth.users u on u.id = p.id
     order by (p.ruolo = 'admin') desc, (p.ruolo = 'capo') desc, p.nome;
end;
$$;

-- ---------- Cambia ruolo o nome di un capo (solo admin) ----------
create or replace function public.imposta_capo(p_id uuid, p_ruolo text, p_nome text default null)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Solo l''admin può cambiare i ruoli';
  end if;
  if p_ruolo not in ('admin', 'capo', 'sospeso') then
    raise exception 'Ruolo non valido';
  end if;
  if p_id = auth.uid() and p_ruolo <> 'admin' then
    raise exception 'Non puoi toglierti i permessi da solo';
  end if;
  update public.profili
     set ruolo = p_ruolo,
         nome = coalesce(nullif(btrim(p_nome), ''), nome)
   where id = p_id;
  if not found then raise exception 'Capo non trovato'; end if;
end;
$$;

revoke all on function public.lista_capi() from public, anon;
revoke all on function public.imposta_capo(uuid, text, text) from public, anon;
grant execute on function public.lista_capi() to authenticated;
grant execute on function public.imposta_capo(uuid, text, text) to authenticated;

-- ---------- Carico: ora lo possono fare anche i capi ----------
-- (chiudere un ordine al Centro Forniture resta solo dell'admin)
create or replace function public.carica_armadio(p_voci jsonb, p_nota text default null, p_ordine_id bigint default null)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_voci jsonb;
  v_id bigint;
  v_nome text;
begin
  if not public.is_capo() then
    raise exception 'Solo i capi possono caricare materiale';
  end if;
  if p_ordine_id is not null and not public.is_admin() then
    raise exception 'Solo l''admin può segnare un ordine come arrivato';
  end if;
  if p_voci is null or jsonb_typeof(p_voci) <> 'array' or jsonb_array_length(p_voci) = 0 then
    raise exception 'Niente da caricare';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_voci) e
    where coalesce(e->>'qty', '') !~ '^[0-9]{1,5}$' or (e->>'qty')::int < 1
       or coalesce(e->>'oggetto_id', '') !~ '^[0-9a-fA-F-]{36}$'
  ) then
    raise exception 'Quantità non valide';
  end if;

  with n as (
    select (e->>'oggetto_id')::uuid oggetto_id, sum((e->>'qty')::int)::int qty
    from jsonb_array_elements(p_voci) e group by 1
  ), upd as (
    update oggetti o
       set quantita_disponibile = coalesce(o.quantita_disponibile, 0) + n.qty
      from n
     where o.id = n.oggetto_id
    returning o.id, o.nome, n.qty
  )
  select jsonb_agg(jsonb_build_object('oggetto_id', id, 'nome', nome, 'qty', qty) order by nome)
    into v_voci from upd;

  if v_voci is null then
    raise exception 'Nessun oggetto trovato';
  end if;

  select coalesce(nullif(nome, ''), 'Capo') into v_nome from profili where id = auth.uid();

  insert into movimenti_armadio (utente, dettagli, tipo, voci, ordine_id)
  values (
    coalesce(v_nome, 'Capo'),
    coalesce(nullif(btrim(p_nota), ''), case when p_ordine_id is not null then 'Ordine arrivato' else 'Rifornimento' end)
      || ': ' || (select string_agg((e->>'nome') || ' x' || (e->>'qty'), ', ') from jsonb_array_elements(v_voci) e),
    'carico', v_voci, p_ordine_id)
  returning id into v_id;

  if p_ordine_id is not null then
    update ordini_forniture set stato = 'arrivato', arrivato_il = now() where id = p_ordine_id;
  end if;

  -- Le richieste "Serve!" per gli oggetti appena arrivati sono soddisfatte
  update richieste set completato = true
   where completato = false
     and oggetto_id in (select (e->>'oggetto_id')::uuid from jsonb_array_elements(v_voci) e);

  return jsonb_build_object('id', v_id, 'voci', v_voci);
end;
$$;


