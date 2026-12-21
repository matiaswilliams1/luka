// Luka$ — Inicio: franja de dos cifras por perfil, Hoy, Esta semana, patrimonio plegado y racha.
import { registrarPantalla, ir, repintar, alCambiarRuta } from '../ui/router.js';
import { html, montar, delegar, boton, cifra, etiqueta, fila, listaVacia, icono, toast } from '../ui/ui.js';
import * as store from '../data/store.js';
import * as sync from '../data/sync.js';
import { estadoGuia, MODULOS_ACTIVABLES, modulosEfectivos } from '../data/esquema.js';
import { hoy, horaBogota, formatoRelativo, formatoCorto, sumarDias, diasEntre } from '../core/fechas.js';
import { formatoPesos } from '../core/dinero.js';
import { patrimonioNeto, capitalTotal, saldosCuentas } from '../core/capital.js';
import { calcularXP, nivelDe } from '../core/niveles.js';
import { perfilInicio, resumenCobros, libreSemana, limpioHoy, cuotaCarro, cuentasNegativas, ordenarHoy, ventasDeHoy, porAcabarse } from '../core/inicio.js';
import { apartadoMetas } from '../core/metas.js';
import { calcularRacha } from '../core/racha.js';
import { activos as modulosActivos, bloquesInicio, itemsFecha, aportesPatrimonio, ejecutar } from '../modulos/registro.js';

// El botón «?» es de otra pieza: si no está, el inicio funciona igual.
const { ayuda } = await import('../ui/ayuda.js').catch(() => ({ ayuda: () => '' }));

const EMOJI_CUENTA = { efectivo: '💵', nequi: '📱', nubank: '💜', banco: '🏦', inversion: '📈', otra: '👛' };
const dias = (n) => `${n} ${n === 1 ? 'día' : 'días'}`;
let escribiendoHistorial = false;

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

function lineaPatrimonio(l) {
  const cuerpo = html`<span>${l.emoji} ${l.texto}${l.ayuda ? ayuda(l.ayuda) : ''}</span><strong>${formatoPesos(l.valor)}</strong>`;
  const detalle = l.detalle?.length ? html`<div class="n-patrimonio__cuentas">${l.detalle.map((c) => html`
    <div class="desglose"><span>${EMOJI_CUENTA[c.tipo] || '👛'} ${c.nombre}</span><span>${formatoPesos(c.saldo)}</span></div>`)}</div>` : '';
  return html`${l.ruta ? html`<a class="desglose n-patrimonio__linea" href="#/${l.ruta}">${cuerpo}</a>` : html`<div class="desglose">${cuerpo}</div>`}${detalle}`;
}

function patrimonioPlegado(p) {
  return html`
    <details class="tarjeta in-patrimonio">
      <summary>Lo que tengo menos lo que debo ${formatoPesos(p.neto)} ▸</summary>
      <div class="detalles__cuerpo">
        <div class="n-patrimonio__grupo">Lo que tienes ${ayuda('lo-que-tienes')}</div>
        ${p.tienes.lineas.map(lineaPatrimonio)}
        <div class="n-patrimonio__grupo">Lo que debes ${ayuda('lo-que-debes')}</div>
        ${p.debes.lineas.length ? p.debes.lineas.map(lineaPatrimonio) : html`<div class="desglose"><span>Nada por ahora 🎉</span></div>`}
      </div>
    </details>`;
}

const POR_COBRAR = ['prestamos', 'ventas-credito', 'servicios', 'comisiones'];
const datoCuerpo = (rotulo, valor, sub) => html`<div class="in-dato__rotulo">${rotulo}</div>${cifra(valor, { tam: 'l' })}${sub ? html`<div class="in-dato__sub">${sub}</div>` : ''}`;
const dato = (rotulo, valor, sub, enlace = '') => enlace
  ? html`<a class="in-dato in-dato--enlace" href="${enlace}">${datoCuerpo(rotulo, valor, sub)}</a>`
  : html`<div class="in-dato">${datoCuerpo(rotulo, valor, sub)}</div>`;

function barraCuota(c, h) {
  const aparta = c.apartaDia || 0;
  const pct = Math.round(100 * c.llevas / c.cuota);
  const del = !c.fecha ? '' : c.fecha.slice(0, 7) === h.slice(0, 7) ? ` del ${Number(c.fecha.slice(8))}` : ` del ${formatoCorto(c.fecha)}`;
  const resto = aparta > 0 ? `aparta ${formatoPesos(aparta)} por día` : '¡ya la tienes!';
  return html`<div class="in-dato"><div class="in-dato__rotulo">Cuota${del}: llevas ${formatoPesos(c.llevas)} de ${formatoPesos(c.cuota)} · ${resto}</div>
    <div class="in-barra" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span style="width:${pct}%"></span></div></div>`;
}

function franja(perfil, { d, h, p, hoyItems, proximos }) {
  const enCuentas = p.tienes.lineas.find((l) => l.id === 'cuentas')?.valor || 0;
  let a, b, extra = '';
  if (perfil === 'prestamista') {
    const r = resumenCobros(hoyItems);
    a = dato(html`Capital total ${ayuda('capital-total')}`, capitalTotal(d, h).total);
    b = dato('Hoy cobras', r.total, `llevas ${formatoPesos(r.llevas)}`);
    if (d.ajustes?.perfil === 'conductor') { // el conductor que también presta conserva su barra de la cuota
      const c = seguro('cuota', () => cuotaCarro(d, h));
      if (c) extra = barraCuota(c, h);
    }
  } else if (perfil === 'negocio' || perfil === 'tienda') {
    const teDeben = p.tienes.lineas.filter((l) => POR_COBRAR.includes(l.id)).reduce((s, l) => s + (l.valor || 0), 0);
    const venc = hoyItems.filter((it) => it.tipo === 'cobro' && it.vencido && !it.marca).length;
    const debenDato = dato(html`Te deben ${ayuda('te-deben')}`, teDeben, venc ? `(${venc} ${venc === 1 ? 'vencido' : 'vencidos'})` : '', '#/quien-debe');
    if (perfil === 'tienda') {
      const v = seguro('vendido', () => ventasDeHoy(d, h)) || { vendido: 0, ganancia: 0 };
      a = dato('Vendido hoy', v.vendido, `Ganancia ${formatoPesos(v.ganancia)}`);
      b = debenDato;
      const poco = seguro('acabando', () => porAcabarse(d)) || [];
      if (poco.length) extra = html`<a class="in-acabando" href="#/inventario">Se está acabando: ${poco.map((x) => `${x.nombre} (${x.unidades})`).join(', ')}</a>`;
    } else {
      a = debenDato;
      b = dato('Plata en tus cuentas', enCuentas);
    }
  } else if (perfil === 'conductor') {
    const c = seguro('cuota', () => cuotaCarro(d, h)) || null;
    const aparta = c?.apartaDia || 0;
    const l = limpioHoy(d.movimientos, h, aparta);
    a = dato(html`Hoy te quedó limpio ${ayuda('limpio-hoy')}`, l.limpio, `Entró ${formatoPesos(l.entro)} · salió ${formatoPesos(l.salio)}${aparta > 0 ? ` · apartas ${formatoPesos(aparta)} para la cuota` : ''}`);
    b = dato('Plata en tus cuentas', enCuentas);
    if (c) extra = barraCuota(c, h); // a lo ancho: en media columna el texto y la barra quedaban apretados
  } else {
    const ap = seguro('apartado', () => apartadoMetas(d.metas, d.aportesMeta)) || { total: 0, lista: [] };
    const { libre, restados } = libreSemana(enCuentas, [...hoyItems, ...proximos], ap.total);
    a = dato('Plata en tus cuentas', enCuentas);
    const lineas = [...restados.map((r) => html`<div class="desglose"><span>${r.titulo} · ${formatoCorto(r.fecha)}</span><span>${formatoPesos(r.monto)}</span></div>`),
      ...ap.lista.map((m) => html`<div class="desglose"><span>${(d.metas || []).find((x) => x.id === m.id)?.estado === 'cumplida' ? html`Tienes apartado en la meta cumplida ${m.nombre} (si ya lo usaste, ve a Metas y toca «Ya usé esta plata»)` : `Apartado para ${m.nombre}`}</span><span>${formatoPesos(m.valor)}</span></div>`)];
    b = dato(html`Libre después de los pagos de esta semana
      <details class="in-restado"><summary aria-label="¿Qué se restó?">?</summary>
        <div class="in-restado__lista">${lineas.length ? lineas : html`<div class="texto-2">No tienes pagos esta semana</div>`}</div>
      </details>`, libre);
  }
  return html`<section class="tarjeta in-franja" aria-label="Resumen"><div class="in-franja__dos">${a}${b}</div>${extra}</section>`;
}

function lineasRojas(d) {
  const neg = cuentasNegativas(saldosCuentas(d));
  return neg.length ? html`<div class="pila pila--chica">${neg.map((c) => html`<a class="in-roja" href="#/cuenta?id=${encodeURIComponent(c.id)}">⚠️ ${c.nombre} quedó en ${formatoPesos(c.saldo)}</a>`)}</div>` : '';
}

const telLimpio = (t) => String(t || '').replace(/[^\d+]/g, '');
function itemHoy(it, h, { varios = false } = {}) {
  const cobro = it.tipo === 'cobro';
  const dd = it.vencido ? Math.max(1, it.diasAtraso || diasEntre(it.fecha, h)) : 0;
  const etiq = it.vencido
    ? etiqueta(`${dias(dd)}${it.recargo ? ` · recargo ${formatoPesos(it.recargo)}` : ''}`, 'peligro')
    : etiqueta('Hoy', 'luka');
  // La etiqueta roja ya dice los días y el recargo: no se repiten en el detalle.
  const detalle = it.vencido && !it.marca ? String(it.detalle || '').replace(/ · \d+ días?( · recargo .*)?$/, '') : it.detalle;
  const sub = detalle || (it.marca ? '' : cobro ? 'Te lo deben' : 'Lo debes pagar');
  const cabeza = html`
    <span class="n-item__emoji" aria-hidden="true">${cobro ? '💰' : '💸'}</span>
    <div class="fila__cuerpo">
      <div class="fila__titulo in-completo">${it.titulo}</div>
      ${sub ? html`<div class="fila__sub">${sub}</div>` : ''}
    </div>
    <div class="fila__der">${cifra(it.monto, { tam: 's' })}${it.marca ? '' : etiq}</div>`;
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
    <div class="cobro n-item ${it.vencido && !it.marca ? 'n-item--vencido' : ''}">
      <div class="in-fila">
        ${sel ? html`<label class="in-casilla"><input type="checkbox" data-sel="${it.clave}" ${seleccion.has(it.clave) ? 'checked' : ''} aria-label="Seleccionar a ${it.titulo}"></label>` : ''}
        ${it.ruta ? html`<a class="cobro__cabeza" href="#/${it.ruta}">${cabeza}</a>` : html`<div class="cobro__cabeza">${cabeza}</div>`}
      </div>
      ${varios ? '' : pie}
    </div>`;
}

const sePuedePagar = (it) => it.modulo === 'prestamos' && it.extra?.prestamoId && !it.marca && it.acciones?.some((a) => a.clave === 'pago');

function seccionHoy(hoyItems, h) {
  const principales = hoyItems.filter((it) => !it.marca || pendientesVisita.has(it.clave));
  const hechos = hoyItems.filter((it) => !principales.includes(it));
  const r = ordenarHoy(principales, ordenVisita);
  ordenVisita = r.orden;
  const lista = r.lista;
  const candidatos = lista.filter(sePuedePagar);
  const varios = modoVarios && candidatos.length >= 2;
  const hayCobros = hoyItems.some((it) => it.modulo === 'prestamos' && it.extra?.prestamoId);
  const c = resumenCobros(hoyItems);
  const suma = candidatos.filter((it) => seleccion.has(it.clave)).reduce((s, it) => s + (it.monto || 0), 0);
  return html`
    <section class="pila pila--chica n-hoy" aria-label="Hoy">
      <h2 class="seccion-titulo">Hoy</h2>
      ${hayCobros ? (c.clientes > 0 ? html`<div class="in-cabecera">Hoy cobras ${formatoPesos(c.total)} a ${c.clientes} · llevas ${formatoPesos(c.llevas)} · faltan ${c.faltan}</div>` : c.llevas > 0 ? html`<div class="in-cabecera">Hoy te abonaron ${formatoPesos(c.llevas)}</div>` : '') : ''}
      ${candidatos.length >= 2 && !varios ? boton('Marcar varios', { variante: 'secundario', chico: true, attrs: { 'data-accion': 'varios-entrar' } }) : ''}
      ${lista.length
        ? html`<div class="tarjeta">${lista.map((it) => itemHoy(it, h, { varios }))}</div>`
        : html`<div class="tarjeta">${listaVacia({ icono: '🎉', titulo: 'Hoy no tienes cobros ni pagos 🎉', texto: 'Disfruta el día. Si algo se mueve, anótalo con «+ Anotar».' })}</div>`}
      ${hechos.length ? html`<details class="in-hecho"><summary>Ya marcaste hoy (${hechos.length}) ▸</summary><div class="tarjeta">${hechos.map((it) => itemHoy(it, h))}</div></details>` : ''}
      ${varios ? html`<div class="in-varios" role="region" aria-label="Marcar varios">
        ${boton(`Pagó a los seleccionados (${[...seleccion].filter((k) => candidatos.some((x) => x.clave === k)).length}) · ${formatoPesos(suma)}`, { attrs: { 'data-accion': 'varios-pagar', id: 'in-varios-pagar' } })}
        ${boton('Cancelar', { variante: 'secundario', attrs: { 'data-accion': 'varios-cancelar' } })}
      </div>` : ''}
    </section>`;
}

function seccionSemana(items, h) {
  return html`
    <section class="pila pila--chica" aria-label="Esta semana">
      <h2 class="seccion-titulo">Esta semana</h2>
      ${items.length ? html`<div class="tarjeta">${items.map((it) => {
        const a = !it.marca && it.acciones?.[0];
        const cuerpo = html`
          <span class="n-item__emoji" aria-hidden="true">${it.tipo === 'cobro' ? '💰' : '💸'}</span>
          <div class="fila__cuerpo"><div class="fila__titulo in-completo">${it.titulo}</div>
            <div class="fila__sub">${[formatoRelativo(it.fecha, h), it.detalle].filter(Boolean).join(' · ')}</div></div>
          <div class="fila__der">${cifra(it.monto, { tam: 's' })}</div>`;
        return html`<div class="cobro n-item"><div class="in-fila">${it.ruta ? html`<a class="cobro__cabeza" href="#/${it.ruta}">${cuerpo}</a>` : html`<div class="cobro__cabeza">${cuerpo}</div>`}</div>
          ${a ? html`<div class="cobro__acciones in-acciones">${boton(a.texto, { variante: a.variante || 'secundario', attrs: { 'data-accion': 'hoy', 'data-item': it.clave, 'data-hoy': a.clave } })}</div>` : ''}</div>`;
      })}</div>`
        : html`<div class="tarjeta"><p class="texto-2 centro">Nada vence en los próximos 7 días.</p></div>`}
    </section>`;
}

function lineaRacha(d, h) {
  const racha = calcularRacha(d.actividad.map((a) => a.id), h);
  const n = nivelDe(calcularXP(d));
  const fuego = racha.actual > 0 ? `${dias(racha.actual)} ${racha.actual === 1 ? 'seguido' : 'seguidos'}` : 'Empieza tu racha hoy';
  return html`<a class="in-racha" href="#/logros">🔥 ${fuego} · ${n.emoji} Nivel ${n.nivel} ${n.nombre}</a>`;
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
              <span class="banner__texto"><strong>¿Ya registraste lo de hoy?</strong><br>Anota tus gastos y cobros para no perder la racha.</span>
              ${boton('Anotar', { chico: true, attrs: { 'data-accion': 'registrar' } })}
            </div>` : ''}
          <div class="in-columnas">
            <div class="in-col pila pila--grande">
              ${seguro('franja', () => franja(perfil, { d, h, p: patrimonio, hoyItems, proximos }))}
              ${seguro('rojas', () => lineasRojas(d))}
              ${seguro('hoy', () => seccionHoy(hoyItems, h))}
            </div>
            <div class="in-col pila pila--grande">
              ${seguro('semana', () => seccionSemana(proximos, h))}
              ${bloque('resumen-lunes')}
              ${bloque('meta-destacada')}
              ${seguro('patrimonio', () => patrimonioPlegado(patrimonio))}
              ${seguro('racha', () => lineaRacha(d, h))}
            </div>
          </div>
        </div>`);

      guardarHistorial(d, h, patrimonio);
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
      for (const [ev, f] of [['change', onCambio], ['pointerdown', onDown], ['pointermove', onMove], ['pointerup', cancelarLargo], ['pointercancel', cancelarLargo], ['contextmenu', onMenu]]) cont.removeEventListener(ev, f);
    };
  },
});
