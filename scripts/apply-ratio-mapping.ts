// Applies the automatic ratio account mapping (src/lib/ratio-mapping.ts suggestRatioMapping) to a company.
//   npx tsx scripts/apply-ratio-mapping.ts --company KBA [--apply] [--replace | --merge]
// Dry-run by default. An existing mapping set by Finance is kept unless --replace is given.
// --merge keeps every existing entry and only adds suggested accounts that are still missing (for example
// accounts activated later from the standard COA). It never removes an entry, leaves the review PENDING
// (automatic, not a Finance review) and refuses a mapping that Finance has verified.
import "dotenv/config";
import { Prisma } from "@prisma/client";
import { db } from "../src/lib/db";
import { ratioMappingFields, suggestRatioMapping } from "../src/lib/ratio-mapping";

const i = process.argv.indexOf("--company"), companyId = i > 0 ? process.argv[i + 1] : undefined;
if (!companyId) throw new Error("Wajib: --company");
const apply = process.argv.includes("--apply"), replace = process.argv.includes("--replace"), merge = process.argv.includes("--merge");
if (replace && merge) throw new Error("Pilih --replace atau --merge, tidak keduanya.");
const accounts = await db.account.findMany({ select: { id: true, code: true, name: true, category: true, isCash: true, active: true } });
const mapping = suggestRatioMapping(accounts);
const company = await db.company.findUniqueOrThrow({ where: { id: companyId } });
const settings = (company.settings ?? {}) as Record<string, unknown>;
const accounting = (settings.accounting ?? {}) as Record<string, unknown>;
const existing = accounting.ratios as Record<string, string[]> | undefined;
const code = (id: string) => accounts.find((a) => a.id === id)?.code ?? id;
const view = Object.fromEntries(ratioMappingFields.map((f) => [f.label, mapping[f.key].map(code).join(", ") || "(kosong)"]));
const hasExisting = existing && Object.values(existing).some((v) => Array.isArray(v) && v.length);
if (merge) {
  type Mapping = Record<string, string[]>;
  const combine = (current: Mapping) => {
    const ratios: Mapping = { ...current }, added: Mapping = {};
    for (const f of ratioMappingFields) {
      const have = Array.isArray(current[f.key]) ? current[f.key] : [];
      const extra = mapping[f.key].filter((id) => !have.includes(id));
      ratios[f.key] = [...have, ...extra];
      if (extra.length) added[f.key] = extra;
    }
    return { ratios, added };
  };
  const label = (key: string) => ratioMappingFields.find((f) => f.key === key)?.label ?? key;
  const show = (added: Mapping) => Object.fromEntries(Object.entries(added).map(([k, ids]) => [label(k), ids.map(code).join(", ")]));
  if (!hasExisting) throw new Error("--merge memerlukan pemetaan yang sudah ada; jalankan tanpa --merge untuk pemetaan pertama.");
  const status = ((accounting.ratioMappingReview ?? {}) as Record<string, unknown>).status;
  const plan = combine(existing!);
  if (status === "VERIFIED" || !apply || !Object.keys(plan.added).length) {
    const mode = status === "VERIFIED" ? "DITAHAN_PEMETAAN_TERVERIFIKASI" : !Object.keys(plan.added).length ? "TIDAK_ADA_TAMBAHAN" : "DRY_RUN_GABUNG";
    console.log(JSON.stringify({ mode, company: companyId, ditambahkan: show(plan.added) }, null, 2));
    process.exit(0);
  }
  const added = await db.$transaction(async (tx) => {
    // Re-read under a row lock so a concurrent settings change is neither lost nor overwritten.
    await tx.$queryRaw`SELECT id FROM companies WHERE id=${companyId} FOR UPDATE`;
    const current = await tx.company.findUniqueOrThrow({ where: { id: companyId } });
    const s = (current.settings ?? {}) as Record<string, unknown>, acc = (s.accounting ?? {}) as Record<string, unknown>;
    if (((acc.ratioMappingReview ?? {}) as Record<string, unknown>).status === "VERIFIED") throw new Error("Pemetaan sudah diverifikasi Finance; tidak digabung.");
    const result = combine((acc.ratios ?? {}) as Mapping);
    const review = { status: "PENDING", method: "suggestRatioMapping", mode: "merge", at: new Date().toISOString() };
    await tx.company.update({ where: { id: companyId }, data: { settings: { ...s, accounting: { ...acc, ratios: result.ratios, ratioMappingReview: review } } as Prisma.InputJsonValue } });
    await tx.auditEvent.create({ data: { companyId, action: "RATIO_MAPPING_AUTO", entityId: companyId, details: { rule: "suggestRatioMapping", mode: "merge", added: result.added } as Prisma.InputJsonValue } });
    return result.added;
  });
  console.log(JSON.stringify({ mode: "GABUNG_DITERAPKAN", company: companyId, ditambahkan: show(added) }, null, 2));
  await db.$disconnect();
  process.exit(0);
}
if (!apply || (hasExisting && !replace)) {
  console.log(JSON.stringify({ mode: apply ? "DITAHAN_ADA_PEMETAAN_FINANCE" : "DRY_RUN", company: companyId, usulan: view, existing: hasExisting ? "ada" : "belum ada" }, null, 2));
  process.exit(0);
}
await db.$transaction(async (tx) => {
  await tx.company.update({ where: { id: companyId }, data: { settings: { ...settings, accounting: { ...accounting, ratios: mapping, ratioMappingReview: { status: "PENDING", method: "suggestRatioMapping", at: new Date().toISOString() } } } as Prisma.InputJsonValue } });
  await tx.auditEvent.create({ data: { companyId, action: "RATIO_MAPPING_AUTO", entityId: companyId, details: { rule: "suggestRatioMapping", mapping, replaced: Boolean(hasExisting) } as Prisma.InputJsonValue } });
});
console.log(JSON.stringify({ mode: "APPLIED", company: companyId, pemetaan: view }, null, 2));
await db.$disconnect();
