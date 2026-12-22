// Acciones sobre un préstamo: pagar, pago rápido, no pagó, descuento, pérdida.
import * as store from '../data/store.js';
import {
  html, $, toast, confirmar, celebrar, mostrarErrores, boton, campoDinero, campoFecha, campoArea, selector, etiqueta, errorCampo,
} from '../ui/ui.js';
import { formatoPesos, formatoMiles, leerPesos, revisarPesos } from '../core/dinero.js';
import { enlaceWhatsApp, textoRecordatorio, fechaDeCobro } from '../core/clientes.js';
import { esFechaValida, formatoCorto, hoy } from '../core/fechas.js';
import {
  estadoPrestamo, pagoSugerido, cuotasQueDebe, validarPago, vistaPreviaPago, textoVistaPago, marcarPerdida, cuentaParaCobro as cuentaCobroDe,
  crearPago, crearNoPago, crearDescuento, chipsPago, puedeMarcarNoPago,
} from '../core/prestamos.js';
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
    celebrar('¡Pago registrado!');
    const nomCta = store.datos().cuentas.find((c) => c.id === r.cuentaId)?.nombre;
    toast(`Cobrado ${formatoPesos(r.valor)}${nomCta ? ` · a ${nomCta}` : ''}`, { tipo: 'ok', duracion: 5000, accion: { texto: 'Editar', alTocar: () => abrirPagar(prestamoId, { pagoId: r.pago.id }) } });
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
  const n = pagoIds.length;
  if (n) {
    celebrar(`¡${n} pagos anotados!`);
    toast(`Anotaste ${n} pago${n === 1 ? '' : 's'} · ${formatoPesos(total)}`, {
      tipo: 'ok', duracion: 6000,
      accion: { texto: 'Deshacer', alTocar: async () => { for (const pid of pagoIds) await store.borrar('pagos', pid); toast('Listo, se deshizo', { tipo: 'info' }); } },
    });
  }
  if (omitidos) toast(`${omitidos} no se pudieron anotar: ábrelos uno por uno`, { tipo: 'info', duracion: 6000 });
  return { n, total, pagoIds, omitidos };
}

export async function noPago(prestamoId) {
  const ctx = contexto(prestamoId);
  if (!ctx) return;
  const { p, pagos, hoyF } = ctx;
  if (p.estado === 'renovado') { toast(AVISO_RENOVADO, { tipo: 'info' }); return; }
  if (!puedeMarcarNoPago(p, hoyF)) {
    if (p.fechaPrimeraCuota && hoyF < p.fechaPrimeraCuota) toast(`Todavía no le toca: la primera cuota es el ${formatoCorto(p.fechaPrimeraCuota)}`, { tipo: 'info' });
    else toast('Esta cuenta no tiene cuotas: no se marca «No pagó»', { tipo: 'info' });
    return;
  }
  const marca = estadoPrestamo(p, pagos, hoyF).marcaHoy;
  try {
    if (marca) {
      if (marca.tipo === 'pago' && !(await confirmar({ titulo: 'Ya hay un pago hoy', mensaje: '¿Reemplazar el pago de hoy por «No pagó»?', aceptar: 'Reemplazar', peligro: true }))) return;
      await store.borrar('pagos', marca.pagoId);
    }
    await store.crear('pagos', crearNoPago({ prestamoId, fecha: hoyF }));
    toast('Anotado: hoy no pagó', { tipo: 'info' });
  } catch (e) {
    toast('No se pudo anotar', { tipo: 'error' });
  }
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
  const valorIni = editado ? editado.valor : (valor ?? pagoSugerido(p, est));
  const cliente = store.obtener('clientes', p.clienteId);
  const chips = editado ? [] : chipsPago(valorIni || 0, { cuota: p.abierto ? 0 : p.valorCuota, saldo: est.saldo });
  const tel = ruta && cliente?.telefono ? String(cliente.telefono) : '';
  const wa = tel ? enlaceWhatsApp(tel, textoRecordatorio({ nombre: cliente.nombre, trato: cliente.trato, cuota: pagoSugerido(p, est), saldo: est.saldo, fecha: fechaDeCobro(est, hoyF), hoy: hoyF })) : null;
  const sinMarcaHoy = !est.marcaHoy;
  const verNoPago = ruta && !editado && sinMarcaHoy && puedeMarcarNoPago(p, hoyF);

  return hojaForm({
    titulo: editado ? 'Editar pago' : ruta ? 'Pagó otra cantidad' : 'Registrar pago',
    contenido: html`
      <form class="pila" novalidate>
        <p class="texto-2">${cliente?.nombre || 'Cliente'} · ${editado ? html`Saldo antes de este pago: ${formatoPesos(est.saldo)} · Hoy debe: ${formatoPesos(estadoPrestamo(p, store.datos().pagos.filter((x) => x.prestamoId === prestamoId), hoyF).saldo)}` : html`Saldo ${formatoPesos(est.saldo)}`}</p>
        ${est.cuotasVencidas > 0 ? (() => { const n = cuotasQueDebe(est); return html`<p class="hilera">${etiqueta(`Debe ${n} cuota${n === 1 ? '' : 's'}`, 'peligro')}<span class="texto-2">${est.diasAtraso > 0 ? `Atrasado ${est.diasAtraso} día${est.diasAtraso === 1 ? '' : 's'}` : 'No pagó hoy'}</span></p>`; })() : ''}
        ${campoDinero({ nombre: 'valor', etiqueta: 'Valor recibido', valor: valorIni || null, requerido: true })}
        ${chips.length ? html`<div class="rc2-chips" role="group" aria-label="Valores rápidos">${chips.map((v) => html`<button type="button" class="chip rc2-chip" data-chip="${v}">${v === est.saldo ? 'Todo · ' : v === Math.ceil((p.valorCuota || 0) / 1000) * 1000 && !p.abierto ? 'La cuota · ' : 'La mitad · '}${formatoPesos(v)}</button>`)}</div>` : ''}
        ${campoFecha({ nombre: 'fecha', etiqueta: 'Fecha', valor: editado ? editado.fecha : (fecha || hoyF), requerido: true, min: p.fechaInicio, max: hoyF })}
        ${selector({ nombre: 'cuentaId', etiqueta: 'Entró a la cuenta', valor: editado?.cuentaId || cuentaParaCobro(d, p) || '', opciones: opcionesCuentas(d, { incluir: editado?.cuentaId }), requerido: true })}
        ${campoArea({ nombre: 'nota', etiqueta: 'Nota (opcional)', valor: editado?.nota || '', filas: 2 })}
        <div class="p-vista-previa" data-vista aria-live="polite"></div>
        ${boton(editado ? 'Guardar cambios' : 'Registrar pago', { tipo: 'submit', bloque: true })}
        ${editado ? boton('Borrar pago', { variante: 'peligro', bloque: true, attrs: { 'data-eliminar': '1' } }) : ''}
        ${ruta && !editado ? html`<div class="rc2-contacto">
          ${tel ? html`<a class="btn btn--secundario rc2-btn" href="tel:${tel}">Llamar</a>` : ''}
          ${wa ? html`<a class="btn btn--secundario rc2-btn" href="${wa}" target="_blank" rel="noopener">WhatsApp</a>` : ''}
          ${verNoPago ? boton('No pagó', { variante: 'texto', attrs: { 'data-nopago': '1' } }) : ''}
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
    $('[data-nopago]', form)?.addEventListener('click', async () => { await noPago(prestamoId); cerrar(null); });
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
        celebrar('¡Pago registrado!');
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
