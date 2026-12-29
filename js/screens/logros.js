// Luka$ — pantalla «Mi racha» (pieza M). La ruta y el archivo se llaman «logros» por los enlaces que ya existen.
import { registrarPantalla } from '../ui/router.js';
import { html, montar, toast, icono } from '../ui/ui.js';
import * as store from '../data/store.js';
import { modulosEfectivos } from '../data/esquema.js';
import { hoy } from '../core/fechas.js';
import { calcularRacha } from '../core/racha.js';
import { perfilInicio, mostrarRacha } from '../core/inicio.js';
import { ayuda } from '../ui/ayuda.js';

registrarPantalla('logros', {
  titulo: 'Mi racha',
  atras: 'ajustes',
  vivo: true,
  render(cont) {
    const d = store.datos();
    const racha = calcularRacha((d.actividad || []).map((a) => a.id), hoy());
    const perfil = perfilInicio({ explicitos: modulosEfectivos(d.ajustes, d), ajustes: d.ajustes, negocios: d.negocios });
    montar(cont, html`
      <div class="pila pila--grande">
        <section class="tarjeta" aria-label="Tu racha">
          <div class="hilera">${icono('racha', { tam: 32 })}<span class="cifra cifra--xl">${racha.actual}</span><span class="fila__titulo">${racha.actual === 1 ? 'día seguido' : 'días seguidos'}</span> ${ayuda('racha')}</div>
          <div class="texto-2">Tu mejor racha: ${racha.record} ${racha.record === 1 ? 'día' : 'días'}</div>
          <label class="hilera in-interruptor"><input type="checkbox" role="switch" data-racha-inicio ${mostrarRacha(d.ajustes, perfil) ? 'checked' : ''}> <span>Mostrar la racha en Inicio</span></label>
        </section>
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
