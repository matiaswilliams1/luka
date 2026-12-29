// Guía de inicio: máximo tres pasos (para qué, qué negocio si aplica y cuánta plata hay hoy). Lo demás se ofrece dentro de la app.
// Nada se guarda hasta «Terminar». Se puede repetir desde el Menú (precarga lo que ya existe).
import * as store from '../data/store.js';
import { MODULOS_ACTIVABLES, NEGOCIOS_GUIA, modulosEfectivos } from '../data/esquema.js';
import { registrarPantalla } from '../ui/router.js';
import { html, montar, delegar, boton, icono, celebrar, toast, confirmar, $ } from '../ui/ui.js';
import { revisarPesos } from '../core/dinero.js';
import { normalizarNombre } from '../core/nota.js';
import { PERFILES_GUIA, categoriasACrear, perfilDeGuia, perfilesDeGuia, perfilesDe, TIPOS_NEGOCIO, alternarTipo, negociosDeTipos } from '../core/perfil.js';
import { ofrecerRecordatorio } from '../ui/recordatorios.js';
import { pausa } from './cuentas.js';

const PARA_QUE = [
  { id: 'gastos', icono: 'cuentas', texto: 'Controlar mis gastos' },
  { id: 'deudas', icono: 'deudas', texto: 'Salir de deudas' },
  { id: 'negocio', icono: 'negocio', texto: 'Llevar mi negocio' },
  { id: 'presto', icono: 'prestamo', texto: 'Cobrar lo que presto' },
];
const DIA_A_DIA = ['empleado', 'pensionado', 'estudiante'];

const SUGERIDAS = [
  { nombre: 'Efectivo', tipo: 'efectivo', icono: 'efectivo' },
  { nombre: 'Nequi', tipo: 'nequi', icono: 'celular' },
  { nombre: 'Nubank', tipo: 'nubank', icono: 'tarjeta' },
  { nombre: 'Banco', tipo: 'banco', icono: 'banco' },
];

const TIPOS = [['efectivo', 'Efectivo'], ['nequi', 'Nequi'], ['nubank', 'Nubank'], ['banco', 'Banco'], ['inversion', 'Inversión'], ['otra', 'Otra']];

// Id fijo por nombre: la misma cuenta creada en dos celulares es una sola al unirlos.
export const idCuentaGuia = (nombre) => `cta-guia-${normalizarNombre(nombre).replace(/\s+/g, '-')}`;

// Marca en el estado lo que está mal en ese paso (1 negocio, 2 cuentas). true = no se puede seguir.
export function revisarPaso(est, paso) {
  let mal = false;
  if (paso === 1) { est.errorTipo = !!est.negocio && !est.tipos.size && !['compraventa', 'servicios'].some((m) => est.modsIni?.has(m)); mal = est.errorTipo; }
  if (paso === 2) {
    const vistos = new Set();
    for (const c of est.cuentas) {
      if (!c.activa || c.yaLaTiene) continue;
      const nombre = normalizarNombre(c.nombre.trim() || c.porDefecto || '');
      const yaExiste = !c.creadoId && !!String(c.saldoTexto || '').trim() && est.existentes?.some((x) => normalizarNombre(x.nombre || '') === nombre);
      c.errorRepetida = !!nombre && (vistos.has(nombre) || !!yaExiste);
      vistos.add(nombre);
      c.errorNombre = !!c.extra && !c.nombre.trim() && !!String(c.saldoTexto || '').trim();
      if (c.errorNombre || c.errorRepetida || revisarPesos(c.saldoTexto).aviso) mal = true;
    }
  }
  return mal;
}

// ---------- Borrador: recargar o salir a la mitad no pierde nada (solo en este aparato) ----------
const claveBorrador = () => {
  let quien = 'local';
  try { if (localStorage.getItem('luka.modo') === 'google') quien = JSON.parse(localStorage.getItem('luka.sesion'))?.email || 'google'; } catch { /* sin almacenamiento */ }
  return `luka.guia.${quien}`;
};
// Si los módulos cambiaron por otro lado, el borrador ya no vale: no debe pisarlos.
const baseBorrador = () => { const a = store.datos().ajustes || {}; return JSON.stringify([a.modulos, a.perfiles, a.tiposNegocio, a.guia, a.letraGrande]); };
const CONJUNTOS = ['tipos', 'mods', 'modsIni', 'perfiles'];

function guardarBorrador(est) {
  if (!est.tocada && !est.paso) return;
  const { existentes, guardando, ...resto } = est;
  try { localStorage.setItem(claveBorrador(), JSON.stringify({ base: baseBorrador(), est: resto }, (k, v) => (v instanceof Set ? [...v] : v))); } catch { /* sin almacenamiento */ }
}
const borrarBorrador = () => { try { localStorage.removeItem(claveBorrador()); } catch { /* sin almacenamiento */ } };

function recuperarBorrador(est) {
  let b = null;
  try { b = JSON.parse(localStorage.getItem(claveBorrador())); } catch { /* sin borrador */ }
  if (!b?.est || !('negocio' in b.est) || b.base !== baseBorrador()) return est;
  Object.assign(est, b.est);
  for (const k of CONJUNTOS) est[k] = new Set(est[k]);
  for (const c of est.cuentas) if (!c.extra && !c.creadoId) c.yaLaTiene = est.existentes.some((x) => x.tipo === c.tipo);
  return est;
}

function estadoInicial() {
  const d = store.datos();
  const existentes = d.cuentas.filter((c) => !c.archivada);
  const mods = modulosEfectivos(d.ajustes, d);
  const tipos = new Set(d.ajustes?.tiposNegocio || []);
  if (d.ajustes?.perfil === 'tienda') tipos.add('tienda');
  for (const id of perfilesDe(d.ajustes)) if (id === 'conductor' || id === 'domicilios') tipos.add(id);
  const perfiles = new Set(perfilesDe(d.ajustes).filter((id) => PERFILES_GUIA.some((p) => p.id === id)));
  return {
    paso: 0,
    tipos,
    quiereGastos: perfiles.has('gastos'),
    negocio: [...tipos].some((t) => t !== 'prestamista' && t !== 'ninguno') || ['compraventa', 'servicios'].some((m) => mods.has(m)),
    modsIni: new Set(mods),
    mods: new Set(mods),
    perfiles,
    existentes,
    cuentas: SUGERIDAS.map((s, i) => ({
      key: `n${i}`, nombre: '', porDefecto: s.nombre, tipo: s.tipo, icono: s.icono, activa: s.tipo === 'efectivo', saldo: null,
      yaLaTiene: existentes.some((c) => c.tipo === s.tipo), creadoId: null,
    })),
    extras: 0,
    letraGrande: !!d.ajustes?.letraGrande,
    letraTocada: false,
    guardando: false,
  };
}

// El paso 1 (qué negocio) solo sale si marcó «Llevar mi negocio».
const totalPasos = (est) => (est.negocio ? 3 : 2);
const numeroPaso = (est) => (est.paso === 2 ? totalPasos(est) : est.paso + 1);

// ---------- Vistas de cada paso ----------

const cabeza = (ic, titulo, texto) => html`
  <div class="n-guia__cabeza">
    <div class="n-guia__emoji" aria-hidden="true">${icono(ic, { tam: 48 })}</div>
    <h1>${titulo}</h1>
    ${texto ? html`<p class="texto-2">${texto}</p>` : ''}
  </div>`;

const chip = (on, accion, o) => html`
  <button type="button" class="n-chip-grande ${on ? 'n-chip-grande--on' : ''}" aria-pressed="${on ? 'true' : 'false'}" data-accion="${accion}" data-id="${o.id}">
    <span class="n-chip-grande__emoji" aria-hidden="true">${icono(o.icono, { tam: 30 })}</span>
    <span class="n-chip-grande__texto">${o.texto}${o.sub ? html`<small>${o.sub}</small>` : ''}</span>
    ${on ? html`<span class="pf-marca" aria-hidden="true">${icono('check', { tam: 20 })}</span>` : ''}
  </button>`;

const marcado = (est, id) => (id === 'gastos' ? est.quiereGastos : id === 'deudas' ? est.mods.has('deudas') : id === 'negocio' ? est.negocio : est.tipos.has('prestamista') || est.mods.has('prestamos'));

function pasoParaQue(est) {
  return html`
    ${cabeza('inicio', '¿Para qué vas a usar Luka$?', 'Marca las que quieras. Todo se puede cambiar después.')}
    <div class="n-guia__opciones">${PARA_QUE.map((o) => chip(marcado(est, o.id), 'toggle-para', o))}</div>
    <div class="n-guia__subtitulo">¿Y en tu día a día? (opcional)</div>
    <div class="n-guia__opciones">${PERFILES_GUIA.filter((o) => DIA_A_DIA.includes(o.id)).map((o) => chip(est.perfiles.has(o.id), 'toggle-perfil', o))}</div>
    <p class="campo__ayuda centro">Siempre tendrás cuentas, gastos, ingresos y gastos fijos. Lo demás está en Menú › Ver todo.</p>`;
}

function pasoNegocio(est) {
  return html`
    ${cabeza('negocio', '¿Qué negocio tienes?', 'Marca los que sean.')}
    ${est.errorTipo ? html`<div class="campo campo--error"><div class="campo__error" role="alert">Elige tu negocio para seguir</div></div>` : ''}
    <div class="n-guia__opciones">${TIPOS_NEGOCIO.map((o) => chip(est.tipos.has(o.id), 'toggle-tipo', o))}</div>`;
}

// Marcar un tipo prende su módulo o perfil; desmarcarlo quita solo lo que ese botón había puesto.
function tocarTipo(est, id) {
  const antes = est.tipos;
  est.tipos = new Set(alternarTipo([...antes], id));
  for (const t of TIPOS_NEGOCIO) {
    const esta = est.tipos.has(t.id);
    if (esta === antes.has(t.id)) continue;
    if (t.perfil) { if (esta) est.perfiles.add(t.perfil); else if (!(t.perfil === 'gastos' && est.quiereGastos)) est.perfiles.delete(t.perfil); }
    if (t.mod && esta) est.mods.add(t.mod);
    else if (t.mod && !est.modsIni.has(t.mod) && !TIPOS_NEGOCIO.some((x) => x.mod === t.mod && est.tipos.has(x.id))) est.mods.delete(t.mod);
  }
  if (est.tipos.size) est.errorTipo = false;
}

function tocarParaQue(est, id) {
  const on = !marcado(est, id);
  if (id === 'gastos') { est.quiereGastos = on; if (on) est.perfiles.add('gastos'); else est.perfiles.delete('gastos'); }
  else if (id === 'deudas') { if (on) est.mods.add('deudas'); else est.mods.delete('deudas'); }
  else if (id === 'presto') {
    if (on !== est.tipos.has('prestamista')) tocarTipo(est, 'prestamista');
    if (!on) est.mods.delete('prestamos');
  } else {
    est.negocio = on;
    if (!on) for (const t of [...est.tipos]) if (t !== 'prestamista') tocarTipo(est, t);
    for (const m of ['compraventa', 'servicios']) if (!on) est.mods.delete(m); else if (est.modsIni.has(m)) est.mods.add(m);
  }
}

function pasoCuentas(est) {
  return html`
    ${cabeza('efectivo', '¿Cuánta plata tienes hoy?', 'Prende donde la guardas y escribe cuánto hay. Puedes dejarlo en blanco y completarlo después.')}
    <div class="n-guia__lista">
      ${est.existentes.map((c) => html`<div class="n-guia__fila n-guia__fila--on"><span class="n-guia__tipo">${icono('check')}</span><div class="n-guia__cuerpo"><strong>${c.nombre}</strong><div class="texto-2 pequeno">Ya la tienes</div></div></div>`)}
      ${est.cuentas.map((c, i) => c.yaLaTiene ? '' : html`
        <div class="n-guia__fila ${c.activa ? 'n-guia__fila--on' : ''}">
          <button type="button" class="n-switch" role="switch" aria-checked="${c.activa ? 'true' : 'false'}" aria-label="Usar ${c.nombre || c.porDefecto || 'esta cuenta'}" data-accion="toggle-cuenta" data-i="${i}"><span class="n-switch__bola"></span></button>
          <div class="n-guia__cuerpo">
            ${c.extra ? html`<div class="rejilla-2">
              <div class="campo${c.errorNombre || c.errorRepetida ? ' campo--error' : ''}"><input class="campo__control" data-k="cuenta-nombre" data-i="${i}" value="${c.nombre}" placeholder="Nombre de la cuenta" maxlength="40" aria-label="Nombre de la cuenta">${c.errorNombre || c.errorRepetida ? html`<div class="campo__error" role="alert">${c.errorRepetida ? 'Ya hay otra cuenta con ese nombre: ponle uno distinto' : 'Ponle un nombre a esta cuenta'}</div>` : ''}</div>
              <select class="campo__control" data-k="cuenta-tipo" data-i="${i}" aria-label="Tipo de cuenta">${TIPOS.map(([v, t]) => html`<option value="${v}" ${c.tipo === v ? 'selected' : ''}>${t}</option>`)}</select>
            </div>`
              : html`<div class="n-guia__nombre"><span aria-hidden="true">${icono(c.icono)}</span> <input class="campo__control" id="gs-nombre-${i}" data-k="cuenta-nombre" data-i="${i}" value="${c.nombre}" placeholder="${c.porDefecto || 'Nombre de la cuenta'}" maxlength="40" aria-label="Nombre de la cuenta"></div>${c.errorRepetida ? html`<div class="campo__error" role="alert">Ya hay otra cuenta con ese nombre: ponle uno distinto</div>` : ''}`}
            ${c.activa ? html`<div class="campo"><label class="campo__etiqueta" for="gs-saldo-${i}">Saldo de hoy</label><div class="campo--dinero n-guia__dinero"><span class="campo__prefijo" aria-hidden="true">$</span><input class="campo__control" id="gs-saldo-${i}" data-dinero data-k="cuenta-saldo" data-i="${i}" value="${c.saldoTexto ?? c.saldo ?? ''}" placeholder="0" inputmode="numeric"></div></div>` : ''}
          </div>
        </div>`)}
    </div>
    ${boton('+ Agregar otra cuenta', { variante: 'secundario', bloque: true, attrs: { 'data-accion': 'otra-cuenta' } })}`;
}

// Negocios que crea la guía (con su nombre de fábrica; se cambian en Menú › Negocios).
const filasNegocios = (est) => {
  const deTipo = negociosDeTipos([...est.tipos]);
  const resto = Object.entries(NEGOCIOS_GUIA).filter(([mod]) => est.mods.has(mod) && !deTipo.some((n) => n.mod === mod)).map(([, [id, nombre]]) => ({ id, nombre }));
  return [...deTipo, ...resto];
};

const ofreceLetra = (est) => est.perfiles.has('pensionado') || !!store.datos().ajustes?.letraGrande;

const letra = (est) => (ofreceLetra(est) ? html`<button type="button" class="pf-letra" role="switch" aria-checked="${est.letraGrande ? 'true' : 'false'}" data-accion="toggle-letra">
  <span class="pf-letra__texto"><strong>Letra grande</strong><small>Agranda los textos de toda la app. La puedes cambiar en Menú.</small></span>
  <span class="n-switch" aria-hidden="true"><span class="n-switch__bola"></span></span>
</button>` : '');

// ---------- Guardado ----------

async function terminar(est, salir) {
  const yaTenias = [];
  for (const c of est.cuentas) {
    const nombreCuenta = (c.nombre.trim() || c.porDefecto || '');
    if (c.yaLaTiene || !c.activa || !nombreCuenta) continue;
    const igual = !c.creadoId && store.datos().cuentas.find((x) => !x.deleted && !x.archivada && normalizarNombre(x.nombre || '') === normalizarNombre(nombreCuenta));
    if (igual) { yaTenias.push(nombreCuenta); continue; }
    if (!c.creadoId) {
      const campos = { nombre: nombreCuenta, tipo: c.tipo, saldoInicial: Number.isInteger(c.saldo) ? c.saldo : 0, ...(c.saldo == null ? { saldoPorPoner: true } : {}), archivada: false };
      const id = idCuentaGuia(nombreCuenta);
      const usado = store.documento().colecciones.cuentas.some((x) => x.id === id); // cuenta también las borradas
      c.creadoId = (usado ? await store.crear('cuentas', campos) : await store.fijar('cuentas', id, campos)).id;
    }
  }
  for (const { id, nombre } of filasNegocios(est)) if (!store.obtener('negocios', id)) await store.fijar('negocios', id, { nombre });
  for (const c of categoriasACrear([...est.perfiles], store.datos().categorias)) {
    await store.fijar('categorias', c.id, { nombre: c.nombre, emoji: c.emoji, tipo: c.tipo, deleted: false });
  }
  const modulos = Object.fromEntries(MODULOS_ACTIVABLES.map((k) => [k, est.mods.has(k)]));
  const ajustesGuia = { modulos, guia: 'hecha', perfiles: perfilesDeGuia([...est.perfiles]), tiposNegocio: [...est.tipos] };
  ajustesGuia.perfil = est.tipos.has('tienda') ? 'tienda' : perfilDeGuia([...est.perfiles]);
  const conLetra = ofreceLetra(est);
  if (conLetra) ajustesGuia.letraGrande = est.letraGrande;
  await store.guardarAjustes(ajustesGuia);
  if (conLetra) document.documentElement.classList.toggle('letra-grande', est.letraGrande);
  celebrar('¡Luka$ está lista!');
  if (yaTenias.length) toast(`Ya tenías: ${yaTenias.join(', ')}. No se duplicaron.`, { duracion: 7000 });
  await ofrecerRecordatorio();
  await pausa(); // la hoja cierra volviendo en el historial: sin esto, ese «atrás» deshace el salto a Inicio
  await salir();
}

async function saltar(est, salir) {
  await store.guardarAjustes({ guia: 'descartada', modulos: Object.fromEntries(MODULOS_ACTIVABLES.map((k) => [k, est.modsIni.has(k)])) }); // lo marcado no se guarda, como dice la pregunta
  await salir();
}

// ---------- Pantalla ----------

registrarPantalla('guia', {
  titulo: 'Guía de inicio',
  pestaña: 'ajustes',
  vivo: false, // tiene campos a medio escribir: no se repinta sola
  render(cont) {
    const est = recuperarBorrador(estadoInicial());
    const vista = () => {
      const cuerpo = est.paso === 2 ? html`${pasoCuentas(est)}${letra(est)}` : [pasoParaQue, pasoNegocio][est.paso](est);
      const ultimo = est.paso === 2;
      return html`
        <div class="n-guia">
          <div class="n-guia__arriba">
            <div class="n-guia__puntos" role="img" aria-label="Paso ${numeroPaso(est)} de ${totalPasos(est)}">${Array.from({ length: totalPasos(est) }, (_, i) => html`<span class="n-guia__punto-i ${i < numeroPaso(est) ? 'n-guia__punto-i--on' : ''}"></span>`)}</div>
            ${!ultimo ? boton('Saltar', { variante: 'texto', attrs: { 'data-accion': 'saltar' } }) : ''}
          </div>
          <div class="n-guia__paso pila pila--grande">${cuerpo}</div>
          <div class="rc-guia-espacio" aria-hidden="true"></div>
          <div class="n-guia__pie">
            ${est.paso > 0 ? boton('Atrás', { variante: 'secundario', attrs: { 'data-accion': 'atras' } }) : ''}
            ${ultimo ? boton('Terminar', { attrs: { 'data-accion': 'terminar' } }) : boton('Siguiente', { attrs: { 'data-accion': 'siguiente' } })}
          </div>
        </div>`;
    };
    const pintar = (arriba = true) => {
      const y = window.scrollY; montar(cont, vista()); window.scrollTo(0, arriba ? 0 : y);
      guardarBorrador(est);
      // C31: al entrar a un paso no se aceptan clics hasta que termine la animación (o 400 ms).
      const raiz = $('.n-guia', cont);
      if (arriba && raiz) {
        raiz.inert = true;
        const soltar = () => { raiz.inert = false; };
        $('.n-guia__paso', raiz)?.addEventListener('animationend', soltar, { once: true });
        setTimeout(soltar, 400);
      }
    };
    pintar();

    // Cada paso deja una entrada en el historial (`n` = cuántas): el «atrás» del celular vuelve un paso sin perder nada.
    let terminada = false;
    let nivel = history.state?.n || 0;
    const avanzar = () => { nivel = (history.state?.n || 0) + 1; history.pushState({ guia: est.paso, n: nivel }, ''); pintar(); };
    const alAtrasCelular = () => {
      if (terminada || history.state?.hoja || !location.hash.startsWith('#/guia')) return;
      const n = history.state?.n || 0, atras = n < nivel;
      nivel = n;
      let paso = history.state?.guia ?? 0;
      // Tras salir y volver, el historial viejo puede apuntar más adelante: «atrás» nunca salta hacia delante.
      if (atras && paso >= est.paso) paso = Math.max(0, est.paso - 1);
      if (paso === 1 && !est.negocio) paso = 0;
      if (paso !== est.paso) { est.paso = paso; pintar(); }
    };
    // Lo que no deja avanzar puede estar arriba, fuera de la vista: se sube hasta allá.
    const irAlError = () => {
      pintar(false);
      const c = $('.campo--error', cont);
      if (!c) return;
      c.scrollIntoView({ block: 'center' });
      $('input, select', c)?.focus({ preventScroll: true });
    };
    window.addEventListener('popstate', alAtrasCelular);
    // Al salir se borran esas entradas: el «atrás» desde Inicio no vuelve a pasos viejos.
    const salir = async () => {
      terminada = true;
      borrarBorrador();
      const n = history.state?.n || 0;
      if (n) await new Promise((r) => { window.addEventListener('popstate', r, { once: true }); history.go(-n); });
      location.replace('#/inicio');
    };

    const quitarClics = delegar(cont, 'click', '[data-accion]', async (ev, el) => {
      const a = el.dataset.accion;
      const i = Number(el.dataset.i);
      if (!['siguiente', 'atras', 'saltar', 'terminar'].includes(a)) est.tocada = true;
      if (a === 'siguiente') {
        if (revisarPaso(est, est.paso)) { irAlError(); return; }
        est.paso = est.paso === 0 && !est.negocio ? 2 : Math.min(2, est.paso + 1);
        avanzar();
      }
      else if (a === 'atras') {
        if (history.state?.guia === est.paso) history.back();
        else { est.paso = est.paso === 2 && !est.negocio ? 0 : Math.max(0, est.paso - 1); pintar(); }
      }
      else if (a === 'toggle-tipo') { tocarTipo(est, el.dataset.id); pintar(false); }
      else if (a === 'toggle-para') { tocarParaQue(est, el.dataset.id); pintar(false); }
      else if (a === 'toggle-perfil') { const id = el.dataset.id; if (est.perfiles.has(id)) est.perfiles.delete(id); else est.perfiles.add(id); if (id === 'pensionado' && !est.letraTocada) est.letraGrande = est.perfiles.has(id); pintar(false); }
      else if (a === 'toggle-letra') { est.letraGrande = !est.letraGrande; est.letraTocada = true; pintar(false); }
      else if (a === 'toggle-cuenta') { est.cuentas[i].activa = !est.cuentas[i].activa; pintar(false); }
      else if (a === 'otra-cuenta') { est.cuentas.push({ key: `n${100 + est.extras++}`, nombre: '', tipo: 'otra', icono: 'cuentas', activa: true, saldo: null, extra: true, yaLaTiene: false, creadoId: null }); pintar(false); }
      else if (a === 'saltar' || a === 'terminar') {
        if (est.guardando) return;
        const malo = a === 'terminar' && [1, 2].find((p) => revisarPaso(est, p));
        if (malo) { est.paso = malo; irAlError(); return; }
        if (a === 'saltar' && est.tocada) {
          if (!(await confirmar({ titulo: '¿Saltar la guía?', mensaje: 'Lo que marcaste aquí no se guarda.', aceptar: 'Saltar', cancelar: 'Seguir en la guía' }))) return;
          await pausa(); // la pregunta cierra volviendo en el historial
        }
        est.guardando = true; el.disabled = true;
        try { if (a === 'saltar') await saltar(est, salir); else await terminar(est, salir); }
        catch (e) { console.error('Guía:', e?.message); toast('No se pudo guardar todo. Intenta de nuevo; lo que ya quedó guardado no se duplica', { tipo: 'error' }); }
        finally { est.guardando = false; el.disabled = false; }
      }
    });

    // Los campos de texto actualizan el estado sin repintar (no se pierde el cursor).
    const quitarEntradas = delegar(cont, 'input', '[data-k]', (ev, el) => {
      const k = el.dataset.k; const i = Number(el.dataset.i);
      est.tocada = true;
      if (k === 'cuenta-nombre') est.cuentas[i].nombre = el.value;
      else if (k === 'cuenta-saldo') { est.cuentas[i].saldo = revisarPesos(el.value).valor; est.cuentas[i].saldoTexto = el.value; }
      guardarBorrador(est);
    });
    // R6 #19: tocar la caja del saldo enfoca el saldo (nunca otro campo).
    // X15: solo la caja «$ …»; un toque en otro campo (el día) no se roba.
    const alTocarSaldo = (ev) => { if (ev.target?.matches?.('input,select,textarea')) return; ev.target?.closest?.('.campo--dinero')?.querySelector('input')?.focus({ preventScroll: true }); };
    cont.addEventListener('click', alTocarSaldo);
    const quitarCambios = delegar(cont, 'change', 'select[data-k]', (ev, el) => {
      est.cuentas[Number(el.dataset.i)].tipo = el.value;
      est.tocada = true;
      guardarBorrador(est);
    });
    return () => { window.removeEventListener('popstate', alAtrasCelular); quitarClics(); quitarEntradas(); quitarCambios(); cont.removeEventListener('click', alTocarSaldo); };
  },
});
