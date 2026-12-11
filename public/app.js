import { calcular, calcularMov, estadoCuenta, partirCompra, grupoCompra, comisionesPendientes, comisionTxt, sumarDias, sistemaMov, sistemaTrabajo, pesos, fechaCO, resumen, resumenMov, pagoTxt, utilTxt } from './calc.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hoy = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const digitos = v => Number(String(v ?? '').replace(/\D/g, '')) || 0;
const fmtInput = v => { const n = digitos(v); return n ? n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.') : ''; };
const PUEDE = { registrar: ['registra', 'ingeniero', 'admin'], facturar: ['factura', 'registra', 'admin'], usuarios: ['admin'], agenda: ['tecnico', 'registra', 'ingeniero', 'admin'] };
const ROLES = { registra: 'Registra trabajos', ingeniero: 'Ingeniero (registra y corrige)', factura: 'Solo ve y marca facturado', admin: 'Administrador (todo, y maneja usuarios)', tecnico: 'Técnico (ve todo, marca lo hecho y cambia fechas)' };

const S = {
  token: localStorage.getItem('tok'),
  usuario: JSON.parse(localStorage.getItem('usr') || 'null'),
  vista: 'resumen', menu: false, abre: null, editEv: null, agMes: 0, agDia: null, cierre: null, plazo: null, etapaForm: 'instalado', indMes: 0, instalar: false, datos: null, usuarios: null, editUsuario: null, editando: null,
  regTipo: 'instalacion', editMov: null,
  filtro: { modo: 'todo', desde: '', hasta: '' },
};
const puede = a => S.usuario && PUEDE[a].includes(S.usuario.rol);

function toast(msg, ms = 4500) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.h); toast.h = setTimeout(() => (t.hidden = true), ms);
}

async function api(path, opts = {}) {
  const r = await fetch(path, {
    method: opts.method || 'GET',
    headers: { 'Content-Type': 'application/json', ...(S.token ? { Authorization: `Bearer ${S.token}` } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const d = await r.json().catch(() => ({}));
  if (r.status === 401 && S.token) { salir(); throw new Error(d.error || 'Sesión vencida'); }
  if (!r.ok) throw new Error(d.error || `Error ${r.status}`);
  return d;
}

function salir() { localStorage.removeItem('tok'); localStorage.removeItem('usr'); S.token = null; S.usuario = null; render(); }

// auto = refresco automático: si la persona está escribiendo en un formulario, no se redibuja la pantalla.
async function cargar(auto = false) {
  try { S.datos = await api('/api/datos'); if (!(auto && S.sucio)) render(); }
  catch (e) { toast(e.message); }
}

/* ---------- FILTRO Y CUENTAS ---------- */
function rango() {
  const f = S.filtro, d = new Date(), y = d.getFullYear(), m = d.getMonth();
  const iso = x => { x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); };
  if (f.modo === 'mes') return [iso(new Date(y, m, 1)), iso(new Date(y, m + 1, 0))];
  if (f.modo === 'mespasado') return [iso(new Date(y, m - 1, 1)), iso(new Date(y, m, 0))];
  if (f.modo === 'semana') { const l = new Date(d); l.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return [iso(l), hoy()]; }
  if (f.modo === 'rango') return [f.desde || '0000-01-01', f.hasta || '9999-12-31'];
  return ['0000-01-01', '9999-12-31'];
}
function enRango(fecha) { const [a, b] = rango(); return fecha >= a && fecha <= b; }

// Estado de cuenta con Daniel (todo el tiempo, sin filtro de fechas). Se calcula una vez por carga de datos.
function estado() {
  const d = S.datos; if (!d) return estadoCuenta();
  if (d._ec) return d._ec;
  Object.defineProperty(d, '_ec', { value: estadoCuenta({ trabajos: d.trabajos, movimientos: d.movimientos || [], cuadres: d.cuadres }), enumerable: false });
  return d._ec;
}
// Marca de un renglón en las tarjetas: compensado, saldado en un cruce o nada.
function marcaCruce(tipo, id, saldado) {
  if (saldado) return '<span class="tag m">Saldado en cruce</span>';
  const l = estado().lineas.find(x => x.tipo === tipo && x.id === id);
  return l && l.estado === 'compensado' ? '<span class="tag m">Compensado</span>' : '';
}

function cuentas() {
  const tr = S.datos.trabajos.filter(t => t.etapa !== 'aprobado' && enRango(t.fecha));
  const cu = S.datos.cuadres.filter(c => enRango(c.fecha));
  const mv = (S.datos.movimientos || []).filter(m => enRango(m.fecha));
  const sum = (arr, k) => arr.reduce((s, x) => s + Number(x[k] || 0), 0);
  const danielDebe = sum(tr, 'daniel_debe') + sum(mv, 'daniel_debe'), pintuleyDebe = sum(tr, 'pintuley_debe') + sum(mv, 'pintuley_debe');
  const ventas = mv.filter(m => m.tipo === 'venta'), gastos = mv.filter(m => m.tipo === 'gasto');
  const pagoDaniel = sum(cu.filter(c => c.quien_paga === 'Daniel'), 'monto');
  const pagoPintuley = sum(cu.filter(c => c.quien_paga === 'Pintuley'), 'monto');
  return {
    tr, cu, mv, ventas, gastos, total: sum(tr, 'valor_total'),
    utilVentas: sum(ventas, 'utilidad') - sum(ventas, 'util_daniel'), totalGastos: sum(gastos, 'costo'),
    movDaniel: sum(mv, 'daniel_debe'), movPintuley: sum(mv, 'pintuley_debe'), utilidad: sum(tr, 'utilidad'), parte: sum(tr, 'parte_daniel'),
    com: comisionesPendientes(mv),
    danielDebe, pintuleyDebe, pagoDaniel, pagoPintuley,
    neto: danielDebe - pintuleyDebe - pagoDaniel + pagoPintuley,
    porDefinir: tr.filter(t => t.deuda_tipo === 'por_definir'),
    pendFact: tr.filter(t => t.etapa === 'instalado').length,
  };
}

/* ---------- VISTAS ---------- */
function vLogin() {
  return `<div class="login"><form class="box" id="flogin">
    <img src="/logo.png" alt="Pintu EV" class="logo">
    <h1>Instalaciones EV</h1><div class="mut">Pintuley · registro de mano de obra</div>
    <label style="margin-top:22px">Celular<input id="cel" type="tel" inputmode="numeric" autocomplete="tel-national" maxlength="10" placeholder="300 000 0000" value="${esc(localStorage.getItem('cel') || '')}" required></label>
    <label>Clave (6 números)<input class="pin" id="pin" type="password" inputmode="numeric" autocomplete="current-password" maxlength="6" pattern="[0-9]{6}" required></label>
    <div class="err" id="lerr"></div>
    <button class="pri" style="width:100%">Entrar</button></form></div>`;
}

const MENU = [
  ['resumen', 'Resumen'], ['proyectos', 'Proyectos'], ['compras', 'Compras y ventas'], ['gastos', 'Gastos'], ['eventos', 'Eventos'], null,
  ['porcobrar', 'Por cobrar'], ['falta', 'Falta meter al sistema'], null,
  ['agenda', 'Agenda'], ['cuadres', 'Cuadres'], ['historial', 'Cambios'], ['usuarios', 'Ajustes'],
];
function conteos() {
  const d = S.datos; if (!d) return {};
  return {
    proyectos: d.trabajos.filter(t => t.etapa === 'aprobado').length,
    porcobrar: porCobrar().length,
    falta: faltaSistema().length,
    eventos: (d.eventos || []).filter(e => e.fecha >= hoy()).length,
  };
}
function nav() {
  const n = conteos();
  const item = ([v, t]) => `<button class="mi" data-vista="${v}" ${S.vista === v ? 'aria-current="page"' : ''}><span>${t}</span>${n[v] ? `<span class="pill">${n[v]}</span>` : ''}</button>`;
  return `<aside class="side ${S.menu ? 'open' : ''}" aria-label="Menú">
    <div class="sidehead"><img src="/logo.png" alt="" class="logo"><b>Pintu EV</b></div>
    ${puede('registrar') ? `<button class="pri regbtn" data-vista="nuevo">+ Registrar</button>` : ''}
    <nav>${MENU.filter(m => !m || m[0] !== 'usuarios' || puede('usuarios')).map(m => m ? item(m) : '<hr>').join('')}</nav>
    <div class="sidefoot"><span class="mut small">${esc(S.usuario.nombre)}</span><button class="sm ghost" data-acc="menu">Cuenta</button></div>
  </aside><div class="scrim ${S.menu ? 'open' : ''}" data-acc="cerrarmenu"></div>`;
}

function header() {
  const t = Object.fromEntries(MENU.filter(Boolean));
  return `<header class="top"><button class="ghost burger" data-acc="abrirmenu" aria-label="Abrir el menú">☰</button>
    <div class="brand">${S.vista === 'nuevo' ? 'Registrar' : esc(t[S.vista] || '')}</div></header>`;
}

function filtroHtml() {
  const f = S.filtro;
  const c = (m, t) => `<button class="chip" data-filtro="${m}" aria-pressed="${f.modo === m}">${t}</button>`;
  return `<div class="filtro">${c('todo', 'Todo')}${c('semana', 'Esta semana')}${c('mes', 'Este mes')}${c('mespasado', 'Mes pasado')}${c('rango', 'Fechas…')}</div>
  ${f.modo === 'rango' ? `<div class="grid2"><label>Desde<input type="date" id="fdesde" value="${f.desde}"></label><label>Hasta<input type="date" id="fhasta" value="${f.hasta}"></label></div>` : ''}`;
}

const cargando = () => `<div class="wrap"><div class="empty">Cargando…</div></div>`;
const vacio = t => `<div class="empty">${t}</div>`;
const caja = (v, n, t, sub = '') => `<button class="caja" data-vista="${v}"><span class="n num">${n}</span><span class="t">${t}</span>${sub ? `<span class="s mut">${sub}</span>` : ''}</button>`;

function vResumen() {
  if (!S.datos) return cargando();
  const k = cuentas(), n = conteos(), xs = porCobrar();
  const quien = k.neto > 0 ? 'Daniel le debe a Pintuley' : k.neto < 0 ? 'Pintuley le debe a Daniel' : 'Están a paz y salvo';
  const compras = (S.datos.movimientos || []).filter(m => m.tipo === 'venta').length, gastos = (S.datos.movimientos || []).filter(m => m.tipo === 'gasto');
  return `
  <section class="hero">
    <div class="lab">Saldo neto con Daniel${S.filtro.modo === 'todo' ? '' : ' (periodo filtrado)'}</div>
    <div class="big num ${k.neto < 0 ? 'neg' : ''}">${pesos(Math.abs(k.neto))}</div>
    <div class="dir">${quien}</div>
    <div class="sub">Daniel debe ${pesos(k.danielDebe)} · Pintuley debe ${pesos(k.pintuleyDebe)}${k.mv.length ? `<br>De eso, por compras y gastos: Daniel ${pesos(k.movDaniel)} · Pintuley ${pesos(k.movPintuley)}` : ''}
    ${k.com.total ? `<br>Comisiones por pagar: ${Object.entries(k.com.por).map(([q, v]) => `Daniel le debe a ${esc(q)} ${pesos(v)}`).join(' · ')}` : ''}
    ${k.pagoDaniel || k.pagoPintuley ? `<br>Cuadres: Daniel pagó ${pesos(k.pagoDaniel)} · Pintuley pagó ${pesos(k.pagoPintuley)}` : ''}</div>
    <div style="margin-top:10px"><button class="sm ghost" data-vista="cuadres">Ver estado de cuenta con Daniel</button></div>
  </section>
  <div class="wrap">
    ${k.porDefinir.length ? `<div class="alert">${k.porDefinir.length} trabajo(s) con plata por cobrar: no suman al saldo hasta que el cliente pague todo.</div>` : ''}
    ${filtroHtml()}
    <div class="kpis">
      <div class="kpi"><div class="k">Total cobrado</div><div class="v num">${pesos(k.total)}</div></div>
      <div class="kpi"><div class="k">Utilidad Pintuley</div><div class="v num">${pesos(k.utilidad)}</div></div>
      <div class="kpi"><div class="k">Parte de Daniel</div><div class="v num">${pesos(k.parte)}</div></div>
    </div>
    <h2>Para mirar</h2>
    <div class="cajas">
      ${caja('proyectos', n.proyectos, 'Proyectos por hacer')}
      ${caja('porcobrar', xs.length, 'Por cobrar', xs.length ? pesos(xs.reduce((a, x) => a + x.monto, 0)) : '')}
      ${caja('falta', n.falta, 'Falta meter al sistema')}
      ${caja('eventos', n.eventos, 'Eventos que vienen')}
      ${caja('compras', compras, 'Compras y ventas')}
      ${caja('gastos', gastos.length, 'Gastos', gastos.length ? pesos(gastos.reduce((a, m) => a + Number(m.costo || 0), 0)) : '')}
    </div>
  </div>`;
}

function vProyectos() {
  if (!S.datos) return cargando();
  const k = cuentas();
  const ph = S.datos.trabajos.filter(t => t.etapa === 'aprobado').sort((a, b) => a.fecha.localeCompare(b.fecha));
  return `<div class="wrap">
    ${ph.length ? `<h2>Por hacer <span class="mut small">(${ph.length})</span></h2>${ph.map(cardTrabajo).join('')}` : ''}
    ${filtroHtml()}
    <h2>Trabajos hechos <span class="mut small">(${k.tr.length} · ${k.pendFact} sin facturar)</span></h2>
    ${k.tr.length ? k.tr.map(cardTrabajo).join('') : vacio('No hay trabajos en estas fechas.')}
  </div>`;
}

// Lo comprado que todavía no se vende, con su valor al costo.
function inventarioHtml() {
  const sin = (S.datos.movimientos || []).filter(m => m.tipo === 'venta' && !m.venta);
  if (!sin.length) return '';
  const total = sin.reduce((t, m) => t + Number(m.costo), 0);
  return `<div class="card"><div class="l1"><div class="cli">📦 En inventario (sin vender)</div><div class="tot num">${pesos(total)}</div></div>
    ${sin.map(m => `<div class="l2">${m.cantidad ? `${m.cantidad} ` : ''}${esc(m.concepto)} · ${pesos(m.costo)} al costo${m.cantidad > 1 ? ` (${pesos(Math.round(m.costo / m.cantidad))} c/u)` : ''}</div>`).join('')}</div>`;
}

function vCompras() {
  if (!S.datos) return cargando();
  const k = cuentas(), vs = k.mv.filter(m => m.tipo === 'venta');
  return `<div class="wrap">${filtroHtml()}
    <div class="kpis kpis2"><div class="kpi"><div class="k">Ganancia Pintuley en ventas</div><div class="v num">${pesos(k.utilVentas)}</div></div>
      <div class="kpi"><div class="k">Compras</div><div class="v num">${vs.length}</div></div></div>
    ${inventarioHtml()}
    ${vs.length ? vs.map(cardMov).join('') : vacio('No hay compras en estas fechas.')}</div>`;
}

function vGastos() {
  if (!S.datos) return cargando();
  const k = cuentas();
  return `<div class="wrap">${filtroHtml()}
    <div class="kpis kpis2"><div class="kpi"><div class="k">Gastos</div><div class="v num">${pesos(k.totalGastos)}</div></div>
      <div class="kpi"><div class="k">Cuántos</div><div class="v num">${k.gastos.length}</div></div></div>
    ${k.gastos.length ? k.gastos.map(cardMov).join('') : vacio('No hay gastos en estas fechas.')}</div>`;
}

function vPorCobrar() {
  if (!S.datos) return cargando();
  return `<div class="wrap">${porCobrarHtml() || vacio('Nadie le debe nada a Pintuley por ahora.')}</div>`;
}
function vFalta() {
  if (!S.datos) return cargando();
  return `<div class="wrap">${faltaSistemaHtml() || vacio('Todo está en el sistema de Pintuley.')}</div>`;
}

/* ---------- EVENTOS (reuniones y citas, sin plata) ---------- */
const eventosDia = d => (S.datos?.eventos || []).filter(e => e.fecha === d).sort((a, b) => String(a.hora || '99').localeCompare(String(b.hora || '99')));
function cardEvento(e) {
  const ab = S.abre === `e${e.id}`, hist = S.datos.historial.filter(h => h.tabla === 'eventos' && h.registro_id === e.id);
  return `<article class="card job ev" data-abrirev="${e.id}">
    <div class="l1"><div class="cli">${esc(e.titulo)}</div><div class="tot small mut">${fechaCO(e.fecha)}${e.hora ? ` · ${horaTxt(e.hora)}` : ''}</div></div>
    ${e.asistentes ? `<div class="l2">Asisten: ${esc(e.asistentes)}</div>` : ''}
    ${ab ? `<div class="det" data-stop>
      <table>
        <tr><td>Fecha</td><td>${fechaCO(e.fecha)}${e.hora ? ` · ${horaTxt(e.hora)}` : ''}</td></tr>
        <tr><td>Asistentes</td><td>${esc(e.asistentes || '—')}</td></tr>
        ${e.notas ? `<tr><td>Notas</td><td>${esc(e.notas)}</td></tr>` : ''}
        <tr><td>Registró</td><td>${esc(e.creado_por)}${e.actualizado_por ? ` · último cambio: ${esc(e.actualizado_por)}` : ''}</td></tr>
      </table>
      ${puede('registrar') ? `<div class="acts"><button class="sm ghost" data-acc="editarev" data-id="${e.id}">Corregir</button><button class="sm dan" data-acc="borrarev" data-id="${e.id}">Borrar</button></div>` : ''}
      ${hist.length ? `<h3 style="margin-top:14px;font-size:15px">Cambios</h3>${listaHist(hist)}` : ''}
    </div>` : ''}
  </article>`;
}
function vEventos() {
  if (!S.datos) return cargando();
  const h = hoy(), todos = S.datos.eventos || [];
  const prox = todos.filter(e => e.fecha >= h).sort((a, b) => a.fecha.localeCompare(b.fecha) || String(a.hora || '').localeCompare(String(b.hora || '')));
  const pas = todos.filter(e => e.fecha < h).slice(0, 15);
  return `<div class="wrap">
    <p class="mut small">Reuniones y citas que no son un proyecto y no mueven plata. Salen en la Agenda.</p>
    ${puede('registrar') ? `<button class="pri" style="width:100%" data-acc="nuevoev">+ Registrar evento</button>` : ''}
    <h2>Los que vienen <span class="mut small">(${prox.length})</span></h2>
    ${prox.length ? prox.map(cardEvento).join('') : vacio('No hay eventos próximos.')}
    ${pas.length ? `<h2>Ya pasaron</h2>${pas.map(cardEvento).join('')}` : ''}
  </div>`;
}
function vFormEv() {
  const e = S.editEv || { fecha: hoy() };
  return `<div class="wrap"><h2>${S.editEv ? `Corregir: ${esc(e.titulo)}` : 'Registrar evento'}</h2>${selectorRegistro()}
  <form id="fev">
    <label>¿Qué evento es?<input name="titulo" value="${esc(e.titulo)}" required autocomplete="off" placeholder="Ej: Reunión con el amigo de Nelson"></label>
    <div class="grid2"><label>Fecha<input type="date" name="fecha" value="${e.fecha}" required></label>
    <label>Hora (opcional)<input type="time" name="hora" value="${esc(e.hora || '')}"></label></div>
    <label>¿Quiénes asisten? (opcional)<input name="asistentes" value="${esc(e.asistentes)}" autocomplete="off" placeholder="Ej: Juan, Daniel, David"></label>
    <label>Notas (opcional)<textarea name="notas">${esc(e.notas)}</textarea></label>
    <div class="err" id="everr"></div>
    <div class="row"><button type="button" class="ghost" data-acc="cancelar">Cancelar</button><button class="pri">${S.editEv ? 'Guardar corrección' : 'Guardar evento'}</button></div>
  </form></div>`;
}

/* ---------- BATERÍA (etapas) ---------- */
const ETAPAS = { aprobado: [25, 'Aprobado'], instalado: [50, 'Instalado'], facturado: [75, 'Facturado'], cargado: [100, 'Cargado'] };
function bateria(t) {
  const [pct, nom] = ETAPAS[t.etapa] || ETAPAS.instalado;
  return `<span class="bat p${pct}" title="${pct}% ${nom}"><span class="cel"><span style="width:${pct}%"></span></span>${pct}% ${nom}</span>`;
}

const MOTIVOS = ['Cliente', 'Daniel', 'David', 'Materiales', 'Clima', 'Otro'];
const reprog = t => (S.datos?.reprogramaciones || []).filter(r => r.trabajo_id === t.id);
const abonado = t => (t.pagos || []).reduce((s, p) => s + Number(p.monto || 0), 0);
const abonadoTxt = t => abonado(t) ? `<span class="tag ${abonado(t) >= t.valor_total ? 'v' : 'b'}">Abonado ${pesos(abonado(t))} de ${pesos(t.valor_total)}</span>` : '<span class="tag m">Sin abonos</span>';
const chipsQuien = (sel = 'Daniel') => `<input type="hidden" name="a" value="${sel}"><div class="quien"><span class="mut small">¿Quién lo recibió?</span>${QUIENES.map(q => `<button type="button" class="chip" data-acc="elegir" data-campo="a" data-q="${q}" aria-pressed="${q === sel}">${q}</button>`).join('')}</div>`;

/* ---------- AGENDA ---------- */
const bit = t => (S.datos?.bitacora || []).filter(b => b.trabajo_id === t.id);
// Último cierre del trabajo: si dice "se hizo" y sigue en 25%, falta registrar el pago.
const hechoPend = t => { if (t.etapa !== 'aprobado') return null; const c = bit(t).filter(b => b.tipo === 'hecho' || b.tipo === 'no_hecho').pop(); return c?.tipo === 'hecho' ? c : null; };
const horaTxt = h => { const [H, M] = String(h).split(':').map(Number); return `${(H % 12) || 12}:${String(M).padStart(2, '0')} ${H < 12 ? 'a. m.' : 'p. m.'}`; };
const may = x => x.charAt(0).toUpperCase() + x.slice(1);
const diaLargo = d => new Date(d + 'T12:00').toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' });
const isoDe = x => { x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); };
const masDias = (iso, n) => new Date(new Date(iso + 'T12:00:00Z').getTime() + n * 864e5).toISOString().slice(0, 10);
const fin = t => t.fecha_limite || t.fecha; // último día del plazo
const nDias = t => t.fecha_limite ? Math.round((new Date(t.fecha_limite) - new Date(t.fecha)) / 864e5) + 1 : 1;
const lapsoTxt = t => t.fecha_limite ? `del ${fechaCO(t.fecha)} al ${fechaCO(t.fecha_limite)}` : fechaCO(t.fecha);
// Botones 1 a 7 días + el texto "termina a más tardar…". El valor va en el campo oculto "dias".
const chipsDias = (sel = 1) => `<input type="hidden" name="dias" value="${sel}"><div class="quien"><span class="mut small">¿Cuántos días dura?</span>${[1, 2, 3, 4, 5, 6, 7].map(n => `<button type="button" class="chip" data-acc="elegir" data-campo="dias" data-q="${n}" aria-pressed="${n === sel}">${n}</button>`).join('')}</div><div class="mut small infoplazo" style="margin:-4px 0 12px"></div>`;
function infoPlazo(f) {
  const el = f?.querySelector('.infoplazo'), fe = f?.elements.fecha?.value, n = Number(f?.elements.dias?.value || 1);
  if (!el) return;
  el.textContent = !fe ? '' : n > 1 ? `Va del ${fechaCO(fe)} al ${fechaCO(masDias(fe, n - 1))} (${diaLargo(masDias(fe, n - 1))} a más tardar).` : 'Es de un solo día.';
}
function bitTxt(b) {
  const q = `<span class="mut">(${esc(b.usuario)})</span>`;
  if (b.tipo === 'plan') return `${fechaCO(b.dia)} ☀️ Quedó en el plan del día ${q}`;
  if (b.tipo === 'hecho') return `${fechaCO(b.dia)} ✅ Se hizo${b.nota ? ` · ${esc(b.nota)}` : ''} ${q}`;
  if (b.tipo === 'no_hecho') return `${fechaCO(b.dia)} ❌ No se hizo · <b>${esc(b.motivo)}</b>${b.nota ? ` (${esc(b.nota)})` : ''} → ${fechaCO(b.fecha_nueva)} ${q}`;
  return `${fechaCO(b.dia)} 📝 ${esc(b.nota)} ${q}`;
}
// Qué pasa con un trabajo en un día: hecho (verde), por hacer (amarillo), atrasado o no se hizo (rojo).
function delDia(d) {
  const trs = S.datos?.trabajos || [], bt = S.datos?.bitacora || [], h = hoy(), out = [];
  for (const t of trs) {
    const nh = bt.find(b => b.trabajo_id === t.id && b.tipo === 'no_hecho' && b.dia === d && t.fecha !== d);
    if (nh) { out.push({ t, est: 'no', b: nh }); continue; }
    const dentro = t.etapa === 'aprobado' ? d >= t.fecha && d <= fin(t) : t.fecha === d;
    if (!dentro) continue;
    const est = t.etapa !== 'aprobado' || hechoPend(t) ? 'ok' : fin(t) < h ? 'tarde' : 'pend';
    out.push({ t, est, k: t.etapa === 'aprobado' && t.fecha_limite ? Math.round((new Date(d) - new Date(t.fecha)) / 864e5) + 1 : 0 });
  }
  return out.sort((a, b) => String(a.t.hora || '99').localeCompare(String(b.t.hora || '99')));
}
const atrasados = () => (S.datos?.trabajos || []).filter(t => t.etapa === 'aprobado' && fin(t) < hoy() && !hechoPend(t)).sort((a, b) => fin(a).localeCompare(fin(b)));

function vAgenda() {
  if (!S.datos) return `<div class="wrap"><div class="empty">Cargando…</div></div>`;
  const h = hoy(), d = S.agDia || h;
  const base = new Date(); base.setDate(1); base.setMonth(base.getMonth() + S.agMes);
  const y = base.getFullYear(), m = base.getMonth();
  const primero = new Date(y, m, 1), dias = new Date(y, m + 1, 0).getDate(), vacios = (primero.getDay() + 6) % 7;
  let celdas = '';
  for (let i = 0; i < vacios; i++) celdas += '<div></div>';
  for (let n = 1; n <= dias; n++) {
    const iso = isoDe(new Date(y, m, n)), it = delDia(iso);
    const pts = it.map(x => `<i class="${x.est}"></i>`).join('') + eventosDia(iso).map(() => '<i class="ev"></i>').join('');
    celdas += `<button class="dia${iso === h ? ' hoy' : ''}" data-acc="agdia" data-q="${iso}" aria-pressed="${iso === d}"><span>${n}</span><span class="pts">${pts}</span></button>`;
  }
  const items = delDia(d), pend = items.filter(x => x.t.etapa === 'aprobado' && x.est !== 'no');
  const planes = (S.datos.bitacora || []).filter(b => b.tipo === 'plan' && b.dia === d);
  const hechos = items.filter(x => x.est === 'ok').length, marcados = items.filter(x => x.est === 'ok' || x.est === 'no').length;
  const atr = d === h ? atrasados() : [];
  const nombreMes = primero.toLocaleDateString('es-CO', { month: 'long', year: 'numeric' });
  return `<div class="wrap">
    <div class="mesnav"><button class="sm ghost" data-acc="agmes" data-q="-1" aria-label="Mes anterior">‹</button><h2>${may(nombreMes)}</h2><button class="sm ghost" data-acc="agmes" data-q="1" aria-label="Mes siguiente">›</button></div>
    <div class="cal"><b>L</b><b>M</b><b>M</b><b>J</b><b>V</b><b>S</b><b>D</b>${celdas}</div>
    <div class="leyenda"><span><i class="pend"></i>Por hacer</span><span><i class="ok"></i>Hecho</span><span><i class="tarde"></i>Atrasado / no se hizo</span><span><i class="ev"></i>Evento</span></div>
    <h2>${may(diaLargo(d))}${d === h ? ' · hoy' : ''}</h2>
    ${d >= h && pend.length ? `<div class="card plan"><b>☀️ Plan del día: ${pend.length} trabajo(s)</b>
      <div class="mut small">${planes.length ? `${planes.length < pend.length ? 'Hay trabajos nuevos sin confirmar. ' : ''}Confirmado por ${esc(planes[0].usuario)} a las ${new Date(planes[0].creado_en).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' })}` : 'Todavía no se ha confirmado.'}</div>
      <div class="acts">${puede('agenda') && planes.length < pend.length ? `<button class="sm pri" data-acc="agplan" data-q="${d}">Confirmar plan</button>` : ''}<button class="sm" data-acc="agwa" data-q="plan">Mandar por WhatsApp</button></div></div>` : ''}
    ${eventosDia(d).map(cardEvento).join('')}
    ${items.length ? items.map(x => itemAgenda(x, d)).join('') : (eventosDia(d).length ? '' : '<div class="empty">No hay trabajos ni eventos este día.</div>')}
    ${d <= h && items.length ? `<div class="card plan"><b>🌙 Cierre del día: ${hechos} de ${items.length} hecho(s)</b>
      <div class="mut small">${marcados < items.length ? `Faltan ${items.length - marcados} por marcar.` : 'Todo marcado.'}</div>
      <div class="acts"><button class="sm" data-acc="agwa" data-q="cierre">Mandar cierre por WhatsApp</button></div></div>` : ''}
    ${atr.length ? `<h2>Se pasaron de fecha <span class="mut small">(${atr.length})</span></h2><div class="mut small" style="margin-bottom:8px">Márcalos: ¿se hicieron o hay que moverlos?</div>${atr.map(t => itemAgenda({ t, est: 'tarde' }, d)).join('')}` : ''}
  </div>`;
}

function itemAgenda({ t, est, b, k }, d) {
  const tag = { ok: hechoPend(t) ? '<span class="tag v">✅ Hecho · falta el pago</span>' : '<span class="tag v">✅ Hecho</span>', pend: k ? `<span class="tag b">En curso · día ${k} de ${nDias(t)}</span>` : '<span class="tag b">Por hacer</span>',
    tarde: `<span class="tag r">Atrasado · ${t.fecha_limite ? 'el plazo era' : 'era'} el ${fechaCO(fin(t))}</span>`, no: `<span class="tag r">❌ No se hizo · pasó al ${fechaCO(b?.fecha_nueva)}</span>` }[est];
  const hoyB = bit(t).filter(x => x.dia === d && x.tipo !== 'plan');
  const marcar = puede('agenda') && t.etapa === 'aprobado' && !hechoPend(t) && est !== 'no' && t.fecha <= hoy();
  const plazoOk = puede('agenda') && t.etapa === 'aprobado' && !hechoPend(t) && est !== 'no';
  const enCurso = t.fecha_limite && t.fecha <= d;
  const motivos = MOTIVOS.map(m => `<button type="button" class="chip" data-acc="elegir" data-campo="motivo" data-q="${m}" aria-pressed="false">${m}</button>`).join('');
  const manana = isoDe(new Date(Date.now() + 864e5));
  return `<div class="card ag ${est}">
    <div class="l1"><b>${t.hora ? `${horaTxt(t.hora)} · ` : ''}${esc(t.cliente)}</b>${tag}</div>
    <div class="mut small">${esc(t.ubicacion)}${t.tipo ? ` · ${esc(t.tipo)}` : ''}${t.trabajo ? ` · ${esc(t.trabajo)}` : ''}${t.fecha_limite && t.etapa === 'aprobado' ? ` · <b>Plazo: ${lapsoTxt(t)}</b>` : ''}</div>
    ${hoyB.length && est !== 'no' ? `<div class="small" style="margin-top:6px">${hoyB.map(bitTxt).join('<br>')}</div>` : ''}
    ${marcar || plazoOk ? `<div class="acts">${marcar ? `<button class="sm pri" data-acc="aghecho" data-id="${t.id}" data-q="${d}">✅ ${t.fecha_limite ? 'Terminado' : 'Se hizo'}</button><button class="sm dan" data-acc="agno" data-id="${t.id}">❌ No ${t.fecha_limite ? 'alcanzó' : 'se hizo'}</button>` : ''}${plazoOk ? `<button class="sm ghost" data-acc="agplazo" data-id="${t.id}">🗓 ${t.fecha_limite ? 'Cambiar plazo' : 'Poner plazo'}</button>` : ''}</div>` : ''}
    ${S.plazo === t.id ? `<form class="agplazo" data-id="${t.id}"><label>¿Cuándo empieza?<input type="date" name="fecha" value="${t.fecha}" required></label>${chipsDias(Math.min(7, nDias(t)))}
      <label>Nota (opcional)<input name="nota" autocomplete="off" placeholder="Ej: Daniel dice que máximo el viernes"></label><button class="sm">Guardar plazo</button></form>` : ''}
    ${hechoPend(t) && puede('registrar') ? `<div class="acts"><button class="sm pri" data-acc="instalar" data-id="${t.id}">Registrar el pago (50%)</button></div>` : ''}
    ${S.cierre === t.id ? `<form class="agno" data-id="${t.id}" data-dia="${d}">
      <input type="hidden" name="motivo" value=""><div class="quien"><span class="mut small">¿Por qué no se hizo?</span>${motivos}</div>
      <label>${enCurso ? 'Nuevo plazo máximo' : '¿Para cuándo queda?'}<input type="date" name="fecha_nueva" value="${enCurso && fin(t) >= manana ? masDias(fin(t), 1) : manana}" required></label>
      <label>Nota (opcional)<input name="nota" autocomplete="off" placeholder="Ej: el cliente no estaba"></label>
      <button class="sm">Guardar</button></form>` : ''}
  </div>`;
}

function textoAgenda(cual) {
  const d = S.agDia || hoy(), items = delDia(d);
  const linea = (t, k) => `${t.hora ? `${horaTxt(t.hora)} · ` : ''}${t.cliente} – ${t.ubicacion}${t.tipo ? ` – ${t.tipo}` : ''}${k ? ` (día ${k} de ${nDias(t)}, plazo ${fechaCO(fin(t))})` : ''}`;
  if (cual === 'plan') {
    const p = items.filter(x => x.t.etapa === 'aprobado' && x.est !== 'no');
    const evs = eventosDia(d).map(e => `• ${e.hora ? `${horaTxt(e.hora)} · ` : ''}${e.titulo}${e.asistentes ? ` (${e.asistentes})` : ''}`);
    return `☀️ Plan de ${diaLargo(d)}\n${p.map((x, i) => `${i + 1}. ${linea(x.t, x.k)}`).join('\n')}${evs.length ? `\nEventos:\n${evs.join('\n')}` : ''}\n¡Estamos firmes! 💪`;
  }
  const ic = x => x.est === 'ok' ? '✅' : x.est === 'no' ? '❌' : '⏳';
  const hechos = items.filter(x => x.est === 'ok').length;
  return `🌙 Cierre de ${diaLargo(d)}\n${items.map(x => `${ic(x)} ${linea(x.t, x.k)}${x.est === 'no' ? ` (${x.b.motivo}, pasa al ${fechaCO(x.b.fecha_nueva)})` : ''}`).join('\n')}\nCumplimos ${hechos} de ${items.length}.`;
}

/* ---------- POR COBRAR (crédito y saldos pendientes de clientes) ---------- */
function porCobrar() {
  const trs = (S.datos?.trabajos || []).filter(t => ['instalado', 'facturado'].includes(t.etapa) && Number(t.saldo_cliente) > 0)
    .map(t => ({ k: `t${t.id}`, id: t.id, kind: 't', cliente: t.cliente, que: [t.tipo, t.trabajo].filter(Boolean).join(' – ') || 'Instalación', monto: Number(t.saldo_cliente), desde: t.fecha, dias: t.credito_dias }));
  const mvs = (S.datos?.movimientos || []).filter(m => m.tipo === 'venta' && m.venta && !m.cobrado_en)
    .map(m => ({ k: `m${m.id}`, id: m.id, kind: 'm', cliente: m.cliente || '—', que: `${m.cantidad ? `${m.cantidad} ` : ''}${m.concepto}`, monto: Number(m.venta), desde: m.fecha_venta, dias: m.credito_dias }));
  return [...trs, ...mvs].map(x => ({ ...x, vence: x.dias ? sumarDias(x.desde, x.dias) : null }))
    .sort((a, b) => (a.vence || '9999') < (b.vence || '9999') ? -1 : 1);
}
function venceTxt(x) {
  if (!x.vence) return '<span class="tag m">Sin plazo</span>';
  const n = Math.round((new Date(x.vence) - new Date(hoy())) / 864e5);
  return n < 0 ? `<span class="tag" style="color:var(--bad)">Vencido hace ${-n} día(s) · ${fechaCO(x.vence)}</span>`
    : `<span class="tag ${n <= 5 ? 'w' : 'b'}">Vence ${fechaCO(x.vence)}${n === 0 ? ' (hoy)' : ` · faltan ${n} día(s)`}</span>`;
}
function porCobrarHtml() {
  const xs = porCobrar();
  if (!xs.length) return '';
  return `<h2>Por cobrar <span class="mut small">(${xs.length} · ${pesos(xs.reduce((s, x) => s + x.monto, 0))})</span></h2>
    ${xs.map(x => `<div class="card cobrar"><div class="l1 row" style="justify-content:space-between"><b>${esc(x.cliente)}</b><b class="num">${pesos(x.monto)}</b></div>
      <div class="mut small">${esc(x.que)} · desde ${fechaCO(x.desde)}${x.dias ? ` · crédito a ${x.dias} días` : ''}</div>
      <div class="l3">${venceTxt(x)}</div>
      ${!puede('registrar') ? '' : S.cobrando === x.k ? `<form class="fcobro" data-kind="${x.kind}" data-id="${x.id}" style="margin-top:10px">
        ${x.kind === 't' ? `<label>¿Cuánto pagó?<input name="monto" inputmode="numeric" data-dinero value="${fmtInput(x.monto)}" required></label>` : ''}
        <label>Fecha en que entró la plata<input type="date" name="fecha" value="${hoy()}" required></label>
        ${chipsQuien('Pintuley')}${x.kind === 't' ? formaHtml() : ''}
        <div class="row"><button type="button" class="ghost sm" data-acc="nocobrar">Cancelar</button><button class="pri sm">Guardar pago</button></div></form>`
      : `<div class="acts"><button class="sm pri" data-acc="cobrar" data-q="${x.k}">Registrar pago</button></div>`}</div>`).join('')}`;
}

function accionesEtapa(t) {
  const id = t.id, deuda = t.daniel_debe ? `Daniel le paga a Pintuley ${pesos(t.daniel_debe)}` : t.pintuley_debe ? `Pintuley le paga a Daniel ${pesos(t.pintuley_debe)}` : 'No hay plata que pasar';
  if (t.etapa === 'aprobado') return `
    ${puede('registrar') ? `<button class="sm pri" data-acc="instalar" data-id="${id}">⚡ Ya se instaló (50%)</button>` : ''}
    ${puede('registrar') && hechoPend(t) ? `<form class="paso fcred" data-paso="credito" data-id="${id}"><div><b>Dejar a crédito</b> <span class="mut small">(el cliente queda debiendo ${pesos(Math.max(0, t.valor_total - abonado(t)))})</span></div>
      <div class="quien"><span class="mut small">¿A cuántos días?</span>${[15, 30, 45, 60].map(n => `<button type="button" class="chip" data-acc="dias" data-q="${n}">${n} días</button>`).join('')}</div>
      <label>Días de crédito<input name="credito_dias" inputmode="numeric" placeholder="Ej: 30" required></label>
      <button class="sm pri">Dejar a crédito</button></form>` : ''}
    ${puede('registrar') ? `<form class="paso" id="fpaso" data-paso="abono" data-id="${id}"><label>+ Abono (lo que falta: ${pesos(Math.max(0, t.valor_total - abonado(t)))})<input name="monto" inputmode="numeric" data-dinero placeholder="$" required></label>
      ${chipsQuien()}${formaHtml()}<label>Fecha del abono<input type="date" name="fecha" value="${hoy()}" required></label>
      <button class="sm">Guardar abono</button></form>` : ''}
    ${puede('agenda') ? `<form class="paso" id="fpaso2" data-paso="reprogramar" data-id="${id}"><label>Cambiar la fecha en que toca ir<input type="date" name="fecha" value="${t.fecha}" required></label>
      <input type="hidden" name="motivo" value=""><div class="quien"><span class="mut small">¿Por qué?</span>${MOTIVOS.map(m => `<button type="button" class="chip" data-acc="elegir" data-campo="motivo" data-q="${m}" aria-pressed="false">${m}</button>`).join('')}</div>
      <label>Nota (opcional)<input name="nota" autocomplete="off" placeholder="Ej: el cliente no estaba"></label>
      <button class="sm ghost">Cambiar fecha</button></form>` : ''}`;
  if (t.etapa === 'instalado') return puede('facturar') ? `<form class="paso" id="fpaso" data-paso="facturar" data-id="${id}">
      <label>Número de factura de Pintuley (valor ${pesos(t.valor_total)})<input name="factura_num" required autocomplete="off" placeholder="Ej: FE-1234"></label>
      <label>N° de compra a Daniel en el sistema (si ya lo tienes)<input name="num_compra_daniel" autocomplete="off" placeholder="Ej: FC-567"></label>
      <button class="sm pri">🔋 Facturar (75%)</button></form>` : '';
  if (t.etapa === 'facturado') return `
    ${puede('registrar') ? `<form class="paso" id="fpaso" data-paso="cargar" data-id="${id}"><div class="mut small">${deuda}</div>
      <label>Fecha en que se cuadró con Daniel<input type="date" name="fecha" value="${hoy()}" required></label>
      <button class="sm pri">🔋 Cuadrado con Daniel (100%)</button></form>` : ''}
    ${puede('facturar') ? `<button class="sm ghost" data-acc="quitarfactura" data-id="${id}">Quitar factura</button>` : ''}`;
  if (t.etapa === 'cargado') return puede('registrar') ? `<button class="sm ghost" data-acc="descargar" data-id="${id}">Deshacer cuadre</button>` : '';
  return '';
}

function deudaTxt(t) {
  if (t.deuda_tipo === 'por_definir') return Number(t.saldo_cliente) > 0 ? '<span class="tag m">Por cobrar: todavía no cuenta</span>' : '<span class="tag w">Deuda por definir</span>';
  const p = [];
  if (t.daniel_debe) p.push(`<span class="tag v">Daniel debe ${pesos(t.daniel_debe)}</span>`);
  if (t.pintuley_debe) p.push(`<span class="tag b">Pintuley debe ${pesos(t.pintuley_debe)}</span>`);
  if (p.length && t.etapa !== 'cargado') p.push(marcaCruce('trabajo', t.id, !!t.cruce_id));
  return p.join('') || '<span class="tag m">Sin deuda</span>';
}

function cardTrabajo(t) {
  const ab = S.abre === `t${t.id}`;
  const hist = S.datos.historial.filter(h => h.tabla === 'trabajos' && h.registro_id === t.id);
  return `<article class="card job" data-abrir="${t.id}">
    <div class="l1"><div class="cli">${esc(t.cliente)}</div><div class="tot num">${pesos(t.valor_total)}</div></div>
    <div class="l2">${t.etapa === 'aprobado' ? `<b class="${fin(t) < hoy() && !hechoPend(t) ? 'atras' : ''}">${t.fecha_limite ? `Plazo: ${lapsoTxt(t)}` : `Toca ir: ${fechaCO(t.fecha)}`}${t.hora ? ` · ${horaTxt(t.hora)}` : ''}</b>` : fechaCO(t.fecha)} · ${esc(t.ubicacion)}${t.tipo ? ` · ${esc(t.tipo)}` : ''}</div>
    <div class="l3">${bateria(t)}${hechoPend(t) ? '<span class="tag v">✅ Ya se hizo, falta registrar el pago</span>' : ''}${t.etapa === 'aprobado' ? abonadoTxt(t) : ''}${reprog(t).length ? `<span class="tag w">Reprogramado ${reprog(t).length} ${reprog(t).length === 1 ? 'vez' : 'veces'}</span>` : ''}
      ${t.etapa === 'aprobado' || t.etapa === 'cargado' ? '' : deudaTxt(t)}${t.etapa !== 'aprobado' && !t.num_compra_daniel ? '<span class="tag w">Falta N° compra a Daniel</span>' : ''}${t.saldo_cliente ? `<span class="tag w">Cliente debe ${pesos(t.saldo_cliente)}</span>${t.credito_dias ? `<span class="tag b">Crédito: vence ${fechaCO(sumarDias(t.fecha, t.credito_dias))}</span>` : ''}` : ''}</div>
    ${ab ? `<div class="det" data-stop>
      <table>
        <tr><td>Trabajo</td><td>${esc([t.tipo, t.trabajo].filter(Boolean).join(' – ') || '—')}</td></tr>
        <tr><td>${t.etapa === 'aprobado' ? 'Valor cotizado' : 'Valor total'}</td><td class="num">${pesos(t.valor_total)}</td></tr>
        <tr><td>Utilidad Pintuley (${t.utilidad_manual ? 'manual' : t.pct_utilidad + '%'})</td><td class="num">${pesos(t.utilidad)}</td></tr>
        <tr><td>Parte de Daniel</td><td class="num">${pesos(t.parte_daniel)}</td></tr>
        <tr><td>${t.etapa === 'aprobado' ? 'Abonos' : 'Pagos'}</td><td>${(t.pagos || []).map((p, i) => `${esc(pagoTxt(p))}${p.fecha ? ` <span class="mut">· ${fechaCO(p.fecha)}</span>` : ''}${t.etapa === 'aprobado' && puede('registrar') ? ` <button class="sm ghost x" data-acc="quitarabono" data-id="${t.id}" data-i="${i}" aria-label="Quitar abono">✕</button>` : ''}`).join('<br>') || '—'}</td></tr>
        ${reprog(t).length ? `<tr><td>Cambios de fecha</td><td>${reprog(t).map(r => `${fechaCO(r.fecha_antes)} → ${fechaCO(r.fecha_nueva)} · <b>${esc(r.motivo)}</b>${r.nota ? ` (${esc(r.nota)})` : ''} · ${esc(r.usuario)}`).join('<br>')}</td></tr>` : ''}
        ${bit(t).length ? `<tr><td>Día a día</td><td>${bit(t).map(bitTxt).join('<br>')}</td></tr>` : ''}
        ${t.etapa === 'aprobado' ? `<tr><td>Falta por pagar</td><td class="num">${pesos(Math.max(0, t.valor_total - abonado(t)))}</td></tr>` : `<tr><td>Saldo del cliente</td><td class="num">${pesos(t.saldo_cliente)}</td></tr>`}
        ${t.deuda_nota ? `<tr><td>Nota de deuda</td><td>${esc(t.deuda_nota)}</td></tr>` : ''}
        ${t.notas ? `<tr><td>Notas</td><td>${esc(t.notas)}</td></tr>` : ''}
        ${t.fecha_programada && t.etapa !== 'aprobado' ? `<tr><td>${t.fecha_limite ? 'Plazo' : 'Fecha programada'}</td><td>${t.fecha_limite ? `del ${fechaCO(t.fecha_programada)} al ${fechaCO(t.fecha_limite)}` : fechaCO(t.fecha_programada)}</td></tr>` : ''}
        ${t.factura_num ? `<tr><td>Factura Pintuley</td><td>${esc(t.factura_num)} · ${fechaCO(t.facturado_en)} · ${esc(t.facturado_por)}</td></tr>` : ''}
        ${t.etapa !== 'aprobado' ? `<tr><td>N° compra a Daniel</td><td>${t.num_compra_daniel ? `${esc(t.num_compra_daniel)} · ${esc(t.compra_daniel_por)}` : '<span class="tag w">Falta</span>'}</td></tr>` : ''}
        ${t.cargado_en ? `<tr><td>Cuadrado con Daniel</td><td>${fechaCO(t.cargado_en)} · ${esc(t.cargado_por)}</td></tr>` : ''}
        <tr><td>Registró</td><td>${esc(t.creado_por)}${t.actualizado_por ? ` · último cambio: ${esc(t.actualizado_por)}` : ''}</td></tr>
      </table>
      <div class="pasos">${accionesEtapa(t)}${t.etapa !== 'aprobado' && t.etapa !== 'instalado' && !t.num_compra_daniel && puede('facturar') ? formSis('t', t.id, { campo: 'compra_daniel', txt: 'N° de compra a Daniel (sistema Pintuley)' }) : ''}${puede('agenda') ? `<form class="agnota" data-id="${t.id}"><label>Nota del día a día<input name="nota" autocomplete="off" placeholder="Ej: el cliente pidió cambiar la toma" required></label><button class="sm ghost">Guardar nota</button></form>` : ''}</div>
      <pre>${esc(resumen(t))}</pre>
      <div class="acts">
        ${t.etapa === 'aprobado' && puede('registrar') ? `<button class="sm ${/reuni|cita|llamada|visita/i.test(t.cliente) ? 'pri' : 'ghost'}" data-acc="aevento" data-id="${t.id}">Pasar a evento</button>` : ''}
        <button class="sm" data-acc="copiar" data-id="${t.id}">Copiar resumen</button>
        <button class="sm" data-acc="wa" data-id="${t.id}">WhatsApp</button>
        ${puede('registrar') ? `<button class="sm ghost" data-acc="editar" data-id="${t.id}">Corregir</button><button class="sm dan" data-acc="borrar" data-id="${t.id}">Borrar</button>` : ''}
      </div>
      ${hist.length ? `<h3 style="margin-top:14px;font-size:15px">Cambios</h3>${listaHist(hist)}` : ''}
    </div>` : ''}
  </article>`;
}

/* ---------- SISTEMA PINTULEY (números del sistema y lo que falta por meter) ---------- */
function bateriaSis(m) {
  const { pct } = sistemaMov(m);
  const nom = pct === 100 ? 'Todo en sistema' : 'Sistema Pintuley';
  return `<span class="bat p${pct}" title="Sistema Pintuley ${pct}%"><span class="cel"><span style="width:${pct}%"></span></span>${pct}% ${nom}</span>`;
}
// Formulario corto para escribir el número que dio el sistema.
function formSis(kind, id, f) {
  return `<form class="fsis" data-kind="${kind}" data-id="${id}" data-campo="${f.campo}"><label>${esc(f.txt)}<input name="numero" required autocomplete="off" placeholder="El número que dio el sistema"></label><button class="sm pri">Guardar</button></form>`;
}
function faltaSistema() {
  const xs = [];
  for (const t of S.datos?.trabajos || []) {
    const { faltan } = sistemaTrabajo(t);
    if (faltan.length) xs.push({ kind: 't', id: t.id, k: `t${t.id}`, titulo: t.cliente, sub: `Instalación · ${fechaCO(t.fecha)} · ${pesos(t.valor_total)}`, faltan, t });
  }
  for (const m of S.datos?.movimientos || []) {
    const { faltan } = sistemaMov(m);
    if (faltan.length) xs.push({ kind: 'm', id: m.id, k: `m${m.id}`, titulo: `${m.cantidad ? `${m.cantidad} ` : ''}${m.concepto}`, sub: `${m.tipo === 'gasto' ? 'Gasto' : 'Compra y venta'} · ${fechaCO(m.fecha)} · ${pesos(m.tipo === 'gasto' ? m.costo : m.venta || m.costo)}`, faltan });
  }
  return xs;
}
function faltaSistemaHtml() {
  const xs = faltaSistema();
  if (!xs.length) return '';
  return `<h2>Falta meter al sistema <span class="mut small">(${xs.length})</span></h2>
    <p class="mut small">Toca una para escribir el número que dio el sistema.</p>
    ${xs.map(x => { const ab = S.abre === `s${x.k}`; return `<article class="card sis job" data-abrirsis="${x.k}"><div class="l1"><b>${esc(x.titulo)}</b></div>
      <div class="mut small">${esc(x.sub)}</div>
      <div class="l3">${x.faltan.map(f => `<span class="tag w">Falta ${esc(f.txt)}</span>`).join('')}</div>
      ${ab && puede('facturar') ? `<div class="det" data-stop>${x.faltan.map(f => f.campo === 'factura'
        ? (x.t.etapa === 'instalado' ? `<form class="paso" data-paso="facturar" data-id="${x.id}"><label>N° de factura<input name="factura_num" required autocomplete="off" placeholder="Ej: FE-1234"></label><button class="sm pri">Guardar (pasa a 75% facturado)</button></form>` : '')
        : formSis(x.kind, x.id, f)).join('')}</div>` : ''}</article>`; }).join('')}`;
}

/* ---------- COMPRAS, VENTAS Y GASTOS ---------- */
const DE_TXT = { Pintuley: 'Pintuley', Daniel: 'Daniel', Mitad: 'mitad y mitad' };
function deudaMovTxt(m) {
  if (m.daniel_debe) return `<span class="tag v">Daniel debe ${pesos(m.daniel_debe)}</span>${marcaCruce('movimiento', m.id, !!m.cruce_id)}`;
  if (m.pintuley_debe) return `<span class="tag b">Pintuley debe ${pesos(m.pintuley_debe)}</span>${marcaCruce('movimiento', m.id, !!m.cruce_id)}`;
  return '<span class="tag m">Sin deuda</span>';
}
function cardMov(m) {
  const ab = S.abre === `m${m.id}`, gasto = m.tipo === 'gasto';
  const hist = S.datos.historial.filter(h => h.tabla === 'movimientos' && h.registro_id === m.id);
  const tr = m.trabajo_id && S.datos.trabajos.find(t => t.id === m.trabajo_id);
  const gr = gasto ? null : grupoCompra(m, S.datos.movimientos || []);
  return `<article class="card job" data-abrirmov="${m.id}">
    <div class="l1"><div class="cli">${gasto ? '🧾' : '📦'} ${m.cantidad ? `${m.cantidad} ` : ''}${esc(m.concepto)}</div><div class="tot num">${pesos(gasto ? m.costo : m.venta || m.costo)}</div></div>
    <div class="l2">${fechaCO(m.fecha)} · ${gasto ? `Gasto · lo pagó ${esc(m.puso)}` : `Compra ${pesos(m.costo)}${m.proveedor ? ` a ${esc(m.proveedor)}` : ''}${m.venta ? ` · vendido a ${esc(m.cliente || '—')}` : ''}`}</div>
    <div class="l3">${bateriaSis(m)}${gasto ? '' : m.venta ? `<span class="tag ${m.utilidad >= 0 ? 'v' : 'w'}">Utilidad ${pesos(m.utilidad)}</span>` : `<span class="tag w">${m.compra_grupo ? 'En inventario' : 'Sin vender'}</span>`}${deudaMovTxt(m)}${Number(m.comision_deuda) > 0 ? `<span class="tag ${m.comision_pagada_en ? 'm' : 'w'}">Comisión ${esc(m.comision_para || 'Estefanía')} ${pesos(m.comision_deuda)}${m.comision_pagada_en ? ' pagada' : ' pendiente'}</span>` : ''}</div>
    ${ab ? `<div class="det" data-stop>
      <table>
        ${gasto ? `
        <tr><td>Valor</td><td class="num">${pesos(m.costo)}</td></tr>
        <tr><td>Lo pagó</td><td>${esc(m.puso)}</td></tr>
        <tr><td>El gasto es de</td><td>${esc(DE_TXT[m.de] || 'Pintuley')}</td></tr>
        ${tr ? `<tr><td>Instalación</td><td>${esc(tr.cliente)} · ${fechaCO(tr.fecha)}</td></tr>` : ''}` : `
        <tr><td>Compra</td><td>${pesos(m.costo)}${m.proveedor ? ` · a ${esc(m.proveedor)}` : ''}</td></tr>
        <tr><td>Puso la plata</td><td>${esc(m.puso)}</td></tr>
        ${gr ? `<tr><td>De la misma compra</td><td>${gr.total} en total · vendidas ${gr.vendidas} · quedan ${gr.quedan}${gr.quedan ? ` (${pesos(gr.costoQuedan)} al costo)` : ''}</td></tr>` : ''}
        ${Number(m.comision_incluida) > 0 ? `<tr><td>Comisión</td><td>${esc(comisionTxt(m))}</td></tr>` : ''}
        <tr><td>Venta</td><td>${m.venta ? `${pesos(m.venta)} · ${fechaCO(m.fecha_venta)}${m.cliente ? ` · ${esc(m.cliente)}` : ''}` : 'Todavía sin vender'}</td></tr>
        ${m.venta ? `<tr><td>Recibió la plata</td><td>${esc(m.cobro)}${m.forma_pago ? ` · ${esc(m.forma_pago)}` : ''}</td></tr>
        <tr><td>Utilidad</td><td class="num">${pesos(m.utilidad)}</td></tr>
        <tr><td>Para Pintuley</td><td class="num">${pesos(m.utilidad - m.util_daniel)}</td></tr>
        <tr><td>Para Daniel</td><td class="num">${pesos(m.util_daniel)}</td></tr>` : ''}`}
        <tr><td>${gasto ? 'N° de gasto' : 'N° de compra'} (sistema)</td><td>${m.num_compra ? `${esc(m.num_compra)} · ${esc(m.compra_sis_por)}` : '<span class="tag w">Falta</span>'}</td></tr>
        ${!gasto && m.venta ? `<tr><td>N° de venta (sistema)</td><td>${m.num_venta ? `${esc(m.num_venta)} · ${esc(m.venta_sis_por)}` : '<span class="tag w">Falta</span>'}</td></tr>` : ''}
        ${m.notas ? `<tr><td>Notas</td><td>${esc(m.notas)}</td></tr>` : ''}
        <tr><td>Registró</td><td>${esc(m.creado_por)}${m.actualizado_por ? ` · último cambio: ${esc(m.actualizado_por)}` : ''}</td></tr>
      </table>
      ${puede('facturar') ? sistemaMov(m).faltan.map(f => formSis('m', m.id, f)).join('') : ''}
      ${!gasto && Number(m.comision_deuda) > 0 && puede('registrar') ? (m.comision_pagada_en
        ? `<div class="acts"><button class="sm ghost" data-acc="comdeshacer" data-id="${m.id}">Deshacer pago de comisión</button></div>`
        : `<div class="acts"><button class="sm pri" data-acc="compagar" data-por="Daniel" data-id="${m.id}">Daniel pagó la comisión</button><button class="sm" data-acc="compagar" data-por="Pintuley" data-id="${m.id}">Pintuley la pagó por Daniel</button></div>`) : ''}
      <pre>${esc(resumenMov(m))}</pre>
      <div class="acts">
        <button class="sm" data-acc="copiarmov" data-id="${m.id}">Copiar resumen</button>
        <button class="sm" data-acc="wamov" data-id="${m.id}">WhatsApp</button>
        ${puede('registrar') ? `${!gasto && !m.venta ? `<button class="sm pri" data-acc="vendermov" data-id="${m.id}">Registrar la venta</button>` : ''}
        <button class="sm ghost" data-acc="editarmov" data-id="${m.id}">Corregir</button><button class="sm dan" data-acc="borrarmov" data-id="${m.id}">Borrar</button>` : ''}
      </div>
      ${hist.length ? `<h3 style="margin-top:14px;font-size:15px">Cambios</h3>${listaHist(hist)}` : ''}
    </div>` : ''}
  </article>`;
}

// Botones de arriba en Registrar: Instalación / Compra y venta / Gasto.
function selectorRegistro() {
  if (S.editando || S.editMov || S.editEv) return '';
  const b = (v, t) => `<button type="button" class="chip" data-acc="regtipo" data-q="${v}" aria-pressed="${S.regTipo === v}">${t}</button>`;
  return `<div class="tipos regtipo">${b('instalacion', 'Proyecto')}${b('venta', 'Compra y venta')}${b('gasto', 'Gasto')}${b('evento', 'Evento')}</div>`;
}
const chipsCampo = (campo, opciones, sel, label) => `<input type="hidden" name="${campo}" value="${esc(sel)}"><div class="quien"><span class="mut small">${label}</span>${opciones.map(([q, t]) =>
  `<button type="button" class="chip" data-acc="elegir" data-campo="${campo}" data-q="${q}" aria-pressed="${q === sel}">${t || q}</button>`).join('')}</div>`;
const QUIEN3 = [['Pintuley'], ['David'], ['Daniel']];

function usadosMov(campo, tipo) {
  const vistos = new Set(), out = tipo === 'venta' && campo === 'proveedor' ? ['Daniel'] : [];
  vistos.add('daniel');
  for (const m of S.datos?.movimientos || []) {
    if (m.tipo !== tipo) continue;
    const v = String(m[campo] || '').trim(), k = v.toLowerCase();
    if (v && !vistos.has(k)) { vistos.add(k); out.push(v); }
  }
  return `<datalist id="lm-${campo}">${out.map(v => `<option value="${esc(v)}">`).join('')}</datalist>`;
}

function vFormMov() {
  const tipo = S.editMov?.tipo || S.regTipo, gasto = tipo === 'gasto';
  const m = S.editMov || { fecha: hoy(), puso: 'Pintuley', de: 'Pintuley' };
  const vendido = S.editMov ? (S.vender || !!m.venta) : false;
  const titulo = S.vender ? `Registrar la venta: ${esc(m.concepto)}` : S.editMov ? `Corregir: ${esc(m.concepto)}` : gasto ? 'Registrar gasto' : 'Registrar compra para revender';
  const trs = (S.datos?.trabajos || []).slice(0, 60);
  return `<div class="wrap"><h2>${titulo}</h2>${selectorRegistro()}
  <form id="fmov" data-tipo="${tipo}">
    <label>${gasto ? 'Fecha del gasto' : 'Fecha de la compra'}<input type="date" name="fecha" value="${m.fecha}" required></label>
    ${gasto ? `
    <label>¿En qué fue el gasto?<input name="concepto" value="${esc(m.concepto)}" list="lm-concepto" required autocomplete="off" placeholder="Ej: gasolina, cable, herramienta"></label>
    <label>Valor<input name="costo" inputmode="numeric" data-dinero value="${fmtInput(m.costo)}" placeholder="$" required></label>
    ${chipsCampo('puso', QUIEN3, m.puso, '¿Quién lo pagó?')}
    ${chipsCampo('de', [['Pintuley'], ['Daniel'], ['Mitad', 'Mitad y mitad']], m.de || 'Pintuley', '¿De quién es el gasto?')}
    <label>¿Es de una instalación? (opcional)<select name="trabajo_id"><option value="">No</option>${trs.map(t => `<option value="${t.id}" ${t.id === m.trabajo_id ? 'selected' : ''}>${esc(t.cliente)} · ${fechaCO(t.fecha)}</option>`).join('')}</select></label>
    ` : `
    <div class="grid2"><label>¿Qué se compró?<input name="concepto" value="${esc(m.concepto)}" list="lm-concepto" required autocomplete="off" placeholder="Ej: convertidores"></label>
    <label>Cantidad<input name="cantidad" inputmode="numeric" value="${esc(m.cantidad || '')}" placeholder="Ej: 4"></label></div>
    <label>¿A quién se le compró?<input name="proveedor" value="${esc(m.proveedor)}" list="lm-proveedor" autocomplete="off" placeholder="Ej: Daniel"></label>
    <label>¿Cuánto costó todo?<input name="costo" inputmode="numeric" data-dinero value="${fmtInput(m.costo)}" placeholder="$" required></label>
    ${chipsCampo('puso', QUIEN3, m.puso, '¿Quién puso la plata?')}
    <div class="mut small" id="ayudapuso" style="margin:-4px 0 12px"></div>
    ${chipsCampo('comision_si', [['no', 'No'], ['si', 'Sí']], Number(m.comision_incluida) > 0 ? 'si' : 'no', '¿El costo incluye comisión para alguien?')}
    <div id="seccioncom" ${Number(m.comision_incluida) > 0 ? '' : 'hidden'}>
      <div class="grid2"><label>¿Para quién?<input name="comision_para" value="${esc(m.comision_para || 'Estefanía')}" autocomplete="off"></label>
      <label>¿Cuánta comisión trae?<input name="comision_incluida" inputmode="numeric" data-dinero value="${fmtInput(m.comision_incluida)}" placeholder="$"></label></div>
      <div class="mut small" style="margin:-4px 0 12px">Solo se le debe cuando se venda y marques que la venta la hizo ella.</div>
    </div>
    <input type="hidden" name="vendido" value="${vendido ? 'si' : 'no'}">
    <div class="quien"><span class="mut small">¿Ya se vendió?</span>
      <button type="button" class="chip" data-acc="vendido" data-q="no" aria-pressed="${!vendido}">Todavía no</button>
      <button type="button" class="chip" data-acc="vendido" data-q="si" aria-pressed="${vendido}">Sí</button></div>
    <div id="seccionventa" ${vendido ? '' : 'hidden'}>
      ${S.editMov?.venta ? '' : `<label>¿Cuántas unidades se vendieron? (vacío = todas)<input name="cant_vendida" inputmode="numeric" placeholder="Ej: 3"></label>
      <div class="mut small" id="ayudaparcial" style="margin:-4px 0 12px"></div>`}
      <label>¿A quién se le vendió?<input name="cliente" value="${esc(m.cliente)}" list="l-cliente" autocomplete="off"></label>
      <div class="grid2"><label>Valor de la venta<input name="venta" inputmode="numeric" data-dinero value="${fmtInput(m.venta)}" placeholder="$"></label>
      <label>Fecha de la venta<input type="date" name="fecha_venta" value="${m.fecha_venta || hoy()}"></label></div>
      <input type="hidden" name="formapago" value="${m.credito_dias ? 'credito' : (m.forma_pago || '')}">
      <div class="quien"><span class="mut small">¿Cómo paga el cliente?</span>
        <button type="button" class="chip" data-acc="formapago" data-q="Transferencia" aria-pressed="${!m.credito_dias && m.forma_pago === 'Transferencia'}">Transferencia</button>
        <button type="button" class="chip" data-acc="formapago" data-q="Efectivo" aria-pressed="${!m.credito_dias && m.forma_pago === 'Efectivo'}">Efectivo</button>
        <button type="button" class="chip" data-acc="formapago" data-q="credito" aria-pressed="${!!m.credito_dias}">Crédito</button></div>
      <label id="diascredito" ${m.credito_dias ? '' : 'hidden'}>¿A cuántos días?<input name="credito_dias" inputmode="numeric" value="${esc(m.credito_dias || '')}" placeholder="Ej: 30"></label>
      <div id="quiencobro" ${m.credito_dias && !m.cobrado_en ? 'hidden' : ''}>${chipsCampo('cobro', [['Daniel'], ['Pintuley'], ['David']], m.cobro || 'Pintuley', '¿A quién le entró la plata?')}</div>
      <div id="comvendio" ${Number(m.comision_incluida) > 0 ? '' : 'hidden'}>${chipsCampo('comision_vendio', [['no', 'No'], ['si', 'Sí']], Number(m.comision_deuda) > 0 ? 'si' : 'no', '¿Esta venta la hizo quien cobra comisión?')}</div>
      <label>¿Cuánto de la ganancia le toca a Daniel?<input name="util_daniel" inputmode="numeric" data-dinero value="${fmtInput(m.util_daniel)}" placeholder="$0 (vacío = nada)"></label>
    </div>`}
    <div id="calcmov"></div>
    <label>Notas (opcional)<textarea name="notas">${esc(m.notas)}</textarea></label>
    ${S.editMov && !S.vender ? `<label>Motivo de la corrección<input name="motivo" placeholder="Ej: el valor era otro"></label>` : ''}
    <div class="err" id="merr"></div>
    <div class="row"><button type="button" class="ghost" data-acc="cancelar">Cancelar</button><button class="pri">${S.vender ? 'Guardar venta' : S.editMov ? 'Guardar corrección' : gasto ? 'Guardar gasto' : 'Guardar compra'}</button></div>
  </form>${usadosMov('concepto', tipo)}${usadosMov('proveedor', tipo)}${lista('l-cliente', 'cliente')}</div>`;
}

function leerMov() {
  const f = $('#fmov'), v = n => f.elements[n]?.value ?? '';
  const vendido = v('vendido') === 'si';
  return {
    tipo: f.dataset.tipo, fecha: v('fecha'), concepto: v('concepto'), cantidad: digitos(v('cantidad')) || null, cant_vendida: vendido ? digitos(v('cant_vendida')) || null : null, proveedor: v('proveedor'),
    costo: digitos(v('costo')), puso: v('puso'), de: v('de'), trabajo_id: Number(v('trabajo_id')) || null,
    cliente: vendido ? v('cliente') : '', venta: vendido ? digitos(v('venta')) : null, fecha_venta: vendido ? v('fecha_venta') : null,
    credito_dias: vendido && v('formapago') === 'credito' ? digitos(v('credito_dias')) || null : null,
    // A crédito, la plata se registra después con "Registrar pago" (salvo que ya se haya cobrado).
    forma_pago: vendido && v('formapago') && v('formapago') !== 'credito' ? v('formapago') : null,
    cobro: !vendido ? null : v('formapago') === 'credito' && !S.editMov?.cobrado_en ? null : v('cobro'),
    cobrado_en: S.editMov?.cobrado_en || null, util_daniel: vendido ? digitos(v('util_daniel')) : 0,
    comision_incluida: v('comision_si') === 'si' ? digitos(v('comision_incluida')) || 0 : 0, comision_para: v('comision_para').trim(), comision_vendio: vendido && v('comision_si') === 'si' && v('comision_vendio') === 'si', notas: v('notas'), motivo: v('motivo'),
  };
}

function actualizarCalcMov() {
  const f = $('#fmov'); if (!f) return;
  const d = leerMov(), gasto = d.tipo === 'gasto';
  const conCom = f.elements.comision_si?.value === 'si';
  if ($('#seccioncom')) $('#seccioncom').hidden = !conCom;
  if ($('#comvendio')) $('#comvendio').hidden = !conCom;
  // Venta parcial: la utilidad se calcula solo con el costo de las unidades vendidas.
  const parte = d.venta && !gasto && !S.editMov?.venta ? partirCompra(d.costo, d.cantidad, d.cant_vendida) : null;
  const c = calcularMov(parte ? { ...d, costo: parte.costoVendido } : d);
  const ap = $('#ayudaparcial');
  if (ap) ap.textContent = parte ? `Costo por unidad: ${pesos(parte.costoUnidad)}. Vendes ${parte.vendidas} (costo ${pesos(parte.costoVendido)}) y quedan ${parte.resto} en inventario (${pesos(parte.costoResto)} al costo).` : '';
  const ayuda = $('#ayudapuso');
  if (ayuda) ayuda.textContent = d.proveedor.trim().toLowerCase() === 'daniel'
    ? (d.puso === 'Daniel' ? 'Se le compró a Daniel y todavía no se le ha pagado: queda la deuda con él.' : 'Se le compró a Daniel y ya se le pagó.')
    : '';
  if (!c.costo) { $('#calcmov').innerHTML = ''; return; }
  const deuda = c.daniel_debe ? `Daniel debe ${pesos(c.daniel_debe)}` : c.pintuley_debe ? `Pintuley debe ${pesos(c.pintuley_debe)}` : 'Ninguna';
  const errores = c.errores.filter(e => !(d.venta === 0 && e.includes('entró')));
  $('#calcmov').innerHTML = `<div class="calc">
    ${gasto ? `<div><span>Le toca a Daniel</span><b class="num">${pesos(c.parte_gasto_daniel)}</b></div>`
      : c.vendido ? `<div><span>Utilidad (venta − compra)</span><b class="num">${pesos(c.utilidad)}</b></div>
      <div><span>Para Pintuley</span><b class="num">${pesos(c.util_pintuley)}</b></div>
      <div><span>Para Daniel</span><b class="num">${pesos(c.util_daniel)}</b></div>` : '<div><span>Utilidad</span><b>Cuando se venda</b></div>'}
    <div><span>Deuda</span><b>${deuda}</b></div>
    ${d.comision_vendio && d.comision_incluida ? `<div><span>Daniel le debe a ${esc(d.comision_para || 'Estefanía')}</span><b class="num">${pesos(parte ? partirCompra(d.comision_incluida, d.cantidad, d.cant_vendida).costoVendido : d.comision_incluida)}</b></div>` : ''}
    ${errores.length ? `<div style="color:var(--bad);font-size:13px;display:block">${esc(errores.join(' '))}</div>` : ''}</div>`;
}

function listaHist(hs) {
  const f = s => new Date(s).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' });
  const nombre = h => {
    if (h.tabla === 'movimientos') {
      const m = (S.datos.movimientos || []).find(x => x.id === h.registro_id);
      return m ? ` · ${esc(m.concepto)}` : '';
    }
    if (h.tabla === 'eventos') { const e = (S.datos.eventos || []).find(x => x.id === h.registro_id); return e ? ` · ${esc(e.titulo)}` : ''; }
    if (h.tabla !== 'trabajos') return '';
    const t = S.datos.trabajos.find(x => x.id === h.registro_id);
    return t ? ` · ${esc(t.cliente)}` : ` · trabajo #${h.registro_id}`;
  };
  return `<ul class="log">${hs.map(h => `<li><div class="t">${f(h.fecha)}</div><b>${esc(h.usuario)}</b> ${esc(h.accion)}${nombre(h)}
    ${h.motivo ? `<div class="mut">Motivo: ${esc(h.motivo)}</div>` : ''}
    ${(h.cambios || []).length ? `<ul>${h.cambios.map(c => `<li>${esc(c.campo)}: ${c.antes ? `${esc(c.antes)} → ` : ''}<b>${esc(c.despues)}</b></li>`).join('')}</ul>` : ''}</li>`).join('')}</ul>`;
}

function vHistorial() {
  if (!S.datos) return '';
  return `<div class="wrap"><h2>Cambios recientes</h2>${S.datos.historial.length ? listaHist(S.datos.historial) : '<div class="empty">Sin cambios todavía.</div>'}</div>`;
}

const ESTADO_LINEA = { pendiente: ['w', 'Pendiente'], parte: ['w', 'Pendiente en parte'], cubierto: ['v', 'Cubierto'], compensado: ['m', 'Compensado'] };
function renglonCuenta(l) {
  const [cl, tx] = ESTADO_LINEA[l.estado];
  return `<div class="card small ${l.estado === 'compensado' || l.estado === 'cubierto' ? 'cmp' : ''}"><div class="l1 row" style="justify-content:space-between"><b>${esc(l.texto)}</b><b class="num">${pesos(l.monto)}</b></div>
    <div class="mut small">${fechaCO(l.fecha)}</div>
    <div class="l3"><span class="tag ${cl}">${tx}${l.estado === 'parte' ? `: falta ${pesos(l.resta)}` : ''}</span></div></div>`;
}
function vEstadoCuenta() {
  const e = estado(), ls = e.lineas;
  const col = (lado, titulo) => {
    const xs = ls.filter(l => l.lado === lado), tot = xs.reduce((s, l) => s + l.monto, 0);
    return `<div><h3>${titulo} <span class="num">${pesos(tot)}</span></h3>${xs.map(renglonCuenta).join('') || '<div class="empty small">Nada pendiente.</div>'}</div>`;
  };
  const xc = porCobrar().filter(x => x.kind === 't'), mc = porCobrar().filter(x => x.kind === 'm');
  const apr = S.datos.trabajos.filter(t => t.etapa === 'aprobado' && !t.cruce_id && (t.pagos || []).length);
  const quien = e.neto > 0 ? `Daniel le debe a Pintuley ${pesos(e.monto)}` : e.neto < 0 ? `Pintuley le debe a Daniel ${pesos(e.monto)}` : ls.length ? 'Las cuentas quedan iguales: nadie debe nada' : 'Están a paz y salvo';
  const cruces = S.datos.cruces || [];
  return `<h2>Estado de cuenta con Daniel</h2>
    <p class="mut small">Aquí cuenta solo la plata que ya entró. Se ve un solo sentido a la vez: lo del lado que pesa menos queda "compensado" y se va saldando contra lo más viejo del otro lado.</p>
    <section class="hero"><div class="lab">Neto pendiente</div><div class="big num ${e.neto < 0 ? 'neg' : ''}">${pesos(e.monto)}</div><div class="dir">${quien}</div>
      <div class="sub">Daniel debe ${pesos(e.daniel)} · Pintuley debe ${pesos(e.pintuley)}</div></section>
    <div class="grid2 estado">${col('Daniel', 'Daniel nos debe')}${col('Pintuley', 'Le debemos a Daniel')}</div>
    ${ls.length && puede('registrar') ? (S.cruzando ? `<form class="card" id="fcruce"><b>Cruzar cuentas</b>
      <p class="mut small" style="margin:6px 0">Quedan saldados los ${ls.length} renglones de arriba${e.monto ? ` y se registra UN pago entre cuentas: ${e.quien_paga === 'Daniel' ? 'Daniel → Pintuley' : 'Pintuley → Daniel'} ${pesos(e.monto)}` : ' (no hay diferencia, no se registra pago)'}. Se puede deshacer.</p>
      <label>Fecha del cruce<input type="date" name="fecha" value="${hoy()}" required></label>
      <label>Nota (opcional)<input name="nota" placeholder="Ej: transferencia Bancolombia"></label>
      <div class="err" id="cruerr"></div>
      <div class="row"><button type="button" class="ghost" data-acc="nocruzar">Cancelar</button><button class="pri">Confirmar cruce</button></div></form>`
      : `<button class="pri" style="width:100%;margin-bottom:10px" data-acc="cruzar">Cruzar cuentas${e.monto ? ` (${pesos(e.monto)})` : ''}</button>`) : ''}
    ${xc.length || mc.length || apr.length ? `<h3 style="margin-top:16px">Por cobrar <span class="mut small">(todavía no cuenta en el saldo)</span></h3>
      ${apr.map(t => `<div class="card small cmp"><div class="l1 row" style="justify-content:space-between"><b>${esc(t.cliente)}</b><b class="num">${pesos(t.valor_total)}</b></div>
        <div class="mut small">Por hacer · abonado ${pesos(abonado(t))}${(t.pagos || []).length ? ` (${esc([...new Set(t.pagos.map(p => p.a === 'Daniel' ? 'a Daniel' : 'a Pintuley'))].join(' y '))})` : ''} · la utilidad se calcula cuando el trabajo esté hecho y pagado</div></div>`).join('')}
      ${[...xc, ...mc].map(x => `<div class="card small cmp"><div class="l1 row" style="justify-content:space-between"><b>${esc(x.cliente)}</b><b class="num">${pesos(x.monto)}</b></div>
        <div class="mut small">${esc(x.que)} · el cliente aún debe${x.dias ? ` · crédito a ${x.dias} días` : ''}</div><div class="l3">${venceTxt(x)}</div></div>`).join('')}` : ''}
    ${cruces.length ? `<h3 style="margin-top:16px">Cruces hechos</h3>${cruces.map(c => `<div class="card small"><div class="l1 row" style="justify-content:space-between"><b>Cruce del ${fechaCO(c.fecha)}</b><b class="num">${c.monto ? pesos(c.monto) : 'sin diferencia'}</b></div>
      <div class="mut small">${c.lineas} renglones saldados${c.monto ? ` · pagó ${esc(c.quien_paga)}` : ''} · registró ${esc(c.creado_por)}${c.nota ? ` · ${esc(c.nota)}` : ''}</div>
      ${puede('registrar') ? `<div class="acts"><button class="sm dan" data-acc="deshacercruce" data-id="${c.id}">Deshacer cruce</button></div>` : ''}</div>`).join('')}` : ''}`;
}

function vCuadres() {
  if (!S.datos) return '';
  const k = cuentas();
  return `<div class="wrap">
    ${vEstadoCuenta()}
    <h2 style="margin-top:22px">Pagos entre Daniel y Pintuley</h2>
    <p class="mut small">Cuando Daniel entrega la utilidad, o Pintuley le paga a Daniel su parte, regístralo aquí y el saldo neto baja.</p>
    ${puede('registrar') ? `<form class="card" id="fcuadre">
      <div class="grid2"><label>Fecha<input type="date" name="fecha" value="${hoy()}" required></label>
      <label>¿Quién pagó?<select name="quien_paga"><option value="Daniel">Daniel → Pintuley</option><option value="Pintuley">Pintuley → Daniel</option></select></label></div>
      <label>Monto<input name="monto" inputmode="numeric" data-dinero placeholder="$" required></label>
      <label>Nota<input name="nota" placeholder="Ej: transferencia Bancolombia"></label>
      <div class="err" id="cerr"></div><button class="pri" style="width:100%">Registrar pago</button></form>` : ''}
    ${filtroHtml()}
    ${k.cu.length ? k.cu.map(c => `<div class="card"><div class="l1 row" style="justify-content:space-between"><b>${c.quien_paga === 'Daniel' ? 'Daniel → Pintuley' : 'Pintuley → Daniel'}</b><b class="num">${pesos(c.monto)}</b></div>
      <div class="mut small">${fechaCO(c.fecha)} · registró ${esc(c.creado_por)}${c.nota ? ` · ${esc(c.nota)}` : ''}</div>
      ${puede('registrar') && !c.cruce_id ? `<div class="acts"><button class="sm dan" data-acc="borrarcuadre" data-id="${c.id}">Borrar</button></div>` : c.cruce_id ? '<div class="mut small">Es parte de un cruce: se deshace desde el estado de cuenta.</div>' : ''}</div>`).join('')
      : '<div class="empty">No hay pagos entre cuentas en estas fechas.</div>'}
  </div>`;
}

function vUsuarios() {
  if (!S.usuarios) { cargarUsuarios(); return `<div class="wrap"><div class="empty">Cargando…</div></div>`; }
  const e = S.editUsuario;
  const opt = Object.entries(ROLES).map(([k, t]) => `<option value="${k}" ${e?.rol === k ? 'selected' : ''}>${t}</option>`).join('');
  return `<div class="wrap">${vIndicadores()}${vTipos()}
    <h2>${e ? `Editar a ${esc(e.nombre)}` : 'Nuevo usuario'}</h2>
    <form class="card" id="fusuario">
      <label>Nombre<input name="nombre" value="${esc(e?.nombre)}" ${e ? 'readonly' : ''} required autocomplete="off"></label>
      <label>Celular<input name="celular" type="tel" inputmode="numeric" maxlength="10" value="${esc(e?.celular)}" required></label>
      <label>${e ? 'Clave nueva (déjala vacía para no cambiarla)' : 'Clave (6 números)'}<input name="pin" inputmode="numeric" maxlength="6" pattern="[0-9]{6}" ${e ? '' : 'required'} autocomplete="off"></label>
      <label>Qué puede hacer<select name="rol">${opt}</select></label>
      ${e ? `<label style="display:flex;gap:10px;align-items:center;color:var(--ink)"><input type="checkbox" name="activo" ${e.activo ? 'checked' : ''} style="width:24px;min-height:24px"> Activo (puede entrar)</label>` : ''}
      <div class="err" id="uerr"></div>
      <div class="row">${e ? '<button type="button" class="ghost" data-acc="cancelarusuario">Cancelar</button>' : ''}<button class="pri">${e ? 'Guardar cambios' : 'Crear usuario'}</button></div>
    </form>
    <h2>Usuarios</h2>
    ${S.usuarios.map(x => `<div class="card"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px"><b>${esc(x.nombre)}</b>
      ${x.activo ? '<span class="tag v">Activo</span>' : '<span class="tag m">Desactivado</span>'}</div>
      <div class="mut small">${esc(x.celular)} · ${esc(ROLES[x.rol] || x.rol)}</div>
      <div class="acts"><button class="sm ghost" data-acc="editarusuario" data-nombre="${esc(x.nombre)}">Editar</button></div></div>`).join('')}
  </div>`;
}

// Números del mes: aprobados, instalados, cambios de fecha y por qué, días de aprobado a instalado.
function vIndicadores() {
  const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - S.indMes);
  const mes = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  const enMes = f => String(f || '').slice(0, 7) === mes;
  const trs = S.datos?.trabajos || [];
  const rps = (S.datos?.reprogramaciones || []).filter(r => enMes(new Date(new Date(r.creado_en) - 5 * 36e5).toISOString()));
  const aprob = trs.filter(t => enMes(t.aprobado_en)).length;
  const inst = trs.filter(t => t.etapa !== 'aprobado' && enMes(t.fecha));
  const conAprob = inst.filter(t => t.aprobado_en);
  const dias = conAprob.length ? Math.round(conAprob.reduce((s, t) => s + (new Date(t.fecha) - new Date(t.aprobado_en)) / 864e5, 0) / conAprob.length) : null;
  const bts = (S.datos?.bitacora || []).filter(b => enMes(b.dia));
  const conPlazo = inst.filter(t => t.fecha_programada), aTiempo = conPlazo.filter(t => t.fecha <= (t.fecha_limite || t.fecha_programada)).length;
  const hechos = bts.filter(b => b.tipo === 'hecho').length, noHechos = bts.filter(b => b.tipo === 'no_hecho').length;
  const porMotivo = MOTIVOS.map(m => [m, rps.filter(r => r.motivo === m).length]).filter(x => x[1]);
  const nombreMes = d.toLocaleDateString('es-CO', { month: 'long', year: 'numeric' });
  const k = (t, v) => `<div class="kpi"><div class="k">${t}</div><div class="v num">${v}</div></div>`;
  return `<h2>Números de ${nombreMes}</h2>
    <div class="filtro"><button class="chip" data-acc="indmes" data-q="0" aria-pressed="${S.indMes === 0}">Este mes</button><button class="chip" data-acc="indmes" data-q="1" aria-pressed="${S.indMes === 1}">Mes pasado</button></div>
    <div class="kpis">${k('Aprobados', aprob)}${k('Instalados', inst.length)}${k('Cambios de fecha', rps.length)}</div>
    <div class="card small">${porMotivo.length ? `<b>Cambios de fecha por:</b> ${porMotivo.map(([m, n]) => `${m} ${n}`).join(' · ')}` : 'Sin cambios de fecha en este mes.'}
      <br><b>Cierre del día:</b> ${hechos + noHechos ? `${hechos} se hicieron y ${noHechos} no se hicieron (${Math.round(hechos * 100 / (hechos + noHechos))}% cumplido)` : 'todavía sin cierres'}
      <br><b>Entregados dentro del plazo:</b> ${conPlazo.length ? `${aTiempo} de ${conPlazo.length}` : 'todavía sin datos'}
      <br><b>De aprobado a instalado:</b> ${dias === null ? 'todavía sin datos' : `${dias} día(s) en promedio`}</div>`;
}

// Cuántos trabajos hay de cada tipo (todos los registrados, sin filtro de fechas).
function vTipos() {
  const trs = S.datos?.trabajos || [];
  const cuenta = n => trs.filter(t => t.tipo === n);
  const sinTipo = trs.filter(t => !t.tipo);
  const fila = (x, lista) => `<div class="card tipo"><div class="l1"><b>${esc(x.nombre)}</b>${x.activo === false ? '<span class="tag m">Oculto</span>' : ''}</div>
      <div class="mut small">${lista.length} trabajo(s) · ${pesos(lista.reduce((a, t) => a + Number(t.valor_total || 0), 0))}</div>
      ${x.id ? `<div class="acts"><button class="sm ghost" data-acc="renombrartipo" data-id="${x.id}">Cambiar nombre</button>
        <button class="sm ghost" data-acc="ocultartipo" data-id="${x.id}">${x.activo === false ? 'Mostrar al registrar' : 'Ocultar al registrar'}</button></div>` : ''}</div>`;
  const tipos = [...(S.datos?.tipos || [])].sort((a, b) => cuenta(b.nombre).length - cuenta(a.nombre).length);
  return `<h2>Tipos de trabajo</h2>
    ${tipos.map(x => fila(x, cuenta(x.nombre))).join('')}
    ${sinTipo.length ? fila({ nombre: 'Sin tipo (registros viejos)' }, sinTipo) : ''}`;
}

async function cargarUsuarios() {
  try { S.usuarios = (await api('/api/usuarios')).usuarios; if (S.vista === 'usuarios' && !S.sucio) render(); }
  catch (e) { toast(e.message); }
}

// Valores ya usados, del más reciente al más viejo, sin repetir (para sugerir y no volver a escribir).
function usados(campo) {
  const vistos = new Set(), out = [];
  for (const t of S.datos?.trabajos || []) {
    const v = String(t[campo] || '').trim(), k = v.toLowerCase();
    if (v && !vistos.has(k)) { vistos.add(k); out.push(v); }
  }
  return out;
}
const lista = (id, campo) => `<datalist id="${id}">${usados(campo).map(v => `<option value="${esc(v)}">`).join('')}</datalist>`;
const QUIENES = ['Daniel', 'Pintuley', 'David'];
const filaPago = (p = { monto: '', a: 'Daniel' }) => `<div class="pago"><input inputmode="numeric" data-dinero data-pmonto value="${fmtInput(p.monto)}" placeholder="Monto">
      <input type="hidden" data-pa value="${esc(p.a || 'Daniel')}"><input type="hidden" data-pfecha value="${esc(p.fecha || '')}">
      <button type="button" class="ghost" data-acc="quitarpago" aria-label="Quitar pago">✕</button>
      <div class="quien"><span class="mut small">¿Quién lo recibió?</span>${QUIENES.map(q => `<button type="button" class="chip" data-acc="pagoa" data-q="${q}" aria-pressed="${q === (p.a || 'Daniel')}">${q}</button>`).join('')}</div>
      ${formaHtml(p.forma, p.ref, true)}</div>`;
// Efectivo o banco; si es banco, la referencia. Sirve en pagos y abonos.
function formaHtml(forma = 'Transferencia', ref = '', credito = false) {
  if (forma === 'Banco') forma = 'Transferencia';
  return `<div class="forma"><input type="hidden" data-pforma name="forma" value="${esc(forma)}">
    <div class="quien"><span class="mut small">¿Cómo pagó?</span>${['Transferencia', 'Efectivo', ...(credito ? ['Crédito'] : [])].map(x => `<button type="button" class="chip" data-acc="forma" data-q="${x}" aria-pressed="${x === forma}">${x}</button>`).join('')}</div>
    <input data-pref name="ref" value="${esc(ref)}" placeholder="Referencia de la transferencia" autocomplete="off" ${forma === 'Transferencia' ? '' : 'hidden'}></div>`;
}

function vForm() {
  if (S.editEv || (!S.editando && !S.editMov && S.regTipo === 'evento')) return vFormEv();
  if (S.editMov || (!S.editando && S.regTipo !== 'instalacion')) return vFormMov();
  const t = S.editando || { fecha: hoy(), pagos: [{ monto: '', a: 'Daniel' }], saldo_cliente: 0 };
  const aprob = S.editando ? (t.etapa === 'aprobado' && !S.instalar) : S.etapaForm === 'aprobado';
  const titulo = S.instalar ? `⚡ Ya se instaló: ${esc(t.cliente)}` : S.editando ? `Corregir: ${esc(t.cliente)}` : 'Registrar proyecto';
  const pagos = (t.pagos?.length ? t.pagos : [{ monto: '', a: 'Daniel' }]);
  return `<div class="wrap"><h2>${titulo}</h2>${selectorRegistro()}
  <form id="ftrabajo">
    <input type="hidden" name="etapa" value="${aprob ? 'aprobado' : 'instalado'}">
    ${S.editando ? '' : `<div class="tipos etapas">
      <button type="button" class="chip" data-acc="etapaform" data-q="aprobado" aria-pressed="${aprob}">🔋 25% Por hacer (aprobado)</button>
      <button type="button" class="chip" data-acc="etapaform" data-q="instalado" aria-pressed="${!aprob}">🔋 50% Ya instalado</button></div>`}
    <label>Cliente<input name="cliente" value="${esc(t.cliente)}" list="l-cliente" required autocomplete="off" placeholder="Escribe y elige"></label>
    <label>Barrio y ciudad<input name="ubicacion" value="${esc(t.ubicacion)}" list="l-ubicacion" placeholder="Ej: Los Colores, Medellín" required autocomplete="off"></label>
    <label><span id="lfecha">${aprob ? 'Fecha en que toca ir' : 'Fecha en que se hizo'}</span><input type="date" name="fecha" value="${t.fecha}" required ${S.editando && aprob ? 'readonly title="Usa Cambiar fecha en la tarjeta"' : ''}></label>
    <label>Hora (opcional)<input type="time" name="hora" value="${esc(t.hora || '')}"></label>
    <div id="plazo" ${aprob ? '' : 'hidden'}>${chipsDias(Math.min(7, nDias(t)))}</div>
    <div class="mut small" style="margin-bottom:6px">Tipo de trabajo</div>
    <input type="hidden" name="tipo" value="${esc(t.tipo)}">
    <div class="tipos">${(S.datos?.tipos || []).filter(x => x.activo !== false || x.nombre === t.tipo).map(x =>
      `<button type="button" class="chip" data-acc="tipo" data-q="${esc(x.nombre)}" aria-pressed="${x.nombre === t.tipo}">${esc(x.nombre)}</button>`).join('')}
      <button type="button" class="chip nuevo" data-acc="nuevotipo">+ Nuevo tipo</button></div>
    <label>Detalle (opcional)<input name="trabajo" value="${esc(t.trabajo)}" list="l-trabajo" autocomplete="off" placeholder="Ej: toma 14-50, manguera 10 m"></label>
    <label><span id="lvalor">${aprob ? 'Valor cotizado' : 'Valor total cobrado'}</span><input name="valor_total" inputmode="numeric" data-dinero value="${fmtInput(t.valor_total)}" placeholder="$" required></label>
    <input type="hidden" name="util" value="${t.utilidad_manual ? 'manual' : 'normal'}">
    <div class="quien"><span class="mut small">Utilidad</span>
      <button type="button" class="chip" data-acc="util" data-q="normal" aria-pressed="${!t.utilidad_manual}">Normal (15% / 10%)</button>
      <button type="button" class="chip" data-acc="util" data-q="manual" aria-pressed="${!!t.utilidad_manual}">Manual</button></div>
    <label id="utilman" ${t.utilidad_manual ? '' : 'hidden'}>¿Cuánto se le paga a Daniel?<input name="parte_daniel_m" inputmode="numeric" data-dinero value="${t.utilidad_manual ? fmtInput(t.parte_daniel) : ''}" placeholder="$"></label>
    <div id="utilinfo" class="mut small" style="margin:-4px 0 12px"></div>
    <div id="seccionpagos" ${aprob ? 'hidden' : ''}>
    <div class="mut small" style="margin-bottom:6px">Pagos recibidos (a quién entró cada uno)</div>
    <div id="pagos">${pagos.map(p => filaPago(p)).join('')}</div>
    <div class="row"><button type="button" class="sm pri" data-acc="pagocompleto">Pago completo</button><button type="button" class="sm ghost" data-acc="agregarpago">+ Otro pago</button></div>
    <label style="margin-top:12px">Saldo pendiente del cliente<input name="saldo_cliente" inputmode="numeric" data-dinero value="${fmtInput(t.saldo_cliente)}" placeholder="$0"></label>
    <div id="credito" hidden>
      <label>¿A cuántos días es el crédito? (opcional)<input name="credito_dias" inputmode="numeric" value="${esc(t.credito_dias || '')}" placeholder="Ej: 30"></label>
      <div class="quien" style="margin-top:-6px"><span class="mut small">Rápido:</span>${[15, 30, 45, 60].map(n => `<button type="button" class="chip" data-acc="dias" data-q="${n}">${n} días</button>`).join('')}</div>
    </div>
    <div id="calc"></div>
    <div id="manual" hidden>
      <div class="alert">Este trabajo tiene saldo pendiente o pagos repartidos. Pregúntale a David cómo queda la deuda y escríbelo aquí. Si aún no se sabe, déjalo vacío y queda "por definir". Si es a crédito, también puedes dejarlo vacío: cuando el cliente pague (en "Por cobrar" del Tablero), la deuda se calcula sola.</div>
      <div class="grid2"><label>Daniel debe a Pintuley<input name="m_daniel" inputmode="numeric" data-dinero value="${t.deuda_tipo === 'manual' ? fmtInput(t.daniel_debe) : ''}"></label>
      <label>Pintuley debe a Daniel<input name="m_pintuley" inputmode="numeric" data-dinero value="${t.deuda_tipo === 'manual' ? fmtInput(t.pintuley_debe) : ''}"></label></div>
      <label>Qué dijo David<input name="deuda_nota" value="${esc(t.deuda_nota)}"></label>
    </div>
    </div>
    <label>Notas (opcional)<textarea name="notas">${esc(t.notas)}</textarea></label>
    ${S.editando && !S.instalar ? `<label>Motivo de la corrección<input name="motivo" placeholder="Ej: el valor era otro"></label>` : ''}
    <div class="err" id="ferr"></div>
    <div class="row"><button type="button" class="ghost" data-acc="cancelar">Cancelar</button><button class="pri" id="bguardar">${S.instalar ? 'Guardar: ya se instaló' : S.editando ? 'Guardar corrección' : aprob ? 'Guardar por hacer' : 'Guardar trabajo'}</button></div>
  </form>${lista('l-cliente', 'cliente')}${lista('l-ubicacion', 'ubicacion')}${lista('l-trabajo', 'trabajo')}</div>`;
}

function leerForm() {
  const f = $('#ftrabajo'), v = n => f.elements[n]?.value ?? '';
  const filas = [...f.querySelectorAll('.pago')];
  const aCredito = filas.filter(r => $('[data-pforma]', r)?.value === 'Crédito').reduce((s, r) => s + digitos($('[data-pmonto]', r).value), 0);
  const pagos = filas.filter(r => $('[data-pforma]', r)?.value !== 'Crédito').map(r => ({ monto: digitos($('[data-pmonto]', r).value), a: $('[data-pa]', r).value, fecha: $('[data-pfecha]', r)?.value || undefined, forma: $('[data-pforma]', r)?.value, ref: $('[data-pref]', r)?.value }))
    .filter(p => p.monto > 0);
  const md = v('m_daniel'), mp = v('m_pintuley');
  return {
    etapa: v('etapa'), fecha: v('fecha'), hora: v('hora'),
    fecha_limite: v('etapa') === 'aprobado' ? (Number(v('dias')) > 1 && v('fecha') ? masDias(v('fecha'), Number(v('dias')) - 1) : null) : (S.editando?.fecha_limite || null), cliente: v('cliente'), ubicacion: v('ubicacion'), tipo: v('tipo'), trabajo: v('trabajo'),
    valor_total: digitos(v('valor_total')), pagos, saldo_cliente: digitos(v('saldo_cliente')) + aCredito, credito_dias: digitos(v('credito_dias')) || null,
    deuda_manual: (md || mp) ? { daniel_debe: digitos(md), pintuley_debe: digitos(mp) } : null,
    deuda_nota: v('deuda_nota'), notas: v('notas'), motivo: v('motivo'),
    parte_daniel_manual: v('util') === 'manual' && v('parte_daniel_m').trim() ? digitos(v('parte_daniel_m')) : null,
  };
}

function actualizarCalc() {
  const f = $('#ftrabajo'); if (!f) return;
  const d = leerForm(), c = calcular(d);
  const manual = !!d.pagos.length && c.deuda_tipo !== 'auto' || d.saldo_cliente > 0;
  $('#manual').hidden = !manual;
  if ($('#credito')) $('#credito').hidden = !(d.saldo_cliente > 0);
  const esMan = f.elements.util?.value === 'manual';
  $('#utilinfo').innerHTML = !c.valor_total ? '' : esMan && d.parte_daniel_manual === null ? 'Escribe cuánto se le paga a Daniel.'
    : c.utilidad < 0 || c.parte_daniel > c.valor_total ? '<span style="color:var(--bad)">Lo de Daniel no puede ser más que el valor total.</span>'
    : `Utilidad Pintuley: <b>${esc(utilTxt(c))}</b> · Daniel: <b>${pesos(c.parte_daniel)}</b>`;
  if (!c.valor_total) { $('#calc').innerHTML = ''; return; }
  let deuda = c.deuda_tipo === 'por_definir' ? '<span style="color:var(--warn)">Por definir con David</span>'
    : [c.daniel_debe ? `Daniel debe ${pesos(c.daniel_debe)}` : '', c.pintuley_debe ? `Pintuley debe ${pesos(c.pintuley_debe)}` : ''].filter(Boolean).join(' / ') || 'Ninguna';
  $('#calc').innerHTML = `<div class="calc">
    <div><span>Utilidad Pintuley (${c.utilidad_manual ? 'manual' : c.pct_utilidad + '%'})</span><b class="num">${pesos(c.utilidad)}</b></div>
    <div><span>Parte de Daniel</span><b class="num">${pesos(c.parte_daniel)}</b></div>
    <div><span>Deuda</span><b>${deuda}</b></div>
    ${c.errores.length && d.pagos.length ? `<div style="color:var(--bad);font-size:13px;display:block">${esc(c.errores.join(' '))}</div>` : ''}</div>`;
}

function render() {
  const app = $('#app');
  S.sucio = false;
  if (!S.token) { app.innerHTML = vLogin(); return; }
  const v = { resumen: vResumen, proyectos: vProyectos, compras: vCompras, gastos: vGastos, eventos: vEventos, porcobrar: vPorCobrar, falta: vFalta, agenda: vAgenda, nuevo: vForm, cuadres: vCuadres, historial: vHistorial, usuarios: vUsuarios }[S.vista] || vResumen;
  app.innerHTML = nav() + `<div class="main">${header()}${v()}</div>`;
  if (S.vista === 'nuevo') { actualizarCalc(); actualizarCalcMov(); }
  document.querySelectorAll('form').forEach(infoPlazo);
}

/* ---------- EVENTOS ---------- */
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-vista],[data-filtro],[data-acc],[data-abrir],[data-abrirmov],[data-abrirev],[data-abrirsis]');
  if (!el) return;
  if (el.dataset.vista) {
    if (el.dataset.vista === 'nuevo') { S.editando = null; S.instalar = false; S.editMov = null; S.vender = false; S.editEv = null; }
    S.menu = false;
    if (el.dataset.vista === 'usuarios') { S.usuarios = null; S.editUsuario = null; }
    S.vista = el.dataset.vista; render(); window.scrollTo(0, 0); return;
  }
  if (el.dataset.filtro) { S.filtro.modo = el.dataset.filtro; render(); return; }
  if (el.dataset.abrirev || el.dataset.abrirsis) {
    if (e.target.closest('[data-stop]')) return;
    const k = el.dataset.abrirev ? `e${el.dataset.abrirev}` : `s${el.dataset.abrirsis}`; S.abre = S.abre === k ? null : k; render(); return;
  }
  if (el.dataset.abrirmov) {
    if (e.target.closest('[data-stop]')) return;
    const k = `m${el.dataset.abrirmov}`; S.abre = S.abre === k ? null : k; render(); return;
  }
  if (el.dataset.abrir) {
    if (e.target.closest('[data-stop]')) return;
    const k = `t${el.dataset.abrir}`; S.abre = S.abre === k ? null : k; render(); return;
  }
  const acc = el.dataset.acc, id = Number(el.dataset.id);
  const t = S.datos?.trabajos.find(x => x.id === id);
  const mv = (S.datos?.movimientos || []).find(x => x.id === id);
  try {
    if (acc === 'regtipo') { S.regTipo = el.dataset.q; render(); return; }
    if (acc === 'abrirmenu') { S.menu = true; render(); return; }
    if (acc === 'cerrarmenu') { S.menu = false; render(); return; }
    if (acc === 'cobrar') { S.cobrando = el.dataset.q; render(); return; }
    if (acc === 'nocobrar') { S.cobrando = null; render(); return; }
    if (acc === 'dias') { const f = el.closest('form'); f.credito_dias.value = el.dataset.q; S.sucio = true; }
    if (acc === 'formapago') {
      const f = el.closest('form'), cr = el.dataset.q === 'credito';
      f.formapago.value = el.dataset.q;
      f.querySelectorAll('[data-acc=formapago]').forEach(b => b.setAttribute('aria-pressed', b === el));
      $('#diascredito').hidden = !cr; $('#quiencobro').hidden = cr && !S.editMov?.cobrado_en;
      if (cr) f.credito_dias.focus();
      S.sucio = true; actualizarCalcMov();
    }
    if (acc === 'nuevoev') { S.editEv = null; S.editando = null; S.editMov = null; S.regTipo = 'evento'; S.vista = 'nuevo'; render(); window.scrollTo(0, 0); return; }
    if (acc === 'editarev') { S.editEv = structuredClone(S.datos.eventos.find(x => x.id === id)); S.editando = null; S.editMov = null; S.vista = 'nuevo'; render(); window.scrollTo(0, 0); return; }
    if (acc === 'borrarev') {
      const ev = S.datos.eventos.find(x => x.id === id);
      const motivo = prompt(`¿Borrar el evento "${ev.titulo}"? Escribe el motivo:`);
      if (motivo === null) return;
      await api(`/api/eventos?id=${id}&motivo=${encodeURIComponent(motivo)}`, { method: 'DELETE' });
      S.abre = null; await cargar(); toast('Evento borrado.'); return;
    }
    if (acc === 'aevento') {
      if (!confirm(`¿Pasar "${t.cliente}" a Eventos? Deja de ser un proyecto por hacer y sale en la Agenda como evento, sin plata.`)) return;
      const r = await api('/api/eventos', { method: 'POST', body: { desde_trabajo: id } });
      S.abre = `e${r.evento.id}`; S.vista = 'eventos'; await cargar(); toast('Listo: ahora es un evento.'); return;
    }
    if (acc === 'copiarmov') { await navigator.clipboard.writeText(resumenMov(mv)); toast('Resumen copiado.'); }
    if (acc === 'wamov') window.open(`https://wa.me/?text=${encodeURIComponent(resumenMov(mv))}`, '_blank');
    if (acc === 'editarmov' || acc === 'vendermov') { S.editMov = structuredClone(mv); S.vender = acc === 'vendermov'; S.editando = null; S.vista = 'nuevo'; render(); window.scrollTo(0, 0); }
    if (acc === 'compagar') {
      const por = el.dataset.por;
      if (!confirm(`¿Registrar que ${por} pagó ${pesos(mv.comision_deuda)} de comisión a ${mv.comision_para || 'Estefanía'}?${por === 'Pintuley' ? ' Daniel le queda debiendo ese valor a Pintuley.' : ''}`)) return;
      await api(`/api/movimientos?id=${id}`, { method: 'PATCH', body: { accion: 'comisionpago', por, fecha: hoy() } });
      S.abre = `m${id}`; await cargar(); toast(`Comisión pagada. ${saldoTxt()}`, 7000); return;
    }
    if (acc === 'comdeshacer') {
      if (!confirm('¿Deshacer el pago de la comisión? Vuelve a quedar pendiente.')) return;
      await api(`/api/movimientos?id=${id}`, { method: 'PATCH', body: { accion: 'comisiondeshacer' } });
      S.abre = `m${id}`; await cargar(); toast(`Listo. ${saldoTxt()}`, 7000); return;
    }
    if (acc === 'borrarmov') {
      const motivo = prompt(`¿Borrar "${mv.concepto}" (${pesos(mv.costo)})? Escribe el motivo:`);
      if (motivo === null) return;
      await api(`/api/movimientos?id=${id}&motivo=${encodeURIComponent(motivo)}`, { method: 'DELETE' });
      S.abre = null; await cargar(); toast(`Borrado por ${S.usuario.nombre}. ${saldoTxt()}`, 7000);
    }
    if (acc === 'vendido') {
      const f = el.closest('form'), si = el.dataset.q === 'si';
      f.vendido.value = el.dataset.q;
      f.querySelectorAll('[data-acc=vendido]').forEach(b => b.setAttribute('aria-pressed', b === el));
      $('#seccionventa').hidden = !si; if (si) f.cliente.focus();
      S.sucio = true; actualizarCalcMov();
    }
    if (acc === 'menu') return menuCuenta();
    if (acc === 'copiar') { await navigator.clipboard.writeText(resumen(t)); toast('Resumen copiado. Pégalo a Juan.'); }
    if (acc === 'wa') window.open(`https://wa.me/?text=${encodeURIComponent(resumen(t))}`, '_blank');
    if (acc === 'editar') { S.editando = structuredClone(t); S.instalar = false; S.vista = 'nuevo'; render(); window.scrollTo(0, 0); }
    if (acc === 'instalar') {
      S.editando = { ...structuredClone(t), fecha: hechoPend(t)?.dia || hoy(), pagos: t.pagos?.length ? structuredClone(t.pagos) : [{ monto: '', a: 'Daniel' }], saldo_cliente: 0 };
      S.instalar = true; S.vista = 'nuevo'; render(); window.scrollTo(0, 0);
    }
    if (acc === 'etapaform') {
      const f = $('#ftrabajo'), ap = el.dataset.q === 'aprobado';
      S.etapaForm = el.dataset.q; f.etapa.value = el.dataset.q;
      f.querySelectorAll('[data-acc=etapaform]').forEach(b => b.setAttribute('aria-pressed', b === el));
      $('#seccionpagos').hidden = ap; $('#plazo').hidden = !ap;
      $('#lfecha').textContent = ap ? 'Fecha en que toca ir' : 'Fecha en que se hizo';
      $('#lvalor').textContent = ap ? 'Valor cotizado' : 'Valor total cobrado';
      $('#bguardar').textContent = ap ? 'Guardar por hacer' : 'Guardar trabajo';
    }
    if (acc === 'quitarfactura' || acc === 'descargar') {
      const motivo = prompt(acc === 'quitarfactura' ? `¿Quitar la factura de ${t.cliente}? Vuelve a 50%. Escribe el motivo:` : `¿Deshacer el cuadre con Daniel de ${t.cliente}? Se borra ese pago entre cuentas y vuelve a 75%. Escribe el motivo:`);
      if (motivo === null) return;
      await api(`/api/trabajos?id=${id}`, { method: 'PATCH', body: { accion: acc, motivo } });
      await cargar(); toast(acc === 'quitarfactura' ? 'Factura quitada.' : `Cuadre deshecho. ${saldoTxt()}`, 7000);
    }
    if (acc === 'borrar') {
      const motivo = prompt(`¿Borrar el trabajo de ${t.cliente} (${pesos(t.valor_total)})? Escribe el motivo:`);
      if (motivo === null) return;
      await api(`/api/trabajos?id=${id}&motivo=${encodeURIComponent(motivo)}`, { method: 'DELETE' });
      S.abre = null; await cargar(); toast(`Borrado por ${S.usuario.nombre}. ${saldoTxt()}`, 7000);
    }
    if (acc === 'cruzar') { S.cruzando = true; render(); }
    if (acc === 'nocruzar') { S.cruzando = false; render(); }
    if (acc === 'deshacercruce') {
      const motivo = prompt('¿Deshacer este cruce? Los renglones vuelven a quedar pendientes y se borra el pago que registró. Escribe el motivo:');
      if (motivo === null) return;
      await api(`/api/cruces?id=${id}&motivo=${encodeURIComponent(motivo)}`, { method: 'DELETE' });
      await cargar(); toast(`Cruce deshecho. ${saldoTxt()}`, 7000);
    }
    if (acc === 'borrarcuadre') {
      const motivo = prompt('¿Borrar este pago entre cuentas? Escribe el motivo:');
      if (motivo === null) return;
      await api(`/api/cuadres?id=${id}&motivo=${encodeURIComponent(motivo)}`, { method: 'DELETE' });
      await cargar(); toast(`Pago borrado. ${saldoTxt()}`, 7000);
    }
    if (acc === 'editarusuario') { S.editUsuario = S.usuarios.find(x => x.nombre === el.dataset.nombre); render(); window.scrollTo(0, 0); }
    if (acc === 'cancelarusuario') { S.editUsuario = null; render(); }
    if (acc === 'cancelar') { S.editando = null; S.instalar = false; S.editMov = null; S.vender = false; S.editEv = null; S.vista = 'resumen'; render(); }
    if (acc === 'agregarpago') { $('#pagos').insertAdjacentHTML('beforeend', filaPago()); S.sucio = true; actualizarCalc(); }
    if (acc === 'forma') {
      const box = el.closest('.forma');
      $('[data-pforma]', box).value = el.dataset.q;
      box.querySelectorAll('[data-acc=forma]').forEach(b => b.setAttribute('aria-pressed', b === el));
      $('[data-pref]', box).hidden = el.dataset.q !== 'Transferencia';
      if (el.dataset.q === 'Transferencia') $('[data-pref]', box).focus();
      S.sucio = true;
      if (el.closest('#ftrabajo')) {
        // Crédito sin monto: lo que falta por pagar pasa a crédito, para no tener que escribirlo.
        const fila = el.closest('.pago'), m = $('[data-pmonto]', fila), f = $('#ftrabajo');
        if (el.dataset.q === 'Crédito' && !digitos(m.value)) {
          const otros = [...f.querySelectorAll('.pago')].filter(r => r !== fila && $('[data-pforma]', r)?.value !== 'Crédito').reduce((t, r) => t + digitos($('[data-pmonto]', r).value), 0);
          const falta = digitos(f.valor_total.value) - otros - digitos(f.saldo_cliente.value);
          if (falta > 0) m.value = fmtInput(falta);
        }
        actualizarCalc();
        if (el.dataset.q === 'Crédito' && !$('#credito').hidden) f.credito_dias.focus();
      }
    }
    if (acc === 'agdia') { S.agDia = el.dataset.q; S.cierre = null; render(); }
    if (acc === 'agmes') { S.agMes += Number(el.dataset.q); render(); }
    if (acc === 'agno') { S.cierre = S.cierre === id ? null : id; S.plazo = null; render(); }
    if (acc === 'agplazo') { S.plazo = S.plazo === id ? null : id; S.cierre = null; render(); }
    if (acc === 'agwa') window.open(`https://wa.me/?text=${encodeURIComponent(textoAgenda(el.dataset.q))}`, '_blank');
    if (acc === 'agplan') {
      el.disabled = true;
      const r = await api('/api/agenda', { method: 'POST', body: { accion: 'plan', dia: el.dataset.q } });
      await cargar(); toast(`☀️ Plan confirmado: ${r.n} trabajo(s). Queda en el historial de cada uno.`, 6000);
    }
    if (acc === 'aghecho') {
      el.disabled = true;
      await api('/api/agenda', { method: 'POST', body: { accion: 'hecho', trabajo_id: id, dia: el.dataset.q } });
      await cargar();
      if (puede('registrar')) {
        const t2 = S.datos.trabajos.find(x => x.id === id);
        S.editando = { ...structuredClone(t2), fecha: el.dataset.q, pagos: t2.pagos?.length ? structuredClone(t2.pagos) : [{ monto: '', a: 'Daniel' }], saldo_cliente: 0 };
        S.instalar = true; S.vista = 'nuevo'; render(); window.scrollTo(0, 0);
        toast('✅ Marcado. Ahora registra cómo se pagó.', 6000);
      } else toast('✅ Marcado como hecho. David o Luisa registran el pago.', 6000);
    }
    if (acc === 'util') {
      const f = el.closest('form'), man = el.dataset.q === 'manual';
      f.util.value = el.dataset.q;
      f.querySelectorAll('[data-acc=util]').forEach(b => b.setAttribute('aria-pressed', b === el));
      $('#utilman').hidden = !man; if (man) f.parte_daniel_m.focus();
      S.sucio = true; actualizarCalc();
    }
    if (acc === 'elegir') {
      const f = el.closest('form'); f.elements[el.dataset.campo].value = el.dataset.q;
      f.querySelectorAll(`[data-acc=elegir][data-campo=${el.dataset.campo}]`).forEach(b => b.setAttribute('aria-pressed', b === el));
      S.sucio = true; actualizarCalcMov(); infoPlazo(f);
    }
    if (acc === 'quitarabono') {
      const p = t.pagos[Number(el.dataset.i)];
      const motivo = prompt(`¿Quitar el abono de ${pesos(p.monto)} a ${p.a}? Escribe el motivo:`);
      if (motivo === null) return;
      await api(`/api/trabajos?id=${id}`, { method: 'PATCH', body: { accion: 'quitarabono', i: Number(el.dataset.i), motivo } });
      S.abre = `t${id}`; await cargar(); toast('Abono quitado.');
    }
    if (acc === 'tipo') {
      const f = $('#ftrabajo'); f.tipo.value = el.dataset.q;
      f.querySelectorAll('[data-acc=tipo]').forEach(b => b.setAttribute('aria-pressed', b === el));
      S.sucio = true;
    }
    if (acc === 'nuevotipo') {
      const nombre = prompt('Nombre del nuevo tipo de trabajo (ej: Instalación de tomacorriente):');
      if (!nombre?.trim()) return;
      const { tipo } = await api('/api/tipos', { method: 'POST', body: { nombre } });
      S.datos.tipos = [...S.datos.tipos.filter(x => x.id !== tipo.id), tipo];
      el.insertAdjacentHTML('beforebegin', `<button type="button" class="chip" data-acc="tipo" data-q="${esc(tipo.nombre)}" aria-pressed="false">${esc(tipo.nombre)}</button>`);
      el.previousElementSibling.click();
      toast(`Tipo "${tipo.nombre}" guardado. La próxima vez ya aparece.`);
    }
    if (acc === 'indmes') { S.indMes = Number(el.dataset.q); render(); }
    if (acc === 'renombrartipo' || acc === 'ocultartipo') {
      const x = S.datos.tipos.find(y => y.id === id);
      let body;
      if (acc === 'renombrartipo') {
        const nombre = prompt(`Nuevo nombre para "${x.nombre}" (también cambia en los trabajos ya registrados):`, x.nombre);
        if (!nombre?.trim() || nombre.trim() === x.nombre) return;
        body = { nombre };
      } else body = { activo: x.activo === false };
      await api(`/api/tipos?id=${id}`, { method: 'PATCH', body });
      await cargar(); toast('Listo, guardado.');
    }
    if (acc === 'pagoa') {
      const fila = el.closest('.pago');
      $('[data-pa]', fila).value = el.dataset.q;
      fila.querySelectorAll('[data-acc=pagoa]').forEach(b => b.setAttribute('aria-pressed', b === el));
      S.sucio = true; actualizarCalc();
    }
    if (acc === 'pagocompleto') {
      const f = $('#ftrabajo'), valor = digitos(f.valor_total.value);
      if (!valor) { toast('Primero escribe el valor total.'); f.valor_total.focus(); return; }
      const filas = [...f.querySelectorAll('.pago')];
      const llenas = filas.filter(r => digitos($('[data-pmonto]', r).value) > 0);
      const ya = llenas.reduce((s, r) => s + digitos($('[data-pmonto]', r).value), 0);
      const ref = llenas.at(-1) || filas[0];
      const a = ref ? $('[data-pa]', ref).value : 'Daniel';
      if (!ya) $('#pagos').innerHTML = filaPago({ monto: valor, a });
      else {
        filas.filter(r => !llenas.includes(r)).forEach(r => r.remove());
        if (valor > ya) $('#pagos').insertAdjacentHTML('beforeend', filaPago({ monto: valor - ya, a }));
      }
      f.saldo_cliente.value = '';
      S.sucio = true; actualizarCalc();
    }
    if (acc === 'quitarpago') { el.closest('.pago').remove(); actualizarCalc(); }
  } catch (err) { toast(err.message); el.disabled = false; }
});

function saldoTxt() {
  const all = { ...S.filtro }; S.filtro = { modo: 'todo' };
  const n = cuentas().neto; S.filtro = all;
  return n > 0 ? `Saldo: Daniel debe a Pintuley ${pesos(n)}.` : n < 0 ? `Saldo: Pintuley debe a Daniel ${pesos(-n)}.` : 'Saldo: a paz y salvo.';
}

async function menuCuenta() {
  const op = prompt('Escribe 1 para cambiar tu clave, 2 para salir:');
  if (op === '2') return salir();
  if (op !== '1') return;
  const actual = prompt('Clave actual:'); if (actual === null) return;
  const nueva = prompt('Clave nueva (6 números):'); if (nueva === null) return;
  try { await api('/api/clave', { method: 'POST', body: { actual, nueva } }); toast('Clave cambiada.'); }
  catch (e) { toast(e.message); }
}

document.addEventListener('input', e => {
  if (e.target.closest('form') && !['fdesde', 'fhasta'].includes(e.target.id)) S.sucio = true;
  if (e.target.matches('[data-dinero]')) {
    const el = e.target, pos = el.value.length - el.selectionStart;
    el.value = fmtInput(el.value);
    const p = Math.max(0, el.value.length - pos); el.setSelectionRange(p, p);
  }
  if (e.target.name === 'cliente' && e.target.closest('#ftrabajo')) {
    const u = e.target.form.ubicacion, ant = (S.datos?.trabajos || []).find(t => t.cliente.trim().toLowerCase() === e.target.value.trim().toLowerCase());
    if (ant && !u.value) u.value = ant.ubicacion;
  }
  if (e.target.closest('#ftrabajo')) actualizarCalc();
  if (e.target.name === 'fecha' && e.target.form) infoPlazo(e.target.form);
  if (e.target.closest('#fmov')) actualizarCalcMov();
  if (e.target.id === 'fdesde') { S.filtro.desde = e.target.value; render(); }
  if (e.target.id === 'fhasta') { S.filtro.hasta = e.target.value; render(); }
});
document.addEventListener('change', e => { if (e.target.closest('form') && !['fdesde', 'fhasta'].includes(e.target.id)) S.sucio = true; if (e.target.closest('#ftrabajo')) actualizarCalc(); if (e.target.closest('#fmov')) actualizarCalcMov(); });

document.addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target, btn = f.querySelector('button:not([type=button])');
  if (f.id === 'flogin') {
    const err = $('#lerr'), cel = $('#cel').value.replace(/\D/g, '');
    try {
      btn.disabled = true;
      const r = await api('/api/login', { method: 'POST', body: { celular: cel, pin: $('#pin').value } });
      localStorage.setItem('cel', cel);
      S.token = r.token; S.usuario = r.usuario;
      localStorage.setItem('tok', r.token); localStorage.setItem('usr', JSON.stringify(r.usuario));
      S.vista = 'resumen'; render(); cargar();
    } catch (x) { err.textContent = x.message; btn.disabled = false; }
  }
  if (f.id === 'ftrabajo') {
    const d = leerForm(), err = $('#ferr');
    if (!d.tipo) { err.textContent = 'Toca el tipo de trabajo.'; return; }
    if (f.util.value === 'manual' && d.parte_daniel_manual === null) { err.textContent = 'Escribe cuánto se le paga a Daniel (o elige utilidad Normal).'; return; }
    if (d.etapa !== 'aprobado' && !d.pagos.length && !d.saldo_cliente) { err.textContent = 'Agrega al menos un pago o el saldo pendiente.'; return; }
    try {
      btn.disabled = true; err.textContent = '';
      if (S.editando) {
        const r = await api(`/api/trabajos?id=${S.editando.id}`, { method: 'PUT', body: d });
        await cargar();
        const cambios = r.cambios.map(c => `${c.campo}: ${c.antes} → ${c.despues}`).join('; ');
        toast(S.instalar ? `⚡ Quedó instalado (50%). ${saldoTxt()}` : r.cambios.length ? `Corregido por ${S.usuario.nombre}. ${cambios}. ${saldoTxt()}` : 'No hubo cambios.', 9000);
        S.abre = `t${S.editando.id}`;
      } else {
        const r = await api('/api/trabajos', { method: 'POST', body: d });
        await cargar(); S.abre = `t${r.trabajo.id}`;
        toast(d.etapa === 'aprobado' ? '🔋 Guardado en Por hacer (25%).' : `Trabajo guardado. ${saldoTxt()}`, 7000);
      }
      S.editando = null; S.instalar = false; S.vista = 'proyectos'; render(); window.scrollTo(0, 0);
    } catch (x) { err.textContent = x.message; btn.disabled = false; }
  }
  if (f.id === 'fmov') {
    const d = leerMov(), err = $('#merr');
    if (f.vendido?.value === 'si' && !d.venta) { err.textContent = 'Escribe el valor de la venta (o toca "Todavía no").'; return; }
    try {
      btn.disabled = true; err.textContent = '';
      if (S.editMov) {
        const r = await api(`/api/movimientos?id=${S.editMov.id}`, { method: 'PUT', body: d });
        S.abre = `m${S.editMov.id}`; await cargar();
        toast(r.cambios.length ? `${S.vender ? 'Venta guardada' : 'Corregido'}. ${saldoTxt()}` : 'No hubo cambios.', 7000);
      } else {
        const r = await api('/api/movimientos', { method: 'POST', body: d });
        S.abre = `m${r.movimiento.id}`; await cargar();
        toast(`${d.tipo === 'gasto' ? 'Gasto' : 'Compra'} guardado. ${saldoTxt()}`, 7000);
      }
      S.vista = d.tipo === 'gasto' ? 'gastos' : 'compras'; S.editMov = null; S.vender = false; render(); window.scrollTo(0, 0);
    } catch (x) { err.textContent = x.message; btn.disabled = false; }
  }
  if (f.id === 'fev') {
    const err = $('#everr'), d = { titulo: f.titulo.value, fecha: f.fecha.value, hora: f.hora.value, asistentes: f.asistentes.value, notas: f.notas.value };
    try {
      btn.disabled = true; err.textContent = '';
      if (S.editEv) {
        const r = await api(`/api/eventos?id=${S.editEv.id}`, { method: 'PUT', body: d });
        S.abre = `e${S.editEv.id}`; toast(r.cambios.length ? 'Evento corregido.' : 'No hubo cambios.');
      } else {
        const r = await api('/api/eventos', { method: 'POST', body: d });
        S.abre = `e${r.evento.id}`; toast('Evento guardado. Ya sale en la Agenda.');
      }
      S.editEv = null; S.vista = 'eventos'; await cargar(); window.scrollTo(0, 0);
    } catch (x) { err.textContent = x.message; btn.disabled = false; }
  }
  if (f.classList.contains('fsis')) {
    const id = Number(f.dataset.id), kind = f.dataset.kind, campo = f.dataset.campo, numero = f.numero.value;
    try {
      btn.disabled = true;
      if (kind === 't') await api(`/api/trabajos?id=${id}`, { method: 'PATCH', body: { accion: 'compra_daniel', numero } });
      else await api(`/api/movimientos?id=${id}`, { method: 'PATCH', body: { accion: 'sistema', campo, numero } });
      await cargar(); toast('✅ Número guardado. Ya quedó en el sistema Pintuley.', 6000);
    } catch (x) { toast(x.message); btn.disabled = false; }
  }
  if (f.classList.contains('fcobro')) {
    const id = Number(f.dataset.id), kind = f.dataset.kind;
    try {
      btn.disabled = true;
      const body = { accion: 'cobro', fecha: f.fecha.value, a: f.elements.a.value };
      if (kind === 't') Object.assign(body, { monto: digitos(f.monto.value), forma: f.elements.forma?.value, ref: f.elements.ref?.value });
      await api(`/api/${kind === 't' ? 'trabajos' : 'movimientos'}?id=${id}`, { method: 'PATCH', body });
      S.cobrando = null; await cargar(); toast(`💰 Pago del cliente guardado. ${saldoTxt()}`, 7000);
    } catch (x) { toast(x.message); btn.disabled = false; }
  }
  if (f.classList.contains('paso') && f.dataset.paso === 'credito') {
    const id = Number(f.dataset.id), t = S.datos.trabajos.find(x => x.id === id), dias = digitos(f.credito_dias.value);
    if (!dias) return toast('Escribe a cuántos días o toca un botón.');
    try {
      btn.disabled = true;
      const saldo = Math.max(0, t.valor_total - abonado(t));
      await api(`/api/trabajos?id=${id}`, { method: 'PUT', body: {
        etapa: 'instalado', fecha: hechoPend(t)?.dia || hoy(), hora: t.hora || '', cliente: t.cliente, ubicacion: t.ubicacion, tipo: t.tipo, trabajo: t.trabajo,
        valor_total: t.valor_total, pagos: t.pagos || [], saldo_cliente: saldo, credito_dias: dias, deuda_manual: null, deuda_nota: t.deuda_nota || '', notas: t.notas || '',
        motivo: 'Se dejó a crédito', parte_daniel_manual: t.utilidad_manual ? t.parte_daniel : null } });
      S.abre = `t${id}`; await cargar(); toast(`Quedó a crédito a ${dias} días. Lo ves en "Por cobrar".`, 7000);
    } catch (x) { toast(x.message); btn.disabled = false; }
    return;
  }
  if (f.classList.contains('paso')) {
    const id = Number(f.dataset.id), paso = f.dataset.paso;
    try {
      if (paso === 'reprogramar' && !f.elements.motivo.value) return toast('Toca por qué se cambia la fecha.');
      btn.disabled = true;
      const body = { accion: paso };
      for (const k of ['fecha', 'factura_num', 'num_compra_daniel', 'motivo', 'nota', 'a', 'forma', 'ref']) if (f.elements[k]) body[k] = f.elements[k].value;
      if (f.elements.monto) body.monto = digitos(f.elements.monto.value);
      await api(`/api/trabajos?id=${id}`, { method: 'PATCH', body });
      S.abre = `t${id}`; await cargar();
      toast({ abono: 'Abono guardado.', reprogramar: 'Fecha cambiada. Queda guardado el motivo.', facturar: '🔋 Facturado (75%).', cargar: `🔋 Cargado al 100%. ${saldoTxt()}` }[paso], 7000);
    } catch (x) { toast(x.message); btn.disabled = false; }
  }
  if (f.classList.contains('agno')) {
    if (!f.elements.motivo.value) return toast('Toca por qué no se hizo.');
    try {
      btn.disabled = true;
      await api('/api/agenda', { method: 'POST', body: { accion: 'no_hecho', trabajo_id: Number(f.dataset.id), dia: f.dataset.dia, motivo: f.elements.motivo.value, fecha_nueva: f.fecha_nueva.value, nota: f.nota.value } });
      S.cierre = null; await cargar(); toast(`❌ Guardado. Pasa al ${fechaCO(f.fecha_nueva.value)}.`, 6000);
    } catch (x) { toast(x.message); btn.disabled = false; }
  }
  if (f.classList.contains('agplazo')) {
    try {
      btn.disabled = true;
      const n = Number(f.dias.value || 1), fe = f.fecha.value;
      await api('/api/agenda', { method: 'POST', body: { accion: 'plazo', trabajo_id: Number(f.dataset.id), fecha: fe, fecha_limite: n > 1 ? masDias(fe, n - 1) : null, nota: f.nota.value } });
      S.plazo = null; S.agDia = fe; await cargar(); toast(n > 1 ? `🗓 Plazo guardado: del ${fechaCO(fe)} al ${fechaCO(masDias(fe, n - 1))}.` : `🗓 Guardado para el ${fechaCO(fe)}.`, 6000);
    } catch (x) { toast(x.message); btn.disabled = false; }
  }
  if (f.classList.contains('agnota')) {
    try {
      btn.disabled = true;
      await api('/api/agenda', { method: 'POST', body: { accion: 'nota', trabajo_id: Number(f.dataset.id), nota: f.nota.value } });
      S.abre = `t${f.dataset.id}`; await cargar(); toast('📝 Nota guardada.');
    } catch (x) { toast(x.message); btn.disabled = false; }
  }
  if (f.id === 'fusuario') {
    const err = $('#uerr');
    try {
      btn.disabled = true;
      const r = await api('/api/usuarios', { method: 'POST', body: {
        nombre: f.nombre.value, celular: f.celular.value.replace(/\D/g, ''), pin: f.pin.value || null, rol: f.rol.value,
        activo: S.editUsuario ? f.activo.checked : true } });
      toast(S.editUsuario ? `Cambios guardados: ${r.cambios.map(c => c.campo).join(', ') || 'ninguno'}.` : `Usuario ${f.nombre.value} creado.`);
      S.editUsuario = null; S.usuarios = null; render();
    } catch (x) { err.textContent = x.message; btn.disabled = false; }
  }
  if (f.id === 'fcruce') {
    const err = $('#cruerr');
    try {
      btn.disabled = true;
      await api('/api/cruces', { method: 'POST', body: { fecha: f.fecha.value, nota: f.nota.value, neto: estado().neto } });
      S.cruzando = false; await cargar(); toast(`Cuentas cruzadas. ${saldoTxt()}`, 7000);
    } catch (x) { err.textContent = x.message; btn.disabled = false; }
  }
  if (f.id === 'fcuadre') {
    const err = $('#cerr');
    try {
      btn.disabled = true;
      await api('/api/cuadres', { method: 'POST', body: { fecha: f.fecha.value, quien_paga: f.quien_paga.value, monto: digitos(f.monto.value), nota: f.nota.value } });
      await cargar(); toast(`Pago registrado. ${saldoTxt()}`, 7000);
    } catch (x) { err.textContent = x.message; btn.disabled = false; }
  }
});

// Refresca cada 30 s para que todos vean lo mismo.
// Si alguien está escribiendo en un formulario, se actualizan los datos pero no se borra lo escrito.
setInterval(() => { if (S.token && document.visibilityState === 'visible' && S.vista !== 'nuevo') cargar(true); }, 30000);
document.addEventListener('visibilitychange', () => { if (S.token && document.visibilityState === 'visible') cargar(true); });

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');
render();
if (S.token) cargar();
