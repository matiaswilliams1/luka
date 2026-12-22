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
import { hoy, diasEntre, formatoFecha, formatoCorto, formatoRelativo, sumarDias, sumarMeses, MESES_CORTOS } from '../core/fechas.js';
import { tasaVisible } from '../core/tasa.js';
import { estadoProducto } from '../core/inventario.js';
import { mostrarNegocio, negocioAlGuardar } from '../core/perfil.js';
import {
  FRECUENCIAS_DEUDA, cuotaPorTasa, normalizarDeuda, validarDeuda, estadoDeuda, tasaDeuda, interesesDeLosDias, validarPagoDeuda,
  pagoSugeridoDeuda, capitalDeuda, gastoFijoParecido, capitalPendienteDeuda, tramoDeuda, deudaDeHoy, guardarDesdeHoy, edicionDeuda,
  pagosDelMes, itemsPlan, planDePago, interesSinCubrir, pagadoTotal, presupuestoAutomatico, fechaDelFijo, resumenDeudasInicio,
} from '../core/deudas.js';
import { cuentaDePago, proximoPagoTarjetas } from '../core/tarjetas.js';
import { cuentaReciente } from '../core/anotar.js';
import { elegirCuenta } from '../ui/saldo.js';
import { pintar, hojaForm, alEnviar, mostrarErroresSeguro, opcionesCuentas, asegurarCuenta, iconoBanco } from './cuentas.js';
import { abrirFormTarjeta, estadoDe as estadoTarjetaDe } from './tarjetas.js';

const TEXTO_FREC = { diaria: 'Diaria', semanal: 'Semanal', quincenal: 'Quincenal', mensual: 'Mensual', semestral: 'Cada 6 meses', anual: 'Una vez al año', unica: 'Un solo pago' };
const pagosDe = (d, id) => (d.pagosDeuda || []).filter((p) => p.deudaId === id);

// V12: la última cuenta con la que pagaste (respaldo: efectivo o la primera).
const cuentaPorDefecto = (d, valor) => cuentaDePago(d, valor).id;

const tonoEstado = { 'al-dia': 'ok', atrasada: 'peligro', pagada: 'luka', cerrada: 'neutro' };
const textoEstado = { 'al-dia': 'Al día', atrasada: 'Atrasada', pagada: 'Pagada', cerrada: 'Cerrada' };

// Lo que se dice de la tasa en la ficha y en el formulario. En plazos cortos, cuánto se paga y a cuánto equivale al mes (X38).
function infoTasa(x, pagos = []) {
  const t = tasaDeuda(x, pagos);
  let tv = null;
  try { const { prestamo, capital } = tramoDeuda(x, pagos); tv = tasaVisible(prestamo, null, { deuda: true, capital }); } catch { tv = null; }
  const corto = !!tv?.corto;
  // Con muy pocos días la cifra al mes sale absurda.
  const equivale = corto && t.mensual > 0 && tv.plazoDias >= 15 ? `Equivale a cerca de ${formatoPorcentaje(t.mensual, t.mensual >= 0.1 ? 0 : 1)} al mes` : '';
  return { t, corto, textoCorto: tv?.textoCorto, equivale, cara: t.mensual >= 0.03 && (!corto || !!equivale) };
}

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
// automatico: la persona no ha escrito un monto; `presupuesto` es la suma de los mínimos (X40: una sola explicación).
function resultadoPlan(items, presupuesto, h, automatico = false, atrasado = 0) {
  const planCon = (p, auto = false) => planDePago(items, p, estrategia === 'bola-de-nieve' ? 'pequena' : 'cara', h, { automatico: auto });
  // r: con esta plata, pasando lo que se libera a la siguiente. cuota: cada cuota cuando toca y nada más.
  const r = planCon(presupuesto);
  const cuota = planCon(presupuesto, true);
  const por = new Map(items.map((x) => [x.id, x]));
  const intro = r.alcanza ? `Así puedes empezar:${automatico ? ' si puedes pagar más, escríbelo aquí arriba.' : ''}`
    : `Con ${formatoPesos(presupuesto)} no alcanza para los mínimos: te faltan ${formatoPesos(r.faltan)} al mes, así que todavía no hay fecha para quedar libre. Paga primero ${atrasado > 0 ? `lo atrasado (${formatoPesos(atrasado)}) y después ` : ''}${r.orden[0]?.nombre || 'la primera'}.`;
  const mejor = r.alcanza ? planCon(presupuesto + 100000).mesLibre : null;
  const antes = r.mesLibre && (!cuota.mesLibre || r.mesLibre < cuota.mesLibre);
  const base = antes ? r.mesLibre : cuota.mesLibre;
  const conEsa = presupuesto > r.minimos && !automatico ? `Con ${formatoPesos(presupuesto)} al mes` : 'Con esa misma plata';
  // La fila dice el pago que de verdad toca (el mismo de Pendientes); lo que el plan le pone de más, aparte.
  const d = store.datos();
  const tarjetas = new Map(proximoPagoTarjetas(d, h).map((p) => [p.tarjetaId, p]));
  const real = (id) => {
    if (por.get(id)?.tipo === 'tarjeta') {
      const p = tarjetas.get(id);
      if (!p) return { texto: '' };
      if (p.cubierto) return { texto: `ya pagaste el mínimo del ${formatoCorto(p.fecha)}` };
      if (p.atrasado) return { fecha: p.fecha, texto: `atrasado ${formatoPesos(p.atrasado)}${p.despues ? ` y ${formatoPesos(p.despues.valor)} el ${formatoCorto(p.despues.fecha)}` : ''}` };
      return { fecha: p.fecha, texto: `paga ${formatoPesos(p.pagaTotal ? p.total : p.minimo)} el ${formatoCorto(p.fecha)}` };
    }
    const e = estadoDeuda(d.deudas.find((x) => x.id === id), d.pagosDeuda, h), c = e.proximaCuota;
    const sigue = c ? `${formatoPesos(c.faltante)} el ${formatoCorto(c.fecha)}` : '';
    return { fecha: c?.fecha, texto: e.vencido > 0 ? `atrasado ${formatoPesos(e.vencido)}${sigue ? ` y ${sigue}` : ''}` : sigue ? `paga ${sigue}` : '' };
  };
  const enFila = (a) => real(a.id).fecha?.slice(0, 7) === a.mes;
  const otros = r.apartes.filter((a) => !enFila(a));
  const mas = otros.length - 3;
  const apartes = otros.slice(0, 3).map((a) => `${a.nombre} ${formatoPesos(a.valor)} en ${mesCorto(a.mes)}`).join(' · ');
  const textoPago = (o) => {
    const t = real(o.id).texto;
    if (!o.mesPago) return t ? `${t} · ` : '';
    const fin = sumarDias(sumarMeses(`${o.mesPago}-01`, 1), -1);
    const toca = (por.get(o.id)?.cuotas || []).filter((c) => c.fecha <= fin).reduce((s, c) => s + (c.faltante ?? c.valor + ((!c.cobrada && c.interes) || 0)), 0);
    const extra = o.pagoPrimerMes - toca;
    const mes = o.mesPago === h.slice(0, 7) ? 'este mes' : `en ${mesLargo(o.mesPago)}`;
    return `${t ? `${t} · ` : ''}${extra >= 1000 ? `el plan le pone ${formatoPesos(extra)} más ${mes} · ` : ''}`;
  };
  return html`
    <p class="${r.alcanza ? 'texto-2' : 'banner banner--alerta'}">${intro}</p>
    <div class="lista">${r.orden.map((o, i) => fila({
      titulo: `${i + 1}. ${o.nombre}`,
      subtitulo: r.alcanza ? `${textoPago(o)}${o.mesLibre ? `libre en ${mesCorto(o.mesLibre)}` : 'con este pago no termina de pagarse'}` : textoPago(o).replace(/ · $/, '') || 'por ahora no le toca plata',
      avatar: i === 0 ? '🥇' : por.get(o.id)?.tipo === 'tarjeta' ? '💳' : '🧾',
      ruta: por.get(o.id)?.tipo === 'tarjeta' ? `tarjeta?id=${o.id}` : `deuda?id=${o.id}`,
    }))}</div>
    ${apartes ? html`<p class="texto-2">Aparte del pago de cada mes, ten lista esta plata: ${apartes}${mas > 0 ? ` y ${mas} pago${mas === 1 ? '' : 's'} más` : ''}.</p>` : ''}
    ${r.alcanza ? html`
      <p><strong>${cuota.mesLibre ? `Si pagas cada cuota cuando toca (${formatoPesos(automatico ? presupuesto : r.minimos)} al mes), quedas libre en ${mesLargo(cuota.mesLibre)}` : 'Pagando solo cada cuota no terminas de pagar'}.</strong></p>
      ${antes ? html`<p><strong>${conEsa}, pasando lo que liberas a la siguiente deuda, sales en ${mesLargo(r.mesLibre)}.</strong></p>` : ''}
      ${antes && r.ahorro >= 1000 ? html`<p class="texto-2">Te ahorras ${formatoPesos(r.ahorro)} en intereses.</p>` : ''}
      ${mejor && (!base || mejor < base) ? html`<p class="texto-2">Si pagas ${formatoPesos(100000)} más al mes, sales en ${mesLargo(mejor)}.</p>` : ''}` : ''}`;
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
  const tarjetasArchivadas = (d.tarjetas || []).filter((t) => t.archivada);
  const tarjetas = (d.tarjetas || []).filter((t) => !t.archivada).map((t) => ({ t, e: estadoTarjetaDe(d, t, h) }));

  const totalDeudas = deudas.reduce((s, y) => s + y.cap, 0);
  const totalTarjetas = tarjetas.reduce((s, y) => s + y.e.saldo, 0);

  const items = itemsPlan(d, h);
  const guardado = store.ajustes()?.presupuestoDeudas;
  const presupuesto = Number.isInteger(guardado) && guardado > 0 ? guardado : presupuestoAutomatico(d, h, items);
  const mes = pagosDelMes(d, h);
  const pag = pagadoTotal(d, h);
  const totalMesTarjetas = mes.tarjetas.reduce((s, x) => s + x.valor, 0);
  const detalleMes = [...mes.deudas, ...mes.tarjetas].flatMap((x) => [
    x.valor > x.anterior ? fila({ titulo: x.nombre, subtitulo: x.cuotas > 1 ? `${x.cuotas} cuotas · la primera vence ${formatoRelativo(x.fechaMes, h)}` : `Vence ${formatoRelativo(x.fechaMes, h)}`, derecha: formatoPesos(x.valor - x.anterior), avatar: '🧾' }) : '',
    x.anterior > 0 ? fila({ titulo: x.nombre, subtitulo: `${x.cuotasAnteriores ? `${x.cuotasAnteriores} cuota${x.cuotasAnteriores === 1 ? ' atrasada' : 's atrasadas'}` : 'Atrasada'} · venció ${formatoRelativo(x.fechaMes, h)}`, derecha: formatoPesos(x.anterior), avatar: '🧾' }) : '',
  ]);
  // Cuándo y cuánto se paga cada tarjeta: atrasadas primero, luego por fecha, al final las que no piden nada.
  const pagoDe = new Map(proximoPagoTarjetas(d, h).map((p) => [p.tarjetaId, p]));
  const ordenDe = (t) => { const p = pagoDe.get(t.id); return p && !p.cubierto ? p.fecha : '9999'; };
  tarjetas.sort((a, b) => ordenDe(a.t).localeCompare(ordenDe(b.t)));
  const textoPagoTarjeta = (p) => {
    if (!p) return 'Sin pago pendiente';
    if (p.cubierto) return `Ya pagaste el mínimo del ${formatoCorto(p.fecha)}`;
    if (p.atrasado) return html`${etiqueta('Atrasada', 'peligro')} · ${formatoPesos(p.atrasado)}${p.despues ? ` y ${formatoPesos(p.despues.valor)} el ${formatoCorto(p.despues.fecha)}` : ''}`;
    return `Paga ${formatoPesos(p.pagaTotal ? p.total : p.minimo)} el ${formatoCorto(p.fecha)}${p.estimado ? ' (aprox.)' : ''}`;
  };

  const contenido = html`
    <div class="pila pila--grande">
      <div class="tarjeta pila pila--chica">
        <div class="texto-2">Lo que debes en total ${ayuda('lo-que-debes')}</div>
        ${cifra(totalDeudas + totalTarjetas, { tam: 'xl' })}
        ${verDeudas && verTarjetas ? html`<div class="texto-2 dt-pequeno">Deudas ${formatoPesos(totalDeudas)} · Tarjetas ${formatoPesos(totalTarjetas)}</div>` : ''}
      </div>

      ${mes.total > 0 || pag.debes > 0 || pag.bajado > 0 ? html`<div class="tarjeta pila pila--chica">
        ${mes.total > 0 ? html`<div><strong>Este mes pagas ${formatoPesos(mes.total)} en cuotas y mínimos${totalMesTarjetas > 0 ? ` · tarjetas ${formatoPesos(totalMesTarjetas)}` : ''}</strong></div>` : ''}
        ${mes.atrasado > 0 ? html`<div>Para ponerte al día: <strong>${formatoPesos(mes.atrasado)}</strong> atrasados, ya sumados arriba</div>` : ''}
        ${mes.total > 0 ? html`<details class="detalles"><summary>Ver el detalle</summary><div class="lista">${detalleMes}</div></details>` : ''}
        ${pag.bajado > 0 || pag.debes > 0 ? barraAvance(pag.pct, `Has bajado ${formatoPesos(pag.bajado)} · te faltan ${formatoPesos(pag.debes)}`) : ''}
      </div>` : ''}

      ${verDeudas ? html`<section class="pila pila--chica">
        <div class="hilera hilera--entre"><h2 class="seccion-titulo">Mis deudas ${ayuda('deuda-saldo')}</h2>${boton('Nueva deuda', { chico: true, attrs: { 'data-accion': 'nueva-deuda' } })}</div>
        ${deudas.length ? html`<div class="lista">${deudas.map(({ x, e, cap }) => fila({
          titulo: x.acreedor,
          subtitulo: e.estado === 'pagada' ? 'Pagada por completo' : e.vencido > 0 ? `Atrasado ${formatoPesos(e.vencido)}${e.proximaCuota ? ` · y ${formatoPesos(e.proximaCuota.faltante)} ${formatoRelativo(e.proximaCuota.fecha, h)}` : ''}` : e.proximaCuota ? `Próxima cuota ${formatoRelativo(e.proximaCuota.fecha, h)} · ${formatoPesos(e.proximaCuota.faltante)}` : `${e.cuotasPendientes} cuota${e.cuotasPendientes === 1 ? '' : 's'} pendiente${e.cuotasPendientes === 1 ? '' : 's'}`,
          derecha: html`<span class="dt-der">${formatoPesos(cap)}${etiqueta(textoEstado[e.estado], tonoEstado[e.estado])}</span>`,
          avatar: x.tipoAcreedor === 'persona' ? '🧑' : iconoBanco(x.acreedor) || (x.tipoAcreedor === 'banco' ? '🏦' : '🧾'), ruta: `deuda?id=${x.id}`,
        }))}</div>` : listaVacia({ icono: '🧾', titulo: 'No tienes deudas anotadas', texto: 'Anota un préstamo del banco o de una persona para ver cuánto falta y cuándo pagar.' })}
        ${cerradas.length ? html`<details class="detalles"><summary>Cerradas a mano (${cerradas.length})</summary><div class="lista">${cerradas.map((x) => fila({ titulo: x.acreedor, subtitulo: x.fechaEstado ? `Cerrada el ${formatoFecha(x.fechaEstado)}` : 'Cerrada', avatar: '🗂️', ruta: `deuda?id=${x.id}` }))}</div></details>` : ''}
      </section>` : ''}

      ${verTarjetas ? html`<section class="pila pila--chica">
        <div class="hilera hilera--entre"><h2 class="seccion-titulo">Tarjetas de crédito</h2>${boton('Nueva tarjeta', { chico: true, attrs: { 'data-accion': 'nueva-tarjeta' } })}</div>
        ${tarjetas.length ? html`<div class="lista">${tarjetas.map(({ t, e }) => fila({
          titulo: t.ultimos4 ? `${t.nombre} ••${t.ultimos4}` : t.nombre,
          subtitulo: textoPagoTarjeta(pagoDe.get(t.id)),
          derecha: formatoPesos(e.saldo), avatar: iconoBanco(t.banco, t.nombre) || '💳', ruta: `tarjeta?id=${t.id}`,
        }))}</div>` : listaVacia({ icono: '💳', titulo: tarjetasArchivadas.length ? 'No tienes tarjetas activas' : 'No tienes tarjetas anotadas', texto: 'Anota tu tarjeta (sin el número completo) para ver tu cupo, tu extracto y cuánto te cuestan los intereses.' })}
        ${tarjetasArchivadas.length ? html`<details class="detalles"><summary>Archivadas (${tarjetasArchivadas.length})</summary><div class="lista">${tarjetasArchivadas.map((t) => fila({ titulo: t.nombre, subtitulo: 'Archivada', avatar: '🗂️', ruta: `tarjeta?id=${t.id}` }))}</div></details>` : ''}
      </section>` : ''}

      ${items.length ? html`<section class="tarjeta pila pila--chica">
        <h2 class="seccion-titulo">Tu plan para salir de deudas</h2>
        ${campoDinero({ nombre: 'presupuestoDeudas', etiqueta: '¿Cuánto puedes pagar al mes?', valor: presupuesto || null })}
        ${items.length >= 2 ? html`<div class="dt-chips" role="group" aria-label="Orden de pago">
          <button type="button" class="dt-chip${estrategia === 'avalancha' ? ' dt-chip--activo' : ''}" aria-pressed="${estrategia === 'avalancha'}" data-accion="estrategia" data-valor="avalancha">Primero la que más intereses cobra</button>
          <button type="button" class="dt-chip${estrategia === 'bola-de-nieve' ? ' dt-chip--activo' : ''}" aria-pressed="${estrategia === 'bola-de-nieve'}" data-accion="estrategia" data-valor="bola-de-nieve">Primero la más pequeña (te animas al cerrarla)</button>
        </div>
        <p class="texto-2">${estrategia === 'avalancha' ? 'Pagas primero la que más intereses cobra: ahorras más plata. Una deuda sin interés (con un familiar) va de última porque no cobra intereses.' : 'La más pequeña: terminas una pronto y te motiva.'} ${ayuda(estrategia)}</p>` : ''}
        <div data-plan aria-live="polite">${resultadoPlan(items, presupuesto, h, !(guardado > 0), mes.atrasado)}</div>
      </section>` : ''}
    </div>`;

  pintar(cont, contenido, {
    'nueva-deuda': () => abrirFormDeuda(),
    'nueva-tarjeta': () => abrirFormTarjeta(),
    estrategia: (el) => { estrategia = el.dataset.valor === 'bola-de-nieve' ? 'bola-de-nieve' : 'avalancha'; renderDeudas(cont); },
  });
  engancharPresupuesto(cont, items, h, presupuestoAutomatico(d, h, items), mes.atrasado);
}

// El campo «¿Cuánto puedes pagar al mes?»: recalcula al escribir; guarda al salir del campo (guardar repinta la pantalla y quitaría el foco).
function engancharPresupuesto(cont, items, h, automatico, atrasado) {
  const campo = cont.querySelector('[name="presupuestoDeudas"]');
  const caja = cont.querySelector('[data-plan]');
  if (!campo || !caja) return;
  const valor = () => revisarPesos(campo.value).valor ?? 0;
  // Campo vacío o en 0: vuelve al plan automático.
  campo.addEventListener('input', () => {
    const v = valor(), solo = !(v > 0) || (!(store.ajustes()?.presupuestoDeudas > 0) && v === automatico);
    try { montar(caja, resultadoPlan(items, solo ? automatico : v, h, solo, atrasado)); } catch (e) { console.error('Plan de deudas:', e?.message); }
  });
  campo.addEventListener('change', async () => {
    const v = valor() || null, guardado = store.ajustes()?.presupuestoDeudas || null;
    if (campo.value.trim() && revisarPesos(campo.value).valor === null) return; // mal escrito: no se borra lo guardado
    if (v === guardado || (!guardado && v === automatico)) { if (!v) campo.value = automatico > 0 ? formatoMiles(automatico) : ''; return; }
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
  const it = infoTasa(x, pagos);
  const t = it.t;
  const capital = capitalDeuda(x);
  const debeHoy = capitalPendienteDeuda(x, pagos, h, e);
  const cuentas = new Map(d.cuentas.map((c) => [c.id, c.nombre]));

  const contenido = html`
    <div class="pila pila--grande">
      <div class="tarjeta pila">
        <div class="hilera hilera--entre"><h2 class="dt-titulo">${x.acreedor}</h2>${etiqueta(textoEstado[e.estado], tonoEstado[e.estado])}</div>
        <div class="texto-2">${x.estado === 'cerrada' ? 'Lo que faltaba cuando la cerraste' : 'Lo que debes hoy'} ${ayuda('deuda-saldo')}</div>
        ${cifra(debeHoy, { tam: 'xl' })}
        ${e.saldo > debeHoy ? html`<div class="texto-2 dt-pequeno">Si pagas todas las cuotas que faltan: ${formatoPesos(e.saldo)} (incluye ${formatoPesos(e.saldo - debeHoy)} de intereses que aún no se causan).</div>` : ''}
        ${barraPagado(e.pagado, e.pagado + e.saldo)}
        ${e.vencido > 0 && x.estado !== 'cerrada' ? html`<div class="banner banner--alerta">Tienes ${formatoPesos(e.vencido)} atrasados desde hace ${e.diasAtraso} día${e.diasAtraso === 1 ? '' : 's'}.</div>` : ''}
      </div>

      <div class="rejilla-2">
        <div class="tarjeta pila pila--chica"><div class="texto-2">Cuotas</div><strong>${e.cuotasPagadas} pagada${e.cuotasPagadas === 1 ? '' : 's'} · ${e.cuotasPendientes} por pagar</strong></div>
        <div class="tarjeta pila pila--chica"><div class="texto-2">Próxima cuota</div><strong>${e.proximaCuota && x.estado !== 'cerrada' ? `${formatoFecha(e.proximaCuota.fecha)} · ${formatoPesos(e.proximaCuota.faltante)}` : 'Ninguna'}</strong></div>
        <div class="tarjeta pila pila--chica"><div class="texto-2">Tasa ${ayuda('tasa-real')}</div><strong>${t.fuente === 'sin-interes' ? 'Sin interés' : it.corto ? it.textoCorto : t.mensual != null ? `${formatoPorcentaje(t.mensual, 2)} mensual` : 'Tasa: no la registraste'}</strong>${it.equivale ? html`<span class="texto-2 dt-pequeno">${it.equivale}</span>` : ''}${it.cara ? html`<span>${etiqueta('Es muy cara', 'peligro')}</span>` : ''}${(t.fuente === 'escrita' || t.fuente === 'calculada') && !it.corto ? html`<details class="dt-detalles"><summary>Más detalles</summary><span class="texto-2 dt-pequeno">${t.anual > 10 ? 'La tasa efectiva anual no aplica en plazos cortos' : `${formatoPorcentaje(t.anual, 2)} efectiva anual`}${t.fuente === 'escrita' ? ' · la que escribiste' : ''}</span></details>` : ''}${t.nota ? html`<span class="texto-2 dt-pequeno">${t.nota}</span>` : ''}${t.fuente === null && x.tasaMensual == null ? boton('Agregar tasa', { variante: 'texto', chico: true, attrs: { 'data-accion': 'editar' } }) : ''}</div>
        <div class="tarjeta pila pila--chica"><div class="texto-2">Lo que te cuesta ${ayuda('interes-deuda')}</div><strong>${capital !== null ? `Intereses que te faltan: ${formatoPesos(e.saldo - debeHoy)}` : 'Intereses: escribe la tasa para calcularlos'}</strong><span class="texto-2 dt-pequeno">${x.recibido > 0 ? `Recibiste ${formatoPesos(x.recibido)}, pagas ${formatoPesos(x.soloIntereses ? e.pagado + e.saldo : x.totalPagar)}` : `Total ${formatoPesos(x.totalPagar)}`}${capital !== null && !(x.saldoCapital > 0) && x.totalPagar > capital ? ` · al empezar, los intereses eran ${formatoPesos(x.totalPagar - capital)}` : ''}</span></div>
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
            ${etiqueta(c.estado === 'pagada' ? 'Pagada' : x.estado === 'cerrada' ? 'Cerrada' : (c.estado === 'vencida' ? 'Atrasada' : c.estado === 'hoy' ? 'Hoy' : c.abonado > 0 ? '' : 'Pendiente') + (c.abonado > 0 ? `${c.estado === 'pendiente' ? 'Falta' : ' · falta'} ${formatoPesos(c.faltante)}` : ''), c.estado === 'pagada' ? 'ok' : x.estado === 'cerrada' ? 'neutro' : c.estado === 'vencida' ? 'peligro' : c.estado === 'hoy' ? 'alerta' : 'neutro')}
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
      <div class="dt-borrar">${boton('Borrar esta deuda', { variante: 'texto', chico: true, attrs: { 'data-accion': 'borrar' } })}</div>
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
      // X50: una deuda de mercancía fiada se borra junto con su compra; si no, las unidades quedan sin que nadie las haya pagado.
      const movs = store.datos().movInventario || [];
      // Una factura fiada tiene varias compras colgadas de la misma deuda.
      const compras = movs.filter((m) => m.deudaId === x.id || (x.compraId && m.id === x.compraId));
      const compra = compras[0];
      const producto = compra ? store.obtener('productos', compra.productoId) : null;
      const mercancia = compras.length > 1 ? `${compras.length} productos`
        : compra ? `${producto ? `«${producto.nombre}»` : 'mercancía'} (${compra.unidades} unidad${compra.unidades === 1 ? '' : 'es'})` : '';
      const sinEllas = movs.filter((m) => !compras.includes(m));
      if (compras.some((m) => { const p = store.obtener('productos', m.productoId); return p && estadoProducto(p, sinEllas).minUnidades < 0; })) {
        toast(`No se puede borrar: esta deuda es de la compra de ${mercancia} y ya vendiste parte.${x.estado !== 'cerrada' && e.estado !== 'pagada' ? ' Si ya no la debes, toca «Cerrar deuda».' : ''}`, { tipo: 'error', duracion: 8000 });
        return;
      }
      const conPagos = pagos.length ? ` y ${pagos.length === 1 ? 'su pago' : `sus ${pagos.length} pagos`}` : '';
      const vuelve = (pagos.length ? ` Vuelven a tus cuentas ${formatoPesos(pagos.reduce((s, p) => s + p.valor, 0))} de esos pagos.` : '')
        + (x.recibido > 0 && x.cuentaId ? ` Los ${formatoPesos(x.recibido)} que recibiste salen de ${cuentas.get(x.cuentaId) || 'tu cuenta'}.` : '');
      if (!(await confirmar({
        titulo: compra ? 'Borrar deuda y compra' : 'Borrar deuda',
        mensaje: compra ? `Esta deuda es de la compra de ${mercancia} a ${x.acreedor}. Si la borras, también se borra la compra${conPagos}, y esas unidades salen del inventario.${vuelve}`
          : `¿Borrar la deuda con ${x.acreedor}${conPagos}?${vuelve}`,
        aceptar: compra ? 'Borrar las dos' : 'Borrar', peligro: true,
      }))) return;
      const todo = [...pagos.map((p) => ['pagosDeuda', p.id]), ...compras.map((m) => ['movInventario', m.id]), ['deudas', x.id]];
      for (const [col, rid] of todo) await store.borrar(col, rid);
      toast(compra ? 'Deuda y compra borradas' : 'Deuda borrada', { tipo: 'info', duracion: 6000, accion: { texto: 'Deshacer', alTocar: async () => {
        try { for (const [col, rid] of todo) await store.actualizar(col, rid, { deleted: false }); toast('Listo, se deshizo', { tipo: 'ok' }); }
        catch (err) { console.error('Deshacer borrado:', err?.message); toast('No se pudo deshacer', { tipo: 'error' }); }
      } } });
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
  const pagosX = x ? pagosDe(d0, x.id) : [];
  const v0 = x?.yaExistia ? { ...x, ...deudaDeHoy(x, pagosX, h) } : x; // lo que falta hoy y la cuota de hoy, no lo que faltaba al anotarla
  const modoInicial = x?.tasaMensual != null && x.recibido > 0 ? 'tasa' : 'cuota';
  const origenInicial = x?.yaExistia ? 'existia' : 'nueva';
  const categorias = d0.categorias.filter((c) => c.tipo === 'gasto').map((c) => ({ valor: c.id, texto: `${c.emoji} ${c.nombre}` }));
  const cuentas = [{ valor: '', texto: 'No registrar la plata en ninguna cuenta' }, ...opcionesCuentas(d0, { incluir: x?.cuentaId })];

  return hojaForm({
    titulo: x ? 'Editar deuda' : 'Nueva deuda',
    ancho: 'ancho',
    contenido: html`
      <form class="pila" novalidate>
        ${campoTexto({ nombre: 'acreedor', etiqueta: '¿A quién le debes?', valor: x?.acreedor || '', requerido: true, placeholder: 'Ej. Banco Ejemplo o Tío Prueba' })}
        ${x ? html`<input type="hidden" name="origen" value="${origenInicial}">` : segmentado({ nombre: 'origen', etiqueta: '¿Es nueva o ya la vienes pagando?', opciones: [{ valor: 'nueva', texto: 'Es nueva' }, { valor: 'existia', texto: 'Ya la vengo pagando' }], valor: 'nueva' })}
        <p class="texto-2 dt-pequeno" data-info-existia hidden>Solo anotamos lo que falta desde hoy. No hace falta registrar las cuotas que ya pagaste.</p>
        ${campoDinero({ nombre: 'saldoCapital', etiqueta: '¿Cuánto debes hoy? (opcional)', valor: v0?.saldoCapital ?? null, ayuda: x?.saldoCapital ? 'Es lo que debes hoy, con tus pagos ya restados. Cámbialo solo si tu banco dice otra cifra.' : '' })}
        ${segmentado({ nombre: 'tipoAcreedor', etiqueta: 'Es', opciones: [{ valor: 'banco', texto: '🏦 Banco' }, { valor: 'persona', texto: '🧑 Persona' }, { valor: 'otro', texto: 'Otro' }], valor: x?.tipoAcreedor || 'banco' })}
        ${campoDinero({ nombre: 'recibido', etiqueta: 'Plata que recibiste (opcional)', valor: x?.recibido || null, ayuda: 'Si la deuda no fue en plata (por ejemplo compraste algo a crédito), déjalo vacío.' })}
        ${selector({ nombre: 'cuentaId', etiqueta: '¿A qué cuenta entró esa plata?', opciones: cuentas, valor: x ? (x.cuentaId || '') : cuentaReciente(d0, 'entra') })}
        ${segmentado({ nombre: 'modo', etiqueta: '¿Qué sabes de la deuda?', opciones: [{ valor: 'cuota', texto: 'Sé el valor de la cuota' }, { valor: 'tasa', texto: 'Sé la tasa' }, { valor: 'total', texto: 'Sé el total' }], valor: modoInicial })}
        <div class="rejilla-2">
          ${campoTexto({ nombre: 'numCuotas', etiqueta: 'Número de cuotas', valor: v0?.numCuotas ?? '', tipo: 'number', requerido: true, attrs: { min: '1', inputmode: 'numeric' } })}
          ${selector({ nombre: 'frecuencia', etiqueta: 'Frecuencia', opciones: FRECUENCIAS_DEUDA.map((f) => ({ valor: f, texto: TEXTO_FREC[f] })), valor: x?.frecuencia || 'mensual' })}
        </div>
        <label class="hilera" data-solo-intereses><input type="checkbox" name="soloIntereses"${x?.soloIntereses ? ' checked' : ''}> <span>Solo pago intereses; el capital lo pago al final</span></label>
        <div class="rejilla-2">
          ${campoDinero({ nombre: 'valorCuota', etiqueta: 'Valor de la cuota', valor: v0?.valorCuota ?? null })}
        </div>
        <div class="pila pila--chica">
          ${campoTexto({ nombre: 'tasaMensual', etiqueta: 'Tasa de interés mensual (opcional)', valor: x?.tasaMensual ?? '', tipo: 'number', placeholder: 'Ej. 2', ayuda: 'Búscala en tu extracto o pregúntala. Si no la sabes, déjala en blanco.', attrs: { min: '0', step: '0.01', inputmode: 'decimal' } })}
          <label class="hilera"><input type="checkbox" name="sinInteres"${x?.tasaMensual === 0 ? ' checked' : ''}> <span>Sin interés (por ejemplo, un familiar)</span></label>
        </div>
        ${campoDinero({ nombre: 'totalPagar', etiqueta: 'Total a pagar (suma de todas las cuotas)', valor: x?.totalPagar ?? null })}
        <div class="p-vista-previa" data-vista aria-live="polite"></div>
        <div class="rejilla-2">
          ${campoFecha({ nombre: 'fechaInicio', etiqueta: 'Fecha en que la recibiste', valor: x?.fechaInicio || h, requerido: true })}
          ${campoFecha({ nombre: 'fechaPrimeraCuota', etiqueta: 'Primera cuota', valor: v0?.fechaPrimeraCuota || '' })}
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
    const unica = () => f('frecuencia').value === 'unica';
    const soloIntereses = () => !unica() && form.elements.soloIntereses.checked;
    const cuantasCuotas = () => (unica() ? 1 : num('numCuotas'));
    const modoActual = () => (existia() || (soloIntereses() && form.elements.modo.value === 'total') ? 'cuota' : form.elements.modo.value);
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
      const una = unica(), solo = soloIntereses();
      for (const n of ['recibido', 'cuentaId', 'modo', 'fechaInicio']) ocultar(n, ex);
      ocultar('saldoCapital', !ex);
      ocultar('numCuotas', una);
      ocultar('valorCuota', una && modoActual() === 'total');
      ocultar('totalPagar', ex || (una && modoActual() !== 'total'));
      $('[data-solo-intereses]', form).hidden = una;
      etiquetar('saldoCapital', solo || v0?.saldoCapital > 0 ? '¿Cuánto debes hoy? *' : '¿Cuánto debes hoy? (opcional)');
      etiquetar('recibido', solo ? 'Plata que te prestaron *' : 'Plata que recibiste (opcional)');
      etiquetar('valorCuota', una ? '¿Cuánto vas a pagar ese día?' : solo ? 'Intereses que pagas en cada cuota' : 'Valor de la cuota');
      $('[data-info-existia]', form).hidden = !ex;
      etiquetar('numCuotas', ex ? '¿Cuántas cuotas te faltan? *' : 'Número de cuotas *');
      etiquetar('fechaPrimeraCuota', una ? '¿Qué día la pagas?' : ex ? 'Fecha de la próxima cuota' : 'Primera cuota');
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
      const n = cuantasCuotas();
      const capital = soloIntereses() ? dinero('recibido') : 0; // va completo en la última cuota
      fijarLectura();
      if (!(n >= 1)) { pintarVista(); return; }
      if (modo === 'cuota') {
        const c = dinero('valorCuota');
        poner('totalPagar', c > 0 ? c * n + capital : null);
      } else if (modo === 'total') {
        const t = dinero('totalPagar');
        poner('valorCuota', t > 0 ? Math.round(t / n) : null);
      } else {
        const monto = dinero('recibido'), tasa = tasaEscrita();
        const desde = f('fechaInicio').value, hasta = f('fechaPrimeraCuota').value;
        if (monto > 0 && tasa !== null && tasa >= 0 && !(unica() && !(desde && hasta))) {
          const r = cuotaPorTasa({ monto, tasaMensual: tasa, numCuotas: n, frecuencia: f('frecuencia').value, soloIntereses: soloIntereses(), dias: unica() ? Math.max(0, diasEntre(desde, hasta)) : null });
          poner('valorCuota', r.valorCuota); poner('totalPagar', r.totalPagar);
        }
      }
      pintarVista();
    };
    // Deuda que ya se venía pagando: empieza a contar hoy, o en la próxima cuota si esa ya pasó.
    const inicioExistia = (prox) => [x?.fechaInicio || h, prox || h].sort()[0];
    const armar = (paraGuardar = false) => {
      const v = new FormData(form);
      const ex = existia();
      const recibido = ex ? 0 : dinero('recibido');
      const cuentaId = recibido > 0 ? (String(v.get('cuentaId') || '') || null) : null;
      const cuota = dinero('valorCuota'), faltan = cuantasCuotas(), solo = soloIntereses();
      const prox = String(v.get('fechaPrimeraCuota') || '');
      const saldoCapital = dinero('saldoCapital') || null, ahora = new Date().toISOString();
      const extra = ex ? {
        yaExistia: true, saldoCapital, saldoFecha: saldoCapital ? h : null, saldoEn: saldoCapital ? ahora : null,
        totalPagar: cuota > 0 ? cuota * (faltan || 0) + (solo ? saldoCapital || 0 : 0) : 0, fechaInicio: inicioExistia(prox),
      } : x?.yaExistia ? { yaExistia: false, saldoCapital: null } : {};
      const campos = normalizarDeuda({
        id: x?.id || 'previa',
        acreedor: String(v.get('acreedor') || '').trim(), tipoAcreedor: String(v.get('tipoAcreedor') || 'otro'),
        recibido, cuentaId, totalPagar: dinero('totalPagar'), tasaMensual: tasaEscrita(),
        soloIntereses: solo,
        numCuotas: faltan, valorCuota: dinero('valorCuota') || undefined, frecuencia: String(v.get('frecuencia')),
        fechaInicio: String(v.get('fechaInicio') || h), fechaPrimeraCuota: String(v.get('fechaPrimeraCuota') || '') || undefined,
        categoriaId: String(v.get('categoriaId') || 'cat-otros-gasto'), negocioId: negocioAlGuardar(v.get('negocioId'), x?.negocioId),
        notas: String(v.get('notas') || '').trim(),
        estado: x?.estado || 'activa', fechaEstado: x?.fechaEstado || null,
        ...extra,
      });
      // Se compara con lo que mostró el formulario al abrirse: si otro aparato anota un pago mientras tanto, no cuenta como cifra cambiada.
      if (!x || !(ex || modoActual() === 'cuota')) return campos;
      return { ...guardarDesdeHoy(x, campos, pagosX, h, ahora), ...(paraGuardar ? { edicion: edicionDeuda(x, campos, pagosX, h) } : {}) };
    };
    function pintarVista() {
      let texto = '', nota = null;
      try {
        const campos = armar();
        if (validarDeuda({ ...campos, acreedor: campos.acreedor || 'x' }).ok) {
          const it = infoTasa(campos, pagosX);
          const t = it.t;
          const e = estadoDeuda(campos, pagosX, h), ultima = e.cuotas[e.cuotas.length - 1];
          const cuotas = `${e.cuotasPendientes} cuota${e.cuotasPendientes === 1 ? '' : 's'}`;
          texto = !e.saldo ? 'Ya está pagada' : t.fuente === 'sin-interes' ? `Pagarás ${formatoPesos(e.saldo)} en ${cuotas}, sin interés`
            : t.mensual != null ? (it.corto ? it.textoCorto : `Te cuesta ${formatoPorcentaje(t.mensual, 2)} al mes`)
            : `Pagarás ${formatoPesos(e.saldo)} en ${cuotas}`;
          if (campos.soloIntereses && e.saldo) texto = `Pagas ${formatoPesos(campos.valorCuota)} en cada cuota y ${formatoPesos(ultima.faltante)} en la última. ${texto}`;
          nota = [it.equivale, it.cara ? 'Es muy cara' : '', t.nota].filter(Boolean).join('. ');
        }
      } catch { texto = ''; }
      vista.textContent = texto;
      if (nota) { const p = document.createElement('div'); p.className = 'texto-2 dt-pequeno'; p.textContent = nota; vista.append(p); }
    }
    const CLAVES = ['numCuotas', 'valorCuota', 'totalPagar', 'tasaMensual', 'sinInteres', 'recibido', 'frecuencia', 'modo', 'origen', 'soloIntereses'];
    const alCambiar = (ev) => {
      const n = ev.target?.name;
      if (n === 'fechaInicio') llenarProxima();
      // En un solo pago con tasa, el valor depende de las fechas.
      return CLAVES.includes(n) || (unica() && /^fecha/.test(n || '')) ? recalcular() : pintarVista();
    };
    form.addEventListener('input', alCambiar);
    form.addEventListener('change', alCambiar);
    // Al editar no se recalcula nada hasta que la persona cambie algo (así no se altera el total guardado).
    if (x) {
      aplicarOrigen(); fijarLectura();
      pintarVista();
    } else recalcular();

    alEnviar(form, async () => {
      const campos = armar(true);
      delete campos.id;
      const r = validarDeuda(campos);
      mostrarErrores(form, {});
      const errores = { ...r.errores };
      for (const n of ['valorCuota', 'recibido', 'saldoCapital', 'totalPagar']) {
        const c = f(n), q = c && !nodo(n)?.closest('.campo')?.hidden ? revisarPesos(c.value) : null;
        if (q && q.valor === null && q.aviso) errores[n] = q.aviso; // no se guarda un valor mal leído
      }
      // X39: el total no se escribe en estos modos; su error va en el valor de la cuota, que sí se ve.
      if (errores.totalPagar && nodo('totalPagar').closest('.campo').hidden) {
        if (!errores.valorCuota && dinero('valorCuota') > 0) errores.valorCuota = errores.totalPagar;
        delete errores.totalPagar;
      }
      if (campos.soloIntereses && !(dinero('valorCuota') > 0)) errores.valorCuota = 'Escribe cuánto pagas de intereses en cada cuota';
      if (campos.soloIntereses && !(capitalDeuda(campos) > 0)) errores[campos.yaExistia ? 'saldoCapital' : 'recibido'] = 'Escribe cuánto debes: es el capital que pagas al final';
      if (campos.yaExistia && v0?.saldoCapital > 0 && !(dinero('saldoCapital') > 0)) errores.saldoCapital ??= 'Escribe cuánto debes hoy. Si ya la pagaste toda, anota el pago en la deuda';
      const faltaEnCuotas = campos.yaExistia && r.ok ? estadoDeuda({ ...campos, id: x?.id }, pagosX, h).saldo : 0; // ya sin lo abonado a esas cuotas
      if (faltaEnCuotas > 0 && dinero('saldoCapital') > faltaEnCuotas) errores.saldoCapital = `Lo que debes hoy no puede ser mayor que las cuotas que faltan (${formatoPesos(faltaEnCuotas)})`;
      if (campos.frecuencia === 'unica' && errores.fechaPrimeraCuota && !f('fechaPrimeraCuota').value) errores.fechaPrimeraCuota = 'Escribe qué día la pagas';
      if (!campos.yaExistia && form.elements.modo.value === 'tasa' && campos.tasaMensual == null) errores.tasaMensual = 'Escribe la tasa o marca «Sin interés»';
      if (campos.yaExistia && campos.frecuencia !== 'unica' && !String(f('fechaPrimeraCuota').value || '')) errores.fechaPrimeraCuota = 'Escribe la fecha de la próxima cuota';
      // Editar no es pagar: quitar cuotas no puede dejar en $0 algo que todavía se debe.
      if (x && r.ok && estadoDeuda(x, pagosX, h).saldo > 0 && !estadoDeuda({ ...x, ...campos }, pagosX, h).saldo) errores.numCuotas ??= 'Con esas cuotas la deuda quedaría pagada. Si ya la pagaste toda, anota el pago; si te la perdonaron, ciérrala';
      if (Object.keys(errores).length) { mostrarErroresSeguro(form, errores); return; }
      const interes = interesSinCubrir(campos);
      // Al editar otra cosa (el nombre, una nota) no se vuelve a preguntar.
      if (interes && !(x && interesSinCubrir(v0) === interes) && !(await confirmar({ titulo: 'Revisa la cuota', mensaje: `Con esa cuota la deuda crece: solo de intereses son ${formatoPesos(interes)} al mes.`, aceptar: 'Guardar así', cancelar: 'Corregir' }))) return;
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
            if (campos.yaExistia) campos.fechaInicio = inicioExistia(f.fechaFijo);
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
export async function abrirPagarDeuda(deudaId = null, { pagoId = null, tipo = 'pago', vacio = false } = {}) {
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
        ${campoDinero({ nombre: 'valor', etiqueta: 'Valor pagado', valor: editado ? editado.valor : vacio ? null : sugerir(inicial, tipoIni), requerido: true })}
        <div class="p-vista-previa" data-vista aria-live="polite"></div>
        <div data-aviso-atraso role="status"></div>
        ${campoFecha({ nombre: 'fecha', etiqueta: 'Fecha', valor: editado?.fecha || h, requerido: true, max: h })}
        ${selector({ nombre: 'cuentaId', etiqueta: 'Sale de la cuenta', opciones: opcionesCuentas(d0, { incluir: editado?.cuentaId }), valor: editado?.cuentaId || cuentaPorDefecto(d0, sugerir(inicial, tipoIni)), requerido: true })}
        ${campoArea({ nombre: 'nota', etiqueta: 'Nota (opcional)', valor: editado?.nota || '', filas: 2 })}
        <p class="texto-2 dt-pequeno">Un abono extra quita las últimas cuotas con sus intereses: terminas antes y las de ahora no cambian.</p>
        ${boton(editado ? 'Guardar cambios' : 'Registrar pago', { tipo: 'submit', bloque: true })}
        ${editado ? html`<div class="dt-borrar">${boton('Borrar', { variante: 'texto', bloque: true, attrs: { 'data-eliminar': '1' } })}</div>` : ''}
      </form>`,
  }, (el, cerrar) => {
    const form = $('form', el);
    const vista = $('[data-vista]', form);
    const deudaActual = () => store.obtener('deudas', form.elements.deudaId.value);
    const valorActual = () => revisarPesos(form.elements.valor.value).valor || 0;
    const cajaAtraso = $('[data-aviso-atraso]', form);
    // Solo se repinta si cambia: al tocar el botón el campo pierde el foco y repintar se comería el toque.
    const avisarAtraso = (n) => {
      if (cajaAtraso.dataset.n === String(n)) return;
      cajaAtraso.dataset.n = n;
      montar(cajaAtraso, n > 0 ? html`<div class="banner banner--alerta pila pila--chica"><span class="banner__texto">Ojo: con este abono sigues atrasado en ${formatoPesos(n)}.</span>${boton(`Pagar lo atrasado (${formatoPesos(n)})`, { variante: 'secundario', bloque: true, attrs: { 'data-atrasado': n } })}</div>` : '');
    };
    const pintarVista = () => {
      const y = deudaActual(); if (!y) { vista.textContent = ''; return; }
      const otros = sinPago().filter((p) => p.deudaId === y.id);
      const { saldo: antes, capital: antesHoy } = estadoDeuda(y, otros, h);
      const esAbono = form.elements.tipo.value === 'abono';
      const v = valorActual();
      if (v > (esAbono ? antesHoy : antes)) { vista.textContent = ''; avisarAtraso(0); errorCampo(form.elements.valor, esAbono ? `El abono supera lo que debes hoy (${formatoPesos(antesHoy)})` : `El pago supera lo que falta por pagar en cuotas (${formatoPesos(antes)})`); return; }
      if (revisarPesos(form.elements.valor.value).valor !== null) errorCampo(form.elements.valor, null);
      const conPago = v > 0 ? [...otros, { id: 'previa', deudaId: y.id, tipo: form.elements.tipo.value, valor: v, fecha: form.elements.fecha.value || h, createdAt: '9999', deleted: false }] : otros;
      const despues = estadoDeuda(y, conPago, h);
      const debeHoy = capitalPendienteDeuda(y, conPago, h, despues);
      const faltan = `Te faltan ${formatoPesos(despues.saldo)} en cuotas${tasaDeuda(y).fuente === 'sin-interes' ? '' : ' (con intereses)'}`;
      // Lo que debes hoy antes de este pago, y cuánto de eso son intereses de los días corridos.
      const di = interesesDeLosDias(y, otros, h);
      const explica = di.valor > 0 ? ` (incluye ${formatoPesos(di.valor)} de intereses de ${di.dias} día${di.dias === 1 ? '' : 's'} desde el ${formatoCorto(di.desde)})` : '';
      const ay = di.valor > 0 ? ayuda('intereses-dias') : '';
      const linea = v > 0 && despues.saldo === 0 ? `Con esto la deuda queda pagada${v > antesHoy ? `. Hoy debes ${formatoPesos(antesHoy)}: con eso basta` : ''}`
        : `Hoy debes ${formatoPesos(antesHoy)}${explica}${v > 0 ? ` · Después de este pago: ${formatoPesos(debeHoy)}` : ''} · ${faltan}`;
      // Un abono quita las últimas cuotas: lo atrasado sigue ahí. Se avisa antes de guardar.
      const atraso = esAbono && !editado && v > 0 ? despues.vencido : 0;
      montar(vista, html`${linea} ${ay}`);
      avisarAtraso(atraso);
    };
    const alCambiarDeudaOTipo = () => {
      if (editado) { pintarVista(); return; }
      const y = deudaActual();
      if (y) { const s = sugerir(y, form.elements.tipo.value); form.elements.valor.value = s ? formatoMiles(s) : ''; }
      pintarVista();
    };
    form.elements.deudaId.addEventListener?.('change', alCambiarDeudaOTipo);
    el.addEventListener('change', (ev) => { if (ev.target?.name === 'tipo') alCambiarDeudaOTipo(); });
    cajaAtraso.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-atrasado]');
      if (!b) return;
      form.querySelector('input[name="tipo"][value="pago"]').checked = true;
      form.elements.valor.value = formatoMiles(Number(b.dataset.atrasado));
      pintarVista();
    });
    form.addEventListener('input', pintarVista);
    form.addEventListener('change', pintarVista);
    pintarVista();
    const otroValor = () => { form.elements.valor.value = ''; pintarVista(); form.elements.valor.focus(); };
    if (vacio) setTimeout(otroValor, 50);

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
      const cuentaElegida = await elegirCuenta({ cuentaId: v.cuentaId, valor: v.valor, anterior, otroValor });
      if (!cuentaElegida) return;
      const selCuenta = form.querySelector('[name="cuentaId"]');
      if (selCuenta) selCuenta.value = cuentaElegida;
      const campos = { deudaId: y.id, tipo: pago.tipo, valor: v.valor, fecha: v.fecha, cuentaId: cuentaElegida, nota: String(v.nota || '').trim() };
      if (editado) { await store.actualizar('pagosDeuda', editado.id, campos); toast('Pago actualizado', { tipo: 'ok' }); cerrar(editado.id); return; }
      const comoVa = () => estadoDeuda(y, store.datos().pagosDeuda.filter((p) => p.deudaId === y.id), h);
      const antes = comoVa();
      const c = await store.crear('pagosDeuda', campos);
      const quedo = comoVa();
      if (y.saldoCapital > 0 && quedo.capital === antes.capital) toast(`Pago guardado. Lo que debes no baja: ese pago es de antes de los ${formatoPesos(y.saldoCapital)} que anotaste, así que ya venía restado.`, { tipo: 'info', duracion: 9000 });
      else celebrar(quedo.saldo === 0 ? '¡Deuda saldada! 🕊️' : '¡Pago registrado!');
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
  const pagos = (d.pagosDeuda || []).filter((p) => p.deudaId === y.id);
  const monto = Math.min(valor, estadoDeuda(y, pagos, h).saldo);
  const cuentaId = cuentaPorDefecto(d, monto);
  if (!cuentaId || monto < 1) return abrirPagarDeuda(deudaId);
  const v = validarPagoDeuda({ deuda: y, pagos, pago: { valor: monto, fecha: h, cuentaId }, hoy: h });
  if (!v.ok) return abrirPagarDeuda(deudaId);
  const cuentaElegida = await elegirCuenta({ cuentaId, valor: monto, otroValor: () => abrirPagarDeuda(deudaId, { vacio: true }) });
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

// ---------- Bloque «Tus deudas» de Inicio (lo comparten los módulos Deudas y Tarjetas) ----------
// Los pagos con fecha ya salen en Hoy o en Esta semana, con su botón: aquí no se repiten.
export function pintarBloqueDeudas(ctx) {
  const h = ctx?.hoy || hoy();
  const pres = ctx?.ajustes?.presupuestoDeudas;
  const r = resumenDeudasInicio(ctx.datos, h, { presupuesto: Number.isInteger(pres) && pres > 0 ? pres : undefined });
  if (!r.hay) return '';
  const sg = r.siguiente;
  const barra = `Has bajado ${formatoPesos(r.bajado)} · te faltan ${formatoPesos(r.debes)}`;
  return html`<section class="tarjeta dt-inicio" aria-label="Tus deudas">
    <h2 class="seccion-titulo">Tus deudas</h2>
    ${r.mesLibre
      ? html`<div class="dt-inicio__plan">Tu plan: libre en ${mesLargo(r.mesLibre)}</div>`
      : html`<a class="dt-inicio__plan dt-inicio__enlace" href="#/deudas">${r.faltan > 0 ? `Tu plan: te faltan ${formatoPesos(r.faltan)} al mes para los mínimos` : 'Tu plan: dinos cuánto puedes pagar al mes'} ›</a>`}
    ${barraAvance(r.pct, barra)}
    ${r.bajasteMes > 0 ? html`<div class="dt-inicio__bien">Este mes bajaste ${formatoPesos(r.bajasteMes)}</div>` : ''}
    ${sg?.extra ? html`<div class="dt-inicio__paso">Tu siguiente paso: abona extra a ${sg.nombre} (la primera de tu plan)</div>` : ''}
    ${r.totalMes > 0 ? html`<div class="texto-2">Este mes pagas ${formatoPesos(r.totalMes)} en cuotas y mínimos${r.tarjetasMes > 0 ? ` (tarjetas ${formatoPesos(r.tarjetasMes)})` : ''}</div>` : ''}
    ${r.atrasado > 0 ? html`<div class="texto-2">Para ponerte al día: ${formatoPesos(r.atrasado)} atrasados, ya sumados arriba</div>` : ''}
    <a class="dt-inicio__enlace" href="#/deudas">Ver mi plan ›</a>
  </section>`;
}
