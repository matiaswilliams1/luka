// Guía de inicio: bienvenida corta que deja Luka$ lista (módulos, cuentas, negocios y gastos fijos).
// Nada se guarda hasta «Terminar». Se puede repetir desde Ajustes y «Más» (precarga lo que ya existe).
import * as store from '../data/store.js';
import { MODULOS_ACTIVABLES, NEGOCIOS_GUIA, modulosEfectivos } from '../data/esquema.js';
import { registrarPantalla } from '../ui/router.js';
import { html, montar, delegar, boton, celebrar, toast, abrirHoja, confirmar, $, $$ } from '../ui/ui.js';
import { saldoCuenta } from '../core/capital.js';
import { revisarPesos, formatoPesos } from '../core/dinero.js';
import { hoy } from '../core/fechas.js';
import { normalizarNombre } from '../core/nota.js';
import { PERFILES_GUIA, CATEGORIAS_PERFIL, categoriasACrear, perfilDeGuia, perfilesDeGuia, perfilesDe, resumenPerfil, queCambia, usaNegocios, trabajaPorCuentaPropia, TIPOS_NEGOCIO, alternarTipo, negociosDeTipos } from '../core/perfil.js';
import { ofrecerRecordatorio } from '../ui/recordatorios.js';
import { pausa } from './cuentas.js';
import { normalizarRecurrente, validarRecurrente, fechaEsteMes } from '../core/recurrentes.js';

const OPCIONES = [
  { id: 'prestamos', emoji: '💸', texto: 'Presto plata' },
  { id: 'compraventa', emoji: '🛒', texto: 'Compro y vendo' },
  { id: 'servicios', emoji: '💼', texto: 'Presto servicios', sub: 'abogado, diseñador, técnico…' },
  { id: 'comisiones', emoji: '🤝', texto: 'Gano comisiones o refiero clientes' },
  { id: 'deudas', emoji: '🧾', texto: 'Tengo deudas' },
  { id: 'tarjetas', emoji: '💳', texto: 'Uso tarjetas de crédito' },
  { id: 'metas', emoji: '🎯', texto: 'Quiero ahorrar para una meta' },
];

const SUGERIDAS = [
  { nombre: 'Efectivo', tipo: 'efectivo', emoji: '💵' },
  { nombre: 'Nequi', tipo: 'nequi', emoji: '📱' },
  { nombre: 'Nubank', tipo: 'nubank', emoji: '💜' },
  { nombre: 'Banco', tipo: 'banco', emoji: '🏦' },
];

const FIJOS = [
  { emoji: '🏠', nombre: 'Arriendo', categoriaId: 'cat-arriendo' },
  { emoji: '💡', nombre: 'Servicios públicos', categoriaId: 'cat-servicios' },
  { emoji: '📱', nombre: 'Celular', categoriaId: 'cat-celular' },
  { emoji: '📺', nombre: 'Suscripciones', categoriaId: 'cat-suscripciones' },
  { emoji: '🛡️', nombre: 'Seguridad social', categoriaId: 'cat-seguridad-social' },
];

const PASOS_TOTAL = 6;
const PASOS = PASOS_TOTAL; // 0 qué negocio · 1 lo personal · 2 cuentas · 3 negocios · 4 fijos · 5 listo
const TIPOS = [['efectivo', 'Efectivo'], ['nequi', 'Nequi'], ['nubank', 'Nubank'], ['banco', 'Banco'], ['inversion', 'Inversión'], ['otra', 'Otra']];

// Primera fecha ≥ hoy que cae en ese día del mes (si el mes no tiene ese día, se pasa al siguiente: así la serie no se corre).
export function proximaConDia(dia, h) {
  let [y, m] = h.split('-').map(Number);
  for (let i = 0; i < 14; i++) {
    const ultimo = new Date(Date.UTC(y, m, 0)).getUTCDate();
    if (dia <= ultimo) {
      const f = `${y}-${String(m).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
      if (f >= h) return f;
    }
    m++; if (m > 12) { m = 1; y++; }
  }
  return h;
}

// «El 15 y a fin de mes»: el próximo 15 o último día del mes, contando hoy.
export function proximaQuincena(h) {
  const [y, m, d] = h.split('-').map(Number);
  return `${h.slice(0, 7)}-${d <= 15 ? 15 : new Date(Date.UTC(y, m, 0)).getUTCDate()}`;
}

// Id fijo por nombre: la misma cuenta creada en dos celulares es una sola al unirlos.
export const idCuentaGuia = (nombre) => `cta-guia-${normalizarNombre(nombre).replace(/\s+/g, '-')}`;

const esSueldo = (f) => f.tipo === 'ingreso' && f.categoriaId === 'cat-sueldo';
const quincenal = (f) => esSueldo(f) && f.frecuencia === 'dos-al-mes';
const diaValido = (d) => Number.isInteger(d) && d >= 1 && d <= 31;

// Marca en el estado lo que está mal en ese paso (2 cuentas, 4 fijos). true = no se puede seguir.
export function revisarPaso(est, paso) {
  let mal = false;
  if (paso === 2) {
    const vistos = new Set();
    for (const c of est.cuentas) {
      if (!c.activa || c.yaLaTiene) continue;
      const nombre = normalizarNombre(c.nombre.trim() || c.porDefecto || '');
      const yaExiste = !c.creadoId && !!String(c.saldoTexto || '').trim() && est.existentes?.some((x) => normalizarNombre(x.nombre || '') === nombre);
      c.errorRepetida = !!nombre && (vistos.has(nombre) || !!yaExiste);
      vistos.add(nombre);
      c.errorNombre = !!c.extra && !c.nombre.trim() && !!String(c.saldoTexto || '').trim();
      if (c.errorNombre || c.errorRepetida || revisarPesos(c.saldoTexto).aviso) mal = true;
    }
  }
  if (paso === 4) {
    for (const f of est.fijos) {
      // Un «+ Otro» que quedó vacío no cuenta.
      const vacio = !f.fijo && !f.nombre.trim() && !String(f.valorTexto || '').trim() && f.dia == null;
      const revisa = f.activo && !f.ya && !f.recId && !vacio;
      f.errorValor = revisa && !(f.valor > 0);
      f.errorNombre = revisa && !f.nombre.trim();
      f.errorDia = revisa && !quincenal(f) && !diaValido(f.dia);
      f.errorNegocio = revisa && faltaNegocio(f, est);
      if (f.errorValor || f.errorNombre || f.errorDia || f.errorNegocio) mal = true;
    }
  }
  return mal;
}

// ---------- Borrador: recargar o salir a la mitad no pierde nada (solo en este aparato) ----------
const claveBorrador = () => {
  let quien = 'local';
  try { if (localStorage.getItem('luka.modo') === 'google') quien = JSON.parse(localStorage.getItem('luka.sesion'))?.email || 'google'; } catch { /* sin almacenamiento */ }
  return `luka.guia.${quien}`;
};
// Si los módulos cambiaron por otro lado, el borrador ya no vale: no debe pisarlos.
const baseBorrador = () => { const a = store.datos().ajustes || {}; return JSON.stringify([a.modulos, a.perfiles, a.tiposNegocio, a.guia, a.letraGrande]); };
const CONJUNTOS = ['tipos', 'mods', 'modsIni', 'perfiles'];

function guardarBorrador(est) {
  if (!est.tocada && !est.paso) return;
  const { existentes, guardando, ...resto } = est;
  try { localStorage.setItem(claveBorrador(), JSON.stringify({ base: baseBorrador(), est: resto }, (k, v) => (v instanceof Set ? [...v] : v))); } catch { /* sin almacenamiento */ }
}
const borrarBorrador = () => { try { localStorage.removeItem(claveBorrador()); } catch { /* sin almacenamiento */ } };

function recuperarBorrador(est) {
  let b = null;
  try { b = JSON.parse(localStorage.getItem(claveBorrador())); } catch { /* sin borrador */ }
  if (!b?.est || b.base !== baseBorrador()) return est;
  Object.assign(est, b.est);
  for (const k of CONJUNTOS) est[k] = new Set(est[k]);
  const d = store.datos();
  for (const c of est.cuentas) if (!c.extra && !c.creadoId) c.yaLaTiene = est.existentes.some((x) => x.tipo === c.tipo);
  for (const f of est.fijos) if (!f.recId && f.nombre) f.ya = (d.recurrentes || []).some((r) => mismoRec(r, f.tipo, f.nombre));
  return est;
}

const mismoRec = (r, tipo, nombre) => !r.deleted && r.tipo === tipo && normalizarNombre(r.nombre || '') === normalizarNombre(nombre);

function estadoInicial() {
  const d = store.datos();
  const existentes = d.cuentas.filter((c) => !c.archivada);
  const mods = modulosEfectivos(d.ajustes, d);
  const tipos = new Set(d.ajustes?.tiposNegocio || []);
  if (d.ajustes?.perfil === 'tienda') tipos.add('tienda');
  for (const id of perfilesDe(d.ajustes)) if (id === 'conductor' || id === 'domicilios') tipos.add(id);
  const est = {
    paso: 0,
    tipos,
    modsIni: new Set(mods),
    mods: new Set(mods),
    perfiles: new Set(perfilesDe(d.ajustes).filter((id) => PERFILES_GUIA.some((p) => p.id === id))),
    existentes,
    cuentas: SUGERIDAS.map((s, i) => ({
      key: `n${i}`, nombre: '', porDefecto: s.nombre, tipo: s.tipo, emoji: s.emoji, activa: s.tipo === 'efectivo', saldo: null,
      yaLaTiene: existentes.some((c) => c.tipo === s.tipo), creadoId: null,
    })),
    extras: 0,
    negociosExtra: [],
    nombresNegocio: {},
    fijos: FIJOS.map((f, i) => ({ ...f, key: `f${i}`, tipo: 'gasto', activo: false, valor: null, dia: null, fijo: true, recId: null, ya: (d.recurrentes || []).some((r) => mismoRec(r, 'gasto', f.nombre)) })),
    cuentaFijos: '',
    letraGrande: !!d.ajustes?.letraGrande,
    letraTocada: false,
    guardando: false,
  };
  sincronizarFijosPerfil(est);
  return est;
}

// «Tus negocios» no tiene sentido sin actividad de negocio ni negocios ya creados. Quien solo presta tampoco lo ve: el suyo se crea como «Préstamos».
const saltaNegocios = (est) => !['compraventa', 'servicios', 'comisiones'].some((m) => est.mods.has(m)) && !negociosDeTipos([...est.tipos]).some((n) => n.mod !== 'prestamos') && !usaNegocios(store.datos());
const totalPasos = (est) => (saltaNegocios(est) ? PASOS - 1 : PASOS);
const numeroPaso = (est) => (saltaNegocios(est) && est.paso > 3 ? est.paso : est.paso + 1);

// Los fijos de cada perfil marcado (cuota del carro, sueldo, pensión, mesada) se suman a la lista, apagados
// como los demás. Los ingresos van ARRIBA: con ellos se calcula cuánto puedes gastar.
function sincronizarFijosPerfil(est) {
  const d = store.datos();
  const nuevo = (f, key, extra) => ({ tipo: 'gasto', ...f, key, activo: false, valor: null, dia: null, fijo: true, recId: null, ...extra, ya: (d.recurrentes || []).some((r) => mismoRec(r, f.tipo || 'gasto', f.nombre)) });
  est.fijos = est.fijos.filter((f) => !f.deperfil || f.activo || (f.deperfil === 'plan' ? false : est.perfiles.has(f.deperfil)));
  for (const p of PERFILES_GUIA) {
    if (!est.perfiles.has(p.id)) continue;
    p.fijos.forEach((f, i) => {
      const key = `fp-${p.id}-${i}`;
      if (!est.fijos.some((x) => x.key === key)) est.fijos.push(nuevo(f, key, { deperfil: p.id }));
    });
  }
  // Con deudas o tarjetas y ningún ingreso a la vista, se pide el sueldo para el plan.
  const hayIngreso = est.fijos.some((f) => f.tipo === 'ingreso' && f.key !== 'fp-plan-ingreso')
    || (d.recurrentes || []).some((r) => !r.deleted && r.activo !== false && r.tipo === 'ingreso');
  if ((est.mods.has('deudas') || est.mods.has('tarjetas')) && !hayIngreso && !est.fijos.some((f) => f.key === 'fp-plan-ingreso')) {
    est.fijos.push(nuevo({ emoji: '💵', nombre: 'Sueldo o ingreso del mes', categoriaId: 'cat-sueldo', tipo: 'ingreso' }, 'fp-plan-ingreso', { deperfil: 'plan' }));
  }
  est.fijos = [...est.fijos.filter((f) => f.tipo === 'ingreso'), ...est.fijos.filter((f) => f.tipo !== 'ingreso')];
}

// V27: el campo del negocio sale vacío (con el nombre de fábrica como ejemplo) salvo que ya haya algo propio.
export const valorNombreNegocio = (escrito, guardado, defecto) => (typeof escrito === 'string' ? escrito : (guardado && guardado !== defecto ? guardado : ''));

const nombreNegocio = (est, id, porDefecto) => (est.nombresNegocio[id] || '').trim() || store.obtener('negocios', id)?.nombre || porDefecto;

function cuentasOpciones(est) {
  return [
    ...est.existentes.map((c) => ({ valor: c.id, texto: c.nombre })),
    ...est.cuentas.filter((c) => c.activa && !c.yaLaTiene).map((c) => ({ valor: c.key, texto: c.nombre || c.porDefecto || 'Cuenta nueva' })),
  ];
}

// ---------- Vistas de cada paso ----------

const cabeza = (emoji, titulo, texto) => html`
  <div class="n-guia__cabeza">
    <div class="n-guia__emoji" aria-hidden="true">${emoji}</div>
    <h1>${titulo}</h1>
    ${texto ? html`<p class="texto-2">${texto}</p>` : ''}
  </div>`;

const chip = (on, accion, o) => html`
  <button type="button" class="n-chip-grande ${on ? 'n-chip-grande--on' : ''}" aria-pressed="${on ? 'true' : 'false'}" data-accion="${accion}" data-id="${o.id}">
    <span class="n-chip-grande__emoji" aria-hidden="true">${o.emoji}</span>
    <span class="n-chip-grande__texto">${o.texto}${o.sub ? html`<small>${o.sub}</small>` : ''}</span>
  </button>`;

function pasoNegocio(est) {
  return html`
    ${cabeza('👋', '¿Qué negocio tienes?', 'Bienvenido a Luka$. Marca los que sean; todo se puede cambiar después.')}
    <div class="n-guia__opciones">${TIPOS_NEGOCIO.map((o) => chip(est.tipos.has(o.id), 'toggle-tipo', o))}</div>`;
}

// Lo de trabajo ya quedó con la primera pregunta: aquí solo sale si la persona ya lo tenía y ningún botón lo cubre.
const DE_TRABAJO = ['prestamos', 'compraventa', 'servicios'];
const opcionesPersonales = (est) => OPCIONES.filter((o) => !DE_TRABAJO.includes(o.id)
  || (est.modsIni.has(o.id) && !TIPOS_NEGOCIO.some((t) => t.mod === o.id && est.tipos.has(t.id))));

function pasoPersonal(est) {
  return html`
    ${cabeza('🧭', '¿Y en lo personal?', 'Elige todo lo que te sirva. Lo puedes cambiar cuando quieras en Menú › Elegir secciones.')}
    <div class="n-guia__opciones">${opcionesPersonales(est).map((o) => chip(est.mods.has(o.id), 'toggle-modulo', o))}</div>
    <div class="n-guia__subtitulo">¿Y en tu día a día?</div>
    <div class="n-guia__opciones">${PERFILES_GUIA.filter((o) => o.id !== 'conductor' && o.id !== 'domicilios').map((o) => chip(est.perfiles.has(o.id), 'toggle-perfil', o))}</div>
    <p class="campo__ayuda centro">Siempre tendrás cuentas, gastos, ingresos y gastos fijos.</p>`;
}

// Marcar un tipo prende su módulo o perfil; desmarcarlo quita solo lo que ese botón había puesto.
function tocarTipo(est, id) {
  const antes = est.tipos;
  est.tipos = new Set(alternarTipo([...antes], id));
  for (const t of TIPOS_NEGOCIO) {
    const esta = est.tipos.has(t.id);
    if (esta === antes.has(t.id)) continue;
    if (t.perfil) { if (esta) est.perfiles.add(t.perfil); else est.perfiles.delete(t.perfil); }
    if (t.mod && esta) est.mods.add(t.mod);
    else if (t.mod && !est.modsIni.has(t.mod) && !TIPOS_NEGOCIO.some((x) => x.mod === t.mod && est.tipos.has(x.id))) est.mods.delete(t.mod);
  }
  sincronizarFijosPerfil(est);
}

function pasoCuentas(est) {
  return html`
    ${cabeza('👛', 'Tus cuentas', 'Donde guardas tu plata. Escribe cuánto tienes hoy en cada una; puedes dejarlo en blanco y completarlo después.')}
    <div class="n-guia__lista">
      ${est.existentes.map((c) => html`<div class="n-guia__fila n-guia__fila--on"><span class="n-guia__tipo">✓</span><div class="n-guia__cuerpo"><strong>${c.nombre}</strong><div class="texto-2 pequeno">Ya la tienes</div></div></div>`)}
      ${est.cuentas.map((c, i) => c.yaLaTiene ? '' : html`
        <div class="n-guia__fila ${c.activa ? 'n-guia__fila--on' : ''}">
          <button type="button" class="n-switch" role="switch" aria-checked="${c.activa ? 'true' : 'false'}" aria-label="Usar ${c.nombre || c.porDefecto || 'esta cuenta'}" data-accion="toggle-cuenta" data-i="${i}"><span class="n-switch__bola"></span></button>
          <div class="n-guia__cuerpo">
            ${c.extra ? html`<div class="rejilla-2">
              <div class="campo${c.errorNombre || c.errorRepetida ? ' campo--error' : ''}"><input class="campo__control" data-k="cuenta-nombre" data-i="${i}" value="${c.nombre}" placeholder="Nombre de la cuenta" maxlength="40" aria-label="Nombre de la cuenta">${c.errorNombre || c.errorRepetida ? html`<div class="campo__error" role="alert">${c.errorRepetida ? 'Ya hay otra cuenta con ese nombre: ponle uno distinto' : 'Ponle un nombre a esta cuenta'}</div>` : ''}</div>
              <select class="campo__control" data-k="cuenta-tipo" data-i="${i}" aria-label="Tipo de cuenta">${TIPOS.map(([v, t]) => html`<option value="${v}" ${c.tipo === v ? 'selected' : ''}>${t}</option>`)}</select>
            </div>`
              : html`<div class="n-guia__nombre"><span aria-hidden="true">${c.emoji}</span> <input class="campo__control" id="gs-nombre-${i}" data-k="cuenta-nombre" data-i="${i}" value="${c.nombre}" placeholder="${c.porDefecto || 'Nombre de la cuenta'}" maxlength="40" aria-label="Nombre de la cuenta"></div>${c.errorRepetida ? html`<div class="campo__error" role="alert">Ya hay otra cuenta con ese nombre: ponle uno distinto</div>` : ''}`}
            ${c.activa ? html`<div class="campo"><label class="campo__etiqueta" for="gs-saldo-${i}">Saldo de hoy</label><div class="campo--dinero n-guia__dinero"><span class="campo__prefijo" aria-hidden="true">$</span><input class="campo__control" id="gs-saldo-${i}" data-dinero data-k="cuenta-saldo" data-i="${i}" value="${c.saldoTexto ?? c.saldo ?? ''}" placeholder="0" inputmode="numeric"></div></div>` : ''}
          </div>
        </div>`)}
    </div>
    ${boton('+ Agregar otra cuenta', { variante: 'secundario', bloque: true, attrs: { 'data-accion': 'otra-cuenta' } })}`;
}

// R6: para un pensionado que no trabaja por su cuenta, «negocios» se llama de otra forma.
const pensionSolo = (est) => est.perfiles.has('pensionado') && !trabajaPorCuentaPropia(est.mods, est.perfiles);

const filasNegocios = (est) => {
  const deTipo = negociosDeTipos([...est.tipos]);
  const resto = Object.entries(NEGOCIOS_GUIA).filter(([mod]) => est.mods.has(mod) && !deTipo.some((n) => n.mod === mod)).map(([, [id, nombre]]) => ({ id, nombre }));
  return [...deTipo, ...resto].map(({ id, nombre: defecto }) => ({ id, defecto, nombre: nombreNegocio(est, id, defecto), pista: id === 'neg-servicios' ? 'Ej. Despacho, Consultorio, Peluquería' : '' }));
};

function pasoNegocios(est) {
  const sistema = filasNegocios(est);
  const ids = new Set(sistema.map((n) => n.id));
  const previos = store.datos().negocios.filter((n) => n.id !== 'neg-personal' && !ids.has(n.id));
  return html`
    ${pensionSolo(est) ? cabeza('🏷️', '¿Separas tu plata en partes?', 'Por ejemplo, «Personal» para la casa y otra parte para lo que prestas. Es opcional y puedes cambiar los nombres.') : cabeza('🏷️', 'Tus negocios', 'Sirven para saber cuánto deja cada actividad. «Personal» es para tus gastos de la casa. Puedes cambiar los nombres.')}
    <div class="n-guia__lista">
      <div class="n-guia__fila n-guia__fila--on"><span class="n-guia__tipo">🏠</span><div class="n-guia__cuerpo"><strong>Personal</strong><div class="texto-2 pequeno">Siempre está</div></div></div>
      ${previos.map((n) => html`<div class="n-guia__fila n-guia__fila--on"><span class="n-guia__tipo">✓</span><div class="n-guia__cuerpo"><strong>${n.nombre}</strong><div class="texto-2 pequeno">Ya lo tienes</div></div></div>`)}
      ${sistema.map((n) => html`
        <div class="n-guia__fila n-guia__fila--on"><span class="n-guia__tipo">🏷️</span>
          <div class="n-guia__cuerpo"><label class="campo__etiqueta" for="neg-${n.id}">Nombre de tu negocio (puedes cambiarlo)</label><input class="campo__control" id="neg-${n.id}" data-k="negocio-nombre" data-id="${n.id}" value="${valorNombreNegocio(est.nombresNegocio[n.id], store.obtener('negocios', n.id)?.nombre, n.defecto)}" maxlength="40" placeholder="Ej. ${n.defecto}">${n.pista ? html`<div class="campo__ayuda">${n.pista}</div>` : ''}</div>
        </div>`)}
      ${est.negociosExtra.map((n, i) => html`
        <div class="n-guia__fila n-guia__fila--on"><span class="n-guia__tipo">🏷️</span>
          <div class="n-guia__cuerpo"><input class="campo__control" data-k="negocio-extra" data-i="${i}" value="${n.nombre}" maxlength="40" aria-label="Nombre del negocio" placeholder="Nombre del negocio"></div>
        </div>`)}
    </div>
    ${boton(pensionSolo(est) ? '+ Agregar otra parte' : '+ Agregar otro negocio', { variante: 'secundario', bloque: true, attrs: { 'data-accion': 'otro-negocio' } })}`;
}

// C15/X16: negocios de trabajo a los que puede ir un fijo «Es del trabajo». Los nuevos aún sin guardar van como «extra-i».
function negociosTrabajo(est) {
  const filas = filasNegocios(est);
  const creados = new Set(est.negociosExtra.map((n) => n.creadoId).filter(Boolean));
  const ids = new Set(filas.map((n) => n.id));
  return [
    ...filas.map((n) => ({ id: n.id, nombre: n.nombre })),
    ...store.datos().negocios.filter((n) => !n.deleted && n.id !== 'neg-personal' && !ids.has(n.id) && !creados.has(n.id)).map((n) => ({ id: n.id, nombre: n.nombre })),
    ...est.negociosExtra.map((n, i) => ({ id: `extra-${i}`, nombre: n.nombre.trim() })).filter((n) => n.nombre),
  ];
}
// Con uno solo, ese. Con varios, el que la persona escogió (null si falta).
function negocioElegido(f, est) {
  const l = negociosTrabajo(est);
  return l.length === 1 ? l[0].id : (l.find((n) => n.id === f.negocio)?.id || null);
}
const faltaNegocio = (f, est) => f.tipo === 'gasto' && f.activo && !f.ya && !f.recId && f.valor > 0 && esDelTrabajo(f, est) && negociosTrabajo(est).length > 1 && !negocioElegido(f, est);
const esDelTrabajo = (f, est) => (f.trabajo === undefined ? f.categoriaId === 'cat-seguridad-social' && trabajaPorCuentaPropia(est.mods, est.perfiles) : !!f.trabajo);

// Banco o Nequi con saldo escrito mayor que cero si existe; si no, efectivo; si no, la primera.
function cuentaPorDefecto(est, opciones) {
  const d = store.datos();
  const conSaldo = [
    ...est.existentes.filter((c) => ['banco', 'nequi'].includes(c.tipo) && saldoCuenta(d, c.id) > 0).map((c) => c.id),
    ...est.cuentas.filter((c) => c.activa && !c.yaLaTiene && ['banco', 'nequi'].includes(c.tipo) && c.saldo > 0).map((c) => c.key),
  ];
  const efectivo = [
    ...est.existentes.filter((c) => c.tipo === 'efectivo').map((c) => c.id),
    ...est.cuentas.filter((c) => c.activa && !c.yaLaTiene && c.tipo === 'efectivo').map((c) => c.key),
  ];
  const inversiones = new Set([...est.existentes.map((c) => [c.id, c.tipo]), ...est.cuentas.map((c) => [c.key, c.tipo])].filter(([, t]) => t === 'inversion').map(([v]) => v));
  return [...conSaldo, ...efectivo].find((v) => opciones.some((o) => o.valor === v)) || (opciones.find((o) => !inversiones.has(o.valor)) || opciones[0])?.valor || '';
}

function pasoFijos(est) {
  const opciones = cuentasOpciones(est);
  if (!opciones.some((o) => o.valor === est.cuentaFijos)) est.cuentaFijos = cuentaPorDefecto(est, opciones);
  const negocios = negociosTrabajo(est);
  const trabajo = negocios.length > 0;
  return html`
    ${cabeza('📆', 'Gastos e ingresos fijos', 'Lo que se repite cada mes. Luka$ te lo muestra en Inicio y con un toque queda registrado.')}
    ${est.fijos.some((f) => f.tipo === 'ingreso' && f.fijo && !f.ya) ? html`<p class="campo__ayuda">¿Cuánto recibes y qué día? Lo usamos para saber cuánto puedes gastar hasta que llegue.</p>` : ''}
    ${opciones.length ? html`
      <label class="campo"><span class="campo__etiqueta">Se paga o se recibe en</span>
        <select class="campo__control" data-k="cuenta-fijos" aria-label="Cuenta de los gastos fijos">${opciones.map((o) => html`<option value="${o.valor}" ${o.valor === est.cuentaFijos ? 'selected' : ''}>${o.texto}</option>`)}</select>
      </label>`
      : html`<div class="banner banner--alerta"><span class="banner__texto">Para guardar gastos fijos primero activa o crea una cuenta en el paso anterior.</span></div>`}
    <div class="n-guia__lista">
      ${est.fijos.map((f, i) => f.ya ? html`<div class="n-guia__fila n-guia__fila--on"><span class="n-guia__tipo">✓</span><div class="n-guia__cuerpo"><strong>${f.nombre}</strong><div class="texto-2 pequeno">Ya lo tienes</div></div></div>` : html`
        <div class="n-guia__fila ${f.activo ? 'n-guia__fila--on' : ''}">
          <button type="button" class="n-switch" role="switch" aria-checked="${f.activo ? 'true' : 'false'}" aria-label="Agregar ${f.nombre || 'este fijo'}" data-accion="toggle-fijo" data-i="${i}"><span class="n-switch__bola"></span></button>
          <div class="n-guia__cuerpo">
            ${f.fijo ? html`<div class="n-guia__nombre"><span aria-hidden="true">${f.emoji}</span> <strong>${f.nombre}</strong></div>`
              : html`<div class="campo${f.errorNombre ? ' campo--error' : ''}"><input class="campo__control" data-k="fijo-nombre" data-i="${i}" value="${f.nombre}" maxlength="60" placeholder="${f.tipo === 'gasto' ? 'Otro gasto fijo' : 'Ingreso fijo (ej. honorarios)'}" aria-label="Nombre">${f.errorNombre ? html`<div class="campo__error" role="alert">Escribe un nombre</div>` : ''}</div>`}
            ${f.activo && esSueldo(f) ? html`<select class="campo__control" data-k="fijo-frecuencia" data-i="${i}" aria-label="Cada cuánto te pagan">
              <option value="mensual">Una vez al mes</option><option value="dos-al-mes" ${quincenal(f) ? 'selected' : ''}>El 15 y a fin de mes</option></select>` : ''}
            ${f.activo ? html`<div class="${quincenal(f) ? '' : 'rejilla-2 '}n-guia__dinero">
              <div class="campo${f.errorValor ? ' campo--error' : ''}"><div class="campo--dinero"><span class="campo__prefijo" aria-hidden="true">$</span><input class="campo__control" data-dinero data-k="fijo-valor" data-i="${i}" value="${f.valorTexto ?? f.valor ?? ''}" placeholder="Valor" aria-label="Valor"></div>${f.errorValor && !revisarPesos(f.valorTexto).aviso ? html`<div class="campo__error" role="alert">Escribe el valor o apaga este</div>` : ''}</div>
              ${quincenal(f) ? '' : html`<div class="campo${f.errorDia ? ' campo--error' : ''}"><input class="campo__control" type="number" min="1" max="31" inputmode="numeric" data-k="fijo-dia" data-i="${i}" value="${f.dia ?? ''}" aria-label="Día del mes" placeholder="Día (1 a 31)">${f.errorDia ? html`<div class="campo__error" role="alert">Escribe un día entre 1 y 31</div>` : ''}</div>`}
            </div><div class="campo__ayuda">${quincenal(f) ? 'Lo que recibes en cada pago.' : `Valor y día del mes en que ${f.tipo === 'gasto' ? 'lo pagas' : 'lo recibes'}.`}</div>
            ${f.tipo === 'gasto' && trabajo ? html`<label class="rc-pagado"><input type="checkbox" data-k="fijo-trabajo" data-i="${i}"${esDelTrabajo(f, est) ? ' checked' : ''}><span>Es del trabajo</span></label>` : ''}
            ${f.tipo === 'gasto' && negocios.length > 1 && esDelTrabajo(f, est) ? html`<div class="campo${f.errorNegocio ? ' campo--error' : ''}"><label class="campo__etiqueta" for="gs-neg-${i}">¿De cuál negocio?</label><select class="campo__control" id="gs-neg-${i}" data-k="fijo-negocio" data-i="${i}"><option value="">Elige uno</option>${negocios.map((n) => html`<option value="${n.id}" ${f.negocio === n.id ? 'selected' : ''}>${n.nombre}</option>`)}</select>${f.errorNegocio ? html`<div class="campo__error" role="alert">Elige el negocio</div>` : ''}</div>` : ''}` : ''}
          </div>
        </div>`)}
    </div>
    <div class="rejilla-2">
      ${boton('+ Otro gasto', { variante: 'secundario', attrs: { 'data-accion': 'otro-fijo', 'data-tipo': 'gasto' } })}
      ${boton('+ Ingreso fijo', { variante: 'secundario', attrs: { 'data-accion': 'otro-fijo', 'data-tipo': 'ingreso' } })}
    </div>`;
}

const ofreceLetra = (est) => est.perfiles.has('pensionado') || !!store.datos().ajustes?.letraGrande;

function pasoListo(est) {
  const nuevas = est.cuentas.filter((c) => c.activa && !c.yaLaTiene && (c.nombre.trim() || c.porDefecto));
  const nCuentas = nuevas.length;
  const nFijos = est.fijos.filter((f) => !f.ya && f.activo && f.nombre.trim() && f.valor > 0).length;
  const nombres = OPCIONES.filter((o) => est.mods.has(o.id));
  const negocios = [...filasNegocios(est).map((n) => n.nombre), ...est.negociosExtra.map((n) => n.nombre.trim()).filter(Boolean)];
  const perfil = resumenPerfil([...est.perfiles], [...est.mods]);
  const haySueldo = est.fijos.some((f) => f.categoriaId === 'cat-sueldo' && f.activo && f.valor > 0)
    || (store.datos().recurrentes || []).some((r) => !r.deleted && r.activo !== false && r.categoriaId === 'cat-sueldo');
  const cambia = queCambia([...est.perfiles], [...est.mods], haySueldo);
  return html`
    ${cabeza('🎉', '¡Todo listo!', 'Así queda Luka$ para ti. Al tocar «Terminar» se guarda.')}
    <div class="n-guia__lista">
      <div class="n-guia__punto"><span>🧩</span><div><strong>Lo que vas a usar</strong><br><span class="texto-2">${nombres.length ? nombres.map((o) => `${o.emoji} ${o.texto}`).join(' · ') : 'Solo finanzas personales'}</span></div></div>
      <div class="n-guia__punto"><span>🧭</span><div><strong>Lo que haces: ${perfil}</strong></div></div>
      <div class="n-guia__punto"><span>👛</span><div><strong>${nCuentas} ${nCuentas === 1 ? 'cuenta nueva' : 'cuentas nuevas'}</strong>${nuevas.map((c) => html`<br><span class="texto-2">${c.nombre.trim() || c.porDefecto}: ${c.saldo == null ? 'sin poner' : formatoPesos(c.saldo)}</span>`)}</div></div>
      <div class="n-guia__punto"><span>🏷️</span><div><strong>${pensionSolo(est) ? 'Partes de tu plata' : 'Negocios'}</strong><br><span class="texto-2">${negocios.length ? negocios.join(' · ') : 'Solo Personal'}</span></div></div>
      <div class="n-guia__punto"><span>📆</span><div><strong>${nFijos} ${nFijos === 1 ? 'gasto o ingreso fijo' : 'gastos o ingresos fijos'}</strong></div></div>
    </div>
    ${cambia.length ? html`<div class="pf-cambia"><h2 class="pf-cambia__titulo">Esto cambia para ti</h2><ul class="pf-cambia__lista">${cambia.map((t) => html`<li>${t}</li>`)}</ul></div>` : ''}
    ${ofreceLetra(est) ? html`<button type="button" class="pf-letra" role="switch" aria-checked="${est.letraGrande ? 'true' : 'false'}" data-accion="toggle-letra">
      <span class="pf-letra__texto"><strong>Letra grande</strong><small>Agranda los textos de toda la app. La puedes cambiar en Menú.</small></span>
      <span class="n-switch" aria-hidden="true"><span class="n-switch__bola"></span></span>
    </button>` : ''}`;
}

// ---------- Guardado ----------

// T13: fijos cuyo día de este mes ya pasó. Devuelve Set de claves «ya pagadas», o null si cancela.
function preguntarPagados(atrasados, h) {
  const mes = new Date(`${h}T12:00:00Z`).toLocaleDateString('es-CO', { month: 'long', timeZone: 'UTC' });
  const soloIngresos = atrasados.every((f) => f.tipo === 'ingreso');
  const soloGastos = atrasados.every((f) => f.tipo !== 'ingreso');
  return new Promise((resolver) => {
    let listo = false;
    const { cerrada } = abrirHoja({
      titulo: soloIngresos ? '¿Cuáles ya te pagaron este mes?' : soloGastos ? '¿Cuáles ya pagaste este mes?' : `¿Cuáles de ${mes} ya pagaste o te pagaron?`,
      contenido: html`<form class="pila" novalidate>
        <p class="texto-2">Marca los que ya pasaron. Los demás saldrán en Inicio como atrasados.</p>
        ${atrasados.map((f) => html`<label class="rc-pagado"><input type="checkbox" value="${f.key}"><span>${f.nombre} · ${f.tipo === 'ingreso' ? 'Ya me pagaron' : 'Ya pagué'}</span></label>`)}
        <p class="campo__ayuda">Esa plata ya debe estar en el saldo que escribiste: no se vuelve a sumar ni a restar.</p>
        <div class="rc-botones">${boton('Guardar', { tipo: 'submit', bloque: true })}${boton('Cancelar', { variante: 'texto', bloque: true, attrs: { 'data-cerrar': true } })}</div>
      </form>`,
      alAbrir: (el, cerrar) => {
        $('form', el).addEventListener('submit', (ev) => {
          ev.preventDefault();
          listo = true;
          resolver(new Set($$('input:checked', el).map((i) => i.value)));
          cerrar();
        });
      },
    });
    cerrada.then(() => { if (!listo) resolver(null); });
  });
}

async function terminar(est, salir) {
  const h = hoy();
  const validoDia = (f) => f.activo && !f.recId && !f.ya && !quincenal(f) && Number.isInteger(f.dia) && f.dia >= 1 && f.dia <= 31 && Number.isInteger(f.valor) && f.valor > 0 && f.nombre.trim();
  const atrasados = est.fijos.filter((f) => validoDia(f) && fechaEsteMes(f.dia, h) < h);
  let pagados = new Set();
  if (atrasados.length) {
    pagados = await preguntarPagados(atrasados, h);
    if (!pagados) return; // cancelar: vuelve a la guía sin guardar nada
  }
  const claves = new Map(); // clave de cuenta nueva → id
  const yaTenias = [];
  for (const c of est.existentes) claves.set(c.id, c.id);
  for (const c of est.cuentas) {
    const nombreCuenta = (c.nombre.trim() || c.porDefecto || '');
    if (c.yaLaTiene || !c.activa || !nombreCuenta) continue;
    const igual = !c.creadoId && store.datos().cuentas.find((x) => !x.deleted && !x.archivada && normalizarNombre(x.nombre || '') === normalizarNombre(nombreCuenta));
    if (igual) { claves.set(c.key, igual.id); yaTenias.push(nombreCuenta); continue; }
    if (!c.creadoId) {
      const campos = { nombre: nombreCuenta, tipo: c.tipo, saldoInicial: Number.isInteger(c.saldo) ? c.saldo : 0, ...(c.saldo == null ? { saldoPorPoner: true } : {}), archivada: false };
      const id = idCuentaGuia(nombreCuenta);
      const usado = store.documento().colecciones.cuentas.some((x) => x.id === id); // cuenta también las borradas
      c.creadoId = (usado ? await store.crear('cuentas', campos) : await store.fijar('cuentas', id, campos)).id;
    }
    claves.set(c.key, c.creadoId);
  }
  for (const { id, defecto } of filasNegocios(est)) {
    const nombre = (nombreNegocio(est, id, defecto) || '').trim() || defecto;
    const actual = store.obtener('negocios', id);
    if (!actual || actual.nombre !== nombre) await store.fijar('negocios', id, { nombre });
  }
  for (const n of est.negociosExtra) {
    if (n.nombre.trim() && !n.creadoId) n.creadoId = (await store.crear('negocios', { nombre: n.nombre.trim() })).id;
  }
  const cuentaFijos = claves.get(est.cuentaFijos) || null;
  const negocioDelFijo = (f) => {
    const id = f.tipo === 'gasto' && esDelTrabajo(f, est) ? negocioElegido(f, est) : null;
    return (id?.startsWith('extra-') ? est.negociosExtra[Number(id.slice(6))].creadoId : id) || 'neg-personal';
  };
  let omitidos = 0;
  for (const f of est.fijos) {
    if (!f.activo || f.recId || f.ya) continue;
    const dia = Number(f.dia);
    let fechaInicio;
    if (quincenal(f)) fechaInicio = proximaQuincena(h); // shortcut: no pregunta por la quincena que ya pasó
    else {
      if (!diaValido(dia)) { omitidos++; continue; } // no se inventa el día 1
      const esteMes = fechaEsteMes(dia, h);
      fechaInicio = esteMes < h && !pagados.has(f.key) ? esteMes : proximaConDia(dia, h);
    }
    const campos = normalizarRecurrente({
      tipo: f.tipo, nombre: f.nombre.trim(), valor: Number.isInteger(f.valor) ? f.valor : 0, cuentaId: cuentaFijos,
      categoriaId: f.categoriaId, negocioId: negocioDelFijo(f), frecuencia: quincenal(f) ? 'dos-al-mes' : 'mensual', fechaInicio, proximaFecha: fechaInicio,
    });
    if (!validarRecurrente(campos).ok) { omitidos++; continue; }
    if (store.datos().recurrentes.some((r) => mismoRec(r, f.tipo, f.nombre))) { yaTenias.push(f.nombre.trim()); continue; }
    f.recId = (await store.crear('recurrentes', campos)).id;
  }
  for (const c of categoriasACrear([...est.perfiles], store.datos().categorias)) {
    await store.fijar('categorias', c.id, { nombre: c.nombre, emoji: c.emoji, tipo: c.tipo, deleted: false });
  }
  const modulos = Object.fromEntries(MODULOS_ACTIVABLES.map((k) => [k, est.mods.has(k)]));
  // El sueldo del plan puede pedir «Sueldo» aunque ningún perfil la haya creado.
  const sueldo = CATEGORIAS_PERFIL.find((c) => c.id === 'cat-sueldo');
  if (est.fijos.some((f) => f.categoriaId === 'cat-sueldo' && f.recId) && !store.datos().categorias.some((c) => !c.deleted && c.id === sueldo.id)) {
    await store.fijar('categorias', sueldo.id, { nombre: sueldo.nombre, emoji: sueldo.emoji, tipo: sueldo.tipo, deleted: false });
  }
  const ajustesGuia = { modulos, guia: 'hecha', perfiles: perfilesDeGuia([...est.perfiles]), tiposNegocio: [...est.tipos] };
  ajustesGuia.perfil = est.tipos.has('tienda') ? 'tienda' : perfilDeGuia([...est.perfiles]);
  const letra = ofreceLetra(est);
  if (letra) ajustesGuia.letraGrande = est.letraGrande;
  await store.guardarAjustes(ajustesGuia);
  if (letra) document.documentElement.classList.toggle('letra-grande', est.letraGrande);
  celebrar('¡Luka$ está lista!');
  if (yaTenias.length) toast(`Ya tenías: ${yaTenias.join(', ')}. No se duplicaron.`, { duracion: 7000 });
  if (omitidos) toast(`${omitidos} gasto${omitidos === 1 ? '' : 's'} fijo${omitidos === 1 ? '' : 's'} sin valor o sin cuenta no se guardó. Puedes agregarlo en Menú › Gastos fijos`, { duracion: 7000 });
  await ofrecerRecordatorio();
  await pausa(); // la hoja cierra volviendo en el historial: sin esto, ese «atrás» deshace el salto a Inicio
  await salir();
}

async function saltar(est, salir) {
  await store.guardarAjustes({ guia: 'descartada', modulos: Object.fromEntries(MODULOS_ACTIVABLES.map((k) => [k, est.mods.has(k)])) });
  await salir();
}

// ---------- Pantalla ----------

registrarPantalla('guia', {
  titulo: 'Guía de inicio',
  pestaña: 'ajustes',
  vivo: false, // tiene campos a medio escribir: no se repinta sola
  render(cont) {
    const est = recuperarBorrador(estadoInicial());
    const vista = () => {
      const cuerpo = [pasoNegocio, pasoPersonal, pasoCuentas, pasoNegocios, pasoFijos, pasoListo][est.paso](est);
      const ultimo = est.paso === PASOS - 1;
      return html`
        <div class="n-guia">
          <div class="n-guia__arriba">
            <div class="n-guia__puntos" role="img" aria-label="Paso ${numeroPaso(est)} de ${totalPasos(est)}">${Array.from({ length: totalPasos(est) }, (_, i) => html`<span class="n-guia__punto-i ${i < numeroPaso(est) ? 'n-guia__punto-i--on' : ''}"></span>`)}</div>
            ${est.paso < PASOS - 1 ? boton('Saltar', { variante: 'texto', attrs: { 'data-accion': 'saltar' } }) : ''}
          </div>
          <div class="n-guia__paso pila pila--grande">${cuerpo}</div>
          <div class="rc-guia-espacio" aria-hidden="true"></div>
          <div class="n-guia__pie">
            ${est.paso > 0 ? boton('Atrás', { variante: 'secundario', attrs: { 'data-accion': 'atras' } }) : ''}
            ${ultimo ? boton('Terminar', { attrs: { 'data-accion': 'terminar' } }) : boton('Siguiente', { attrs: { 'data-accion': 'siguiente' } })}
          </div>
        </div>`;
    };
    const pintar = (arriba = true) => {
      const y = window.scrollY; montar(cont, vista()); window.scrollTo(0, arriba ? 0 : y);
      guardarBorrador(est);
      // C31: al entrar a un paso no se aceptan clics hasta que termine la animación (o 400 ms).
      const raiz = $('.n-guia', cont);
      if (arriba && raiz) {
        raiz.inert = true;
        const soltar = () => { raiz.inert = false; };
        $('.n-guia__paso', raiz)?.addEventListener('animationend', soltar, { once: true });
        setTimeout(soltar, 400);
      }
    };
    pintar();

    // Cada paso deja una entrada en el historial (`n` = cuántas): el «atrás» del celular vuelve un paso sin perder nada.
    let terminada = false;
    let nivel = history.state?.n || 0;
    const avanzar = () => { nivel = (history.state?.n || 0) + 1; history.pushState({ guia: est.paso, n: nivel }, ''); pintar(); };
    const alAtrasCelular = () => {
      if (terminada || history.state?.hoja || !location.hash.startsWith('#/guia')) return;
      const n = history.state?.n || 0, atras = n < nivel;
      nivel = n;
      let paso = history.state?.guia ?? 0;
      // Tras salir y volver, el historial viejo puede apuntar más adelante: «atrás» nunca salta hacia delante.
      if (atras && paso >= est.paso) { paso = Math.max(0, est.paso - 1); if (paso === 3 && saltaNegocios(est)) paso = 2; }
      if (paso !== est.paso) { est.paso = paso; pintar(); }
    };
    // Lo que no deja avanzar puede estar arriba, fuera de la vista: se sube hasta allá.
    const irAlError = () => {
      pintar(false);
      const c = $('.campo--error', cont);
      if (!c) return;
      c.scrollIntoView({ block: 'center' });
      $('input, select', c)?.focus({ preventScroll: true });
    };
    window.addEventListener('popstate', alAtrasCelular);
    // Al salir se borran esas entradas: el «atrás» desde Inicio no vuelve a pasos viejos.
    const salir = async () => {
      terminada = true;
      borrarBorrador();
      const n = history.state?.n || 0;
      if (n) await new Promise((r) => { window.addEventListener('popstate', r, { once: true }); history.go(-n); });
      location.replace('#/inicio');
    };

    const quitarClics = delegar(cont, 'click', '[data-accion]', async (ev, el) => {
      const a = el.dataset.accion;
      const i = Number(el.dataset.i);
      if (!['siguiente', 'atras', 'saltar', 'terminar'].includes(a)) est.tocada = true;
      if (a === 'siguiente') {
        if (revisarPaso(est, est.paso)) { irAlError(); return; }
        est.paso = Math.min(PASOS - 1, est.paso + 1);
        if (est.paso === 3 && saltaNegocios(est)) est.paso = 4;
        avanzar();
      }
      else if (a === 'atras') {
        if (history.state?.guia === est.paso) history.back();
        else { est.paso = Math.max(0, est.paso - 1); if (est.paso === 3 && saltaNegocios(est)) est.paso = 2; pintar(); }
      }
      else if (a === 'toggle-tipo') { tocarTipo(est, el.dataset.id); pintar(false); }
      else if (a === 'toggle-perfil') { const id = el.dataset.id; if (est.perfiles.has(id)) est.perfiles.delete(id); else est.perfiles.add(id); if (id === 'pensionado' && !est.letraTocada) est.letraGrande = est.perfiles.has(id); sincronizarFijosPerfil(est); pintar(false); }
      else if (a === 'toggle-modulo') { const id = el.dataset.id; if (est.mods.has(id)) est.mods.delete(id); else est.mods.add(id); sincronizarFijosPerfil(est); pintar(false); }
      else if (a === 'toggle-letra') { est.letraGrande = !est.letraGrande; est.letraTocada = true; pintar(false); }
      else if (a === 'toggle-cuenta') { est.cuentas[i].activa = !est.cuentas[i].activa; pintar(false); }
      else if (a === 'otra-cuenta') { est.cuentas.push({ key: `n${100 + est.extras++}`, nombre: '', tipo: 'otra', emoji: '👛', activa: true, saldo: null, extra: true, yaLaTiene: false, creadoId: null }); pintar(false); }
      else if (a === 'otro-negocio') { est.negociosExtra.push({ nombre: '', creadoId: null }); pintar(false); }
      else if (a === 'toggle-fijo') { est.fijos[i].activo = !est.fijos[i].activo; pintar(false); }
      else if (a === 'otro-fijo') {
        est.fijos.push({ key: `f${100 + est.fijos.length}`, emoji: '📌', nombre: '', categoriaId: el.dataset.tipo === 'gasto' ? 'cat-otros-gasto' : 'cat-otros-ingreso', tipo: el.dataset.tipo, activo: true, valor: null, dia: null, fijo: false, recId: null });
        pintar(false);
      } else if (a === 'saltar' || a === 'terminar') {
        if (est.guardando) return;
        const malo = a === 'terminar' && [2, 4].find((p) => revisarPaso(est, p));
        if (malo) { est.paso = malo; irAlError(); return; }
        if (a === 'saltar' && est.tocada) {
          if (!(await confirmar({ titulo: '¿Saltar la guía?', mensaje: 'Lo que marcaste aquí no se guarda.', aceptar: 'Saltar', cancelar: 'Seguir en la guía' }))) return;
          await pausa(); // la pregunta cierra volviendo en el historial
        }
        est.guardando = true; el.disabled = true;
        try { if (a === 'saltar') await saltar(est, salir); else await terminar(est, salir); }
        catch (e) { console.error('Guía:', e?.message); toast('No se pudo guardar todo. Intenta de nuevo; lo que ya quedó guardado no se duplica', { tipo: 'error' }); }
        finally { est.guardando = false; el.disabled = false; }
      }
    });

    // Los campos de texto actualizan el estado sin repintar (no se pierde el cursor).
    const quitarEntradas = delegar(cont, 'input', '[data-k]', (ev, el) => {
      const k = el.dataset.k; const i = Number(el.dataset.i);
      est.tocada = true;
      if (k === 'cuenta-nombre') est.cuentas[i].nombre = el.value;
      else if (k === 'cuenta-saldo') { est.cuentas[i].saldo = revisarPesos(el.value).valor; est.cuentas[i].saldoTexto = el.value; }
      else if (k === 'negocio-nombre') est.nombresNegocio[el.dataset.id] = el.value;
      else if (k === 'negocio-extra') est.negociosExtra[i].nombre = el.value;
      else if (k === 'fijo-nombre') est.fijos[i].nombre = el.value;
      else if (k === 'fijo-valor') { est.fijos[i].valor = revisarPesos(el.value).valor; est.fijos[i].valorTexto = el.value; }
      else if (k === 'fijo-trabajo') est.fijos[i].trabajo = !!el.checked;
      else if (k === 'fijo-dia') { est.fijos[i].dia = el.value === '' ? null : Number(el.value); est.fijos[i].errorDia = false; }
      guardarBorrador(est);
    });
    // R6 #19: tocar la caja del saldo enfoca el saldo (nunca otro campo).
    // X15: solo la caja «$ …»; un toque en otro campo (el día) no se roba.
    const alTocarSaldo = (ev) => { if (ev.target?.matches?.('input,select,textarea')) return; ev.target?.closest?.('.campo--dinero')?.querySelector('input')?.focus({ preventScroll: true }); };
    cont.addEventListener('click', alTocarSaldo);
    const alEnfocar = (ev) => { const t = ev.target; if (t?.matches?.('[data-k="negocio-nombre"]')) t.select?.(); };
    cont.addEventListener('focusin', alEnfocar);
    const quitarCambios = delegar(cont, 'change', 'select[data-k], input[data-k="fijo-trabajo"]', (ev, el) => {
      const k = el.dataset.k; const i = Number(el.dataset.i);
      if (k === 'cuenta-tipo') est.cuentas[i].tipo = el.value;
      else if (k === 'cuenta-fijos') est.cuentaFijos = el.value;
      else if (k === 'fijo-negocio') { est.fijos[i].negocio = el.value; est.fijos[i].errorNegocio = false; }
      else if (k === 'fijo-trabajo') { est.fijos[i].trabajo = !!el.checked; pintar(false); } // muestra u oculta «¿De cuál negocio?»
      else if (k === 'fijo-frecuencia') { est.fijos[i].frecuencia = el.value; pintar(false); }
      est.tocada = true;
      guardarBorrador(est);
    });
    return () => { window.removeEventListener('popstate', alAtrasCelular); quitarClics(); quitarEntradas(); quitarCambios(); cont.removeEventListener('focusin', alEnfocar); cont.removeEventListener('click', alTocarSaldo); };
  },
});
