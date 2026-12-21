// Guía de inicio: bienvenida corta que deja Luka$ lista (módulos, cuentas, negocios y gastos fijos).
// Nada se guarda hasta «Terminar». Se puede repetir desde Ajustes y «Más» (precarga lo que ya existe).
import * as store from '../data/store.js';
import { MODULOS_ACTIVABLES, NEGOCIOS_GUIA, modulosEfectivos } from '../data/esquema.js';
import { registrarPantalla, ir } from '../ui/router.js';
import { html, montar, delegar, boton, celebrar, toast, abrirHoja, $, $$ } from '../ui/ui.js';
import { saldoCuenta } from '../core/capital.js';
import { revisarPesos } from '../core/dinero.js';
import { hoy } from '../core/fechas.js';
import { normalizarNombre } from '../core/nota.js';
import { PERFILES_GUIA, categoriasACrear, perfilDeGuia, perfilesDeGuia, perfilesDe, nombresPerfiles, usaNegocios } from '../core/perfil.js';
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
const PASOS = PASOS_TOTAL; // 0 bienvenida · 1 qué haces · 2 cuentas · 3 negocios · 4 fijos · 5 listo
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

const mismoRec = (r, tipo, nombre) => !r.deleted && r.tipo === tipo && normalizarNombre(r.nombre || '') === normalizarNombre(nombre);

function estadoInicial() {
  const d = store.datos();
  const existentes = d.cuentas.filter((c) => !c.archivada);
  const mods = modulosEfectivos(d.ajustes, d);
  const est = {
    paso: 0,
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
    guardando: false,
  };
  sincronizarFijosPerfil(est);
  return est;
}

// «Tus negocios» no tiene sentido sin actividad de negocio ni negocios ya creados.
const saltaNegocios = (est) => !['compraventa', 'servicios', 'comisiones', 'prestamos'].some((m) => est.mods.has(m)) && !usaNegocios(store.datos());
const totalPasos = (est) => (saltaNegocios(est) ? PASOS - 1 : PASOS);
const numeroPaso = (est) => (saltaNegocios(est) && est.paso > 3 ? est.paso : est.paso + 1);

// Los fijos de cada perfil marcado (ej. cuota del carro) se suman a la lista, apagados como los demás.
function sincronizarFijosPerfil(est) {
  const d = store.datos();
  est.fijos = est.fijos.filter((f) => !f.deperfil || (est.perfiles.has(f.deperfil) || f.activo));
  for (const p of PERFILES_GUIA) {
    if (!est.perfiles.has(p.id)) continue;
    p.fijos.forEach((f, i) => {
      const key = `fp-${p.id}-${i}`;
      if (est.fijos.some((x) => x.key === key)) return;
      est.fijos.push({ ...f, key, tipo: 'gasto', activo: false, valor: null, dia: null, fijo: true, recId: null, deperfil: p.id, ya: (d.recurrentes || []).some((r) => mismoRec(r, 'gasto', f.nombre)) });
    });
  }
}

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

function pasoBienvenida() {
  return html`
    ${cabeza('👋', '¡Bienvenido a Luka$!', 'Vamos a dejarla lista para tu forma de trabajar. Son pocos pasos y todo se puede cambiar después.')}
    <div class="n-guia__lista">
      <div class="n-guia__punto"><span>💬</span><div><strong>Cuéntanos a qué te dedicas</strong><br><span class="texto-2">Así solo ves lo que necesitas.</span></div></div>
      <div class="n-guia__punto"><span>👛</span><div><strong>Crea tus cuentas</strong><br><span class="texto-2">Efectivo, Nequi, banco… con lo que tienes hoy.</span></div></div>
      <div class="n-guia__punto"><span>🏷️</span><div><strong>Pon tus negocios y gastos fijos</strong><br><span class="texto-2">Luka$ te avisa el día que toca pagar.</span></div></div>
    </div>`;
}

function pasoQueHaces(est) {
  return html`
    ${cabeza('🧭', '¿A qué te dedicas?', 'Elige todo lo que aplique. Lo puedes cambiar cuando quieras en Más › Mis módulos.')}
    <div class="n-guia__opciones">
      ${OPCIONES.map((o) => html`
        <button type="button" class="n-chip-grande ${est.mods.has(o.id) ? 'n-chip-grande--on' : ''}" aria-pressed="${est.mods.has(o.id) ? 'true' : 'false'}" data-accion="toggle-modulo" data-id="${o.id}">
          <span class="n-chip-grande__emoji" aria-hidden="true">${o.emoji}</span>
          <span class="n-chip-grande__texto">${o.texto}${o.sub ? html`<small>${o.sub}</small>` : ''}</span>
        </button>`)}
    </div>
    <div class="n-guia__subtitulo">¿Y en tu día a día?</div>
    <div class="n-guia__opciones">
      ${PERFILES_GUIA.map((o) => html`
        <button type="button" class="n-chip-grande ${est.perfiles.has(o.id) ? 'n-chip-grande--on' : ''}" aria-pressed="${est.perfiles.has(o.id) ? 'true' : 'false'}" data-accion="toggle-perfil" data-id="${o.id}">
          <span class="n-chip-grande__emoji" aria-hidden="true">${o.emoji}</span>
          <span class="n-chip-grande__texto">${o.texto}${o.sub ? html`<small>${o.sub}</small>` : ''}</span>
        </button>`)}
    </div>
    <p class="campo__ayuda centro">Siempre tendrás cuentas, gastos, ingresos y gastos fijos.</p>`;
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
              <input class="campo__control" data-k="cuenta-nombre" data-i="${i}" value="${c.nombre}" placeholder="Nombre de la cuenta" maxlength="40" aria-label="Nombre de la cuenta">
              <select class="campo__control" data-k="cuenta-tipo" data-i="${i}" aria-label="Tipo de cuenta">${TIPOS.map(([v, t]) => html`<option value="${v}" ${c.tipo === v ? 'selected' : ''}>${t}</option>`)}</select>
            </div>`
              : html`<div class="n-guia__nombre"><span aria-hidden="true">${c.emoji}</span> <input class="campo__control" data-k="cuenta-nombre" data-i="${i}" value="${c.nombre}" placeholder="${c.porDefecto || 'Nombre de la cuenta'}" maxlength="40" aria-label="Nombre de la cuenta"></div>`}
            ${c.activa ? html`<div class="campo--dinero n-guia__dinero"><span class="campo__prefijo" aria-hidden="true">$</span><input class="campo__control" data-dinero data-k="cuenta-saldo" data-i="${i}" value="${c.saldo ?? ''}" placeholder="Saldo de hoy" aria-label="Saldo de hoy"></div>` : ''}
          </div>
        </div>`)}
    </div>
    ${boton('+ Agregar otra cuenta', { variante: 'secundario', bloque: true, attrs: { 'data-accion': 'otra-cuenta' } })}`;
}

const filasNegocios = (est) => [
  ...Object.entries(NEGOCIOS_GUIA).filter(([mod]) => est.mods.has(mod)).map(([, [id, defecto]]) => ({ id, nombre: nombreNegocio(est, id, defecto), pista: id === 'neg-servicios' ? 'Ej. Despacho, Consultorio, Estudio' : '' })),
];

function pasoNegocios(est) {
  const sistema = filasNegocios(est);
  const ids = new Set(sistema.map((n) => n.id));
  const previos = store.datos().negocios.filter((n) => n.id !== 'neg-personal' && !ids.has(n.id));
  return html`
    ${cabeza('🏷️', 'Tus negocios', 'Sirven para saber cuánto deja cada actividad. «Personal» es para tus gastos de la casa. Puedes cambiar los nombres.')}
    <div class="n-guia__lista">
      <div class="n-guia__fila n-guia__fila--on"><span class="n-guia__tipo">🏠</span><div class="n-guia__cuerpo"><strong>Personal</strong><div class="texto-2 pequeno">Siempre está</div></div></div>
      ${previos.map((n) => html`<div class="n-guia__fila n-guia__fila--on"><span class="n-guia__tipo">✓</span><div class="n-guia__cuerpo"><strong>${n.nombre}</strong><div class="texto-2 pequeno">Ya lo tienes</div></div></div>`)}
      ${sistema.map((n) => html`
        <div class="n-guia__fila n-guia__fila--on"><span class="n-guia__tipo">🏷️</span>
          <div class="n-guia__cuerpo"><label class="campo__etiqueta" for="neg-${n.id}">Nombre de tu negocio (puedes cambiarlo)</label><input class="campo__control" id="neg-${n.id}" data-k="negocio-nombre" data-id="${n.id}" value="${n.nombre}" maxlength="40" placeholder="Nombre del negocio">${n.pista ? html`<div class="campo__ayuda">${n.pista}</div>` : ''}</div>
        </div>`)}
      ${est.negociosExtra.map((n, i) => html`
        <div class="n-guia__fila n-guia__fila--on"><span class="n-guia__tipo">🏷️</span>
          <div class="n-guia__cuerpo"><input class="campo__control" data-k="negocio-extra" data-i="${i}" value="${n.nombre}" maxlength="40" aria-label="Nombre del negocio" placeholder="Nombre del negocio"></div>
        </div>`)}
    </div>
    ${boton('+ Agregar otro negocio', { variante: 'secundario', bloque: true, attrs: { 'data-accion': 'otro-negocio' } })}`;
}

// C15: negocio de trabajo al que iría un fijo marcado «Es del trabajo» (el primero que no es Personal), o null.
function negocioTrabajoId(est) {
  const previos = store.datos().negocios.filter((n) => !n.deleted && n.id !== 'neg-personal').map((n) => n.id);
  return filasNegocios(est)[0]?.id || previos[0] || est.negociosExtra.find((n) => n.creadoId)?.creadoId || null;
}
const hayNegocioTrabajo = (est) => !!(filasNegocios(est).length || store.datos().negocios.some((n) => !n.deleted && n.id !== 'neg-personal'));
const esDelTrabajo = (f) => (f.trabajo === undefined ? f.categoriaId === 'cat-seguridad-social' : !!f.trabajo);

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
  return [...conSaldo, ...efectivo].find((v) => opciones.some((o) => o.valor === v)) || opciones[0]?.valor || '';
}

function pasoFijos(est) {
  const opciones = cuentasOpciones(est);
  if (!opciones.some((o) => o.valor === est.cuentaFijos)) est.cuentaFijos = cuentaPorDefecto(est, opciones);
  const trabajo = hayNegocioTrabajo(est);
  return html`
    ${cabeza('📆', 'Gastos e ingresos fijos', 'Lo que se repite cada mes. Luka$ te lo muestra en «Hoy» el día que toca y con un toque queda registrado.')}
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
              : html`<input class="campo__control" data-k="fijo-nombre" data-i="${i}" value="${f.nombre}" maxlength="60" placeholder="${f.tipo === 'gasto' ? 'Otro gasto fijo' : 'Ingreso fijo (ej. honorarios)'}" aria-label="Nombre">`}
            ${f.activo ? html`<div class="rejilla-2 n-guia__dinero">
              <div class="campo--dinero"><span class="campo__prefijo" aria-hidden="true">$</span><input class="campo__control" data-dinero data-k="fijo-valor" data-i="${i}" value="${f.valor ?? ''}" placeholder="Valor" aria-label="Valor"></div>
              <div class="campo${f.errorDia ? ' campo--error' : ''}"><input class="campo__control" type="number" min="1" max="31" inputmode="numeric" data-k="fijo-dia" data-i="${i}" value="${f.dia ?? ''}" aria-label="Día del mes" placeholder="Día (1 a 31)">${f.errorDia ? html`<div class="campo__error" role="alert">Escribe un día entre 1 y 31</div>` : ''}</div>
            </div><div class="campo__ayuda">Valor y día del mes en que ${f.tipo === 'gasto' ? 'lo pagas' : 'lo recibes'}.</div>
            ${f.tipo === 'gasto' && trabajo ? html`<label class="rc-pagado"><input type="checkbox" data-k="fijo-trabajo" data-i="${i}"${esDelTrabajo(f) ? ' checked' : ''}><span>Es del trabajo</span></label>` : ''}` : ''}
          </div>
        </div>`)}
    </div>
    <div class="rejilla-2">
      ${boton('+ Otro gasto', { variante: 'secundario', attrs: { 'data-accion': 'otro-fijo', 'data-tipo': 'gasto' } })}
      ${boton('+ Ingreso fijo', { variante: 'secundario', attrs: { 'data-accion': 'otro-fijo', 'data-tipo': 'ingreso' } })}
    </div>`;
}

function pasoListo(est) {
  const nCuentas = est.cuentas.filter((c) => c.activa && !c.yaLaTiene && (c.nombre.trim() || c.porDefecto)).length;
  const nFijos = est.fijos.filter((f) => !f.ya && f.activo && f.nombre.trim() && f.valor > 0).length;
  const nombres = OPCIONES.filter((o) => est.mods.has(o.id));
  const negocios = [...filasNegocios(est).map((n) => n.nombre), ...est.negociosExtra.map((n) => n.nombre.trim()).filter(Boolean)];
  const perfil = nombresPerfiles([...est.perfiles]);
  return html`
    ${cabeza('🎉', '¡Todo listo!', 'Esto es lo que vamos a dejar configurado. Al tocar «Terminar» se guarda.')}
    <div class="n-guia__lista">
      <div class="n-guia__punto"><span>🧩</span><div><strong>Módulos</strong><br><span class="texto-2">${nombres.length ? nombres.map((o) => `${o.emoji} ${o.texto}`).join(' · ') : 'Solo finanzas personales'}</span></div></div>
      ${perfil ? html`<div class="n-guia__punto"><span>🧭</span><div><strong>Tu perfil: ${perfil}</strong></div></div>` : ''}
      <div class="n-guia__punto"><span>👛</span><div><strong>${nCuentas} ${nCuentas === 1 ? 'cuenta nueva' : 'cuentas nuevas'}</strong></div></div>
      <div class="n-guia__punto"><span>🏷️</span><div><strong>Negocios</strong><br><span class="texto-2">${negocios.length ? negocios.join(' · ') : 'Solo Personal'}</span></div></div>
      <div class="n-guia__punto"><span>📆</span><div><strong>${nFijos} ${nFijos === 1 ? 'gasto o ingreso fijo' : 'gastos o ingresos fijos'}</strong></div></div>
    </div>`;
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
        <p class="texto-2">Marca los que ya pasaron. Los demás saldrán en Hoy como atrasados.</p>
        ${atrasados.map((f) => html`<label class="rc-pagado"><input type="checkbox" value="${f.key}"><span>${f.nombre} · ${f.tipo === 'ingreso' ? 'Ya me pagaron' : 'Ya lo pagué'}</span></label>`)}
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

async function terminar(est) {
  const h = hoy();
  const validoDia = (f) => f.activo && !f.recId && !f.ya && Number.isInteger(f.dia) && f.dia >= 1 && f.dia <= 31 && Number.isInteger(f.valor) && f.valor > 0 && f.nombre.trim();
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
    if (!c.creadoId) c.creadoId = (await store.crear('cuentas', { nombre: nombreCuenta, tipo: c.tipo, saldoInicial: Number.isInteger(c.saldo) ? c.saldo : 0, archivada: false })).id;
    claves.set(c.key, c.creadoId);
  }
  for (const [mod, [id, defecto]] of Object.entries(NEGOCIOS_GUIA)) {
    if (!est.mods.has(mod)) continue;
    const nombre = (nombreNegocio(est, id, defecto) || '').trim() || defecto;
    const actual = store.obtener('negocios', id);
    if (!actual || actual.nombre !== nombre) await store.fijar('negocios', id, { nombre });
  }
  for (const n of est.negociosExtra) {
    if (n.nombre.trim() && !n.creadoId) n.creadoId = (await store.crear('negocios', { nombre: n.nombre.trim() })).id;
  }
  const cuentaFijos = claves.get(est.cuentaFijos) || null;
  let omitidos = 0;
  for (const f of est.fijos) {
    if (!f.activo || f.recId || f.ya) continue;
    const dia = Number(f.dia);
    if (!Number.isInteger(dia) || dia < 1 || dia > 31) { omitidos++; continue; } // no se inventa el día 1
    const esteMes = fechaEsteMes(dia, h);
    const fechaInicio = esteMes < h && !pagados.has(f.key) ? esteMes : proximaConDia(dia, h);
    const campos = normalizarRecurrente({
      tipo: f.tipo, nombre: f.nombre.trim(), valor: Number.isInteger(f.valor) ? f.valor : 0, cuentaId: cuentaFijos,
      categoriaId: f.categoriaId, negocioId: f.tipo === 'gasto' && esDelTrabajo(f) && hayNegocioTrabajo(est) ? (negocioTrabajoId(est) || 'neg-personal') : 'neg-personal', frecuencia: 'mensual', fechaInicio, proximaFecha: fechaInicio,
    });
    if (!validarRecurrente(campos).ok) { omitidos++; continue; }
    if (store.datos().recurrentes.some((r) => mismoRec(r, f.tipo, f.nombre))) { yaTenias.push(f.nombre.trim()); continue; }
    f.recId = (await store.crear('recurrentes', campos)).id;
  }
  for (const c of categoriasACrear([...est.perfiles], store.datos().categorias)) {
    await store.fijar('categorias', c.id, { nombre: c.nombre, emoji: c.emoji, tipo: c.tipo, deleted: false });
  }
  const modulos = Object.fromEntries(MODULOS_ACTIVABLES.map((k) => [k, est.mods.has(k)]));
  const ajustesGuia = { modulos, guia: 'hecha' };
  if (store.datos().ajustes?.perfil !== 'tienda') { ajustesGuia.perfil = perfilDeGuia([...est.perfiles]); ajustesGuia.perfiles = perfilesDeGuia([...est.perfiles]); }
  await store.guardarAjustes(ajustesGuia);
  celebrar('¡Luka$ está lista!');
  if (yaTenias.length) toast(`Ya tenías: ${yaTenias.join(', ')}. No se duplicaron.`, { duracion: 7000 });
  if (omitidos) toast(`${omitidos} gasto${omitidos === 1 ? '' : 's'} fijo${omitidos === 1 ? '' : 's'} sin valor o sin cuenta no se guardó. Puedes agregarlo en Más › Gastos e ingresos fijos`, { duracion: 7000 });
  ir('inicio');
}

async function saltar(est) {
  await store.guardarAjustes({ guia: 'descartada', modulos: Object.fromEntries(MODULOS_ACTIVABLES.map((k) => [k, est.mods.has(k)])) });
  ir('inicio');
}

// ---------- Pantalla ----------

registrarPantalla('guia', {
  titulo: 'Guía de inicio',
  pestaña: 'mas',
  vivo: false, // tiene campos a medio escribir: no se repinta sola
  render(cont) {
    const est = estadoInicial();
    const vista = () => {
      const cuerpo = [pasoBienvenida, pasoQueHaces, pasoCuentas, pasoNegocios, pasoFijos, pasoListo][est.paso](est);
      const ultimo = est.paso === PASOS - 1;
      return html`
        <div class="n-guia">
          <div class="n-guia__arriba">
            <div class="n-guia__puntos" role="img" aria-label="Paso ${numeroPaso(est)} de ${totalPasos(est)}">${Array.from({ length: totalPasos(est) }, (_, i) => html`<span class="n-guia__punto-i ${i < numeroPaso(est) ? 'n-guia__punto-i--on' : ''}"></span>`)}</div>
            ${est.paso < PASOS - 1 ? boton('Saltar', { variante: 'texto', chico: true, attrs: { 'data-accion': 'saltar' } }) : ''}
          </div>
          <div class="n-guia__paso pila pila--grande">${cuerpo}</div>
          <div class="rc-guia-espacio" aria-hidden="true"></div>
          <div class="n-guia__pie">
            ${est.paso > 0 ? boton('Atrás', { variante: 'secundario', attrs: { 'data-accion': 'atras' } }) : ''}
            ${ultimo ? boton('Terminar', { attrs: { 'data-accion': 'terminar' } }) : boton(est.paso === 0 ? 'Empezar' : 'Siguiente', { attrs: { 'data-accion': 'siguiente' } })}
          </div>
        </div>`;
    };
    const pintar = (arriba = true) => {
      const y = window.scrollY; montar(cont, vista()); window.scrollTo(0, arriba ? 0 : y);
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

    const quitarClics = delegar(cont, 'click', '[data-accion]', async (ev, el) => {
      const a = el.dataset.accion;
      const i = Number(el.dataset.i);
      if (a === 'siguiente') {
        if (est.paso === 4) {
          const malos = est.fijos.filter((f) => f.activo && f.valor > 0 && !(Number.isInteger(f.dia) && f.dia >= 1 && f.dia <= 31));
          malos.forEach((f) => { f.errorDia = true; });
          if (malos.length) { pintar(false); return; }
        }
        est.paso = Math.min(PASOS - 1, est.paso + 1);
        if (est.paso === 3 && saltaNegocios(est)) est.paso = 4;
        pintar();
      }
      else if (a === 'atras') { est.paso = Math.max(0, est.paso - 1); if (est.paso === 3 && saltaNegocios(est)) est.paso = 2; pintar(); }
      else if (a === 'toggle-perfil') { const id = el.dataset.id; if (est.perfiles.has(id)) est.perfiles.delete(id); else est.perfiles.add(id); sincronizarFijosPerfil(est); pintar(false); }
      else if (a === 'toggle-modulo') { const id = el.dataset.id; if (est.mods.has(id)) est.mods.delete(id); else est.mods.add(id); pintar(false); }
      else if (a === 'toggle-cuenta') { est.cuentas[i].activa = !est.cuentas[i].activa; pintar(false); }
      else if (a === 'otra-cuenta') { est.cuentas.push({ key: `n${100 + est.extras++}`, nombre: '', tipo: 'otra', emoji: '👛', activa: true, saldo: null, extra: true, yaLaTiene: false, creadoId: null }); pintar(false); }
      else if (a === 'otro-negocio') { est.negociosExtra.push({ nombre: '', creadoId: null }); pintar(false); }
      else if (a === 'toggle-fijo') { est.fijos[i].activo = !est.fijos[i].activo; pintar(false); }
      else if (a === 'otro-fijo') {
        est.fijos.push({ key: `f${100 + est.fijos.length}`, emoji: '📌', nombre: '', categoriaId: el.dataset.tipo === 'gasto' ? 'cat-otros-gasto' : 'cat-otros-ingreso', tipo: el.dataset.tipo, activo: true, valor: null, dia: null, fijo: false, recId: null });
        pintar(false);
      } else if (a === 'saltar' || a === 'terminar') {
        if (est.guardando) return;
        est.guardando = true; el.disabled = true;
        try { if (a === 'saltar') await saltar(est); else await terminar(est); }
        catch (e) { console.error('Guía:', e?.message); toast('No se pudo guardar todo. Intenta de nuevo; lo que ya quedó guardado no se duplica', { tipo: 'error' }); }
        finally { est.guardando = false; el.disabled = false; }
      }
    });

    // Los campos de texto actualizan el estado sin repintar (no se pierde el cursor).
    const quitarEntradas = delegar(cont, 'input', '[data-k]', (ev, el) => {
      const k = el.dataset.k; const i = Number(el.dataset.i);
      if (k === 'cuenta-nombre') est.cuentas[i].nombre = el.value;
      else if (k === 'cuenta-saldo') est.cuentas[i].saldo = revisarPesos(el.value).valor;
      else if (k === 'negocio-nombre') est.nombresNegocio[el.dataset.id] = el.value;
      else if (k === 'negocio-extra') est.negociosExtra[i].nombre = el.value;
      else if (k === 'fijo-nombre') est.fijos[i].nombre = el.value;
      else if (k === 'fijo-valor') est.fijos[i].valor = revisarPesos(el.value).valor;
      else if (k === 'fijo-trabajo') est.fijos[i].trabajo = !!el.checked;
      else if (k === 'fijo-dia') { est.fijos[i].dia = el.value === '' ? null : Number(el.value); est.fijos[i].errorDia = false; }
    });
    const quitarCambios = delegar(cont, 'change', 'select[data-k]', (ev, el) => {
      const k = el.dataset.k; const i = Number(el.dataset.i);
      if (k === 'cuenta-tipo') est.cuentas[i].tipo = el.value;
      else if (k === 'cuenta-fijos') est.cuentaFijos = el.value;
    });
    return () => { quitarClics(); quitarEntradas(); quitarCambios(); };
  },
});
