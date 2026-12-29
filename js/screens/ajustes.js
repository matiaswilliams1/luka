// Luka$ — ajustes (pieza 4): modo, avisos, mora y cobros por defecto, categorías, negocios y copias.
import { recargoEscogido } from '../core/prestamos.js';
import { registrarPantalla, ir } from '../ui/router.js';
import {
  html, montar, delegar, boton, icono, iconoCategoria, fila, selector, campoTexto, abrirHoja, confirmar, toast,
  leerFormulario, mostrarErrores, toqueRepetido, $,
} from '../ui/ui.js';
import * as store from '../data/store.js';
import * as auth from '../data/auth.js';
import { hoy, sumarDias, formatoHora, formatoCorto } from '../core/fechas.js';
import { horasDeAviso, cambiarAviso, horaLibre } from '../core/ics.js';
import { descargarRecordatorios, descargarArchivo, pasarAvisos } from '../ui/recordatorios.js';
import { modulosEfectivos } from '../data/esquema.js';
import { activos as modulosActivos, enlaces, nombreDeudas, pestanas, tieneTarjeta, usaClientes } from '../modulos/registro.js';
import { palabraClientes } from '../core/perfil.js';
import { cajita } from './registrar.js';
import { entrarConGoogle } from './entrada.js';
import { sonidosPrendidos, ponerSonidos } from '../ui/sonidos.js';
import { cambiarPin, sacarPin, pintarSeguridad } from './candado.js';

const VERSION_APP = '45'; // la misma de sw.js: r12-etiquetas.test.js lo revisa
const NEGOCIOS_FIJOS = new Set(['neg-personal']); // viene con Luka: se puede renombrar, no borrar

// «última copia en Drive: hoy 8:14 a. m.» (hora de Bogotá).
function ultimaCopia() {
  let iso = null;
  try { iso = localStorage.getItem('luka.ultimaSync'); } catch { /* sin almacenamiento */ }
  const t = iso ? new Date(iso) : null;
  if (!t || Number.isNaN(t.getTime())) return 'aún no hay copia en Drive';
  const tz = { timeZone: 'America/Bogota' };
  const dia = (x) => x.toLocaleDateString('en-CA', tz);
  const hora = t.toLocaleTimeString('es-CO', { ...tz, hour: 'numeric', minute: '2-digit', hour12: true }).replace(/\u202f|\u00a0/g, ' ').replace(/a\. ?m\./i, 'a. m.').replace(/p\. ?m\./i, 'p. m.');
  const h = hoy();
  if (dia(t) === h) return `última copia en Drive: hoy ${hora}`;
  if (dia(t) === sumarDias(h, -1)) return `última copia en Drive: ayer ${hora}`;
  return `última copia en Drive: ${formatoCorto(dia(t), h)}, ${hora}`;
}

const porFecha = (a, b) => String(a.createdAt).localeCompare(String(b.createdAt));

// Hoja para crear/editar una categoría o un negocio.
function hojaRegistro({ col, tipo, registro, alTerminar }) {
  const esCat = col === 'categorias';
  const edita = !!registro;
  const puedeBorrar = edita && !(col === 'negocios' && NEGOCIOS_FIJOS.has(registro.id));
  const titulo = esCat ? (edita ? 'Editar categoría' : `Nueva categoría de ${tipo === 'gasto' ? 'gastos' : 'ingresos'}`) : (edita ? 'Editar negocio' : 'Nuevo negocio');
  const { el, cerrar } = abrirHoja({
    titulo,
    contenido: html`
      <form class="pila" novalidate>
        ${campoTexto({ nombre: 'nombre', etiqueta: 'Nombre', valor: registro?.nombre || '', requerido: true, attrs: { maxlength: '40', autocomplete: 'off' } })}
        <div class="hoja__pie">
          ${puedeBorrar ? boton('Borrar', { variante: 'peligro', attrs: { 'data-accion': 'borrar' } }) : ''}
          ${boton('Guardar', { tipo: 'submit' })}
        </div>
      </form>`,
  });
  const form = $('form', el);
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const v = leerFormulario(form);
    if (!v.nombre) { mostrarErrores(form, { nombre: 'Escribe un nombre' }); return; }
    try {
      if (esCat) {
        // El emoji guardado no se toca; las nuevas llevan uno de relleno porque el dato lo espera.
        if (edita) await store.actualizar(col, registro.id, { nombre: v.nombre }); else await store.crear(col, { nombre: v.nombre, emoji: '📦', tipo });
      } else if (edita) await store.actualizar(col, registro.id, { nombre: v.nombre });
      else await store.crear(col, { nombre: v.nombre });
      cerrar(); alTerminar();
    } catch (e) {
      console.error('Guardar en ajustes:', e?.message);
      toast('No se pudo guardar. Intenta de nuevo', { tipo: 'error' });
    }
  });
  const btnBorrar = $('[data-accion="borrar"]', el);
  btnBorrar?.addEventListener('click', async () => {
    const ok = await confirmar({
      titulo: esCat ? '¿Borrar categoría?' : '¿Borrar negocio?',
      mensaje: esCat ? 'Lo que ya anotaste no se borra: en Reportes y en el Excel saldrá como «Otros».' : 'Lo que ya anotaste no se borra: en Reportes y en el Excel saldrá como «Otro negocio».',
      aceptar: 'Borrar', peligro: true,
    });
    if (!ok) return;
    try { await store.borrar(col, registro.id); cerrar(); alTerminar(); toast('Borrado'); }
    catch (e) { console.error('Borrar en ajustes:', e?.message); toast('No se pudo borrar', { tipo: 'error' }); }
  });
}

// Hoja para agregar un aviso o, con `de`, cambiarle la hora. Se guarda al final: al escribirla, la hora llega por partes.
function hojaAviso(de, alTerminar) {
  const { el, cerrar } = abrirHoja({
    titulo: de ? 'Cambiar aviso' : 'Nuevo aviso',
    contenido: html`<form class="pila" novalidate>
      ${campoTexto({ nombre: 'hora', etiqueta: '¿A qué hora?', tipo: 'time', valor: de || horaLibre(horasDeAviso(store.ajustes())) })}
      ${boton('Guardar', { tipo: 'submit', bloque: true })}
    </form>`,
  });
  const form = $('form', el);
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const hora = form.elements.hora.value, aj = store.ajustes();
    if (!hora) { mostrarErrores(form, { hora: 'Elige la hora' }); return; }
    if (hora !== de && horasDeAviso(aj).includes(hora)) { mostrarErrores(form, { hora: 'Ya tienes un aviso a esa hora' }); return; }
    try {
      await store.guardarAjustes(cambiarAviso(aj, de, hora));
      cerrar(); alTerminar();
      $(`[data-accion="cambiar-aviso"][data-hora="${hora}"]`)?.focus({ preventScroll: true }); // la lista se pintó de nuevo: con teclado se seguiría desde arriba
      toast(de ? 'Hora guardada aquí. En tu calendario se cambia aparte' : 'Aviso agregado. Para que suene, pásalo a tu calendario', { tipo: 'ok', duracion: 6000 });
    } catch (e) {
      console.error('Guardar aviso:', e?.message);
      toast('No se pudo guardar. Intenta de nuevo', { tipo: 'error' });
    }
  });
}

// La copia trae algo que aquí se borró o cambió: se pregunta, y «volver» se confirma en la misma ventana.
async function preguntarComoCargar({ cambios, fotos }) {
  let modo = null;
  const { cerrada } = abrirHoja({
    titulo: 'Cargar copia',
    contenido: html`<div class="pila" data-paso>
      <p class="texto-2">Esta copia trae cosas que aquí borraste o cambiaste después. ¿Qué hacemos?</p>
      ${boton('Agregar lo que falta', { bloque: true, attrs: { 'data-modo': 'agregar' } })}
      <p class="campo__ayuda">No se borra nada. Lo que borraste o cambiaste se queda como está hoy.</p>
      ${boton('Volver a como estaba en esta copia', { variante: 'secundario', bloque: true, attrs: { 'data-modo': 'volver' } })}
      <p class="campo__ayuda">Lo que hiciste después de la copia se pierde.</p>
    </div>`,
    alAbrir: (el, cerrar) => delegar(el, 'click', '[data-modo]', (ev, b) => {
      if (b.dataset.modo === 'volver') {
        montar($('[data-paso]', el), html`
          <p><strong>${cambios === 1 ? 'Cambia 1 registro' : `Cambian ${cambios} registros`}.</strong> Tus datos quedan como en la copia: lo creado después se borra y lo borrado vuelve.</p>
          ${fotos ? html`<p class="texto-2">Ojo: ${fotos === 1 ? 'se pierde 1 foto' : `se pierden ${fotos} fotos`} de clientes o productos creados después.</p>` : ''}
          <p class="texto-2">Antes se descarga sola una copia de como está hoy.</p>
          ${boton('Sí, volver a la copia', { variante: 'peligro', bloque: true, attrs: { 'data-modo': 'confirmar-volver' } })}
          ${boton('Cancelar', { variante: 'texto', bloque: true, attrs: { 'data-cerrar': true } })}`);
        return;
      }
      modo = b.dataset.modo === 'agregar' ? 'agregar' : 'volver';
      cerrar();
    }),
  });
  await cerrada;
  return modo;
}

// Todas las secciones de la persona, a la vista y sin repetir.
function seccionesDelMenu(d) {
  const hay = new Set(pestanas(d).map((p) => p.id));
  const conEquipo = enlaces(d).some((e) => e.ruta === 'equipo');
  return [
    hay.has('prestamos') && ['prestamos', 'Préstamos', 'prestamos'],
    hay.has('inventario') && ['inventario', 'Inventario', 'negocio'],
    hay.has('servicios') && ['servicios', 'Trabajos', 'servicios'],
    hay.has('comisiones') && ['comisiones', 'Comisiones', 'comision'],
    hay.has('clientes') && ['clientes', palabraClientes(d), 'clientes'],
    ['deudas', nombreDeudas(d), tieneTarjeta(d) ? 'tarjeta' : 'deudas'],
    ['movimientos', 'Movimientos', 'movimientos'],
    ['metas', 'Metas', 'metas'],
    ['reportes', 'Reportes', 'reportes'],
    ['recurrentes', 'Gastos fijos', 'fijos'],
    ['agenda', 'Por pagar', 'calendario'],
    usaClientes(d) && ['quien-debe', 'Me deben', 'cobro'],
    conEquipo && ['equipo', 'Equipo', 'equipo'],
    ['logros', 'Mi racha', 'racha'],
    ['resumen', 'Mi semana', 'resumen'],
    ['modulos', 'Ver todo', 'menu'],
  ].filter(Boolean);
}

// Se pide al arrancar: si se pedía al abrir el Menú, quedaba un momento en blanco.
const calendarioAjustes = import('./calendario-ajustes.js').catch(() => null);

registrarPantalla('ajustes', {
  titulo: 'Menú',
  pestaña: 'ajustes',
  vivo: false, // tiene campos de texto: se repinta a mano
  async render(cont) {
    // La sección de Google Calendar es de otra pieza: si no carga, Ajustes sigue igual.
    const modCal = await calendarioAjustes;
    let cal = null;
    let quitarCal = null;
    const abiertos = new Set(); // qué pliegues siguen abiertos al repintar
    function vista() {
      const d = store.datos();
      const aj = store.ajustes();
      const modo = localStorage.getItem('luka.modo');
      const sesion = auth.sesionGuardada();
      const mora = aj.moraDefecto || { porcentaje: 5, base: 'saldo', periodicidad: 'mensual' };
      const avisos = horasDeAviso(aj);
      const conPrestamos = modulosActivos(d).has('prestamos');
      try { cal = modCal?.seccionCalendario() || null; } catch (e) { console.error('Calendario en ajustes:', e?.message); cal = null; }
      const lista = (col, tipo) => d[col].filter((r) => !tipo || r.tipo === tipo).sort(porFecha);
      const filaCat = (c) => fila({ avatar: iconoCategoria(c), titulo: c.nombre, derecha: html`<span class="texto-3">Editar</span>`, attrs: { 'data-accion': 'editar', 'data-col': 'categorias', 'data-id': c.id, 'data-tipo': c.tipo } });
      const filaNeg = (n) => fila({ avatar: icono(n.id === 'neg-personal' ? 'casa' : 'tienda'), titulo: n.nombre, derecha: html`<span class="texto-3">Editar</span>`, attrs: { 'data-accion': 'editar', 'data-col': 'negocios', 'data-id': n.id } });

      return html`
        <div class="pila aj">
          <h2 class="seccion-titulo">Tus secciones</h2>
          <nav class="at" aria-label="Tus secciones">${seccionesDelMenu(d).map(([ruta, texto, ic]) => html`<a class="at-b" href="#/${ruta}">${cajita(ic, texto)}</a>`)}
            <button type="button" class="at-b" data-accion="cuadrar">${cajita('cuadrar', 'Revisar saldos')}</button></nav>
          <h2 class="seccion-titulo">Ajustes</h2>
          <details class="detalles aj-pliegue" data-p="Mi cuenta" ${abiertos.has('Mi cuenta') ? 'open' : ''}><summary>Mi cuenta</summary><div class="pila pila--chica">
            <div class="tarjeta pila">
              ${modo === 'google'
                ? html`<div><div class="negrita">Cuenta de Google</div><div class="texto-2">${sesion?.email || ''}</div><div class="campo__ayuda">Tus datos se guardan en tu Google Drive.</div><div class="texto-2 rc-ultima">Funciona sin internet · ${ultimaCopia()}</div></div>
                       ${boton('Cerrar sesión', { variante: 'secundario', attrs: { 'data-accion': 'cerrar-sesion' } })}`
                : html`<div><div class="negrita">Sin cuenta</div><div class="texto-2">Tus datos están solo en este celular o computador: si se daña o borras la app, se pierden.</div><div class="campo__ayuda">${auth.disponible() ? 'Con Google se guardan en tu propio Drive y los ves en todos tus aparatos. Lo que ya anotaste se va contigo.' : 'Descarga una copia de seguridad de vez en cuando.'}</div></div>
                       ${auth.disponible() ? boton('Entrar con Google', { attrs: { 'data-accion': 'entrar-google' } }) : ''}
                       ${boton('Salir', { variante: 'secundario', attrs: { 'data-accion': 'salir-prueba' } })}`}
            </div>
          </div></details>

          <details class="detalles aj-pliegue" data-p="Seguridad" ${abiertos.has('Seguridad') ? 'open' : ''}><summary>Seguridad</summary><div class="pila pila--chica">
            <div class="tarjeta pila" data-seguridad></div>
          </div></details>

          <section class="pila pila--chica" aria-label="Letra y sonidos">
            <div class="tarjeta">
              <label class="rc-letra"><span><span class="negrita">Letra grande</span><span class="campo__ayuda" style="display:block">Agranda los textos de toda la app.</span></span><input type="checkbox" role="switch" data-ajuste="letraGrande" aria-label="Letra grande"${document.documentElement.classList.contains('letra-grande') ? ' checked' : ''}></label>
            </div>
            <div class="tarjeta">
              <label class="rc-letra"><span><span class="negrita">Sonidos</span><span class="campo__ayuda" style="display:block">Solo al anotar algo nuevo, al cobrar, al cumplir una meta o si algo falla.</span></span><input type="checkbox" role="switch" data-ajuste="sonidos" aria-label="Sonidos"${sonidosPrendidos() ? ' checked' : ''}></label>
            </div>
          </section>

          <details class="detalles aj-pliegue" data-p="Avisos" ${abiertos.has('Avisos') ? 'open' : ''}><summary>Avisos</summary>
            <div class="tarjeta pila">
              <p class="texto-2">${avisos.length ? 'Si a esa hora no has anotado nada, Luka$ te lo recuerda al abrirla.' : 'No tienes avisos. Agrega uno y Luka$ te recuerda anotar.'}</p>
              ${avisos.map((h) => html`<div class="rc-aviso">
                <button type="button" class="campo__control" data-accion="cambiar-aviso" data-hora="${h}" aria-label="${formatoHora(h)}, cambiar">${formatoHora(h)}${icono('editar', { tam: 20 })}</button>
                ${boton('Quitar', { variante: 'texto', attrs: { 'data-accion': 'quitar-aviso', 'data-hora': h, 'aria-label': `Quitar ${formatoHora(h)}` } })}
              </div>`)}
              ${boton('Agregar aviso', { variante: 'secundario', attrs: { 'data-accion': 'agregar-aviso' } })}
              ${avisos.length ? html`${boton('Pasarlos a mi calendario', { variante: 'secundario', icono: 'calendario', attrs: { 'data-accion': 'ics' } })}
              <p class="campo__ayuda">Así te suenan aunque no abras Luka$.</p>` : ''}
            </div>
            <div class="tarjeta pila">
              <span class="campo__etiqueta">Pagos y cobros</span>
              ${boton('Pasar pagos y cobros a mi calendario', { variante: 'secundario', icono: 'calendario', attrs: { 'data-accion': 'ics-pagos' } })}
              <p class="campo__ayuda">Con aviso el día antes de cada pago, cuota, cobro y tarjeta de los próximos 90 días.</p>
            </div>
          </details>

          ${cal ? html`<details class="detalles aj-pliegue" data-p="Google Calendar" ${abiertos.has('Google Calendar') ? 'open' : ''}><summary>Google Calendar</summary>${cal.html}</details>` : ''}

          ${conPrestamos ? html`<details class="detalles aj-pliegue" data-p="Mora de los préstamos" ${abiertos.has('Mora de los préstamos') ? 'open' : ''}><summary>Mora de los préstamos</summary><div class="pila pila--chica">
            <div class="tarjeta pila">
              ${campoTexto({ nombre: 'mora-porcentaje', etiqueta: 'Porcentaje de mora', tipo: 'number', valor: recargoEscogido(aj) ? mora.porcentaje : 0, ayuda: 'Escribe 0 si no quieres cobrar mora. Cada préstamo puede cambiarla.', attrs: { min: '0', max: '100', step: '0.5', inputmode: 'decimal', 'data-ajuste': 'mora' } })}
              ${selector({ nombre: 'mora-base', etiqueta: 'Se calcula sobre', valor: mora.base, opciones: [{ valor: 'saldo', texto: 'El saldo pendiente' }, { valor: 'total', texto: 'El total del préstamo' }] })}
              ${selector({ nombre: 'mora-periodicidad', etiqueta: 'Se cobra', valor: mora.periodicidad, opciones: [{ valor: 'unica', texto: 'Una sola vez' }, { valor: 'semanal', texto: 'Cada semana' }, { valor: 'mensual', texto: 'Cada mes' }] })}
            </div>
          </div></details>`  : ''}

          ${conPrestamos ? html`<details class="detalles aj-pliegue" data-p="Cobros de los préstamos" ${abiertos.has('Cobros de los préstamos') ? 'open' : ''}><summary>Cobros de los préstamos</summary><div class="pila pila--chica">
            <div class="tarjeta pila">
              ${selector({ nombre: 'saltarDefecto', etiqueta: 'Préstamos diarios: días de cobro', valor: aj.saltarDefecto, opciones: [{ valor: 'ninguno', texto: 'Todos los días' }, { valor: 'domingos', texto: 'Saltar domingos' }, { valor: 'festivos', texto: 'Saltar festivos de Colombia' }, { valor: 'ambos', texto: 'Saltar domingos y festivos' }] })}
              ${selector({ nombre: 'parcialDefecto', etiqueta: 'Si pagan solo una parte de la cuota', valor: aj.parcialDefecto, opciones: [{ valor: 'pendiente', texto: 'Lo que falta queda pendiente' }, { valor: 'proxima', texto: 'Se suma a la próxima cuota' }] })}
              ${selector({ nombre: 'excesoDefecto', etiqueta: 'Si pagan de más', valor: aj.excesoDefecto, opciones: [{ valor: 'adelanta', texto: 'Cubre las cuotas siguientes' }, { valor: 'saldo', texto: 'Solo baja el saldo' }] })}
            </div>
          </div></details>`  : ''}

          <details class="detalles aj-pliegue" data-p="Categorías de gastos" ${abiertos.has('Categorías de gastos') ? 'open' : ''}><summary>Categorías de gastos</summary><div class="pila pila--chica">
            <div class="lista">${lista('categorias', 'gasto').map(filaCat)}</div>
            ${boton('Agregar categoría de gasto', { variante: 'secundario', attrs: { 'data-accion': 'nueva', 'data-col': 'categorias', 'data-tipo': 'gasto' } })}
          </div></details>

          <details class="detalles aj-pliegue" data-p="Categorías de ingresos" ${abiertos.has('Categorías de ingresos') ? 'open' : ''}><summary>Categorías de ingresos</summary><div class="pila pila--chica">
            <div class="lista">${lista('categorias', 'ingreso').map(filaCat)}</div>
            ${boton('Agregar categoría de ingreso', { variante: 'secundario', attrs: { 'data-accion': 'nueva', 'data-col': 'categorias', 'data-tipo': 'ingreso' } })}
          </div></details>

          <details class="detalles aj-pliegue" data-p="Negocios" ${abiertos.has('Negocios') ? 'open' : ''}><summary>Negocios</summary><div class="pila pila--chica">
            <div class="lista">${lista('negocios').map(filaNeg)}</div>
            ${boton('Agregar negocio', { variante: 'secundario', attrs: { 'data-accion': 'nueva', 'data-col': 'negocios' } })}
          </div></details>

          <details class="detalles aj-pliegue" data-p="Copia de seguridad y mis datos" ${abiertos.has('Copia de seguridad y mis datos') ? 'open' : ''}><summary>Copia de seguridad y mis datos</summary><div class="pila pila--chica">
            <div class="tarjeta pila">
              ${modulosEfectivos(store.ajustes(), store.datos()).has('prestamos') ? boton('Pegar mi lista de préstamos', { variante: 'secundario', attrs: { 'data-accion': 'importar' } }) : ''}
              ${boton('Descargar copia de seguridad', { variante: 'secundario', attrs: { 'data-accion': 'exportar' } })}
              ${boton('Cargar copia', { variante: 'secundario', attrs: { 'data-accion': 'cargar' } })}
              <input type="file" accept=".json,application/json" class="oculto" data-ajuste="archivo" aria-label="Archivo de copia de seguridad">
              <p class="campo__ayuda">Al cargar una copia, sus datos se unen con los que ya tienes. Si trae algo que aquí borraste o cambiaste, te preguntamos qué hacer. No incluye las fotos.</p>
              ${boton('Borrar datos de este celular o computador', { variante: 'peligro', attrs: { 'data-accion': 'borrar-datos' } })}
            </div>
          </div></details>

          <div class="lista">${fila({ avatar: icono('libro'), titulo: 'Repetir la guía de inicio', ruta: 'guia' })}</div>

          <p class="texto-3 pequeno centro">Luka$ · versión ${VERSION_APP}</p>
        </div>`;
    }

    const pintar = () => {
      const y = window.scrollY;
      quitarCal?.(); quitarCal = null;
      cont.querySelectorAll('details[data-p]').forEach((x) => abiertos[x.open ? 'add' : 'delete'](x.dataset.p));
      montar(cont, vista());
      pintarSeguridad($('[data-seguridad]', cont));
      try { quitarCal = cal?.alMontar(cont, pintar) || null; } catch (e) { console.error('Calendario en ajustes:', e?.message); }
      window.scrollTo(0, y);
    };
    pintar();

    const quitarClics = delegar(cont, 'click', '[data-accion]', async (ev, el) => {
      const a = el.dataset.accion;
      try {
        if (a === 'importar') ir('importar');
        else if (a === 'pin') { await cambiarPin(); pintar(); }
        else if (a === 'sin-pin') { await sacarPin(); pintar(); }
        else if (a === 'cuadrar') (await import('./cierre.js')).abrirCierre();
        else if (a === 'ics-pagos') await descargarRecordatorios();
        else if (a === 'ics') pasarAvisos();
        else if (a === 'agregar-aviso' || a === 'cambiar-aviso') hojaAviso(el.dataset.hora, pintar);
        else if (a === 'quitar-aviso') {
          if (toqueRepetido(ev)) return; // la lista sube: un doble toque quitaría también el siguiente
          const { horaRecordatorio, horasExtra = [] } = store.ajustes();
          await store.guardarAjustes(cambiarAviso({ horaRecordatorio, horasExtra }, el.dataset.hora, null));
          pintar();
          $('[data-accion="agregar-aviso"]', cont).focus({ preventScroll: true }); // el botón tocado ya no está
          toast('Aviso quitado aquí. En tu calendario se borra aparte', { tipo: 'ok', accion: { texto: 'Deshacer', alTocar: async () => {
            await store.guardarAjustes({ horaRecordatorio, horasExtra });
            if (cont.isConnected) pintar();
          } } });
        } else if (a === 'exportar') {
          descargarArchivo(`luka-copia-${hoy()}.json`, JSON.stringify(store.exportarCopia(), null, 2), 'application/json');
          toast('Copia descargada', { tipo: 'ok' });
        } else if (a === 'cargar') $('input[data-ajuste="archivo"]', cont).click();
        else if (a === 'nueva') hojaRegistro({ col: el.dataset.col, tipo: el.dataset.tipo, alTerminar: pintar });
        else if (a === 'editar') {
          const registro = store.obtener(el.dataset.col, el.dataset.id);
          if (registro) hojaRegistro({ col: el.dataset.col, tipo: el.dataset.tipo, registro, alTerminar: pintar });
        } else if (a === 'cerrar-sesion') {
          const n = store.pendientes();
          const ok = await confirmar({
            titulo: '¿Cerrar sesión?',
            mensaje: n > 0 ? `Tienes ${n} ${n === 1 ? 'cambio que aún no se sube' : 'cambios que aún no se suben'} a Drive. Se quedan en este celular o computador y se subirán cuando vuelvas a entrar.` : 'Tus datos siguen guardados en tu Google Drive y también en este celular o computador.',
            aceptar: 'Cerrar sesión',
          });
          if (!ok) return;
          await auth.cerrarSesion();
          history.replaceState(null, '', `${location.pathname}${location.search}#/entrada`);
          location.reload();
        } else if (a === 'entrar-google') {
          if (await confirmar({ titulo: '¿Entrar con Google?', mensaje: 'Lo que está anotado aquí pasa a la cuenta con la que entres y se guarda en su Google Drive.', aceptar: 'Entrar con Google' })) await entrarConGoogle(el, { pasar: true });
        } else if (a === 'salir-prueba') {
          const ok = await confirmar({ titulo: '¿Salir?', mensaje: 'Lo que anotaste se queda en este celular o computador: para verlo otra vez, toca «Usar sin cuenta».', aceptar: 'Salir' });
          if (!ok) return;
          localStorage.removeItem('luka.modo');
          history.replaceState(null, '', `${location.pathname}${location.search}#/entrada`);
          location.reload();
        } else if (a === 'borrar-datos') {
          const n = store.pendientes();
          const modo = localStorage.getItem('luka.modo');
          const aviso = modo === 'google'
            ? (n > 0 ? `Atención: ${n} ${n === 1 ? 'cambio aún no se ha subido' : 'cambios aún no se han subido'} a Drive y se perdería. ` : '') + 'Lo que ya está en tu Drive no se toca. También se cierra tu sesión: para verlo aquí otra vez, entra con Google.'
            : 'Estos son tus únicos datos: se perderán para siempre. Descarga una copia antes (no incluye las fotos).';
          const ok = await confirmar({ titulo: '¿Borrar los datos de este celular o computador?', mensaje: aviso, aceptar: 'Borrar datos', peligro: true });
          if (!ok) return;
          if (modo === 'google') await auth.cerrarSesion(); // con la sesión abierta, todo volvería a bajar de Drive enseguida
          await store.borrarDatosDeEsteAparato();
          location.reload();
        }
      } catch (e) {
        console.error('Ajustes:', e?.message);
        toast('Algo salió mal. Intenta de nuevo', { tipo: 'error' });
      }
    });

    const quitarCambios = delegar(cont, 'change', '[data-ajuste], select[name]', async (ev, el) => {
      try {
        const n = el.name;
        if (el.dataset.ajuste === 'archivo') {
          const archivo = el.files?.[0];
          el.value = '';
          if (!archivo) return;
          let doc;
          try { doc = JSON.parse(await archivo.text()); } catch { toast('Ese archivo no es una copia de Luka$', { tipo: 'error' }); return; }
          const cmp = store.compararCopia(doc);
          const modo = cmp.traeViejo ? await preguntarComoCargar(cmp) : 'agregar';
          if (modo === 'volver') {
            descargarArchivo(`luka-antes-de-volver-${hoy()}.json`, JSON.stringify(store.exportarCopia(), null, 2), 'application/json');
            await store.volverACopia(doc);
            toast('Listo: todo quedó como en la copia', { tipo: 'ok', duracion: 6000 });
          } else if (modo === 'agregar') {
            const r = await store.importarCopia(doc);
            toast(r.nuevos ? `Copia cargada: ${r.nuevos === 1 ? '1 registro nuevo' : `${r.nuevos} registros nuevos`}` : 'Copia cargada: no había nada nuevo', { tipo: 'ok' });
          }
          pintar();
        } else if (el.dataset.ajuste === 'sonidos') {
          ponerSonidos(el.checked);
        } else if (el.dataset.ajuste === 'letraGrande') {
          await store.guardarAjustes({ letraGrande: el.checked });
          document.documentElement.classList.toggle('letra-grande', el.checked);
        } else {
        if (n.startsWith('mora-')) {
          const porcentaje = Number($('[name="mora-porcentaje"]', cont).value);
          if (!Number.isFinite(porcentaje) || porcentaje < 0 || porcentaje > 100) { toast('La mora va de 0 a 100', { tipo: 'error' }); pintar(); return; }
          await store.guardarAjustes({ moraElegida: true, moraDefecto: { porcentaje, base: $('[name="mora-base"]', cont).value, periodicidad: $('[name="mora-periodicidad"]', cont).value } });
          toast('Guardado', { tipo: 'ok' });
        } else if (['saltarDefecto', 'parcialDefecto', 'excesoDefecto'].includes(n)) {
          await store.guardarAjustes({ [n]: el.value });
          toast('Guardado', { tipo: 'ok' });
        }
        }
      } catch (e) {
        console.error('Ajustes:', e?.message);
        toast(/luka|versión/i.test(e?.message) ? e.message : 'No se pudo guardar. Intenta de nuevo', { tipo: 'error' });
      }
    });

    return () => { quitarClics(); quitarCambios(); quitarCal?.(); };
  },
});
