// Google Identity Services (token en el navegador). Permiso único: drive.file.
import { GOOGLE_CLIENT_ID } from '../../config.js';

const SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const SCOPE_CALENDARIO = 'https://www.googleapis.com/auth/calendar.app.created';
let cliente = null;
let actual = null; // { valor, de, expira, scope }

// En el APK el permiso lo pide el celular: Google no deja entrar desde la ventana de una app. Contesta como la web: { access_token, scope } o { error }.
const android = globalThis.LukaAndroid;
export const RENUEVA_SOLA = !!android;
const esperas = new Map();
let turno = 0;
globalThis.lukaPermiso = (id, r) => esperas.get(id)?.(r);

function pedirAndroid(alcances, prompt) {
  return new Promise((ok, mal) => {
    const id = ++turno;
    const limite = setTimeout(() => esperas.get(id)({ error: 'timeout' }), prompt === '' ? 15000 : 180000);
    esperas.set(id, (r) => {
      esperas.delete(id);
      clearTimeout(limite);
      if (!r.error) return ok(r);
      mal(Object.assign(new Error('No se completó el permiso de Google'), { tipo: r.error }, r.error === 'sin_internet' ? { status: 0 } : {}));
    });
    // Sin correo, el celular deja elegir la cuenta; el token viejo va para que no lo devuelva repetido.
    android.pedirPermiso(id, alcances, prompt === 'select_account' ? '' : sesionGuardada()?.email || '', prompt === '', actual?.valor || '');
  });
}

export function disponible() {
  return GOOGLE_CLIENT_ID !== '';
}

function cargarGIS() {
  if (globalThis.google?.accounts?.oauth2) return Promise.resolve();
  return new Promise((ok, mal) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => ok();
    s.onerror = () => { const e = new Error('No se pudo cargar Google (¿sin internet?)'); e.status = 0; mal(e); };
    document.head.appendChild(s);
  });
}

// Pide un token. Se resuelve con la respuesta o se rechaza con Error (.tipo = tipo de error de Google).
async function pedirToken(prompt) {
  if (android) return pedirAndroid(SCOPE, prompt);
  await cargarGIS();
  return new Promise((ok, mal) => {
    const limite = setTimeout(() => mal(Object.assign(new Error('Google no respondió'), { tipo: 'timeout' })), prompt === '' ? 15000 : 180000);
    cliente = google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: SCOPE,
      include_granted_scopes: true, // las renovaciones conservan Calendar si ya se concedió
      ...(sesionGuardada()?.email ? { login_hint: sesionGuardada().email } : {}),
      callback: (r) => {
        clearTimeout(limite);
        if (r.error) return mal(Object.assign(new Error(r.error_description || r.error), { tipo: r.error }));
        if (!google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) return mal(Object.assign(new Error('Falta el permiso para guardar en tu Drive'), { tipo: 'sin_permiso' }));
        ok(r);
      },
      error_callback: (e) => { clearTimeout(limite); mal(Object.assign(new Error('No se completó el inicio con Google'), { tipo: e?.type || 'error' })); },
    });
    cliente.requestAccessToken({ prompt });
  });
}

// sessionStorage: el token sobrevive a la recarga tras entrar (si no, se perdía y pedía «Toca para conectar»)
// y se borra al cerrar la pestaña o la app. Vence en 1 hora de todos modos.
// `de`: la cuenta que lo dio. Si en otra pestaña entró otra persona, este permiso no sirve: mezclaría los datos de las dos.
function guardarToken(r, de) {
  actual = { valor: r.access_token, de, expira: Date.now() + (Number(r.expires_in) || 3600) * 1000, scope: String(r.scope || '') };
  try { sessionStorage.setItem('luka.token', JSON.stringify(actual)); } catch { /* sin almacenamiento: queda solo en memoria */ }
  return actual.valor;
}

export function token() {
  if (!actual) { try { actual = JSON.parse(sessionStorage.getItem('luka.token')); } catch { actual = null; } }
  return actual && actual.de === sesionGuardada()?.email && actual.expira - Date.now() > 60000 ? actual.valor : null;
}

export function tieneCalendario() {
  return token() !== null && String(actual?.scope || '').split(' ').includes(SCOPE_CALENDARIO);
}

// Autorización incremental de Calendar. SOLO desde un toque del usuario.
export async function pedirPermisoCalendario() {
  if (!android) await cargarGIS();
  const r = android ? await pedirAndroid(`${SCOPE} ${SCOPE_CALENDARIO}`, 'consent') : await new Promise((ok, mal) => {
    const limite = setTimeout(() => mal(Object.assign(new Error('Google no respondió'), { tipo: 'timeout' })), 180000);
    const c = google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: SCOPE_CALENDARIO,
      include_granted_scopes: true,
      ...(sesionGuardada()?.email ? { login_hint: sesionGuardada().email } : {}),
      callback: (resp) => {
        clearTimeout(limite);
        if (resp.error) return mal(Object.assign(new Error(resp.error_description || resp.error), { tipo: resp.error }));
        if (!google.accounts.oauth2.hasGrantedAllScopes(resp, SCOPE_CALENDARIO)) return mal(Object.assign(new Error('Falta el permiso de Google Calendar'), { tipo: 'sin_permiso_calendario' }));
        ok(resp);
      },
      error_callback: (e) => { clearTimeout(limite); mal(Object.assign(new Error('No se completó el permiso de Calendar'), { tipo: e?.type || 'error' })); },
    });
    c.requestAccessToken({ prompt: '' });
  });
  const esperado = sesionGuardada()?.email;
  if (esperado) {
    let correo = '';
    try {
      const u = await fetch('https://www.googleapis.com/drive/v3/about?fields=user', { headers: { Authorization: 'Bearer ' + r.access_token } });
      correo = u.ok ? String((await u.json()).user?.emailAddress || '').toLowerCase() : '';
    } catch { throw Object.assign(new Error('Sin conexión con Google'), { status: 0 }); }
    if (correo !== esperado) {
      throw Object.assign(new Error('Elegiste otra cuenta de Google'), { tipo: 'otra_cuenta' });
    }
  }
  return guardarToken(r, esperado);
}

// Llamar SOLO desde un toque del usuario: la ventana de Google la bloquean los navegadores si no.
export async function renovar({ interactivo = false } = {}) {
  let r;
  try {
    r = await pedirToken(interactivo ? 'select_account' : '');
  } catch (e) {
    if (interactivo && e.tipo !== 'popup_closed' && e.tipo !== 'timeout') throw e;
    return null;
  }
  // Si eligió otra cuenta de Google, no se usa: subiría los datos de esta sesión al Drive de un tercero.
  const esperado = sesionGuardada()?.email;
  if (esperado) {
    let correo = '';
    try {
      const u = await fetch('https://www.googleapis.com/drive/v3/about?fields=user', { headers: { Authorization: 'Bearer ' + r.access_token } });
      correo = u.ok ? String((await u.json()).user?.emailAddress || '').toLowerCase() : '';
    } catch { throw Object.assign(new Error('Sin conexión con Google'), { status: 0 }); }
    if (correo !== esperado) {
      throw Object.assign(new Error('Elegiste otra cuenta de Google'), { tipo: 'otra_cuenta' });
    }
  }
  return guardarToken(r, esperado);
}

// Lo que este celular o computador sabe del Drive de una cuenta: con otra no sirve (sin esto, «Efectivo» podía quedar dos veces).
const DE_LA_CUENTA = ['luka.drive', 'luka.ultimaSync'];

export function sesionGuardada() {
  try { return JSON.parse(localStorage.getItem('luka.sesion')); } catch { return null; }
}

// Llamar SOLO desde un toque del usuario (los navegadores bloquean la ventana si no).
export async function iniciarSesion() {
  const dado = await pedirToken('select_account');
  let r;
  try {
    r = await fetch('https://www.googleapis.com/drive/v3/about?fields=user', { headers: { Authorization: 'Bearer ' + dado.access_token } });
  } catch { throw Object.assign(new Error('Sin conexión con Google'), { status: 0 }); }
  if (!r.ok) throw Object.assign(new Error('Google no dejó leer tu cuenta'), { status: r.status });
  const u = (await r.json()).user || {};
  const sesion = { email: String(u.emailAddress || '').toLowerCase(), nombre: u.displayName || u.emailAddress || '' };
  if (!sesion.email) throw new Error('No se pudo saber tu correo de Google');
  if (sesionGuardada()?.email !== sesion.email) for (const k of DE_LA_CUENTA) localStorage.removeItem(k);
  localStorage.setItem('luka.sesion', JSON.stringify(sesion));
  localStorage.setItem('luka.modo', 'google');
  guardarToken(dado, sesion.email);
  return sesion;
}

// El permiso no se le retira a Google: con `drive.file` la app dejaría de ver lo que ya guardó en ese Drive. El temporal vence solo.
export async function cerrarSesion() {
  actual = null;
  try { sessionStorage.removeItem('luka.token'); } catch { /* nada que borrar */ }
  for (const k of ['luka.sesion', 'luka.modo', ...DE_LA_CUENTA]) localStorage.removeItem(k);
}
