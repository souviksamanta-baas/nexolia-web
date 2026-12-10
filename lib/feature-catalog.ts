/**
 * Selectable org feature flags for public /comenzar.
 * Keys MUST match `OrganizationFeatureFlags` in baas-mvp mobile
 * (`apps/mobile/src/types/features.ts`) so staff conversion can apply them 1:1.
 *
 * Baseline flags (always on) are merged at submit via `buildLeadFeatureFlags`.
 * Paso 2 shows high-level modules only. Copi is a separate paso.
 */

export type FeatureFlagKey =
  | "commerce_pos"
  | "commerce_inventory"
  | "commerce_lots"
  | "commerce_purchases"
  | "commerce_suppliers"
  | "commerce_nav_shortcut"
  | "billing_invoices"
  | "billing_quotes"
  | "billing_arca"
  | "billing_cash"
  | "appointments"
  | "services"
  | "gastronomy"
  | "hoteleria"
  | "clients"
  | "public_site"
  | "copi_pro_agent"
  | "copi_voice"
  | "copi_vision"
  | "copi_custom_reports"
  | "notifications"
  | "integrations_whatsapp"
  | "integrations_instagram"
  | "integrations_messenger"
  | "integrations_email"
  | "integrations_sms"
  | "multi_sucursales";

export type CopiTierId = "basic" | "pro";

export interface FeatureServiceOption {
  key: FeatureFlagKey;
  title: string;
  description: string;
  /** Pre-checked on the wizard. */
  defaultSelected?: boolean;
  group: string;
  /** Shown but not selectable (e.g. próximamente). */
  disabled?: boolean;
  disabledHint?: string;
}

export type ModuleId =
  | "clientes"
  | "gastronomia"
  | "hoteleria"
  | "servicios_profesionales"
  | "venta_productos";

export interface HighLevelModule {
  id: ModuleId;
  title: string;
  description: string;
  /** Org feature flags turned on together with this module. */
  flags: FeatureFlagKey[];
}

/** Paso 2 — módulos de alto nivel, ordenados A→Z. */
const HIGH_LEVEL_MODULE_LIST: HighLevelModule[] = [
  {
    id: "clientes",
    title: "Clientes",
    description: "CRM con índice, reputación, recordatorios y no-show",
    flags: ["clients"],
  },
  {
    id: "gastronomia",
    title: "Gastronomía",
    description: "Mesas, carta, pedidos y cuentas del salón",
    flags: [
      "gastronomy",
      "clients",
      "commerce_pos",
      "commerce_inventory",
      "commerce_purchases",
      "commerce_suppliers",
    ],
  },
  {
    id: "hoteleria",
    title: "Alojamiento",
    description: "Complejos, habitaciones, estadías, huéspedes y cuenta",
    flags: ["hoteleria", "clients", "commerce_pos", "commerce_inventory"],
  },
  {
    id: "servicios_profesionales",
    title: "Servicios",
    description: "Catálogo, equipo, espacios, reservas y comisiones",
    flags: ["services", "clients", "appointments"],
  },
  {
    id: "venta_productos",
    title: "Venta de productos",
    description: "Mostrador, stock, compras y proveedores",
    flags: [
      "commerce_pos",
      "commerce_inventory",
      "commerce_lots",
      "commerce_purchases",
      "commerce_suppliers",
    ],
  },
];

export const HIGH_LEVEL_MODULES: HighLevelModule[] = [...HIGH_LEVEL_MODULE_LIST].sort(
  (a, b) => a.title.localeCompare(b.title, "es"),
);

const MODULE_CONTROLLED_FLAGS: FeatureFlagKey[] = Array.from(
  new Set(HIGH_LEVEL_MODULES.flatMap((module) => module.flags)),
);

export function moduleTitle(id: string): string {
  return HIGH_LEVEL_MODULES.find((module) => module.id === id)?.title ?? id;
}

/** Paso 2 legacy — servicios finos. El asistente público ya no los muestra. */
export const FEATURE_SERVICE_OPTIONS: FeatureServiceOption[] = [
  {
    key: "commerce_pos",
    title: "Punto de venta",
    description: "Cobros y ventas en mostrador",
    defaultSelected: true,
    group: "Comercio",
  },
  {
    key: "commerce_inventory",
    title: "Inventario",
    description: "Stock de productos y depósitos",
    defaultSelected: true,
    group: "Comercio",
  },
  {
    key: "commerce_lots",
    title: "Lotes y movimientos",
    description: "Trazabilidad de lotes y ajustes",
    defaultSelected: true,
    group: "Comercio",
  },
  {
    key: "commerce_purchases",
    title: "Compras",
    description: "Órdenes de compra a proveedores",
    defaultSelected: true,
    group: "Comercio",
  },
  {
    key: "commerce_suppliers",
    title: "Proveedores",
    description: "Agenda y cuentas de proveedores",
    defaultSelected: true,
    group: "Comercio",
  },
  {
    key: "billing_invoices",
    title: "Facturas",
    description: "Emisión de facturas",
    defaultSelected: true,
    group: "Facturación",
  },
  {
    key: "billing_quotes",
    title: "Presupuestos",
    description: "Cotizaciones y presupuestos",
    defaultSelected: true,
    group: "Facturación",
  },
  {
    key: "billing_arca",
    title: "ARCA (AFIP)",
    description: "Facturación electrónica AFIP",
    defaultSelected: true,
    group: "Facturación",
  },
  {
    key: "billing_cash",
    title: "Caja",
    description: "Gestioná ingresos y gastos",
    group: "Facturación",
  },
  {
    key: "appointments",
    title: "Agenda",
    description: "Agregá y administrá turnos",
    group: "Agenda",
  },
  {
    key: "services",
    title: "Servicios",
    description: "Catálogo, equipo, espacios, reservas y comisiones",
    group: "Hospitalidad",
  },
  {
    key: "hoteleria",
    title: "Alojamiento",
    description: "Complejos, habitaciones, estadías, huéspedes y cuenta",
    group: "Hospitalidad",
  },
  {
    key: "gastronomy",
    title: "Gastronomía",
    description: "Mesas, carta, pedidos y cuentas del salón",
    group: "Hospitalidad",
  },
  {
    key: "clients",
    title: "Clientes",
    description: "CRM con índice, reputación, recordatorios y no-show",
    group: "Hospitalidad",
  },
  {
    key: "multi_sucursales",
    title: "Varias sucursales",
    description: "Más de un centro de negocio (plan Enterprise)",
    group: "Operaciones",
  },
];

/** Flags enabled together when the user picks Copi Pro. */
export const COPI_PRO_FLAG_KEYS: FeatureFlagKey[] = [
  "copi_pro_agent",
  "copi_voice",
  "copi_vision",
  "copi_custom_reports",
];

/** Bullets shared by Copi Pro option and Pro / Enterprise plans. */
export const COPI_PRO_BULLETS = [
  "Crear tareas, turnos y otras acciones automáticamente",
  "Entradas y respuestas por voz",
  "Reportes personalizados",
  "Análisis de imágenes",
] as const;

export const COPI_BASIC_DESCRIPTION =
  "Consultá a Copi con 5 preguntas ya armadas. No podés escribir preguntas libres.";

export const COPI_PRO_DESCRIPTION =
  "Todo lo de Copi básico, y además Copi puede actuar por vos:";

export interface CopiTierOption {
  id: CopiTierId;
  title: string;
  description: string;
  bullets?: readonly string[];
}

export const COPI_TIER_OPTIONS: CopiTierOption[] = [
  {
    id: "basic",
    title: "Copi básico",
    description: COPI_BASIC_DESCRIPTION,
  },
  {
    id: "pro",
    title: "Copi Pro",
    description: COPI_PRO_DESCRIPTION,
    bullets: COPI_PRO_BULLETS,
  },
];

/** Always-on flags (app baseline + flags everyone gets). */
export const BASELINE_FEATURE_FLAGS: Record<string, true> = {
  account: true,
  browser_session: true,
  help_privacy: true,
  inbox: true,
  integrations: true,
  tasks: true,
  copi_enabled: true,
  copi_basic_reports: true,
  copi_freeform_questions: true,
  // Available to everyone — not shown as optional toggles.
  commerce_nav_shortcut: true,
  notifications: true,
  // Canales on by default (not shown in servicios).
  integrations_whatsapp: true,
  integrations_instagram: true,
  integrations_messenger: true,
  integrations_email: true,
  integrations_sms: true,
};

export function selectableServiceKeys(): FeatureFlagKey[] {
  return FEATURE_SERVICE_OPTIONS.filter((o) => !o.disabled).map((o) => o.key);
}

export function selectableCopiKeys(): FeatureFlagKey[] {
  return [...COPI_PRO_FLAG_KEYS];
}

export function defaultSelectedFeatureKeys(): FeatureFlagKey[] {
  return [];
}

export function hasCopiProSelection(selected: Iterable<string>): boolean {
  const set = new Set(selected);
  return COPI_PRO_FLAG_KEYS.some((key) => set.has(key));
}

export function copiTierFromSelection(selected: Iterable<string>): CopiTierId {
  return hasCopiProSelection(selected) ? "pro" : "basic";
}

/** Apply Copi básico / Pro as a single choice (mutually exclusive). */
export function applyCopiTierSelection(
  selected: FeatureFlagKey[],
  tier: CopiTierId,
): FeatureFlagKey[] {
  const withoutCopi = selected.filter(
    (key) => !COPI_PRO_FLAG_KEYS.includes(key),
  );
  if (tier === "basic") {
    return withoutCopi;
  }
  return [...withoutCopi, ...COPI_PRO_FLAG_KEYS];
}

/** Build org feature_flags from the high-level modules, Copi and the yes/no answers. */
export function buildLeadFeatureFlags(input: {
  modules: readonly ModuleId[];
  copiTier: CopiTierId;
  multiSucursal: boolean;
  website: boolean;
  planId?: string | null;
}): Record<string, boolean> {
  const selected = new Set<FeatureFlagKey>();
  for (const id of input.modules) {
    const module = HIGH_LEVEL_MODULES.find((item) => item.id === id);
    for (const flag of module?.flags ?? []) selected.add(flag);
  }

  const flags: Record<string, boolean> = { ...BASELINE_FEATURE_FLAGS };
  for (const key of MODULE_CONTROLLED_FLAGS) {
    flags[key] = selected.has(key);
  }

  // Facturación stays on: the public step no longer asks for it flag by flag.
  flags.billing_invoices = true;
  flags.billing_quotes = true;
  flags.billing_arca = true;
  flags.billing_cash = false;

  flags.multi_sucursales = input.multiSucursal;
  flags.public_site = input.website;

  const planForcesCopiPro =
    input.planId === "pro" ||
    input.planId === "enterprise" ||
    input.planId === "max";
  const pro = input.copiTier === "pro" || planForcesCopiPro;
  for (const key of COPI_PRO_FLAG_KEYS) {
    flags[key] = pro;
  }

  return flags;
}

/** Plans that include Copi Pro as an entitlement. */
export function planIncludesCopiPro(planId: string | null | undefined): boolean {
  return planId === "pro" || planId === "enterprise" || planId === "max";
}

/** Plans that include Multisucursal as an entitlement. */
export function planIncludesMultiSucursales(
  planId: string | null | undefined,
): boolean {
  return planId === "enterprise" || planId === "max";
}

export function featureOptionTitle(key: string): string {
  return (
    moduleTitle(key) !== key
      ? moduleTitle(key)
      : (FEATURE_SERVICE_OPTIONS.find((o) => o.key === key)?.title ??
        (COPI_PRO_FLAG_KEYS.includes(key as FeatureFlagKey) ? "Copi Pro" : key))
  );
}

/** WhatsApp support (same line as the mobile HelpSupportScreen). */
export const SUPPORT_WHATSAPP_URL = "https://wa.me/543546517096";
