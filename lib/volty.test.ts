import { test } from "node:test";
import assert from "node:assert/strict";
import { cruzarVolty, confirmacion } from "./volty";
import type { Pedido, PedidoVolty } from "./types";

const v = (numero: number, telefono: string, creadoEn: string) => ({ id: `t-v${numero}`, numero, telefono, creadoEn, estado: "novedad" }) as PedidoVolty;
const d = (id: string, telefono: string, creadoEn: string) => ({ id, telefono, creadoEn }) as Pedido;

test("cruza por teléfono (con o sin código de país) y fecha cercana", () => {
  const m = cruzarVolty(
    [v(1, "50255551234", "2026-12-10T10:00"), v(2, "50299990000", "2026-12-01T10:00")],
    [d("a", "55551234", "2026-12-11T08:00:00"), d("b", "99990000", "2026-12-09T08:00:00")],
  );
  assert.equal(m.get("a")?.numero, 1);
  assert.equal(m.has("b"), false); // 8 días de diferencia: no es el mismo pedido
});

test("tasa de confirmación sobre los pedidos ya decididos", () => {
  const c = confirmacion({ desde: "", hasta: "", porEstado: { pendiente_confirmacion: 15, cancelado: 10, entregado: 70, novedad: 20 }, conversacionesNuevas: 0, sinLeer: 0 });
  assert.equal(c.confirmados, 90);
  assert.ok(Math.abs((c.tasa ?? 0) - 0.9) < 1e-9);
});
