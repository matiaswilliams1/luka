// Fiado rápido y abonos a la cuenta abierta de un vecino (tienda). Sin cuotas ni recargo.
import * as store from '../data/store.js';
import { html, $, montar, toast, celebrar, boton, campoTexto, campoDinero, campoFecha, selector } from '../ui/ui.js';
import { formatoPesos, formatoMiles, leerPesos } from '../core/dinero.js';
import { hoy } from '../core/fechas.js';
import { nuevoId, modulosEfectivos } from '../data/esquema.js';
import { crearPago, estadoPrestamo } from '../core/prestamos.js';
import { nombreSaludo, quienMeDebe, textoAbono, textoQueda, debeEnTotal, enlaceWhatsAppLibre } from '../core/clientes.js';
import { crearFiadoRapido, validarFiado, fiadosAbiertos, repartirAbono } from '../core/fiado.js';
import { negocioAlGuardar, mostrarNegocio } from '../core/perfil.js';
import { hojaForm, alEnviar, mostrarErroresSeguro, opcionesCuentas, asegurarCuenta } from './cuentas.js';
import { opcionesClientes, conectarNuevoCliente, cuentaPorDefecto } from './inventario.js';
import * as inventario from './inventario.js';
import { abrirPromesa } from './prestamo-acciones.js';

const totalDe = (abiertos) => abiertos.reduce((s, x) => s + x.saldo, 0);

export async function abrirFiadoRapido({ clienteId = null, valor = null } = {}) {
  const d = store.datos();
  const hoyF = hoy();
  const propios = d.negocios.filter((n) => !n.deleted && n.id !== 'neg-personal' && n.id !== 'neg-prestamos'); // un fiado es mercancía, no préstamo
  const negocioIni = negocioAlGuardar('', null, (propios.find((n) => n.id === 'neg-compraventa') || propios[0] || { id: 'neg-personal' }).id);
  const conInventario = modulosEfectivos(d.ajustes, d).has('compraventa') && (d.productos || []).some((x) => !x.deleted);
  return hojaForm({
    titulo: 'Le fié a alguien',
    contenido: html`
      <form class="pila" novalidate>
        ${selector({ nombre: 'clienteId', etiqueta: '¿A quién?', valor: clienteId || '', opciones: opcionesClientes(d, 'Elige a quién le fías'), requerido: true })}
        ${campoDinero({ nombre: 'valor', etiqueta: 'Valor', valor, requerido: true })}
        ${campoTexto({ nombre: 'nota', etiqueta: '¿Qué se llevó? (opcional)', placeholder: 'Ej: Mercado de la semana' })}
        ${mostrarNegocio(d) && propios.length !== 1 ? selector({ nombre: 'negocioId', etiqueta: 'Negocio', valor: negocioIni, opciones: d.negocios.map((n) => ({ valor: n.id, texto: n.nombre })) }) : ''}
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
      const [fecha, fechaCobro, nota] = ['fecha', 'fechaCobro', 'nota'].map((n) => form.elements.namedItem(n)?.value || '');
      cerrar(null);
      if (typeof inventario.abrirVenta === 'function') inventario.abrirVenta({ cobro: 'fiado', clienteId: cid && cid !== '__nuevo' ? cid : '', fecha, fechaCobro, nota });
      else toast('Abre Inventario › Vender para escoger productos', { tipo: 'info' });
    });
    alEnviar(form, async (v) => {
      const cid = v.clienteId === '__nuevo' ? '' : (v.clienteId || '');
      const valor = Number.isInteger(v.valor) ? v.valor : 0;
      const r = validarFiado({ clienteId: cid, valor, fecha: v.fecha });
      mostrarErroresSeguro(form, r.errores);
      if (!r.ok) return;
      const p = await store.crear('prestamos', crearFiadoRapido({ id: nuevoId(), clienteId: cid, valor, fecha: v.fecha, negocioId: v.negocioId || negocioIni, nota: String(v.nota || '').trim(), fechaCobro: v.fechaCobro || null, ajustes: store.ajustes() }));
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
  if (!todos.length) { toast('Nadie te debe fiado ni a cuotas por ahora.', { tipo: 'info' }); return null; }
  const conDeuda = [...new Set(todos.map((x) => x.prestamo.clienteId))]
    .map((id) => d.clientes.find((c) => c.id === id)).filter(Boolean)
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const ini = clienteId && conDeuda.some((c) => c.id === clienteId) ? clienteId : (conDeuda.length === 1 ? conDeuda[0].id : '');
  const debeDe = (id) => totalDe(todos.filter((x) => x.prestamo.clienteId === id));
  const textos = new Map(quienMeDebe(d, hoyF).personas.flatMap((p) => p.items.map((i) => [i.id, i.texto])));
  const reparto = (partes) => partes.map((x) => `${textos.get(x.prestamoId) || 'Cuenta'}: ${formatoPesos(x.valor)}`);
  const prestamoDe = (id) => d.prestamos.find((p) => p.clienteId === id && p.estado === 'activo' && !p.fiado && p.origen !== 'venta' && estadoPrestamo(p, d.pagos, hoyF).saldo > 0);

  return hojaForm({
    titulo: 'Abono a la cuenta',
    contenido: html`
      <form class="pila" novalidate>
        ${selector({ nombre: 'clienteId', etiqueta: '¿Quién abona?', valor: ini, opciones: [{ valor: '', texto: 'Elige el cliente' }, ...conDeuda.map((c) => ({ valor: c.id, texto: c.nombre }))], requerido: true })}
        <p class="texto-2" data-debe aria-live="polite"></p>
        ${boton('Quedó de pagar…', { variante: 'secundario', attrs: { 'data-quedo': '1' } })}
        ${campoDinero({ nombre: 'valor', etiqueta: 'Valor del abono', valor: null, requerido: true })}
        <div class="rc2-chips" role="group" aria-label="Valores rápidos" data-chips></div>
        ${selector({ nombre: 'cuentaId', etiqueta: 'Cuenta a la que entra', valor: cuentaPorDefecto(d) || '', opciones: opcionesCuentas(d), requerido: true })}
        <p class="texto-3">Se descuenta primero de lo más viejo.</p>
        <div class="texto-2" data-reparto aria-live="polite"></div>
        <p class="texto-3" data-aparte hidden>El préstamo de plata se abona aparte. <a href="#/prestamos" data-ver>Ver el préstamo ▸</a></p>
        ${boton('Registrar abono', { tipo: 'submit', bloque: true })}
      </form>`,
  }, (el, cerrar) => {
    const form = $('form', el);
    const F = (n) => form.elements.namedItem(n);
    const pintarDebe = (cambioCliente) => {
      const id = F('clienteId').value;
      $('[data-debe]', form).textContent = id ? `Debe ${formatoPesos(debeDe(id))}` : '';
      if (cambioCliente) F('valor').value = '';
      const debe = id ? debeDe(id) : 0;
      const chips = debe > 0 ? [['Todo', debe], ...(debe > 1 ? [['La mitad', Math.round(debe / 2)]] : [])] : [];
      montar($('[data-chips]', form), html`${chips.map(([t, v]) => html`<button type="button" class="chip rc2-chip" data-chip="${v}">${t} · ${formatoPesos(v)}</button>`)}`);
    };
    const pintarReparto = () => {
      const id = F('clienteId').value;
      const valor = leerPesos(F('valor').value) || 0;
      const abiertos = todos.filter((x) => x.prestamo.clienteId === id);
      const lineas = valor >= 1 && valor <= totalDe(abiertos) ? reparto(repartirAbono(abiertos, valor).partes) : [];
      montar($('[data-reparto]', form), html`${lineas.map((l) => html`<div>${l}</div>`)}`);
      const prestamo = id ? prestamoDe(id) : null;
      $('[data-aparte]', form).hidden = !prestamo;
      if (prestamo) $('[data-ver]', form).setAttribute('href', `#/prestamo?id=${prestamo.id}`);
    };
    $('[data-chips]', form).addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-chip]');
      if (!b) return;
      F('valor').value = formatoMiles(Number(b.dataset.chip));
      pintarReparto();
    });
    $('[data-quedo]', form).addEventListener('click', () => {
      const ids = todos.filter((x) => x.prestamo.clienteId === F('clienteId').value).map((x) => x.prestamo.id);
      if (!ids.length) { toast('Elige primero el cliente'); return; }
      cerrar(null);
      setTimeout(() => abrirPromesa(ids), 60); // deja que la hoja anterior termine de cerrar
    });
    $('[data-ver]', form).addEventListener('click', (ev) => { ev.preventDefault(); location.replace(ev.currentTarget.getAttribute('href')); });
    F('clienteId').addEventListener('change', () => { pintarDebe(true); pintarReparto(); });
    form.addEventListener('input', pintarReparto);
    pintarDebe(false);
    pintarReparto();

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
      // Si hoy decía «No pagó», el abono lo reemplaza.
      const marcas = store.datos().pagos.filter((x) => x.tipo === 'nopago' && x.fecha === hoy() && partes.some((p) => p.prestamoId === x.prestamoId));
      for (const m of marcas) await store.borrar('pagos', m.id);
      // Un abono repartido entre varias cuentas son varios pagos; `abonoDe` los une para que el recibo diga el total.
      for (const parte of partes) creados.push(await store.crear('pagos', { ...crearPago({ prestamoId: parte.prestamoId, valor: parte.valor, fecha: hoy(), cuentaId: v.cuentaId, nota: 'Abono a la cuenta' }), ...(creados.length ? { abonoDe: creados[0].id } : {}) }));
      const queda = totalDe(fiadosAbiertos(store.datos(), cid, hoy())), total = debeEnTotal(store.datos(), cid, hoy());
      const cli = store.obtener('clientes', cid);
      if (queda === 0) celebrar('¡Cuenta saldada!');
      toast(`Abono de ${formatoPesos(valor)} · ${reparto(partes).join(', ')} · ${textoQueda(queda, total)}`, {
        tipo: 'ok', duracion: 8000,
        enlace: { texto: 'Avisar por WhatsApp', url: enlaceWhatsAppLibre(cli?.telefono, textoAbono({ nombre: cli?.nombre, trato: cli?.trato, valor, resta: queda, total })) },
        accion: { texto: 'Deshacer', alTocar: async () => { for (const g of creados) await store.borrar('pagos', g.id); for (const m of marcas) await store.actualizar('pagos', m.id, { deleted: false }); toast('Listo, se deshizo', { tipo: 'ok' }); } },
      });
      cerrar(creados[0]?.id || null);
    });
  });
}
