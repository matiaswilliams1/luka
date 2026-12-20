// Módulo «Tarjetas de crédito» (pieza D). Nunca se guarda el número completo ni el CVV.
import { registrarModulo } from './registro.js';
import {
  fechasTarjetas, aportePatrimonio, transaccionesTarjetas, alertasTarjetas, tarjetaPagadaTotal,
} from '../core/tarjetas.js';
import '../screens/deudas.js'; // la pantalla «deudas» muestra también las tarjetas
import { abrirCompraTarjeta, abrirPagarTarjeta } from '../screens/tarjetas.js';

registrarModulo({
  id: 'tarjetas',
  nombre: 'Tarjetas de crédito',
  emoji: '💳',
  descripcion: 'Cupo, fecha de corte, pago mínimo y cuánto te cuestan los intereses',
  orden: 60,
  pestana: { id: 'deudas', texto: 'Tarjetas', icono: 'deudas', ruta: 'deudas' },
  registrar: [
    { clave: 'compra-tarjeta', emoji: '💳', texto: 'Compra con tarjeta', abrir: () => abrirCompraTarjeta({}) },
    { clave: 'pago-tarjeta', emoji: '✅', texto: 'Pago de tarjeta', abrir: () => abrirPagarTarjeta() },
  ],
  fechas: (datos, { desde, hasta, hoy }) => fechasTarjetas(datos, { desde, hasta, hoy }),
  ejecutar: async (clave, item) => {
    if (clave === 'pagar') await abrirPagarTarjeta(item.extra?.tarjetaId || null);
  },
  editar: {
    comprasTarjeta: (id) => abrirCompraTarjeta({ id }),
    pagosTarjeta: (id) => abrirPagarTarjeta(null, { pagoId: id }),
  },
  patrimonio: (datos, hoy) => aportePatrimonio(datos, hoy),
  transacciones: (datos, desde, hasta) => transaccionesTarjetas(datos, desde, hasta),
  consejos: (datos, hoy) => alertasTarjetas(datos, hoy),
  logros: [{
    id: 'tarjeta-total', emoji: '💳', nombre: 'Tarjeta al día', descripcion: 'Paga el total de un extracto de tu tarjeta',
    cumple: (datos, hoy) => tarjetaPagadaTotal(datos, hoy),
  }],
});
