import { NextResponse, type NextRequest } from "next/server";
import { createHash, randomBytes } from "node:crypto";
import { leerConfig, guardarTienda } from "@/lib/db";
import { registrarCliente, urlInicioSesion, redirectDropi } from "@/lib/dropiMcp";

// Botón "Conectar huella Dropi": registra el CRM en el conector (la primera vez) y manda a iniciar sesión en Dropi.
export async function GET(req: NextRequest) {
  const tiendaId = req.nextUrl.searchParams.get("tienda") ?? "";
  const volver = (q: string) => NextResponse.redirect(new URL(`/configuracion?${q}`, req.url));
  try {
    const tienda = (await leerConfig()).tiendas.find((t) => t.id === tiendaId);
    if (!tienda) return volver("error=" + encodeURIComponent("Esa tienda no existe."));
    // Registro nuevo la primera vez o si cambió la dirección del CRM (otro dominio, local vs Netlify)
    const origen = req.nextUrl.origin;
    if (!tienda.dropiMcp?.clientId || tienda.dropiMcp.redirect !== redirectDropi(origen))
      await guardarTienda({ ...tienda, dropiMcp: { clientId: await registrarCliente(origen), redirect: redirectDropi(origen) } });
    const clientId = (await leerConfig()).tiendas.find((t) => t.id === tiendaId)!.dropiMcp!.clientId;
    const verificador = randomBytes(32).toString("base64url");
    const desafio = createHash("sha256").update(verificador).digest("base64url");
    const state = randomBytes(16).toString("hex");
    const res = NextResponse.redirect(await urlInicioSesion(clientId, state, desafio, origen));
    const cookie = { httpOnly: true, sameSite: "lax" as const, maxAge: 900, path: "/" };
    res.cookies.set("dropi_state", `${state}.${tiendaId}`, cookie);
    res.cookies.set("dropi_pkce", verificador, cookie);
    return res;
  } catch (e) {
    return volver("error=" + encodeURIComponent((e as Error).message));
  }
}
