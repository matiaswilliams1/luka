// Pantallas de cuentas (lista, detalle, formulario) y ayudantes compartidos por las pantallas de la pieza 5.
import * as store from '../data/store.js';
import {
  html, montar, delegar, $, toast, abrirHoja, confirmar, leerFormulario, mostrarErrores,
  boton, cifra, fila, listaVacia, icono, campoTexto, campoDinero, selector, etiqueta, errorCampo,
} from '../ui/ui.js';
import { registrarPantalla, ir } from '../ui/router.js';
import { saldosCuentas, saldoCuenta, movimientosDeCuenta } from '../core/capital.js';
import { saldoInicialPara } from '../core/anotar.js';
import { formatoPesos, revisarPesos } from '../core/dinero.js';
import { formatoCorto, formatoFecha, hoy, conEl } from '../core/fechas.js';
import { partesCapital, textoCapital } from '../core/inicio.js';
import { abrirMovimiento } from './registrar.js';
import { abrirPagar } from './prestamo-acciones.js';
import { abrirRef } from '../modulos/registro.js';
import { BANCOS, bancoDe } from '../core/bancos.js';
import { estadoDeuda, capitalPendienteDeuda } from '../core/deudas.js';
import { proximoPagoTarjetas } from '../core/tarjetas.js';
import { estadoDe as estadoTarjetaDe } from './tarjetas.js';

// Sigla del banco sobre su color («NU» morado); null si el nombre no es de un banco conocido.
export function iconoBanco(...textos) {
  const b = bancoDe(...textos);
  if (!b) return null;
  if (b.logo) return html`<img class="banco-logo" src="${b.logo}" alt="" title="${b.nombre}" loading="lazy">`;
  return html`<span class="banco-ico${b.claro ? ' banco-ico--claro' : ''}" style="background:${b.color}" title="${b.nombre}">${b.sigla}</span>`;
}
// Sugerencias al escribir el nombre: se puede elegir de la lista o escribir otro.
export const listaBancos = () => html`<datalist id="bancos-co">${BANCOS.map((b) => html`<option value="${b.nombre}"></option>`)}</datalist>`;

export const TIPOS_CUENTA = [
  { valor: 'efectivo', texto: 'Efectivo' },
  { valor: 'nequi', texto: 'Nequi' },
  { valor: 'nubank', texto: 'Nubank' },
  { valor: 'banco', texto: 'Banco' },
  { valor: 'inversion', texto: 'Inversión' },
  { valor: 'otra', texto: 'Otra' },
];
const iconoCuenta = (tipo) => icono(tipo === 'efectivo' ? 'efectivo' : tipo === 'inversion' ? 'crecimiento' : tipo === 'nequi' ? 'celular' : tipo === 'otra' ? 'cuentas' : 'banco');

// ---------- Ayudantes compartidos ----------

export function iniciales(nombre) {
  const p = String(nombre || '?').replace(/[^\p{L}\p{N}\s]/gu, '').trim().split(/\s+/).filter(Boolean);
  return ((p[0]?.[0] || '?') + (p[1]?.[0] || '')).toUpperCase();
}

/** Espera a que termine de cerrarse una hoja o diálogo (el cierre usa el historial del navegador) antes de navegar. */
export const pausa = (ms = 120) => new Promise((r) => setTimeout(r, ms));

// Doble toque en «Guardar»: el segundo cae detrás de la ventana que se acaba de cerrar y abría otra.
let enviado = 0;
globalThis.document?.addEventListener('submit', () => { enviado = Date.now(); }, true);
globalThis.document?.addEventListener('click', (ev) => {
  if (ev.detail && Date.now() - enviado < 500 && !ev.target.closest?.('.hoja__fondo, .toast')) { ev.preventDefault(); ev.stopPropagation(); }
}, true);

const escuchas = new WeakMap();

/** Pinta una pantalla en el contenedor del router y conecta los botones con data-accion (sin acumular escuchas). */
export function pintar(cont, contenido, manejadores = {}) {
  escuchas.get(cont)?.();
  montar(cont, contenido);
  escuchas.set(cont, delegar(cont, 'click', '[data-accion]', (ev, el) => {
    const fn = manejadores[el.dataset.accion];
    if (fn) { ev.preventDefault(); fn(el, ev); }
  }));
  return cont;
}

/** Abre una hoja y devuelve una promesa con lo que se pase a cerrar(valor) (null si se cancela). */
export function hojaForm({ titulo, contenido, ancho = 'normal' }, alAbrir) {
  return new Promise((resolve, reject) => {
    let resultado = null;
    try {
      const h = abrirHoja({
        titulo, contenido, ancho,
        alAbrir: (el, cerrar) => alAbrir(el, (valor = null) => { resultado = valor; cerrar(); }),
      });
      h.cerrada.then(() => resolve(resultado));
    } catch (e) { reject(e); }
  });
}

/** Conecta el envío de un formulario: evita doble envío y no pierde la hoja si algo falla. */
export function alEnviar(form, fn) {
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const b = $('[type="submit"]', form);
    if (b?.disabled) return;
    // Plata mal escrita (centavos, letras) no se guarda como $0: se avisa en su campo.
    const mal = [...form.querySelectorAll('input[data-dinero]')].find((i) => i.offsetParent !== null && revisarPesos(i.value).aviso);
    if (mal) { errorCampo(mal, revisarPesos(mal.value).aviso); mal.focus(); return; }
    // Lo que ya pasó no puede tener fecha de mañana: contaría desde hoy.
    const tarde = [...form.querySelectorAll('input[type="date"]')].find((i) => i.validity.rangeOverflow && !i.closest('[hidden]'));
    if (tarde) { tarde.closest('details')?.setAttribute('open', ''); errorCampo(tarde, 'Ese día no ha llegado. Elige hoy o antes.'); tarde.focus(); return; }
    if (b) b.disabled = true;
    try { await fn(leerFormulario(form)); }
    catch (e) { toast('No se pudo guardar. Intenta de nuevo', { tipo: 'error' }); }
    finally { if (b) b.disabled = false; }
  });
}

/** Muestra errores bajo los campos que existen; los demás van en un aviso. */
export function mostrarErroresSeguro(form, errores) {
  const conCampo = {}; const sueltos = [];
  for (const [k, msg] of Object.entries(errores || {})) {
    if (form.elements.namedItem(k)) conCampo[k] = msg; else sueltos.push(msg);
  }
  mostrarErrores(form, conCampo);
  if (sueltos.length) toast(sueltos[0], { tipo: 'error' });
}

// `incluir`: la cuenta del registro que se edita sale aunque esté archivada; si no, el selector lo pasaría a otra. Las inversiones van al final.
export function opcionesCuentas(d = store.datos(), { incluir = null } = {}) {
  return d.cuentas.filter((c) => !c.archivada || [incluir].flat().includes(c.id))
    .sort((a, b) => (a.tipo === 'inversion') - (b.tipo === 'inversion'))
    .map((c) => ({ valor: c.id, texto: c.archivada ? `${c.nombre} (oculta)` : c.nombre }));
}

/** Si no hay cuentas, invita a crear una. Devuelve true si ya hay al menos una. */
export async function asegurarCuenta() {
  if (store.datos().cuentas.some((c) => !c.archivada)) return true;
  toast('Primero crea una cuenta para guardar tu plata.', { tipo: 'info' });
  return !!(await abrirFormCuenta());
}

// ---------- Lista de cuentas ----------

registrarPantalla('cuentas', { titulo: 'Mi plata', pestaña: 'cuentas', render: renderCuentas });
registrarPantalla('cuenta', { titulo: 'Cuenta', pestaña: 'cuentas', atras: 'cuentas', render: renderCuenta });

// El tipo solo sale si dice algo distinto del nombre («Efectivo / Efectivo» no).
const sinTildes = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
function textoTipo(c) {
  const t = (TIPOS_CUENTA.find((x) => x.valor === c.tipo) || {}).texto || 'Cuenta';
  return sinTildes(t) === sinTildes(c.nombre) ? '' : t;
}

// Negativo de cuentas sin saldo puesto: no es un faltante de verdad, así que no se pinta en rojo.
export const faltaPorPoner = (filas) => filas.filter((x) => x.cuenta.saldoPorPoner && x.saldo < 0).reduce((s, x) => s - x.saldo, 0);
const FALTA = 'Falta poner cuánto tienes ›';

function filaCuenta({ cuenta, saldo }) {
  const sinPoner = !!cuenta.saldoPorPoner && saldo < 0;
  return fila({
    titulo: cuenta.nombre,
    subtitulo: [textoTipo(cuenta), sinPoner ? FALTA : ''].filter(Boolean).join(' · '),
    derecha: saldo < 0 && !sinPoner ? html`${cifra(saldo, { tam: 's', signo: true })} ${etiqueta('En negativo', 'alerta')}` : cifra(saldo, { tam: 's' }),
    ruta: `cuenta?id=${cuenta.id}`,
    avatar: iconoBanco(cuenta.nombre) || iconoCuenta(cuenta.tipo),
  });
}

// Lo que debo: tarjetas y deudas con su saldo y su próximo pago. El total es el mismo de «Deudas y tarjetas».
function tarjetaDebo(d, h) {
  const cupo = { libre: 0, total: 0 };
  const elDia = (valor, fecha) => `${formatoPesos(valor)} ${conEl(fecha)}`;
  const pagos = new Map(proximoPagoTarjetas(d, h).map((p) => [p.tarjetaId, p]));
  const filas = [
    ...(d.tarjetas || []).map((t) => [t, estadoTarjetaDe(d, t, h)]).filter(([t, e]) => !t.archivada || e.saldo > 0).map(([t, e]) => { // oculta no es pagada
      const p = pagos.get(t.id);
      if (!t.archivada) { cupo.libre += e.cupoDisponible; cupo.total += t.cupo; }
      const sub = !p || p.cubierto ? '' : p.atrasado ? `Atrasada ${formatoPesos(p.atrasado)}${p.despues ? ` · y ${elDia(p.despues.valor, p.despues.fecha)}` : ''}` : `Paga ${elDia(p.pagaTotal ? p.total : p.minimo, p.fecha)}`;
      return { titulo: `${t.nombre}${t.archivada ? ' (oculta)' : ''}`, saldo: e.saldo, sub, tarjeta: t, avatar: iconoBanco(t.banco, t.nombre) || icono('tarjeta'), ruta: `tarjeta?id=${t.id}` };
    }),
    ...(d.deudas || []).filter((x) => x.estado !== 'cerrada').map((x) => {
      const e = estadoDeuda(x, d.pagosDeuda, h), sigue = e.proximaCuota ? elDia(e.proximaCuota.faltante, e.proximaCuota.fecha) : '';
      const sub = e.vencido > 0 ? `Atrasado ${formatoPesos(e.vencido)}${sigue && ` · y ${sigue}`}` : sigue && `Paga ${sigue}`;
      return { titulo: x.acreedor, saldo: capitalPendienteDeuda(x, d.pagosDeuda, h, e), sub, avatar: iconoBanco(x.acreedor) || icono('deudas'), ruta: `deuda?id=${x.id}` };
    }),
  ];
  // Las tarjetas salen todas; la que está en $0 dice cuánto cupo queda.
  for (const f of filas) if (f.tarjeta && f.saldo <= 0 && f.tarjeta.cupo > 0) f.sub = `Libre ${formatoPesos(f.tarjeta.cupo - f.saldo)}`;
  const visibles = filas.filter((f) => f.tarjeta || f.saldo > 0);
  return { cupo, total: filas.reduce((s, f) => s + f.saldo, 0), tarjeta: html`<div class="tarjeta">
    <h2 class="tarjeta__titulo">Debo</h2>
    ${visibles.length ? html`<div class="pl-filas">${visibles.map((f) => fila({ titulo: f.titulo, subtitulo: f.sub, derecha: cifra(f.saldo, { tam: 's' }), avatar: f.avatar, ruta: f.ruta }))}</div>` : ''}
    ${filas.length ? '' : html`<div><a class="btn btn--texto btn--chico" href="#/deudas">Agregar deuda o tarjeta</a></div>`}
  </div>` };
}

// Tengo y Debo en una misma barra: de un vistazo se ve cuál pesa más. El cupo de las tarjetas va aparte, con la suya.
function resumenPlata(tengo, debo, enRojo, cupo) {
  const libre = cupo.total > 0 ? Math.max(0, Math.min(100, Math.round(100 * cupo.libre / cupo.total))) : 0;
  const trozo = (clase, parte) => (parte > 0 ? html`<i class="${clase}" style="flex-grow:${parte}"></i>` : '');
  return html`<section class="tarjeta pl-res" aria-label="Resumen">
    <div class="pl-dos"><p class="pl-tengo">Tengo ${cifra(tengo, { tam: 'l', signo: enRojo })}</p><p class="pl-debo">Debo ${cifra(debo, { tam: 'l' })}</p></div>
    <div class="pl-barra" aria-hidden="true">${trozo('pl-tengo', tengo)}${trozo('pl-debo', debo)}</div>
    ${cupo.total > 0 ? html`<p class="pl-cupo">Cupo libre en tarjetas: <strong>${formatoPesos(cupo.libre)}</strong> de ${formatoPesos(cupo.total)}</p>
    <div class="pl-barra" aria-hidden="true"><i class="pl-tengo" style="width:${libre}%"></i></div>` : ''}
  </section>`;
}

function renderCuentas(cont) {
  const filas = saldosCuentas(store.datos());
  const activas = filas.filter((x) => !x.cuenta.archivada);
  const archivadas = filas.filter((x) => x.cuenta.archivada);
  const cap = partesCapital(store.datos(), hoy());
  const total = filas.reduce((s, x) => s + x.saldo, 0); // igual que capitalTotal: incluye archivadas
  const debo = tarjetaDebo(store.datos(), hoy());
  pintar(cont, html`
    <div class="in-cuerpo">
      <div class="in-lado">${resumenPlata(total, debo.total, total + faltaPorPoner(filas) < 0, debo.cupo)}</div>
      <div class="pila pila--grande">
      <div class="tarjeta">
        <h2 class="tarjeta__titulo">Tengo</h2>
        ${faltaPorPoner(filas) ? html`<div class="texto-2">Incluye cuentas donde falta poner cuánto tienes.</div>` : ''}
        ${cap.enLaCalle > 0 ? html`<div class="texto-2">Mi plata en total ${formatoPesos(cap.total)}. ${textoCapital(cap)}</div>` : ''}
        ${activas.length
          ? html`<div class="pl-filas">${activas.map(filaCuenta)}</div>`
          : listaVacia({ icono: 'cuentas', titulo: 'Aún no tienes cuentas', texto: 'Crea tu efectivo, Nequi, banco… y empieza con el saldo que tienes hoy.' })}
        <div class="hilera hilera--envolver">${boton('Agregar cuenta', { variante: 'texto', chico: true, attrs: { 'data-accion': 'nueva' } })}
        ${activas.length ? boton('Revisar saldos', { variante: 'texto', chico: true, attrs: { 'data-accion': 'cuadrar' } }) : ''}</div>
      </div>
      ${debo.tarjeta}
      ${archivadas.length ? html`<details class="detalles"><summary>Ocultas (${archivadas.length})</summary><div class="lista">${archivadas.map(filaCuenta)}</div></details>` : ''}
      </div>
    </div>`, { nueva: () => abrirFormCuenta(), cuadrar: async () => (await import('./cierre.js')).abrirCierre() });
}

// ---------- Detalle de cuenta ----------

function renderCuenta(cont, { id } = {}) {
  const c = store.obtener('cuentas', id);
  if (!c) {
    pintar(cont, listaVacia({ icono: 'buscar', titulo: 'No encontramos esta cuenta', accion: { texto: 'Ver cuentas', ruta: 'cuentas' } }));
    return;
  }
  const d = store.datos();
  const saldo = (saldosCuentas(d).find((x) => x.cuenta.id === id) || { saldo: 0 }).saldo;
  const movs = movimientosDeCuenta(d, id);
  const sinMovimientos = !movs.some((m) => m.ref.col !== 'cuentas');
  pintar(cont, html`
    <div class="pila pila--grande">
      ${c.saldoPorPoner ? html`<form class="tarjeta pila pila--chica" data-reg="poner-saldo" novalidate>
        ${campoDinero({ nombre: 'tieneHoy', etiqueta: `¿Cuánto tienes hoy en ${c.nombre}?` })}
        ${boton('Guardar', { tipo: 'submit', bloque: true })}
      </form>` : ''}
      <div class="tarjeta">
        <div class="hilera hilera--entre">
          <span class="texto-2">${textoTipo(c)}</span>
          ${c.archivada ? etiqueta('Oculta', 'neutro') : ''}
        </div>
        <h2>${c.nombre}</h2>
        ${cifra(saldo, { tam: 'xl', signo: saldo < 0 && !c.saldoPorPoner })}
        ${saldo >= 0 ? '' : c.saldoPorPoner ? boton(FALTA, { variante: 'texto', attrs: { 'data-accion': 'poner' } }) : etiqueta('En negativo', 'alerta')}
      </div>
      <div class="hilera hilera--envolver">
        ${boton('Pasé plata a otra cuenta', { variante: c.saldoPorPoner ? 'secundario' : 'primario', attrs: { 'data-accion': 'transferir' } })}
        ${boton('Editar', { variante: 'secundario', icono: 'editar', attrs: { 'data-accion': 'editar' } })}
        ${boton(c.archivada ? 'Mostrar otra vez' : 'Ocultar', { variante: 'secundario', attrs: { 'data-accion': 'archivar' } })}
      </div>
      <div class="pila pila--chica">
        <div class="seccion-titulo">Movimientos</div>
        ${movs.length
          ? html`<div class="lista">${movs.slice(0, 150).map((m) => fila({
            titulo: m.titulo,
            subtitulo: formatoFecha(m.fecha) + (m.detalle ? ' · ' + m.detalle : ''),
            derecha: cifra(m.valor, { tam: 's', signo: true }),
            attrs: { 'data-accion': 'mov', 'data-col': m.ref.col, 'data-ref': m.ref.id },
          }))}</div>`
          : listaVacia({ icono: 'movimientos', titulo: 'Sin movimientos todavía' })}
      </div>
      ${sinMovimientos ? boton('Borrar', { variante: 'texto', icono: 'borrar', bloque: true, attrs: { 'data-borra': '1', 'data-accion': 'borrar' } }) : ''}
    </div>`, {
    poner: () => $('[name="tieneHoy"]', cont).focus(),
    transferir: () => abrirMovimiento({ tipo: 'transferencia', cuentaId: id }),
    editar: () => abrirFormCuenta({ id }),
    archivar: async () => {
      const archivar = !c.archivada; // X55: actualizar cambia este mismo objeto
      await store.actualizar('cuentas', id, { archivada: archivar });
      toast(archivar ? 'Cuenta oculta. Su plata se sigue contando' : 'La cuenta sale otra vez en tu lista', { tipo: 'ok' });
    },
    borrar: async () => {
      if (await confirmar({ titulo: 'Borrar cuenta', mensaje: `¿Borrar la cuenta «${c.nombre}»? No tiene movimientos.`, aceptar: 'Borrar', peligro: true })) {
        await store.borrar('cuentas', id);
        await pausa();
        ir('cuentas');
        toast('Cuenta borrada', { accion: { texto: 'Deshacer', alTocar: () => store.fijar('cuentas', id, {}) } });
      }
    },
    mov: (el) => abrirOrigen(el.dataset.col, el.dataset.ref),
  });
  const formSaldo = $('[data-reg="poner-saldo"]', cont);
  if (formSaldo) alEnviar(formSaldo, async (v) => {
    if (!Number.isInteger(v.tieneHoy)) { mostrarErrores(formSaldo, { tieneHoy: 'Escribe cuánto tienes (puede ser 0)' }); return; }
    const saldoInicial = saldoInicialPara(v.tieneHoy, saldoCuenta(store.datos(), id), c.saldoInicial);
    await store.actualizar('cuentas', id, { saldoInicial, saldoPorPoner: false });
    toast('Saldo guardado', { tipo: 'ok' });
  });
}

/** Abre el registro que originó un movimiento. */
export function abrirOrigen(col, ref) {
  if (col === 'movimientos') {
    const m = store.obtener('movimientos', ref);
    if (m) abrirMovimiento({ tipo: m.tipo, id: ref });
  } else if (col === 'pagos') {
    const p = store.obtener('pagos', ref);
    if (p) abrirPagar(p.prestamoId, { pagoId: ref });
  } else if (col === 'prestamos') ir('prestamo', { id: ref });
  else if (col === 'tarjetas') ir('tarjeta', { id: ref });
  else if (col === 'cuentas') abrirFormCuenta({ id: ref });
  else abrirRef({ col, id: ref }).catch((e) => console.error('Abrir registro:', e?.message)); // colecciones nuevas: las abre su módulo
}

// ---------- Formulario de cuenta ----------

export function abrirFormCuenta({ id = null } = {}) {
  const c = id ? store.obtener('cuentas', id) : null;
  const primera = !c && !store.datos().cuentas.some((x) => !x.archivada); // casi todos empiezan por el efectivo: ya viene puesto
  return hojaForm({
    titulo: c ? 'Editar cuenta' : 'Nueva cuenta',
    contenido: html`
      <form class="pila" novalidate>
        ${campoTexto({ nombre: 'nombre', etiqueta: 'Nombre', valor: c?.nombre || (primera ? 'Efectivo' : ''), requerido: true, placeholder: 'Ej. Nequi, Bancolombia', attrs: { list: 'bancos-co', autocomplete: 'off' } })}${listaBancos()}
        ${selector({ nombre: 'tipo', etiqueta: 'Tipo', valor: c?.tipo || 'efectivo', opciones: TIPOS_CUENTA.map((t) => ({ valor: t.valor, texto: t.texto })) })}
        ${campoDinero({ nombre: 'saldoInicial', etiqueta: c?.saldoPorPoner ? '¿Cuánto tienes hoy?' : 'Saldo inicial', valor: c && !c.saldoPorPoner ? c.saldoInicial : null, ayuda: c && !c.saldoPorPoner ? 'Lo que tenías el día que creaste la cuenta.' : 'Lo que tienes hoy en esta cuenta.' })}
        ${boton('Guardar', { tipo: 'submit', bloque: true })}
      </form>`,
  }, (el, cerrar) => {
    const form = $('form', el);
    if (primera) form.elements.tipo.addEventListener('change', () => { if (form.elements.nombre.value === 'Efectivo') form.elements.nombre.value = ''; });
    alEnviar(form, async (v) => {
      const nombre = String(v.nombre || '').trim();
      if (!nombre) { mostrarErrores(form, { nombre: 'Escribe un nombre' }); return; }
      // Saldo en blanco no es $0: queda por poner. Al escribirlo (aunque sea 0) se quita la marca.
      const sinSaldo = v.saldoInicial === null && (!c || !!c.saldoPorPoner);
      let saldoInicial = Number.isInteger(v.saldoInicial) ? v.saldoInicial : 0;
      // Sin saldo puesto, lo escrito es lo que hay HOY: la misma cuenta que «¿Cuánto tienes hoy en X?».
      if (c?.saldoPorPoner && !sinSaldo) saldoInicial = saldoInicialPara(saldoInicial, saldoCuenta(store.datos(), c.id), c.saldoInicial);
      const campos = { nombre, tipo: v.tipo || 'efectivo', saldoInicial,
        ...(sinSaldo || c?.saldoPorPoner ? { saldoPorPoner: sinSaldo } : {}) };
      const r = c
        ? await store.actualizar('cuentas', c.id, campos)
        : await store.crear('cuentas', { ...campos, archivada: false });
      toast(c ? 'Cuenta actualizada' : 'Cuenta creada', { tipo: 'ok' });
      cerrar(r.id);
    });
  });
}
