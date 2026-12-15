"use strict";
const Holdout = (() => {
  // Positive integral costs make an integer flow a portable optimality witness.
  function validate({ samples, edges }) {
    if (!Array.isArray(samples) || !samples.length || samples.length > 1200)
      throw Error("需要 1–1200 个样本");
    const seen = new Set();
    const nodes = samples.map((v) => {
      if (
        !v ||
        typeof v.id !== "string" ||
        !v.id ||
        v.id.length > 240 ||
        seen.has(v.id) ||
        !["train", "val"].includes(v.split) ||
        !Number.isInteger(v.cost) ||
        v.cost < 1 ||
        v.cost > 10000 ||
        typeof v.lock !== "boolean"
      )
        throw Error("样本编号、分组、代价或锁定状态无效");
      seen.add(v.id);
      return { id: v.id, split: v.split, cost: v.cost, lock: v.lock };
    });
    if (!Array.isArray(edges) || edges.length > 360000) throw Error("冲突边超出范围");
    const unique = new Set();
    const links = edges.map((e) => {
      const a = e?.[0],
        b = e?.[1];
      if (
        !Array.isArray(e) ||
        e.length !== 2 ||
        !Number.isInteger(a) ||
        !Number.isInteger(b) ||
        nodes[a]?.split !== "train" ||
        nodes[b]?.split !== "val" ||
        unique.has(a + "-" + b)
      )
        throw Error("冲突边必须唯一且按训练、验证的顺序填写");
      unique.add(a + "-" + b);
      return [a, b];
    });
    return { samples: nodes, edges: links };
  }
  function network(n) {
    const list = Array.from({ length: n }, () => []);
    function add(a, b, cap) {
      const f = { to: b, cap },
        g = { to: a, cap: 0 };
      f.back = g;
      g.back = f;
      list[a].push(f);
      list[b].push(g);
      return f;
    }
    function reachable(root, back = false) {
      const found = new Set([root]);
      for (let i of found) for (const e of list[i]) if ((back ? e.back : e).cap > 0) found.add(e.to);
      return found;
    }
    function flow(source, sink) {
      const depth = new Int32Array(n),
        head = new Int32Array(n);
      let sum = 0;
      function augment(i, w) {
        if (i === sink) return w;
        for (; head[i] < list[i].length; head[i]++) {
          let e = list[i][head[i]];
          if (e.cap > 0 && depth[e.to] === depth[i] + 1) {
            const sent = augment(e.to, Math.min(w, e.cap));
            if (sent) {
              e.cap -= sent;
              e.back.cap += sent;
              return sent;
            }
          }
        }
        return 0;
      }
      while (true) {
        depth.fill(-1);
        head.fill(0);
        depth[source] = 0;
        let queue = [source];
        for (let i of queue)
          for (const e of list[i])
            if (e.cap > 0 && depth[e.to] < 0) {
              depth[e.to] = depth[i] + 1;
              queue.push(e.to);
            }
        if (depth[sink] === -1) return sum;
        let f;
        while ((f = augment(source, Number.MAX_SAFE_INTEGER))) sum += f;
      }
    }
    return { add, reachable, flow };
  }
  function solve(input) {
    const { samples, edges } = validate(input);
    const blockers = edges.filter(([a, b]) => samples[a].lock && samples[b].lock);
    if (blockers.length) return { feasible: false, blockers };
    const inf = samples.reduce((v, node) => v + node.cost, 1);
    const s = samples.length,
      t = s + 1,
      N = network(t + 1);
    samples.forEach((node, i) => {
      const c = node.lock ? inf : node.cost;
      if (node.split === "train") N.add(s, i, c);
      else N.add(i, t, c);
    });
    const arcs = edges.map(([u, v]) => N.add(u, v, inf));
    const cost = N.flow(s, t);
    const lo = N.reachable(s),
      hi = N.reachable(t, true);
    const status = [],
      keepTrain = [],
      keepVal = [];
    for (let i = 0; i < s; i++) {
      const l = samples[i].split === "train";
      // Largest source side keeps the most training vertices. Smallest keeps validation.
      const a = l ? hi.has(i) : !hi.has(i);
      const b = l ? !lo.has(i) : lo.has(i);
      status.push(a !== b ? "optional" : a ? "always" : "never");
      if (a) keepTrain.push(i);
      if (b) keepVal.push(i);
    }
    const dual = arcs.map((e) => e.back.cap);
    return { feasible: true, cost, dual, keepTrain, keepVal, status };
  }
  // Certificates can be checked without constructing the residual network.
  function verify(input, proof) {
    const { samples, edges } = validate(input);
    if (
      !proof ||
      !proof.feasible ||
      !Array.isArray(proof.dual) ||
      proof.dual.length !== edges.length ||
      !Number.isSafeInteger(proof.cost)
    )
      return false;
    const loads = samples.map(() => 0);
    let total = 0;
    for (let i = 0; i < edges.length; i++) {
      const [a, b] = edges[i],
        flow = proof.dual[i];
      if (!Number.isInteger(flow) || flow < 0 || flow > 12000000) return false;
      loads[a] += flow;
      loads[b] += flow;
      total += flow;
    }
    if (total !== proof.cost || loads.some((v, i) => !samples[i].lock && v > samples[i].cost)) return false;
    const certify = (ids) => {
      if (
        !Array.isArray(ids) ||
        new Set(ids).size !== ids.length ||
        ids.some((i) => !Number.isInteger(i) || !samples[i] || samples[i].lock)
      )
        return false;
      const set = new Set(ids);
      return (
        edges.every(([a, b]) => set.has(a) || set.has(b)) &&
        ids.reduce((a, i) => a + samples[i].cost, 0) === total
      );
    };
    if (!(certify(proof.keepTrain) && certify(proof.keepVal))) return false;
    // Reconstruct residual reachability from the edge packing, checking all-optima claims.
    const adj = Array.from({ length: samples.length }, () => []),
      rev = adj.map(() => []);
    function add(u, v) {
      adj[u].push(v);
      rev[v].push(u);
    }
    edges.forEach(([a, b], i) => {
      add(a, b);
      if (proof.dual[i]) add(b, a);
    });
    function reach(side, graph) {
      let out = new Set(
        samples.flatMap((v, i) => (v.split === side && (v.lock || v.cost > loads[i]) ? [i] : [])),
      );
      for (const v of out) for (const b of graph[v]) out.add(b);
      return out;
    }
    const lo = reach("train", adj),
      hi = reach("val", rev),
      X = new Set(proof.keepTrain),
      Y = new Set(proof.keepVal);
    return (
      Array.isArray(proof.status) &&
      proof.status.length === samples.length &&
      samples.every((v, i) => {
        const tr = v.split === "train";
        const fixed = tr ? hi.has(i) : lo.has(i),
          keep = tr ? lo.has(i) : hi.has(i);
        return (
          !(fixed && keep) &&
          proof.status[i] === (fixed ? "always" : keep ? "never" : "optional") &&
          X.has(i) === (tr ? fixed : !keep) &&
          Y.has(i) === (tr ? !keep : fixed)
        );
      })
    );
  }
  function compare(a, b) {
    // Inputs are RGB thumbnails of identical shape. Return normalized mean difference.
    if (!a || !b || a.length !== b.length || !a.length) throw Error("缩略图尺寸不匹配");
    let error = 0;
    for (let i = 0; i < a.length; i++) error += Math.abs(a[i] - b[i]);
    return error / (a.length * 255);
  }
  return { solve, verify, validate, compare };
})();
if (typeof module !== "undefined") module.exports = Holdout;
