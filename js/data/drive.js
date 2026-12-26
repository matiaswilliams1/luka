// Llamadas a la API de Google Drive. Errores: Error con .status (401 token vencido, 0 sin red).
const API = 'https://www.googleapis.com/drive/v3/files';
const SUBIDA = 'https://www.googleapis.com/upload/drive/v3/files';
const NOMBRE_CARPETA = 'Luka';
const NOMBRE_DATOS = 'luka-data.json';

async function pedir(token, url, opciones = {}) {
  let r;
  try {
    r = await fetch(url, { cache: 'no-store', ...opciones, headers: { Authorization: 'Bearer ' + token, ...(opciones.headers || {}) } });
  } catch {
    throw Object.assign(new Error('Sin conexión'), { status: 0 });
  }
  if (!r.ok) throw Object.assign(new Error('Drive respondió ' + r.status), { status: r.status });
  return r;
}

const comilla = (s) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");

async function buscar(token, q, campos = 'id,version') {
  const r = await pedir(token, `${API}?q=${encodeURIComponent(q)}&orderBy=createdTime&pageSize=10&fields=files(${campos})`);
  return (await r.json()).files || [];
}

async function crearCarpeta(token, nombre, padre) {
  const meta = { name: nombre, mimeType: 'application/vnd.google-apps.folder', ...(padre ? { parents: [padre] } : {}) };
  const r = await pedir(token, `${API}?fields=id`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(meta) });
  return (await r.json()).id;
}

async function existe(token, id) {
  try {
    const r = await pedir(token, `${API}/${id}?fields=id,trashed`);
    return !(await r.json()).trashed;
  } catch (e) {
    if (e.status === 404) return false;
    throw e;
  }
}

function leerCache() {
  try { return JSON.parse(localStorage.getItem('luka.drive')) || {}; } catch { return {}; }
}
function guardarCache(c) {
  localStorage.setItem('luka.drive', JSON.stringify({ ...leerCache(), ...c }));
}

export async function asegurarCarpetas(token) {
  const c = leerCache();
  const F = "mimeType='application/vnd.google-apps.folder' and trashed=false";
  const masAntigua = (await buscar(token, `name='${NOMBRE_CARPETA}' and ${F}`))[0]?.id;
  // Si otro celular o computador creó una carpeta Luka antes, todos se pasan a la más antigua: la unión de datos no pierde nada.
  if (c.carpetaId && c.fotosId && (!masAntigua || masAntigua === c.carpetaId) && (await existe(token, c.carpetaId)) && (await existe(token, c.fotosId))) {
    return { carpetaId: c.carpetaId, fotosId: c.fotosId };
  }
  let carpetaId = masAntigua;
  if (!carpetaId) carpetaId = await crearCarpeta(token, NOMBRE_CARPETA);
  let fotosId = (await buscar(token, `name='fotos' and '${carpetaId}' in parents and ${F}`))[0]?.id;
  if (!fotosId) fotosId = await crearCarpeta(token, 'fotos', carpetaId);
  localStorage.setItem('luka.drive', JSON.stringify({ carpetaId, fotosId }));
  return { carpetaId, fotosId };
}

export async function buscarArchivoDatos(token, carpetaId) {
  const f = (await buscar(token, `name='${NOMBRE_DATOS}' and '${comilla(carpetaId)}' in parents and trashed=false`, 'id,md5Checksum'))[0];
  if (!f) return null;
  guardarCache({ archivoId: f.id });
  return { id: f.id, huella: f.md5Checksum };
}

// huella: cambia solo si cambia el contenido; version: con cualquier cambio.
export async function leerVersion(token, archivoId) {
  const { version, md5Checksum } = await (await pedir(token, `${API}/${archivoId}?fields=version,md5Checksum`)).json();
  return { version, huella: md5Checksum };
}

export async function descargarDatos(token, archivoId) {
  const r = await pedir(token, `${API}/${archivoId}?alt=media`);
  return r.json();
}

function multipart(meta, blob, tipo) {
  const f = 'luka' + Math.random().toString(36).slice(2);
  const cuerpo = new Blob([`--${f}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${f}\r\nContent-Type: ${tipo}\r\n\r\n`, blob, `\r\n--${f}--`]);
  return { body: cuerpo, headers: { 'Content-Type': `multipart/related; boundary=${f}` } };
}

export async function crearDatos(token, carpetaId, doc) {
  const m = multipart({ name: NOMBRE_DATOS, parents: [carpetaId], mimeType: 'application/json' }, new Blob([JSON.stringify(doc)]), 'application/json');
  const r = await pedir(token, `${SUBIDA}?uploadType=multipart&fields=id,md5Checksum`, { method: 'POST', ...m });
  const { id, md5Checksum } = await r.json();
  guardarCache({ archivoId: id });
  return { id, huella: md5Checksum };
}

export async function subirDatos(token, archivoId, doc) {
  const r = await pedir(token, `${SUBIDA}/${archivoId}?uploadType=media&fields=md5Checksum`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(doc) });
  return (await r.json()).md5Checksum;
}

export async function subirFoto(token, fotosId, nombre, blob) {
  const m = multipart({ name: nombre, parents: [fotosId] }, blob, blob.type || 'image/jpeg');
  const r = await pedir(token, `${SUBIDA}?uploadType=multipart&fields=id`, { method: 'POST', ...m });
  return { id: (await r.json()).id };
}

export async function borrarArchivo(token, id) {
  try { await pedir(token, `${API}/${id}`, { method: 'DELETE' }); } catch (e) { if (e.status !== 404) throw e; }
}

export async function renombrarArchivo(token, id, nombre) {
  await pedir(token, `${API}/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: nombre }) });
}

export async function descargarFoto(token, driveId) {
  return (await pedir(token, `${API}/${driveId}?alt=media`)).blob();
}
