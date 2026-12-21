// Gastos e ingresos fijos (recurrentes): lista y formulario. Tipo 'servicio' (igualas) lo maneja Servicios.
import * as store from '../data/store.js';
import { html, $, toast, confirmar, mostrarErrores, boton, cifra, fila, listaVacia, campoTexto, campoDinero, campoFecha, campoArea, selector, segmentado, etiqueta } from '../ui/ui.js';
import { registrarPantalla } from '../ui/router.js';
import { hoy, formatoCorto } from '../core/fechas.js';
import { formatoPesos } from '../core/dinero.js';
import { normalizarRecurrente, validarRecurrente, totalMensual } from '../core/recurrentes.js';
import { pintar, hojaForm, alEnviar, opcionesCuentas, asegurarCuenta } from './cuentas.js';

// El botón «?» es de otra pieza: si no está, la pantalla funciona igual.
const { ayuda } = await import('../ui/ayuda.js').catch(() => ({ ayuda: () => '' }));

const TEXTO_FRECUENCIA = {
  semanal: 'Cada semana', quincenal: 'Cada quincena (15 días)', mensual: 'Cada mes', anual: 'Cada año', 'cada-n': 'Cada cierto número de días',
};

export function abrirFormRecurrente({ id = null, tipo = 'gasto' } = {}) {
  const editado = id ? store.obtener('recurrentes', id) : null;
  if (id && !editado) { toast('No encontramos ese gasto fijo', { tipo: 'error' }); return Promise.resolve(null); }
  return abrir(editado, editado ? editado.tipo : tipo);
}

async function abrir(editado, tipoIni) {
  if (!(await asegurarCuenta())) return null;
  const d = store.datos();
  const cuentas = opcionesCuentas(d);
  const negocios = d.negocios.map((n) => ({ valor: n.id, texto: n.nombre }));
  const cuentaIni = editado?.cuentaId || (d.cuentas.find((c) => !c.archivada && c.tipo === 'efectivo') || d.cuentas.find((c) => !c.archivada)).id;
  return hojaForm({
    titulo: editado ? 'Editar gasto o ingreso fijo' : 'Gasto o ingreso fijo',
    contenido: html`
      <form class="pila" novalidate>
        ${segmentado({ nombre: 'tipo', etiqueta: 'Es un', valor: tipoIni, opciones: [{ valor: 'gasto', texto: '💸 Gasto' }, { valor: 'ingreso', texto: '💰 Ingreso' }] })}
        ${campoTexto({ nombre: 'nombre', etiqueta: 'Nombre', valor: editado?.nombre || '', requerido: true, placeholder: 'Ej. Arriendo', attrs: { maxlength: '60', autocomplete: 'off' } })}
        ${campoDinero({ nombre: 'valor', etiqueta: 'Valor', valor: editado?.valor || null, requerido: true })}
        ${selector({ nombre: 'frecuencia', etiqueta: 'Se repite', valor: editado?.frecuencia || 'mensual', opciones: Object.entries(TEXTO_FRECUENCIA).map(([valor, texto]) => ({ valor, texto })) })}
        ${campoTexto({ nombre: 'cadaDias', etiqueta: 'Cada cuántos días', tipo: 'number', valor: editado?.cadaDias || '', attrs: { min: '1', step: '1', inputmode: 'numeric' } })}
        ${campoFecha({ nombre: 'fecha', etiqueta: editado ? 'Próxima fecha' : 'Primera fecha', valor: editado?.proximaFecha || hoy(), requerido: true })}
        ${selector({ nombre: 'cuentaId', etiqueta: 'Cuenta', valor: cuentaIni, opciones: cuentas, requerido: true })}
        <div class="campo"><label class="campo__etiqueta" for="rec-cat">Categoría</label><select class="campo__control" id="rec-cat" name="categoriaId"></select></div>
        ${selector({ nombre: 'negocioId', etiqueta: 'Negocio', valor: editado?.negocioId || 'neg-personal', opciones: negocios })}
        ${campoArea({ nombre: 'nota', etiqueta: 'Nota (opcional)', valor: editado?.nota || '', filas: 2 })}
        ${boton(editado ? 'Guardar cambios' : 'Guardar', { tipo: 'submit', bloque: true })}
        ${editado ? html`<div class="rejilla-2">
          ${boton(editado.activo === false ? 'Reanudar' : 'Pausar', { variante: 'secundario', attrs: { 'data-pausar': '1' } })}
          ${boton('Borrar', { variante: 'peligro', attrs: { 'data-eliminar': '1' } })}
        </div>` : ''}
      </form>`,
  }, (el, cerrar) => {
    const form = $('form', el);
    const sel = form.elements.categoriaId;
    const llenar = (tipo) => {
      const previa = sel.value || editado?.categoriaId;
      sel.replaceChildren(...d.categorias.filter((c) => c.tipo === tipo).map((c) => new Option(`${c.emoji} ${c.nombre}`, c.id)));
      // Sin categoría elegida: «Otros» (no la primera de la lista).
      const otros = tipo === 'gasto' ? 'cat-otros-gasto' : 'cat-otros-ingreso';
      if ([...sel.options].some((o) => o.value === previa)) sel.value = previa;
      else if ([...sel.options].some((o) => o.value === otros)) sel.value = otros;
    };
    const verCadaDias = () => { $('[name="cadaDias"]', form).closest('.campo').hidden = form.elements.frecuencia.value !== 'cada-n'; };
    llenar(tipoIni); verCadaDias();
    form.addEventListener('change', (ev) => {
      if (ev.target.name === 'tipo') llenar(ev.target.value);
      if (ev.target.name === 'frecuencia') verCadaDias();
    });
    $('[data-pausar]', form)?.addEventListener('click', async () => {
      await store.actualizar('recurrentes', editado.id, { activo: editado.activo === false });
      toast(editado.activo === false ? 'Reanudado' : 'En pausa: no aparecerá en Hoy', { tipo: 'ok' });
      cerrar(editado.id);
    });
    $('[data-eliminar]', form)?.addEventListener('click', async () => {
      if (await confirmar({ titulo: 'Borrar', mensaje: `¿Borrar «${editado.nombre}»? Lo que ya registraste no se borra.`, aceptar: 'Borrar', peligro: true })) {
        await store.borrar('recurrentes', editado.id);
        toast('Borrado', { tipo: 'info' });
        cerrar(null);
      }
    });
    alEnviar(form, async (v) => {
      const cambioFecha = !editado || v.fecha !== editado.proximaFecha;
      const campos = normalizarRecurrente({
        tipo: v.tipo, nombre: v.nombre, valor: Number.isInteger(v.valor) ? v.valor : 0, frecuencia: v.frecuencia,
        cadaDias: v.cadaDias, cuentaId: v.cuentaId, categoriaId: v.categoriaId || null, negocioId: v.negocioId || 'neg-personal', nota: v.nota || '',
        activo: editado ? editado.activo !== false : true,
        // Si se cambia la fecha, la serie arranca desde ahí (así los siguientes cobros caen el mismo día).
        fechaInicio: cambioFecha ? v.fecha : editado.fechaInicio, proximaFecha: v.fecha,
      });
      // La serie se calcula desde fechaInicio: si cambia la frecuencia, hay que reanclar.
      if (editado && !cambioFecha && (campos.frecuencia !== editado.frecuencia || campos.cadaDias !== editado.cadaDias)) campos.fechaInicio = v.fecha;
      const { ok, errores } = validarRecurrente(campos);
      if (!ok) {
        const { fechaInicio, proximaFecha, ...resto } = errores;
        mostrarErrores(form, { ...resto, ...(fechaInicio || proximaFecha ? { fecha: fechaInicio || proximaFecha } : {}) });
        return;
      }
      const r = editado ? await store.actualizar('recurrentes', editado.id, campos) : await store.crear('recurrentes', campos);
      toast(editado ? 'Cambios guardados' : (r.proximaFecha <= hoy() ? 'Listo: ya está en Hoy' : 'Listo: aparecerá en Hoy cuando llegue su fecha'), { tipo: 'ok' });
      cerrar(r.id);
    });
  });
}

function filaRec(r) {
  return fila({
    avatar: r.tipo === 'gasto' ? '💸' : '💰',
    titulo: r.nombre,
    subtitulo: `${r.activo === false ? 'En pausa · ' : ''}Próxima: ${formatoCorto(r.proximaFecha)} · ${TEXTO_FRECUENCIA[r.frecuencia] || ''}`,
    derecha: html`${cifra(r.valor, { tam: 's' })}${r.activo === false ? etiqueta('Pausado', 'neutro') : ''}`,
    attrs: { 'data-accion': 'editar', 'data-id': r.id },
  });
}

registrarPantalla('recurrentes', {
  titulo: 'Gastos e ingresos fijos',
  pestaña: 'mas',
  atras: 'mas',
  render(cont) {
    const recs = store.datos().recurrentes.filter((r) => r.tipo !== 'servicio').sort((a, b) => a.proximaFecha.localeCompare(b.proximaFecha));
    const gastos = recs.filter((r) => r.tipo === 'gasto');
    const ingresos = recs.filter((r) => r.tipo === 'ingreso');
    pintar(cont, html`
      <div class="pila pila--grande">
        <div class="tarjeta">
          <div class="texto-2">Tus gastos fijos suman ${ayuda('recurrente')}</div>
          <div class="hilera" style="align-items:baseline">${cifra(totalMensual(gastos, 'gasto'), { tam: 'xl' })}<span class="texto-2">al mes</span></div>
          ${ingresos.length ? html`<p class="texto-2 pequeno">Y esperas ${formatoPesos(totalMensual(ingresos, 'ingreso'))} al mes de ingresos fijos.</p>` : ''}
        </div>
        <section class="pila pila--chica">
          <h2 class="seccion-titulo">Gastos fijos</h2>
          ${gastos.length ? html`<div class="lista">${gastos.map(filaRec)}</div>` : listaVacia({ icono: '📆', titulo: 'Aún no tienes gastos fijos', texto: 'Arriendo, celular, suscripciones… Luka$ te avisa el día que toca pagarlos.' })}
          ${boton('Nuevo gasto fijo', { bloque: true, icono: 'mas', attrs: { 'data-accion': 'nuevo-gasto' } })}
        </section>
        <section class="pila pila--chica">
          <h2 class="seccion-titulo">Ingresos fijos</h2>
          ${ingresos.length ? html`<div class="lista">${ingresos.map(filaRec)}</div>` : html`<p class="texto-2 pequeno">Honorarios mensuales, un arriendo que recibes…</p>`}
          ${boton('Nuevo ingreso fijo', { variante: 'secundario', bloque: true, icono: 'mas', attrs: { 'data-accion': 'nuevo-ingreso' } })}
        </section>
      </div>`, {
      'nuevo-gasto': () => abrirFormRecurrente({ tipo: 'gasto' }),
      'nuevo-ingreso': () => abrirFormRecurrente({ tipo: 'ingreso' }),
      editar: (el) => abrirFormRecurrente({ id: el.dataset.id }),
    });
  },
});
