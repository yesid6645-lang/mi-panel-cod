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

async function pedir(t: Tienda, ruta: string, params: Record<string, string | string[]>, intento = 0): Promise<any> {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) for (const x of [v].flat()) q.append(k, x);
  // Sin llave guardada, en el entorno de Claude la agrega la red
  const res = await fetch(`${BASE}${ruta}?${q}`, { headers: t.voltyToken ? { Authorization: `Bearer ${t.voltyToken}` } : {} });
  const json: any = await res.json().catch(() => ({}));
  // Límite por minuto: esperar un momento y reintentar (el tope diario no se reintenta)
  if (res.status === 429 && (json?.error?.codigo ?? json?.codigo) !== "tope_diario" && intento < 2) {
    await new Promise((r) => setTimeout(r, 1500 * (intento + 1)));
    return pedir(t, ruta, params, intento + 1);
  }
  if (!res.ok) {
    const codigo = json?.error?.codigo ?? json?.codigo ?? "";
    if (res.status === 401) throw new Error("VoltyChat rechazó la llave: venció o fue revocada. Crea una nueva en VoltyChat → Configuración → API REST.");
    if (codigo === "area" || res.status === 403) throw new Error(`La llave de VoltyChat no tiene acceso a esta área (${ruta}). Agrégale el área en VoltyChat.`);
    if (res.status === 429)
      throw new Error((json?.error?.codigo ?? json?.codigo) === "tope_diario" ? "VoltyChat: se llegó al tope diario de pedidos con teléfono; mañana se reinicia." : "VoltyChat: muchas consultas seguidas; intenta en un minuto.");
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
const KPIS = [
  "pedidos", "ventas", "ticket_promedio", "unidades", "por_confirmar", "confirmados", "despachados", "en_transito",
  "novedad_abierta", "tuvieron_novedad", "entregados", "devueltos", "cancelados", "terminados",
  "tasa_confirmacion", "tasa_cancelacion", "tasa_entrega", "tasa_devolucion", "tasa_novedad",
];

/**
 * Cifras del período (no gastan el tope de teléfonos, salvo los cancelados,
 * que se piden uno a uno para saber cuánta plata se cayó).
 */
export async function resumenVolty(t: Tienda, desde: string, hasta: string): Promise<ResumenVolty> {
  // Una tras otra: VoltyChat limita las consultas por minuto
  const res = await pedir(t, "/metricas/resumen", { desde, hasta });
  const tot = await pedir(t, "/metricas/pedidos", { desde, hasta, metricas: KPIS });
  const est = await pedir(t, "/metricas/pedidos", { desde, hasta, agrupar_por: "estado", metricas: ["pedidos", "ventas"], limite: "20" });
  const porEstado: Record<string, number> = {};
  const ventasPorEstado: Record<string, number> = {};
  for (const g of est.grupos ?? []) {
    porEstado[g.valores.estado] = g.pedidos;
    ventasPorEstado[g.valores.estado] = g.ventas;
  }
  let canceladosValor = 0;
  if (porEstado.cancelado)
    for (let pagina = 1; pagina <= 10; pagina++) {
      const d = await pedir(t, "/pedidos", { estado: "cancelado", desde, hasta, limite: "50", pagina: String(pagina) });
      canceladosValor += (d.pedidos ?? []).reduce((a: number, p: any) => a + Number(p.total ?? 0), 0);
      if ((d.pedidos ?? []).length < 50) break;
    }
  return {
    desde,
    hasta,
    porEstado,
    ventasPorEstado,
    kpis: tot.totales ?? {},
    canceladosValor,
    moneda: tot.moneda ?? undefined,
    conversacionesNuevas: Number(res.conversaciones?.nuevas ?? 0),
    sinLeer: Number(res.conversaciones?.sinLeerAhora ?? 0),
  };
}

/** Etapas del embudo: cuántos pedidos y cuánta plata hay en cada una. */
export function embudo(r: ResumenVolty) {
  const n = (...ks: string[]) => ks.reduce((a, k) => a + (r.porEstado[k] ?? 0), 0);
  const v = (...ks: string[]) => ks.reduce((a, k) => a + (r.ventasPorEstado?.[k] ?? 0), 0);
  const sinGuia = ["confirmado", "por_despachar", "sin_guia", "sincronizado"];
  const enRuta = ["guia_generada", "en_transito", "en_reparto", "en_oficina"];
  return {
    recibidos: { pedidos: n(...Object.keys(r.porEstado)), valor: v(...Object.keys(r.porEstado)) + (r.canceladosValor ?? 0) },
    cancelados: { pedidos: n("cancelado"), valor: r.canceladosValor ?? 0 },
    porConfirmar: { pedidos: n("pendiente_confirmacion", "confirmando"), valor: v("pendiente_confirmacion", "confirmando") },
    sinGuia: { pedidos: n(...sinGuia), valor: v(...sinGuia) },
    enRuta: { pedidos: n(...enRuta), valor: v(...enRuta) },
    novedad: { pedidos: n("novedad"), valor: v("novedad") },
    entregados: { pedidos: n("entregado"), valor: v("entregado") },
    devueltos: { pedidos: n("devolucion", "indemnizacion"), valor: v("devolucion", "indemnizacion") },
  };
}

/** Confirmación con los conteos por estado (si no hay KPIs de VoltyChat). */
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

/** Pone o quita etiquetas a un pedido en VoltyChat (lo mismo que hacerlo en su panel). */
export async function etiquetarPedidoVolty(t: Tienda, numero: number, poner: string[], quitar: string[] = []) {
  const res = await fetch(`${BASE}/pedidos/${numero}/etiquetas`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", ...(t.voltyToken ? { Authorization: `Bearer ${t.voltyToken}` } : {}) },
    body: JSON.stringify({ poner, quitar }),
  });
  if (!res.ok) {
    const json: any = await res.json().catch(() => ({}));
    throw new Error(`VoltyChat no aceptó la etiqueta (${res.status}): ${json?.error?.mensaje ?? json?.mensaje ?? ""}`);
  }
}
