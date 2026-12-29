// Tarjetas de crédito: ruta «tarjeta», formularios (tarjeta, compra, pago, ajuste al extracto).
// NUNCA se pide el número completo ni el código de seguridad: solo los últimos 4 dígitos, opcionales.
import * as store from '../data/store.js';
import {
  html, $, toast, confirmar, celebrar, mostrarErrores, boton, cifra, fila, etiqueta, listaVacia,
  campoTexto, campoDinero, campoFecha, campoArea, selector, segmentado, errorCampo, crudo, icono,
} from '../ui/ui.js';
import { registrarPantalla, ir } from '../ui/router.js';
import { ayuda } from '../ui/ayuda.js';
import { formatoPesos, formatoMiles, formatoPorcentaje, revisarPesos } from '../core/dinero.js';
import { hoy, formatoFecha, formatoCorto, diasEntre, esFechaValida, sumarDias, conEl, conDel } from '../core/fechas.js';
import {
  estadoTarjeta, interesCompraCuotas, proximoPagoMinimo, proximoPagoTarjetas, textoPagoMinimo, validarTarjeta, validarCompraTarjeta, validarPagoTarjeta,
  HORIZONTE_DIAS, AVISO_MINIMO_36, atrasoTarjeta, cuotaCompra, cuentaDePago, pagaTodo, fechasDePago, fechaDeudaInicial, pagosPedidos, movimientoDeCompra, cambiarCorte,
} from '../core/tarjetas.js';
import { elegirCuenta } from '../ui/saldo.js';
import { resumenDeudasInicio } from '../core/deudas.js';
import { mostrarNegocio, negocioAlGuardar, perfilesDe, PERFILES_GUIA } from '../core/perfil.js';
import { ordenarCategorias, categoriaPorDefecto, categoriasDeFijos, categoriaEscrita, negocioPorTexto, cuentaReciente } from '../core/anotar.js';
import { pintar, hojaForm, alEnviar, mostrarErroresSeguro, opcionesCuentas, asegurarCuenta, listaBancos, pausa, abrirOrigen } from './cuentas.js';

const tarjetasActivas = (d) => (d.tarjetas || []).filter((t) => !t.archivada);
const comprasDe = (d, id) => (d.comprasTarjeta || []).filter((c) => c.tarjetaId === id);
const pagosDe = (d, id) => (d.pagosTarjeta || []).filter((p) => p.tarjetaId === id);
const ajustesDe = (d, id) => (d.ajustesExtracto || []).filter((a) => a.tarjetaId === id);

/** Estado de una tarjeta a hoy, opcionalmente sin una compra o un pago (para editarlos sin contarse dos veces). */
export function estadoDe(d, t, hoyF = hoy(), { sinCompra = null, sinPago = null, proyectar = false } = {}) {
  return estadoTarjeta(
    t,
    comprasDe(d, t.id).filter((c) => c.id !== sinCompra),
    pagosDe(d, t.id).filter((p) => p.id !== sinPago),
    ajustesDe(d, t.id), hoyF,
    proyectar ? { proyectarHasta: sumarDias(hoyF, HORIZONTE_DIAS) } : {},
  );
}

/** El único «próximo pago mínimo» de la tarjeta (el mismo de la Agenda y los avisos). */
export const minimoDe = (d, t, hoyF = hoy(), opciones = {}) => proximoPagoMinimo(estadoDe(d, t, hoyF, { ...opciones, proyectar: true }));

const cuentaPorDefecto = (d, valor) => cuentaDePago(d, valor).id; // V12: la última cuenta usada que alcance

// `incluir`: la tarjeta de lo que se está mirando sale aunque esté archivada (X60).
const opcionesTarjetas = (d, incluir = null) => (d.tarjetas || []).filter((t) => !t.archivada || t.id === incluir)
  .map((t) => ({ valor: t.id, texto: `${t.nombre}${t.ultimos4 ? ` ••${t.ultimos4}` : ''}${t.archivada ? ' (oculta)' : ''}` }));
// X47: `fijar` revive el registro borrado tal como estaba.
const conDeshacer = (col, id) => ({ tipo: 'info', duracion: 6000, accion: { texto: 'Deshacer', alTocar: () => store.fijar(col, id, {}) } });
// El extracto escrito al crear la tarjeta tenía como total lo que se debía: se corrige y se borra con esa deuda.
const extractosDe = (d, c) => (c.saldoInicial ? ajustesDe(d, c.tarjetaId).filter((a) => a.fechaCorte <= c.saldoFecha && a.pagoTotal === c.valor) : []);
const idsOficio = (d) => (perfilesDe?.(d.ajustes) || []).flatMap((id) => PERFILES_GUIA.find((p) => p.id === id)?.categorias || []);
// W8: la misma sugerencia que Anotar (la del oficio, sin las de gastos fijos); si no, «Otros».
export const categoriaCompraPorDefecto = (d) => categoriaPorDefecto({ ultimaCategoriaId: null, categorias: d.categorias, tipo: 'gasto', delOficio: idsOficio(d), excluir: categoriasDeFijos(d.recurrentes, 'gasto') }) || 'cat-otros-gasto';
const opcionesCategorias = (d) => {
  const ids = idsOficio(d);
  return ordenarCategorias(d.categorias.filter((c) => c.tipo === 'gasto'), ids).map((c) => ({ valor: c.id, texto: c.nombre }));
};
const opcionesNegocios = (d) => d.negocios.map((n) => ({ valor: n.id, texto: n.nombre }));

const mesLargoDe = (m) => `${['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'][Number(m.slice(5, 7)) - 1]} de ${m.slice(0, 4)}`;

const YA_CONTADO = 'ya venía en lo que anotaste que debías';
const NOTA_ESTIMADO = 'Valores estimados. Si tu extracto dice otra cosa, toca «Corregir con mi extracto».';

// «Va 3 de 12 cuotas pagadas · cuota promedio $X (la primera $Y y baja cada mes)»: la cuota incluye los intereses si hay tasa.
function textoCuotas({ valor, n, k, tarjeta }) {
  const conTasa = tarjeta?.tasaMensual != null;
  if (!conTasa) return `Va ${k} de ${n} cuotas pagadas · cuota ${formatoPesos(Math.round(valor / n))} (sin intereses: anota la tasa de la tarjeta)`;
  const { primera, promedio } = cuotaCompra({ valor, cuotas: n, tarjeta });
  return `Va ${k} de ${n} cuotas pagadas · cuota promedio ${formatoPesos(promedio)} (la primera ${formatoPesos(primera)} y baja cada mes)`;
}

// Lo opcional de un formulario largo, plegado. Si un campo de adentro falla, se abre solo.
export const masOpciones = (contenido, abierto = false) => html`<details class="detalles mas-opciones"${abierto ? crudo(' open') : ''}><summary>Más opciones</summary><div class="detalles__cuerpo">${contenido}</div></details>`;
export function abrirSiFalla(form) {
  const d = form.querySelector('.mas-opciones');
  if (!d) return;
  new MutationObserver(() => {
    const e = d.querySelector('.campo__error');
    if (e && !d.open) { d.open = true; e.scrollIntoView?.({ block: 'center' }); }
  }).observe(d, { childList: true, subtree: true });
}

// ---------- Pantalla de una tarjeta ----------
registrarPantalla('tarjeta', { titulo: 'Tarjeta', pestaña: 'deudas', atras: 'deudas', render: renderTarjeta });

function textoDias(dias) {
  if (dias === 0) return 'vence hoy';
  if (dias === 1) return 'vence mañana';
  if (dias > 1) return `vence en ${dias} días`;
  return `venció hace ${-dias} día${dias === -1 ? '' : 's'}`;
}

const botonCorregir = (c) => boton('Corregir lo que ya debías', { variante: 'secundario', chico: true, attrs: { 'data-accion': 'editar-compra', 'data-id': c.id } });

// El próximo pago con su fecha: el mismo valor de la Agenda, Inicio y Deudas.
const lineaProximo = (p) => (p ? html`<p class="texto-2">Próximo pago: <strong>${formatoPesos(p.valor)}</strong>${p.estimado ? ' (estimado)' : ''} · antes ${conDel(p.fechaLimite)}.</p>` : '');

function bloqueExtracto(t, e, h, m, { avisoMinimo = false, inicial = null, proximo = null } = {}) {
  const u = e.ultimo;
  if (e.saldo === 0 && e.compras.length) { // X24
    return html`<div class="tarjeta pila pila--chica">
      <h2 class="seccion-titulo">Tu extracto</h2>
      <p class="dt-ok"><strong>Pagada por completo</strong> ✓</p>
      <p class="texto-2">No debes nada en esta tarjeta. Tu próximo corte es ${conEl(e.proximoCorte)}.</p>
      ${u ? html`<div>${boton(u.estimado ? 'Corregir con mi extracto' : 'Cambiar lo que corregí', { variante: 'secundario', chico: true, attrs: { 'data-accion': 'ajustar' } })}</div>` : ''}
    </div>`;
  }
  if (!u) {
    return html`<div class="tarjeta pila pila--chica">
      <h2 class="seccion-titulo">Tu extracto</h2>
      <p class="texto-2">Todavía no hay extracto. Tu próximo corte es ${conEl(e.proximoCorte)}.</p>
      ${m.cubierto ? html`<p class="dt-ok"><strong>Ya pagaste el mínimo ${conDel(m.fechaLimite)}</strong> ✓</p>` : ''}
      ${lineaProximo(proximo)}
      ${inicial ? html`<div>${botonCorregir(inicial)}</div>` : ''}
    </div>`;
  }
  const dias = diasEntre(h, u.fechaLimite);
  const minimoPagado = e.pendienteMinimo === 0;
  const atrasada = u.estado !== 'vencido' && !!atrasoTarjeta(e); // debe extractos anteriores aunque el último no haya vencido
  const tono = u.estado === 'vencido' || atrasada ? 'peligro' : u.estado === 'pagado-total' ? 'ok' : u.estado === 'pagado-minimo' ? 'alerta' : 'neutro';
  const texto = atrasada ? 'Con pagos atrasados' : u.estado === 'pagado-total' ? 'Pagado por completo' : u.estado === 'pagado-minimo' ? 'Mínimo pagado' : u.estado === 'vencido' ? 'Vencido' : textoDias(dias);
  return html`<div class="tarjeta pila">
    <div class="hilera hilera--entre"><h2 class="seccion-titulo">Último extracto · corte ${formatoCorto(u.fechaCorte)}</h2>${etiqueta(u.estimado ? 'Estimado' : 'Del banco', u.estimado ? 'neutro' : 'ok')}</div>
    <div class="rejilla-2">
      <div><div class="texto-2">Pago mínimo ${ayuda('pago-minimo')}</div>${minimoPagado ? html`<div class="dt-ok"><strong>Ya está pagado</strong> ✓</div>${u.pagoMinimo > 0 ? html`<div class="texto-2 dt-pequeno">Era de ${formatoPesos(u.pagoMinimo)}</div>` : ''}` : cifra(e.pendienteMinimo, { tam: 'l' })}</div>
      <div><div class="texto-2">Pago total ${ayuda('pago-total')}</div>${cifra(Math.max(0, u.pagoTotal - u.pagado), { tam: 'l' })}</div>
    </div>
    <div class="hilera hilera--entre"><span class="texto-2">Fecha límite ${ayuda('fecha-limite')} · ${formatoFecha(u.fechaLimite)}</span>${etiqueta(texto, tono)}</div>
    ${m.cubierto && proximo?.fechaCorte !== u.fechaCorte ? html`<div class="dt-ok"><strong>Ya pagaste también el mínimo ${conDel(m.fechaLimite)}</strong> ✓</div>` : ''}
    ${proximo && proximo.fechaCorte !== u.fechaCorte ? lineaProximo(proximo) : ''}
    ${u.ajuste ? (u.intereses + u.manejo + u.ajuste > 0 ? html`<div class="texto-2 dt-pequeno">Incluye ${formatoPesos(u.intereses + u.manejo + u.ajuste)} de intereses y manejo, según tu extracto.</div>` : '')
      : u.intereses + u.manejo > 0 ? html`<div class="texto-2 dt-pequeno">Incluye ${formatoPesos(u.intereses)} de intereses ${ayuda('interes-tarjeta')} y ${formatoPesos(u.manejo)} de manejo ${ayuda('cuota-manejo')}.</div>` : ''}
    ${m.anteriores > 0 ? html`<div class="texto-2 dt-pequeno">Incluye ${formatoPesos(m.anteriores)} de extractos anteriores sin pagar.</div>` : ''}
    ${avisoMinimo && u.estimado ? html`<div class="banner banner--info">${AVISO_MINIMO_36}</div>`
    : u.estimado ? html`<div class="banner banner--info"><span class="banner__texto">${NOTA_ESTIMADO} ${ayuda('estimado-extracto')}</span></div>` : ''}
    ${t.tasaMensual == null && atrasoTarjeta(e) ? html`<p class="texto-2">Tu banco cobra intereses por el atraso: se ajustan al ver el extracto.</p>` : ''}
    <div class="hilera hilera--envolver">
      ${boton(u.estimado ? 'Corregir con mi extracto' : 'Cambiar lo que corregí', { variante: 'secundario', chico: true, attrs: { 'data-accion': 'ajustar' } })}
      ${inicial?.saldoFecha >= u.fechaCorte ? botonCorregir(inicial) : ''}
    </div>
  </div>`;
}

async function renderTarjeta(cont, { id }) {
  const d = store.datos();
  const t = store.obtener('tarjetas', id);
  if (!t) { pintar(cont, listaVacia({ icono: 'tarjeta', titulo: 'No encontramos esa tarjeta', accion: { texto: 'Ver mis deudas', ruta: 'deudas' } })); return; }
  const h = hoy();
  const e = estadoDe(d, t, h, { proyectar: true });
  const pct = Math.min(100, Math.round((e.saldo / t.cupo) * 100));

  // Cuotas ya pagadas de cada compra: las de extractos cuyo mínimo (o total) ya se pagó.
  const hayPagos = (d.pagosTarjeta || []).some((p) => !p.deleted && p.tarjetaId === t.id);
  const pagadas = new Map();
  for (const x of e.extractos) if (!x.proyectado && (x.estado === 'pagado-minimo' || x.estado === 'pagado-total')) for (const dt of x.detalle) pagadas.set(dt.compraId, Math.max(pagadas.get(dt.compraId) || 0, dt.cuotaN));
  const saldadas = new Set(e.compras.filter((c) => c.restante + c.fact === 0).map((c) => c.id));
  const compras = comprasDe(d, t.id).sort((a, b) => b.fecha.localeCompare(a.fecha));
  const pagos = pagosDe(d, t.id).sort((a, b) => b.fecha.localeCompare(a.fecha));
  const anteriores = e.extractos.filter((x) => !x.proyectado && x !== e.ultimo).reverse();
  const cuentas = new Map(d.cuentas.map((c) => [c.id, c.nombre]));

  const contenido = html`
    <div class="pila pila--grande">
      <div class="dt-tarjeta${t.archivada ? ' dt-tarjeta--archivada' : ''}" aria-label="Tarjeta ${t.nombre}">
        <div class="dt-tarjeta__arriba"><span class="dt-tarjeta__banco">${t.banco || 'Tarjeta de crédito'}</span></div>
        <div class="dt-tarjeta__numero">${t.ultimos4 ? `•••• •••• •••• ${t.ultimos4}` : '•••• •••• •••• ••••'}</div>
        <div class="dt-tarjeta__abajo"><span class="dt-tarjeta__nombre">${t.nombre}</span><span class="dt-tarjeta__corte">Corte día ${t.diaCorte} · Pago día ${t.diaPago}</span></div>
      </div>

      ${t.archivada ? html`<div class="hilera hilera--entre">${etiqueta('Oculta')}<span class="texto-2 dt-pequeno">Sus gastos siguen en los reportes.</span></div>` : ''}

      <div class="tarjeta pila">
        <div class="hilera hilera--entre hilera--envolver"><span class="texto-2">Cupo disponible ${ayuda('cupo-disponible')}</span><span class="texto-2">de ${formatoPesos(t.cupo)}</span></div>
        ${cifra(e.cupoDisponible, { tam: 'xl' })}
        <div class="dt-cupo" role="img" aria-label="Has usado el ${pct} % del cupo"><span class="dt-cupo__uso${pct >= 90 ? ' dt-cupo__uso--alto' : ''}" style="width:${pct}%"></span></div>
        <div class="hilera hilera--entre hilera--envolver dt-cupo-cifras"><span>Usado (lo que debes) <strong class="dt-debe">${formatoPesos(e.saldo)}</strong></span><span>Disponible <strong>${formatoPesos(e.cupoDisponible)}</strong></span></div>
        ${e.aFavor > 0 ? html`<p class="dt-ok"><strong>Tienes ${formatoPesos(e.aFavor)} a favor</strong>: cubre lo próximo que compres.</p>` : ''}
        <div class="texto-2 dt-pequeno">Próximo corte ${ayuda('fecha-corte')}: ${formatoFecha(e.proximoCorte)}. Tasa: ${t.tasaMensual == null ? 'no la registraste' : `${formatoPorcentaje(t.tasaMensual / 100)} mensual`}${t.cuotaManejo > 0 ? ` · Manejo ${formatoPesos(t.cuotaManejo)}` : ''}.</div>
      </div>

      ${bloqueExtracto(t, e, h, proximoPagoMinimo(e), { proximo: pagosPedidos(e, pagaTodo(d, t, e))[0], avisoMinimo: compras.some((c) => c.formaPago === 'minimo'), inicial: compras.find((c) => c.saldoInicial) })}

      <div class="hilera hilera--envolver">
        ${e.saldo > 0 ? boton('Ya pagué', { attrs: { 'data-accion': 'pagar' } }) : ''}
        ${t.archivada ? boton('Volver a usarla', { variante: e.saldo > 0 ? 'secundario' : 'primario', attrs: { 'data-accion': 'reactivar' } }) : boton('Compré con esta tarjeta', { variante: e.saldo > 0 ? 'secundario' : 'primario', attrs: { 'data-accion': 'compra' } })}
        ${boton('Editar', { variante: 'texto', attrs: { 'data-accion': 'editar' } })}
      </div>

      ${e.costoSoloMinimo > 0 ? html`<div class="banner banner--info"><span class="banner__texto">Pagando solo el mínimo, los intereses llegan a <strong>${formatoPesos(e.costoSoloMinimo)}</strong> ${ayuda('costo-minimo')}. Pagar más los baja.</span></div>` : ''}

      <section class="pila pila--chica">
        <h2 class="seccion-titulo">Compras</h2>
        ${compras.length ? html`<div class="lista">${compras.map((c) => {
          const k = pagadas.get(c.id) || 0;
          const n = c.formaPago === 'minimo' ? 36 : c.cuotas;
          const aviso = k === 0 && hayPagos ? ' · tus pagos ya bajaron el saldo; las cuotas se marcan al cerrar el extracto' : '';
          const sub = !c.saldoFecha && c.fecha < e.desde ? `${formatoFecha(c.fecha)} · ${YA_CONTADO}` : saldadas.has(c.id) ? `${formatoFecha(c.fecha)} · Saldada ✓` : n > 1 ? `${formatoFecha(c.fecha)} · ${textoCuotas({ valor: c.valor, n, k, tarjeta: t })}${aviso}` : `${formatoFecha(c.fecha)} · a 1 cuota`;
          return fila({ titulo: c.saldoInicial && c.descripcion === 'Saldo que ya debías' ? 'Lo que ya debías antes de Luka$' : c.descripcion || (c.avance ? 'Avance en efectivo' : 'Compra'), subtitulo: c.avance ? `${sub} · avance en efectivo` : sub, derecha: formatoPesos(c.valor), avatar: icono(movimientoDeCompra(d, c) ? 'caja' : 'compras'), attrs: { 'data-accion': 'editar-compra', 'data-id': c.id } });
        })}</div>` : html`<p class="texto-2">Aún no registras compras con esta tarjeta.</p>`}
      </section>

      ${pagos.length ? html`<section class="pila pila--chica">
        <h2 class="seccion-titulo">Pagos a la tarjeta</h2>
        <div class="lista">${pagos.map((p) => fila({ titulo: `Pago de ${formatoPesos(p.valor)}`, subtitulo: `${formatoFecha(p.fecha)} · desde ${cuentas.get(p.cuentaId) || 'una cuenta'}${p.fecha < e.desde ? ` · ${YA_CONTADO}` : ''}`, avatar: icono('check'), attrs: { 'data-accion': 'editar-pago', 'data-id': p.id } }))}</div>
      </section>` : ''}

      ${anteriores.length ? html`<details class="detalles"><summary>Extractos anteriores (${anteriores.length})</summary>
        <div class="lista">${anteriores.map((x) => fila({
          titulo: `Corte ${formatoFecha(x.fechaCorte)}`,
          subtitulo: `Mínimo ${formatoPesos(x.pagoMinimo)} · Total ${formatoPesos(x.pagoTotal)}`,
          derecha: etiqueta(x.estado === 'pagado-total' ? 'Pagado' : x.estado === 'pagado-minimo' ? 'Mínimo' : x.estado === 'vencido' ? 'Vencido' : 'Pendiente', x.estado === 'pagado-total' ? 'ok' : x.estado === 'vencido' ? 'peligro' : 'neutro'),
        }))}</div></details>` : ''}
    </div>`;

  pintar(cont, contenido, {
    compra: () => abrirCompraTarjeta({ tarjetaId: t.id }),
    pagar: () => abrirPagarTarjeta(t.id),
    editar: () => abrirFormTarjeta({ id: t.id }),
    reactivar: async () => { await store.actualizar('tarjetas', t.id, { archivada: false }); toast('Tarjeta activa de nuevo', { tipo: 'ok' }); },
    ajustar: () => abrirAjustarExtracto(t.id),
    'editar-compra': (el) => abrirCompraTarjeta({ id: el.dataset.id }),
    'editar-pago': (el) => abrirPagarTarjeta(t.id, { pagoId: el.dataset.id }),
  });
}

// ---------- Formulario de tarjeta ----------
export function abrirFormTarjeta({ id = null } = {}) {
  const t = id ? store.obtener('tarjetas', id) : null;
  if (id && !t) { toast('No encontramos esa tarjeta', { tipo: 'error' }); return Promise.resolve(null); }
  return hojaForm({
    titulo: t ? 'Editar tarjeta' : 'Nueva tarjeta de crédito',
    contenido: html`
      <form class="pila" novalidate>
        ${campoTexto({ nombre: 'nombre', etiqueta: 'Nombre', valor: t?.nombre || '', requerido: true, placeholder: 'Ej. Visa Banco Ejemplo' })}
        ${campoTexto({ nombre: 'banco', etiqueta: 'Banco (opcional)', valor: t?.banco || '', placeholder: 'Escribe o elige de la lista', attrs: { list: 'bancos-co', autocomplete: 'off' } })}${listaBancos()}
        ${campoDinero({ nombre: 'cupo', etiqueta: 'Cupo', valor: t?.cupo ?? null, requerido: true })}
        <div class="rejilla-2">
          ${campoTexto({ nombre: 'diaCorte', etiqueta: 'Día de corte', valor: t?.diaCorte ?? '', tipo: 'number', requerido: true, placeholder: 'Ej. 15', attrs: { min: '1', max: '31', inputmode: 'numeric' } })}
          ${campoTexto({ nombre: 'diaPago', etiqueta: 'Día límite de pago', valor: t?.diaPago ?? '', tipo: 'number', requerido: true, placeholder: 'Ej. 15', attrs: { min: '1', max: '31', inputmode: 'numeric' } })}
        </div>
        <p class="texto-2 dt-pequeno">Corte: el día en que el banco cierra la cuenta del mes. Límite de pago: hasta cuándo puedes pagarla.</p>
        ${t ? segmentado({ nombre: 'formaPago', etiqueta: '¿Cómo pagas esta tarjeta?', opciones: [{ valor: 'total', texto: 'Todo cada mes' }, { valor: 'minimo', texto: 'El mínimo o por cuotas' }], valor: pagaTodo(store.datos(), t) ? 'total' : 'minimo' }) : html`${campoDinero({ nombre: 'deudaInicial', etiqueta: '¿Ya debes algo en esta tarjeta?', valor: null, ayuda: 'No cuenta como gasto nuevo.' })}
        <div data-forma>${segmentado({ nombre: 'formaPago', etiqueta: '¿Cómo pagas esta tarjeta?', opciones: [{ valor: 'total', texto: 'Todo cada mes' }, { valor: 'minimo', texto: 'El mínimo' }, { valor: 'cuotas', texto: 'En cuotas' }], valor: 'total' })}</div>
        <p class="texto-2 dt-pequeno" data-aviso-36>${AVISO_MINIMO_36}</p>
        <div data-cuotas-ini hidden>${campoTexto({ nombre: 'cuotasInicial', etiqueta: '¿A cuántas cuotas?', valor: '', tipo: 'number', placeholder: 'Ej. 12', attrs: { min: '1', max: '36', inputmode: 'numeric' } })}</div>
        <div class="pila" data-cuando hidden>
          ${segmentado({ nombre: 'atrasada', etiqueta: '¿Está atrasada?', opciones: [{ valor: 'no', texto: 'No' }, { valor: 'si', texto: 'Sí' }], valor: 'no' })}
          ${campoFecha({ nombre: 'fechaPago', etiqueta: '¿Cuándo te toca pagar?', valor: '' })}
          <div data-minimo-ini>${campoDinero({ nombre: 'minimoInicial', etiqueta: 'Pago mínimo de tu extracto (opcional)', valor: null, ayuda: 'Si lo dejas vacío, lo calculamos.' })}</div>
        </div>`}
        ${masOpciones(html`
          ${campoTexto({
            nombre: 'ultimos4', etiqueta: 'Últimos 4 dígitos (opcional)', valor: t?.ultimos4 || '', tipo: 'text',
            ayuda: 'Nunca escribas el número completo ni el código de seguridad: Luka$ no los necesita',
            attrs: { maxlength: '4', inputmode: 'numeric', autocomplete: 'off', pattern: '[0-9]*' },
          })}
          ${campoTexto({
            nombre: 'tasaMensual', etiqueta: 'Tasa de interés mensual, % (opcional)', valor: t?.tasaMensual ?? '', tipo: 'number',
            ayuda: 'Está en tu extracto o en la app del banco. Si la dejas vacía no se estiman intereses.', attrs: { min: '0', max: '10', step: '0.01', inputmode: 'decimal' },
          })}
          ${campoDinero({ nombre: 'cuotaManejo', etiqueta: 'Cuota de manejo mensual', valor: t?.cuotaManejo ?? 0, ayuda: '0 si no te cobran.' })}`)}
        ${boton(t ? 'Guardar cambios' : 'Guardar tarjeta', { tipo: 'submit', bloque: true })}
        ${t && !t.archivada ? html`<div class="dt-borrar">${boton('Quitar esta tarjeta', { variante: 'texto', bloque: true, attrs: { 'data-quitar': '1' } })}</div>` : ''}
      </form>`,
  }, (el, cerrar) => {
    const form = $('form', el);
    abrirSiFalla(form);
    const cajaCuotas = $('[data-cuotas-ini]', form);
    const formaElegida = () => form.querySelector('input[name="formaPago"]:checked')?.value || 'total';
    const aviso36 = $('[data-aviso-36]', form);
    const mostrarCuotas = () => { if (cajaCuotas) cajaCuotas.hidden = formaElegida() !== 'cuotas'; if (aviso36) aviso36.hidden = formaElegida() !== 'minimo'; };
    $('[data-forma]', form)?.addEventListener('change', mostrarCuotas);
    mostrarCuotas();
    // X14: propone la próxima fecha de pago (o la última que pasó, si está atrasada) hasta que la persona escriba otra.
    const cajaCuando = $('[data-cuando]', form);
    let fechaEscrita = false;
    const proponerPago = (ev) => {
      const dias = { diaCorte: Number(form.elements.diaCorte.value), diaPago: Number(form.elements.diaPago.value) };
      const conDias = Object.values(dias).every((n) => Number.isInteger(n) && n >= 1 && n <= 31);
      cajaCuando.hidden = !(conDias && revisarPesos(form.elements.deudaInicial.value).valor > 0);
      if (cajaCuando.hidden) return;
      if (ev.target.name === 'fechaPago') fechaEscrita = true;
      if (ev.target.name === 'atrasada') fechaEscrita = false;
      const campo = form.elements.fechaPago;
      const f = fechasDePago(dias, hoy());
      if (!fechaEscrita) campo.value = form.elements.atrasada.value === 'si' ? f.vencida : f.proxima;
      $('[data-minimo-ini]', form).hidden = formaElegida() === 'total' || !esFechaValida(campo.value) || !fechaDeudaInicial(dias, campo.value, hoy()).yaCorto;
    };
    if (cajaCuando) for (const ev of ['input', 'change']) form.addEventListener(ev, proponerPago);
    $('[data-quitar]', form)?.addEventListener('click', async () => {
      const d = store.datos();
      const usada = comprasDe(d, t.id).length || pagosDe(d, t.id).length;
      if (usada && estadoDe(d, t, hoy()).saldo > 0) { toast('Todavía debes plata en esta tarjeta: págala antes de quitarla.', { tipo: 'error' }); return; }
      const ok = await confirmar({
        titulo: 'Quitar tarjeta',
        mensaje: usada ? 'Tiene compras y pagos: se oculta (sale de tus listas, pero sus gastos quedan en los reportes). No se borra nada.' : '¿Quitar esta tarjeta?',
        aceptar: usada ? 'Ocultar' : 'Quitar', peligro: true,
      });
      if (!ok) return;
      if (usada) await store.actualizar('tarjetas', t.id, { archivada: true }); else await store.borrar('tarjetas', t.id);
      toast(usada ? 'Tarjeta oculta' : 'Tarjeta quitada', { tipo: 'info', duracion: 6000, accion: { texto: 'Deshacer', alTocar: () => store.fijar('tarjetas', t.id, usada ? { archivada: false } : {}) } });
      cerrar('quitada');
      await pausa();
      ir('deudas'); // X68
    });
    alEnviar(form, async (v) => {
      const campos = {
        nombre: String(v.nombre || '').trim(), banco: String(v.banco || '').trim(),
        ultimos4: String(v.ultimos4 || '').trim(), cupo: v.cupo,
        diaCorte: v.diaCorte, diaPago: v.diaPago,
        tasaMensual: v.tasaMensual === null || v.tasaMensual === undefined || Number.isNaN(v.tasaMensual) ? null : v.tasaMensual,
        cuotaManejo: v.cuotaManejo ?? 0,
      };
      const forma = ['total', 'minimo', 'cuotas'].includes(v.formaPago) ? v.formaPago : formaElegida();
      campos.pagaTotal = forma === 'total';
      const r = validarTarjeta(campos);
      mostrarErrores(form, {});
      const errores = { ...r.errores };
      const deuda = Number.isInteger(v.deudaInicial) && v.deudaInicial > 0 ? v.deudaInicial : 0;
      const hoyF = hoy();
      const cuotasEscritas = v.cuotasInicial === '' || v.cuotasInicial == null || Number.isNaN(Number(v.cuotasInicial)) ? null : Number(v.cuotasInicial);
      // «Todo cada mes» = 1 cuota; «El mínimo» se calcula a 36 cuotas; «En cuotas» usa las cuotas escritas.
      const cuotasIni = forma === 'total' ? 1 : forma === 'minimo' ? 36 : cuotasEscritas;
      if (!t && deuda) {
        if (forma === 'cuotas' && cuotasEscritas === null) errores.cuotasInicial = 'Escribe a cuántas cuotas';
        else if (!Number.isInteger(cuotasIni) || cuotasIni < 1 || cuotasIni > 36) errores.cuotasInicial = 'Las cuotas van de 1 a 36';
        if (Number.isInteger(campos.cupo) && deuda > campos.cupo) errores.deudaInicial = `No puede superar el cupo de ${formatoPesos(campos.cupo)}`;
        if (r.ok) {
          if (!esFechaValida(v.fechaPago)) errores.fechaPago = 'Escribe la fecha de pago';
          else if (v.atrasada === 'si' && v.fechaPago >= hoyF) errores.fechaPago = 'Si está atrasada, escribe la fecha en que te tocaba pagar';
          else if (v.atrasada !== 'si' && v.fechaPago < hoyF) errores.fechaPago = 'Esa fecha ya pasó. Si no has pagado, marca que está atrasada';
        }
      }
      const ini = !t && deuda && r.ok && !errores.fechaPago ? fechaDeudaInicial(campos, v.fechaPago, hoyF) : null;
      const minimo = ini?.yaCorto && forma !== 'total' ? v.minimoInicial : null;
      if (minimo != null && !(Number.isInteger(minimo) && minimo >= 0)) errores.minimoInicial = 'Escribe el pago mínimo';
      else if (minimo > deuda) errores.minimoInicial = 'El mínimo no puede ser mayor que lo que debes';
      if (Object.keys(errores).length) { mostrarErroresSeguro(form, errores); return; }
      const ultimo = t && campos.diaCorte !== t.diaCorte ? estadoDe(store.datos(), t, hoyF).ultimo : null;
      if (ultimo) campos.cortesAnteriores = cambiarCorte(t, ultimo, hoyF);
      const g = t ? await store.actualizar('tarjetas', t.id, campos) : await store.crear('tarjetas', { ...campos, archivada: false });
      if (ini) await store.crear('comprasTarjeta', { tarjetaId: g.id, descripcion: 'Lo que ya debías antes de Luka$', valor: deuda, cuotas: cuotasIni, formaPago: forma, fecha: ini.fecha, saldoFecha: hoyF, categoriaId: 'cat-otros-gasto', negocioId: 'neg-personal', nota: '', saldoInicial: true });
      if (minimo > 0) {
        const { fechaCorte } = estadoDe(store.datos(), g, hoyF).ultimo;
        await store.fijar('ajustesExtracto', `${g.id}:${fechaCorte}`, { tarjetaId: g.id, fechaCorte, pagoMinimo: minimo, pagoTotal: deuda });
      }
      toast(ultimo ? 'Tarjeta actualizada. El nuevo día de corte vale desde el próximo extracto' : t ? 'Tarjeta actualizada' : 'Tarjeta guardada', { tipo: 'ok' });
      cerrar(g.id);
    });
  });
}

// ---------- Compra con tarjeta ----------

// Lo común al formulario de compra y a «Anotar»: la tasa que falta y cuánto queda la cuota.
export const cajaCuotas = () => html`
  <div data-tasa hidden>${campoTexto({ nombre: 'tasaTarjeta', etiqueta: 'Tasa de interés mensual de la tarjeta (%)', valor: '', tipo: 'number', ayuda: 'Está en tu extracto. Se guarda en la tarjeta.', attrs: { min: '0', max: '10', step: '0.01', inputmode: 'decimal' } })}</div>
  <div class="texto-2" data-cuotas-vista aria-live="polite"></div>`;

/** Repinta la vista de cuotas al escribir; `idTarjeta()` dice cuál está elegida. Devuelve la función para repintar. */
export function conectarCuotas(form, idTarjeta) {
  const pintarVista = () => {
    const vista = $('[data-cuotas-vista]', form);
    const val = revisarPesos(form.elements.valor.value).valor || 0;
    const n = form.elements.cuotas.value === '' ? 1 : Number(form.elements.cuotas.value);
    const t = idTarjeta() ? store.obtener('tarjetas', idTarjeta()) : null;
    const avance = !!form.elements.avance?.checked;
    $('[data-tasa]', form).hidden = !(t && (n > 1 || avance) && t.tasaMensual == null);
    if (!(t && val > 0 && Number.isInteger(n) && n >= 1)) { vista.textContent = ''; return; }
    const cuota = `${n} cuota${n === 1 ? '' : 's'} de ${formatoPesos(Math.ceil(val / n))}`;
    if (n === 1 && !avance) { vista.textContent = `${cuota} · A 1 cuota no pagas intereses`; return; }
    // Si la tarjeta no tiene tasa pero la persona la escribe aquí, se usa para estimar (y se guarda con la compra).
    const tasaEscrita = Number(String(form.elements.tasaTarjeta?.value || '').replace(',', '.'));
    const tasa = t.tasaMensual != null ? t.tasaMensual : tasaEscrita > 0 && tasaEscrita <= 10 ? tasaEscrita : null;
    if (tasa == null) { vista.textContent = `${cuota} · Escribe la tasa de la tarjeta para calcular los intereses`; return; }
    const i = interesCompraCuotas({ valor: val, cuotas: n, avance, tarjeta: { ...t, tasaMensual: tasa } });
    vista.textContent = `Cuota aprox. ${formatoPesos(Math.round((val + i) / n))} al mes (con intereses). Te cuesta ${formatoPesos(i)} de intereses.`;
  };
  form.addEventListener('input', pintarVista);
  form.addEventListener('change', pintarVista);
  return pintarVista;
}

/** Valida y guarda una compra (nueva o editada). Devuelve el id, o null si quedaron errores a la vista. */
export async function guardarCompraTarjeta(form, t, compra, tasaEscrita, editada = null) {
  const d = store.datos();
  const hoyF = hoy();
  const r = validarCompraTarjeta({ tarjeta: t, estado: estadoDe(d, t, hoyF, { sinCompra: editada?.id }), compra, hoy: hoyF });
  mostrarErrores(form, {});
  if (!r.ok) { mostrarErroresSeguro(form, r.errores); return null; }
  // La tasa solo se guarda si la persona la escribió y la tarjeta no la tenía.
  const tasaNueva = Number(String(tasaEscrita ?? '').replace(',', '.'));
  if (t.tasaMensual == null && String(tasaEscrita ?? '').trim() !== '' && tasaNueva >= 0 && tasaNueva <= 10) await store.actualizar('tarjetas', t.id, { tasaMensual: tasaNueva });
  if (editada) {
    for (const a of extractosDe(d, editada)) await store.actualizar('ajustesExtracto', a.id, { pagoTotal: compra.valor, pagoMinimo: Math.min(a.pagoMinimo, compra.valor) });
    await store.actualizar('comprasTarjeta', editada.id, compra);
    toast('Compra actualizada', { tipo: 'ok' });
    return editada.id;
  }
  const antes = resumenDeudasInicio(d, hoyF);
  const c = await store.crear('comprasTarjeta', compra);
  let ojo = ''; // va en el mismo aviso: uno aparte nunca salía, porque «Deshacer» no se tapa
  if (antes.hay) { // R6 #34: con deudas en plan, cuenta cuánto subió y cuándo quedarías libre
    const despues = resumenDeudasInicio(store.datos(), hoyF);
    const subio = despues.debes - antes.debes;
    if (subio > 0 && compra.valor >= 200000) ojo = ` Ojo: debes ${formatoPesos(subio)} más${despues.mesLibre && despues.mesLibre !== antes.mesLibre ? ` y terminas de pagar en ${mesLargoDe(despues.mesLibre)}` : ''}.`;
  }
  toast(`${compra.avance ? '¡Avance anotado!' : '¡Compra anotada!'}${ojo}`, { tipo: 'ok', accion: { texto: 'Deshacer', alTocar: async () => {
    try { await store.borrar('comprasTarjeta', c.id); toast('Listo, se deshizo', { tipo: 'ok' }); }
    catch (e) { console.error('Deshacer compra:', e?.message); toast('No se pudo deshacer', { tipo: 'error' }); }
  } } });
  return c.id;
}

export async function abrirCompraTarjeta({ tarjetaId = null, id = null } = {}) {
  const d0 = store.datos();
  const editada = id ? store.obtener('comprasTarjeta', id) : null;
  if (id && !editada) { toast('No encontramos esa compra', { tipo: 'error' }); return null; }
  if (movimientoDeCompra(d0, editada)) return abrirOrigen('movInventario', editada.movInventarioId); // X17: la mercancía se corrige en Inventario
  const tid = editada?.tarjetaId || tarjetaId;
  if (!editada && !tarjetasActivas(d0).length) { toast('Primero crea una tarjeta.', { tipo: 'info' }); return (await abrirFormTarjeta()) ? abrirCompraTarjeta({}) : null; }
  const hoyF = hoy();
  return hojaForm({
    titulo: editada?.saldoInicial ? 'Corregir lo que ya debías' : editada ? 'Editar compra' : 'Compré con tarjeta',
    contenido: html`
      <form class="pila" novalidate>
        ${selector({ nombre: 'tarjetaId', etiqueta: 'Tarjeta', opciones: opcionesTarjetas(d0, tid), valor: tid || tarjetasActivas(d0)[0].id, requerido: true })}
        ${campoTexto({ nombre: 'descripcion', etiqueta: 'Qué compraste', valor: editada?.descripcion || '', placeholder: 'Ej. Nevera, mercado, viaje' })}
        ${campoDinero({ nombre: 'valor', etiqueta: 'Valor de la compra', valor: editada?.valor ?? null, requerido: true })}
        <div class="rejilla-2">
          ${campoFecha({ nombre: 'fecha', etiqueta: 'Fecha', valor: editada?.fecha || hoyF, requerido: true, max: hoyF })}
          ${campoTexto({ nombre: 'cuotas', etiqueta: 'Cuotas (1 a 36)', valor: editada?.cuotas ?? '', tipo: 'number', requerido: true, placeholder: 'Ej. 6', attrs: { min: '1', max: '36', inputmode: 'numeric' } })}
        </div>
        ${editada?.saldoInicial ? '' : html`<div data-avance hidden>${selector({ nombre: 'cuentaId', etiqueta: '¿A qué cuenta entró esa plata?', opciones: opcionesCuentas(d0, { incluir: editada?.cuentaId }), valor: editada?.cuentaId || cuentaReciente(d0, 'entra') })}</div>`}
        <div data-compra>${selector({ nombre: 'categoriaId', etiqueta: 'Categoría', opciones: opcionesCategorias(d0), valor: editada?.categoriaId || categoriaCompraPorDefecto(d0) })}</div>
        ${mostrarNegocio(d0, editada) ? selector({ nombre: 'negocioId', etiqueta: 'Negocio', opciones: opcionesNegocios(d0), valor: editada?.negocioId || 'neg-personal' }) : ''}
        ${masOpciones(html`
          ${editada?.saldoInicial ? '' : html`<label class="hilera dt-marca"><input type="checkbox" name="avance"${editada?.avance ? ' checked' : ''}> <span>Es un avance en efectivo</span></label>`}
          ${campoArea({ nombre: 'nota', etiqueta: 'Nota (opcional)', valor: editada?.nota || '', filas: 2 })}`, !!(editada?.avance || editada?.nota))}
        ${cajaCuotas()}
        <p class="texto-2 dt-pequeno" data-compra>La compra aparece aparte, como compra con tarjeta. Los intereses cuentan como gasto el día del corte.</p>
        <p class="texto-2 dt-pequeno" data-avance hidden>No es gasto ni ingreso: sube tu cuenta y sube lo que debes. Cobra intereses desde el primer corte, aunque sea a 1 cuota.</p>
        ${boton(editada ? 'Guardar cambios' : 'Guardar compra', { tipo: 'submit', bloque: true })}
        ${editada ? html`<div class="dt-borrar">${boton('Borrar compra', { variante: 'texto', bloque: true, attrs: { 'data-eliminar': '1' } })}</div>` : ''}
      </form>`,
  }, (el, cerrar) => {
    const form = $('form', el);
    abrirSiFalla(form);
    const conAvance = () => {
      const si = !!form.elements.avance?.checked;
      for (const x of form.querySelectorAll('[data-avance]')) x.hidden = !si;
      for (const x of form.querySelectorAll('[data-compra]')) x.hidden = si;
    };
    form.addEventListener('change', conAvance);
    conAvance();
    conectarCuotas(form, () => form.elements.tarjetaId.value)();
    // «¿En qué?» manda también aquí, salvo que la persona ya eligiera a mano.
    let catTocada = !!editada;
    let negTocado = !!editada;
    form.elements.categoriaId.addEventListener('change', () => { catTocada = true; });
    form.elements.negocioId?.addEventListener('change', () => { negTocado = true; });
    form.elements.descripcion.addEventListener('input', (ev) => {
      if (!catTocada) form.elements.categoriaId.value = categoriaEscrita(ev.target.value, d0.categorias, categoriaCompraPorDefecto(d0));
      if (!negTocado && form.elements.negocioId) form.elements.negocioId.value = negocioPorTexto(ev.target.value, d0.negocios) || 'neg-personal';
    });
    $('[data-eliminar]', form)?.addEventListener('click', async () => {
      if (await confirmar({ titulo: 'Borrar compra', mensaje: `¿Borrar esta compra de ${formatoPesos(editada.valor)}? ${editada.avance ? 'La plata sale de la cuenta a la que entró y deja de contar en la tarjeta.' : 'Dejará de contar en el saldo de la tarjeta y en tus gastos.'}`, aceptar: 'Borrar', peligro: true })) {
        const pegados = extractosDe(store.datos(), editada);
        for (const a of pegados) await store.borrar('ajustesExtracto', a.id);
        await store.borrar('comprasTarjeta', editada.id);
        const deshacer = conDeshacer('comprasTarjeta', editada.id);
        const revivir = deshacer.accion.alTocar;
        deshacer.accion.alTocar = async () => { for (const a of pegados) await store.fijar('ajustesExtracto', a.id, {}); await revivir(); };
        toast('Compra borrada', deshacer);
        cerrar(null);
      }
    });
    alEnviar(form, async (v) => {
      const t = store.obtener('tarjetas', v.tarjetaId);
      if (!t) { mostrarErroresSeguro(form, { tarjetaId: 'Elige una tarjeta' }); return; }
      const compra = {
        tarjetaId: t.id, descripcion: String(v.descripcion || '').trim(), valor: v.valor, fecha: v.fecha,
        cuotas: v.cuotas === '' || v.cuotas == null || Number.isNaN(Number(v.cuotas)) ? 1 : Number(v.cuotas), categoriaId: v.categoriaId || 'cat-otros-gasto',
        negocioId: negocioAlGuardar(v.negocioId, editada?.negocioId), nota: String(v.nota || '').trim(),
      };
      // El avance no es un gasto: queda en «Otros» para no contar como gasto pequeño.
      const avance = !!form.elements.avance?.checked;
      if (avance) Object.assign(compra, { avance, cuentaId: form.elements.cuentaId.value || null, categoriaId: 'cat-otros-gasto' });
      else if (editada?.avance) Object.assign(compra, { avance, cuentaId: null });
      const guardado = await guardarCompraTarjeta(form, t, compra, v.tasaTarjeta, editada);
      if (guardado) cerrar(guardado);
    });
  });
}

// ---------- Pago a la tarjeta (es una transferencia, no un gasto) ----------
export async function abrirPagarTarjeta(tarjetaId = null, { pagoId = null, vacio = false } = {}) {
  const d0 = store.datos();
  const editado = pagoId ? store.obtener('pagosTarjeta', pagoId) : null;
  if (pagoId && !editado) { toast('No encontramos ese pago', { tipo: 'error' }); return null; }
  const tid = editado?.tarjetaId || tarjetaId;
  if (!tid && !tarjetasActivas(d0).length) { toast('Primero crea una tarjeta.', { tipo: 'info' }); return (await abrirFormTarjeta()) ? abrirPagarTarjeta() : null; }
  if (!editado && !(await asegurarCuenta())) return null;
  const hoyF = hoy();
  const inicial = store.obtener('tarjetas', tid || tarjetasActivas(d0)[0].id);
  // Lo que se propone para una tarjeta. X22: «Total» si la persona paga todo cada mes o si el mínimo ya es todo lo que debe.
  const propuesta = (t) => {
    const d = store.datos();
    const e = estadoDe(d, t, hoyF, { sinPago: pagoId });
    const m = minimoDe(d, t, hoyF, { sinPago: pagoId });
    return { e, m, minimo: m.valor || e.saldo, modo: pagaTodo(d, t, e) || !m.valor || m.valor >= e.saldo ? 'total' : 'minimo' };
  };
  const p0 = inicial ? propuesta(inicial) : null;
  const sugerido = editado ? editado.valor : p0.modo === 'total' ? p0.e.saldo : p0.minimo;

  return hojaForm({
    titulo: editado ? 'Editar pago de tarjeta' : 'Pagué la tarjeta',
    contenido: html`
      <form class="pila" novalidate>
        ${selector({ nombre: 'tarjetaId', etiqueta: 'Tarjeta', opciones: opcionesTarjetas(d0, tid), valor: tid || tarjetasActivas(d0)[0].id, requerido: true })}
        ${editado ? '' : html`<div data-modos>${segmentado({ nombre: 'modo', etiqueta: '¿Cuánto pagaste?', opciones: [{ valor: 'minimo', texto: 'Mínimo' }, { valor: 'total', texto: 'Total' }, { valor: 'otro', texto: 'Otro valor' }], valor: p0.modo })}</div>`}
        ${campoDinero({ nombre: 'valor', etiqueta: 'Valor pagado', valor: sugerido || null, requerido: true })}
        <div class="p-vista-previa" data-resumen aria-live="polite"></div>
        ${campoFecha({ nombre: 'fecha', etiqueta: 'Fecha', valor: editado?.fecha || hoyF, requerido: true, max: hoyF })}
        ${selector({ nombre: 'cuentaId', etiqueta: 'Lo pagué con', opciones: opcionesCuentas(d0, { incluir: editado?.cuentaId }), valor: editado?.cuentaId || cuentaPorDefecto(d0, sugerido), requerido: true })}
        ${masOpciones(campoArea({ nombre: 'nota', etiqueta: 'Nota (opcional)', valor: editado?.nota || '', filas: 2 }), !!editado?.nota)}
        <p class="texto-2 dt-pequeno">Este pago baja tu cuenta y lo que debes. No es un gasto nuevo: las compras ya lo fueron.</p>
        ${boton(editado ? 'Guardar cambios' : 'Guardar pago', { tipo: 'submit', bloque: true })}
        ${editado ? html`<div class="dt-borrar">${boton('Borrar pago', { variante: 'texto', bloque: true, attrs: { 'data-eliminar': '1' } })}</div>` : ''}
      </form>`,
  }, (el, cerrar) => {
    const form = $('form', el);
    const campoValor = $('input[name="valor"]', form);
    const resumen = $('[data-resumen]', form);
    const estadoActual = () => {
      const t = store.obtener('tarjetas', form.elements.tarjetaId.value);
      return t ? { t, ...propuesta(t) } : null;
    };
    const llenar = () => {
      const a = estadoActual(); if (!a || editado) return;
      const modo = form.elements.modo?.value;
      if (modo === 'minimo') campoValor.value = formatoMiles(a.minimo);
      else if (modo === 'total') campoValor.value = formatoMiles(a.e.saldo);
      else { campoValor.value = ''; campoValor.focus(); }
      mostrarResumen();
    };
    const elegirModo = (modo) => { for (const r of form.querySelectorAll('input[name="modo"]')) { r.checked = r.value === modo; r.closest('label')?.classList.toggle('chip--activo', r.checked); } };
    const mostrarResumen = () => {
      const a = estadoActual();
      resumen.textContent = a ? `Debes ${formatoPesos(a.e.saldo)}${a.m.cubierto ? ' · Ya pagaste el mínimo' : a.m.valor > 0 ? ` · ${textoPagoMinimo(a.m)}` : ''}` : '';
    };
    const revisar = () => {
      const a = estadoActual();
      const v = revisarPesos(campoValor.value).valor;
      if (v === null) { mostrarResumen(); return; } // valor no entendido: queda el aviso del campo
      errorCampo(campoValor, a && v > a.e.saldo ? `El pago supera el saldo de ${formatoPesos(a.e.saldo)}` : null);
      mostrarResumen();
    };
    form.addEventListener('input', revisar);
    form.addEventListener('change', revisar);
    // R6 #32: si el valor escrito ya no es el de la chip elegida, pasa a «Otro valor».
    campoValor.addEventListener('input', () => {
      const a = estadoActual(); const modo = form.elements.modo?.value;
      if (!a || editado || !modo || modo === 'otro') return;
      const esperado = modo === 'minimo' ? a.minimo : a.e.saldo;
      if (revisarPesos(campoValor.value).valor === esperado) return;
      elegirModo('otro');
    });
    form.elements.tarjetaId.addEventListener('change', () => { const a = estadoActual(); if (a) elegirModo(a.modo); llenar(); });
    $('[data-modos]', form)?.addEventListener('change', llenar);
    mostrarResumen();
    const otroValor = () => { elegirModo('otro'); campoValor.value = ''; mostrarResumen(); campoValor.focus(); };
    if (vacio) setTimeout(otroValor, 50);

    $('[data-eliminar]', form)?.addEventListener('click', async () => {
      if (await confirmar({ titulo: 'Borrar pago', mensaje: `¿Borrar este pago de ${formatoPesos(editado.valor)}? La plata vuelve a tu cuenta y la deuda de la tarjeta sube.`, aceptar: 'Borrar', peligro: true })) {
        await store.borrar('pagosTarjeta', editado.id);
        toast('Pago borrado', conDeshacer('pagosTarjeta', editado.id));
        cerrar(null);
      }
    });
    alEnviar(form, async (v) => {
      const a = estadoActual();
      if (!a) { mostrarErroresSeguro(form, { tarjetaId: 'Elige una tarjeta' }); return; }
      const pago = { valor: v.valor, fecha: v.fecha, cuentaId: v.cuentaId || null };
      // El pago se aplica en su fecha: no puede superar lo que se debía ese día.
      const eFecha = esFechaValida(v.fecha) && v.fecha <= hoyF ? estadoDe(store.datos(), a.t, v.fecha, { sinPago: pagoId }) : a.e;
      const r = validarPagoTarjeta({ estado: { saldo: Math.min(a.e.saldo, eFecha.saldo), desde: a.e.desde }, pago, hoy: hoyF });
      mostrarErrores(form, {});
      if (!r.ok) { mostrarErroresSeguro(form, r.errores); return; }
      const anterior = editado && editado.cuentaId === v.cuentaId ? editado.valor : 0;
      const min = a.m;
      if (!editado && !min.cubierto && min.valor > 0 && v.valor < min.valor && v.valor < a.e.saldo
        && !(await confirmar({ titulo: 'Es menos que el mínimo', mensaje: 'Es menos que el mínimo: te pueden cobrar intereses de mora. ¿Lo guardas así?', aceptar: 'Guardar así' }))) return;
      const cuentaElegida = await elegirCuenta({ cuentaId: v.cuentaId, valor: v.valor, anterior, otroValor });
      if (!cuentaElegida) return;
      const selCuenta = form.querySelector('[name="cuentaId"]');
      if (selCuenta) selCuenta.value = cuentaElegida;
      const campos = { tarjetaId: a.t.id, valor: v.valor, fecha: v.fecha, cuentaId: cuentaElegida, nota: String(v.nota || '').trim() };
      if (editado) { await store.actualizar('pagosTarjeta', editado.id, campos); toast('Pago actualizado', { tipo: 'ok' }); cerrar(editado.id); return; }
      const c = await store.crear('pagosTarjeta', campos);
      celebrar('¡Pago de tarjeta registrado!');
      cerrar(c.id);
    });
  });
}

/** Pago de un toque («Pagar $X»): paga ese valor (sin él, lo que se pide ahora), nunca más de lo que se debe, desde la última cuenta usada y deja «Deshacer»; si no hay cuenta o el mínimo ya está cubierto, abre la hoja. */
export async function pagarMinimoRapido(tarjetaId, pedido = null) {
  const d = store.datos();
  const t = store.obtener('tarjetas', tarjetaId);
  if (!t) return null;
  const hoyF = hoy();
  const e = estadoDe(d, t, hoyF);
  const p = proximoPagoTarjetas({ ...d, tarjetas: [{ ...t, archivada: false }] }, hoyF)[0];
  const valor = Math.min(pedido ?? (p?.pagaTotal ? p.total : p?.minimo) ?? 0, e.saldo);
  const cuentaId = cuentaPorDefecto(d, valor);
  if (!cuentaId || valor < 1) return abrirPagarTarjeta(tarjetaId);
  const r = validarPagoTarjeta({ estado: e, pago: { valor, fecha: hoyF, cuentaId }, hoy: hoyF });
  if (!r.ok) return abrirPagarTarjeta(tarjetaId);
  const cuentaElegida = await elegirCuenta({ cuentaId, valor, otroValor: () => abrirPagarTarjeta(tarjetaId, { vacio: true }) });
  if (!cuentaElegida) return null;
  const c = await store.crear('pagosTarjeta', { tarjetaId, valor, fecha: hoyF, cuentaId: cuentaElegida, nota: '' });
  celebrar('¡Pago de tarjeta registrado!');
  const nombreCuenta = d.cuentas.find((k) => k.id === cuentaElegida)?.nombre;
  toast(`Pagaste ${formatoPesos(valor)} a ${t.nombre}${nombreCuenta ? ` · se anotó en ${nombreCuenta}` : ''}`, { tipo: 'ok', duracion: 6000, accion: { texto: 'Deshacer', alTocar: async () => {
    try { await store.borrar('pagosTarjeta', c.id); toast('Listo, se deshizo', { tipo: 'ok' }); }
    catch (err) { console.error('Deshacer pago:', err?.message); toast('No se pudo deshacer', { tipo: 'error' }); }
  } } });
  return c;
}

// ---------- Ajustar al extracto ----------
export async function abrirAjustarExtracto(tarjetaId) {
  const t = store.obtener('tarjetas', tarjetaId);
  if (!t) { toast('No encontramos esa tarjeta', { tipo: 'error' }); return null; }
  const e = estadoDe(store.datos(), t, hoy());
  const u = e.ultimo;
  if (!u) { toast('Todavía no hay extracto para corregir', { tipo: 'info' }); return null; }
  const idAjuste = `${t.id}:${u.fechaCorte}`;
  return hojaForm({
    titulo: 'Corregir con mi extracto',
    contenido: html`
      <form class="pila" novalidate>
        <p class="texto-2">Escribe lo que dice tu extracto real del corte ${conDel(u.fechaCorte)}. Luka$ lo usará en lugar del cálculo estimado.</p>
        ${campoDinero({ nombre: 'pagoMinimo', etiqueta: 'Pago mínimo del extracto', valor: u.pagoMinimo, requerido: true })}
        ${campoDinero({ nombre: 'pagoTotal', etiqueta: 'Pago total del extracto', valor: u.pagoTotal, requerido: true })}
        ${boton('Guardar', { tipo: 'submit', bloque: true })}
        ${u.estimado ? '' : boton('Volver al cálculo estimado', { variante: 'secundario', bloque: true, attrs: { 'data-quitar': '1' } })}
      </form>`,
  }, (el, cerrar) => {
    const form = $('form', el);
    $('[data-quitar]', form)?.addEventListener('click', async () => {
      await store.borrar('ajustesExtracto', idAjuste);
      toast('Volvió al cálculo estimado', { tipo: 'info' });
      cerrar(null);
    });
    alEnviar(form, async (v) => {
      const errores = {};
      if (!Number.isInteger(v.pagoMinimo) || v.pagoMinimo < 0) errores.pagoMinimo = 'Escribe el pago mínimo';
      if (!Number.isInteger(v.pagoTotal) || v.pagoTotal < 0) errores.pagoTotal = 'Escribe el pago total';
      else if (Number.isInteger(v.pagoMinimo) && v.pagoMinimo > v.pagoTotal) errores.pagoMinimo = 'El mínimo no puede ser mayor que el total';
      mostrarErrores(form, errores);
      if (Object.keys(errores).length) return;
      await store.fijar('ajustesExtracto', idAjuste, { tarjetaId: t.id, fechaCorte: u.fechaCorte, pagoMinimo: v.pagoMinimo, pagoTotal: v.pagoTotal });
      toast('Listo, quedó como tu extracto', { tipo: 'ok' });
      cerrar(idAjuste);
    });
  });
}
