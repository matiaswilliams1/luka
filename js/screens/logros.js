// Luka$ — pantalla «Logros» y celebración al desbloquear (pieza M).
import { registrarPantalla } from '../ui/router.js';
import { html, montar, celebrar, toast } from '../ui/ui.js';
import * as store from '../data/store.js';
import * as registro from '../modulos/registro.js';
import { modulosEfectivos } from '../data/esquema.js';
import { calcularXP, nivelDe, NIVELES } from '../core/niveles.js';
import { formatoCorto, hoy } from '../core/fechas.js';
import { calcularRacha } from '../core/racha.js';
import { perfilInicio, mostrarRacha } from '../core/inicio.js';
import { ayuda } from '../ui/ayuda.js';

// Medallas que solo tienen sentido si la persona tiene lo que miden (una ganada siempre se ve).
const REQUIERE = { 'tarjeta-total': (d) => (d.tarjetas || []).some((t) => !t.deleted) };
export const medallaAplica = (x, d, ganada) => ganada || !REQUIERE[x.id] || REQUIERE[x.id](d);

const reducido = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Tarjeta con medalla que aparece y rebota (1,2 s) + confeti + vibración. Con movimiento reducido, solo el aviso.
export function celebrarLogro(def) {
  celebrar(`¡${def.nombre}!`);
  try { navigator.vibrate?.([20, 40, 20]); } catch { /* sin vibración */ }
  if (reducido()) return;
  const caja = document.createElement('div');
  caja.className = 'mo-celebra';
  caja.setAttribute('aria-hidden', 'true');
  const medalla = document.createElement('div');
  medalla.className = 'mo-medalla';
  const e = document.createElement('div'); e.className = 'mo-medalla__emoji'; e.textContent = def.emoji || '🏅';
  const t = document.createElement('div'); t.className = 'mo-medalla__titulo'; t.textContent = def.nombre;
  const d = document.createElement('div'); d.className = 'mo-medalla__texto'; d.textContent = def.descripcion || '';
  medalla.append(e, t, d);
  caja.append(medalla);
  document.body.append(caja);
  setTimeout(() => caja.remove(), 2600);
}

export function tarjetaNivel(datos) {
  const xp = calcularXP(datos);
  const n = nivelDe(xp);
  const sig = n.hasta === null ? null : NIVELES[n.nivel];
  return html`
    <section class="tarjeta mo-nivel" aria-label="Tu nivel">
      <div class="mo-nivel__emoji" aria-hidden="true">${n.emoji}</div>
      <div class="mo-nivel__cuerpo">
        <div class="mo-nivel__nombre">Vas en «${n.nombre}» ${ayuda('nivel')}</div>
        <div class="mo-nivel__xp">${xp} puntos ${ayuda('xp')}</div>
        <div class="texto-2 mo-pequeno">Los puntos son un premio por tu constancia: no valen plata, solo te animan a seguir.</div>
        <div class="mo-barra" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(n.progreso * 100)}"><span style="width:${Math.round(n.progreso * 100)}%"></span></div>
        <div class="texto-2 mo-pequeno">${sig ? `Te faltan ${n.hasta - xp} puntos para «${sig[1]}» ${sig[2]}` : '¡Llegaste al nivel más alto!'}</div>
      </div>
    </section>`;
}

registrarPantalla('logros', {
  titulo: 'Logros',
  atras: 'mas',
  vivo: true,
  render(cont) {
    const d = store.datos();
    const ganados = new Map((d.logros || []).map((l) => [l.id, l]));
    // Solo medallas de módulos prendidos; una ya ganada siempre se ve.
    const elegidos = modulosEfectivos(d.ajustes, d);
    const defs = registro.modulos()
      .flatMap((m) => (m.logros || []).map((x) => ({ x, ok: m.siempre || elegidos.has(m.id) })))
      .filter(({ x, ok }) => medallaAplica(x, d, ganados.has(x.id)) && (ganados.has(x.id) || (x.modulo ? elegidos.has(x.modulo) : ok)))
      .map(({ x }) => x);
    const obtenidos = defs.filter((x) => ganados.has(x.id)).length;
    const racha = calcularRacha((d.actividad || []).map((a) => a.id), hoy());
    const perfil = perfilInicio({ explicitos: elegidos, ajustes: d.ajustes, negocios: d.negocios });
    montar(cont, html`
      <div class="pila pila--grande">
        <section class="tarjeta" aria-label="Tu racha">
          <div class="fila__titulo">🔥 ${racha.actual} ${racha.actual === 1 ? 'día seguido' : 'días seguidos'}</div>
          <div class="texto-2">Tu mejor racha: ${racha.record} ${(racha.record) === 1 ? 'día' : 'días'}</div>
          <label class="fila in-interruptor"><input type="checkbox" role="switch" data-racha-inicio ${mostrarRacha(d.ajustes, perfil) ? 'checked' : ''}> <span>Mostrar la racha en Inicio</span></label>
        </section>
        ${tarjetaNivel(d)}
        <section class="pila pila--chica" aria-label="Medallas">
          <h2 class="seccion-titulo">Medallas · ${obtenidos} de ${defs.length}</h2>
          <div class="mo-medallas">
            ${defs.map((x) => {
              const g = ganados.get(x.id);
              return html`
                <div class="mo-logro ${g ? 'mo-logro--ganado' : 'mo-logro--bloqueado'}">
                  <div class="mo-logro__emoji" aria-hidden="true">${x.emoji}</div>
                  <div class="mo-logro__nombre">${x.nombre}</div>
                  <div class="mo-logro__texto">${g ? `Desde el ${formatoCorto(g.fecha)}` : x.descripcion}</div>
                </div>`;
            })}
          </div>
        </section>
        <p class="texto-3 centro mo-pequeno">Cada día que registras suma 10 puntos, cada registro 2 y cada medalla 50.</p>
      </div>`);
    const onCambio = async (ev) => {
      if (!ev.target?.matches?.('[data-racha-inicio]')) return;
      try { await store.guardarAjustes({ rachaEnInicio: ev.target.checked }); toast('Listo'); }
      catch (e) { console.error('Racha en Inicio:', e?.message); toast('No se pudo guardar', { tipo: 'error' }); }
    };
    cont.addEventListener('change', onCambio);
    return () => cont.removeEventListener('change', onCambio);
  },
});
