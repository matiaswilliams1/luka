// «Cerrar el día»: contar la plata y que la app quede igual, en menos de un minuto.
import * as store from '../data/store.js';
import { html, montar, abrirHoja, boton, campoDinero, segmentado, leerFormulario, errorCampo, toast } from '../ui/ui.js';
import { hoy } from '../core/fechas.js';
import { formatoPesos as $p } from '../core/dinero.js';
import { modulosEfectivos } from '../data/esquema.js';
import { usaNegocios } from '../core/perfil.js';
import { ventasDeHoy, resumenCobros } from '../core/inicio.js';
import { itemsFecha } from '../modulos/registro.js';
import { debesAlEquipo } from '../core/equipo.js';
import { cuentasDeCierre, movidoHoy, diaDeCuenta, negocioQueVende, planCierre, juntarCierre, cierreDe, anotadoAlCerrar, sinLoAnotado } from '../core/cierre.js';

export async function abrirCierre() {
  const d = store.datos();
  const h = hoy();
  const { principal, otras } = cuentasDeCierre(d);
  if (!principal) { toast('Primero crea una cuenta, por ejemplo Efectivo', { tipo: 'error' }); return null; }
  const vende = !!negocioQueVende(d);
  const casa = usaNegocios(d);
  const dia = movidoHoy(d, h);
  const vendido = vende ? ventasDeHoy(d, h).vendido : 0;
  const servicios = (d.serviciosPrestados || []).filter((s) => !s.deleted && s.fecha === h).reduce((s, x) => s + x.valor, 0);
  const alEquipo = debesAlEquipo(d).ya;
  let cobros = null;
  if (modulosEfectivos(d.ajustes, d).has('prestamos')) {
    try { cobros = resumenCobros(itemsFecha(d, { desde: null, hasta: h, hoy: h })); } catch (e) { console.error('Cierre · cobros:', e?.message); }
  }
  const cuentas = [principal, ...otras];
  const anotado = anotadoAlCerrar(d, cierreDe(d, h));
  const base = sinLoAnotado(d, anotado, cuentas.map((c) => c.id));
  const dias = new Map(cuentas.map((c) => [c.id, diaDeCuenta(base, c.id, h)]));

  const opciones = (sobra) => (sobra
    ? [...(vende ? [{ valor: 'venta', texto: 'Son ventas del día' }] : []), { valor: 'ingreso', texto: 'Es otro ingreso' }]
    : [vende ? { valor: 'negocio', texto: 'Lo gasté en el negocio' } : { valor: 'gasto', texto: 'Lo gasté' }, ...(casa ? [{ valor: 'casa', texto: 'Saqué para la casa' }] : [])]
  ).concat({ valor: 'dejar', texto: 'Dejarlo así' });

  const bloqueCuenta = (c, i) => {
    const x = dias.get(c.id);
    const efectivo = c.tipo === 'efectivo';
    return html`<div class="ci-cuenta pila pila--chica" data-cuenta="${c.id}">
      <h3>${i === 0 ? (efectivo ? 'Cuenta tu efectivo' : `Revisa ${c.nombre}`) : c.nombre}</h3>
      <p class="texto-2">Empezaste con ${$p(x.antes)} + entró ${$p(x.entro)} − salió ${$p(x.salio)} = <strong>debes tener ${$p(x.esperado)}</strong>${anotado.has(c.id) ? ` (sin los ${$p(anotado.get(c.id).mov.valor)} que anotaste al cerrar)` : ''}</p>
      ${campoDinero({ nombre: `c_${c.id}`, etiqueta: i === 0 && efectivo ? '¿Cuánto hay?' : `¿Cuánto hay en ${c.nombre}?` })}
      <p class="ci-estado" role="status" aria-live="polite"></p>
      <div class="ci-que" data-que></div>
    </div>`;
  };

  abrirHoja({
    titulo: 'Cerrar el día',
    contenido: html`<form class="pila ci-form" novalidate>
      ${cierreDe(d, h) ? html`<p class="texto-2">Ya cerraste hoy. Si cuentas otra vez, lo nuevo reemplaza lo que anotaste al cerrar.</p>` : ''}
      <p class="ci-resumen">Hoy entró <strong>${$p(dia.entro)}</strong> · salió <strong>${$p(dia.salio)}</strong>${vendido ? html` · Vendiste${(d.productos || []).some((p) => !p.deleted) ? ' en productos' : ''} <strong>${$p(vendido)}</strong>` : ''}${servicios ? html` · Servicios <strong>${$p(servicios)}</strong>` : ''}</p>
      ${alEquipo > 0 ? html`<p class="texto-2">A tu equipo le debes ${$p(alEquipo)} · <a class="ci-ver" href="#/equipo">Ver</a></p>` : ''}
      ${cobros && cobros.total > 0 ? html`<p class="texto-2">Debías cobrar ${$p(cobros.total)} · cobraste ${$p(cobros.cobrado)}${cobros.pendientes.length ? ` · quedaron debiendo: ${cobros.pendientes.map((p) => p.nombre).join(', ')}` : ''}</p>` : ''}
      ${bloqueCuenta(principal, 0)}
      ${otras.length ? html`<details class="ci-otras"><summary>También revisar ${otras.length === 1 ? otras[0].nombre : `${otras[0].nombre}…`}</summary><div class="pila">${otras.map((c) => bloqueCuenta(c, 1))}</div></details>` : ''}
      ${boton('Guardar cierre', { tipo: 'submit', bloque: true })}
    </form>`,
    alAbrir: (hoja, cerrar) => {
      const form = hoja.querySelector('form');
      const signo = new Map(); // para no repintar las opciones mientras se sigue escribiendo
      const pintar = (c) => {
        const caja = form.querySelector(`[data-cuenta="${c.id}"]`);
        const contado = leerFormulario(form)[`c_${c.id}`];
        const est = caja.querySelector('.ci-estado'), que = caja.querySelector('[data-que]');
        const hay = Number.isInteger(contado);
        const dif = hay ? contado - dias.get(c.id).esperado : 0;
        est.textContent = !hay ? '' : dif === 0 ? '¡Cuadra! ✓' : dif > 0 ? `Sobran ${$p(dif)}` : `Faltan ${$p(-dif)}`;
        est.className = `ci-estado${!hay ? '' : dif === 0 ? ' ci-estado--ok' : ' ci-estado--ojo'}`;
        const s = Math.sign(dif);
        if (signo.get(c.id) === s) return;
        signo.set(c.id, s);
        const op = opciones(s > 0);
        const previa = anotado.get(c.id)?.que;
        montar(que, s ? segmentado({ nombre: `q_${c.id}`, etiqueta: s > 0 ? '¿De dónde salió?' : '¿Qué pasó?', opciones: op, valor: op.some((o) => o.valor === previa) ? previa : op[0].valor }) : html``);
      };
      form.addEventListener('input', (ev) => {
        const id = ev.target?.name?.startsWith('c_') && ev.target.name.slice(2);
        const c = cuentas.find((x) => x.id === id);
        if (c) pintar(c);
      });
      let guardando = false;
      form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        if (guardando) return;
        const v = leerFormulario(form);
        const conteos = cuentas.filter((c) => Number.isInteger(v[`c_${c.id}`]) && v[`c_${c.id}`] >= 0)
          .map((c) => ({ cuentaId: c.id, contado: v[`c_${c.id}`], que: v[`q_${c.id}`] || 'dejar' }));
        if (!conteos.some((x) => x.cuentaId === principal.id)) { errorCampo(form.elements.namedItem(`c_${principal.id}`), 'Escribe cuánto hay. Si no hay nada, pon 0'); return; }
        guardando = true;
        const b = form.querySelector('[type="submit"]');
        b.disabled = true;
        try { await guardar(conteos); cerrar(); }
        catch (e) { console.error('Cierre:', e?.message); toast('No se pudo guardar. Intenta de nuevo', { tipo: 'error' }); guardando = false; b.disabled = false; }
      });
    },
  });
  return null;
}

async function guardar(conteos) {
  const h = hoy();
  const d = store.datos();
  const habiaActividad = (d.actividad || []).some((a) => a.id === h && !a.deleted);
  const antes = cierreDe(d, h)?.cuentas || null;
  const anotado = anotadoAlCerrar(d, cierreDe(d, h));
  const creados = [];
  const quitados = [];
  const nuevas = [];
  for (const { movimiento, ...linea } of planCierre(sinLoAnotado(d, anotado, conteos.map((c) => c.cuentaId)), h, conteos)) {
    const viejo = anotado.get(linea.cuentaId);
    if (viejo && movimiento && viejo.que === linea.que && viejo.mov.valor === movimiento.valor) { nuevas.push({ ...linea, movimientoId: viejo.mov.id }); continue; }
    const m = movimiento ? await store.crear('movimientos', movimiento) : null;
    if (m) creados.push(m.id);
    if (viejo) { await store.borrar('movimientos', viejo.mov.id); quitados.push(viejo.mov.id); }
    nuevas.push({ ...linea, movimientoId: m?.id || null });
  }
  await store.fijar('cierres', h, { fecha: h, cuentas: juntarCierre(antes, nuevas) });
  await store.registrarActividad(h);
  const hoyMov = movidoHoy(store.datos(), h);
  const quedo = hoyMov.entro - hoyMov.salio;
  toast(`Día cerrado${quedo < 0 ? '' : quedo === 0 ? '. Todo en orden' : `. Terminas con ${$p(quedo)} más que al empezar`}`, { tipo: 'ok', accion: { texto: 'Deshacer', alTocar: async () => {
    try {
      for (const id of creados) await store.borrar('movimientos', id);
      for (const id of quitados) await store.actualizar('movimientos', id, { deleted: false });
      if (antes) await store.fijar('cierres', h, { fecha: h, cuentas: antes });
      else await store.borrar('cierres', h);
      if (!habiaActividad) await store.borrar('actividad', h);
      toast('Listo, se deshizo el cierre');
    } catch (e) { console.error('Deshacer cierre:', e?.message); toast('No se pudo deshacer', { tipo: 'error' }); }
  } } });
}
