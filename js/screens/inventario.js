// Compraventa: inventario, ficha del producto, compras y ventas (de contado y a crédito).
import * as store from '../data/store.js';
import {
  html, $, delegar, montar, toast, confirmar, celebrar, leerFormulario, boton, cifra, etiqueta,
  fila, listaVacia, campoTexto, campoDinero, campoFecha, selector, segmentado, abrirHoja,
  crudo, icono,
} from '../ui/ui.js';
import { registrarPantalla, ir } from '../ui/router.js';
import { ayuda } from '../ui/ayuda.js';
import { formatoPesos, formatoPorcentaje, formatoMiles, leerPesos } from '../core/dinero.js';
import { esFechaValida, formatoFecha, formatoCorto, sumarDias, hoy, conEl } from '../core/fechas.js';
import { nuevoId } from '../data/esquema.js';
import { normalizarNombre } from '../core/nota.js';
import { calcularPorcentaje, calcularTotal, calcularCuota, validarPrestamo, cronograma, fechaCierre, estadoPrestamo } from '../core/prestamos.js';
import { tasaReal, tasaVisible } from '../core/tasa.js';
import * as anotar from '../core/anotar.js';
import { esTienda, palabrasCredito, mostrarNegocio, negocioAlGuardar } from '../core/perfil.js';
import { validarDeuda } from '../core/deudas.js';
import {
  estadoProducto, porProducto, valorInventario, validarCompra, validarVenta, crearVentaCredito,
  costoVenta, deudaProveedor, lineasFactura, valorFactura, cambiosDeudaFactura, cambiosDeudaCompra, deudaSinCambiar, juntarLineas, validarCarrito, crearVentaCarrito, planBorrarVenta, compraDeTarjeta, planDevolucion, planReembolso, porDevolver,
} from '../core/inventario.js';
import { negocioQueVende } from '../core/cierre.js';
import { validarCompraTarjeta } from '../core/tarjetas.js';
import { estadoDe } from './tarjetas.js';
import { pintar, hojaForm, alEnviar, mostrarErroresSeguro, opcionesCuentas, asegurarCuenta, pausa } from './cuentas.js';
import { abrirFormCliente } from './clientes.js';
import { elegirCuenta } from '../ui/saldo.js';
import { gananciaVentas } from '../core/reportes.js';

// ---------- Ayudantes (los usan también servicios.js y comisiones.js) ----------

const unidadesTexto = (n) => `${n} unidad${n === 1 ? '' : 'es'}`;
const entero = (s) => { const n = Number(String(s ?? '').trim() || NaN); return Number.isInteger(n) ? n : null; }; // «1.5» no se recorta a 1: se avisa
const decimal = (s) => { const n = parseFloat(String(s ?? '').replace(',', '.')); return Number.isFinite(n) ? n : null; };
const fmtPct = (n) => (n == null ? '' : String(n).replace('.', ','));
/** Una sola explicación de lo que deja una venta en cuotas: la venta y el recargo por financiar. */
export const textoGananciaCuotas = (ganancia, recargo) => (recargo > 0
  ? `Ganas ${formatoPesos(ganancia)} en la venta y ${formatoPesos(recargo)} por venderlo en cuotas: ${formatoPesos(ganancia + recargo)} en total`
  : `Ganas ${formatoPesos(ganancia)} en la venta`);

/** Cuenta donde entra la plata si nadie dijo cuál: efectivo, y si no, la primera. null si no hay cuentas. */
export function cuentaPorDefecto(d = store.datos(), sentido = 'entra') {
  const libres = d.cuentas.filter((c) => !c.archivada);
  // V12: la última cuenta usada (la de entrada para cobros, la de salida para compras) antes que efectivo.
  const rec = anotar.cuentaReciente?.(d, sentido);
  if (rec && libres.some((c) => c.id === rec)) return rec;
  return (libres.find((c) => c.tipo === 'efectivo') || libres[0] || {}).id || null;
}

export function opcionesClientes(d, vacio = 'Sin cliente') {
  return [{ valor: '', texto: vacio },
    ...d.clientes.slice().sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')).map((c) => ({ valor: c.id, texto: c.nombre })),
    { valor: '__nuevo', texto: '+ Nuevo cliente' }];
}

/** Hace que la opción «+ Nuevo cliente» de un selector abra el formulario y deje al cliente elegido. */
export function conectarNuevoCliente(form, nombre = 'clienteId') {
  const sel = form.elements.namedItem(nombre);
  if (!sel || sel.tagName !== 'SELECT') return;
  sel.addEventListener('change', async () => {
    if (sel.value !== '__nuevo') return;
    sel.value = '';
    const nid = await abrirFormCliente();
    const c = nid ? store.obtener('clientes', nid) : null;
    if (!c) return;
    const op = document.createElement('option');
    op.value = c.id; op.textContent = c.nombre;
    sel.insertBefore(op, sel.querySelector('option[value="__nuevo"]'));
    sel.value = c.id;
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

async function comprimirImagen(archivo, max = 1280) {
  let fuente = null; let ancho = 0; let alto = 0; let liberar = () => {};
  if (typeof createImageBitmap === 'function') {
    try {
      const b = await createImageBitmap(archivo, { imageOrientation: 'from-image' });
      fuente = b; ancho = b.width; alto = b.height; liberar = () => b.close?.();
    } catch { fuente = null; }
  }
  if (!fuente) {
    const url = URL.createObjectURL(archivo);
    const img = new Image();
    await new Promise((ok, mal) => { img.onload = ok; img.onerror = mal; img.src = url; });
    fuente = img; ancho = img.naturalWidth; alto = img.naturalHeight; liberar = () => URL.revokeObjectURL(url);
  }
  const factor = Math.min(1, max / Math.max(ancho, alto));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(ancho * factor));
  canvas.height = Math.max(1, Math.round(alto * factor));
  canvas.getContext('2d').drawImage(fuente, 0, 0, canvas.width, canvas.height);
  liberar();
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.8));
  if (!blob) throw new Error('No se pudo comprimir');
  return blob;
}

function fotoDe(d, productoId) {
  return d.fotos.filter((f) => f.productoId === productoId).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0] || null;
}

function cargarFotos(raiz) {
  for (const img of raiz.querySelectorAll('img[data-foto]')) {
    store.urlFoto(img.dataset.foto).then((u) => {
      if (u) img.src = u; else img.remove();
    }).catch(() => img.remove());
  }
}

const negocioPorDefecto = (d, ids) => (ids.map((i) => d.negocios.find((n) => n.id === i)).find(Boolean) || d.negocios[0] || { id: 'neg-personal' }).id;
/** El negocio que se propone para un producto: el que vende (aunque sea de servicios, como una barbería que vende cera). */
export function negocioDeProducto(d) {
  const vende = negocioQueVende(d);
  return d.negocios.some((n) => n.id === vende) ? vende : negocioPorDefecto(d, ['neg-compraventa', 'neg-personal']);
}
const opcionesNegocios = (d) => d.negocios.map((n) => ({ valor: n.id, texto: n.nombre }));
const filaVivo = (rotulo, valor, clase = '') => html`<div class="ng-vivo__fila"><span class="texto-2">${rotulo}</span><b class="${clase}">${valor}</b></div>`;
/** Aviso con «Deshacer» (después de borrar o de guardar). */
export const avisoConDeshacer = (texto, deshacer, tipo = 'ok') => toast(texto, { tipo, duracion: 6000, accion: { texto: 'Deshacer', alTocar: async () => {
  try { await deshacer(); toast('Listo, se deshizo', { tipo: 'ok' }); }
  catch (e) { console.error('Deshacer:', e?.message); toast('No se pudo deshacer', { tipo: 'error' }); }
} } });
const borradoConDeshacer = (texto, deshacer) => avisoConDeshacer(texto, deshacer, 'info');
const dato = (rotulo, valor, clave) => html`<div class="ng-dato"><div class="ng-dato__rotulo">${rotulo}${clave ? ayuda(clave) : ''}</div><div class="ng-dato__valor">${valor}</div></div>`;

// ---------- Pantalla: inventario ----------

registrarPantalla('inventario', { titulo: 'Inventario', pestaña: 'inventario', render: renderInventario });
registrarPantalla('producto', { titulo: 'Producto', pestaña: 'inventario', atras: 'inventario', render: renderProducto });

let busqueda = '';

function filaProducto(p, est, d) {
  const foto = fotoDe(d, p.id);
  const sinStock = !p.propio && est.unidades <= 0;
  return fila({
    titulo: p.nombre,
    subtitulo: p.propio && est.unidades <= 0 ? 'Lo haces tú' : p.suelto
      ? (sinStock ? 'Artículo suelto · vendido' : `Artículo suelto · costo ${formatoPesos(Math.round(est.costoPromedio))}`)
      : `${unidadesTexto(Math.max(0, est.unidades))} · costo prom. ${formatoPesos(Math.round(est.costoPromedio))}`,
    derecha: html`<div class="derecha">${p.precio > 0 ? html`<div class="negrita">${formatoPesos(p.precio)}</div>` : ''}${est.bajo ? etiqueta(sinStock ? 'Agotado' : 'Poco', sinStock ? 'peligro' : 'alerta') : ''}</div>`,
    ruta: `producto?id=${p.id}`,
    avatar: foto ? html`<img class="ng-miniatura" data-foto="${foto.id}" alt="">` : icono(p.suelto ? 'producto' : 'caja'),
  });
}

function listaProductos(d, q) {
  const de = porProducto(d.movInventario);
  const todos = d.productos.map((p) => ({ p, est: estadoProducto(p, de.get(p.id)) }))
    .filter((x) => !q || normalizarNombre(x.p.nombre).includes(q))
    .sort((a, b) => a.p.nombre.localeCompare(b.p.nombre, 'es'));
  const activos = todos.filter((x) => !x.p.archivado);
  const enStock = activos.filter((x) => x.p.propio || x.est.unidades > 0);
  const agotados = activos.filter((x) => !x.p.propio && x.est.unidades <= 0);
  const archivados = todos.filter((x) => x.p.archivado);
  if (!todos.length) {
    return q
      ? listaVacia({ icono: 'buscar', titulo: 'Sin resultados' })
      : listaVacia({ icono: 'producto', titulo: 'Aún no tienes productos', texto: 'Crea tu primer producto o un artículo suelto (como un celular usado) y empieza a llevar tu inventario.' });
  }
  const bloque = (titulo, lista) => (lista.length ? html`<div class="pila pila--chica"><div class="seccion-titulo">${titulo}</div><div class="lista">${lista.map((x) => filaProducto(x.p, x.est, d))}</div></div>` : '');
  return html`<div class="pila pila--grande">
    ${bloque('En inventario', enStock)}
    ${bloque('Agotados', agotados)}
    ${archivados.length ? html`<details class="detalles"><summary>Ocultos (${archivados.length})</summary><div class="lista">${archivados.map((x) => filaProducto(x.p, x.est, d))}</div></details>` : ''}
  </div>`;
}

function renderInventario(cont) {
  const d = store.datos();
  const activos = d.productos.filter((p) => !p.archivado);
  const de = porProducto(d.movInventario);
  const estados = activos.map((p) => estadoProducto(p, de.get(p.id)));
  const unidades = estados.reduce((s, e) => s + Math.max(0, e.unidades), 0);
  const bajos = activos.map((p, i) => ({ p, e: estados[i] })).filter((x) => x.e.bajo);
  const hoyF = hoy();
  const ganancia = gananciaVentas({ datos: d, desde: `${hoyF.slice(0, 7)}-01`, hasta: hoyF }).ganancia;

  const raiz = pintar(cont, html`
    <div class="pila pila--grande">
      ${d.productos.length ? html`<div class="tarjeta tarjeta--luka">
        <div class="ng-hero-titulo">Tu mercancía, a lo que te costó ${ayuda('valor-inventario')}</div>
        ${cifra(valorInventario(d), { tam: 'xl' })}
        <div class="ng-stats">
          <div class="ng-stat"><div class="ng-stat__valor">${activos.length}</div><div class="ng-stat__rotulo">productos</div></div>
          <div class="ng-stat"><div class="ng-stat__valor">${unidades}</div><div class="ng-stat__rotulo">unidades</div></div>
          <div class="ng-stat"><div class="ng-stat__valor">${formatoPesos(ganancia)}</div><div class="ng-stat__rotulo">ganaste vendiendo este mes</div></div>
        </div>
      </div>` : ''}
      ${bajos.map(({ p, e }) => html`<a class="banner banner--alerta" href="#/producto?id=${p.id}"><span class="banner__texto">${e.unidades <= 0 ? `Se te acabó ${p.nombre}` : `Te quedan ${unidadesTexto(e.unidades)} de ${p.nombre}`}. Toca para reponer.</span></a>`)}
      ${d.productos.length ? html`<div class="rejilla-2">
        ${boton('Vendí', { bloque: true, icono: 'mas', attrs: { 'data-accion': 'venta' } })}
        ${boton('Compré mercancía', { variante: 'secundario', bloque: true, attrs: { 'data-accion': 'compra' } })}
      </div>
      ${boton('Llegó surtido', { variante: 'secundario', bloque: true, icono: 'surtido', attrs: { 'data-accion': 'factura' } })}` : ''}
      ${d.productos.length > 5 ? campoTexto({ nombre: 'buscar', etiqueta: 'Buscar producto', tipo: 'search', valor: busqueda, placeholder: 'Nombre del producto' }) : ''}
      <div data-lista>${listaProductos(d, normalizarNombre(busqueda))}</div>
      <div class="rejilla-2">
        ${boton('Nuevo producto', { variante: d.productos.length ? 'secundario' : 'primario', bloque: true, attrs: { 'data-accion': 'nuevo' } })}
        ${boton('Artículo suelto', { variante: 'secundario', bloque: true, attrs: { 'data-accion': 'suelto' } })}
      </div>
      <p class="texto-3 centro">Un artículo suelto es una sola unidad, como un celular usado o una moto.</p>
    </div>`, {
    venta: () => abrirVenta(),
    compra: () => abrirCompra(),
    factura: () => import('./factura.js').then((m) => m.abrirFactura()),
    nuevo: () => abrirFormProducto(),
    suelto: () => abrirFormProducto({ suelto: true }),
  });
  cargarFotos(raiz);
  const buscar = $('[name="buscar"]', raiz);
  if (buscar) {
    buscar.addEventListener('input', () => {
      busqueda = buscar.value;
      const caja = $('[data-lista]', raiz);
      montar(caja, listaProductos(store.datos(), normalizarNombre(busqueda)));
      cargarFotos(caja);
    });
  }
}

// ---------- Pantalla: producto ----------

function renderProducto(cont, { id } = {}) {
  const p = store.obtener('productos', id);
  if (!p) {
    pintar(cont, listaVacia({ icono: 'buscar', titulo: 'No encontramos este producto', accion: { texto: 'Ver inventario', ruta: 'inventario' } }));
    return;
  }
  const d = store.datos();
  const est = estadoProducto(p, d.movInventario);
  const foto = fotoDe(d, id);
  const clientes = new Map(d.clientes.map((c) => [c.id, c.nombre]));
  const movs = d.movInventario.filter((m) => m.productoId === id)
    .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)) || String(b.createdAt).localeCompare(String(a.createdAt)));
  const gananciaVenta = new Map(est.ventas.map((v) => [v.movId, v.ganancia]));
  const sinStock = !p.propio && est.unidades <= 0;
  const tonoUnidades = sinStock ? 'ng-agotado' : est.bajo ? 'ng-bajo' : '';

  const raiz = pintar(cont, html`
    <div class="pila pila--grande">
      <div class="ng-foto${foto ? '' : ' ng-foto--vacia'}">
        ${foto ? html`<img data-foto="${foto.id}" alt="Foto de ${p.nombre}">` : icono(p.suelto ? 'producto' : 'caja', { tam: 48 })}
        <label class="btn btn--secundario btn--chico ng-foto__boton ng-subir">
          ${foto ? 'Cambiar foto' : 'Agregar foto'}
          <input type="file" accept="image/*" capture="environment" data-subir aria-label="Agregar foto del producto">
        </label>
      </div>
      <div class="tarjeta pila">
        <div class="hilera hilera--entre">
          <h2>${p.nombre}</h2>
          ${p.archivado ? etiqueta('Oculto', 'neutro') : p.suelto ? etiqueta('Suelto', 'luka') : est.bajo ? etiqueta(sinStock ? 'Agotado' : 'Poco inventario', sinStock ? 'peligro' : 'alerta') : ''}
        </div>
        <div class="ng-unidades"><span class="ng-unidades__n ${tonoUnidades}">${Math.max(0, est.unidades)}</span><span class="texto-2">${est.unidades === 1 ? 'unidad disponible' : 'unidades disponibles'}${p.propio ? ' · lo haces tú: se vende aunque esté en 0' : ''}</span></div>
        <div class="ng-datos">
          ${dato('Costo promedio', formatoPesos(Math.round(est.costoPromedio)), 'costo-promedio')}
          ${dato('Precio de venta', p.precio > 0 ? formatoPesos(p.precio) : 'Sin precio')}
          ${dato('Valor en inventario', formatoPesos(est.valorInventario), 'valor-inventario')}
          ${dato('Ganancia en ventas (sin pérdidas)', formatoPesos(est.gananciaTotal), 'ganancia-venta')}
          ${dato('Vendidas', est.vendidas)}
          ${!p.suelto && p.minimo > 0 ? dato('Avisar si quedan', unidadesTexto(p.minimo)) : ''}
        </div>
        ${p.nota ? html`<p class="texto-2">${p.nota}</p>` : ''}
      </div>
      ${!p.archivado ? html`<div class="rejilla-2">
        ${boton('Vendí', { bloque: true, attrs: { 'data-accion': 'venta' } })}
        ${boton('Compré mercancía', { variante: 'secundario', bloque: true, attrs: { 'data-accion': 'compra' } })}
      </div>` : ''}

      <div class="pila pila--chica">
        <div class="seccion-titulo">Historial</div>
        ${movs.length ? html`<div class="lista">${movs.map((m) => fila({
          titulo: m.tipo === 'compra' ? `Compra · ${unidadesTexto(m.unidades)}` : m.tipo === 'venta' ? `Venta · ${unidadesTexto(m.unidades)}${m.prestamoId ? ` · ${palabrasCredito(d).singular.toLowerCase()}` : ''}` : `Ajuste · ${m.unidades > 0 ? '+' : ''}${m.unidades}`,
          subtitulo: [formatoFecha(m.fecha), m.clienteId ? clientes.get(m.clienteId) : '', m.deudaId && m.proveedor ? `Lo debes a ${m.proveedor}` : '', m.compraTarjetaId ? 'Con tarjeta' : '', m.tipo === 'venta' && gananciaVenta.has(m.id) ? `ganancia ${formatoPesos(gananciaVenta.get(m.id))}` : '', m.nota].filter(Boolean).join(' · '),
          derecha: m.tipo === 'ajuste' ? '' : cifra(m.valor, { tam: 's' }),
          avatar: icono(m.tipo === 'compra' ? 'surtido' : m.tipo === 'venta' ? 'venta' : 'herramienta'),
          attrs: { 'data-accion': 'mov', 'data-id': m.id },
        }))}</div>` : html`<p class="ng-historial-vacio">Todavía no hay compras ni ventas de este producto.</p>`}
      </div>

      ${p.propio ? boton('Ya no lo hago yo', { variante: 'texto', attrs: { 'data-accion': 'no-propio' } }) : ''}
      <div class="hilera hilera--envolver">
        ${boton('Editar', { variante: 'secundario', icono: 'editar', chico: true, attrs: { 'data-accion': 'editar' } })}
        ${boton('Corregir unidades', { variante: 'secundario', chico: true, attrs: { 'data-accion': 'ajuste' } })}
        ${boton(p.archivado ? 'Mostrar otra vez' : 'Ocultar', { variante: 'secundario', chico: true, attrs: { 'data-accion': 'archivar' } })}
      </div>
      ${boton('Borrar', { variante: 'texto', bloque: true, icono: 'borrar', attrs: { 'data-borra': '1', 'data-accion': 'borrar' } })}
    </div>`, {
    venta: () => abrirVenta({ productoId: id }),
    compra: () => abrirCompra({ productoId: id }),
    mov: (el) => abrirEditarMov(el.dataset.id),
    editar: () => abrirFormProducto({ id }),
    'no-propio': async () => {
      // Lo que ya se vendió sin existencias se queda así: si no, la historia quedaría en negativo y trancaría compras y ventas.
      for (const x of est.ventas.filter((x) => x.sinHaber)) await store.actualizar('movInventario', x.movId, { propio: true });
      await store.actualizar('productos', id, { propio: false });
      toast('Listo: vuelve a contar existencias', { tipo: 'ok' });
    },
    ajuste: () => abrirAjuste(id),
    archivar: async () => {
      const archivar = !p.archivado; // store.actualizar cambia el mismo objeto p
      await store.actualizar('productos', id, { archivado: archivar });
      toast(archivar ? 'Producto oculto' : 'El producto sale otra vez en tu lista', { tipo: 'ok' });
    },
    borrar: async () => {
      if (movs.length) { toast('Tiene compras o ventas guardadas. Mejor ocúltalo para no perder el historial.', { tipo: 'info', duracion: 5000 }); return; }
      if (!(await confirmar({ titulo: 'Borrar producto', mensaje: `¿Borrar «${p.nombre}»?`, aceptar: 'Borrar', peligro: true }))) return;
      const fotos = [];
      for (const f of d.fotos.filter((x) => x.productoId === id)) fotos.push({ id: f.id, blob: await store.blobFoto(f.id) }); // borrar quita el archivo
      for (const f of fotos) await store.borrar('fotos', f.id);
      await store.borrar('productos', id);
      borradoConDeshacer('Producto borrado', async () => {
        await store.actualizar('productos', id, { deleted: false });
        for (const f of fotos) {
          if (f.blob) await store.guardarBlobFoto(f.id, f.blob);
          const r = await store.actualizar('fotos', f.id, { deleted: false });
          if (r.driveBorrado) await store.actualizar('fotos', f.id, { driveId: null, driveBorrado: false }); // se vuelve a subir
        }
      });
      await pausa();
      ir('inventario');
    },
  });
  cargarFotos(raiz);

  delegar(raiz, 'change', '[data-subir]', async (ev, inp) => {
    const archivo = inp.files?.[0];
    if (!archivo) return;
    try {
      toast('Guardando foto…');
      const blob = await comprimirImagen(archivo);
      const previas = store.datos().fotos.filter((f) => f.productoId === id);
      await store.guardarFoto(blob, { productoId: id, tipo: 'producto' });
      for (const f of previas) await store.borrar('fotos', f.id);
      toast('Foto guardada', { tipo: 'ok' });
    } catch { toast('No se pudo guardar la foto', { tipo: 'error' }); }
    inp.value = '';
  });
}

// ---------- Formulario de producto ----------

export async function abrirFormProducto({ id = null, suelto = false } = {}) {
  const existente = id ? store.obtener('productos', id) : null;
  if (id && !existente) { toast('No encontramos ese producto', { tipo: 'error' }); return null; }
  const d = store.datos();
  const esSuelto = existente ? existente.suelto : suelto;
  const cuentas = opcionesCuentas(d);

  return hojaForm({
    titulo: existente ? 'Editar producto' : esSuelto ? 'Nuevo artículo suelto' : 'Nuevo producto',
    ancho: 'ancho',
    contenido: html`
      <form class="pila" novalidate>
        ${campoTexto({ nombre: 'nombre', etiqueta: 'Nombre', valor: existente?.nombre || '', requerido: true, placeholder: esSuelto ? 'Ej. Celular usado' : 'Ej. Gorra' })}
        <div class="rejilla-2">
          ${campoDinero({ nombre: 'costo', etiqueta: esSuelto ? 'Lo que te costó' : 'Costo por unidad', valor: existente?.costo || null, requerido: esSuelto && !existente })}
          ${campoDinero({ nombre: 'precio', etiqueta: esSuelto ? 'Precio al que lo quieres vender' : 'Precio de venta', valor: existente?.precio || null })}
        </div>
        ${existente ? '' : html`
          <div class="ng-plan">
            <div class="ng-plan__titulo">${esSuelto ? '¿Ya lo tienes?' : '¿Cuántas unidades tienes ya?'}</div>
            ${esSuelto ? '' : campoTexto({ nombre: 'unidades', etiqueta: 'Unidades que tienes hoy', tipo: 'number', valor: '', placeholder: '0', attrs: { min: '0', step: '1', inputmode: 'numeric' } })}
            ${selector({ nombre: 'cuentaId', etiqueta: 'La pagaste desde', valor: '', opciones: [{ valor: '', texto: 'Ya lo tenía (no descuenta de ninguna cuenta)' }, ...cuentas], })}
            <p class="texto-3" data-texto-cuenta aria-live="polite">Ya lo tenía: no toca tus cuentas. Las compras nuevas las anotas después con «Compré mercancía».</p>
          </div>`}
        <details class="detalles" ${existente?.minimo || existente?.nota ? crudo('open') : ''}><summary>Más opciones</summary><div class="pila">
          ${mostrarNegocio(d, existente) ? selector({ nombre: 'negocioId', etiqueta: 'Negocio', valor: existente?.negocioId || negocioDeProducto(d), opciones: opcionesNegocios(d) }) : ''}
          ${esSuelto ? '' : campoTexto({ nombre: 'minimo', etiqueta: 'Avisarme cuando queden (opcional)', tipo: 'number', valor: existente?.minimo || '', placeholder: '0 = sin aviso', attrs: { min: '0', step: '1', inputmode: 'numeric' } })}
          ${campoTexto({ nombre: 'nota', etiqueta: 'Nota (opcional)', valor: existente?.nota || '' })}
        </div></details>
        ${boton(existente ? 'Guardar cambios' : 'Crear', { tipo: 'submit', bloque: true })}
      </form>`,
  }, (el, cerrar) => {
    const form = $('form', el);
    // V37: el párrafo sigue a lo que se eligió en «La pagaste desde».
    const textoCuenta = $('[data-texto-cuenta]', form);
    const actualizarTexto = () => {
      if (!textoCuenta) return;
      const cuentaId = form.elements.namedItem('cuentaId')?.value;
      const cuenta = cuentaId ? store.datos().cuentas.find((c) => c.id === cuentaId) : null;
      if (!cuenta) { textoCuenta.textContent = 'Ya lo tenía: no toca tus cuentas. Las compras nuevas las anotas después con «Compré mercancía».'; return; }
      const u = esSuelto ? 1 : (entero(form.elements.namedItem('unidades')?.value) || 0);
      const total = (leerPesos(form.elements.namedItem('costo')?.value) || 0) * u;
      textoCuenta.textContent = total > 0 ? `Se descuentan ${formatoPesos(total)} de ${cuenta.nombre}.` : `Se descuenta de ${cuenta.nombre} lo que valgan tus unidades.`;
    };
    form.addEventListener('input', actualizarTexto);
    form.addEventListener('change', actualizarTexto);
    actualizarTexto();
    alEnviar(form, async (v) => {
      const errores = {};
      const nombre = String(v.nombre || '').trim();
      if (!nombre) errores.nombre = 'Escribe el nombre';
      const costo = Number.isInteger(v.costo) && v.costo > 0 ? v.costo : 0;
      const precio = Number.isInteger(v.precio) && v.precio > 0 ? v.precio : 0;
      for (const k of ['minimo', 'unidades']) if (v[k] != null && entero(v[k]) === null) errores[k] = 'Escribe un número sin decimales';
      const minimo = esSuelto ? 0 : Math.max(0, entero(v.minimo) || 0);
      const unidades = existente ? 0 : (esSuelto ? 1 : Math.max(0, entero(v.unidades) || 0));
      if (!Number.isSafeInteger(costo * unidades)) errores.unidades = 'Son demasiadas unidades'; // un código de barras escrito aquí
      if (!existente && unidades > 0 && costo < 1) errores.costo = esSuelto ? 'Escribe lo que te costó' : 'Escribe el costo por unidad para registrar tus unidades';
      if (errores.minimo) form.elements.namedItem('minimo').closest('details').open = true;
      mostrarErroresSeguro(form, errores);
      if (Object.keys(errores).length) return;
      const campos = { nombre, suelto: esSuelto, costo, precio, negocioId: negocioAlGuardar(v.negocioId, existente, negocioDeProducto(d)), minimo, archivado: existente?.archivado || false, nota: v.nota || '' };
      if (existente) {
        await store.actualizar('productos', existente.id, campos);
        toast('Cambios guardados', { tipo: 'ok' });
        cerrar(existente.id);
        return;
      }
      const p = await store.crear('productos', campos);
      if (unidades > 0) {
        await store.crear('movInventario', {
          productoId: p.id, tipo: 'compra', unidades, valor: costo * unidades, fecha: hoy(),
          cuentaId: v.cuentaId || null, clienteId: null, prestamoId: null, negocioId: campos.negocioId,
          nota: v.cuentaId ? '' : 'Inventario inicial',
        });
      }
      celebrar('¡Producto creado!');
      cerrar(p.id);
    });
  });
}

// ---------- Compra de mercancía ----------

/** Guarda UNA compra nueva según cómo se pagó (cuenta, tarjeta o deuda). La usan «Compra de mercancía» y «Llegó surtido».
 * Devuelve lo creado como [[colección, id]]; si algo falla no deja la mitad. */
export async function guardarCompraNueva({ producto, unidades, valor, fecha, nota = '', cuentaId = null, enTarjeta = null, deuda = null, deudaComun = null }) {
  const base = { productoId: producto.id, tipo: 'compra', unidades, valor, fecha, cuentaId: null, clienteId: null, prestamoId: null, negocioId: producto.negocioId, nota };
  const col = enTarjeta ? 'comprasTarjeta' : deuda ? 'deudas' : null;
  const comun = deudaComun ? { deudaId: deudaComun.id, proveedor: deudaComun.acreedor } : { cuentaId };
  if (!col) return [['movInventario', (await store.crear('movInventario', { ...base, ...comun })).id]];
  const g = await store.crear(col, enTarjeta || deuda);
  const enlace = enTarjeta ? { id: enTarjeta.movInventarioId, compraTarjetaId: g.id } : { id: deuda.compraId, deudaId: g.id, proveedor: deuda.acreedor };
  try { return [['movInventario', (await store.crear('movInventario', { ...base, ...enlace })).id], [col, g.id]]; }
  catch (e) { await store.borrar(col, g.id); throw e; }
}

function movsSin(movs, id) { return movs.filter((m) => m.id !== id); }
const pagosDeLaDeuda = (deudaId) => store.datos().pagosDeuda.filter((g) => g.deudaId === deudaId && !g.deleted);

export async function abrirCompra({ productoId = null, id = null } = {}) {
  const editado = id ? store.obtener('movInventario', id) : null;
  if (id && (!editado || editado.tipo !== 'compra')) { toast('No encontramos esa compra', { tipo: 'error' }); return null; }
  const d = store.datos();
  const pid = editado?.productoId || productoId;
  const productos = d.productos.filter((p) => !p.archivado || p.id === pid).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  if (!productos.length) { toast('Primero crea un producto.', { tipo: 'info' }); return abrirFormProducto(); }
  const cuentas = opcionesCuentas(d, { incluir: editado?.cuentaId });
  const modoIni = editado?.compraTarjetaId ? 'tarjeta' : editado?.deudaId ? 'deuda' : 'cuenta';
  const cuentaIni = editado && modoIni === 'cuenta' ? (editado.cuentaId || '') : (cuentaPorDefecto(d, 'sale') || '');
  const compraT = editado?.compraTarjetaId ? (d.comprasTarjeta.find((x) => x.id === editado.compraTarjetaId && !x.deleted) || null) : null;
  const tarjetas = (d.tarjetas || []).filter((t) => !t.archivada || t.id === compraT?.tarjetaId);
  const prodIni = productos.find((p) => p.id === pid) || productos[0];
  const deudaEd = editado?.deudaId ? (d.deudas.find((x) => x.id === editado.deudaId && !x.deleted) || null) : null;
  const fiadaEd = !!editado?.deudaId;
  // Si es parte de una factura fiada, la deuda es de todas sus líneas.
  const esFactura = !!deudaEd?.factura;
  const otrasLineas = esFactura ? lineasFactura(d.movInventario, deudaEd.id).filter((m) => m.id !== id) : [];
  const cuotasEnDeudas = !!deudaEd && !deudaSinCambiar(deudaEd, esFactura ? valorFactura(d.movInventario, deudaEd.id) : editado.valor); // ya tiene cuotas u otro trato: la fecha se cambia allá
  const fechaIni = editado?.fecha || hoy();
  let pagoManual = !!deudaEd; // si la persona ya eligió el día de pago, no se mueve solo

  return hojaForm({
    titulo: editado ? 'Editar compra' : 'Compré mercancía',
    ancho: 'ancho',
    contenido: html`
      <form class="pila ng-carrito" novalidate>
        ${selector({ nombre: 'productoId', etiqueta: 'Producto', valor: prodIni.id, opciones: productos.map((p) => ({ valor: p.id, texto: p.nombre })), requerido: true })}
        <div class="rejilla-2">
          ${campoTexto({ nombre: 'unidades', etiqueta: 'Unidades', tipo: 'number', valor: editado?.unidades || '', requerido: true, attrs: { min: '1', step: '1', inputmode: 'numeric' } })}
          ${campoDinero({ nombre: 'valor', etiqueta: 'Total de la compra', valor: editado?.valor || null, requerido: true })}
        </div>
        ${segmentado({ nombre: 'pago', etiqueta: '¿Cómo la pagaste?', valor: modoIni, opciones: [{ valor: 'cuenta', texto: 'De una cuenta' }, { valor: 'deuda', texto: 'Quedé debiendo' }, ...(tarjetas.length ? [{ valor: 'tarjeta', texto: 'Con tarjeta' }] : [])] })}
        <div data-solo="cuenta"${modoIni === 'cuenta' ? '' : ' hidden'}>${selector({ nombre: 'cuentaId', etiqueta: 'Lo pagué con', valor: cuentaIni, opciones: [...cuentas, { valor: '', texto: 'No descontar de ninguna cuenta' }] })}</div>
        ${tarjetas.length ? html`<div class="pila" data-solo="tarjeta"${modoIni === 'tarjeta' ? '' : ' hidden'}>
          ${selector({ nombre: 'tarjetaId', etiqueta: 'Tarjeta', valor: compraT?.tarjetaId || tarjetas[0].id, opciones: tarjetas.map((t) => ({ valor: t.id, texto: t.ultimos4 ? `${t.nombre} ••${t.ultimos4}` : t.nombre })) })}
          ${campoTexto({ nombre: 'cuotas', etiqueta: 'Cuotas (1 a 36)', tipo: 'number', valor: compraT?.cuotas || 1, attrs: { min: '1', max: '36', step: '1', inputmode: 'numeric' } })}
          <p class="texto-3">Sube el inventario y la deuda de la tarjeta. No sale plata de tus cuentas.</p>
        </div>` : ''}
        <div class="pila" data-solo="deuda"${modoIni === 'deuda' ? '' : ' hidden'}>
          ${campoTexto({ nombre: 'proveedor', etiqueta: 'Proveedor', valor: editado?.proveedor || deudaEd?.acreedor || '', placeholder: '¿A quién le debes?' })}
          <div${cuotasEnDeudas ? ' hidden' : ''}>${campoFecha({ nombre: 'fechaPago', etiqueta: '¿Cuándo le pagas?', valor: deudaEd?.fechaPrimeraCuota || sumarDias(fechaIni, 15) })}</div>
          ${cuotasEnDeudas ? html`<p class="texto-2">Las cuotas y las fechas de esta deuda se cambian en «Ver deuda».</p>` : ''}
          <p class="texto-3">Sube el inventario y queda una deuda sin intereses con tu proveedor. Te avisa en Inicio cuando toque pagar.</p>
        </div>
        ${campoFecha({ nombre: 'fecha', etiqueta: 'Fecha', valor: fechaIni, requerido: true, max: hoy() })}
        <details class="detalles" ${editado?.nota ? crudo('open') : ''}><summary>Más opciones</summary>${campoTexto({ nombre: 'nota', etiqueta: 'Nota (opcional)', valor: editado?.nota || '' })}</details>
        <div class="tarjeta tarjeta--plana ng-vivo" data-resumen aria-live="polite"></div>
        ${deudaEd ? boton(`Ver deuda con ${deudaEd.acreedor}`, { variante: 'secundario', bloque: true, attrs: { 'data-ver-deuda': '1' } }) : ''}
        ${boton(editado ? 'Guardar cambios' : 'Guardar compra', { tipo: 'submit', bloque: true })}
        ${editado ? boton('Borrar compra', { variante: 'texto', bloque: true, attrs: { 'data-borra': '1', 'data-eliminar': '1' } }) : ''}
      </form>`,
  }, (el, cerrar) => {
    const form = $('form', el);
    const F = (n) => form.elements.namedItem(n);
    const modoPago = () => leerFormulario(form).pago || 'cuenta';
    const producto = () => store.obtener('productos', F('productoId').value);
    const hipotesis = (p, u, valor, fecha) => estadoProducto(p, [...movsSin(store.datos().movInventario, id), { id: '__n', productoId: p.id, tipo: 'compra', unidades: u, valor, fecha, createdAt: editado?.createdAt || '9' }]);

    const resumen = () => {
      const p = producto(); const u = entero(F('unidades').value); const valor = leerPesos(F('valor').value);
      const caja = $('[data-resumen]', form);
      if (!p || !(u >= 1) || !(valor >= 1)) { montar(caja, html`<span class="texto-2">Escribe unidades y total para ver el costo promedio.</span>`); return; }
      const e = hipotesis(p, u, valor, F('fecha').value || hoy());
      const prov = String(F('proveedor').value || '').trim();
      montar(caja, html`
        ${filaVivo('Costo por unidad de esta compra', formatoPesos(Math.round(valor / u)))}
        <div class="ng-vivo__fila"><span class="texto-2">Costo promedio queda en ${ayuda('costo-promedio')}</span><b>${formatoPesos(Math.round(e.costoPromedio))}</b></div>
        ${filaVivo('Tendrás', unidadesTexto(e.unidades))}
        ${modoPago() === 'deuda' && !cuotasEnDeudas && prov && esFechaValida(F('fechaPago').value) ? html`<div class="ng-vivo__fila"><b>Le quedas debiendo a ${prov} · pagas ${conEl(F('fechaPago').value)}</b></div>` : ''}`);
    };
    const sincronizar = (origen) => {
      const m = modoPago();
      form.querySelectorAll('[data-solo]').forEach((x) => { x.hidden = x.dataset.solo !== m; });
      if (origen === 'fechaPago') pagoManual = true;
      if (origen === 'fecha' && !pagoManual && esFechaValida(F('fecha').value)) F('fechaPago').value = sumarDias(F('fecha').value, 15);
      resumen();
    };
    const alCambiar = (ev) => sincronizar(ev.target?.name);
    form.addEventListener('input', alCambiar);
    form.addEventListener('change', alCambiar);
    sincronizar('init');

    $('[data-ver-deuda]', form)?.addEventListener('click', () => { cerrar(id); pausa().then(() => ir('deuda', { id: deudaEd.id })); });

    $('[data-eliminar]', form)?.addEventListener('click', async () => {
      const p = store.obtener('productos', editado.productoId);
      if (p && estadoProducto(p, movsSin(store.datos().movInventario, id)).minUnidades < 0) { toast('Ya vendiste esas unidades: no se puede borrar la compra.', { tipo: 'error' }); return; }
      if (fiadaEd && pagosDeLaDeuda(editado.deudaId).length) { toast('Esta compra ya tiene pagos al proveedor. Borra primero los pagos en Deudas.', { tipo: 'error', duracion: 5000 }); return; }
      const despues = otrasLineas.length ? `Es parte de una factura: a la deuda con ${deudaEd.acreedor} se le restan ${formatoPesos(editado.valor)}.`
        : fiadaEd ? `También se borra la deuda con ${editado.proveedor || 'el proveedor'}.`
        : compraT ? 'También se quita de la tarjeta.' : editado.cuentaId ? 'La plata vuelve a la cuenta.' : 'Las unidades salen del inventario.';
      const mensaje = `¿Borrar esta compra de ${formatoPesos(editado.valor)}? ${despues}`;
      if (await confirmar({ titulo: 'Borrar compra', mensaje, aceptar: 'Borrar', peligro: true })) {
        const f = esFactura ? cambiosDeudaFactura(deudaEd, store.datos().movInventario, id, null) : { borrar: true };
        const todo = [['movInventario', id], ...(deudaEd && f.borrar ? [['deudas', deudaEd.id]] : []), ...(compraT ? [['comprasTarjeta', compraT.id]] : [])];
        const antes = f.borrar ? null : Object.fromEntries(Object.keys(f.cambios).map((k) => [k, deudaEd[k]]));
        for (const [col, rid] of todo) await store.borrar(col, rid);
        const sello = antes ? (await store.actualizar('deudas', deudaEd.id, f.cambios)).updatedAt : null;
        borradoConDeshacer('Compra borrada', async () => {
          if (antes) {
            const x = store.obtener('deudas', deudaEd.id);
            // Si la deuda cambió entretanto (otra línea), se le suma solo lo de esta en vez de volver a la foto.
            const volver = x.updatedAt === sello ? antes : cambiosDeudaFactura(x, [...store.datos().movInventario, { ...editado, deleted: false, valor: 0 }], id, { valor: editado.valor }).cambios;
            await store.actualizar('deudas', deudaEd.id, volver);
          }
          for (const [col, rid] of todo) await store.actualizar(col, rid, { deleted: false });
        });
        cerrar(null);
      }
    });

    alEnviar(form, async (v) => {
      const p = producto();
      const unidades = entero(v.unidades);
      const valor = Number.isInteger(v.valor) ? v.valor : 0;
      const aDeuda = modoPago() === 'deuda';
      const aTarjeta = modoPago() === 'tarjeta';
      const val = validarCompra({ producto: p, unidades, valor, cuentaId: aDeuda || aTarjeta ? null : (v.cuentaId || null), fecha: v.fecha });
      const errores = { ...val.errores };
      if (p && val.ok && hipotesis(p, unidades, valor, v.fecha).minUnidades < 0) errores.unidades = 'Con ese cambio te quedarían unidades negativas: ya vendiste más';
      const proveedor = String(v.proveedor || '').trim();
      const fechaPago = v.fechaPago || '';
      let deuda = null, cambiosDeuda = {};
      if (aDeuda) {
        if (!proveedor) errores.proveedor = '¿A quién le debes?';
        if (!esFechaValida(fechaPago)) errores.fechaPago = 'Elige cuándo le pagas';
        else if (!cuotasEnDeudas && esFechaValida(v.fecha) && fechaPago < v.fecha) errores.fechaPago = 'No puede ser antes de la compra';
        if (deudaEd && valor !== editado.valor && pagosDeLaDeuda(deudaEd.id).length) errores.valor = 'Esta compra ya tiene pagos al proveedor: no se puede cambiar el valor';
        if (!Object.keys(errores).length) {
          deuda = deudaProveedor({ id: deudaEd?.id || nuevoId(), compraId: id || nuevoId(), proveedor, valor, fecha: v.fecha, fechaPago, negocioId: p.negocioId, producto: p.nombre, unidades });
          if (esFactura) {
            cambiosDeuda = cambiosDeudaFactura(deudaEd, store.datos().movInventario, id, { valor, proveedor, fechaPago }).cambios;
          } else if (deudaEd) {
            const antes = { proveedor: editado.proveedor || deudaEd.acreedor, valor: editado.valor, fecha: editado.fecha, fechaPago: deudaEd.fechaPrimeraCuota, negocioId: editado.negocioId, producto: store.obtener('productos', editado.productoId)?.nombre, unidades: editado.unidades };
            cambiosDeuda = cambiosDeudaCompra(deudaEd, antes, { proveedor, valor, fecha: v.fecha, fechaPago, negocioId: p.negocioId, producto: p.nombre, unidades });
          }
          const vd = validarDeuda(deudaEd ? { ...deudaEd, ...cambiosDeuda } : deuda);
          if (!vd.ok) { if (vd.errores.acreedor) errores.proveedor = vd.errores.acreedor; if (vd.errores.fechaPrimeraCuota) errores.fechaPago = vd.errores.fechaPrimeraCuota; if (vd.errores.totalPagar || vd.errores.valorCuota) errores.valor = vd.errores.totalPagar || vd.errores.valorCuota; }
        }
      }
      if (fiadaEd && deudaEd && !aDeuda && pagosDeLaDeuda(deudaEd.id).length) { toast('Esta compra ya tiene pagos al proveedor. Borra primero los pagos en Deudas.', { tipo: 'error', duracion: 5000 }); return; }
      if (otrasLineas.length && !aDeuda) { toast('Es parte de una factura fiada: para pagarla de otra forma, bórrala y anótala de nuevo.', { tipo: 'error', duracion: 6000 }); return; }
      let tarjeta = null;
      let enTarjeta = null;
      const movId = id || nuevoId();
      if (aTarjeta && p) {
        tarjeta = store.obtener('tarjetas', v.tarjetaId);
        if (!tarjeta) errores.tarjetaId = 'Elige una tarjeta';
        else {
          enTarjeta = compraDeTarjeta({ movInventarioId: movId, tarjetaId: tarjeta.id, cuotas: v.cuotas === '' || v.cuotas == null ? 1 : Number(v.cuotas), valor, fecha: v.fecha, producto: p.nombre, unidades, negocioId: p.negocioId, nota: v.nota });
          const vt = validarCompraTarjeta({ tarjeta, estado: estadoDe(store.datos(), tarjeta, hoy(), { sinCompra: compraT?.id }), compra: enTarjeta });
          Object.assign(errores, vt.errores);
        }
      }
      mostrarErroresSeguro(form, errores);
      if (Object.keys(errores).length) return;
      // Al cambiar la forma de pago, se quita el registro que ya no aplica.
      const soltarAnterior = async () => {
        if (deudaEd && !aDeuda) await store.borrar('deudas', deudaEd.id);
        if (compraT && !aTarjeta) await store.borrar('comprasTarjeta', compraT.id);
      };
      const base = { productoId: p.id, tipo: 'compra', unidades, valor, fecha: v.fecha, cuentaId: null, clienteId: null, prestamoId: null, negocioId: p.negocioId, nota: v.nota || '' };
      const sinEnlaces = editado ? { deudaId: null, proveedor: '', compraTarjetaId: null } : {};
      if (aTarjeta) {
        if (editado) {
          const g = compraT ? await store.actualizar('comprasTarjeta', compraT.id, enTarjeta) : await store.crear('comprasTarjeta', enTarjeta);
          await store.actualizar('movInventario', id, { ...base, ...sinEnlaces, compraTarjetaId: g.id }); await soltarAnterior(); toast('Cambios guardados', { tipo: 'ok' }); cerrar(id); return;
        }
        await guardarCompraNueva({ producto: p, unidades, valor, fecha: v.fecha, nota: base.nota, enTarjeta });
        celebrar('¡Compra registrada!');
        toast(`Quedó en tu tarjeta ${tarjeta.nombre}: ${formatoPesos(valor)}`, { tipo: 'ok', duracion: 5000 });
        cerrar(movId);
        return;
      }
      if (aDeuda) {
        const campos = { ...base, ...sinEnlaces, deudaId: deuda.id, proveedor };
        if (editado) {
          if (deudaEd) { if (Object.keys(cambiosDeuda).length) await store.actualizar('deudas', deudaEd.id, cambiosDeuda); }
          else await store.crear('deudas', deuda); // la deuda original ya no existía: se vuelve a crear
          await store.actualizar('movInventario', id, campos);
          if (proveedor !== deudaEd?.acreedor) for (const m of otrasLineas) await store.actualizar('movInventario', m.id, { proveedor });
          await soltarAnterior();
          toast('Cambios guardados', { tipo: 'ok' }); cerrar(id);
        } else {
          const [[, mid]] = await guardarCompraNueva({ producto: p, unidades, valor, fecha: v.fecha, nota: base.nota, deuda });
          celebrar('¡Compra registrada!');
          toast(`Quedas debiendo ${formatoPesos(valor)} a ${proveedor}. Paga ${conEl(fechaPago)}`, { tipo: 'ok', duracion: 5000 });
          cerrar(mid);
        }
        return;
      }
      const anterior = editado && editado.cuentaId === v.cuentaId ? editado.valor : 0;
      if (v.cuentaId) {
        const elegida = await elegirCuenta({ cuentaId: v.cuentaId, valor, anterior });
        if (!elegida) return;
        if (elegida !== v.cuentaId) { v.cuentaId = elegida; const sel = form.querySelector('[name="cuentaId"]'); if (sel) sel.value = elegida; }
      }
      const campos = { ...base, ...sinEnlaces, cuentaId: v.cuentaId || null };
      if (editado) { await store.actualizar('movInventario', id, campos); await soltarAnterior(); toast('Cambios guardados', { tipo: 'ok' }); cerrar(id); }
      else { const [[, mid]] = await guardarCompraNueva({ producto: p, unidades, valor, fecha: v.fecha, nota: base.nota, cuentaId: v.cuentaId || null }); celebrar('¡Compra registrada!'); cerrar(mid); }
    });
  });
}

// ---------- Venta con varios productos (contado, fiado o a cuotas) ----------

/** Escribe la venta (y su préstamo, si lo trae). Si algo falla no queda nada anotado. */
async function escribirVenta(venta, nota = '') {
  const hechos = [];
  const deshacer = async () => { for (const [col, rid] of [...hechos].reverse()) await store.borrar(col, rid); };
  try {
    if (venta.prestamo) hechos.push(['prestamos', (await store.crear('prestamos', venta.prestamo)).id]);
    for (const mov of venta.movs) hechos.push(['movInventario', (await store.crear('movInventario', { ...mov, nota })).id]);
  } catch (e) {
    await deshacer().catch(() => {});
    throw e;
  }
  return { ids: hechos.filter(([col]) => col === 'movInventario').map(([, rid]) => rid), deshacer };
}

const falloVenta = (error) => ({ ok: false, error, ids: [], deshacer: null });
const NO_GUARDO = 'No se pudo guardar la venta. No se anotó nada: intenta de nuevo.';

/** Venta de contado: valida existencias y la guarda como una sola venta. lineas = [{ productoId, unidades, valor }]. */
export async function guardarVentaContado({ lineas, cuentaId, fecha = hoy(), clienteId = null, nota = '' }) {
  const d = store.datos();
  const conProducto = (lineas || []).map((l) => ({ producto: store.obtener('productos', l.productoId), unidades: l.unidades, valor: l.valor }));
  if (conProducto.some((l) => !l.producto || l.producto.deleted)) return falloVenta('Un producto ya no existe');
  const ls = juntarLineas(conProducto);
  if (!ls.length) return falloVenta('Elige al menos un producto');
  if (cuentaId && !d.cuentas.some((c) => c.id === cuentaId && !c.archivada)) return falloVenta('Elige la cuenta donde entró la plata');
  const val = validarCarrito({ lineas: ls, movs: d.movInventario, modo: 'contado', cuentaId, clienteId, fecha });
  if (!val.ok) {
    const [k, msg] = Object.entries(val.errores)[0];
    const p = ls.find((l) => k.slice(2) === l.producto.id)?.producto;
    return falloVenta(p ? `${p.nombre}: ${msg}` : msg);
  }
  const conCosto = ls.map((l) => ({ ...l, costo: costoVenta(l.producto, d.movInventario, l.unidades, fecha) }));
  const venta = crearVentaCarrito({ lineas: conCosto, ids: { movIds: conCosto.map(() => nuevoId()) }, modo: 'contado', cuentaId, clienteId, fecha });
  try { return { ok: true, error: null, ...(await escribirVenta(venta, nota)) }; }
  catch { return falloVenta(NO_GUARDO); }
}

/** `elegidos` = [{ productoId, unidades }]: lo que ya se escogió en la venta rápida. */
export async function abrirVenta({ productoId = null, elegidos = [], id = null, cobro = 'contado', clienteId = '', fecha = null, fechaCobro = null, nota = '' } = {}) {
  if (id) return abrirEditarVenta({ id });
  if (!(await asegurarCuenta())) return null;
  const d = store.datos();
  const productos = d.productos.filter((p) => !p.archivado).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  if (!productos.length) { toast('Primero crea un producto.', { tipo: 'info' }); return abrirFormProducto(); }
  const aj = store.ajustes();
  const cuentas = opcionesCuentas(d);
  const tienda = esTienda({ negocios: d.negocios, ajustes: d.ajustes });
  const de = porProducto(d.movInventario), hay = (p) => estadoProducto(p, de.get(p.id)).unidades;
  const prodIni = productos.find((p) => p.id === productoId) || productos.find((p) => hay(p) > 0) || productos[0];
  const textoProd = (p) => { const u = Math.max(0, hay(p)); return p.propio ? `${p.nombre} (lo haces tú)` : `${p.nombre} (${u})`; };
  const hoyF = hoy();
  let ultimo = 'porcentaje';
  const ini = elegidos.map((e) => ({ p: productos.find((p) => p.id === e.productoId), unidades: e.unidades })).filter((e) => e.p);
  let lineas = (ini.length ? ini : [{ p: prodIni, unidades: 1 }]).map((e, k) => ({ k, productoId: e.p.id, unidades: e.unidades, valor: (e.p.precio || 0) * e.unidades || null, manual: false }));
  let sig = lineas.length;
  // Fiar con prendas ya escogidas: primero a quién, cuánto y cuándo; cada prenda queda en un renglón.
  const corto = ini.length > 0 && cobro === 'fiado';

  const campos = (l, quitar) => html`
      ${selector({ nombre: `prod-${l.k}`, etiqueta: 'Producto (unidades que tienes)', valor: l.productoId, opciones: productos.map((p) => ({ valor: p.id, texto: textoProd(p) })), requerido: true })}
      <div class="rejilla-2">
        ${campoTexto({ nombre: `uni-${l.k}`, etiqueta: 'Unidades', tipo: 'number', valor: l.unidades || 1, requerido: true, attrs: { min: '1', step: '1', inputmode: 'numeric' } })}
        ${campoDinero({ nombre: `val-${l.k}`, etiqueta: 'Valor', valor: l.valor, requerido: true })}
      </div>
      <div class="pila pila--chica" data-oferta="${l.k}"></div>
      ${quitar ? boton('Quitar', { variante: 'texto', attrs: { 'data-quitar': l.k, 'aria-label': 'Quitar este producto' } }) : ''}`;
  const pintarLinea = (l, quitar) => (corto
    ? html`<details class="ng-linea ng-linea--corta" data-linea="${l.k}"${l.abierta ? crudo(' open') : ''}><summary><span data-nombre></span><b data-valor></b></summary>${campos(l, quitar)}</details>`
    : html`<div class="ng-linea" data-linea="${l.k}">${campos(l, quitar)}</div>`);
  const selCliente = () => selector({ nombre: 'clienteId', etiqueta: corto ? '¿A quién le fías?' : 'Cliente (opcional)', valor: clienteId || '', opciones: opcionesClientes(d, corto ? 'Elige a quién le fías' : 'Sin cliente') });
  const cuando = () => html`<div data-solo="fiado" hidden>${campoFecha({ nombre: 'fechaCobro', etiqueta: '¿Cuándo te paga? (opcional)', valor: fechaCobro || '' })}</div>`;
  const totalHueco = html`<div class="ng-total" data-total aria-live="polite"></div>`;

  return hojaForm({
    titulo: 'Vendí',
    ancho: 'ancho',
    contenido: html`
      <form class="pila ng-carrito" novalidate>
        ${corto ? html`${selCliente()}${totalHueco}${cuando()}` : ''}
        <div class="pila" data-lineas></div>
        ${boton('+ Agregar otro producto', { variante: 'secundario', bloque: true, attrs: { 'data-agregar': '1' } })}
        ${corto ? '' : totalHueco}
        ${segmentado({ nombre: 'cobro', etiqueta: '¿Cómo te pagan?', valor: ['contado', 'fiado', 'cuotas'].includes(cobro) ? cobro : 'contado', opciones: [{ valor: 'contado', texto: 'De contado' }, { valor: 'fiado', texto: tienda ? 'Le fié' : 'Me paga después' }, { valor: 'cuotas', texto: 'Me paga en cuotas' }] })}
        <div data-solo="contado">${selector({ nombre: 'cuentaId', etiqueta: 'Entró a', valor: cuentaPorDefecto(d) || '', opciones: cuentas })}</div>
        ${corto ? '' : html`${selCliente()}${cuando()}`}
        <p class="texto-3" data-solo="fiado" hidden>${tienda ? 'Queda en su cuenta de fiados: abona cuando pueda, sin cuotas ni recargo.' : 'Abona cuando pueda, sin cuotas ni recargo.'}</p>
        <div class="ng-plan" data-solo="cuotas" hidden>
          <div class="ng-plan__titulo">Plan de cuotas ${ayuda('venta-credito')}</div>
          <div class="rejilla-2">
            ${campoDinero({ nombre: 'totalDevolver', etiqueta: 'Total que pagará', valor: null })}
            ${campoTexto({ nombre: 'porcentaje', etiqueta: '% de recargo', placeholder: 'Ej. 20', attrs: { inputmode: 'decimal' } })}
          </div>
          <div class="rejilla-2">
            ${campoTexto({ nombre: 'numCuotas', etiqueta: 'Número de cuotas', tipo: 'number', valor: 3, attrs: { min: '1', step: '1', inputmode: 'numeric' } })}
            ${campoFecha({ nombre: 'fechaPrimeraCuota', etiqueta: 'Primera cuota', valor: '' })}
          </div>
          ${segmentado({ nombre: 'frecuencia', etiqueta: 'Frecuencia', valor: 'mensual', opciones: [{ valor: 'diaria', texto: 'Diaria' }, { valor: 'semanal', texto: 'Semanal' }, { valor: 'quincenal', texto: 'Quincenal' }, { valor: 'mensual', texto: 'Mensual' }] })}
          <p class="texto-3">La venta queda a cuotas: te aparece en Inicio cada vez que toque cobrar.</p>
        </div>
        ${campoFecha({ nombre: 'fecha', etiqueta: 'Fecha', valor: fecha || hoyF, requerido: true, max: hoyF })}
        <details class="detalles" ${nota ? crudo('open') : ''}><summary>Más opciones</summary>${campoTexto({ nombre: 'nota', etiqueta: 'Nota (opcional)', valor: nota })}</details>
        <div class="tarjeta tarjeta--plana ng-vivo" data-resumen aria-live="polite"></div>
        <div class="hoja__pie">${boton('Guardar venta', { tipo: 'submit', bloque: true })}</div>
      </form>`,
  }, (el, cerrar) => {
    const form = $('form', el);
    const F = (n) => form.elements.namedItem(n);
    const modo = () => (leerFormulario(form).cobro || 'contado');
    const din = (n) => leerPesos(F(n).value);
    const ponerDinero = (n, val) => { const c = F(n); if (c) c.value = val == null ? '' : formatoMiles(val); };
    const prodDe = (pid) => store.obtener('productos', pid);
    let primeraManual = false;
    const propios = new Set(); // «Lo hago yo: vender igual»: se marca en el producto solo si la venta se guarda
    const conPropio = (p) => (p && propios.has(p.id) ? { ...p, propio: true } : p);

    // Pasa lo escrito en pantalla al arreglo `lineas` (antes de repintar o de calcular).
    const leerLineas = () => {
      for (const l of lineas) {
        const pr = F(`prod-${l.k}`); const un = F(`uni-${l.k}`); const va = F(`val-${l.k}`);
        if (!pr || !un || !va) continue;
        l.productoId = pr.value; l.unidades = entero(un.value) || 0; l.valor = leerPesos(va.value);
      }
      return lineas;
    };
    const pintarLineas = () => {
      leerLineas();
      montar($('[data-lineas]', form), html`${lineas.map((l) => pintarLinea(l, lineas.length > 1))}`);
    };
    // Valores en pesos y unidades ya limpios, con las líneas del mismo producto juntas.
    const lineasValidas = () => leerLineas().filter((l) => prodDe(l.productoId)).map((l) => ({ producto: conPropio(prodDe(l.productoId)), unidades: l.unidades, valor: l.valor || 0 }));
    const total = () => lineasValidas().reduce((s, l) => s + l.valor, 0);
    const costoDe = (p, u) => costoVenta(p, store.datos().movInventario, u, F('fecha').value || hoy());
    const plan = () => ({ totalDevolver: din('totalDevolver') || 0, numCuotas: entero(F('numCuotas').value) || 0, frecuencia: leerFormulario(form).frecuencia || 'mensual', fechaPrimeraCuota: F('fechaPrimeraCuota').value || undefined });
    const armar = (m) => {
      const ls = juntarLineas(lineasValidas());
      return crearVentaCarrito({ lineas: ls, ids: { movIds: ls.map((_, i) => `v${i}`), prestamoId: 'p' }, modo: m, cuentaId: F('cuentaId')?.value || null, clienteId: F('clienteId').value || '', fecha: F('fecha').value, plan: plan(), ajustes: aj });
    };

    const sincronizar = (origen) => {
      const m = modo();
      form.querySelectorAll('[data-solo]').forEach((x) => { x.hidden = !x.dataset.solo.split(' ').includes(m); });
      F('clienteId').closest('.campo').querySelector('.campo__etiqueta').textContent = m === 'contado' ? 'Cliente (opcional)' : corto && m === 'fiado' ? '¿A quién le fías?' : 'Cliente *';
      // Precio sugerido de cada línea (solo si la persona no escribió un valor a mano).
      const mt = /^(prod|uni|val)-(\d+)$/.exec(origen || '');
      if (mt) {
        const l = lineas.find((x) => x.k === Number(mt[2]));
        if (l) {
          if (mt[1] === 'val') l.manual = true;
          else if (!l.manual) {
            const p = prodDe(F(`prod-${l.k}`).value);
            if (p?.precio > 0) ponerDinero(`val-${l.k}`, Math.round(p.precio * (entero(F(`uni-${l.k}`).value) || 1)));
          }
        }
      }
      const base = total();
      if (m === 'cuotas') {
        if (origen === 'totalDevolver') ultimo = 'total';
        if (origen === 'porcentaje') ultimo = 'porcentaje';
        if (ultimo === 'total') {
          if (origen !== 'porcentaje') { const t = din('totalDevolver'); F('porcentaje').value = (t != null && base > 0) ? fmtPct(calcularPorcentaje({ entregado: base, totalDevolver: t })) : ''; }
        } else if (origen !== 'totalDevolver') {
          const pct = decimal(F('porcentaje').value);
          if (pct != null && base > 0) ponerDinero('totalDevolver', calcularTotal({ entregado: base, porcentaje: pct }));
        }
        if (origen === 'fechaPrimeraCuota') primeraManual = !!F('fechaPrimeraCuota').value;
        if (!primeraManual && ['fecha', 'frecuencia', 'cobro', 'init'].includes(origen) && esFechaValida(F('fecha').value)) {
          try {
            const { prestamo } = crearVentaCredito({ ventaId: 'v', prestamoId: 'p', producto: { id: 'x', negocioId: 'neg-personal' }, unidades: 1, valorContado: 1, clienteId: 'x', fecha: F('fecha').value, plan: { totalDevolver: 1, numCuotas: 1, frecuencia: plan().frecuencia }, ajustes: aj });
            if (prestamo.fechaPrimeraCuota) F('fechaPrimeraCuota').value = prestamo.fechaPrimeraCuota;
          } catch { /* se queda lo que haya */ }
        }
      }
      resumen();
    };

    const resumen = () => {
      const caja = $('[data-resumen]', form);
      const ls = juntarLineas(lineasValidas());
      const valor = ls.reduce((s, l) => s + l.valor, 0);
      montar($('[data-total]', form), html`<div class="ng-total__fila"><span>Total de la venta</span><b>${formatoPesos(valor)}</b></div>`);
      for (const l of lineas) {
        const hueco = $(`[data-oferta="${l.k}"]`, form);
        const p = conPropio(prodDe(l.productoId));
        if (!hueco || !p) continue;
        const sinNada = estadoProducto(p, store.datos().movInventario).unidades <= 0;
        const det = hueco.closest('details');
        if (det) {
          $('[data-nombre]', det).textContent = `${p.nombre} × ${entero(F(`uni-${l.k}`).value) || 0}`;
          $('[data-valor]', det).textContent = formatoPesos(leerPesos(F(`val-${l.k}`).value) || 0);
          if (sinNada && !p.propio) det.open = true; // ahí está «Lo hago yo: vender igual»
        }
        montar(hueco, !sinNada ? html`` : p.propio ? html`<span class="texto-3">Lo haces tú: se vende sin contar existencias.</span>`
          : boton('Lo hago yo: vender igual', { variante: 'secundario', bloque: true, attrs: { 'data-propio': p.id } }));
      }
      if (!ls.length || !ls.every((l) => l.unidades >= 1 && l.valor >= 1)) { montar(caja, html`<span class="texto-2">Escribe unidades y valor de cada producto para ver tu ganancia.</span>`); return; }
      const filas = [];
      let costo = 0;
      for (const l of juntarLineas(ls)) {
        const disp = estadoProducto(l.producto, store.datos().movInventario).unidades;
        costo += costoDe(l.producto, l.unidades);
        if (!l.producto.propio && l.unidades > disp) filas.push(filaVivo(`Disponibles de ${l.producto.nombre}`, unidadesTexto(Math.max(0, disp)), 'ng-vivo__mal'));
      }
      // V14: sin unidades de verdad, el aviso va solo, sin costo ni ganancia inventados.
      if (filas.length) { montar(caja, html`${filas}<span class="texto-2">No alcanzan las unidades para esta venta.</span>`); return; }
      const ganancia = valor - costo;
      const pct = valor > 0 ? Math.round((ganancia / valor) * 1000) / 10 : 0;
      filas.push(html`<div class="ng-vivo__fila"><span class="texto-2">Costo de lo que vendes ${ayuda('costo-promedio')}</span><b>${formatoPesos(costo)}</b></div>`);
      filas.push(html`<div class="ng-vivo__fila"><span class="texto-2">Ganancia ${ayuda('ganancia-venta')}</span><b class="${ganancia >= 0 ? 'ng-vivo__bien' : 'ng-vivo__mal'}">${formatoPesos(ganancia)} (${fmtPct(pct)} %)</b></div>`);
      if (costo === 0 && ls.some((l) => l.producto.propio)) filas.push(html`<span class="texto-2">Sin costo anotado: no se le resta nada.</span>`);
      if (modo() === 'cuotas') {
        const t = din('totalDevolver') || 0; const n = entero(F('numCuotas').value) || 0;
        if (t > 0 && n >= 1) {
          try {
            const r = armar('cuotas');
            const cuota = calcularCuota({ totalDevolver: t, numCuotas: n });
            const cron = cronograma(r.prestamo); const ultima = cron.length ? cron[cron.length - 1].monto : cuota;
            const cierre = fechaCierre(r.prestamo);
            const tv = tasaVisible(r.prestamo, tasaReal(r.prestamo));
            filas.push(filaVivo('Cuotas', `${n} de ${formatoPesos(cuota)}${ultima !== cuota ? ` (la última, ${formatoPesos(ultima)})` : ''}`));
            filas.push(filaVivo('Recargo por financiar', formatoPesos(t - valor)));
            if (cierre) filas.push(filaVivo('Última cuota', formatoFecha(cierre)));
            filas.push(html`<span class="texto-2">${textoGananciaCuotas(ganancia, t - valor)}</span>`);
            if (!tv.corto && tv.mensualTexto) filas.push(html`<div class="ng-vivo__fila"><span class="texto-2">Tasa real ${ayuda('tasa-real')}</span><b>${tv.mensualTexto} mensual</b></div>`);
          } catch { /* sin vista previa */ }
        } else filas.push(html`<span class="texto-2">Escribe el total y las cuotas para ver el plan.</span>`);
      }
      montar(caja, html`${filas}`);
    };

    pintarLineas();
    const alCambiar = (ev) => { const n = ev.target?.name; if (n && n !== 'clienteId') sincronizar(n); };
    form.addEventListener('input', alCambiar);
    form.addEventListener('change', alCambiar);
    conectarNuevoCliente(form);
    form.addEventListener('click', (ev) => {
      const t = ev.target instanceof Element ? ev.target : null;
      const propio = t?.closest('[data-propio]');
      if (propio) { propios.add(propio.dataset.propio); mostrarErroresSeguro(form, {}); resumen(); }
      if (t?.closest('[data-agregar]')) {
        leerLineas();
        const p = prodIni;
        lineas.push({ k: sig++, productoId: p.id, unidades: 1, valor: p.precio || null, manual: false, abierta: true });
        pintarLineas(); sincronizar('init');
      }
      const q = t?.closest('[data-quitar]');
      if (q) {
        leerLineas();
        lineas = lineas.filter((l) => String(l.k) !== q.dataset.quitar);
        pintarLineas(); sincronizar('init');
      }
    });
    sincronizar('init');

    alEnviar(form, async (v) => {
      const m = v.cobro || 'contado';
      const ls = juntarLineas(lineasValidas());
      const clienteId = v.clienteId === '__nuevo' ? '' : (v.clienteId || '');
      const val = validarCarrito({ lineas: ls, movs: store.datos().movInventario, modo: m === 'contado' ? 'contado' : 'credito', cuentaId: v.cuentaId || null, clienteId, fecha: v.fecha });
      // Los errores por producto se muestran en la primera línea de ese producto.
      const errores = {};
      for (const [k, msg] of Object.entries(val.errores)) {
        const mt = /^([uv]):(.+)$/.exec(k);
        if (!mt) { errores[k] = msg; continue; }
        const l = lineas.find((x) => x.productoId === mt[2]);
        if (l) errores[`${mt[1] === 'u' ? 'uni' : 'val'}-${l.k}`] = msg;
      }
      if (errores.productoId) { toast(errores.productoId, { tipo: 'error' }); delete errores.productoId; }
      let candidato = null;
      if (m === 'cuotas' && !Object.keys(errores).length) {
        const t = Number.isInteger(v.totalDevolver) ? v.totalDevolver : 0;
        if (t < 1) errores.totalDevolver = 'Escribe el total que pagará el cliente';
        else {
          candidato = crearVentaCarrito({ lineas: ls, ids: { movIds: ls.map(() => nuevoId()), prestamoId: nuevoId() }, modo: 'cuotas', clienteId, fecha: v.fecha, plan: { totalDevolver: t, numCuotas: entero(v.numCuotas) || 0, frecuencia: v.frecuencia || 'mensual', fechaPrimeraCuota: v.fechaPrimeraCuota || undefined }, ajustes: aj });
          const pv = validarPrestamo(candidato.prestamo);
          for (const k of ['totalDevolver', 'numCuotas', 'valorCuota', 'fechaPrimeraCuota', 'frecuencia']) if (pv.errores[k]) errores[k === 'valorCuota' ? 'numCuotas' : k] = pv.errores[k];
        }
      }
      for (const k of Object.keys(errores)) F(k)?.closest('details')?.setAttribute('open', '');
      mostrarErroresSeguro(form, errores);
      if (Object.keys(errores).length) return;
      const conCosto = ls.map((l) => ({ ...l, costo: costoDe(l.producto, l.unidades) }));
      const nota = v.nota || '';
      const marcados = ls.map((l) => l.producto.id).filter((pid) => propios.has(pid) && !store.obtener('productos', pid)?.propio);
      const marcar = async (propio) => { for (const pid of marcados) await store.actualizar('productos', pid, { propio }); };
      await marcar(true);
      let venta = null;
      let hecho;
      if (m === 'contado') {
        hecho = await guardarVentaContado({ lineas: ls.map((l) => ({ productoId: l.producto.id, unidades: l.unidades, valor: l.valor })), cuentaId: v.cuentaId || null, fecha: v.fecha, clienteId: clienteId || null, nota });
      } else {
        venta = candidato
          ? { movs: candidato.movs.map((x, i) => ({ ...x, costo: conCosto[i].costo })), prestamo: candidato.prestamo }
          : crearVentaCarrito({ lineas: conCosto, ids: { movIds: conCosto.map(() => nuevoId()), prestamoId: nuevoId() }, modo: m, cuentaId: null, clienteId, fecha: v.fecha, plan: null, ajustes: aj, fechaCobro: v.fechaCobro || null });
        hecho = await escribirVenta(venta, nota).then((r) => ({ ok: true, ...r }), () => falloVenta(NO_GUARDO));
      }
      if (!hecho.ok) { await marcar(false); toast(hecho.error, { tipo: 'error', duracion: 5000 }); return; }
      const valor = conCosto.reduce((s, x) => s + x.valor, 0);
      const ganancia = valor - conCosto.reduce((s, x) => s + x.costo, 0);
      const sinCosto = conCosto.every((x) => !x.costo);
      let texto;
      if (m === 'contado') texto = ganancia >= 0 && !sinCosto ? `¡Venta registrada! Ganaste ${formatoPesos(ganancia)}` : `¡Venta registrada! ${formatoPesos(valor)}`;
      else if (m === 'fiado') texto = tienda ? '¡Fiado anotado!' : '¡Venta a crédito anotada!';
      else { const recargo = venta.prestamo.totalDevolver - valor; texto = recargo > 0 ? `¡Venta a cuotas registrada! Recargo por financiar: ${formatoPesos(recargo)}` : '¡Venta a cuotas registrada!'; }
      avisoConDeshacer(texto, async () => { await hecho.deshacer(); await marcar(false); });
      cerrar(hecho.ids[0]);
    });
  });
}

// ---------- Editar una venta suelta (una línea) ----------

async function abrirEditarVenta({ productoId = null, id = null } = {}) {
  const editado = id ? store.obtener('movInventario', id) : null;
  if (id && (!editado || editado.tipo !== 'venta')) { toast('No encontramos esa venta', { tipo: 'error' }); return null; }
  if (editado?.prestamoId) return verVentaCredito(editado);
  if (!editado && !(await asegurarCuenta())) return null;
  const d = store.datos();
  const pid = editado?.productoId || productoId;
  const productos = d.productos.filter((p) => !p.archivado || p.id === pid).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  if (!productos.length) { toast('Primero crea un producto.', { tipo: 'info' }); return abrirFormProducto(); }
  const aj = store.ajustes();
  const cuentas = opcionesCuentas(d, { incluir: editado?.cuentaId });
  const de = porProducto(d.movInventario), hay = (p) => estadoProducto(p, de.get(p.id)).unidades;
  const prodIni = productos.find((p) => p.id === pid) || productos.find((p) => hay(p) > 0) || productos[0];
  const textoProd = (p) => { const u = Math.max(0, hay(p)); return p.propio ? `${p.nombre} (lo haces tú)` : `${p.nombre} (${u})`; };
  const hoyF = hoy();
  let ultimo = 'porcentaje';

  return hojaForm({
    titulo: editado ? 'Editar venta' : 'Vendí',
    ancho: 'ancho',
    contenido: html`
      <form class="pila" novalidate>
        ${selector({ nombre: 'productoId', etiqueta: 'Producto (unidades que tienes)', valor: prodIni.id, opciones: productos.map((p) => ({ valor: p.id, texto: textoProd(p) })), requerido: true })}
        <div class="rejilla-2">
          ${campoTexto({ nombre: 'unidades', etiqueta: 'Unidades', tipo: 'number', valor: editado?.unidades || 1, requerido: true, attrs: { min: '1', step: '1', inputmode: 'numeric' } })}
          ${campoDinero({ nombre: 'valor', etiqueta: 'Valor de la venta', valor: editado?.valor || (prodIni.precio || null), requerido: true })}
        </div>
        ${editado ? '' : segmentado({ nombre: 'cobro', etiqueta: '¿Cómo te pagan?', valor: 'contado', opciones: [{ valor: 'contado', texto: 'De contado' }, { valor: 'credito', texto: 'Me paga en cuotas' }] })}
        <div data-solo="contado">${selector({ nombre: 'cuentaId', etiqueta: 'Entró a', valor: editado?.cuentaId || cuentaPorDefecto(d) || '', opciones: cuentas })}</div>
        ${selector({ nombre: 'clienteId', etiqueta: 'Cliente (opcional)', valor: editado?.clienteId || '', opciones: opcionesClientes(d, 'Sin cliente') })}
        <div class="ng-plan" data-solo="credito" hidden>
          <div class="ng-plan__titulo">Plan de cuotas ${ayuda('venta-credito')}</div>
          <div class="rejilla-2">
            ${campoDinero({ nombre: 'totalDevolver', etiqueta: 'Total que pagará', valor: null })}
            ${campoTexto({ nombre: 'porcentaje', etiqueta: '% de recargo', placeholder: 'Ej. 20', attrs: { inputmode: 'decimal' } })}
          </div>
          <div class="rejilla-2">
            ${campoTexto({ nombre: 'numCuotas', etiqueta: 'Número de cuotas', tipo: 'number', valor: 3, attrs: { min: '1', step: '1', inputmode: 'numeric' } })}
            ${campoFecha({ nombre: 'fechaPrimeraCuota', etiqueta: 'Primera cuota', valor: '' })}
          </div>
          ${segmentado({ nombre: 'frecuencia', etiqueta: 'Frecuencia', valor: 'mensual', opciones: [{ valor: 'diaria', texto: 'Diaria' }, { valor: 'semanal', texto: 'Semanal' }, { valor: 'quincenal', texto: 'Quincenal' }, { valor: 'mensual', texto: 'Mensual' }] })}
          <p class="texto-3">La venta queda como venta a crédito: te aparece en Inicio cada vez que toque cobrar.</p>
        </div>
        ${campoFecha({ nombre: 'fecha', etiqueta: 'Fecha', valor: editado?.fecha || hoyF, requerido: true, max: hoyF })}
        <details class="detalles" ${editado?.nota ? crudo('open') : ''}><summary>Más opciones</summary>${campoTexto({ nombre: 'nota', etiqueta: 'Nota (opcional)', valor: editado?.nota || '' })}</details>
        <div class="tarjeta tarjeta--plana ng-vivo" data-resumen aria-live="polite"></div>
        ${boton(editado ? 'Guardar cambios' : 'Guardar venta', { tipo: 'submit', bloque: true })}
        ${editado && puedeDevolver(editado) ? boton('Devolvió una parte', { variante: 'secundario', bloque: true, attrs: { 'data-devolvio': '1' } }) : ''}
        ${editado ? boton('Borrar venta', { variante: 'texto', bloque: true, attrs: { 'data-borra': '1', 'data-eliminar': '1' } }) : ''}
      </form>`,
  }, (el, cerrar) => {
    const form = $('form', el);
    const F = (n) => form.elements.namedItem(n);
    const modo = () => (leerFormulario(form).cobro || 'contado');
    const producto = () => store.obtener('productos', F('productoId').value);
    const din = (n) => leerPesos(F(n).value);
    const ponerDinero = (n, val) => { F(n).value = val == null ? '' : formatoMiles(val); };
    let valorManual = false; // T16: también al editar, para que cambiar las unidades recalcule el valor
    let primeraManual = false;

    // Precio por unidad: el de la venta que se edita (si es el mismo producto) o el precio del producto.
    const precioUnidad = (p) => (editado && p && p.id === editado.productoId && editado.unidades > 0 ? editado.valor / editado.unidades : (p?.precio || 0));
    const costoDeVenta = (p, u) => {
      // El costo guardado solo sirve de respaldo (venta vieja sin compras).
      const respaldo = editado && p.id === editado.productoId && Number.isInteger(editado.costo) && editado.unidades > 0 ? Math.round((editado.costo / editado.unidades) * u) : undefined;
      // Costo a la fecha de la venta: se mete la venta como hipótesis en su fecha y se toma el costo que le asigna estadoProducto.
      const fecha = F('fecha').value || hoy();
      const e = estadoProducto(p, [...movsSin(store.datos().movInventario, id), { id: '__h', productoId: p.id, tipo: 'venta', unidades: u, valor: 0, costo: respaldo, fecha, createdAt: editado?.createdAt || '9' }]);
      return e.ventas.find((x) => x.movId === '__h')?.costo ?? 0;
    };
    const plan = () => ({ totalDevolver: din('totalDevolver') || 0, numCuotas: entero(F('numCuotas').value) || 0, frecuencia: leerFormulario(form).frecuencia || 'mensual', fechaPrimeraCuota: F('fechaPrimeraCuota').value || undefined });
    const armarCredito = () => {
      const p = producto();
      if (!p) return null;
      return crearVentaCredito({ ventaId: 'v', prestamoId: 'p', producto: p, unidades: entero(F('unidades').value) || 0, valorContado: din('valor') || 0, clienteId: F('clienteId').value || '', fecha: F('fecha').value, plan: plan(), ajustes: aj });
    };

    const sincronizar = (origen) => {
      const credito = modo() === 'credito';
      form.querySelectorAll('[data-solo]').forEach((x) => { x.hidden = x.dataset.solo !== (credito ? 'credito' : 'contado'); });
      F('clienteId').closest('.campo').querySelector('.campo__etiqueta').textContent = credito ? 'Cliente *' : 'Cliente (opcional)';
      const p = producto();
      if (origen === 'productoId' && p && !valorManual) {
        const u = entero(F('unidades').value) || 1;
        const pu = precioUnidad(p);
        ponerDinero('valor', pu > 0 ? Math.round(pu * u) : null);
      }
      if (origen === 'unidades' && p && !valorManual && precioUnidad(p) > 0) ponerDinero('valor', Math.round(precioUnidad(p) * (entero(F('unidades').value) || 1)));
      if (origen === 'valor') valorManual = true;
      if (credito) {
        if (origen === 'totalDevolver') ultimo = 'total';
        if (origen === 'porcentaje') ultimo = 'porcentaje';
        const base = din('valor') || 0;
        if (ultimo === 'total') {
          if (origen !== 'porcentaje') { const t = din('totalDevolver'); F('porcentaje').value = (t != null && base > 0) ? fmtPct(calcularPorcentaje({ entregado: base, totalDevolver: t })) : ''; }
        } else if (origen !== 'totalDevolver') {
          const pct = decimal(F('porcentaje').value);
          if (pct != null && base > 0) ponerDinero('totalDevolver', calcularTotal({ entregado: base, porcentaje: pct }));
        }
        if (origen === 'fechaPrimeraCuota') primeraManual = !!F('fechaPrimeraCuota').value;
        if (!primeraManual && ['fecha', 'frecuencia', 'cobro', 'init'].includes(origen) && esFechaValida(F('fecha').value)) {
          try {
            const { prestamo } = crearVentaCredito({ ventaId: 'v', prestamoId: 'p', producto: p || { id: 'x', negocioId: 'neg-personal' }, unidades: 1, valorContado: 1, clienteId: 'x', fecha: F('fecha').value, plan: { totalDevolver: 1, numCuotas: 1, frecuencia: plan().frecuencia }, ajustes: aj });
            if (prestamo.fechaPrimeraCuota) F('fechaPrimeraCuota').value = prestamo.fechaPrimeraCuota;
          } catch { /* se queda lo que haya */ }
        }
      }
      resumen();
    };

    const resumen = () => {
      const caja = $('[data-resumen]', form);
      const p = producto(); const u = entero(F('unidades').value); const valor = din('valor');
      if (!p || !(u >= 1) || !(valor >= 1)) { montar(caja, html`<span class="texto-2">Escribe unidades y valor para ver tu ganancia.</span>`); return; }
      const e = estadoProducto(p, movsSin(store.datos().movInventario, id));
      // V14: si de verdad no hay unidades, se avisa antes de mostrar un costo que no existe.
      if (!p.propio && u > e.unidades) { montar(caja, html`${filaVivo('Disponibles', unidadesTexto(Math.max(0, e.unidades)), 'ng-vivo__mal')}<span class="texto-2">No alcanzan las unidades para esta venta.</span>`); return; }
      const costo = costoDeVenta(p, u);
      const ganancia = valor - costo;
      const pct = valor > 0 ? Math.round((ganancia / valor) * 1000) / 10 : 0;
      const filas = [
        p.propio ? '' : filaVivo('Disponibles', unidadesTexto(Math.max(0, e.unidades)), u > e.unidades ? 'ng-vivo__mal' : ''),
        html`<div class="ng-vivo__fila"><span class="texto-2">Costo de lo que vendes ${ayuda('costo-promedio')}</span><b>${formatoPesos(costo)}</b></div>`,
        html`<div class="ng-vivo__fila"><span class="texto-2">Ganancia ${ayuda('ganancia-venta')}</span><b class="${ganancia >= 0 ? 'ng-vivo__bien' : 'ng-vivo__mal'}">${formatoPesos(ganancia)} (${fmtPct(pct)} %)</b></div>`,
      ];
      if (modo() === 'credito') {
        const t = din('totalDevolver') || 0; const n = entero(F('numCuotas').value) || 0;
        if (t > 0 && n >= 1) {
          try {
            const r = armarCredito();
            const cuota = calcularCuota({ totalDevolver: t, numCuotas: n });
            const cron = cronograma(r.prestamo); const ultima = cron.length ? cron[cron.length - 1].monto : cuota;
            const tasa = tasaReal(r.prestamo); const cierre = fechaCierre(r.prestamo);
            filas.push(filaVivo('Cuotas', `${n} de ${formatoPesos(cuota)}${ultima !== cuota ? ` (la última, ${formatoPesos(ultima)})` : ''}`));
            filas.push(filaVivo('Recargo por financiar', formatoPesos(t - valor)));
            filas.push(html`<span class="texto-2">${textoGananciaCuotas(ganancia, t - valor)}</span>`);
            if (cierre) filas.push(filaVivo('Última cuota', formatoFecha(cierre)));
            if (tasa) filas.push(html`<div class="ng-vivo__fila"><span class="texto-2">Tasa real ${ayuda('tasa-real')}</span><b>${formatoPorcentaje(tasa.mensual)} mensual</b></div>`);
          } catch { /* sin vista previa */ }
        } else filas.push(html`<span class="texto-2">Escribe el total y las cuotas para ver el plan.</span>`);
      }
      montar(caja, html`${filas}`);
    };

    const alCambiar = (ev) => { const n = ev.target?.name; if (n && n !== 'clienteId') sincronizar(n); };
    form.addEventListener('input', alCambiar);
    form.addEventListener('change', alCambiar);
    conectarNuevoCliente(form);
    sincronizar('init');

    $('[data-devolvio]', form)?.addEventListener('click', async () => { cerrar(null); await pausa(); abrirDevolucion(id); });
    $('[data-eliminar]', form)?.addEventListener('click', async () => {
      if (await confirmar({ titulo: 'Borrar venta', mensaje: `¿Borrar esta venta de ${formatoPesos(editado.valor)}? Las unidades vuelven al inventario y la plata sale de la cuenta.`, aceptar: 'Borrar', peligro: true })) {
        await store.borrar('movInventario', id);
        toast('Venta borrada', { tipo: 'info', duracion: 6000, accion: { texto: 'Deshacer', alTocar: async () => {
          try { await store.actualizar('movInventario', id, { deleted: false }); toast('Listo, se deshizo', { tipo: 'ok' }); }
          catch (e) { console.error('Deshacer borrado:', e?.message); toast('No se pudo deshacer', { tipo: 'error' }); }
        } } });
        cerrar(null);
      }
    });

    alEnviar(form, async (v) => {
      const p = producto();
      const credito = !editado && (v.cobro === 'credito');
      const unidades = entero(v.unidades);
      const valor = Number.isInteger(v.valor) ? v.valor : 0;
      const clienteId = v.clienteId === '__nuevo' ? '' : (v.clienteId || '');
      const val = validarVenta({ producto: p, movs: store.datos().movInventario, unidades, valor, cuentaId: v.cuentaId || null, credito, clienteId, fecha: v.fecha, editandoId: id });
      const errores = { ...val.errores };
      let candidato = null;
      if (credito && !errores.valor && !errores.fecha) {
        const total = Number.isInteger(v.totalDevolver) ? v.totalDevolver : 0;
        if (total < 1) errores.totalDevolver = 'Escribe el total que pagará el cliente';
        else {
          candidato = crearVentaCredito({ ventaId: nuevoId(), prestamoId: nuevoId(), producto: p, unidades, valorContado: valor, clienteId, fecha: v.fecha, plan: { totalDevolver: total, numCuotas: entero(v.numCuotas) || 0, frecuencia: v.frecuencia || 'mensual', fechaPrimeraCuota: v.fechaPrimeraCuota || undefined }, ajustes: aj });
          const pv = validarPrestamo(candidato.prestamo);
          for (const k of ['totalDevolver', 'numCuotas', 'valorCuota', 'fechaPrimeraCuota', 'frecuencia']) if (pv.errores[k]) errores[k === 'valorCuota' ? 'numCuotas' : k] = pv.errores[k];
        }
      }
      mostrarErroresSeguro(form, errores);
      if (Object.keys(errores).length) return;
      const costo = costoDeVenta(p, unidades);
      const ganancia = valor - costo;
      if (credito) {
        candidato.mov.costo = costo;
        await store.crear('prestamos', candidato.prestamo);
        await store.crear('movInventario', candidato.mov);
        const recargo = candidato.prestamo.totalDevolver - valor;
        celebrar(recargo > 0 ? `¡Venta a crédito registrada! Recargo por vender a crédito: ${formatoPesos(recargo)}` : '¡Venta a crédito registrada!');
        cerrar(candidato.mov.id);
        return;
      }
      const campos = { productoId: p.id, tipo: 'venta', unidades, valor, fecha: v.fecha, cuentaId: v.cuentaId, clienteId: clienteId || null, prestamoId: null, negocioId: p.negocioId, nota: v.nota || '' };
      // Venta vieja sin costo guardado y sin cambios en producto ni unidades: no se inventa un costo con la fecha de hoy.
      const viejaIgual = editado && !Number.isInteger(editado.costo) && p.id === editado.productoId && unidades === editado.unidades;
      if (!viejaIgual) campos.costo = costo;
      if (editado) { await store.actualizar('movInventario', id, campos); toast('Cambios guardados', { tipo: 'ok' }); cerrar(id); }
      else {
        const m = await store.crear('movInventario', campos);
        celebrar(ganancia >= 0 ? `¡Venta registrada! Ganaste ${formatoPesos(ganancia)}` : '¡Venta registrada!');
        cerrar(m.id);
      }
    });
  });
}

/** Una venta a crédito se edita en su préstamo: aquí solo se ve el resumen, se abre el préstamo o se borra. */
function verVentaCredito(m) {
  const p = store.obtener('productos', m.productoId);
  const cli = m.clienteId ? store.obtener('clientes', m.clienteId) : null;
  const prestamo = m.prestamoId ? store.obtener('prestamos', m.prestamoId) : null;
  // Una venta con varios productos comparte un solo préstamo: se borra completa.
  const grupo = grupoDeVenta(m);
  const nombreDe = (x) => store.obtener('productos', x.productoId)?.nombre || 'Producto';
  const abonos = store.datos().pagos.filter((x) => x.prestamoId === m.prestamoId && !x.deleted && x.tipo === 'pago');
  const totalAbonos = abonos.reduce((n, x) => n + (x.valor || 0), 0);
  let cuotasVenta = [];
  try { cuotasVenta = prestamo && !prestamo.fiado && prestamo.numCuotas > 1 ? estadoPrestamo(prestamo, store.datos().pagos, hoy()).cuotas : []; } catch { /* sin cronograma */ }
  return new Promise((resolve) => {
    let resultado = null;
    const h = abrirHoja({
      titulo: palabrasCredito(store.datos()).singular,
      contenido: html`<div class="pila">
        <div class="tarjeta tarjeta--plana pila pila--chica">
          ${grupo.length > 1 ? grupo.map((x) => filaVivo(`${x.unidades} × ${nombreDe(x)}`, formatoPesos(x.valor))) : html`${filaVivo('Producto', p?.nombre || 'Producto')}${filaVivo('Unidades', m.unidades)}`}
          ${filaVivo('Cliente', cli?.nombre || '—')}
          ${filaVivo('Precio de contado', formatoPesos(grupo.reduce((n, x) => n + x.valor, 0)))}
          ${prestamo ? filaVivo(prestamo.fiado ? 'Total de la cuenta' : 'Total en cuotas', formatoPesos(prestamo.totalDevolver)) : ''}
          ${filaVivo('Fecha', formatoFecha(m.fecha))}
          ${prestamo?.fiado && prestamo.fechaCobro ? filaVivo('Quedó de pagar', formatoFecha(prestamo.fechaCobro)) : ''}
        </div>
        ${cuotasVenta.length ? html`<div class="pila pila--chica">${cuotasVenta.map((q) => html`<div class="fila__linea"><span>Cuota ${q.n} · ${formatoFecha(q.fecha)} · ${formatoPesos(q.monto)}</span> ${q.estado === 'pagada' ? etiqueta('Pagada', 'ok') : q.estado === 'vencida' ? etiqueta('Atrasada', 'peligro') : etiqueta('Falta pagar', 'neutro')}</div>`)}</div>` : ''}
        ${porDevolver(store.datos(), m.prestamoId, hoy()) > 0 ? html`<div class="banner banner--alerta pila pila--chica"><div>Te falta devolverle ${formatoPesos(porDevolver(store.datos(), m.prestamoId, hoy()))}</div>${boton('Ya se los devolví', { variante: 'secundario', bloque: true, attrs: { 'data-ya-devolvi': '1' } })}</div>` : ''}
        <p class="texto-2">Los pagos y la mora se manejan en la venta.</p>
        ${prestamo ? boton(abonos.length ? 'Ver abonos ▸' : 'Ver la venta', { bloque: true, attrs: { 'data-ver': '1' } }) : ''}
        ${prestamo?.estado === 'activo' && puedeDevolver(m) ? boton('Devolvió algo', { variante: 'secundario', bloque: true, attrs: { 'data-devolvio': '1' } }) : ''}
        ${boton(abonos.length ? 'Borrar venta y sus abonos' : 'Borrar venta', { variante: 'texto', bloque: true, attrs: { 'data-borra': '1', 'data-borrar': '1' } })}
      </div>`,
      alAbrir: (el, cerrar) => {
        $('[data-ver]', el)?.addEventListener('click', () => { resultado = m.id; cerrar(); pausa().then(() => ir('prestamo', { id: prestamo.id })); });
        $('[data-ya-devolvi]', el)?.addEventListener('click', async () => { cerrar(); await devolverSobrante(m.prestamoId); });
        $('[data-devolvio]', el)?.addEventListener('click', async () => { cerrar(); await pausa(); abrirDevolucion(m.id); });
        $('[data-borrar]', el).addEventListener('click', async () => {
          const nombres = grupo.map((x) => `${x.unidades} ${store.obtener('productos', x.productoId)?.nombre || 'producto'}`).join(', ');
          const delAbono = abonos.length ? ` y ${abonos.length === 1 ? 'su abono' : `sus ${abonos.length} abonos`} de ${formatoPesos(totalAbonos)}. La plata ${abonos.length === 1 ? 'del abono sale' : 'de los abonos sale'} de tu cuenta y el producto vuelve al inventario.` : '. El producto vuelve al inventario.';
          if (!(await confirmar({ titulo: abonos.length ? 'Borrar venta y sus abonos' : `Borrar ${palabrasCredito(store.datos()).singular.toLowerCase()}`, mensaje: `Se borran la venta de ${nombres}${delAbono}`, aceptar: 'Borrar', peligro: true }))) return;
          const plan = planBorrarVenta(store.datos(), m.id);
          for (const gid of plan.pagoIds) await store.borrar('pagos', gid);
          if (plan.prestamoId) await store.borrar('prestamos', plan.prestamoId);
          for (const x of plan.movIds) await store.borrar('movInventario', x);
          borradoConDeshacer('Venta borrada', async () => {
            for (const x of plan.movIds) await store.actualizar('movInventario', x, { deleted: false });
            if (plan.prestamoId) await store.actualizar('prestamos', plan.prestamoId, { deleted: false });
            for (const gid of plan.pagoIds) await store.actualizar('pagos', gid, { deleted: false });
          });
          cerrar();
        });
      },
    });
    h.cerrada.then(() => resolve(resultado));
  });
}

// ---------- «Devolvió» ----------

const grupoDeVenta = (m) => (m.grupoVenta ? store.datos().movInventario.filter((x) => x.grupoVenta === m.grupoVenta && !x.deleted) : [m]);
/** Con una sola prenda de una sola clase no hay «parte» que devolver: eso es borrar la venta. */
const puedeDevolver = (m) => grupoDeVenta(m).length > 1 || m.unidades > 1;

/** Cambia registros y guarda cómo volver atrás. */
function cambiosConVuelta() {
  const volver = [];
  return {
    async cambiar(col, rid, cambios) {
      const r = store.obtener(col, rid); // `actualizar` cambia el mismo objeto: se copia antes
      const antes = Object.fromEntries(Object.keys(cambios).map((k) => [k, k === 'deleted' ? false : r[k]]));
      volver.push(() => store.actualizar(col, rid, antes));
      if (cambios.deleted) await store.borrar(col, rid);
      else await store.actualizar(col, rid, cambios);
    },
    async deshacer() { for (const f of [...volver].reverse()) await f(); },
  };
}

/** «Ya se los devolví»: lo abonado de más sale de los abonos, igual que al responder que sí en «Devolvió». */
export async function devolverSobrante(prestamoId) {
  const valor = porDevolver(store.datos(), prestamoId, hoy());
  if (!valor) return;
  const { cambiar, deshacer } = cambiosConVuelta();
  for (const r of planReembolso(store.datos(), prestamoId, valor)) await cambiar('pagos', r.id, r.cambios);
  avisoConDeshacer(`Anotado: le devolviste ${formatoPesos(valor)}`, deshacer);
}

async function abrirDevolucion(movId) {
  const m = store.obtener('movInventario', movId);
  if (!m) return null;
  const grupo = grupoDeVenta(m);
  const nombreDe = (x) => store.obtener('productos', x.productoId)?.nombre || 'Producto';
  return hojaForm({
    titulo: 'Devolvió',
    contenido: html`<form class="pila" novalidate>
      ${grupo.length > 1 ? selector({ nombre: 'movId', etiqueta: '¿Qué devolvió?', valor: m.id, opciones: grupo.map((x) => ({ valor: x.id, texto: `${nombreDe(x)} (llevó ${x.unidades})` })) }) : html`<p><strong>${nombreDe(m)}</strong> · llevó ${m.unidades}</p>`}
      ${campoTexto({ nombre: 'unidades', etiqueta: '¿Cuántas unidades?', tipo: 'number', valor: 1, requerido: true, attrs: { min: '1', step: '1', inputmode: 'numeric' } })}
      <div class="tarjeta tarjeta--plana pila pila--chica" data-vista aria-live="polite"></div>
      ${boton('Anotar devolución', { tipo: 'submit', bloque: true })}
    </form>`,
  }, (el, cerrar) => {
    const form = $('form', el);
    const elegido = () => form.elements.namedItem('movId')?.value || m.id;
    const calcular = () => planDevolucion(store.datos(), elegido(), entero(form.elements.namedItem('unidades').value) || 0, hoy());
    const ayudaDe = () => {
      const x = store.obtener('movInventario', elegido());
      const max = grupo.length > 1 ? x.unidades : x.unidades - 1;
      return `Escribe de 1 a ${max}.${grupo.length === 1 ? ' Si devolvió todo, borra la venta.' : ''}`;
    };
    const pintarVista = () => {
      const plan = calcular();
      const x = store.obtener('movInventario', elegido());
      const cuenta = store.obtener('cuentas', x.cuentaId)?.nombre;
      montar($('[data-vista]', form), !plan ? html`<span class="texto-2">${ayudaDe()}</span>` : html`
        <span>Vuelve al inventario: ${unidadesTexto(entero(form.elements.namedItem('unidades').value))} de ${nombreDe(x)}.</span>
        ${plan.prestamo ? filaVivo('La deuda baja', formatoPesos(plan.baja)) : filaVivo(`Sale de ${cuenta || 'tu cuenta'}`, formatoPesos(plan.devuelto))}
        ${plan.prestamo ? filaVivo('La venta queda en', formatoPesos(plan.total)) : ''}
        ${plan.sobra > 0 ? html`<span>Ya abonó ${formatoPesos(plan.sobra)} de más: hay que devolvérselos.</span>` : ''}`);
    };
    form.addEventListener('input', pintarVista);
    form.addEventListener('change', pintarVista);
    pintarVista();

    alEnviar(form, async () => {
      const id = elegido();
      const plan = calcular();
      if (!plan) { mostrarErroresSeguro(form, { unidades: 'Revisa cuántas unidades (sin decimales)' }); return; }
      const mov = store.obtener('movInventario', id);
      const prestamoId = mov.prestamoId;
      const { cambiar, deshacer } = cambiosConVuelta();
      await cambiar('movInventario', id, plan.mov);
      if (plan.prestamo) await cambiar('prestamos', prestamoId, plan.prestamo);
      cerrar(id);
      let texto = plan.prestamo ? `Devolución anotada. La deuda bajó ${formatoPesos(plan.baja)}` : `Devolución anotada: salieron ${formatoPesos(plan.devuelto)}`;
      if (plan.sobra > 0) {
        await pausa();
        const reembolso = planReembolso(store.datos(), prestamoId, plan.sobra);
        const cuentas = [...new Set(reembolso.map((r) => store.obtener('cuentas', r.cuentaId)?.nombre).filter(Boolean))].join(' y ');
        const si = await confirmar({ titulo: `Devuélvele ${formatoPesos(plan.sobra)}`, mensaje: `Ya te abonó más de lo que queda la venta (${formatoPesos(plan.total)}). ¿Ya le devolviste los ${formatoPesos(plan.sobra)}?${cuentas ? ` Se descuentan de ${cuentas}.` : ''}`, aceptar: 'Sí, ya se los devolví', cancelar: 'Todavía no' });
        if (si) for (const r of reembolso) await cambiar('pagos', r.id, r.cambios);
        else texto += `. Te falta devolverle ${formatoPesos(plan.sobra)}`;
      }
      avisoConDeshacer(texto, deshacer);
    });
  });
}

// ---------- Ajuste de unidades (conteo físico) ----------

export async function abrirAjuste(productoId) {
  const p = store.obtener('productos', productoId);
  if (!p) return null;
  const est = estadoProducto(p, store.datos().movInventario);
  return hojaForm({
    titulo: 'Corregir unidades',
    contenido: html`<form class="pila" novalidate>
      <p class="texto-2">Hoy Luka$ dice que tienes <b>${unidadesTexto(Math.max(0, est.unidades))}</b>. Cuenta lo que hay y escribe el número real; la diferencia se anota como ajuste (por ejemplo, algo que se dañó o se perdió).</p>
      ${campoTexto({ nombre: 'real', etiqueta: 'Unidades reales', tipo: 'number', valor: Math.max(0, est.unidades), requerido: true, attrs: { min: '0', step: '1', inputmode: 'numeric' } })}
      ${campoTexto({ nombre: 'nota', etiqueta: 'Motivo (opcional)', placeholder: 'Ej. se dañaron 2' })}
      ${boton('Guardar', { tipo: 'submit', bloque: true })}
    </form>`,
  }, (el, cerrar) => {
    const form = $('form', el);
    alEnviar(form, async (v) => {
      const real = entero(v.real);
      if (real === null || real < 0) { mostrarErroresSeguro(form, { real: 'Escribe cuántas unidades hay (0 o más, sin decimales)' }); return; }
      const dif = real - est.unidades;
      if (dif === 0) { toast('No hay diferencia', { tipo: 'info' }); cerrar(null); return; }
      const m = await store.crear('movInventario', { productoId, tipo: 'ajuste', unidades: dif, valor: 0, fecha: hoy(), cuentaId: null, clienteId: null, prestamoId: null, negocioId: p.negocioId, nota: v.nota || '' });
      toast('Ajuste guardado', { tipo: 'ok' });
      cerrar(m.id);
    });
  });
}

// ---------- Tocar un movimiento: editar según su tipo ----------

export async function abrirEditarMov(id) {
  const m = store.obtener('movInventario', id);
  if (!m) { toast('No encontramos ese movimiento', { tipo: 'error' }); return null; }
  if (m.tipo === 'compra') return abrirCompra({ id });
  if (m.tipo === 'venta') return abrirVenta({ id });
  if (await confirmar({ titulo: 'Ajuste de inventario', mensaje: `Ajuste de ${m.unidades > 0 ? '+' : ''}${m.unidades} unidades${m.nota ? ` (${m.nota})` : ''}. ¿Borrarlo?`, aceptar: 'Borrar', peligro: true })) {
    await store.borrar('movInventario', id);
    toast('Ajuste borrado', { tipo: 'info' });
  }
  return null;
}
