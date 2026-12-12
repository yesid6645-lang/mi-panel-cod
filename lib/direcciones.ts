import type { FichaValidacion, Gestion, Pedido, PedidoShopify, PedidoVolty } from "./types";
import { evaluar, type Evaluacion } from "./validacion";
import { puntajeRiesgo, devolucionPorMunicipio, estaBloqueado, type Riesgo } from "./riesgo";
import type { Bloqueado } from "./types";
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
  riesgo: Riesgo;
  bloqueado?: Bloqueado;
  horas: number | null;
}

export function pedidosPorValidar(o: {
  volty: PedidoVolty[];
  shopify: PedidoShopify[];
  historial: Pedido[]; // pedidos de todas las tiendas, para la huella
  gestiones: Record<string, Gestion>;
  pais: string;
  bloqueados?: Bloqueado[];
}): FilaDireccion[] {
  const porNumero = new Map(o.shopify.map((s) => [s.numero.replace("#", ""), s]));
  const zonas = devolucionPorMunicipio(o.historial);
  const ventas = o.historial.filter((p) => p.grupo !== "cancelado");
  const ticketPromedio = ventas.length ? ventas.reduce((a, p) => a + p.total, 0) / ventas.length : null;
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
      const evaluacion = evaluar({ direccion, ciudad, departamento, transportadora: v.transportadora, telefono: v.telefono, pedidos: o.historial, geo: f?.geo, huellaDropi: f?.huellaDropi });
      const bloqueado = estaBloqueado(v.telefono, o.bloqueados);
      if (bloqueado) {
        evaluacion.revisiones.unshift({ nivel: "rojo", texto: `🚫 Cliente bloqueado: ${bloqueado.motivo}` });
        evaluacion.semaforo = "rojo";
      }
      const riesgo = puntajeRiesgo({ evaluacion, huellaDropi: f?.huellaDropi, bloqueado, ciudad, zonas, total: v.total, ticketPromedio, transportadora: v.transportadora });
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
        evaluacion,
        riesgo,
        bloqueado,
        horas: horasDesde(v.creadoEn, o.pais),
      };
    })
    .sort((a, b) => b.riesgo.puntaje - a.riesgo.puntaje || (b.horas ?? 0) - (a.horas ?? 0));
}
