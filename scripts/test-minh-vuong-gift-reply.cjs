const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

// Exercise the same TypeScript planner as both Messenger workers, without a live inbox or database.
const loaded = new Map();
function load(name) {
  if (loaded.has(name)) return loaded.get(name);
  const file = path.join(__dirname, "../lib", name + ".ts");
  const source = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const mod = { exports: {} };
  new Function("require", "module", "exports", source)(load, mod, mod.exports);
  loaded.set(name, mod.exports);
  return mod.exports;
}
const { planMinhVuongGift, giftLandingPage } = load("./minh-vuong-gift-reply");
const show = "minh-vuong-0512";
const customer = body => ({ sender: "customer", body });
const ai = body => ({ sender: "staff", staff_name: "EXTRA AI", body });
const seats = ["G16", "G17", "G18", "G40", "G41", "H16"];
function plan(body, history = [], options = {}) {
  return planMinhVuongGift(body, [...history, customer(body)], options.show ?? show, {
    getFreeSeats: options.inventory ?? (async () => seats),
    now: options.now ?? Date.parse("2026-12-03T18:33:00+07:00"),
  });
}
const selected = "Đặt giúp mình 2 vé 99k ghế G16 và G17";
const details = "Họ tên: Nguyễn Minh An; SĐT: 0900000000; Email: khach@example.com";

test("the named gift and common price forms reach the verified show, ordinary tickets do not", async () => {
  for (const question of ["Vé quà tặng của Minh Vương còn không?", "vé 99k còn không?", "vé 99.000đ còn không?", "vé Giai Điệu ưu đãi bao nhiêu?"]) {
    const result = await plan(question);
    assert.match(result?.body ?? "", /99\.000đ/, question);
    assert.equal(result.checkout, undefined);
  }
  assert.equal(await plan("vé Giai Điệu giá bao nhiêu?"), null);
  assert.equal(await plan("Cho mình đặt hai vé 199.000đ"), null);
  assert.equal(await plan("Cho mình đặt vé thường G16"), null);
});

test("gift link is the published URL; no unconditional availability claim", async () => {
  const result = await plan("Cho mình xin link vé 99k");
  assert.ok(result.body.includes(giftLandingPage));
  for (const inventory of [async () => [], async () => { throw Error("offline"); }]) {
    const reply = await plan("Còn vé 99k không?", [], { inventory });
    assert.doesNotMatch(reply.body, /hiện còn ghế|ghế đề xuất/i);
    assert.equal(reply.checkout, undefined);
  }
});

test("specific offer stays with its own show and closes after the event", async () => {
  const different = await plan("Khắc Việt có vé 99k không?", [], { show: "khac-viet-2612" });
  assert.equal(different.checkout, undefined);
  assert.doesNotMatch(different.body, /hiện còn ghế/);
  const ended = await plan("Xin link vé 99k", [], { now: Date.parse("2026-12-06T06:00:00+07:00") });
  assert.doesNotMatch(ended.body, /https?:|hiện còn ghế/);
});

test("customer can book two selected seats after supplying the requested contact fields", async () => {
  const first = await plan(selected);
  assert.match(first.body, /G16.*G17/);
  assert.match(first.body, /198\.000/);
  for (const field of ["họ tên", "số điện thoại", "email"]) assert.ok(first.body.includes(field));
  const history = [customer(selected), ai(first.body)];
  assert.deepEqual((await plan(details, history)).checkout, {
    seats: ["G16", "G17"], name: "Nguyễn Minh An", phone: "0900000000", email: "khach@example.com",
  });
  assert.deepEqual((await plan(details.replace("khach@", "g18@"), history)).checkout?.seats, ["G16", "G17"]);
  const nowTaken = await plan(details, history, { inventory: async () => ["G17"] });
  assert.equal(nowTaken.checkout, undefined);
  assert.match(nowTaken.body, /giữ|mua|trống/);
  assert.equal((await plan("Khoan đặt vé nhé. " + details, history))?.checkout, undefined);
});

test("never offer just the two endpoints of a customer's three-seat range", async () => {
  const reply = await plan("Mình muốn đặt vé 99k ghế G16–G18");
  assert.ok(reply.body);
  if (reply.body.includes("Ghế đề xuất:")) {
    assert.match(reply.body, /G16, G17, G18/);
    assert.match(reply.body, /297\.000/);
  }
});

test("inventory bounds, group limit, aisle, human and normal fare handoffs", async () => {
  for (const q of ["Đặt vé 99k G15", "Đặt giúp 6 vé 99k"]) {
    const r = await plan(q);
    assert.equal(r.checkout, undefined);
    assert.doesNotMatch(r.body, /Ghế đề xuất:/);
  }
  const acrossAisle = await plan("Đặt giúp tôi 2 vé 99k", [], { inventory: async () => ["G40", "G41"] });
  assert.doesNotMatch(acrossAisle.body, /Ghế đề xuất:/);
  const selectedReply = await plan(selected);
  const history = [customer(selected), ai(selectedReply.body)];
  assert.equal(await plan("Đổi sang vé thường", history), null);
  assert.equal(await plan("Đồng ý", [...history, {sender: "staff", staff_name: "Trang", body: "Em đang kiểm tra thông tin."}]), null);
});

test("gift contact replies accept labeled sentences and an unambiguous name/phone/email triplet", async () => {
  const history = [customer(selected), ai((await plan(selected)).body)];
  for (const text of [
    "Họ tên: Nguyễn Minh An. Số điện thoại: 090.000.0000. Email: khach.thu@example.com",
    "Nguyễn Minh An, 090.000.0000, khach.thu@example.com",
    "Nguyễn Minh An 090.000.0000 khach.thu@example.com",
    "khach.thu@example.com | Nguyễn Minh An | 090.000.0000",
  ]) {
    assert.deepEqual((await plan(text, history)).checkout, {
      seats: ["G16","G17"], name:"Nguyễn Minh An",phone:"090.000.0000",email:"khach.thu@example.com",
    }, text);
  }
  for (const text of [
    "Nguyễn Minh An hoặc Nguyễn Văn Bình, 090.000.0000, khach.thu@example.com",
    "Nguyễn Minh An, 0900000000, 0911111111, khach.thu@example.com",
    "Nguyễn Minh An, 0900000000, khach.thu@example.com, khac@example.org",
    "Em đang hỏi giá, 0900000000, khach.thu@example.com",
  ]) assert.equal((await plan(text, history))?.checkout, undefined, text);
});
