import { test } from "node:test";
import assert from "node:assert/strict";
import { novedades, queFunciona } from "./novedades";
import { hoySeEntrega } from "./entregas";
import { puntajeRiesgo, estaBloqueado } from "./riesgo";
import { agruparEstado } from "./estados";
import type { Gestion, Pedido } from "./types";

const ped = (id: string, estado: string, extra: Partial<Pedido> = {}) =>
  ({ id, estado, grupo: agruparEstado(estado), total: 100, cliente: "Ana Pérez", telefono: "50212345678", productoNombre: "Crema", transportadora: "FORZA", ciudad: "Mixco", creadoEn: "2026-12-01T10:00:00", ...extra }) as Pedido;

test("plazo de la novedad: por vencer y vencido", () => {
  const ahora = Date.parse("2026-12-10T12:00:00Z");
  const g = (detectada: string): Gestion => ({ estado: "nuevo", actualizado: detectada, novedad: { detectada, estado: "en_gestion" } });
  // Hora local GT = UTC-6; detectada hace 40 h y hace 50 h
  const filas = novedades(
    [ped("a", "NOVEDAD"), ped("b", "NOVEDAD")],
    { a: g("2026-12-08T14:00:00"), b: g("2026-12-08T04:00:00") },
    "GT", ahora, 48,
  );
  const a = filas.find((f) => f.pedido.id === "a")!;
  const b = filas.find((f) => f.pedido.id === "b")!;
  assert.equal(a.horasRestantes, 8);
  assert.ok(a.porVencer && !a.plazoVencido);
  assert.ok(b.plazoVencido && !b.porVencer);
});

test("hoy se entrega: reparto y oficina, sin novedades ni terminados", () => {
  const filas = hoySeEntrega([
    ped("1", "EN REPARTO"),
    ped("2", "EN OFICINA"),
    ped("3", "EN REPARTO", { novedad: "Cliente ausente" }),
    ped("4", "ENTREGADO"),
    ped("5", "EN TRANSITO"),
  ], {
    "1": { estado: "en_contacto", actualizado: "", historial: [{ fecha: "2026-12-12T15:00:00Z", tipo: "whatsapp", texto: "Aviso de entrega (sale hoy con el mensajero)" }] },
  }, "2026-12-12");
  assert.deepEqual(filas.map((f) => [f.pedido.id, f.tipo, f.avisado]), [["2", "oficina", false], ["1", "reparto", true]]);
});

test("qué funciona: tasa de recuperación por solución", () => {
  const ficha = (solucion: "reprogramar" | "descuento") => ({ estado: "en_contacto" as const, actualizado: "", novedad: { detectada: "2026-12-01T10:00:00", estado: "solucionada" as const, solucion } });
  const filas = novedades(
    [ped("x", "ENTREGADO"), ped("y", "DEVOLUCION"), ped("z", "ENTREGADO")],
    { x: ficha("reprogramar"), y: ficha("reprogramar"), z: ficha("descuento") },
    "GT",
  );
  const q = queFunciona(filas);
  assert.equal(q.terminadas, 3);
  const rep = q.solucion.find((s) => s.clave === "reprogramar")!;
  assert.equal(rep.tasa, 50);
  assert.equal(q.solucion.find((s) => s.clave === "descuento")!.tasa, 100);
  assert.equal(q.general.plataRecuperada, 200);
});

test("riesgo: bloqueado es alto y huella Dropi suma", () => {
  const evaluacion = { semaforo: "verde", region: "alta", faltan: [], revisiones: [], cobertura: { cubre: true, otroDepartamento: false }, huella: { pedidos: 2, entregados: 2, devueltos: 0 } } as never;
  const base = { evaluacion, ciudad: "Mixco", zonas: new Map(), total: 100, ticketPromedio: 100, transportadora: "FORZA" };
  assert.equal(puntajeRiesgo(base).nivel, "bajo");
  const b = estaBloqueado("+502 1234-5678", [{ telefono: "12345678", motivo: "rechazó 2 veces", fecha: "" }]);
  assert.ok(b);
  assert.equal(puntajeRiesgo({ ...base, bloqueado: b }).nivel, "alto");
  const conHuella = puntajeRiesgo({ ...base, huellaDropi: { fecha: "", encontrada: true, entrega: 25, devolucion: 75 } });
  assert.equal(conHuella.puntaje, 38);
  assert.equal(conHuella.nivel, "medio");
});

test("campañas amarradas a mano: no se adivinan por nombre", async () => {
  const { productoDeCampana } = await import("./meta");
  const belani = { id: "b", tiendaId: "t", nombre: "BELANI", palabrasMeta: ["BELANI"] };
  const otro = { id: "o", tiendaId: "t", nombre: "OTRO", palabrasMeta: ["OTRO"], campanasMeta: ["123"], campanasManual: true };
  assert.equal(productoDeCampana([belani, otro], "999", "Belani - CBO")?.id, "b");
  assert.equal(productoDeCampana([belani, otro], "123", "Belani - CBO")?.id, "o");
  // Belani elegida a mano sin campañas: ya no se le asigna por nombre
  assert.equal(productoDeCampana([{ ...belani, campanasMeta: [], campanasManual: true }, otro], "999", "Belani - CBO"), undefined);
});

test("historial de la guía desde Dropi, ordenado y con foto", async () => {
  const { movimientosGuia } = await import("./dropi");
  const m = movimientosGuia({
    servientrega_movements: [
      { id: 2, nom_mov: "INCIDENCIA VALIDADA", created_at: "2026-12-11T11:39:46", image_evidence: "https://courier-api.forzadelivery.io/Courier/GetImgDelivery?id=abc" },
      { id: 1, nom_mov: "EN REPARTO", created_at: "2026-12-11T08:42:16", image_evidence: null },
    ],
  })!;
  assert.deepEqual(m.map((x) => x.texto), ["EN REPARTO", "INCIDENCIA VALIDADA"]);
  assert.equal(m[1].foto?.startsWith("https://courier-api.forzadelivery.io"), true);
  assert.equal(m[0].foto, undefined);
  assert.equal(movimientosGuia({ servientrega_movements: [] }), undefined);
});

test("Shopify: con 401 pide un token nuevo con client id + secret y reintenta", async () => {
  const { traerPedidosShopify } = await import("./shopify");
  const original = globalThis.fetch;
  const llamadas: string[] = [];
  globalThis.fetch = (async (url: string, init: any) => {
    if (url.includes("/oauth/access_token")) { llamadas.push("oauth"); return new Response(JSON.stringify({ access_token: "nuevo", expires_in: 86399 })); }
    const tok = init.headers["X-Shopify-Access-Token"];
    llamadas.push(`graphql:${tok}`);
    if (tok !== "nuevo") return new Response(JSON.stringify({ errors: "[API] Invalid API key or access token" }), { status: 401 });
    return new Response(JSON.stringify({ data: { orders: { pageInfo: { hasNextPage: false }, nodes: [{ legacyResourceId: "1", name: "#1001", createdAt: "2026-12-10T10:00:00Z", totalPriceSet: { shopMoney: { amount: "160" } }, lineItems: { nodes: [] } }] } } }));
  }) as typeof fetch;
  try {
    const t = { id: "gt", shopify: { dominio: "x.myshopify.com", token: "viejo", clientId: "id", clientSecret: "secreto" } } as never;
    const r = await traerPedidosShopify(t, "2026-12-01", "2026-12-12");
    assert.equal(r.pedidos.length, 1);
    assert.deepEqual(llamadas, ["graphql:viejo", "oauth", "graphql:nuevo"]);
  } finally {
    globalThis.fetch = original;
  }
});

test("Shopify: el 400 application_cannot_be_found se explica sin el HTML", async () => {
  const { traerPedidosShopify } = await import("./shopify");
  const original = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response("<html><head><title>400 - Oauth error application_cannot_be_found</title><style>* { border:0; margin:0; }</style></head><body><h1>Oauth error application_cannot_be_found</h1></body></html>", { status: 400 })) as unknown as typeof fetch;
  try {
    const t = { id: "gt2", shopify: { dominio: "x.myshopify.com", clientId: "malo", clientSecret: "s" } } as never;
    await assert.rejects(traerPedidosShopify(t, "2026-12-01", "2026-12-12"), (e: Error) => {
      assert.match(e.message, /no existe ninguna app con ese client ID/);
      assert.doesNotMatch(e.message, /border:0/);
      return true;
    });
  } finally {
    globalThis.fetch = original;
  }
});

test("Shopify: sin read_customers usa la dirección de envío y no avisa error", async () => {
  const { traerPedidosShopify } = await import("./shopify");
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: string, init: any) => {
    if (url.includes("/oauth/access_token")) return new Response(JSON.stringify({ access_token: "tok", expires_in: 86399 }));
    const q = JSON.parse(init.body).query as string;
    if (q.includes("customer {")) return new Response(JSON.stringify({ errors: [{ message: "Access denied for customer field. Required access: `read_customers` access scope." }] }));
    return new Response(JSON.stringify({ data: { orders: { pageInfo: { hasNextPage: false }, nodes: [{ legacyResourceId: "1", name: "#1001", createdAt: "2026-12-10T10:00:00Z", totalPriceSet: { shopMoney: { amount: "160" } }, lineItems: { nodes: [] }, shippingAddress: { name: "Ana", phone: "41594898", city: "Mixco", address1: "Zona 1" } }] } } }));
  }) as typeof fetch;
  try {
    const t = { id: "gt3", shopify: { dominio: "x.myshopify.com", clientId: "id", clientSecret: "s" } } as never;
    const r = await traerPedidosShopify(t, "2026-12-01", "2026-12-12");
    assert.equal(r.sinDatosCliente, undefined);
    assert.equal(r.pedidos[0].telefono, "41594898");
    assert.equal(r.pedidos[0].direccion1, "Zona 1");
  } finally {
    globalThis.fetch = original;
  }
});

test("novedad que se entregó después: la ficha se cierra sola aunque quedara esperando", () => {
  const g: Gestion = { estado: "en_contacto", actualizado: "", historial: [{ fecha: "2026-12-09T18:00:00Z", tipo: "llamada_no_contesto" }], novedad: { detectada: "2026-12-09T10:00:00", estado: "esperando_cliente" } };
  const [f] = novedades([ped("e", "ENTREGADO", { estadoDesde: "2026-12-10T16:00:00" })], { e: g }, "GT");
  assert.equal(f.abierta, false);
  assert.equal(f.resultado, "entregado");
  assert.equal(f.ficha.estado, "solucionada");
  assert.equal(f.horasHastaCierre, 30);
  const [d] = novedades([ped("d", "DEVOLUCION")], { d: { ...g } }, "GT");
  assert.equal(d.resultado, "devuelto");
  assert.equal(d.ficha.estado, "devolucion");
});

test("pauta: cuenta en COP y tienda en GTQ se convierte a quetzales", async () => {
  const { tasaCuenta } = await import("./monedas");
  const gt = tasaCuenta({ moneda: "GTQ" }, "COP");
  assert.ok(gt.tasa > 400 && gt.tasa < 600);
  // 1.553.462 COP ≈ Q3.000, no 398
  assert.ok(1553462 / gt.tasa > 2500);
  // Tasa mal puesta (COP por dólar en una tienda en quetzales): se ignora y avisa
  const mal = tasaCuenta({ moneda: "GTQ", tasaPauta: 3900 }, "COP");
  assert.equal(mal.origen, "estimada");
  assert.ok(mal.aviso);
  // Tienda en USD con 3900: es correcta
  assert.equal(tasaCuenta({ moneda: "USD", tasaPauta: 3900 }, "COP").tasa, 3900);
  assert.equal(tasaCuenta({ moneda: "COP" }, "COP").tasa, 1);
});

test("tasas del día: usa la TRM oficial y la tasa del quetzal; si fallan, el respaldo", async () => {
  const { tasasDelDia, tasaCuenta } = await import("./monedas");
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: string) =>
    url.includes("datos.gov.co")
      ? new Response(JSON.stringify([{ valor: "4100.50", unidad: "COP", vigenciadesde: "2026-12-12T00:00:00.000" }]))
      : new Response(JSON.stringify({ result: "success", rates: { USD: 1, COP: 4050, GTQ: 7.8 } }))) as unknown as typeof fetch;
  try {
    const t = await tasasDelDia(1e15);
    assert.equal(t.porUsd.COP, 4100.5); // la TRM oficial manda sobre la otra fuente
    assert.equal(t.porUsd.GTQ, 7.8);
    assert.match(t.fuente, /TRM 2026-12-12/);
    assert.equal(Math.round(tasaCuenta({ moneda: "GTQ" }, "COP", t.porUsd).tasa), 526);
    globalThis.fetch = (async () => { throw new Error("sin red"); }) as unknown as typeof fetch;
    const r = await tasasDelDia(2e15);
    assert.match(r.fuente, /aproximada/);
    assert.ok(r.porUsd.COP > 1000 && r.porUsd.GTQ > 5);
  } finally {
    globalThis.fetch = original;
  }
});
