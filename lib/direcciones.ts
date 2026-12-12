import type { FichaValidacion, Gestion, Pedido, PedidoShopify, PedidoVolty } from "./types";
import { evaluar, type Evaluacion } from "./validacion";
import { horasDesde } from "./paises";

// Pedidos confirmados en VoltyChat que todavía no se despachan a Dropi: los
// que hay que revisar antes de mandarlos. La dirección viene de Shopify (el
// cliente la escribe ahí) o de una corrección hecha en el CRM.

const CONFIRMADOS_SIN_DESPACHAR = ["confirmado", "por_despachar", "sin_guia", "sincronizado"];

export interface FilaDireccion {
  id: string; // clave de la gestión (id del pedido en VoltyChat)
  volty: PedidoVolty;
  shopify?: PedidoShopify;
  direccion: string;
  ciudad: string;
  departamento: string;
  corregida: boolean;
  ficha: FichaValidacion;
  gestion?: Gestion;
  evaluacion: Evaluacion;
  horas: number | null;
}

export function pedidosPorValidar(o: {
  volty: PedidoVolty[];
  shopify: PedidoShopify[];
  historial: Pedido[]; // pedidos de todas las tiendas, para la huella
  gestiones: Record<string, Gestion>;
  pais: string;
}): FilaDireccion[] {
  const porNumero = new Map(o.shopify.map((s) => [s.numero.replace("#", ""), s]));
  return o.volty
    .filter((v) => CONFIRMADOS_SIN_DESPACHAR.includes(v.estado))
    .map((v) => {
      const s = v.referencia ? porNumero.get(v.referencia.replace("#", "")) : undefined;
      const g = o.gestiones[v.id];
      const f = g?.validacion;
      const original = [s?.direccion1, s?.direccion2].filter(Boolean).join(", ");
      const direccion = f?.direccion ?? original;
      const ciudad = f?.ciudad ?? s?.ciudad ?? v.ciudad;
      const departamento = f?.departamento ?? s?.provincia ?? "";
      return {
        id: v.id,
        volty: v,
        shopify: s,
        direccion,
        ciudad,
        departamento,
        corregida: !!f?.direccion,
        ficha: f ?? { estado: "pendiente" as const },
        gestion: g,
        evaluacion: evaluar({ direccion, ciudad, departamento, transportadora: v.transportadora, telefono: v.telefono, pedidos: o.historial, geo: f?.geo, huellaDropi: f?.huellaDropi }),
        horas: horasDesde(v.creadoEn, o.pais),
      };
    })
    .sort((a, b) => ({ rojo: 0, amarillo: 1, verde: 2 })[a.evaluacion.semaforo] - ({ rojo: 0, amarillo: 1, verde: 2 })[b.evaluacion.semaforo] || (b.horas ?? 0) - (a.horas ?? 0));
}
