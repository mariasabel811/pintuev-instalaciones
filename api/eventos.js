// Eventos: reuniones y citas sin plata. Salen en la Agenda y no tocan las cuentas.
import { sb, log } from '../lib/db.js';
import { conSesion, puede, responder } from '../lib/auth.js';

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const HORA = /^\d{2}:\d{2}$/;
const CAMPOS = ['titulo', 'fecha', 'hora', 'asistentes', 'notas'];
const ETIQ = { titulo: 'Evento', fecha: 'Fecha', hora: 'Hora', asistentes: 'Asistentes', notas: 'Notas' };
const fechaCO = f => String(f || '').split('-').reverse().join('/');

function armar(b) {
  const txt = (k, n) => String(b[k] ?? '').trim().slice(0, n);
  if (!txt('titulo', 120)) return { error: 'Escribe el nombre del evento.' };
  if (!FECHA.test(txt('fecha', 10))) return { error: 'Elige la fecha.' };
  return { fila: {
    titulo: txt('titulo', 120), fecha: txt('fecha', 10), hora: HORA.test(txt('hora', 5)) ? txt('hora', 5) : null,
    asistentes: txt('asistentes', 300) || null, notas: txt('notas', 1000) || null,
  } };
}

export default conSesion(async (req, res, u) => {
  if (!puede(u, 'registrar')) return responder(res, 403, { error: 'No tienes permiso para registrar eventos.' });
  const b = req.body || {};

  if (req.method === 'POST') {
    // Pasar un proyecto "por hacer" (que en realidad era una reunión) a evento.
    if (b.desde_trabajo) {
      const tid = Number(b.desde_trabajo);
      const [t] = tid ? await sb(`trabajos?id=eq.${tid}&borrado=eq.false`) : [];
      if (!t) return responder(res, 404, { error: 'No encontré ese proyecto.' });
      if (t.etapa !== 'aprobado') return responder(res, 400, { error: 'Solo se pueden pasar a evento los proyectos que están por hacer.' });
      const [ev] = await sb('eventos', { method: 'POST', prefer: 'return=representation', body: {
        titulo: t.cliente, fecha: t.fecha, hora: t.hora || null, asistentes: null,
        notas: [t.ubicacion, t.trabajo, t.notas].filter(Boolean).join(' · ') || null, creado_por: u.nombre } });
      await sb(`trabajos?id=eq.${tid}`, { method: 'PATCH', body: { borrado: true, actualizado_por: u.nombre, actualizado_en: new Date().toISOString() } });
      await log('trabajos', tid, 'pasó a evento', u.nombre, [{ campo: 'Proyecto', antes: t.cliente, despues: 'pasó a Eventos' }], b.motivo || null);
      await log('eventos', ev.id, 'creó (venía de un proyecto)', u.nombre, [{ campo: ETIQ.titulo, antes: '', despues: ev.titulo }]);
      return responder(res, 200, { ok: true, evento: ev });
    }
    const { fila, error } = armar(b);
    if (error) return responder(res, 400, { error });
    const [ev] = await sb('eventos', { method: 'POST', prefer: 'return=representation', body: { ...fila, creado_por: u.nombre } });
    await log('eventos', ev.id, 'creó', u.nombre, [{ campo: ETIQ.titulo, antes: '', despues: `${ev.titulo} · ${fechaCO(ev.fecha)}` }]);
    return responder(res, 200, { ok: true, evento: ev });
  }

  const id = Number(req.query.id);
  const [antes] = id ? await sb(`eventos?id=eq.${id}&borrado=eq.false`) : [];
  if (!antes) return responder(res, 404, { error: 'No encontré ese evento.' });

  if (req.method === 'PUT') {
    const { fila, error } = armar(b);
    if (error) return responder(res, 400, { error });
    const cambios = CAMPOS.filter(k => String(antes[k] ?? '') !== String(fila[k] ?? ''))
      .map(k => ({ campo: ETIQ[k], antes: String(antes[k] ?? ''), despues: String(fila[k] ?? '') }));
    if (cambios.length) {
      await sb(`eventos?id=eq.${id}`, { method: 'PATCH', body: { ...fila, actualizado_por: u.nombre, actualizado_en: new Date().toISOString() } });
      await log('eventos', id, 'corrigió', u.nombre, cambios, b.motivo || null);
    }
    return responder(res, 200, { ok: true, cambios });
  }
  if (req.method === 'DELETE') {
    await sb(`eventos?id=eq.${id}`, { method: 'PATCH', body: { borrado: true, actualizado_por: u.nombre, actualizado_en: new Date().toISOString() } });
    await log('eventos', id, 'borró', u.nombre, [{ campo: ETIQ.titulo, antes: antes.titulo, despues: 'borrado' }], req.query.motivo);
    return responder(res, 200, { ok: true });
  }
  responder(res, 405, { error: 'Método no permitido' });
});
