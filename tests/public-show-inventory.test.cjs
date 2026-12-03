const {test, after} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const Module = require("node:module");

const previousLoader = require.extensions[".ts"];
require.extensions[".ts"] = (mod, file) => {
  const {outputText} = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions:{module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2020},
  });
  mod._compile(outputText, file);
};
const originalLoad = Module._load;
Module._load = function(name, ...args) {
  return name === "server-only" ? {} : originalLoad.call(this, name, ...args);
};
const {GET} = require("../app/api/public/show-inventory/route.ts");
Module._load = originalLoad;
if (previousLoader) require.extensions[".ts"] = previousLoader;
else delete require.extensions[".ts"];

const originalFetch = global.fetch;
const originalEnv = {SUPABASE_URL:process.env.SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY:process.env.SUPABASE_SERVICE_ROLE_KEY};
process.env.SUPABASE_URL = "https://inventory.synthetic.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = "fixture";
after(() => {
  global.fetch = originalFetch;
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

function mockDb(failedTable) {
  const show_id = "fixture-show";
  const rows = {
    managed_shows:[{id:show_id, artist:"Fixture", title:"Fixture", show_date:"2030-01-01", venue_id:"ccc",status:"announced",prices:{}}],
    ticket_sales:[{show_id, seats:["A01"]}],
    extra_payment_orders:[{show_id,status:"paid",seats:["A01","A02"]},{show_id,status:"pending",seats:["A03"]}],
    extra_show_blocked_seats:[{show_id, seat_id:"A04"}],
    venue_seat_rows:[],
  };
  global.fetch = async input => {
    const url = new URL(input);
    assert.equal(url.origin, "https://inventory.synthetic.invalid");
    const table = url.pathname.split("/").pop();
    if (table === failedTable) return Response.json({}, {status:503});
    assert.ok(rows[table]);
    if (table === "extra_payment_orders") {
      assert.match(url.searchParams.get("or"), /status\.eq\.pending,expires_at\.gt\./);
    }
    const offset = Number(url.searchParams.get("offset"));
    return Response.json(rows[table].slice(offset, offset + 1));
  };
}

test("inventory pages through capped results, deduplicates seats and subtracts live holds", async () => {
  mockDb();
  const response = await GET();
  assert.equal(response.status, 200);
  const show = (await response.json()).inventory.find(s => s.showId === "fixture-show");
  assert.equal(show.sold, 2);
  assert.deepEqual(show.heldSeats, ["A03"]);
  assert.equal(show.remaining, show.capacity - 4);
  assert.equal(show.soldOut, false);
});

test("an unreadable seat source cannot return bookable inventory", async () => {
  for (const table of ["extra_payment_orders", "ticket_sales", "extra_show_blocked_seats", "venue_seat_rows"]) {
    mockDb(table);
    const response = await GET();
    assert.equal(response.status, 503);
    assert.equal((await response.json()).available, false);
  }
});
