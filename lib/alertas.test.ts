import { test } from "node:test";
import assert from "node:assert/strict";
import { esNovedad } from "./alertas";
import { agruparEstado } from "./estados";
import type { Pedido } from "./types";

const p = (estado: string, extra: Partial<Pedido> = {}) => ({ estado, grupo: agruparEstado(estado), ...extra }) as Pedido;

test("detecta novedades aunque el estado no diga NOVEDAD", () => {
  for (const e of ["NOVEDAD", "CON NOVEDAD", "DIRECCIÓN ERRADA", "NO RESIDE", "DESTINATARIO AUSENTE", "INTENTO DE ENTREGA", "REPROGRAMADO"])
    assert.ok(esNovedad(p(e)), e);
  assert.ok(esNovedad(p("EN REPARTO", { novedad: "Cliente no contesta" })));
});

test("no marca novedades resueltas ni pedidos terminados", () => {
  for (const e of ["NOVEDAD SOLUCIONADA", "ENTREGADO", "DEVOLUCION", "EN REPARTO", "PARA RETIRO EN AGENCIA SERVIENTREGA"]) assert.ok(!esNovedad(p(e)), e);
  assert.ok(!esNovedad(p("NOVEDAD", { novedadResuelta: true })));
  assert.ok(!esNovedad(p("EN REPARTO", { novedad: "SIN NOVEDAD" })));
});
