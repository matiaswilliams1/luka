// Luka$ — resumen semanal (pieza M): pantalla y tarjeta que también usa el inicio los lunes.
import { registrarPantalla } from '../ui/router.js';
import { html, montar, icono } from '../ui/ui.js';
import * as store from '../data/store.js';
import * as registro from '../modulos/registro.js';
import { flujosCaja } from '../core/capital.js';
import { semanaDe, resumenSemanal } from '../core/resumen.js';
import { hoy, sumarDias, diasEntre, formatoCorto, esFechaValida } from '../core/fechas.js';
import { formatoPesos } from '../core/dinero.js';
import { ayuda } from '../ui/ayuda.js';
import { gananciaNegocios, prestadoPorCobrar } from '../core/reportes.js';
import { bloquePlata, bloqueGanancia, hayNegocio } from './reportes.js';

// Cuentas del resumen de la semana que empieza en `desde` (lunes).
export function resumenDeSemana(datos, desde) {
  const finSemana = sumarDias(desde, 6), hoyD = hoy();
  const hasta = finSemana < hoyD ? finSemana : hoyD; // la semana en curso se cuenta hasta hoy, igual que Reportes
  // Semana en curso: se compara con los mismos días de la semana anterior, no con la semana completa.
  const ini = sumarDias(desde, -7), antes = { desde: ini, hasta: sumarDias(ini, diasEntre(desde, hasta)) };
  const de = (s) => ({ flujos: flujosCaja(datos, s.desde, s.hasta), transacciones: registro.transacciones(datos, s.desde, s.hasta) });
  const actual = de({ desde, hasta });
  const r = resumenSemanal({ ...actual, previo: de(antes) });
  try { r.ganancia = gananciaNegocios({ datos, transacciones: actual.transacciones, desde, hasta, hoy: hoyD }); } catch (e) { console.error('Ganancia por negocio:', e?.message); r.ganancia = []; }
  try { r.prestadoPorCobrar = prestadoPorCobrar({ datos, desde, hasta, hoy: hoyD }); } catch (e) { console.error('Prestado por cobrar:', e?.message); }
  return r;
}

const sinMovimiento = (r) => !r.entroTodo && !r.salioTodo && !r.gananciaNegocios && !r.intereses && !r.comprasTarjeta;

function lineaComparacion(r) {
  if (r.cambioSalio === null) return 'Aún no hay una semana anterior para comparar.';
  const pct = Math.round(Math.abs(r.cambioSalio) * 100);
  if (pct === 0) return 'Gastaste lo mismo que la semana anterior.';
  return r.cambioSalio > 0 ? `Gastaste ${pct} % más que la semana anterior.` : `Gastaste ${pct} % menos que la semana anterior. ¡Bien!`;
}

export function tarjetaResumen(r, semana, categorias = []) {
  const cat = r.topCategoria ? categorias.find((c) => c.id === r.topCategoria.categoriaId) : null;
  const primeroGanancia = hayNegocio(r.ganancia);
  const ganancia = (r.ganancia || []).length ? html`<h3 class="tarjeta__titulo mo-resumen__plata">Ganancia por negocio</h3>${bloqueGanancia(r.ganancia)}` : '';
  return html`
    <section class="tarjeta mo-resumen di-oscuro" aria-label="Resumen de la semana">
      <div class="mo-resumen__tit">Semana del ${formatoCorto(semana.desde)} al ${formatoCorto(semana.hasta)} ${ayuda('resumen-semanal')}</div>
      ${primeroGanancia ? ganancia : ''}
      <h3 class="tarjeta__titulo mo-resumen__plata">Tu plata esta semana</h3>
      ${bloquePlata(r)}
      ${primeroGanancia ? '' : ganancia}
      ${r.intereses > 0 ? html`<div class="di-linea"><span>📈 Intereses ganados</span><strong>${formatoPesos(r.intereses)}</strong></div>` : ''}
      <div class="mo-resumen__pie">
        ${r.topCategoria ? html`<div>Donde más gastaste: <strong>${cat ? `${cat.emoji} ${cat.nombre}` : 'Otros'}</strong> · ${formatoPesos(r.topCategoria.valor)}${r.comprasTarjeta > 0 ? ' (con las compras de tarjeta)' : ''}</div>` : ''}
        ${r.comprasTarjeta > 0 ? html`<div>Compras con tarjeta (se pagan después): <strong>${formatoPesos(r.comprasTarjeta)}</strong></div>` : ''}
        <div>${lineaComparacion(r)}</div>
      </div>
    </section>`;
}

registrarPantalla('resumen', {
  titulo: 'Resumen semanal',
  atras: 'mas',
  vivo: true,
  render(cont, params) {
    const d = store.datos();
    const h = hoy();
    const actual = semanaDe(h);
    // Por defecto, la semana en curso; las flechas llevan a las anteriores.
    const semana = semanaDe(esFechaValida(params.semana) ? params.semana : h);
    const esActual = semana.desde === actual.desde;
    const antes = sumarDias(semana.desde, -7);
    const despues = sumarDias(semana.desde, 7);
    const hayDespues = despues <= actual.desde;
    let r = null;
    try { r = resumenDeSemana(d, semana.desde); } catch (e) { console.error('Resumen semanal:', e?.message); }
    montar(cont, html`
      <div class="pila pila--grande">
        <div class="mo-semana-nav">
          <a class="btn btn--secundario btn--icono" href="#/resumen?semana=${antes}" aria-label="Semana anterior">${icono('atras', { tam: 20 })}</a>
          <span class="negrita">${esActual ? 'Esta semana (en curso)' : 'Semana del ' + formatoCorto(semana.desde)}</span>
          ${hayDespues
            ? html`<a class="btn btn--secundario btn--icono" href="#/resumen?semana=${despues}" aria-label="Semana siguiente">${icono('flecha', { tam: 20 })}</a>`
            : html`<span class="btn btn--icono mo-semana-nav__vacio" aria-hidden="true"></span>`}
        </div>
        ${r
          ? (sinMovimiento(r) ? html`<div class="tarjeta"><p class="texto-2 centro">No hay movimientos esta semana. Cuando registres algo, aparece aquí.</p></div>` : tarjetaResumen(r, semana, d.categorias || []))
          : html`<div class="tarjeta"><p class="texto-2 centro">No pudimos calcular este resumen. Tus datos están a salvo.</p></div>`}
        ${r && r.salioTodo ? html`<p class="texto-3 centro mo-pequeno">Del dinero que entró y salió de tus cuentas. Las transferencias entre tus propias cuentas no cuentan.</p>` : ''}
      </div>`);
  },
});
