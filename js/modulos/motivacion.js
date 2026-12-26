// Módulo «Motivación» (pieza M): enlaces a «Mi racha» y «Mi semana». Siempre activo y oculto.
import { registrarModulo } from './registro.js';
import '../screens/resumen.js'; // registra «Mi semana»
import '../screens/logros.js'; // registra «Mi racha»

registrarModulo({
  id: 'motivacion',
  nombre: 'Motivación',
  emoji: '🔥',
  descripcion: 'Mi racha y mi semana',
  orden: 80,
  siempre: true,
  oculto: true,
  enlaces: [
    { texto: 'Mi racha', emoji: '🔥', ruta: 'logros' },
    { texto: 'Mi semana', emoji: '🗓️', ruta: 'resumen' },
  ],
});
