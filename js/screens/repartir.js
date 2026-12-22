// «Me pagaron, repartir».
import * as store from '../data/store.js';
import { html, $, $$, toast, boton, campoDinero } from '../ui/ui.js';
import { formatoPesos } from '../core/dinero.js';
import { hoy, formatoRelativo, sumarDias } from '../core/fechas.js';
import { puedesGastar, horizonteLibre, perfilInicio } from '../core/inicio.js';
import { apartadoMetas } from '../core/metas.js';
import { modulosEfectivos } from '../data/esquema.js';
import { proximoPagoTarjetas } from '../core/tarjetas.js';
import { usaEquipo } from '../core/perfil.js';
import { resumenEquipo } from '../core/equipo.js';
import { cambioEstadoMeta, progresoMeta } from '../core/metas.js';
import { ingresoPorRepartir, hayQueRepartir, pagosQueVienen, metasPorAportar, teQuedan, aLaMano, textoQueda } from '../core/repartir.js';
import { elegirCuenta } from '../ui/saldo.js';
import { ejecutar, itemsFecha } from '../modulos/registro.js';
import { hojaForm, alEnviar } from './cuentas.js';
import { cuentaPorDefecto } from './inventario.js';
import { seccionPartes, conectarPartes } from './equipo.js';

/** Aviso «¿Repartir esa plata?» después de un cobro, si hay algo que repartir. */
export function ofrecerRepartir(origen) {
  if (!hayQueRepartir(store.datos(), hoy(), origen)) return;
  // En Inicio la tarjeta «Te entraron…» ya lo ofrece.
  if (/^(#\/?(inicio)?)?$/.test(location.hash) && ingresoPorRepartir(store.datos(), hoy())) return;
  toast('¿Repartir esa plata?', { accion: { texto: 'Repartir', alTocar: () => abrirRepartir({ origen }) } });
}

// El «Puedes gastar» de Inicio (mismo cálculo); null si Inicio no muestra esa cifra.
function puedesDeInicio() {
  const d = store.datos(), h = hoy(), mods = modulosEfectivos(d.ajustes, d);
  if (!mods.has('deudas') && !mods.has('tarjetas') && perfilInicio({ explicitos: mods, ajustes: d.ajustes, negocios: d.negocios }) !== 'hogar') return null;
  const items = [...itemsFecha(d, { desde: null, hasta: h, hoy: h }), ...itemsFecha(d, { desde: sumarDias(h, 1), hasta: horizonteLibre(d, h).hasta, hoy: h })];
  return puedesGastar({ datos: d, hoy: h, items, tarjetas: proximoPagoTarjetas(d, h), apartado: apartadoMetas(d.metas, d.aportesMeta).total }).libre;
}

/** Aviso de un cobro con «Deshacer», y aparte la oferta de repartir. */
export function avisarCobro({ mensaje, deshacer, origen }) {
  toast(mensaje, { tipo: 'ok', accion: { texto: 'Deshacer', alTocar: async () => {
    try { await deshacer(); toast('Listo, se deshizo'); }
    catch { toast('No se pudo deshacer', { tipo: 'error' }); }
  } } });
  if (origen) ofrecerRepartir(origen);
}

export async function abrirRepartir({ origen = null } = {}) {
  const d = store.datos();
  const hoyF = hoy();
  origen = origen || ingresoPorRepartir(d, hoyF)?.origen;
  const r = origen && store.obtener(origen.col, origen.id);
  if (!r) { toast('No hay nada por repartir', { tipo: 'info' }); return null; }
  document.querySelectorAll('.toast').forEach((t) => t.remove()); // que no tapen la hoja
  const total = r.valor;
  const equipo = !!r.partes?.length || usaEquipo(d);
  const pagos = pagosQueVienen(d, hoyF);
  const metas = metasPorAportar(d, hoyF);
  const yaApartados = new Set(d.ajustes?.apartados || []); // en un reparto anterior: no se restan otra vez
  const enMano = aLaMano(d, hoyF); // al abrir: lo que se pague desde esta hoja sigue marcado y se resta abajo

  return hojaForm({
    titulo: 'Repartir',
    ancho: 'ancho',
    contenido: html`
      <form class="pila" novalidate>
        <div><div class="rp-total">Te entraron ${formatoPesos(total)}</div><div class="texto-2">${r.descripcion || r.nota || ''}</div></div>
        ${equipo ? html`<section class="pila pila--chica"><h3 class="seccion-titulo">Socios y equipo</h3>${seccionPartes(d, r.partes, total, { pagarYa: true })}</section>` : ''}
        ${pagos.length ? html`<section class="pila pila--chica"><h3 class="seccion-titulo">Lo que viene</h3>
          <p class="texto-3">Luka$ ya los aparta de lo que puedes gastar.</p>
          ${pagos.map((it, i) => html`<div class="rp-fila" data-pago="${i}">
            <label class="rp-marca"><input type="checkbox" ${yaApartados.has(it.clave) ? '' : 'checked'} data-apartar="${i}" aria-label="Apartar ${it.titulo}">
              <span><strong>${it.titulo}</strong><small class="texto-2">${formatoRelativo(it.fecha, hoyF)} · ${formatoPesos(it.monto)}${yaApartados.has(it.clave) ? ' · ya lo apartaste' : ''}</small></span></label>
            ${it.acciones?.length ? boton('Pagar', { variante: 'secundario', chico: true, attrs: { 'data-pagar': i } }) : ''}
          </div>`)}</section>` : ''}
        ${metas.length ? html`<section class="pila pila--chica"><h3 class="seccion-titulo">Metas</h3>
          ${metas.map((m) => campoDinero({ nombre: `meta_${m.id}`, etiqueta: `${m.emoji} ${m.nombre} (faltan ${formatoPesos(m.falta)})`, valor: m.propuesto || null }))}</section>` : ''}
        <div class="rp-pie">
          <div class="rp-queda" role="status" data-queda></div>
          <p class="texto-2" data-puedes hidden></p>
          ${boton('Listo', { tipo: 'submit', bloque: true })}
        </div>
      </form>`,
  }, (el, cerrar) => {
    const form = $('form', el);
    const partes = equipo ? conectarPartes(form, () => total) : null;
    const aportes = () => metas.map((m) => ({ m, valor: Math.max(0, Number(String(form.elements[`meta_${m.id}`].value).replace(/\D/g, '')) || 0) }));
    const pintarQueda = () => {
      const deOtros = partes?.leer().valores || [], paraMetas = aportes().map((a) => a.valor);
      const marcados = new Set($$('[data-apartar]', form).filter((c) => c.checked).map((c) => pagos[c.dataset.apartar]));
      const q = teQuedan(total, deOtros, [...marcados].map((it) => it.monto), paraMetas);
      // Lo que se apartó antes también sale de las cuentas, aunque aquí venga sin marcar.
      const { texto, falta } = textoQueda(q, teQuedan(enMano, deOtros, pagos.filter((it) => marcados.has(it) || yaApartados.has(it.clave)).map((it) => it.monto), paraMetas), total);
      const caja = $('[data-queda]', form);
      caja.textContent = texto;
      caja.classList.toggle('rp-queda--falta', falta);
      caja.classList.toggle('rp-queda--larga', q < 0);
      const libre = q >= 0 ? puedesDeInicio() : null;
      // Así quedará Inicio al tocar «Listo»: sin lo que va a las metas ni lo que se paga ya al equipo.
      const puedes = libre === null ? 0 : libre + teQuedan(0, paraMetas, (partes?.leer().filas || []).filter((f) => f.ya).map((f) => f.valor));
      const linea = $('[data-puedes]', form);
      linea.hidden = !(puedes > 0 && puedes !== q);
      linea.textContent = linea.hidden ? '' : `Con lo que ya tenías puedes gastar ${formatoPesos(puedes)}`;
      return q;
    };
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
      const q = pintarQueda();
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
        hechos.push(['aportesMeta', (await store.crear('aportesMeta', { metaId: m.id, valor, fecha: hoy(), nota: 'Al repartir' })).id]);
        const meta = store.obtener('metas', m.id);
        const cambio = cambioEstadoMeta(meta, progresoMeta(meta, store.datos().aportesMeta, null, hoy()).cumplida, hoy());
        if (cambio) {
          metasAntes.push([m.id, { estado: meta.estado, fechaCumplida: meta.fechaCumplida ?? null, celebrada: meta.celebrada ?? false }]);
          await store.actualizar('metas', m.id, cambio.cambios);
        }
      }
      const apartadosAntes = store.ajustes().apartados || [];
      const apartados = [...new Set([...apartadosAntes, ...$$('[data-apartar]', form).filter((c) => c.checked).map((c) => pagos[c.dataset.apartar].clave)])].slice(-60);
      await store.guardarAjustes({ apartados, repartidos: [...(store.ajustes().repartidos || []).filter((x) => x !== origen.id), origen.id].slice(-60) });
      toast(q >= 0 ? `Repartido. Te sobran ${formatoPesos(q)}` : 'Repartido', { tipo: 'ok', accion: { texto: 'Deshacer', alTocar: async () => {
        try {
          for (const [col, id] of hechos) await store.borrar(col, id);
          for (const [id, antes] of metasAntes) await store.actualizar('metas', id, antes);
          if (cambiaron) await store.actualizar(origen.col, origen.id, { partes: previas });
          await store.guardarAjustes({ apartados: apartadosAntes, repartidos: (store.ajustes().repartidos || []).filter((x) => x !== origen.id) });
          toast('Listo, se deshizo');
        } catch { toast('No se pudo deshacer', { tipo: 'error' }); }
      } } });
      cerrar(origen.id);
    });
  });
}
