// Esquema de datos de Luka (módulo puro: no toca el navegador).
export const VERSION_ESQUEMA = 1;
export const COLECCIONES = ['cuentas', 'clientes', 'prestamos', 'pagos', 'movimientos', 'categorias', 'negocios', 'fotos', 'actividad'];
export const FECHA_FABRICA = '2000-01-01T00:00:00.000Z';

export function ajustesPorDefecto() {
  return {
    horaRecordatorio: '20:00',
    moraDefecto: { porcentaje: 5, base: 'saldo', periodicidad: 'mensual' },
    saltarDefecto: 'ninguno',
    parcialDefecto: 'pendiente',
    excesoDefecto: 'adelanta',
    updatedAt: FECHA_FABRICA,
  };
}

const sembrado = (campos) => ({ ...campos, createdAt: FECHA_FABRICA, updatedAt: FECHA_FABRICA, deleted: false });

export function categoriasPorDefecto() {
  const g = [
    ['cat-comida', '🍽️', 'Comida'], ['cat-transporte', '🚌', 'Transporte'], ['cat-arriendo', '🏠', 'Arriendo'],
    ['cat-servicios', '💡', 'Servicios'], ['cat-celular', '📱', 'Celular'], ['cat-suscripciones', '📺', 'Suscripciones'],
    ['cat-salud', '🩺', 'Salud'], ['cat-seguridad-social', '🛡️', 'Seguridad social'], ['cat-diversion', '🎉', 'Diversión'],
    ['cat-otros-gasto', '📦', 'Otros'],
  ].map(([id, emoji, nombre]) => sembrado({ id, nombre, emoji, tipo: 'gasto' }));
  const i = [
    ['cat-honorarios', '💼', 'Honorarios'], ['cat-ventas', '🛒', 'Ventas'], ['cat-intereses', '📈', 'Intereses'],
    ['cat-otros-ingreso', '✨', 'Otros'],
  ].map(([id, emoji, nombre]) => sembrado({ id, nombre, emoji, tipo: 'ingreso' }));
  return [...g, ...i];
}

export function negociosPorDefecto() {
  return [sembrado({ id: 'neg-personal', nombre: 'Personal' }), sembrado({ id: 'neg-prestamos', nombre: 'Préstamos' })];
}

export function documentoVacio() {
  const colecciones = Object.fromEntries(COLECCIONES.map((c) => [c, []]));
  colecciones.categorias = categoriasPorDefecto();
  colecciones.negocios = negociosPorDefecto();
  return { app: 'luka', version: VERSION_ESQUEMA, actualizado: FECHA_FABRICA, ajustes: ajustesPorDefecto(), colecciones };
}

// Completa lo que falte sin mutar la entrada. Lanza Error si el documento es de una versión más nueva.
export function migrar(doc) {
  if (!doc || typeof doc !== 'object') throw new Error('Documento inválido');
  const version = Number(doc.version ?? 1);
  if (version > VERSION_ESQUEMA) throw new Error('Los datos son de una versión más nueva: actualiza la app');
  const origen = doc.colecciones && typeof doc.colecciones === 'object' ? doc.colecciones : {};
  const colecciones = {};
  for (const c of COLECCIONES) {
    const lista = Array.isArray(origen[c]) ? origen[c] : [];
    colecciones[c] = lista
      .filter((r) => r && typeof r === 'object' && typeof r.id === 'string' && r.id)
      .map((r) => ({ createdAt: FECHA_FABRICA, updatedAt: FECHA_FABRICA, ...r, deleted: r.deleted === true }));
  }
  return {
    app: 'luka',
    version: VERSION_ESQUEMA,
    actualizado: typeof doc.actualizado === 'string' ? doc.actualizado : FECHA_FABRICA,
    ajustes: { ...ajustesPorDefecto(), ...(doc.ajustes || {}) },
    colecciones,
  };
}

export function nuevoId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}
