// Módulo «Metas de ahorro» (pieza M).
import { registrarModulo } from './registro.js';
import * as store from '../data/store.js';
import { html } from '../ui/ui.js';
import { hoy } from '../core/fechas.js';
import { formatoPesos } from '../core/dinero.js';
import { metaParaInicio } from '../core/metas.js';
import { abrirMovimiento } from '../screens/registrar.js';
import { abrirAporte, abrirFormMeta, barraMeta, progresoDe, textoRitmo, marcarCumplidas } from '../screens/metas.js';

let temporizador = null;

registrarModulo({
  id: 'metas',
  nombre: 'Metas de ahorro',
  emoji: '🎯',
  descripcion: 'Ahorra para algo concreto y mira cuánto te falta cada semana',
  orden: 70,
  pestana: { id: 'metas', texto: 'Metas', icono: 'metas', ruta: 'metas' },
  registrar: [{
    clave: 'aporte-meta', emoji: '🎯', texto: 'Aporte a meta',
    abrir: () => {
      const activas = (store.datos().metas || []).filter((m) => m.estado === 'activa');
      if (activas.some((m) => !m.cuentaId)) return abrirAporte();
      // La meta atada a una cuenta avanza con su saldo: ahorrar ahí es pasarle plata a esa cuenta.
      return activas.length ? abrirMovimiento({ tipo: 'transferencia', destinoId: activas[0].cuentaId, titulo: `Ahorro: ${activas[0].nombre}` }) : abrirFormMeta();
    },
  }],
  bloques: [{
    id: 'meta-destacada', orden: 50,
    pintar: ({ datos, hoy: h }) => {
      const m = metaParaInicio(datos.metas || [], (x) => progresoDe(x, datos, h));
      if (!m) return null;
      const p = progresoDe(m, datos, h);
      return html`
        <section class="pila pila--chica" aria-label="Meta destacada">
          <h2 class="seccion-titulo">Mi meta</h2>
          <a class="tarjeta tarjeta--tocable mo-meta" href="#/meta?id=${m.id}">
            <div class="mo-meta__cabeza"><span class="mo-meta__emoji" aria-hidden="true">${m.emoji || '🎯'}</span><div class="mo-meta__titulo">${m.nombre}</div></div>
            ${barraMeta(p)}
            <div class="mo-meta__cifras"><span>${formatoPesos(p.ahorrado)}</span><span class="texto-2">de ${formatoPesos(m.objetivo)}</span></div>
            <div class="texto-2 mo-pequeno">${textoRitmo(p)}</div>
          </a>
        </section>`;
    },
  }],
  // Marca como cumplida la meta que llega al objetivo, aunque dependa del saldo de una cuenta.
  iniciar: () => {
    store.suscribir(({ col, tipo }) => {
      if (tipo !== 'crear' && tipo !== 'actualizar' && tipo !== 'borrar') return;
      if (col === 'historial' || col === 'actividad') return;
      clearTimeout(temporizador);
      temporizador = setTimeout(() => { marcarCumplidas().catch((e) => console.error('Metas:', e?.message)); }, 1000);
    });
  },
});
