// Módulo oculto y siempre activo: arranca la sincronización con Google Calendar.
import { registrarModulo } from './registro.js';
import * as calendario from '../data/calendario.js';

registrarModulo({
  id: 'calendario',
  nombre: 'Google Calendar',
  emoji: '📅',
  descripcion: 'Pasa tus fechas de cobro y pago a Google Calendar.',
  orden: 90,
  siempre: true,
  oculto: true,
  iniciar: () => calendario.iniciar(),
});
