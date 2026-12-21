// Luka$ — inicio genérico por bloques: patrimonio neto, Hoy, próximos 7 días y los bloques de los módulos activos.
import { registrarPantalla, ir, repintar } from '../ui/router.js';
import { html, montar, delegar, boton, cifra, etiqueta, fila, listaVacia, icono, toast } from '../ui/ui.js';
import * as store from '../data/store.js';
import * as sync from '../data/sync.js';
import { estadoGuia, MODULOS_ACTIVABLES, modulosEfectivos } from '../data/esquema.js';
import { hoy, horaBogota, formatoRelativo, sumarDias, diasEntre } from '../core/fechas.js';
import { formatoPesos } from '../core/dinero.js';
import { patrimonioNeto } from '../core/capital.js';
import { calcularRacha } from '../core/racha.js';
import { activos as modulosActivos, bloquesInicio, itemsFecha, aportesPatrimonio, ejecutar } from '../modulos/registro.js';

// El botón «?» es de otra pieza: si no está, el inicio funciona igual.
const { ayuda } = await import('../ui/ayuda.js').catch(() => ({ ayuda: () => '' }));

const EMOJI_CUENTA = { efectivo: '💵', nequi: '📱', nubank: '💜', banco: '🏦', inversion: '📈', otra: '👛' };
const dias = (n) => `${n} ${n === 1 ? 'día' : 'días'}`;
let escribiendoHistorial = false;

// Las pantallas se cargan al usarlas: si falta una, la app avisa y sigue.
async function de(archivo) {
  try { return await import(`./${archivo}.js`); } catch (e) {
    console.error('No se pudo cargar', archivo, e?.message);
    toast('Esta función aún no está disponible', { tipo: 'error' });
    return null;
  }
}

// La guía de un aparato nuevo en modo Google espera a que termine la primera sincronización (si no, se vería vacía por error).
const puedeMostrarGuia = () => localStorage.getItem('luka.modo') === 'local' || ['sincronizado', 'pendiente'].includes(sync.estado().tipo);

const todosLosModulos = (d) => { const e = modulosEfectivos(d.ajustes, d); return Object.fromEntries(MODULOS_ACTIVABLES.map((k) => [k, e.has(k)])); };

function lineaPatrimonio(l) {
  const cuerpo = html`<span>${l.emoji} ${l.texto}${l.ayuda ? ayuda(l.ayuda) : ''}</span><strong>${formatoPesos(l.valor)}</strong>`;
  const detalle = l.detalle?.length ? html`<div class="n-patrimonio__cuentas">${l.detalle.map((c) => html`
    <div class="desglose"><span>${EMOJI_CUENTA[c.tipo] || '👛'} ${c.nombre}</span><span>${formatoPesos(c.saldo)}</span></div>`)}</div>` : '';
  return html`${l.ruta ? html`<a class="desglose n-patrimonio__linea" href="#/${l.ruta}">${cuerpo}</a>` : html`<div class="desglose">${cuerpo}</div>`}${detalle}`;
}

function tarjetaPatrimonio(p) {
  return html`
    <section class="tarjeta tarjeta--luka n-patrimonio" aria-label="Patrimonio neto">
      <div class="capital__etiqueta">Patrimonio neto ${ayuda('patrimonio')}</div>
      <div class="n-patrimonio__cifra">${cifra(p.neto, { tam: 'xl' })}</div>
      <div class="n-patrimonio__dos">
        <div><span class="n-patrimonio__rotulo">Lo que tienes ${ayuda('lo-que-tienes')}</span><strong>${formatoPesos(p.tienes.total)}</strong></div>
        <div><span class="n-patrimonio__rotulo">Lo que debes ${ayuda('lo-que-debes')}</span><strong>${formatoPesos(p.debes.total)}</strong></div>
      </div>
      <details class="detalles">
        <summary>Ver desglose</summary>
        <div class="detalles__cuerpo">
          <div class="n-patrimonio__grupo">Lo que tienes</div>
          ${p.tienes.lineas.map(lineaPatrimonio)}
          <div class="n-patrimonio__grupo">Lo que debes</div>
          ${p.debes.lineas.length ? p.debes.lineas.map(lineaPatrimonio) : html`<div class="desglose"><span>Nada por ahora 🎉</span></div>`}
        </div>
      </details>
    </section>`;
}

// Dos cifras claras arriba: plata en cuentas (sin tarjetas) y lo que te deben en total.
const POR_COBRAR = ['prestamos', 'ventas-credito', 'servicios', 'comisiones'];
function tarjetaTuPlata(p, activos) {
  const disponible = p.tienes.lineas.find((l) => l.id === 'cuentas')?.valor || 0;
  const teDeben = p.tienes.lineas.filter((l) => POR_COBRAR.includes(l.id)).reduce((s, l) => s + (l.valor || 0), 0);
  const mostrarDeben = teDeben > 0 || ['prestamos', 'compraventa', 'servicios', 'comisiones'].some((m) => activos.has(m));
  return html`
    <section class="tarjeta" aria-label="Tu plata hoy">
      <div class="rejilla-2">
        <div><div class="texto-2">Disponible hoy ${ayuda('disponible-hoy')}</div>${cifra(disponible, { tam: 'l' })}</div>
        ${mostrarDeben ? html`<div><div class="texto-2">Te deben en total ${ayuda('te-deben')}</div>${cifra(teDeben, { tam: 'l' })}</div>` : ''}
      </div>
    </section>`;
}

function itemHoy(it, h) {
  const etiq = it.vencido ? etiqueta(`Atrasado · ${dias(Math.max(1, it.diasAtraso || diasEntre(it.fecha, h)))}`, 'peligro') : etiqueta('Hoy', 'luka');
  const cabeza = html`
    <span class="n-item__emoji" aria-hidden="true">${it.tipo === 'cobro' ? '💰' : '💸'}</span>
    <div class="fila__cuerpo">
      <div class="fila__titulo">${it.titulo}</div>
      <div class="fila__sub">${it.detalle || (it.tipo === 'cobro' ? 'Te lo deben' : 'Lo debes pagar')}</div>
    </div>
    <div class="fila__der">${cifra(it.monto, { tam: 's' })}${it.marca ? '' : etiq}</div>`;
  let pie = '';
  if (it.marca) {
    pie = html`
      <div class="cobro__marca ${it.marca.tono === 'ok' ? 'cobro__marca--pago' : 'cobro__marca--nopago'}">
        <span>${it.marca.texto}</span>
        ${boton('Deshacer', { variante: 'texto', chico: true, attrs: { 'data-accion': 'hoy', 'data-item': it.clave, 'data-hoy': it.marca.deshacer } })}
        ${it.marca.editar ? boton('Editar', { variante: 'texto', chico: true, attrs: { 'data-accion': 'hoy', 'data-item': it.clave, 'data-hoy': it.marca.editar } }) : ''}
      </div>`;
  } else if (it.acciones?.length) {
    pie = html`<div class="cobro__acciones">${it.acciones.map((a) => boton(a.texto, {
      variante: a.variante || 'primario', icono: a.clave === 'hecho' || a.clave === 'pago' ? 'check' : undefined,
      attrs: { 'data-accion': 'hoy', 'data-item': it.clave, 'data-hoy': a.clave },
    }))}</div>`;
  }
  return html`
    <div class="cobro n-item ${it.vencido ? 'n-item--vencido' : ''}">
      ${it.ruta ? html`<a class="cobro__cabeza" href="#/${it.ruta}">${cabeza}</a>` : html`<div class="cobro__cabeza">${cabeza}</div>`}
      ${pie}
    </div>`;
}

const ordenHoy = (a, b) => (!!a.marca - !!b.marca) || (b.vencido - a.vencido) || a.fecha.localeCompare(b.fecha) || String(a.titulo).localeCompare(String(b.titulo), 'es');

function seccionHoy(items, h) {
  const lista = [...items].sort(ordenHoy);
  return html`
    <section class="pila pila--chica n-hoy" aria-label="Hoy">
      <h2 class="seccion-titulo">Hoy${lista.length ? ` · ${lista.length}` : ''}</h2>
      ${lista.length
        ? html`<div class="tarjeta">${lista.map((it) => itemHoy(it, h))}</div>`
        : html`<div class="tarjeta">${listaVacia({ icono: '🎉', titulo: 'Hoy no tienes cobros ni pagos 🎉', texto: 'Disfruta el día. Si algo se mueve, regístralo con el botón de abajo.' })}</div>`}
    </section>`;
}

function seccionProximos(items, h) {
  return html`
    <section class="pila pila--chica" aria-label="Próximos 7 días">
      <h2 class="seccion-titulo">Próximos 7 días</h2>
      ${items.length
        ? html`<div class="lista">${items.map((it) => fila({
          avatar: it.tipo === 'cobro' ? '💰' : '💸',
          titulo: it.titulo,
          subtitulo: [formatoRelativo(it.fecha, h), it.detalle].filter(Boolean).join(' · '),
          derecha: cifra(it.monto, { tam: 's' }),
          ruta: it.ruta || undefined,
        }))}</div>`
        : html`<div class="tarjeta"><p class="texto-2 centro">Nada vence en los próximos 7 días.</p></div>`}
    </section>`;
}

// Respaldo por si el módulo de motivación no cargó: la racha simple de la v1.
function rachaSimple(racha) {
  return html`
    <section class="tarjeta racha ${racha.actual > 0 ? 'racha--viva' : ''}" aria-label="Racha">
      <div class="racha__llama">${icono('fuego', { tam: 28 })}</div>
      <div>
        ${racha.actual > 0
          ? html`<div class="negrita">${dias(racha.actual)} ${racha.actual === 1 ? 'seguido' : 'seguidos'}</div>
                 <div class="texto-2 pequeno">${racha.hoyRegistrado ? '¡Hoy ya cuenta!' : 'Registra algo hoy para mantenerla'} · Récord ${racha.record}</div>`
          : html`<div class="negrita">Empieza tu racha</div>
                 <div class="texto-2 pequeno">Registra algo hoy${racha.record ? ` · Récord ${racha.record}` : ''}</div>`}
      </div>
    </section>`;
}

function estadoVacio(prestamosActivo) {
  return html`
    <div class="pila pila--grande">
      <div class="vacia">
        <div class="vacia__emoji" aria-hidden="true">🌱</div>
        <div class="vacia__titulo">Empecemos por tus cuentas</div>
        <p class="vacia__texto">Crea tu primera cuenta (efectivo, Nequi, banco…) o haz la guía de inicio y Luka$ se adapta a lo que haces.</p>
        <div class="pila pila--chica" style="width:100%;max-width:320px">
          ${boton('Crear mi primera cuenta', { bloque: true, attrs: { 'data-accion': 'primera-cuenta' } })}
          ${boton('Hacer la guía', { variante: 'secundario', bloque: true, attrs: { 'data-accion': 'guia' } })}
          ${prestamosActivo ? boton('Pegar mi lista de préstamos', { variante: 'secundario', bloque: true, attrs: { 'data-accion': 'importar' } }) : ''}
        </div>
      </div>
    </div>`;
}

function guardarHistorial(d, h, p) {
  const mes = h.slice(0, 7);
  const previo = d.historial.find((x) => x.id === mes);
  // En modo Google, hasta que termine la sincronización los datos de este celular o computador pueden estar atrasados.
  if (!puedeMostrarGuia() || escribiendoHistorial || (previo && previo.fecha === h)) return;
  escribiendoHistorial = true;
  store.fijar('historial', mes, { patrimonio: p.neto, tienes: p.tienes.total, debes: p.debes.total, fecha: h })
    .catch((e) => console.error('Historial:', e?.message))
    .finally(() => { escribiendoHistorial = false; });
}

registrarPantalla('inicio', {
  titulo: 'Inicio',
  pestaña: 'inicio',
  vivo: true,
  render(cont) {
    const d = store.datos();
    const h = hoy();
    const aj = store.ajustes();
    const activos = modulosActivos(d);
    const racha = calcularRacha(d.actividad.map((a) => a.id), h);
    const sinCuentas = d.cuentas.filter((c) => !c.archivada).length === 0 && d.prestamos.length === 0;
    const guia = estadoGuia(aj, d);
    let quitarSync = null;
    const items = new Map();
    let ctx = { datos: d, hoy: h, ajustes: aj, activos };
    let bloques = [];

    if (sinCuentas) {
      if (guia === 'mostrar') {
        if (puedeMostrarGuia()) { ir('guia'); return undefined; }
        // Aparato nuevo en modo Google: se espera a que termine la primera sincronización antes de abrir la guía.
        quitarSync = sync.suscribir((est) => { if (['sincronizado', 'pendiente'].includes(est.tipo)) repintar(); });
      }
      montar(cont, estadoVacio(activos.has('prestamos')));
    } else {
      const patrimonio = patrimonioNeto(d, h, aportesPatrimonio(d, h));
      const hoyItems = itemsFecha(d, { desde: null, hasta: h, hoy: h });
      const proximos = itemsFecha(d, { desde: sumarDias(h, 1), hasta: sumarDias(h, 7), hoy: h });
      for (const it of hoyItems) items.set(it.clave, it);
      const porCompletar = activos.has('prestamos') ? d.prestamos.filter((p) => p.porCompletar && p.estado === 'activo').length : 0;
      const recordar = !!aj.horaRecordatorio && horaBogota() >= aj.horaRecordatorio && !racha.hoyRegistrado;
      bloques = bloquesInicio(d);
      const hayRacha = bloques.some((b) => b.id === 'racha-nivel');

      // Secciones del núcleo (orden 10, 20, 30) mezcladas con los bloques de los módulos por su `orden`.
      const secciones = [
        { orden: 5, html: () => tarjetaTuPlata(patrimonio, activos) },
        { orden: 10, html: () => tarjetaPatrimonio(patrimonio) },
        { orden: 20, html: () => seccionHoy(hoyItems, h) },
        { orden: 30, html: () => seccionProximos(proximos, h) },
        ...(hayRacha ? [] : [{ orden: 40, html: () => rachaSimple(racha) }]),
        ...bloques.map((b) => ({
          orden: b.orden,
          html: () => { try { return b.pintar(ctx) || ''; } catch (e) { console.error(`Bloque «${b.id}»:`, e?.message); return ''; } },
        })),
      ].sort((a, b) => a.orden - b.orden);

      montar(cont, html`
        <div class="pila pila--grande">
          ${guia === 'ofrecer' ? html`
            <div class="banner banner--info n-banner-guia" role="status">
              <span class="banner__texto"><strong>Novedad:</strong> Luka$ ahora sirve para cualquier negocio. Personalízala en 1 minuto.</span>
              <span class="hilera">${boton('Empezar', { chico: true, attrs: { 'data-accion': 'guia' } })}${boton('No, gracias', { variante: 'texto', chico: true, attrs: { 'data-accion': 'guia-no' } })}</span>
            </div>` : ''}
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
          ${secciones.map((s) => s.html())}
        </div>
        <button type="button" class="fab" data-accion="registrar">${icono('mas', { tam: 22 })}<span>Registrar</span></button>`);

      guardarHistorial(d, h, patrimonio);
    }

    const quitarClics = delegar(cont, 'click', '[data-accion]', async (ev, el) => {
      const accion = el.dataset.accion;
      if (el.dataset.bloque) { // acciones de los bloques de los módulos
        const b = bloques.find((x) => x.id === el.dataset.bloque);
        if (!b?.alAccion) return;
        try { await b.alAccion(accion, el, ctx); } catch (e) { console.error('Bloque:', e?.message); toast('No se pudo completar. Intenta de nuevo', { tipo: 'error' }); }
        return;
      }
      if (accion === 'registrar') { (await de('registrar'))?.abrirRegistrar(); return; }
      if (accion === 'importar') { ir('importar'); return; }
      if (accion === 'guia') { ir('guia'); return; }
      if (accion === 'primera-cuenta') { (await de('cuentas'))?.abrirFormCuenta(); return; }
      if (accion === 'guia-no') {
        try { await store.guardarAjustes({ guia: 'descartada', modulos: todosLosModulos(store.datos()) }); } catch { toast('No se pudo guardar', { tipo: 'error' }); }
        return;
      }
      if (accion === 'hoy') {
        const item = items.get(el.dataset.item);
        if (!item || el.disabled) return;
        el.disabled = true; // evita doble toque mientras se guarda
        try { await ejecutar(item, el.dataset.hoy); }
        catch (e) { console.error('Acción de Hoy:', e?.message); toast('No se pudo guardar. Intenta de nuevo', { tipo: 'error' }); }
        finally { el.disabled = false; }
      }
    });
    return () => { quitarClics(); quitarSync?.(); };
  },
});
