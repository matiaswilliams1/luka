// Acciones sobre un préstamo: pagar, pago rápido, no pagó, descuento, pérdida.
import * as store from '../data/store.js';
import {
  html, $, toast, confirmar, celebrar, mostrarErrores, boton, campoDinero, campoFecha, campoArea, selector, etiqueta, errorCampo,
} from '../ui/ui.js';
import { formatoPesos, leerPesos, revisarPesos } from '../core/dinero.js';
import { esFechaValida, hoy } from '../core/fechas.js';
import {
  estadoPrestamo, pagoSugerido, cuotasQueDebe, validarPago, vistaPreviaPago, marcarPerdida,
  crearPago, crearNoPago, crearDescuento,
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

/** Cuenta para un pago rápido: la del préstamo, si no la primera de efectivo, si no la primera. */
function cuentaParaCobro(d, p) {
  const activas = d.cuentas.filter((c) => !c.archivada);
  if (p.cuentaId && activas.some((c) => c.id === p.cuentaId)) return p.cuentaId;
  return (activas.find((c) => c.tipo === 'efectivo') || activas[0])?.id || null;
}

// Núcleo del pago rápido, sin celebrar ni toast. Devuelve { pago } o { motivo } si no se pudo.
async function pagarSugerido(prestamoId, { preguntar }) {
  const ctx = contexto(prestamoId);
  if (!ctx) return { motivo: 'No encontramos ese préstamo' };
  const { d, p, pagos, hoyF } = ctx;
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
  return { pago: await store.crear('pagos', crearPago(pago)), valor };
}

export async function pagoRapido(prestamoId) {
  try {
    const r = await pagarSugerido(prestamoId, { preguntar: true });
    if (!r.pago) { if (!r.silencio) toast(r.motivo, { tipo: r.motivo.startsWith('Este préstamo') ? 'info' : 'error' }); return null; }
    celebrar('¡Pago registrado!');
    toast(`Pago de ${formatoPesos(r.valor)} registrado`, { tipo: 'ok', duracion: 5000, accion: { texto: 'Editar', alTocar: () => abrirPagar(prestamoId, { pagoId: r.pago.id }) } });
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

export async function abrirPagar(prestamoId, { pagoId = null, valor = null, fecha = null } = {}) {
  const ctx = contexto(prestamoId);
  if (!ctx) { toast('No encontramos ese préstamo', { tipo: 'error' }); return null; }
  const { d, p, hoyF } = ctx;
  const editado = pagoId ? store.obtener('pagos', pagoId) : null;
  if (pagoId && !editado) { toast('No encontramos ese pago', { tipo: 'error' }); return null; }
  if (!(await asegurarCuenta())) return null;
  const otros = () => store.datos().pagos.filter((x) => x.prestamoId === prestamoId && x.id !== pagoId);
  const est = estadoPrestamo(p, otros(), hoyF);
  const valorIni = editado ? editado.valor : (valor ?? pagoSugerido(p, est));
  const cliente = store.obtener('clientes', p.clienteId);

  return hojaForm({
    titulo: editado ? 'Editar pago' : 'Registrar pago',
    contenido: html`
      <form class="pila" novalidate>
        <p class="texto-2">${cliente?.nombre || 'Cliente'} · Saldo ${formatoPesos(est.saldo)}</p>
        ${est.cuotasVencidas > 0 ? (() => { const n = cuotasQueDebe(est); return html`<p class="hilera">${etiqueta(`Debe ${n} cuota${n === 1 ? '' : 's'}`, 'peligro')}<span class="texto-2">Atrasado ${est.diasAtraso} día${est.diasAtraso === 1 ? '' : 's'}</span></p>`; })() : ''}
        ${campoDinero({ nombre: 'valor', etiqueta: 'Valor recibido', valor: valorIni || null, requerido: true })}
        ${campoFecha({ nombre: 'fecha', etiqueta: 'Fecha', valor: editado ? editado.fecha : (fecha || hoyF), requerido: true, min: p.fechaInicio, max: hoyF })}
        ${selector({ nombre: 'cuentaId', etiqueta: 'Entró a la cuenta', valor: editado?.cuentaId || cuentaParaCobro(d, p) || '', opciones: opcionesCuentas(d), requerido: true })}
        ${campoArea({ nombre: 'nota', etiqueta: 'Nota (opcional)', valor: editado?.nota || '', filas: 2 })}
        <div class="p-vista-previa" data-vista aria-live="polite"></div>
        ${boton(editado ? 'Guardar cambios' : 'Registrar pago', { tipo: 'submit', bloque: true })}
        ${editado ? boton('Borrar pago', { variante: 'peligro', bloque: true, attrs: { 'data-eliminar': '1' } }) : ''}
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
          const partes = [];
          if (r.moraCubierta > 0) partes.push(`Paga ${formatoPesos(r.moraCubierta)} de mora`);
          const falta = r.saldoDespues > 0 ? estadoPrestamo(p, [...otros(), { prestamoId, tipo: 'pago', fecha: v.fecha, valor: v.valor, createdAt: '9999' }], hoyF) : null;
          const sig = falta?.cuotas.find((c) => c.faltante > 0);
          partes.push(r.cuotasCubiertas === 0 && sig ? `Abona a la cuota ${sig.n} · faltan ${formatoPesos(sig.faltante)}`
            : r.cuotasCubiertas === 1 ? 'Cubre 1 cuota' : `Cubre ${r.cuotasCubiertas} cuotas`);
          partes.push(r.saldoDespues > 0 ? `Queda debiendo ${formatoPesos(r.saldoDespues)}` : 'Queda pagado por completo');
          texto = partes.join(' · ');
        } catch (e) { texto = ''; }
      }
      vista.textContent = texto;
    };
    const leer = () => {
      const f = new FormData(form);
      const crudoValor = String(f.get('valor') || '');
      return { valor: (leerPesos(crudoValor) ?? 0), fecha: String(f.get('fecha') || ''), cuentaId: String(f.get('cuentaId') || ''), nota: String(f.get('nota') || '').trim() };
    };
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
  const editado = pagoId ? store.obtener('pagos', pagoId) : null;
  const otros = () => store.datos().pagos.filter((x) => x.prestamoId === prestamoId && x.id !== pagoId);
  const saldo = estadoPrestamo(p, otros(), hoyF).saldo;

  return hojaForm({
    titulo: editado ? 'Editar descuento' : 'Dar un descuento',
    contenido: html`
      <form class="pila" novalidate>
        <p class="texto-2">Un descuento rebaja lo que debe el cliente. No mueve plata de tus cuentas. Saldo actual: ${formatoPesos(saldo)}.</p>
        ${campoDinero({ nombre: 'valor', etiqueta: 'Valor del descuento', valor: editado?.valor || null, requerido: true })}
        ${campoFecha({ nombre: 'fecha', etiqueta: 'Fecha', valor: editado?.fecha || hoyF, requerido: true, min: p.fechaInicio, max: hoyF })}
        ${campoArea({ nombre: 'motivo', etiqueta: 'Motivo', valor: editado?.motivo || '', filas: 2, placeholder: 'Ej. pagó anticipado' })}
        ${boton(editado ? 'Guardar cambios' : 'Aplicar descuento', { tipo: 'submit', bloque: true })}
        ${editado ? boton('Borrar descuento', { variante: 'peligro', bloque: true, attrs: { 'data-eliminar': '1' } }) : ''}
      </form>`,
  }, (el, cerrar) => {
    const form = $('form', el);
    $('[data-eliminar]', form)?.addEventListener('click', async () => {
      if (await confirmar({ titulo: 'Borrar descuento', mensaje: '¿Borrar este descuento? El saldo del cliente vuelve a subir.', aceptar: 'Borrar', peligro: true })) {
        await store.borrar('pagos', pagoId);
        toast('Descuento borrado', { tipo: 'info', duracion: 6000, accion: { texto: 'Deshacer', alTocar: () => store.actualizar('pagos', pagoId, { deleted: false }) } });
        cerrar(null);
      }
    });
    alEnviar(form, async (v) => {
      const errores = {};
      const valor = Number.isInteger(v.valor) ? v.valor : 0;
      const motivo = String(v.motivo || '').trim();
      if (valor < 1) errores.valor = 'Escribe el valor del descuento';
      else if (valor > saldo) errores.valor = `El descuento supera el saldo de ${formatoPesos(saldo)}`;
      if (!esFechaValida(v.fecha) || v.fecha > hoyF) errores.fecha = 'Elige una fecha válida (no futura)';
      if (!motivo) errores.motivo = 'Escribe el motivo';
      mostrarErrores(form, errores);
      if (Object.keys(errores).length) return;
      if (editado) {
        await store.actualizar('pagos', pagoId, { valor, fecha: v.fecha, motivo });
        toast('Descuento actualizado', { tipo: 'ok' });
        cerrar(pagoId);
      } else {
        const c = await store.crear('pagos', crearDescuento({ prestamoId, valor, motivo, fecha: v.fecha }));
        toast('Descuento aplicado', { tipo: 'ok' });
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
    titulo: 'Marcar como pérdida',
    contenido: html`
      <form class="pila" novalidate>
        <p class="texto-2">Quedan ${formatoPesos(saldo)} por cobrar. Al marcarlo como pérdida sale de tu cartera y de tu patrimonio, y queda guardado en los reportes. La mora deja de correr.</p>
        ${campoArea({ nombre: 'motivo', etiqueta: 'Motivo (opcional)', filas: 2, placeholder: 'Ej. no responde hace meses' })}
        ${boton('Marcar como pérdida', { tipo: 'submit', variante: 'peligro', bloque: true })}
      </form>`,
  }, (el, cerrar) => {
    const form = $('form', el);
    alEnviar(form, async (v) => {
      await store.actualizar('prestamos', prestamoId, marcarPerdida(p, pagos, hoyF, String(v.motivo || '').trim()));
      toast('Marcado como pérdida', { tipo: 'info' });
      cerrar('si');
    });
  });
  return r === 'si';
}
