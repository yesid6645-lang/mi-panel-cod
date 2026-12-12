/** SUPABASE_URL sin espacios, sin "/rest/v1" ni barra final (Supabase la muestra así en Data API). */
export const supabaseUrl = () =>
  (process.env.SUPABASE_URL ?? "").trim().replace(/\/rest\/v1\/?$/, "").replace(/\/+$/, "");
