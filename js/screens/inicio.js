// Luka$ — Inicio limpio por oficio: máximo dos cifras, Hoy (vencidos primero), Esta semana, meta, Hecho hoy y racha opcional.
import { registrarPantalla, ir, repintar, alCambiarRuta } from '../ui/router.js';
import { html, montar, delegar, boton, cifra, etiqueta, abrirHoja, toast } from '../ui/ui.js';
import * as store from '../data/store.js';
import * as sync from '../data/sync.js';
import { estadoGuia, MODULOS_ACTIVABLES, modulosEfectivos } from '../data/esquema.js';
import { hoy, horaBogota, formatoRelativo, formatoCorto, sumarDias, diasEntre } from '../core/fechas.js';
import { formatoPesos } from '../core/dinero.js';
import { patrimonioNeto, saldosCuentas } from '../core/capital.js';
import { quienMeDebe } from '../core/clientes.js';
import { perfilInicio, resumenCobros, libreSemana, limpioHoy, cuotaCarro, cuentasNegativas, ordenarHoy, ventasDeHoy, porAcabarse, textoVencido, resumenHecho, mostrarRacha, partesCapital } from '../core/inicio.js';
import { apartadoMetas } from '../core/metas.js';
import { calcularRacha } from '../core/racha.js';
import { activos as modulosActivos, bloquesInicio, itemsFecha, aportesPatrimonio, ejecutar } from '../modulos/registro.js';

// El botón «?» es de otra pieza: si no está, el inicio funciona igual.
const { ayuda } = await import('../ui/ayuda.js').catch(() => ({ ayuda: () => '' }));

// Pieza de tarjetas: si no está, Inicio funciona sin sus líneas.
const tarjetasMod = await import('../core/tarjetas.js').catch(() => ({}));
const dias = (n) => `${n} ${n === 1 ? 'día' : 'días'}`;
let escribiendoHistorial = false;
let desgloseLibre = null; // detalle de «Puedes gastar» que se abre en una hoja

// Las pantallas se cargan al usarlas: si falta una, la app avisa y sigue.
async function de(archivo) {
  try { return await import(`./${archivo}.js`); } catch (e) {
    console.error('No se pudo cargar', archivo, e?.message);
    toast('Esta función aún no está disponible', { tipo: 'error' });
    return null;
  }
}

// La guía de un aparato nuevo en modo Google espera a que termine la primera sincronización (si no, se vería vacía por error).
const puedeMostrarGuia = () => localStorage.getItem('luka.modo') === 'local' || ['sincronizado', 'pendiente'].includes(sync.estado().tipo);

const todosLosModulos = (d) => { const e = modulosEfectivos(d.ajustes, d); return Object.fromEntries(MODULOS_ACTIVABLES.map((k) => [k, e.has(k)])); };


// Estado de la visita: las filas no se reordenan al marcar (T18) y se borra al salir de Inicio.
let ordenVisita = null, pendientesVisita = new Set(), diaVisita = '';
let modoVarios = false; const seleccion = new Set();
const limpiarVisita = () => { ordenVisita = null; pendientesVisita = new Set(); modoVarios = false; seleccion.clear(); };
alCambiarRuta(({ nombre }) => { if (nombre !== 'inicio') limpiarVisita(); });

const seguro = (nombre, fn) => { try { return fn() || ''; } catch (e) { console.error(`Inicio «${nombre}»:`, e?.message); return ''; } };

const POR_COBRAR = ['prestamos', 'ventas-credito', 'servicios', 'comisiones'];
const datoCuerpo = (rotulo, valor, sub, rojo, barra) => html`<div class="in-dato__rotulo">${rotulo}</div>${valor === null ? '' : rojo && valor < 0 ? html`<span class="negativo">${cifra(valor, { tam: 'l' })}</span>` : cifra(valor, { tam: 'l' })}${sub ? html`<div class="in-dato__sub">${sub}</div>` : ''}${barra === undefined ? '' : html`<div class="in-barra" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${barra}"><span style="width:${barra}%"></span></div>`}`;
const dato = (rotulo, valor, sub, enlace = '', { rojo = true, barra } = {}) => enlace
  ? html`<a class="in-dato in-dato--enlace" href="${enlace}">${datoCuerpo(rotulo, valor, sub, rojo, barra)}</a>`
  : html`<div class="in-dato">${datoCuerpo(rotulo, valor, sub, rojo, barra)}</div>`;

function barraCuota(c, h) {
  const aparta = c.apartaDia || 0;
  const pct = Math.round(100 * c.llevas / c.cuota);
  const del = !c.fecha ? '' : c.fecha.slice(0, 7) === h.slice(0, 7) ? ` del ${Number(c.fecha.slice(8))}` : ` del ${formatoCorto(c.fecha)}`;
  const resto = aparta > 0 ? `hoy aparta ${formatoPesos(aparta)} para la cuota` : '¡ya la tienes!';
  return html`<div class="in-dato"><div class="in-dato__rotulo">Cuota${del}: llevas ${formatoPesos(c.llevas)} de ${formatoPesos(c.cuota)} · ${resto}</div>
    <div class="in-barra" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span style="width:${pct}%"></span></div></div>`;
}

// Pagos de tarjeta que aún no aparecen como fila de Hoy / Esta semana (C6).
function tarjetasAparte(d, h, items) {
  const ya = new Set(items.map((it) => it.extra?.tarjetaId).filter(Boolean));
  return (tarjetasMod.proximoPagoTarjetas?.(d, h) || []).filter((t) => !ya.has(t.tarjetaId));
}

// «Te deben» y cuántos vencidos: con quienMeDebe (incluye cobros fijos vencidos); si falla, la suma de las líneas del patrimonio.
function teDeben(d, h, p, hoyItems) {
  try {
    const q = quienMeDebe(d, h);
    const n = Number.isFinite(q.nVencidos) ? q.nVencidos : q.personas.reduce((s, x) => s + x.items.filter((i) => i.vencido > 0).length, 0);
    return { total: q.total, n };
  } catch (e) {
    console.error('Te deben:', e?.message);
    return { total: p.tienes.lineas.filter((l) => POR_COBRAR.includes(l.id)).reduce((s, l) => s + (l.valor || 0), 0), n: hoyItems.filter((it) => it.tipo === 'cobro' && it.vencido && !it.marca).length };
  }
}

function botonesConductor() {
  return html`<div class="in-botones-rapidos">
      ${boton('+ Carrera', { bloque: true, attrs: { 'data-accion': 'rapido', 'data-tipo': 'ingreso', 'data-cat': 'cat-carreras' } })}
      ${boton('+ Gasolina', { variante: 'secundario', bloque: true, attrs: { 'data-accion': 'rapido', 'data-tipo': 'gasto', 'data-cat': 'cat-gasolina' } })}
    </div>`;
}

function franja(perfil, { d, h, p, hoyItems, proximos, tarjetas, estado }) {
  const enCuentas = p.tienes.lineas.find((l) => l.id === 'cuentas')?.valor || 0;
  const cuentas = dato('En cuentas', enCuentas);
  let a, b, extra = '', linea = '';
  if (perfil === 'prestamista') {
    const r = resumenCobros(hoyItems);
    const cap = partesCapital(d, h);
    const pct = r.total > 0 ? Math.min(100, Math.round(100 * r.llevas / r.total)) : undefined;
    a = dato('Hoy cobras', r.total, `Llevas ${formatoPesos(r.llevas)} · faltan ${formatoPesos(Math.max(0, r.total - r.llevas))}`, '', { barra: pct });
    b = dato(html`Capital total ${ayuda('capital-total')}`, cap.total, `En cuentas ${formatoPesos(cap.enCuentas)} · En la calle ${formatoPesos(cap.enLaCalle)}${cap.interesesPorCobrar > 0 ? ` (de eso, ${formatoPesos(cap.interesesPorCobrar)} son intereses que aún no cobras)` : ''}`);
    if (d.ajustes?.perfil === 'conductor') { // el conductor que también presta conserva su barra de la cuota
      const c = seguro('cuota', () => cuotaCarro(d, h));
      if (c) extra = barraCuota(c, h);
      linea = botonesConductor();
    }
  } else if (perfil === 'negocio' || perfil === 'tienda') {
    const t = teDeben(d, h, p, hoyItems);
    if (perfil === 'tienda') {
      const v = seguro('vendido', () => ventasDeHoy(d, h)) || { vendido: 0, ganancia: 0 };
      const merc = p.tienes.lineas.find((l) => l.id === 'inventario')?.valor || 0;
      a = dato('Vendí hoy', v.vendido, `Gané ${formatoPesos(v.ganancia)}`);
      b = dato(html`Me deben ${ayuda('te-deben')}`, t.total, t.n ? `${t.n} ${t.n === 1 ? 'vencido' : 'vencidos'} ▸` : '', '#/quien-debe');
      linea = html`<div class="in-dato__sub in-linea">En cuentas ${formatoPesos(enCuentas)} · Mercancía ${formatoPesos(merc)}</div>`;
      const poco = seguro('acabando', () => porAcabarse(d)) || [];
      if (poco.length) extra = html`<a class="in-acabando" href="#/inventario">Se está acabando: ${poco.length} ${poco.length === 1 ? 'producto' : 'productos'} ▸</a>`;
    } else {
      a = dato(html`Te deben ${ayuda('te-deben')}`, t.total, t.n ? `${t.n} ${t.n === 1 ? 'vencido' : 'vencidos'} ▸` : '', '#/quien-debe');
      b = cuentas;
    }
  } else if (perfil === 'conductor') {
    const c = seguro('cuota', () => cuotaCarro(d, h)) || null;
    const l = limpioHoy(d.movimientos, h);
    const rot = html`Hoy me queda limpio ${ayuda('limpio-hoy')}`;
    const sub = `Entró ${formatoPesos(l.entro)} · gastos ${formatoPesos(l.salio)}`;
    if (!l.entro && !l.salio) a = html`<div class="in-dato"><div class="in-dato__rotulo">${rot}</div><div class="in-vacio">Aún no anotas nada hoy</div></div>`;
    else if (l.limpio < 0) a = html`<div class="in-dato"><div class="in-dato__rotulo">${rot}</div><div class="in-dato__aviso">Hoy gastaste ${formatoPesos(-l.limpio)} más de lo que entró</div><div class="in-dato__sub">${sub}</div></div>`;
    else a = dato(rot, l.limpio, sub);
    b = cuentas;
    linea = botonesConductor();
    if (c) extra = barraCuota(c, h); // a lo ancho: en media columna el texto y la barra quedaban apretados
  } else {
    const ap = seguro('apartado', () => apartadoMetas(d.metas, d.aportesMeta)) || { total: 0, lista: [] };
    const { libre, restados } = libreSemana(enCuentas, [...hoyItems, ...proximos], ap.total);
    const sem = tarjetas.filter((t) => t.fecha <= sumarDias(h, 7));
    const libreFinal = libre - sem.reduce((s, t) => s + t.minimo, 0);
    const fila = (txt, val) => html`<div class="desglose"><span>${txt}</span><span>${formatoPesos(val)}</span></div>`;
    estado.desglose = html`
      ${fila('Plata en tus cuentas', enCuentas)}
      ${restados.map((r) => fila(`− ${r.titulo} · ${formatoCorto(r.fecha)}`, r.monto))}
      ${sem.map((t) => fila(`− Tarjeta ${t.nombre} · ${formatoCorto(t.fecha)}`, t.minimo))}
      ${ap.lista.map((m) => fila((d.metas || []).find((x) => x.id === m.id)?.estado === 'cumplida' ? `− Apartado en la meta cumplida ${m.nombre} (si ya lo usaste, ve a Metas y toca «Ya usé esta plata»)` : `− Apartado para ${m.nombre}`, m.valor))}
      <div class="desglose desglose--total"><strong>Puedes gastar</strong><strong>${formatoPesos(libreFinal)}</strong></div>
      ${restados.length || sem.length || ap.lista.length ? '' : html`<p class="texto-2">No tienes pagos esta semana.</p>`}`;
    a = dato(html`Puedes gastar <button type="button" class="in-pregunta" data-accion="desglose-libre" aria-label="¿Cómo se calcula?">?</button>`, libreFinal);
    b = cuentas;
  }
  return html`<section class="tarjeta in-franja" aria-label="Resumen"><div class="in-franja__dos">${a}${b}</div>${linea}${extra}</section>`;
}

function lineasRojas(d) {
  const neg = cuentasNegativas(saldosCuentas(d));
  return neg.length ? html`<div class="pila pila--chica">${neg.map((c) => html`<div class="in-roja"><span>⚠️ ${c.nombre} quedó en ${formatoPesos(c.saldo)}</span><a href="#/cuenta?id=${encodeURIComponent(c.id)}">Corregir ▸</a></div>`)}</div>` : '';
}

const telLimpio = (t) => String(t || '').replace(/[^\d+]/g, '');
function itemHoy(it, h, { varios = false } = {}) {
  const cobro = it.tipo === 'cobro';
  const dd = it.vencido ? Math.max(1, it.diasAtraso || diasEntre(it.fecha, h)) : 0;
  const rotulo = it.vencido ? (textoVencido(it.fecha, h) || `Vencido hace ${dias(dd)}`) : '';
  const etiq = it.vencido
    ? etiqueta(`${rotulo}${it.recargo ? ` · recargo ${formatoPesos(it.recargo)}` : ''}`, 'peligro')
    : etiqueta('Hoy', 'luka');
  // La etiqueta roja ya dice los días y el recargo: no se repiten en el detalle.
  const detalle = it.vencido && !it.marca ? String(it.detalle || '').replace(/ · \d+ días?( · recargo .*)?$/, '') : it.detalle;
  const base = detalle || (it.marca ? '' : cobro ? 'Te lo deben' : 'Lo debes pagar');
  // La cuenta va junto al detalle: suelta bajo los botones quedaba huérfana en el celular.
  const sub = [base, !it.marca && it.cuentaTexto].filter(Boolean).join(' · ');
  // La etiqueta va bajo el título: a la derecha apretaba el nombre y se partía en dos líneas.
  const cabeza = html`
    <span class="n-item__emoji" aria-hidden="true">${cobro ? '💰' : '💸'}</span>
    <div class="fila__cuerpo">
      <div class="fila__titulo in-completo">${it.titulo}</div>
      ${sub ? html`<div class="fila__sub">${sub}</div>` : ''}
      ${it.marca && !it.vencido ? '' : html`<div class="in-etiq">${etiq}</div>`}
    </div>
    <div class="fila__der">${cifra(it.monto, { tam: 's' })}</div>`;
  const tel = telLimpio(it.extra?.tel);
  const contacto = !it.marca && (tel || it.extra?.wa) ? html`
    ${tel ? html`<a class="in-icono" href="tel:${tel}" aria-label="Llamar a ${it.titulo}">📞</a>` : ''}
    ${it.extra?.wa ? html`<a class="in-icono" href="${it.extra.wa}" target="_blank" rel="noopener" aria-label="WhatsApp a ${it.titulo}">💬</a>` : ''}` : '';
  let pie = '';
  if (it.marca) {
    pie = html`
      <div class="cobro__marca ${it.marca.tono === 'ok' ? 'cobro__marca--pago' : 'cobro__marca--nopago'}">
        <span>${it.marca.texto}</span>
        ${boton('Deshacer', { variante: 'texto', chico: true, attrs: { 'data-accion': 'hoy', 'data-item': it.clave, 'data-hoy': it.marca.deshacer } })}
        ${it.marca.editar ? boton('Editar', { variante: 'texto', chico: true, attrs: { 'data-accion': 'hoy', 'data-item': it.clave, 'data-hoy': it.marca.editar } }) : ''}
      </div>`;
  } else if (it.acciones?.length || contacto) {
    const largo = it.acciones?.some((a) => a.clave === 'otro');
    pie = html`<div class="cobro__acciones in-acciones">${(it.acciones || []).map((a) => boton(a.texto, {
      variante: a.variante || 'primario', icono: a.clave === 'hecho' || a.clave === 'pago' ? 'check' : undefined,
      attrs: { 'data-accion': 'hoy', 'data-item': it.clave, 'data-hoy': a.clave, ...(largo && a.clave === 'pago' ? { 'data-largo': '1' } : {}) },
    }))}${contacto}</div>`;
  }
  const sel = varios && !it.marca && it.acciones?.some((a) => a.clave === 'pago') && it.extra?.prestamoId;
  return html`
    <div class="cobro n-item ${it.vencido ? 'n-item--vencido in-item--vencido' : ''}">
      <div class="in-fila">
        ${sel ? html`<label class="in-casilla"><input type="checkbox" data-sel="${it.clave}" ${seleccion.has(it.clave) ? 'checked' : ''} aria-label="Seleccionar a ${it.titulo}"></label>` : ''}
        ${it.ruta ? html`<a class="cobro__cabeza" href="#/${it.ruta}">${cabeza}</a>` : html`<div class="cobro__cabeza">${cabeza}</div>`}
      </div>
      ${varios ? '' : pie}
    </div>`;
}

const sePuedePagar = (it) => it.modulo === 'prestamos' && it.extra?.prestamoId && !it.marca && it.acciones?.some((a) => a.clave === 'pago');

// Sigue en Hoy lo que no tiene marca; un cobro marcado pero aún atrasado (abonó y debe más) también sigue.
const sigueEnHoy = (it) => !it.marca || !!it.vencido;
let hechoAbierto = false;

function seccionHoy(hoyItems, h) {
  const r = ordenarHoy(hoyItems.filter(sigueEnHoy), ordenVisita);
  ordenVisita = r.orden;
  const lista = r.lista;
  const candidatos = lista.filter(sePuedePagar);
  const varios = modoVarios && candidatos.length >= 2;
  const suma = candidatos.filter((it) => seleccion.has(it.clave)).reduce((s, it) => s + (it.monto || 0), 0);
  return html`
    <section class="pila pila--chica n-hoy" aria-label="Hoy">
      <h2 class="seccion-titulo">Hoy</h2>
      ${candidatos.length >= 2 && !varios ? boton('Marcar varios', { variante: 'secundario', chico: true, attrs: { 'data-accion': 'varios-entrar' } }) : ''}
      ${lista.length
        ? html`<div class="tarjeta">${lista.map((it) => itemHoy(it, h, { varios }))}</div>`
        : html`<p class="in-nada">Nada pendiente hoy</p>`}
      ${varios ? html`<div class="in-varios" role="region" aria-label="Marcar varios">
        ${boton(`Pagó a los seleccionados (${[...seleccion].filter((k) => candidatos.some((x) => x.clave === k)).length}) · ${formatoPesos(suma)}`, { attrs: { 'data-accion': 'varios-pagar', id: 'in-varios-pagar' } })}
        ${boton('Cancelar', { variante: 'secundario', attrs: { 'data-accion': 'varios-cancelar' } })}
      </div>` : ''}
    </section>`;
}

function seccionHecho(hoyItems, h) {
  const hechos = hoyItems.filter((it) => !sigueEnHoy(it));
  const r = resumenHecho(hechos);
  if (!r.n) return '';
  return html`<details class="in-hecho" ${hechoAbierto ? 'open' : ''}><summary>Hecho hoy: ${r.n} · ${formatoPesos(r.total)} ▸</summary><div class="tarjeta">${hechos.map((it) => itemHoy(it, h))}</div></details>`;
}

function seccionSemana(items, h, todas) {
  const tarjetas = todas.filter((t) => t.fecha <= sumarDias(h, 7));
  const lejana = todas.find((t) => t.fecha > sumarDias(h, 7)); // la de más adelante no es «de esta semana»
  return html`
    <section class="pila pila--chica" aria-label="Esta semana">
      <h2 class="seccion-titulo">Esta semana</h2>
      ${items.length || tarjetas.length ? html`<div class="tarjeta">${items.map((it) => {
        const a = !it.marca && it.acciones?.[0];
        const cuerpo = html`
          <span class="n-item__emoji" aria-hidden="true">${it.tipo === 'cobro' ? '💰' : '💸'}</span>
          <div class="fila__cuerpo"><div class="fila__titulo in-completo">${it.titulo}</div>
            <div class="fila__sub">${[formatoRelativo(it.fecha, h), it.detalle].filter(Boolean).join(' · ')}</div></div>
          <div class="fila__der">${cifra(it.monto, { tam: 's' })}</div>`;
        return html`<div class="cobro n-item"><div class="in-fila">${it.ruta ? html`<a class="cobro__cabeza" href="#/${it.ruta}">${cuerpo}</a>` : html`<div class="cobro__cabeza">${cuerpo}</div>`}</div>
          ${a ? html`<div class="cobro__acciones in-acciones">${boton(a.texto, { variante: a.variante || 'secundario', attrs: { 'data-accion': 'hoy', 'data-item': it.clave, 'data-hoy': a.clave } })}</div>` : ''}
          ${a && it.cuentaTexto ? html`<small class="in-cuenta">${it.cuentaTexto}</small>` : ''}</div>`;
      })}${tarjetas.map((t) => html`
        <div class="cobro n-item"><div class="in-fila"><a class="cobro__cabeza" href="#/tarjeta?id=${encodeURIComponent(t.tarjetaId)}">
          <span class="n-item__emoji" aria-hidden="true">💳</span>
          <div class="fila__cuerpo"><div class="fila__titulo in-completo">${t.nombre} · paga antes del ${formatoCorto(t.fecha)} · mínimo ${formatoPesos(t.minimo)}${t.estimado ? ' (aprox.)' : ''}</div></div>
        </a></div></div>`)}</div>`
        : html`<div class="tarjeta"><p class="texto-2 centro">Nada vence en los próximos 7 días.</p></div>`}
      ${lejana ? html`<p class="texto-2">Próximo pago de tarjeta: ${lejana.nombre} · ${formatoCorto(lejana.fecha)} · mínimo ${formatoPesos(lejana.minimo)}</p>` : ''}
    </section>`;
}

function lineaRacha(d, h) {
  const racha = calcularRacha(d.actividad.map((a) => a.id), h);
  const fuego = racha.actual > 0 ? `${dias(racha.actual)} ${racha.actual === 1 ? 'seguido' : 'seguidos'} anotando` : 'Empieza tu racha hoy';
  return html`<a class="in-racha" href="#/logros">🔥 ${fuego} ▸</a>`;
}

function estadoVacio(prestamosActivo) {
  return html`
    <div class="pila pila--grande">
      <div class="vacia">
        <div class="vacia__emoji" aria-hidden="true">🌱</div>
        <div class="vacia__titulo">Empecemos por tus cuentas</div>
        <p class="vacia__texto">Crea tu primera cuenta (efectivo, Nequi, banco…) o haz la guía de inicio y Luka$ se adapta a lo que haces.</p>
        <div class="pila pila--chica" style="width:100%;max-width:320px">
          ${boton('Crear mi primera cuenta', { bloque: true, attrs: { 'data-accion': 'primera-cuenta' } })}
          ${boton('Hacer la guía', { variante: 'secundario', bloque: true, attrs: { 'data-accion': 'guia' } })}
          ${prestamosActivo ? boton('Pegar mi lista de préstamos', { variante: 'secundario', bloque: true, attrs: { 'data-accion': 'importar' } }) : ''}
        </div>
      </div>
    </div>`;
}

function guardarHistorial(d, h, p) {
  const mes = h.slice(0, 7);
  const previo = d.historial.find((x) => x.id === mes);
  // En modo Google, hasta que termine la sincronización los datos de este celular o computador pueden estar atrasados.
  if (!puedeMostrarGuia() || escribiendoHistorial || (previo && previo.fecha === h)) return;
  escribiendoHistorial = true;
  store.fijar('historial', mes, { patrimonio: p.neto, tienes: p.tienes.total, debes: p.debes.total, fecha: h })
    .catch((e) => console.error('Historial:', e?.message))
    .finally(() => { escribiendoHistorial = false; });
}

registrarPantalla('inicio', {
  titulo: 'Inicio',
  pestaña: 'inicio',
  vivo: true,
  render(cont) {
    const d = store.datos();
    const h = hoy();
    const aj = store.ajustes();
    const activos = modulosActivos(d);
    const racha = calcularRacha(d.actividad.map((a) => a.id), h);
    const sinCuentas = d.cuentas.filter((c) => !c.archivada).length === 0 && d.prestamos.length === 0;
    const guia = estadoGuia(aj, d);
    let quitarSync = null;
    const items = new Map();
    let ctx = { datos: d, hoy: h, ajustes: aj, activos };
    let bloques = [];
    if (diaVisita !== h) { limpiarVisita(); diaVisita = h; }

    if (sinCuentas) {
      if (guia === 'mostrar') {
        if (puedeMostrarGuia()) { ir('guia'); return undefined; }
        // Aparato nuevo en modo Google: se espera a que termine la primera sincronización antes de abrir la guía.
        quitarSync = sync.suscribir((est) => { if (['sincronizado', 'pendiente'].includes(est.tipo)) repintar(); });
      }
      montar(cont, estadoVacio(activos.has('prestamos')));
    } else {
      const patrimonio = patrimonioNeto(d, h, aportesPatrimonio(d, h));
      const hoyItems = itemsFecha(d, { desde: null, hasta: h, hoy: h });
      const proximos = itemsFecha(d, { desde: sumarDias(h, 1), hasta: sumarDias(h, 7), hoy: h });
      for (const it of [...hoyItems, ...proximos]) items.set(it.clave, it);
      for (const it of hoyItems) if (!it.marca) pendientesVisita.add(it.clave);
      const estado = {};
      let tarjetas = [];
      try { tarjetas = tarjetasAparte(d, h, [...hoyItems, ...proximos]); } catch (e) { console.error('Tarjetas:', e?.message); }
      const recordar = !!aj.horaRecordatorio && horaBogota() >= aj.horaRecordatorio && !racha.hoyRegistrado;
      bloques = bloquesInicio(d);
      const perfil = perfilInicio({ explicitos: modulosEfectivos(aj, d), ajustes: aj, negocios: d.negocios });
      const bloque = (id) => seguro(`bloque ${id}`, () => bloques.find((b) => b.id === id)?.pintar(ctx));

      montar(cont, html`
        <div class="pila pila--grande">
          ${guia === 'ofrecer' ? html`
            <div class="banner banner--info n-banner-guia" role="status">
              <span class="banner__texto"><strong>Novedad:</strong> Luka$ ahora sirve para cualquier negocio. Personalízala en 1 minuto.</span>
              <span class="hilera">${boton('Empezar', { chico: true, attrs: { 'data-accion': 'guia' } })}${boton('No, gracias', { variante: 'texto', chico: true, attrs: { 'data-accion': 'guia-no' } })}</span>
            </div>` : ''}
          ${recordar ? html`
            <div class="banner banner--info" role="status">
              <span class="banner__texto"><strong>¿Ya anotaste lo de hoy?</strong><br>Anota tus gastos y cobros de hoy.</span>
              ${boton('Anotar', { chico: true, attrs: { 'data-accion': 'registrar' } })}
            </div>` : ''}
          <div class="in-columnas">
            <div class="in-col pila pila--grande">
              ${seguro('franja', () => franja(perfil, { d, h, p: patrimonio, hoyItems, proximos, tarjetas, estado }))}
              ${seguro('rojas', () => lineasRojas(d))}
              ${seguro('hoy', () => seccionHoy(hoyItems, h))}
              ${seguro('hecho', () => seccionHecho(hoyItems, h))}
            </div>
            <div class="in-col pila pila--grande">
              ${seguro('semana', () => seccionSemana(proximos, h, tarjetas))}
              ${bloque('meta-destacada')}
              ${bloque('resumen-lunes')}
              ${mostrarRacha(aj, perfil) ? seguro('racha', () => lineaRacha(d, h)) : ''}
            </div>
          </div>
        </div>`);

      guardarHistorial(d, h, patrimonio);
      desgloseLibre = estado.desglose || null;
    }

    const actualizarBarra = () => {
      const marcados = [...seleccion].map((k) => items.get(k)).filter(Boolean);
      const b = cont.querySelector('#in-varios-pagar');
      if (b) b.textContent = `Pagó a los seleccionados (${marcados.length}) · ${formatoPesos(marcados.reduce((s, it) => s + (it.monto || 0), 0))}`;
    };
    const onCambio = (ev) => {
      const k = ev.target?.dataset?.sel;
      if (!k) return;
      if (ev.target.checked) seleccion.add(k); else seleccion.delete(k);
      actualizarBarra();
    };
    cont.addEventListener('change', onCambio);
    const onToggle = (ev) => { if (ev.target?.classList?.contains('in-hecho')) hechoAbierto = ev.target.open; };
    cont.addEventListener('toggle', onToggle, true);

    // Mantener presionado el botón de pago = «Otro valor» (pago parcial).
    let suprimirHasta = 0, timer = null, inicio = null;
    const cancelarLargo = () => { clearTimeout(timer); timer = null; };
    const onDown = (ev) => {
      const btn = ev.target?.closest?.('[data-largo]');
      if (!btn) return;
      inicio = { x: ev.clientX, y: ev.clientY };
      cancelarLargo();
      timer = setTimeout(async () => {
        timer = null; suprimirHasta = Date.now() + 800;
        const item = items.get(btn.dataset.item);
        if (item) { try { await ejecutar(item, 'otro'); } catch (e) { console.error('Otro valor:', e?.message); toast('No se pudo abrir. Intenta de nuevo', { tipo: 'error' }); } }
      }, 500);
    };
    const onMove = (ev) => { if (timer && inicio && Math.hypot(ev.clientX - inicio.x, ev.clientY - inicio.y) > 10) cancelarLargo(); };
    const onMenu = (ev) => { if (ev.target?.closest?.('[data-largo]')) ev.preventDefault(); };
    cont.addEventListener('pointerdown', onDown);
    cont.addEventListener('pointermove', onMove);
    cont.addEventListener('pointerup', cancelarLargo);
    cont.addEventListener('pointercancel', cancelarLargo);
    cont.addEventListener('contextmenu', onMenu);

    const quitarClics = delegar(cont, 'click', '[data-accion]', async (ev, el) => {
      const accion = el.dataset.accion;
      if (el.dataset.bloque) { // acciones de los bloques de los módulos
        const b = bloques.find((x) => x.id === el.dataset.bloque);
        if (!b?.alAccion) return;
        try { await b.alAccion(accion, el, ctx); } catch (e) { console.error('Bloque:', e?.message); toast('No se pudo completar. Intenta de nuevo', { tipo: 'error' }); }
        return;
      }
      if (accion === 'rapido') { // «+ Carrera» / «+ Gasolina»: Anotar ya con tipo y categoría; si falla, Anotar normal
        const m = await de('registrar');
        try { await m?.abrirRegistrar({ tipo: el.dataset.tipo, categoriaId: el.dataset.cat }); }
        catch (e) { console.error('Atajo:', e?.message); try { await m?.abrirRegistrar(); } catch { /* ya se avisó */ } }
        return;
      }
      if (accion === 'desglose-libre') { if (desgloseLibre) abrirHoja({ titulo: 'Cómo sale lo que puedes gastar', ancho: 'ancho', contenido: desgloseLibre }); return; }
      if (accion === 'registrar') { (await de('registrar'))?.abrirRegistrar(); return; }
      if (accion === 'importar') { ir('importar'); return; }
      if (accion === 'guia') { ir('guia'); return; }
      if (accion === 'primera-cuenta') { (await de('cuentas'))?.abrirFormCuenta(); return; }
      if (accion === 'guia-no') {
        try { await store.guardarAjustes({ guia: 'descartada', modulos: todosLosModulos(store.datos()) }); } catch { toast('No se pudo guardar', { tipo: 'error' }); }
        return;
      }
      if (accion === 'varios-entrar') { modoVarios = true; seleccion.clear(); repintar(); return; }
      if (accion === 'varios-cancelar') { modoVarios = false; seleccion.clear(); repintar(); return; }
      if (accion === 'varios-pagar') {
        const ids = [...seleccion].map((k) => items.get(k)?.extra?.prestamoId).filter(Boolean);
        if (!ids.length || el.disabled) { if (!ids.length) toast('Marca a quién te pagó', { tipo: 'error' }); return; }
        el.disabled = true;
        try {
          const m = await import('./prestamo-acciones.js');
          await m.pagarVarios(ids);
          modoVarios = false; seleccion.clear();
        } catch (e) { console.error('Pagar varios:', e?.message); toast('No se pudo guardar. Intenta de nuevo', { tipo: 'error' }); }
        finally { el.disabled = false; repintar(); }
        return;
      }
      if (accion === 'hoy') {
        if (Date.now() < suprimirHasta) return; // el clic que sigue a un «mantener presionado»
        const item = items.get(el.dataset.item);
        if (!item || el.disabled) return;
        el.disabled = true; // evita doble toque mientras se guarda
        try { await ejecutar(item, el.dataset.hoy); }
        catch (e) { console.error('Acción de Hoy:', e?.message); toast('No se pudo guardar. Intenta de nuevo', { tipo: 'error' }); }
        finally { el.disabled = false; }
      }
    });
    return () => {
      quitarClics(); quitarSync?.(); cancelarLargo();
      cont.removeEventListener('toggle', onToggle, true);
      for (const [ev, f] of [['change', onCambio], ['pointerdown', onDown], ['pointermove', onMove], ['pointerup', cancelarLargo], ['pointercancel', cancelarLargo], ['contextmenu', onMenu]]) cont.removeEventListener(ev, f);
    };
  },
});
