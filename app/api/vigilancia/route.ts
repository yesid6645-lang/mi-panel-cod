import { NextResponse, type NextRequest } from "next/server";
import { leer } from "@/lib/db";
import { conVolty } from "@/lib/volty";
import { novedades, TIPOS_NOVEDAD } from "@/lib/novedades";

// Lo que el navegador consulta cada pocos minutos para avisar de novedades nuevas.
export async function GET(req: NextRequest) {
  const tiendaId = req.nextUrl.searchParams.get("tienda");
  if (!tiendaId) return NextResponse.json({ nuevas: [] });
  const db = await leer(tiendaId, new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10));
  const tienda = db.tiendas.find((t) => t.id === tiendaId);
  const { pedidos } = conVolty(db.pedidos, db.pedidosVolty ?? []);
  const filas = novedades(pedidos, db.gestiones, tienda?.pais ?? "EC", Date.now(), tienda?.plazoNovedadHoras ?? 48).filter((f) => f.abierta);
  return NextResponse.json({
    tienda: tienda?.nombre,
    abiertas: filas.length,
    vencidas: filas.filter((f) => f.vencida).length,
    nuevas: filas
      .filter((f) => f.nueva)
      .map((f) => ({ id: f.pedido.id, cliente: f.pedido.cliente, ciudad: f.pedido.ciudad, tipo: TIPOS_NOVEDAD[f.ficha.tipo ?? "otro"].nombre })),
  });
}
