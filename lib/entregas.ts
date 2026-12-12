import type { Gestion, Pedido } from "./types";
import { esNovedad } from "./alertas";

/** Estados de Dropi/transportadora que significan "sale hoy con el mensajero". */
export const EN_REPARTO = /REPARTO|EN RUTA|DISTRIBUCI|MENSAJERO|ULTIMA MILLA|ÚLTIMA MILLA|SALIDA A ENTREGA|ASIGNADO A RUTA/i;

export interface FilaEntrega {
  pedido: Pedido;
  tipo: "reparto" | "oficina";
  avisado: boolean; // ya se le mandó el WhatsApp de "hoy llega" (hoy)
}

/**
 * Pedidos que hoy pueden entregarse: en reparto (sale con el mensajero) o
 * esperando en oficina. Avisarle al cliente que tenga lista la plata baja
 * las devoluciones por "no estaba" o "no tenía el dinero".
 */
export function hoySeEntrega(pedidos: Pedido[], gestiones: Record<string, Gestion> = {}, hoy = new Date().toISOString().slice(0, 10)): FilaEntrega[] {
  const filas: FilaEntrega[] = [];
  for (const p of pedidos) {
    if (p.grupo === "entregado" || p.grupo === "devolucion" || p.grupo === "cancelado") continue;
    const tipo = p.grupo === "oficina" ? "oficina" : EN_REPARTO.test(p.estado) && !esNovedad(p) ? "reparto" : null;
    if (!tipo) continue;
    const avisado = !!gestiones[p.id]?.historial?.some((n) => n.tipo === "whatsapp" && n.texto?.startsWith("Aviso de entrega") && n.fecha.slice(0, 10) === hoy);
    filas.push({ pedido: p, tipo, avisado });
  }
  return filas.sort((a, b) => Number(a.avisado) - Number(b.avisado) || (a.tipo === b.tipo ? 0 : a.tipo === "reparto" ? -1 : 1));
}

/** Mensaje de WhatsApp para avisar la entrega. */
export function mensajeEntrega(f: FilaEntrega, total: string) {
  const p = f.pedido;
  const nombre = p.cliente.split(" ")[0] || "";
  return f.tipo === "reparto"
    ? `Hola ${nombre} 👋 ¡Buenas noticias! Tu pedido de ${p.productoNombre.toLowerCase()} sale HOY con el mensajero de ${p.transportadora} 🚚. Por favor ten listo el pago de ${total} en efectivo y mantén tu teléfono a la mano para cuando te llame. Si no vas a estar, avísanos por aquí y lo reprogramamos 🙏`
    : `Hola ${nombre} 👋 Tu pedido de ${p.productoNombre.toLowerCase()} ya está en la oficina de ${p.transportadora} en ${p.ciudad} 📦. Puedes pasar a retirarlo con tu documento y el pago de ${total}. ¿Hoy puedes ir por él? Si necesitas que te lo lleven a domicilio, dinos y lo gestionamos 🙏`;
}
