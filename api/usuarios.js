// Administración de usuarios (solo administrador).
import { sb, rpc, log } from '../lib/db.js';
import { conSesion, puede, responder } from '../lib/auth.js';

const ROLES = ['registra', 'ingeniero', 'factura', 'admin', 'tecnico'];

export default conSesion(async (req, res, u) => {
  if (!puede(u, 'usuarios')) return responder(res, 403, { error: 'Solo el administrador maneja usuarios.' });

  if (req.method === 'GET') {
    return responder(res, 200, { usuarios: await sb('usuarios?select=nombre,celular,rol,activo&order=activo.desc,nombre.asc') });
  }

  if (req.method === 'POST') {
    const b = req.body || {};
    const nombre = String(b.nombre || '').trim().replace(/\s+/g, ' ');
    const celular = String(b.celular || '').replace(/\D/g, '');
    const pin = b.pin ? String(b.pin) : null;
    const activo = b.activo !== false;
    if (!nombre) return responder(res, 400, { error: 'Falta el nombre.' });
    if (!/^\d{10}$/.test(celular)) return responder(res, 400, { error: 'El celular debe tener 10 números.' });
    if (!ROLES.includes(b.rol)) return responder(res, 400, { error: 'Rol inválido.' });
    if (pin !== null && !/^\d{6}$/.test(pin)) return responder(res, 400, { error: 'La clave debe tener 6 números.' });
    if (nombre === u.nombre && (!activo || b.rol !== 'admin')) return responder(res, 400, { error: 'No te puedes quitar a ti mismo el permiso de administrador.' });

    const [antes] = await sb(`usuarios?nombre=eq.${encodeURIComponent(nombre)}&select=nombre,celular,rol,activo`);
    if (!antes && !pin) return responder(res, 400, { error: 'Ponle una clave de 6 números al usuario nuevo.' });
    const [otro] = await sb(`usuarios?celular=eq.${celular}&nombre=neq.${encodeURIComponent(nombre)}&select=nombre`);
    if (otro) return responder(res, 400, { error: `Ese celular ya es de ${otro.nombre}.` });

    await rpc('guardar_usuario', { p_nombre: nombre, p_celular: celular, p_rol: b.rol, p_activo: activo, p_pin: pin });
    const cambios = [];
    if (!antes) cambios.push({ campo: 'Usuario', antes: '', despues: `${nombre} · ${b.rol}` });
    else {
      if (antes.celular !== celular) cambios.push({ campo: 'Celular', antes: antes.celular, despues: celular });
      if (antes.rol !== b.rol) cambios.push({ campo: 'Rol', antes: antes.rol, despues: b.rol });
      if (antes.activo !== activo) cambios.push({ campo: 'Estado', antes: antes.activo ? 'activo' : 'desactivado', despues: activo ? 'activo' : 'desactivado' });
      if (pin) cambios.push({ campo: 'Clave', antes: '', despues: 'cambiada' });
    }
    await log('usuarios', 0, `${antes ? 'editó' : 'creó'} el usuario ${nombre}`, u.nombre, cambios, null);
    return responder(res, 200, { ok: true, cambios });
  }

  responder(res, 405, { error: 'Método no permitido' });
});
