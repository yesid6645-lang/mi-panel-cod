import type { Pedido, PedidoShopify, Tienda } from "./types";

// Shopify Admin API (GraphQL). Dos formas de conectar cada tienda:
// - token de una app creada en el admin de Shopify (shpat_…)
// - app del Dev Dashboard instalada en tu tienda: client id + secret, y el
//   panel pide un token temporal (24 h) con "client credentials".

const VERSION = process.env.SHOPIFY_API_VERSION ?? "2026-10";
const tokens = new Map<string, { token: string; vence: number }>();

const dominio = (d: string) => d.trim().replace(/^https?:\/\//, "").replace(/\/.*$/, "");

/** Token para la API. `credenciales` obliga a usar client id + secret (ignora el token guardado y el de memoria). */
async function token(t: Tienda, credenciales = false): Promise<string> {
  const c = t.shopify!;
  if (c.token && !credenciales) return c.token;
  if (!c.clientId || !c.clientSecret) throw new Error("Falta el token de Shopify (o el client id y secret) en Tiendas y conexiones.");
  const guardado = tokens.get(t.id);
  if (!credenciales && guardado && guardado.vence > Date.now() + 60_000) return guardado.token;
  const res = await fetch(`https://${dominio(c.dominio)}/admin/oauth/access_token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: c.clientId, client_secret: c.clientSecret }),
  });
  const texto = await res.text();
  let json: any = {};
  try {
    json = JSON.parse(texto);
  } catch {
    // Respuesta que no es JSON (página de error): se muestra tal cual
  }
  if (!res.ok || !json.access_token) {
    const detalle = json.error_description ?? json.error ?? json.errors ?? texto.replace(/<(style|script)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);
    const pista = /application_cannot_be_found/i.test(JSON.stringify(detalle))
      ? "no existe ninguna app con ese client ID: copia el ID de cliente de nuevo desde el Dev Dashboard (Configuración → Credenciales) con el botón de copiar"
      : /app_not_installed|not installed/i.test(JSON.stringify(detalle))
      ? "la app no está instalada en esta tienda: instálala desde el Dev Dashboard (Distribución → Instalar)"
      : /invalid_client|client/i.test(JSON.stringify(detalle))
        ? "el client ID o el secret no coinciden: cópialos de nuevo con el botón de copiar en el Dev Dashboard (Configuración de la app → Credenciales)"
        : `revisa que el dominio sea el .myshopify.com (${dominio(c.dominio)}), y el client ID y secret`;
    throw new Error(`Shopify no entregó el token (${res.status}): ${pista}. Shopify dice: ${typeof detalle === "string" ? detalle : JSON.stringify(detalle)}`);
  }
  tokens.set(t.id, { token: json.access_token, vence: Date.now() + Number(json.expires_in ?? 3600) * 1000 });
  return json.access_token;
}

// Niveles de datos: "completo" pide la ficha del cliente (necesita read_customers);
// "envio" solo la dirección de envío del pedido (basta read_orders + datos protegidos)
type Nivel = "completo" | "envio" | "basico";
const CAMPOS: Record<Nivel, string> = {
  completo: "phone note customer { firstName lastName phone } shippingAddress { name phone city province address1 address2 }",
  envio: "phone note shippingAddress { name phone city province address1 address2 }",
  basico: "",
};

const consulta = (nivel: Nivel) => `query($q: String!, $after: String) {
  orders(first: 100, after: $after, query: $q, sortKey: CREATED_AT) {
    pageInfo { hasNextPage endCursor }
    nodes {
      legacyResourceId name createdAt cancelledAt
      totalPriceSet { shopMoney { amount } }
      lineItems(first: 10) { nodes { title quantity } }
      ${CAMPOS[nivel]}
    }
  }
}`;

/**
 * Pedidos del rango. Si Shopify no deja leer los datos del cliente (falta
 * aprobar "datos protegidos de clientes"), trae los pedidos sin ellos y lo avisa.
 */
export async function traerPedidosShopify(t: Tienda, desde: string, hasta: string): Promise<{ pedidos: PedidoShopify[]; sinDatosCliente?: string }> {
  try {
    return { pedidos: await traerPagina(t, desde, hasta, "completo") };
  } catch (e) {
    const msg = (e as Error).message;
    // Sin read_customers: la dirección de envío trae igual nombre, teléfono y dirección
    const conEnvio = await traerPagina(t, desde, hasta, "envio").catch(() => null);
    if (conEnvio) return { pedidos: conEnvio };
    // ¿Sin datos del cliente sí funciona? Entonces el bloqueo es de datos protegidos, no del permiso de pedidos
    const pedidos = await traerPagina(t, desde, hasta, "basico").catch(() => null);
    if (!pedidos) throw e;
    return { pedidos, sinDatosCliente: msg };
  }
}

async function traerPagina(t: Tienda, desde: string, hasta: string, nivel: Nivel): Promise<PedidoShopify[]> {
  if (!t.shopify?.dominio) throw new Error("Esta tienda no tiene Shopify conectado.");
  const url = `https://${dominio(t.shopify.dominio)}/admin/api/${VERSION}/graphql.json`;
  const headers = { "Content-Type": "application/json", "X-Shopify-Access-Token": await token(t) };
  // Si Shopify rechaza el token (guardado viejo o temporal revocado), se pide uno nuevo con client id + secret una vez
  let reintentado = !(t.shopify.clientId && t.shopify.clientSecret);
  const q = `created_at:>=${desde} created_at:<=${hasta}T23:59:59`;
  const out: PedidoShopify[] = [];
  let after: string | null = null;
  for (;;) {
    const res = await fetch(url, { method: "POST", headers, body: JSON.stringify({ query: consulta(nivel), variables: { q, after } }) });
    const json: any = await res.json().catch(() => ({}));
    if (res.status === 401 && !reintentado) {
      reintentado = true;
      tokens.delete(t.id);
      headers["X-Shopify-Access-Token"] = await token(t, true);
      continue;
    }
    if (res.status === 401 || res.status === 403) {
      // Mostrar lo que dice Shopify: distingue app sin instalar, permiso faltante o token inválido
      const detalle = JSON.stringify(json.errors ?? json).slice(0, 220);
      throw new Error(
        res.status === 401
          ? `Shopify no reconoce el acceso (401): revisa el client ID y secret, y que la app esté instalada en la tienda. Detalle: ${detalle}`
          : `Shopify negó el permiso (403): la app no está instalada en esta tienda o la tienda no ha aprobado read_orders. Detalle: ${detalle}`,
      );
    }
    if (!res.ok || json.errors) throw new Error(`Shopify respondió ${res.status}: ${JSON.stringify(json.errors ?? "").slice(0, 200)}`);
    const pagina = json.data.orders;
    for (const o of pagina.nodes) {
      const dir = o.shippingAddress ?? {};
      out.push({
        id: `${t.id}-${o.legacyResourceId}`,
        tiendaId: t.id,
        numero: o.name,
        creadoEn: o.createdAt,
        total: Number(o.totalPriceSet?.shopMoney?.amount ?? 0),
        cancelado: !!o.cancelledAt,
        cliente: dir.name ?? [o.customer?.firstName, o.customer?.lastName].filter(Boolean).join(" "),
        telefono: String(dir.phone ?? o.phone ?? o.customer?.phone ?? ""),
        ciudad: String(dir.city ?? ""),
        productos: o.lineItems.nodes.map((l: any) => (l.quantity > 1 ? `${l.title} x${l.quantity}` : l.title)).join(", "),
        direccion1: dir.address1 ?? undefined,
        direccion2: dir.address2 ?? undefined,
        provincia: dir.province ?? undefined,
        nota: o.note ?? undefined,
      });
    }
    if (!pagina.pageInfo.hasNextPage) return out;
    after = pagina.pageInfo.endCursor;
  }
}

// ---- Cruce Shopify ↔ Dropi ------------------------------------------------

// Últimos 8 dígitos: sirve igual para Guatemala (8), Ecuador (9) y Colombia (10), con o sin código de país
export const ultimos8 = (tel: string) => tel.replace(/\D/g, "").slice(-8);
export const dias = (a: string, b: string) => Math.abs(new Date(a.slice(0, 10)).getTime() - new Date(b.slice(0, 10)).getTime()) / 864e5;

export interface Cruce {
  shopify: PedidoShopify;
  dropi: Pedido | null;
}

/**
 * Empareja cada pedido de Shopify con su pedido en Dropi: primero por el id que
 * Dropi guarda de la tienda de origen y, si no, por teléfono (±3 días).
 */
export function cruzar(shopify: PedidoShopify[], pedidos: Pedido[]): Cruce[] {
  const usados = new Set<string>();
  const porOrigen = new Map(pedidos.filter((p) => p.origenId).map((p) => [p.origenId!, p]));
  return shopify.map((s) => {
    const idShopify = s.id.split("-").pop()!;
    let d = porOrigen.get(idShopify) ?? porOrigen.get(s.numero.replace("#", "")) ?? null;
    if (!d && ultimos8(s.telefono).length === 8)
      d = pedidos.find((p) => !usados.has(p.id) && ultimos8(p.telefono) === ultimos8(s.telefono) && dias(p.creadoEn, s.creadoEn) <= 3) ?? null;
    if (d) usados.add(d.id);
    return { shopify: s, dropi: d };
  });
}

export function resumenShopify(cruces: Cruce[]) {
  const activos = cruces.filter((c) => !c.shopify.cancelado);
  const conDropi = activos.filter((c) => c.dropi);
  return {
    pedidos: cruces.length,
    cancelados: cruces.length - activos.length,
    conDropi: conDropi.length,
    sinDropi: activos.filter((c) => !c.dropi),
    tasaPaso: activos.length ? conDropi.length / activos.length : null,
    facturacion: activos.reduce((a, c) => a + c.shopify.total, 0),
  };
}
