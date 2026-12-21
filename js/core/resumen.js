// Resumen semanal (pieza M). Módulo puro.
import { sumarDias, diaSemana } from './fechas.js';
import { balance } from './reportes.js';

export function semanaDe(fecha) {
  const desde = sumarDias(fecha, -((diaSemana(fecha) + 6) % 7)); // lunes
  return { desde, hasta: sumarDias(desde, 6) };
}

export function resumenSemanal({ flujos = [], transacciones = [], previo = null } = {}) {
  const b = balance({ flujos, transacciones });
  const antes = previo ? balance(previo).salio : 0;
  return {
    entro: b.entro, salio: b.salio, neto: b.quedo, cambio: b.cambio, entroTodo: b.entroTodo, salioTodo: b.salioTodo, salioPor: b.salioPor, gananciaNegocios: b.gananciaNegocios, intereses: b.intereses,
    topCategoria: b.porCategoria.gasto[0] || null, cambioSalio: antes > 0 ? (b.salio - antes) / antes : null,
    comprasTarjeta: b.comprasTarjeta, otros: b.otros,
  };
}
