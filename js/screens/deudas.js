// Mis deudas (lo que yo debo): rutas «deudas» (incluye tarjetas y estrategia) y «deuda».
import * as store from '../data/store.js';
import {
  html, $, toast, montar, abrirHoja, confirmar, celebrar, mostrarErrores, errorCampo, boton, cifra, fila, etiqueta, listaVacia,
  campoTexto, campoDinero, campoFecha, campoArea, selector, segmentado,
} from '../ui/ui.js';
import { registrarPantalla, ir } from '../ui/router.js';
import { activos } from '../modulos/registro.js';
import { ayuda } from '../ui/ayuda.js';
import { formatoPesos, formatoPorcentaje, formatoMiles, revisarPesos } from '../core/dinero.js';
import { hoy, sumarMeses, sumarDias, formatoFecha, formatoCorto, formatoRelativo, MESES_CORTOS } from '../core/fechas.js';
import { FRECUENCIAS } from '../core/prestamos.js';
import { tasaReal, tasaVisible } from '../core/tasa.js';
import { mostrarNegocio, negocioAlGuardar } from '../core/perfil.js';
import {
  cuotaPorTasa, normalizarDeuda, validarDeuda, estadoDeuda, tasaDeuda, interesesDeLosDias, validarPagoDeuda,
  pagoSugeridoDeuda, capitalDeuda, gastoFijoParecido, capitalPendienteDeuda, comoPrestamo,
  pagosDelMes, itemsPlan, planDePago, pagadoTotal, presupuestoInicial, fechaDelFijo, resumenDeudasInicio,
} from '../core/deudas.js';
import { cuentaDePago } from '../core/tarjetas.js';
import { cuentaReciente } from '../core/anotar.js';
import { elegirCuenta } from '../ui/saldo.js';
import { pintar, hojaForm, alEnviar, mostrarErroresSeguro, opcionesCuentas, asegurarCuenta, iconoBanco } from './cuentas.js';
import { abrirFormTarjeta, estadoDe as estadoTarjetaDe, pagarMinimoRapido } from './tarjetas.js';

const TEXTO_FREC = { diaria: 'Diaria', semanal: 'Semanal', quincenal: 'Quincenal', mensual: 'Mensual' };
const pagosDe = (d, id) => (d.pagosDeuda || []).filter((p) => p.deudaId === id);

// V12: la última cuenta con la que pagaste (respaldo: efectivo o la primera).
const cuentaPorDefecto = (d) => cuentaDePago(d).id;

const tonoEstado = { 'al-dia': 'ok', atrasada: 'peligro', pagada: 'luka', cerrada: 'neutro' };
const textoEstado = { 'al-dia': 'Al día', atrasada: 'Atrasada', pagada: 'Pagada', cerrada: 'Cerrada' };

// ---------- Lista: deudas, tarjetas y plan ----------
let estrategia = 'avalancha'; // claves que ya se usaban: 'avalancha' (la más cara) y 'bola-de-nieve' (la más pequeña)
const MESES_LARGOS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const mesCorto = (m) => `${MESES_CORTOS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
const mesLargo = (m) => `${MESES_LARGOS[Number(m.slice(5, 7)) - 1]} de ${m.slice(0, 4)}`;

// Barra con texto (role=progressbar). En la lista de deudas: «Has bajado $A · te faltan $B».
function barraAvance(pct, texto) {
  return html`<div class="dt-cupo" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="${texto}"><span class="dt-cupo__uso dt-cupo__uso--bien" style="width:${pct}%"></span></div>
    <div class="texto-2 dt-pequeno">${texto}.</div>`;
}
// En la ficha de una deuda: «Has pagado $A de $B».
function barraPagado(pagado, total) {
  const pct = total > 0 ? Math.min(100, Math.round((pagado / total) * 100)) : 0;
  return barraAvance(pct, `Has pagado ${formatoPesos(pagado)} de ${formatoPesos(total)} (${pct} %)`);
}

// Resultado del plan para un presupuesto: orden, mes libre y ahorro.
function resultadoPlan(items, presupuesto, h, soloMinimos = false) {
  const r = planDePago(items, presupuesto, estrategia === 'bola-de-nieve' ? 'pequena' : 'cara', h);
  const por = new Map(items.map((x) => [x.id, x]));
  const intro = r.alcanza ? (soloMinimos ? `Con solo los mínimos (${formatoPesos(presupuesto)} al mes) ${r.mesLibre ? `quedas libre en ${mesLargo(r.mesLibre)}` : 'no terminas de pagar'}. ¿Puedes pagar más? Escríbelo aquí arriba.` : `Con ${formatoPesos(presupuesto)} al mes puedes empezar así:`) : `Para cubrir todos los mínimos te faltan ${formatoPesos(r.faltan)} al mes. Así repartes lo que tienes:`;
  const mejor = r.alcanza ? planDePago(items, presupuesto + 100000, estrategia === 'bola-de-nieve' ? 'pequena' : 'cara', h).mesLibre : null;
  return html`
    <p class="${r.alcanza ? 'texto-2' : 'banner banner--alerta'}">${intro}</p>
    <div class="lista">${r.orden.map((o, i) => fila({
      titulo: `${i + 1}. ${o.nombre}`,
      subtitulo: `paga ${formatoPesos(o.pagoPrimerMes)} este mes · ${o.mesLibre ? `libre en ${mesCorto(o.mesLibre)}` : 'con este pago no termina de pagarse'}`,
      avatar: i === 0 ? '🥇' : por.get(o.id)?.tipo === 'tarjeta' ? '💳' : '🧾',
      ruta: por.get(o.id)?.tipo === 'tarjeta' ? `tarjeta?id=${o.id}` : `deuda?id=${o.id}`,
    }))}</div>
    <p><strong>${r.mesLibre ? `Quedas libre de deudas en ${mesLargo(r.mesLibre)}` : 'Con este pago no terminas de pagar: sube lo que pagas al mes'}</strong></p>
    ${r.ahorro >= 1000 ? html`<p class="texto-2">Te ahorras ${formatoPesos(r.ahorro)} en intereses frente a pagar solo los mínimos.</p>` : ''}
    ${mejor && (!r.mesLibre || mejor < r.mesLibre) ? html`<p class="texto-2">Si pagas ${formatoPesos(100000)} más al mes, sales en ${mesLargo(mejor)}.</p>` : ''}`;
}

registrarPantalla('deudas', { titulo: 'Deudas y tarjetas', pestaña: 'deudas', render: renderDeudas });
registrarPantalla('deuda', { titulo: 'Deuda', pestaña: 'deudas', atras: 'deudas', render: renderDeuda });

async function renderDeudas(cont) {
  const d = store.datos();
  const h = hoy();
  const act = activos(d);
  const verDeudas = act.has('deudas') || (d.deudas || []).length > 0;
  const verTarjetas = act.has('tarjetas') || (d.tarjetas || []).length > 0;
  const deudas = (d.deudas || []).filter((x) => x.estado !== 'cerrada').map((x) => { const e = estadoDeuda(x, d.pagosDeuda, h); return { x, e, cap: capitalPendienteDeuda(x, d.pagosDeuda, h, e) }; });
  const cerradas = (d.deudas || []).filter((x) => x.estado === 'cerrada');
  const tarjetas = (d.tarjetas || []).filter((t) => !t.archivada).map((t) => ({ t, e: estadoTarjetaDe(d, t, h) }));

  const totalDeudas = deudas.reduce((s, y) => s + y.cap, 0);
  const totalTarjetas = tarjetas.reduce((s, y) => s + y.e.saldo, 0);

  const items = itemsPlan(d, h);
  const minimos = items.reduce((s, x) => s + Math.min(x.minimo, x.saldo), 0);
  const guardado = store.ajustes()?.presupuestoDeudas;
  const presupuesto = Number.isInteger(guardado) && guardado > 0 ? guardado : presupuestoInicial(d, minimos);
  const mes = pagosDelMes(d, h);
  const pag = pagadoTotal(d, h);
  const totalMesTarjetas = mes.tarjetas.reduce((s, x) => s + x.valor, 0);

  const contenido = html`
    <div class="pila pila--grande">
      <div class="tarjeta pila pila--chica">
        <div class="texto-2">Lo que debes en total ${ayuda('lo-que-debes')}</div>
        ${cifra(totalDeudas + totalTarjetas, { tam: 'xl' })}
        ${verDeudas && verTarjetas ? html`<div class="texto-2 dt-pequeno">Deudas ${formatoPesos(totalDeudas)} · Tarjetas ${formatoPesos(totalTarjetas)}</div>` : ''}
      </div>

      ${mes.total > 0 || pag.debes > 0 || pag.bajado > 0 ? html`<div class="tarjeta pila pila--chica">
        ${mes.total > 0 ? html`<div><strong>Este mes pagas ${formatoPesos(mes.total)} en cuotas y mínimos${totalMesTarjetas > 0 ? ` · tarjetas ${formatoPesos(totalMesTarjetas)}` : ''}</strong></div>
          <details class="detalles"><summary>Ver el detalle</summary><div class="lista">${[...mes.deudas, ...mes.tarjetas].map((x) => fila({ titulo: x.nombre, subtitulo: `Vence ${formatoRelativo(x.fecha, h)}`, derecha: formatoPesos(x.valor), avatar: '🧾' }))}</div></details>` : ''}
        ${pag.bajado > 0 || pag.debes > 0 ? barraAvance(pag.pct, `Has bajado ${formatoPesos(pag.bajado)} · te faltan ${formatoPesos(pag.debes)}`) : ''}
      </div>` : ''}

      ${verDeudas ? html`<section class="pila pila--chica">
        <div class="hilera hilera--entre"><h2 class="seccion-titulo">Mis deudas ${ayuda('deuda-saldo')}</h2>${boton('Nueva deuda', { chico: true, attrs: { 'data-accion': 'nueva-deuda' } })}</div>
        ${deudas.length ? html`<div class="lista">${deudas.map(({ x, e, cap }) => fila({
          titulo: x.acreedor,
          subtitulo: e.estado === 'pagada' ? 'Pagada por completo' : e.proximaCuota ? `Próxima cuota ${formatoRelativo(e.proximaCuota.fecha, h)} · ${formatoPesos(e.proximaCuota.faltante)}` : `${e.cuotasPendientes} cuota${e.cuotasPendientes === 1 ? '' : 's'} pendiente${e.cuotasPendientes === 1 ? '' : 's'}`,
          derecha: html`<span class="dt-der">${formatoPesos(cap)}${etiqueta(textoEstado[e.estado], tonoEstado[e.estado])}</span>`,
          avatar: x.tipoAcreedor === 'persona' ? '🧑' : iconoBanco(x.acreedor) || (x.tipoAcreedor === 'banco' ? '🏦' : '🧾'), ruta: `deuda?id=${x.id}`,
        }))}</div>` : listaVacia({ icono: '🧾', titulo: 'No tienes deudas anotadas', texto: 'Anota un préstamo del banco o de una persona para ver cuánto falta y cuándo pagar.' })}
        ${cerradas.length ? html`<details class="detalles"><summary>Cerradas a mano (${cerradas.length})</summary><div class="lista">${cerradas.map((x) => fila({ titulo: x.acreedor, subtitulo: x.fechaEstado ? `Cerrada el ${formatoFecha(x.fechaEstado)}` : 'Cerrada', avatar: '🗂️', ruta: `deuda?id=${x.id}` }))}</div></details>` : ''}
      </section>` : ''}

      ${verTarjetas ? html`<section class="pila pila--chica">
        <div class="hilera hilera--entre"><h2 class="seccion-titulo">Tarjetas de crédito</h2>${boton('Nueva tarjeta', { chico: true, attrs: { 'data-accion': 'nueva-tarjeta' } })}</div>
        ${tarjetas.length ? html`<div class="lista">${tarjetas.map(({ t, e }) => fila({
          titulo: t.ultimos4 ? `${t.nombre} ••${t.ultimos4}` : t.nombre,
          subtitulo: `Cupo disponible ${formatoPesos(e.cupoDisponible)}${e.pendienteMinimo > 0 ? ` · Mínimo ${formatoPesos(e.pendienteMinimo)}` : ''}`,
          derecha: formatoPesos(e.saldo), avatar: iconoBanco(t.banco, t.nombre) || '💳', ruta: `tarjeta?id=${t.id}`,
        }))}</div>` : listaVacia({ icono: '💳', titulo: 'No tienes tarjetas anotadas', texto: 'Anota tu tarjeta (sin el número completo) para ver tu cupo, tu extracto y cuánto te cuestan los intereses.' })}
      </section>` : ''}

      ${items.length ? html`<section class="pila pila--chica">
        <h2 class="seccion-titulo">Tu plan para salir de deudas</h2>
        ${campoDinero({ nombre: 'presupuestoDeudas', etiqueta: '¿Cuánto puedes pagar al mes?', valor: presupuesto })}
        ${items.length >= 2 ? html`<div class="dt-chips" role="group" aria-label="Orden de pago">
          <button type="button" class="dt-chip${estrategia === 'avalancha' ? ' dt-chip--activo' : ''}" aria-pressed="${estrategia === 'avalancha'}" data-accion="estrategia" data-valor="avalancha">Primero la que más intereses cobra</button>
          <button type="button" class="dt-chip${estrategia === 'bola-de-nieve' ? ' dt-chip--activo' : ''}" aria-pressed="${estrategia === 'bola-de-nieve'}" data-accion="estrategia" data-valor="bola-de-nieve">Primero la más pequeña (te animas al cerrarla)</button>
        </div>
        <p class="texto-2">${estrategia === 'avalancha' ? 'Pagas primero la que más intereses cobra: ahorras más plata. Una deuda sin interés (con un familiar) va de última porque no cobra intereses.' : 'La más pequeña: terminas una pronto y te motiva.'} ${ayuda(estrategia)}</p>` : ''}
        <div data-plan aria-live="polite">${resultadoPlan(items, presupuesto, h, !(guardado > 0))}</div>
      </section>` : ''}
    </div>`;

  pintar(cont, contenido, {
    'nueva-deuda': () => abrirFormDeuda(),
    'nueva-tarjeta': () => abrirFormTarjeta(),
    estrategia: (el) => { estrategia = el.dataset.valor === 'bola-de-nieve' ? 'bola-de-nieve' : 'avalancha'; renderDeudas(cont); },
  });
  engancharPresupuesto(cont, items, h);
}

// El campo «¿Cuánto puedes pagar al mes?»: recalcula al escribir; guarda al salir del campo (guardar repinta la pantalla y quitaría el foco).
function engancharPresupuesto(cont, items, h) {
  const campo = cont.querySelector('[name="presupuestoDeudas"]');
  const caja = cont.querySelector('[data-plan]');
  if (!campo || !caja) return;
  const valor = () => revisarPesos(campo.value).valor ?? 0;
  const minimosPlan = presupuestoInicial({}, items.reduce((t, x) => t + Math.min(x.minimo, x.saldo), 0));
  campo.addEventListener('input', () => { try { montar(caja, resultadoPlan(items, valor(), h, !(store.ajustes()?.presupuestoDeudas > 0) && valor() === minimosPlan)); } catch (e) { console.error('Plan de deudas:', e?.message); } });
  campo.addEventListener('change', async () => {
    const v = valor();
    if (!(v > 0) || v === store.ajustes()?.presupuestoDeudas) return;
    try { await store.guardarAjustes({ presupuestoDeudas: v }); } catch (e) { console.error('No se guardó el presupuesto:', e?.message); }
  });
}

// ---------- Detalle de una deuda ----------
async function renderDeuda(cont, { id }) {
  const x = store.obtener('deudas', id);
  if (!x) { pintar(cont, listaVacia({ icono: '🧾', titulo: 'No encontramos esta deuda', accion: { texto: 'Ver mis deudas', ruta: 'deudas' } })); return; }
  const d = store.datos();
  const h = hoy();
  const pagos = pagosDe(d, x.id).sort((a, b) => b.fecha.localeCompare(a.fecha) || String(b.createdAt).localeCompare(String(a.createdAt)));
  const e = estadoDeuda(x, pagos, h);
  const t = tasaDeuda(x);
  let tv = null;
  try { const p = comoPrestamo(x); tv = tasaVisible(p, tasaReal(p), { deuda: true, capital: capitalDeuda(x) }); } catch { tv = null; }
  const capital = capitalDeuda(x);
  const debeHoy = capitalPendienteDeuda(x, pagos, h, e);
  const cuentas = new Map(d.cuentas.map((c) => [c.id, c.nombre]));

  const contenido = html`
    <div class="pila pila--grande">
      <div class="tarjeta pila">
        <div class="hilera hilera--entre"><h2 class="dt-titulo">${x.acreedor}</h2>${etiqueta(textoEstado[e.estado], tonoEstado[e.estado])}</div>
        <div class="texto-2">Lo que debes hoy ${ayuda('deuda-saldo')}</div>
        ${cifra(debeHoy, { tam: 'xl' })}
        ${e.saldo > debeHoy ? html`<div class="texto-2 dt-pequeno">Si pagas todas las cuotas que faltan: ${formatoPesos(e.saldo)} (incluye ${formatoPesos(e.saldo - debeHoy)} de intereses que aún no se causan).</div>` : ''}
        ${barraPagado(e.pagado, x.totalPagar)}
        ${e.vencido > 0 ? html`<div class="banner banner--alerta">Tienes ${formatoPesos(e.vencido)} atrasados desde hace ${e.diasAtraso} día${e.diasAtraso === 1 ? '' : 's'}.</div>` : ''}
      </div>

      <div class="rejilla-2">
        <div class="tarjeta pila pila--chica"><div class="texto-2">Cuotas</div><strong>${e.cuotasPagadas} pagadas · ${e.cuotasPendientes} por pagar</strong></div>
        <div class="tarjeta pila pila--chica"><div class="texto-2">Próxima cuota</div><strong>${e.proximaCuota ? `${formatoFecha(e.proximaCuota.fecha)} · ${formatoPesos(e.proximaCuota.faltante)}` : 'Ninguna'}</strong></div>
        <div class="tarjeta pila pila--chica"><div class="texto-2">Tasa ${ayuda('tasa-real')}</div><strong>${t.fuente === 'sin-interes' ? 'Sin interés' : tv?.corto ? tv.textoCorto : t.mensual != null ? `${formatoPorcentaje(t.mensual, 2)} mensual` : 'Tasa: no la registraste'}</strong>${(t.fuente === 'escrita' || t.fuente === 'calculada') && !tv?.corto ? html`<details class="dt-detalles"><summary>Más detalles</summary><span class="texto-2 dt-pequeno">${t.anual > 10 ? 'La tasa efectiva anual no aplica en plazos cortos' : `${formatoPorcentaje(t.anual, 2)} efectiva anual`}${t.fuente === 'escrita' ? ' · la que escribiste' : ''}</span></details>` : ''}${t.nota ? html`<span class="texto-2 dt-pequeno">${t.nota}</span>` : ''}${t.fuente === null && x.tasaMensual == null ? boton('Agregar tasa', { variante: 'texto', chico: true, attrs: { 'data-accion': 'editar' } }) : ''}</div>
        <div class="tarjeta pila pila--chica"><div class="texto-2">Lo que te cuesta ${ayuda('interes-deuda')}</div><strong>${capital !== null ? `Intereses que pagarás: ${formatoPesos(Math.max(0, x.totalPagar - capital))}` : 'Intereses: escribe la tasa para calcularlos'}</strong><span class="texto-2 dt-pequeno">${x.recibido > 0 ? `Recibiste ${formatoPesos(x.recibido)}, pagas ${formatoPesos(x.totalPagar)}` : `Total ${formatoPesos(x.totalPagar)}`}</span></div>
      </div>

      <div class="hilera hilera--envolver">
        ${e.estado !== 'pagada' && e.estado !== 'cerrada' ? boton('Registrar pago', { attrs: { 'data-accion': 'pagar' } }) : ''}
        ${e.saldo > 0 && e.estado !== 'cerrada' ? boton('Abono extra', { variante: 'secundario', attrs: { 'data-accion': 'abono' } }) : ''}
        ${boton('Editar', { variante: 'texto', attrs: { 'data-accion': 'editar' } })}
        ${x.estado === 'cerrada'
          ? boton('Reabrir', { variante: 'texto', attrs: { 'data-accion': 'reabrir' } })
          : e.estado !== 'pagada' ? boton('Cerrar deuda', { variante: 'texto', attrs: { 'data-accion': 'cerrar' } }) : ''}
      </div>

      <section class="pila pila--chica">
        <h2 class="seccion-titulo">Cronograma · ${TEXTO_FREC[x.frecuencia]}</h2>
        <div class="dt-cronograma">${e.cuotas.map((c) => html`
          <div class="dt-cuota${c.estado === 'pagada' ? ' dt-cuota--pagada' : ''}">
            <span class="dt-cuota__n">${c.n}</span><span>${formatoFecha(c.fecha)}</span>
            <span class="dt-cuota__monto">${formatoPesos(c.monto)}</span>
            ${etiqueta(c.estado === 'pagada' ? 'Pagada' : c.estado === 'vencida' ? 'Atrasada' : c.estado === 'hoy' ? 'Hoy' : (c.abonado > 0 ? `Falta ${formatoPesos(c.faltante)}` : 'Pendiente'), c.estado === 'pagada' ? 'ok' : c.estado === 'vencida' ? 'peligro' : c.estado === 'hoy' ? 'alerta' : 'neutro')}
          </div>`)}</div>
      </section>

      <section class="pila pila--chica">
        <h2 class="seccion-titulo">Pagos y abonos</h2>
        ${pagos.length ? html`<div class="lista">${pagos.map((p) => fila({
          titulo: `${p.tipo === 'abono' ? 'Abono' : 'Pago'} de ${formatoPesos(p.valor)}`,
          subtitulo: `${formatoCorto(p.fecha)} · desde ${cuentas.get(p.cuentaId) || 'una cuenta'}${p.nota ? ` · ${p.nota}` : ''}`,
          avatar: p.tipo === 'abono' ? '➕' : '✅', attrs: { 'data-accion': 'editar-pago', 'data-id': p.id },
        }))}</div>` : html`<p class="texto-2">Aún no registras pagos.</p>`}
      </section>

      ${x.notas ? html`<section class="pila pila--chica"><h2 class="seccion-titulo">Notas</h2><p>${x.notas}</p></section>` : ''}
      <div>${boton('Borrar esta deuda', { variante: 'peligro', chico: true, attrs: { 'data-accion': 'borrar' } })}</div>
    </div>`;

  pintar(cont, contenido, {
    pagar: () => abrirPagarDeuda(x.id),
    abono: () => abrirPagarDeuda(x.id, { tipo: 'abono' }),
    editar: () => abrirFormDeuda({ id: x.id }),
    'editar-pago': (el) => abrirPagarDeuda(x.id, { pagoId: el.dataset.id }),
    cerrar: async () => {
      if (!(await confirmar({ titulo: 'Cerrar deuda', mensaje: 'Úsalo si la refinanciaste o te la perdonaron. Deja de pedirte pagos y de contar en lo que debes. El historial se conserva.', aceptar: 'Cerrar deuda' }))) return;
      await store.actualizar('deudas', x.id, { estado: 'cerrada', fechaEstado: hoy() });
      toast('Deuda cerrada', { tipo: 'info' });
    },
    reabrir: async () => { await store.actualizar('deudas', x.id, { estado: 'activa', fechaEstado: null }); toast('Deuda reabierta', { tipo: 'ok' }); },
    borrar: async () => {
      if (!(await confirmar({ titulo: 'Borrar deuda', mensaje: `¿Borrar la deuda con ${x.acreedor} y sus ${pagos.length} pagos? La plata de esos pagos vuelve a tus cuentas. No se puede deshacer.`, aceptar: 'Borrar', peligro: true }))) return;
      for (const p of pagos) await store.borrar('pagosDeuda', p.id);
      await store.borrar('deudas', x.id);
      toast('Deuda borrada', { tipo: 'info' });
      ir('deudas');
    },
  });
}

// V4: el gasto fijo cae un día y la cuota otro: se pregunta cuál es la correcta ANTES de pausar nada.
// Devuelve 'fijo' | 'deuda' | 'distintas', o null si cierran la hoja sin elegir.
async function elegirFechaCuota(rec, f) {
  let r = null;
  const { cerrada } = abrirHoja({
    titulo: '¿Es la misma cuota?',
    contenido: html`
      <p class="texto-2">Tu gasto fijo «${rec.nombre}» se paga el ${formatoCorto(f.fechaFijo)} y aquí pusiste la próxima cuota el ${formatoCorto(f.fechaDeuda)}. ¿Cuál es la fecha correcta?</p>
      <div class="pila">
        ${boton(`Usar el ${formatoCorto(f.fechaFijo)} (la del gasto fijo)`, { bloque: true, attrs: { 'data-elige': 'fijo' } })}
        ${boton(`Usar el ${formatoCorto(f.fechaDeuda)}`, { variante: 'secundario', bloque: true, attrs: { 'data-elige': 'deuda' } })}
        ${boton('No, son distintas', { variante: 'texto', bloque: true, attrs: { 'data-elige': 'distintas' } })}
      </div>`,
    alAbrir: (el, cerrar) => {
      el.addEventListener('click', (ev) => {
        const b = ev.target instanceof Element ? ev.target.closest('[data-elige]') : null;
        if (b) { r = b.dataset.elige; cerrar(); }
      });
    },
  });
  await cerrada;
  return r;
}

// ---------- Formulario de deuda ----------
export function abrirFormDeuda({ id = null } = {}) {
  const x = id ? store.obtener('deudas', id) : null;
  if (id && !x) { toast('No encontramos esa deuda', { tipo: 'error' }); return Promise.resolve(null); }
  const d0 = store.datos();
  const h = hoy();
  const modoInicial = x?.tasaMensual != null && x.recibido > 0 ? 'tasa' : 'cuota';
  const origenInicial = x?.yaExistia ? 'existia' : 'nueva';
  const categorias = d0.categorias.filter((c) => c.tipo === 'gasto').map((c) => ({ valor: c.id, texto: `${c.emoji} ${c.nombre}` }));
  const cuentas = [{ valor: '', texto: 'No registrar la plata en ninguna cuenta' }, ...opcionesCuentas(d0)];

  return hojaForm({
    titulo: x ? 'Editar deuda' : 'Nueva deuda',
    ancho: 'ancho',
    contenido: html`
      <form class="pila" novalidate>
        ${campoTexto({ nombre: 'acreedor', etiqueta: '¿A quién le debes?', valor: x?.acreedor || '', requerido: true, placeholder: 'Ej. Banco Ejemplo o Tío Prueba' })}
        ${x ? html`<input type="hidden" name="origen" value="${origenInicial}">` : segmentado({ nombre: 'origen', etiqueta: '¿Es nueva o ya la vienes pagando?', opciones: [{ valor: 'nueva', texto: 'Es nueva' }, { valor: 'existia', texto: 'Ya la vengo pagando' }], valor: 'nueva' })}
        <p class="texto-2 dt-pequeno" data-info-existia hidden>Solo anotamos lo que falta desde hoy. No hace falta registrar las cuotas que ya pagaste.</p>
        ${campoDinero({ nombre: 'saldoCapital', etiqueta: '¿Cuánto debes hoy? (opcional)', valor: x?.saldoCapital ?? null })}
        ${segmentado({ nombre: 'tipoAcreedor', etiqueta: 'Es', opciones: [{ valor: 'banco', texto: '🏦 Banco' }, { valor: 'persona', texto: '🧑 Persona' }, { valor: 'otro', texto: 'Otro' }], valor: x?.tipoAcreedor || 'banco' })}
        ${campoDinero({ nombre: 'recibido', etiqueta: 'Plata que recibiste (opcional)', valor: x?.recibido || null, ayuda: 'Si la deuda no fue en plata (por ejemplo compraste algo a crédito), déjalo vacío.' })}
        ${selector({ nombre: 'cuentaId', etiqueta: '¿A qué cuenta entró esa plata?', opciones: cuentas, valor: x ? (x.cuentaId || '') : cuentaReciente(d0, 'entra') })}
        ${segmentado({ nombre: 'modo', etiqueta: '¿Qué sabes de la deuda?', opciones: [{ valor: 'cuota', texto: 'Sé el valor de la cuota' }, { valor: 'tasa', texto: 'Sé la tasa' }, { valor: 'total', texto: 'Sé el total' }], valor: modoInicial })}
        <div class="rejilla-2">
          ${campoTexto({ nombre: 'numCuotas', etiqueta: 'Número de cuotas', valor: x?.numCuotas ?? '', tipo: 'number', requerido: true, attrs: { min: '1', inputmode: 'numeric' } })}
          ${selector({ nombre: 'frecuencia', etiqueta: 'Frecuencia', opciones: FRECUENCIAS.map((f) => ({ valor: f, texto: TEXTO_FREC[f] })), valor: x?.frecuencia || 'mensual' })}
        </div>
        <div class="rejilla-2">
          ${campoDinero({ nombre: 'valorCuota', etiqueta: 'Valor de la cuota', valor: x?.valorCuota ?? null })}
        </div>
        <div class="pila pila--chica">
          ${campoTexto({ nombre: 'tasaMensual', etiqueta: 'Tasa de interés mensual (opcional)', valor: x?.tasaMensual ?? '', tipo: 'number', placeholder: 'Ej. 2', ayuda: 'Búscala en tu extracto o pregúntala. Si no la sabes, déjala en blanco.', attrs: { min: '0', step: '0.01', inputmode: 'decimal' } })}
          <label class="hilera"><input type="checkbox" name="sinInteres"${x?.tasaMensual === 0 ? ' checked' : ''}> <span>Sin interés (por ejemplo, un familiar)</span></label>
        </div>
        ${campoDinero({ nombre: 'totalPagar', etiqueta: 'Total a pagar (suma de todas las cuotas)', valor: x?.totalPagar ?? null })}
        <div class="p-vista-previa" data-vista aria-live="polite"></div>
        <div class="rejilla-2">
          ${campoFecha({ nombre: 'fechaInicio', etiqueta: 'Fecha en que la recibiste', valor: x?.fechaInicio || h, requerido: true })}
          ${campoFecha({ nombre: 'fechaPrimeraCuota', etiqueta: 'Primera cuota', valor: x?.fechaPrimeraCuota || '' })}
        </div>
        <p class="texto-2 dt-pequeno" data-info-proxima hidden>Pusimos la fecha más probable: cámbiala si no es así</p>
        ${selector({ nombre: 'categoriaId', etiqueta: 'Categoría (para tus reportes)', opciones: categorias, valor: x?.categoriaId || 'cat-otros-gasto' })}
        ${mostrarNegocio(d0, x) ? selector({ nombre: 'negocioId', etiqueta: 'Negocio', opciones: d0.negocios.map((n) => ({ valor: n.id, texto: n.nombre })), valor: x?.negocioId || 'neg-personal' }) : ''}
        ${campoArea({ nombre: 'notas', etiqueta: 'Notas (opcional)', valor: x?.notas || '', filas: 2 })}
        ${boton(x ? 'Guardar cambios' : 'Guardar deuda', { tipo: 'submit', bloque: true })}
      </form>`,
  }, (el, cerrar) => {
    const form = $('form', el);
    const vista = $('[data-vista]', form);
    const f = (n) => form.elements.namedItem(n);
    const nodo = (n) => { const e = f(n); return e instanceof RadioNodeList ? e[0] : e; }; // los grupos de radio devuelven una lista sin closest()
    const num = (n) => { const v = f(n).value; return v === '' ? null : Number(v); };
    const dinero = (n) => revisarPesos(f(n).value).valor ?? 0;
    const poner = (n, v) => { f(n).value = v === null || v === undefined || Number.isNaN(v) ? '' : (f(n).hasAttribute('data-dinero') ? formatoMiles(v) : String(v)); };

    const existia = () => form.elements.origen.value === 'existia';
    const modoActual = () => (existia() ? 'cuota' : form.elements.modo.value);
    const tasaEscrita = () => (form.elements.sinInteres.checked ? 0 : num('tasaMensual'));
    const fijarLectura = () => {
      const modo = modoActual();
      f('valorCuota').readOnly = modo !== 'cuota';
      f('totalPagar').readOnly = modo !== 'total';
      f('tasaMensual').disabled = form.elements.sinInteres.checked;
    };
    const etiquetar = (n, t) => { const l = nodo(n)?.closest('.campo')?.querySelector('label'); if (l) l.textContent = t; };
    const ocultar = (n, v) => { const c = nodo(n)?.closest('.campo'); if (c) c.hidden = v; };
    const aplicarOrigen = () => {
      const ex = existia();
      for (const n of ['recibido', 'cuentaId', 'modo', 'totalPagar', 'fechaInicio']) ocultar(n, ex);
      ocultar('saldoCapital', !ex);
      $('[data-info-existia]', form).hidden = !ex;
      etiquetar('numCuotas', ex ? '¿Cuántas cuotas te faltan? *' : 'Número de cuotas *');
      etiquetar('fechaPrimeraCuota', ex ? 'Fecha de la próxima cuota' : 'Primera cuota');
      etiquetar('tasaMensual', !ex && form.elements.modo.value === 'tasa' ? 'Tasa de interés mensual' : 'Tasa de interés mensual (opcional)');
    };
    // T30: en una deuda nueva la primera cuota se llena sola (y se vuelve a calcular si cambia el inicio o la frecuencia, mientras la persona no la toque).
    let autoProxima = x ? null : '';
    const llenarProxima = () => {
      const info = $('[data-info-proxima]', form);
      const c = f('fechaPrimeraCuota');
      if (existia() || !c) { if (info) info.hidden = true; return; }
      if (c.value === '' || c.value === autoProxima) {
        const sug = normalizarDeuda({ fechaInicio: f('fechaInicio').value, frecuencia: f('frecuencia').value }).fechaPrimeraCuota || '';
        c.value = sug; autoProxima = sug;
      }
      if (info) info.hidden = !(autoProxima && c.value === autoProxima);
    };
    const recalcular = () => {
      aplicarOrigen();
      llenarProxima();
      const modo = modoActual();
      const n = num('numCuotas');
      fijarLectura();
      if (!(n >= 1)) { pintarVista(); return; }
      if (modo === 'cuota') {
        const c = dinero('valorCuota');
        poner('totalPagar', c > 0 ? c * n : null);
      } else if (modo === 'total') {
        const t = dinero('totalPagar');
        poner('valorCuota', t > 0 ? Math.round(t / n) : null);
      } else {
        const monto = dinero('recibido'), tasa = tasaEscrita();
        if (monto > 0 && tasa !== null && tasa >= 0) {
          const r = cuotaPorTasa({ monto, tasaMensual: tasa, numCuotas: n, frecuencia: f('frecuencia').value });
          poner('valorCuota', r.valorCuota); poner('totalPagar', r.totalPagar);
        }
      }
      pintarVista();
    };
    // Deuda que ya se venía pagando: un periodo antes de la próxima cuota, para que el primer periodo no sea corto y la tasa no salga inflada.
    const inicioPrevio = (prox, fr) => (fr === 'mensual' ? sumarMeses(prox, -1) : sumarDias(prox, -({ semanal: 7, quincenal: 15, diaria: 1 }[fr] || 30)));
    const armar = () => {
      const v = new FormData(form);
      const ex = existia();
      const recibido = ex ? 0 : dinero('recibido');
      const cuentaId = recibido > 0 ? (String(v.get('cuentaId') || '') || null) : null;
      const cuota = dinero('valorCuota'), faltan = num('numCuotas');
      const prox = String(v.get('fechaPrimeraCuota') || '');
      const extra = ex ? {
        yaExistia: true, saldoCapital: dinero('saldoCapital') || null,
        totalPagar: cuota * (faltan || 0), fechaInicio: x?.fechaInicio || (prox && prox < h ? prox : prox ? inicioPrevio(prox, String(v.get('frecuencia'))) : h),
      } : x?.yaExistia ? { yaExistia: false, saldoCapital: null } : {};
      return normalizarDeuda({
        id: x?.id || 'previa',
        acreedor: String(v.get('acreedor') || '').trim(), tipoAcreedor: String(v.get('tipoAcreedor') || 'otro'),
        recibido, cuentaId, totalPagar: dinero('totalPagar'), tasaMensual: tasaEscrita(),
        numCuotas: num('numCuotas'), valorCuota: dinero('valorCuota') || undefined, frecuencia: String(v.get('frecuencia')),
        fechaInicio: String(v.get('fechaInicio') || h), fechaPrimeraCuota: String(v.get('fechaPrimeraCuota') || '') || undefined,
        categoriaId: String(v.get('categoriaId') || 'cat-otros-gasto'), negocioId: negocioAlGuardar(v.get('negocioId'), x?.negocioId),
        notas: String(v.get('notas') || '').trim(),
        estado: x?.estado || 'activa', fechaEstado: x?.fechaEstado || null,
        ...extra,
      });
    };
    function pintarVista() {
      let texto = '', nota = null;
      try {
        const campos = armar();
        if (validarDeuda({ ...campos, acreedor: campos.acreedor || 'x' }).ok) {
          const t = tasaDeuda(campos);
          const cuotas = `${campos.numCuotas} cuota${campos.numCuotas === 1 ? '' : 's'}`;
          texto = t.fuente === 'sin-interes' ? `Pagarás ${formatoPesos(campos.totalPagar)} en ${cuotas}, sin interés`
            : t.mensual != null ? ((tv) => tv.corto ? tv.textoCorto : `Te cuesta ${formatoPorcentaje(t.mensual, 2)} al mes`)(tasaVisible(comoPrestamo(campos), tasaReal(comoPrestamo(campos)), { deuda: true, capital: capitalDeuda(campos) }))
            : `Pagarás ${formatoPesos(campos.totalPagar)} en ${cuotas}`;
          nota = t.nota;
        }
      } catch { texto = ''; }
      vista.textContent = texto;
      if (nota) { const p = document.createElement('div'); p.className = 'texto-2 dt-pequeno'; p.textContent = nota; vista.append(p); }
    }
    const CLAVES = ['numCuotas', 'valorCuota', 'totalPagar', 'tasaMensual', 'sinInteres', 'recibido', 'frecuencia', 'modo', 'origen'];
    const alCambiar = (ev) => {
      if (ev.target?.name === 'fechaInicio') llenarProxima();
      return CLAVES.includes(ev.target?.name) ? recalcular() : pintarVista();
    };
    form.addEventListener('input', alCambiar);
    form.addEventListener('change', alCambiar);
    // Al editar no se recalcula nada hasta que la persona cambie algo (así no se altera el total guardado).
    if (x) {
      aplicarOrigen(); fijarLectura();
      pintarVista();
    } else recalcular();

    alEnviar(form, async () => {
      const campos = armar();
      delete campos.id;
      const r = validarDeuda(campos);
      mostrarErrores(form, {});
      const errores = { ...r.errores };
      for (const n of ['valorCuota', 'recibido', 'saldoCapital', 'totalPagar']) {
        const c = f(n), q = c && !nodo(n)?.closest('.campo')?.hidden ? revisarPesos(c.value) : null;
        if (q && q.valor === null && q.aviso) errores[n] = q.aviso; // no se guarda un valor mal leído
      }
      if (campos.yaExistia && campos.saldoCapital > campos.totalPagar) errores.saldoCapital = `Lo que debes hoy no puede ser mayor que las cuotas que faltan (${formatoPesos(campos.totalPagar)})`;
      if (!campos.yaExistia && form.elements.modo.value === 'tasa' && campos.tasaMensual == null) errores.tasaMensual = 'Escribe la tasa o marca «Sin interés»';
      if (campos.yaExistia && !String(f('fechaPrimeraCuota').value || '')) errores.fechaPrimeraCuota = 'Escribe la fecha de la próxima cuota';
      if (Object.keys(errores).length) { mostrarErroresSeguro(form, errores); return; }
      if (!x) {
        const rec = gastoFijoParecido(campos, store.datos().recurrentes);
        const f = rec ? fechaDelFijo(rec, campos.fechaPrimeraCuota) : null;
        let esLaMisma = false;
        if (rec && f.distinta) {
          // V4: si los días no coinciden, se elige la fecha ANTES de pausar el gasto fijo.
          const r = await elegirFechaCuota(rec, f);
          if (r === null) return; // cerró la hoja sin elegir: no se guarda ni se pausa nada
          esLaMisma = r !== 'distintas';
          if (r === 'fijo') {
            campos.fechaPrimeraCuota = f.fechaFijo;
            if (campos.yaExistia) campos.fechaInicio = x?.fechaInicio || (f.fechaFijo < h ? f.fechaFijo : inicioPrevio(f.fechaFijo, campos.frecuencia));
          }
        } else if (rec) {
          esLaMisma = await confirmar({ titulo: '¿Es la misma cuota?', mensaje: `Ya tienes el gasto fijo «${rec.nombre}» de ${formatoPesos(rec.valor)}. Si es la misma cuota, la contamos una sola vez: pausamos el gasto fijo y los pagos se anotan en esta deuda.`, aceptar: 'Sí, es la misma', cancelar: 'No, son distintas' });
        }
        if (esLaMisma) {
          await store.actualizar('recurrentes', rec.id, { activo: false });
          toast('Listo: el gasto fijo quedó pausado. Paga la cuota desde la deuda', { tipo: 'ok' });
        }
      }
      const g = x ? await store.actualizar('deudas', x.id, campos) : await store.crear('deudas', campos);
      toast(x ? 'Deuda actualizada' : 'Deuda guardada', { tipo: 'ok' });
      cerrar(g.id);
    });
  });
}

// ---------- Pagar una deuda ----------
export async function abrirPagarDeuda(deudaId = null, { pagoId = null, tipo = 'pago' } = {}) {
  const d0 = store.datos();
  const editado = pagoId ? store.obtener('pagosDeuda', pagoId) : null;
  if (pagoId && !editado) { toast('No encontramos ese pago', { tipo: 'error' }); return null; }
  const did = editado?.deudaId || deudaId;
  const abiertas = (d0.deudas || []).filter((y) => y.estado !== 'cerrada');
  if (!abiertas.length && !editado) { toast('Primero anota una deuda.', { tipo: 'info' }); return (await abrirFormDeuda()) ? abrirPagarDeuda(null) : null; }
  if (!(await asegurarCuenta())) return null;
  const h = hoy();
  const inicial = did ? store.obtener('deudas', did) : abiertas[0];
  const sinPago = () => store.datos().pagosDeuda.filter((p) => p.id !== pagoId);
  const sugerir = (y, t) => (t === 'abono' ? null : pagoSugeridoDeuda(y, estadoDeuda(y, sinPago().filter((p) => p.deudaId === y.id), h)));
  const tipoIni = editado ? editado.tipo : tipo;

  return hojaForm({
    titulo: editado ? (editado.tipo === 'abono' ? 'Editar abono' : 'Editar pago') : 'Pago de deuda',
    contenido: html`
      <form class="pila" novalidate>
        ${editado ? html`<p class="texto-2">${inicial?.acreedor}</p><input type="hidden" name="deudaId" value="${did}">`
          : selector({ nombre: 'deudaId', etiqueta: 'Deuda', opciones: abiertas.map((y) => ({ valor: y.id, texto: y.acreedor })), valor: inicial.id, requerido: true })}
        ${segmentado({ nombre: 'tipo', etiqueta: 'Qué es', opciones: [{ valor: 'pago', texto: 'Pago de cuota' }, { valor: 'abono', texto: 'Abono extra' }], valor: tipoIni })}
        ${campoDinero({ nombre: 'valor', etiqueta: 'Valor pagado', valor: editado ? editado.valor : sugerir(inicial, tipoIni), requerido: true })}
        <div class="p-vista-previa" data-vista aria-live="polite"></div>
        ${campoFecha({ nombre: 'fecha', etiqueta: 'Fecha', valor: editado?.fecha || h, requerido: true, max: h })}
        ${selector({ nombre: 'cuentaId', etiqueta: 'Sale de la cuenta', opciones: opcionesCuentas(d0), valor: editado?.cuentaId || cuentaPorDefecto(d0), requerido: true })}
        ${campoArea({ nombre: 'nota', etiqueta: 'Nota (opcional)', valor: editado?.nota || '', filas: 2 })}
        <p class="texto-2 dt-pequeno">Un abono extra baja el saldo desde la última cuota hacia atrás: terminas antes sin cambiar tus cuotas de ahora.</p>
        ${boton(editado ? 'Guardar cambios' : 'Registrar pago', { tipo: 'submit', bloque: true })}
        ${editado ? boton('Borrar', { variante: 'peligro', bloque: true, attrs: { 'data-eliminar': '1' } }) : ''}
      </form>`,
  }, (el, cerrar) => {
    const form = $('form', el);
    const vista = $('[data-vista]', form);
    const deudaActual = () => store.obtener('deudas', form.elements.deudaId.value);
    const valorActual = () => { const t = String(form.elements.valor.value).replace(/\D/g, ''); return t ? Number(t) : 0; };
    const pintarVista = () => {
      const y = deudaActual(); if (!y) { vista.textContent = ''; return; }
      const otros = sinPago().filter((p) => p.deudaId === y.id);
      const antes = estadoDeuda(y, otros, h).saldo;
      const v = valorActual();
      if (v > antes) { vista.textContent = ''; errorCampo(form.elements.valor, `El pago supera lo que falta por pagar en cuotas (${formatoPesos(antes)})`); return; }
      if (revisarPesos(form.elements.valor.value).valor !== null) errorCampo(form.elements.valor, null);
      const conPago = v > 0 ? [...otros, { id: 'previa', deudaId: y.id, tipo: form.elements.tipo.value, valor: v, fecha: form.elements.fecha.value || h, createdAt: '9999', deleted: false }] : otros;
      const despues = estadoDeuda(y, conPago, h);
      const debeHoy = capitalPendienteDeuda(y, conPago, h, despues);
      const faltan = `Te faltan ${formatoPesos(despues.saldo)} en cuotas${tasaDeuda(y).fuente === 'sin-interes' ? '' : ' (con intereses)'}`;
      // Lo que debes hoy antes de este pago, y cuánto de eso son intereses de los días corridos.
      const antesHoy = capitalPendienteDeuda(y, otros, h);
      const di = interesesDeLosDias(y, otros, h);
      const explica = di.valor > 0 ? ` (incluye ${formatoPesos(di.valor)} de intereses de ${di.dias} día${di.dias === 1 ? '' : 's'} desde el ${formatoCorto(di.desde)})` : '';
      const ay = di.valor > 0 ? ayuda('intereses-dias') : '';
      const linea = v > 0 && despues.saldo === 0 ? 'Con esto la deuda queda pagada'
        : `Hoy debes ${formatoPesos(antesHoy)}${explica}${v > 0 ? ` · Después de este pago: ${formatoPesos(debeHoy)}` : ''} · ${faltan}`;
      montar(vista, html`${linea} ${ay}`);
    };
    const alCambiarDeudaOTipo = () => {
      if (editado) { pintarVista(); return; }
      const y = deudaActual();
      if (y) { const s = sugerir(y, form.elements.tipo.value); form.elements.valor.value = s ? formatoMiles(s) : ''; }
      pintarVista();
    };
    form.elements.deudaId.addEventListener?.('change', alCambiarDeudaOTipo);
    el.addEventListener('change', (ev) => { if (ev.target?.name === 'tipo') alCambiarDeudaOTipo(); });
    form.addEventListener('input', pintarVista);
    form.addEventListener('change', pintarVista);
    pintarVista();

    $('[data-eliminar]', form)?.addEventListener('click', async () => {
      if (await confirmar({ titulo: 'Borrar', mensaje: `¿Borrar este ${editado.tipo === 'abono' ? 'abono' : 'pago'} de ${formatoPesos(editado.valor)}? La plata vuelve a tu cuenta y el saldo de la deuda sube.`, aceptar: 'Borrar', peligro: true })) {
        const bid = editado.id;
        await store.borrar('pagosDeuda', bid);
        toast('Borrado', { tipo: 'info', duracion: 6000, accion: { texto: 'Deshacer', alTocar: async () => {
          try { await store.actualizar('pagosDeuda', bid, { deleted: false }); toast('Listo, se deshizo', { tipo: 'ok' }); }
          catch (e) { console.error('Deshacer borrado:', e?.message); toast('No se pudo deshacer', { tipo: 'error' }); }
        } } });
        cerrar(null);
      }
    });
    alEnviar(form, async (v) => {
      const y = deudaActual();
      if (!y) { mostrarErroresSeguro(form, { deudaId: 'Elige una deuda' }); return; }
      const pago = { id: editado?.id, valor: v.valor, fecha: v.fecha, cuentaId: v.cuentaId || null, tipo: v.tipo || 'pago' };
      const r = validarPagoDeuda({ deuda: y, pagos: store.datos().pagosDeuda.filter((p) => p.deudaId === y.id), pago, hoy: h });
      mostrarErrores(form, {});
      if (!r.ok) { mostrarErroresSeguro(form, r.errores); return; }
      const anterior = editado && editado.cuentaId === v.cuentaId ? editado.valor : 0;
      const cuentaElegida = await elegirCuenta({ cuentaId: v.cuentaId, valor: v.valor, anterior });
      if (!cuentaElegida) return;
      const selCuenta = form.querySelector('[name="cuentaId"]');
      if (selCuenta) selCuenta.value = cuentaElegida;
      const campos = { deudaId: y.id, tipo: pago.tipo, valor: v.valor, fecha: v.fecha, cuentaId: cuentaElegida, nota: String(v.nota || '').trim() };
      if (editado) { await store.actualizar('pagosDeuda', editado.id, campos); toast('Pago actualizado', { tipo: 'ok' }); cerrar(editado.id); return; }
      const c = await store.crear('pagosDeuda', campos);
      const quedo = estadoDeuda(y, store.datos().pagosDeuda.filter((p) => p.deudaId === y.id), h).saldo;
      celebrar(quedo === 0 ? '¡Deuda saldada! 🕊️' : '¡Pago registrado!');
      cerrar(c.id);
    });
  });
}

/** Desde Inicio, Hoy y Agenda («Pagar $X»): registra el valor desde la última cuenta usada y deja «Deshacer»; si no hay cuenta, abre la hoja. */
export async function pagueRapido(deudaId, valor) {
  const d = store.datos();
  const y = store.obtener('deudas', deudaId);
  if (!y) return null;
  const h = hoy();
  const cuentaId = cuentaPorDefecto(d);
  const pagos = (d.pagosDeuda || []).filter((p) => p.deudaId === y.id);
  const monto = Math.min(valor, estadoDeuda(y, pagos, h).saldo);
  if (!cuentaId || monto < 1) return abrirPagarDeuda(deudaId);
  const v = validarPagoDeuda({ deuda: y, pagos, pago: { valor: monto, fecha: h, cuentaId }, hoy: h });
  if (!v.ok) return abrirPagarDeuda(deudaId);
  const cuentaElegida = await elegirCuenta({ cuentaId, valor: monto });
  if (!cuentaElegida) return null;
  const c = await store.crear('pagosDeuda', { deudaId, tipo: 'pago', valor: monto, fecha: h, cuentaId: cuentaElegida, nota: '' });
  celebrar('¡Pago registrado!');
  const nombreCuenta = d.cuentas.find((k) => k.id === cuentaElegida)?.nombre;
  toast(`Pagaste ${formatoPesos(monto)} a ${y.acreedor}${nombreCuenta ? ` · de ${nombreCuenta}` : ''}`, { tipo: 'ok', duracion: 6000, accion: { texto: 'Deshacer', alTocar: async () => {
    try { await store.borrar('pagosDeuda', c.id); toast('Listo, se deshizo', { tipo: 'ok' }); }
    catch (e) { console.error('Deshacer pago:', e?.message); toast('No se pudo deshacer', { tipo: 'error' }); }
  } } });
  return c;
}

/** «Pagar $X» de un toque desde el bloque de Inicio: una deuda o el mínimo de una tarjeta. */
export async function pagarDeUnToque({ tipo, id, valor }) {
  return tipo === 'tarjeta' ? pagarMinimoRapido(id) : pagueRapido(id, valor);
}

// ---------- Bloque «Tus deudas» de Inicio (lo comparten los módulos Deudas y Tarjetas) ----------
export function pintarBloqueDeudas(ctx, id = 'plan-deudas') {
  const h = ctx?.hoy || hoy();
  const pres = ctx?.ajustes?.presupuestoDeudas;
  const r = resumenDeudasInicio(ctx.datos, h, { presupuesto: Number.isInteger(pres) && pres > 0 ? pres : undefined });
  if (!r.hay) return '';
  const sg = r.siguiente;
  const pasoTexto = sg ? (sg.extra
    ? `Tu siguiente paso: abona extra a ${sg.nombre} (la primera de tu plan)`
    : sg.vencido
    ? `Tu siguiente paso: ponte al día con ${sg.nombre}: ${formatoPesos(sg.valor)} · venció el ${formatoCorto(sg.fecha)}`
    : `Tu siguiente paso: paga ${formatoPesos(sg.valor)} a ${sg.nombre} ${sg.fecha === h ? 'hoy' : `antes del ${formatoCorto(sg.fecha)}`}${sg.cuentaTexto ? ` · ${sg.cuentaTexto}` : ''}`) : '';
  const barra = `Has bajado ${formatoPesos(r.bajado)} · te faltan ${formatoPesos(r.debes)}`;
  return html`<section class="tarjeta dt-inicio" aria-label="Tus deudas">
    <h2 class="seccion-titulo">Tus deudas</h2>
    ${r.mesLibre
      ? html`<div class="dt-inicio__plan">Tu plan: libre en ${mesLargo(r.mesLibre)}</div>`
      : html`<a class="dt-inicio__plan dt-inicio__enlace" href="#/deudas">Tu plan: dinos cuánto puedes pagar al mes ›</a>`}
    ${barraAvance(r.pct, barra)}
    ${r.bajasteMes > 0 ? html`<div class="dt-inicio__bien">Este mes bajaste ${formatoPesos(r.bajasteMes)}</div>` : ''}
    ${sg ? html`<div class="dt-inicio__paso">${pasoTexto} ${sg.vencido ? etiqueta('Atrasada', 'alerta') : ''}</div>
      ${sg.extra ? '' : boton(`Pagar ${formatoPesos(sg.valor)}`, { bloque: true, attrs: { 'data-accion': 'pagar-siguiente', 'data-bloque': id, 'data-tipo': sg.tipo, 'data-id': sg.id, 'data-valor': String(sg.valor) } })}`
      : html`<div class="dt-inicio__bien">Vas al día con tus deudas. ¡Bien!</div>`}
    ${r.totalMes > 0 ? html`<div class="texto-2">Este mes pagas ${formatoPesos(r.totalMes)} en cuotas y mínimos${r.tarjetasMes > 0 ? ` (tarjetas ${formatoPesos(r.tarjetasMes)})` : ''}</div>` : ''}
    ${r.consejo ? html`<div class="texto-2">Si pagas ${formatoPesos(r.consejo.extra)} más al mes, sales en ${mesLargo(r.consejo.mesLibre)}</div>` : ''}
    <a class="dt-inicio__enlace" href="#/deudas">Ver mi plan ›</a>
  </section>`;
}

export async function alAccionBloqueDeudas(accion, el) {
  if (accion !== 'pagar-siguiente') return;
  await pagarDeUnToque({ tipo: el.dataset.tipo, id: el.dataset.id, valor: Number(el.dataset.valor) });
}
