import type { Tienda } from "./types";

// Unidades de cada moneda por 1 dólar. Respaldo aproximado: lo normal es usar
// las tasas del día (tasasDelDia), y estas solo si las fuentes no responden.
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

export interface Tasas {
  porUsd: Record<string, number>;
  fuente: string; // de dónde salieron (para mostrarlo)
  fecha: string; // YYYY-MM-DD
}

let enMemoria: { tasas: Tasas; hasta: number } | null = null;

/**
 * Tasas del día: TRM oficial de Colombia (datos.gov.co, Superfinanciera) para COP
 * y open.er-api.com para las demás. Se guardan 6 horas. Si una fuente falla se usa
 * la otra o el respaldo aproximado, nunca rompe la actualización.
 */
export async function tasasDelDia(ahora = Date.now()): Promise<Tasas> {
  if (enMemoria && enMemoria.hasta > ahora) return enMemoria.tasas;
  const porUsd = { ...POR_USD };
  const fuentes: string[] = [];
  const conTiempo = (url: string) => fetch(url, { signal: AbortSignal.timeout(4000), headers: { Accept: "application/json" } });
  try {
    const r = await conTiempo("https://open.er-api.com/v6/latest/USD");
    const j: any = await r.json();
    if (j?.result === "success" && j.rates) {
      for (const [m, v] of Object.entries(j.rates)) if (typeof v === "number" && v > 0) porUsd[m] = v;
      fuentes.push("open.er-api.com");
    }
  } catch {
    // sin conexión a esta fuente: se usan las otras
  }
  try {
    const r = await conTiempo("https://www.datos.gov.co/resource/32sa-8pi3.json?$order=vigenciadesde%20DESC&$limit=1");
    const j: any = await r.json();
    const trm = Number(j?.[0]?.valor);
    if (trm > 1000) {
      porUsd.COP = trm;
      fuentes.push(`TRM ${String(j[0].vigenciadesde ?? "").slice(0, 10)}`);
    }
  } catch {
    // idem
  }
  const tasas: Tasas = { porUsd, fuente: fuentes.length ? fuentes.join(" + ") : "aproximada (sin conexión a las fuentes)", fecha: new Date(ahora).toISOString().slice(0, 10) };
  // Si no respondió ninguna, reintentar pronto
  enMemoria = { tasas, hasta: ahora + (fuentes.length ? 6 * 3600e3 : 5 * 60e3) };
  return tasas;
}

export interface Conversion {
  tasa: number; // unidades de la moneda de la cuenta por 1 de la tienda
  origen: "igual" | "configurada" | "estimada";
  aviso?: string;
}

/**
 * Cuántas unidades de la moneda de la cuenta publicitaria equivalen a 1 de la
 * moneda de la tienda. Ej.: cuenta en COP y tienda en GTQ → ~506 COP por Q1.
 */
export function tasaCuenta(tienda: Pick<Tienda, "moneda" | "tasaPauta">, monedaCuenta: string, porUsd: Record<string, number> = POR_USD): Conversion {
  if (!monedaCuenta || monedaCuenta === tienda.moneda) return { tasa: 1, origen: "igual" };
  const a = porUsd[monedaCuenta];
  const b = porUsd[tienda.moneda];
  const estimada = a && b ? a / b : null;
  const conf = tienda.tasaPauta;
  // Una tasa fija puesta a mano manda, salvo que esté muy lejos de la del día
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
