"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { leer, guardarProductos } from "@/lib/db";
import { actualizar } from "@/lib/sync";

/**
 * Amarra campañas de Meta a un producto (como en VoltyChat). Una campaña solo
 * puede ser de un producto: si estaba en otro, se le quita. Luego vuelve a
 * traer la pauta del mes para que CPA, ROAS y rentabilidad queden al día.
 */
export async function amarrarCampanas(form: FormData) {
  const productoId = String(form.get("productoId"));
  const tiendaId = String(form.get("tiendaId"));
  const desde = String(form.get("desde"));
  const hasta = String(form.get("hasta"));
  const volver = String(form.get("volver"));
  const ids = [...new Set(form.getAll("campanas").map(String))];
  const { productos } = await leer(tiendaId, "9999-12-31");
  const cambiados = [];
  for (const p of productos.filter((x) => x.tiendaId === tiendaId)) {
    if (p.id === productoId) {
      p.campanasMeta = ids;
      p.campanasManual = true;
      cambiados.push(p);
    } else if (p.campanasMeta?.some((c) => ids.includes(c))) {
      p.campanasMeta = p.campanasMeta.filter((c) => !ids.includes(c));
      // Sigue siendo una elección a mano: no debe volver a adivinar por nombre
      p.campanasManual = true;
      cambiados.push(p);
    }
  }
  await guardarProductos(cambiados);
  const r = await actualizar(tiendaId, { desde, hasta }, "meta");
  revalidatePath("/", "layout");
  const aviso = r.meta?.ok ? "guardado=1" : `error=${encodeURIComponent(r.meta?.error ?? "No se pudo recalcular la pauta")}`;
  redirect(`${volver}&${aviso}`);
}
