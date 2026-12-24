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
    { clave: 'venta', emoji: '🛒', texto: 'Vendí', abrir: () => abrirVenta() },
    { clave: 'compra', emoji: '📦', texto: 'Compré mercancía', abrir: () => abrirCompra() },
    { clave: 'factura', emoji: '🚚', texto: 'Llegó surtido', abrir: () => import('../screens/factura.js').then((x) => x.abrirFactura()) },
    { clave: 'fiado-rapido', emoji: '📝', texto: 'Le fié a alguien', abrir: () => import('../screens/fiado.js').then((m) => m.abrirFiadoRapido()) },
    { clave: 'abono-fiado', emoji: '💵', texto: 'Me abonaron un fiado', abrir: () => import('../screens/fiado.js').then((m) => m.abrirAbonoFiado()) },
    { clave: 'producto', emoji: '🏷️', texto: 'Nuevo producto', abrir: () => abrirFormProducto() },
  ],
  patrimonio: (datos) => aportePatrimonio(datos),
  transacciones: (datos, desde, hasta) => transaccionesInventario(datos, desde, hasta),
  consejos: (datos) => alertasInventario(datos),
  editar: {
    movInventario: (id) => abrirEditarMov(id),
    productos: async (id) => ir('producto', { id }),
  },
});
