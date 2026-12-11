import { cookies } from "next/headers";
import { leer, leerConfig } from "./db";
import { fijarMoneda } from "./formato";
import type { BaseDatos, Tienda } from "./types";
import { aplicarCostos } from "./costos";

export { PAISES, numeroWhatsapp } from "./paises";
import { PAISES } from "./paises";

export const COOKIE_TIENDA = "tienda";

/** Los datos de una sola tienda, con la misma forma que la base completa. */
export function vista(db: BaseDatos, tiendaId: string): BaseDatos {
  const de = <T extends { tiendaId: string }>(xs: T[]) => xs.filter((x) => x.tiendaId === tiendaId);
  const productos = de(db.productos);
  return { ...db, productos, pedidos: aplicarCostos(de(db.pedidos), productos), pauta: de(db.pauta), pedidosShopify: de(db.pedidosShopify ?? []), pedidosVolty: de(db.pedidosVolty ?? []) };
}

/**
 * Para las pantallas: la tienda elegida en el menú (cookie) y sus datos desde
 * `desde` (YYYY-MM-DD). También deja fijada la moneda de los montos.
 */
export async function leerTienda(desde: string): Promise<{ db: BaseDatos; tienda: Tienda | null; tiendas: Tienda[] }> {
  const config = await leerConfig();
  const elegida = (await cookies()).get(COOKIE_TIENDA)?.value;
  const tienda = config.tiendas.find((t) => t.id === elegida) ?? config.tiendas[0] ?? null;
  const completa = tienda ? await leer(tienda.id, desde) : { ...config, productos: [], pedidos: [], pauta: [] };
  fijarMoneda(tienda?.moneda ?? "USD");
  return { db: tienda ? vista(completa, tienda.id) : { ...completa, productos: [], pedidos: [], pauta: [] }, tienda, tiendas: completa.tiendas };
}

export const idTienda = (nombre: string) =>
  nombre.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "tienda";
