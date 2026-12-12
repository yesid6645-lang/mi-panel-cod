import type { Bloqueado, HuellaDropi, Pedido } from "./types";
import type { Evaluacion } from "./validacion";
import { normal } from "./validacion";
import { ultimos8 } from "./shopify";

// Puntaje de riesgo de devolución de 0 a 100 para cada pedido antes de
// despacharlo. Suma señales que ya tiene el CRM; no es un modelo estadístico,
// es una regla clara que se puede leer factor por factor.

export interface Riesgo {
  puntaje: number;
  nivel: "bajo" | "medio" | "alto";
  accion: string;
  factores: { texto: string; puntos: number }[];
}

export const NIVEL_RIESGO = {
  bajo: { nombre: "Riesgo bajo", color: "bg-emerald-100 text-emerald-700" },
  medio: { nombre: "Riesgo medio", color: "bg-amber-100 text-amber-700" },
  alto: { nombre: "Riesgo alto", color: "bg-red-100 text-red-700" },
};

/** % de devolución por municipio en tus pedidos terminados (solo municipios con 5 o más). */
export function devolucionPorMunicipio(pedidos: Pedido[]) {
  const m = new Map<string, { ent: number; dev: number }>();
  for (const p of pedidos) {
    if (p.grupo !== "entregado" && p.grupo !== "devolucion") continue;
    const k = normal(p.ciudad);
    const x = m.get(k) ?? { ent: 0, dev: 0 };
    if (p.grupo === "entregado") x.ent++;
    else x.dev++;
    m.set(k, x);
  }
  const out = new Map<string, { tasa: number; terminados: number }>();
  for (const [k, x] of m) if (x.ent + x.dev >= 5) out.set(k, { tasa: x.dev / (x.ent + x.dev), terminados: x.ent + x.dev });
  return out;
}

export const estaBloqueado = (telefono: string, lista: Bloqueado[] = []) => lista.find((b) => b.telefono === ultimos8(telefono));

/** Los bloqueados de una tienda (los antiguos sin tienda valen para todas). */
export const bloqueadosDe = (lista: Bloqueado[] = [], tiendaId?: string) => lista.filter((b) => !b.tiendaId || b.tiendaId === tiendaId);

export function puntajeRiesgo(o: {
  evaluacion: Evaluacion;
  huellaDropi?: HuellaDropi;
  bloqueado?: Bloqueado;
  ciudad: string;
  zonas: Map<string, { tasa: number; terminados: number }>;
  total: number;
  ticketPromedio: number | null;
  transportadora?: string;
}): Riesgo {
  const f: { texto: string; puntos: number }[] = [];
  const e = o.evaluacion;
  if (o.bloqueado) f.push({ texto: `Cliente bloqueado: ${o.bloqueado.motivo}`, puntos: 100 });

  const hd = o.huellaDropi;
  if (hd?.encontrada && (hd.entrega || hd.devolucion)) {
    const p = Math.round(Math.min(50, (hd.devolucion ?? 0) * 0.5));
    if (p) f.push({ texto: `Huella Dropi: ${hd.devolucion}% de devolución`, puntos: p });
  }
  if (e.huella.devueltos) f.push({ texto: `Te devolvió ${e.huella.devueltos} ${e.huella.devueltos === 1 ? "pedido" : "pedidos"}`, puntos: Math.min(30, e.huella.devueltos * 15) });
  if (!e.huella.pedidos && (!hd || !hd.encontrada || (!hd.entrega && !hd.devolucion))) f.push({ texto: "Cliente nuevo, sin historial", puntos: 5 });

  const z = o.zonas.get(normal(o.ciudad));
  if (z && z.tasa >= 0.1) f.push({ texto: `${o.ciudad}: ${Math.round(z.tasa * 100)}% de devolución en tus pedidos (${z.terminados})`, puntos: Math.round(Math.min(25, z.tasa * 50)) });

  if (e.region === "baja") f.push({ texto: "Zona rural (prioridad baja)", puntos: 10 });
  else if (e.region === "media") f.push({ texto: "Zona semiurbana (prioridad media)", puntos: 5 });
  if (e.cobertura.otroDepartamento) f.push({ texto: "Municipio y departamento no coinciden", puntos: 15 });
  else if (!e.cobertura.cubre) f.push({ texto: "No está en la matriz de Forza", puntos: 10 });
  if (e.faltan.length) f.push({ texto: `Faltan datos de dirección (${e.faltan.length})`, puntos: Math.min(21, e.faltan.length * 7) });
  if (o.transportadora && !/forza/i.test(o.transportadora)) f.push({ texto: `Va con ${o.transportadora}`, puntos: 10 });
  if (o.ticketPromedio && o.total > o.ticketPromedio * 1.5) f.push({ texto: "Pedido más caro que el promedio", puntos: 5 });

  const puntaje = Math.min(100, f.reduce((a, x) => a + x.puntos, 0));
  const nivel = puntaje >= 60 ? "alto" : puntaje >= 30 ? "medio" : "bajo";
  return {
    puntaje,
    nivel,
    factores: f.sort((a, b) => b.puntos - a.puntos),
    accion:
      nivel === "alto"
        ? "No despachar sin confirmar por llamada y pedir ubicación por WhatsApp."
        : nivel === "medio"
          ? "Confirmación reforzada: llamada corta y referencia de la casa."
          : "Despachar normal.",
  };
}
