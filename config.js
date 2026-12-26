// Identificador público de la app en Google Cloud (no es secreto). Mientras esté vacío,
// la app solo ofrece el modo de prueba en este aparato.
export const GOOGLE_CLIENT_ID = '255939946129-m4hg570b11d26foitl8o04256b9sufrd.apps.googleusercontent.com';

// true en el APK y en el programa de Windows: traen toda la app adentro, sin página ni service worker.
export const INSTALADA = !!globalThis.LukaAndroid || globalThis.location?.origin === 'http://localhost:25852';
