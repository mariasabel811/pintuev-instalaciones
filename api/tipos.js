// Tipos de trabajo: crear uno nuevo (quien registra) y renombrar u ocultar (administrador).
import { sb, log } from '../lib/db.js';
import { conSesion, puede, responder } from '../lib/auth.js';

const limpio = s => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);

export default conSesion(async (req, res, u) => {
  if (req.method === 'POST') {
    if (!puede(u, 'registrar')) return responder(res, 403, { error: 'No tienes permiso para agregar tipos.' });
    const nombre = limpio(req.body?.nombre);
    if (!nombre) return responder(res, 400, { error: 'Escribe el nombre del tipo de trabajo.' });
    const [ya] = await sb(`tipos_trabajo?nombre=ilike.${encodeURIComponent(nombre)}`);
    if (ya) {
      if (!ya.activo) await sb(`tipos_trabajo?id=eq.${ya.id}`, { method: 'PATCH', body: { activo: true } });
      return responder(res, 200, { tipo: { ...ya, activo: true } });
    }
    const [t] = await sb('tipos_trabajo', { method: 'POST', body: { nombre, creado_por: u.nombre }, prefer: 'return=representation' });
    await log('tipos_trabajo', t.id, 'creó tipo', u.nombre, [{ campo: 'Tipo de trabajo', antes: '—', despues: nombre }], null);
    return responder(res, 200, { tipo: t });
  }

  if (req.method === 'PATCH') {
    if (!puede(u, 'usuarios')) return responder(res, 403, { error: 'Solo el administrador cambia los tipos.' });
    const id = Number(req.query.id);
    const [antes] = await sb(`tipos_trabajo?id=eq.${id}`);
    if (!antes) return responder(res, 404, { error: 'Ese tipo no existe.' });
    const cambio = {}, cambios = [];
    if (req.body?.nombre !== undefined) {
      const nombre = limpio(req.body.nombre);
      if (!nombre) return responder(res, 400, { error: 'El nombre no puede quedar vacío.' });
      if (nombre !== antes.nombre) {
        const [otro] = await sb(`tipos_trabajo?nombre=ilike.${encodeURIComponent(nombre)}&id=neq.${id}`);
        if (otro) return responder(res, 400, { error: `Ya existe un tipo llamado "${otro.nombre}".` });
        cambio.nombre = nombre; cambios.push({ campo: 'Nombre', antes: antes.nombre, despues: nombre });
      }
    }
    if (typeof req.body?.activo === 'boolean' && req.body.activo !== antes.activo) {
      cambio.activo = req.body.activo; cambios.push({ campo: 'Visible al registrar', antes: antes.activo ? 'sí' : 'no', despues: req.body.activo ? 'sí' : 'no' });
    }
    if (!cambios.length) return responder(res, 200, { tipo: antes, cambios });
    const [t] = await sb(`tipos_trabajo?id=eq.${id}`, { method: 'PATCH', body: cambio, prefer: 'return=representation' });
    // Al renombrar, los trabajos que ya tenían ese tipo quedan con el nombre nuevo.
    if (cambio.nombre) await sb(`trabajos?tipo=eq.${encodeURIComponent(antes.nombre)}`, { method: 'PATCH', body: { tipo: cambio.nombre } });
    await log('tipos_trabajo', id, 'cambió tipo', u.nombre, cambios, null);
    return responder(res, 200, { tipo: t, cambios });
  }

  responder(res, 405, { error: 'Método no permitido' });
});
