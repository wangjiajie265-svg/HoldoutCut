# HoldoutCut · 图像划分审查

**Which images really have to leave the split?** Inspect cross-split image matches, lock valuable examples and export a minimum-cost quarantine with an independently verifiable certificate.

[Download HTML · 下载离线版](https://github.com/wangjiajie265-svg/HoldoutCut/releases/download/v0.1.0/HoldoutCut.html) · [Example report](docs/sample.json) · [Verifier](tools/verify.py) · [Mobile](docs/mobile.png)

![An illustrated training and validation set with ten cross-split matches](docs/preview.png)

## 先复核图片对，再决定隔离谁

一张训练图可能对应三张验证集变体，另一组却正好相反。一次移走所有疑似样本会损失很多数据，按图片对各自决定也容易重复计价。HoldoutCut 把两边所有已纳入的冲突一起考虑，保持每张图片原本的训练或验证角色。

1. 下载 HTML 后在现代浏览器本地打开。示例有 16 张程序绘制的插画。在 4% 阈值下，10 对冲突可以用 6 点代价覆盖。4 张图片在所有最低代价方案中都要隔离。
2. 选择自己的训练集与验证集图片。支持 JPEG、PNG、WebP，每组最多 200 张，组内文件名唯一。每张最多 16 MiB、3600 万像素，两组合计最多 350 MiB。浏览器只读取选中的文件。
3. 调整缩略图差异阈值，使用并排、滑动或放大差异视图复核。标记误报或确认重复。已复核的记录会保留。默认纳入待复核与已确认的图片对，也能只求解已确认的冲突。
4. 将难以替代的样本代价调高，或者锁定它。锁定整个验证集会强制只在训练侧解决冲突。如果两端都锁住，程序列出冲突并禁止导出矛盾计划。
5. 点击「同价保验证集」或「同价保训练集」在两个极端最优解间切换。「可换」可能涉及成组替换。不能假定每个可换样本都能独立切换。
6. 导出 JSON，得到拟隔离清单和保留清单。它只提出建议，不会移动或删除文件。报告包含文件名、SHA-256、代价与判断记录，不包含图片字节。与同一批图片一起载入可以恢复复核。导出前后请留意文件名中的私人信息。

## The guarantee has a boundary

The solver is exact for the **included conflict graph**. Candidate search uses the mean absolute difference between aligned 24 × 24 RGB thumbnails on a white background, divided by 255. Identical SHA-256 values receive a separate indicator. The wipe view stretches both images to a common display rectangle. The difference view amplifies channel differences fourfold.

Similar colors can create false positives. Crops, reflections, large edits, subject identity and related frames may be missed. Thumbnail decoding can differ across browsers. The app does not estimate model accuracy, preserve class ratios or discover latent groups. A new manifest cannot remove the effects of previous training. Retrain from the intended split and use an independent evaluation set when measuring generalization.

## Why the certificate works

Each training image is a left vertex, each validation image a right vertex. Each included pair needs at least one endpoint quarantined. Vertex costs are positive integers. A locked vertex cannot be quarantined.

* Connect the source to training vertices and validation vertices to the sink with capacity equal to quarantine cost. Use one plus the sum of all costs for locks and for each training-to-validation conflict. Reject conflicting locks up front.
* Dinic's algorithm finds a maximum flow. For a minimum cut, quarantine training vertices on the sink side and validation vertices on the source side. A finite optimal cut cannot cross any conflict or locked edge.
* A nonnegative packing on conflict edges gives a lower bound. The sum at each removable vertex cannot exceed its cost. Every allowed cover pays at least the total packing. A valid cover of that exact cost proves optimality.
* Residual reachability from the source gives the smallest optimal source side. Excluding all vertices that can still reach the sink gives the largest. These two cuts assign every image to **always quarantined**, **never quarantined**, or **optional**. Each extreme is a complete usable plan.
* The separate standard-library [Python verifier](tools/verify.py) checks packing budgets, both cover costs, the residual classification and both exported lists. It reads no images. It verifies the optimization for the supplied graph, without authenticating the graph, filenames or similarity decisions.

## Reproduce

Use Node 22+ and Python 3.10+. No runtime dependencies in the browser.

```sh
python build.py
node --test tests/core.test.js
node tools/benchmark.js
python tools/verify.py docs/sample.json
python -m pip install playwright
python -m playwright install chromium
python tests/browser.py
```

The optimizer tests compare all 512 subgraphs of a 3 × 3 complete bipartite graph and 300 seeded weighted and locked instances against exhaustive subsets. The browser test checks offline loading, five widths, image controls, infeasible locks, file reimport, both optimal extremes and rejection of a modified certificate.

[200 seeded synthetic graphs](docs/benchmark.csv) use independent costs from 1 to 5, with several vertices more likely to occur in conflicts. Summed quarantine costs across those graphs are shown below.

| Method | Cost |
| --- | ---: |
| Quarantine every incident training sample | 14,541 |
| Quarantine every incident validation sample | 14,019 |
| Greedy highest uncovered degree per cost | 9,800 |
| Minimum-cost cover | 9,344 |

This benchmark measures graph optimization only. It does not evaluate image matching quality. The demo art is generated entirely in JavaScript.

## Related tools

[SplitGuard Vision](https://github.com/Sahil-Arifi/splitguard-vision) explores group-aware split repair. [EvalLeak](https://github.com/rabbittsui/EvalLeak) detects contamination across split manifests. HoldoutCut concentrates on fixed-role quarantine, locked examples, the choices shared across all optima and a checkable lower bound. Weighted bipartite vertex cover and max-flow are established algorithms.

[MIT license](LICENSE)
