// Módulo Equipo: socios y empleados que reciben una parte de cada trabajo.
import { registrarModulo } from './registro.js';
import { aportePatrimonio, transaccionesEquipo, fechasEquipo } from '../core/equipo.js';
import { usaEquipo } from '../core/perfil.js';
import { abrirPagarEquipo, abrirPagoEquipo } from '../screens/equipo.js';

registrarModulo({
  id: 'equipo', nombre: 'Equipo y socios', emoji: '🤝', descripcion: 'La parte de cada quien en lo que cobras',
  orden: 45, siempre: true, oculto: true,
  enlaces: [{ texto: 'Equipo y socios', emoji: '🤝', ruta: 'equipo', si: usaEquipo }],
  registrar: [{ clave: 'pago-equipo', emoji: '🤝', texto: 'Le pagué a alguien del equipo', si: (d) => d.equipo.length > 0, abrir: () => abrirPagarEquipo() }],
  fechas: (datos, o) => fechasEquipo(datos, o),
  ejecutar: async (clave, item) => { if (clave === 'pagar') await abrirPagarEquipo({ equipoId: item.extra.equipoId, valor: item.monto }); },
  patrimonio: (datos) => aportePatrimonio(datos),
  transacciones: (datos, desde, hasta) => transaccionesEquipo(datos, desde, hasta),
  editar: { pagosEquipo: (id) => abrirPagoEquipo(id) },
});
