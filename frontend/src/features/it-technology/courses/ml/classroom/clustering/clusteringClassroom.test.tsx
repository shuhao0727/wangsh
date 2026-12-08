/**
 * 第 7 课《K-Means 与 DBSCAN：给校园风景照提 5 色主题色卡》单元测试与五步课堂流程全面交互测试
 */

import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeAll, describe, expect, it, vi } from "vitest";
import LearningPage from "../../LearningPage";
import {
  CLUSTERING_QUIZ_QUESTIONS,
  buildCampusPhoto,
  buildClusterDataset,
  computeElbowSweep,
  computeKDistanceCurve,
  computeKMeansPlusPlusSteps,
  computeRgbCompressionStats,
  computeSilhouetteProfile,
  createExtremeOutlier,
  projectRgbTo2D,
  quantizeCampusPhoto,
  quantizePhotoWithInitialSeeds,
  runDbscan,
  runDbscanTrace,
  runInitStabilityBenchmark,
  runKMeansTrace,
} from "./clusteringEngine";

beforeAll(() => {
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});

describe("第 7 课 clusteringEngine 核心求解与无监督深化规律", () => {
  it("校园照随色卡数 K 增大均方色差显著下降，且精确计算 24-bit 到索引色卡存储压缩率", () => {
    const photo = buildCampusPhoto("ginkgo_campus");
    expect(photo.width).toBe(48);
    expect(photo.height).toBe(30);
    expect(photo.pixels).toHaveLength(1440);

    const q2 = quantizeCampusPhoto(photo, 2);
    const q4 = quantizeCampusPhoto(photo, 4);
    const q5 = quantizeCampusPhoto(photo, 5);
    const q8 = quantizeCampusPhoto(photo, 8);

    expect(q2.palette).toHaveLength(2);
    expect(q5.palette).toHaveLength(5);
    expect(q2.mse).toBeGreaterThan(q4.mse);
    expect(q4.mse).toBeGreaterThan(q5.mse);
    expect(q5.mse).toBeGreaterThan(q8.mse);
    expect(q5.mse).toBeLessThanOrEqual(1200);

    const comp2 = computeRgbCompressionStats(1440, 2);
    expect(comp2.rawBytes).toBe(4320);
    expect(comp2.bitsPerIndex).toBe(1);
    expect(comp2.compressedBytes).toBe(6 + 180);

    const comp5 = computeRgbCompressionStats(1440, 5);
    expect(comp5.paletteBytes).toBe(15);
    expect(comp5.bitsPerIndex).toBe(3);
    expect(comp5.indexBytes).toBe(540);
    expect(comp5.compressedBytes).toBe(555);
    expect(comp5.savingsPercent).toBeGreaterThan(85);
  });

  it("3D RGB 投影随视角旋转动态改变坐标，人类偏心手选 5 颗蓝天种子远输 K-Means++", () => {
    const pA = projectRgbTo2D([240, 180, 40], 0, 0);
    const pB = projectRgbTo2D([240, 180, 40], 45, 25);
    expect(pA.x2d).not.toBeCloseTo(pB.x2d, 2);

    const photo = buildCampusPhoto("ginkgo_campus");
    const biasedIndices = [52, 155, 66, 169, 128];
    const biasedCols = new Set(biasedIndices.map((idx) => idx % photo.width));
    expect(biasedCols.size).toBe(5);
    const biasedSeeds = biasedIndices.map((idx) => photo.pixels[idx]);
    const pk = quantizePhotoWithInitialSeeds(photo, biasedSeeds);
    expect(pk.directResult.mse).toBeGreaterThan(pk.kmeansPpResult.mse * 5);
    expect(pk.convergedResult.mse).toBeGreaterThan(pk.kmeansPpResult.mse * 1.5);
  });

  it("K-Means 半步迭代严格交替 init→assign→update→converged 且 SSE 单调不增", () => {
    const blobs = buildClusterDataset("four_blobs");
    const bad = runKMeansTrace(blobs, { K: 4, initMode: "bad_trap" });
    const pp = runKMeansTrace(blobs, { K: 4, initMode: "kmeans_pp" });

    expect(bad.finalSse).toBeGreaterThan(pp.finalSse * 2);
    expect(pp.ari).toBeGreaterThanOrEqual(0.95);
    expect(pp.silhouette).toBeGreaterThan(0.8);

    expect(bad.frames[0].phase).toBe("init");
    expect(bad.frames[1].phase).toBe("assign");
    expect(bad.frames[2].phase).toBe("update");
    expect(bad.frames[bad.frames.length - 1].phase).toBe("converged");

    for (let i = 1; i < bad.frames.length; i += 1) {
      expect(bad.frames[i].sse).toBeLessThanOrEqual(bad.frames[i - 1].sse + 1e-6);
    }
  });

  it("K-Means++ D² 选种概率归一化为 1，10 轮稳定性测试显著优于纯随机初始化", () => {
    const blobs = buildClusterDataset("four_blobs");
    const kppSteps = computeKMeansPlusPlusSteps(blobs, 4, 407);
    expect(kppSteps).toHaveLength(4);
    kppSteps.forEach((step) => {
      const sumP = step.probabilities.reduce((a, b) => a + b, 0);
      expect(sumP).toBeCloseTo(1, 5);
    });

    const bench = runInitStabilityBenchmark(blobs, 4, 10);
    expect(bench.trials).toHaveLength(10);
    expect(bench.ppSuccessCount).toBeGreaterThan(bench.randomSuccessCount);
    expect(bench.ppMeanSse).toBeLessThan(bench.randomMeanSse);
  });

  it("肘部扫描与轮廓系数刀锋图：K=3 出现负轮廓条，K=4 均衡厚刀锋达峰值，K=5 劈裂一簇", () => {
    const blobs = buildClusterDataset("four_blobs");
    const sweep = computeElbowSweep(blobs, 7);
    expect(sweep).toHaveLength(7);

    const k4 = sweep.find((row) => row.K === 4)!;
    const peak = Math.max(...sweep.map((row) => row.silhouette));
    expect(k4.silhouette).toBe(peak);

    const r3 = runKMeansTrace(blobs, { K: 3, initMode: "kmeans_pp", seed: 751 });
    const r4 = runKMeansTrace(blobs, { K: 4, initMode: "kmeans_pp", seed: 768 });
    const r5 = runKMeansTrace(blobs, { K: 5, initMode: "kmeans_pp", seed: 785 });

    const p3 = computeSilhouetteProfile(blobs, r3.finalAssignments);
    const p4 = computeSilhouetteProfile(blobs, r4.finalAssignments);
    const p5 = computeSilhouetteProfile(blobs, r5.finalAssignments);

    expect(p3.blades).toHaveLength(3);
    expect(p3.negativeCount).toBeGreaterThanOrEqual(1);
    expect(p4.blades).toHaveLength(4);
    expect(p4.negativeCount).toBe(0);
    expect(p4.avgScore).toBeGreaterThan(0.8);
    expect(p5.blades).toHaveLength(5);
    expect(p5.avgScore).toBeLessThan(p4.avgScore);
  });

  it("投毒 1 颗极端离群点会劫持 K-Means 质心并合并两簇，而 DBSCAN 将其隔离为噪点", () => {
    const blobs = buildClusterDataset("four_blobs");
    const poisoned = [...blobs, createExtremeOutlier("test")];

    const kmOut = runKMeansTrace(poisoned, { K: 4, initMode: "kmeans_pp" });
    const clusterSizes = [0, 1, 2, 3].map(
      (k) => kmOut.finalAssignments.filter((a) => a === k).length,
    );
    expect(clusterSizes).toContain(1);
    expect(kmOut.ari).toBeLessThan(0.85);

    const dbOut = runDbscan(poisoned, { eps: 0.26, minPts: 4 });
    expect(dbOut.clusterCount).toBe(4);
    expect(dbOut.noiseCount).toBe(1);
    expect(dbOut.roles[dbOut.roles.length - 1]).toBe("noise");
    expect(dbOut.ari).toBe(1);
  });

  it("双月牙与同心环 k-distance 曲线定位科学 ε，且 BFS 密度波与 runDbscan 结果完全一致", () => {
    const moons = buildClusterDataset("two_moons");
    const kdist = computeKDistanceCurve(moons, 4);
    expect(kdist.k).toBe(3);
    expect(kdist.sorted).toHaveLength(moons.length);
    for (let i = 1; i < kdist.sorted.length; i += 1) {
      expect(kdist.sorted[i].kDist).toBeGreaterThanOrEqual(kdist.sorted[i - 1].kDist);
    }
    expect(kdist.suggestedEps).toBeGreaterThanOrEqual(0.22);
    expect(kdist.suggestedEps).toBeLessThanOrEqual(0.3);

    const trace = runDbscanTrace(moons, { eps: 0.26, minPts: 4 });
    const direct = runDbscan(moons, { eps: 0.26, minPts: 4 });
    expect(trace.frames.length).toBeGreaterThan(4);
    expect(trace.frames[trace.frames.length - 1].labels).toEqual(direct.labels);

    const kmMoons = runKMeansTrace(moons, { K: 2, initMode: "kmeans_pp" });
    expect(kmMoons.ari).toBeLessThan(0.6);
    expect(direct.clusterCount).toBe(2);
    expect(direct.noiseCount).toBeGreaterThanOrEqual(3);
    expect(direct.ari).toBeGreaterThanOrEqual(0.9);

    const rings = buildClusterDataset("noisy_rings");
    const kmRings = runKMeansTrace(rings, { K: 2, initMode: "kmeans_pp" });
    const dbRings = runDbscan(rings, { eps: 0.28, minPts: 4 });
    expect(kmRings.ari).toBeLessThan(0.25);
    expect(dbRings.clusterCount).toBe(2);
    expect(dbRings.ari).toBeGreaterThanOrEqual(0.9);
  });

  it("变密度数据集 varied_density 暴露固定 ε 盲区：整个 ε 扫描区间均无法同时恢复 2 簇", () => {
    const varied = buildClusterDataset("varied_density");
    expect(varied.length).toBe(50);

    for (let eps = 0.1; eps <= 0.56; eps += 0.04) {
      const res = runDbscan(varied, { eps: Number(eps.toFixed(2)), minPts: 4 });
      expect(res.clusterCount).not.toBe(2);
    }
    const dbSmall = runDbscan(varied, { eps: 0.18, minPts: 4 });
    expect(dbSmall.noiseCount).toBeGreaterThanOrEqual(24);
    expect(dbSmall.ari).toBeLessThan(0.55);

    const dbMid = runDbscan(varied, { eps: 0.26, minPts: 4 });
    expect(dbMid.clusterCount).toBe(1);
    expect(dbMid.noiseCount).toBeGreaterThanOrEqual(24);
    expect(dbMid.ari).toBeLessThan(0.55);

    const dbLarge = runDbscan(varied, { eps: 0.38, minPts: 4 });
    expect(dbLarge.clusterCount).toBe(1);
    expect(dbLarge.ari).toBeLessThan(0.25);
  });

  it("随堂微检验包含 5 道完整单选题", () => {
    expect(CLUSTERING_QUIZ_QUESTIONS).toHaveLength(5);
    let strictlyLongestCount = 0;
    CLUSTERING_QUIZ_QUESTIONS.forEach((question) => {
      expect(question.options.length).toBeGreaterThanOrEqual(4);
      expect(question.options.some((opt) => opt.key === question.answer)).toBe(true);
      const ansText = question.options.find((opt) => opt.key === question.answer)?.text ?? "";
      const maxOtherLen = Math.max(
        ...question.options
          .filter((opt) => opt.key !== question.answer)
          .map((opt) => opt.text.length),
      );
      if (ansText.length > maxOtherLen) strictlyLongestCount += 1;
    });
    expect(strictlyLongestCount).toBeLessThanOrEqual(2);
  });
});

describe("第 7 课五步动态课堂完整交互流", () => {
  it("通过 /it-technology/ml?lesson=kmeans-dbscan 加载并走完 ①→②→③→④→⑤ 全流程及新增深度控件", async () => {
    render(
      <MemoryRouter initialEntries={["/it-technology/ml?lesson=kmeans-dbscan"]}>
        <LearningPage />
      </MemoryRouter>,
    );

    // Step 1: 核心问题常驻锚定 + 校园照提色卡 + 3D RGB 云旋转 + 压缩账单 + 手选 5 颗种子 PK
    expect(
      await screen.findByText(
        "在没有任何类别标签的情况下，K-Means 和 DBSCAN 分别按什么规则把数据聚成群？遇到环形或变密度分布时谁会失效？",
        undefined,
        { timeout: 5000 },
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/校园风景照里没有「标签」/)).toBeInTheDocument();
    expect(screen.getByText(/3D RGB 颜色云空间投影/)).toBeInTheDocument();
    expect(screen.getByText(/4320 B/)).toBeInTheDocument();
    expect(screen.getByText(/555 B/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "旋转 +30°" }));
    fireEvent.click(screen.getByRole("button", { name: "看 R-G 面" }));
    fireEvent.click(screen.getByRole("button", { name: "K=2 (糊成两团)" }));
    fireEvent.click(screen.getByRole("button", { name: "K=5 (黄金 5 色)" }));
    fireEvent.click(screen.getByRole("button", { name: /模拟偏心选法/ }));
    expect(screen.getByText(/手选 5 颗种子 vs K-Means\+\+ 重建误差 PK/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /A\. 按 RGB 颜色距离/ }));
    fireEvent.click(screen.getByRole("button", { name: /进入 ② 小组探究/ }));

    // Step 2: 聚类工作台一键情景 + 投毒极端离群点 + varied_density
    expect(screen.getByText(/动态无监督聚类工作台/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "坏初始点卡死 (K=4)" }));
    fireEvent.click(screen.getByRole("button", { name: "K-Means++ 远距破局" }));
    fireEvent.click(screen.getByRole("button", { name: /投毒 1 颗极端离群噪点/ }));
    expect(screen.getByText(/毒点投毒前 → 后对比/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "月牙图 K-Means 翻车" }));
    fireEvent.click(screen.getByRole("button", { name: "月牙图 DBSCAN 破局" }));
    fireEvent.click(screen.getByRole("button", { name: "变密度 DBSCAN 盲区" }));
    fireEvent.click(screen.getByRole("button", { name: /进入 ③ 理论讲解/ }));

    // Step 3: 4 页深化互动图解
    expect(screen.getByText(/4 页互动图解：两步迭代/)).toBeInTheDocument();
    // Tab 1: 真半步 Assign / Update + Play + SSE 曲线
    expect(screen.getByText(/每半步单调下降曲线/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /仅归队 Assign/ }));
    fireEvent.click(screen.getByRole("button", { name: /仅移心 Update/ }));
    fireEvent.click(screen.getByRole("button", { name: /自动播放/ }));
    fireEvent.click(screen.getByRole("button", { name: /暂停自动/ }));

    // Tab 2: D² 概率气泡 + 10 轮稳定性柱状图
    fireEvent.click(screen.getByRole("button", { name: "2. 初始点敏感 vs ++" }));
    expect(screen.getByText(/K-Means\+\+ D\(x\)² 选种概率气泡演化/)).toBeInTheDocument();
    expect(screen.getByText(/10 次独立试验 SSE 稳定性对比/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "第4颗" }));
    fireEvent.click(screen.getByRole("button", { name: /换一批随机坏种子再比一次/ }));

    // Tab 3: 肘部曲线 + 轮廓系数刀锋图 K=3/4/5 对照
    fireEvent.click(screen.getByRole("button", { name: "3. 肘部法则选 K" }));
    expect(screen.getByText(/最佳手肘 K=4/)).toBeInTheDocument();
    expect(screen.getByText(/轮廓系数刀锋图/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "K=3 (欠分·负轮廓条)" }));
    expect(screen.getByText(/出现 [1-9]\d* 个负值红色错配条/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "K=5 (拆裂一簇)" }));
    fireEvent.click(screen.getByRole("button", { name: "K=4 (均衡厚刀锋)" }));

    // Tab 4: k-distance 曲线 + BFS 密度波 + varied_density 盲区体验
    fireEvent.click(screen.getByRole("button", { name: "4. DBSCAN 密度破月牙" }));
    expect(screen.getByText(/科学定 ε 拐点/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /单步扩散 BFS/ }));
    fireEvent.click(screen.getByRole("button", { name: "ε=0.12 全变噪点" }));
    fireEvent.click(screen.getByRole("button", { name: "ε=0.26 黄金密度" }));
    fireEvent.click(screen.getByRole("button", { name: "ε=0.60 融成一团" }));
    fireEvent.click(screen.getByRole("button", { name: /按 k-距离拐点自动设为/ }));
    fireEvent.click(screen.getByRole("button", { name: "高低双密度 (ε盲区)" }));
    expect(screen.getByText(/变密度固定 ε 盲区警告/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /进入 ④ 试验探究/ }));

    // Step 4: 双关卡 + 4 数据集实验室 + Python 编程与模板
    fireEvent.click(screen.getByRole("button", { name: "设为 5 色黄金色卡 (K=5)" }));
    fireEvent.click(screen.getByRole("button", { name: /提交色卡精炼方案验枪/ }));

    fireEvent.click(screen.getByRole("button", { name: /关卡 2 · 拯救双月牙/ }));
    fireEvent.click(screen.getByRole("button", { name: "设为黄金密度 (ε=0.26, MinPts=4)" }));
    fireEvent.click(screen.getByRole("button", { name: /提交双月牙破局方案验枪/ }));

    fireEvent.click(screen.getByRole("button", { name: /聚类算法对照实验室/ }));
    expect(screen.getByRole("button", { name: "坏初始点" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "纯随机" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /高低双密度簇/ }));
    fireEvent.click(screen.getByRole("button", { name: /记入聚类对照台账/ }));
    expect(screen.getByText(/聚类对照台账（1）/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "DBSCAN" }));
    fireEvent.click(screen.getByRole("button", { name: /记入聚类对照台账/ }));
    expect(screen.getByText(/聚类对照台账（2）/)).toBeInTheDocument();
    expect(screen.getByText(/控制变量对照/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /真 Python 代码接管/ }));
    expect(screen.getByText(/像素 RGB 归队：找最近主题色卡/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /自由 Python 试验场/ }));
    expect(screen.getByRole("button", { name: /K-Means\+\+ D² 远距选种实验/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /运行我的 Python 实验/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /汇总成果进 ⑤ 小组汇报/ }));

    // Step 5: 总结汇报与微检验 + 回填实测数据框架 + 子页跳转
    expect(screen.getByText(/色卡精炼✓/)).toBeInTheDocument();
    expect(screen.getByText(/月牙破局✓/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /回填实测数据框架/ }));
    expect(screen.getAllByDisplayValue(/【实测数据】/).length).toBeGreaterThanOrEqual(3);
    expect(screen.getAllByDisplayValue(/【我们的结论】/).length).toBeGreaterThanOrEqual(3);
    expect(screen.getByText(/当堂微检验（5 题/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "去编程" }));
    expect(screen.getByRole("button", { name: /自由 Python 试验场/ })).toBeInTheDocument();
  }, 30000);

  it("Step 3 与 Step 4 渲染 KaTeX 公式卡片无报错，且 5 处独立提示卡片均可按需展开", async () => {
    const { container } = render(
      <MemoryRouter initialEntries={["/it-technology/ml?lesson=kmeans-dbscan&step=theory"]}>
        <LearningPage />
      </MemoryRouter>,
    );

    // Slide 0: 两张核心公式卡片 (欧氏距离归队与质心更新 + SSE)
    expect(
      await screen.findByText(/核心公式 · 欧氏距离归队与质心更新/, undefined, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.getByText(/优化目标 · 簇内误差平方和（SSE）/)).toBeInTheDocument();
    expect(container.querySelectorAll(".katex").length).toBeGreaterThan(0);
    expect(container.querySelectorAll(".katex-error")).toHaveLength(0);

    // Slide 1: K-Means++ 概率采样公式卡 + 局部最优提示卡
    fireEvent.click(screen.getByRole("button", { name: "2. 初始点敏感 vs ++" }));
    expect(screen.getByText(/核心公式 · K-Means\+\+ 远距概率采样/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "局部最优与 K-Means++ 原理" }));
    expect(screen.getByRole("dialog", { name: /为什么扎堆种子会卡死/ })).toBeInTheDocument();
    expect(container.querySelectorAll(".katex-error")).toHaveLength(0);

    // Slide 2: 轮廓系数公式卡 + 肘部法则与轮廓系数速查提示卡
    fireEvent.click(screen.getByRole("button", { name: "3. 肘部法则选 K" }));
    expect(screen.getByText(/核心公式 · 轮廓系数与平均轮廓系数/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "SSE 肘部法则与轮廓系数速查" }));
    expect(screen.getByRole("dialog", { name: /手肘拐点怎么找/ })).toBeInTheDocument();
    expect(container.querySelectorAll(".katex-error")).toHaveLength(0);

    // Slide 3: DBSCAN 公式卡 + 核心点/边界点/噪声点速查提示卡
    fireEvent.click(screen.getByRole("button", { name: "4. DBSCAN 密度破月牙" }));
    expect(screen.getByText(/核心公式 · DBSCAN ε-邻域与核心点条件/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "核心点/边界点/噪声点速查" }));
    expect(screen.getByRole("dialog", { name: /DBSCAN 三类点与密度可达定义/ })).toBeInTheDocument();
    expect(container.querySelectorAll(".katex-error")).toHaveLength(0);

    // Step 4: 关卡 1 RGB MSE 公式卡 + 关卡 2 调参秘籍提示卡 + 实验室选型速查提示卡
    fireEvent.click(screen.getByRole("button", { name: /进入 ④ 试验探究/ }));
    expect(screen.getByText(/量化指标 · 三维 RGB 均方误差/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /关卡 2 · 拯救双月牙/ }));
    fireEvent.click(screen.getByRole("button", { name: "ε 与 MinPts 调参秘籍" }));
    expect(screen.getByRole("dialog", { name: /DBSCAN 调参三步口诀/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /聚类算法对照实验室/ }));
    fireEvent.click(screen.getByRole("button", { name: "K-Means vs DBSCAN 选型速查" }));
    expect(screen.getByRole("dialog", { name: /什么时候选 K-Means/ })).toBeInTheDocument();
    expect(container.querySelectorAll(".katex-error")).toHaveLength(0);
  });
});
