// Luka$ — pantalla de inicio (pieza 4): capital, cobros de hoy, pagos que vencen, racha y botón Registrar.
import { registrarPantalla, ir } from '../ui/router.js';
import { html, montar, delegar, boton, cifra, etiqueta, fila, listaVacia, icono, toast, avatar } from '../ui/ui.js';
import * as store from '../data/store.js';
import { hoy, horaBogota, formatoRelativo } from '../core/fechas.js';
import { formatoPesos } from '../core/dinero.js';
import { capitalTotal } from '../core/capital.js';
import { cobrosDeHoy, proximosCobros } from '../core/prestamos.js';
import { calcularRacha } from '../core/racha.js';

const EMOJI_CUENTA = { efectivo: '💵', nequi: '📱', nubank: '💜', banco: '🏦', inversion: '📈', otra: '👛' };

// Las pantallas de la pieza 5 se cargan al usarlas: si faltan, la app avisa y sigue.
async function de(archivo) {
  try { return await import(`./${archivo}.js`); } catch (e) {
    console.error('No se pudo cargar', archivo, e?.message);
    toast('Esta función aún no está disponible', { tipo: 'error' });
    return null;
  }
}

function dias(n) { return `${n} ${n === 1 ? 'día' : 'días'}`; }

function tarjetaCapital(cap, d) {
  const archivadas = new Set(d.cuentas.filter((c) => c.archivada).map((c) => c.id));
  return html`
    <section class="tarjeta tarjeta--luka" aria-label="Capital total">
      <div class="capital__etiqueta">Capital total</div>
      <div style="margin-top:6px">${cifra(cap.total, { tam: 'xl' })}</div>
      <details class="detalles">
        <summary>Ver desglose</summary>
        <div class="detalles__cuerpo">
          ${cap.cuentas.detalle.map((c) => html`
            <div class="desglose"><span>${EMOJI_CUENTA[c.tipo] || '👛'} ${c.nombre}${archivadas.has(c.id) ? ' (archivada)' : ''}</span><span>${formatoPesos(c.saldo)}</span></div>`)}
          <div class="desglose"><span><strong>Total en cuentas</strong></span><strong>${formatoPesos(cap.cuentas.total)}</strong></div>
          ${cap.inversiones ? html`<div class="desglose"><span>De ese total, en inversiones</span><span>${formatoPesos(cap.inversiones)}</span></div>` : ''}
          <div class="desglose">
            <span>🤝 Cartera por cobrar${cap.cartera.mora ? html`<small>incluye ${formatoPesos(cap.cartera.mora)} de mora</small>` : ''}</span>
            <strong>${formatoPesos(cap.cartera.total)}</strong>
          </div>
        </div>
      </details>
    </section>`;
}

function itemCobro(it, d) {
  const { prestamo, cliente, est, tipo, sugerido, marcaHoy } = it;
  const nombre = cliente?.nombre || 'Cliente';
  const tag = tipo === 'atrasado'
    ? etiqueta(est.diasAtraso > 0 ? `Atrasado · ${dias(est.diasAtraso)}` : 'En mora', 'peligro')
    : etiqueta('Hoy', 'luka');
  let pie;
  if (marcaHoy) {
    const pago = d.pagos.find((p) => p.id === marcaHoy.pagoId);
    const esPago = marcaHoy.tipo === 'pago';
    pie = html`
      <div class="cobro__marca ${esPago ? 'cobro__marca--pago' : 'cobro__marca--nopago'}">
        <span>${esPago ? `Pagó ✓ ${formatoPesos(pago?.valor ?? 0)}` : 'No pagó'}</span>
        ${boton('Deshacer', { variante: 'texto', chico: true, attrs: { 'data-accion': 'deshacer', 'data-pago': marcaHoy.pagoId } })}
      </div>`;
  } else {
    pie = html`
      <div class="cobro__acciones">
        ${boton(`Pagó · ${formatoPesos(sugerido)}`, { icono: 'check', attrs: { 'data-accion': 'pago', 'data-id': prestamo.id } })}
        ${boton('No pagó', { variante: 'secundario', attrs: { 'data-accion': 'nopago', 'data-id': prestamo.id } })}
      </div>`;
  }
  return html`
    <div class="cobro">
      <a class="cobro__cabeza" href="#/prestamo?id=${prestamo.id}">
        ${avatar(nombre)}
        <div class="fila__cuerpo">
          <div class="fila__titulo">${nombre}</div>
          <div class="fila__sub">Debe ${formatoPesos(est.saldo)}</div>
        </div>
        <div class="fila__der">${tag}</div>
      </a>
      ${pie}
    </div>`;
}

registrarPantalla('inicio', {
  titulo: 'Inicio',
  pestaña: 'inicio',
  vivo: true,
  render(cont) {
    const d = store.datos();
    const h = hoy();
    const aj = store.ajustes();
    const racha = calcularRacha(d.actividad.map((a) => a.id), h);
    const sinCuentas = d.cuentas.filter((c) => !c.archivada).length === 0;

    if (sinCuentas && d.prestamos.length === 0) {
      montar(cont, html`
        <div class="pila pila--grande">
          <div class="vacia">
            <div class="vacia__emoji" aria-hidden="true">🌱</div>
            <div class="vacia__titulo">Empecemos por tus cuentas</div>
            <p class="vacia__texto">Crea tu primera cuenta (efectivo, Nequi, banco…) o pega la nota donde llevas tu plata y Luka$ la organiza.</p>
            <div class="pila pila--chica" style="width:100%;max-width:320px">
              ${boton('Crear mi primera cuenta', { bloque: true, attrs: { 'data-accion': 'primera-cuenta' } })}
              ${boton('Pegar mi nota', { variante: 'secundario', bloque: true, attrs: { 'data-accion': 'importar' } })}
            </div>
          </div>
        </div>`);
    } else {
      const cap = capitalTotal(d, h);
      const cobros = cobrosDeHoy(d, h);
      const prox = proximosCobros(d, h, 7);
      const porCompletar = d.prestamos.filter((p) => p.porCompletar && p.estado === 'activo').length;
      const recordar = !!aj.horaRecordatorio && horaBogota() >= aj.horaRecordatorio && !racha.hoyRegistrado;

      montar(cont, html`
        <div class="pila pila--grande">
          ${recordar ? html`
            <div class="banner banner--info" role="status">
              <span class="banner__texto"><strong>¿Ya registraste lo de hoy?</strong><br>Anota tus gastos y cobros para no perder la racha.</span>
              ${boton('Registrar', { chico: true, attrs: { 'data-accion': 'registrar' } })}
            </div>` : ''}
          ${porCompletar ? html`
            <a class="banner banner--alerta" href="#/prestamos">
              <span class="banner__texto">Tienes ${porCompletar} ${porCompletar === 1 ? 'préstamo' : 'préstamos'} por completar</span>
              ${icono('flecha', { tam: 20 })}
            </a>` : ''}

          ${tarjetaCapital(cap, d)}

          <section class="pila pila--chica" aria-label="Cobros de hoy">
            <h2 class="seccion-titulo">Cobros de hoy${cobros.length ? ` · ${cobros.length}` : ''}</h2>
            ${cobros.length
              ? html`<div class="tarjeta">${cobros.map((it) => itemCobro(it, d))}</div>`
              : html`<div class="tarjeta">${listaVacia({ icono: '🎉', titulo: 'Hoy no hay cobros', texto: 'Disfruta el día. Si alguien paga, regístralo con el botón de abajo.' })}</div>`}
          </section>

          <section class="pila pila--chica" aria-label="Pagos que vencen">
            <h2 class="seccion-titulo">Pagos que vencen</h2>
            ${prox.length
              ? html`<div class="lista">${prox.map((p) => fila({
                  avatar: (p.cliente?.nombre || '?').trim().slice(0, 1).toUpperCase(),
                  titulo: p.cliente?.nombre || 'Cliente',
                  subtitulo: `Cuota ${formatoRelativo(p.fecha, h)}`,
                  derecha: cifra(p.monto, { tam: 's' }),
                  ruta: `prestamo?id=${p.prestamo.id}`,
                }))}</div>`
              : html`<div class="tarjeta"><p class="texto-2 centro">Nada vence en los próximos 7 días.</p></div>`}
          </section>

          <section class="tarjeta racha ${racha.actual > 0 ? 'racha--viva' : ''}" aria-label="Racha">
            <div class="racha__llama">${icono('fuego', { tam: 28 })}</div>
            <div>
              ${racha.actual > 0
                ? html`<div class="negrita">${dias(racha.actual)} seguidos</div>
                       <div class="texto-2 pequeno">${racha.hoyRegistrado ? '¡Hoy ya cuenta!' : 'Registra algo hoy para mantenerla'} · Récord ${racha.record}</div>`
                : html`<div class="negrita">Empieza tu racha</div>
                       <div class="texto-2 pequeno">Registra algo hoy${racha.record ? ` · Récord ${racha.record}` : ''}</div>`}
            </div>
          </section>
        </div>
        <button type="button" class="fab" data-accion="registrar">${icono('mas', { tam: 22 })}<span>Registrar</span></button>`);
    }

    return delegar(cont, 'click', '[data-accion]', async (ev, el) => {
      const accion = el.dataset.accion;
      if (accion === 'registrar') { (await de('registrar'))?.abrirRegistrar(); return; }
      if (accion === 'importar') { ir('importar'); return; }
      if (accion === 'primera-cuenta') { (await de('cuentas'))?.abrirFormCuenta(); return; }
      if (el.disabled) return;
      el.disabled = true; // evita doble toque mientras se guarda
      try {
        if (accion === 'pago') await (await de('prestamo-acciones'))?.pagoRapido(el.dataset.id);
        else if (accion === 'nopago') await (await de('prestamo-acciones'))?.noPago(el.dataset.id);
        else if (accion === 'deshacer') { await store.borrar('pagos', el.dataset.pago); toast('Listo, se deshizo'); }
      } catch (e) {
        console.error('Acción de inicio:', e?.message);
        toast('No se pudo guardar. Intenta de nuevo', { tipo: 'error' });
      } finally {
        el.disabled = false;
      }
    });
  },
});
