import { NextResponse, type NextRequest } from "next/server";
import { leerConfig, guardarTienda } from "@/lib/db";
import { canjearCodigo } from "@/lib/dropiMcp";

// Dropi vuelve aquí después de iniciar sesión.
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const volver = (q: string) => NextResponse.redirect(new URL(`/configuracion?${q}`, req.url));
  const [state, tiendaId] = (req.cookies.get("dropi_state")?.value ?? "").split(".");
  if (p.get("error")) return volver("error=" + encodeURIComponent(p.get("error_description") ?? "Se canceló el inicio de sesión en Dropi."));
  if (!state || p.get("state") !== state) return volver("error=" + encodeURIComponent("El inicio de sesión en Dropi expiró; inténtalo de nuevo."));
  try {
    const tienda = (await leerConfig()).tiendas.find((t) => t.id === tiendaId);
    if (!tienda?.dropiMcp) return volver("error=" + encodeURIComponent("Esa tienda no existe."));
    await guardarTienda({ ...tienda, dropiMcp: await canjearCodigo(tienda.dropiMcp, p.get("code") ?? "", req.cookies.get("dropi_pkce")?.value ?? "", req.nextUrl.origin) });
    const res = volver("dropi=1");
    res.cookies.delete("dropi_state");
    res.cookies.delete("dropi_pkce");
    return res;
  } catch (e) {
    return volver("error=" + encodeURIComponent((e as Error).message));
  }
}
