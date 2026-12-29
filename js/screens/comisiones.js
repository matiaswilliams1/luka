// Comisiones: lo que gano por referir o intermediar; por cobrar y cobradas.
import * as store from '../data/store.js';
import { mostrarNegocio, negocioAlGuardar } from '../core/perfil.js';
import {
  html, $, toast, confirmar, boton, cifra, etiqueta, fila, listaVacia,
  campoTexto, campoDinero, campoFecha, selector, segmentado, icono,
} from '../ui/ui.js';
import { registrarPantalla } from '../ui/router.js';
import { ayuda } from '../ui/ayuda.js';
import { formatoPesos, formatoMiles, leerPesos } from '../core/dinero.js';
import { formatoFecha, diasEntre, hoy, sumarDias, formatoRelativo, conEl } from '../core/fechas.js';
import { calcularComision, validarComision, cobrarComision, porCobrar } from '../core/comisiones.js';
import { pintar, hojaForm, alEnviar, mostrarErroresSeguro, opcionesCuentas, asegurarCuenta } from './cuentas.js';
import { cuentaPorDefecto, opcionesClientes, conectarNuevoCliente } from './inventario.js';
import { valorParte, adelantoAlBorrar } from '../core/equipo.js';
import { efectoBorrarCobro } from '../core/servicios.js';
import { seccionPartes, conectarPartes } from './equipo.js';
import { avisarCobro } from './repartir.js';

registrarPantalla('comisiones', { titulo: 'Comisiones', pestaña: 'comisiones', atras: 'ajustes', render: renderComisiones });

const decimal = (s) => { const n = parseFloat(String(s ?? '').replace(',', '.')); return Number.isFinite(n) ? n : null; };
const negocioIni = (d) => (['neg-comisiones', 'neg-personal'].map((i) => d.negocios.find((n) => n.id === i)).find(Boolean) || d.negocios[0] || { id: 'neg-personal' }).id;

const tuParte = (c) => (c.partes?.length ? `Tu parte ${formatoPesos(c.valor - c.partes.reduce((n, p) => n + valorParte(c.valor, p.porcentaje), 0))}` : '');

function textoVence(c, hoyF) {
  if (!c.fechaVence) return 'Sin fecha de cobro';
  if (c.fechaVence < hoyF) { const n = diasEntre(c.fechaVence, hoyF); return `Vencida hace ${n} día${n === 1 ? '' : 's'}`; }
  return `Vence ${formatoRelativo(c.fechaVence, hoyF)}`;
}

function renderComisiones(cont) {
  const d = store.datos();
  const hoyF = hoy();
  const pc = porCobrar(d);
  const cobradas = d.comisiones.filter((c) => c.estado === 'cobrada').sort((a, b) => String(b.fechaCobro).localeCompare(String(a.fechaCobro))).slice(0, 20);
  const mes = hoyF.slice(0, 7);
  const ganadoMes = d.comisiones.filter((c) => c.fecha.slice(0, 7) === mes).reduce((s, c) => s + c.valor, 0);
  const cobradoTotal = d.comisiones.filter((c) => c.estado === 'cobrada').reduce((s, c) => s + c.valor, 0);

  pintar(cont, html`
    <div class="pila pila--grande">
      ${d.comisiones.length ? html`<div class="tarjeta tarjeta--luka">
        <div class="ng-hero-titulo">Comisiones por cobrar ${ayuda('comision')}</div>
        ${cifra(pc.total, { tam: 'xl' })}
        <div class="ng-stats">
          <div class="ng-stat"><div class="ng-stat__valor">${pc.lista.length}</div><div class="ng-stat__rotulo">por cobrar</div></div>
          <div class="ng-stat"><div class="ng-stat__valor">${formatoPesos(ganadoMes)}</div><div class="ng-stat__rotulo">ganado este mes</div></div>
          <div class="ng-stat"><div class="ng-stat__valor">${formatoPesos(cobradoTotal)}</div><div class="ng-stat__rotulo">ya cobrado</div></div>
        </div>
      </div>` : ''}
      ${boton('Nueva comisión', { bloque: true, icono: 'mas', attrs: { 'data-accion': 'nueva' } })}

      <div class="pila pila--chica">
        <div class="seccion-titulo">Por cobrar</div>
        ${pc.lista.length ? html`<div class="pila pila--chica">${pc.lista.map((c) => {
          const venc = c.fechaVence && c.fechaVence < hoyF;
          return html`<div class="ng-item${venc ? ' ng-item--vencido' : ''}">
            <div class="ng-item__cuerpo" role="button" tabindex="0" data-accion="editar" data-id="${c.id}">
              <div class="ng-item__titulo">${c.descripcion}</div>
              <div class="ng-item__sub">${c.deQuien ? `${c.deQuien} · ` : ''}<span class="${venc ? 'ng-item__sub--rojo' : ''}">${textoVence(c, hoyF)}</span>${tuParte(c) ? ` · ${tuParte(c)}` : ''}</div>
            </div>
            <div class="ng-item__der">${cifra(c.valor, { tam: 's' })}${boton('Me pagó', { variante: 'cobra', chico: true, attrs: { 'data-accion': 'cobrada', 'data-id': c.id } })}</div>
          </div>`;
        })}</div>` : listaVacia({ icono: 'comision', titulo: 'No tienes comisiones por cobrar', texto: 'Anota lo que ganas por referir o intermediar y toca «Me pagó» cuando te paguen.' })}
      </div>

      ${cobradas.length ? html`<div class="pila pila--chica">
        <div class="seccion-titulo">Cobradas</div>
        <div class="lista">${cobradas.map((c) => fila({
          titulo: c.descripcion, subtitulo: [c.deQuien, `cobrada ${conEl(c.fechaCobro)}`, tuParte(c)].filter(Boolean).join(' · '),
          derecha: html`<div class="derecha">${cifra(c.valor, { tam: 's' })}<div>${etiqueta('Cobrada', 'ok')}</div></div>`,
          avatar: icono('check'), attrs: { 'data-accion': 'editar', 'data-id': c.id },
        }))}</div>
      </div>` : ''}
    </div>`, {
    nueva: () => abrirFormComision(),
    editar: (el) => abrirFormComision({ id: el.dataset.id }),
    cobrada: (el) => cobrarUna(el.dataset.id),
  });
}

/** Cobra con un toque: la plata entra a la cuenta de efectivo (o la primera). Lo usan la pantalla y «Hoy». */
export async function cobrarUna(id) {
  const c = store.obtener('comisiones', id);
  if (!c || c.estado === 'cobrada') return null;
  let cuentaId = cuentaPorDefecto();
  if (!cuentaId) { if (!(await asegurarCuenta())) return null; cuentaId = cuentaPorDefecto(); }
  const antes = { estado: c.estado, cuentaId: c.cuentaId, fechaCobro: c.fechaCobro };
  await store.actualizar('comisiones', id, cobrarComision(c, { cuentaId, fecha: hoy() }));
  avisarCobro({ mensaje: `¡Comisión cobrada! ${formatoPesos(c.valor)}`, origen: { col: 'comisiones', id }, deshacer: () => store.actualizar('comisiones', id, antes) });
  return id;
}

export async function abrirFormComision({ id = null } = {}) {
  const c = id ? store.obtener('comisiones', id) : null;
  if (id && !c) { toast('No encontramos esa comisión', { tipo: 'error' }); return null; }
  if (!c && !cuentaPorDefecto() && !(await asegurarCuenta())) return null;
  const d = store.datos();
  const hoyF = hoy();
  const porPct = !!(c && c.base != null && c.porcentaje != null);

  return hojaForm({
    titulo: c ? 'Editar comisión' : 'Nueva comisión',
    ancho: 'ancho',
    contenido: html`
      <form class="pila" novalidate>
        ${campoTexto({ nombre: 'descripcion', etiqueta: 'De qué fue', valor: c?.descripcion || '', requerido: true, placeholder: 'Ej. Referí un comprador para una casa' })}
        ${campoTexto({ nombre: 'deQuien', etiqueta: 'Quién te la paga', valor: c?.deQuien || '', placeholder: 'Persona o empresa' })}
        ${selector({ nombre: 'clienteId', etiqueta: 'A quién referiste (opcional)', valor: c?.clienteId || '', opciones: opcionesClientes(d, 'Nadie en particular') })}
        ${segmentado({ nombre: 'modo', etiqueta: '¿Cómo se calcula?', valor: porPct ? 'porcentaje' : 'fijo', opciones: [{ valor: 'fijo', texto: 'Valor fijo' }, { valor: 'porcentaje', texto: '% sobre un valor' }] })}
        <div class="ng-plan" data-solo="porcentaje" hidden>
          <div class="rejilla-2">
            ${campoDinero({ nombre: 'base', etiqueta: 'Valor del negocio', valor: c?.base ?? null })}
            ${campoTexto({ nombre: 'porcentaje', etiqueta: '% de comisión', valor: c?.porcentaje != null ? String(c.porcentaje).replace('.', ',') : '', placeholder: 'Ej. 3', attrs: { inputmode: 'decimal' } })}
          </div>
        </div>
        ${campoDinero({ nombre: 'valor', etiqueta: 'Valor de la comisión', valor: c?.valor || null, requerido: true })}
        <div class="rejilla-2">
          ${campoFecha({ nombre: 'fecha', etiqueta: 'Fecha en que la ganaste', valor: c?.fecha || hoyF, requerido: true, max: hoyF })}
          ${mostrarNegocio(d, c) ? selector({ nombre: 'negocioId', etiqueta: 'Negocio', valor: c?.negocioId || negocioIni(d), opciones: d.negocios.map((n) => ({ valor: n.id, texto: n.nombre })) }) : ''}
        </div>
        ${segmentado({ nombre: 'estado', etiqueta: '¿Ya te pagaron?', valor: c?.estado || 'por-cobrar', opciones: [{ valor: 'por-cobrar', texto: 'Por cobrar' }, { valor: 'cobrada', texto: 'Ya me pagaron' }] })}
        <div class="ng-plan" data-solo-estado="por-cobrar">
          ${campoFecha({ nombre: 'fechaVence', etiqueta: 'Cuándo esperas cobrar (opcional)', valor: c ? (c.fechaVence || '') : sumarDias(hoyF, 15) })}
        </div>
        <div class="ng-plan" data-solo-estado="cobrada" hidden>
          ${selector({ nombre: 'cuentaId', etiqueta: 'Entró a', valor: c?.cuentaId || cuentaPorDefecto(d) || '', opciones: opcionesCuentas(d, { incluir: c?.cuentaId }) })}
          ${campoFecha({ nombre: 'fechaCobro', etiqueta: 'Fecha en que te pagaron', valor: c?.fechaCobro || hoyF, max: hoyF })}
        </div>
        <details class="detalles" ${c?.partes?.length || d.equipo.some((p) => !p.archivado) ? 'open' : ''}>
          <summary>¿Alguien más tiene parte?</summary>
          ${seccionPartes(d, c?.partes, c?.valor || 0)}
        </details>
        ${campoTexto({ nombre: 'nota', etiqueta: 'Nota (opcional)', valor: c?.nota || '' })}
        ${boton(c ? 'Guardar cambios' : 'Guardar', { tipo: 'submit', bloque: true })}
        ${c ? boton('Borrar', { variante: 'texto', bloque: true, attrs: { 'data-borra': '1', 'data-eliminar': '1' } }) : ''}
      </form>`,
  }, (el, cerrar) => {
    const form = $('form', el);
    const F = (n) => form.elements.namedItem(n);
    const modo = () => (new FormData(form).get('modo') || 'fijo');
    const estado = () => (new FormData(form).get('estado') || 'por-cobrar');
    const alternar = () => {
      form.querySelector('[data-solo="porcentaje"]').hidden = modo() !== 'porcentaje';
      form.querySelectorAll('[data-solo-estado]').forEach((x) => { x.hidden = x.dataset.soloEstado !== estado(); });
    };
    const calcular = () => {
      if (modo() !== 'porcentaje') return;
      const v = calcularComision({ base: leerPesos(F('base').value), porcentaje: decimal(F('porcentaje').value) });
      F('valor').value = v == null ? '' : formatoMiles(v);
      partes?.pintar();
    };
    form.addEventListener('input', (ev) => { if (ev.target.name === 'base' || ev.target.name === 'porcentaje') calcular(); });
    form.addEventListener('change', (ev) => { if (['modo', 'estado'].includes(ev.target.name)) { alternar(); calcular(); } });
    alternar();
    conectarNuevoCliente(form);
    const partes = conectarPartes(form, () => leerPesos(F('valor').value) || 0);

    $('[data-eliminar]', form)?.addEventListener('click', async () => {
      const efecto = efectoBorrarCobro(store.datos(), c.estado === 'cobrada' ? [c] : []);
      let mensaje = `¿Borrar esta comisión de ${formatoPesos(c.valor)}?${efecto.texto}`;
      for (const a of adelantoAlBorrar(store.datos(), 'comisiones', [id])) mensaje += ` A ${a.nombre} ya le pagaste ${formatoPesos(a.valor)} de su parte: queda como adelanto.`;
      if (await confirmar({ titulo: 'Borrar comisión', mensaje, aceptar: 'Borrar', peligro: true })) {
        for (const a of efecto.aportes) await store.borrar('aportesMeta', a.id);
        await store.borrar('comisiones', id);
        toast('Comisión borrada', { tipo: 'info', duracion: 6000, accion: { texto: 'Deshacer', alTocar: async () => {
          await store.fijar('comisiones', id, {});
          for (const a of efecto.aportes) await store.fijar('aportesMeta', a.id, {});
        } } });
        cerrar(null);
      }
    });

    alEnviar(form, async (v) => {
      const est = v.estado || 'por-cobrar';
      const porcentaje = v.modo === 'porcentaje' ? decimal(v.porcentaje) : null;
      const candidato = {
        descripcion: String(v.descripcion || '').trim(), deQuien: v.deQuien || '',
        clienteId: v.clienteId && v.clienteId !== '__nuevo' ? v.clienteId : null,
        base: v.modo === 'porcentaje' && Number.isInteger(v.base) ? v.base : null, porcentaje,
        valor: Number.isInteger(v.valor) ? v.valor : 0, fecha: v.fecha, negocioId: negocioAlGuardar(v.negocioId, c, negocioIni(d)),
        estado: est,
        fechaVence: est === 'por-cobrar' ? (v.fechaVence || null) : null,
        fechaCobro: est === 'cobrada' ? v.fechaCobro : null,
        cuentaId: est === 'cobrada' ? (v.cuentaId || null) : null,
        nota: v.nota || '',
      };
      const val = validarComision(candidato);
      const p = partes.leer();
      if (p.error) val.errores.partes = p.error;
      mostrarErroresSeguro(form, val.errores);
      if (Object.keys(val.errores).length) return;
      if (p.partes.length || c?.partes?.length) candidato.partes = p.partes;
      if (c) { await store.actualizar('comisiones', id, candidato); toast('Cambios guardados', { tipo: 'ok' }); cerrar(id); }
      else {
        const g = await store.crear('comisiones', candidato);
        avisarCobro({ mensaje: '¡Comisión anotada!', origen: est === 'cobrada' ? { col: 'comisiones', id: g.id } : null, deshacer: () => store.borrar('comisiones', g.id) });
        cerrar(g.id);
      }
    });
  });
}
