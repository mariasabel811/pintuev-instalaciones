// Acceso a Supabase por REST con la service role key (solo en el servidor).
const URL = () => {
  const u = process.env.SUPABASE_URL;
  if (!u) throw new Error('Falta la variable SUPABASE_URL en Vercel');
  return u.replace(/\/$/, '');
};
const KEY = () => {
  const k = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!k) throw new Error('Falta la variable SUPABASE_SERVICE_ROLE_KEY en Vercel');
  return k;
};

export async function sb(path, { method = 'GET', body, prefer } = {}) {
  const headers = { apikey: KEY(), Authorization: `Bearer ${KEY()}`, 'Content-Type': 'application/json' };
  if (prefer) headers.Prefer = prefer;
  const r = await fetch(`${URL()}/rest/v1/${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const txt = await r.text();
  const data = txt ? JSON.parse(txt) : null;
  if (!r.ok) throw new Error(`Supabase ${r.status}: ${data?.message || txt}`);
  return data;
}

export const rpc = (fn, args) => sb(`rpc/${fn}`, { method: 'POST', body: args });

export async function log(tabla, registro_id, accion, usuario, cambios, motivo) {
  await sb('historial', { method: 'POST', body: { tabla, registro_id, accion, usuario, cambios, motivo: motivo || null } });
}
