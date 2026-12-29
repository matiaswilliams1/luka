// Acciones sobre un préstamo: pagar, pago rápido, no pagó, descuento, pérdida.
import * as store from '../data/store.js';
import {
  html, $, toast, confirmar, celebrar, mostrarErrores, boton, campoDinero, campoFecha, campoArea, selector, etiqueta, errorCampo, crudo,
} from '../ui/ui.js';
import { formatoPesos, formatoMiles, leerPesos, revisarPesos } from '../core/dinero.js';
import { enlaceWhatsApp, enlaceWhatsAppLibre, textoCobroPrestamo, textoAbono, textoQueda, textoNoAbono, debeEnTotal } from '../core/clientes.js';
import { fiadosAbiertos } from '../core/fiado.js';
import { esFechaValida, formatoCorto, hoy, sumarDias, conEl } from '../core/fechas.js';
import {
  estadoPrestamo, pagoSugerido, cuotasQueDebe, validarPago, vistaPreviaPago, textoVistaPago, marcarPerdida, cuentaParaCobro as cuentaCobroDe,
  crearPago, crearNoPago, crearDescuento, chipsPago, puedeMarcarNoPago,
} from '../core/prestamos.js';
import { promesaVigente, textoPromesa, cuandoPromesa, opcionesPromesa } from '../core/promesa.js';
import { hojaForm, alEnviar, mostrarErroresSeguro, opcionesCuentas, asegurarCuenta } from './cuentas.js';

/** Si ese día el préstamo dice «No pagó», pregunta si se cambia por el pago. Devuelve la marca a borrar, null si no hay, o false si cancelan. */
async function marcaNoPago(pagos, fecha) {
  const marca = pagos.find((x) => x.tipo === 'nopago' && x.fecha === fecha);
  if (!marca) return null;
  const ok = await confirmar({ titulo: 'Ese día dice «No pagó»', mensaje: '¿Lo cambiamos por este pago?', aceptar: 'Sí, cambiar', cancelar: 'Cancelar' });
  return ok ? marca : false;
}

function contexto(prestamoId) {
  const d = store.datos();
  const p = store.obtener('prestamos', prestamoId);
  if (!p) return null;
  return { d, p, pagos: d.pagos.filter((x) => x.prestamoId === prestamoId), hoyF: hoy() };
}

/** C16: cuenta del último pago del cliente, si no la del préstamo, si no efectivo. */
const cuentaParaCobro = (d, p) => cuentaCobroDe(d, p);

// X1: el saldo de un préstamo renovado ya pasó al nuevo: sus pagos y perdones no se tocan.
const AVISO_RENOVADO = 'Este préstamo ya se renovó; borra primero el préstamo nuevo';

/** Botón del aviso para contarle al cliente: recibo del abono o, sin valor, que hoy no abonó. */
function avisarCliente(prestamoId, valor = null) {
  const { d, p, pagos, hoyF } = contexto(prestamoId);
  const c = store.obtener('clientes', p.clienteId);
  if (!c) return undefined;
  const est = estadoPrestamo(p, pagos, hoyF);
  // Un fiado es una sola cuenta con los demás fiados de la persona, y sin cuotas no hay «próximo pago» que anunciar.
  const resta = p.fiado ? fiadosAbiertos(d, c.id, hoyF).reduce((s, x) => s + x.saldo, 0) : est.saldo;
  const texto = valor == null ? textoNoAbono({ nombre: c.nombre, trato: c.trato, est })
    : textoAbono({ nombre: c.nombre, trato: c.trato, valor, resta, total: debeEnTotal(d, c.id, hoyF), est: p.fiado || p.abierto ? null : est });
  return { texto: 'Abrir WhatsApp', url: enlaceWhatsAppLibre(c.telefono, texto) };
}

// Un abono repartido entre fiados son varios pagos: el recibo dice el total que entregó la persona.
const delAbono = (g) => store.datos().pagos.filter((x) => (x.abonoDe || x.id) === (g.abonoDe || g.id)).reduce((s, x) => s + x.valor, 0);

// Núcleo del pago rápido, sin celebrar ni toast. Devuelve { pago } o { motivo } si no se pudo.
async function pagarSugerido(prestamoId, { preguntar }) {
  const ctx = contexto(prestamoId);
  if (!ctx) return { motivo: 'No encontramos ese préstamo' };
  const { d, p, pagos, hoyF } = ctx;
  if (p.estado === 'renovado') return { motivo: AVISO_RENOVADO };
  if (p.estado === 'perdida') return { motivo: 'Está como «Ya no paga». Toca «Volvió a pagar» primero' };
  const est = estadoPrestamo(p, pagos, hoyF);
  const valor = pagoSugerido(p, est);
  const cuentaId = cuentaParaCobro(d, p);
  if (valor < 1) return { motivo: 'Este préstamo no tiene saldo pendiente' };
  if (!cuentaId) { if (preguntar) abrirPagar(prestamoId, { valor }); return { motivo: 'Sin cuenta', silencio: true }; }
  const pago = { prestamoId, valor, fecha: hoyF, cuentaId };
  const v = validarPago({ prestamo: p, pagos, pago, hoy: hoyF });
  if (!v.ok) return { motivo: Object.values(v.errores)[0] || 'No se pudo registrar el pago' };
  const marcaNo = pagos.find((x) => x.tipo === 'nopago' && x.fecha === hoyF);
  if (marcaNo && !preguntar) return { motivo: 'Hoy dice «No pagó»' };
  const marca = await marcaNoPago(pagos, hoyF);
  if (marca === false) return { motivo: 'Cancelado', silencio: true };
  if (marca) await store.borrar('pagos', marca.id);
  return { pago: await store.crear('pagos', crearPago(pago)), valor, cuentaId };
}

export async function pagoRapido(prestamoId) {
  try {
    const r = await pagarSugerido(prestamoId, { preguntar: true });
    if (!r.pago) { if (!r.silencio) toast(r.motivo, { tipo: r.motivo.startsWith('Este préstamo') ? 'info' : 'error' }); return null; }
    const nomCta = store.datos().cuentas.find((c) => c.id === r.cuentaId)?.nombre;
    toast(`Te pagó ${formatoPesos(r.valor)}${nomCta ? ` · se anotó en ${nomCta}` : ''}`, { tipo: 'ok', duracion: 5000, enlace: avisarCliente(prestamoId, r.valor), accion: { texto: 'Deshacer', alTocar: async () => { await store.borrar('pagos', r.pago.id); toast('Listo, se deshizo'); } } });
    return r.pago;
  } catch (e) {
    toast('No se pudo registrar el pago', { tipo: 'error' });
    return null;
  }
}

/** Marcar varios: paga el sugerido de cada préstamo, uno por uno; los que no se pueden se omiten sin preguntar. */
export async function pagarVarios(prestamoIds) {
  const pagoIds = []; let total = 0; let omitidos = 0;
  for (const id of prestamoIds || []) {
    try {
      const r = await pagarSugerido(id, { preguntar: false });
      if (r.pago) { pagoIds.push(r.pago.id); total += r.valor; } else omitidos += 1;
    } catch (e) { omitidos += 1; }
  }
  const n = pagoIds.length, s = n === 1 ? '' : 's';
  const faltaron = omitidos ? `${omitidos} no se pud${omitidos === 1 ? 'o anotar: ábrelo' : 'ieron anotar: ábrelos uno por uno'}` : ''; // en el mismo aviso: uno aparte no salía
  if (n) {
    celebrar(`¡${n} pago${s} anotado${s}!`);
    toast(`Anotaste ${n} pago${s} · ${formatoPesos(total)}${faltaron && `. ${faltaron}`}`, {
      tipo: 'ok', duracion: 6000,
      accion: { texto: 'Deshacer', alTocar: async () => { for (const pid of pagoIds) await store.borrar('pagos', pid); toast('Listo, se deshizo', { tipo: 'info' }); } },
    });
  } else if (faltaron) toast(faltaron, { tipo: 'info', duracion: 6000 });
  return { n, total, pagoIds, omitidos };
}

export async function noPago(prestamoId) {
  const ctx = contexto(prestamoId);
  if (!ctx) return;
  const { p, pagos, hoyF } = ctx;
  if (p.estado === 'renovado') { toast(AVISO_RENOVADO, { tipo: 'info' }); return; }
  if (!puedeMarcarNoPago(p, hoyF)) {
    if (p.fechaPrimeraCuota && hoyF < p.fechaPrimeraCuota) toast(`Todavía no le toca: la primera cuota es ${conEl(p.fechaPrimeraCuota)}`, { tipo: 'info' });
    else toast('Esta cuenta no tiene cuotas: no se marca «No pagó»', { tipo: 'info' });
    return;
  }
  const marca = estadoPrestamo(p, pagos, hoyF).marcaHoy;
  try {
    if (marca?.tipo === 'nopago') { toast('Ya está anotado: hoy no pagó', { tipo: 'info' }); return; }
    if (marca) {
      if (marca.tipo === 'pago' && !(await confirmar({ titulo: 'Ya hay un pago hoy', mensaje: '¿Reemplazar el pago de hoy por «No pagó»?', aceptar: 'Reemplazar', peligro: true }))) return;
      await store.borrar('pagos', marca.pagoId);
    }
    const nueva = await store.crear('pagos', crearNoPago({ prestamoId, fecha: hoyF }));
    toast('Anotado: hoy no pagó', { tipo: 'info', enlace: avisarCliente(prestamoId), accion: { texto: 'Deshacer', alTocar: async () => {
      await store.borrar('pagos', nueva.id);
      if (marca) await store.actualizar('pagos', marca.pagoId, { deleted: false });
      toast('Listo, se deshizo');
    } } });
  } catch (e) {
    toast('No se pudo anotar', { tipo: 'error' });
  }
}

// ---------- Quedó de pagar ----------

/** Anota la promesa (o la quita con fecha null) en esos préstamos. Es solo una nota: no toca cuotas, saldo ni recargo. */
async function guardarPromesa(prestamoIds, fecha) {
  const antes = prestamoIds.map((id) => [id, store.obtener('prestamos', id)?.promesa || null]);
  const promesa = fecha ? { fecha, en: new Date().toISOString() } : null;
  for (const id of prestamoIds) await store.actualizar('prestamos', id, { promesa });
  toast(fecha ? `Anotado: quedó de pagar ${cuandoPromesa(fecha, hoy())}` : 'Promesa quitada', { tipo: 'ok', accion: { texto: 'Deshacer', alTocar: async () => {
    for (const [id, p] of antes) await store.actualizar('prestamos', id, { promesa: p });
    toast('Listo, se deshizo');
  } } });
}

const bloquePromesa = (hoyF) => html`
  <div class="pila pila--chica" data-promesa>
    <div class="rc2-chips" role="group" aria-label="¿Cuándo quedó de pagar?">
      ${opcionesPromesa(hoyF).map((o) => html`<button type="button" class="chip rc2-chip" data-fecha="${o.fecha}">${o.texto}</button>`)}
      <button type="button" class="chip rc2-chip" data-otra>Otra fecha</button>
    </div>
    <div class="pila pila--chica" data-otra-caja hidden>
      ${campoFecha({ nombre: 'fechaPromesa', etiqueta: '¿Qué día?', valor: '', min: sumarDias(hoyF, 1) })}
      ${boton('Anotar fecha', { variante: 'secundario', attrs: { 'data-anotar': '1' } })}
    </div>
    <p class="texto-3">Es solo una nota: la cuota y el recargo no cambian.</p>
  </div>`;

function conectarPromesa(caja, prestamoIds, alTerminar) {
  let guardando = false;
  const anotar = async (fecha) => {
    if (guardando) return;
    guardando = true;
    try { await guardarPromesa(prestamoIds, fecha); alTerminar(); }
    catch (e) { guardando = false; toast('No se pudo anotar', { tipo: 'error' }); }
  };
  caja.querySelectorAll('[data-fecha]').forEach((b) => b.addEventListener('click', () => anotar(b.dataset.fecha)));
  $('[data-otra]', caja).addEventListener('click', () => { $('[data-otra-caja]', caja).hidden = false; });
  const campo = $('[name="fechaPromesa"]', caja);
  const anotarOtra = () => {
    if (!esFechaValida(campo.value) || campo.value <= hoy()) { errorCampo(campo, 'Elige un día desde mañana'); return; }
    anotar(campo.value);
  };
  $('[data-anotar]', caja).addEventListener('click', anotarOtra);
  // En la hoja del cobro, Enter enviaría el formulario y anotaría un pago.
  campo.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); anotarOtra(); } });
}

/** Hoja «Quedó de pagar» (ficha, «Me deben» y fiados). Sirve para varios préstamos o fiados de la misma persona. */
export function abrirPromesa(prestamoIds) {
  const d = store.datos();
  const hoyF = hoy();
  const ps = prestamoIds.map((id) => store.obtener('prestamos', id)).filter(Boolean);
  if (!ps.length) return Promise.resolve(null);
  const actual = ps.map((p) => promesaVigente(p, d.pagos, hoyF)).find(Boolean);
  return hojaForm({
    titulo: 'Quedó de pagar',
    contenido: html`<form class="pila" novalidate>
      <p class="texto-2">${store.obtener('clientes', ps[0].clienteId)?.nombre || 'Cliente'}${actual ? html` · ${textoPromesa(actual, hoyF)}` : ''}</p>
      ${bloquePromesa(hoyF)}
      ${actual ? boton('Quitar promesa', { variante: 'texto', attrs: { 'data-quitar': '1' } }) : ''}
    </form>`,
  }, (el, cerrar) => {
    $('form', el).addEventListener('submit', (ev) => ev.preventDefault());
    conectarPromesa($('[data-promesa]', el), ps.map((p) => p.id), () => cerrar(true));
    $('[data-quitar]', el)?.addEventListener('click', async () => { await guardarPromesa(ps.map((p) => p.id), null); cerrar(true); });
  });
}

// ---------- Pagar ----------

export async function abrirPagar(prestamoId, { pagoId = null, valor = null, fecha = null, ruta = false } = {}) {
  const ctx = contexto(prestamoId);
  if (!ctx) { toast('No encontramos ese préstamo', { tipo: 'error' }); return null; }
  const { d, p, hoyF } = ctx;
  if (p.estado === 'renovado') { toast(AVISO_RENOVADO, { tipo: 'info', duracion: 5000 }); return null; }
  const editado = pagoId ? store.obtener('pagos', pagoId) : null;
  if (pagoId && !editado) { toast('No encontramos ese pago', { tipo: 'error' }); return null; }
  if (!(await asegurarCuenta())) return null;
  const otros = () => store.datos().pagos.filter((x) => x.prestamoId === prestamoId && x.id !== pagoId);
  const est = estadoPrestamo(p, otros(), hoyF);
  // Sin cuotas no se sabe cuánto abonó: el campo arranca vacío.
  const vacio = p.abierto === true && !editado && valor == null;
  const valorIni = editado ? editado.valor : vacio ? null : (valor ?? pagoSugerido(p, est));
  const cliente = store.obtener('clientes', p.clienteId);
  const chips = editado ? [] : chipsPago(valorIni || 0, { cuota: p.abierto ? 0 : p.valorCuota, saldo: est.saldo });
  if (vacio) chips.reverse(); // «Todo» primero
  const tel = ruta && cliente?.telefono ? String(cliente.telefono) : '';
  const wa = tel ? enlaceWhatsApp(tel, textoCobroPrestamo(p, est, { nombre: cliente.nombre, trato: cliente.trato, hoy: hoyF })) : null;
  const sinMarcaHoy = !est.marcaHoy;
  const verNoPago = ruta && !editado && sinMarcaHoy && puedeMarcarNoPago(p, hoyF);

  return hojaForm({
    titulo: editado ? 'Editar pago' : 'Me pagó',
    contenido: html`
      <form class="pila" novalidate>
        ${ruta && !editado ? html`<div class="rc2-contacto">
          ${verNoPago ? boton('No pagó', { variante: 'secundario', attrs: { 'data-nopago': '1' } }) : ''}
          ${boton('Quedó de pagar…', { variante: 'secundario', attrs: { 'data-quedo': '1', 'aria-expanded': 'false' } })}
        </div><div data-quedo-caja hidden>${bloquePromesa(hoyF)}</div>` : ''}
        <p class="texto-2">${cliente?.nombre || 'Cliente'} · ${editado ? html`En esta cuenta debía ${formatoPesos(est.saldo)} antes de este pago; ahora debe ${formatoPesos(estadoPrestamo(p, store.datos().pagos.filter((x) => x.prestamoId === prestamoId), hoyF).saldo)}` : html`Saldo ${formatoPesos(est.saldo)}`}</p>
        ${est.cuotasVencidas > 0 ? (() => { const n = cuotasQueDebe(est); const dias = `${est.diasAtraso} día${est.diasAtraso === 1 ? '' : 's'}`; return p.abierto || p.fiado ? html`<p class="hilera">${etiqueta(`Vencido hace ${dias}`, 'peligro')}</p>` : html`<p class="hilera">${etiqueta(`Debe ${n} cuota${n === 1 ? '' : 's'}`, 'peligro')}<span class="texto-2">${est.diasAtraso > 0 ? `Atrasado ${dias}` : 'No pagó hoy'}</span></p>`; })() : ''}
        ${campoDinero({ nombre: 'valor', etiqueta: 'Valor recibido', valor: valorIni || null, requerido: true })}
        ${chips.length ? html`<div class="rc2-chips" role="group" aria-label="Valores rápidos">${chips.map((v) => html`<button type="button" class="chip rc2-chip" data-chip="${v}">${v === est.saldo ? 'Todo · ' : v === Math.ceil((p.valorCuota || 0) / 1000) * 1000 && !p.abierto ? 'La cuota · ' : 'La mitad · '}${formatoPesos(v)}</button>`)}</div>` : ''}
        ${campoFecha({ nombre: 'fecha', etiqueta: 'Fecha', valor: editado ? editado.fecha : (fecha || hoyF), requerido: true, min: p.fechaInicio, max: hoyF })}
        ${selector({ nombre: 'cuentaId', etiqueta: 'Entró a', valor: editado?.cuentaId || cuentaParaCobro(d, p) || '', opciones: opcionesCuentas(d, { incluir: editado?.cuentaId }), requerido: true })}
        <div class="p-vista-previa" data-vista aria-live="polite"></div>
        <details class="detalles"${editado?.nota ? crudo(' open') : ''}><summary>Más opciones</summary>${campoArea({ nombre: 'nota', etiqueta: 'Nota (opcional)', valor: editado?.nota || '', filas: 2 })}</details>
        ${boton(editado ? 'Guardar cambios' : 'Guardar pago', { tipo: 'submit', bloque: true })}
        ${editado && editado.tipo !== 'nopago' ? html`<a class="btn btn--secundario btn--bloque" href="${avisarCliente(prestamoId, delAbono(editado))?.url || '#'}" target="_blank" rel="noopener">Abrir recibo en WhatsApp</a>` : ''}
        ${editado ? boton('Borrar pago', { variante: 'peligro', bloque: true, attrs: { 'data-eliminar': '1' } }) : ''}
        ${ruta && !editado ? html`<div class="rc2-contacto">
          ${tel ? html`<a class="btn btn--secundario rc2-btn" href="tel:${tel}">Llamar</a>` : ''}
          ${wa ? html`<a class="btn btn--secundario rc2-btn" href="${wa}" target="_blank" rel="noopener">WhatsApp</a>` : ''}
          <a class="btn btn--texto rc2-btn" href="#/prestamo?id=${prestamoId}" data-ver>Ver el préstamo ▸</a>
        </div>` : ''}
      </form>`,
  }, (el, cerrar) => {
    const form = $('form', el);
    const vista = $('[data-vista]', form);
    const pintarVista = () => {
      const v = leer();
      let texto = '';
      const saldo = estadoPrestamo(p, otros(), hoyF).saldo;
      const campo = form.elements.valor;
      if (v.valor > saldo) {
        vista.textContent = '';
        errorCampo(campo, `El pago supera el saldo de ${formatoPesos(saldo)}`);
        return;
      }
      if (revisarPesos(campo.value).valor !== null) errorCampo(campo, null); // si no se entendió, deja el aviso que puso el campo
      if (v.valor >= 1 && esFechaValida(v.fecha)) {
        try {
          const r = vistaPreviaPago(p, otros(), { valor: v.valor, fecha: v.fecha }, hoyF);
          texto = textoVistaPago(r, v.valor);
        } catch (e) { texto = ''; }
      }
      vista.textContent = texto;
    };
    const leer = () => {
      const f = new FormData(form);
      const crudoValor = String(f.get('valor') || '');
      return { valor: (leerPesos(crudoValor) ?? 0), fecha: String(f.get('fecha') || ''), cuentaId: String(f.get('cuentaId') || ''), nota: String(f.get('nota') || '').trim() };
    };
    form.querySelectorAll('[data-chip]').forEach((b) => b.addEventListener('click', () => {
      const campo = form.elements.valor;
      if (!campo) return;
      campo.value = formatoMiles(Number(b.dataset.chip));
      campo.dispatchEvent(new Event('input', { bubbles: true }));
    }));
    $('[data-nopago]', form)?.addEventListener('click', async (ev) => { ev.currentTarget.disabled = true; await noPago(prestamoId); cerrar(null); });
    $('[data-quedo]', form)?.addEventListener('click', (ev) => {
      const caja = $('[data-quedo-caja]', form);
      caja.hidden = !caja.hidden;
      ev.currentTarget.setAttribute('aria-expanded', String(!caja.hidden));
    });
    if (ruta && !editado) conectarPromesa($('[data-promesa]', form), [prestamoId], () => cerrar(null));
    // X34: cerrar la hoja hace «atrás» y anulaba el enlace; cambiar la dirección ya la cierra.
    $('[data-ver]', form)?.addEventListener('click', (ev) => { ev.preventDefault(); location.replace(ev.currentTarget.getAttribute('href')); });
    form.addEventListener('input', pintarVista);
    form.addEventListener('change', pintarVista);
    pintarVista();

    $('[data-eliminar]', form)?.addEventListener('click', async () => {
      if (await confirmar({ titulo: 'Borrar pago', mensaje: `¿Borrar este pago de ${formatoPesos(editado.valor)}? Ese dinero se quita de la cuenta donde entró.`, aceptar: 'Borrar', peligro: true })) {
        await store.borrar('pagos', pagoId);
        toast('Pago borrado', { tipo: 'info', duracion: 6000, accion: { texto: 'Deshacer', alTocar: () => store.actualizar('pagos', pagoId, { deleted: false }) } });
        cerrar(null);
      }
    });

    alEnviar(form, async () => {
      const v = leer();
      const pago = { id: pagoId || undefined, prestamoId, valor: v.valor || 0, fecha: v.fecha, cuentaId: v.cuentaId || null };
      const r = validarPago({ prestamo: p, pagos: otros(), pago, hoy: hoyF });
      if (!r.ok) { mostrarErroresSeguro(form, r.errores); return; }
      mostrarErrores(form, {});
      const marca = await marcaNoPago(otros(), v.fecha);
      if (marca === false) return;
      if (marca) await store.borrar('pagos', marca.id);
      if (editado) {
        await store.actualizar('pagos', pagoId, { valor: v.valor, fecha: v.fecha, cuentaId: v.cuentaId, nota: v.nota });
        toast('Pago actualizado', { tipo: 'ok' });
        cerrar(pagoId);
      } else {
        const c = await store.crear('pagos', crearPago({ prestamoId, valor: v.valor, fecha: v.fecha, cuentaId: v.cuentaId, nota: v.nota }));
        const queda = estadoPrestamo(p, store.datos().pagos.filter((x) => x.prestamoId === prestamoId), hoyF).saldo;
        const deshacer = { texto: 'Deshacer', alTocar: async () => {
          await store.borrar('pagos', c.id);
          if (marca) await store.actualizar('pagos', marca.id, { deleted: false });
          toast('Listo, se deshizo');
        } };
        if (queda === 0) celebrar('¡Terminó de pagar!');
        toast(`Te pagó ${formatoPesos(v.valor)} · ${textoQueda(queda, debeEnTotal(store.datos(), p.clienteId, hoyF))}`, { tipo: 'ok', enlace: avisarCliente(prestamoId, v.valor), accion: deshacer });
        cerrar(c.id);
      }
    });
  });
}

// ---------- Descuento ----------

export async function abrirDescuento(prestamoId, { pagoId = null } = {}) {
  const ctx = contexto(prestamoId);
  if (!ctx) { toast('No encontramos ese préstamo', { tipo: 'error' }); return null; }
  const { p, hoyF } = ctx;
  if (p.estado === 'renovado') { toast(AVISO_RENOVADO, { tipo: 'info', duracion: 5000 }); return null; }
  const editado = pagoId ? store.obtener('pagos', pagoId) : null;
  const otros = () => store.datos().pagos.filter((x) => x.prestamoId === prestamoId && x.id !== pagoId);
  const saldo = estadoPrestamo(p, otros(), hoyF).saldo;

  return hojaForm({
    titulo: editado ? 'Editar lo perdonado' : 'Perdonar una parte',
    contenido: html`
      <form class="pila" novalidate>
        <p class="texto-2">Perdonar una parte rebaja lo que debe el cliente. No mueve plata de tus cuentas. Saldo actual: ${formatoPesos(saldo)}.</p>
        ${campoDinero({ nombre: 'valor', etiqueta: 'Valor que le perdonas', valor: editado?.valor || null, requerido: true })}
        ${campoFecha({ nombre: 'fecha', etiqueta: 'Fecha', valor: editado?.fecha || hoyF, requerido: true, min: p.fechaInicio, max: hoyF })}
        ${campoArea({ nombre: 'motivo', etiqueta: 'Motivo', valor: editado?.motivo || '', filas: 2, placeholder: 'Ej. pagó anticipado' })}
        ${boton(editado ? 'Guardar cambios' : 'Perdonar', { tipo: 'submit', bloque: true })}
        ${editado ? boton('Borrar lo perdonado', { variante: 'peligro', bloque: true, attrs: { 'data-eliminar': '1' } }) : ''}
      </form>`,
  }, (el, cerrar) => {
    const form = $('form', el);
    $('[data-eliminar]', form)?.addEventListener('click', async () => {
      if (await confirmar({ titulo: 'Borrar lo perdonado', mensaje: '¿Borrar esto que perdonaste? El saldo del cliente vuelve a subir.', aceptar: 'Borrar', peligro: true })) {
        await store.borrar('pagos', pagoId);
        toast('Borrado', { tipo: 'info', duracion: 6000, accion: { texto: 'Deshacer', alTocar: () => store.actualizar('pagos', pagoId, { deleted: false }) } });
        cerrar(null);
      }
    });
    alEnviar(form, async (v) => {
      const errores = {};
      const valor = Number.isInteger(v.valor) ? v.valor : 0;
      const motivo = String(v.motivo || '').trim();
      if (valor < 1) errores.valor = 'Escribe cuánto le perdonas';
      else if (valor > saldo) errores.valor = `Lo que perdonas supera el saldo de ${formatoPesos(saldo)}`;
      if (!esFechaValida(v.fecha) || v.fecha > hoyF) errores.fecha = 'Elige una fecha válida (no futura)';
      if (!motivo) errores.motivo = 'Escribe el motivo';
      mostrarErrores(form, errores);
      if (Object.keys(errores).length) return;
      if (editado) {
        await store.actualizar('pagos', pagoId, { valor, fecha: v.fecha, motivo });
        toast('Actualizado', { tipo: 'ok' });
        cerrar(pagoId);
      } else {
        const c = await store.crear('pagos', crearDescuento({ prestamoId, valor, motivo, fecha: v.fecha }));
        toast('Listo, le perdonaste esa parte', { tipo: 'ok' });
        cerrar(c.id);
      }
    });
  });
}

// ---------- Pérdida ----------

export async function abrirPerdida(prestamoId) {
  const ctx = contexto(prestamoId);
  if (!ctx) { toast('No encontramos ese préstamo', { tipo: 'error' }); return false; }
  const { p, pagos, hoyF } = ctx;
  const saldo = estadoPrestamo(p, pagos, hoyF).saldo;
  const r = await hojaForm({
    titulo: 'Ya no me va a pagar',
    contenido: html`
      <form class="pila" novalidate>
        <p class="texto-2">Quedan ${formatoPesos(saldo)} por cobrar. Al marcarlo así sale de lo que tienes por cobrar y de tu patrimonio, y queda en «Ya no pagan». La mora deja de correr. Si vuelve a pagar, lo puedes reactivar.</p>
        ${campoArea({ nombre: 'motivo', etiqueta: 'Motivo (opcional)', filas: 2, placeholder: 'Ej. no responde hace meses' })}
        ${boton('Ya no me va a pagar', { tipo: 'submit', variante: 'secundario', bloque: true })}
      </form>`,
  }, (el, cerrar) => {
    const form = $('form', el);
    alEnviar(form, async (v) => {
      await store.actualizar('prestamos', prestamoId, marcarPerdida(p, pagos, hoyF, String(v.motivo || '').trim()));
      toast('Anotado: ya no te va a pagar', { tipo: 'info' });
      cerrar('si');
    });
  });
  return r === 'si';
}
