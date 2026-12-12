import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluar, coberturaForza, regionDe } from "./validacion";
import type { Pedido } from "./types";

const base = { telefono: "50255551234", pedidos: [] as Pedido[] };

test("cobertura de Forza por municipio y departamento", () => {
  assert.equal(coberturaForza("Cobán", "Alta Verapaz").cubre, true);
  assert.equal(coberturaForza("coban", "alta verapaz").cubre, true);
  assert.equal(coberturaForza("Cobán", "Zacapa").otroDepartamento, "Alta Verapaz");
  assert.equal(coberturaForza("Santa María Chiquimula", "Totonicapán").otroDepartamento, undefined);
  assert.equal(coberturaForza("Guatemala zona 10", "Guatemala").cubre, true);
  assert.equal(regionDe("Sacatepéquez"), "alta");
  assert.equal(regionDe("Petén"), "media");
});

test("dirección completa de ciudad: verde", () => {
  const e = evaluar({ ...base, direccion: "15 Avenida 4-22, Zona 14, Edificio Las Pilas apto 302", ciudad: "Chimaltenango", departamento: "Chimaltenango", transportadora: "FORZA" });
  assert.equal(e.semaforo, "verde", JSON.stringify(e.revisiones));
});

test("dirección sin zona ni referencia en región alta: rojo y dice qué falta", () => {
  const e = evaluar({ ...base, direccion: "Calle principal casa 5", ciudad: "Chimaltenango", departamento: "Chimaltenango" });
  assert.equal(e.semaforo, "rojo");
  assert.ok(e.faltan.includes("Zona"));
});

test("otra transportadora o huella mala: rojo", () => {
  assert.equal(evaluar({ ...base, direccion: "15 Avenida 4-22, Zona 14, frente al parque", ciudad: "Chimaltenango", departamento: "Chimaltenango", transportadora: "GINTRACOM" }).semaforo, "rojo");
  const devueltos = [1, 2].map((i) => ({ id: `x${i}`, telefono: "55551234", grupo: "devolucion" }) as Pedido);
  assert.equal(evaluar({ ...base, pedidos: devueltos, direccion: "15 Avenida 4-22, Zona 14, frente al parque", ciudad: "Chimaltenango", departamento: "Chimaltenango" }).huella.nivel, "mala");
});
