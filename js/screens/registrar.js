// Hoja "+ Registrar" y formularios de gasto, ingreso y transferencia.
import * as store from '../data/store.js';
import * as perfilMod from '../core/perfil.js';
import * as inventario from './inventario.js';
import { mostrarNegocio, negocioAlGuardar } from '../core/perfil.js';
import {
  html, $, delegar, montar, toast, abrirHoja, confirmar, celebrar, mostrarErrores,
  boton, fila, listaVacia, campoTexto, campoDinero, campoFecha, selector, segmentado, marcarChips,
} from '../ui/ui.js';
import { formatoPesos, formatoMiles, revisarPesos } from '../core/dinero.js';
import { ultimosUsados, atajosFrecuentes, cambiosDeSaldo, ultimoMovimiento, ordenarCategorias, textoEco, negocioDeCategoria, categoriaPorDefecto, categoriasDeFijos, categoriaEscrita, cuentasDeDiario } from '../core/anotar.js';
import { fechaAlBorrarPago } from '../core/recurrentes.js';
import { modulosEfectivos } from '../data/esquema.js';
import { saldoCuenta } from '../core/capital.js';
import { elegirCuenta } from '../ui/saldo.js';
import { esFechaValida, hoy, formatoCorto } from '../core/fechas.js';
import { estadoPrestamo } from '../core/prestamos.js';
import { normalizarNombre } from '../core/nota.js';
import { hojaForm, alEnviar, opcionesCuentas, asegurarCuenta, iniciales } from './cuentas.js';
import { abrirFormCliente } from './clientes.js';
import { abrirPagar } from './prestamo-acciones.js';
import { entradasRegistrar, usaClientes, activos } from '../modulos/registro.js';

// X37: ¿la fecha es anterior al día en que se creó la cuenta? Ahí el saldo escrito pudo incluir ya esa plata.
const antesDeLaCuenta = (cuentaId, fecha) => {
  const c = store.obtener('cuentas', cuentaId);
  return !!c?.createdAt && fecha < hoy(new Date(c.createdAt));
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

const leerValor = (t) => Number(String(t || '').replace(/\D/g, '')) || 0;
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

// La hoja se arma con lo que declaran los módulos activos (más «Clientes» si algún módulo cobra a clientes).
function grupos() {
  const d = store.datos();
  const gs = entradasRegistrar(d).map(({ modulo, entradas }) => ({ id: modulo.id, titulo: modulo.nombre, entradas }));
  if (usaClientes(d)) { const pers = perfilMod.palabraClientes?.(d) === 'Personas'; gs.push({ id: 'clientes', titulo: pers ? 'Personas' : 'Clientes', entradas: [{ clave: 'cliente', emoji: '🙋', texto: pers ? 'Nueva persona' : 'Nuevo cliente', abrir: () => abrirFormCliente() }] }); }
  return gs;
}

const UMBRAL_MERCANCIA = 50000;
const textoAtajo = (cat, valor) => `${cat?.nombre || 'Otros'} ${formatoPesos(valor)}`;

// Ids de categorías de los perfiles de la persona (perfilesDe es de core/perfil.js; si falta, usa ajustes.perfil).
function idsDelPerfil(ajustes) {
  const ps = typeof perfilMod.perfilesDe === 'function' ? perfilMod.perfilesDe(ajustes) : [ajustes?.perfil].filter(Boolean);
  return (ps || []).flatMap((id) => perfilMod.PERFILES_GUIA.find((p) => p.id === id)?.categorias || []);
}

// V17: categorías del oficio (más usadas primero); mismo orden en Anotar y en Editar.
const categoriasOficio = (d) => perfilMod.categoriasDelOficio?.(d.ajustes, modulosEfectivos(d.ajustes, d)) ?? idsDelPerfil(d.ajustes);

// C14: gasto grande en un negocio con inventario → ¿es mercancía? true = anotar como compra.
async function esMercancia(d, { tipo, valor, negocioId }) {
  if (tipo !== 'gasto' || valor < UMBRAL_MERCANCIA || !negocioId || negocioId === 'neg-personal') return false;
  if (!activos(d).has('compraventa') || !d.productos.some((p) => !p.deleted && p.negocioId === negocioId)) return false;
  return confirmar({
    titulo: '¿Es mercancía para vender?',
    mensaje: 'Si es mercancía, anótala como compra en Inventario: así cuenta como costo de lo que vendes y no como gasto.',
    aceptar: 'Anotar como compra', cancelar: 'No, es un gasto',
  });
}

// Hoja «Anotar»: valor + una línea «Gasolina · de Nequi · cambiar»; atajos de un toque arriba.
export async function abrirRegistrar({ tipo = 'gasto', categoriaId = null, cuentaId = null, nota = '' } = {}) {
  if (!(await asegurarCuenta())) return null;
  const d = store.datos();
  const hoyF = hoy();
  const cuentas = opcionesCuentas(d);
  const nombreCuenta = (id) => d.cuentas.find((c) => c.id === id)?.nombre || '';
  const cat = (id) => d.categorias.find((c) => c.id === id);
  const primeras = categoriasOficio(d);
  const otros = grupos()
    .map((g) => (g.id === 'personal' ? { ...g, entradas: g.entradas.filter((a) => a.clave !== 'gasto' && a.clave !== 'ingreso') } : g))
    .filter((g) => g.entradas.length);
  const vivaCuenta = (id) => cuentas.some((c) => c.valor === id);
  const atajoTarjeta = otros.find((g) => g.entradas.some((a) => a.clave === 'compra-tarjeta')); // R6: la compra con tarjeta se ve sin abrir «Más tipos de registro»
  const ult = ultimoMovimiento(d.movimientos);
  const lista = [];
  if (ult && vivaCuenta(ult.cuentaId)) lista.push({ repetir: true, tipo: ult.tipo, valor: ult.valor, categoriaId: ult.categoriaId || null, cuentaId: ult.cuentaId, negocioId: ult.negocioId || null });
  const igualRepetir = (a) => lista[0]?.repetir && a.tipo === lista[0].tipo && a.valor === lista[0].valor && a.categoriaId === lista[0].categoriaId && a.cuentaId === lista[0].cuentaId;
  lista.push(...atajosFrecuentes(d.movimientos, { hoy: hoyF, max: 6 }).filter((a) => vivaCuenta(a.cuentaId) && !igualRepetir(a)));
  const verNegocio = mostrarNegocio(d);
  const tipoIni = tipo === 'ingreso' ? 'ingreso' : 'gasto';
  const ventasActivo = activos(d).has('compraventa');

  const h = abrirHoja({
    titulo: 'Anotar',
    contenido: html`<div class="pila">
      ${lista.length ? html`<div class="p-anotar-atajos" role="group" aria-label="Lo que más repites">${lista.map((a, i) => html`
        <button type="button" class="btn btn--secundario btn--chico p-anotar-atajo" data-atajo="${i}" data-tipo="${a.tipo}">${a.repetir ? `↺ Repetir ${a.tipo === 'ingreso' ? 'ingreso' : 'gasto'}: ` : `${cat(a.categoriaId)?.emoji || '•'} `}${textoAtajo(cat(a.categoriaId), a.valor)}</button>`)}</div>` : ''}
      <form class="pila p-anotar-form" novalidate>
        ${segmentado({ nombre: 'tipo', etiqueta: '', valor: tipoIni, opciones: [{ valor: 'gasto', texto: '💸 Gasto' }, { valor: 'ingreso', texto: '💰 Ingreso' }] })}
        ${campoDinero({ nombre: 'valor', etiqueta: 'Valor', requerido: true, attrs: { autofocus: true } })}
        <p class="p-anotar-eco" aria-live="polite"></p>
        ${campoTexto({ nombre: 'nota', etiqueta: '¿En qué? (opcional)', valor: nota || '', placeholder: 'Ej. galletas, gasolina, almuerzo', attrs: { maxlength: '80', autocomplete: 'off' } })}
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
          <div data-reg="cuenta"></div>
          ${verNegocio ? html`<div data-reg="neg"></div>` : ''}
        </div>
        <p class="p-anotar-aviso" data-reg="aviso" hidden>Para que cuente como venta y baje el inventario, usa <button type="button" class="btn btn--texto" data-vender>Vender ▸</button></p>
        <details class="detalles"><summary>Más opciones</summary>
          <div class="detalles__cuerpo">
            ${campoFecha({ nombre: 'fecha', etiqueta: 'Fecha', valor: hoyF, requerido: true })}
          </div>
        </details>
        <div class="p-anotar-guardar">${boton('Guardar', { tipo: 'submit', bloque: true })}</div>
      </form>
      ${atajoTarjeta ? html`<button type="button" class="btn btn--secundario btn--bloque" data-accion="${atajoTarjeta.id}:compra-tarjeta">💳 Compra con tarjeta</button>` : ''}
      ${otros.length ? html`<details class="detalles p-anotar-otros"><summary>Más tipos de registro</summary><div class="detalles__cuerpo">
        ${otros.map((g) => html`<section class="pila pila--chica">
          ${otros.length > 1 ? html`<h3 class="seccion-titulo">${g.titulo}</h3>` : ''}
          <div class="p-registrar">${g.entradas.map((a) => html`
            <button type="button" class="p-registrar-btn" data-accion="${g.id}:${a.clave}">
              <span class="p-registrar-emoji" aria-hidden="true">${a.emoji}</span>
              <span>${a.texto}</span>
            </button>`)}</div>
        </section>`)}</div></details>` : ''}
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
        const cu = nombreCuenta(form.elements.cuentaId?.value);
        const negNombre = verNegocio ? d.negocios.find((n) => n.id === form.elements.negocioId?.value)?.nombre : '';
        linea.textContent = `${c ? `${c.emoji} ${c.nombre}` : 'Sin categoría'} · ${t === 'gasto' ? 'de' : 'a'} ${cu}${negNombre ? ` · Negocio: ${negNombre}` : ''} · cambiar`;
        const aviso = $('[data-reg="aviso"]', form);
        if (aviso) aviso.hidden = !(ventasActivo && t === 'ingreso' && c?.id === 'cat-ventas');
      };
      let negTocado = false; // si la persona eligió el negocio a mano, cambiar la categoría ya no lo mueve
      const negDeCat = (t, catId) => negocioDeCategoria({ movimientos: d.movimientos, negocios: d.negocios, categoriaId: catId, tipo: t, ultimoNegocioId: ultimosUsados(d.movimientos, t)?.negocioId, explicitos: modulosEfectivos(d.ajustes, d) });
      // Vuelve a pintar categoría, cuenta y negocio según el tipo, sin tocar el valor escrito.
      let catBase = null; // la categoría que venía puesta, para volver a ella si se borra «¿En qué?»
      const pintarTipo = (t, pre = {}) => {
        const def = porDefecto(d, t);
        const cats = ordenarCategorias(d.categorias.filter((c) => c.tipo === t), primeras);
        const catId = cats.some((c) => c.id === pre.categoriaId) ? pre.categoriaId : def.categoriaId;
        catBase = def.categoriaId;
        montar($('[data-reg="cat"]', form), cats.length ? segmentado({ nombre: 'categoriaId', etiqueta: 'Categoría', valor: catId, opciones: cats.map((c) => ({ valor: c.id, texto: `${c.emoji} ${c.nombre}` })) }) : '');
        montar($('[data-reg="cuenta"]', form), selector({ nombre: 'cuentaId', etiqueta: t === 'gasto' ? 'Pagado desde' : 'Entra a', valor: vivaCuenta(pre.cuentaId) ? pre.cuentaId : def.cuentaId, opciones: cuentas, requerido: true }));
        const neg = $('[data-reg="neg"]', form);
        negTocado = negTocado && !!pre.negocioId;
        if (neg) montar(neg, selector({ nombre: 'negocioId', etiqueta: 'Negocio', valor: pre.negocioId || negDeCat(t, catId) || def.negocioId, opciones: d.negocios.map((n) => ({ valor: n.id, texto: n.nombre })) }));
        const b = $('[type="submit"]', form);
        if (b) b.textContent = t === 'gasto' ? 'Guardar gasto' : 'Guardar ingreso';
        // Cada pestaña muestra solo sus atajos: «Repetir gasto» en Ingreso confundía.
        el.querySelectorAll('[data-atajo]').forEach((x) => { x.hidden = x.dataset.tipo !== t; });
        const fila = el.querySelector('.p-anotar-atajos');
        if (fila) fila.hidden = !fila.querySelector('[data-atajo]:not([hidden])');
        actualizarLinea();
      };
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
          pintarTipo(t, { categoriaId: c.id, cuentaId: form.elements.cuentaId?.value, negocioId: form.elements.negocioId?.value });
          inpNueva.value = ''; filaNueva.hidden = true; abrirNueva.hidden = false;
          toast(`Listo: categoría «${c.nombre}»`);
        } catch (e) {
          console.error('Nueva categoría:', e?.message);
          toast('No se pudo crear la categoría. Intenta de nuevo', { tipo: 'error' });
        }
      };
      $('[data-reg="nuevacat-crear"]', form).addEventListener('click', crearCategoria);
      inpNueva.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); crearCategoria(); } });
      const r0 = form.querySelector(`[name="tipo"][value="${tipoIni}"]`); if (r0) r0.checked = true;
      pintarTipo(tipoIni, { categoriaId, cuentaId });
      // «¿En qué?»: «galletas» elige Gastos hormiga, salvo que la persona ya eligiera la categoría a mano.
      let catTocada = !!categoriaId;
      form.elements.nota?.addEventListener('input', (ev) => {
        if (catTocada || tipoActual() !== 'gasto') return;
        const id = categoriaEscrita(ev.target.value, d.categorias, catBase);
        const r = id && form.querySelector(`[name="categoriaId"][value="${id}"]`);
        if (!r || r.checked) return;
        r.checked = true;
        marcarChips(r);
        if (!negTocado && form.elements.negocioId) form.elements.negocioId.value = negDeCat('gasto', id);
        actualizarLinea();
      });
      form.addEventListener('change', (ev) => {
        const n = ev.target?.name;
        if (n === 'categoriaId') catTocada = true;
        if (n === 'tipo') pintarTipo(ev.target.value);
        else if (n === 'cuentaId') { const c = ev.target.closest('.campo'); c?.classList.remove('campo--error'); c?.querySelector('.campo__error')?.remove(); actualizarLinea(); }
        else if (n === 'categoriaId' || n === 'negocioId') {
          if (n === 'negocioId') negTocado = true;
          else if (!negTocado && form.elements.negocioId) form.elements.negocioId.value = negDeCat(tipoActual(), ev.target.value);
          actualizarLinea();
        }
      });
      form.addEventListener('input', (ev) => { if (ev.target?.name === 'valor' && eco) eco.textContent = textoEco(leerValor(ev.target.value)); });
      linea.addEventListener('click', () => { panel.hidden = !panel.hidden; linea.setAttribute('aria-expanded', String(!panel.hidden)); });
      $('[data-vender]', form)?.addEventListener('click', () => {
        cerrar();
        h.cerrada.then(() => pausa(60)).then(() => inventario.abrirVenta({})).catch((e) => console.error('Anotar:', e?.message));
      });
      setTimeout(() => form.elements.valor?.focus?.(), 80);

      const irACompra = () => { cerrar(); h.cerrada.then(() => pausa(60)).then(() => inventario.abrirCompra({})).catch((e) => console.error('Anotar:', e?.message)); };

      delegar(el, 'click', '[data-atajo]', async (ev, b) => {
        const a = lista[Number(b.dataset.atajo)];
        if (!a || b.disabled) return;
        b.disabled = true;
        try {
          const neg = a.negocioId || 'neg-personal';
          if (await esMercancia(d, { tipo: a.tipo, valor: a.valor, negocioId: neg })) { irACompra(); return; }
          let cid = a.cuentaId;
          if (a.tipo === 'gasto') { cid = await elegirCuenta({ cuentaId: a.cuentaId, valor: a.valor }); if (!cid) return; }
          const m = await store.crear('movimientos', {
            tipo: a.tipo, valor: a.valor, fecha: hoy(), cuentaId: cid, cuentaDestinoId: null,
            categoriaId: a.categoriaId, negocioId: neg, nota: '',
          });
          toast(`Anotado: ${textoAtajo(cat(a.categoriaId), a.valor)}`, { tipo: 'ok', duracion: 6000, accion: { texto: 'Deshacer', alTocar: async () => {
            try { await store.borrar('movimientos', m.id); toast('Listo, se deshizo', { tipo: 'ok' }); }
            catch (e) { console.error('Deshacer atajo:', e?.message); toast('No se pudo deshacer', { tipo: 'error' }); }
          } } });
          cerrar();
        } catch (e) { console.error('Atajo:', e?.message); toast('No se pudo anotar. Intenta de nuevo', { tipo: 'error' }); }
        finally { b.disabled = false; }
      });

      alEnviar(form, async (v) => {
        const t = v.tipo === 'ingreso' ? 'ingreso' : 'gasto';
        const errores = validarMovimiento(form, v, false);
        if (errores.cuentaId) panel.hidden = false;
        mostrarErrores(form, errores);
        if (Object.keys(errores).length) return;
        const neg = negocioAlGuardar(v.negocioId, null);
        if (await esMercancia(d, { tipo: t, valor: v.valor, negocioId: neg })) { irACompra(); return; }
        let cid = v.cuentaId;
        let yaEnSaldo = false;
        if (antesDeLaCuenta(cid, v.fecha)) {
          yaEnSaldo = await preguntarYaEnSaldo(cid, v.fecha);
          if (yaEnSaldo === null) return;
        }
        if (t === 'gasto' && !yaEnSaldo) {
          cid = await elegirCuenta({ cuentaId: v.cuentaId, valor: v.valor });
          if (!cid) return;
          if (form.elements.cuentaId) form.elements.cuentaId.value = cid;
          actualizarLinea();
        }
        await crearMovimiento({
          tipo: t, valor: v.valor, fecha: v.fecha, cuentaId: cid, cuentaDestinoId: null,
          categoriaId: v.categoriaId || null, negocioId: neg, nota: v.nota || '', ...(yaEnSaldo ? { yaEnSaldo } : {}),
        });
        cerrar();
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
const TITULO_NUEVO = { gasto: 'Nuevo gasto', ingreso: 'Nuevo ingreso', transferencia: 'Nueva transferencia' };

// T12: cuenta, negocio y categoría que la persona usó la última vez para ese tipo (si siguen vivas).
function porDefecto(d, tipo) {
  const u = ultimosUsados(d.movimientos, tipo) || {};
  const vivas = cuentasDeDiario(d.cuentas);
  const viva = (id) => !!id && vivas.some((c) => c.id === id);
  const cuentaId = viva(u.cuentaId) ? u.cuentaId : (vivas.find((c) => c.tipo === 'efectivo') || vivas[0])?.id || '';
  const categoriaId = categoriaPorDefecto({ ultimaCategoriaId: u.categoriaId, categorias: d.categorias, tipo, delOficio: categoriasOficio(d), excluir: categoriasDeFijos(d.recurrentes, tipo) });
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
  celebrar(campos.tipo === 'gasto' ? '¡Gasto registrado!' : campos.tipo === 'ingreso' ? '¡Ingreso registrado!' : '¡Transferencia hecha!');
  return m;
}

export async function abrirMovimiento({ tipo, id = null, cuentaId = null } = {}) {
  const editado = id ? store.obtener('movimientos', id) : null;
  if (id && !editado) { toast('No encontramos ese movimiento', { tipo: 'error' }); return null; }
  tipo = editado ? editado.tipo : tipo;
  if (!TITULOS[tipo]) return null;
  if (!(await asegurarCuenta())) return null;
  const d = store.datos();
  const cuentas = opcionesCuentas(d, { incluir: [editado?.cuentaId, editado?.cuentaDestinoId] });
  if (!editado && tipo === 'transferencia' && cuentas.length < 2) {
    toast('Para transferir necesitas al menos dos cuentas.', { tipo: 'info' });
    return null;
  }
  const hoyF = hoy();
  const def = porDefecto(d, tipo);
  const negocioIni = editado ? editado.negocioId || 'neg-personal' : def.negocioId;
  const cats = ordenarCategorias(d.categorias.filter((c) => c.tipo === tipo), categoriasOficio(d));
  const negocios = d.negocios.map((n) => ({ valor: n.id, texto: n.nombre }));
  const esTransf = tipo === 'transferencia';
  const origenPedido = !editado && esTransf && cuentas.some((c) => c.valor === cuentaId) ? cuentaId : null;
  const cuentaIni = editado?.cuentaId || origenPedido || def.cuentaId;
  const destinoIni = editado?.cuentaDestinoId || (def.destinoId && def.destinoId !== cuentaIni ? def.destinoId : cuentas.find((c) => c.valor !== cuentaIni)?.valor || '');

  return hojaForm({
    titulo: editado ? 'Editar ' + TITULOS[tipo].toLowerCase() : TITULO_NUEVO[tipo],
    contenido: html`
      <form class="pila" novalidate>
        ${campoDinero({ nombre: 'valor', etiqueta: 'Valor', valor: editado?.valor || null, requerido: true, attrs: { autofocus: true } })}
        ${esTransf ? '' : (cats.length ? segmentado({ nombre: 'categoriaId', etiqueta: 'Categoría', valor: editado?.categoriaId || def.categoriaId, opciones: cats.map((c) => ({ valor: c.id, texto: `${c.emoji} ${c.nombre}` })) }) : '')}
        ${selector({ nombre: 'cuentaId', etiqueta: esTransf ? 'De la cuenta' : tipo === 'gasto' ? 'Pagado desde' : 'Entra a', valor: cuentaIni, opciones: cuentas, requerido: true })}
        ${esTransf ? selector({ nombre: 'cuentaDestinoId', etiqueta: 'A la cuenta', valor: destinoIni, opciones: cuentas, requerido: true }) : ''}
        ${campoFecha({ nombre: 'fecha', etiqueta: 'Fecha', valor: editado?.fecha || hoyF, requerido: true })}
        ${esTransf || !mostrarNegocio(d, editado) ? '' : selector({ nombre: 'negocioId', etiqueta: 'Negocio', valor: negocioIni, opciones: negocios })}
        ${campoTexto({ nombre: 'nota', etiqueta: 'Nota (opcional)', valor: editado?.nota || '' })}
        ${boton(editado ? 'Guardar cambios' : 'Guardar', { tipo: 'submit', bloque: true })}
        ${editado ? boton('Borrar', { variante: 'peligro', bloque: true, attrs: { 'data-eliminar': '1' } }) : ''}
      </form>`,
  }, (el, cerrar) => {
    const form = $('form', el);
    form.addEventListener('change', (ev) => {
      if (ev.target?.name !== 'cuentaId') return;
      const c = ev.target.closest('.campo'); c?.classList.remove('campo--error'); c?.querySelector('.campo__error')?.remove();
    });
    $('[data-eliminar]', form)?.addEventListener('click', async () => {
      if (await confirmar({ titulo: 'Borrar', mensaje: `¿Borrar este movimiento de ${formatoPesos(editado.valor)}?`, aceptar: 'Borrar', peligro: true })) {
        const rec = editado.recurrenteId ? store.obtener('recurrentes', editado.recurrenteId) : null;
        const antes = rec?.proximaFecha;
        await store.borrar('movimientos', id);
        // V9: borrar el pago de un fijo lo deja otra vez pendiente.
        let aviso = 'Movimiento borrado';
        let devuelta = false;
        if (rec) {
          const f = fechaAlBorrarPago({ ...rec, proximaFecha: antes }, editado, store.datos().movimientos);
          if (f) { await store.actualizar('recurrentes', rec.id, { proximaFecha: f }); devuelta = true; aviso += '. El gasto fijo volvió a quedar pendiente'; }
          else aviso += '. Revisa la fecha del gasto fijo';
        }
        toast(aviso, { tipo: 'info', duracion: 6000, accion: { texto: 'Deshacer', alTocar: async () => {
          try {
            await store.actualizar('movimientos', id, { deleted: false });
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
          if (delta < 0 && nuevo < 0) lineas.push(`${hoy2.cuentas.find((c) => c.id === cid)?.nombre || 'La cuenta'} quedará en ${formatoPesos(nuevo)} con este cambio.`);
        }
        if (lineas.length && !(await confirmar({ titulo: 'No te alcanza', mensaje: lineas.join(' '), aceptar: 'Seguir igual', cancelar: 'Revisar' }))) {
          mostrarErrores(form, { cuentaId: 'Elige otra cuenta' });
          return;
        }
        await store.actualizar('movimientos', id, campos);
        toast('Cambios guardados', { tipo: 'ok' });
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
      : listaVacia({ icono: '🔍', titulo: 'Sin resultados' });
  };
  const elegido = await hojaForm({
    titulo: 'Cobro de cuota',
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
