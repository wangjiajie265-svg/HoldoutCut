"use strict";
const { writeFileSync } = require("node:fs");
const H = require("../web/core");
let seed = 341498;
const rand = (n) => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 9) % n;
const rows = [
  "graph,samples,edges,optimal,quarantine_train,quarantine_val,greedy_degree_per_cost,optional",
];
const sums = [0, 0, 0, 0, 0];
for (let i = 0; i < 200; i++) {
  const n = 24 + rand(13);
  const samples = Array.from({ length: 2 * n }, (_, k) => ({
    id: String(k),
    cost: 1 + rand(5),
    split: k < n ? "train" : "val",
    lock: false,
  }));
  const edges = [];
  for (let a = 0; a < n; a++)
    for (let b = n; b < 2 * n; b++) {
      if (a % 7 === 0 || b % 5 === 1 ? rand(6) === 0 : rand(70) === 0) edges.push([a, b]);
    }
  const spec = { samples, edges };
  const r = H.solve(spec);
  if (!H.verify(spec, r)) throw Error("certificate");
  const side = (j) => [...new Set(edges.map((e) => e[j]))].reduce((v, k) => v + samples[k].cost, 0);
  let open = edges.slice(),
    greedy = 0;
  while (open.length) {
    let deg = samples.map(() => 0);
    for (const [a, b] of open) {
      deg[a]++;
      deg[b]++;
    }
    const ratios = deg.map((v, k) => v / samples[k].cost),
      k = ratios.indexOf(Math.max(...ratios));
    greedy += samples[k].cost;
    open = open.filter((e) => !e.includes(k));
  }
  let stats = [r.cost, side(0), side(1), greedy, r.status.filter((v) => v === "optional").length];
  stats.forEach((v, j) => (sums[j] += v));
  rows.push([i, samples.length, edges.length, ...stats].join(","));
}
writeFileSync("docs/benchmark.csv", rows.join("\n") + "\n");
console.log("200 synthetic graphs, totals", sums);
