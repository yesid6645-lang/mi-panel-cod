"use server";

import { revalidatePath } from "next/cache";
import { guardarGestion, leerGestion, leerConfig, guardarTienda } from "@/lib/db";
import { usuarioActual } from "@/lib/auth";
import type { EstadoConfirmacion, EstadoGestion, EstadoNovedad, FichaConfirmacion, FichaNovedad, MotivoNoConfirma, NotaGestion, SolucionNovedad, TipoNota, TipoNovedad } from "@/lib/types";
import { ESTADOS_CONFIRMACION, MOTIVOS } from "@/lib/confirmaciones";
import { TIPOS_NOVEDAD, SOLUCIONES, ESTADOS_NOVEDAD } from "@/lib/novedades";
import { PAISES } from "@/lib/paises";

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
  // Si es una novedad sin atender, al registrar la primera acción pasa a "en gestión"
  const eraNueva = previa?.novedad?.estado === "nueva" && !previa.historial?.length;
  const novedad = previa?.novedad && previa.novedad.estado === "nueva" ? { ...previa.novedad, estado: "en_gestion" as const } : previa?.novedad;
  if (eraNueva) await descontarNueva(id);
  // En un pedido sin confirmar: la primera acción lo pasa a "contactado"; confirmó/canceló cierran la ficha
  const confirmacion: FichaConfirmacion | undefined =
    tipo === "confirmo" ? { ...previa?.confirmacion, estado: "confirmado" }
    : tipo === "cancelo" ? { ...previa?.confirmacion, estado: "cancelado" }
    : !previa?.confirmacion || previa.confirmacion.estado === "sin_contactar" ? { ...previa?.confirmacion, estado: "contactado" }
    : previa.confirmacion;
  await guardarGestion(id, {
    estado: estado || (previa?.estado === "nuevo" || !previa ? "en_contacto" : previa.estado),
    historial,
    novedad,
    confirmacion,
    actualizado: ahora,
  });
  revalidatePath("/logistica");
}

/** Guarda la ficha de una novedad (tipo, solución, estado, responsable, próxima acción) y deja el cambio en el historial. */
export async function guardarNovedad(form: FormData) {
  const id = String(form.get("id"));
  const pais = String(form.get("pais") || "EC");
  const previa = await leerGestion(id);
  const antes: Partial<FichaNovedad> = previa?.novedad ?? {};
  const ahora = new Date().toISOString();
  const texto = (k: string) => String(form.get(k) ?? "").trim() || undefined;

  // La fecha del formulario viene en la hora de la tienda
  const local = texto("proximaAccion");
  const proximaAccion = local ? new Date(Date.parse(local + ":00Z") - (PAISES[pais]?.utc ?? -5) * 3600e3).toISOString() : undefined;
  const estado = (texto("estadoNovedad") as EstadoNovedad) ?? antes.estado ?? "en_gestion";
  const ficha: FichaNovedad = {
    detectada: antes.detectada ?? ahora,
    estado,
    tipo: texto("tipoNovedad") as TipoNovedad | undefined,
    solucion: texto("solucion") as SolucionNovedad | undefined,
    responsable: texto("responsable"),
    proximaAccion,
    cerrada: estado === "solucionada" || estado === "devolucion" ? (antes.cerrada ?? ahora) : undefined,
  };

  // Resumen de lo que cambió, para el historial
  const cambios = [
    ficha.tipo !== antes.tipo && ficha.tipo && `tipo: ${TIPOS_NOVEDAD[ficha.tipo].nombre}`,
    ficha.solucion !== antes.solucion && ficha.solucion && `solución: ${SOLUCIONES[ficha.solucion]}`,
    ficha.estado !== antes.estado && `estado: ${ESTADOS_NOVEDAD[ficha.estado].nombre}`,
    ficha.responsable !== antes.responsable && ficha.responsable && `responsable: ${ficha.responsable}`,
    ficha.proximaAccion !== antes.proximaAccion && local && `próxima acción: ${local.replace("T", " ")}`,
  ].filter(Boolean);
  const comentario = texto("comentario");
  if (antes.estado === "nueva" && !previa?.historial?.length) await descontarNueva(id);
  const historial = [...(previa?.historial ?? [])];
  if (cambios.length || comentario)
    historial.push({
      fecha: ahora,
      autor: (await usuarioActual()) ?? undefined,
      tipo: "cambio_novedad",
      texto: [cambios.join(" · "), comentario].filter(Boolean).join(" — "),
    });

  await guardarGestion(id, {
    estado: ficha.cerrada ? "resuelta" : previa?.estado === "nuevo" || !previa ? "en_contacto" : previa.estado,
    historial,
    novedad: ficha,
    actualizado: ahora,
  });
  revalidatePath("/logistica");
}

/** Al atender una novedad nueva, baja el contador rojo del menú sin esperar a la próxima actualización. */
async function descontarNueva(pedidoId: string) {
  const { tiendas } = await leerConfig();
  const t = tiendas.find((x) => pedidoId.startsWith(x.id + "-"));
  if (!t?.contadores?.novedadesNuevas) return;
  await guardarTienda({ ...t, contadores: { ...t.contadores, novedadesNuevas: t.contadores.novedadesNuevas - 1 } });
}

/** Guarda la ficha de un pedido sin confirmar (estado, motivo, responsable, próxima acción) y deja el cambio en el historial. */
export async function guardarConfirmacion(form: FormData) {
  const id = String(form.get("id"));
  const pais = String(form.get("pais") || "EC");
  const previa = await leerGestion(id);
  const antes: Partial<FichaConfirmacion> = previa?.confirmacion ?? {};
  const ahora = new Date().toISOString();
  const texto = (k: string) => String(form.get(k) ?? "").trim() || undefined;
  const local = texto("proximaAccion");
  const ficha: FichaConfirmacion = {
    estado: (texto("estadoConfirmacion") as EstadoConfirmacion) ?? "contactado",
    motivo: texto("motivo") as MotivoNoConfirma | undefined,
    responsable: texto("responsable"),
    proximaAccion: local ? new Date(Date.parse(local + ":00Z") - (PAISES[pais]?.utc ?? -5) * 3600e3).toISOString() : undefined,
  };
  const cambios = [
    ficha.estado !== antes.estado && `estado: ${ESTADOS_CONFIRMACION[ficha.estado].nombre}`,
    ficha.motivo !== antes.motivo && ficha.motivo && `motivo: ${MOTIVOS[ficha.motivo]}`,
    ficha.responsable !== antes.responsable && ficha.responsable && `responsable: ${ficha.responsable}`,
    ficha.proximaAccion !== antes.proximaAccion && local && `próxima acción: ${local.replace("T", " ")}`,
  ].filter(Boolean);
  const comentario = texto("comentario");
  const historial = [...(previa?.historial ?? [])];
  if (cambios.length || comentario)
    historial.push({ fecha: ahora, autor: (await usuarioActual()) ?? undefined, tipo: "nota", texto: [cambios.join(" · "), comentario].filter(Boolean).join(" — ") });
  await guardarGestion(id, {
    ...previa,
    estado: ficha.estado === "confirmado" || ficha.estado === "cancelado" ? "resuelta" : "en_contacto",
    historial,
    confirmacion: ficha,
    actualizado: ahora,
  });
  revalidatePath("/logistica");
}
