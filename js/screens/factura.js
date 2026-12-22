// «Llegó surtido»: varios productos en una sola hoja. Cada línea queda como una compra normal (se corrige o se borra
// sola desde la ficha del producto) y entre todas suman el total. Fiada con varios productos: UNA sola deuda.
import * as store from '../data/store.js';
import { html, $, $$, montar, toast, boton, campoTexto, campoDinero, campoFecha, selector, segmentado, leerFormulario } from '../ui/ui.js';
import { formatoPesos, leerPesos } from '../core/dinero.js';
import { esFechaValida, sumarDias, hoy } from '../core/fechas.js';
import { nuevoId } from '../data/esquema.js';
import { mostrarNegocio } from '../core/perfil.js';
import { validarDeuda } from '../core/deudas.js';
import { validarCompraTarjeta } from '../core/tarjetas.js';
import { armarFactura, deudaProveedor, deudaFactura, compraDeTarjeta } from '../core/inventario.js';
import { hojaForm, alEnviar, mostrarErroresSeguro, opcionesCuentas, asegurarCuenta } from './cuentas.js';
import { elegirCuenta } from '../ui/saldo.js';
import { estadoDe } from './tarjetas.js';
import { guardarCompraNueva, cuentaPorDefecto, avisoConDeshacer } from './inventario.js';

const linea = (i) => html`
  <div class="ng-linea" data-linea>
    ${campoTexto({ nombre: `nombre-${i}`, etiqueta: 'Producto', placeholder: 'Elige o escribe uno nuevo', attrs: { list: 'ng-productos', autocomplete: 'off', maxlength: '60' } })}
    <div class="rejilla-2">
      ${campoTexto({ nombre: `uni-${i}`, etiqueta: 'Unidades', tipo: 'number', attrs: { min: '1', step: '1', inputmode: 'numeric' } })}
      ${campoDinero({ nombre: `val-${i}`, etiqueta: 'Cuánto costó en total', valor: null })}
    </div>
    ${campoDinero({ nombre: `pre-${i}`, etiqueta: 'Lo vendes a (cada uno, opcional)', valor: null })}
    <span class="texto-3" data-gana aria-live="polite"></span>
    ${i ? boton('Quitar', { variante: 'texto', attrs: { 'data-quitar': '1', 'aria-label': 'Quitar este producto' } }) : ''}
  </div>`;

export async function abrirFactura() {
  if (!(await asegurarCuenta())) return null;
  const d = store.datos();
  const productos = d.productos.filter((p) => !p.archivado).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const tarjetas = (d.tarjetas || []).filter((t) => !t.archivada);
  const negocioIni = (d.negocios.find((n) => n.id === 'neg-compraventa') || d.negocios.find((n) => n.id !== 'neg-personal') || d.negocios[0] || { id: 'neg-personal' }).id;

  return hojaForm({
    titulo: 'Llegó surtido',
    ancho: 'ancho',
    contenido: html`
      <form class="pila ng-carrito" novalidate>
        <datalist id="ng-productos">${productos.map((p) => html`<option value="${p.nombre}"></option>`)}</datalist>
        ${campoTexto({ nombre: 'proveedor', etiqueta: 'Proveedor (opcional)', placeholder: '¿Quién te lo trajo?' })}
        <div class="pila" data-lineas></div>
        ${boton('+ Otro producto', { variante: 'secundario', bloque: true, attrs: { 'data-agregar': '1' } })}
        ${segmentado({ nombre: 'pago', etiqueta: '¿Cómo la pagaste?', valor: 'cuenta', opciones: [{ valor: 'cuenta', texto: '💵 De una cuenta' }, { valor: 'deuda', texto: '📒 Lo quedo debiendo' }, ...(tarjetas.length ? [{ valor: 'tarjeta', texto: '💳 Con tarjeta' }] : [])] })}
        <div data-solo="cuenta">${selector({ nombre: 'cuentaId', etiqueta: 'Pagado desde', valor: cuentaPorDefecto(d, 'sale') || '', opciones: opcionesCuentas(d) })}</div>
        ${tarjetas.length ? html`<div class="pila" data-solo="tarjeta" hidden>
          ${selector({ nombre: 'tarjetaId', etiqueta: 'Tarjeta', valor: tarjetas[0].id, opciones: tarjetas.map((t) => ({ valor: t.id, texto: t.ultimos4 ? `${t.nombre} ••${t.ultimos4}` : t.nombre })) })}
          ${campoTexto({ nombre: 'cuotas', etiqueta: 'Cuotas (1 a 36)', tipo: 'number', valor: 1, attrs: { min: '1', max: '36', step: '1', inputmode: 'numeric' } })}
        </div>` : ''}
        <div data-solo="deuda" hidden>${campoFecha({ nombre: 'fechaPago', etiqueta: '¿Cuándo le pagas?', valor: sumarDias(hoy(), 15) })}</div>
        ${campoFecha({ nombre: 'fecha', etiqueta: 'Fecha', valor: hoy(), requerido: true })}
        ${mostrarNegocio(d) ? selector({ nombre: 'negocioId', etiqueta: 'Negocio de los productos nuevos', valor: negocioIni, opciones: d.negocios.map((n) => ({ valor: n.id, texto: n.nombre })) }) : ''}
        <div class="hoja__pie pila pila--chica">
          <div class="ng-total" data-total aria-live="polite"></div>
          ${boton('Guardar factura', { tipo: 'submit', bloque: true })}
        </div>
      </form>`,
  }, (el, cerrar) => {
    const form = $('form', el);
    const caja = $('[data-lineas]', form);
    let sig = 0;
    const agregar = () => {
      const tmp = document.createElement('div');
      montar(tmp, linea(sig++));
      caja.append(tmp.firstElementChild);
    };
    const leer = () => $$('[data-linea]', caja).map((div) => {
      const de = (pre) => div.querySelector(`[name^="${pre}-"]`);
      return { div, nombre: de('nombre').value, unidades: Number(de('uni').value), valor: leerPesos(de('val').value) || 0, precio: leerPesos(de('pre').value) || 0 };
    });
    const sincronizar = () => {
      const pago = leerFormulario(form).pago || 'cuenta';
      form.querySelectorAll('[data-solo]').forEach((x) => { x.hidden = x.dataset.solo !== pago; });
      const ls = leer();
      for (const l of ls) {
        const p = armarFactura([l], productos).lineas[0].producto;
        const precio = l.precio || p?.precio || 0;
        const gana = precio && l.unidades >= 1 && l.valor ? precio - Math.round(l.valor / l.unidades) : null;
        l.div.querySelector('[data-gana]').textContent = [
          l.nombre.trim() && !p ? 'Producto nuevo' : '',
          gana === null ? '' : `${gana >= 0 ? 'Ganas' : 'Pierdes'} ${formatoPesos(Math.abs(gana))} por unidad${l.precio ? '' : ` (lo vendes a ${formatoPesos(precio)})`}`,
        ].filter(Boolean).join(' · ');
      }
      montar($('[data-total]', form), html`<div class="ng-total__fila"><span>Total de la factura</span><b>${formatoPesos(ls.reduce((s, l) => s + l.valor, 0))}</b></div>`);
    };
    form.addEventListener('input', sincronizar);
    form.addEventListener('change', sincronizar);
    form.addEventListener('click', (ev) => {
      const t = ev.target instanceof Element ? ev.target : null;
      if (t?.closest('[data-agregar]')) { agregar(); sincronizar(); caja.lastElementChild.querySelector('input').focus(); }
      if (t?.closest('[data-quitar]')) { t.closest('[data-linea]').remove(); sincronizar(); }
    });
    agregar();
    sincronizar();

    alEnviar(form, async (v) => {
      const escritas = leer();
      const f = armarFactura(escritas, productos);
      // Los errores vienen por posición; el campo lleva el número con el que se creó su línea.
      const errores = {};
      for (const [k, msg] of Object.entries(f.errores)) {
        const [campo, i] = k.split('-');
        errores[escritas[Number(i)].div.querySelector(`[name^="${campo}-"]`).name] = msg;
      }
      const pago = v.pago || 'cuenta';
      const proveedor = String(v.proveedor || '').trim();
      if (!esFechaValida(v.fecha)) errores.fecha = 'Elige una fecha válida';
      let tarjeta = null;
      const cuotas = v.cuotas === '' || v.cuotas == null ? 1 : Number(v.cuotas);
      if (pago === 'deuda') {
        if (!proveedor) errores.proveedor = '¿A quién le debes?';
        if (!esFechaValida(v.fechaPago)) errores.fechaPago = 'Elige cuándo le pagas';
        else if (v.fechaPago < v.fecha) errores.fechaPago = 'No puede ser antes de la compra';
      }
      if (pago === 'tarjeta') {
        tarjeta = store.obtener('tarjetas', v.tarjetaId);
        if (!tarjeta) errores.tarjetaId = 'Elige una tarjeta';
        else if (f.ok) { // el cupo se mira contra el total de la factura
          const todo = compraDeTarjeta({ movInventarioId: 'x', tarjetaId: tarjeta.id, cuotas, valor: f.total, fecha: v.fecha, producto: 'surtido', unidades: 1 });
          const vt = validarCompraTarjeta({ tarjeta, estado: estadoDe(store.datos(), tarjeta, hoy()), compra: todo });
          Object.assign(errores, vt.errores);
          if (vt.errores.valor) toast(vt.errores.valor, { tipo: 'error', duracion: 5000 });
          delete errores.valor;
          if (!vt.ok && !Object.keys(errores).length) return;
        }
      }
      mostrarErroresSeguro(form, errores);
      if (Object.keys(errores).length || !f.ok) return;
      const negocioId = v.negocioId || negocioIni;
      const varias = f.lineas.length > 1;
      const comun = pago === 'deuda' && varias ? deudaFactura({ id: nuevoId(), proveedor, valor: f.total, productos: f.lineas.length, fecha: v.fecha, fechaPago: v.fechaPago, negocioId }) : null;
      const deudaDe = (l, p) => deudaProveedor({ id: nuevoId(), compraId: nuevoId(), proveedor, valor: l.valor, fecha: v.fecha, fechaPago: v.fechaPago, negocioId: p.negocioId, producto: p.nombre, unidades: l.unidades });
      if (pago === 'deuda') {
        const r = validarDeuda(comun || deudaDe(f.lineas[0], f.lineas[0].producto || { nombre: f.lineas[0].nombre, negocioId }));
        if (!r.ok) { toast(Object.values(r.errores)[0], { tipo: 'error' }); return; }
      }
      let cuentaId = null;
      if (pago === 'cuenta') {
        cuentaId = await elegirCuenta({ cuentaId: v.cuentaId, valor: f.total });
        if (!cuentaId) return;
      }
      const hechos = [];
      const precios = [];
      const deshacer = async () => {
        for (const [col, id] of [...hechos].reverse()) await store.borrar(col, id);
        for (const [id, precio] of precios) await store.actualizar('productos', id, { precio });
      };
      try {
        if (comun) hechos.push(['deudas', (await store.crear('deudas', comun)).id]);
        for (const l of f.lineas) {
          let p = l.producto;
          if (!p) {
            p = await store.crear('productos', { nombre: l.nombre, suelto: false, costo: Math.round(l.valor / l.unidades), precio: l.precio, negocioId, minimo: 0, archivado: false, nota: '' });
            hechos.push(['productos', p.id]);
          } else if (l.precio && l.precio !== p.precio) {
            precios.push([p.id, p.precio || 0]);
            await store.actualizar('productos', p.id, { precio: l.precio });
          }
          const enTarjeta = tarjeta ? compraDeTarjeta({ movInventarioId: nuevoId(), tarjetaId: tarjeta.id, cuotas, valor: l.valor, fecha: v.fecha, producto: p.nombre, unidades: l.unidades, negocioId: p.negocioId, nota: proveedor }) : null;
          hechos.push(...await guardarCompraNueva({ producto: p, unidades: l.unidades, valor: l.valor, fecha: v.fecha, nota: proveedor ? `Proveedor: ${proveedor}` : '', cuentaId, enTarjeta, deuda: pago === 'deuda' && !comun ? deudaDe(l, p) : null, deudaComun: comun }));
        }
      } catch (e) {
        console.error('Factura:', e?.message);
        await deshacer().catch(() => {});
        toast('No se pudo guardar la factura. No se anotó nada: intenta de nuevo.', { tipo: 'error', duracion: 5000 });
        return;
      }
      const donde = tarjeta ? `en tu tarjeta ${tarjeta.nombre}` : pago === 'deuda' ? `le debes a ${proveedor}` : `salió de ${store.obtener('cuentas', cuentaId)?.nombre || 'tu cuenta'}`;
      avisoConDeshacer(`Surtido guardado: ${formatoPesos(f.total)} ${donde}`, deshacer);
      cerrar(true);
    });
  });
}
