// Servicios: lo que hago por mis clientes, lo que me deben por eso y las igualas (cobros fijos por cliente).
import * as store from '../data/store.js';
import {
  html, $, toast, confirmar, celebrar, abrirHoja, boton, cifra, etiqueta, fila, listaVacia,
  campoTexto, campoDinero, campoFecha, selector, segmentado, icono,
} from '../ui/ui.js';
import { registrarPantalla, ir } from '../ui/router.js';
import { ayuda } from '../ui/ayuda.js';
import { formatoPesos, revisarPesos } from '../core/dinero.js';
import { nuevoId } from '../data/esquema.js';
import { esFechaValida, formatoCorto, formatoFecha, diasEntre, hoy, sumarDias, formatoRelativo } from '../core/fechas.js';
import { normalizarRecurrente, siguienteFecha, pedirAdelanto, textoAdelantado, fijoDuplicado } from '../core/recurrentes.js';
import { efectoBorrarCobro, validarServicioPrestado, abonarServicio, porCobrar, generarDesdeRecurrente, negocioDeIguala, cuentaIguala } from '../core/servicios.js';
import { enlaceWhatsApp, enlaceWhatsAppLibre, textoAbono, textoCobroServicio, quienMeDebe, debeEnTotal } from '../core/clientes.js';
import { mostrarNegocio, negocioAlGuardar } from '../core/perfil.js';
import { pintar, hojaForm, alEnviar, pausa, mostrarErroresSeguro, opcionesCuentas, asegurarCuenta } from './cuentas.js';
import { cuentaPorDefecto, opcionesClientes, conectarNuevoCliente } from './inventario.js';
import { cuentasDeDiario } from '../core/anotar.js';
import { valorParte, adelantoAlBorrar } from '../core/equipo.js';
import { enPagos } from '../core/repartir.js';
import { seccionPartes, conectarPartes } from './equipo.js';
import { avisarCobro } from './repartir.js';

const NOMBRE_FREC = { semanal: 'Semanal', quincenal: 'Quincenal', mensual: 'Mensual', anual: 'Anual', 'cada-n': 'Cada cierto número de días' };
const textoFrec = (r) => (r.frecuencia === 'cada-n' ? `Cada ${r.cadaDias} días` : NOMBRE_FREC[r.frecuencia] || r.frecuencia);

registrarPantalla('servicios', { titulo: 'Trabajos por cobrar', pestaña: 'servicios', atras: 'ajustes', render: renderServicios });

const opcionesCategorias = (d) => d.categorias.filter((c) => c.tipo === 'ingreso').map((c) => ({ valor: c.id, texto: c.nombre }));
// W3: negocio de servicios por proceso: el de servicios, uno llamado «servicio/honorario», el único que no es Personal, o Personal.
const negocioIni = (d) => {
  const vivos = d.negocios.filter((n) => !n.deleted);
  const otros = vivos.filter((n) => n.id !== 'neg-personal');
  return (vivos.find((n) => n.id === 'neg-servicios') || vivos.find((n) => /servicio|honorario/i.test(n.nombre || '')) || (otros.length === 1 ? otros[0] : null) || { id: 'neg-personal' }).id;
};
const negocioNuevaIguala = (d) => negocioDeIguala(d.negocios) || negocioIni(d);
const opcionesNegocios = (d) => d.negocios.map((n) => ({ valor: n.id, texto: n.nombre }));

// ---------- Pantalla ----------

// «Tu parte $4.000.000» cuando otros tienen parte.
const tuParte = (s) => (s.partes?.length ? `Tu parte ${formatoPesos(s.valor - s.partes.reduce((n, p) => n + valorParte(s.valor, p.porcentaje), 0))}` : '');

function textoVence(s, hoyF) {
  if (!s.fechaVence) return 'Sin fecha de cobro';
  if (s.fechaVence < hoyF) { const n = diasEntre(s.fechaVence, hoyF); return `Vencido hace ${n} día${n === 1 ? '' : 's'}`; }
  return `Vence ${formatoRelativo(s.fechaVence, hoyF)}`;
}

/** Llamar y WhatsApp para cobrar un servicio; nada si el cliente no tiene teléfono. */
function contactos(tel, nombre, s, hoyF) {
  if (!tel) return '';
  const wa = enlaceWhatsApp(tel, textoCobroServicio({ nombre, descripcion: s.descripcion || 'el servicio', valor: s.valor, fecha: s.fechaVence, hoy: hoyF }));
  return html`<div class="cb-contacto"><a class="btn btn--secundario btn--chico" href="tel:${tel}">Llamar</a>${wa ? html`<a class="btn btn--secundario btn--chico" href="${wa}" target="_blank" rel="noopener">WhatsApp</a>` : ''}</div>`;
}

function renderServicios(cont) {
  const d = store.datos();
  const hoyF = hoy();
  const clientes = new Map(d.clientes.map((c) => [c.id, c.nombre]));
  const telefonos = new Map(d.clientes.filter((c) => c.telefono).map((c) => [c.id, String(c.telefono)]));
  const pc = porCobrar(d, hoyF);
  const fijos = quienMeDebe(d, hoyF).fijosPorCobrar || 0; // V11: lo que Inicio suma de más, dicho aparte
  const catalogo = d.servicios.filter((s) => !s.archivado).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const igualas = d.recurrentes.filter((r) => r.tipo === 'servicio').sort((a, b) => String(a.proximaFecha).localeCompare(String(b.proximaFecha)));
  const mes = hoyF.slice(0, 7);
  const delMes = d.serviciosPrestados.filter((s) => s.fecha.slice(0, 7) === mes).sort((a, b) => b.fecha.localeCompare(a.fecha) || String(b.createdAt).localeCompare(String(a.createdAt)));
  const totalMes = delMes.reduce((s, x) => s + x.valor, 0);

  const conContacto = new Set(); // Llamar y WhatsApp solo en la primera cuota de cada cliente (la lista va por fecha)
  const primera = new Set(pc.lista.filter((s) => s.clienteId && !conContacto.has(s.clienteId) && conContacto.add(s.clienteId)).map((s) => s.id));
  const equipo = new Map((d.equipo || []).map((p) => [p.id, p.nombre]));
  const quien = (s) => (s.partes?.length ? `${s.partes.map((p) => equipo.get(p.equipoId) || 'Persona borrada').join(' y ')} · ${tuParte(s).replace('Tu', 'tu')}` : '');

  pintar(cont, html`
    <div class="pila pila--grande">
      ${pc.lista.length || fijos > 0 || delMes.length || igualas.length ? html`<div class="tarjeta tarjeta--luka">
        <div class="ng-hero-titulo">Trabajos por cobrar ${ayuda('por-cobrar')}</div>
        ${cifra(pc.total, { tam: 'xl' })}
        ${fijos > 0 ? html`<div class="ng-hero-aviso">+ ${formatoPesos(fijos)} de cobros fijos que tocan hoy o ya vencieron · ${boton('Ver «Me deben» ▸', { variante: 'texto', chico: true, attrs: { 'data-accion': 'quien-debe' } })}</div>` : ''}
        ${pc.vencido > 0 ? html`<div class="ng-hero-aviso">${formatoPesos(pc.vencido)} ya venció. ¡Es hora de cobrar!</div>` : ''}
        <div class="ng-stats">
          <div class="ng-stat"><div class="ng-stat__valor">${pc.lista.length}</div><div class="ng-stat__rotulo">por cobrar</div></div>
          <div class="ng-stat"><div class="ng-stat__valor">${formatoPesos(totalMes)}</div><div class="ng-stat__rotulo">hecho este mes</div></div>
          <div class="ng-stat"><div class="ng-stat__valor">${igualas.filter((r) => r.activo).length}</div><div class="ng-stat__rotulo">me pagan cada mes</div></div>
        </div>
      </div>` : ''}
      ${boton('Nuevo trabajo', { bloque: true, icono: 'mas', attrs: { 'data-accion': 'nuevo' } })}

      <div class="pila pila--chica">
        <div class="seccion-titulo">Por cobrar</div>
        ${pc.lista.length ? html`<div class="pila pila--chica">${pc.lista.map((s) => {
          const venc = s.fechaVence && s.fechaVence < hoyF;
          return html`<div class="ng-item ng-item--cobro${venc ? ' ng-item--vencido' : ''}">
            <div class="ng-item__cuerpo" role="button" tabindex="0" data-accion="editar" data-id="${s.id}">
              <div class="ng-item__cab"><span class="ng-item__titulo">${clientes.get(s.clienteId) || s.descripcion || 'Servicio'}</span>${cifra(s.valor, { tam: 's' })}</div>
              <div class="ng-item__sub">${s.clienteId ? `${s.descripcion} · ` : ''}${s.valorOriginal > s.valor ? `Abonó ${formatoPesos(s.valorOriginal - s.valor)} de ${formatoPesos(s.valorOriginal)} · ` : ''}<span class="${venc ? 'ng-item__sub--rojo' : ''}">${textoVence(s, hoyF)}</span>${tuParte(s) ? ` · ${tuParte(s)}` : ''}</div>
            </div>
            <div class="ng-item__acciones">${primera.has(s.id) ? contactos(telefonos.get(s.clienteId), clientes.get(s.clienteId), s, hoyF) : ''}${boton('Me pagó', { variante: 'cobra', chico: true, attrs: { 'data-accion': 'cobrado', 'data-id': s.id } })}</div>
          </div>`;
        })}</div>` : listaVacia({ icono: 'check', titulo: 'No tienes cobros pendientes', texto: 'Cuando hagas un trabajo que te paguen después, queda aquí hasta que te paguen.' })}
      </div>

      <div class="pila pila--chica">
        <div class="hilera hilera--entre"><div class="seccion-titulo">Clientes que me pagan cada mes</div>${boton('Agregar', { variante: 'texto', chico: true, icono: 'mas', attrs: { 'data-accion': 'iguala', 'aria-label': 'Agregar un cliente que me paga cada mes' } })}</div>
        ${igualas.length ? html`<div class="lista">${igualas.map((r) => fila({
          titulo: clientes.get(r.clienteId) || r.nombre,
          subtitulo: `${r.nombre} · ${textoFrec(r)} · próximo cobro ${formatoCorto(r.proximaFecha)}`,
          derecha: html`<div class="derecha">${cifra(r.valor, { tam: 's' })}${r.activo ? '' : html`<div>${etiqueta('Pausada', 'neutro')}</div>`}</div>`,
          avatar: icono('fijos'), attrs: { 'data-accion': 'editar-iguala', 'data-id': r.id },
        }))}</div>` : html`<p class="ng-historial-vacio">Si un cliente te paga lo mismo cada mes, por ejemplo una asesoría, agrégalo aquí. En cada fecha te sale en Inicio y tocas «Me pagó».</p>`}
      </div>

      <div class="pila pila--chica">
        <div class="hilera hilera--entre"><div class="seccion-titulo">Mi lista de precios</div>${boton('Agregar', { variante: 'texto', chico: true, icono: 'mas', attrs: { 'data-accion': 'catalogo', 'aria-label': 'Agregar a mi lista de precios' } })}</div>
        ${catalogo.length ? html`<div class="lista">${catalogo.map((s) => fila({
          titulo: s.nombre, derecha: cifra(s.precio, { tam: 's' }), avatar: icono('maletin'), attrs: { 'data-accion': 'editar-catalogo', 'data-id': s.id },
        }))}</div>` : html`<p class="ng-historial-vacio">Guarda aquí lo que ofreces con su precio (por ejemplo, «Consulta» o «Revisión de contrato») y lo eliges con un toque.</p>`}
      </div>

      <div class="pila pila--chica">
        <div class="seccion-titulo">Este mes</div>
        ${delMes.length ? html`<div class="lista">${delMes.map((s) => fila({
          titulo: s.abonoDe ? `Abono · ${s.descripcion || 'Servicio'}` : (s.descripcion || 'Servicio'),
          subtitulo: [clientes.get(s.clienteId), formatoFecha(s.fecha), quien(s)].filter(Boolean).join(' · '),
          derecha: html`<div class="derecha">${cifra(s.valor, { tam: 's' })}<div>${s.estado === 'cobrado' ? etiqueta('Cobrado', 'ok') : etiqueta('Por cobrar', 'alerta')}</div></div>`,
          avatar: icono(s.estado === 'cobrado' ? 'check' : 'reloj'), attrs: { 'data-accion': 'editar', 'data-id': s.id },
        }))}</div>` : html`<p class="ng-historial-vacio">Todavía no has anotado trabajos este mes.</p>`}
      </div>
    </div>`, {
    nuevo: () => abrirServicioPrestado(),
    'quien-debe': () => ir('quien-debe'),
    editar: (el) => abrirServicioPrestado({ id: el.dataset.id }),
    cobrado: (el) => cobrarServicio(el.dataset.id),
    iguala: () => abrirFormIguala(),
    'editar-iguala': (el) => abrirFormIguala({ id: el.dataset.id }),
    catalogo: () => abrirFormCatalogo(),
    'editar-catalogo': (el) => abrirFormCatalogo({ id: el.dataset.id }),
  });
}

// ---------- Cobrar (lo usan la pantalla y «Hoy») ----------

async function cuentaParaCobrar() {
  let c = cuentaPorDefecto();
  if (!c) { if (!(await asegurarCuenta())) return null; c = cuentaPorDefecto(); }
  return c;
}

export async function cobrarServicio(id) { return abrirCobroServicio(id); }

/** Hoja «Me pagó»: cobra todo lo que falta o solo un abono, eligiendo la cuenta. Devuelve el id cobrado o null. */
export async function abrirCobroServicio(id) {
  const s = store.obtener('serviciosPrestados', id);
  if (!s || s.estado === 'cobrado') return null;
  if (!cuentaPorDefecto() && !(await asegurarCuenta())) return null;
  const d = store.datos();
  const hoyF = hoy();
  return hojaForm({
    titulo: 'Me pagó',
    contenido: html`
      <form class="pila" novalidate>
        <p class="texto-2">${[store.obtener('clientes', s.clienteId)?.nombre, s.descripcion].filter(Boolean).join(' · ')}</p>
        ${campoDinero({ nombre: 'valor', etiqueta: 'Valor', valor: s.valor, requerido: true, ayuda: `Falta ${formatoPesos(s.valor)}. Si te pagaron una parte, escribe solo esa parte.` })}
        ${selector({ nombre: 'cuentaId', etiqueta: 'Entró a', valor: cuentaPorDefecto(d) || '', opciones: opcionesCuentas(d) })}
        ${campoFecha({ nombre: 'fecha', etiqueta: 'Fecha', valor: hoyF, max: hoyF, requerido: true })}
        ${boton('Guardar pago', { tipo: 'submit', bloque: true })}
      </form>`,
  }, (el, cerrar) => {
    const form = $('form', el);
    alEnviar(form, async (v) => {
      const errores = {};
      const valor = Number.isInteger(v.valor) ? v.valor : 0;
      if (valor < 1) errores.valor = 'Escribe un valor mayor que cero';
      else if (valor > s.valor) errores.valor = `Es más de lo que falta (${formatoPesos(s.valor)})`;
      if (!v.cuentaId) errores.cuentaId = 'Elige la cuenta donde entró la plata';
      if (!esFechaValida(v.fecha) || v.fecha > hoyF) errores.fecha = 'Elige una fecha válida, que no sea futura';
      mostrarErroresSeguro(form, errores);
      if (Object.keys(errores).length) return;
      const cli = store.obtener('clientes', s.clienteId);
      const antes = { estado: s.estado, valor: s.valor, valorOriginal: s.valorOriginal, cuentaId: s.cuentaId, fechaCobro: s.fechaCobro }; // actualizar cambia `s`
      const { abono, cambios } = abonarServicio(s, { valor, cuentaId: v.cuentaId, fecha: v.fecha });
      let idCobrado = id;
      if (abono) idCobrado = (await store.crear('serviciosPrestados', abono)).id;
      await store.actualizar('serviciosPrestados', id, cambios);
      avisarCobro({
        mensaje: abono ? `Abono guardado. Faltan ${formatoPesos(cambios.valor)}` : `¡Te pagaron! ${formatoPesos(valor)}`,
        origen: { col: 'serviciosPrestados', id: idCobrado },
        enlace: cli && { texto: 'Abrir WhatsApp', url: enlaceWhatsAppLibre(cli.telefono, textoAbono({ nombre: cli.nombre, trato: cli.trato, valor, resta: abono ? cambios.valor : 0, total: debeEnTotal(store.datos(), s.clienteId, hoyF) })) },
        deshacer: async () => {
          if (abono) await store.borrar('serviciosPrestados', idCobrado);
          await store.actualizar('serviciosPrestados', id, antes);
        },
      });
      cerrar(idCobrado);
    });
  });
}

/** Hoja corta para escoger a cuál cuenta entró. Devuelve el id o null. */
async function preguntarCuenta(cuentas) {
  let elegida = null;
  const { cerrada } = abrirHoja({
    titulo: '¿A cuál cuenta entró?',
    contenido: html`<div class="pila pila--chica">${cuentas.map((c) => boton(c.nombre, { variante: 'secundario', bloque: true, attrs: { 'data-cuenta': c.id } }))}</div>`,
    alAbrir: (el, cerrar) => el.querySelectorAll('[data-cuenta]').forEach((b) => b.addEventListener('click', () => { elegida = b.dataset.cuenta; cerrar(); })),
  });
  await cerrada;
  return elegida;
}

/** Acciones de una iguala en «Hoy»: 'recibido' | 'por-cobrar' | 'omitir'. */
export async function accionIguala(accion, recId, fecha) {
  const rec = store.obtener('recurrentes', recId);
  if (!rec) { toast('No encontramos ese cobro mensual', { tipo: 'error' }); return null; }
  const previa = rec.proximaFecha; // actualizar cambia este mismo objeto
  const volver = () => store.actualizar('recurrentes', recId, { proximaFecha: previa });
  if (accion === 'omitir') {
    await store.actualizar('recurrentes', recId, { proximaFecha: siguienteFecha(rec, rec.proximaFecha) });
    avisarCobro({ mensaje: 'Listo: no aplica este mes', deshacer: volver });
    return null;
  }
  const cobrado = accion === 'recibido';
  let cuentaId = null;
  if (cobrado) {
    if (pedirAdelanto(fecha, hoy()) && !(await confirmar({ titulo: '¿Ya te pagaron por adelantado?', mensaje: textoAdelantado({ tipo: 'ingreso', nombre: rec.nombre }, fecha), aceptar: 'Sí, ya me pagaron' }))) return null;
    if (!(await cuentaParaCobrar())) return null;
    const d = store.datos();
    cuentaId = cuentaIguala(d, rec) || await preguntarCuenta(cuentasDeDiario(d.cuentas.filter((c) => !c.archivada)));
    if (!cuentaId) return null;
  }
  const { prestado, cambiosRecurrente } = generarDesdeRecurrente(rec, fecha, { cobrado, cuentaId, hoy: hoy() });
  const s = await store.crear('serviciosPrestados', prestado);
  await store.actualizar('recurrentes', recId, cambiosRecurrente);
  const nombreCuenta = cobrado ? store.obtener('cuentas', cuentaId)?.nombre : '';
  avisarCobro({
    mensaje: cobrado ? `Te pagó ${formatoPesos(rec.valor)}${nombreCuenta ? ` · se anotó en ${nombreCuenta}` : ''}` : 'Quedó por cobrar',
    origen: cobrado ? { col: 'serviciosPrestados', id: s.id } : null,
    deshacer: async () => { await store.borrar('serviciosPrestados', s.id); await volver(); },
  });
  return s.id;
}

// ---------- Servicio prestado ----------

export async function abrirServicioPrestado({ id = null, servicioId = null, clienteId = null } = {}) {
  const existente = id ? store.obtener('serviciosPrestados', id) : null;
  if (id && !existente) { toast('No encontramos ese trabajo', { tipo: 'error' }); return null; }
  if (!existente && !cuentaPorDefecto() && !(await asegurarCuenta())) return null;
  const d = store.datos();
  const hoyF = hoy();
  const catalogo = d.servicios.filter((s) => !s.archivado || s.id === existente?.servicioId);
  const cat0 = catalogo.find((s) => s.id === (existente?.servicioId || servicioId)) || null;
  const cuentas = opcionesCuentas(d, { incluir: existente?.cuentaId });
  // C21: un abono se ve y se edita como abono (solo valor, cuenta y fecha), no como el servicio.
  const original = existente?.abonoDe ? store.obtener('serviciosPrestados', existente.abonoDe) : null;
  const esAbono = !!(original && existente.estado === 'cobrado');
  const maxAbono = original?.estado === 'por-cobrar' ? original.valor + existente.valor : existente?.valor;
  // Las partes son sobre todo el trabajo: lo que falta más lo que ya abonaron.
  const abonado = existente?.valorOriginal > existente?.valor ? existente.valorOriginal - existente.valor : 0;

  return hojaForm({
    titulo: esAbono ? 'Editar abono' : existente ? 'Editar trabajo' : 'Nuevo trabajo',
    ancho: 'ancho',
    contenido: esAbono ? html`
      <form class="pila" novalidate>
        <p class="texto-2">Es un abono del trabajo «${original.descripcion || 'Servicio'}» de ${formatoPesos(original.valorOriginal ?? (original.valor + existente.valor))}.
          <button type="button" class="btn btn--texto btn--chico" data-ver-servicio>Ver el trabajo ▸</button></p>
        ${campoDinero({ nombre: 'valor', etiqueta: 'Valor', valor: existente.valor, requerido: true })}
        ${selector({ nombre: 'cuentaId', etiqueta: 'Entró a', valor: existente.cuentaId || cuentaPorDefecto(d) || '', opciones: cuentas })}
        ${campoFecha({ nombre: 'fechaCobro', etiqueta: 'Fecha en que te pagaron', valor: existente.fechaCobro || hoyF, max: hoyF })}
        ${boton('Guardar cambios', { tipo: 'submit', bloque: true })}
        ${boton('Borrar', { variante: 'texto', bloque: true, attrs: { 'data-borra': '1', 'data-eliminar': '1' } })}
      </form>` : html`
      <form class="pila" novalidate>
        ${catalogo.length ? selector({ nombre: 'servicioId', etiqueta: 'De mi lista de precios', valor: cat0?.id || '', opciones: [{ valor: '', texto: 'Otro (lo escribo abajo)' }, ...catalogo.map((s) => ({ valor: s.id, texto: `${s.nombre} · ${formatoPesos(s.precio)}` }))] }) : ''}
        ${campoTexto({ nombre: 'descripcion', etiqueta: 'Qué hiciste', valor: existente?.descripcion || cat0?.nombre || '', placeholder: 'Ej. Asesoría de contrato de arriendo', requerido: !catalogo.length })}
        ${selector({ nombre: 'clienteId', etiqueta: 'Cliente', valor: existente?.clienteId || clienteId || '', opciones: opcionesClientes(d, 'Sin cliente') })}
        <div class="rejilla-2">
          ${campoDinero({ nombre: 'valor', etiqueta: 'Valor', valor: existente?.valor || cat0?.precio || null, requerido: true, ayuda: existente?.valorOriginal > existente?.valor ? `Ya te abonaron ${formatoPesos(existente.valorOriginal - existente.valor)} de ${formatoPesos(existente.valorOriginal)}.` : '' })}
          ${campoFecha({ nombre: 'fecha', etiqueta: 'Fecha del trabajo', valor: existente?.fecha || hoyF, requerido: true })}
        </div>
        ${segmentado({ nombre: 'estado', etiqueta: '¿Ya te pagaron?', valor: existente?.estado || 'cobrado', opciones: [{ valor: 'cobrado', texto: 'Ya me pagaron' }, { valor: 'por-cobrar', texto: 'Por cobrar' }] })}
        <div class="ng-plan" data-solo="cobrado">
          ${selector({ nombre: 'cuentaId', etiqueta: 'Entró a', valor: existente?.cuentaId || cuentaPorDefecto(d) || '', opciones: cuentas })}
          ${campoFecha({ nombre: 'fechaCobro', etiqueta: 'Fecha en que te pagaron', valor: existente?.fechaCobro || hoyF, max: hoyF })}
        </div>
        <div class="ng-plan" data-solo="por-cobrar" hidden>
          ${campoFecha({ nombre: 'fechaVence', etiqueta: 'Cuándo esperas cobrar (opcional)', valor: existente ? (existente.fechaVence || '') : sumarDias(hoyF, 15) })}
          <p class="texto-3">Con fecha, te aparece en Inicio y en tu calendario el día del cobro.</p>
          ${existente ? '' : campoTexto({ nombre: 'pagos', etiqueta: '¿En cuántos pagos?', tipo: 'number', valor: '1', ayuda: 'Más de 1: un cobro cada mes, desde el día en que esperas cobrar.', attrs: { min: '1', max: '36', inputmode: 'numeric' } })}
        </div>
        <details class="detalles" ${existente?.partes?.length || d.equipo.some((p) => !p.archivado) ? 'open' : ''}>
          <summary>¿Alguien más tiene parte?</summary>
          ${seccionPartes(d, existente?.partes, (existente?.valor || cat0?.precio || 0) + abonado)}
        </details>
        <details class="detalles">
          <summary>Más opciones</summary>
          <div class="pila">
            ${mostrarNegocio(d, existente) ? selector({ nombre: 'negocioId', etiqueta: 'Negocio', valor: existente?.negocioId || cat0?.negocioId || negocioIni(d), opciones: opcionesNegocios(d) }) : ''}
            ${selector({ nombre: 'categoriaId', etiqueta: 'Categoría', valor: existente?.categoriaId || cat0?.categoriaId || 'cat-honorarios', opciones: opcionesCategorias(d) })}
            ${campoTexto({ nombre: 'nota', etiqueta: 'Nota (opcional)', valor: existente?.nota || '' })}
          </div>
        </details>
        ${boton(existente ? 'Guardar cambios' : 'Guardar', { tipo: 'submit', bloque: true })}
        ${existente ? boton('Borrar', { variante: 'texto', bloque: true, attrs: { 'data-borra': '1', 'data-eliminar': '1' } }) : ''}
      </form>`,
  }, (el, cerrar) => {
    const form = $('form', el);
    const F = (n) => form.elements.namedItem(n);
    const alternar = () => {
      const est = (new FormData(form).get('estado')) || 'cobrado';
      form.querySelectorAll('[data-solo]').forEach((x) => { x.hidden = x.dataset.solo !== est; });
    };
    form.addEventListener('change', (ev) => {
      if (ev.target.name === 'estado') alternar();
      if (ev.target.name === 'servicioId') {
        const s = store.obtener('servicios', ev.target.value);
        if (!s) return;
        F('descripcion').value = s.nombre;
        if (!F('valor').value.trim()) { F('valor').value = String(s.precio); F('valor').dispatchEvent(new Event('change', { bubbles: true })); }
        if (F('negocioId')) F('negocioId').value = s.negocioId; F('categoriaId').value = s.categoriaId || 'cat-honorarios';
      }
    });
    alternar();
    conectarNuevoCliente(form);
    const partes = esAbono ? null : conectarPartes(form, () => (revisarPesos(F('valor').value).valor || 0) + abonado);
    form.addEventListener('change', (ev) => { if (ev.target.name === 'servicioId') partes?.pintar(); });
    $('[data-ver-servicio]', form)?.addEventListener('click', async () => { cerrar(null); await pausa(); abrirServicioPrestado({ id: original.id }); });

    $('[data-eliminar]', form)?.addEventListener('click', async () => {
      const abonos = store.datos().serviciosPrestados.filter((x) => x.abonoDe === id);
      const original = existente.abonoDe ? store.obtener('serviciosPrestados', existente.abonoDe) : null;
      const suma = abonos.reduce((n, x) => n + x.valor, 0);
      const todos = original ? [existente] : [...abonos, existente];
      const efecto = efectoBorrarCobro(store.datos(), todos.filter((x) => x.estado === 'cobrado'));
      let mensaje = `¿Borrar este trabajo de ${formatoPesos(existente.valor)}?`;
      if (abonos.length) mensaje += ` También se ${abonos.length === 1 ? `borra el abono` : `borran los ${abonos.length} abonos`} que ya registraste (${formatoPesos(suma)}).`;
      else if (original && existente.estado !== 'por-cobrar') mensaje = `Los ${formatoPesos(existente.valor)} de este abono vuelven a quedar por cobrar.`;
      mensaje += efecto.texto;
      // Lo que ya le pagaste al equipo por lo que se borra pasa a ser adelanto.
      for (const a of adelantoAlBorrar(store.datos(), 'serviciosPrestados', todos.map((x) => x.id))) mensaje += ` A ${a.nombre} ya le pagaste ${formatoPesos(a.valor)} de su parte: queda como adelanto.`;
      if (await confirmar({ titulo: original ? 'Borrar abono' : 'Borrar trabajo', mensaje, aceptar: 'Borrar', peligro: true })) {
        let borrado = true;
        const antes = [...todos, ...(original ? [original] : [])].map((x) => ({ ...x })); // para «Deshacer»
        for (const a of efecto.aportes) await store.borrar('aportesMeta', a.id);
        if (original && original.estado === 'por-cobrar') {
          await store.actualizar('serviciosPrestados', original.id, { valor: original.valor + existente.valor });
          await store.borrar('serviciosPrestados', id);
        } else if (original && existente.estado === 'por-cobrar') {
          await store.borrar('serviciosPrestados', id); // ya estaba devuelto a «por cobrar»: ahora sí se borra
        } else if (original) {
          await store.actualizar('serviciosPrestados', id, { estado: 'por-cobrar', cuentaId: null, fechaCobro: null });
          borrado = false;
        } else {
          for (const a of abonos) await store.borrar('serviciosPrestados', a.id);
          await store.borrar('serviciosPrestados', id);
        }
        toast(borrado ? 'Trabajo borrado' : 'Quedó por cobrar', { tipo: 'info', duracion: 6000, accion: { texto: 'Deshacer', alTocar: async () => {
          for (const { updatedAt, deleted, ...x } of antes) await store.fijar('serviciosPrestados', x.id, x);
          for (const a of efecto.aportes) await store.fijar('aportesMeta', a.id, {});
        } } });
        cerrar(null);
      }
    });

    alEnviar(form, async (v) => {
      if (esAbono) {
        const errores = {};
        const valor = Number.isInteger(v.valor) ? v.valor : 0;
        if (valor < 1) errores.valor = 'Escribe un valor mayor que cero';
        else if (valor > maxAbono) errores.valor = `Es más de lo que faltaba (${formatoPesos(maxAbono)})`;
        else if (original.estado !== 'por-cobrar' && valor !== existente.valor) errores.valor = 'Este abono completó el cobro: para cambiar el valor, bórralo y regístralo de nuevo';
        if (!v.cuentaId) errores.cuentaId = 'Elige la cuenta donde entró la plata';
        if (!esFechaValida(v.fechaCobro) || v.fechaCobro > hoy()) errores.fechaCobro = 'Elige una fecha válida, que no sea futura';
        mostrarErroresSeguro(form, errores);
        if (Object.keys(errores).length) return;
        if (original.estado === 'por-cobrar' && valor !== existente.valor) {
          const resto = original.valor + existente.valor - valor;
          // Si el abono cubre todo lo que faltaba, el servicio queda cobrado y no como «por cobrar» de $0.
          await store.actualizar('serviciosPrestados', original.id, resto > 0 ? { valor: resto } : { valor: 0, estado: 'cobrado', cuentaId: v.cuentaId, fechaCobro: v.fechaCobro });
        }
        await store.actualizar('serviciosPrestados', id, { valor, cuentaId: v.cuentaId, fechaCobro: v.fechaCobro });
        toast('Cambios guardados', { tipo: 'ok' });
        cerrar(id);
        return;
      }
      const estado = v.estado || 'cobrado';
      const cat = v.servicioId ? store.obtener('servicios', v.servicioId) : null;
      const candidato = {
        servicioId: v.servicioId || null,
        descripcion: v.descripcion || cat?.nombre || '',
        clienteId: v.clienteId && v.clienteId !== '__nuevo' ? v.clienteId : null,
        valor: Number.isInteger(v.valor) ? v.valor : 0,
        fecha: v.fecha, negocioId: negocioAlGuardar(v.negocioId, existente, cat?.negocioId || negocioIni(d)), categoriaId: v.categoriaId || 'cat-honorarios',
        estado,
        fechaVence: estado === 'por-cobrar' ? (v.fechaVence || null) : null,
        fechaCobro: estado === 'cobrado' ? v.fechaCobro : null,
        cuentaId: estado === 'cobrado' ? (v.cuentaId || null) : null,
        recurrenteId: existente?.recurrenteId || null,
        nota: v.nota || '',
      };
      const val = validarServicioPrestado(candidato);
      const p = partes.leer();
      const n = !existente && estado === 'por-cobrar' ? Number(v.pagos || 1) : 1;
      if (p.error) val.errores.partes = p.error;
      if (!Number.isInteger(n) || n < 1 || n > 36 || n > candidato.valor) val.errores.pagos = 'Escribe de 1 a 36 pagos';
      else if (n > 1 && !candidato.fechaVence) val.errores.fechaVence = 'Pon cuándo esperas el primer pago';
      mostrarErroresSeguro(form, val.errores);
      if (Object.keys(val.errores).length) return;
      if (p.partes.length || existente?.partes?.length) candidato.partes = p.partes;
      if (existente) {
        await store.actualizar('serviciosPrestados', id, candidato);
        if (candidato.partes) for (const a of store.datos().serviciosPrestados.filter((x) => x.abonoDe === id)) await store.actualizar('serviciosPrestados', a.id, { partes: p.partes });
        toast('Cambios guardados', { tipo: 'ok' }); cerrar(id);
        return;
      }
      if (!candidato.descripcion) candidato.descripcion = 'Servicio';
      const ids = [];
      const grupo = n > 1 ? { grupoPagos: nuevoId() } : {}; // en Equipo, varios pagos son un solo trabajo
      for (const x of n > 1 ? enPagos(candidato, n) : [candidato]) ids.push((await store.crear('serviciosPrestados', { ...x, ...grupo })).id);
      avisarCobro({
        mensaje: estado === 'cobrado' ? '¡Trabajo cobrado!' : n > 1 ? `Quedaron ${n} pagos por cobrar` : '¡Trabajo anotado!',
        origen: estado === 'cobrado' ? { col: 'serviciosPrestados', id: ids[0] } : null,
        deshacer: async () => { for (const x of ids) await store.borrar('serviciosPrestados', x); },
      });
      cerrar(ids[0]);
    });
  });
}

// ---------- Catálogo ----------

export async function abrirFormCatalogo({ id = null } = {}) {
  const s = id ? store.obtener('servicios', id) : null;
  if (id && !s) return null;
  const d = store.datos();
  return hojaForm({
    titulo: s ? 'Editar de mi lista' : 'Agregar a mi lista',
    contenido: html`
      <form class="pila" novalidate>
        ${campoTexto({ nombre: 'nombre', etiqueta: '¿Qué ofreces?', valor: s?.nombre || '', requerido: true, placeholder: 'Ej. Consulta jurídica' })}
        ${campoDinero({ nombre: 'precio', etiqueta: 'Precio', valor: s?.precio || null })}
        ${mostrarNegocio(d, s) ? selector({ nombre: 'negocioId', etiqueta: 'Negocio', valor: s?.negocioId || negocioIni(d), opciones: opcionesNegocios(d) }) : ''}
        ${selector({ nombre: 'categoriaId', etiqueta: 'Categoría', valor: s?.categoriaId || 'cat-honorarios', opciones: opcionesCategorias(d) })}
        ${boton('Guardar', { tipo: 'submit', bloque: true })}
        ${s ? boton('Borrar', { variante: 'texto', bloque: true, attrs: { 'data-borra': '1', 'data-eliminar': '1' } }) : ''}
      </form>`,
  }, (el, cerrar) => {
    const form = $('form', el);
    $('[data-eliminar]', form)?.addEventListener('click', async () => {
      if (await confirmar({ titulo: 'Quitar de mi lista', mensaje: `¿Quitar «${s.nombre}» de tu lista? Los trabajos ya anotados no cambian.`, aceptar: 'Quitar', peligro: true })) {
        await store.borrar('servicios', id);
        toast('Quitado de tu lista', { accion: { texto: 'Deshacer', alTocar: () => store.fijar('servicios', id, {}) } });
        cerrar(null);
      }
    });
    alEnviar(form, async (v) => {
      const nombre = String(v.nombre || '').trim();
      if (!nombre) { mostrarErroresSeguro(form, { nombre: 'Escribe qué ofreces' }); return; }
      const campos = { nombre, precio: Number.isInteger(v.precio) && v.precio > 0 ? v.precio : 0, negocioId: negocioAlGuardar(v.negocioId, s, negocioIni(d)), categoriaId: v.categoriaId || 'cat-honorarios', archivado: s?.archivado || false };
      const r = s ? await store.actualizar('servicios', id, campos) : await store.crear('servicios', campos);
      toast(s ? 'Cambios guardados' : 'Quedó en tu lista', { tipo: 'ok' });
      cerrar(r.id);
    });
  });
}

// ---------- Iguala (recurrente tipo 'servicio') ----------

export async function abrirFormIguala({ id = null } = {}) {
  const r = id ? store.obtener('recurrentes', id) : null;
  if (id && (!r || r.tipo !== 'servicio')) return null;
  const d = store.datos();
  if (!d.clientes.length) {
    toast('Primero crea el cliente que te paga cada mes.', { tipo: 'info' });
  }
  const hoyF = hoy();
  const catalogo = d.servicios.filter((s) => !s.archivado);
  return hojaForm({
    titulo: 'Cliente que me paga cada mes',
    ancho: 'ancho',
    contenido: html`
      <form class="pila" novalidate>
        ${selector({ nombre: 'clienteId', etiqueta: 'Cliente', valor: r?.clienteId || '', opciones: opcionesClientes(d, 'Elige un cliente'), requerido: true })}
        ${campoTexto({ nombre: 'nombre', etiqueta: 'Nombre del cobro', valor: r?.nombre || '', requerido: true, placeholder: 'Ej. Asesoría mensual' })}
        ${catalogo.length ? selector({ nombre: 'servicioId', etiqueta: 'De mi lista de precios (opcional)', valor: r?.servicioId || '', opciones: [{ valor: '', texto: 'Ninguno' }, ...catalogo.map((s) => ({ valor: s.id, texto: s.nombre }))] }) : ''}
        ${campoDinero({ nombre: 'valor', etiqueta: 'Valor de cada cobro', valor: r?.valor || null, requerido: true })}
        ${selector({ nombre: 'frecuencia', etiqueta: 'Cada cuánto', valor: r?.frecuencia || 'mensual', opciones: Object.entries(NOMBRE_FREC).map(([valor, texto]) => ({ valor, texto })) })}
        <div data-solo="cada-n" hidden>${campoTexto({ nombre: 'cadaDias', etiqueta: 'Cada cuántos días', tipo: 'number', valor: r?.cadaDias || '', attrs: { min: '1', step: '1', inputmode: 'numeric' } })}</div>
        ${mostrarNegocio(d, r) ? selector({ nombre: 'negocioId', etiqueta: '¿A cuál negocio va?', valor: r?.negocioId || negocioNuevaIguala(d), opciones: opcionesNegocios(d) }) : ''}
        ${campoFecha({ nombre: 'proximaFecha', etiqueta: r ? 'Próximo cobro' : 'Primer cobro', valor: r?.proximaFecha || hoyF, requerido: true })}
        <details class="detalles">
          <summary>Más opciones</summary>
          <div class="pila">
            ${selector({ nombre: 'categoriaId', etiqueta: 'Categoría', valor: r?.categoriaId || 'cat-honorarios', opciones: opcionesCategorias(d) })}
            ${campoTexto({ nombre: 'nota', etiqueta: 'Nota (opcional)', valor: r?.nota || '' })}
          </div>
        </details>
        ${r ? segmentado({ nombre: 'activo', etiqueta: 'Estado', valor: r.activo ? 'si' : 'no', opciones: [{ valor: 'si', texto: 'Activa' }, { valor: 'no', texto: 'Pausada' }] }) : ''}
        <p class="texto-3">En cada fecha te sale en Inicio: tocas «Me pagó» o la dejas por cobrar.</p>
        ${boton('Guardar', { tipo: 'submit', bloque: true })}
        ${r ? boton('Borrar este cobro mensual', { variante: 'texto', bloque: true, attrs: { 'data-borra': '1', 'data-eliminar': '1' } }) : ''}
      </form>`,
  }, (el, cerrar) => {
    const form = $('form', el);
    const alternar = () => { form.querySelector('[data-solo="cada-n"]').hidden = form.elements.namedItem('frecuencia').value !== 'cada-n'; };
    form.addEventListener('change', (ev) => { if (ev.target.name === 'frecuencia') alternar(); });
    alternar();
    conectarNuevoCliente(form);
    $('[data-eliminar]', form)?.addEventListener('click', async () => {
      if (await confirmar({ titulo: 'Borrar este cobro mensual', mensaje: 'Ya no te saldrá en Inicio. El cliente y lo que ya te pagó no cambian.', aceptar: 'Borrar', peligro: true })) {
        await store.borrar('recurrentes', id);
        toast('Cobro mensual borrado', { accion: { texto: 'Deshacer', alTocar: () => store.fijar('recurrentes', id, {}) } });
        cerrar(null);
      }
    });
    alEnviar(form, async (v) => {
      const errores = {};
      const valor = Number.isInteger(v.valor) ? v.valor : 0;
      const cadaDias = v.cadaDias;
      if (!v.clienteId || v.clienteId === '__nuevo') errores.clienteId = 'Elige un cliente';
      if (!String(v.nombre || '').trim()) errores.nombre = 'Escribe un nombre para el cobro';
      if (valor < 1) errores.valor = 'Escribe un valor mayor que cero';
      if (v.frecuencia === 'cada-n' && !(Number.isInteger(cadaDias) && cadaDias >= 1)) errores.cadaDias = 'Escribe cada cuántos días (1 o más)';
      if (!esFechaValida(v.proximaFecha)) errores.proximaFecha = 'Elige una fecha válida';
      mostrarErroresSeguro(form, errores);
      if (Object.keys(errores).length) return;
      const comunes = {
        tipo: 'servicio', nombre: String(v.nombre).trim(), valor, cuentaId: null, categoriaId: v.categoriaId || 'cat-honorarios',
        negocioId: negocioAlGuardar(v.negocioId, r, negocioNuevaIguala(d)), clienteId: v.clienteId, servicioId: v.servicioId || null,
        frecuencia: v.frecuencia, cadaDias: v.frecuencia === 'cada-n' ? cadaDias : null, proximaFecha: v.proximaFecha, nota: v.nota || '',
      };
      if (r) {
        // La serie se calcula desde fechaInicio: si cambió el próximo cobro, se reancla ahí.
        const reancla = v.proximaFecha !== r.proximaFecha || v.frecuencia !== r.frecuencia || comunes.cadaDias !== r.cadaDias;
        await store.actualizar('recurrentes', id, { ...comunes, activo: v.activo !== 'no', ...(reancla ? { fechaInicio: v.proximaFecha } : {}) });
        toast('Cambios guardados', { tipo: 'ok' });
        cerrar(id);
      } else {
        // El mismo aviso que al crear un ingreso fijo: si ya estaba anotado allá, saldría dos veces. Dos servicios del mismo cliente sí son normales.
        const dup = fijoDuplicado({ id: null, ...comunes }, store.datos().recurrentes.filter((x) => x.tipo === 'ingreso'));
        if (dup && !(await confirmar({ titulo: '¿Ya lo tienes?', mensaje: `Ya tienes «${dup.nombre}» por ${formatoPesos(dup.valor)} en tus ingresos fijos. Si creas este también, te saldría dos veces.`, aceptar: 'Crear igual', cancelar: 'No crear' }))) return;
        const nuevo = normalizarRecurrente({ ...comunes, fechaInicio: v.proximaFecha });
        const g = await store.crear('recurrentes', nuevo);
        celebrar('¡Cobro mensual guardado!');
        cerrar(g.id);
      }
    });
  });
}
