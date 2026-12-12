import type { Tienda } from "./types";

// Unidades de cada moneda por 1 dólar (aproximado, solo para convertir la pauta
// cuando la tienda no tiene su tasa configurada). COP se puede ajustar con COP_PER_USD.
export const POR_USD: Record<string, number> = {
  USD: 1,
  COP: Number(process.env.COP_PER_USD ?? 3900),
  GTQ: 7.7,
  MXN: 18,
  PEN: 3.75,
  CLP: 950,
  ARS: 1000,
  PYG: 7400,
  CRC: 510,
  EUR: 0.92,
};

export interface Conversion {
  tasa: number; // unidades de la moneda de la cuenta por 1 de la tienda
  origen: "igual" | "configurada" | "estimada";
  aviso?: string;
}

/**
 * Cuántas unidades de la moneda de la cuenta publicitaria equivalen a 1 de la
 * moneda de la tienda. Ej.: cuenta en COP y tienda en GTQ → ~506 COP por Q1.
 */
export function tasaCuenta(tienda: Pick<Tienda, "moneda" | "tasaPauta">, monedaCuenta: string): Conversion {
  if (!monedaCuenta || monedaCuenta === tienda.moneda) return { tasa: 1, origen: "igual" };
  const a = POR_USD[monedaCuenta];
  const b = POR_USD[tienda.moneda];
  const estimada = a && b ? a / b : null;
  const conf = tienda.tasaPauta;
  if (conf && conf > 0) {
    // Una tasa 3 veces lejos de la real es un error (p. ej. 3900, que es COP por dólar, en una tienda en quetzales)
    if (estimada && (conf / estimada > 3 || estimada / conf > 3))
      return {
        tasa: estimada,
        origen: "estimada",
        aviso: `La tasa configurada (${conf} ${monedaCuenta} por 1 ${tienda.moneda}) no cuadra; se usó ≈ ${redondo(estimada)}. Corrígela en Tiendas y conexiones.`,
      };
    return { tasa: conf, origen: "configurada" };
  }
  if (estimada) return { tasa: estimada, origen: "estimada" };
  return { tasa: 1, origen: "estimada", aviso: `No sé convertir ${monedaCuenta} a ${tienda.moneda}: pon la tasa en Tiendas y conexiones.` };
}

export const redondo = (n: number) => (n >= 100 ? Math.round(n) : Math.round(n * 100) / 100);
