-- =====================================================================
-- Project Arch · Migrazione 6: menu vecchi e dosi imparate
-- spesa_reale: quello che si è comprato davvero [{ nome, qta (g, ml o pezzi), dim }]
-- esito: com'è andata per ingrediente { "pasta|massa": "tanto" | "poco" | "giusto" | "mancato" }
-- importato: menu caricato da un campo passato
-- Solo aggiunte: compatibile con il sito già online.
-- =====================================================================

alter table public.menu_campi add column if not exists spesa_reale jsonb not null default '[]'::jsonb;
alter table public.menu_campi add column if not exists esito jsonb not null default '{}'::jsonb;
alter table public.menu_campi add column if not exists importato boolean not null default false;
alter table public.menu_campi drop constraint if exists menu_spesa_reale_lista;
alter table public.menu_campi add constraint menu_spesa_reale_lista check (jsonb_typeof(spesa_reale) = 'array' and jsonb_array_length(spesa_reale) <= 500);
alter table public.menu_campi drop constraint if exists menu_esito_oggetto;
alter table public.menu_campi add constraint menu_esito_oggetto check (jsonb_typeof(esito) = 'object');
