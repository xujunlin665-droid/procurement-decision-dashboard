import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { compute, defaults, depreciation, contractAdjustment, parameters, readParameters, ranked } from "../costing/model.mjs";
const require = createRequire(import.meta.url);
const csv = require("../js/csv.js");
const legacy = require("../js/cost.js");
const supplier = require("../js/supplier.js");
const rough = require("../js/rough.js");

const sum = rows => rows.reduce((total,row) => total + row.amount,0);
const near = (actual, expected, tolerance = 1e-8) => assert.ok(Math.abs(actual - expected) < tolerance,
  actual + " differs from " + expected);

test("BOM excludes input VAT and includes the editable effective yield", () => {
  const x = defaults();
  const r = compute(x);
  const expected = 33 / .98 * 16175 / 1000 / 1.13 + 3.2 * 1827 / 1000 / 1.13 +
    6.3 * .2 + 3 * 13 + 1.2 * 32 + .3 * 75 + 8 + 6 + 12;
  near(sum(r.bom),r.material);
  near(r.material,expected);
  near(ranked(r.bom).at(-1).cumulative,1);
  near(r.directLabor,42);
  x.bom.lead.price += 1000;
  const edited = compute(x);
  near(edited.production - r.production,33 / .98 / 1.13);
  assert.ok(edited.inclusive > r.inclusive);
  assert.ok(edited.contract.adjustment > 0);
});

test("ABC details reconcile and depreciation enters only once", () => {
  const x = defaults();
  const r = compute(x);
  near(r.overhead,55);
  near(sum(r.abc),r.overhead);
  near(r.fixedBudget,3000000);
  near(r.unallocated,r.overhead);
  near(r.production,r.material + r.directLabor + r.overhead);
  x.abc.depreciation.annual = 999999;
  near(compute(x).overhead,r.overhead);
  x.asset.original *= 2;
  near(compute(x).overhead-r.overhead,19);
  x.abc.quality.manualTotal = 50000;
  x.abc.quality.use = 2;
  near(compute(x).abc.find(item=>item.id==="quality").amount,20);
});

test("both depreciation schedules reconcile to the depreciable base", () => {
  const {asset} = defaults();
  near(sum(depreciation(asset)),19000000);
  const accelerated = depreciation({...asset,method:"sumYears"});
  near(sum(accelerated),19000000);
  near(accelerated[0].amount,19000000*10/55);
  near(accelerated.at(-1).amount,19000000/55);
});

test("waterfall, inverse, and consumption tax use the sale price basis", () => {
  const x = defaults();
  const r = compute(x);
  near(r.exVat,r.production/.74);
  near(r.waterfall.find(row=>row.key==="consumption").amount,r.exVat*.04);
  near(r.vat,r.exVat*.13);
  near(sum(r.waterfall),r.inclusive);
  near(r.targetProduction,x.pricing.target/1.13*.74);
  x.pricing.consumption = 0;
  assert.ok(compute(x).inclusive < r.inclusive);
  x.pricing.other = .78;
  assert.throws(()=>compute(x),/100%/);
  x.pricing.other = .65;
  assert.throws(()=>compute(x),/100%/);
});

test("invalid volume, hours, yield, depreciation year, and cost-pool drivers are rejected", () => {
  for (const edit of [x=>x.volume=0, x=>x.batch=1.5, x=>x.hours[0]=-1,
    x=>x.hours.fill(0), x=>x.bom.lead.yieldRate=0, x=>x.bom.lead.yieldRate=1.1,
    x=>x.bom.acid.vat=NaN, x=>x.asset.year=11,x=>x.abc.energy.basis=0]) {
    const x = defaults();
    edit(x);
    assert.throws(()=>compute(x),RangeError);
  }
});

test("course lead-index clause is continuous and symmetric at ±6%", () => {
  for (const base of [100,16175]) {
    for (const change of [-.06,-.01,0,.01,.06]) assert.equal(contractAdjustment(base,base*(1+change),1100,1000).rate,0);
    near(contractAdjustment(base,base*1.0601,1000,10).adjustment,.05);
    near(contractAdjustment(base,base*.9399,1000,10).adjustment,-.05);
    near(contractAdjustment(base,base*1.1,1000,10).batchAdjustment,200);
  }
});

test("all optimization switches and the combination reconcile", () => {
  const x = defaults();
  const r = compute(x);
  near(r.optimized.saving,0);
  near(r.measures.yield.saving,33*(1/.98-1/.995)*16175/1130);
  near(r.measures.energy.saving,1.2);
  near(r.measures.volume.saving,6);
  near(r.measures.abs.saving,3.9);
  for (const id of ["yield","energy","volume","abs"]) {
    x.optimization[id] = true;
    const own = defaults();
    own.optimization[id] = true;
    near(compute(own).optimized.saving,r.measures[id].saving);
  }
  const combined = compute(x);
  near(combined.optimized.saving,Object.values(r.measures).reduce((acc,row)=>acc+row.saving,0));
  near(combined.optimized.batchSaving,combined.optimized.saving*x.batch);
  near(combined.contract.price,r.contract.price);
  assert.ok(combined.sensitivity.lead[4].production > combined.sensitivity.lead[0].production);
  assert.ok(combined.sensitivity.volume[4].production < combined.sensitivity.volume[0].production);
  assert.ok(combined.sensitivity.profit[4].inclusive > combined.sensitivity.profit[0].inclusive);
});

test("JSON and CSV parameters round trip and unrecognized paths are rejected", () => {
  const x = defaults();
  x.asset.method = "sumYears";
  x.optimization.yield = true;
  assert.deepEqual(readParameters(parameters(JSON.parse(JSON.stringify(x)))),x);
  const body = csv.stringify(["path","value"], parameters(x).map(([path,value])=>({path,value})));
  assert.deepEqual(readParameters(csv.parse(body).records.map(row=>[row.path,row.value]),true),x);
  assert.throws(()=>readParameters([["__proto__.unsafe",true]]),/未知/);
  assert.throws(()=>readParameters([["volume",2],["volume",3]]),/重复/);
  assert.throws(()=>readParameters([["schema",2]]),/版本/);
  assert.throws(()=>readParameters([["volume",""]],true),/产量/);
});

test("original procurement reconciliation and synthetic lead defaults", () => {
  const d = legacy.caseData;
  near(sum(d.rows),d.baseline);
  assert.equal(d.leadThreshold,.08);
  assert.equal(d.leadTransmission,.4);
  assert.equal(legacy.leadScenario(.08).adjustment,0);
  near(legacy.leadScenario(.18).adjustment,d.batteryAmount*.04,.011);
  assert.equal(legacy.validateBenchmark(d.benchmarkExample,true).ready,true);
});

test("original AHP and rough-set demos still produce results", () => {
  const dataset = supplier.demoDataset();
  const score = supplier.evaluate(dataset.records,supplier.weightModel());
  assert.equal(score.scored.length,3);
  near(score.scored[0].rank,1);
  const roughRows = typeof rough.demoRows === "function" ? rough.demoRows() : rough.demoRows;
  assert.ok(rough.findReducts(roughRows).reducts.length > 0);
});
