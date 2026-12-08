// Agenda: plan de la mañana, cierre de la noche (se hizo / no se hizo) y notas del día a día.
import { sb, log } from '../lib/db.js';
import { conSesion, puede, responder } from '../lib/auth.js';
const MOTIVOS = ['Cliente', 'Daniel', 'David', 'Materiales', 'Clima', 'Otro'];

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const hoyCO = () => new Date(Date.now() - 5 * 36e5).toISOString().slice(0, 10);
const fechaCO = f => f.split('-').reverse().join('/');

export default conSesion(async (req, res, u) => {
  if (req.method !== 'POST') return responder(res, 405, { error: 'Método no permitido' });
  if (!puede(u, 'agenda')) return responder(res, 403, { error: 'No tienes permiso.' });
  const b = req.body || {}, acc = b.accion, nota = String(b.nota || '').trim().slice(0, 300) || null;
  const dia = FECHA.test(b.dia || '') ? b.dia : hoyCO();

  if (acc === 'plan') { // deja constancia de que el plan del día quedó confirmado
    const trs = await sb(`trabajos?borrado=eq.false&etapa=eq.aprobado&fecha=eq.${dia}&select=id`);
    if (!trs.length) return responder(res, 400, { error: 'No hay trabajos por hacer ese día.' });
    const ya = new Set((await sb(`bitacora?tipo=eq.plan&dia=eq.${dia}&select=trabajo_id`)).map(x => x.trabajo_id));
    const nuevos = trs.filter(t => !ya.has(t.id)).map(t => ({ trabajo_id: t.id, dia, tipo: 'plan', nota, usuario: u.nombre }));
    if (nuevos.length) await sb('bitacora', { method: 'POST', body: nuevos });
    return responder(res, 200, { ok: true, n: trs.length });
  }

  const id = Number(b.trabajo_id);
  const [t] = id ? await sb(`trabajos?id=eq.${id}&borrado=eq.false`) : [];
  if (!t) return responder(res, 404, { error: 'No encontré ese trabajo.' });

  if (acc === 'nota') {
    if (!nota) return responder(res, 400, { error: 'Escribe la nota.' });
    await sb('bitacora', { method: 'POST', body: { trabajo_id: id, dia: hoyCO(), tipo: 'nota', nota, usuario: u.nombre } });
    return responder(res, 200, { ok: true });
  }
  if (acc === 'hecho') {
    if (t.etapa !== 'aprobado') return responder(res, 400, { error: 'Ese trabajo ya está registrado como instalado.' });
    await sb('bitacora', { method: 'POST', body: { trabajo_id: id, dia, tipo: 'hecho', nota, usuario: u.nombre } });
    await log('trabajos', id, 'marcó que se hizo', u.nombre, [{ campo: 'Día', antes: '', despues: `✅ Se hizo el ${fechaCO(dia)}` }], nota);
    return responder(res, 200, { ok: true });
  }
  if (acc === 'no_hecho') {
    if (t.etapa !== 'aprobado') return responder(res, 400, { error: 'Ese trabajo ya está instalado.' });
    const motivo = String(b.motivo || ''), f = String(b.fecha_nueva || '');
    if (!MOTIVOS.includes(motivo)) return responder(res, 400, { error: 'Toca por qué no se hizo.' });
    if (!FECHA.test(f)) return responder(res, 400, { error: 'Elige la nueva fecha.' });
    await sb('bitacora', { method: 'POST', body: { trabajo_id: id, dia, tipo: 'no_hecho', motivo, nota, fecha_nueva: f, usuario: u.nombre } });
    if (f !== t.fecha) {
      await sb('reprogramaciones', { method: 'POST', body: { trabajo_id: id, fecha_antes: t.fecha, fecha_nueva: f, motivo, nota, usuario: u.nombre } });
      await sb(`trabajos?id=eq.${id}`, { method: 'PATCH', body: { fecha: f, fecha_programada: f, actualizado_por: u.nombre, actualizado_en: new Date().toISOString() } });
    }
    await log('trabajos', id, 'marcó que no se hizo', u.nombre, [{ campo: 'Fecha', antes: fechaCO(t.fecha), despues: fechaCO(f) }], `Por: ${motivo}${nota ? ` · ${nota}` : ''}`);
    return responder(res, 200, { ok: true });
  }
  return responder(res, 400, { error: 'Acción desconocida.' });
});
