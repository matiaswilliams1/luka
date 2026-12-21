// Hoja "+ Registrar" y formularios de gasto, ingreso y transferencia.
import * as store from '../data/store.js';
import { mostrarNegocio, negocioAlGuardar } from '../core/perfil.js';
import {
  html, $, delegar, montar, toast, abrirHoja, confirmar, celebrar, mostrarErrores,
  boton, fila, listaVacia, campoTexto, campoDinero, campoFecha, selector, segmentado,
} from '../ui/ui.js';
import { formatoPesos, formatoMiles, revisarPesos } from '../core/dinero.js';
import { ultimosUsados, atajosFrecuentes, cambiosDeSaldo } from '../core/anotar.js';
import { saldoCuenta } from '../core/capital.js';
import { confirmarSaldo } from '../ui/saldo.js';
import { esFechaValida, hoy } from '../core/fechas.js';
import { estadoPrestamo } from '../core/prestamos.js';
import { normalizarNombre } from '../core/nota.js';
import { hojaForm, alEnviar, opcionesCuentas, asegurarCuenta, iniciales } from './cuentas.js';
import { abrirFormCliente } from './clientes.js';
import { abrirPagar } from './prestamo-acciones.js';
import { entradasRegistrar, usaClientes } from '../modulos/registro.js';

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

// La hoja se arma con lo que declaran los módulos activos (más «Clientes» si algún módulo cobra a clientes).
function grupos() {
  const d = store.datos();
  const gs = entradasRegistrar(d).map(({ modulo, entradas }) => ({ id: modulo.id, titulo: modulo.nombre, entradas }));
  if (usaClientes(d)) gs.push({ id: 'clientes', titulo: 'Clientes', entradas: [{ clave: 'cliente', emoji: '🙋', texto: 'Nuevo cliente', abrir: () => abrirFormCliente() }] });
  return gs;
}

// Hoja «Anotar»: gasto o ingreso en 2-3 toques; lo demás (módulos) queda abajo en «Otras cosas para anotar».
export async function abrirRegistrar() {
  if (!(await asegurarCuenta())) return null;
  const d = store.datos();
  const hoyF = hoy();
  const cuentas = opcionesCuentas(d);
  const nombreCuenta = (id) => d.cuentas.find((c) => c.id === id)?.nombre || '';
  const cat = (id) => d.categorias.find((c) => c.id === id);
  const otros = grupos()
    .map((g) => (g.id === 'personal' ? { ...g, entradas: g.entradas.filter((a) => a.clave !== 'gasto' && a.clave !== 'ingreso') } : g))
    .filter((g) => g.entradas.length);
  const atajos = atajosFrecuentes(d.movimientos, { hoy: hoyF })
    .filter((a) => cuentas.some((c) => c.valor === a.cuentaId));
  const verNegocio = mostrarNegocio(d);
  const def0 = porDefecto(d, 'gasto');

  const h = abrirHoja({
    titulo: 'Anotar',
    contenido: html`<div class="pila">
      ${atajos.length ? html`<div class="p-anotar-atajos" aria-label="Lo que más repites">${atajos.map((a, i) => html`
        <button type="button" class="btn btn--secundario btn--chico p-anotar-atajo" data-atajo="${i}">${cat(a.categoriaId)?.emoji || '•'} ${cat(a.categoriaId)?.nombre || 'Otros'} · ${formatoPesos(a.valor)} · ${nombreCuenta(a.cuentaId)}</button>`)}</div>` : ''}
      <form class="pila p-anotar-form" novalidate>
        ${segmentado({ nombre: 'tipo', etiqueta: '', valor: 'gasto', opciones: [{ valor: 'gasto', texto: '💸 Gasto' }, { valor: 'ingreso', texto: '💰 Ingreso' }] })}
        ${campoDinero({ nombre: 'valor', etiqueta: 'Valor', requerido: true, attrs: { autofocus: true } })}
        <div data-reg="cat"></div>
        <div data-reg="cuenta"></div>
        ${verNegocio ? html`<div data-reg="neg"></div>` : ''}
        <details class="detalles"><summary>Más opciones</summary>
          <div class="detalles__cuerpo">
            ${campoFecha({ nombre: 'fecha', etiqueta: 'Fecha', valor: hoyF, requerido: true })}
            ${campoTexto({ nombre: 'nota', etiqueta: 'Nota (opcional)' })}
          </div>
        </details>
        <div class="p-anotar-guardar">${boton('Guardar gasto', { tipo: 'submit', bloque: true })}</div>
      </form>
      ${otros.length ? html`<h3 class="seccion-titulo">Otras cosas para anotar</h3>
        ${otros.map((g) => html`<section class="pila pila--chica">
          ${otros.length > 1 ? html`<h3 class="seccion-titulo">${g.titulo}</h3>` : ''}
          <div class="p-registrar">${g.entradas.map((a) => html`
            <button type="button" class="p-registrar-btn" data-accion="${g.id}:${a.clave}">
              <span class="p-registrar-emoji" aria-hidden="true">${a.emoji}</span>
              <span>${a.texto}</span>
            </button>`)}</div>
        </section>`)}` : ''}
    </div>`,
    alAbrir: (el, cerrar) => {
      const form = $('form', el);
      const tipoActual = () => form.querySelector('[name="tipo"]:checked')?.value || 'gasto';
      // Vuelve a pintar categoría, cuenta y negocio según el tipo, sin tocar el valor escrito.
      const pintarTipo = (tipo, pre = {}) => {
        const def = tipo === 'gasto' ? def0 : porDefecto(d, tipo);
        const cats = d.categorias.filter((c) => c.tipo === tipo);
        montar($('[data-reg="cat"]', form), cats.length ? segmentado({ nombre: 'categoriaId', etiqueta: 'Categoría', valor: pre.categoriaId || def.categoriaId, opciones: cats.map((c) => ({ valor: c.id, texto: `${c.emoji} ${c.nombre}` })) }) : '');
        montar($('[data-reg="cuenta"]', form), selector({ nombre: 'cuentaId', etiqueta: tipo === 'gasto' ? 'Pagado desde' : 'Entra a', valor: pre.cuentaId || def.cuentaId, opciones: cuentas, requerido: true }));
        const neg = $('[data-reg="neg"]', form);
        if (neg) montar(neg, selector({ nombre: 'negocioId', etiqueta: 'Negocio', valor: pre.negocioId || def.negocioId, opciones: d.negocios.map((n) => ({ valor: n.id, texto: n.nombre })) }));
        const b = $('[type="submit"]', form);
        if (b) b.textContent = tipo === 'gasto' ? 'Guardar gasto' : 'Guardar ingreso';
      };
      pintarTipo('gasto');
      form.addEventListener('change', (ev) => { if (ev.target?.name === 'tipo') pintarTipo(ev.target.value); });

      delegar(el, 'click', '[data-atajo]', async (ev, b) => {
        const a = atajos[Number(b.dataset.atajo)];
        if (!a || b.disabled) return;
        b.disabled = true;
        try {
          if (a.tipo === 'gasto' && !(await confirmarSaldo({ cuentaId: a.cuentaId, valor: a.valor }))) {
            const r = form.querySelector(`[name="tipo"][value="${a.tipo}"]`); if (r) r.checked = true;
            pintarTipo(a.tipo, a);
            form.elements.valor.value = formatoMiles(a.valor);
            mostrarErrores(form, { cuentaId: 'Elige otra cuenta' });
            return;
          }
          const m = await store.crear('movimientos', {
            tipo: a.tipo, valor: a.valor, fecha: hoy(), cuentaId: a.cuentaId, cuentaDestinoId: null,
            categoriaId: a.categoriaId, negocioId: a.negocioId || 'neg-personal', nota: '',
          });
          toast(`Anotado: ${cat(a.categoriaId)?.nombre || 'Otros'} ${formatoPesos(a.valor)}`, { tipo: 'ok', duracion: 6000, accion: { texto: 'Deshacer', alTocar: async () => {
            try { await store.borrar('movimientos', m.id); toast('Listo, se deshizo', { tipo: 'ok' }); }
            catch (e) { console.error('Deshacer atajo:', e?.message); toast('No se pudo deshacer', { tipo: 'error' }); }
          } } });
          cerrar();
        } catch (e) { console.error('Atajo:', e?.message); toast('No se pudo anotar. Intenta de nuevo', { tipo: 'error' }); }
        finally { b.disabled = false; }
      });

      alEnviar(form, async (v) => {
        const tipo = v.tipo === 'ingreso' ? 'ingreso' : 'gasto';
        const errores = validarMovimiento(form, v, false);
        mostrarErrores(form, errores);
        if (Object.keys(errores).length) return;
        if (tipo === 'gasto' && !(await confirmarSaldo({ cuentaId: v.cuentaId, valor: v.valor }))) {
          mostrarErrores(form, { cuentaId: 'Elige otra cuenta' });
          return;
        }
        await crearMovimiento({
          tipo, valor: v.valor, fecha: v.fecha, cuentaId: v.cuentaId, cuentaDestinoId: null,
          categoriaId: v.categoriaId || null, negocioId: negocioAlGuardar(v.negocioId, null), nota: v.nota || '',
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
  const vivas = d.cuentas.filter((c) => !c.archivada);
  const viva = (id) => !!id && vivas.some((c) => c.id === id);
  const cuentaId = viva(u.cuentaId) ? u.cuentaId : (vivas.find((c) => c.tipo === 'efectivo') || vivas[0])?.id || '';
  const cats = d.categorias.filter((c) => c.tipo === tipo);
  const otros = tipo === 'gasto' ? 'cat-otros-gasto' : 'cat-otros-ingreso';
  const categoriaId = cats.some((c) => c.id === u.categoriaId) ? u.categoriaId : (cats.find((c) => c.id === otros) || cats[0])?.id || null;
  const negocioId = d.negocios.some((n) => n.id === u.negocioId) ? u.negocioId : 'neg-personal';
  const destinoId = viva(u.cuentaDestinoId) && u.cuentaDestinoId !== cuentaId ? u.cuentaDestinoId : vivas.find((c) => c.id !== cuentaId)?.id || '';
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

export async function abrirMovimiento({ tipo, id = null } = {}) {
  const editado = id ? store.obtener('movimientos', id) : null;
  if (id && !editado) { toast('No encontramos ese movimiento', { tipo: 'error' }); return null; }
  tipo = editado ? editado.tipo : tipo;
  if (!TITULOS[tipo]) return null;
  if (!(await asegurarCuenta())) return null;
  const d = store.datos();
  const cuentas = opcionesCuentas(d);
  if (tipo === 'transferencia' && cuentas.length < 2) {
    toast('Para transferir necesitas al menos dos cuentas.', { tipo: 'info' });
    return null;
  }
  const hoyF = hoy();
  const def = porDefecto(d, tipo);
  const negocioIni = editado ? editado.negocioId || 'neg-personal' : def.negocioId;
  const cats = d.categorias.filter((c) => c.tipo === tipo);
  const negocios = d.negocios.map((n) => ({ valor: n.id, texto: n.nombre }));
  const cuentaIni = editado?.cuentaId || def.cuentaId;
  const destinoIni = editado?.cuentaDestinoId || def.destinoId;
  const esTransf = tipo === 'transferencia';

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
    $('[data-eliminar]', form)?.addEventListener('click', async () => {
      if (await confirmar({ titulo: 'Borrar', mensaje: `¿Borrar este movimiento de ${formatoPesos(editado.valor)}?`, aceptar: 'Borrar', peligro: true })) {
        await store.borrar('movimientos', id);
        toast('Movimiento borrado', { tipo: 'info', duracion: 6000, accion: { texto: 'Deshacer', alTocar: async () => {
          try { await store.actualizar('movimientos', id, { deleted: false }); toast('Listo, se deshizo', { tipo: 'ok' }); }
          catch (e) { console.error('Deshacer borrado:', e?.message); toast('No se pudo deshacer', { tipo: 'error' }); }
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
        if (tipo !== 'ingreso' && !(await confirmarSaldo({ cuentaId: v.cuentaId, valor }))) {
          mostrarErrores(form, { cuentaId: 'Elige otra cuenta' });
          return;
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
        subtitulo: est.diasAtraso > 0 ? `${est.diasAtraso} día${est.diasAtraso === 1 ? '' : 's'} de atraso` : 'Al día',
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
