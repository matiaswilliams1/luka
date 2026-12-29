// Luka$ — metas de ahorro (pieza M): lista, detalle, formularios y aportes.
import { registrarPantalla, ir } from '../ui/router.js';
import { html, montar, delegar, boton, cifra, etiqueta, fila, listaVacia, campoTexto, campoDinero, campoFecha, selector, segmentado, abrirHoja, leerFormulario, mostrarErrores, confirmar, toast, celebrar, icono } from '../ui/ui.js';
import { masOpciones, abrirSiFalla } from './tarjetas.js';
import * as store from '../data/store.js';
import { hoy, formatoFecha, conEl } from '../core/fechas.js';
import { formatoPesos } from '../core/dinero.js';
import { saldoCuenta, capitalTotal } from '../core/capital.js';
import { progresoMeta, validarMeta, validarAporte, cambioEstadoMeta, excesoAporte, sumaAportes, apartadoMetas, excesoApartado } from '../core/metas.js';
import { ayuda } from '../ui/ayuda.js';

const L = (d, c) => d[c] || [];
// El dibujo que la persona escribió se respeta; el de fábrica (🎯) se muestra como icono de línea.
const propio = (m) => (m?.emoji && m.emoji !== '🎯' ? m.emoji : '');
const dibujo = (m, tam) => propio(m) || icono('metas', { tam });

export function progresoDe(meta, datos, h = hoy()) {
  return progresoMeta(meta, L(datos, 'aportesMeta'), meta.cuentaId ? saldoCuenta(datos, meta.cuentaId) : null, h);
}

export function barraMeta(p) {
  const pct = Math.round(p.porcentaje * 100);
  return html`<div class="mo-barra" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span style="width:${pct}%"></span></div>`;
}

export function textoRitmo(p) {
  if (p.cumplida) return '¡Meta cumplida!';
  if (p.porSemana === null) return `Te faltan ${formatoPesos(p.falta)}`;
  if (p.vencida) return `Se pasó la fecha. Te faltan ${formatoPesos(p.falta)}`;
  return `Ahorra ${formatoPesos(p.porSemana)} por semana o ${formatoPesos(p.porMes)} por mes`;
}

// Marca como cumplidas las metas que ya llegaron al objetivo (también las que dependen del saldo de una cuenta).
export async function marcarCumplidas() {
  const d = store.datos();
  const h = hoy();
  for (const m of L(d, 'metas')) {
    if (m.estado !== 'activa' && m.estado !== 'cumplida') continue;
    const c = cambioEstadoMeta(m, progresoDe(m, d, h).cumplida, h);
    if (!c) continue;
    await store.actualizar('metas', m.id, c.cambios);
    if (c.celebrar) celebrar(`¡Meta cumplida! ${m.nombre}`);
  }
}

// Antes de apartar más de lo que hay en las cuentas (sin inversiones), se pregunta.
async function confirmarApartado(metas, antes, despues, h) {
  const c = capitalTotal(store.datos(), h);
  const hay = c.cuentas.total - c.inversiones;
  if (!excesoApartado(metas, despues, hay)) return true;
  return confirmar({
    titulo: 'Apartas más de lo que tienes',
    mensaje: `En tus cuentas hay ${formatoPesos(hay)} (sin inversiones) y ya tienes apartado ${formatoPesos(apartadoMetas(metas, antes).total)}. Con esto quedas apartando ${formatoPesos(apartadoMetas(metas, despues).total)}. ¿Guardar así?`,
    aceptar: 'Sí, guardar', cancelar: 'Corregir',
  });
}

async function reactivar(id) {
  await store.actualizar('metas', id, { estado: 'activa' });
  await marcarCumplidas();
}

async function borrarMeta(id) {
  if (!(await confirmar({ titulo: '¿Borrar esta meta?', mensaje: 'También se borra lo que anotaste como ahorro. La plata de tus cuentas no cambia.', aceptar: 'Borrar', peligro: true }))) return false;
  const aportes = L(store.datos(), 'aportesMeta').filter((a) => a.metaId === id);
  for (const x of aportes) await store.borrar('aportesMeta', x.id);
  await store.borrar('metas', id);
  toast('Meta borrada', { tipo: 'info', duracion: 6000, accion: { texto: 'Deshacer', alTocar: async () => {
    await store.fijar('metas', id, {});
    for (const x of aportes) await store.fijar('aportesMeta', x.id, {});
  } } });
  return true;
}

function tarjetaMeta(m, d, h) {
  const p = progresoDe(m, d, h);
  return html`
    <a class="tarjeta tarjeta--tocable mo-meta" href="#/meta?id=${m.id}">
      <div class="mo-meta__cabeza">
        <span class="mo-meta__emoji" aria-hidden="true">${dibujo(m)}</span>
        <div class="mo-meta__titulo">${m.nombre}</div>
        ${m.destacada && m.estado === 'activa' ? etiqueta('En inicio', 'luka') : ''}
        ${m.estado === 'cumplida' ? etiqueta('Cumplida ✓', 'ok') : ''}
        ${m.apartar && m.estado !== 'archivada' ? etiqueta('Apartada', 'luka') : ''}
      </div>
      ${barraMeta(p)}
      <div class="mo-meta__cifras"><span>${formatoPesos(p.ahorrado)}</span><span class="texto-2">de ${formatoPesos(m.objetivo)}</span></div>
      <div class="texto-2 mo-pequeno">${m.estado === 'activa' ? textoRitmo(p) : (m.fechaCumplida ? `Cumplida ${conEl(m.fechaCumplida)}` : '')}</div>
    </a>`;
}

registrarPantalla('metas', {
  titulo: 'Metas de ahorro',
  pestaña: 'metas',
  atras: 'ajustes',
  vivo: true,
  render(cont) {
    const d = store.datos();
    const h = hoy();
    const todas = L(d, 'metas');
    const activas = todas.filter((m) => m.estado === 'activa');
    const cumplidas = todas.filter((m) => m.estado === 'cumplida');
    const archivadas = todas.filter((m) => m.estado === 'archivada');
    montar(cont, html`
      <div class="pila pila--grande">
        <div class="hilera hilera--entre">
          <h2 class="seccion-titulo">Mis metas ${ayuda('meta-ahorro')}</h2>
          ${activas.length ? boton('Nueva meta', { icono: 'mas', chico: true, attrs: { 'data-accion': 'nueva' } }) : ''}
        </div>
        ${activas.length
          ? html`<div class="pila">${activas.map((m) => tarjetaMeta(m, d, h))}</div>`
          : html`<div class="tarjeta">${listaVacia({ icono: 'metas', titulo: 'Ahorra para algo concreto', texto: 'Crea una meta (una moto, un viaje, un colchón) y mira cuánto te falta cada semana.', accion: { texto: todas.length ? 'Crear una meta' : 'Crear mi primera meta', attrs: { 'data-accion': 'nueva' } } })}</div>`}
        ${cumplidas.length ? html`
          <section class="pila pila--chica"><h2 class="seccion-titulo">Cumplidas</h2>
            <div class="pila">${cumplidas.map((m) => tarjetaMeta(m, d, h))}</div></section>` : ''}
        ${archivadas.length ? html`
          <section class="pila pila--chica"><h2 class="seccion-titulo">Ocultas</h2>
            ${archivadas.map((m) => html`<div class="pila pila--chica">${tarjetaMeta(m, d, h)}
              <div class="hilera hilera--envolver">
                ${boton('Mostrar otra vez', { variante: 'secundario', chico: true, attrs: { 'data-accion': 'reactivar', 'data-id': m.id } })}
                ${boton('Borrar', { variante: 'texto', chico: true, attrs: { 'data-borra': '1', 'data-accion': 'borrar', 'data-id': m.id } })}
              </div></div>`)}
          </section>` : ''}
      </div>`);
    return delegar(cont, 'click', '[data-accion]', async (ev, el) => {
      const a = el.dataset.accion;
      try {
        if (a === 'nueva') await abrirFormMeta();
        else if (a === 'reactivar') await reactivar(el.dataset.id);
        else if (a === 'borrar') await borrarMeta(el.dataset.id);
      } catch (e) {
        console.error('Metas:', e?.message);
        toast('No se pudo guardar. Intenta de nuevo', { tipo: 'error' });
      }
    });
  },
});

registrarPantalla('meta', {
  titulo: (p) => store.obtener('metas', p.id)?.nombre || 'Meta',
  atras: 'metas',
  pestaña: 'metas',
  vivo: true,
  render(cont, params) {
    const d = store.datos();
    const m = store.obtener('metas', params.id);
    if (!m) { montar(cont, listaVacia({ icono: 'buscar', titulo: 'No encontramos esa meta', accion: { texto: 'Ver mis metas', ruta: 'metas' } })); return; }
    const h = hoy();
    const p = progresoDe(m, d, h);
    const aportes = L(d, 'aportesMeta').filter((a) => a.metaId === m.id).sort((a, b) => (b.fecha + b.createdAt).localeCompare(a.fecha + a.createdAt));
    const cuenta = m.cuentaId ? L(d, 'cuentas').find((c) => c.id === m.cuentaId) : null;
    montar(cont, html`
      <div class="pila pila--grande">
        <section class="tarjeta tarjeta--luka mo-meta-grande">
          <div class="mo-meta__emoji mo-meta__emoji--grande" aria-hidden="true">${dibujo(m, 34)}</div>
          <div>${cifra(p.ahorrado, { tam: 'xl' })}</div>
          <div class="mo-meta-grande__sub">de ${formatoPesos(m.objetivo)} · ${Math.round(p.porcentaje * 100)} %</div>
          ${barraMeta(p)}
          <div class="mo-meta-grande__sub">${m.estado === 'activa' ? textoRitmo(p) : m.estado === 'cumplida' ? '¡Meta cumplida!' : 'Meta oculta'}</div>
        </section>
        <section class="tarjeta pila pila--chica">
          ${m.fechaObjetivo ? html`<div class="desglose"><span>Fecha objetivo</span><span>${formatoFecha(m.fechaObjetivo)}${p.diasRestantes !== null && p.diasRestantes > 0 ? ` · faltan ${p.diasRestantes} días` : ''}</span></div>` : ''}
          <div class="desglose"><span>Cómo ahorras</span><span>${cuenta ? `Con el saldo de ${cuenta.nombre}` : 'Con lo que tú anotas'}</span></div>
          ${m.cuentaId ? html`<p class="texto-2">${cuenta ? `Esta meta avanza sola con el saldo de ${cuenta.nombre}: no hace falta anotar nada.` : 'Esta meta avanza con el saldo de una cuenta que ya no está.'}</p>` : ''}
          <div class="desglose"><span>Te falta</span><strong>${formatoPesos(p.falta)}</strong></div>
          ${m.apartar && m.estado !== 'archivada' ? html`<div class="desglose"><span>${etiqueta('Apartada', 'luka')} Apartado: ${formatoPesos(Math.max(0, sumaAportes(m, d.aportesMeta)))}</span><span class="texto-2">(se resta de lo libre)</span></div>` : ''}
        </section>
        <div class="hilera hilera--envolver">
          ${m.estado === 'activa' && !m.cuentaId ? boton('Ahorré', { icono: 'mas', attrs: { 'data-accion': 'aportar' } }) : ''}
          ${m.estado === 'activa' && !m.destacada ? boton('Mostrar en inicio', { variante: 'secundario', attrs: { 'data-accion': 'destacar' } }) : ''}
          ${boton('Editar', { variante: 'secundario', icono: 'editar', attrs: { 'data-accion': 'editar' } })}
          ${m.estado === 'activa' ? boton('Ocultar', { variante: 'texto', attrs: { 'data-accion': 'archivar' } }) : ''}
          ${m.estado === 'cumplida' && m.apartar ? boton('Ya usé esta plata', { variante: 'secundario', attrs: { 'data-accion': 'archivar' } }) : ''}
          ${m.estado === 'archivada' ? boton('Mostrar otra vez', { variante: 'texto', attrs: { 'data-accion': 'reactivar' } }) : ''}
        </div>
        ${boton('Borrar', { variante: 'texto', bloque: true, attrs: { 'data-borra': '1', 'data-accion': 'borrar' } })}
        ${!m.cuentaId ? html`
          <section class="pila pila--chica"><h2 class="seccion-titulo">Lo que he anotado</h2>
            ${aportes.length
              ? html`<div class="lista">${aportes.map((a) => fila({
                  avatar: icono(a.valor > 0 ? 'ahorro' : 'gasto'),
                  titulo: a.valor > 0 ? 'Ahorré' : 'Saqué',
                  subtitulo: `${formatoFecha(a.fecha)}${a.nota ? ' · ' + a.nota : ''}`,
                  derecha: cifra(a.valor, { tam: 's', signo: true }),
                  attrs: { 'data-accion': 'editar-aporte', 'data-aporte': a.id },
                }))}</div>`
              : html`<div class="tarjeta"><p class="texto-2 centro">Aún no has anotado nada. Toca «Ahorré» cuando apartes plata.</p></div>`}
          </section>` : ''}
      </div>`);

    return delegar(cont, 'click', '[data-accion]', async (ev, el) => {
      const a = el.dataset.accion;
      try {
        if (a === 'aportar') await abrirAporte({ metaId: m.id });
        else if (a === 'editar-aporte') await abrirAporte({ id: el.dataset.aporte });
        else if (a === 'editar') await abrirFormMeta({ id: m.id });
        else if (a === 'destacar') await destacar(m.id);
        else if (a === 'archivar') { await store.actualizar('metas', m.id, { estado: 'archivada', destacada: false }); toast('Meta oculta'); }
        else if (a === 'reactivar') await reactivar(m.id);
        else if (a === 'borrar') { if (await borrarMeta(m.id)) ir('metas'); }
      } catch (e) {
        console.error('Meta:', e?.message);
        toast('No se pudo guardar. Intenta de nuevo', { tipo: 'error' });
      }
    });
  },
});

// Solo una meta destacada: al marcar una se desmarcan las otras.
async function destacar(id) {
  for (const o of L(store.datos(), 'metas')) {
    if (o.id !== id && o.destacada) await store.actualizar('metas', o.id, { destacada: false });
  }
  await store.actualizar('metas', id, { destacada: true });
}

export function abrirFormMeta({ id = null } = {}) {
  const m = id ? store.obtener('metas', id) : null;
  const d = store.datos();
  const cuentas = L(d, 'cuentas').filter((c) => !c.archivada);
  return new Promise((resolve) => {
    let guardado = null;
    const { cerrada } = abrirHoja({
      titulo: m ? 'Editar meta' : 'Nueva meta',
      contenido: html`
        <form class="pila" novalidate>
          ${campoTexto({ nombre: 'nombre', etiqueta: 'Nombre', valor: m?.nombre || '', requerido: true, placeholder: 'Ej. Moto, viaje, colchón' })}
          ${campoDinero({ nombre: 'objetivo', etiqueta: '¿Cuánto quieres ahorrar?', valor: m?.objetivo ?? null, requerido: true })}
          ${campoFecha({ nombre: 'fechaObjetivo', etiqueta: 'Fecha objetivo (opcional)', valor: m?.fechaObjetivo || '' })}
          ${masOpciones(html`
          ${selector({ nombre: 'cuentaId', etiqueta: '¿Dónde la guardas?', valor: m?.cuentaId || '', opciones: [{ valor: '', texto: 'Anoto yo lo que voy ahorrando' }, ...cuentas.map((c) => ({ valor: c.id, texto: `Todo el saldo de ${c.nombre}` }))] })}
          <p class="campo__ayuda">Si eliges una cuenta, la meta avanza sola con el saldo de esa cuenta.</p>
          <label class="mo-check"><input type="checkbox" name="destacada"${m ? (m.destacada ? ' checked' : '') : ' checked'}><span>Mostrar esta meta en el inicio</span></label>
          <label class="mo-check"><input type="checkbox" name="apartar"${m?.apartar ? ' checked' : ''}><span>Apartar de verdad</span></label>
          <p class="campo__ayuda">Luka$ resta lo ahorrado de lo que tienes libre. La plata no se mueve de tu cuenta.</p>
          ${campoTexto({ nombre: 'emoji', etiqueta: 'Dibujo propio (opcional)', valor: propio(m), ayuda: 'Un emoji, si quieres. Vacío usa el de Metas.', attrs: { maxlength: 4 } })}`, !!(m?.cuentaId || m?.apartar || propio(m)))}
          <div class="hoja__pie">${boton('Cancelar', { variante: 'secundario', attrs: { 'data-cerrar': true } })}${boton('Guardar', { tipo: 'submit' })}</div>
        </form>`,
      alAbrir: (el, cerrar) => {
        const form = el.querySelector('form');
        abrirSiFalla(form);
        form.addEventListener('submit', async (ev) => {
          ev.preventDefault();
          const v = leerFormulario(form);
          const campos = {
            nombre: (v.nombre || '').trim(), emoji: (v.emoji || '').trim() || '🎯', objetivo: v.objetivo,
            fechaObjetivo: v.fechaObjetivo || null, cuentaId: v.cuentaId || null, destacada: !!v.destacada,
          };
          if (v.apartar || (m && m.apartar !== undefined)) campos.apartar = !!v.apartar;
          const r = validarMeta(campos);
          if (!r.ok) { mostrarErrores(form, r.errores); return; }
          if (m && campos.apartar && !m.apartar) {
            const metas = L(store.datos(), 'metas');
            const con = metas.map((x) => (x.id === m.id ? { ...x, apartar: true } : x));
            const ap = L(store.datos(), 'aportesMeta');
            // «antes» sin esta meta apartada; «después» con ella.
            if (!(await confirmarApartado(con, ap.filter((x) => x.metaId !== m.id), ap, hoy()))) return;
          }
          try {
            if (m) guardado = await store.actualizar('metas', m.id, campos);
            else guardado = await store.crear('metas', { ...campos, estado: 'activa', fechaCumplida: null });
            if (campos.destacada) await destacar(guardado.id);
            if (!m) celebrar('¡Meta creada!');
            cerrar();
            await marcarCumplidas();
          } catch (e) {
            console.error('Guardar meta:', e?.message);
            toast('No se pudo guardar. Intenta de nuevo', { tipo: 'error' });
          }
        });
      },
    });
    cerrada.then(() => resolve(guardado ? guardado.id : null));
  });
}

// Aporte (o retiro) manual a una meta sin cuenta asociada. { id } edita uno existente.
export function abrirAporte({ metaId = null, id = null } = {}) {
  const ap = id ? store.obtener('aportesMeta', id) : null;
  const d = store.datos();
  const metas = L(d, 'metas').filter((x) => x.estado === 'activa' && !x.cuentaId);
  const idMeta = ap ? ap.metaId : metaId;
  if (!ap && !metas.length) {
    toast('Primero crea una meta donde tú anotes lo que vas ahorrando', { tipo: 'info' });
    return Promise.resolve(null);
  }
  if (!ap && idMeta && !metas.some((x) => x.id === idMeta)) {
    toast('Esa meta avanza sola con el saldo de una cuenta', { tipo: 'info' });
    return Promise.resolve(null);
  }
  const h = hoy();
  return new Promise((resolve) => {
    let guardado = null;
    const { cerrada } = abrirHoja({
      titulo: ap ? 'Editar ahorro' : 'Ahorré',
      contenido: html`
        <form class="pila" novalidate>
          ${selector({ nombre: 'metaId', etiqueta: 'Meta', valor: idMeta || metas[0]?.id, opciones: (ap ? L(d, 'metas').filter((x) => x.id === ap.metaId) : metas).map((x) => ({ valor: x.id, texto: x.nombre })) })}
          ${segmentado({ nombre: 'sentido', etiqueta: '¿Qué hiciste?', valor: ap && ap.valor < 0 ? 'retiro' : 'aporte', opciones: [{ valor: 'aporte', texto: 'Ahorré' }, { valor: 'retiro', texto: 'Saqué' }] })}
          ${campoDinero({ nombre: 'valor', etiqueta: 'Valor', valor: ap ? Math.abs(ap.valor) : null, requerido: true })}
          ${campoFecha({ nombre: 'fecha', etiqueta: 'Fecha', valor: ap?.fecha || h, max: h })}
          ${campoTexto({ nombre: 'nota', etiqueta: 'Nota (opcional)', valor: ap?.nota || '' })}
          <p class="campo__ayuda">Esto es una nota de cuánto llevas apartado; tu plata sigue en tus cuentas.</p>
          <div class="hoja__pie">
            ${ap ? '' : boton('Cancelar', { variante: 'secundario', attrs: { 'data-cerrar': true } })}
            ${boton('Guardar', { tipo: 'submit' })}
          </div>
          ${ap ? boton('Borrar', { variante: 'texto', bloque: true, attrs: { 'data-borra': '1', 'data-borrar': true } }) : ''}
        </form>`,
      alAbrir: (el, cerrar) => {
        const form = el.querySelector('form');
        el.querySelector('[data-borrar]')?.addEventListener('click', async () => {
          if (!(await confirmar({ titulo: '¿Borrar esta anotación?', aceptar: 'Borrar', peligro: true }))) return;
          await store.borrar('aportesMeta', ap.id); guardado = ap; cerrar(); await marcarCumplidas();
          toast('Anotación borrada', { tipo: 'info', duracion: 6000, accion: { texto: 'Deshacer', alTocar: async () => { await store.fijar('aportesMeta', ap.id, {}); await marcarCumplidas(); } } });
        });
        form.addEventListener('submit', async (ev) => {
          ev.preventDefault();
          const v = leerFormulario(form);
          const abs = Number.isInteger(v.valor) ? Math.abs(v.valor) : v.valor;
          const valor = v.sentido === 'retiro' ? -abs : abs;
          const mt = store.obtener('metas', v.metaId);
          const sin = ap ? (store.datos().aportesMeta || []).filter((x) => x.id !== ap.id) : (store.datos().aportesMeta || []);
          const ahorrado = mt ? progresoMeta(mt, sin, null, h).ahorrado : 0;
          const campos = { metaId: v.metaId, valor, fecha: v.fecha, nota: v.nota || '' };
          const r = validarAporte(campos, ahorrado, h);
          if (!r.ok) { mostrarErrores(form, r.errores); return; }
          const x = mt ? excesoAporte(mt.objetivo, ahorrado, valor) : 0;
          if (x > 0 && !(await confirmar({ titulo: '¿Seguro?', mensaje: `Con esto pasas tu meta por ${formatoPesos(x)}. ¿Seguro?`, aceptar: 'Sí, guardar', cancelar: 'Corregir' }))) return;
          if (mt?.apartar && valor > 0) {
            const d2 = store.datos();
            if (!(await confirmarApartado(L(d2, 'metas'), L(d2, 'aportesMeta'), [...sin, campos], h))) return;
          }
          try {
            guardado = ap ? await store.actualizar('aportesMeta', ap.id, campos) : await store.crear('aportesMeta', campos);
            if (!ap) celebrar(valor > 0 ? '¡Ahorro anotado!' : 'Anotado: sacaste plata');
            cerrar();
            await marcarCumplidas();
          } catch (e) {
            console.error('Guardar aporte:', e?.message);
            toast('No se pudo guardar. Intenta de nuevo', { tipo: 'error' });
          }
        });
      },
    });
    cerrada.then(() => resolve(guardado ? guardado.id : null));
  });
}
