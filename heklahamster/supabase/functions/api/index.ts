// Kjører hos Supabase. verify_jwt er av fordi funksjonen har sin egen dør og sine egne økter (se app.js).
import postgres from 'npm:postgres@3.4.7';
import { lagApp, resendEpost, supabaseAuth, supabaseLager } from './app.js';

const env = (n: string) => Deno.env.get(n) || '';
const nokkel = (() => {
  try { const k = JSON.parse(env('SUPABASE_SECRET_KEYS')); return (k.default || Object.values(k)[0]) as string; } catch { return ''; }
})() || env('SUPABASE_SERVICE_ROLE_KEY');

const sql = postgres(env('SUPABASE_DB_URL'), { prepare: false, max: 3, idle_timeout: 20, connect_timeout: 10 });
const base = env('SUPABASE_URL');
const app = lagApp({
  sql, lager: supabaseLager(base, nokkel), auth: supabaseAuth(base, nokkel),
  epost: env('RESEND_API_KEY') && env('EPOST_FRA') ? resendEpost(env('RESEND_API_KEY'), env('EPOST_FRA')) : null,
  // deno-lint-ignore no-explicit-any
  senere: (p: Promise<unknown>) => { const q = Promise.resolve(p).catch((e) => console.error('epost', e?.message || e)); (globalThis as any).EdgeRuntime?.waitUntil?.(q); return q; }
});
Deno.serve(app);
