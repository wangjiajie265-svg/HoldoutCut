"use strict";
const $ = (id) => document.getElementById(id),
  H = Holdout;
const esc = (x) =>
  String(x)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const splitName = (s) => (s === "train" ? "训练" : "验证");
const viewName = (t) => ({ always: "必隔离", optional: "可换", never: "必保留" })[t];
const canvas = (w, h) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
};
const percent = (d) => (d * 100).toFixed(2) + "%";
let images = [],
  candidates = [],
  filtered = [],
  selected = null,
  scope = [],
  input,
  proof,
  covered,
  rows,
  page = 0,
  policy = "keepVal",
  view = "pair",
  isDemo = true,
  loading = false,
  noticeTimer;
const pageSize = 8;
function notice(t) {
  clearTimeout(noticeTimer);
  $("notice").textContent = t;
  noticeTimer = setTimeout(() => ($("notice").textContent = ""), 3400);
}
function drawArt(style, variant) {
  const c = canvas(480, 480),
    g = c.getContext("2d");
  const themes = [
    ["#ffd6aa", "#fa775c", "#ffc250", "#b5534e", "#793f54", "#30314d", "#1a2339"],
    ["#8ac7ff", "#ffd6dd", "#fff4be", "#9883c1", "#5e61a6", "#3e3c80", "#1c2453"],
    ["#a1ecd9", "#fbefbd", "#fffbd0", "#67b5ae", "#348682", "#246965", "#0f3946"],
    ["#132956", "#b7377d", "#fef3cf", "#813487", "#51226d", "#2d1a4f", "#10122c"],
    ["#f9b871", "#ffa4a9", "#fff3bd", "#f5755e", "#bb5267", "#803766", "#4c3257"],
    ["#c5deff", "#f5ded4", "#ffac7d", "#7faecc", "#5c81aa", "#415585", "#162f51"],
  ];
  const colors = themes[style];
  function polygon(points, color) {
    g.fillStyle = color;
    g.beginPath();
    points.forEach(([x, y]) => g.lineTo(x, y));
    g.closePath();
    g.fill();
  }
  function circle(x, y, r, col) {
    g.fillStyle = col;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  const sky = g.createLinearGradient(0, 0, 0, 340);
  sky.addColorStop(0, colors[0]);
  sky.addColorStop(1, colors[1]);
  g.fillStyle = sky;
  g.fillRect(0, 0, 480, 480);
  circle(159 + (style % 3) * 82 + variant * 3, 160 + variant * 2, 88, colors[2]);
  for (let i = 0; i < 4; i++) {
    let points = [[-5, 500]];
    for (let k = -1; k <= 10; k++) {
      const y = 194 + i * 66 + Math.sin(k * 1.24 + style + i * 2) * 47 + Math.cos(k * 2.3 - i) * 15;
      points.push([k * 54, y]);
    }
    points.push([513, 500]);
    polygon(points, colors[3 + i]);
  }
  function tree(x, y, size) {
    g.fillStyle = colors[6];
    g.fillRect(x - 2, y - size, 4, size);
    for (let j = 0; j < 4; j++) {
      const r = size * (0.12 + j * 0.035),
        ty = y - size + j * 0.17 * size;
      polygon(
        [
          [x, ty],
          [x - r, ty + size * 0.37],
          [x + r, ty + size * 0.37],
        ],
        colors[6],
      );
    }
  }
  if (style % 2 === 0) {
    for (let i = 0; i < 22; i++)
      tree(i * 24, 445 + Math.sin(i) * 26, 70 + 80 * Math.pow(Math.cos(i * 0.24 + 0.2 * style), 4));
  } else {
    for (let i = 0; i < 88; i++)
      circle(10 + ((i * 123.87) % 460), (i * i * 12.7) % 170, 0.7 + (i % 3) * 0.5, "#fff5dcad");
    for (let i = 0; i < 10; i++) tree(240 + i * 29, 450 + Math.sin(i) * 30, 75 + i * 13);
  }
  for (let i = 0; i < 4; i++) {
    const x = 260 + Math.sin(i + style) * 61 + variant * 4,
      y = 98 + Math.cos(i * 1.3) * 20 + i * 12;
    g.strokeStyle = colors[6];
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(x - 11, y - 5);
    g.quadraticCurveTo(x - 3, y - 5, x, y + 2);
    g.quadraticCurveTo(x + 3, y - 5, x + 11, y - 6);
    g.stroke();
  }
  if (variant) {
    g.fillStyle = "rgba(255,236,207," + variant * 0.014 + ")";
    g.fillRect(0, 0, 480, 480);
  }
  return c;
}
async function readImage(file, split) {
  if (file.size > 16 * 1024 * 1024) throw Error("单图不能超过 16 MiB");
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw Error("仅支持 JPEG、PNG、WebP");
  const bytes = await file.arrayBuffer();
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  const art = await createImageBitmap(file);
  try {
    if (art.width * art.height > 36000000) throw Error("仅支持 3600 万像素以内的图片");
    const thumb = canvas(24, 24),
      g = thumb.getContext("2d");
    g.fillStyle = "white";
    g.fillRect(0, 0, 24, 24);
    g.imageSmoothingQuality = "high";
    g.drawImage(art, 0, 0, 24, 24);
    const rgb = g.getImageData(0, 0, 24, 24).data.filter((_, i) => i % 4 !== 3);
    const icon = canvas(100, 100);
    icon.getContext("2d").drawImage(art, 0, 0, 100, 100);
    return {
      id: split + "/" + file.name,
      name: file.name,
      split,
      cost: 1,
      lock: false,
      hash,
      rgb,
      width: art.width,
      height: art.height,
      url: URL.createObjectURL(file),
      thumb: icon.toDataURL("image/jpeg", 0.87),
    };
  } finally {
    art.close();
  }
}
async function demoFiles() {
  const groups = [];
  const variants = [
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [1, 2],
      [2, 2],
      [3, 0],
      [4, 0],
      [5, 1],
    ],
    [
      [0, 1],
      [0, 2],
      [0, 3],
      [1, 0],
      [2, 0],
      [3, 1],
      [4, 0],
      [5, 0],
    ],
  ];
  for (let i = 0; i < 2; i++) {
    const group = [];
    for (const [k, v] of variants[i]) {
      const name = ["Cinder", "Alpine", "Delta", "Night", "Dawn", "North"][k] + "-0" + (v + 1) + ".png";
      const blob = await new Promise((resolve) => drawArt(k, v).toBlob(resolve, "image/png"));
      group.push(new File([blob], name, { type: "image/png" }));
    }
    groups.push(group);
  }
  return groups;
}
const release = (list) => list.forEach((o) => URL.revokeObjectURL(o.url));
async function loadGroups(groups, demo, record = null) {
  if (loading) return;
  const fresh = [];
  loading = true;
  $("run").disabled = $("demo").disabled = true;
  try {
    if (groups.some((list) => !list.length || list.length > 200))
      throw Error("每个集合请选择 1–200 张图片");
    if (groups.flat().reduce((a, f) => a + f.size, 0) > 350 * 1024 * 1024)
      throw Error("两组合计不超过 350 MiB");
    for (const [i, group] of groups.entries()) {
      if (new Set(group.map((f) => f.name)).size !== group.length) throw Error("同一组内请使用唯一文件名");
      for (let f of group) {
        $("error").textContent = "正在读取第 " + (fresh.length + 1) + " 张图片";
        fresh.push(await readImage(f, i ? "val" : "train"));
      }
    }
    let prior = new Map();
    if (record) {
      if (record.size > 16000000) throw Error("报告过大");
      const r = JSON.parse(await record.text());
      const parsed = H.validate(r.input);
      const map = new Map(parsed.samples.map((v, i) => [v.id, { ...v, hash: r.sha256[i] }]));
      if (map.size !== fresh.length || fresh.some((f) => map.get(f.id)?.hash !== f.hash))
        throw Error("文件名或指纹与已保存报告不一致");
      for (const f of fresh) {
        const v = map.get(f.id);
        f.cost = v.cost;
        f.lock = v.lock;
      }
      for (const [i, j, decision] of r.reviews) {
        if (
          !["yes", "no"].includes(decision) ||
          parsed.samples[i]?.split !== "train" ||
          parsed.samples[j]?.split !== "val"
        )
          throw Error("复核记录无效");
        prior.set(JSON.stringify([parsed.samples[i].id, parsed.samples[j].id]), decision);
      }
      $("limit").value = Number(r.limit);
      $("reviewed").checked = !!r.reviewed;
      policy = r.policy === "keepTrain" ? "keepTrain" : "keepVal";
    } else {
      $("limit").value = 4;
      $("reviewed").checked = false;
      policy = "keepVal";
    }
    if (demo) {
      fresh[4].cost = 3;
      fresh[13].cost = 2;
    }
    let links = [];
    for (let a = 0; a < groups[0].length; a++)
      for (let b = groups[0].length; b < fresh.length; b++) {
        const x = fresh[a],
          y = fresh[b],
          distance = H.compare(x.rgb, y.rgb);
        const decision = prior.get(JSON.stringify([x.id, y.id])) || "review";
        links.push({ a, b, distance, decision, same: x.hash === y.hash });
      }
    links.sort((x, y) => x.distance - y.distance || x.a - y.a || x.b - y.b);
    H.validate({ samples: fresh, edges: [] });
    release(images);
    images = fresh;
    isDemo = demo;
    candidates = links;
    page = 0;
    selected = demo ? links.find((v) => v.a === 0) : null;
    $("filter").value = "all";
    view = "pair";
    $("importer").close();
    recompute();
  } catch (e) {
    if (images !== fresh) release(fresh);
    $("error").textContent = e.message;
    if (!$("importer").open) notice(e.message);
  } finally {
    loading = false;
    $("run").disabled = $("demo").disabled = false;
  }
}
function recompute() {
  const max = Number($("limit").value);
  $("percent").textContent = max.toFixed(1) + "%";
  const n = images.filter((x) => x.split === "train").length;
  $("source").innerHTML =
    `<b>${isDemo ? "示例插画" : "本地图片"}</b>训练集 ${n} 张　 /　 验证集 ${images.length - n} 张`;
  scope = candidates.filter((v) => v.distance <= max / 100 || v.decision !== "review");
  rows = scope.filter((x) => x.decision === "yes" || (!$("reviewed").checked && x.decision === "review"));
  input = H.validate({ samples: images, edges: rows.map((v) => [v.a, v.b]) });
  proof = H.solve(input);
  if (proof.feasible && !H.verify(input, proof)) throw Error("凭证校验失败");
  covered = new Set(proof.feasible ? proof[policy] : []);
  const f = $("filter").value;
  filtered = f === "all" ? scope : scope.filter((v) => v.decision === f);
  if (!filtered.includes(selected)) selected = filtered[0] || null;
  page = selected ? Math.floor(filtered.indexOf(selected) / pageSize) : 0;
  showQueue();
  showPair();
  showPlan();
  scrollToPair();
}
function scrollToPair() {
  const el = $("list").querySelector(".selected");
  if (el && $("list").scrollWidth > $("list").clientWidth)
    $("list").scrollLeft += el.getBoundingClientRect().left - $("list").getBoundingClientRect().left - 8;
}
function showQueue() {
  $("num").textContent = filtered.length;
  $("list").innerHTML = filtered
    .slice(page * pageSize, page * pageSize + pageSize)
    .map(
      (v, i) =>
        `<button class="choice ${v === selected ? "selected" : ""}" data-pair="${page * pageSize + i}"><span class="thumbs"><img alt="" src="${images[v.a].thumb}"><img alt="" src="${images[v.b].thumb}"></span><span><b>${percent(v.distance)}</b><small>${{ review: "待复核", no: "已排除", yes: "已确认" }[v.decision]}</small></span><span class="tick">${v === selected ? "●" : ""}</span></button>`,
    )
    .join("");
  $("prev").disabled = page === 0;
  $("next").disabled = (page + 1) * pageSize >= filtered.length;
  $("page").textContent = (filtered.length ? page + 1 : 0) + " / " + Math.ceil(filtered.length / pageSize);
}
function showPair() {
  $("pair").hidden = !selected;
  $("empty").hidden = !!selected;
  $("samples").replaceChildren();
  if (!selected) return;
  const { a, b, distance, same, decision } = selected;
  $("a").src = images[a].url;
  $("b").src = images[b].url;
  $("evidence").innerHTML =
    `<span>色差 <b>${percent(distance)}</b>　${same ? "SHA-256 相同" : "文件指纹不同"}</span><b>${{ review: "待复核", yes: "已确认重复", no: "已排除" }[decision]}</b>`;
  $("reject").disabled = decision === "no";
  $("reset").disabled = decision === "review";
  $("confirm").disabled = decision === "yes";
  $("samples").innerHTML = [a, b]
    .map((i) => {
      const v = images[i];
      const verdict = !proof.feasible
        ? "锁定冲突"
        : proof.status[i] === "optional"
          ? covered.has(i)
            ? "可换 · 拟隔离"
            : "可换 · 保留"
          : viewName(proof.status[i]);
      return `<div class="sample"><img alt="" src="${v.thumb}"><div class="info"><b title="${esc(v.id)}">${esc(v.name)}</b><small>${splitName(v.split)} · ${v.width}×${v.height} · ${verdict}</small></div><label>代价<input type="number" min="1" max="10000" data-cost="${i}" value="${v.cost}"></label><label><input type="checkbox" data-lock="${i}" ${v.lock ? "checked" : ""}>锁定</label></div>`;
    })
    .join("");
  showView();
}
let frame = 0;
async function showView() {
  const turn = ++frame;
  $("viewer").className = view;
  const delta = view === "diff";
  for (let b of document.querySelectorAll("[data-view]"))
    b.classList.toggle("active", b.dataset.view === view);
  $("diff").hidden = !delta;
  $("wipe").hidden = view !== "wipe";
  $("a").hidden = $("b").hidden = delta;
  const update = () => {
    const pct = $("wipe").value;
    $("viewer").style.setProperty("--cut", pct + "%");
    $("a").style.clipPath = view === "wipe" ? "inset(0 " + (100 - pct) + "% 0 0)" : "";
  };
  update();
  $("wipe").oninput = update;
  if (!delta) return;
  try {
    await Promise.all([$("a").decode(), $("b").decode()]);
    if (turn !== frame) return;
    const c = $("diff"),
      g = c.getContext("2d", { willReadFrequently: true });
    const pixels = (img) => {
      g.fillStyle = "white";
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      return g.getImageData(0, 0, c.width, c.height);
    };
    const x = pixels($("a")),
      y = pixels($("b"));
    for (let k = 0; k < x.data.length; k++)
      if (k % 4 !== 3) x.data[k] = 4 * Math.abs(x.data[k] - y.data[k]);
    g.putImageData(x, 0, 0);
  } catch (e) {
    if (frame === turn) notice("无法生成差异图，请重新选择图片。");
  }
}
function showPlan() {
  const ok = proof.feasible;
  $("verified").textContent = ok ? "凭证已验证" : "存在冲突";
  $("verified").classList.toggle("warn", !ok);
  $("export").disabled = !ok;
  $("audit").disabled = !ok;
  for (let key of ["keepTrain", "keepVal"]) $(key).classList.toggle("active", policy === key);
  const locked = images.every((x) => x.split === "train" || x.lock);
  const ids = ok ? proof[policy] : [...new Set(proof.blockers.flat())];
  $("bill").innerHTML = ok
    ? `<strong>${proof.cost}</strong>总代价<p>覆盖 ${rows.length} 组冲突，拟隔离 ${covered.size} 张</p>`
    : `<strong class="warn">${proof.blockers.length}</strong>对冲突<p>两端都已锁定。请先解锁其中一张。</p>`;
  const count = (split) => ids.filter((i) => images[i].split === split).length;
  $("totals").innerHTML =
    (ok
      ? `<div class="row"><span>训练 / 验证隔离数</span><b>${count("train")} / ${count("val")}</b></div><div class="row"><span>所有最优解都要隔离</span><b>${proof.status.filter((v) => v === "always").length} 张</b></div>`
      : "") +
    `<div class="row"><button class="plain" id="valLock">${locked ? "解锁整个验证集" : "锁定整个验证集"}</button><span>${images.filter((v) => v.lock).length} 张锁定</span></div>`;
  $("valLock").onclick = () => {
    images.forEach((v) => {
      if (v.split === "val") v.lock = !locked;
    });
    recompute();
  };
  $("items").innerHTML =
    ids
      .map((i) => {
        const v = images[i],
          optional = ok && proof.status[i] === "optional";
        return `<button class="pick" data-id="${i}"><img src="${v.thumb}" alt=""><div class="info"><b title="${esc(v.name)}">${esc(v.name)}</b><small>${splitName(v.split)}集 · 代价 ${v.cost}</small></div><em class="${optional ? "maybe" : ""}">${!ok ? "锁定冲突" : viewName(proof.status[i])}</em></button>`;
      })
      .join("") || '<p class="note">当前纳入的冲突为空，无需隔离。</p>';
}
$("audit").onclick = () => {
  if (!proof?.feasible) return;
  const cert = proof.dual.flatMap((v, i) => (v ? [{ v, ...rows[i] }] : []));
  $("details").innerHTML =
    `<p>可行方案总代价为 <b>${proof.cost}</b>，下界也为 <b>${proof.cost}</b>。</p><p>给每条冲突分配一笔非负代价。任一可隔离样本关联的分配之和不能超过它的代价。任何覆盖全部冲突的方案都至少付出这些分配的总和。两者相等，就证明无法更低。</p><p>非零分配共 ${cert.length} 条。此处展示前 30 条，完整凭证随清单导出。</p>` +
    cert
      .slice(0, 30)
      .map(
        ({ a, b, v }) =>
          `<div class="cert"><span>${esc(images[a].name)} ↔ ${esc(images[b].name)}</span><b>${v}</b></div>`,
      )
      .join("");
  $("proof").showModal();
};
function choose(v) {
  if (!v) return;
  selected = v;
  page = Math.floor(filtered.indexOf(v) / pageSize);
  showQueue();
  showPair();
  $("list").querySelector(".selected")?.scrollIntoView({ block: "nearest", inline: "nearest" });
}
$("items").onclick = (e) => {
  const id = e.target.closest("[data-id]")?.dataset.id;
  if (id === undefined) return;
  $("filter").value = "all";
  filtered = scope;
  const pairs = proof.feasible ? rows : rows.filter((v) => images[v.a].lock && images[v.b].lock);
  choose(pairs.find((v) => v.a === +id || v.b === +id));
};
$("list").onclick = (e) => choose(filtered[e.target.closest("[data-pair]")?.dataset.pair]);
$("prev").onclick = () => choose(filtered[(page - 1) * pageSize]);
$("next").onclick = () => choose(filtered[(page + 1) * pageSize]);
$("samples").onchange = (e) => {
  const el = e.target;
  if (el.dataset.cost !== undefined) {
    if (!el.validity.valid || !el.value) {
      notice("代价请输入 1 至 10000 的整数");
      showPair();
      return;
    }
    images[+el.dataset.cost].cost = +el.value;
  } else if (el.dataset.lock !== undefined) images[+el.dataset.lock].lock = el.checked;
  recompute();
};
$("unlock").onclick = () => {
  images.forEach((v) => {
    v.cost = 1;
    v.lock = false;
  });
  recompute();
};
for (const key of ["keepVal", "keepTrain"])
  $(key).onclick = () => {
    policy = key;
    recompute();
  };
for (const [id, value] of [
  ["reject", "no"],
  ["reset", "review"],
  ["confirm", "yes"],
])
  $(id).onclick = () => {
    if (selected) {
      selected.decision = value;
      recompute();
    }
  };
for (let b of document.querySelectorAll("[data-view]"))
  b.onclick = () => {
    view = b.dataset.view;
    showView();
  };
$("filter").onchange = $("reviewed").onchange = recompute;
$("limit").oninput = () => {
  $("percent").textContent = (+$("limit").value).toFixed(1) + "%";
};
$("limit").onchange = recompute;
$("help").onclick = () => $("guide").showModal();
$("open").onclick = () => {
  $("error").textContent = "";
  for (let id of ["train", "val", "report"]) $(id).value = "";
  $("importer").showModal();
};
for (const close of document.querySelectorAll(".close"))
  close.onclick = () => {
    if (!loading || close.closest("dialog").id !== "importer") close.closest("dialog").close();
  };
$("importer").oncancel = (e) => {
  if (loading) e.preventDefault();
};
$("run").onclick = () =>
  loadGroups([[...$("train").files], [...$("val").files]], false, $("report").files[0]);
$("demo").onclick = async () => loadGroups(await demoFiles(), true);
$("export").onclick = () => {
  if (!proof?.feasible || !H.verify(input, proof)) return;
  const result = {
    version: 1,
    input,
    proof,
    policy,
    limit: +$("limit").value,
    reviewed: $("reviewed").checked,
    sha256: images.map((v) => v.hash),
    reviews: candidates.filter((v) => v.decision !== "review").map((v) => [v.a, v.b, v.decision]),
    quarantine: proof[policy].map((i) => images[i].id),
    retain: images.filter((_, i) => !covered.has(i)).map((v) => v.id),
  };
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(result, null, 2)], { type: "application/json" }),
  );
  link.download = "HoldoutCut.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
};
$("export").disabled = true;
$("open").disabled = true;
$("audit").disabled = true;
demoFiles()
  .then((groups) => {
    if (!images.length) return loadGroups(groups, true);
  })
  .finally(() => ($("open").disabled = false));
