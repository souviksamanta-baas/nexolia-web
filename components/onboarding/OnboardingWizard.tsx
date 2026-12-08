"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  checkOrgName,
  fetchPublicPlans,
  submitPublicLead,
  type BillingCycle,
  type PublicPlan,
  ApiError,
} from "@/lib/api";
import {
  ADDON_MONTHLY_ARS,
  BASIC_MONTHLY_ARS,
  PRO_MONTHLY_ARS,
  TRIAL_DAYS,
  commercialQuote,
  defaultEnterpriseSizing,
  type CommercialQuote,
} from "@/lib/commercial-pricing";
import { formatARS, formatDateAR } from "@/lib/formatters";
import {
  COPI_PRO_BULLETS,
  COPI_TIER_OPTIONS,
  HIGH_LEVEL_MODULES,
  SUPPORT_WHATSAPP_URL,
  applyCopiTierSelection,
  buildLeadFeatureFlags,
  copiTierFromSelection,
  hasCopiProSelection,
  moduleTitle,
  planIncludesCopiPro,
  type CopiTierId,
  type FeatureFlagKey,
  type ModuleId,
} from "@/lib/feature-catalog";

const CATEGORIAS = [
  "Ferretería",
  "Dietética",
  "Clínica",
  "Veterinaria",
  "Restaurante",
  "Taller",
  "Servicios profesionales",
] as const;

interface Plan {
  id: "basico" | "pro" | "enterprise";
  name: string;
  monthly: number | null;
  annual: number | null;
  tagline: string;
  featured?: boolean;
}

/** Annual = 11 months (1 month free). */
function annualFromMonthly(monthly: number): number {
  return monthly * 11;
}

/** Launch discount: 50% off the first 6 months (promo codes come later). */
const LAUNCH_DISCOUNT_PERCENT = 50;
const LAUNCH_DISCOUNT_MONTHS = 6;

const COPI_BASIC_PLAN_FEATURES = [
  "Copi básico (5 preguntas preconfiguradas)",
] as const;

/** Fallback if /public/plans is unavailable. Prices are the commercial list. */
const DEFAULT_PLANS: Plan[] = [
  {
    id: "basico",
    name: "Básico",
    monthly: BASIC_MONTHLY_ARS,
    annual: annualFromMonthly(BASIC_MONTHLY_ARS),
    tagline: "1 módulo · hasta 5 usuarios · 1 sucursal",
    featured: true,
  },
  {
    id: "pro",
    name: "Pro",
    monthly: PRO_MONTHLY_ARS,
    annual: annualFromMonthly(PRO_MONTHLY_ARS),
    tagline: "1 módulo · hasta 5 usuarios · 1 sucursal",
  },
  {
    id: "enterprise",
    name: "Enterprise",
    monthly: PRO_MONTHLY_ARS,
    annual: annualFromMonthly(PRO_MONTHLY_ARS),
    tagline: "Varios módulos · sucursales y usuarios extra",
  },
];

function mapPublicPlan(plan: PublicPlan): Plan | null {
  const slug = (plan.slug ?? "").trim().toLowerCase();
  if (slug !== "basico" && slug !== "pro" && slug !== "enterprise") {
    return null;
  }
  const fallback = DEFAULT_PLANS.find((item) => item.id === slug)!;
  return {
    id: slug,
    name: plan.name?.trim() || fallback.name,
    monthly: fallback.monthly,
    annual: fallback.annual,
    tagline: fallback.tagline,
    featured: slug === "basico",
  };
}

const INACTIVITY_NOTE =
  "Si tu organización permanece inactiva durante 30 días, puede eliminarse automáticamente.";

function addDays(base: Date, days: number): Date {
  const next = new Date(base);
  next.setDate(next.getDate() + days);
  return next;
}

/** Amount charged on the first invoice after trial (ARS), with launch discount. */
function firstChargeAmount(params: {
  ciclo: BillingCycle;
  monthly: number | null;
}): number | null {
  if (params.monthly == null) return null;
  if (params.ciclo === "monthly") {
    return Math.round(params.monthly * (1 - LAUNCH_DISCOUNT_PERCENT / 100));
  }
  const discountedMonths =
    LAUNCH_DISCOUNT_MONTHS * (1 - LAUNCH_DISCOUNT_PERCENT / 100);
  const fullMonths = 11 - LAUNCH_DISCOUNT_MONTHS;
  return Math.round(params.monthly * (discountedMonths + fullMonths));
}

type PlanId = Plan["id"];

function parsePlanId(raw: string | null): PlanId | null {
  const slug = (raw ?? "").trim().toLowerCase();
  if (slug === "basico" || slug === "pro" || slug === "enterprise") return slug;
  return null;
}

function parseCiclo(raw: string | null): BillingCycle | null {
  const ciclo = (raw ?? "").trim().toLowerCase();
  if (ciclo === "monthly" || ciclo === "annual") return ciclo;
  return null;
}

function requiresEnterprise(form: FormState): boolean {
  return (
    form.modules.length > 1 ||
    form.multiSucursal === true ||
    form.moreThan5Users === true
  );
}

function enterpriseReasons(form: FormState): string[] {
  const reasons: string[] = [];
  if (form.modules.length > 1) reasons.push("elegiste más de un módulo");
  if (form.multiSucursal === true) reasons.push("indicaste más de una sucursal");
  if (form.moreThan5Users === true) reasons.push("indicaste más de 5 usuarios");
  return reasons;
}

function joinReasons(reasons: string[]): string {
  if (reasons.length <= 1) return reasons[0] ?? "";
  if (reasons.length === 2) return `${reasons[0]} y ${reasons[1]}`;
  return `${reasons.slice(0, -1).join(", ")} y ${reasons[reasons.length - 1]}`;
}

/**
 * Keep Copi and the plan in sync.
 * More than one module, more than one sucursal, or more than 5 users forces Enterprise.
 * Enterprise (and Pro) include Copi Pro. A locked plan from /suscripciones applies
 * only while Enterprise is not required.
 */
function syncPlanAndCopi(
  form: FormState,
  opts?: { lockPlan?: PlanId | null },
): FormState {
  const lock = opts?.lockPlan ?? null;
  const forced = requiresEnterprise(form);
  let next: FormState = { ...form };

  if (forced) {
    next.plan = "enterprise";
  } else if (lock) {
    next.plan = lock;
  }

  if (next.plan === "enterprise" || planIncludesCopiPro(next.plan)) {
    next.servicios = applyCopiTierSelection(next.servicios, "pro");
  } else if (hasCopiProSelection(next.servicios) && !lock && !forced) {
    next.plan = "pro";
    next.servicios = applyCopiTierSelection(next.servicios, "pro");
  } else {
    next.servicios = applyCopiTierSelection(next.servicios, "basic");
  }

  return next;
}

function quoteFor(form: FormState, planId: PlanId): CommercialQuote {
  return commercialQuote({
    planId,
    moduleCount: form.modules.length,
    website: form.website === true,
    sucursales: Number(form.enterpriseSucursales) || 1,
    users: Number(form.enterpriseUsers) || 0,
  });
}

function planHighlights(planId: PlanId, website: boolean): string[] {
  const site = `Sitio comercial (+${formatARS(ADDON_MONTHLY_ARS)} / mes)`;
  if (planId === "enterprise") {
    return [
      "Varios módulos",
      `Módulo extra: +${formatARS(ADDON_MONTHLY_ARS)} y 2 usuarios`,
      `Sucursal extra: +${formatARS(ADDON_MONTHLY_ARS)}`,
      `Paquete de 5 usuarios extra: +${formatARS(ADDON_MONTHLY_ARS)}`,
      ...(website ? [site] : []),
      `${TRIAL_DAYS} días de prueba`,
    ];
  }
  return [
    "1 módulo",
    "Hasta 5 usuarios",
    "1 sucursal",
    ...(website ? [site] : []),
    `${TRIAL_DAYS} días de prueba`,
  ];
}

function planCopiLines(planId: PlanId): readonly string[] {
  if (planId === "basico") return COPI_BASIC_PLAN_FEATURES;
  if (planId === "enterprise") return ["Copi Pro"];
  return COPI_PRO_BULLETS;
}

type Step = 1 | 2 | 3 | 4 | 5;

function stepProgress(step: Step, skipPlanStep: boolean): {
  current: number;
  total: number;
} {
  if (!skipPlanStep) return { current: step, total: 5 };
  const map: Record<Step, number> = { 1: 1, 2: 2, 3: 3, 4: 3, 5: 4 };
  return { current: map[step], total: 4 };
}

interface FormState {
  email: string;
  orgName: string;
  categoria: (typeof CATEGORIAS)[number] | "";
  modules: ModuleId[];
  multiSucursal: boolean | null;
  moreThan5Users: boolean | null;
  website: boolean | null;
  /** Copi flag keys. Module flags are derived at submit. */
  servicios: FeatureFlagKey[];
  plan: Plan["id"];
  ciclo: BillingCycle;
  discountCode: string;
  /** Enterprise sizing (digits only as string for controlled inputs). */
  enterpriseSucursales: string;
  enterpriseUsers: string;
}

const initialState: FormState = {
  email: "",
  orgName: "",
  categoria: "",
  modules: [],
  multiSucursal: null,
  moreThan5Users: null,
  website: null,
  servicios: [],
  plan: "basico",
  ciclo: "monthly",
  discountCode: "",
  enterpriseSucursales: "1",
  enterpriseUsers: "5",
};

export function OnboardingWizard() {
  const searchParams = useSearchParams();
  const lockedPlan = useMemo(
    () => parsePlanId(searchParams.get("plan")),
    [searchParams],
  );
  const urlCiclo = useMemo(
    () => parseCiclo(searchParams.get("ciclo")),
    [searchParams],
  );

  const [step, setStep] = useState<Step>(1);
  const [form, setForm] = useState<FormState>(() =>
    syncPlanAndCopi(
      {
        ...initialState,
        plan: lockedPlan ?? initialState.plan,
        ciclo: urlCiclo ?? initialState.ciclo,
      },
      { lockPlan: lockedPlan },
    ),
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [leadId, setLeadId] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [plans, setPlans] = useState<Plan[]>(DEFAULT_PLANS);

  const syncForm = (
    next: FormState,
    opts?: { resize?: boolean; releaseEnterprise?: boolean },
  ) => {
    let synced = syncPlanAndCopi(next, { lockPlan: lockedPlan });
    if (
      opts?.releaseEnterprise &&
      !lockedPlan &&
      synced.plan === "enterprise" &&
      !requiresEnterprise(synced)
    ) {
      synced = syncPlanAndCopi(
        {
          ...synced,
          plan: hasCopiProSelection(synced.servicios) ? "pro" : "basico",
        },
        { lockPlan: null },
      );
    }
    if (opts?.resize) {
      const sizing = defaultEnterpriseSizing({
        moduleCount: Math.max(1, synced.modules.length),
        multiSucursal: synced.multiSucursal === true,
        moreThan5Users: synced.moreThan5Users === true,
      });
      synced = {
        ...synced,
        enterpriseSucursales: String(sizing.sucursales),
        enterpriseUsers: String(sizing.users),
      };
    }
    return synced;
  };

  const enterpriseForced = requiresEnterprise(form);
  const skipPlanStep = lockedPlan != null && !enterpriseForced;

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const rows = await fetchPublicPlans();
        const mapped = rows
          .map(mapPublicPlan)
          .filter((p): p is Plan => p != null);
        if (!cancelled && mapped.length > 0) {
          const byId = new Map(DEFAULT_PLANS.map((plan) => [plan.id, plan]));
          for (const plan of mapped) byId.set(plan.id, plan);
          setPlans(
            (["basico", "pro", "enterprise"] as const).map(
              (id) => byId.get(id) ?? DEFAULT_PLANS.find((plan) => plan.id === id)!,
            ),
          );
        }
      } catch {
        /* keep DEFAULT_PLANS */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (skipPlanStep && step === 4) setStep(5);
  }, [skipPlanStep, step]);

  const selectedPlan = useMemo(
    () => plans.find((p) => p.id === form.plan) ?? plans[0] ?? DEFAULT_PLANS[0],
    [form.plan, plans],
  );

  const progress = stepProgress(step, skipPlanStep);

  const toggleModule = (id: ModuleId) => {
    setForm((current) => {
      const modules = current.modules.includes(id)
        ? current.modules.filter((item) => item !== id)
        : [...current.modules, id];
      return syncForm(
        { ...current, modules },
        { resize: true, releaseEnterprise: true },
      );
    });
  };

  const setAnswer = (
    key: "multiSucursal" | "moreThan5Users" | "website",
    value: boolean,
  ) => {
    setForm((current) =>
      syncForm(
        { ...current, [key]: value },
        {
          resize: key !== "website",
          releaseEnterprise: key !== "website",
        },
      ),
    );
  };

  const setCopiTier = (tier: CopiTierId) => {
    setForm((current) => {
      if (
        (requiresEnterprise(current) || current.plan === "enterprise") &&
        tier === "basic"
      ) {
        return current;
      }
      if (tier === "basic" && planIncludesCopiPro(current.plan) && !lockedPlan) {
        return syncForm({
          ...current,
          plan: "basico",
          servicios: applyCopiTierSelection(current.servicios, "basic"),
        });
      }
      return syncForm({
        ...current,
        servicios: applyCopiTierSelection(current.servicios, tier),
      });
    });
  };

  const setPlan = (plan: Plan["id"]) => {
    setForm((current) => {
      if (lockedPlan && !requiresEnterprise(current)) return current;
      if (requiresEnterprise(current) && plan !== "enterprise") return current;
      return syncForm({ ...current, plan });
    });
  };

  const submit = async () => {
    setSubmitting(true);
    setError(null);
    try {
      if (form.modules.length < 1) {
        setError("Elegí al menos un módulo.");
        setSubmitting(false);
        return;
      }
      if (form.plan === "enterprise") {
        const sucursales = Number(form.enterpriseSucursales);
        const users = Number(form.enterpriseUsers);
        const minSucursales = form.multiSucursal === true ? 2 : 1;
        const minUsers = form.moreThan5Users === true ? INCLUDED_USERS_MIN : 1;
        if (
          !Number.isFinite(sucursales) ||
          sucursales < minSucursales ||
          !Number.isFinite(users) ||
          users < minUsers
        ) {
          setError(
            form.multiSucursal === true
              ? "Para más de una sucursal indicá al menos 2. Si tenés más de 5 usuarios, el mínimo es 6."
              : "Para Enterprise indicá sucursales y usuarios (solo números, mínimo 1).",
          );
          setSubmitting(false);
          return;
        }
      }
      const quote = quoteFor(form, form.plan);
      const featureFlags = buildLeadFeatureFlags({
        modules: form.modules,
        copiTier: copiTierFromSelection(form.servicios),
        multiSucursal: form.multiSucursal === true,
        website: form.website === true,
        planId: form.plan,
      });
      const moduleNames = selectedModuleNames(form.modules);
      const notesParts = [
        "source=nexolia-web/comenzar",
        `trial_days=${TRIAL_DAYS}`,
        `discount=${LAUNCH_DISCOUNT_PERCENT}%_first_${LAUNCH_DISCOUNT_MONTHS}_months`,
        `modules=${moduleNames.join(", ")}`,
        `module_count=${form.modules.length}`,
        `multi_sucursal=${form.multiSucursal === true ? "si" : "no"}`,
        `more_than_5_users=${form.moreThan5Users === true ? "si" : "no"}`,
        `website=${form.website === true ? "si" : "no"}`,
        `quoted_monthly=${quote.monthly}`,
      ];
      if (form.discountCode.trim()) {
        notesParts.push(`discount_code=${form.discountCode.trim()}`);
      }
      if (form.plan === "enterprise") {
        notesParts.push(
          `enterprise_sucursales=${form.enterpriseSucursales}`,
          `enterprise_users=${form.enterpriseUsers}`,
          `enterprise_included_users=${quote.includedUsers}`,
          `enterprise_extra_modules=${quote.extraModules}`,
          `enterprise_extra_sucursales=${quote.extraSucursales}`,
          `enterprise_extra_user_packs=${quote.extraUserPacks}`,
          `enterprise_monthly=${quote.monthly}`,
        );
      }
      const res = await submitPublicLead({
        email: form.email,
        orgName: form.orgName,
        categoria: form.categoria,
        servicios: form.modules,
        featureFlags,
        plan: form.plan,
        ciclo: form.ciclo,
        notes: notesParts.join("; "),
        source: "nexolia-web/comenzar",
      });
      setLeadId(res.id ?? "pendiente");
      setSubmitted(true);
      setStep(5);
    } catch (err) {
      const message =
        err instanceof ApiError
          ? err.message
          : "No pudimos enviar tu solicitud. Intentá de nuevo en unos minutos.";
      setError(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <StepsBar
        step={step}
        skipPlanStep={skipPlanStep}
        submitted={submitted}
        onGoTo={(index) => {
          if (submitted || index >= step) return;
          if (skipPlanStep && index === 4) return;
          setStep(index);
        }}
      />

      <div className="onboard-layout">
        <RailList
          step={step}
          form={form}
          selectedPlan={selectedPlan}
          skipPlanStep={skipPlanStep}
        />

        <div className="onboard-main-inner">
          <div className="onboard-card">
            {step === 1 && (
              <StepBusiness
                form={form}
                setForm={setForm}
                progress={progress}
                onNext={() => setStep(2)}
              />
            )}
            {step === 2 && (
              <StepServices
                form={form}
                toggleModule={toggleModule}
                setAnswer={setAnswer}
                progress={progress}
                onBack={() => setStep(1)}
                onNext={() => setStep(3)}
              />
            )}
            {step === 3 && (
              <StepCopi
                form={form}
                setCopiTier={setCopiTier}
                progress={progress}
                lockedPlan={enterpriseForced ? "enterprise" : lockedPlan}
                onBack={() => setStep(2)}
                onNext={() => {
                  setForm((current) => syncForm(current));
                  setStep(skipPlanStep ? 5 : 4);
                }}
              />
            )}
            {step === 4 && !skipPlanStep && (
              <StepPlan
                form={form}
                plans={plans}
                setPlan={setPlan}
                setCiclo={(ciclo) => setForm((current) => ({ ...current, ciclo }))}
                progress={progress}
                onBack={() => setStep(3)}
                onNext={() => {
                  setError(null);
                  setStep(5);
                }}
              />
            )}
            {step === 5 && (
              <StepBillingConfirm
                form={form}
                plan={selectedPlan}
                progress={progress}
                setDiscountCode={(discountCode) =>
                  setForm((current) => ({ ...current, discountCode }))
                }
                setEnterpriseSizing={(patch) =>
                  setForm((current) => ({ ...current, ...patch }))
                }
                submitting={submitting}
                submitted={submitted}
                leadId={leadId}
                error={error}
                onBack={() => setStep(skipPlanStep ? 3 : 4)}
                onSubmit={submit}
                onReset={() => {
                  setForm(
                    syncPlanAndCopi(
                      {
                        ...initialState,
                        plan: lockedPlan ?? initialState.plan,
                        ciclo: urlCiclo ?? initialState.ciclo,
                      },
                      { lockPlan: lockedPlan },
                    ),
                  );
                  setStep(1);
                  setLeadId(null);
                  setError(null);
                  setSubmitted(false);
                }}
              />
            )}
          </div>
        </div>
      </div>
    </>
  );
}

const INCLUDED_USERS_MIN = 6;

function selectedModuleNames(modules: readonly ModuleId[]): string[] {
  return modules
    .map((id) => moduleTitle(id))
    .sort((a, b) => a.localeCompare(b, "es"));
}

function StepsBar({
  step,
  skipPlanStep,
  submitted,
  onGoTo,
}: {
  step: Step;
  skipPlanStep: boolean;
  submitted: boolean;
  onGoTo: (index: Step) => void;
}) {
  const items: { label: string; title: string; index: Step }[] = [
    { label: "Tu negocio", title: "Contanos sobre tu negocio", index: 1 },
    { label: "Módulos", title: "¿Qué módulos necesitás?", index: 2 },
    { label: "Copi", title: "Copi, tu asistente", index: 3 },
    ...(skipPlanStep
      ? []
      : [{ label: "Plan", title: "Elegí tu plan", index: 4 as Step }]),
    { label: "Facturación", title: "Facturación y confirmación", index: 5 },
  ];
  return (
    <ol className="steps">
      {items.map((it) => {
        const done = step > it.index;
        const current = step === it.index;
        const clickable = done && !submitted;
        return (
          <li
            key={it.index}
            className={current ? "is-current" : done ? "is-done" : ""}
            aria-current={current ? "step" : undefined}
          >
            {clickable ? (
              <button
                type="button"
                className="step-jump"
                title={`Volver a ${it.title}`}
                onClick={() => onGoTo(it.index)}
              >
                {it.label}
              </button>
            ) : (
              <span title={it.title}>{it.label}</span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function RailList({
  step,
  form,
  selectedPlan,
  skipPlanStep,
}: {
  step: Step;
  form: FormState;
  selectedPlan: Plan;
  skipPlanStep: boolean;
}) {
  const copiTier = copiTierFromSelection(form.servicios);
  const names = selectedModuleNames(form.modules);
  const serviciosLabel =
    names.length === 0
      ? "Módulos · pendiente"
      : `${names.length} ${names.length === 1 ? "módulo" : "módulos"} · ${names
          .slice(0, 2)
          .join(", ")}${names.length > 2 ? "…" : ""}`;

  const copiLabel =
    copiTier === "pro" ? "Copi · Copi Pro" : "Copi · Copi básico";

  const planDone = skipPlanStep || step >= 4;
  const planCurrent = !skipPlanStep && step === 4;
  const quote = quoteFor(form, selectedPlan.id);
  const planAmount =
    form.ciclo === "annual" ? annualFromMonthly(quote.monthly) : quote.monthly;
  const planLabel =
    planDone || planCurrent
      ? step >= 5 || skipPlanStep
        ? `Plan ${selectedPlan.name} · ${formatARS(planAmount)}${form.ciclo === "annual" ? "/año" : "/mes"}`
        : `Plan ${selectedPlan.name}`
      : "Plan · pendiente";

  return (
    <aside className="onboard-rail">
      <h2>Tu información</h2>
      <ul className="rail-list">
        <li className={form.orgName ? "is-done" : step === 1 ? "is-current" : ""}>
          {form.orgName || "Nombre del negocio"}
        </li>
        <li className={form.email ? "is-done" : step === 1 ? "is-current" : ""}>
          {form.email || "Datos de contacto"}
        </li>
        <li
          className={
            form.categoria ? "is-done" : step === 1 ? "is-current" : ""
          }
        >
          {form.categoria || "Categoría del negocio"}
        </li>
        <li className={step >= 3 ? "is-done" : step === 2 ? "is-current" : ""}>
          {step >= 2 ? serviciosLabel : "Módulos · pendiente"}
        </li>
        <li
          className={
            step >= 4 || (skipPlanStep && step >= 3)
              ? "is-done"
              : step === 3
                ? "is-current"
                : ""
          }
        >
          {step >= 3 ? copiLabel : "Copi · pendiente"}
        </li>
        <li
          className={
            step === 5 ? "is-done" : planCurrent ? "is-current" : planDone ? "is-done" : ""
          }
        >
          {planLabel}
        </li>
      </ul>
    </aside>
  );
}

function StepBusiness({
  form,
  setForm,
  progress,
  onNext,
}: {
  form: FormState;
  setForm: React.Dispatch<React.SetStateAction<FormState>>;
  progress: { current: number; total: number };
  onNext: () => void;
}) {
  const [checking, setChecking] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [ownedByMe, setOwnedByMe] = useState(false);

  const handleNext = async (e: React.FormEvent) => {
    e.preventDefault();
    setNameError(null);
    setOwnedByMe(false);
    setChecking(true);
    try {
      const result = await checkOrgName({
        name: form.orgName.trim(),
        email: form.email.trim(),
      });
      if (!result.available) {
        setOwnedByMe(result.ownedByRequester);
        setNameError(
          result.ownedByRequester
            ? `El negocio «${result.orgName}» ya está registrado con tu correo.`
            : `El negocio «${result.orgName}» ya está registrado.`,
        );
        return;
      }
      onNext();
    } catch (err) {
      setNameError(
        err instanceof ApiError
          ? err.message
          : "No pudimos verificar el nombre. Intentá de nuevo.",
      );
    } finally {
      setChecking(false);
    }
  };

  return (
    <>
      <h1>Contanos sobre tu negocio</h1>
      <p className="secondary">
        Paso {progress.current} de {progress.total} — empezamos con lo básico
        para armar tu cuenta.
      </p>
      <form onSubmit={(e) => void handleNext(e)}>
        <div className="field">
          <label htmlFor="orgName">Nombre del negocio</label>
          <input
            id="orgName"
            name="orgName"
            type="text"
            placeholder="Ej. Ferretería Villalba"
            value={form.orgName}
            onChange={(e) => {
              setNameError(null);
              setOwnedByMe(false);
              setForm((current) => ({ ...current, orgName: e.target.value }));
            }}
            required
            minLength={2}
          />
        </div>
        <div className="field">
          <label htmlFor="email">Correo electrónico</label>
          <input
            id="email"
            name="email"
            type="email"
            placeholder="tu@negocio.com.ar"
            value={form.email}
            onChange={(e) => {
              setNameError(null);
              setOwnedByMe(false);
              setForm((current) => ({ ...current, email: e.target.value }));
            }}
            required
          />
          <span className="hint">
            Te enviaremos la confirmación de alta a este correo.
          </span>
        </div>
        <div className="field">
          <label htmlFor="categoria">Categoría del negocio</label>
          <select
            id="categoria"
            name="categoria"
            value={form.categoria}
            onChange={(e) =>
              setForm((current) => ({
                ...current,
                categoria: e.target.value as FormState["categoria"],
              }))
            }
            required
          >
            <option value="" disabled>
              Elegí una categoría
            </option>
            {CATEGORIAS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        {nameError && (
          <div className="login-error" style={{ marginBottom: "1rem" }}>
            <p style={{ margin: 0 }}>{nameError}</p>
            {ownedByMe && (
              <p style={{ margin: "0.65rem 0 0", fontSize: "0.9rem" }}>
                Si necesitás ayuda, escribinos por{" "}
                <a
                  href={SUPPORT_WHATSAPP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  WhatsApp
                </a>
                .
              </p>
            )}
          </div>
        )}

        <p className="hint" style={{ marginBottom: "1.25rem" }}>
          {INACTIVITY_NOTE}{" "}
          <Link href="/privacidad">Ver política de privacidad</Link>.
        </p>

        <div className="onboard-actions">
          <span />
          <button className="btn btn-primary" type="submit" disabled={checking}>
            {checking ? "Verificando…" : "Continuar →"}
          </button>
        </div>
      </form>
    </>
  );
}

function StepServices({
  form,
  toggleModule,
  setAnswer,
  progress,
  onBack,
  onNext,
}: {
  form: FormState;
  toggleModule: (id: ModuleId) => void;
  setAnswer: (
    key: "multiSucursal" | "moreThan5Users" | "website",
    value: boolean,
  ) => void;
  progress: { current: number; total: number };
  onBack: () => void;
  onNext: () => void;
}) {
  const ready =
    form.modules.length > 0 &&
    form.multiSucursal !== null &&
    form.moreThan5Users !== null &&
    form.website !== null;
  const willBeEnterprise = requiresEnterprise(form);

  return (
    <>
      <h1>¿Qué módulos necesitás?</h1>
      <p className="secondary">
        Paso {progress.current} de {progress.total} — elegí al menos un módulo.
        Nada viene marcado: la elección es tuya.
      </p>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) onNext();
        }}
      >
        <div className="service-grid">
          {HIGH_LEVEL_MODULES.map((module) => {
            const selected = form.modules.includes(module.id);
            return (
              <label
                key={module.id}
                className={`service-card${selected ? " is-selected" : ""}`}
              >
                <input
                  type="checkbox"
                  name="module"
                  value={module.id}
                  checked={selected}
                  onChange={() => toggleModule(module.id)}
                />
                <div>
                  <strong>{module.title}</strong>
                  <span>{module.description}</span>
                </div>
              </label>
            );
          })}
        </div>

        <div className="module-questions">
          <h2 className="service-group-title">Contanos un poco más</h2>
          <YesNoQuestion
            name="multiSucursal"
            label="¿Tenés más de una sucursal?"
            value={form.multiSucursal}
            onChange={(value) => setAnswer("multiSucursal", value)}
          />
          <YesNoQuestion
            name="moreThan5Users"
            label="¿Tenés más de 5 usuarios?"
            value={form.moreThan5Users}
            onChange={(value) => setAnswer("moreThan5Users", value)}
          />
          <YesNoQuestion
            name="website"
            label="¿Querés activar un sitio comercial con los temas de Nexolia?"
            hint={`Suma ${formatARS(ADDON_MONTHLY_ARS)} por mes. Lo ves en el detalle del plan.`}
            value={form.website}
            onChange={(value) => setAnswer("website", value)}
          />
        </div>

        {willBeEnterprise ? (
          <p className="enterprise-force-note">
            Con esta selección el plan va a ser <strong>Enterprise</strong>
            {enterpriseReasons(form).length > 0
              ? ` porque ${joinReasons(enterpriseReasons(form))}`
              : ""}
            .
          </p>
        ) : null}

        {!ready ? (
          <p className="hint">
            Elegí al menos un módulo y respondé las tres preguntas para continuar.
          </p>
        ) : null}

        <div className="onboard-actions">
          <button className="btn btn-secondary" type="button" onClick={onBack}>
            ← Volver
          </button>
          <button className="btn btn-primary" type="submit" disabled={!ready}>
            Continuar →
          </button>
        </div>
      </form>
    </>
  );
}

function YesNoQuestion({
  name,
  label,
  hint,
  value,
  onChange,
}: {
  name: string;
  label: string;
  hint?: string;
  value: boolean | null;
  onChange: (value: boolean) => void;
}) {
  return (
    <fieldset className="yes-no">
      <legend>{label}</legend>
      {hint ? <p className="hint">{hint}</p> : null}
      <div className="yes-no-options" role="radiogroup" aria-label={label}>
        {[
          { id: true, label: "Sí" },
          { id: false, label: "No" },
        ].map((option) => (
          <label
            key={option.label}
            className={`service-card${value === option.id ? " is-selected" : ""}`}
          >
            <input
              type="radio"
              name={name}
              value={option.label}
              checked={value === option.id}
              onChange={() => onChange(option.id)}
            />
            <div>
              <strong>{option.label}</strong>
            </div>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function StepCopi({
  form,
  setCopiTier,
  progress,
  lockedPlan,
  onBack,
  onNext,
}: {
  form: FormState;
  setCopiTier: (tier: CopiTierId) => void;
  progress: { current: number; total: number };
  lockedPlan: PlanId | null;
  onBack: () => void;
  onNext: () => void;
}) {
  const selectedTier = copiTierFromSelection(form.servicios);
  const enterpriseOnly =
    lockedPlan === "enterprise" || form.plan === "enterprise";
  const lockRequiresPro = lockedPlan != null && planIncludesCopiPro(lockedPlan);
  const lockForbidsPro = lockedPlan != null && !planIncludesCopiPro(lockedPlan);

  return (
    <>
      <h1>Copi, tu asistente</h1>
      <p className="secondary">
        Paso {progress.current} de {progress.total} — elegí cómo querés que Copi
        te ayude. Después lo podés cambiar.
      </p>
      <p className="hint" style={{ marginBottom: "1.25rem", maxWidth: "42rem" }}>
        Copi es el asistente de Nexolia: te responde sobre tu negocio (ventas,
        stock, clientes) y, si lo activás en Pro, también puede hacer cosas por
        vos — como crear tareas o turnos, escucharte por voz y mirar fotos.
      </p>
      {enterpriseOnly ? (
        <p className="enterprise-force-note">
          En Enterprise la única opción es <strong>Copi Pro</strong>.
        </p>
      ) : null}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          onNext();
        }}
      >
        <div className="service-grid">
          {COPI_TIER_OPTIONS.map((option) => {
            const selected = selectedTier === option.id;
            const disabled =
              (option.id === "pro" && lockForbidsPro && !enterpriseOnly) ||
              (option.id === "basic" && (lockRequiresPro || enterpriseOnly));
            return (
              <label
                key={option.id}
                className={`service-card${selected ? " is-selected" : ""}${
                  disabled ? " is-disabled" : ""
                }`}
                aria-disabled={disabled || undefined}
              >
                <input
                  type="radio"
                  name="copi-tier"
                  value={option.id}
                  checked={selected}
                  disabled={disabled}
                  onChange={() => {
                    if (!disabled) setCopiTier(option.id);
                  }}
                />
                <div>
                  <strong>{option.title}</strong>
                  <span>{option.description}</span>
                  {option.bullets ? (
                    <ul
                      style={{
                        margin: "0.5rem 0 0",
                        paddingLeft: "1.1rem",
                        color: "inherit",
                        fontSize: "0.85rem",
                        lineHeight: 1.45,
                      }}
                    >
                      {option.bullets.map((bullet) => (
                        <li key={bullet}>{bullet}</li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </label>
            );
          })}
        </div>

        <div className="onboard-actions">
          <button className="btn btn-secondary" type="button" onClick={onBack}>
            ← Volver
          </button>
          <button className="btn btn-primary" type="submit">
            Continuar →
          </button>
        </div>
      </form>
    </>
  );
}

function StepPlan({
  form,
  plans,
  setPlan,
  setCiclo,
  progress,
  onBack,
  onNext,
}: {
  form: FormState;
  plans: Plan[];
  setPlan: (plan: Plan["id"]) => void;
  setCiclo: (ciclo: BillingCycle) => void;
  progress: { current: number; total: number };
  onBack: () => void;
  onNext: () => void;
}) {
  const reasons = enterpriseReasons(form);
  const forced = reasons.length > 0;
  const website = form.website === true;

  return (
    <>
      <h1>Elegí tu plan</h1>
      <p className="secondary">
        Paso {progress.current} de {progress.total} — incluye{" "}
        <strong>{TRIAL_DAYS} días de prueba</strong> al crear tu organización.
      </p>
      {forced ? (
        <p className="enterprise-force-note">
          Seleccionamos <strong>Enterprise</strong> porque {joinReasons(reasons)}.
          Los otros planes no están disponibles.
        </p>
      ) : null}

      <div
        className="billing-toggle"
        role="group"
        aria-label="Período de facturación"
      >
        <button
          type="button"
          className={form.ciclo === "monthly" ? "is-active" : ""}
          onClick={() => setCiclo("monthly")}
        >
          Mensual
        </button>
        <button
          type="button"
          className={form.ciclo === "annual" ? "is-active" : ""}
          onClick={() => setCiclo("annual")}
        >
          Anual
          <span className="billing-toggle-badge">1 mes gratis</span>
        </button>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          onNext();
        }}
      >
        <div className="onboard-plans">
          {plans.map((plan) => {
            const selected = form.plan === plan.id;
            const disabled = forced && plan.id !== "enterprise";
            const quote = quoteFor(form, plan.id);
            const price =
              form.ciclo === "annual"
                ? annualFromMonthly(quote.monthly)
                : quote.monthly;
            const details = quote.lines.slice(1);
            return (
              <label
                key={plan.id}
                className={`onboard-plan${selected ? " is-selected" : ""}${
                  plan.featured && !disabled ? " is-featured" : ""
                }${disabled ? " is-disabled" : ""}`}
                aria-disabled={disabled || undefined}
              >
                <input
                  type="radio"
                  name="plan"
                  value={plan.id}
                  checked={selected}
                  disabled={disabled}
                  onChange={() => {
                    if (!disabled) setPlan(plan.id);
                  }}
                  className="sr-only"
                />
                {plan.featured && !disabled ? (
                  <span className="onboard-plan-popular">Popular</span>
                ) : null}
                <div className="name">{plan.name}</div>
                <div className="price">
                  {formatARS(price)}{" "}
                  <small>{form.ciclo === "annual" ? "/ año" : "/ mes"}</small>
                </div>
                {form.ciclo === "annual" ? (
                  <p className="plan-annual-note">
                    Equivale a 11 meses · <strong>1 mes gratis</strong>
                  </p>
                ) : null}
                {details.map((line) => (
                  <p key={line.label} className="plan-annual-note">
                    {line.label}: <strong>{formatARS(line.amount)}</strong>
                  </p>
                ))}
                <p
                  className="muted"
                  style={{ fontSize: "0.8rem", margin: "0.5rem 0 0" }}
                >
                  {plan.tagline}
                </p>
                {plan.id === "enterprise" && forced ? (
                  <p className="plan-lock-note">
                    Seleccionado porque {joinReasons(reasons)}.
                  </p>
                ) : null}
                {disabled ? (
                  <p className="plan-lock-note">
                    No disponible con tu selección.
                  </p>
                ) : null}
                <div className="plan-feature-group">
                  <div className="plan-feature-heading">Incluye</div>
                  <ul className="plan-features">
                    {planHighlights(plan.id, website).map((feature) => (
                      <li key={feature}>{feature}</li>
                    ))}
                  </ul>
                </div>
                <div className="plan-feature-group">
                  <div className="plan-feature-heading">Copi</div>
                  <ul className="plan-features">
                    {planCopiLines(plan.id).map((feature) => (
                      <li key={feature}>{feature}</li>
                    ))}
                  </ul>
                </div>
              </label>
            );
          })}
        </div>

        <div className="onboard-actions">
          <button className="btn btn-secondary" type="button" onClick={onBack}>
            ← Volver
          </button>
          <button className="btn btn-primary" type="submit">
            Continuar →
          </button>
        </div>
      </form>
    </>
  );
}

function StepBillingConfirm({
  form,
  plan,
  progress,
  setDiscountCode,
  setEnterpriseSizing,
  submitting,
  submitted,
  leadId,
  error,
  onBack,
  onSubmit,
  onReset,
}: {
  form: FormState;
  plan: Plan;
  progress: { current: number; total: number };
  setDiscountCode: (code: string) => void;
  setEnterpriseSizing: (
    patch: Partial<
      Pick<FormState, "enterpriseSucursales" | "enterpriseUsers">
    >,
  ) => void;
  submitting: boolean;
  submitted: boolean;
  leadId: string | null;
  error: string | null;
  onBack: () => void;
  onSubmit: () => void;
  onReset: () => void;
}) {
  const [showDiscountField, setShowDiscountField] = useState(
    () => form.discountCode.trim().length > 0,
  );
  const billingStarts = addDays(new Date(), TRIAL_DAYS);
  const isEnterprise = plan.id === "enterprise";
  const moduleNames = selectedModuleNames(form.modules);

  const enterpriseSucursales = Number(form.enterpriseSucursales) || 0;
  const enterpriseUsers = Number(form.enterpriseUsers) || 0;
  const minSucursales = form.multiSucursal === true ? 2 : 1;
  const minUsers = form.moreThan5Users === true ? INCLUDED_USERS_MIN : 1;
  const quote = quoteFor(form, plan.id);

  const listMonthly = quote.monthly;
  const listAnnual = annualFromMonthly(listMonthly);
  const firstCharge = firstChargeAmount({
    ciclo: form.ciclo,
    monthly: listMonthly,
  });
  const listPrice = form.ciclo === "annual" ? listAnnual : listMonthly;
  const launchDiscountAmount = Math.max(0, listPrice - (firstCharge ?? listPrice));

  return (
    <>
      {submitted ? (
        <div className="thanks-box">
          <div className="check" aria-hidden="true">
            ✓
          </div>
          <h1>¡Listo! Pedido confirmado</h1>
          <p className="secondary">
            Recibimos el alta de <strong>{form.orgName}</strong> con el plan{" "}
            <strong>{plan.name}</strong> (
            {form.ciclo === "annual" ? "anual" : "mensual"}
            {moduleNames.length > 0 ? ` · ${moduleNames.join(", ")}` : ""}
            {isEnterprise
              ? ` · ${enterpriseSucursales} sucursal${enterpriseSucursales === 1 ? "" : "es"} · ${enterpriseUsers} usuarios`
              : ""}
            ). Te enviamos un correo a <strong>{form.email}</strong> con los
            detalles.
          </p>
          <p className="secondary">
            Tu organización tendrá <strong>{TRIAL_DAYS} días de prueba</strong>{" "}
            desde que la activemos. La facturación comienza el{" "}
            <strong>{formatDateAR(billingStarts)}</strong>
            {firstCharge != null
              ? ` con un primer cobro de ${formatARS(firstCharge)} (incluye ${LAUNCH_DISCOUNT_PERCENT}% off los primeros ${LAUNCH_DISCOUNT_MONTHS} meses).`
              : "."}{" "}
            Todavía no hay pago online: te vamos a contactar para coordinarlo.
          </p>
          {leadId ? (
            <p className="muted" style={{ fontSize: "0.8rem" }}>
              Referencia: <code>{leadId}</code>
            </p>
          ) : null}
        </div>
      ) : (
        <>
          <h1>Facturación y confirmación</h1>
          <p className="secondary">
            Paso {progress.current} de {progress.total} — revisá el resumen.
            Todavía no hay pago online: te contactamos para coordinar la
            facturación después de la prueba.
          </p>
        </>
      )}

      {isEnterprise && !submitted ? (
        <div className="enterprise-sizing">
          <p className="hint" style={{ marginTop: 0 }}>
            El primer módulo, la primera sucursal y {quote.includedUsers}{" "}
            usuarios están incluidos
            {quote.extraModules > 0
              ? ` (5 + ${quote.extraModules * 2} por los módulos extra)`
              : ""}
            . Cada sucursal extra y cada paquete de 5 usuarios por encima de eso
            suman {formatARS(ADDON_MONTHLY_ARS)}.
          </p>
          <div className="enterprise-sizing-grid">
            <div className="field" style={{ margin: 0 }}>
              <label htmlFor="enterpriseSucursales">Sucursales</label>
              <input
                id="enterpriseSucursales"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                value={form.enterpriseSucursales}
                onChange={(e) =>
                  setEnterpriseSizing({
                    enterpriseSucursales: e.target.value.replace(/\D/g, ""),
                  })
                }
                placeholder="Ej. 2"
                autoComplete="off"
                disabled={submitting || form.multiSucursal !== true}
                required
              />
              <span className="hint">
                {form.multiSucursal === true
                  ? `Mínimo 2. Cada una extra: +${formatARS(ADDON_MONTHLY_ARS)}.`
                  : "Indicaste una sola sucursal."}
              </span>
            </div>
            <div className="field" style={{ margin: 0 }}>
              <label htmlFor="enterpriseUsers">Usuarios</label>
              <input
                id="enterpriseUsers"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                value={form.enterpriseUsers}
                onChange={(e) =>
                  setEnterpriseSizing({
                    enterpriseUsers: e.target.value.replace(/\D/g, ""),
                  })
                }
                placeholder="Ej. 8"
                autoComplete="off"
                disabled={submitting}
                required
              />
              <span className="hint">
                Incluidos: {quote.includedUsers}. Cada paquete de 5 por encima: +
                {formatARS(ADDON_MONTHLY_ARS)}.
              </span>
            </div>
          </div>
        </div>
      ) : null}

      <div className="billing-summary">
        <div className="billing-summary-row">
          <span>Plan</span>
          <strong>{plan.name}</strong>
        </div>
        <div className="billing-summary-row">
          <span>{moduleNames.length === 1 ? "Módulo" : "Módulos"}</span>
          <strong>{moduleNames.join(", ") || "—"}</strong>
        </div>
        {isEnterprise ? (
          <>
            <div className="billing-summary-row">
              <span>Sucursales</span>
              <strong>{form.enterpriseSucursales || "—"}</strong>
            </div>
            <div className="billing-summary-row">
              <span>Usuarios</span>
              <strong>{form.enterpriseUsers || "—"}</strong>
            </div>
            <div className="billing-summary-row">
              <span>Usuarios incluidos</span>
              <strong>
                {quote.includedUsers}
                {quote.extraModules > 0
                  ? ` (5 + ${quote.extraModules * 2})`
                  : ""}
              </strong>
            </div>
          </>
        ) : null}
        <div className="billing-summary-row">
          <span>Sitio comercial</span>
          <strong>{form.website === true ? "Sí" : "No"}</strong>
        </div>
        <div className="billing-summary-row">
          <span>Ciclo</span>
          <strong>{form.ciclo === "annual" ? "Anual" : "Mensual"}</strong>
        </div>
        <div className="billing-summary-row">
          <span>Prueba</span>
          <strong>{TRIAL_DAYS} días desde la creación de la org</strong>
        </div>
        <div className="billing-summary-row">
          <span>Inicio de facturación</span>
          <strong>{formatDateAR(billingStarts)}</strong>
        </div>
        {quote.lines.map((line) => (
          <div className="billing-summary-row" key={line.label}>
            <span>{line.label}</span>
            <strong>{formatARS(line.amount)}</strong>
          </div>
        ))}
        <div className="billing-summary-row">
          <span>Precio de lista</span>
          <strong>
            {form.ciclo === "annual"
              ? `${formatARS(listAnnual)} / año`
              : `${formatARS(listMonthly)} / mes`}
          </strong>
        </div>
        {form.ciclo === "annual" ? (
          <div className="billing-summary-row">
            <span>Anual</span>
            <strong>11 meses (1 mes gratis)</strong>
          </div>
        ) : null}

        <div className="billing-discounts">
          <div className="billing-discounts-label">Descuentos</div>
          <div className="billing-summary-row is-discount">
            <span>
              Descuento {LAUNCH_DISCOUNT_PERCENT}% · primeros{" "}
              {LAUNCH_DISCOUNT_MONTHS} meses
            </span>
            <strong>−{formatARS(launchDiscountAmount)}</strong>
          </div>
          {submitted && form.discountCode.trim() ? (
            <div className="billing-summary-row is-discount">
              <span>Código {form.discountCode.trim()}</span>
              <strong>—</strong>
            </div>
          ) : null}
          {!submitted ? (
            <div className="billing-promo-slot">
              {showDiscountField ? (
                <div className="field billing-promo-field">
                  <label htmlFor="discountCode">Código de descuento</label>
                  <input
                    id="discountCode"
                    type="text"
                    value={form.discountCode}
                    onChange={(e) => setDiscountCode(e.target.value)}
                    placeholder="Ingresá tu código"
                    autoComplete="off"
                    disabled={submitting}
                    autoFocus
                  />
                </div>
              ) : (
                <button
                  type="button"
                  className="discount-code-link"
                  onClick={() => setShowDiscountField(true)}
                  disabled={submitting}
                >
                  + Agregar código de descuento
                </button>
              )}
            </div>
          ) : null}
        </div>

        <div className="billing-summary-row is-total">
          <span>Primer cobro (después de la prueba)</span>
          <strong>{formatARS(firstCharge ?? 0)}</strong>
        </div>
        {form.ciclo === "monthly" ? (
          <p className="muted" style={{ fontSize: "0.8rem", margin: 0 }}>
            Luego de {LAUNCH_DISCOUNT_MONTHS} meses: {formatARS(listMonthly)} / mes.
          </p>
        ) : (
          <p className="muted" style={{ fontSize: "0.8rem", margin: 0 }}>
            El {LAUNCH_DISCOUNT_PERCENT}% se aplica sobre el equivalente a los
            primeros {LAUNCH_DISCOUNT_MONTHS} meses del anual.
          </p>
        )}
      </div>

      {submitted ? (
        <>
          <p className="hint" style={{ marginTop: "1rem" }}>
            {INACTIVITY_NOTE}
          </p>
          <div className="onboard-actions" style={{ marginTop: "1.5rem" }}>
            <button className="btn btn-secondary" type="button" onClick={onReset}>
              Nuevo pedido
            </button>
            <Link className="btn btn-primary" href="/">
              Volver al inicio
            </Link>
          </div>
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit();
          }}
        >
          <p className="hint" style={{ marginTop: "1rem" }}>
            {INACTIVITY_NOTE}
          </p>

          {error && <p className="login-error">{error}</p>}

          <div className="onboard-actions">
            <button
              className="btn btn-secondary"
              type="button"
              onClick={onBack}
              disabled={submitting}
            >
              ← Volver
            </button>
            <button
              className="btn btn-primary"
              type="submit"
              disabled={
                submitting ||
                (isEnterprise &&
                  (enterpriseSucursales < minSucursales ||
                    enterpriseUsers < minUsers))
              }
            >
              {submitting ? "Enviando…" : "Confirmar alta →"}
            </button>
          </div>
        </form>
      )}
    </>
  );
}
