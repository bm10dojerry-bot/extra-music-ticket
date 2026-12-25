"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),ts=require("typescript");
const src=fs.readFileSync("lib/venues.ts","utf8"),mod={exports:{}};
new Function("module","exports","require",ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(mod,mod.exports,require);
const {seatsFor,rowCountsFor,validShowRows}=mod.exports;
test("layout overrides are isolated by show and preserve fare zones",()=>{
 const old=seatsFor("ccc"),other=seatsFor("ccc",{},"other-show");
 const rows=rowCountsFor(old);rows.A=40;rows.I=30;rows.H=0;
 const next=seatsFor("ccc",{},"khac-viet-2612",rows);
 assert.equal(next.length,440);assert.equal(next.find(s=>s.id==="A40").zone,"A");assert.equal(next.some(s=>s.id==="A41"),false);
 assert.equal(next.find(s=>s.id==="I30").zone,"D");assert.equal(next.some(s=>s.row==="H"),false);
 assert.deepEqual(seatsFor("ccc",{},"other-show"),other);assert.equal(other.length,500);
 for(const s of next)assert.equal(s.zone,old.find(x=>x.id===s.id)?.zone||"D");
 assert.equal(new Set(next.map(s=>s.id)).size,next.length);
 assert.ok(next.every(s=>s.x>=0&&s.x<=100&&s.y>=0&&s.y<=100));
});
test("old layouts do not change and valid IDs support Laocai, single seats and removal",()=>{
 for(const v of ["ccc","the-bell","laocai","moana"]){
  const seats=seatsFor(v),rows=rowCountsFor(seats);
  assert.deepEqual(seatsFor(v,{},"show",rows),seats);
  rows.A=1;rows.B=0;
  const next=seatsFor(v,{},"show",rows);
  assert.ok(next.some(s=>s.id==="A01"));assert.ok(!next.some(s=>s.row==="B"));assert.ok(next.every(s=>Number.isFinite(s.x)&&Number.isFinite(s.y)));
 }
 assert.equal(seatsFor("ccc",{},"dinh-dung-2811").length,550);
 assert.equal(validShowRows({A:0}),false);assert.equal(validShowRows({A:81}),false);assert.equal(validShowRows({P:10}),false);assert.equal(validShowRows({A:1,B:0}),true);
});
