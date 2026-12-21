// Pantallas de clientes: lista, ficha (fotos, WhatsApp), formulario.
import * as store from '../data/store.js';
import {
  html, delegar, montar, $, toast, abrirHoja, confirmar, leerFormulario, mostrarErrores,
  boton, cifra, fila, listaVacia, campoTexto, campoArea, segmentado, selector, etiqueta, avatar, crudo,
} from '../ui/ui.js';
import { registrarPantalla, ir } from '../ui/router.js';
import { formatoPesos } from '../core/dinero.js';
import { hoy, formatoCorto } from '../core/fechas.js';
import { estadoPrestamo, pagoSugerido } from '../core/prestamos.js';
import { loQueDebe, enlaceWhatsApp, textoRecordatorio, fechaDeCobro, cobrosDelCliente } from '../core/clientes.js';

export { enlaceWhatsApp, textoRecordatorio, fechaDeCobro };
import { modulosEfectivos } from '../data/esquema.js';
import { normalizarNombre } from '../core/nota.js';
import { pintar, hojaForm, alEnviar, iniciales, pausa } from './cuentas.js';
import { abrirFormPrestamo } from './prestamo-form.js';
import { etiquetaEstado } from './prestamos.js';
import { abrirCobroServicio } from './servicios.js';

export const CALIFICACIONES = {
  bueno: { texto: 'Bueno', emoji: '🟢', tono: 'ok' },
  regular: { texto: 'Regular', emoji: '🟡', tono: 'alerta' },
  malo: { texto: 'Malo', emoji: '🔴', tono: 'peligro' },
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

registrarPantalla('clientes', { titulo: 'Clientes', pestaña: 'clientes', render: renderClientes });
registrarPantalla('cliente', { titulo: 'Cliente', pestaña: 'clientes', atras: 'clientes', render: renderCliente });

// ---------- Lista ----------

let busqueda = '';

function filasClientes(d, hoyF) {
  const q = normalizarNombre(busqueda);
  const lista = d.clientes
    .filter((c) => !q || normalizarNombre(c.nombre).includes(q))
    .sort((a, b) => normalizarNombre(a.nombre).localeCompare(normalizarNombre(b.nombre)));
  if (!lista.length) {
    return d.clientes.length
      ? listaVacia({ icono: '🔍', titulo: 'Sin resultados', texto: 'Prueba con otro nombre.' })
      : listaVacia({ icono: '🙋', titulo: 'Aún no tienes clientes', texto: 'Se crean solos al registrar un préstamo, una venta a crédito o un servicio. También puedes crearlos aquí.' });
  }
  return html`<div class="lista">${lista.map((c) => {
    const { total } = loQueDebe(d, c.id, hoyF);
    const cal = CALIFICACIONES[c.calificacion];
    return fila({
      titulo: c.nombre,
      subtitulo: [cal ? cal.emoji + ' ' + cal.texto : '', total > 0 ? `Debe ${formatoPesos(total)}` : 'Al día'].filter(Boolean).join(' · '),
      derecha: total > 0 ? cifra(total, { tam: 's' }) : '',
      ruta: `cliente?id=${c.id}`,
      avatar: iniciales(c.nombre),
    });
  })}</div>`;
}

function renderClientes(cont) {
  const d = store.datos();
  const hoyF = hoy();
  const raiz = pintar(cont, html`
    <div class="pila pila--grande">
      ${campoTexto({ nombre: 'buscar', etiqueta: 'Buscar', tipo: 'search', valor: busqueda, placeholder: 'Buscar por nombre' })}
      <div data-lista>${filasClientes(d, hoyF)}</div>
      ${boton('Nuevo cliente', { bloque: true, icono: 'mas', attrs: { 'data-accion': 'nuevo' } })}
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
    pintar(cont, listaVacia({ icono: '🔍', titulo: 'No encontramos este cliente', accion: { texto: 'Ver clientes', ruta: 'clientes' } }));
    return;
  }
  const d = store.datos();
  const hoyF = hoy();
  const debe = loQueDebe(d, id, hoyF);
  const usaPrestamos = modulosEfectivos(d.ajustes, d).has('prestamos');
  const items = d.prestamos.filter((p) => p.clienteId === id && !p.deleted)
    .map((p) => ({ p, est: estadoPrestamo(p, d.pagos, hoyF) }));
  const deuda = new Set([...debe.prestamos, ...debe.ventas].map((x) => x.id));
  const conSaldo = items.filter((x) => deuda.has(x.p.id));
  const cerrados = items.filter((x) => !deuda.has(x.p.id) && x.p.origen !== 'venta');
  const filaDeuda = ({ p, est }, titulo) => fila({
    titulo, subtitulo: est.cerrado ? '' : `Saldo ${formatoPesos(est.saldo)}`, derecha: etiquetaEstado(est, p),
    ruta: `prestamo?id=${p.id}`, avatar: p.origen === 'venta' ? '🛒' : '💸',
  });
  const fotos = d.fotos.filter((f) => f.clienteId === id);
  const cal = CALIFICACIONES[c.calificacion];

  // Mensaje de WhatsApp con el préstamo que más urge cobrar.
  const urgente = [...conSaldo].sort((a, b) => b.est.aCobrarHoy - a.est.aCobrarHoy)[0];
  const cuota = urgente ? (urgente.est.aCobrarHoy > 0 ? urgente.est.aCobrarHoy : pagoSugerido(urgente.p, urgente.est)) : 0;
  const wa = urgente ? enlaceWhatsApp(c.telefono, textoRecordatorio({ nombre: c.nombre, cuota, saldo: urgente.est.saldo, fecha: fechaDeCobro(urgente.est, hoyF), hoy: hoyF })) : null;

  const dato = (rotulo, valor) => (valor ? html`<div><div class="texto-3">${rotulo}</div><div>${valor}</div></div>` : '');

  const raiz = pintar(cont, html`
    <div class="pila pila--grande">
      <div class="tarjeta pila">
        <div class="hilera">
          ${avatar(c.nombre)}
          <div>
            <h2>${c.nombre}</h2>
            ${cal ? etiqueta(`${cal.emoji} ${cal.texto}`, cal.tono) : ''}
          </div>
        </div>
        <div>
          <div class="texto-2">Total que debe</div>
          ${cifra(debe.total, { tam: 'l' })}
        </div>
        <div class="hilera hilera--envolver">
          ${wa ? html`<a class="btn btn--primario btn--chico" href="${wa}" target="_blank" rel="noopener">Enviar WhatsApp</a>` : ''}
          ${c.telefono ? html`<a class="btn btn--secundario btn--chico" href="tel:${c.telefono}">Llamar</a>` : ''}
          ${boton('Editar', { variante: 'secundario', chico: true, icono: 'editar', attrs: { 'data-accion': 'editar' } })}
        </div>
      </div>

      ${(c.telefono || c.cedula || c.direccion || c.notas || c.fiador) ? html`
        <div class="tarjeta pila">
          ${dato('Teléfono', c.telefono)}
          ${dato('Cédula', c.cedula)}
          ${dato('Dirección o barrio', c.direccion)}
          ${c.fiador ? dato('Fiador o codeudor', [c.fiador.nombre, c.fiador.telefono, c.fiador.cedula].filter(Boolean).join(' · ')) : ''}
          ${dato('Notas', c.notas)}
        </div>` : ''}

      ${debe.total === 0 ? html`<p class="texto-2">Este cliente no debe nada por ahora.</p>` : ''}

      ${debe.prestamos.length ? html`<div class="pila pila--chica">
        <div class="seccion-titulo">Préstamos · ${formatoPesos(debe.totalPrestamos)}</div>
        <div class="lista">${conSaldo.filter((x) => debe.prestamos.some((y) => y.id === x.p.id)).map((x) => filaDeuda(x, formatoPesos(x.p.totalDevolver) + ' · ' + x.p.frecuencia))}</div>
      </div>` : ''}

      ${debe.ventas.length ? html`<div class="pila pila--chica">
        <div class="seccion-titulo">Ventas a crédito · ${formatoPesos(debe.totalVentas)}</div>
        <div class="lista">${conSaldo.filter((x) => debe.ventas.some((y) => y.id === x.p.id)).map((x) => filaDeuda(x, debe.ventas.find((y) => y.id === x.p.id).texto))}</div>
      </div>` : ''}

      ${debe.servicios.length ? html`<div class="pila pila--chica">
        <div class="seccion-titulo">Servicios por cobrar · ${formatoPesos(debe.totalServicios)}</div>
        <div class="lista">${debe.servicios.map((s) => html`<div class="hilera hilera--entre cb-servicio">
          <div><div class="negrita">${s.descripcion}</div><div class="texto-3">${formatoPesos(s.valor)} · ${s.fechaVence ? 'vence el ' + formatoCorto(s.fechaVence) : 'sin fecha de cobro'}</div></div>
          ${boton('Cobrar', { chico: true, attrs: { 'data-accion': 'cobrar-servicio', 'data-id': s.id } })}
        </div>`)}</div>
      </div>` : ''}

      ${usaPrestamos ? html`<div class="pila pila--chica">
        <div class="hilera hilera--entre">
          ${cerrados.length ? html`<div class="seccion-titulo">Préstamos pagados o cerrados</div>` : ''}
          ${boton('Nuevo préstamo', { variante: 'texto', chico: true, icono: 'mas', attrs: { 'data-accion': 'prestamo' } })}
        </div>
        ${cerrados.length ? html`<div class="lista">${cerrados.map((x) => filaDeuda(x, formatoPesos(x.p.totalDevolver) + ' · ' + x.p.frecuencia))}</div>` : ''}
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
    prestamo: () => abrirFormPrestamo({ clienteId: id }),
    'cobrar-servicio': async (el) => { await abrirCobroServicio(el.dataset.id); renderCliente(cont, { id }); },
    foto: (el) => el.closest('.pantalla')?.querySelector('[data-subir]')?.click(),
    'ver-foto': (el) => verFoto(el.dataset.id),
    borrar: async () => {
      const ahora = store.datos();
      if (ahora.prestamos.some((p) => p.clienteId === id && !p.deleted)) {
        toast('Este cliente tiene préstamos o ventas a crédito. Bórralos primero.', { tipo: 'error' });
        return;
      }
      const borrarCliente = async () => {
        for (const f of fotos) await store.borrar('fotos', f.id);
        await store.borrar('clientes', id);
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
      if (u) img.src = u; else img.replaceWith(Object.assign(document.createElement('span'), { textContent: '🖼️', className: 'p-foto-vacia' }));
    }).catch(() => {});
  }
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

// ---------- Formulario ----------

export function abrirFormCliente({ id = null } = {}) {
  const c = id ? store.obtener('clientes', id) : null;
  const fi = c?.fiador || {};
  return hojaForm({
    titulo: c ? 'Editar cliente' : 'Nuevo cliente',
    ancho: 'ancho',
    contenido: html`
      <form class="pila" novalidate>
        ${campoTexto({ nombre: 'nombre', etiqueta: 'Nombre', valor: c?.nombre || '', requerido: true, placeholder: 'Nombre completo' })}
        ${campoTexto({ nombre: 'telefono', etiqueta: 'Teléfono (opcional)', valor: c?.telefono || '', tipo: 'tel', placeholder: '300 123 4567' })}
        ${campoTexto({ nombre: 'cedula', etiqueta: 'Cédula (opcional)', valor: c?.cedula || '' })}
        ${campoTexto({ nombre: 'direccion', etiqueta: 'Dirección o barrio (opcional)', valor: c?.direccion || '' })}
        ${segmentado({ nombre: 'calificacion', etiqueta: 'Calificación', valor: c?.calificacion || '', opciones: [{ valor: '', texto: 'Sin calificar' }, { valor: 'bueno', texto: '🟢 Bueno' }, { valor: 'regular', texto: '🟡 Regular' }, { valor: 'malo', texto: '🔴 Malo' }] })}
        <details class="detalles" ${(c?.fiador) ? crudo('open') : ''}>
          <summary>Fiador o codeudor</summary>
          <div class="pila">
            ${campoTexto({ nombre: 'fiadorNombre', etiqueta: 'Nombre del fiador', valor: fi.nombre || '' })}
            ${campoTexto({ nombre: 'fiadorTelefono', etiqueta: 'Teléfono del fiador', valor: fi.telefono || '', tipo: 'tel' })}
            ${campoTexto({ nombre: 'fiadorCedula', etiqueta: 'Cédula del fiador', valor: fi.cedula || '' })}
          </div>
        </details>
        ${campoArea({ nombre: 'notas', etiqueta: 'Notas (opcional)', valor: c?.notas || '' })}
        ${c ? '' : html`<p class="texto-3">Las fotos de ${modulosEfectivos(store.datos().ajustes, store.datos()).has('prestamos') ? 'cédula, pagaré o letra' : 'la cédula'} se agregan desde la ficha del cliente.</p>`}
        ${boton('Guardar', { tipo: 'submit', bloque: true })}
      </form>`,
  }, (el, cerrar) => {
    const form = $('form', el);
    alEnviar(form, async (v) => {
      const nombre = String(v.nombre || '').trim();
      if (!nombre) { mostrarErrores(form, { nombre: 'Escribe el nombre del cliente' }); return; }
      const fiador = (v.fiadorNombre || v.fiadorTelefono || v.fiadorCedula)
        ? { nombre: v.fiadorNombre || '', telefono: String(v.fiadorTelefono || '').replace(/\D/g, ''), cedula: v.fiadorCedula || '' }
        : null;
      const campos = {
        nombre,
        telefono: String(v.telefono || '').replace(/\D/g, ''),
        cedula: v.cedula || '',
        direccion: v.direccion || '',
        fiador,
        notas: v.notas || '',
        calificacion: v.calificacion || null,
      };
      const r = c ? await store.actualizar('clientes', c.id, campos) : await store.crear('clientes', campos);
      toast(c ? 'Cliente actualizado' : 'Cliente creado', { tipo: 'ok' });
      cerrar(r.id);
    });
  });
}
