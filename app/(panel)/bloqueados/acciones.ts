"use server";

import { revalidatePath } from "next/cache";
import { leerConfig, guardarBloqueados } from "@/lib/db";
import { usuarioActual } from "@/lib/auth";
import { ultimos8 } from "@/lib/shopify";

/** Bloquea un teléfono en todas las tiendas: en adelante sus pedidos salen en rojo. */
export async function bloquear(form: FormData) {
  const telefono = ultimos8(String(form.get("telefono") ?? ""));
  if (telefono.length !== 8) return;
  const motivo = String(form.get("motivo") ?? "").trim() || "Sin motivo";
  const lista = ((await leerConfig()).bloqueados ?? []).filter((b) => b.telefono !== telefono);
  lista.push({ telefono, nombre: String(form.get("nombre") ?? "").trim() || undefined, motivo, por: (await usuarioActual()) ?? undefined, fecha: new Date().toISOString() });
  await guardarBloqueados(lista);
  revalidatePath("/", "layout");
}

export async function desbloquear(form: FormData) {
  const telefono = String(form.get("telefono"));
  await guardarBloqueados(((await leerConfig()).bloqueados ?? []).filter((b) => b.telefono !== telefono));
  revalidatePath("/", "layout");
}
