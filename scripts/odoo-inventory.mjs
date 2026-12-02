// Inventories the reference Odoo (read-only): installed modules, the menu tree, and record counts
// per business model per company. Output goes to the private folder data/odoo/ (git-ignored).
//   node scripts/odoo-inventory.mjs
import { writeFileSync, mkdirSync } from "node:fs";
import { odooSession } from "./odoo-client.mjs";

const o = await odooSession();
mkdirSync("data/odoo", { recursive: true });
const modules = await o.call("ir.module.module", "search_read", [[["state", "=", "installed"]]], { fields: ["name", "shortdesc", "application", "category_id", "author"], order: "application desc, name" });
const menus = await o.call("ir.ui.menu", "search_read", [[]], { fields: ["name", "complete_name", "parent_id", "action", "sequence", "web_icon"], order: "parent_path, sequence" });
const models = await o.call("ir.model", "search_read", [[["transient", "=", false]]], { fields: ["model", "name", "modules"], order: "model" });
const companies = await o.call("res.company", "search_read", [[]], { fields: ["name", "vat", "currency_id"] });
const skip = /^(ir\.|base\.|bus\.|mail\.(message|notification|followers|tracking|activity\.type|alias|mail|template|render)|res\.(lang|country|currency|groups|users\.(log|settings|apikeys))|web_|digest|iap\.|auth_|report\.|spreadsheet\.|html_editor|knowledge\.|website|portal\.|onboarding|uom\.category|decimal\.precision|barcode\.nomenclature|resource\.calendar\.attendance)/;
const counts = [];
for (const m of models) {
  if (skip.test(m.model)) continue;
  try {
    const total = await o.call(m.model, "search_count", [[]]);
    if (!total) continue;
    let perCompany = null;
    try {
      const groups = await o.call(m.model, "read_group", [[], ["company_id"], ["company_id"]], { lazy: false });
      perCompany = Object.fromEntries(groups.map((g) => [g.company_id ? g.company_id[1] : "(tanpa perusahaan)", g.__count]));
    } catch {}
    counts.push({ model: m.model, name: m.name, modules: m.modules, total, perCompany });
  } catch (e) {
    counts.push({ model: m.model, name: m.name, error: String(e.message).slice(0, 120) });
  }
}
const out = { at: new Date().toISOString(), server: o.info.server_version, db: o.info.db, companies, modules, menus, counts };
writeFileSync("data/odoo/inventory.json", JSON.stringify(out, null, 1));
console.log(JSON.stringify({ modules: modules.length, applications: modules.filter((m) => m.application).map((m) => m.name), menus: menus.length, modelsWithData: counts.filter((c) => c.total).length, errors: counts.filter((c) => c.error).length }, null, 1));
