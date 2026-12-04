const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");

const filename = path.resolve(__dirname, "../src/collection/table-catalog.service.ts");
const compiled = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, experimentalDecorators: true },
}).outputText;
const fixtureModule = new Module(filename, module);
fixtureModule.filename = filename;
fixtureModule.paths = Module._nodeModulePaths(path.dirname(filename));
fixtureModule._compile(compiled, filename);
const { TableCatalogService } = fixtureModule.exports;

async function main() {
  const table = { id: 1, name: "tblMBuyer", kind: "table", schemaName: "dbo",
    databaseName: "ksbcimdb", createdAt: "2009-01-01 00:00:00.000", columns: ["BuyerCode", "BuyerName"] };
  const draft = { factories: [], divisions: [7], roles: [], reason: "Buyer master; factory usage unknown." };
  const items = new Map();
  const actions = [];
  let modelCalls = 0;
  let malformed = true;
  const query = (strings, ...values) => {
    const statement = strings.join("?");
    if (statement.includes("FROM dbo.factories")) return { recordset: [{ id: 2, code: "KSB", name: "KSB" }] };
    if (statement.includes("FROM dbo.divisions")) return { recordset: [{ id: 7, code: "FINANCE", name: "Finance" }] };
    if (statement.includes("FROM dbo.roles")) return { recordset: [{ id: 4, code: "division_viewer", name: "Division viewer" }] };
    if (statement.includes("FROM dbo.audit_log")) return { recordset: [] };
    if (/SELECT object_key/.test(statement)) return { recordset: [...items.values()] };
    if (statement.includes("INSERT INTO dbo.it_catalog_classifications")) {
      const [key, runId, data] = values;
      if (items.has(key)) return { rowsAffected: [0] };
      items.set(key, { object_key: key, draft_run_id: runId, draft: data, reviewed: null, version: 1 });
      return { rowsAffected: [1] };
    }
    if (statement.includes("UPDATE dbo.it_catalog_classifications")) {
      const [data, , key, version] = values;
      const stored = items.get(key);
      if (!stored || stored.version !== version) return { recordset: [] };
      stored.reviewed = data;
      stored.version++;
      return { recordset: [{ draft_run_id: stored.draft_run_id }] };
    }
    if (statement.includes("INSERT INTO dbo.audit_log")) {
      actions.push(/'completed'/.test(statement) ? "completed" : /'reviewed'/.test(statement) ? "reviewed" : values[2]);
      return { rowsAffected: [1] };
    }
    throw new Error("Unexpected test query: " + statement);
  };
  const connection = { request: () => ({ query }) };
  const service = new TableCatalogService({
    jarvis: Promise.resolve(connection),
    listKsbCollectionObjects: async () => [table],
    ksbCatalogColumns: async ids => { assert.deepEqual(ids, [1]); return [table]; },
    transaction: callback => callback(connection),
  }, { get: () => undefined });
  const originalFetch = global.fetch;
  global.fetch = async (url, options) => {
    modelCalls++;
    const run = new URL(url).pathname.split("/").pop();
    const input = service.source(run, options.headers.Authorization);
    assert.deepEqual(input.tables[0].columns, ["BuyerCode", "BuyerName"]);
    assert.equal(input.tables[0].database, "ksbcimdb");
    assert.deepEqual(input.roles.map(role => role.code), ["division_viewer"]);
    assert.throws(() => service.source(run, options.headers.Authorization));
    return { ok: true, json: async () => ({ items: [
      { index: 0, ...draft, roles: malformed ? [999] : draft.roles },
    ] }) };
  };
  try {
    const key = (await service.list()).items[0].key;
    await assert.rejects(service.classify([key], 1), error => error.getStatus() === 503);
    assert.equal(items.size, 0);
    malformed = false;
    const batch = await service.classify([key], 1);
    assert.equal(batch.saved, 1);
    assert.equal((await service.list()).items[0].runId, batch.runId);
    assert.deepEqual((await service.list()).items[0].draft, draft);
    const oldDraft = { factories: [], divisions: [7], reason: draft.reason };
    items.get(key).draft = JSON.stringify(oldDraft);
    assert.deepEqual((await service.list()).items[0].draft, draft);
    const reviewed = { factories: [2], divisions: [7], roles: [4], reason: "Confirmed on pilot." };
    await assert.rejects(service.review(key, 1, { ...reviewed, roles: [999] }, 1), error => error.getStatus() === 400);
    await service.review(key, 1, reviewed, 1);
    await assert.rejects(service.review(key, 1, reviewed, 1), error => error.getStatus() === 409);
    assert.equal((await service.classify([key], 1)).saved, 0);
    assert.equal(modelCalls, 2);
    assert.deepEqual((await service.list()).items[0].reviewed, reviewed);
    assert.deepEqual((await service.list()).items[0].draft, draft);
    assert.deepEqual(actions, ["started", "failed", "started", "completed", "reviewed"]);
    console.log("Catalog smoke passed: rejects invalid AI output, saves drafts and edits, and preserves reviews on rerun.");
  } finally { global.fetch = originalFetch; }
}

main().catch(error => { console.error(error); process.exitCode = 1; });

