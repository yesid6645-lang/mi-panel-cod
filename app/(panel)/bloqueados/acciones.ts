"use server";

import { revalidatePath } from "next/cache";
import { leerConfig, guardarBloqueados } from "@/lib/db";
import { usuarioActual } from "@/lib/auth";
import { ultimos8 } from "@/lib/shopify";
import { leerTienda } from "@/lib/tiendas";

const tiendaActiva = async () => (await leerTienda("9999-12-31")).tienda?.id;
const misma = (b: { telefono: string; tiendaId?: string }, telefono: string, tiendaId?: string) => b.telefono === telefono && (b.tiendaId ?? tiendaId) === tiendaId;

/** Bloquea un teléfono en la tienda activa: en adelante sus pedidos salen en rojo. */
export async function bloquear(form: FormData) {
  const telefono = ultimos8(String(form.get("telefono") ?? ""));
  if (telefono.length !== 8) return;
  const motivo = String(form.get("motivo") ?? "").trim() || "Sin motivo";
  const tiendaId = await tiendaActiva();
  const lista = ((await leerConfig()).bloqueados ?? []).filter((b) => !misma(b, telefono, tiendaId));
  lista.push({ telefono, tiendaId, nombre: String(form.get("nombre") ?? "").trim() || undefined, motivo, por: (await usuarioActual()) ?? undefined, fecha: new Date().toISOString() });
  await guardarBloqueados(lista);
  revalidatePath("/", "layout");
}

export async function desbloquear(form: FormData) {
  const telefono = String(form.get("telefono"));
  const tiendaId = await tiendaActiva();
  await guardarBloqueados(((await leerConfig()).bloqueados ?? []).filter((b) => !misma(b, telefono, tiendaId)));
  revalidatePath("/", "layout");
}
