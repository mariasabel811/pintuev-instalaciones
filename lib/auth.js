import crypto from 'node:crypto';
import { sb } from './db.js';

const DIAS = 60;
const secreto = () => process.env.SESSION_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || '';

export const PERMISOS = {
  registrar: ['registra', 'ingeniero', 'admin'],   // crear, corregir, borrar trabajos y cuadres
  facturar:  ['factura', 'registra', 'admin'],     // marcar facturado
  usuarios:  ['admin'],                            // crear y editar usuarios
  agenda:    ['tecnico', 'registra', 'ingeniero', 'admin'], // plan del día, marcar hecho / no hecho, cambiar fecha, notas
};

export function firmar(usuario) {
  const payload = Buffer.from(JSON.stringify({ n: usuario.nombre, r: usuario.rol, e: Date.now() + DIAS * 864e5 })).toString('base64url');
  const sig = crypto.createHmac('sha256', secreto()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function leer(req) {
  const h = req.headers.authorization || '';
  const tok = h.startsWith('Bearer ') ? h.slice(7) : '';
  const [payload, sig] = tok.split('.');
  if (!payload || !sig) return null;
  const esperado = crypto.createHmac('sha256', secreto()).update(payload).digest('base64url');
  if (sig.length !== esperado.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(esperado))) return null;
  const d = JSON.parse(Buffer.from(payload, 'base64url').toString());
  if (d.e < Date.now()) return null;
  return { nombre: d.n, rol: d.r };
}

export function puede(u, accion) {
  return !!u && PERMISOS[accion].includes(u.rol);
}

export function responder(res, status, data) {
  res.status(status).setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

// Envuelve un handler: exige sesión válida y captura errores.
export function conSesion(fn) {
  return async (req, res) => {
    try {
      const t = leer(req);
      if (!t) return responder(res, 401, { error: 'Sesión vencida. Vuelve a entrar.' });
      // Rol y estado siempre frescos: si el administrador lo desactiva o le cambia el rol, aplica de una.
      const [u] = await sb(`usuarios?nombre=eq.${encodeURIComponent(t.nombre)}&activo=eq.true&select=nombre,rol`);
      if (!u) return responder(res, 401, { error: 'Tu usuario está desactivado. Habla con el administrador.' });
      await fn(req, res, u);
    } catch (e) {
      console.error(e);
      responder(res, 500, { error: e.message });
    }
  };
}
