import { describe, expect, it } from "vitest";
import {
  commercialQuote,
  defaultEnterpriseSizing,
  includedUsersForModules,
} from "./commercial-pricing";

describe("commercialQuote", () => {
  it("prices Básico and Pro, and adds the website on top", () => {
    expect(
      commercialQuote({
        planId: "basico",
        moduleCount: 1,
        website: false,
        sucursales: 1,
        users: 5,
      }).monthly,
    ).toBe(55_000);
    expect(
      commercialQuote({
        planId: "pro",
        moduleCount: 1,
        website: false,
        sucursales: 1,
        users: 5,
      }).monthly,
    ).toBe(70_000);
    const withSite = commercialQuote({
      planId: "basico",
      moduleCount: 1,
      website: true,
      sucursales: 1,
      users: 5,
    });
    expect(withSite.monthly).toBe(85_000);
    expect(withSite.lines.map((line) => line.label)).toEqual([
      "Plan Básico",
      "Sitio comercial",
    ]);
  });

  it("charges each module after the first at 30.000 and adds 2 users", () => {
    expect(includedUsersForModules(3)).toBe(9);
    const quote = commercialQuote({
      planId: "enterprise",
      moduleCount: 3,
      website: false,
      sucursales: 1,
      users: 9,
    });
    expect(quote.extraModules).toBe(2);
    expect(quote.includedUsers).toBe(9);
    expect(quote.extraUserPacks).toBe(0);
    expect(quote.monthly).toBe(70_000 + 60_000);
  });

  it("charges an extra sucursal and a pack of 5 users", () => {
    const quote = commercialQuote({
      planId: "enterprise",
      moduleCount: 1,
      website: true,
      sucursales: 2,
      users: 6,
    });
    expect(quote.extraSucursales).toBe(1);
    expect(quote.extraUserPacks).toBe(1);
    expect(quote.monthly).toBe(70_000 + 30_000 + 30_000 + 30_000);
  });
});

describe("defaultEnterpriseSizing", () => {
  it("starts one sucursal and the included users when both answers are no", () => {
    expect(
      defaultEnterpriseSizing({
        moduleCount: 1,
        multiSucursal: false,
        moreThan5Users: false,
      }),
    ).toEqual({ sucursales: 1, users: 5 });
  });

  it("starts a second sucursal and at least 6 users when those answers are yes", () => {
    expect(
      defaultEnterpriseSizing({
        moduleCount: 1,
        multiSucursal: true,
        moreThan5Users: true,
      }),
    ).toEqual({ sucursales: 2, users: 6 });
    expect(
      defaultEnterpriseSizing({
        moduleCount: 3,
        multiSucursal: false,
        moreThan5Users: true,
      }).users,
    ).toBe(9);
  });
});
