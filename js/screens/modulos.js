// Ajustes › Mis módulos: interruptores para mostrar solo lo que el usuario usa.
import * as store from '../data/store.js';
import { MODULOS_ACTIVABLES, modulosEfectivos } from '../data/esquema.js';
import { modulo } from '../modulos/registro.js';
import { registrarPantalla } from '../ui/router.js';
import { perfilesDe, nombresPerfiles } from '../core/perfil.js';
import { html, delegar, montar, confirmar, toast } from '../ui/ui.js';

// Texto de respaldo por si un módulo no cargó: así la pantalla nunca queda vacía.
const CATALOGO = {
  prestamos: ['🤝', 'Préstamos', 'Presta plata y cobra cuotas con mora y renovaciones; te muestra cuánto gana cada préstamo de verdad', ['prestamos']],
  compraventa: ['🛒', 'Compraventa', 'Compra y vende productos: inventario, ganancia por venta y ventas a crédito', ['productos', 'movInventario']],
  servicios: ['💼', 'Servicios', 'Cobra lo que haces (asesorías, consultas, trabajos) y lleva lo que te deben', ['serviciosPrestados', 'servicios']],
  comisiones: ['🤑', 'Comisiones', 'Anota lo que ganas por referir o intermediar y cóbralo con un toque', ['comisiones']],
  deudas: ['🧾', 'Mis deudas', 'Lo que tú debes: cuotas, saldo y cuál conviene pagar primero', ['deudas']],
  tarjetas: ['💳', 'Tarjetas de crédito', 'Cupo, fecha de corte, pago mínimo y cuánto te cuestan los intereses', ['tarjetas', 'comprasTarjeta']],
  metas: ['🎯', 'Metas de ahorro', 'Ahorra para algo concreto y mira cuánto te falta cada semana', ['metas']],
};

const info = (id) => {
  const [emoji, nombre, descripcion, colecciones] = CATALOGO[id];
  const def = modulo(id);
  return { id, emoji: def?.emoji || emoji, nombre: def?.nombre || nombre, descripcion: def?.descripcion || descripcion, colecciones };
};

registrarPantalla('modulos', {
  titulo: 'Mis módulos',
  pestaña: 'mas',
  atras: 'mas',
  render(cont) {
    const d = store.datos();
    const activos = modulosEfectivos(d.ajustes, d);
    const perfil = nombresPerfiles(perfilesDe(d.ajustes));
    montar(cont, html`
      <div class="pila pila--grande">
        ${perfil ? html`<div class="tarjeta"><div class="negrita">Tu perfil: ${perfil}</div><p class="texto-2 pequeno">Así cambia la app: tus categorías salen primero al anotar y tu Inicio muestra lo de tu oficio.</p></div>` : ''}
        <p class="texto-2">Muestra solo lo que usas: Luka$ muestra únicamente esas secciones en el menú, en «+ Anotar» y en el inicio. Ocultar un módulo no borra nada.</p>
        <div class="lista">
          ${MODULOS_ACTIVABLES.map((id) => {
            const m = info(id);
            const on = activos.has(id);
            return html`
              <div class="n-modulo">
                <span class="fila__avatar" aria-hidden="true">${m.emoji}</span>
                <div class="fila__cuerpo n-modulo__texto">
                  <div class="fila__titulo">${m.nombre}</div>
                  <div class="n-modulo__desc">${m.descripcion}</div>
                  ${id === 'prestamos' && on && activos.has('compraventa') ? html`<div class="n-modulo__desc">Sigue activo porque Compraventa lo usa para las ventas a crédito.</div>` : ''}
                </div>
                <button type="button" class="n-switch" role="switch" aria-checked="${on ? 'true' : 'false'}" aria-label="${m.nombre}" data-modulo="${id}"><span class="n-switch__bola"></span></button>
              </div>`;
          })}
        </div>
        <p class="campo__ayuda">Siempre tienes cuentas, gastos, ingresos y gastos fijos.</p>
      </div>`);

    return delegar(cont, 'click', '[data-modulo]', async (ev, el) => {
      if (el.disabled) return;
      el.disabled = true;
      try {
        const id = el.dataset.modulo;
        const datos = store.datos();
        const actuales = modulosEfectivos(datos.ajustes, datos);
        const prender = !actuales.has(id);
        const m = info(id);
        if (!prender && m.colecciones.some((c) => (datos[c] || []).length > 0)) {
          const ok = await confirmar({
            titulo: `¿Ocultar ${m.nombre}?`,
            mensaje: `Tus datos de ${m.nombre} no se borran: solo se ocultan. Lo que te deben y lo que debes sigue contando en tu patrimonio.`,
            aceptar: 'Ocultar',
          });
          if (!ok) return;
        }
        const modulos = Object.fromEntries(MODULOS_ACTIVABLES.map((k) => [k, actuales.has(k)]));
        modulos[id] = prender;
        await store.guardarAjustes({ modulos });
        toast(prender ? `${m.nombre} activado` : `${m.nombre} oculto`, { tipo: 'ok' });
      } catch (e) {
        console.error('Mis módulos:', e?.message);
        toast('No se pudo guardar. Intenta de nuevo', { tipo: 'error' });
      } finally {
        el.disabled = false;
      }
    });
  },
});
