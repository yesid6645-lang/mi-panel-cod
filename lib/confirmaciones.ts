import type { EstadoConfirmacion, FichaConfirmacion, Gestion, MotivoNoConfirma, Pedido, PedidoVolty } from "./types";
import { horasDesde } from "./paises";
import { NOMBRE_ESTADO } from "./volty";

// Centro de pedidos sin confirmar: cada pedido que no se confirma es un CPA
// pagado que se pierde. Aquí se controla quién es, hace cuánto espera, qué se
// hizo con él y por qué no confirma.

export const ESTADOS_CONFIRMACION: Record<EstadoConfirmacion, { nombre: string; color: string }> = {
  sin_contactar: { nombre: "Sin contactar", color: "bg-red-100 text-red-700" },
  contactado: { nombre: "Contactado", color: "bg-blue-100 text-blue-700" },
  esperando_respuesta: { nombre: "Esperando respuesta", color: "bg-amber-100 text-amber-700" },
  confirmado: { nombre: "Confirmó", color: "bg-emerald-100 text-emerald-700" },
  cancelado: { nombre: "Canceló / no va", color: "bg-gray-200 text-gray-600" },
};

export const MOTIVOS: Record<MotivoNoConfirma, string> = {
  no_contesta: "📵 No contesta",
  numero_errado: "☎️ Número errado o inexistente",
  ya_no_quiere: "🙅 Ya no lo quiere",
  precio: "💲 Le pareció caro",
  sin_dinero: "💵 No tiene el dinero ahora",
  duplicado: "♻️ Pedido duplicado",
  broma: "🤡 Pedido falso / broma",
  fuera_cobertura: "🗺️ Fuera de cobertura",
  otro: "❓ Otro",
};

/** Mensajes de WhatsApp para confirmar. */
export const MENSAJES = {
  confirmar: "Hola {nombre} 👋 Recibimos tu pedido de {producto} por {total}. ¿Nos confirmas tu dirección completa para despacharlo hoy mismo? 🚚",
  recordatorio: "Hola {nombre}, te escribimos de nuevo por tu pedido de {producto} 😊 Lo tenemos separado para ti. ¿Te lo despachamos hoy?",
  descuento: "Hola {nombre} 🎁 Si confirmas hoy tu pedido de {producto}, te damos un descuento especial. ¿Te lo despachamos?",
};

export const llenar = (plantilla: string, f: { cliente: string; productos: string; total: string }) =>
  plantilla.replace("{nombre}", f.cliente.split(" ")[0] || "").replace("{producto}", f.productos.toLowerCase()).replace("{total}", f.total);

export interface FilaConfirmar {
  id: string; // clave del historial y de la ficha
  etapa: "confirmar" | "sinGuia";
  estadoTienda: string; // como lo dice VoltyChat o Dropi
  numero: string;
  cliente: string;
  telefono: string;
  ciudad: string;
  productos: string;
  producto: string; // el primero, para filtrar
  total: number;
  horas: number | null;
  gestion?: Gestion;
  ficha: FichaConfirmacion;
  intentos: number; // acciones registradas en el historial
  vencida: boolean;
}

/**
 * Pedidos que aún no salen: por confirmar y confirmados sin guía. Vienen de
 * VoltyChat (sabe cuándo entró el pedido); sin VoltyChat, de los pedidos de
 * Dropi en "pendiente de confirmación".
 */
export function pendientesConfirmar(volty: PedidoVolty[], dropi: Pedido[], gestiones: Record<string, Gestion>, pais: string, ahora = Date.now()): FilaConfirmar[] {
  const confirmar = ["pendiente_confirmacion", "confirmando"];
  const sinGuia = ["confirmado", "por_despachar", "sin_guia", "sincronizado"];
  const base = volty.length
    ? volty
        .filter((v) => confirmar.includes(v.estado) || sinGuia.includes(v.estado))
        .map((v) => ({
          id: v.id,
          etapa: (confirmar.includes(v.estado) ? "confirmar" : "sinGuia") as FilaConfirmar["etapa"],
          estadoTienda: NOMBRE_ESTADO[v.estado] ?? v.estado,
          numero: `VoltyChat #${v.numero}${v.referencia ? ` · ${v.referencia}` : ""}`,
          cliente: v.cliente,
          telefono: v.telefono,
          ciudad: v.ciudad,
          productos: v.productos,
          total: v.total,
          horas: horasDesde(v.creadoEn, pais, ahora),
        }))
    : dropi
        .filter((p) => p.grupo === "pendiente" && /CONFIRM/i.test(p.estado))
        .map((p) => ({
          id: p.id,
          etapa: "confirmar" as const,
          estadoTienda: p.estado,
          numero: `Dropi #${p.guia ?? p.id.split("-").pop()}`,
          cliente: p.cliente,
          telefono: p.telefono,
          ciudad: p.ciudad,
          productos: p.productoNombre + (p.unidades > 1 ? ` x${p.unidades}` : ""),
          total: p.total,
          horas: horasDesde(p.creadoEn, pais, ahora),
        }));
  return base
    .map((b) => {
      const g = gestiones[b.id];
      const ficha = g?.confirmacion ?? { estado: (g?.historial?.length ? "contactado" : "sin_contactar") as EstadoConfirmacion };
      return {
        ...b,
        producto: b.productos.split(",")[0].replace(/ x\d+$/, "").trim() || "Sin producto",
        gestion: g,
        ficha,
        intentos: g?.historial?.length ?? 0,
        vencida: !!ficha.proximaAccion && Date.parse(ficha.proximaAccion) < ahora,
      };
    })
    .sort((a, b) => (b.horas ?? 0) - (a.horas ?? 0));
}
