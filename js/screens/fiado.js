// Fiado rápido y abonos a la cuenta abierta de un vecino (tienda). Sin cuotas ni recargo.
import * as store from '../data/store.js';
import { html, $, toast, celebrar, boton, campoTexto, campoDinero, campoFecha, selector } from '../ui/ui.js';
import { formatoPesos, formatoMiles } from '../core/dinero.js';
import { hoy } from '../core/fechas.js';
import { nuevoId, modulosEfectivos } from '../data/esquema.js';
import { crearPago } from '../core/prestamos.js';
import { nombreSaludo } from '../core/clientes.js';
import { crearFiadoRapido, validarFiado, fiadosAbiertos, repartirAbono } from '../core/fiado.js';
import { negocioAlGuardar } from '../core/perfil.js';
import { hojaForm, alEnviar, mostrarErroresSeguro, opcionesCuentas, asegurarCuenta } from './cuentas.js';
import { opcionesClientes, conectarNuevoCliente, cuentaPorDefecto } from './inventario.js';
import * as inventario from './inventario.js';

const totalDe = (abiertos) => abiertos.reduce((s, x) => s + x.saldo, 0);

export async function abrirFiadoRapido({ clienteId = null } = {}) {
  const d = store.datos();
  const hoyF = hoy();
  const negocioId = negocioAlGuardar('', null, (d.negocios.find((n) => n.id === 'neg-compraventa') || d.negocios.find((n) => n.id !== 'neg-personal') || { id: 'neg-personal' }).id);
  const conInventario = modulosEfectivos(d.ajustes, d).has('compraventa') && (d.productos || []).some((x) => !x.deleted);
  return hojaForm({
    titulo: 'Le fié a alguien',
    contenido: html`
      <form class="pila" novalidate>
        ${selector({ nombre: 'clienteId', etiqueta: '¿A quién?', valor: clienteId || '', opciones: opcionesClientes(d, 'Elige a quién le fías'), requerido: true })}
        ${campoDinero({ nombre: 'valor', etiqueta: 'Valor', valor: null, requerido: true })}
        ${campoTexto({ nombre: 'nota', etiqueta: '¿Qué se llevó? (opcional)', placeholder: 'Ej: Mercado de la semana' })}
        ${campoFecha({ nombre: 'fecha', etiqueta: 'Fecha', valor: hoyF, requerido: true, max: hoyF })}
        ${campoFecha({ nombre: 'fechaCobro', etiqueta: '¿Cuándo te paga? (opcional)', valor: '' })}
        ${conInventario ? boton('Escoger productos del inventario', { variante: 'secundario', bloque: true, attrs: { 'data-inventario': '1' } }) : ''}
        <p class="texto-3">Se suma a su cuenta abierta. Sin cuotas ni recargo: te abona cuando pueda.</p>
        ${boton('Anotar fiado', { tipo: 'submit', bloque: true })}
      </form>`,
  }, (el, cerrar) => {
    const form = $('form', el);
    conectarNuevoCliente(form);
    $('[data-inventario]', form)?.addEventListener('click', () => {
      const cid = form.elements.namedItem('clienteId')?.value;
      cerrar(null);
      if (typeof inventario.abrirVenta === 'function') inventario.abrirVenta({ cobro: 'fiado', clienteId: cid && cid !== '__nuevo' ? cid : null });
      else toast('Abre Inventario › Vender para escoger productos', { tipo: 'info' });
    });
    alEnviar(form, async (v) => {
      const cid = v.clienteId === '__nuevo' ? '' : (v.clienteId || '');
      const valor = Number.isInteger(v.valor) ? v.valor : 0;
      const r = validarFiado({ clienteId: cid, valor, fecha: v.fecha });
      mostrarErroresSeguro(form, r.errores);
      if (!r.ok) return;
      const p = await store.crear('prestamos', crearFiadoRapido({ id: nuevoId(), clienteId: cid, valor, fecha: v.fecha, negocioId, nota: String(v.nota || '').trim(), fechaCobro: v.fechaCobro || null, ajustes: store.ajustes() }));
      const cli = store.obtener('clientes', cid);
      const debe = totalDe(fiadosAbiertos(store.datos(), cid, hoy()));
      toast(`Anotado: ${nombreSaludo(cli?.nombre) || 'Tu cliente'} te debe ${formatoPesos(debe)} en total`, { tipo: 'ok', duracion: 5000 });
      cerrar(p.id);
    });
  });
}

export async function abrirAbonoFiado(clienteId = null) {
  if (!(await asegurarCuenta())) return null;
  const d = store.datos();
  const hoyF = hoy();
  const todos = fiadosAbiertos(d, null, hoyF);
  if (!todos.length) { toast('Nadie te debe fiado por ahora.', { tipo: 'info' }); return null; }
  const conDeuda = [...new Set(todos.map((x) => x.prestamo.clienteId))]
    .map((id) => d.clientes.find((c) => c.id === id)).filter(Boolean)
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const ini = clienteId && conDeuda.some((c) => c.id === clienteId) ? clienteId : (conDeuda.length === 1 ? conDeuda[0].id : '');
  const debeDe = (id) => totalDe(todos.filter((x) => x.prestamo.clienteId === id));

  return hojaForm({
    titulo: 'Abono a la cuenta',
    contenido: html`
      <form class="pila" novalidate>
        ${selector({ nombre: 'clienteId', etiqueta: '¿Quién abona?', valor: ini, opciones: [{ valor: '', texto: 'Elige el cliente' }, ...conDeuda.map((c) => ({ valor: c.id, texto: c.nombre }))], requerido: true })}
        <p class="texto-2" data-debe aria-live="polite"></p>
        ${campoDinero({ nombre: 'valor', etiqueta: 'Valor del abono', valor: ini ? debeDe(ini) : null, requerido: true })}
        ${selector({ nombre: 'cuentaId', etiqueta: 'Cuenta a la que entra', valor: cuentaPorDefecto(d) || '', opciones: opcionesCuentas(d), requerido: true })}
        <p class="texto-3">Se descuenta primero del fiado más viejo.</p>
        ${boton('Registrar abono', { tipo: 'submit', bloque: true })}
      </form>`,
  }, (el, cerrar) => {
    const form = $('form', el);
    const F = (n) => form.elements.namedItem(n);
    const pintarDebe = (cambioCliente) => {
      const id = F('clienteId').value;
      $('[data-debe]', form).textContent = id ? `Debe ${formatoPesos(debeDe(id))}` : '';
      if (cambioCliente && id) F('valor').value = formatoMiles(debeDe(id));
    };
    F('clienteId').addEventListener('change', () => pintarDebe(true));
    pintarDebe(false);

    alEnviar(form, async (v) => {
      const cid = v.clienteId || '';
      const valor = Number.isInteger(v.valor) ? v.valor : 0;
      const errores = {};
      const abiertos = cid ? fiadosAbiertos(store.datos(), cid, hoy()) : [];
      if (!cid) errores.clienteId = 'Elige quién abona';
      if (!(valor >= 1)) errores.valor = 'Escribe el valor del abono';
      else if (cid && valor > totalDe(abiertos)) errores.valor = `El abono es mayor que lo que debe (${formatoPesos(totalDe(abiertos))})`;
      if (!v.cuentaId) errores.cuentaId = 'Elige la cuenta donde entró la plata';
      mostrarErroresSeguro(form, errores);
      if (Object.keys(errores).length) return;
      const { partes } = repartirAbono(abiertos, valor);
      const creados = [];
      for (const parte of partes) creados.push(await store.crear('pagos', crearPago({ prestamoId: parte.prestamoId, valor: parte.valor, fecha: hoy(), cuentaId: v.cuentaId, nota: 'Abono a la cuenta' })));
      const queda = totalDe(fiadosAbiertos(store.datos(), cid, hoy()));
      if (queda === 0) celebrar('¡Cuenta saldada!');
      toast(queda === 0 ? 'Abono registrado: ya no debe nada' : `Abono de ${formatoPesos(valor)} registrado · aún debe ${formatoPesos(queda)}`, {
        tipo: 'ok', duracion: 6000,
        accion: { texto: 'Deshacer', alTocar: async () => { for (const g of creados) await store.borrar('pagos', g.id); toast('Listo, se deshizo', { tipo: 'ok' }); } },
      });
      cerrar(creados[0]?.id || null);
    });
  });
}
