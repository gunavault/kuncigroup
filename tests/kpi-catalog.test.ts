import test from "node:test";
import assert from "node:assert/strict";
import { kpiCatalog, kpiScore, meetsMinimum, predicate, divisionScore, kpisForModule, kpiByCode } from "../src/lib/kpi-catalog";

test("the master KPI catalogue has 27 indicators and every division weighs 100%", () => {
  assert.equal(kpiCatalog.length, 27);
  assert.equal(new Set(kpiCatalog.map((k) => k.code)).size, 27);
  for (const d of ["CLEANING", "SECURITY", "CATERING", "MANAGEMENT"]) assert.equal(kpiCatalog.filter((k) => k.division === d).reduce((s, k) => s + k.weight, 0), 100, d);
  assert.deepEqual(["CLEANING", "SECURITY", "CATERING", "MANAGEMENT"].map((d) => kpiCatalog.filter((k) => k.division === d).length), [7, 7, 7, 6]);
  for (const k of kpiCatalog) {
    assert.ok(k.modules.length > 0, `${k.code} appears on at least one module dashboard`);
    if (k.polarity === "HIGHER") assert.ok(k.targetIdeal >= k.targetMin, k.code);
    if (k.polarity === "LOWER") assert.ok(k.targetIdeal <= k.targetMin, k.code);
  }
  for (const m of ["sales", "purchase", "inventory", "accounting", "employees", "attendances", "shifts", "quality", "maintenance", "pos", "manufacturing", "project", "timesheets", "expenses", "payments"]) assert.ok(kpisForModule(m).length > 0, m);
  assert.equal(kpisForModule("dashboards").length, 27);
});

test("scores follow the master document: higher, lower, zero tolerance, cost variance and the management cap", () => {
  const cln01 = kpiByCode.get("CLN-01")!, cln03 = kpiByCode.get("CLN-03")!, sec01 = kpiByCode.get("SEC-01")!, cln04 = kpiByCode.get("CLN-04")!, mgt06 = kpiByCode.get("MGT-06")!;
  assert.equal(kpiScore(cln01, 92), 95.83, "92 ÷ 96");
  assert.equal(kpiScore(cln01, 100), 100, "capped at 100% by default");
  assert.equal(kpiScore(cln01, 100, 110), 104.17, "policy cap 110%");
  assert.equal(kpiScore(cln01, 120, 150), 120, "the cap never exceeds 120%");
  assert.equal(kpiScore(cln03, 20), 50, "10 ÷ 20 minutes");
  assert.equal(kpiScore(cln03, 8), 100);
  assert.equal(kpiScore(mgt06, 28), 75, "21 ÷ 28 days");
  assert.equal(kpiScore(sec01, 0), 100);
  assert.equal(kpiScore(sec01, 1), 0);
  assert.equal(kpiScore(sec01, 3), 0);
  assert.equal(kpiScore(cln04, 0), 100, "on budget");
  assert.equal(kpiScore(cln04, -10), 100, "under budget");
  assert.equal(kpiScore(cln04, 5), 95.24, "5% over budget: 100 ÷ 105");
  assert.equal(kpiScore(cln01, null), null, "no realization, no score");
  assert.deepEqual(
    [meetsMinimum(cln01, 90), meetsMinimum(cln01, 89.9), meetsMinimum(cln03, 20), meetsMinimum(cln03, 21), meetsMinimum(sec01, 0), meetsMinimum(sec01, 1)],
    [true, false, true, false, true, false],
  );
  assert.deepEqual(
    [predicate(95), predicate(94.99), predicate(85), predicate(75), predicate(74.9), predicate(null)],
    ["Sangat Baik (Exceeds)", "Baik (Meets)", "Baik (Meets)", "Perlu Perbaikan", "Kurang (Evaluasi Ketat)", null],
  );
});

test("division score uses only indicators with a realization and reports the weight covered", () => {
  assert.deepEqual(divisionScore([{ weight: 25, score: 100 }, { weight: 15, score: 80 }, { weight: 60, score: null }]), { score: 92.5, coverage: 40, complete: false, predicate: "Baik (Meets)" });
  assert.deepEqual(divisionScore([{ weight: 50, score: null }, { weight: 50, score: null }]), { score: null, coverage: 0, complete: false, predicate: null });
  assert.equal(divisionScore([{ weight: 60, score: 100 }, { weight: 40, score: 0 }]).score, 60);
});
