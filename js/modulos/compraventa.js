// Módulo Compraventa: inventario, compras, ventas (de contado y a crédito) y ganancia por venta.
import { registrarModulo } from './registro.js';
import { aportePatrimonio, transaccionesInventario, alertasInventario } from '../core/inventario.js';
import { abrirVenta, abrirCompra, abrirFormProducto, abrirEditarMov } from '../screens/inventario.js';
import { ir } from '../ui/router.js';

registrarModulo({
  id: 'compraventa',
  nombre: 'Compraventa',
  emoji: '🛒',
  descripcion: 'Compra y vende productos: inventario, ganancia por venta y ventas a crédito',
  orden: 20,
  usaClientes: true,
  pestana: { id: 'inventario', texto: 'Inventario', icono: 'negocio', ruta: 'inventario' },
  registrar: [
    { clave: 'venta', emoji: '🛒', texto: 'Venta', abrir: () => abrirVenta() },
    { clave: 'compra', emoji: '📦', texto: 'Compra de mercancía', abrir: () => abrirCompra() },
    { clave: 'fiado-rapido', emoji: '📝', texto: 'Le fié a alguien', abrir: () => import('../screens/fiado.js').then((m) => m.abrirFiadoRapido()) },
    { clave: 'abono-fiado', emoji: '💵', texto: 'Abono a un fiado', abrir: () => import('../screens/fiado.js').then((m) => m.abrirAbonoFiado()) },
    { clave: 'producto', emoji: '🏷️', texto: 'Nuevo producto', abrir: () => abrirFormProducto() },
  ],
  patrimonio: (datos) => aportePatrimonio(datos),
  transacciones: (datos, desde, hasta) => transaccionesInventario(datos, desde, hasta),
  consejos: (datos) => alertasInventario(datos),
  logros: [{
    id: 'primera-venta', emoji: '🛒', nombre: 'Primera venta', descripcion: 'Registra tu primera venta de un producto',
    cumple: (datos) => (datos.movInventario || []).some((m) => !m.deleted && m.tipo === 'venta'),
  }],
  editar: {
    movInventario: (id) => abrirEditarMov(id),
    productos: async (id) => ir('producto', { id }),
  },
});
