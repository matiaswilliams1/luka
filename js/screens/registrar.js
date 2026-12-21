// Hoja "+ Registrar" y formularios de gasto, ingreso y transferencia.
import * as store from '../data/store.js';
import {
  html, $, delegar, montar, toast, abrirHoja, confirmar, celebrar, mostrarErrores,
  boton, fila, listaVacia, campoTexto, campoDinero, campoFecha, selector, segmentado,
} from '../ui/ui.js';
import { formatoPesos, revisarPesos } from '../core/dinero.js';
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

export function abrirRegistrar() {
  const gs = grupos();
  const h = abrirHoja({
    titulo: 'Registrar',
    contenido: html`<div class="pila">${gs.map((g) => html`
      <section class="pila pila--chica">
        ${gs.length > 1 ? html`<h3 class="seccion-titulo">${g.titulo}</h3>` : ''}
        <div class="p-registrar">${g.entradas.map((a) => html`
          <button type="button" class="p-registrar-btn" data-accion="${g.id}:${a.clave}">
            <span class="p-registrar-emoji" aria-hidden="true">${a.emoji}</span>
            <span>${a.texto}</span>
          </button>`)}</div>
      </section>`)}</div>`,
    alAbrir: (el, cerrar) => {
      delegar(el, 'click', '[data-accion]', (ev, b) => {
        const [gid, clave] = b.dataset.accion.split(':');
        const a = gs.find((g) => g.id === gid)?.entradas.find((x) => x.clave === clave);
        cerrar();
        // Se espera a que la hoja termine de cerrarse antes de abrir la siguiente.
        h.cerrada.then(() => pausa(60)).then(() => a?.abrir()).catch((e) => console.error('Registrar:', e?.message));
      });
    },
  });
}

// ---------- Gasto, ingreso y transferencia ----------

const TITULOS = { gasto: 'Gasto', ingreso: 'Ingreso', transferencia: 'Transferencia' };
const TITULO_NUEVO = { gasto: 'Nuevo gasto', ingreso: 'Nuevo ingreso', transferencia: 'Nueva transferencia' };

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
  // Negocio sugerido: el del último movimiento del mismo tipo (si sigue vivo); si no, Personal.
  const ultimoMov = d.movimientos.filter((m) => m.tipo === tipo).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0];
  const negocioIni = editado ? editado.negocioId || 'neg-personal' : (ultimoMov && d.negocios.some((n) => n.id === ultimoMov.negocioId) ? ultimoMov.negocioId : 'neg-personal');
  const cats = d.categorias.filter((c) => c.tipo === tipo);
  const negocios = d.negocios.map((n) => ({ valor: n.id, texto: n.nombre }));
  const cuentaIni = editado?.cuentaId || (d.cuentas.find((c) => !c.archivada && c.tipo === 'efectivo') || d.cuentas.find((c) => !c.archivada)).id;
  const destinoIni = editado?.cuentaDestinoId || (cuentas.find((c) => c.valor !== cuentaIni) || {}).valor || '';
  const esTransf = tipo === 'transferencia';

  return hojaForm({
    titulo: editado ? 'Editar ' + TITULOS[tipo].toLowerCase() : TITULO_NUEVO[tipo],
    contenido: html`
      <form class="pila" novalidate>
        ${campoDinero({ nombre: 'valor', etiqueta: 'Valor', valor: editado?.valor || null, requerido: true })}
        ${esTransf ? '' : (cats.length ? segmentado({ nombre: 'categoriaId', etiqueta: 'Categoría', valor: editado?.categoriaId || (cats.find((c) => c.id === (tipo === 'gasto' ? 'cat-otros-gasto' : 'cat-otros-ingreso')) || cats[0]).id, opciones: cats.map((c) => ({ valor: c.id, texto: `${c.emoji} ${c.nombre}` })) }) : '')}
        ${selector({ nombre: 'cuentaId', etiqueta: esTransf ? 'De la cuenta' : tipo === 'gasto' ? 'Pagado desde' : 'Entra a', valor: cuentaIni, opciones: cuentas, requerido: true })}
        ${esTransf ? selector({ nombre: 'cuentaDestinoId', etiqueta: 'A la cuenta', valor: destinoIni, opciones: cuentas, requerido: true }) : ''}
        ${campoFecha({ nombre: 'fecha', etiqueta: 'Fecha', valor: editado?.fecha || hoyF, requerido: true })}
        ${esTransf ? '' : selector({ nombre: 'negocioId', etiqueta: 'Negocio', valor: negocioIni, opciones: negocios })}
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
      const errores = {};
      const valor = Number.isInteger(v.valor) ? v.valor : 0;
      if (valor < 1) errores.valor = revisarPesos(form.elements.valor.value).aviso || 'Escribe un valor mayor que cero';
      if (!v.cuentaId) errores.cuentaId = 'Elige una cuenta';
      if (esTransf) {
        if (!v.cuentaDestinoId) errores.cuentaDestinoId = 'Elige la cuenta de destino';
        else if (v.cuentaDestinoId === v.cuentaId) errores.cuentaDestinoId = 'Elige una cuenta distinta a la de origen';
      }
      if (!esFechaValida(v.fecha)) errores.fecha = 'Elige una fecha válida';
      mostrarErrores(form, errores);
      if (Object.keys(errores).length) return;
      if (tipo !== 'ingreso') {
        const mismaCuenta = editado && editado.cuentaId === v.cuentaId && editado.tipo !== 'ingreso';
        if (!(await confirmarSaldo({ cuentaId: v.cuentaId, valor, anterior: mismaCuenta ? editado.valor : 0 }))) {
          mostrarErrores(form, { cuentaId: 'Elige otra cuenta' });
          return;
        }
      }
      const campos = {
        tipo, valor, fecha: v.fecha, cuentaId: v.cuentaId,
        cuentaDestinoId: esTransf ? v.cuentaDestinoId : null,
        categoriaId: esTransf ? null : (v.categoriaId || null),
        negocioId: esTransf ? (editado?.negocioId || 'neg-personal') : (v.negocioId || 'neg-personal'),
        nota: v.nota || '',
      };
      if (editado) {
        await store.actualizar('movimientos', id, campos);
        toast('Cambios guardados', { tipo: 'ok' });
        cerrar(id);
      } else {
        const m = await store.crear('movimientos', campos);
        celebrar(tipo === 'gasto' ? '¡Gasto registrado!' : tipo === 'ingreso' ? '¡Ingreso registrado!' : '¡Transferencia hecha!');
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
