// Exports business data from the reference Odoo (read-only) to the private folder data/odoo/export/.
//   node scripts/odoo-export.mjs
// Personal data is never exported: identity numbers, private contact data, birth/family/medical data,
// personal bank accounts and similar fields are removed by name before anything is written.
import { writeFileSync, mkdirSync } from "node:fs";
import { odooSession } from "./odoo-client.mjs";

const MODELS = [
  "res.company", "res.partner", "res.partner.category", "res.partner.industry", "res.bank",
  "product.category", "product.template", "product.product", "product.attribute", "uom.uom", "product.supplierinfo", "product.pricelist", "product.pricelist.item",
  "l10n_id_efaktur_coretax.product.code", "l10n_id_efaktur_coretax.uom.code",
  "account.account", "account.journal", "account.tax", "account.tax.group", "account.payment.term", "account.payment.term.line",
  "account.move", "account.move.line", "account.payment", "account.bank.statement.line", "account.analytic.plan", "account.analytic.account",
  "account_followup.followup.line", "account.reconcile.model", "account.incoterms",
  "purchase.order", "purchase.order.line",
  "stock.warehouse", "stock.location", "stock.route", "stock.rule", "stock.picking.type", "stock.picking", "stock.move", "stock.quant", "stock.lot", "stock.warehouse.orderpoint",
  "hr.department", "hr.work.location", "hr.contract.type", "hr.departure.reason", "hr.employee", "hr.skill.type", "hr.skill", "hr.skill.level", "hr.employee.skill",
  "hr.expense", "product.value",
  "cash.advance", "cash.settlement", "cash.settlement.line",
  "crm.team", "mail.activity.plan", "mail.activity.plan.template",
];
// Field names that may hold personal data. Removed for every model.
const PII = /^(identification_id|ssnid|sinid|passport_id|private_.*|bank_account_id|acc_number|acc_holder_name|birthday|place_of_birth|country_of_birth|marital|children|spouse_.*|emergency_.*|gender|sex|km_home_work|visa_.*|permit_.*|pin|barcode_employee|religion|blood.*|study_.*|certificate|l10n_id_.*nik.*|employee_bank_.*|signature|image_.*|avatar_.*|password|api_key.*|totp.*|mobile_phone|l10n_id_buyer_document_number|ocn_token)$/;
// Per-model extras: an employee badge barcode identifies a person.
const PII_BY_MODEL = { "hr.employee": /^barcode$/ };
const SKIP_TYPES = new Set(["binary", "html", "properties", "properties_definition", "json"]);

const o = await odooSession();
const companies = Object.keys(o.info.user_companies?.allowed_companies ?? {}).map(Number);
const ctx = { allowed_company_ids: companies, active_test: false, lang: "en_US" };
mkdirSync("data/odoo/export", { recursive: true });
const summary = [];
for (const model of MODELS) {
  try {
    const meta = await o.call(model, "fields_get", [], { attributes: ["type", "store", "string", "relation"], context: ctx });
    const fields = Object.entries(meta)
      .filter(([name, f]) => f.store !== false && !SKIP_TYPES.has(f.type) && f.type !== "one2many" && !PII.test(name) && !PII_BY_MODEL[model]?.test(name) && !name.startsWith("message_") && !name.startsWith("activity_") && !["website_message_ids", "__last_update"].includes(name))
      .map(([name]) => name);
    const rows = [];
    for (let offset = 0; ; offset += 500) {
      const batch = await o.call(model, "search_read", [[]], { fields, offset, limit: 500, order: "id", context: ctx });
      rows.push(...batch);
      if (batch.length < 500) break;
    }
    writeFileSync(`data/odoo/export/${model}.json`, JSON.stringify({ model, fields: Object.fromEntries(fields.map((f) => [f, meta[f].type])), rows }));
    summary.push({ model, rows: rows.length, fields: fields.length });
  } catch (e) {
    summary.push({ model, error: String(e.message).slice(0, 140) });
  }
}
writeFileSync("data/odoo/export/_summary.json", JSON.stringify({ at: new Date().toISOString(), summary }, null, 1));
console.log(summary.map((s) => `${s.model.padEnd(38)} ${s.error ? "ERROR " + s.error : `${s.rows} baris, ${s.fields} kolom`}`).join("\n"));
