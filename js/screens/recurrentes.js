// Gastos e ingresos fijos (recurrentes): lista y formulario. Tipo 'servicio' (igualas) lo maneja Servicios.
import * as store from '../data/store.js';
import { mostrarNegocio, negocioAlGuardar, perfilesDe, PERFILES_GUIA } from '../core/perfil.js';
import { html, $, toast, confirmar, mostrarErrores, boton, cifra, fila, listaVacia, campoTexto, campoDinero, campoFecha, campoArea, selector, segmentado, etiqueta, signo } from '../ui/ui.js';
import { masOpciones, abrirSiFalla } from './tarjetas.js';
import { registrarPantalla } from '../ui/router.js';
import { hoy, formatoCorto, sumarDias, conEl, conDel } from '../core/fechas.js';
import { formatoPesos, revisarPesos } from '../core/dinero.js';
import { normalizarRecurrente, validarRecurrente, totalMensual, siguienteFecha, categoriaPorNombre, fijoDuplicado, marcarHecho, loQueFalta, cuentaDelFijo } from '../core/recurrentes.js';
import { elegirCuenta } from '../ui/saldo.js';
import { ultimosUsados, ordenarCategorias, cuentasDeDiario } from '../core/anotar.js';
import { pagosDelMes } from '../core/deudas.js';
import * as perfilMod from '../core/perfil.js';
import { modulosEfectivos } from '../data/esquema.js';
import { pintar, hojaForm, alEnviar, opcionesCuentas, asegurarCuenta } from './cuentas.js';

// El botón «?» es de otra pieza: si no está, la pantalla funciona igual.
const { ayuda } = await import('../ui/ayuda.js').catch(() => ({ ayuda: () => '' }));

export async function deshacerPagoFijo(recId, movId, proximaFecha) {
  try {
    await store.borrar('movimientos', movId);
    if (store.obtener('recurrentes', recId)?.proximaFecha !== proximaFecha) await store.actualizar('recurrentes', recId, { proximaFecha });
    toast('Listo, se deshizo');
  } catch (e) { console.error('Deshacer recurrente:', e?.message); toast('No se pudo deshacer', { tipo: 'error' }); }
}

/** Pagar solo una parte de un gasto fijo: lo que falta sigue pendiente. */
export async function abrirAbono(recId) {
  if (!(await asegurarCuenta())) return null;
  const d = store.datos(), rec = store.obtener('recurrentes', recId);
  const p = loQueFalta(rec, d.movimientos);
  return hojaForm({
    titulo: `Pagué una parte de ${rec.nombre}`,
    contenido: html`<form class="pila" novalidate>
      <p class="texto-2">Te faltan ${formatoPesos(p.falta)}${p.abonado > 0 ? ` de ${formatoPesos(rec.valor)}` : ''} del pago ${conDel(p.fecha)}.</p>
      ${campoDinero({ nombre: 'valor', etiqueta: '¿Cuánto pagaste?', requerido: true, attrs: { autofocus: true } })}
      <p class="texto-2" data-queda aria-live="polite"></p>
      ${selector({ nombre: 'cuentaId', etiqueta: 'Lo pagué con', valor: cuentaDelFijo(d, rec), opciones: opcionesCuentas(d), requerido: true })}
      ${boton('Guardar abono', { tipo: 'submit', bloque: true })}
    </form>`,
  }, (el, cerrar) => {
    const form = $('form', el);
    form.addEventListener('input', () => {
      const v = revisarPesos(form.elements.valor.value).valor || 0;
      $('[data-queda]', form).textContent = v > 0 && v <= p.falta ? (v < p.falta ? `Te quedan faltando ${formatoPesos(p.falta - v)}` : 'Con esto queda todo pagado') : '';
    });
    alEnviar(form, async (v) => {
      const valor = Number.isInteger(v.valor) ? v.valor : 0;
      const p = loQueFalta(rec, store.datos().movimientos); // otra pestaña pudo abonar mientras tanto
      const errores = valor < 1 ? { valor: 'Escribe un valor mayor que cero' } : valor > p.falta ? { valor: `Solo te faltan ${formatoPesos(p.falta)}` } : {};
      mostrarErrores(form, errores);
      if (errores.valor) return;
      const cuentaId = await elegirCuenta({ cuentaId: v.cuentaId, valor });
      if (!cuentaId) return;
      const previa = rec.proximaFecha; // el objeto cambia al actualizar
      const { movimiento, cambios } = marcarHecho(rec, { fecha: hoy(), valor, cuentaId, movimientos: store.datos().movimientos, abono: true });
      const m = await store.crear('movimientos', movimiento);
      if (cambios.proximaFecha !== previa) await store.actualizar('recurrentes', rec.id, cambios);
      cerrar(m.id);
      toast(valor < p.falta ? `Abonaste ${formatoPesos(valor)} · te faltan ${formatoPesos(p.falta - valor)}` : `Pagado completo: ${rec.nombre}`, {
        tipo: 'ok', duracion: 6000, accion: { texto: 'Deshacer', alTocar: () => deshacerPagoFijo(rec.id, m.id, previa) },
      });
    });
  });
}

const TEXTO_FRECUENCIA = {
  semanal: 'Cada semana', 'dos-al-mes': 'El 15 y a fin de mes', quincenal: 'Cada quincena (15 días)', mensual: 'Cada mes', anual: 'Cada año', 'cada-n': 'Cada cierto número de días',
};

export function abrirFormRecurrente({ id = null, tipo = 'gasto' } = {}) {
  const editado = id ? store.obtener('recurrentes', id) : null;
  if (id && !editado) { toast('No encontramos ese gasto fijo', { tipo: 'error' }); return Promise.resolve(null); }
  return abrir(editado, editado ? editado.tipo : tipo);
}

async function abrir(editado, tipoIni) {
  if (!(await asegurarCuenta())) return null;
  const d = store.datos();
  const fechaIni = editado ? loQueFalta(editado, d.movimientos).fecha : hoy();
  const cuentas = opcionesCuentas(d, { incluir: editado?.cuentaId });
  const negocios = d.negocios.map((n) => ({ valor: n.id, texto: n.nombre }));
  const diario = cuentasDeDiario(d.cuentas);
  const efectivo = (diario.find((c) => c.tipo === 'efectivo') || diario[0]).id;
  // T12: un fijo nuevo propone la cuenta del último gasto o ingreso de ese tipo.
  const cuentaDe = (tipo) => {
    const u = ultimosUsados(d.movimientos, tipo)?.cuentaId;
    return u && diario.some((c) => c.id === u) ? u : efectivo;
  };
  const clientes = (d.clientes || []).filter((c) => !c.deleted).map((c) => ({ valor: c.id, texto: c.nombre }));
  // Categorías del perfil primero (mismo criterio que al anotar).
  const delOficio = () => perfilMod.categoriasDelOficio?.(d.ajustes, modulosEfectivos(d.ajustes, d)) ?? [...delPerfil];
  const delPerfil = new Set(perfilesDe(d.ajustes).flatMap((id) => PERFILES_GUIA.find((p) => p.id === id)?.categorias || []));
  const cuentaIni = editado?.cuentaId || cuentaDe(tipoIni);
  return hojaForm({
    titulo: editado ? 'Editar gasto o ingreso fijo' : 'Gasto o ingreso fijo',
    contenido: html`
      <form class="pila" novalidate>
        ${segmentado({ nombre: 'tipo', etiqueta: 'Es un', valor: tipoIni, opciones: [{ valor: 'gasto', texto: 'Gasto' }, { valor: 'ingreso', texto: 'Ingreso' }] })}
        ${campoTexto({ nombre: 'nombre', etiqueta: 'Nombre', valor: editado?.nombre || '', requerido: true, placeholder: 'Ej. Arriendo', attrs: { maxlength: '60', autocomplete: 'off', autofocus: true } })}
        ${campoDinero({ nombre: 'valor', etiqueta: 'Valor', valor: editado?.valor || null, requerido: true })}
        ${selector({ nombre: 'frecuencia', etiqueta: 'Se repite', valor: editado?.frecuencia || 'mensual', opciones: Object.entries(TEXTO_FRECUENCIA).map(([valor, texto]) => ({ valor, texto })) })}
        ${campoTexto({ nombre: 'cadaDias', etiqueta: 'Cada cuántos días', tipo: 'number', valor: editado?.cadaDias || '', attrs: { min: '1', step: '1', inputmode: 'numeric' } })}
        ${campoFecha({ nombre: 'fecha', etiqueta: editado ? 'Próxima fecha' : 'Primera fecha', valor: fechaIni, requerido: true })}
        ${selector({ nombre: 'cuentaId', etiqueta: 'Cuenta', valor: cuentaIni, opciones: cuentas, requerido: true })}
        <div class="campo"><label class="campo__etiqueta" for="rec-cat">Categoría</label><select class="campo__control" id="rec-cat" name="categoriaId"></select></div>
        ${mostrarNegocio(d, editado) ? selector({ nombre: 'negocioId', etiqueta: '¿De qué negocio es?', valor: editado?.negocioId || 'neg-personal', opciones: negocios }) : ''}
        ${masOpciones(html`
          ${clientes.length ? html`<div data-rec-cliente>${selector({ nombre: 'clienteId', etiqueta: 'Cliente (opcional)', valor: editado?.clienteId || '', opciones: [{ valor: '', texto: 'Ninguno' }, ...clientes] })}</div>` : ''}
          ${campoArea({ nombre: 'nota', etiqueta: 'Nota (opcional)', valor: editado?.nota || '', filas: 2 })}`, !!(editado?.nota || editado?.clienteId))}
        ${boton(editado ? 'Guardar cambios' : 'Guardar', { tipo: 'submit', bloque: true })}
        ${editado?.tipo === 'gasto' && editado.activo !== false ? boton('Ya pagué una parte', { variante: 'secundario', bloque: true, attrs: { 'data-abonar': '1' } }) : ''}
        ${editado ? html`${boton(editado.activo === false ? 'Reanudar' : 'Pausar', { variante: 'secundario', bloque: true, attrs: { 'data-pausar': '1' } })}
          ${boton('Borrar', { variante: 'texto', bloque: true, attrs: { 'data-borra': '1', 'data-eliminar': '1' } })}` : ''}
      </form>`,
  }, (el, cerrar) => {
    const form = $('form', el);
    abrirSiFalla(form);
    const sel = form.elements.categoriaId;
    const llenar = (tipo) => {
      const previa = sel.value || editado?.categoriaId;
      sel.replaceChildren(...ordenarCategorias(d.categorias.filter((c) => c.tipo === tipo), delOficio()).map((c) => new Option(c.nombre, c.id)));
      // X67: sin categoría elegida, «Otros» (no la primera del oficio: a un conductor le salía «Gasolina»).
      const otros = tipo === 'gasto' ? 'cat-otros-gasto' : 'cat-otros-ingreso';
      sel.value = [previa, otros].find((v) => [...sel.options].some((o) => o.value === v)) || sel.options[0]?.value || '';
    };
    const verCadaDias = () => { $('[name="cadaDias"]', form).closest('.campo').hidden = form.elements.frecuencia.value !== 'cada-n'; };
    const verCliente = (tipo) => { const w = $('[data-rec-cliente]', form); if (w) w.hidden = tipo !== 'ingreso'; };
    llenar(tipoIni); verCadaDias(); verCliente(tipoIni);
    // C26: si no tocó la categoría, el nombre sugiere una (medicamentos → Salud).
    let catTocada = !!editado;
    form.addEventListener('input', (ev) => {
      if (ev.target.name !== 'nombre' || catTocada) return;
      const tipo = form.elements.tipo.value;
      const id = categoriaPorNombre(ev.target.value, d.categorias.filter((c) => c.tipo === tipo));
      if (id && [...sel.options].some((o) => o.value === id)) sel.value = id;
    });
    if (!editado) form.elements.nombre?.focus({ preventScroll: true }); // T15: el primer campo es el nombre
    let cuentaTocada = false;
    form.addEventListener('change', (ev) => {
      if (ev.target.name === 'cuentaId') cuentaTocada = true;
      if (ev.target.name === 'categoriaId') catTocada = true;
      if (ev.target.name === 'tipo') {
        llenar(ev.target.value); verCliente(ev.target.value);
        if (!editado && !cuentaTocada) form.elements.cuentaId.value = cuentaDe(ev.target.value);
      }
      if (ev.target.name === 'frecuencia') verCadaDias();
    });
    $('[data-abonar]', form)?.addEventListener('click', () => { cerrar(null); setTimeout(() => abrirAbono(editado.id), 120); }); // la hoja cierra volviendo en el historial
    $('[data-pausar]', form)?.addEventListener('click', async () => {
      const activo = editado.activo === false; // X55: actualizar cambia este mismo objeto
      await store.actualizar('recurrentes', editado.id, { activo });
      toast(activo ? 'Reanudado' : 'En pausa: no aparecerá en Inicio', { tipo: 'ok' });
      cerrar(editado.id);
    });
    $('[data-eliminar]', form)?.addEventListener('click', async () => {
      if (await confirmar({ titulo: 'Borrar', mensaje: `¿Borrar «${editado.nombre}»? Lo que ya registraste no se borra.`, aceptar: 'Borrar', peligro: true })) {
        await store.borrar('recurrentes', editado.id);
        toast('Borrado', { tipo: 'info', duracion: 6000, accion: { texto: 'Deshacer', alTocar: () => store.fijar('recurrentes', editado.id, {}) } });
        cerrar(null);
      }
    });
    alEnviar(form, async (v) => {
      const cambioFecha = !editado || v.fecha !== fechaIni;
      const fecha = cambioFecha ? v.fecha : editado.proximaFecha;
      const campos = normalizarRecurrente({
        tipo: v.tipo, nombre: v.nombre, valor: Number.isInteger(v.valor) ? v.valor : 0, frecuencia: v.frecuencia,
        cadaDias: v.cadaDias, cuentaId: v.cuentaId, categoriaId: v.categoriaId || null, clienteId: clientes.length ? (v.tipo === 'ingreso' ? (v.clienteId || null) : null) : (editado?.clienteId || null), negocioId: negocioAlGuardar(v.negocioId, editado), nota: v.nota || '',
        activo: editado ? editado.activo !== false : true,
        // Si se cambia la fecha, la serie arranca desde ahí (así los siguientes cobros caen el mismo día).
        fechaInicio: cambioFecha ? v.fecha : editado.fechaInicio, proximaFecha: fecha,
      });
      // La serie se calcula desde fechaInicio: si cambia la frecuencia, hay que reanclar.
      if (editado && !cambioFecha && (campos.frecuencia !== editado.frecuencia || campos.cadaDias !== editado.cadaDias)) campos.fechaInicio = campos.proximaFecha;
      const { ok, errores } = validarRecurrente(campos);
      if (!ok) {
        const { fechaInicio, proximaFecha, ...resto } = errores;
        mostrarErrores(form, { ...resto, ...(fechaInicio || proximaFecha ? { fecha: fechaInicio || proximaFecha } : {}) });
        return;
      }
      // V11: un ingreso fijo que ya existe como servicio mensual del mismo cliente se cobraría dos veces.
      if (!editado && campos.tipo === 'ingreso') {
        const dup = fijoDuplicado({ id: null, nombre: campos.nombre, clienteId: campos.clienteId }, store.datos().recurrentes);
        if (dup && !(await confirmar({ titulo: '¿Ya lo tienes?', mensaje: `Ya tienes «${dup.nombre}» por ${formatoPesos(dup.valor)} cada mes. Si creas este también, te saldría dos veces.`, aceptar: 'Crear igual', cancelar: 'No crear' }))) return;
      }
      // T13: fecha ya pasada al crear → ¿ya lo pagaste? Si sí, arranca en la siguiente; si no, sale en Hoy como atrasado.
      let yaPagado = false;
      if (!editado && campos.proximaFecha < hoy()) {
        yaPagado = await confirmar({ titulo: campos.proximaFecha.slice(0, 7) === hoy().slice(0, 7) ? (campos.tipo === 'gasto' ? '¿Ya lo pagaste este mes?' : '¿Ya lo recibiste este mes?') : (campos.tipo === 'gasto' ? '¿Ya lo pagaste?' : '¿Ya lo recibiste?'), mensaje: `La fecha que pusiste (${formatoCorto(campos.proximaFecha)}) ya pasó. Si ya lo ${campos.tipo === 'gasto' ? 'pagaste' : 'recibiste'}, lo dejamos para la próxima vez; si no, saldrá en Hoy como atrasado.`, aceptar: campos.tipo === 'gasto' ? 'Sí, ya lo pagué' : 'Sí, ya lo recibí', cancelar: 'Todavía no' });
        if (yaPagado) campos.proximaFecha = siguienteFecha(campos, sumarDias(hoy(), -1)); // primera ocurrencia desde hoy, aunque la fecha sea de meses atrás
      }
      const antes = editado?.proximaFecha; // actualizar cambia este mismo objeto
      let aviso = 'Cambios guardados';
      const r = editado ? await store.actualizar('recurrentes', editado.id, campos) : await store.crear('recurrentes', campos);
      if (editado) {
        // Correr la fecha no pierde lo abonado. Bajar el valor puede dejarlo pagado: se dice y no se guarda la fecha, por si fue un error al teclear.
        if (antes !== r.proximaFecha) for (const m of store.datos().movimientos.filter((x) => x.parcial && x.recurrenteId === r.id && x.recurrenteFecha === fechaIni)) await store.actualizar('movimientos', m.id, { recurrenteFecha: r.proximaFecha });
        const p = loQueFalta(r, store.datos().movimientos);
        if (p.fecha !== r.proximaFecha) aviso = `Guardado. Con lo que abonaste queda pagado: sigue ${conEl(p.fecha)}`;
        else if (p.abonado > 0) aviso = `Cambios guardados. Te faltan ${formatoPesos(p.falta)}`;
      }
      // Con «El 15 y a fin de mes», otra fecha se corre al siguiente día de pago: se dice.
      if (campos.proximaFecha !== fecha && !yaPagado) toast(`Guardado: la próxima es ${conEl(r.proximaFecha)} (15 o fin de mes)`, { tipo: 'ok', duracion: 6000 });
      else toast(editado ? aviso : (yaPagado ? `Listo: aparecerá en Inicio ${conEl(r.proximaFecha)}` : (r.proximaFecha <= hoy() ? 'Listo: ya está en Inicio' : 'Listo: aparecerá en Inicio cuando se acerque su fecha')), { tipo: 'ok' });
      cerrar(r.id);
    });
  });
}

function filaRec(r) {
  const p = loQueFalta(r, store.datos().movimientos);
  return fila({
    avatar: signo(r.tipo !== 'gasto'),
    titulo: r.nombre,
    subtitulo: `${r.activo === false ? 'En pausa · ' : ''}${p.abonado > 0 ? `Abonaste ${formatoPesos(p.abonado)}, faltan ${formatoPesos(p.falta)} · ` : ''}Próxima: ${formatoCorto(p.fecha)} · ${TEXTO_FRECUENCIA[r.frecuencia] || ''}`,
    derecha: html`${cifra(r.valor, { tam: 's' })}${r.activo === false ? etiqueta('Pausado', 'neutro') : ''}`,
    attrs: { 'data-accion': 'editar', 'data-id': r.id },
  });
}

registrarPantalla('recurrentes', {
  titulo: 'Gastos e ingresos fijos',
  pestaña: 'ajustes',
  atras: 'ajustes',
  render(cont) {
    const recs = store.datos().recurrentes.filter((r) => r.tipo !== 'servicio').sort((a, b) => a.proximaFecha.localeCompare(b.proximaFecha));
    const gastos = recs.filter((r) => r.tipo === 'gasto');
    const ingresos = recs.filter((r) => r.tipo === 'ingreso');
    let cuotas = { total: 0 };
    try { cuotas = pagosDelMes(store.datos(), hoy()); } catch (e) { console.error('Cuotas del mes:', e?.message); }
    pintar(cont, html`
      <div class="pila pila--grande">
        ${recs.length || cuotas.total > 0 ? html`<div class="tarjeta">
          <div class="texto-2">Tus gastos fijos suman ${ayuda('recurrente')}</div>
          <div class="hilera hilera--envolver" style="align-items:baseline">${cifra(totalMensual(gastos, 'gasto'), { tam: 'xl' })}<span class="texto-2">al mes</span></div>
          ${cuotas.total > 0 ? html`<p class="texto-2 pequeno">Además este mes pagas ${formatoPesos(cuotas.total)} en cuotas de deudas y mínimos de tarjetas</p><a class="btn btn--secundario" href="#/deudas">Ver deudas</a>` : ''}
          ${ingresos.length ? html`<p class="texto-2 pequeno">Y esperas ${formatoPesos(totalMensual(ingresos, 'ingreso'))} al mes de ingresos fijos.</p>` : ''}
        </div>` : ''}
        <section class="pila pila--chica">
          <h2 class="seccion-titulo">Gastos fijos</h2>
          ${gastos.length ? html`<div class="lista">${gastos.map(filaRec)}</div>` : listaVacia({ icono: 'fijos', titulo: 'Aún no tienes gastos fijos', texto: 'Arriendo, celular, suscripciones… Luka$ te avisa el día que toca pagarlos.', accion: { texto: 'Nuevo gasto fijo', attrs: { 'data-accion': 'nuevo-gasto' } } })}
          ${gastos.length ? boton('Nuevo gasto fijo', { bloque: true, icono: 'mas', attrs: { 'data-accion': 'nuevo-gasto' } }) : ''}
        </section>
        <section class="pila pila--chica">
          <h2 class="seccion-titulo">Ingresos fijos</h2>
          ${ingresos.length ? html`<div class="lista">${ingresos.map(filaRec)}</div>` : html`<p class="texto-2 pequeno">Un sueldo, una pensión, un arriendo que recibes…</p>`}
          ${boton('Nuevo ingreso fijo', { variante: 'secundario', bloque: true, icono: 'mas', attrs: { 'data-accion': 'nuevo-ingreso' } })}
        </section>
      </div>`, {
      'nuevo-gasto': () => abrirFormRecurrente({ tipo: 'gasto' }),
      'nuevo-ingreso': () => abrirFormRecurrente({ tipo: 'ingreso' }),
      editar: (el) => abrirFormRecurrente({ id: el.dataset.id }),
    });
  },
});
