// Módulo «Motivación» (pieza M): racha y nivel, resumen del lunes, logros. Siempre activo y oculto.
import { registrarModulo } from './registro.js';
import * as store from '../data/store.js';
import * as registro from './registro.js';
import { html, icono, toast } from '../ui/ui.js';
import { ir } from '../ui/router.js';
import { hoy, diaSemana, sumarDias } from '../core/fechas.js';
import { calcularRacha } from '../core/racha.js';
import { calcularXP, nivelDe, NIVELES } from '../core/niveles.js';
import { LOGROS_BASE, evaluarLogros } from '../core/logros.js';
import { semanaDe } from '../core/resumen.js';
import { resumenDeSemana, tarjetaResumen } from '../screens/resumen.js';
import { celebrarLogro } from '../screens/logros.js';
import { ayuda } from '../ui/ayuda.js';

const dias = (n) => `${n} ${n === 1 ? 'día' : 'días'}`;

let temporizador = null;
let primera = true;
let evaluando = false;

async function evaluar() {
  if (evaluando || !store.listo()) return;
  evaluando = true;
  try {
    const h = hoy();
    const defs = registro.definicionesLogros();
    const nuevos = evaluarLogros(defs, store.datos(), h);
    for (const id of nuevos) await store.fijar('logros', id, { fecha: h });
    if (primera && nuevos.length > 1) {
      // Quien viene de v1 con historia: un solo aviso, no una fiesta por medalla.
      toast(`Desbloqueaste ${nuevos.length} logros`, { tipo: 'ok', accion: { texto: 'Verlos', alTocar: () => ir('logros') } });
    } else {
      for (const id of nuevos) {
        const def = defs.find((x) => x.id === id);
        if (def) { celebrarLogro(def); await new Promise((r) => setTimeout(r, 2800)); }
      }
    }
    primera = false;
  } catch (e) {
    console.error('Logros:', e?.message);
  } finally {
    evaluando = false;
  }
}

registrarModulo({
  id: 'motivacion',
  nombre: 'Motivación',
  emoji: '🏅',
  descripcion: 'Racha, nivel, logros y resumen semanal',
  orden: 80,
  siempre: true,
  oculto: true,
  enlaces: [
    { texto: 'Logros', emoji: '🏅', ruta: 'logros' },
    { texto: 'Resumen semanal', emoji: '🗓️', ruta: 'resumen' },
  ],
  logros: LOGROS_BASE,
  bloques: [
    {
      id: 'resumen-lunes', orden: 5,
      pintar: ({ datos, hoy: h }) => {
        if (diaSemana(h) !== 1) return null; // solo los lunes
        const semana = semanaDe(sumarDias(h, -7));
        const r = resumenDeSemana(datos, semana.desde);
        if (!r.entro && !r.salio) return null;
        return html`
          <section class="pila pila--chica" aria-label="Resumen de la semana pasada">
            <h2 class="seccion-titulo">Tu semana pasada</h2>
            ${tarjetaResumen(r, semana, datos.categorias || [])}
            <a class="btn btn--secundario btn--bloque" href="#/resumen?semana=${semana.desde}">Ver resumen</a>
          </section>`;
      },
    },
    {
      id: 'racha-nivel', orden: 40,
      pintar: ({ datos, hoy: h }) => {
        const racha = calcularRacha((datos.actividad || []).map((a) => a.id), h);
        const xp = calcularXP(datos);
        const n = nivelDe(xp);
        const sig = n.hasta === null ? null : NIVELES[n.nivel];
        const pct = Math.round(n.progreso * 100);
        return html`
          <section class="tarjeta mo-racha-nivel" aria-label="Racha y nivel">
            <div class="mo-racha ${racha.actual > 0 ? 'mo-racha--viva' : ''}">
              <span class="mo-racha__llama">${icono('fuego', { tam: 28 })}</span>
              <div>
                ${racha.actual > 0
                  ? html`<div class="negrita">${dias(racha.actual)} ${racha.actual === 1 ? 'seguido' : 'seguidos'} ${ayuda('racha')}</div>
                         <div class="texto-2 mo-pequeno">${racha.hoyRegistrado ? '¡Hoy ya cuenta!' : 'Registra algo hoy para mantenerla'} · Récord ${racha.record}</div>`
                  : html`<div class="negrita">Empieza tu racha ${ayuda('racha')}</div>
                         <div class="texto-2 mo-pequeno">Registra algo hoy${racha.record ? ` · Récord ${racha.record}` : ''}</div>`}
              </div>
            </div>
            <div class="mo-nivel-mini">
              <div class="mo-nivel-mini__fila"><span>${n.emoji} Nivel ${n.nivel} · ${n.nombre}</span><span class="texto-2">${xp} XP ${ayuda('xp')}</span></div>
              <div class="mo-barra" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span style="width:${pct}%"></span></div>
              <div class="texto-2 mo-pequeno">${sig ? `Te faltan ${n.hasta - xp} XP para ${sig[1]}` : '¡Llegaste al nivel más alto!'} · <a href="#/logros">Ver logros</a></div>
            </div>
          </section>`;
      },
    },
  ],
  iniciar: () => {
    store.suscribir(({ col, tipo }) => {
      if (tipo !== 'crear' && tipo !== 'actualizar') return; // lo que llega de otro celular o computador ('remoto') no se celebra
      if (col === 'logros' || col === 'historial') return;
      clearTimeout(temporizador);
      temporizador = setTimeout(evaluar, 1500);
    });
  },
});
