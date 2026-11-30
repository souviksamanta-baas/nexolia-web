"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { adminApi, ApiError } from "@/lib/api";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

const VERTICALS = [
  { slug: "kiosco", label: "Kiosco" },
  { slug: "dietetica", label: "Dietética" },
  { slug: "servicios_profesionales", label: "Servicios profesionales" },
  { slug: "gastronomia", label: "Gastronomía" },
  { slug: "alojamiento", label: "Alojamiento" },
] as const;

export function CreateOrganizationForm() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [slugs, setSlugs] = useState<string[]>(["kiosco"]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggle = (slug: string) => {
    setSlugs((current) =>
      current.includes(slug) ? current.filter((item) => item !== slug) : [...current, slug],
    );
  };

  const onSubmit = async () => {
    setBusy(true);
    setError(null);
    try {
      const supabase = getSupabaseBrowserClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const token = session?.access_token;
      if (!token) {
        throw new Error("Sesión expirada. Volvé a iniciar sesión.");
      }
      if (!name.trim() || !ownerEmail.trim()) {
        throw new Error("Nombre y email del dueño son obligatorios.");
      }
      if (slugs.length === 0) {
        throw new Error("Elegí al menos un vertical.");
      }
      await adminApi.createOrganization(token, {
        name: name.trim(),
        ownerEmail: ownerEmail.trim(),
        verticalSlugs: slugs,
      });
      setName("");
      setOwnerEmail("");
      setSlugs(["kiosco"]);
      setOpen(false);
      router.refresh();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : "No se pudo crear la organización.",
      );
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <button className="btn btn-primary btn-sm" type="button" onClick={() => setOpen(true)}>
        Nueva organización
      </button>
    );
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void onSubmit();
      }}
      style={{ display: "grid", gap: "0.6rem", marginTop: "0.75rem" }}
    >
      <label>
        Nombre
        <input value={name} onChange={(event) => setName(event.target.value)} required />
      </label>
      <label>
        Email del dueño
        <input
          type="email"
          value={ownerEmail}
          onChange={(event) => setOwnerEmail(event.target.value)}
          required
        />
      </label>
      <fieldset style={{ border: 0, margin: 0, padding: 0 }}>
        <legend>Verticales</legend>
        {VERTICALS.map((vertical) => (
          <label key={vertical.slug} style={{ display: "block" }}>
            <input
              type="checkbox"
              checked={slugs.includes(vertical.slug)}
              onChange={() => toggle(vertical.slug)}
            />{" "}
            {vertical.label}
          </label>
        ))}
      </fieldset>
      {error ? (
        <p className="login-error" style={{ margin: 0, fontSize: "0.8rem" }}>
          {error}
        </p>
      ) : null}
      <div style={{ display: "flex", gap: "0.4rem" }}>
        <button className="btn btn-primary btn-sm" type="submit" disabled={busy}>
          {busy ? "Creando…" : "Crear"}
        </button>
        <button className="btn btn-sm" type="button" onClick={() => setOpen(false)} disabled={busy}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
