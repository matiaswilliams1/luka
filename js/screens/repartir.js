// «Me pagaron, repartir».
import * as store from '../data/store.js';
import { html, $, $$, toast, boton, campoDinero } from '../ui/ui.js';
import { formatoPesos, formatoMiles, revisarPesos } from '../core/dinero.js';
import { hoy, formatoRelativo } from '../core/fechas.js';
import { cifraLibre, sinSaldo, nombrePago } from '../core/inicio.js';
import { usaEquipo } from '../core/perfil.js';
import { resumenEquipo } from '../core/equipo.js';
import { cambioEstadoMeta, progresoMeta } from '../core/metas.js';
import { ingresoPorRepartir, hayQueRepartir, pagosQueVienen, metasPorAportar, comoQueda, proponerMetas, textoDespues } from '../core/repartir.js';
import { elegirCuenta } from '../ui/saldo.js';
import { ejecutar, itemsFecha } from '../modulos/registro.js';
import { hojaForm, alEnviar } from './cuentas.js';
import { cuentaPorDefecto } from './inventario.js';
import { seccionPartes, conectarPartes } from './equipo.js';

/** Aviso «¿Apartar esa plata para pagos y metas?» después de un cobro, si hay algo que repartir. */
export function ofrecerRepartir(origen) {
  if (!hayQueRepartir(store.datos(), hoy(), origen)) return;
  // Con equipo, la tarjeta «Te entraron…» de Inicio ya lo ofrece.
  if (usaEquipo(store.datos()) && /^(#\/?(inicio)?)?$/.test(location.hash) && ingresoPorRepartir(store.datos(), hoy())) return;
  toast('¿Apartar esa plata para pagos y metas?', { cede: true, accion: { texto: 'Apartar', alTocar: () => abrirRepartir({ origen }) } });
}

/** Aviso de un cobro con «Deshacer», y aparte la oferta de repartir. */
export function avisarCobro({ mensaje, deshacer, origen, enlace }) {
  toast(mensaje, { tipo: 'ok', enlace, accion: { texto: 'Deshacer', alTocar: async () => {
    try { await deshacer(); toast('Listo, se deshizo'); }
    catch { toast('No se pudo deshacer', { tipo: 'error' }); }
  } } });
  if (origen && !enlace) ofrecerRepartir(origen); // el aviso al cliente manda
}

export async function abrirRepartir({ origen = null } = {}) {
  const d = store.datos();
  const hoyF = hoy();
  origen = origen || ingresoPorRepartir(d, hoyF)?.origen;
  const r = origen && store.obtener(origen.col, origen.id);
  if (!r) { toast('No hay nada por apartar', { tipo: 'info' }); return null; }
  document.querySelectorAll('.toast').forEach((t) => t.remove()); // que no tapen la hoja
  const total = r.valor;
  const equipo = !!r.partes?.length || usaEquipo(d);
  const pagos = pagosQueVienen(d, hoyF);
  const metas = proponerMetas(metasPorAportar(d, hoyF), sinSaldo(d).length ? 0 : cifraLibre(d, hoyF, itemsFecha).libre);

  return hojaForm({
    titulo: 'Apartar para pagos y metas',
    ancho: 'ancho',
    contenido: html`
      <form class="pila" novalidate>
        <div><div class="rp-total">Te entraron ${formatoPesos(total)}</div><div class="texto-2">${r.descripcion || r.nota || ''}</div></div>
        ${equipo ? html`<section class="pila pila--chica"><h3 class="seccion-titulo">Socios y equipo</h3>${seccionPartes(d, r.partes, total, { pagarYa: true })}</section>` : ''}
        ${pagos.length ? html`<section class="pila pila--chica"><h3 class="seccion-titulo">Lo que viene</h3>
          <p class="texto-3">Ya van descontados en la cifra de abajo.</p>
          ${pagos.map((it, i) => html`<div class="rp-fila" data-pago="${i}">
            <div class="rp-marca"><span><strong>${nombrePago(it)}</strong><small class="texto-2">${formatoRelativo(it.fecha, hoyF)} · ${formatoPesos(it.monto)}</small></span></div>
            ${it.acciones?.length ? boton(it.acciones[0].texto, { variante: 'secundario', chico: true, attrs: { 'data-pagar': i } }) : ''}
          </div>`)}</section>` : ''}
        ${metas.length ? html`<section class="pila pila--chica"><h3 class="seccion-titulo">Metas</h3>
          ${metas.map((m) => campoDinero({ nombre: `meta_${m.id}`, etiqueta: `${m.emoji} ${m.nombre} (faltan ${formatoPesos(m.falta)})`, valor: m.propuesto || null,
            ayuda: m.apartar ? '' : 'No baja lo que puedes gastar: esa meta no tiene marcado «Apartar de verdad».' }))}</section>` : ''}
        <div class="rp-pie">
          <div class="rp-queda" role="status" data-queda></div>
          <p class="texto-3" data-equipo hidden></p>
          ${boton('Listo', { tipo: 'submit', bloque: true })}
        </div>
      </form>`,
  }, (el, cerrar) => {
    const form = $('form', el);
    const partes = equipo ? conectarPartes(form, () => total) : null;
    const aportes = () => metas.map((m) => ({ m, valor: Math.max(0, revisarPesos(form.elements[`meta_${m.id}`].value).valor || 0) }));
    const tocadas = new Set(); // la meta que la persona escribió no se cambia sola
    const pintarQueda = () => {
      const p = partes?.leer(), datos = store.datos();
      const sinPoner = sinSaldo(datos);
      const con = (lista) => cifraLibre(comoQueda(datos, {
        origen, partes: p && !p.error ? p.partes : null, pagarYa: (p?.filas || []).filter((f) => f.ya && f.equipoId),
        aportes: lista.map((a) => ({ metaId: a.m.id, valor: a.valor })), cuentaId: r.cuentaId || cuentaPorDefecto(), hoy: hoyF,
      }), hoyF, itemsFecha);
      // Al cambiar la parte de alguien o pagar algo, lo propuesto para metas vuelve a salir de lo que queda libre.
      const solas = metasPorAportar(datos, hoyF).filter((m) => form.elements[`meta_${m.id}`] && !tocadas.has(`meta_${m.id}`));
      if (solas.length) {
        const libre = sinPoner.length ? 0 : con(aportes().filter((a) => tocadas.has(`meta_${a.m.id}`))).libre;
        for (const m of proponerMetas(solas, libre)) form.elements[`meta_${m.id}`].value = m.propuesto ? formatoMiles(m.propuesto) : '';
      }
      const L = con(aportes());
      const { texto, falta } = textoDespues(L, sinPoner);
      const caja = $('[data-queda]', form);
      caja.textContent = texto;
      caja.classList.toggle('rp-queda--falta', falta);
      caja.classList.toggle('rp-queda--larga', falta || sinPoner.length > 0 || L.libre < 0);
      const equipoDebe = L.restados.filter((x) => x.clave.startsWith('equipo:')).reduce((s, x) => s + x.monto, 0);
      const linea = $('[data-equipo]', form);
      linea.hidden = !(equipoDebe > 0) || sinPoner.length > 0;
      linea.textContent = linea.hidden ? '' : `Ya descontados ${formatoPesos(equipoDebe)} que le debes a tu equipo o socios.`;
    };
    form.addEventListener('input', (ev) => { if (ev.target.name?.startsWith('meta_')) tocadas.add(ev.target.name); }, true);
    form.addEventListener('input', pintarQueda);
    form.addEventListener('change', pintarQueda);
    form.addEventListener('partes', pintarQueda);
    pintarQueda();

    for (const b of $$('[data-pagar]', form)) {
      b.addEventListener('click', async () => {
        const it = pagos[b.dataset.pagar];
        b.disabled = true;
        const antes = JSON.stringify(pagosQueVienen(store.datos(), hoyF).map((x) => x.clave));
        try { await ejecutar(it, it.acciones[0].clave); } catch { toast('No se pudo completar. Intenta de nuevo', { tipo: 'error' }); }
        if (JSON.stringify(pagosQueVienen(store.datos(), hoyF).map((x) => x.clave)) === antes) b.disabled = false;
        else b.textContent = 'Pagado ✓';
        pintarQueda();
      });
    }

    alEnviar(form, async () => {
      const p = partes?.leer();
      if (p?.error) { toast(p.error, { tipo: 'error' }); return; }
      const porAportar = aportes().filter((a) => a.valor > 0);
      const pagarYa = (p?.filas || []).filter((f) => f.ya);
      const totalPagos = pagarYa.reduce((s, f) => s + f.valor, 0);
      let cuentaId = null;
      if (totalPagos > 0) {
        const c = r.cuentaId || cuentaPorDefecto();
        cuentaId = await elegirCuenta({ cuentaId: c, valor: totalPagos });
        if (!cuentaId) return;
      }
      const previas = r.partes; // copia antes: actualizar cambia este mismo objeto
      const cambiaron = !!p && JSON.stringify(p.partes) !== JSON.stringify(previas || []);
      if (cambiaron) await store.actualizar(origen.col, origen.id, { partes: p.partes });
      const hechos = [], metasAntes = [];
      for (const f of pagarYa) {
        const fila = resumenEquipo(store.datos()).find((x) => x.id === f.equipoId);
        const valor = Math.min(f.valor, fila.ganado + fila.esperando - fila.pagado);
        if (valor > 0) hechos.push(['pagosEquipo', (await store.crear('pagosEquipo', { equipoId: f.equipoId, nombre: fila.nombre, valor, fecha: hoy(), cuentaId, negocioId: r.negocioId || 'neg-personal', nota: '' })).id]);
      }
      for (const { m, valor } of porAportar) {
        hechos.push(['aportesMeta', (await store.crear('aportesMeta', { metaId: m.id, valor, fecha: hoy(), nota: 'Al repartir', repartoDe: origen.id })).id]);
        const meta = store.obtener('metas', m.id);
        const cambio = cambioEstadoMeta(meta, progresoMeta(meta, store.datos().aportesMeta, null, hoy()).cumplida, hoy());
        if (cambio) {
          metasAntes.push([m.id, { estado: meta.estado, fechaCumplida: meta.fechaCumplida ?? null, celebrada: meta.celebrada ?? false }]);
          await store.actualizar('metas', m.id, cambio.cambios);
        }
      }
      await store.guardarAjustes({ repartidos: [...(store.ajustes().repartidos || []).filter((x) => x !== origen.id), origen.id].slice(-60) });
      toast('Listo, quedó apartado', { tipo: 'ok', accion: { texto: 'Deshacer', alTocar: async () => {
        try {
          for (const [col, id] of hechos) await store.borrar(col, id);
          for (const [id, antes] of metasAntes) await store.actualizar('metas', id, antes);
          if (cambiaron) await store.actualizar(origen.col, origen.id, { partes: previas });
          await store.guardarAjustes({ repartidos: (store.ajustes().repartidos || []).filter((x) => x !== origen.id) });
          toast('Listo, se deshizo');
        } catch { toast('No se pudo deshacer', { tipo: 'error' }); }
      } } });
      cerrar(origen.id);
    });
  });
}
