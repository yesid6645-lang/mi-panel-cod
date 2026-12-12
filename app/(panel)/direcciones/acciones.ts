"use server";

import { revalidatePath } from "next/cache";
import { guardarGestion, leerGestion, leerConfig } from "@/lib/db";
import { usuarioActual } from "@/lib/auth";
import { geocodificar } from "@/lib/validacion";
import { etiquetarPedidoVolty } from "@/lib/volty";
import type { EstadoValidacion, Gestion } from "@/lib/types";

async function guardarValidacion(id: string, cambio: (g: Gestion | undefined) => Gestion) {
  await guardarGestion(id, cambio(await leerGestion(id)));
  revalidatePath("/direcciones");
}

/** Busca la dirección en el mapa y guarda el resultado (para no volver a consultarla). */
export async function verificarEnMapa(id: string, direccion: string, ciudad: string, departamento: string) {
  const geo = await geocodificar(direccion, ciudad, departamento);
  await guardarValidacion(id, (g) => ({
    ...g,
    estado: g?.estado ?? "nuevo",
    validacion: { ...(g?.validacion ?? { estado: "pendiente" }), geo },
    actualizado: new Date().toISOString(),
  }));
  return geo.error ?? null;
}

/** Corrige la dirección con lo que el cliente mandó por WhatsApp; borra la búsqueda anterior en el mapa. */
export async function corregirDireccion(form: FormData) {
  const id = String(form.get("id"));
  const texto = (k: string) => String(form.get(k) ?? "").trim() || undefined;
  const autor = (await usuarioActual()) ?? undefined;
  await guardarValidacion(id, (g) => ({
    ...g,
    estado: g?.estado ?? "en_contacto",
    validacion: { ...(g?.validacion ?? { estado: "pendiente" }), direccion: texto("direccion"), ciudad: texto("ciudad"), departamento: texto("departamento"), geo: undefined },
    historial: [...(g?.historial ?? []), { fecha: new Date().toISOString(), autor, tipo: "direccion_corregida", texto: [texto("direccion"), texto("ciudad"), texto("departamento")].filter(Boolean).join(", ") }],
    actualizado: new Date().toISOString(),
  }));
}

const ETIQUETAS: Record<Exclude<EstadoValidacion, "pendiente">, { poner: string[]; quitar: string[]; nota: string }> = {
  validada: { poner: ["Dirección validada"], quitar: ["Revisar dirección", "No despachar"], nota: "✅ Dirección validada: lista para despachar" },
  pedir_datos: { poner: ["Revisar dirección"], quitar: ["Dirección validada"], nota: "⚠️ Se piden más datos de la dirección" },
  no_despachar: { poner: ["No despachar"], quitar: ["Dirección validada"], nota: "❌ No despachar" },
};

/** Decisión sobre el pedido; si se pide, también deja la etiqueta en VoltyChat. */
export async function decidir(form: FormData) {
  const id = String(form.get("id"));
  const estado = String(form.get("estado")) as Exclude<EstadoValidacion, "pendiente">;
  const autor = (await usuarioActual()) ?? undefined;
  let avisoVolty = "";
  if (form.get("etiquetar") === "1") {
    const { tiendas } = await leerConfig();
    const tienda = tiendas.find((t) => t.id === String(form.get("tiendaId")));
    const numero = Number(form.get("numero"));
    if (tienda && numero)
      try {
        await etiquetarPedidoVolty(tienda, numero, ETIQUETAS[estado].poner, ETIQUETAS[estado].quitar);
        avisoVolty = " · etiqueta puesta en VoltyChat";
      } catch (e) {
        avisoVolty = ` · no se pudo etiquetar en VoltyChat: ${(e as Error).message}`;
      }
  }
  await guardarValidacion(id, (g) => ({
    ...g,
    estado: estado === "pedir_datos" ? "en_contacto" : "resuelta",
    validacion: { ...(g?.validacion ?? {}), estado, por: autor, fecha: new Date().toISOString() },
    historial: [...(g?.historial ?? []), { fecha: new Date().toISOString(), autor, tipo: "nota", texto: ETIQUETAS[estado].nota + avisoVolty }],
    actualizado: new Date().toISOString(),
  }));
}
