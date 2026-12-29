// Equipo y socios: cuánto le debes a cada quien, pagarle y la parte de cada trabajo en los formularios.
import * as store from '../data/store.js';
import { registrarPantalla } from '../ui/router.js';
import { html, $, $$, toast, confirmar, activarCamposDinero, boton, cifra, campoTexto, campoDinero, campoFecha, selector, listaVacia } from '../ui/ui.js';
import { formatoPesos, formatoMiles, revisarPesos } from '../core/dinero.js';
import { hoy, formatoFecha, esFechaValida } from '../core/fechas.js';
import { resumenEquipo, debesAlEquipo, trabajosDelMes, validarPagoEquipo, valorParte, cuentaDelUltimoPago, PAGO_EQUIPO } from '../core/equipo.js';
import { partesExactas } from '../core/repartir.js';
import { cuentaDePago } from '../core/tarjetas.js';
import { elegirCuenta } from '../ui/saldo.js';
import { pintar, hojaForm, alEnviar, mostrarErroresSeguro, opcionesCuentas, asegurarCuenta } from './cuentas.js';

const topeDe = (f) => Math.max(0, f.ganado + f.esperando - f.pagado);

// ---------- Pantalla ----------

function tarjetaPersona(p, pagos) {
  const movimientos = [
    ...p.trabajos.filter((t) => t.total > 0).map((t) => ({ fecha: t.fecha, texto: `${t.texto} de ${formatoPesos(t.total)} · su parte ${formatoPesos(t.valor)}${t.cobrado ? '' : ' · sin cobrar'}` })),
    ...pagos.map((g) => ({ fecha: g.fecha, texto: 'Le pagaste', valor: -g.valor, pago: g.id })),
  ].sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 30);
  const mes = trabajosDelMes(p, hoy().slice(0, 7));
  return html`<div class="tarjeta pila pila--chica">
    <div class="eq-cabeza">
      <div><strong>${p.nombre}</strong>
        <div>${p.debes > 0 ? `Le debes ${formatoPesos(p.debes)}` : 'Al día'}</div>
        ${mes.n ? html`<div class="texto-2">${mes.n} trabajo${mes.n === 1 ? '' : 's'} este mes · hizo ${formatoPesos(mes.total)}</div>` : ''}
        ${p.esperando > 0 ? html`<div class="texto-2">Cuando te paguen: ${formatoPesos(p.esperando)}</div>` : ''}
        ${p.adelanto > 0 ? html`<div class="texto-2">Le adelantaste ${formatoPesos(p.adelanto)}</div>` : ''}
      </div>
      ${topeDe(p) > 0 ? boton('Ya le pagué', { variante: p.debes > 0 ? 'cobra' : 'secundario', chico: true, attrs: { 'data-accion': 'pagar', 'data-id': p.id } }) : ''}
    </div>
    <details class="detalles"><summary>Trabajos y pagos</summary>
      ${movimientos.length ? movimientos.map((m) => (m.pago
        ? html`<button type="button" class="eq-linea eq-linea--boton" data-accion="ver-pago" data-id="${m.pago}"><span>${formatoFecha(m.fecha)} · ${m.texto}</span><span>${formatoPesos(m.valor)}</span></button>`
        : html`<div class="eq-linea"><span>${formatoFecha(m.fecha)} · ${m.texto}</span></div>`)) : html`<p class="texto-3">Todavía no tiene trabajos.</p>`}
    </details>
    ${store.obtener('equipo', p.id) ? boton('Editar', { variante: 'texto', chico: true, attrs: { 'data-accion': 'editar', 'data-id': p.id } }) : ''}
  </div>`;
}

registrarPantalla('equipo', {
  titulo: 'Equipo y socios', pestaña: 'equipo', atras: 'ajustes',
  render(cont) {
    const d = store.datos();
    // Quien se borró y ya no tiene cuentas pendientes no se muestra.
    const filas = resumenEquipo(d).filter((p) => store.obtener('equipo', p.id) || topeDe(p) > 0);
    pintar(cont, html`<div class="pila pila--grande">
      ${filas.length ? html`${debesAlEquipo(d).ya > 0
        ? html`<div class="tarjeta tarjeta--luka"><div class="ng-hero-titulo">Les debes</div>${cifra(debesAlEquipo(d).ya, { tam: 'xl' })}</div>`
        : html`<div class="tarjeta"><strong>Todos al día</strong></div>`}
        ${filas.map((p) => tarjetaPersona(p, d.pagosEquipo.filter((g) => g.equipoId === p.id)))}`
        : listaVacia({ icono: 'equipo', titulo: 'Aún no has anotado a nadie', texto: 'Socio: cobras $6.000.000 y a tu socio le tocan $2.000.000. Empleada: gana el 50 % de cada servicio. Luka$ lleva la cuenta de lo que les debes.' })}
      ${boton('Agregar persona', { bloque: true, icono: 'mas', attrs: { 'data-accion': 'nueva' } })}
    </div>`, {
      nueva: () => abrirFormPersona(),
      editar: (el) => abrirFormPersona({ id: el.dataset.id }),
      pagar: (el) => abrirPagarEquipo({ equipoId: el.dataset.id }),
      'ver-pago': (el) => abrirPagoEquipo(el.dataset.id),
    });
  },
});

// ---------- Persona ----------

export async function abrirFormPersona({ id = null } = {}) {
  const p = id ? store.obtener('equipo', id) : null;
  if (id && !p) return null;
  return hojaForm({
    titulo: p ? 'Editar persona' : 'Agregar persona',
    contenido: html`<form class="pila" novalidate>
      ${campoTexto({ nombre: 'nombre', etiqueta: 'Nombre', valor: p?.nombre || '', requerido: true, placeholder: 'Ej. Yuli', attrs: { maxlength: '40', autocomplete: 'off' } })}
      ${campoTexto({ nombre: 'porcentaje', etiqueta: 'Parte de costumbre en % (opcional)', valor: p?.porcentaje != null ? String(p.porcentaje).replace('.', ',') : '', placeholder: 'Ej. 50', attrs: { inputmode: 'decimal' } })}
      ${selector({ nombre: 'pago', etiqueta: '¿Cuándo le pagas?', valor: p?.pago || 'semanal', opciones: PAGO_EQUIPO })}
      ${campoTexto({ nombre: 'telefono', etiqueta: 'Teléfono (opcional)', valor: p?.telefono || '', tipo: 'tel' })}
      ${boton('Guardar', { tipo: 'submit', bloque: true })}
      ${p ? boton('Borrar', { variante: 'texto', bloque: true, attrs: { 'data-borra': '1', 'data-eliminar': '1' } }) : ''}
    </form>`,
  }, (el, cerrar) => {
    const form = $('form', el);
    $('[data-eliminar]', form)?.addEventListener('click', async () => {
      if (!(await confirmar({ titulo: 'Borrar persona', mensaje: `¿Quitar a ${p.nombre}? Si le debes plata, la cuenta se conserva.`, aceptar: 'Borrar', peligro: true }))) return;
      await store.borrar('equipo', id);
      toast('Persona borrada', { accion: { texto: 'Deshacer', alTocar: () => store.fijar('equipo', id, {}) } });
      cerrar(null);
    });
    alEnviar(form, async (v) => {
      const nombre = String(v.nombre || '').trim();
      const texto = String(v.porcentaje || '').replace('%', '').replace(',', '.').trim();
      const porcentaje = texto ? Number(texto) : null;
      const errores = {};
      if (!nombre) errores.nombre = 'Escribe el nombre';
      if (porcentaje != null && !(porcentaje > 0 && porcentaje <= 100)) errores.porcentaje = 'Escribe un número entre 0 y 100';
      mostrarErroresSeguro(form, errores);
      if (Object.keys(errores).length) return;
      const campos = { nombre, porcentaje, pago: v.pago, telefono: String(v.telefono || '').trim(), archivado: !!p?.archivado };
      const r = p ? await store.actualizar('equipo', id, campos) : await store.crear('equipo', campos);
      toast(p ? 'Cambios guardados' : `${nombre} quedó en tu equipo`, { tipo: 'ok' });
      cerrar(r.id);
    });
  });
}

// ---------- Pagar ----------

export async function abrirPagarEquipo({ equipoId = null, valor = null } = {}) {
  const filas = resumenEquipo(store.datos()).filter((p) => topeDe(p) > 0);
  const elegida = equipoId ? filas.find((p) => p.id === equipoId) : filas[0];
  if (!elegida) { toast('No le debes nada a nadie', { tipo: 'info' }); return null; }
  if (!(await asegurarCuenta())) return null;
  const d = store.datos();
  const cuentaDe = (p, v) => cuentaDelUltimoPago(d, p.id, v) || cuentaDePago(d, v).id;
  const ayudaDe = (p) => (p.debes > 0 ? `Le debes ${formatoPesos(p.debes)}. Puedes pagarle menos.` : `Aún no te pagan su parte (${formatoPesos(topeDe(p))}): sería un adelanto.`);
  return hojaForm({
    titulo: equipoId ? `Le pagué a ${elegida.nombre}` : 'Le pagué a alguien del equipo',
    contenido: html`<form class="pila" novalidate>
      ${equipoId ? '' : selector({ nombre: 'equipoId', etiqueta: '¿A quién?', valor: elegida.id, opciones: filas.map((p) => ({ valor: p.id, texto: `${p.nombre} · ${formatoPesos(p.debes || topeDe(p))}` })) })}
      <p class="texto-2" data-ayuda>${ayudaDe(elegida)}</p>
      ${campoDinero({ nombre: 'valor', etiqueta: 'Valor', valor: valor || elegida.debes || null, requerido: true })}
      ${selector({ nombre: 'cuentaId', etiqueta: 'Lo pagué con', valor: cuentaDe(elegida, valor || elegida.debes), opciones: opcionesCuentas(d) })}
      ${campoFecha({ nombre: 'fecha', etiqueta: 'Fecha', valor: hoy(), max: hoy(), requerido: true })}
      ${boton('Guardar pago', { tipo: 'submit', bloque: true })}
    </form>`,
  }, (el, cerrar) => {
    const form = $('form', el);
    let fila = elegida;
    form.elements.namedItem('equipoId')?.addEventListener('change', (ev) => {
      fila = filas.find((p) => p.id === ev.target.value);
      form.elements.valor.value = fila.debes ? formatoMiles(fila.debes) : '';
      $('[data-ayuda]', form).textContent = ayudaDe(fila);
      form.elements.cuentaId.value = cuentaDe(fila, fila.debes);
    });
    alEnviar(form, async (v) => {
      const actual = resumenEquipo(store.datos()).find((p) => p.id === fila.id);
      const val = validarPagoEquipo({ fila: actual, valor: v.valor, cuentaId: v.cuentaId });
      if (!esFechaValida(v.fecha) || v.fecha > hoy()) val.errores.fecha = 'Elige una fecha válida, que no sea futura';
      mostrarErroresSeguro(form, val.errores);
      if (Object.keys(val.errores).length) return;
      const cuentaId = await elegirCuenta({ cuentaId: v.cuentaId, valor: v.valor });
      if (!cuentaId) return;
      const ultimo = actual.trabajos[0];
      const negocioId = (ultimo && store.obtener(ultimo.col, ultimo.id)?.negocioId) || 'neg-personal';
      const g = await store.crear('pagosEquipo', { equipoId: fila.id, nombre: fila.nombre, valor: v.valor, fecha: v.fecha, cuentaId, negocioId, nota: '' });
      toast(`Le pagaste ${formatoPesos(v.valor)} a ${fila.nombre}`, { tipo: 'ok', accion: { texto: 'Deshacer', alTocar: () => store.borrar('pagosEquipo', g.id) } });
      cerrar(g.id);
    });
  });
}

/** Ver y borrar un pago. */
export async function abrirPagoEquipo(id) {
  const g = store.obtener('pagosEquipo', id);
  if (!g) { toast('No encontramos ese pago', { tipo: 'error' }); return null; }
  const nombre = store.obtener('equipo', g.equipoId)?.nombre || g.nombre || 'tu equipo';
  const cuenta = store.obtener('cuentas', g.cuentaId)?.nombre;
  return hojaForm({
    titulo: `Pago a ${nombre}`,
    contenido: html`<div class="pila">
      <p>${formatoPesos(g.valor)} · ${formatoFecha(g.fecha)}${cuenta ? ` · de ${cuenta}` : ''}</p>
      ${boton('Borrar pago', { variante: 'texto', bloque: true, attrs: { 'data-borra': '1', 'data-eliminar': '1' } })}
    </div>`,
  }, (el, cerrar) => {
    $('[data-eliminar]', el).addEventListener('click', async () => {
      if (!(await confirmar({ titulo: 'Borrar pago', mensaje: 'La plata vuelve a la cuenta y se la sigues debiendo.', aceptar: 'Borrar', peligro: true }))) return;
      await store.borrar('pagosEquipo', id);
      toast('Pago borrado', { accion: { texto: 'Deshacer', alTocar: () => store.fijar('pagosEquipo', id, {}) } });
      cerrar(id);
    });
  });
}

// ---------- La parte de otros (servicios, comisiones y «Repartir») ----------

const opcionesPersonas = (d, incluir) => d.equipo.filter((p) => !p.archivado || p.id === incluir);

function filaParte(d, total, p, pagarYa) {
  // Un porcentaje «redondo» se muestra como %; uno con muchos decimales nació de un valor y se muestra como valor.
  const limpio = p && Math.abs(p.porcentaje * 100 - Math.round(p.porcentaje * 100)) < 1e-9;
  const persona = p && d.equipo.find((x) => x.id === p.equipoId);
  const lista = opcionesPersonas(d, p?.equipoId);
  return html`<div class="eq-parte" data-parte data-modo="${p && !limpio ? 'v' : 'p'}">
    <select class="campo__control" data-quien aria-label="Persona">
      <option value="">¿Quién?</option>
      ${lista.map((x) => html`<option value="${x.id}" ${x.id === p?.equipoId ? 'selected' : ''}>${x.nombre}</option>`)}
      ${p && !lista.some((x) => x.id === p.equipoId) ? html`<option value="${p.equipoId}" selected>Persona borrada</option>` : ''}
      <option value="__nueva">+ Persona</option>
    </select>
    <div class="campo"><div class="eq-parte__cifras">
      <label>% <input class="campo__control" data-pct inputmode="decimal" value="${p ? String(Math.round(p.porcentaje * 100) / 100).replace('.', ',') : ''}"></label>
      <label>$ <input class="campo__control" data-val data-dinero inputmode="numeric" value="${p && total ? formatoMiles(valorParte(total, p.porcentaje)) : ''}"></label>
      <button type="button" class="btn btn--texto eq-parte__quitar" data-quitar aria-label="Quitar">✕</button>
    </div></div>
    ${pagarYa ? html`<label class="eq-ya"><input type="checkbox" data-ya ${persona?.pago === 'inmediato' ? 'checked' : ''}> Ya le pagué</label>` : ''}
  </div>`;
}

export function seccionPartes(d, partes, total, { pagarYa = false } = {}) {
  const lista = partes?.length ? partes : (d.equipo.some((p) => !p.archivado) ? [null] : []);
  return html`<div class="pila pila--chica" data-partes="${pagarYa ? 'ya' : ''}">
    <div class="pila pila--chica" data-filas>${lista.map((p) => filaParte(d, total, p, pagarYa))}</div>
    ${boton('Agregar parte', { variante: 'secundario', chico: true, attrs: { 'data-mas': '1' } })}
    <p class="texto-2" data-resumen role="status"></p>
  </div>`;
}

const numero = (s) => Number(String(s).replace(',', '.').replace('%', '').trim()) || 0;
const pesos = (s) => revisarPesos(s).valor || 0;

/** Conecta la sección dentro de `form`; total() = sobre cuánto se calcula. Devuelve { leer }. */
export function conectarPartes(form, total) {
  const caja = $('[data-partes]', form);
  const pagarYa = caja.dataset.partes === 'ya';
  const filas = () => $$('[data-parte]', caja);
  const leer = () => {
    const usadas = filas().map((f) => ({
      f, equipoId: $('[data-quien]', f).value.replace('__nueva', ''), modo: f.dataset.modo,
      texto: $(f.dataset.modo === 'v' ? '[data-val]' : '[data-pct]', f).value.trim(),
    })).filter((x) => x.texto);
    const t = total();
    const r = partesExactas(t, usadas.map((x) => (x.modo === 'v' ? { equipoId: x.equipoId, valor: pesos(x.texto) } : { equipoId: x.equipoId, porcentaje: numero(x.texto) })));
    const sinValor = filas().some((f) => $('[data-quien]', f).value && !$('[data-pct]', f).value.trim() && !$('[data-val]', f).value.trim());
    const mal = usadas.find((x) => x.modo === 'v' && revisarPesos(x.texto).aviso);
    const error = mal ? revisarPesos(mal.texto).aviso : usadas.some((x) => !x.equipoId) ? 'Elige la persona de cada parte' : sinValor ? 'Escribe cuánto le toca (o quítala)' : (usadas.length ? r.error : '');
    return { ...r, error, filas: usadas.map((x, i) => ({ equipoId: x.equipoId, valor: r.valores[i], ya: pagarYa && $('[data-ya]', x.f).checked })) };
  };
  const pintarPartes = () => {
    const t = total();
    for (const f of filas()) {
      const [pct, val] = [$('[data-pct]', f), $('[data-val]', f)];
      if (f.dataset.modo === 'p') val.value = pct.value.trim() && t ? formatoMiles(valorParte(t, numero(pct.value))) : '';
      else pct.value = val.value.trim() && t ? String(Math.round(10000 * pesos(val.value) / t) / 100).replace('.', ',') : '';
    }
    const r = leer();
    const nombres = r.filas.filter((x) => x.equipoId && x.valor > 0).map((x) => `A ${store.obtener('equipo', x.equipoId)?.nombre || 'otra persona'} ${formatoPesos(x.valor)}`);
    $('[data-resumen]', caja).textContent = r.resto < 0 ? 'Las partes suman más que el total' : (nombres.length && t ? `${nombres.join(' · ')}${pagarYa ? '' : ` · te quedan ${formatoPesos(r.resto)}`}` : '');
    form.dispatchEvent(new Event('partes'));
  };
  caja.addEventListener('input', (ev) => {
    const f = ev.target.closest('[data-parte]');
    if (ev.target.matches('[data-pct]')) f.dataset.modo = 'p';
    else if (ev.target.matches('[data-val]')) f.dataset.modo = 'v';
    else return;
    pintarPartes();
  });
  caja.addEventListener('change', async (ev) => {
    if (!ev.target.matches('[data-quien]')) return;
    const sel = ev.target, f = sel.closest('[data-parte]');
    if (sel.value === '__nueva') {
      sel.value = '';
      const nid = await abrirFormPersona();
      const p = nid && store.obtener('equipo', nid);
      if (!p) return;
      for (const s of $$('[data-quien]', caja)) s.insertBefore(new Option(p.nombre, p.id), s.querySelector('option[value="__nueva"]'));
      sel.value = p.id;
    }
    const p = store.obtener('equipo', sel.value);
    if (p?.porcentaje && !$('[data-pct]', f).value.trim() && !$('[data-val]', f).value.trim()) { $('[data-pct]', f).value = String(p.porcentaje).replace('.', ','); f.dataset.modo = 'p'; }
    if (p && pagarYa) $('[data-ya]', f).checked = p.pago === 'inmediato';
    pintarPartes();
  });
  caja.addEventListener('click', (ev) => {
    const quitar = ev.target.closest('[data-quitar]');
    if (quitar) { quitar.closest('[data-parte]').remove(); pintarPartes(); }
    if (ev.target.closest('[data-mas]')) {
      const t = document.createElement('template');
      t.innerHTML = String(filaParte(store.datos(), total(), null, pagarYa));
      $('[data-filas]', caja).append(t.content);
      activarCamposDinero(caja);
    }
  });
  form.addEventListener('input', (ev) => { if (!caja.contains(ev.target)) pintarPartes(); });
  pintarPartes();
  return { leer, pintar: pintarPartes };
}
