// Read-only Odoo client (JSON-RPC over the web session). Used only to inventory and export data
// from the reference Odoo instance; it never calls write/create/unlink or any action method.
// Credentials come from ODOO_URL/ODOO_LOGIN/ODOO_PASSWORD or the private file data/odoo/access.json.
import { readFileSync, existsSync } from "node:fs";

const READ_METHODS = new Set(["search_read", "search_count", "read", "fields_get", "read_group", "search", "name_search", "load_menus", "web_search_read"]);

export async function odooSession() {
  const file = existsSync("data/odoo/access.json") ? JSON.parse(readFileSync("data/odoo/access.json", "utf8")) : {};
  const url = process.env.ODOO_URL || file.url, login = process.env.ODOO_LOGIN || file.login, password = process.env.ODOO_PASSWORD || file.password;
  if (!url || !login || !password) throw new Error("Kredensial Odoo tidak tersedia.");
  const jar = new Map();
  const keep = (r) => { for (const c of r.headers.getSetCookie?.() ?? []) { const [kv] = c.split(";"); const i = kv.indexOf("="); jar.set(kv.slice(0, i), kv.slice(i + 1)); } };
  const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
  const page = await fetch(url + "/web/login", { redirect: "manual" });
  keep(page);
  const html = await page.text();
  const csrf = html.match(/name="csrf_token"\s+value="([^"]+)"/)?.[1];
  if (!csrf) throw new Error("Token CSRF login Odoo tidak ditemukan.");
  const body = new URLSearchParams({ csrf_token: csrf, login, password, redirect: "" });
  const res = await fetch(url + "/web/login", { method: "POST", redirect: "manual", headers: { "Content-Type": "application/x-www-form-urlencoded", cookie: cookie() }, body });
  keep(res);
  let id = 0;
  const rpc = async (path, params) => {
    const r = await fetch(url + path, { method: "POST", headers: { "Content-Type": "application/json", cookie: cookie() }, body: JSON.stringify({ jsonrpc: "2.0", method: "call", id: ++id, params }) });
    keep(r);
    const j = await r.json();
    if (j.error) throw new Error(`${path}: ${j.error.data?.message ?? j.error.message}`);
    return j.result;
  };
  const info = await rpc("/web/session/get_session_info", {});
  if (!info?.uid) throw new Error("Login Odoo gagal.");
  const call = (model, method, args = [], kwargs = {}) => {
    if (!READ_METHODS.has(method)) throw new Error(`Metode ${method} diblokir: klien ini hanya membaca.`);
    return rpc("/web/dataset/call_kw", { model, method, args, kwargs: { context: { lang: "id_ID", active_test: false }, ...kwargs } });
  };
  return { url, info, call, rpc };
}
