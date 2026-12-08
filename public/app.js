import { calcular, pesos, fechaCO, resumen, pagoTxt, utilTxt } from './calc.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hoy = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const digitos = v => Number(String(v ?? '').replace(/\D/g, '')) || 0;
const fmtInput = v => { const n = digitos(v); return n ? n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.') : ''; };
const PUEDE = { registrar: ['registra', 'ingeniero', 'admin'], facturar: ['factura', 'registra', 'admin'], usuarios: ['admin'] };
const ROLES = { registra: 'Registra trabajos', ingeniero: 'Ingeniero (registra y corrige)', factura: 'Solo ve y marca facturado', admin: 'Administrador (todo, y maneja usuarios)' };

const S = {
  token: localStorage.getItem('tok'),
  usuario: JSON.parse(localStorage.getItem('usr') || 'null'),
  vista: 'tablero', etapaForm: 'instalado', indMes: 0, instalar: false, datos: null, usuarios: null, editUsuario: null, abierto: null, editando: null,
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

function cuentas() {
  const tr = S.datos.trabajos.filter(t => t.etapa !== 'aprobado' && enRango(t.fecha));
  const cu = S.datos.cuadres.filter(c => enRango(c.fecha));
  const sum = (arr, k) => arr.reduce((s, x) => s + Number(x[k] || 0), 0);
  const danielDebe = sum(tr, 'daniel_debe'), pintuleyDebe = sum(tr, 'pintuley_debe');
  const pagoDaniel = sum(cu.filter(c => c.quien_paga === 'Daniel'), 'monto');
  const pagoPintuley = sum(cu.filter(c => c.quien_paga === 'Pintuley'), 'monto');
  return {
    tr, cu, total: sum(tr, 'valor_total'), utilidad: sum(tr, 'utilidad'), parte: sum(tr, 'parte_daniel'),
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

function nav() {
  const b = (v, i, t, cls = '') => `<button class="${cls}" data-vista="${v}" ${S.vista === v ? 'aria-current="page"' : ''}><span class="i">${i}</span>${t}</button>`;
  return `<nav class="tabs" style="grid-template-columns:repeat(${3 + puede('registrar') + puede('usuarios')},1fr)">${b('tablero', '▦', 'Tablero')}${puede('registrar') ? b('nuevo', '+', 'Registrar', 'new') : ''}${b('cuadres', '⇄', 'Cuadres')}${b('historial', '⟲', 'Cambios')}${puede('usuarios') ? b('usuarios', '⚙', 'Ajustes') : ''}</nav>`;
}

function header() {
  return `<header class="top"><div class="brand"><img src="/logo.png" alt="Pintu EV" class="logo">Pintu EV</div>
    <div class="me">${esc(S.usuario.nombre)} · <button class="sm ghost" data-acc="menu">Cuenta</button></div></header>`;
}

function filtroHtml() {
  const f = S.filtro;
  const c = (m, t) => `<button class="chip" data-filtro="${m}" aria-pressed="${f.modo === m}">${t}</button>`;
  return `<div class="filtro">${c('todo', 'Todo')}${c('semana', 'Esta semana')}${c('mes', 'Este mes')}${c('mespasado', 'Mes pasado')}${c('rango', 'Fechas…')}</div>
  ${f.modo === 'rango' ? `<div class="grid2"><label>Desde<input type="date" id="fdesde" value="${f.desde}"></label><label>Hasta<input type="date" id="fhasta" value="${f.hasta}"></label></div>` : ''}`;
}

function vTablero() {
  if (!S.datos) return `<div class="wrap"><div class="empty">Cargando…</div></div>`;
  const k = cuentas();
  const quien = k.neto > 0 ? 'Daniel le debe a Pintuley' : k.neto < 0 ? 'Pintuley le debe a Daniel' : 'Están a paz y salvo';
  return `
  <section class="hero">
    <div class="lab">Saldo neto con Daniel${S.filtro.modo === 'todo' ? '' : ' (periodo filtrado)'}</div>
    <div class="big num ${k.neto < 0 ? 'neg' : ''}">${pesos(Math.abs(k.neto))}</div>
    <div class="dir">${quien}</div>
    <div class="sub">Daniel debe por trabajos ${pesos(k.danielDebe)} · Pintuley debe por trabajos ${pesos(k.pintuleyDebe)}
    ${k.pagoDaniel || k.pagoPintuley ? `<br>Cuadres: Daniel pagó ${pesos(k.pagoDaniel)} · Pintuley pagó ${pesos(k.pagoPintuley)}` : ''}</div>
  </section>
  <div class="wrap">
    ${k.porDefinir.length ? `<div class="alert">⚠ ${k.porDefinir.length} trabajo(s) con deuda por definir: no suman al saldo hasta que David diga cómo queda.</div>` : ''}
    <div class="kpis">
      <div class="kpi"><div class="k">Total cobrado</div><div class="v num">${pesos(k.total)}</div></div>
      <div class="kpi"><div class="k">Utilidad Pintuley</div><div class="v num">${pesos(k.utilidad)}</div></div>
      <div class="kpi"><div class="k">Parte de Daniel</div><div class="v num">${pesos(k.parte)}</div></div>
    </div>
    ${porHacerHtml()}
    ${filtroHtml()}
    <h2>Trabajos <span class="mut small">(${k.tr.length} · ${k.pendFact} sin facturar)</span></h2>
    ${k.tr.length ? k.tr.map(cardTrabajo).join('') : `<div class="empty">No hay trabajos en estas fechas.</div>`}
  </div>`;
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

function porHacerHtml() {
  const ph = S.datos.trabajos.filter(t => t.etapa === 'aprobado').sort((a, b) => a.fecha.localeCompare(b.fecha));
  if (!ph.length) return '';
  return `<h2>⚡ Por hacer <span class="mut small">(${ph.length})</span></h2>${ph.map(cardTrabajo).join('')}`;
}

function accionesEtapa(t) {
  const id = t.id, deuda = t.daniel_debe ? `Daniel le paga a Pintuley ${pesos(t.daniel_debe)}` : t.pintuley_debe ? `Pintuley le paga a Daniel ${pesos(t.pintuley_debe)}` : 'No hay plata que pasar';
  if (t.etapa === 'aprobado') return `
    ${puede('registrar') ? `<button class="sm pri" data-acc="instalar" data-id="${id}">⚡ Ya se instaló (50%)</button>` : ''}
    ${puede('registrar') ? `<form class="paso" id="fpaso" data-paso="abono" data-id="${id}"><label>+ Abono (lo que falta: ${pesos(Math.max(0, t.valor_total - abonado(t)))})<input name="monto" inputmode="numeric" data-dinero placeholder="$" required></label>
      ${chipsQuien()}${formaHtml()}<label>Fecha del abono<input type="date" name="fecha" value="${hoy()}" required></label>
      <button class="sm">Guardar abono</button></form>` : ''}
    ${puede('registrar') ? `<form class="paso" id="fpaso2" data-paso="reprogramar" data-id="${id}"><label>Cambiar la fecha en que toca ir<input type="date" name="fecha" value="${t.fecha}" required></label>
      <input type="hidden" name="motivo" value=""><div class="quien"><span class="mut small">¿Por qué?</span>${MOTIVOS.map(m => `<button type="button" class="chip" data-acc="elegir" data-campo="motivo" data-q="${m}" aria-pressed="false">${m}</button>`).join('')}</div>
      <label>Nota (opcional)<input name="nota" autocomplete="off" placeholder="Ej: el cliente no estaba"></label>
      <button class="sm ghost">Cambiar fecha</button></form>` : ''}`;
  if (t.etapa === 'instalado') return puede('facturar') ? `<form class="paso" id="fpaso" data-paso="facturar" data-id="${id}">
      <label>Número de factura de Pintuley (valor ${pesos(t.valor_total)})<input name="factura_num" required autocomplete="off" placeholder="Ej: FE-1234"></label>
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
  if (t.deuda_tipo === 'por_definir') return '<span class="tag w">Deuda por definir</span>';
  const p = [];
  if (t.daniel_debe) p.push(`<span class="tag v">Daniel debe ${pesos(t.daniel_debe)}</span>`);
  if (t.pintuley_debe) p.push(`<span class="tag b">Pintuley debe ${pesos(t.pintuley_debe)}</span>`);
  return p.join('') || '<span class="tag m">Sin deuda</span>';
}

function cardTrabajo(t) {
  const ab = S.abierto === t.id;
  const hist = S.datos.historial.filter(h => h.tabla === 'trabajos' && h.registro_id === t.id);
  return `<article class="card job" data-abrir="${t.id}">
    <div class="l1"><div class="cli">${esc(t.cliente)}</div><div class="tot num">${pesos(t.valor_total)}</div></div>
    <div class="l2">${t.etapa === 'aprobado' ? `<b class="${t.fecha < hoy() ? 'atras' : ''}">Toca ir: ${fechaCO(t.fecha)}</b>` : fechaCO(t.fecha)} · ${esc(t.ubicacion)}${t.tipo ? ` · ${esc(t.tipo)}` : ''}</div>
    <div class="l3">${bateria(t)}${t.etapa === 'aprobado' ? abonadoTxt(t) : ''}${reprog(t).length ? `<span class="tag w">Reprogramado ${reprog(t).length} ${reprog(t).length === 1 ? 'vez' : 'veces'}</span>` : ''}
      ${t.etapa === 'aprobado' || t.etapa === 'cargado' ? '' : deudaTxt(t)}${t.saldo_cliente ? `<span class="tag w">Cliente debe ${pesos(t.saldo_cliente)}</span>` : ''}</div>
    ${ab ? `<div class="det" data-stop>
      <table>
        <tr><td>Trabajo</td><td>${esc([t.tipo, t.trabajo].filter(Boolean).join(' – ') || '—')}</td></tr>
        <tr><td>${t.etapa === 'aprobado' ? 'Valor cotizado' : 'Valor total'}</td><td class="num">${pesos(t.valor_total)}</td></tr>
        <tr><td>Utilidad Pintuley (${t.utilidad_manual ? 'manual' : t.pct_utilidad + '%'})</td><td class="num">${pesos(t.utilidad)}</td></tr>
        <tr><td>Parte de Daniel</td><td class="num">${pesos(t.parte_daniel)}</td></tr>
        <tr><td>${t.etapa === 'aprobado' ? 'Abonos' : 'Pagos'}</td><td>${(t.pagos || []).map((p, i) => `${esc(pagoTxt(p))}${p.fecha ? ` <span class="mut">· ${fechaCO(p.fecha)}</span>` : ''}${t.etapa === 'aprobado' && puede('registrar') ? ` <button class="sm ghost x" data-acc="quitarabono" data-id="${t.id}" data-i="${i}" aria-label="Quitar abono">✕</button>` : ''}`).join('<br>') || '—'}</td></tr>
        ${reprog(t).length ? `<tr><td>Cambios de fecha</td><td>${reprog(t).map(r => `${fechaCO(r.fecha_antes)} → ${fechaCO(r.fecha_nueva)} · <b>${esc(r.motivo)}</b>${r.nota ? ` (${esc(r.nota)})` : ''} · ${esc(r.usuario)}`).join('<br>')}</td></tr>` : ''}
        ${t.etapa === 'aprobado' ? `<tr><td>Falta por pagar</td><td class="num">${pesos(Math.max(0, t.valor_total - abonado(t)))}</td></tr>` : `<tr><td>Saldo del cliente</td><td class="num">${pesos(t.saldo_cliente)}</td></tr>`}
        ${t.deuda_nota ? `<tr><td>Nota de deuda</td><td>${esc(t.deuda_nota)}</td></tr>` : ''}
        ${t.notas ? `<tr><td>Notas</td><td>${esc(t.notas)}</td></tr>` : ''}
        ${t.fecha_programada && t.etapa !== 'aprobado' ? `<tr><td>Fecha programada</td><td>${fechaCO(t.fecha_programada)}</td></tr>` : ''}
        ${t.factura_num ? `<tr><td>Factura Pintuley</td><td>${esc(t.factura_num)} · ${fechaCO(t.facturado_en)} · ${esc(t.facturado_por)}</td></tr>` : ''}
        ${t.cargado_en ? `<tr><td>Cuadrado con Daniel</td><td>${fechaCO(t.cargado_en)} · ${esc(t.cargado_por)}</td></tr>` : ''}
        <tr><td>Registró</td><td>${esc(t.creado_por)}${t.actualizado_por ? ` · último cambio: ${esc(t.actualizado_por)}` : ''}</td></tr>
      </table>
      <div class="pasos">${accionesEtapa(t)}</div>
      <pre>${esc(resumen(t))}</pre>
      <div class="acts">
        <button class="sm" data-acc="copiar" data-id="${t.id}">Copiar resumen</button>
        <button class="sm" data-acc="wa" data-id="${t.id}">WhatsApp</button>
        ${puede('registrar') ? `<button class="sm ghost" data-acc="editar" data-id="${t.id}">Corregir</button><button class="sm dan" data-acc="borrar" data-id="${t.id}">Borrar</button>` : ''}
      </div>
      ${hist.length ? `<h3 style="margin-top:14px;font-size:15px">Cambios</h3>${listaHist(hist)}` : ''}
    </div>` : ''}
  </article>`;
}

function listaHist(hs) {
  const f = s => new Date(s).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' });
  const nombre = h => {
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

function vCuadres() {
  if (!S.datos) return '';
  const k = cuentas();
  return `<div class="wrap">
    <h2>Pagos entre Daniel y Pintuley</h2>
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
      ${puede('registrar') ? `<div class="acts"><button class="sm dan" data-acc="borrarcuadre" data-id="${c.id}">Borrar</button></div>` : ''}</div>`).join('')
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
  const porMotivo = MOTIVOS.map(m => [m, rps.filter(r => r.motivo === m).length]).filter(x => x[1]);
  const nombreMes = d.toLocaleDateString('es-CO', { month: 'long', year: 'numeric' });
  const k = (t, v) => `<div class="kpi"><div class="k">${t}</div><div class="v num">${v}</div></div>`;
  return `<h2>Números de ${nombreMes}</h2>
    <div class="filtro"><button class="chip" data-acc="indmes" data-q="0" aria-pressed="${S.indMes === 0}">Este mes</button><button class="chip" data-acc="indmes" data-q="1" aria-pressed="${S.indMes === 1}">Mes pasado</button></div>
    <div class="kpis">${k('Aprobados', aprob)}${k('Instalados', inst.length)}${k('Cambios de fecha', rps.length)}</div>
    <div class="card small">${porMotivo.length ? `<b>Cambios de fecha por:</b> ${porMotivo.map(([m, n]) => `${m} ${n}`).join(' · ')}` : 'Sin cambios de fecha en este mes.'}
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
      ${formaHtml(p.forma, p.ref)}</div>`;
// Efectivo o banco; si es banco, la referencia. Sirve en pagos y abonos.
function formaHtml(forma = 'Banco', ref = '') {
  return `<div class="forma"><input type="hidden" data-pforma name="forma" value="${esc(forma)}">
    <div class="quien"><span class="mut small">¿Cómo pagó?</span>${['Banco', 'Efectivo'].map(x => `<button type="button" class="chip" data-acc="forma" data-q="${x}" aria-pressed="${x === forma}">${x === 'Banco' ? '🏦 Banco' : '💵 Efectivo'}</button>`).join('')}</div>
    <input data-pref name="ref" value="${esc(ref)}" placeholder="Referencia de la transferencia" autocomplete="off" ${forma === 'Banco' ? '' : 'hidden'}></div>`;
}

function vForm() {
  const t = S.editando || { fecha: hoy(), pagos: [{ monto: '', a: 'Daniel' }], saldo_cliente: 0 };
  const aprob = S.editando ? (t.etapa === 'aprobado' && !S.instalar) : S.etapaForm === 'aprobado';
  const titulo = S.instalar ? `⚡ Ya se instaló: ${esc(t.cliente)}` : S.editando ? `Corregir: ${esc(t.cliente)}` : 'Registrar trabajo';
  const pagos = (t.pagos?.length ? t.pagos : [{ monto: '', a: 'Daniel' }]);
  return `<div class="wrap"><h2>${titulo}</h2>
  <form id="ftrabajo">
    <input type="hidden" name="etapa" value="${aprob ? 'aprobado' : 'instalado'}">
    ${S.editando ? '' : `<div class="tipos etapas">
      <button type="button" class="chip" data-acc="etapaform" data-q="aprobado" aria-pressed="${aprob}">🔋 25% Por hacer (aprobado)</button>
      <button type="button" class="chip" data-acc="etapaform" data-q="instalado" aria-pressed="${!aprob}">🔋 50% Ya instalado</button></div>`}
    <label>Cliente<input name="cliente" value="${esc(t.cliente)}" list="l-cliente" required autocomplete="off" placeholder="Escribe y elige"></label>
    <label>Barrio y ciudad<input name="ubicacion" value="${esc(t.ubicacion)}" list="l-ubicacion" placeholder="Ej: Los Colores, Medellín" required autocomplete="off"></label>
    <label><span id="lfecha">${aprob ? 'Fecha en que toca ir' : 'Fecha en que se hizo'}</span><input type="date" name="fecha" value="${t.fecha}" required ${S.editando && aprob ? 'readonly title="Usa Cambiar fecha en la tarjeta"' : ''}></label>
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
    <div id="calc"></div>
    <div id="manual" hidden>
      <div class="alert">Este trabajo tiene saldo pendiente o pagos repartidos. Pregúntale a David cómo queda la deuda y escríbelo aquí. Si aún no se sabe, déjalo vacío y queda "por definir".</div>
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
  const pagos = [...f.querySelectorAll('.pago')].map(r => ({ monto: digitos($('[data-pmonto]', r).value), a: $('[data-pa]', r).value, fecha: $('[data-pfecha]', r)?.value || undefined, forma: $('[data-pforma]', r)?.value, ref: $('[data-pref]', r)?.value }))
    .filter(p => p.monto > 0);
  const md = v('m_daniel'), mp = v('m_pintuley');
  return {
    etapa: v('etapa'), fecha: v('fecha'), cliente: v('cliente'), ubicacion: v('ubicacion'), tipo: v('tipo'), trabajo: v('trabajo'),
    valor_total: digitos(v('valor_total')), pagos, saldo_cliente: digitos(v('saldo_cliente')),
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
  const v = { tablero: vTablero, nuevo: vForm, cuadres: vCuadres, historial: vHistorial, usuarios: vUsuarios }[S.vista] || vTablero;
  app.innerHTML = header() + v() + nav();
  if (S.vista === 'nuevo') actualizarCalc();
}

/* ---------- EVENTOS ---------- */
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-vista],[data-filtro],[data-acc],[data-abrir]');
  if (!el) return;
  if (el.dataset.vista) {
    if (el.dataset.vista === 'nuevo') { S.editando = null; S.instalar = false; }
    if (el.dataset.vista === 'usuarios') { S.usuarios = null; S.editUsuario = null; }
    S.vista = el.dataset.vista; render(); window.scrollTo(0, 0); return;
  }
  if (el.dataset.filtro) { S.filtro.modo = el.dataset.filtro; render(); return; }
  if (el.dataset.abrir) {
    if (e.target.closest('[data-stop]')) return;
    const id = Number(el.dataset.abrir); S.abierto = S.abierto === id ? null : id; render(); return;
  }
  const acc = el.dataset.acc, id = Number(el.dataset.id);
  const t = S.datos?.trabajos.find(x => x.id === id);
  try {
    if (acc === 'menu') return menuCuenta();
    if (acc === 'copiar') { await navigator.clipboard.writeText(resumen(t)); toast('Resumen copiado. Pégalo a Juan.'); }
    if (acc === 'wa') window.open(`https://wa.me/?text=${encodeURIComponent(resumen(t))}`, '_blank');
    if (acc === 'editar') { S.editando = structuredClone(t); S.instalar = false; S.vista = 'nuevo'; render(); window.scrollTo(0, 0); }
    if (acc === 'instalar') {
      S.editando = { ...structuredClone(t), fecha: hoy(), pagos: t.pagos?.length ? structuredClone(t.pagos) : [{ monto: '', a: 'Daniel' }], saldo_cliente: 0 };
      S.instalar = true; S.vista = 'nuevo'; render(); window.scrollTo(0, 0);
    }
    if (acc === 'etapaform') {
      const f = $('#ftrabajo'), ap = el.dataset.q === 'aprobado';
      S.etapaForm = el.dataset.q; f.etapa.value = el.dataset.q;
      f.querySelectorAll('[data-acc=etapaform]').forEach(b => b.setAttribute('aria-pressed', b === el));
      $('#seccionpagos').hidden = ap;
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
      S.abierto = null; await cargar(); toast(`Borrado por ${S.usuario.nombre}. ${saldoTxt()}`, 7000);
    }
    if (acc === 'borrarcuadre') {
      const motivo = prompt('¿Borrar este pago entre cuentas? Escribe el motivo:');
      if (motivo === null) return;
      await api(`/api/cuadres?id=${id}&motivo=${encodeURIComponent(motivo)}`, { method: 'DELETE' });
      await cargar(); toast(`Pago borrado. ${saldoTxt()}`, 7000);
    }
    if (acc === 'editarusuario') { S.editUsuario = S.usuarios.find(x => x.nombre === el.dataset.nombre); render(); window.scrollTo(0, 0); }
    if (acc === 'cancelarusuario') { S.editUsuario = null; render(); }
    if (acc === 'cancelar') { S.editando = null; S.instalar = false; S.vista = 'tablero'; render(); }
    if (acc === 'agregarpago') { $('#pagos').insertAdjacentHTML('beforeend', filaPago()); S.sucio = true; actualizarCalc(); }
    if (acc === 'forma') {
      const box = el.closest('.forma');
      $('[data-pforma]', box).value = el.dataset.q;
      box.querySelectorAll('[data-acc=forma]').forEach(b => b.setAttribute('aria-pressed', b === el));
      $('[data-pref]', box).hidden = el.dataset.q !== 'Banco';
      if (el.dataset.q === 'Banco') $('[data-pref]', box).focus();
      S.sucio = true;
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
      S.sucio = true;
    }
    if (acc === 'quitarabono') {
      const p = t.pagos[Number(el.dataset.i)];
      const motivo = prompt(`¿Quitar el abono de ${pesos(p.monto)} a ${p.a}? Escribe el motivo:`);
      if (motivo === null) return;
      await api(`/api/trabajos?id=${id}`, { method: 'PATCH', body: { accion: 'quitarabono', i: Number(el.dataset.i), motivo } });
      S.abierto = id; await cargar(); toast('Abono quitado.');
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
  if (e.target.id === 'fdesde') { S.filtro.desde = e.target.value; render(); }
  if (e.target.id === 'fhasta') { S.filtro.hasta = e.target.value; render(); }
});
document.addEventListener('change', e => { if (e.target.closest('form') && !['fdesde', 'fhasta'].includes(e.target.id)) S.sucio = true; if (e.target.closest('#ftrabajo')) actualizarCalc(); });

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
      S.vista = 'tablero'; render(); cargar();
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
        S.abierto = S.editando.id;
      } else {
        const r = await api('/api/trabajos', { method: 'POST', body: d });
        await cargar(); S.abierto = r.trabajo.id;
        toast(d.etapa === 'aprobado' ? '🔋 Guardado en Por hacer (25%).' : `Trabajo guardado. ${saldoTxt()}`, 7000);
      }
      S.editando = null; S.instalar = false; S.vista = 'tablero'; render(); window.scrollTo(0, 0);
    } catch (x) { err.textContent = x.message; btn.disabled = false; }
  }
  if (f.classList.contains('paso')) {
    const id = Number(f.dataset.id), paso = f.dataset.paso;
    try {
      if (paso === 'reprogramar' && !f.elements.motivo.value) return toast('Toca por qué se cambia la fecha.');
      btn.disabled = true;
      const body = { accion: paso };
      for (const k of ['fecha', 'factura_num', 'motivo', 'nota', 'a', 'forma', 'ref']) if (f.elements[k]) body[k] = f.elements[k].value;
      if (f.elements.monto) body.monto = digitos(f.elements.monto.value);
      await api(`/api/trabajos?id=${id}`, { method: 'PATCH', body });
      S.abierto = id; await cargar();
      toast({ abono: 'Abono guardado.', reprogramar: 'Fecha cambiada. Queda guardado el motivo.', facturar: '🔋 Facturado (75%).', cargar: `🔋 Cargado al 100%. ${saldoTxt()}` }[paso], 7000);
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
