import type { ConexionDropiMcp, HuellaDropi, Tienda } from "./types";
import { PAISES } from "./paises";

// Cliente del conector oficial de Dropi (servidor MCP en https://mcp.dropi.co/mcp),
// el mismo que usa Claude. Se conecta con inicio de sesión de Dropi (OAuth con
// PKCE y registro automático del cliente) y sirve para la huella de compradores,
// que no está en la API de integraciones.

export const MCP_URL = process.env.DROPI_MCP_URL ?? "https://mcp.dropi.co/mcp";

// La vuelta del inicio de sesión usa la dirección desde donde se abrió el CRM
// (Netlify, dominio propio o localhost), así no depende de APP_URL.
export const redirectDropi = (origen: string) => `${origen.replace(/\/$/, "")}/api/dropi/callback`;

async function json(url: string, init?: RequestInit) {
  const res = await fetch(url, init);
  const texto = await res.text();
  let datos: any = {};
  try {
    datos = JSON.parse(texto);
  } catch {
    datos = { texto };
  }
  if (!res.ok) throw new Error(`Dropi respondió ${res.status}: ${(datos.error_description ?? datos.error ?? texto).toString().slice(0, 200)}`);
  return datos;
}

/** Dónde se inicia sesión y se piden los tokens (descubrimiento estándar de OAuth para MCP). */
export async function descubrir() {
  const origen = new URL(MCP_URL).origin;
  const ruta = new URL(MCP_URL).pathname;
  let servidor = origen;
  for (const u of [`${origen}/.well-known/oauth-protected-resource${ruta}`, `${origen}/.well-known/oauth-protected-resource`]) {
    try {
      const pr = await json(u);
      if (pr.authorization_servers?.[0]) {
        servidor = pr.authorization_servers[0].replace(/\/$/, "");
        break;
      }
    } catch {
      // se prueba la siguiente forma
    }
  }
  const base = new URL(servidor);
  const sufijo = base.pathname === "/" ? "" : base.pathname;
  for (const u of [`${base.origin}/.well-known/oauth-authorization-server${sufijo}`, `${base.origin}/.well-known/openid-configuration${sufijo}`, `${servidor}/.well-known/oauth-authorization-server`]) {
    try {
      const m = await json(u);
      if (m.authorization_endpoint && m.token_endpoint) return m as { authorization_endpoint: string; token_endpoint: string; registration_endpoint?: string; scopes_supported?: string[] };
    } catch {
      // se prueba la siguiente forma
    }
  }
  throw new Error("No se encontró cómo iniciar sesión en el conector de Dropi.");
}

/** Registra el CRM como cliente del conector (una sola vez por tienda). */
export async function registrarCliente(origen: string): Promise<string> {
  const m = await descubrir();
  if (!m.registration_endpoint) throw new Error("El conector de Dropi no permite registrar clientes automáticamente.");
  const r = await json(m.registration_endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_name: "CRM Service",
      redirect_uris: [redirectDropi(origen)],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    }),
  });
  return r.client_id;
}

export async function urlInicioSesion(clientId: string, state: string, desafio: string, origen: string) {
  const m = await descubrir();
  const q = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirectDropi(origen),
    state,
    code_challenge: desafio,
    code_challenge_method: "S256",
    resource: MCP_URL,
  });
  if (m.scopes_supported?.length) q.set("scope", m.scopes_supported.join(" "));
  return `${m.authorization_endpoint}?${q}`;
}

function guardarTokens(c: ConexionDropiMcp, t: any): ConexionDropiMcp {
  return {
    ...c,
    accessToken: t.access_token,
    refreshToken: t.refresh_token ?? c.refreshToken,
    vence: new Date(Date.now() + Number(t.expires_in ?? 3600) * 1000).toISOString(),
  };
}

export async function canjearCodigo(c: ConexionDropiMcp, codigo: string, verificador: string, origen: string): Promise<ConexionDropiMcp> {
  const m = await descubrir();
  const t = await json(m.token_endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "authorization_code", code: codigo, redirect_uri: redirectDropi(origen), client_id: c.clientId, code_verifier: verificador, resource: MCP_URL }),
  });
  return { ...guardarTokens(c, t), conectado: new Date().toISOString() };
}

/** Token vigente; si venció, lo renueva. Devuelve también la conexión actualizada para guardarla. */
async function tokenVigente(c: ConexionDropiMcp): Promise<{ token: string; conexion: ConexionDropiMcp }> {
  if (c.accessToken && c.vence && Date.parse(c.vence) > Date.now() + 60_000) return { token: c.accessToken, conexion: c };
  if (!c.refreshToken) throw new Error("La sesión con Dropi venció: dale a Conectar huella Dropi otra vez.");
  const m = await descubrir();
  const t = await json(m.token_endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: c.refreshToken, client_id: c.clientId, resource: MCP_URL }),
  });
  const conexion = guardarTokens(c, t);
  return { token: conexion.accessToken!, conexion };
}

/** Lee una respuesta JSON-RPC que puede venir como JSON o como eventos (text/event-stream). */
async function leerRpc(res: Response) {
  const texto = await res.text();
  if (!res.ok) throw new Error(`Conector de Dropi respondió ${res.status}: ${texto.slice(0, 200)}`);
  if ((res.headers.get("content-type") ?? "").includes("text/event-stream")) {
    const datos = texto.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim());
    return datos.length ? JSON.parse(datos[datos.length - 1]) : {};
  }
  return texto ? JSON.parse(texto) : {};
}

/** Llama una herramienta del conector (abre la sesión MCP, la inicializa y llama). */
async function llamar(token: string, herramienta: string, args: Record<string, unknown>): Promise<string> {
  const base = { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: `Bearer ${token}` };
  const ini = await fetch(MCP_URL, {
    method: "POST",
    headers: base,
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "CRM Service", version: "1.0" } } }),
  });
  const sesion = ini.headers.get("mcp-session-id");
  await leerRpc(ini);
  const h = { ...base, ...(sesion ? { "Mcp-Session-Id": sesion } : {}) };
  await fetch(MCP_URL, { method: "POST", headers: h, body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) });
  const r = await leerRpc(await fetch(MCP_URL, { method: "POST", headers: h, body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: herramienta, arguments: args } }) }));
  if (r.error) throw new Error(r.error.message ?? "error del conector");
  const texto = (r.result?.content ?? []).map((c: any) => c.text ?? "").join("\n");
  if (r.result?.isError) throw new Error(texto || "error del conector");
  return texto;
}

/** Convierte la respuesta de la herramienta ("buyer_type: Ocasional\nrisk_label: …") en datos. */
export function leerHuella(texto: string): Omit<HuellaDropi, "fecha"> {
  if (/no se encontr/i.test(texto)) return { encontrada: false };
  const campo = (k: string) => texto.match(new RegExp(`${k}\\s*:\\s*(.+)`))?.[1]?.trim();
  return {
    encontrada: true,
    tipo: campo("buyer_type"),
    riesgo: campo("risk_label"),
    entrega: Number(campo("delivery_probability") ?? NaN),
    devolucion: Number(campo("return_probability") ?? NaN),
  };
}

/** Huella de Dropi de un teléfono (número nacional, sin indicativo). */
export async function huellaDropi(t: Tienda, telefono: string): Promise<{ huella: HuellaDropi; conexion: ConexionDropiMcp }> {
  if (!t.dropiMcp?.clientId) throw new Error("Conecta la huella de Dropi en Tiendas y conexiones.");
  const { token, conexion } = await tokenVigente(t.dropiMcp);
  const fecha = new Date().toISOString();
  // El conector recomienda el número nacional: se quita el indicativo del país si viene
  const codigo = PAISES[t.pais]?.tel ?? "";
  const digitos = telefono.replace(/\D/g, "");
  const numero = codigo && digitos.startsWith(codigo) && digitos.length > codigo.length + 6 ? digitos.slice(codigo.length) : digitos;
  const datos = leerHuella(await llamar(token, "get_customer_fingerprint_profile", { phone: numero }));
  return { huella: { fecha, ...datos }, conexion };
}
