// Hoja "+ Registrar" y formularios de gasto, ingreso y transferencia.
import * as store from '../data/store.js';
import * as perfilMod from '../core/perfil.js';
import * as inventario from './inventario.js';
import { mostrarNegocio, negocioAlGuardar, usaEquipo, usaNegocios } from '../core/perfil.js';
import {
  html, $, delegar, montar, toast, abrirHoja, confirmar, mostrarErrores, icono,
  iconoCategoria, boton, fila, listaVacia, campoTexto, campoDinero, campoFecha, selector, segmentado, marcarChips, anchoCifra,
} from '../ui/ui.js';
import { formatoPesos, formatoMiles, revisarPesos, leerPesos } from '../core/dinero.js';
import { ultimosUsados, cambiosDeSaldo, ordenarCategorias, textoEco, negocioDeCategoria, categoriaPorDefecto, categoriasDeFijos, categoriaEscrita, cuentasDeDiario, negocioPorTexto, personaEnTexto, valorRaro } from '../core/anotar.js';
import { resumenEquipo, adelantoAlBorrar } from '../core/equipo.js';
import { cajaCuotas, conectarCuotas, guardarCompraTarjeta } from './tarjetas.js';
import { abrirPagarEquipo } from './equipo.js';
import { ofrecerRepartir } from './repartir.js';
import { aportesDeReparto } from '../core/repartir.js';
import { fechaAlBorrarPago, fechaAlCorregirAbono, loQueFalta } from '../core/recurrentes.js';
import { modulosEfectivos, MODULOS_ACTIVABLES } from '../data/esquema.js';
import { saldoCuenta } from '../core/capital.js';
import { elegirCuenta } from '../ui/saldo.js';
import { esFechaValida, hoy, formatoCorto } from '../core/fechas.js';
import { estadoPrestamo } from '../core/prestamos.js';
import { normalizarNombre } from '../core/nota.js';
import { hojaForm, alEnviar, mostrarErroresSeguro, opcionesCuentas, asegurarCuenta, iniciales } from './cuentas.js';
import { abrirFormCliente } from './clientes.js';
import { abrirPagar } from './prestamo-acciones.js';
import { entradasRegistrar, usaClientes, activos } from '../modulos/registro.js';
import { CATALOGO } from '../core/atajos.js';
import { abrirFormDeuda } from './deudas.js';

// X37: ¿la fecha es anterior al día en que se creó la cuenta? Ahí el saldo escrito pudo incluir ya esa plata.
const antesDeLaCuenta = (cuentaId, fecha) => {
  const c = store.obtener('cuentas', cuentaId);
  return !!c?.createdAt && !c.saldoPorPoner && fecha < hoy(new Date(c.createdAt));
};

// true = ya estaba contada, false = no, null = cerró la pregunta (no se guarda nada).
async function preguntarYaEnSaldo(cuentaId, fecha) {
  const c = store.obtener('cuentas', cuentaId);
  let r = null;
  const { cerrada } = abrirHoja({
    titulo: '¿Esta plata ya estaba contada en el saldo que escribiste?',
    contenido: html`<p class="texto-2">La fecha es ${formatoCorto(fecha)}, antes de que crearas «${c.nombre}». Si ya estaba contada, el saldo de hoy no cambia.</p>
      <div class="hoja__pie">${boton('No', { variante: 'secundario', attrs: { 'data-r': 'no' } })}${boton('Sí', { attrs: { 'data-r': 'si' } })}</div>`,
    alAbrir: (el, cerrar) => delegar(el, 'click', '[data-r]', (ev, b) => { r = b.dataset.r === 'si'; cerrar(); }),
  });
  await cerrada;
  await pausa(60);
  return r;
}

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

// Borrar un ingreso repartido también devuelve lo apartado en metas. `volver` lo pone otra vez (Deshacer).
async function borrarMovimiento(id) {
  const aportes = aportesDeReparto(store.datos(), id);
  await store.borrar('movimientos', id);
  for (const a of aportes) await store.borrar('aportesMeta', a.id);
  return {
    volver: async () => {
      await store.actualizar('movimientos', id, { deleted: false });
      for (const a of aportes) await store.actualizar('aportesMeta', a.id, { deleted: false });
    },
  };
}

// La hoja se arma con lo que declaran los módulos activos (más «Clientes» si algún módulo cobra a clientes).
function grupos() {
  const d = store.datos();
  const gs = entradasRegistrar(d).map(({ modulo, entradas }) => ({ id: modulo.id, titulo: modulo.nombre, entradas }));
  if (usaClientes(d)) { const pers = perfilMod.palabraClientes?.(d) === 'Personas'; gs.push({ id: 'clientes', titulo: pers ? 'Personas' : 'Clientes', entradas: [{ clave: 'cliente', emoji: '🙋', texto: pers ? 'Nueva persona' : 'Nuevo cliente', abrir: () => abrirFormCliente() }] }); }
  return gs;
}

const UMBRAL_MERCANCIA = 50000;

/** Ícono en su cuadro y la palabra debajo: el mismo botón en Inicio, Anotar y Menú. */
export const cajita = (ic, texto) => html`<span class="at-ico">${icono(ic)}</span><span class="at-txt">${texto}</span>`;
// En «Más» también sale lo que no puede ser acceso de Inicio.
const EXTRAS = { fijo: ['Gasto fijo', 'fijos'], 'nueva-deuda': ['Nueva deuda', 'deudas'], factura: ['Llegó surtido', 'surtido'], producto: ['Producto', 'producto'], cliente: ['', 'cliente-nuevo'] };

// Ids de categorías de los perfiles de la persona (perfilesDe es de core/perfil.js; si falta, usa ajustes.perfil).
function idsDelPerfil(ajustes) {
  const ps = typeof perfilMod.perfilesDe === 'function' ? perfilMod.perfilesDe(ajustes) : [ajustes?.perfil].filter(Boolean);
  return (ps || []).flatMap((id) => perfilMod.PERFILES_GUIA.find((p) => p.id === id)?.categorias || []);
}

// V17: categorías del oficio (más usadas primero); mismo orden en Anotar y en Editar.
const categoriasOficio = (d) => perfilMod.categoriasDelOficio?.(d.ajustes, modulosEfectivos(d.ajustes, d)) ?? idsDelPerfil(d.ajustes);

// C14: gasto grande en un negocio con inventario → ¿es mercancía? true = anotar como compra.
const NO_ES_MERCANCIA = ['cat-equipo', 'cat-arriendo', 'cat-servicios', 'cat-celular', 'cat-gasolina', 'cat-transporte', 'cat-peajes', 'cat-casa'];
async function esMercancia(d, { tipo, valor, negocioId, categoriaId }) {
  if (NO_ES_MERCANCIA.includes(categoriaId)) return false;
  if (tipo !== 'gasto' || valor < UMBRAL_MERCANCIA || !negocioId || negocioId === 'neg-personal') return false;
  if (!activos(d).has('compraventa') || !d.productos.some((p) => !p.deleted && p.negocioId === negocioId)) return false;
  return confirmar({
    titulo: '¿Es mercancía para vender?',
    mensaje: 'Si es mercancía, anótala como compra en Inventario: así cuenta como costo de lo que vendes y no como gasto.',
    aceptar: 'Anotar como compra', cancelar: 'No, es un gasto',
  });
}

// Hoja «Anotar»: cuánto, en qué y con qué. La categoría se pone sola; se cambia en «Más opciones».
/** Si el gasto es raro, se pregunta antes de guardarlo. true = seguir. */
async function confirmarValor(categoriaId, valor) {
  const d = store.datos(), raro = valorRaro(d.movimientos, categoriaId, valor);
  if (!raro) return true;
  const nombre = d.categorias.find((c) => c.id === categoriaId)?.nombre;
  return confirmar({ titulo: `¿Son ${formatoPesos(valor)}?`, mensaje: raro.mayor ? `Tu gasto más alto en ${nombre} ha sido ${formatoPesos(raro.mayor)}.` : 'Es una cifra grande. Revisa que no sobre un cero.', aceptar: 'Sí, guardar', cancelar: 'Revisar' });
}

export async function abrirRegistrar({ tipo = 'gasto', categoriaId = null, cuentaId = null, nota = '' } = {}) {
  if (!(await asegurarCuenta())) return null;
  const d = store.datos();
  const hoyF = hoy();
  const cuentas = opcionesCuentas(d);
  const cat = (id) => d.categorias.find((c) => c.id === id);
  const primeras = categoriasOficio(d);
  const otros = grupos()
    .map((g) => (g.id === 'personal' ? { ...g, entradas: g.entradas.filter((a) => a.clave !== 'gasto' && a.clave !== 'ingreso') } : g))
    .filter((g) => g.entradas.length);
  const vivaCuenta = (id) => cuentas.some((c) => c.valor === id);
  const tarjetas = (d.tarjetas || []).filter((t) => !t.archivada);
  // V24: Casa o negocio, a la vista. Préstamos solo cuenta como negocio si la persona presta.
  const negocios = d.negocios.filter((n) => !n.deleted && n.id !== 'neg-personal' && (n.id !== 'neg-prestamos' || modulosEfectivos(d.ajustes, d).has('prestamos')));
  const verNegocio = mostrarNegocio(d);
  const tipoIni = tipo === 'ingreso' ? 'ingreso' : 'gasto';
  const ventasActivo = activos(d).has('compraventa');
  // Todo lo demás que se puede anotar, con su palabra corta. «Debo» va arriba, así que no se repite en «Más».
  const deMas = new Map(otros.flatMap((g) => g.entradas.map((a) => {
    const cat = CATALOGO.find((x) => x.clave === a.clave);
    const [texto, ic] = cat ? [cat.texto, cat.icono] : EXTRAS[a.clave] || ['', 'mas'];
    return [a.clave, { accion: `${g.id}:${a.clave}`, texto: texto || a.texto, icono: ic }];
  })));
  deMas.delete('nueva-deuda');

  const tactil = matchMedia('(pointer: coarse)').matches; // con teclado propio de números: el campo lo dice desde que nace, o el celular alcanza a sacar el suyo
  const h = abrirHoja({
    titulo: 'Anotar', ancho: 'noche',
    contenido: html`<div class="pila">
      <form class="pila p-anotar-form" novalidate>
        <div class="p-modo at-modo">${segmentado({ nombre: 'tipo', etiqueta: '', valor: tipoIni, opciones: [{ valor: 'gasto', texto: html`${icono('gasto')}Gasté` }, { valor: 'ingreso', texto: html`${icono('ingreso')}Me\u00a0entró` }] })}
          <button type="button" class="at-modo__b" data-reg="debo">${icono('deudas')}<span>Debo</span></button>
          <button type="button" class="at-modo__b" data-reg="mas" aria-expanded="false">${icono('menu')}<span>Más</span></button></div>
        <div class="pila pila--chica" data-reg="mas-lista" hidden>
          <div class="at">${[...deMas].map(([, a]) => html`<button type="button" class="at-b" data-accion="${a.accion}">${cajita(a.icono, a.texto)}</button>`)}</div>
          <a class="btn btn--texto btn--chico" href="#/modulos">¿No está aquí? Prende más secciones ›</a>
        </div>
        <div class="p-monto">${campoDinero({ nombre: 'valor', etiqueta: '¿Cuánto?', attrs: { autofocus: true, size: '1', 'aria-required': 'true', inputmode: tactil ? 'none' : 'numeric' } })}
          <p class="p-anotar-eco" aria-live="polite"></p></div>
        <div class="p-teclas"${tactil ? '' : ' hidden'}>${['1', '2', '3', '4', '5', '6', '7', '8', '9', '000', '0'].map((k) => html`<button type="button">${k}</button>`)}<button type="button" aria-label="Borrar el último número">⌫</button></div>
        ${campoTexto({ nombre: 'nota', etiqueta: '¿En qué? (opcional)', valor: nota || '', placeholder: '¿En qué? Ej. galletas (opcional)', attrs: { maxlength: '80', autocomplete: 'off' } })}
        <button type="button" class="btn btn--secundario btn--bloque" data-reg="equipo" hidden></button>
        <div class="p-anotar-fila" data-reg="pago"></div>
        ${verNegocio ? html`<div class="p-anotar-fila" role="group" aria-label="¿De la casa o de un negocio?">
          ${segmentado({ nombre: 'neg', etiqueta: '', valor: 'neg-personal', opciones: [{ valor: 'neg-personal', texto: html`${icono('casa', { tam: 18 })}Casa` },
            ...(negocios.length > 3 ? [{ valor: '__otro', texto: html`${icono('tienda', { tam: 18 })}Negocio` }] : negocios.map((n) => ({ valor: n.id, texto: html`${icono('tienda', { tam: 18 })}${n.nombre}` })))] })}
          ${negocios.length > 3 ? html`<div data-reg="negotro" hidden>${selector({ nombre: 'negOtro', etiqueta: '¿Cuál negocio?', opciones: negocios.map((n) => ({ valor: n.id, texto: n.nombre })), valor: negocios[0].id })}</div>` : ''}
          ${cat('cat-casa') ? html`<button type="button" class="btn btn--texto btn--chico p-anotar-casa" data-reg="casa">${icono('casa', { tam: 20 })}Saqué para la casa</button>
          <p class="p-anotar-aviso p-anotar-nobaja" data-reg="nobaja" hidden>No baja la ganancia del negocio.</p>` : ''}
        </div>` : ''}
        <div class="pila" data-reg="tarjeta" hidden>
          ${campoTexto({ nombre: 'cuotas', etiqueta: '¿A cuántas cuotas?', valor: 1, tipo: 'number', attrs: { min: '1', max: '36', inputmode: 'numeric' } })}
          ${cajaCuotas()}
        </div>
        <p class="p-anotar-aviso" data-reg="aviso" hidden>Para que cuente como venta y baje el inventario, usa <button type="button" class="btn btn--texto" data-vender>Vender ▸</button></p>
        <details class="detalles"><summary>Más opciones</summary>
          <div class="detalles__cuerpo">
        <button type="button" class="p-anotar-linea" data-reg="linea" aria-expanded="false"></button>
        <div class="pila" data-reg="cambiar" hidden>
          <div data-reg="cat"></div>
          <div class="p-nueva-cat">
            <button type="button" class="btn btn--texto btn--chico" data-reg="nuevacat-abrir">+ Nueva categoría</button>
            <div class="p-nueva-cat__fila" data-reg="nuevacat" hidden>
              <input type="text" class="campo__control" maxlength="40" autocomplete="off" placeholder="Ej. Moto, Mascota, Hotdogs" aria-label="Nombre de la nueva categoría">
              <button type="button" class="btn btn--secundario btn--chico" data-reg="nuevacat-crear">Agregar</button>
            </div>
          </div>
        </div>
            ${campoFecha({ nombre: 'fecha', etiqueta: 'Fecha', valor: hoyF, requerido: true, max: hoyF })}
          </div>
        </details>
        <div class="p-anotar-guardar">${boton('Guardar', { tipo: 'submit', bloque: true })}</div>
      </form>
    </div>`,
    alAbrir: (el, cerrar) => {
      const form = $('form', el);
      const tipoActual = () => form.querySelector('[name="tipo"]:checked')?.value || 'gasto';
      const linea = $('[data-reg="linea"]', form);
      const panel = $('[data-reg="cambiar"]', form);
      const eco = $('.p-anotar-eco', form);
      const actualizarLinea = () => {
        const t = tipoActual();
        const c = cat(form.querySelector('[name="categoriaId"]:checked')?.value);
        montar(linea, html`${c ? iconoCategoria(c, { tam: 20 }) : ''}<span>${c ? c.nombre : 'Sin categoría'} · cambiar</span>`);
        const aviso = $('[data-reg="aviso"]', form);
        if (aviso) aviso.hidden = !(ventasActivo && t === 'ingreso' && c?.id === 'cat-ventas');
        const nobaja = $('[data-reg="nobaja"]', form);
        if (nobaja) nobaja.hidden = !(t === 'gasto' && c?.id === 'cat-casa' && negocioElegido() === 'neg-personal');
      };
      const radio = (nombre, valor) => form.querySelector(`[name="${nombre}"][value="${valor}"]`);
      const marcar = (r) => { r.checked = true; marcarChips(r); };
      const negocioElegido = () => {
        const v = form.querySelector('[name="neg"]:checked')?.value;
        return v === '__otro' ? form.elements.negOtro.value : v || '';
      };
      const ponerNegocio = (id) => {
        const r = radio('neg', id) || radio('neg', '__otro');
        if (!r) return;
        marcar(r);
        if (r.value === '__otro') form.elements.negOtro.value = id;
        const caja = $('[data-reg="negotro"]', form);
        if (caja) caja.hidden = r.value !== '__otro';
      };
      const pagoElegido = () => {
        const v = form.querySelector('[name="pago"]:checked')?.value;
        return v === 'otra' ? form.elements.pagoOtro.value : v || '';
      };
      const tarjetaElegida = () => (pagoElegido().startsWith('t:') ? pagoElegido().slice(2) : '');
      const vistaCuotas = conectarCuotas(form, tarjetaElegida);
      // V24: con qué pagas (o a dónde entra), a la vista: hasta 4 cuentas y, en gastos, las tarjetas.
      const pintarPago = (t, pedido) => {
        const diario = cuentasDeDiario(d.cuentas);
        const pedida = d.cuentas.find((c) => c.id === pedido && vivaCuenta(c.id));
        const arriba = diario.slice(0, 4);
        if (pedida && !arriba.includes(pedida)) arriba.splice(3, 1, pedida);
        const deTarjeta = t === 'gasto' ? tarjetas : [];
        const comoChip = (x) => ({ valor: `t:${x.id}`, texto: html`${icono('tarjeta', { tam: 18 })}${x.nombre}` });
        const comoOpcion = (x) => ({ valor: `t:${x.id}`, texto: `Tarjeta ${x.nombre}` }); // en <option> no cabe dibujo
        const chips = [...arriba.map((c) => ({ valor: c.id, texto: c.nombre })), ...deTarjeta.slice(0, 3).map(comoChip)];
        const resto = [...cuentas.filter((c) => !arriba.some((x) => x.id === c.valor)), ...deTarjeta.slice(3).map(comoOpcion)];
        const valor = chips.some((c) => c.valor === pedido) ? pedido : chips[0]?.valor;
        montar($('[data-reg="pago"]', form), html`
          ${segmentado({ nombre: 'pago', etiqueta: t === 'gasto' ? '¿Con qué?' : '¿A dónde entró?', valor, opciones: resto.length ? [...chips, { valor: 'otra', texto: 'Otra' }] : chips })}
          ${resto.length ? html`<div data-reg="otra" hidden>${selector({ nombre: 'pagoOtro', etiqueta: '¿Cuál?', opciones: resto, valor: resto[0].valor })}</div>` : ''}`);
      };
      const alCambiarPago = () => {
        const otra = $('[data-reg="otra"]', form);
        if (otra) otra.hidden = form.querySelector('[name="pago"]:checked')?.value !== 'otra';
        const esTarjeta = !!tarjetaElegida();
        $('[data-reg="tarjeta"]', form).hidden = !esTarjeta;
        const b = $('[type="submit"]', form);
        const n = Number(String(form.elements.valor?.value || '').replace(/\D/g, ''));
        if (b) b.textContent = `${esTarjeta ? 'Guardar compra' : tipoActual() === 'gasto' ? 'Guardar gasto' : 'Guardar ingreso'}${n ? ` de ${formatoPesos(n)}` : ''}`;
        vistaCuotas();
      };
      let negTocado = false; // si la persona eligió el negocio a mano, cambiar la categoría o el texto ya no lo mueve
      const negDeCat = (t, catId) => negocioDeCategoria({ movimientos: d.movimientos, negocios: d.negocios, categoriaId: catId, tipo: t, ultimoNegocioId: ultimosUsados(d.movimientos, t)?.negocioId, explicitos: modulosEfectivos(d.ajustes, d) });
      // El negocio sigue a lo escrito (si lo nombra) o a la categoría.
      const seguirNegocio = () => {
        if (negTocado || !verNegocio) return;
        ponerNegocio(negocioPorTexto(form.elements.nota.value, negocios) || negDeCat(tipoActual(), form.querySelector('[name="categoriaId"]:checked')?.value) || 'neg-personal');
      };
      // Vuelve a pintar categoría, cuenta y negocio según el tipo, sin tocar el valor escrito.
      let catBase = null; // la categoría que venía puesta, para volver a ella si se borra «¿En qué?»
      const pintarTipo = (t, pre = {}) => {
        const def = porDefecto(d, t);
        const cats = ordenarCategorias(d.categorias.filter((c) => c.tipo === t), primeras);
        const catId = cats.some((c) => c.id === pre.categoriaId) ? pre.categoriaId : def.categoriaId;
        catBase = def.categoriaId;
        montar($('[data-reg="cat"]', form), cats.length ? segmentado({ nombre: 'categoriaId', etiqueta: 'Categoría', valor: catId, opciones: cats.map((c) => ({ valor: c.id, texto: html`${iconoCategoria(c, { tam: 18 })}${c.nombre}` })) }) : '');
        pintarPago(t, pre.pago || def.cuentaId);
        negTocado = negTocado && !!pre.negocioId;
        if (verNegocio) ponerNegocio(pre.negocioId || negDeCat(t, catId) || def.negocioId);
        const casa = $('[data-reg="casa"]', form);
        if (casa) casa.hidden = t !== 'gasto';
        form.elements.nota.placeholder = t === 'gasto' ? '¿En qué? Ej. galletas (opcional)' : '¿De qué? Ej. sueldo (opcional)';
        alCambiarPago();
        actualizarLinea();
      };
      // «¿Es el pago de lo que le debes a Yuli?»
      let persona = null;
      const botonEquipo = $('[data-reg="equipo"]', form);
      const ofrecerEquipo = () => {
        const p = tipoActual() === 'gasto' ? personaEnTexto(form.elements.nota.value, d.equipo) : null;
        persona = (p && resumenEquipo(d).find((x) => x.id === p.id && x.debes > 0)) || null;
        botonEquipo.hidden = !persona;
        if (persona) botonEquipo.textContent = `¿Es el pago de lo que le debes a ${persona.nombre}?`;
      };
      botonEquipo.addEventListener('click', () => {
        const equipoId = persona?.id;
        cerrar();
        h.cerrada.then(() => pausa(60)).then(() => abrirPagarEquipo({ equipoId })).catch((e) => console.error('Anotar:', e?.message));
      });
      // Categoría propia sin salir de Anotar: antes solo se podía desde Ajustes.
      const filaNueva = $('[data-reg="nuevacat"]', form);
      const abrirNueva = $('[data-reg="nuevacat-abrir"]', form);
      const inpNueva = filaNueva.querySelector('input');
      abrirNueva.addEventListener('click', () => { filaNueva.hidden = false; abrirNueva.hidden = true; inpNueva.focus(); });
      const crearCategoria = async () => {
        const nombre = inpNueva.value.trim();
        if (!nombre) { inpNueva.focus(); return; }
        const t = tipoActual();
        const igual = (a) => normalizarNombre(a) === normalizarNombre(nombre);
        try {
          const c = d.categorias.find((x) => !x.deleted && x.tipo === t && igual(x.nombre)) || await store.crear('categorias', { nombre, emoji: '🏷️', tipo: t });
          if (!d.categorias.some((x) => x.id === c.id)) d.categorias.push(c);
          catTocada = true;
          pintarTipo(t, { categoriaId: c.id, pago: pagoElegido(), negocioId: negocioElegido() });
          inpNueva.value = ''; filaNueva.hidden = true; abrirNueva.hidden = false;
          toast(`Listo: categoría «${c.nombre}»`);
        } catch (e) {
          console.error('Nueva categoría:', e?.message);
          toast('No se pudo crear la categoría. Intenta de nuevo', { tipo: 'error' });
        }
      };
      $('[data-reg="nuevacat-crear"]', form).addEventListener('click', crearCategoria);
      inpNueva.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); crearCategoria(); } });
      let catTocada = !!categoriaId;
      const r0 = form.querySelector(`[name="tipo"][value="${tipoIni}"]`); if (r0) r0.checked = true;
      pintarTipo(tipoIni, { categoriaId, pago: cuentaId });
      // «¿En qué?»: «galletas» elige Gastos hormiga, salvo que la persona ya eligiera la categoría a mano.
      const catsEscritas = usaEquipo(d) || usaNegocios(d) ? d.categorias : d.categorias.filter((c) => c.id !== 'cat-equipo'); // sin negocio no hay equipo
      const alEscribir = () => {
        const id = !catTocada && categoriaEscrita(form.elements.nota.value, catsEscritas, catBase, tipoActual());
        const r = id && radio('categoriaId', id);
        if (r && !r.checked) marcar(r);
        seguirNegocio();
        ofrecerEquipo();
        actualizarLinea();
      };
      form.elements.nota.addEventListener('input', alEscribir);
      if (nota) alEscribir();
      $('[data-reg="casa"]', form)?.addEventListener('click', () => {
        const r = radio('categoriaId', 'cat-casa');
        if (r) marcar(r);
        catTocada = true; negTocado = true;
        ponerNegocio('neg-personal');
        actualizarLinea();
      });
      form.addEventListener('change', (ev) => {
        const n = ev.target?.name;
        if (n === 'categoriaId') { catTocada = true; seguirNegocio(); actualizarLinea(); }
        else if (n === 'tipo') {
          pintarTipo(ev.target.value, negTocado ? { negocioId: negocioElegido() } : {}); // lo escogido a mano se respeta
          ofrecerEquipo(); if (form.elements.nota.value) alEscribir();
          if (ev.target.value === 'ingreso') form.elements.valor.focus();
        }
        else if (n === 'pago' || n === 'pagoOtro') alCambiarPago();
        else if (n === 'neg' || n === 'negOtro') { negTocado = true; ponerNegocio(negocioElegido()); actualizarLinea(); }
      });
      // Tocar el que ya venía marcado no dispara «change», pero también es escogerlo.
      form.addEventListener('click', (ev) => {
        if (ev.target?.name === 'neg') negTocado = true;
        else if (ev.target?.name === 'categoriaId') catTocada = true;
      });
      const campo = form.elements.valor;
      const pintarMonto = () => {
        const caja = campo.parentElement, v = campo.value || '0';
        caja.dataset.v = v; caja.style.setProperty('--n', anchoCifra(v));
        const n = leerPesos(campo.value);
        eco.textContent = n && formatoMiles(n) !== campo.value ? textoEco(n) : ''; // solo si lo escrito no es ya la cifra («50k»)
      };
      campo.addEventListener('input', pintarMonto); campo.addEventListener('change', pintarMonto);
      pintarMonto();
      // En pantallas táctiles, teclado propio de números: escribe en el mismo campo, con las mismas revisiones.
      if (tactil) {
        const teclas = $('.p-teclas', form);
        teclas.addEventListener('mousedown', (ev) => ev.preventDefault()); // el cursor se queda en la cifra
        delegar(teclas, 'click', 'button', (ev, b) => {
          const n = campo.value.replace(/\D/g, '');
          campo.value = b.textContent === '⌫' ? n.slice(0, -1) : (n + b.textContent).replace(/^0+/, '').slice(0, 12);
          campo.dispatchEvent(new Event('input', { bubbles: true }));
          campo.dispatchEvent(new CustomEvent('hoja:sucia', { bubbles: true })); // para que pregunte antes de cerrar sin guardar
        });
      }
      linea.addEventListener('click', () => {
        panel.hidden = !panel.hidden; linea.setAttribute('aria-expanded', String(!panel.hidden));
        if (!panel.hidden) linea.scrollIntoView({ block: 'start', behavior: 'smooth' }); // en celular pequeño quedaban bajo «Guardar»
      });
      $('[data-vender]', form)?.addEventListener('click', () => {
        cerrar();
        h.cerrada.then(() => pausa(60)).then(() => inventario.abrirVenta({})).catch((e) => console.error('Anotar:', e?.message));
      });
      form.elements.valor?.addEventListener('input', alCambiarPago);
      setTimeout(() => form.elements.valor?.focus?.(), 80);

      const irACompra = () => { cerrar(); h.cerrada.then(() => pausa(60)).then(() => inventario.abrirCompra({})).catch((e) => console.error('Anotar:', e?.message)); };

      alEnviar(form, async (v) => {
        const t = v.tipo === 'ingreso' ? 'ingreso' : 'gasto';
        const tarjetaId = tarjetaElegida();
        v.cuentaId = tarjetaId ? '' : pagoElegido();
        const errores = validarMovimiento(form, v, false);
        if (tarjetaId) delete errores.cuentaId;
        if (errores.fecha) $('.detalles', form).open = true;
        mostrarErroresSeguro(form, errores);
        if (Object.keys(errores).length) return;
        const neg = negocioAlGuardar(negocioElegido(), null);
        if (await esMercancia(d, { tipo: t, valor: v.valor, negocioId: neg, categoriaId: v.categoriaId })) { irACompra(); return; }
        if (t === 'gasto' && !(await confirmarValor(v.categoriaId, v.valor))) return;
        if (tarjetaId) {
          // Los mismos campos que el formulario de compra con tarjeta.
          const compra = {
            tarjetaId, descripcion: String(v.nota || '').trim(), valor: v.valor, fecha: v.fecha,
            cuotas: v.cuotas == null || Number.isNaN(Number(v.cuotas)) ? 1 : Number(v.cuotas), categoriaId: v.categoriaId || 'cat-otros-gasto',
            negocioId: neg, nota: '',
          };
          if (await guardarCompraTarjeta(form, store.obtener('tarjetas', tarjetaId), compra, v.tasaTarjeta)) cerrar();
          return;
        }
        let cid = v.cuentaId;
        let yaEnSaldo = false;
        if (antesDeLaCuenta(cid, v.fecha)) {
          yaEnSaldo = await preguntarYaEnSaldo(cid, v.fecha);
          if (yaEnSaldo === null) return;
        }
        if (t === 'gasto' && !yaEnSaldo) {
          cid = await elegirCuenta({ cuentaId: v.cuentaId, valor: v.valor });
          if (!cid) return;
        }
        await crearMovimiento({
          tipo: t, valor: v.valor, fecha: v.fecha, cuentaId: cid, cuentaDestinoId: null,
          categoriaId: v.categoriaId || null, negocioId: neg, nota: v.nota || '', ...(yaEnSaldo ? { yaEnSaldo } : {}),
        });
        cerrar();
      });

      $('[data-reg="mas"]', form).addEventListener('click', (ev) => {
        const caja = $('[data-reg="mas-lista"]', form);
        caja.hidden = !caja.hidden; ev.currentTarget.setAttribute('aria-expanded', String(!caja.hidden));
      });
      // «Debo» abre el formulario de deuda de siempre. Si la sección estaba apagada, se prende al guardar la primera.
      $('[data-reg="debo"]', form).addEventListener('click', () => {
        cerrar();
        h.cerrada.then(() => pausa(60)).then(() => abrirFormDeuda()).then(async (id) => {
          const datos = store.datos(), prendidas = modulosEfectivos(datos.ajustes, datos);
          if (id && !prendidas.has('deudas')) await store.guardarAjustes({ modulos: { ...Object.fromEntries(MODULOS_ACTIVABLES.map((k) => [k, prendidas.has(k)])), deudas: true } });
        }).catch((e) => console.error('Anotar:', e?.message));
      });
      delegar(el, 'click', '[data-accion]', (ev, b) => {
        const [gid, clave] = b.dataset.accion.split(':');
        const a = otros.find((g) => g.id === gid)?.entradas.find((x) => x.clave === clave);
        cerrar();
        // Se espera a que la hoja termine de cerrarse antes de abrir la siguiente.
        h.cerrada.then(() => pausa(60)).then(() => a?.abrir()).catch((e) => console.error('Anotar:', e?.message));
      });
    },
  });
  return h;
}

// ---------- Gasto, ingreso y transferencia ----------

const TITULOS = { gasto: 'Gasto', ingreso: 'Ingreso', transferencia: 'Transferencia' };
const TITULO_NUEVO = { gasto: 'Nuevo gasto', ingreso: 'Nuevo ingreso', transferencia: 'Pasé plata a otra cuenta' };

// T12: cuenta, negocio y categoría que la persona usó la última vez para ese tipo (si siguen vivas).
function porDefecto(d, tipo) {
  const u = ultimosUsados(d.movimientos, tipo) || {};
  const vivas = cuentasDeDiario(d.cuentas);
  const viva = (id) => !!id && vivas.some((c) => c.id === id);
  const cuentaId = viva(u.cuentaId) ? u.cuentaId : (vivas.find((c) => c.tipo === 'efectivo') || vivas[0])?.id || '';
  const categoriaId = categoriaPorDefecto({ ultimaCategoriaId: u.categoriaId, categorias: d.categorias, tipo, delOficio: categoriasOficio(d), excluir: [...categoriasDeFijos(d.recurrentes, tipo), 'cat-casa'] }); // «Saqué para la casa» es de una vez: no queda puesta
  const negocioId = negocioDeCategoria({ movimientos: d.movimientos, negocios: d.negocios, categoriaId, tipo, ultimoNegocioId: u.negocioId, explicitos: modulosEfectivos(d.ajustes, d) });
  const destinoId = d.cuentas.some((c) => !c.archivada && c.id === u.cuentaDestinoId) && u.cuentaDestinoId !== cuentaId ? u.cuentaDestinoId : vivas.find((c) => c.id !== cuentaId)?.id || '';
  return { cuentaId, categoriaId, negocioId, destinoId };
}

function validarMovimiento(form, v, esTransf) {
  const errores = {};
  const valor = Number.isInteger(v.valor) ? v.valor : 0;
  if (valor < 1) errores.valor = revisarPesos(form.elements.valor.value).aviso || 'Escribe un valor mayor que cero';
  if (!v.cuentaId) errores.cuentaId = 'Elige una cuenta';
  if (esTransf) {
    if (!v.cuentaDestinoId) errores.cuentaDestinoId = 'Elige la cuenta de destino';
    else if (v.cuentaDestinoId === v.cuentaId) errores.cuentaDestinoId = 'Elige una cuenta distinta a la de origen';
  }
  if (!esFechaValida(v.fecha)) errores.fecha = 'Elige una fecha válida';
  return errores;
}

async function crearMovimiento(campos) {
  const m = await store.crear('movimientos', campos);
  toast(campos.tipo === 'gasto' ? '¡Gasto registrado!' : campos.tipo === 'ingreso' ? '¡Ingreso registrado!' : 'Anotado: pasaste plata de una cuenta a otra', { tipo: 'ok', accion: { texto: 'Deshacer', alTocar: async () => {
    try { await borrarMovimiento(m.id); toast('Listo, se deshizo', { tipo: 'ok' }); }
    catch (e) { console.error('Deshacer:', e?.message); toast('No se pudo deshacer', { tipo: 'error' }); }
  } } });
  if (campos.tipo === 'ingreso' && campos.categoriaId !== 'cat-ventas') ofrecerRepartir({ col: 'movimientos', id: m.id });
  return m;
}

export async function abrirMovimiento({ tipo, id = null, cuentaId = null, destinoId = null, titulo = '' } = {}) {
  const editado = id ? store.obtener('movimientos', id) : null;
  if (id && !editado) { toast('No encontramos ese movimiento', { tipo: 'error' }); return null; }
  tipo = editado ? editado.tipo : tipo;
  if (!TITULOS[tipo]) return null;
  if (!(await asegurarCuenta())) return null;
  const d = store.datos();
  const cuentas = opcionesCuentas(d, { incluir: [editado?.cuentaId, editado?.cuentaDestinoId] });
  if (!editado && tipo === 'transferencia' && cuentas.length < 2) {
    toast('Para anotar que pasaste plata necesitas al menos dos cuentas.', { tipo: 'info' });
    return null;
  }
  const hoyF = hoy();
  const def = porDefecto(d, tipo);
  const negocioIni = editado ? editado.negocioId || 'neg-personal' : def.negocioId;
  const cats = ordenarCategorias(d.categorias.filter((c) => c.tipo === tipo), categoriasOficio(d));
  const negocios = d.negocios.map((n) => ({ valor: n.id, texto: n.nombre }));
  const esTransf = tipo === 'transferencia';
  const origenPedido = !editado && esTransf && cuentas.some((c) => c.valor === cuentaId) ? cuentaId : null;
  const destinoPedido = !editado && esTransf && cuentas.some((c) => c.valor === destinoId) ? destinoId : null;
  const cuentaIni = editado?.cuentaId || origenPedido || (destinoPedido && def.cuentaId === destinoPedido ? cuentas.find((c) => c.valor !== destinoPedido)?.valor : def.cuentaId);
  const destinoIni = editado?.cuentaDestinoId || destinoPedido || (def.destinoId && def.destinoId !== cuentaIni ? def.destinoId : cuentas.find((c) => c.valor !== cuentaIni)?.valor || '');

  return hojaForm({
    titulo: editado ? 'Editar ' + TITULOS[tipo].toLowerCase() : titulo || TITULO_NUEVO[tipo],
    contenido: html`
      <form class="pila" novalidate>
        ${campoDinero({ nombre: 'valor', etiqueta: 'Valor', valor: editado?.valor || null, requerido: true, attrs: { autofocus: true } })}
        ${esTransf ? '' : (cats.length ? segmentado({ nombre: 'categoriaId', etiqueta: 'Categoría', valor: editado?.categoriaId || def.categoriaId, opciones: cats.map((c) => ({ valor: c.id, texto: html`${iconoCategoria(c, { tam: 18 })}${c.nombre}` })) }) : '')}
        ${selector({ nombre: 'cuentaId', etiqueta: esTransf ? 'De la cuenta' : tipo === 'gasto' ? 'Lo pagué con' : 'Entró a', valor: cuentaIni, opciones: cuentas, requerido: true })}
        ${esTransf ? selector({ nombre: 'cuentaDestinoId', etiqueta: 'A la cuenta', valor: destinoIni, opciones: cuentas, requerido: true }) : ''}
        ${campoFecha({ nombre: 'fecha', etiqueta: 'Fecha', valor: editado?.fecha || hoyF, requerido: true, max: hoyF })}
        ${esTransf || !mostrarNegocio(d, editado) ? '' : selector({ nombre: 'negocioId', etiqueta: 'Negocio', valor: negocioIni, opciones: negocios })}
        ${campoTexto({ nombre: 'nota', etiqueta: 'Nota (opcional)', valor: editado?.nota || '' })}
        ${boton(editado ? 'Guardar cambios' : 'Guardar', { tipo: 'submit', bloque: true })}
        ${editado ? boton('Borrar', { variante: 'texto', bloque: true, attrs: { 'data-borra': '1', 'data-eliminar': '1' } }) : ''}
      </form>`,
  }, (el, cerrar) => {
    const form = $('form', el);
    form.addEventListener('change', (ev) => {
      if (ev.target?.name !== 'cuentaId') return;
      const c = ev.target.closest('.campo'); c?.classList.remove('campo--error'); c?.querySelector('.campo__error')?.remove();
    });
    $('[data-eliminar]', form)?.addEventListener('click', async () => {
      const enMetas = aportesDeReparto(store.datos(), id).reduce((s, a) => s + a.valor, 0);
      let vuelven = enMetas ? ` También vuelven ${formatoPesos(enMetas)} que apartaste en metas.` : '';
      for (const a of adelantoAlBorrar(store.datos(), 'movimientos', [id])) vuelven += ` A ${a.nombre} ya le pagaste ${formatoPesos(a.valor)} de su parte: queda como adelanto.`;
      if (await confirmar({ titulo: 'Borrar', mensaje: `¿Borrar este movimiento de ${formatoPesos(editado.valor)}?${vuelven}`, aceptar: 'Borrar', peligro: true })) {
        const rec = editado.recurrenteId ? store.obtener('recurrentes', editado.recurrenteId) : null;
        const antes = rec?.proximaFecha;
        const borrado = await borrarMovimiento(id);
        // V9: borrar el pago de un fijo lo deja otra vez pendiente.
        let aviso = 'Movimiento borrado';
        let devuelta = false;
        if (rec) {
          const f = fechaAlBorrarPago({ ...rec, proximaFecha: antes }, editado, store.datos().movimientos);
          if (f) { await store.actualizar('recurrentes', rec.id, { proximaFecha: f }); devuelta = true; aviso += '. El gasto fijo volvió a quedar pendiente'; }
          else if (editado.parcial && editado.recurrenteFecha === antes) aviso += `. Te faltan ${formatoPesos(loQueFalta(rec, store.datos().movimientos).falta)} de ${rec.nombre}`;
          else aviso += '. Revisa la fecha del gasto fijo';
        }
        toast(aviso, { tipo: 'info', duracion: 6000, accion: { texto: 'Deshacer', alTocar: async () => {
          try {
            await borrado.volver();
            if (devuelta) await store.actualizar('recurrentes', rec.id, { proximaFecha: antes });
            toast('Listo, se deshizo', { tipo: 'ok' });
          } catch (e) { console.error('Deshacer borrado:', e?.message); toast('No se pudo deshacer', { tipo: 'error' }); }
        } } });
        cerrar(null);
      }
    });
    alEnviar(form, async (v) => {
      const valor = Number.isInteger(v.valor) ? v.valor : 0;
      const errores = validarMovimiento(form, v, esTransf);
      mostrarErrores(form, errores);
      if (Object.keys(errores).length) return;
      const campos = {
        tipo, valor, fecha: v.fecha, cuentaId: v.cuentaId,
        cuentaDestinoId: esTransf ? v.cuentaDestinoId : null,
        categoriaId: esTransf ? null : (v.categoriaId || null),
        negocioId: esTransf ? negocioAlGuardar(null, editado) : negocioAlGuardar(v.negocioId, editado),
        nota: v.nota || '',
      };
      if (tipo === 'gasto' && valor !== editado?.valor && !(await confirmarValor(campos.categoriaId, valor))) return;
      // X37: se pregunta al anotar, o al cambiar la fecha o la cuenta; si no, queda lo que ya se respondió.
      if (!esTransf) {
        let ya = !!editado?.yaEnSaldo;
        if (!editado || campos.fecha !== editado.fecha || campos.cuentaId !== editado.cuentaId) {
          ya = antesDeLaCuenta(campos.cuentaId, campos.fecha) ? await preguntarYaEnSaldo(campos.cuentaId, campos.fecha) : false;
          if (ya === null) return;
        }
        if (ya || editado?.yaEnSaldo) campos.yaEnSaldo = ya;
      }
      if (editado) {
        // T25: avisa si el cambio deja alguna cuenta en negativo (también al pasar un ingreso a otra cuenta).
        const hoy2 = store.datos();
        const lineas = [];
        for (const [cid, delta] of Object.entries(cambiosDeSaldo(editado, campos))) {
          const nuevo = saldoCuenta(hoy2, cid) + delta;
          if (delta < 0 && nuevo < 0 && !hoy2.cuentas.find((c) => c.id === cid)?.saldoPorPoner) lineas.push(`${hoy2.cuentas.find((c) => c.id === cid)?.nombre || 'La cuenta'} quedará en ${formatoPesos(nuevo)} con este cambio.`);
        }
        if (lineas.length && !(await confirmar({ titulo: 'No te alcanza', mensaje: lineas.join(' '), aceptar: 'Seguir igual', cancelar: 'Revisar' }))) {
          mostrarErrores(form, { cuentaId: 'Elige otra cuenta' });
          return;
        }
        const valorAntes = editado.valor; // actualizar cambia este mismo objeto
        await store.actualizar('movimientos', id, campos);
        // Corregir un abono puede completar el gasto fijo o dejarlo otra vez pendiente.
        const rec = editado.parcial && campos.valor !== valorAntes ? store.obtener('recurrentes', editado.recurrenteId) : null;
        const f = rec && fechaAlCorregirAbono(rec, editado, valorAntes, store.datos().movimientos);
        if (f) await store.actualizar('recurrentes', rec.id, { proximaFecha: f });
        toast(rec && rec.proximaFecha === editado.recurrenteFecha ? `Cambios guardados. Te faltan ${formatoPesos(loQueFalta(rec, store.datos().movimientos).falta)} de ${rec.nombre}` : 'Cambios guardados', { tipo: 'ok' });
        cerrar(id);
      } else {
        if (tipo !== 'ingreso' && !campos.yaEnSaldo) {
          const cid = await elegirCuenta({ cuentaId: v.cuentaId, valor, excluir: esTransf ? [v.cuentaDestinoId] : [], transferencia: esTransf });
          if (!cid) return;
          if (cid !== v.cuentaId) {
            campos.cuentaId = cid;
            if (form.elements.cuentaId) form.elements.cuentaId.value = cid;
          }
        }
        const m = await crearMovimiento(campos);
        cerrar(m.id);
      }
    });
  });
}

// ---------- Cobro de cuota: elegir préstamo ----------

export async function abrirCobro() {
  const d = store.datos();
  const hoyF = hoy();
  const clientes = new Map(d.clientes.map((c) => [c.id, c]));
  const items = d.prestamos
    .filter((p) => p.estado === 'activo')
    .map((p) => ({ p, est: estadoPrestamo(p, d.pagos, hoyF), cli: clientes.get(p.clienteId) }))
    .filter((x) => !x.est.cerrado && x.est.saldo > 0)
    .sort((a, b) => String(a.cli?.nombre || '').localeCompare(String(b.cli?.nombre || ''), 'es'));
  if (!items.length) {
    toast('No tienes cobros pendientes (préstamos o ventas a crédito).', { tipo: 'info' });
    return null;
  }
  const lista = (q) => {
    const f = items.filter((x) => !q || normalizarNombre(x.cli?.nombre || '').includes(q));
    return f.length
      ? html`<div class="lista">${f.map(({ p, est, cli }) => fila({
        titulo: cli?.nombre || 'Cliente',
        subtitulo: est.diasAtraso > 0 ? `${est.diasAtraso} día${est.diasAtraso === 1 ? '' : 's'} de atraso` : est.vencido > 0 ? 'No pagó hoy' : 'Al día',
        derecha: formatoPesos(est.saldo),
        avatar: iniciales(cli?.nombre),
        attrs: { 'data-accion': 'elegir', 'data-id': p.id },
      }))}</div>`
      : listaVacia({ icono: 'buscar', titulo: 'Sin resultados' });
  };
  const elegido = await hojaForm({
    titulo: 'Cobré cuota',
    contenido: html`<div class="pila">
      ${campoTexto({ nombre: 'buscar', etiqueta: 'Buscar cliente', tipo: 'search', placeholder: 'Nombre del cliente' })}
      <div data-lista>${lista('')}</div>
    </div>`,
  }, (el, cerrar) => {
    $('[name="buscar"]', el).addEventListener('input', (ev) => montar($('[data-lista]', el), lista(normalizarNombre(ev.target.value))));
    delegar(el, 'click', '[data-accion="elegir"]', (ev, b) => cerrar(b.dataset.id));
  });
  if (!elegido) return null;
  await pausa(60);
  return abrirPagar(elegido);
}
