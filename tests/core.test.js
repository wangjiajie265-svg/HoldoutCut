"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const H = require("../web/core");
function oracle(input) {
  const { samples, edges } = input;
  let feasible = false,
    best = Infinity,
    winners = [];
  for (let m = 0; m < 1 << samples.length; m++) {
    if (samples.some((s, i) => s.lock && (m >> i) & 1)) continue;
    if (edges.some(([a, b]) => !((m >> a) & 1) && !((m >> b) & 1))) continue;
    const cost = samples.reduce((sum, v, i) => sum + ((m >> i) & 1) * v.cost, 0);
    if (cost < best) {
      best = cost;
      winners = [];
    }
    if (cost === best) {
      winners.push(m);
      feasible = true;
    }
  }
  const r = H.solve(input);
  assert.equal(r.feasible, feasible);
  if (!feasible) return;
  assert.equal(r.cost, best);
  assert.ok(H.verify(input, r));
  const status = samples.map((s, i) =>
    winners.every((m) => (m >> i) & 1)
      ? "always"
      : winners.every((m) => !((m >> i) & 1))
        ? "never"
        : "optional",
  );
  assert.deepEqual(r.status, status);
  for (const list of [r.keepTrain, r.keepVal])
    assert.ok(winners.includes(list.reduce((sum, i) => sum + (1 << i), 0)));
}
function graph(n) {
  return Array.from({ length: n }, (_, i) => ({
    id: "sample" + i,
    cost: 1,
    lock: false,
    split: i < n / 2 ? "train" : "val",
  }));
}
test("all 512 subsets of K3,3 against every possible cover", () => {
  const samples = graph(6);
  for (let m = 0; m < 512; m++) {
    let edges = [];
    for (let i = 0; i < 9; i++) if ((m >> i) & 1) edges.push([i % 3, 3 + Math.floor(i / 3)]);
    oracle({ samples, edges });
  }
});
test("300 heterogeneous weighted and locked graphs vs all optimal covers", () => {
  let seed = 198;
  const random = (n) => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 10) % n;
  for (let i = 0; i < 300; i++) {
    const samples = graph(10).map((s) => ({ ...s, cost: random(5) + 1, lock: !random(10) }));
    let edges = [];
    for (let a = 0; a < 5; a++) for (let b = 5; b < 10; b++) if (random(3) === 0) edges.push([a, b]);
    oracle({ samples, edges });
  }
});
test("certificate detects tampering with dual, plan, cost or classification", () => {
  const input = {
    samples: graph(6),
    edges: [
      [0, 4],
      [1, 4],
      [2, 5],
    ],
  };
  const r = H.solve(input);
  assert.equal(r.cost, 2);
  for (const bad of [
    { cost: 1 },
    { keepVal: [] },
    { keepTrain: [0, 0] },
    { dual: [1, 1, 0] },
    { dual: [0, 0.5, 1.5] },
    { status: ["never"] },
    { status: Array(6).fill("optional") },
  ]) {
    assert.equal(H.verify(input, { ...r, ...bad }), false);
  }
});
test("both retained endpoints give a concrete conflicting pair", () => {
  const spec = { samples: graph(2).map((v) => ({ ...v, lock: true })), edges: [[0, 1]] };
  assert.deepEqual(H.solve(spec), { feasible: false, blockers: [[0, 1]] });
});
test("reject invalid costs, duplicate edges and reversed splits", () => {
  const samples = graph(2);
  for (let edges of [
    [
      [0, 1],
      [0, 1],
    ],
    [[1, 0]],
    [[0, 4]],
  ])
    assert.throws(() => H.solve({ samples, edges }));
  samples[0].cost = 0;
  assert.throws(() => H.solve({ samples, edges: [] }));
});
test("normalized RGB distance bounded at endpoints", () => {
  assert.equal(H.compare([1, 2, 3], [1, 2, 3]), 0);
  assert.equal(H.compare([0, 255, 0], [255, 0, 255]), 1);
});
