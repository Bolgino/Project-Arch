// crea-capo: l'admin crea l'account di un capo (email + password provvisoria).
// Solo chi ha ruolo 'admin' in profili può chiamarla.
// Usa la service role key che Supabase mette da solo nelle variabili delle Edge Functions.

import { createClient } from "npm:@supabase/supabase-js@2";

const URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Usa POST" }, 405);

  const admin = createClient(URL, SERVICE, { auth: { persistSession: false } });

  // Chi chiama? Deve essere l'admin
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: chi } = await admin.auth.getUser(token);
  if (!chi?.user) return json({ error: "Devi accedere come admin" }, 401);
  const { data: prof } = await admin.from("profili").select("ruolo").eq("id", chi.user.id).maybeSingle();
  if (prof?.ruolo !== "admin") return json({ error: "Solo l'admin può aggiungere capi" }, 403);

  try {
    const body = await req.json();

    // Nuova password provvisoria per un capo che l'ha dimenticata
    if (body?.azione === "password") {
      const id = String(body?.id ?? "");
      const password = String(body?.password ?? "");
      if (password.length < 8) return json({ error: "La password deve avere almeno 8 caratteri" }, 400);
      if (id === chi.user.id) return json({ error: "La tua password cambiala dal tuo account" }, 400);
      const { error } = await admin.auth.admin.updateUserById(id, { password });
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true });
    }

    const email = String(body?.email ?? "").trim().toLowerCase();
    const password = String(body?.password ?? "");
    const nome = String(body?.nome ?? "").trim().slice(0, 60);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: "Email non valida" }, 400);
    if (password.length < 8) return json({ error: "La password deve avere almeno 8 caratteri" }, 400);
    if (!nome) return json({ error: "Scrivi il nome del capo" }, 400);

    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (error) {
      const gia = /already|registered|exists/i.test(error.message);
      return json({ error: gia ? "Esiste già un account con questa email" : error.message }, 400);
    }
    const { error: e2 } = await admin.from("profili").upsert({ id: data.user.id, nome, ruolo: "capo" });
    if (e2) return json({ error: e2.message }, 500);
    return json({ ok: true, id: data.user.id });
  } catch (error) {
    return json({ error: (error as Error).message }, 400);
  }
});
