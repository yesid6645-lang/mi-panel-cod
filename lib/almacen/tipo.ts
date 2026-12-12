import type { BaseDatos, Bloqueado, ConexionMeta, Gestion, PautaDia, Pedido, PedidoShopify, PedidoVolty, Producto, Tienda } from "../types";

/**
 * Dónde se guardan los datos. En tu computador, un archivo JSON; publicado,
 * Supabase. Las pantallas no saben cuál se usa.
 */
export interface Almacen {
  /**
   * Todo, o solo los productos/pedidos/pauta de una tienda (tiendas, Meta y
   * gestiones siempre van completos). Con `desde` (YYYY-MM-DD) solo trae
   * pedidos y pauta desde esa fecha: las pantallas nunca necesitan todo el historial.
   */
  leer(tiendaId?: string, desde?: string): Promise<BaseDatos>;
  /** Solo tiendas y conexión de Meta, para el menú. */
  leerConfig(): Promise<Pick<BaseDatos, "tiendas" | "meta" | "bloqueados">>;
  guardarBloqueados(lista: Bloqueado[]): Promise<void>;
  guardarTienda(t: Tienda): Promise<void>;
  eliminarTienda(id: string): Promise<void>;
  guardarProductos(ps: Producto[]): Promise<void>;
  guardarPedidos(ps: Pedido[]): Promise<void>;
  guardarPedidosShopify(ps: PedidoShopify[]): Promise<void>;
  /** Reemplaza los pedidos de VoltyChat de la tienda (solo se guardan los que siguen activos). */
  reemplazarPedidosVolty(tiendaId: string, ps: PedidoVolty[]): Promise<void>;
  reemplazarPauta(tiendaId: string, desde: string, hasta: string, filas: PautaDia[]): Promise<void>;
  leerGestion(pedidoId: string): Promise<Gestion | undefined>;
  guardarGestion(pedidoId: string, g: Gestion): Promise<void>;
  guardarMeta(m: ConexionMeta | undefined): Promise<void>;
}
