// Módulo «Tarjetas de crédito» (pieza D). Nunca se guarda el número completo ni el CVV.
import { registrarModulo } from './registro.js';
import {
  fechasTarjetas, aportePatrimonio, transaccionesTarjetas, alertasTarjetas,
} from '../core/tarjetas.js';
import { pintarBloqueDeudas } from '../screens/deudas.js'; // la pantalla «deudas» muestra también las tarjetas
import { abrirCompraTarjeta, abrirPagarTarjeta, pagarMinimoRapido } from '../screens/tarjetas.js';

registrarModulo({
  id: 'tarjetas',
  nombre: 'Tarjetas de crédito',
  emoji: '💳',
  descripcion: 'Cupo, fecha de corte, pago mínimo y cuánto te cuestan los intereses',
  orden: 60,
  avisaSiempre: true, // Inicio ya avisaba del pago con las dos secciones apagadas; la Agenda no
  activoCon: ['deudas'], // comparten pantalla: sin esto, la tarjeta salía en Deudas y no en la Agenda
  pestana: { id: 'deudas', texto: 'Deudas y tarjetas', icono: 'deudas', ruta: 'deudas' },
  registrar: [
    { clave: 'compra-tarjeta', emoji: '💳', texto: 'Compré con tarjeta', abrir: () => abrirCompraTarjeta({}) },
    { clave: 'pago-tarjeta', emoji: '✅', texto: 'Pagué la tarjeta', abrir: () => abrirPagarTarjeta() },
  ],
  // Si Deudas está prendido, el bloque «Tus deudas» ya lo pinta ese módulo (incluye las tarjetas).
  bloques: [{ id: 'plan-tarjetas', orden: 20, pintar: (ctx) => (ctx?.activos?.has('deudas') ? '' : pintarBloqueDeudas(ctx)) }],
  fechas: (datos, { desde, hasta, hoy }) => fechasTarjetas(datos, { desde, hasta, hoy }),
  ejecutar: async (clave, item) => {
    if (clave === 'pagar' && item.extra?.tarjetaId) await pagarMinimoRapido(item.extra.tarjetaId, item.monto); // un toque con Deshacer; otro valor: la ficha
    else if (clave === 'pagar') await abrirPagarTarjeta(null);
  },
  editar: {
    comprasTarjeta: (id) => abrirCompraTarjeta({ id }),
    pagosTarjeta: (id) => abrirPagarTarjeta(null, { pagoId: id }),
  },
  patrimonio: (datos, hoy) => aportePatrimonio(datos, hoy),
  transacciones: (datos, desde, hasta) => transaccionesTarjetas(datos, desde, hasta),
  consejos: (datos, hoy) => alertasTarjetas(datos, hoy),
});
