import type { Pedido, PedidoVolty, ResumenVolty, Tienda } from "./types";
import { ultimos8, dias } from "./shopify";

// API REST de VoltyChat (https://api.voltychat.com/api/v1), con la llave de la
// tienda en Authorization: Bearer. Solo lectura. Ojo con el tope diario de
// registros con teléfono (2.500 por llave): por eso solo se piden los pedidos
// que siguen activos, y no más de una vez cada 15 minutos.

const BASE = "https://api.voltychat.com/api/v1";

/** Estados en los que el pedido todavía necesita atención (no terminados). */
export const ACTIVOS = [
  "pendiente_confirmacion", "confirmando", "confirmado", "por_despachar", "sin_guia", "sincronizado",
  "guia_generada", "en_transito", "en_reparto", "en_oficina", "novedad",
];

export const NOMBRE_ESTADO: Record<string, string> = {
  pendiente_confirmacion: "Por confirmar", confirmando: "Confirmando", confirmado: "Confirmado", por_despachar: "Por despachar",
  sin_guia: "Sin guía", sincronizado: "Sincronizado", guia_generada: "Guía generada", en_transito: "En tránsito",
  en_reparto: "En reparto", en_oficina: "En oficina", novedad: "Novedad", entregado: "Entregado", devolucion: "Devolución",
  indemnizacion: "Indemnización", cancelado: "Cancelado",
};

async function pedir(t: Tienda, ruta: string, params: Record<string, string | string[]>) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) for (const x of [v].flat()) q.append(k, x);
  // Sin llave guardada, en el entorno de Claude la agrega la red
  const res = await fetch(`${BASE}${ruta}?${q}`, { headers: t.voltyToken ? { Authorization: `Bearer ${t.voltyToken}` } : {} });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    const codigo = json?.error?.codigo ?? json?.codigo ?? "";
    if (res.status === 401) throw new Error("VoltyChat rechazó la llave: venció o fue revocada. Crea una nueva en VoltyChat → Configuración → API REST.");
    if (codigo === "area" || res.status === 403) throw new Error(`La llave de VoltyChat no tiene acceso a esta área (${ruta}). Agrégale el área en VoltyChat.`);
    if (res.status === 429) throw new Error("VoltyChat: se llegó al tope de consultas por hoy o por minuto. Intenta más tarde.");
    throw new Error(`VoltyChat respondió ${res.status}: ${json?.error?.mensaje ?? json?.mensaje ?? ""}`);
  }
  return json.datos;
}

/** Pedidos activos (por confirmar, en ruta, en novedad…) de los últimos `dias` días. */
export async function traerPedidosVolty(t: Tienda, diasAtras = 60): Promise<PedidoVolty[]> {
  const hasta = new Date().toISOString().slice(0, 10);
  const desde = new Date(Date.now() - diasAtras * 864e5).toISOString().slice(0, 10);
  const out: PedidoVolty[] = [];
  for (let pagina = 1; pagina <= 40; pagina++) {
    const d = await pedir(t, "/pedidos", { estados: ACTIVOS, desde, hasta, limite: "50", pagina: String(pagina) });
    for (const p of d.pedidos ?? []) {
      out.push({
        id: `${t.id}-v${p.numero}`,
        tiendaId: t.id,
        numero: p.numero,
        referencia: p.referencia ?? undefined,
        estado: p.estado ?? "",
        creadoEn: (p.creado ?? "").replace(" ", "T"),
        total: Number(p.total ?? 0),
        telefono: p.telefono ?? "",
        cliente: p.cliente ?? "",
        ciudad: p.ciudad ?? "",
        transportadora: p.transportadora ?? "",
        productos: (p.productos ?? []).map((x: any) => (x.cantidad > 1 ? `${x.nombre} x${x.cantidad}` : x.nombre)).join(", "),
      });
    }
    if ((d.pedidos ?? []).length < 50) break;
  }
  return out;
}

/** Cifras del período: pedidos por estado y conversaciones (no gasta el tope de teléfonos). */
export async function resumenVolty(t: Tienda, desde: string, hasta: string): Promise<ResumenVolty> {
  const d = await pedir(t, "/metricas/resumen", { desde, hasta });
  return {
    desde,
    hasta,
    porEstado: d.pedidos?.porEstado ?? {},
    conversacionesNuevas: Number(d.conversaciones?.nuevas ?? 0),
    sinLeer: Number(d.conversaciones?.sinLeerAhora ?? 0),
  };
}

/** Confirmación: de los pedidos que ya se decidieron, cuántos siguieron adelante. */
export function confirmacion(r: ResumenVolty) {
  const n = (k: string) => r.porEstado[k] ?? 0;
  const total = Object.values(r.porEstado).reduce((a, b) => a + b, 0);
  const porConfirmar = n("pendiente_confirmacion") + n("confirmando");
  const cancelados = n("cancelado");
  const confirmados = total - porConfirmar - cancelados;
  const decididos = confirmados + cancelados;
  return { total, porConfirmar, cancelados, confirmados, novedad: n("novedad"), tasa: decididos ? confirmados / decididos : null };
}

/**
 * Pedido de Dropi → su pedido en VoltyChat, por teléfono (últimos 8 dígitos)
 * y fecha cercana (±3 días). VoltyChat tapa los números de guía, por eso no se usan.
 */
export function cruzarVolty(volty: PedidoVolty[], pedidos: Pedido[]): Map<string, PedidoVolty> {
  const out = new Map<string, PedidoVolty>();
  const porTel = new Map<string, Pedido[]>();
  for (const p of pedidos) {
    const k = ultimos8(p.telefono);
    if (k.length === 8) porTel.set(k, [...(porTel.get(k) ?? []), p]);
  }
  for (const v of volty) {
    const candidatos = (porTel.get(ultimos8(v.telefono)) ?? []).filter((p) => !out.has(p.id) && dias(p.creadoEn, v.creadoEn) <= 3);
    const mejor = candidatos.sort((a, b) => dias(a.creadoEn, v.creadoEn) - dias(b.creadoEn, v.creadoEn))[0];
    if (mejor) out.set(mejor.id, v);
  }
  return out;
}

/**
 * Marca en cada pedido de Dropi su pedido de VoltyChat; si allá está en
 * novedad, cuenta como novedad aquí. Devuelve también las novedades de
 * VoltyChat que no se pudieron cruzar.
 */
export function conVolty(pedidos: Pedido[], volty: PedidoVolty[]) {
  const porDropi = cruzarVolty(volty, pedidos);
  const cruzados = new Set([...porDropi.values()].map((v) => v.id));
  return {
    pedidos: pedidos.map((p) => {
      const v = porDropi.get(p.id);
      if (!v) return p;
      return { ...p, volty: { numero: v.numero, estado: v.estado, referencia: v.referencia }, novedad: p.novedad ?? (v.estado === "novedad" ? "Novedad reportada en VoltyChat" : undefined) };
    }),
    novedadesSinDropi: volty.filter((v) => v.estado === "novedad" && !cruzados.has(v.id)),
  };
}
