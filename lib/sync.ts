import { leer, guardarTienda, guardarProductos, guardarPedidos, guardarPedidosShopify, reemplazarPedidosVolty, reemplazarPauta, guardarGestion } from "./db";
import { traerPedidosShopify } from "./shopify";
import { traerPedidosVolty, resumenVolty, conVolty } from "./volty";
import { novedades } from "./novedades";
import { traerPedidos } from "./dropi";
import { traerPauta } from "./meta";
import type { Periodo, Producto, Tienda } from "./types";

export interface ResultadoSync {
  dropi?: { ok: boolean; pedidos?: number; error?: string };
  shopify?: { ok: boolean; pedidos?: number; error?: string; omitido?: boolean };
  volty?: { ok: boolean; pedidos?: number; error?: string; omitido?: boolean };
  meta?: { ok: boolean; filas?: number; error?: string; gastoTotal?: number; gastoSinAsignar?: number; campanasSinAsignar?: string[]; avisos?: string[]; conversiones?: Record<string, number>; fuenteTasas?: string };
}

/** Lo que hace el botón "Actualizar": trae Dropi y Meta del período y los mezcla con lo guardado. */
/**
 * Lo que hace el botón "Actualizar". `fuente` permite hacer Dropi y Meta en
 * llamadas separadas: en Netlify cada llamada tiene un límite de ~10 segundos.
 */
export async function actualizar(tiendaId: string, per: Periodo, fuente: "dropi" | "meta" | "shopify" | "volty" | "todo" = "todo"): Promise<ResultadoSync> {
  // Solo lo del rango: es lo único que Dropi devuelve para comparar estados
  const db = await leer(tiendaId, new Date(Math.min(Date.parse(per.desde), Date.now() - 45 * 864e5)).toISOString().slice(0, 10));
  const tienda = db.tiendas.find((t) => t.id === tiendaId);
  if (!tienda) return { dropi: { ok: false, error: "Esa tienda no existe." } };
  const ahora = new Date().toISOString();
  const out: ResultadoSync = {};

  if (fuente === "todo" || fuente === "dropi") try {
    // Siempre los últimos 45 días también: así las novedades y estados de pedidos del mes
    // pasado se actualizan aunque estés viendo otro mes
    const hoy = new Date().toISOString().slice(0, 10);
    const hace45 = new Date(Date.now() - 45 * 864e5).toISOString().slice(0, 10);
    const desdeDropi = per.desde < hace45 ? per.desde : hace45;
    const nuevos = await traerPedidos(tienda, desdeDropi, per.hasta > hoy ? per.hasta : hoy);
    const previos = new Map(db.pedidos.map((p) => [p.id, p]));
    const productosNuevos: Producto[] = [];
    for (const p of nuevos) {
      const antes = previos.get(p.id);
      // Conserva desde cuándo está en el estado, para las alertas de "N días en este estado"
      p.estadoDesde = antes && antes.estado === p.estado ? antes.estadoDesde : p.ultimoMovimiento ?? ahora;
      if (!db.productos.some((x) => x.id === p.productoId) && !productosNuevos.some((x) => x.id === p.productoId))
        productosNuevos.push({ id: p.productoId, tiendaId, nombre: p.productoNombre, palabrasMeta: [p.productoNombre] });
    }
    await guardarProductos(productosNuevos);
    await guardarPedidos(nuevos);
    db.productos.push(...productosNuevos);
    tienda.ultimaActualizacion = { ...tienda.ultimaActualizacion, dropi: ahora };
    out.dropi = { ok: true, pedidos: nuevos.length };
  } catch (e) {
    out.dropi = { ok: false, error: (e as Error).message };
  }

  if (fuente === "todo" || fuente === "shopify") {
    const s = tienda.shopify;
    if (!s?.dominio || !(s.token || (s.clientId && s.clientSecret))) out.shopify = { ok: false, omitido: true, error: "sin conectar" };
    else
      try {
        const { pedidos: ps, sinDatosCliente } = await traerPedidosShopify(tienda, per.desde, per.hasta);
        await guardarPedidosShopify(ps);
        tienda.ultimaActualizacion = { ...tienda.ultimaActualizacion, shopify: ahora };
        out.shopify = sinDatosCliente
          ? { ok: false, pedidos: ps.length, error: `Trae ${ps.length} pedidos, pero SIN dirección ni teléfono: en el Dev Dashboard de Shopify falta aprobar "datos protegidos de clientes" (nombre, dirección, teléfono). Detalle: ${sinDatosCliente}` }
          : { ok: true, pedidos: ps.length };
      } catch (e) {
        out.shopify = { ok: false, error: (e as Error).message };
      }
  }

  if (fuente === "todo" || fuente === "volty") {
    const hace = Date.now() - Date.parse(tienda.ultimaActualizacion?.volty ?? "2000-01-01");
    if (!tienda.voltyToken) out.volty = { ok: false, omitido: true, error: "sin conectar" };
    else
      try {
        // Las cifras del mes siempre; la lista de pedidos (gasta el tope diario de teléfonos) como mucho cada 15 min
        tienda.voltyResumen = await resumenVolty(tienda, per.desde, per.hasta);
        if (hace >= 15 * 60e3) {
          const ps = await traerPedidosVolty(tienda);
          await reemplazarPedidosVolty(tiendaId, ps);
          tienda.ultimaActualizacion = { ...tienda.ultimaActualizacion, volty: ahora };
          out.volty = { ok: true, pedidos: ps.length };
        } else out.volty = { ok: true, pedidos: undefined, error: "cifras ✓ (pedidos actualizados hace menos de 15 min)" };
      } catch (e) {
        const m = (e as Error).message;
        out.volty = {
          ok: false,
          error: /volty.*schema cache|relation .*volty/i.test(m) ? "Falta crear la tabla de VoltyChat en Supabase (corre supabase/03-volty.sql en el SQL Editor)." : m,
        };
      }
  }

  if (fuente === "todo" || fuente === "meta") try {
    const r = await traerPauta(tienda, per.desde, per.hasta, db.productos.filter((p) => p.tiendaId === tiendaId), db.meta);
    await reemplazarPauta(tiendaId, per.desde, per.hasta, r.filas);
    tienda.ultimaActualizacion = { ...tienda.ultimaActualizacion, meta: ahora };
    out.meta = { ok: true, filas: r.filas.length, gastoTotal: r.gastoTotal, gastoSinAsignar: r.gastoSinAsignar, campanasSinAsignar: r.campanasSinAsignar.slice(0, 5), avisos: r.avisos, conversiones: r.conversiones, fuenteTasas: r.fuenteTasas };
  } catch (e) {
    out.meta = { ok: false, error: (e as Error).message };
  }

  // Con pedidos nuevos de Dropi o VoltyChat: registrar las novedades que aparecieron
  if ((fuente === "todo" || fuente === "dropi" || fuente === "volty") && (out.dropi?.ok || (out.volty?.ok && out.volty.pedidos !== undefined)))
    try {
      await registrarNovedades(tienda, ahora);
    } catch {
      // No impide la actualización; se reintenta en la siguiente
    }

  await guardarTienda(tienda);
  return out;
}

/**
 * Crea la ficha de cada novedad que el CRM ve por primera vez (estado "nueva",
 * con la hora en que apareció), reabre las que vuelven a salir después de
 * cerrarse, y guarda los contadores para el menú y las notificaciones.
 */
async function registrarNovedades(tienda: Tienda, ahora: string) {
  const db = await leer(tienda.id, new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10));
  const { pedidos } = conVolty(db.pedidos, db.pedidosVolty ?? []);
  const primeraVez = !tienda.contadores;
  const filas = novedades(pedidos, db.gestiones, tienda.pais, Date.now(), tienda.plazoNovedadHoras ?? 48);
  for (const f of filas) {
    if (!f.abierta) continue;
    const ficha = f.gestion?.novedad;
    const cambioDespues = (f.pedido.estadoDesde ?? "") > (ficha?.cerrada ?? "9999");
    if (ficha && !(ficha.cerrada && cambioDespues)) continue;
    await guardarGestion(f.pedido.id, {
      ...(f.gestion ?? { estado: "nuevo" }),
      // La primera vez se toma la hora en que el pedido cambió de estado (las novedades ya existían)
      novedad: { detectada: primeraVez ? f.ficha.detectada : ahora, estado: "nueva", tipo: f.ficha.tipo },
      actualizado: ahora,
    });
  }
  const abiertas = novedades(pedidos, (await leer(tienda.id, "9999-12-31")).gestiones, tienda.pais, Date.now(), tienda.plazoNovedadHoras ?? 48).filter((f) => f.abierta);
  tienda.contadores = { novedadesNuevas: abiertas.filter((f) => f.nueva).length, novedadesAbiertas: abiertas.length, actualizado: ahora };
}
