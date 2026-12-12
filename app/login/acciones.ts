"use server";

import { redirect } from "next/navigation";
import { clienteAuth, correoPermitido } from "@/lib/auth";

export async function entrar(form: FormData) {
  const correo = String(form.get("correo") ?? "").trim();
  const clave = String(form.get("clave") ?? "");
  const siguiente = String(form.get("siguiente") || "/");
  if (!correoPermitido(correo)) redirect(`/login?error=${encodeURIComponent("Ese correo no tiene acceso.")}`);
  const { error } = await (await clienteAuth()).auth.signInWithPassword({ email: correo, password: clave });
  if (error) {
    // Distinguir clave equivocada de un problema de configuración (URL o llave de Supabase mal puestas)
    const msg = /invalid login credentials/i.test(error.message)
      ? "Correo o contraseña incorrectos."
      : /email not confirmed/i.test(error.message)
        ? "Ese correo no está confirmado en Supabase (Authentication → Users)."
        : `No se pudo iniciar sesión: ${error.message}. Revisa /diagnostico.`;
    redirect(`/login?error=${encodeURIComponent(msg)}`);
  }
  redirect(siguiente.startsWith("/") ? siguiente : "/");
}

export async function salir() {
  await (await clienteAuth()).auth.signOut();
  redirect("/login");
}
