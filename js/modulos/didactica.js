// Luka$ — módulo oculto de didáctica (pieza E): enlace a Reportes.
import { registrarModulo } from './registro.js';

registrarModulo({
  id: 'didactica',
  nombre: 'Didáctica',
  emoji: '💡',
  descripcion: 'Explicaciones sencillas y reportes.',
  orden: 85,
  siempre: true,
  oculto: true,
  enlaces: [{ texto: 'Reportes', emoji: '📊', ruta: 'reportes' }],
});
