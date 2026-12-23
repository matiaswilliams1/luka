// «Movimientos»: en un solo lugar, toda la plata (efectivo, cuentas, tarjetas, pagos) y lo que queda.
import * as store from '../data/store.js';
import { html, montar, $, $$, boton, cifra, fila, etiqueta, listaVacia } from '../ui/ui.js';
import { registrarPantalla } from '../ui/router.js';
import { todosLosMovimientos, conDeuda, filtrarMovimientos, totalesMovimientos, loQueResta } from '../core/movimientos.js';
import { formatoPesos } from '../core/dinero.js';
import { saldosCuentas } from '../core/capital.js';
import { hoy, sumarDias, diaSemana, formatoCorto, NOMBRES_DIAS, MESES_CORTOS } from '../core/fechas.js';
import { pintar, abrirOrigen, faltaPorPoner } from './cuentas.js';

const PASO = 100;
const CHIPS = [['todo', 'Todo'], ['efectivo', 'Efectivo'], ['cuentas', 'Nequi y bancos'], ['tarjetas', 'Tarjetas'], ['deudas', 'Pagos de deudas']];
// Se conservan mientras la app está abierta. mes null = el mes actual; '' = todos.
const filtro = { mes: null, clase: 'todo', texto: '' };
let limite = PASO;

// Al entrar desde otra pantalla se quitan los filtros; al volver de algo abierto desde la lista, se conservan.
const DETALLE = /#\/(prestamo|tarjeta|deuda|producto|cliente)\?/;
globalThis.addEventListener?.('hashchange', ({ oldURL, newURL }) => {
  if (!newURL.includes('#/movimientos') || oldURL.includes('#/movimientos') || DETALLE.test(oldURL)) return;
  Object.assign(filtro, { mes: null, clase: 'todo', texto: '' });
  limite = PASO;
});

registrarPantalla('movimientos', { titulo: 'Movimientos', pestaña: 'movimientos', atras: 'cuentas', render });

const mesTexto = (m) => `${MESES_CORTOS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
function diaTexto(f, hoyF) {
  if (f === hoyF) return 'Hoy';
  if (f === sumarDias(hoyF, -1)) return 'Ayer';
  if (!f) return 'Sin fecha';
  return `${NOMBRES_DIAS[diaSemana(f)]} ${formatoCorto(f)}${f.slice(0, 4) !== hoyF.slice(0, 4) ? ` ${f.slice(0, 4)}` : ''}`;
}

function aviso(hoyF) {
  const partes = [
    filtro.texto.trim() ? `«${filtro.texto.trim()}»` : '',
    filtro.clase !== 'todo' ? CHIPS.find(([v]) => v === filtro.clase)[1] : '',
    filtro.mes && filtro.mes !== hoyF.slice(0, 7) ? mesTexto(filtro.mes) : '',
  ].filter(Boolean);
  if (!partes.length) return '';
  return html`<div class="banner" role="status"><span class="banner__texto">Estás viendo solo: ${partes.join(', ')}</span>
    ${boton('Ver todo', { variante: 'texto', chico: true, attrs: { 'data-accion': 'ver-todo' } })}</div>`;
}

const linea = (texto, valor) => html`<div class="di-linea"><span class="texto-2">${texto}</span><strong>${valor}</strong></div>`;

function resumen(r, falta) {
  const conSaldo = r.cuentas.filter((c) => c.saldo !== 0), enCero = r.cuentas.filter((c) => c.saldo === 0);
  const debes = r.totalTarjetas + r.totalDeudas;
  return html`<section class="tarjeta pila pila--chica" aria-label="Lo que te queda">
    <div class="texto-2">Lo que te queda en tus cuentas</div>
    ${cifra(r.totalCuentas, { tam: 'xl', signo: r.totalCuentas + falta < 0 })}
    ${falta ? html`<div class="texto-2">Incluye cuentas donde falta poner cuánto tienes.</div>` : ''}
    <details class="detalles"><summary>Ver cuenta por cuenta</summary><div class="detalles__cuerpo">
      ${conSaldo.map((c) => linea(c.nombre, formatoPesos(c.saldo)))}
      ${enCero.length ? html`<div class="texto-3">Otras cuentas en $0: ${enCero.map((c) => c.nombre).join(', ')}</div>` : ''}
    </div></details>
    <div class="di-linea di-linea--total"><span>Lo que debes</span><strong>${formatoPesos(debes)}</strong></div>
    ${r.tarjetas.length || r.deudas.length ? html`<details class="detalles"><summary>Ver tarjetas y deudas</summary><div class="detalles__cuerpo">
      ${r.tarjetas.map((t) => linea(t.nombre, html`Debes ${formatoPesos(t.debes)} · te queda ${formatoPesos(t.cupoDisponible)} de cupo`))}
      ${r.deudas.map((x) => linea(x.nombre, `Te falta ${formatoPesos(x.falta)}`))}
    </div></details>` : ''}
  </section>`;
}

function filaMov(m) {
  const enTarjeta = m.clase === 'tarjeta';
  const sub = [m.medio, m.detalle,
    m.quedo === null ? '' : `quedó en ${formatoPesos(m.quedo)}`,
    m.debes === null ? '' : m.ref.col === 'pagosDeuda' ? `te falta ${formatoPesos(m.debes)}` : `debes ${formatoPesos(m.debes)}`,
  ].filter(Boolean).join(' · ');
  return fila({
    titulo: m.titulo,
    subtitulo: sub,
    derecha: enTarjeta
      ? html`${cifra(m.valor, { tam: 's' })} ${etiqueta(m.ref.col === 'comprasTarjeta' ? 'con tarjeta' : 'en la tarjeta')}`
      : cifra(m.valor, { tam: 's', signo: true }),
    attrs: { 'data-accion': 'mov', 'data-col': m.ref.col, 'data-ref': m.ref.id },
  });
}

function resultados(datos, todos, mes, hoyF) {
  const lista = filtrarMovimientos(todos, { ...filtro, mes });
  if (!todos.length) return listaVacia({ icono: '🧾', titulo: 'Lo que anotes aparecerá aquí' });
  if (!lista.length) {
    // Sin filtros puestos, lo único que pasa es que este mes va vacío.
    const soloMes = mes === hoyF.slice(0, 7) && filtro.clase === 'todo' && !filtro.texto.trim();
    return html`${listaVacia(soloMes
      ? { icono: '🧾', titulo: 'Este mes no hay movimientos', texto: 'Para ver los anteriores, toca el botón de abajo.' }
      : { icono: '🧾', titulo: 'No hay movimientos para mostrar', texto: 'Con estos filtros no aparece nada.' })}
      ${mes ? boton(soloMes ? 'Ver los meses anteriores' : 'Buscar en todos los meses', { variante: 'secundario', bloque: true, attrs: { 'data-accion': 'todos-los-meses' } }) : ''}`;
  }
  const t = totalesMovimientos(lista);
  const dias = new Map();
  for (const m of conDeuda(datos, lista.slice(0, limite), hoyF)) {
    if (!dias.has(m.fecha)) dias.set(m.fecha, []);
    dias.get(m.fecha).push(m);
  }
  return html`<section class="tarjeta" aria-label="Totales de lo que ves">
      ${linea('Entró', formatoPesos(t.entro))}
      ${linea('Salió', formatoPesos(t.salio))}
      ${linea('Compras con tarjeta (se pagan después)', formatoPesos(t.conTarjeta))}
      ${t.cargos ? linea('Intereses y manejo de tarjeta', formatoPesos(t.cargos)) : ''}
      <p class="texto-3 di-nota">Las compras con tarjeta van aparte: la plata sale de tus cuentas cuando pagas la tarjeta.</p>
    </section>
    ${[...dias].map(([f, ms]) => html`<div class="pila pila--chica">
      <h2 class="seccion-titulo">${diaTexto(f, hoyF)}</h2>
      <div class="lista">${ms.map(filaMov)}</div>
    </div>`)}
    ${lista.length > limite ? boton(`Ver más (faltan ${lista.length - limite})`, { variante: 'secundario', bloque: true, attrs: { 'data-accion': 'mas' } }) : ''}`;
}

function render(cont) {
  const d = store.datos();
  const hoyF = hoy();
  const todos = todosLosMovimientos(d, hoyF);
  // Solo se ofrecen los filtros que a esta persona le sirven.
  const hay = (col) => (d[col] || []).length > 0;
  const chips = CHIPS.filter(([v]) => (v === 'tarjetas' ? hay('tarjetas') : v === 'deudas' ? hay('deudas') || hay('pagosTarjeta') : true));
  if (!chips.some(([v]) => v === filtro.clase)) filtro.clase = 'todo';
  const mes = filtro.mes ?? hoyF.slice(0, 7);
  const meses = [...new Set([hoyF.slice(0, 7), ...todos.map((m) => m.fecha.slice(0, 7))])].filter(Boolean).sort().reverse();
  const repintarLista = () => {
    montar($('[data-aviso]', cont), aviso(hoyF));
    montar($('[data-resultados]', cont), resultados(d, todos, filtro.mes ?? hoyF.slice(0, 7), hoyF));
  };
  // Solo cambia la lista: lo de arriba queda como estaba (desplegables abiertos, buscador con foco).
  const cambiar = (cambios) => {
    Object.assign(filtro, cambios);
    limite = PASO;
    $$('[data-clase]', cont).forEach((b) => {
      const si = b.dataset.clase === filtro.clase;
      b.classList.toggle('chip--activo', si);
      b.setAttribute('aria-pressed', String(si));
    });
    $('[data-mes]', cont).value = filtro.mes ?? hoyF.slice(0, 7);
    repintarLista();
  };

  pintar(cont, html`
    <div class="pila pila--grande">
      <div data-aviso>${aviso(hoyF)}</div>
      ${resumen(loQueResta(d, hoyF), faltaPorPoner(saldosCuentas(d)))}
      <div class="chips" role="group" aria-label="Qué movimientos ver">
        ${chips.map(([v, t]) => html`<button type="button" class="chip ${v === filtro.clase ? 'chip--activo' : ''}" data-accion="clase" data-clase="${v}" aria-pressed="${v === filtro.clase ? 'true' : 'false'}">${t}</button>`)}
      </div>
      <label class="campo"><span class="campo__etiqueta">Mes</span>
        <select class="campo__control" data-mes>
          ${meses.map((m) => html`<option value="${m}" ${m === mes ? 'selected' : ''}>${mesTexto(m)}</option>`)}
          <option value="" ${mes === '' ? 'selected' : ''}>Todos los meses</option>
        </select>
      </label>
      <label class="campo"><span class="campo__etiqueta">Buscar</span>
        <input class="campo__control" type="search" data-buscar value="${filtro.texto}" placeholder="Ej. gasolina" autocomplete="off">
      </label>
      <div class="pila pila--grande" data-resultados>${resultados(d, todos, mes, hoyF)}</div>
    </div>`, {
    clase: (el) => cambiar({ clase: el.dataset.clase }),
    'todos-los-meses': () => cambiar({ mes: '' }),
    mas: () => { limite += PASO; repintarLista(); },
    'ver-todo': () => { $('[data-buscar]', cont).value = ''; cambiar({ mes: null, clase: 'todo', texto: '' }); },
    mov: (el) => abrirOrigen(el.dataset.col, el.dataset.ref), // la mercancía comprada con tarjeta: abrirCompraTarjeta la manda a Inventario
  });
  $('[data-mes]', cont).addEventListener('change', (ev) => cambiar({ mes: ev.target.value }));
  $('[data-buscar]', cont).addEventListener('input', (ev) => cambiar({ texto: ev.target.value }));
}
