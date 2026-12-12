import { test } from "node:test";
import assert from "node:assert/strict";
import { huellaDropi, leerHuella } from "./dropiMcp";
import type { Tienda } from "./types";

test("lee la respuesta de huella del conector", () => {
  assert.deepEqual(leerHuella("buyer_type: Ocasional\nrisk_label: Riesgosa\ndelivery_probability: 0\nreturn_probability: 100"), {
    encontrada: true, tipo: "Ocasional", riesgo: "Riesgosa", entrega: 0, devolucion: 100,
  });
  assert.equal(leerHuella("No se encontró huella digital para ese teléfono").encontrada, false);
});

test("habla MCP con el conector (sesión, eventos y número nacional)", async () => {
  const llamadas: { metodo?: string; sesion?: string | null; args?: any }[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (_url: string, init: RequestInit) => {
    const cuerpo = JSON.parse(String(init.body));
    const h = new Headers(init.headers);
    llamadas.push({ metodo: cuerpo.method, sesion: h.get("mcp-session-id"), args: cuerpo.params?.arguments });
    const sse = (obj: unknown) => new Response(`event: message\ndata: ${JSON.stringify(obj)}\n\n`, { headers: { "content-type": "text/event-stream", "mcp-session-id": "s1" } });
    if (cuerpo.method === "initialize") return sse({ jsonrpc: "2.0", id: 1, result: { protocolVersion: "2025-06-18" } });
    if (cuerpo.method === "notifications/initialized") return new Response(null, { status: 202 });
    return sse({ jsonrpc: "2.0", id: 2, result: { content: [{ type: "text", text: "buyer_type: Ocasional\nrisk_label: Probable\ndelivery_probability: 60\nreturn_probability: 40" }] } });
  }) as typeof fetch;
  try {
    const t = { id: "gt", pais: "GT", dropiMcp: { clientId: "c", accessToken: "tok", vence: new Date(Date.now() + 3600e3).toISOString() } } as Tienda;
    const { huella } = await huellaDropi(t, "+502 3376-3985");
    assert.equal(huella.riesgo, "Probable");
    assert.equal(huella.devolucion, 40);
    assert.deepEqual(llamadas.map((l) => l.metodo), ["initialize", "notifications/initialized", "tools/call"]);
    assert.equal(llamadas[2].sesion, "s1");
    assert.equal(llamadas[2].args.phone, "33763985");
  } finally {
    globalThis.fetch = original;
  }
});
