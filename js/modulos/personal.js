// Módulo «personal» (siempre activo): gastos, ingresos, transferencias y gastos/ingresos fijos.
import { registrarModulo } from './registro.js';
import * as store from '../data/store.js';
import { toast, abrirHoja, html, boton, $ } from '../ui/ui.js';
import { hoy } from '../core/fechas.js';
import { formatoPesos } from '../core/dinero.js';
import { fechasRecurrentes, marcarHecho, loQueFalta, omitir, fechaAlBorrarPago, pedirAdelanto, deshacerSalto, textoAdelantado, cuentaDelFijo } from '../core/recurrentes.js';
import { transaccionesMovimientos } from '../core/capital.js';
import { abrirMovimiento } from '../screens/registrar.js';
import { abrirFormRecurrente, abrirAbono, deshacerPagoFijo } from '../screens/recurrentes.js';
import { elegirCuenta } from '../ui/saldo.js';
import { ofrecerRepartir } from '../screens/repartir.js';
import { formatoCorto } from '../core/fechas.js';

// C10: fecha futura → confirma el pago por adelantado y deja escoger la cuenta. Devuelve el id de cuenta o null.
function confirmarAdelantado(rec, fecha, cuentaRec) {
  const gasto = rec.tipo === 'gasto';
  const cuentas = store.datos().cuentas.filter((c) => !c.archivada && !c.deleted);
  return new Promise((resolver) => {
    let res = null;
    const { cerrada } = abrirHoja({
      titulo: gasto ? '¿Ya lo pagaste por adelantado?' : '¿Ya te pagaron por adelantado?',
      contenido: html`<form class="pila" novalidate>
        <p class="texto-2">${textoAdelantado(rec, fecha, hoy())}</p>
        <label class="campo"><span class="campo__etiqueta">${gasto ? 'Lo pagué con' : 'Entró a'}</span>
          <select class="campo__control" name="cuenta">${cuentas.map((c) => html`<option value="${c.id}" ${c.id === cuentaRec ? 'selected' : ''}>${c.nombre}</option>`)}</select></label>
        ${boton(gasto ? 'Sí, ya lo pagué' : 'Sí, ya me pagaron', { tipo: 'submit', bloque: true })}
        ${boton('Cancelar', { variante: 'texto', bloque: true, attrs: { 'data-cerrar': true } })}
      </form>`,
      alAbrir: (el, cerrar) => {
        $('form', el)?.addEventListener('submit', (ev) => { ev.preventDefault(); res = $('select', el)?.value || cuentaRec; cerrar(); });
      },
    });
    cerrada.then(() => resolver(res));
  });
}

async function marcar(rec, fecha) {
  const cuentaRec = cuentaDelFijo(store.datos(), rec);
  if (!cuentaRec) { toast('Primero crea una cuenta para registrarlo', { tipo: 'error' }); return; }
  const gasto = rec.tipo === 'gasto';
  let cuentaSel = cuentaRec;
  if (pedirAdelanto(fecha, hoy())) {
    cuentaSel = await confirmarAdelantado(rec, fecha, cuentaRec);
    if (!cuentaSel) return;
  }
  // T6: si no alcanza, se escoge otra cuenta ahí mismo (el fijo conserva la suya).
  const movimientos = store.datos().movimientos;
  const cuentaId = gasto ? await elegirCuenta({ cuentaId: cuentaSel, valor: loQueFalta(rec, movimientos).falta }) : cuentaSel;
  if (!cuentaId) return;
  const previa = rec.proximaFecha; // el objeto se muta al actualizar: guardar antes
  const { movimiento, cambios } = marcarHecho(rec, { fecha: hoy(), cuentaId, movimientos });
  const m = await store.crear('movimientos', movimiento);
  await store.actualizar('recurrentes', rec.id, cambios);
  const nomCuenta = store.obtener('cuentas', cuentaId)?.nombre;
  toast(`${gasto ? 'Pagado' : 'Recibido'}: ${rec.nombre} ${formatoPesos(movimiento.valor)}${nomCuenta ? ` · se anotó en ${nomCuenta}` : ''}`, {
    tipo: 'ok', duracion: 6000,
    accion: { texto: 'Deshacer', alTocar: () => deshacerPagoFijo(rec.id, m.id, previa) },
  });
  if (!gasto) ofrecerRepartir({ col: 'movimientos', id: m.id });
}

// C19: salta este mes y deja una marca con Deshacer.
async function saltar(rec) {
  const desde = rec.proximaFecha;
  const cambios = { ...omitir({ ...rec, proximaFecha: loQueFalta(rec, store.datos().movimientos).fecha }), ultimoSalto: { fecha: hoy(), desde } };
  await store.actualizar('recurrentes', rec.id, cambios);
  toast(`Saltado ${rec.frecuencia === 'dos-al-mes' ? 'esta vez' : 'este mes'}. Vuelve el ${formatoCorto(cambios.proximaFecha)}`, {
    tipo: 'ok', duracion: 6000,
    accion: { texto: 'Deshacer', alTocar: async () => {
      try { await store.actualizar('recurrentes', rec.id, { proximaFecha: desde, ultimoSalto: null }); toast('Listo, se deshizo'); }
      catch (e) { console.error('Deshacer salto:', e?.message); toast('No se pudo deshacer', { tipo: 'error' }); }
    } },
  });
}

// Deshacer desde Hoy: borra el pago y devuelve la fecha de la serie a la de esa ocurrencia.
async function deshacer(rec, movId) {
  const m = store.obtener('movimientos', movId);
  if (!m) return;
  const cubierta = fechaAlBorrarPago(rec, m, store.datos().movimientos);
  await store.borrar('movimientos', m.id);
  if (cubierta) {
    await store.actualizar('recurrentes', rec.id, { proximaFecha: cubierta });
    toast('Listo, se deshizo');
  } else if (m.parcial && m.recurrenteFecha === rec.proximaFecha) toast(`Listo, se deshizo. Te faltan ${formatoPesos(loQueFalta(rec, store.datos().movimientos).falta)}`);
  else toast('Listo, se borró el pago. Revisa la fecha del gasto fijo');
}

registrarModulo({
  id: 'personal', nombre: 'Finanzas personales', emoji: '👛', descripcion: 'Cuentas, gastos, ingresos y gastos fijos.',
  orden: 0, siempre: true, oculto: true,
  enlaces: [
    { texto: 'Gastos e ingresos fijos', emoji: '🔁', ruta: 'recurrentes' },
    { texto: 'Por pagar', emoji: '📅', ruta: 'agenda' },
  ],
  registrar: [
    { clave: 'gasto', emoji: '💸', texto: 'Gasto', abrir: () => abrirMovimiento({ tipo: 'gasto' }) },
    { clave: 'ingreso', emoji: '💰', texto: 'Ingreso', abrir: () => abrirMovimiento({ tipo: 'ingreso' }) },
    { clave: 'transferencia', emoji: '🔁', texto: 'Pasé plata a otra cuenta', abrir: () => abrirMovimiento({ tipo: 'transferencia' }) },
    { clave: 'fijo', emoji: '📆', texto: 'Gasto o ingreso fijo', abrir: () => abrirFormRecurrente() },
    { clave: 'cuadrar', emoji: '⚖️', texto: 'Revisar saldos', abrir: async () => (await import('../screens/cierre.js')).abrirCierre(), si: (d) => (d.cuentas || []).some((c) => !c.deleted && !c.archivada) },
  ],
  fechas: (datos, o) => fechasRecurrentes(datos, o),
  async ejecutar(clave, item) {
    const rec = store.obtener('recurrentes', item.extra?.recId);
    if (!rec) return;
    if (clave === 'deshacer' && String(item.clave || '').startsWith('rec-salto:')) {
      if (rec.ultimoSalto) { await store.actualizar('recurrentes', rec.id, deshacerSalto(rec)); toast('Listo, se deshizo'); }
      return;
    }
    if (clave === 'deshacer') { await deshacer(rec, item.extra?.movId); return; }
    if (clave === 'editar') {
      const m = store.obtener('movimientos', item.extra?.movId);
      if (m) abrirMovimiento({ tipo: m.tipo, id: m.id });
      return;
    }
    if (clave === 'abonar') await abrirAbono(rec.id);
    else if (clave === 'omitir') await saltar(rec);
    else if (clave === 'hecho') await marcar(rec, item.fecha);
  },
  editar: {
    movimientos: (id) => { const m = store.obtener('movimientos', id); return m ? abrirMovimiento({ tipo: m.tipo, id }) : null; },
    recurrentes: (id) => abrirFormRecurrente({ id }),
  },
  transacciones: (datos, desde, hasta) => transaccionesMovimientos(datos, desde, hasta),
});
