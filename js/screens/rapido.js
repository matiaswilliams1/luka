// Venta rápida y servicio rápido: valor, un toque en la cuenta y queda guardado. La hoja sigue abierta para el siguiente.
import * as store from '../data/store.js';
import { html, $, delegar, montar, toast, boton, campoTexto, campoDinero, segmentado, marcarChips } from '../ui/ui.js';
import { formatoPesos, formatoMiles, revisarPesos } from '../core/dinero.js';
import { hoy } from '../core/fechas.js';
import { cuentasDeDiario, hechoHoy } from '../core/anotar.js';
import { masVendidos } from '../core/inventario.js';
import { validarPartes, valorParte } from '../core/equipo.js';
import { validarServicioPrestado } from '../core/servicios.js';
import { hojaForm, asegurarCuenta, mostrarErroresSeguro, pausa } from './cuentas.js';
import { guardarVentaContado, abrirVenta } from './inventario.js';
import { abrirFiadoRapido } from './fiado.js';
import { ofrecerRepartir } from './repartir.js';

const propios = (d) => d.negocios.filter((n) => !n.deleted && n.id !== 'neg-personal' && n.id !== 'neg-prestamos');
const negocioDe = (d, propio) => (propios(d).find((n) => n.id === propio) || propios(d)[0])?.id || 'neg-personal';

export async function abrirRapido({ modo = 'venta' } = {}) {
  if (!(await asegurarCuenta())) return null;
  const servicio = modo === 'servicio';
  const d = store.datos();
  const cuentas = cuentasDeDiario(d.cuentas).slice(0, 4);
  const catalogo = servicio ? d.servicios.filter((s) => !s.archivado).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')) : [];
  const equipo = servicio ? (d.equipo || []).filter((p) => !p.archivado) : [];
  const lineas = new Map(); // productoId → unidades
  const top = servicio ? [] : masVendidos(d, hoy()); // fijo mientras la hoja esté abierta: un botón no cambia de sitio bajo el dedo
  let elegido = null; // servicio del catálogo
  let ultimo = null; // { deshacer }
  let ocupado = false;
  let guardado = 0; // hora del último guardado: el segundo toque de un doble toque no es un error
  let ofrecido = null; // servicio recién cobrado, para «¿Repartir esa plata?»
  let despues = null; // lo que se abre al cerrar (fiado)

  await hojaForm({
    titulo: servicio ? 'Nuevo trabajo' : 'Venta rápida',
    contenido: html`
      <form class="pila p-rapido" novalidate>
        <div class="p-rapido-van" data-reg="van" aria-live="polite"></div>
        ${campoDinero({ nombre: 'valor', etiqueta: 'Valor', valor: null, requerido: true })}
        ${servicio ? html`
          ${catalogo.length ? html`<div class="p-rapido-botones">${catalogo.map((s) => boton(`${s.nombre}${s.precio ? ` · ${formatoPesos(s.precio)}` : ''}`, { variante: 'secundario', attrs: { 'data-servicio': s.id } }))}</div>` : ''}
          ${campoTexto({ nombre: 'descripcion', etiqueta: '¿Qué hiciste? (opcional)', placeholder: 'Ej. corte, consulta, arreglo', attrs: { maxlength: '80', autocomplete: 'off' } })}
          ${equipo.length ? html`${segmentado({ nombre: 'quien', etiqueta: '¿Quién lo hizo?', valor: '', opciones: [{ valor: '', texto: 'Yo' }, ...equipo.map((p) => ({ valor: p.id, texto: p.nombre }))] })}
          <div class="pila pila--chica" data-reg="parte" hidden>
            ${campoTexto({ nombre: 'porcentaje', etiqueta: 'Su parte (%)', tipo: 'number', attrs: { min: '1', max: '100', step: 'any', inputmode: 'decimal' } })}
            <p class="texto-2" data-reg="reparto" aria-live="polite"></p>
          </div>` : ''}` : html`<div class="pila pila--chica" data-reg="productos"></div>`}
        <div class="p-rapido-pie">
          <p class="texto-2">${servicio ? 'Me pagaron en:' : 'Toca cómo te pagaron para guardar'}</p>
          <div class="p-rapido-botones">
            ${cuentas.map((c) => boton(c.nombre, { variante: 'cobra', attrs: { 'data-cuenta': c.id } }))}
            ${servicio ? '' : boton('Fiado', { variante: 'secundario', attrs: { 'data-fiado': '1' } })}
          </div>
        </div>
      </form>`,
  }, (el, cerrar) => {
    const form = $('form', el);
    const campo = form.elements.valor;
    const valor = () => Math.max(0, revisarPesos(campo.value).valor || 0);
    const poner = (n) => { campo.value = n ? formatoMiles(n) : ''; };
    form.addEventListener('submit', (ev) => ev.preventDefault());

    const pintarVan = () => {
      const { veces, total } = hechoHoy(store.datos(), hoy(), modo);
      const cosa = servicio ? (veces === 1 ? 'servicio' : 'servicios') : (veces === 1 ? 'venta' : 'ventas');
      montar($('[data-reg="van"]', form), veces ? html`<strong>${veces === 1 ? 'Va' : 'Van'} ${veces} ${cosa} hoy · ${formatoPesos(total)}</strong>
        ${ultimo ? boton('Deshacer', { variante: 'texto', chico: true, attrs: { 'data-deshacer': '1' } }) : ''}` : '');
    };
    // Con productos el valor es la suma de sus precios; la rebaja se pone en la venta completa.
    const pintarProductos = () => {
      if (servicio) return;
      campo.readOnly = lineas.size > 0;
      montar($('[data-reg="productos"]', form), html`
        ${top.length ? html`<p class="seccion-titulo">${top.some((t) => t.unidades) ? 'Lo que más vendes' : 'Tus productos'}</p>
        <div class="p-rapido-lista">${top.map(({ producto: p }) => { const u = lineas.get(p.id) || 0; return html`<div class="p-rapido-linea${u ? ' p-rapido-linea--on' : ''}">
          ${boton(html`<span>${p.nombre}</span><span>${formatoPesos(p.precio)}</span>`, { variante: 'secundario', attrs: { 'data-mas': p.id, 'aria-label': `${p.nombre}, ${formatoPesos(p.precio)}${u ? `. Llevas ${u}` : ''}` } })}
          <strong aria-hidden="true">${u ? `× ${u}` : ''}</strong>
          ${boton('−', { variante: 'secundario', attrs: { 'data-menos': p.id, 'aria-label': `Quitar una de ${p.nombre}` } })}
        </div>`; })}</div>` : ''}
        ${lineas.size ? boton('¿Con rebaja? Cambiar el valor', { variante: 'texto', chico: true, attrs: { 'data-rebaja': '1' } }) : ''}`);
    };
    const sucia = () => form.dispatchEvent(new CustomEvent('hoja:sucia', { bubbles: true }));
    const cambiarUnidades = (id, delta) => {
      sucia();
      const u = (lineas.get(id) || 0) + delta;
      if (u > 0) lineas.set(id, u); else lineas.delete(id);
      poner([...lineas].reduce((s, [pid, n]) => s + n * (store.obtener('productos', pid)?.precio || 0), 0));
      pintarProductos();
    };
    delegar(el, 'click', '[data-mas]', (ev, b) => cambiarUnidades(b.dataset.mas, 1));
    delegar(el, 'click', '[data-menos]', (ev, b) => cambiarUnidades(b.dataset.menos, -1));

    // ---------- Servicio ----------
    const quien = () => equipo.find((p) => p.id === form.querySelector('[name="quien"]:checked')?.value) || null;
    const pintarReparto = () => {
      const p = quien();
      const caja = $('[data-reg="parte"]', form);
      if (!caja) return;
      caja.hidden = !p;
      const pct = Number(form.elements.porcentaje.value);
      const parte = valorParte(valor(), pct);
      $('[data-reg="reparto"]', form).textContent = p && valor() && pct > 0 && pct <= 100 ? `A ${p.nombre} ${formatoPesos(parte)} · te quedan ${formatoPesos(valor() - parte)}` : '';
    };
    delegar(el, 'click', '[data-servicio]', (ev, b) => {
      sucia();
      elegido = catalogo.find((s) => s.id === b.dataset.servicio);
      if (elegido.precio) poner(elegido.precio);
      form.elements.descripcion.value = elegido.nombre;
      pintarReparto();
    });
    if (servicio) {
      form.addEventListener('input', pintarReparto);
      form.addEventListener('change', (ev) => {
        if (ev.target.name !== 'quien') return;
        marcarChips(ev.target);
        form.elements.porcentaje.value = quien()?.porcentaje ?? '';
        pintarReparto();
      });
    }

    // ---------- Guardar ----------
    const limpiar = () => {
      lineas.clear(); elegido = null; poner(0);
      mostrarErroresSeguro(form, {});
      if (servicio) {
        form.elements.descripcion.value = '';
        const yo = form.querySelector('[name="quien"][value=""]');
        if (yo) { yo.checked = true; marcarChips(yo); }
        pintarReparto();
      }
      pintarProductos();
      form.dispatchEvent(new CustomEvent('hoja:limpia', { bubbles: true }));
    };
    const guardarServicio = async (cuentaId) => {
      const p = quien();
      const partes = p ? [{ equipoId: p.id, porcentaje: Number(form.elements.porcentaje.value) }] : [];
      const datos = store.datos();
      const otros = datos.negocios.filter((n) => !n.deleted && n.id !== 'neg-personal');
      const s = {
        servicioId: elegido?.id || null, descripcion: form.elements.descripcion.value.trim() || 'Servicio', clienteId: null, valor: valor(), fecha: hoy(),
        negocioId: elegido?.negocioId || (otros.find((n) => n.id === 'neg-servicios') || otros.find((n) => /servicio|honorario/i.test(n.nombre)) || (otros.length === 1 ? otros[0] : null))?.id || 'neg-personal',
        categoriaId: elegido?.categoriaId || 'cat-honorarios', estado: 'cobrado', fechaVence: null, fechaCobro: hoy(), cuentaId, recurrenteId: null, nota: '',
        ...(partes.length ? { partes } : {}),
      };
      const errores = { ...validarServicioPrestado(s).errores };
      const malas = validarPartes(partes);
      if (malas) errores.porcentaje = malas;
      mostrarErroresSeguro(form, errores);
      if (Object.keys(errores).length) return null;
      const g = await store.crear('serviciosPrestados', s);
      ofrecido = { col: 'serviciosPrestados', id: g.id };
      return () => store.borrar('serviciosPrestados', g.id);
    };
    const guardarVenta = async (cuentaId) => {
      if (lineas.size) {
        const r = await guardarVentaContado({ lineas: [...lineas].map(([productoId, unidades]) => ({ productoId, unidades, valor: unidades * (store.obtener('productos', productoId)?.precio || 0) })), cuentaId, fecha: hoy() });
        if (!r.ok) { toast(r.error, { tipo: 'error' }); return null; }
        return r.deshacer;
      }
      if (!valor()) { mostrarErroresSeguro(form, { valor: 'Escribe un valor mayor que cero' }); return null; }
      const m = await store.crear('movimientos', { tipo: 'ingreso', valor: valor(), fecha: hoy(), cuentaId, cuentaDestinoId: null, categoriaId: 'cat-ventas', negocioId: negocioDe(store.datos(), 'neg-compraventa'), nota: '' });
      return () => store.borrar('movimientos', m.id);
    };
    delegar(el, 'click', '[data-cuenta]', async (ev, b) => {
      if (ocupado || (!valor() && Date.now() - guardado < 1000)) return;
      ocupado = true;
      try {
        const total = valor();
        const deshacer = await (servicio ? guardarServicio : guardarVenta)(b.dataset.cuenta);
        if (deshacer) {
          ultimo = { deshacer };
          guardado = Date.now();
          limpiar();
          pintarVan();
          toast(`Guardado: ${formatoPesos(total)} a ${store.obtener('cuentas', b.dataset.cuenta)?.nombre}`, { tipo: 'ok', duracion: 2000 });
          if (ofrecido) { ofrecerRepartir(ofrecido); ofrecido = null; }
          form.closest('.hoja__cuerpo')?.scrollTo(0, 0);
        }
      } catch (e) { console.error('Rápido:', e?.message); toast('No se pudo guardar. Intenta de nuevo', { tipo: 'error' }); }
      finally { ocupado = false; }
    });
    delegar(el, 'click', '[data-deshacer]', async (ev, b) => {
      if (!ultimo || b.disabled) return;
      b.disabled = true;
      try { await ultimo.deshacer(); ultimo = null; pintarVan(); pintarProductos(); toast('Listo, se deshizo', { tipo: 'ok' }); }
      catch (e) { console.error('Deshacer:', e?.message); b.disabled = false; toast('No se pudo deshacer', { tipo: 'error' }); }
    });
    const llevar = () => [...lineas].map(([productoId, unidades]) => ({ productoId, unidades }));
    delegar(el, 'click', '[data-rebaja]', () => { const elegidos = llevar(); despues = () => abrirVenta({ elegidos }); cerrar(null); });
    $('[data-fiado]', form)?.addEventListener('click', () => {
      const elegidos = llevar();
      const escrito = valor() || null;
      despues = elegidos.length ? () => abrirVenta({ elegidos, cobro: 'fiado' }) : () => abrirFiadoRapido({ valor: escrito });
      cerrar(null);
    });

    pintarVan();
    pintarProductos();
    if (!servicio && !top.length) setTimeout(() => campo.focus(), 80);
  });
  if (despues) { await pausa(60); await despues(); }
  return null;
}
