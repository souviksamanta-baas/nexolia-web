/**
 * Commercial prices for /comenzar.
 * Amounts are monthly ARS. Annual billing is 11× the quoted month (1 month free).
 */

export const TRIAL_DAYS = 30;

export const BASIC_MONTHLY_ARS = 55_000;
export const PRO_MONTHLY_ARS = 70_000;
/** Website, extra module, extra sucursal, or a pack of 5 users. */
export const ADDON_MONTHLY_ARS = 30_000;

export const INCLUDED_USERS = 5;
export const EXTRA_USERS_PER_MODULE = 2;
export const USERS_PER_PACK = 5;

export type CommercialPlanId = "basico" | "pro" | "enterprise";

export interface PriceLine {
  label: string;
  amount: number;
}

export interface CommercialQuote {
  monthly: number;
  includedUsers: number;
  extraModules: number;
  extraSucursales: number;
  extraUserPacks: number;
  lines: PriceLine[];
}

/** First module includes 5 users. Each extra module adds 2 users. */
export function includedUsersForModules(moduleCount: number): number {
  const count = Math.max(0, Math.floor(moduleCount));
  if (count <= 1) return INCLUDED_USERS;
  return INCLUDED_USERS + (count - 1) * EXTRA_USERS_PER_MODULE;
}

export function extraUserPacks(users: number, includedUsers: number): number {
  const extra = Math.floor(users) - includedUsers;
  if (extra <= 0) return 0;
  return Math.ceil(extra / USERS_PER_PACK);
}

/**
 * Defaults for the Enterprise confirmation step.
 * More than one sucursal starts at 2. More than 5 users starts just above 5,
 * unless extra modules already include that many.
 */
export function defaultEnterpriseSizing(input: {
  moduleCount: number;
  multiSucursal: boolean;
  moreThan5Users: boolean;
}): { sucursales: number; users: number } {
  const included = includedUsersForModules(Math.max(1, input.moduleCount));
  return {
    sucursales: input.multiSucursal ? 2 : 1,
    users: input.moreThan5Users
      ? Math.max(INCLUDED_USERS + 1, included)
      : included,
  };
}

export function commercialQuote(input: {
  planId: CommercialPlanId;
  moduleCount: number;
  website: boolean;
  sucursales: number;
  users: number;
}): CommercialQuote {
  const websiteAmount = input.website ? ADDON_MONTHLY_ARS : 0;
  const moduleCount = Math.max(0, Math.floor(input.moduleCount));

  if (input.planId !== "enterprise") {
    const base =
      input.planId === "basico" ? BASIC_MONTHLY_ARS : PRO_MONTHLY_ARS;
    const lines: PriceLine[] = [
      {
        label: input.planId === "basico" ? "Plan Básico" : "Plan Pro",
        amount: base,
      },
    ];
    if (websiteAmount > 0) {
      lines.push({ label: "Sitio comercial", amount: websiteAmount });
    }
    return {
      monthly: base + websiteAmount,
      includedUsers: INCLUDED_USERS,
      extraModules: 0,
      extraSucursales: 0,
      extraUserPacks: 0,
      lines,
    };
  }

  const extraModules = Math.max(0, moduleCount - 1);
  const extraModuleAmount = extraModules * ADDON_MONTHLY_ARS;
  const sucursales = Math.max(1, Math.floor(input.sucursales) || 1);
  const extraSucursales = sucursales - 1;
  const extraSucursalAmount = extraSucursales * ADDON_MONTHLY_ARS;
  const includedUsers = includedUsersForModules(Math.max(1, moduleCount));
  const packs = extraUserPacks(Math.max(0, Math.floor(input.users) || 0), includedUsers);
  const packAmount = packs * ADDON_MONTHLY_ARS;

  const lines: PriceLine[] = [
    {
      label: "Plan Enterprise (base Pro, 1 módulo)",
      amount: PRO_MONTHLY_ARS,
    },
  ];
  if (extraModuleAmount > 0) {
    lines.push({
      label: `Módulos extra (${extraModules} × $30.000)`,
      amount: extraModuleAmount,
    });
  }
  if (extraSucursalAmount > 0) {
    lines.push({
      label: `Sucursales extra (${extraSucursales})`,
      amount: extraSucursalAmount,
    });
  }
  if (packAmount > 0) {
    lines.push({
      label: `Usuarios extra (${packs} × ${USERS_PER_PACK})`,
      amount: packAmount,
    });
  }
  if (websiteAmount > 0) {
    lines.push({ label: "Sitio comercial", amount: websiteAmount });
  }

  return {
    monthly:
      PRO_MONTHLY_ARS +
      extraModuleAmount +
      extraSucursalAmount +
      packAmount +
      websiteAmount,
    includedUsers,
    extraModules,
    extraSucursales,
    extraUserPacks: packs,
    lines,
  };
}
