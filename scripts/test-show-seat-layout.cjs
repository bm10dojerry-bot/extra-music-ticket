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
 assert.equal(validShowRows({A:0}),false);assert.equal(validShowRows({A:85}),false);assert.equal(validShowRows({P:10}),false);assert.equal(validShowRows({A:1,B:0}),true);
});

test("Khac Viet 500-seat balanced progressively wider arc with 84 back-row seats",()=>{
 const rows={A:44,B:44,C:48,D:52,E:72,F:76,G:80,H:84};
 const seats=seatsFor("ccc",{},"khac-viet-2612",rows);
 assert.equal(validShowRows(rows),true);
 assert.equal(seats.length,500);assert.equal(new Set(seats.map(s=>s.id)).size,500);
 const widths=[];
 for(const [row,count] of Object.entries(rows)){
  const ss=seats.filter(s=>s.row===row);
  assert.equal(ss.length,count);assert.equal(ss.filter(s=>s.y<=43).length,count/2);assert.equal(ss.filter(s=>s.y>=57).length,count/2);
  assert.ok(ss.every(s=>s.y>=7&&s.y<=93));
  widths.push(Math.max(...ss.map(s=>s.y))-Math.min(...ss.map(s=>s.y)));
 }
 for(let i=4;i<widths.length;i++)assert.ok(widths[i]>widths[i-1]);
 assert.ok(seats.some(s=>s.id==="H84"&&s.zone==="D"));
 assert.equal(seatsFor("ccc",{},"other-show").length,500);
});
