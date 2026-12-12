import type { ConexionMeta, CuentaMeta, PautaDia, Producto, Tienda } from "./types";
import { tasaCuenta, tasasDelDia } from "./monedas";

// Meta Ads: conexión por inicio de sesión con Facebook (como WinTrack) y lectura
// del gasto diario y los chats por campaña, asignados a cada producto.

const VERSION = process.env.META_GRAPH_VERSION ?? "v24.0";
const GRAPH = `https://graph.facebook.com/${VERSION}`;
const ACCION_CHAT = "onsite_conversion.messaging_conversation_started_7d";
export const DIAS_AVISO = 7;

export const appUrl = () => (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
const redirectUri = () => `${appUrl()}/api/meta/callback`;

function credencialesApp() {
  const id = process.env.META_APP_ID;
  const secreto = process.env.META_APP_SECRET;
  if (!id || !secreto) throw new Error("Faltan META_APP_ID o META_APP_SECRET: agrégalas en Netlify → Environment variables (o en .env.local en tu computador).");
  return { id, secreto };
}

async function graph(ruta: string, params: Record<string, string>, token?: string) {
  const url = ruta.startsWith("http") ? ruta : `${GRAPH}${ruta}?${new URLSearchParams(params)}`;
  // Sin token propio, en el entorno de Claude lo agrega la red (secreto Bearer)
  const res = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  const json: any = await res.json();
  if (!res.ok || json.error) {
    const e = json.error ?? {};
    if (e.code === 190) throw new Error("El permiso de Meta venció o fue revocado: dale a Conectar Meta otra vez.");
    throw new Error(`Meta respondió ${res.status}: ${e.message ?? ""}`);
  }
  return json;
}

/** Junta todas las páginas de un listado de la Graph API. */
async function todo(ruta: string, params: Record<string, string>, token?: string) {
  const filas: any[] = [];
  let json = await graph(ruta, params, token);
  for (;;) {
    filas.push(...(json.data ?? []));
    if (!json.paging?.next) return filas;
    json = await graph(json.paging.next, {}, token);
  }
}

// ---- Inicio de sesión ----------------------------------------------------

export function urlLogin(state: string) {
  const { id } = credencialesApp();
  // Las apps tipo Empresa usan "Inicio de sesión con Facebook para empresas", que
  // pide el id de una configuración en vez de la lista de permisos.
  const config = process.env.META_LOGIN_CONFIG_ID;
  return `https://www.facebook.com/${VERSION}/dialog/oauth?${new URLSearchParams({
    client_id: id,
    redirect_uri: redirectUri(),
    state,
    response_type: "code",
    ...(config ? { config_id: config } : { scope: "ads_read" }),
  })}`;
}

/** Cambia el código del login por un token de larga duración (~60 días) y lee tus cuentas. */
export async function conectar(codigo: string): Promise<ConexionMeta> {
  const { id, secreto } = credencialesApp();
  const corto = await graph("/oauth/access_token", {
    client_id: id,
    client_secret: secreto,
    redirect_uri: redirectUri(),
    code: codigo,
  });
  const largo = await graph("/oauth/access_token", {
    grant_type: "fb_exchange_token",
    client_id: id,
    client_secret: secreto,
    fb_exchange_token: corto.access_token,
  });
  const token: string = largo.access_token;
  const segundos = Number(largo.expires_in ?? 60 * 86400);
  const yo = await graph("/me", { fields: "name" }, token);
  return {
    token,
    expira: new Date(Date.now() + segundos * 1000).toISOString(),
    usuario: yo.name,
    cuentas: await listarCuentas(token),
  };
}

export async function listarCuentas(token?: string): Promise<CuentaMeta[]> {
  const filas = await todo("/me/adaccounts", { fields: "name,currency,account_status", limit: "100" }, token);
  return filas.map((c) => ({ id: c.id, nombre: c.name, moneda: c.currency }));
}

export function diasParaVencer(conexion?: ConexionMeta) {
  if (!conexion) return null;
  return Math.ceil((new Date(conexion.expira).getTime() - Date.now()) / 864e5);
}

// ---- Campañas y pauta ----------------------------------------------------

function origen(conexion?: ConexionMeta) {
  const token = conexion?.token ?? process.env.META_ACCESS_TOKEN;
  const cuentas: CuentaMeta[] = conexion?.cuentas.length
    ? conexion.cuentas
    : (process.env.META_AD_ACCOUNT_ID ?? "").split(",").filter(Boolean).map((id) => ({ id: id.trim(), nombre: id.trim(), moneda: "" }));
  if (!cuentas.length) throw new Error("Meta no está conectado: ve a Configuración y dale a Conectar Meta.");
  return { token, cuentas };
}

export interface Campana {
  id: string;
  nombre: string;
  estado: string;
  cuenta: string;
}

export async function listarCampanas(conexion?: ConexionMeta, soloCuentas?: string[]): Promise<Campana[]> {
  const o = origen(conexion);
  const token = o.token;
  const cuentas = soloCuentas ? o.cuentas.filter((c) => soloCuentas.includes(c.id)) : o.cuentas;
  const out: Campana[] = [];
  for (const c of cuentas) {
    const filas = await todo(`/${c.id}/campaigns`, { fields: "name,effective_status", limit: "200" }, token);
    out.push(...filas.map((f) => ({ id: f.id, nombre: f.name, estado: f.effective_status, cuenta: c.nombre })));
  }
  return out;
}

const normal = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** La palabra principal del nombre de Dropi ("BELANI FORDYCE" → "belani"), para reconocer campañas como "Belani - CBO". */
const palabraClave = (t: string) => normal(t).split(/[^a-z0-9]+/).find((w) => w.length >= 4) ?? normal(t);

/** Campaña → producto: primero la asignación manual; si el producto no tiene, por nombre. */
export function productoDeCampana(productos: Producto[], id: string, nombre: string) {
  const n = normal(nombre);
  return (
    productos.find((p) => p.campanasMeta?.includes(id)) ??
    productos.find((p) => !p.campanasManual && !p.campanasMeta?.length && p.palabrasMeta.some((w) => n.includes(normal(w)) || n.includes(palabraClave(w))))
  );
}

export const SIN_ASIGNAR = "sin-asignar";

export interface GastoCampana {
  id: string;
  nombre: string;
  gasto: number; // en la moneda de la tienda
  chats: number;
}

/** Gasto y chats de cada campaña en el período (en vivo desde Meta), en la moneda de la tienda. */
export async function gastoPorCampana(tienda: Tienda, desde: string, hasta: string, conexion?: ConexionMeta): Promise<Map<string, GastoCampana>> {
  const o = origen(conexion);
  const cuentas = o.cuentas.filter((c) => tienda.cuentasMeta.includes(c.id));
  const out = new Map<string, GastoCampana>();
  const { porUsd } = await tasasDelDia();
  for (const cuenta of cuentas) {
    const filas = await todo(
      `/${cuenta.id}/insights`,
      { level: "campaign", time_range: JSON.stringify({ since: desde, until: hasta }), fields: "campaign_id,campaign_name,spend,actions,account_currency", limit: "500" },
      o.token,
    );
    for (const f of filas) {
      const gasto = Number(f.spend) / tasaCuenta(tienda, f.account_currency, porUsd).tasa;
      const chats = Number(f.actions?.find((a: any) => a.action_type === ACCION_CHAT)?.value ?? 0);
      const previo = out.get(f.campaign_id) ?? { id: f.campaign_id, nombre: f.campaign_name, gasto: 0, chats: 0 };
      previo.gasto += gasto || 0;
      previo.chats += chats;
      out.set(f.campaign_id, previo);
    }
  }
  return out;
}

export interface ResultadoPauta {
  filas: PautaDia[];
  gastoTotal: number;
  gastoSinAsignar: number;
  campanasSinAsignar: string[];
  avisos?: string[];
  conversiones?: Record<string, number>; // moneda de la cuenta → unidades por 1 de la tienda
  fuenteTasas?: string;
}

/**
 * Gasto y chats por día y producto. Lo que no se puede asignar a un producto
 * se guarda como "sin asignar", así el total de la tienda no se pierde.
 */
export async function traerPauta(tienda: Tienda, desde: string, hasta: string, productos: Producto[], conexion?: ConexionMeta): Promise<ResultadoPauta> {
  const o = origen(conexion);
  const token = o.token;
  const cuentas = tienda.cuentasMeta.length ? o.cuentas.filter((c) => tienda.cuentasMeta.includes(c.id)) : [];
  if (!cuentas.length) throw new Error(`Elige las cuentas publicitarias de ${tienda.nombre} en Configuración.`);
  // Si la cuenta paga en otra moneda (p. ej. COP para una tienda en GTQ) se pasa a la moneda de la tienda
  const avisos = new Set<string>();
  const tasasHoy = await tasasDelDia();
  const conversiones = new Map<string, number>();
  const porClave = new Map<string, PautaDia>();
  const sinAsignar = new Map<string, number>();
  let gastoTotal = 0;

  for (const cuenta of cuentas) {
    const filas = await todo(
      `/${cuenta.id}/insights`,
      {
        level: "campaign",
        time_increment: "1",
        time_range: JSON.stringify({ since: desde, until: hasta }),
        fields: "campaign_id,campaign_name,spend,actions,account_currency",
        limit: "500",
      },
      token,
    );
    for (const fila of filas) {
      const conv = tasaCuenta(tienda, fila.account_currency, tasasHoy.porUsd);
      if (conv.aviso) avisos.add(conv.aviso);
      if (conv.tasa !== 1) conversiones.set(fila.account_currency, conv.tasa);
      const gasto = Number(fila.spend) / conv.tasa;
      if (!gasto) continue;
      gastoTotal += gasto;
      const producto = productoDeCampana(productos, fila.campaign_id, fila.campaign_name);
      if (!producto) sinAsignar.set(fila.campaign_name, (sinAsignar.get(fila.campaign_name) ?? 0) + gasto);
      const productoId = producto?.id ?? `${tienda.id}-${SIN_ASIGNAR}`;
      const chats = Number(fila.actions?.find((a: any) => a.action_type === ACCION_CHAT)?.value ?? 0);
      const clave = `${fila.date_start}|${productoId}`;
      const previo = porClave.get(clave) ?? { fecha: fila.date_start, tiendaId: tienda.id, productoId, gasto: 0, conversaciones: 0 };
      previo.gasto += gasto;
      previo.conversaciones += chats;
      porClave.set(clave, previo);
    }
  }
  return {
    filas: [...porClave.values()],
    gastoTotal,
    gastoSinAsignar: [...sinAsignar.values()].reduce((a, b) => a + b, 0),
    campanasSinAsignar: [...sinAsignar.entries()].sort((a, b) => b[1] - a[1]).map(([n]) => n),
    avisos: [...avisos],
    conversiones: Object.fromEntries(conversiones),
    fuenteTasas: conversiones.size ? tasasHoy.fuente : undefined,
  };
}
