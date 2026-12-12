"use server";

import { revalidatePath } from "next/cache";
import { guardarGestion, leerGestion } from "@/lib/db";
import { usuarioActual } from "@/lib/auth";
import type { EstadoGestion, NotaGestion, TipoNota } from "@/lib/types";

/** Cambia el estado de la gestión de un pedido sin agregar nota. */
export async function cambiarGestion(form: FormData) {
  const id = String(form.get("id"));
  const previa = await leerGestion(id);
  await guardarGestion(id, {
    ...previa,
    estado: String(form.get("estado")) as EstadoGestion,
    actualizado: new Date().toISOString(),
  });
  revalidatePath("/logistica");
}

/** Agrega una entrada al historial del pedido (llamada, WhatsApp, descuento…) y, si se elige, cambia su estado. */
export async function agregarNota(form: FormData) {
  const id = String(form.get("id"));
  const tipo = String(form.get("tipo") || "nota") as TipoNota;
  const texto = String(form.get("texto") ?? "").trim() || undefined;
  const estado = String(form.get("estado") || "") as EstadoGestion | "";
  const previa = await leerGestion(id);
  const ahora = new Date().toISOString();
  const nota: NotaGestion = { fecha: ahora, autor: (await usuarioActual()) ?? undefined, tipo, texto };
  // Las notas sueltas de antes pasan al historial para no perderlas
  const historial = [...(previa?.historial ?? (previa?.nota ? [{ fecha: previa.actualizado, tipo: "nota" as const, texto: previa.nota }] : [])), nota];
  await guardarGestion(id, {
    estado: estado || (previa?.estado === "nuevo" || !previa ? "en_contacto" : previa.estado),
    historial,
    actualizado: ahora,
  });
  revalidatePath("/logistica");
}
