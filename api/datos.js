// Todo lo que el tablero necesita en una sola llamada.
import { sb } from '../lib/db.js';
import { conSesion, responder } from '../lib/auth.js';

export default conSesion(async (req, res, u) => {
  const [trabajos, cuadres, historial, tipos, reprogramaciones, bitacora, movimientos, eventos, cruces] = await Promise.all([
    sb('trabajos?borrado=eq.false&order=fecha.desc,id.desc'),
    sb('cuadres?borrado=eq.false&order=fecha.desc,id.desc'),
    sb('historial?order=fecha.desc&limit=200'),
    sb('tipos_trabajo?order=nombre.asc'),
    sb('reprogramaciones?order=creado_en.desc'),
    sb('bitacora?order=creado_en.asc').catch(() => []),
    sb('movimientos?borrado=eq.false&order=fecha.desc,id.desc').catch(() => []), // vacío hasta correr 09-compras-gastos.sql
    sb('eventos?borrado=eq.false&order=fecha.desc,id.desc').catch(() => []), // vacío hasta correr 11-eventos.sql
    sb('cruces?borrado=eq.false&order=fecha.desc,id.desc').catch(() => []), // vacío hasta correr 15-cruce-cuentas.sql
  ]);
  responder(res, 200, { usuario: u, trabajos, cuadres, historial, tipos, reprogramaciones, bitacora, movimientos, eventos, cruces });
});
