// Pantallas de clientes: lista, ficha (fotos, WhatsApp), formulario.
import * as store from '../data/store.js';
import {
  html, delegar, montar, $, toast, abrirHoja, confirmar, mostrarErrores,
  boton, cifra, fila, listaVacia, campoTexto, campoArea, segmentado, selector, etiqueta, avatar, crudo, icono,
} from '../ui/ui.js';
import { registrarPantalla, ir } from '../ui/router.js';
import { formatoPesos } from '../core/dinero.js';
import { hoy, formatoCorto, formatoFecha, conEl, saludo, alEnviar as alMomento } from '../core/fechas.js';
import { estadoPrestamo, lineaCuentaAbierta } from '../core/prestamos.js';
import { porDevolver } from '../core/inventario.js';
import {
  loQueDebe, enlaceWhatsApp, cobrosDelCliente, quienMeDebe, historialCliente,
  resumenAnualCliente, fotosHuerfanas, textoEstadoCuenta, textoCobroPersona, nombreSaludo, lineaAlDia, formatoTelefono, enlaceWhatsAppLibre, SOLO_ABREN,
  clientesEnRuta, moverEnRuta, agruparPorBarrio, unirRuta,
} from '../core/clientes.js';
import { palabrasCredito } from '../core/perfil.js';
import * as perfilMod from '../core/perfil.js';
import { modulosEfectivos } from '../data/esquema.js';
import './quien-debe.js';

import { normalizarNombre } from '../core/nota.js';
import { pintar, hojaForm, alEnviar, iniciales, pausa } from './cuentas.js';
import { abrirFormPrestamo } from './prestamo-form.js';
import { etiquetaEstado } from './prestamos.js';
import { abrirCobroServicio } from './servicios.js';

export const CALIFICACIONES = {
  bueno: { texto: 'Bueno', tono: 'ok' },
  regular: { texto: 'Regular', tono: 'alerta' },
  malo: { texto: 'Malo', tono: 'peligro' },
};
const TIPOS_FOTO = [
  { valor: 'cedula', texto: 'Cédula' }, { valor: 'pagare', texto: 'Pagaré' },
  { valor: 'letra', texto: 'Letra' }, { valor: 'articulo', texto: 'Artículo' }, { valor: 'otra', texto: 'Otra' },
];

const urlCache = new Map();
async function urlDeFoto(id) {
  if (urlCache.has(id)) return urlCache.get(id);
  const u = await store.urlFoto(id);
  if (u) urlCache.set(id, u);
  return u;
}

async function comprimirImagen(archivo, max = 1280) {
  let fuente = null; let ancho = 0; let alto = 0; let liberar = () => {};
  if (typeof createImageBitmap === 'function') {
    try {
      const b = await createImageBitmap(archivo, { imageOrientation: 'from-image' });
      fuente = b; ancho = b.width; alto = b.height; liberar = () => b.close?.();
    } catch (e) { fuente = null; }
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

// Plan 8: «Personas» para quien solo es pensionado y presta; «Clientes» para el resto.
const palabra = () => { try { return perfilMod.palabraClientes?.(store.datos()) || 'Clientes'; } catch { return 'Clientes'; } };
const esPersonas = () => palabra() === 'Personas';
registrarPantalla('clientes', { titulo: () => palabra(), pestaña: 'clientes', render: renderClientes });
registrarPantalla('cliente', { titulo: () => (esPersonas() ? 'Persona' : 'Cliente'), pestaña: 'clientes', atras: 'clientes', render: renderCliente });

// ---------- Lista ----------

let busqueda = '';

function filasClientes(d, hoyF) {
  const usaPrestamos = modulosEfectivos(d.ajustes, d).has('prestamos');
  const q = normalizarNombre(busqueda);
  const atraso = new Map(quienMeDebe(d, hoyF).personas.map((p) => [p.clienteId, p.diasAtraso]));
  const lista = d.clientes
    .filter((c) => !q || normalizarNombre(c.nombre).includes(q))
    .map((c) => ({ ...c, dias: atraso.get(c.id) || 0, debe: loQueDebe(d, c.id, hoyF).total }))
    // Primero el más atrasado, luego el que más debe.
    .sort((a, b) => b.dias - a.dias || b.debe - a.debe || normalizarNombre(a.nombre).localeCompare(normalizarNombre(b.nombre)));
  if (!lista.length) {
    return d.clientes.length
      ? listaVacia({ icono: 'buscar', titulo: 'Sin resultados', texto: 'Prueba con otro nombre.' })
      : listaVacia({ icono: 'clientes', titulo: `Aún no tienes ${palabra().toLowerCase()}`, texto: 'Se crean solos al registrar un préstamo, una venta a crédito o un trabajo. También puedes crearlos aquí.' });
  }
  return html`<div class="lista">${lista.map((c) => {
    const total = c.debe;
    const cal = usaPrestamos ? CALIFICACIONES[c.calificacion] : null;
    const perdido = d.prestamos.some((p) => p.clienteId === c.id && p.estado === 'perdida');
    return fila({
      titulo: c.nombre,
      subtitulo: [
        cal ? etiqueta(cal.texto, cal.tono) : '',
        c.dias > 0 ? etiqueta(`Vencido hace ${c.dias} día${c.dias === 1 ? '' : 's'}`, 'peligro') : total > 0 || perdido ? '' : 'Al día',
        perdido ? 'Ya no paga' : '',
      ].filter(Boolean).map((x, i) => html`${i ? ' · ' : ''}${x}`),
      derecha: total > 0 ? cifra(total, { tam: 's' }) : '',
      ruta: `cliente?id=${c.id}`,
      avatar: iniciales(c.nombre),
    });
  })}</div>`;
}

const enEspera = new Set(); // clientes recién borrados cuyas fotos aún no se sueltan
function renderClientes(cont) {
  const d = store.datos();
  const teDeben = d.clientes.reduce((s, c) => s + loQueDebe(d, c.id, hoy()).total, 0);
  // W25: si la app se cerró antes de soltar las fotos de un cliente borrado, se sueltan aquí.
  for (const fid of fotosHuerfanas(d, [...enEspera])) store.borrar('fotos', fid).catch((e) => console.error('Fotos huérfanas:', e?.message));
  const hoyF = hoy();
  const raiz = pintar(cont, html`
    <div class="pila pila--grande">
      ${d.clientes.length ? html`<div class="tarjeta tarjeta--luka"><div class="ng-hero-titulo">Te deben</div>${cifra(teDeben, { tam: 'xl' })}</div>` : ''}
      ${campoTexto({ nombre: 'buscar', etiqueta: 'Buscar', tipo: 'search', valor: busqueda, placeholder: 'Buscar por nombre' })}
      <div data-lista>${filasClientes(d, hoyF)}</div>
      ${boton(esPersonas() ? 'Nueva persona' : 'Nuevo cliente', { bloque: true, icono: 'mas', attrs: { 'data-accion': 'nuevo' } })}
    </div>`, { nuevo: () => abrirFormCliente() });
  raiz.addEventListener('input', (ev) => {
    if (ev.target.name !== 'buscar') return;
    busqueda = ev.target.value;
    montar($('[data-lista]', raiz), filasClientes(store.datos(), hoy()));
  });
}

// ---------- Ficha ----------

function renderCliente(cont, { id } = {}) {
  const c = store.obtener('clientes', id);
  if (!c) {
    pintar(cont, listaVacia({ icono: 'buscar', titulo: 'No encontramos este cliente', accion: { texto: 'Ver clientes', ruta: 'clientes' } }));
    return;
  }
  const d = store.datos();
  const hoyF = hoy();
  const debe = loQueDebe(d, id, hoyF);
  const usaPrestamos = modulosEfectivos(d.ajustes, d).has('prestamos');
  const palabras = palabrasCredito(d);
  const items = d.prestamos.filter((p) => p.clienteId === id && !p.deleted)
    .map((p) => ({ p, est: estadoPrestamo(p, d.pagos, hoyF) }));
  const deuda = new Set([...debe.prestamos, ...debe.ventas].map((x) => x.id));
  const conSaldo = items.filter((x) => deuda.has(x.p.id));
  const cerrados = items.filter((x) => !deuda.has(x.p.id) && x.est.cerrado);
  const filaDeuda = ({ p, est }, titulo) => fila({
    titulo, subtitulo: est.cerrado ? '' : `Saldo ${formatoPesos(est.saldo)}`, derecha: etiquetaEstado(est, p),
    ruta: `prestamo?id=${p.id}`, avatar: icono(p.origen === 'venta' ? 'venta' : 'prestamo'),
  });
  const fotos = d.fotos.filter((f) => f.clienteId === id);
  const cal = usaPrestamos ? CALIFICACIONES[c.calificacion] : null;

  // Lo más urgente de cobrar (préstamo, venta o servicio) y los textos de WhatsApp.
  const persona = quienMeDebe(d, hoyF).personas.find((x) => x.clienteId === id) || null;
  const wa = enlaceWhatsAppLibre(c.telefono, persona ? textoCobroPersona(persona, hoyF) : `${saludo()}, ${nombreSaludo(c.nombre, c.trato)}`);
  const textoCuenta = textoEstadoCuenta(d, id, hoyF, { palabra: palabras.singular.toLowerCase() });
  const anual = resumenAnualCliente(d, id, hoyF);
  const historial = historialCliente(d, id, { palabra: palabras.singular.toLowerCase() });
  const hayFiado = debe.ventas.length > 0; // fiados y ventas a cuotas
  const lineaDeuda = !persona ? '' : persona.diasAtraso > 0 ? `el más antiguo venció hace ${persona.diasAtraso} día${persona.diasAtraso === 1 ? '' : 's'}` : lineaAlDia(persona, hoyF).replace(/^Al día · /, '');
  // Llamar y WhatsApp de una sola deuda o servicio (null si el cliente no tiene teléfono).
  const contacto = (itemId) => {
    const it = persona?.items.find((x) => x.id === itemId);
    if (!c.telefono || !it) return '';
    const w = enlaceWhatsApp(c.telefono, textoCobroPersona({ nombre: c.nombre, trato: c.trato, items: [it] }, hoyF));
    return html`<div class="cb-contacto"><a class="btn btn--secundario btn--chico" href="tel:${c.telefono}">Llamar</a>${w ? html`<a class="btn btn--secundario btn--chico" href="${w}" target="_blank" rel="noopener">WhatsApp</a>` : ''}</div>`;
  };
  const filaHistorial = (h) => html`<span class="cb-historial__fecha">${formatoFecha(h.fecha)}</span><span>${h.texto}</span><span class="negrita">${formatoPesos(h.valor)}</span>`;

  // V30: el producto de una venta fiada o a cuotas (si la venta lo guardó).
  const productoDe = (p) => d.movInventario.find((m) => !m.deleted && m.productoId && (m.prestamoId === p.id || m.id === p.ventaId))?.productoId || null;
  const dato = (rotulo, valor) => (valor ? html`<div><div class="texto-3">${rotulo}</div><div>${valor}</div></div>` : '');

  // Ventas en las que abonó de más (por una devolución o porque bajó el precio) y aún no se le ha devuelto.
  const porVolver = items.map((x) => ({ id: x.p.id, valor: porDevolver(d, x.p.id, hoyF) })).filter((x) => x.valor > 0);
  const raiz = pintar(cont, html`
    <div class="pila pila--grande">
      ${porVolver.map((x) => html`<div class="banner banner--alerta pila pila--chica"><div>Te falta devolverle ${formatoPesos(x.valor)}</div>${boton('Ya se los devolví', { variante: 'secundario', attrs: { 'data-accion': 'ya-devolvi', 'data-id': x.id } })}</div>`)}
      <div class="tarjeta pila">
        <div class="hilera">
          ${avatar(c.nombre)}
          <div>
            <h2>${c.nombre}</h2>
            ${cal ? etiqueta(cal.texto, cal.tono) : ''}
          </div>
        </div>
        <div>
          <div class="texto-2">Te debe${lineaDeuda ? html` · <span class="${persona.diasAtraso > 0 ? 'cb-rojo' : ''}">${lineaDeuda}</span>` : ''}</div>
          ${cifra(debe.total, { tam: 'xl' })}
          ${(anual.facturado || anual.cobrado) ? html`<div class="texto-2">${anual.soloPrestamos ? `Le he prestado este año ${formatoPesos(anual.prestado)}` : `Cuentas de este año ${formatoPesos(anual.facturado)}`} · Me ha pagado ${formatoPesos(anual.cobrado)}</div>` : ''}
        </div>
        <div class="hilera hilera--envolver cb-acciones">
          ${wa ? html`<a class="btn btn--primario btn--chico" href="${wa}" target="_blank" rel="noopener">WhatsApp</a>` : ''}
          ${c.telefono ? html`<a class="btn btn--secundario btn--chico" href="tel:${c.telefono}">Llamar</a>` : ''}
          ${boton('Estado de cuenta', { variante: 'secundario', chico: true, attrs: { 'data-accion': 'copiar-cuenta' } })}
          ${hayFiado ? boton('Me abonó', { variante: 'secundario', chico: true, attrs: { 'data-accion': 'abonar-fiado' } }) : ''}
          ${conSaldo.length ? boton('Quedó de pagar', { variante: 'secundario', chico: true, attrs: { 'data-accion': 'quedo' } }) : ''}
          ${boton('Editar', { variante: 'secundario', chico: true, icono: 'editar', attrs: { 'data-accion': 'editar' } })}
        </div>
        <p class="texto-3">${SOLO_ABREN}</p>
      </div>

      ${(c.telefono || (usaPrestamos && c.cedula) || c.direccion || c.notas || (usaPrestamos && c.fiador)) ? html`
        <div class="tarjeta pila">
          ${dato('Teléfono', formatoTelefono(c.telefono))}
          ${usaPrestamos ? dato('Cédula', c.cedula) : ''}
          ${dato('Dirección o barrio', c.direccion)}
          ${usaPrestamos && c.fiador ? dato('Fiador o codeudor', [c.fiador.nombre, c.fiador.telefono, c.fiador.cedula].filter(Boolean).join(' · ')) : ''}
          ${dato('Notas', c.notas)}
        </div>` : ''}

      ${debe.total === 0 ? html`<p class="texto-2">Este cliente no debe nada por ahora.</p>` : ''}

      ${debe.prestamos.length ? html`<div class="pila pila--chica">
        <div class="seccion-titulo">Préstamos · ${formatoPesos(debe.totalPrestamos)}</div>
        <div class="lista">${conSaldo.filter((x) => debe.prestamos.some((y) => y.id === x.p.id)).map((x) => filaDeuda(x, formatoPesos(x.p.totalDevolver) + ' · ' + (x.p.abierto || x.p.fiado ? lineaCuentaAbierta(x.p) : x.p.frecuencia)))}</div>
      </div>` : ''}

      ${debe.ventas.length ? html`<div class="pila pila--chica">
        <div class="seccion-titulo">${palabras.plural} · ${formatoPesos(debe.totalVentas)}</div>
        <div class="lista">${conSaldo.filter((x) => debe.ventas.some((y) => y.id === x.p.id)).map((x) => html`<div>${filaDeuda(x, debe.ventas.find((y) => y.id === x.p.id).texto)}${productoDe(x.p) ? html`<div class="cb-servicio">${boton('Ver el producto ▸', { variante: 'texto', chico: true, attrs: { 'data-accion': 'ver-producto', 'data-id': productoDe(x.p) } })}</div>` : ''}${contacto(x.p.id) ? html`<div class="cb-servicio">${contacto(x.p.id)}</div>` : ''}</div>`)}</div>
      </div>` : ''}

      ${debe.servicios.length ? html`<div class="pila pila--chica">
        <div class="seccion-titulo">Trabajos por cobrar · ${formatoPesos(debe.totalServicios)}</div>
        <div class="lista">${debe.servicios.map((s) => html`<div class="cb-servicio">
          <div class="cb-servicio__fila">
            <div><div class="negrita">${s.descripcion}</div><div class="texto-3">${formatoPesos(s.valor)} · ${s.fechaVence ? 'vence ' + conEl(s.fechaVence) : 'sin fecha de cobro'}</div></div>
            ${boton('Me pagó', { variante: 'cobra', chico: true, attrs: { 'data-accion': 'cobrar-servicio', 'data-id': s.id } })}
          </div>
          ${contacto(s.id)}
        </div>`)}</div>
      </div>` : ''}

      ${debe.fijos.length ? html`<div class="pila pila--chica">
        <div class="seccion-titulo">Cobros fijos por recibir · ${formatoPesos(debe.totalFijos)}</div>
        <div class="lista">${debe.fijos.map((f) => html`<div class="fila"><div class="fila__cuerpo"><div class="fila__titulo">${f.nombre}</div></div><div class="fila__der">${cifra(f.valor, { tam: 's' })}</div></div>`)}</div>
      </div>` : ''}

      ${usaPrestamos ? html`<div class="pila pila--chica">
        <div class="hilera hilera--entre">
          ${cerrados.length ? html`<div class="seccion-titulo">Ya pagados o cerrados</div>` : ''}
          ${boton('Nuevo préstamo', { variante: 'texto', chico: true, icono: 'mas', attrs: { 'data-accion': 'prestamo' } })}
        </div>
        ${cerrados.length ? html`<div class="lista">${cerrados.map((x) => filaDeuda(x, formatoPesos(x.p.totalDevolver) + ' · ' + (x.p.fiado || x.p.origen === 'venta' ? palabras.singular : x.p.frecuencia)))}</div>` : ''}
      </div>` : ''}

      ${historial.length ? html`<div class="pila pila--chica">
        <div class="seccion-titulo">Historial</div>
        <div class="tarjeta cb-historial">${historial.slice(0, 20).map(filaHistorial)}</div>
        ${historial.length > 20 ? boton('Ver todo', { variante: 'texto', chico: true, attrs: { 'data-accion': 'ver-historial' } }) : ''}
      </div>` : ''}

      <div class="pila pila--chica">
        <div class="seccion-titulo">Fotos y documentos</div>
        ${fotos.length ? html`<div class="p-fotos">${fotos.map((f) => html`
          <button type="button" class="p-foto" data-accion="ver-foto" data-id="${f.id}">
            <img data-foto="${f.id}" alt="Foto ${(TIPOS_FOTO.find((t) => t.valor === f.tipo) || {}).texto || 'de documento'}" loading="lazy">
            <span>${(TIPOS_FOTO.find((t) => t.valor === f.tipo) || {}).texto || 'Foto'}</span>
          </button>`)}</div>` : html`<p class="texto-2">Aún no hay fotos.</p>`}
        ${selector({ nombre: 'tipoFoto', etiqueta: 'Tipo de foto', valor: 'cedula', opciones: usaPrestamos ? TIPOS_FOTO : TIPOS_FOTO.filter((t) => t.valor !== 'pagare' && t.valor !== 'letra') })}
        ${boton('Agregar foto', { variante: 'secundario', icono: 'camara', attrs: { 'data-accion': 'foto' } })}
        <input type="file" accept="image/*" capture="environment" data-subir class="oculto">
      </div>

      <div>${boton('Borrar cliente', { variante: 'peligro', chico: true, icono: 'borrar', attrs: { 'data-accion': 'borrar' } })}</div>
    </div>`, {
    editar: () => abrirFormCliente({ id }),
    'ya-devolvi': async (el) => {
      await (await import('./inventario.js')).devolverSobrante(el.dataset.id);
      renderCliente(cont, { id });
    },
    'copiar-cuenta': () => abrirHojaCuenta(textoCuenta, c.telefono),
    'abonar-fiado': async () => {
      try {
        const { abrirAbonoFiado } = await import('./fiado.js');
        await abrirAbonoFiado(id);
        renderCliente(cont, { id });
      } catch (e) { toast('No se pudo abrir el abono a la cuenta', { tipo: 'error' }); }
    },
    quedo: async () => {
      const { abrirPromesa } = await import('./prestamo-acciones.js');
      await abrirPromesa(conSaldo.map((x) => x.p.id));
      renderCliente(cont, { id });
    },
    'ver-historial': () => abrirHoja({ titulo: 'Historial', ancho: 'ancho', contenido: html`<div class="cb-historial">${historial.map(filaHistorial)}</div>` }),
    prestamo: () => abrirFormPrestamo({ clienteId: id }),
    'ver-producto': (el) => ir('producto', { id: el.dataset.id }),
    'cobrar-servicio': async (el) => { await abrirCobroServicio(el.dataset.id); renderCliente(cont, { id }); },
    foto: (el) => el.closest('.pantalla')?.querySelector('[data-subir]')?.click(),
    'ver-foto': (el) => verFoto(el.dataset.id),
    borrar: async () => {
      const ahora = store.datos();
      if (ahora.prestamos.some((p) => p.clienteId === id && !p.deleted)) {
        toast('Este cliente tiene préstamos o ventas a crédito. Bórralos primero.', { tipo: 'error' });
        return;
      }
      // W25: borrado suave con «Deshacer»; las fotos se sueltan solo cuando ya no se puede deshacer.
      const borrarCliente = async () => {
        await store.borrar('clientes', id);
        enEspera.add(id);
        const soltarFotos = async () => {
          enEspera.delete(id);
          if (store.obtener('clientes', id)) return; // se deshizo: las fotos siguen
          for (const f of fotos) await store.borrar('fotos', f.id);
        };
        toast(`Borraste a ${c.nombre}`, { tipo: 'ok', duracion: 8000, accion: { texto: 'Deshacer', alTocar: async () => {
          try { await store.actualizar('clientes', id, { deleted: false }); toast('Listo, se deshizo', { tipo: 'ok' }); }
          catch (e) { console.error('Deshacer cliente:', e?.message); toast('No se pudo deshacer', { tipo: 'error' }); }
        } } });
        setTimeout(() => soltarFotos().catch((e) => console.error('Fotos del cliente:', e?.message)), 8500);
        await pausa();
        ir('clientes');
      };
      const cobros = cobrosDelCliente(ahora, id);
      if (cobros.total > 0) { abrirHojaCobros(c.nombre, cobros, borrarCliente); return; }
      if (await confirmar({ titulo: 'Borrar cliente', mensaje: `¿Borrar a ${c.nombre} y sus fotos?`, aceptar: 'Borrar', peligro: true })) await borrarCliente();
    },
  });

  delegar(raiz, 'change', '[data-subir]', async (ev, inp) => {
    const archivo = inp.files?.[0];
    if (!archivo) return;
    const tipo = $('[name="tipoFoto"]', raiz)?.value || 'otra';
    try {
      toast('Guardando foto…');
      await store.guardarFoto(await comprimirImagen(archivo), { clienteId: id, tipo });
      toast('Foto guardada', { tipo: 'ok' });
    } catch (e) {
      toast('No se pudo guardar la foto', { tipo: 'error' });
    }
    inp.value = '';
  });

  for (const img of raiz.querySelectorAll('img[data-foto]')) {
    urlDeFoto(img.dataset.foto).then((u) => {
      if (u) img.src = u; else img.replaceWith(Object.assign(document.createElement('span'), { textContent: 'Sin foto', className: 'p-foto-vacia' }));
    }).catch(() => {});
  }
}

/** C22: estado de cuenta en pantalla, con WhatsApp, Copiar e Imprimir. */
export function abrirHojaCuenta(borrador, telefono) {
  const texto = alMomento(borrador); // ojo: alEnviar de cuentas.js es el de formularios
  return abrirHoja({
    titulo: 'Estado de cuenta',
    ancho: 'ancho',
    contenido: html`<div class="pila cb-cuenta">
      <textarea class="cb-cuenta__texto" readonly rows="${Math.min(24, String(texto).split('\n').length + 1)}" aria-label="Estado de cuenta">${texto}</textarea>
      <div class="cb-cuenta__papel">${texto}</div>
      <a class="btn btn--primario btn--bloque" href="${enlaceWhatsAppLibre(telefono, texto)}" target="_blank" rel="noopener">Abrir en WhatsApp</a>
      ${boton('Copiar', { variante: 'secundario', bloque: true, attrs: { 'data-accion': 'copiar' } })}
      ${boton('Imprimir o guardar PDF', { variante: 'secundario', bloque: true, attrs: { 'data-accion': 'imprimir' } })}
    </div>`,
    alAbrir: (el) => {
      const ta = el.querySelector('textarea');
      delegar(el, 'click', '[data-accion]', async (ev, b) => {
        if (b.dataset.accion === 'copiar') {
          try { await navigator.clipboard.writeText(alMomento(borrador)); toast('Copiado. Pégalo en WhatsApp', { tipo: 'ok' }); }
          catch (e) { ta?.focus(); ta?.select(); toast('Ya está seleccionado: mantén presionado y elige Copiar'); }
        } else if (b.dataset.accion === 'imprimir') {
          document.body.classList.add('imprimiendo-cuenta');
          window.addEventListener('afterprint', () => document.body.classList.remove('imprimiendo-cuenta'), { once: true });
          try { if (globalThis.LukaAndroid) globalThis.LukaAndroid.imprimir(); else window.print(); } catch (e) { document.body.classList.remove('imprimiendo-cuenta'); }
        }
      });
    },
  });
}

// T11: el cliente te debe cobros de servicios; se pregunta qué pasa con ellos antes de borrarlo.
function abrirHojaCobros(nombre, cobros, borrarCliente) {
  return abrirHoja({
    titulo: 'Este cliente tiene cobros pendientes',
    contenido: html`<div class="pila">
      <p>${nombre} te debe ${formatoPesos(cobros.total)}. ¿Qué hago con esos cobros?</p>
      ${boton('Conservar los cobros', { bloque: true, attrs: { 'data-accion': 'conservar' } })}
      ${boton('Borrar también los cobros', { variante: 'peligro', bloque: true, attrs: { 'data-accion': 'borrar-todo' } })}
      ${boton('Cancelar', { variante: 'texto', bloque: true, attrs: { 'data-accion': 'cancelar' } })}
    </div>`,
    alAbrir: (el, cerrar) => {
      delegar(el, 'click', '[data-accion]', async (ev, b) => {
        const a = b.dataset.accion;
        if (a === 'cancelar') { cerrar(); return; }
        try {
          if (a === 'borrar-todo') {
            for (const s of cobros.servicios) await store.borrar('serviciosPrestados', s.id);
            for (const r of cobros.recurrentes) await store.borrar('recurrentes', r.id);
          }
          cerrar();
          await borrarCliente();
        } catch (e) { toast('No se pudo borrar', { tipo: 'error' }); }
      });
    },
  });
}

async function verFoto(fotoId) {
  const f = store.obtener('fotos', fotoId);
  if (!f) return;
  const url = await urlDeFoto(fotoId);
  const h = abrirHoja({
    titulo: (TIPOS_FOTO.find((t) => t.valor === f.tipo) || {}).texto || 'Foto',
    ancho: 'ancho',
    contenido: html`<div class="pila">
      ${url ? html`<img class="p-foto-grande" src="${url}" alt="Foto del cliente">` : html`<p class="texto-2">La foto aún no está disponible en este celular o computador. Se descargará cuando haya conexión.</p>`}
      ${boton('Borrar foto', { variante: 'peligro', bloque: true, attrs: { 'data-accion': 'eliminar-foto' } })}
    </div>`,
    alAbrir: (el, cerrar) => {
      delegar(el, 'click', '[data-accion="eliminar-foto"]', async () => {
        if (await confirmar({ titulo: 'Borrar foto', mensaje: '¿Borrar esta foto?', aceptar: 'Borrar', peligro: true })) {
          await store.borrar('fotos', fotoId);
          cerrar();
        }
      });
    },
  });
  return h;
}

// ---------- Mi ruta ----------

/** Lista para acomodar el orden de cobro. Se guarda al cerrar la hoja, con «Deshacer». */
export async function abrirOrdenarRuta() {
  let lista = clientesEnRuta(store.datos(), hoy());
  if (!lista.length) { toast('Todavía no tienes a quién cobrarle'); return; }
  const antes = store.ajustes().rutaOrden || [];
  let cambio = false;
  const filas = () => html`${lista.map((c, i) => html`<div class="rc2-puesto">
    <div class="rc2-puesto__nombre"><strong>${i + 1}. ${c.nombre}</strong>${c.barrio ? html`<span class="texto-3">${c.barrio}</span>` : ''}</div>
    <select class="campo__control rc2-lugar" data-lugar="${i}" aria-label="Poner a ${c.nombre} en el lugar">${lista.map((_, n) => html`<option value="${n}"${n === i ? crudo(' selected') : ''}>Lugar ${n + 1}</option>`)}</select>
    <button type="button" class="btn btn--secundario rc2-flecha" data-sube="${i}" aria-label="Subir a ${c.nombre}"${i === 0 ? crudo(' disabled') : ''}>↑</button>
    <button type="button" class="btn btn--secundario rc2-flecha" data-baja="${i}" aria-label="Bajar a ${c.nombre}"${i === lista.length - 1 ? crudo(' disabled') : ''}>↓</button>
  </div>`)}`;
  await abrirHoja({
    titulo: 'Ordenar mi ruta',
    contenido: html`<div class="pila">
      <p class="texto-2">Déjalos en el orden en que pasas. Para saltar lejos, elige el lugar.</p>
      ${boton('Agrupar por barrio', { variante: 'secundario', bloque: true, attrs: { 'data-barrio': '1' } })}
      <div data-puestos>${filas()}</div>
      ${boton('Listo', { bloque: true, attrs: { 'data-listo': '1' } })}
    </div>`,
    alAbrir: (el, cerrar) => {
      const poner = (nueva, foco) => {
        lista = nueva; cambio = true;
        montar($('[data-puestos]', el), filas());
        if (foco) $(foco, el)?.focus({ preventScroll: true });
      };
      delegar(el, 'click', 'button', (ev, b) => {
        const { sube, baja } = b.dataset;
        if (b.dataset.listo) cerrar();
        else if (b.dataset.barrio) poner(agruparPorBarrio(lista));
        else if (sube !== undefined) poner(moverEnRuta(lista, +sube, +sube - 1), `[data-sube="${+sube - 1}"]`);
        else if (baja !== undefined) poner(moverEnRuta(lista, +baja, +baja + 1), `[data-baja="${+baja + 1}"]`);
      });
      delegar(el, 'change', '[data-lugar]', (ev, s) => poner(moverEnRuta(lista, +s.dataset.lugar, +s.value), `[data-lugar="${s.value}"]`));
    },
  }).cerrada;
  if (!cambio) return;
  localStorage.setItem('luka.ordenRuta', 'mia');
  await store.guardarAjustes({ rutaOrden: unirRuta(antes, lista.map((c) => c.id)) });
  toast('Ruta guardada', { tipo: 'ok', accion: { texto: 'Deshacer', alTocar: async () => { await store.guardarAjustes({ rutaOrden: antes }); toast('Listo, se deshizo'); } } });
}

// ---------- Formulario ----------

export function abrirFormCliente({ id = null } = {}) {
  const c = id ? store.obtener('clientes', id) : null;
  const usaPrestamos = (() => { const dd = store.datos(); return modulosEfectivos(dd.ajustes, dd).has('prestamos'); })();
  const fi = c?.fiador || {};
  const pers = esPersonas();
  return hojaForm({
    titulo: `${c ? 'Editar' : pers ? 'Nueva' : 'Nuevo'} ${pers ? 'persona' : 'cliente'}`,
    ancho: 'ancho',
    contenido: html`
      <form class="pila" novalidate>
        ${campoTexto({ nombre: 'nombre', etiqueta: 'Nombre', valor: c?.nombre || '', requerido: true, placeholder: 'Nombre completo' })}
        ${usaPrestamos ? segmentado({ nombre: 'trato', etiqueta: 'Cómo saludarlo en los mensajes', valor: c?.trato || '', opciones: [{ valor: '', texto: 'Por su nombre' }, { valor: 'don', texto: 'Don' }, { valor: 'dona', texto: 'Doña' }, { valor: 'empresa', texto: 'Empresa' }] }) : ''}
        ${campoTexto({ nombre: 'telefono', etiqueta: 'Teléfono (opcional)', valor: c?.telefono || '', tipo: 'tel', placeholder: '300 123 4567' })}
        <details class="detalles" ${c && (c.cedula || c.direccion || c.calificacion || c.fiador || c.notas) ? crudo('open') : ''}><summary>Más datos (opcional)</summary>
          <div class="pila">
        ${usaPrestamos ? campoTexto({ nombre: 'cedula', etiqueta: 'Cédula o documento', valor: c?.cedula || '' }) : ''}
        ${campoTexto({ nombre: 'direccion', etiqueta: 'Dirección o barrio', valor: c?.direccion || '' })}
        ${usaPrestamos ? segmentado({ nombre: 'calificacion', etiqueta: 'Calificación', valor: c?.calificacion || '', opciones: [{ valor: '', texto: 'Sin calificar' }, { valor: 'bueno', texto: 'Bueno' }, { valor: 'regular', texto: 'Regular' }, { valor: 'malo', texto: 'Malo' }] }) : ''}
        ${usaPrestamos ? html`<details class="detalles" ${(c?.fiador) ? crudo('open') : ''}>
          <summary>Fiador o codeudor</summary>
          <div class="pila">
            ${campoTexto({ nombre: 'fiadorNombre', etiqueta: 'Nombre del fiador', valor: fi.nombre || '' })}
            ${campoTexto({ nombre: 'fiadorTelefono', etiqueta: 'Teléfono del fiador', valor: fi.telefono || '', tipo: 'tel' })}
            ${campoTexto({ nombre: 'fiadorCedula', etiqueta: 'Cédula del fiador', valor: fi.cedula || '' })}
          </div>
        </details>` : ''}
        ${campoArea({ nombre: 'notas', etiqueta: 'Notas', valor: c?.notas || '' })}
        ${c ? '' : html`<p class="texto-3">Las fotos de ${usaPrestamos ? 'cédula, pagaré o letra' : 'la cédula'} se agregan desde la ficha del cliente.</p>`}
          </div>
        </details>
        ${boton('Guardar', { tipo: 'submit', bloque: true })}
      </form>`,
  }, (el, cerrar) => {
    const form = $('form', el);
    alEnviar(form, async (v) => {
      const nombre = String(v.nombre || '').trim();
      if (!nombre) { mostrarErrores(form, { nombre: 'Escribe el nombre del cliente' }); return; }
      // Con Préstamos apagado esos campos no se ven: se conserva lo que ya estaba guardado.
      const fiador = (v.fiadorNombre === undefined && v.fiadorTelefono === undefined && v.fiadorCedula === undefined) ? (c?.fiador ?? null)
        : (v.fiadorNombre || v.fiadorTelefono || v.fiadorCedula)
        ? { nombre: v.fiadorNombre || '', telefono: String(v.fiadorTelefono || '').replace(/\D/g, ''), cedula: v.fiadorCedula || '' }
        : null;
      const campos = {
        nombre,
        trato: v.trato ?? c?.trato ?? '',
        telefono: String(v.telefono || '').replace(/\D/g, ''),
        cedula: v.cedula ?? c?.cedula ?? '',
        direccion: v.direccion || '',
        fiador,
        notas: v.notas || '',
        calificacion: v.calificacion !== undefined ? (v.calificacion || null) : (c?.calificacion ?? null),
      };
      const r = c ? await store.actualizar('clientes', c.id, campos) : await store.crear('clientes', campos);
      toast(c ? 'Cliente actualizado' : 'Cliente creado', { tipo: 'ok' });
      cerrar(r.id);
    });
  });
}
