import { rebalanceQuizOptions, type ClassroomQuizQuestion } from "../../../../classroom/types";

export type DiffusionPromptId = "sun_mountain" | "cat_face" | "rocket" | "sailboat";
export type DiffusionSchedule = "linear" | "cosine";
export type DiffusionStyleId = "balanced" | "dreamy" | "neon" | "sketch";

export interface DiffusionStylePreset {
  id: DiffusionStyleId;
  label: string;
  tag: string;
  steps: number;
  cfgScale: number;
  schedule: DiffusionSchedule;
  desc: string;
}

export const DIFFUSION_STYLE_PRESETS: DiffusionStylePreset[] = [
  {
    id: "balanced",
    label: "自然写实风",
    tag: "均衡",
    steps: 16,
    cfgScale: 7.5,
    schedule: "cosine",
    desc: "16 步余弦去噪 + CFG 7.5，轮廓清晰且色彩自然",
  },
  {
    id: "dreamy",
    label: "柔和粉彩风",
    tag: "柔和",
    steps: 14,
    cfgScale: 4.5,
    schedule: "cosine",
    desc: "降低 CFG 到 4.5，笔触更轻柔，留出想象空间",
  },
  {
    id: "neon",
    label: "高对比霓虹风",
    tag: "强引导",
    steps: 18,
    cfgScale: 11.5,
    schedule: "linear",
    desc: "高 CFG 贴近过曝临界，色彩浓烈边缘犀利",
  },
  {
    id: "sketch",
    label: "快绘草稿风",
    tag: "低步数",
    steps: 5,
    cfgScale: 6.5,
    schedule: "linear",
    desc: "仅 5 步快速成型，直观看到未消尽的高斯噪点颗粒",
  },
];

export function pickNextRandomSeed(currentSeed: number): number {
  const candidate = 100 + Math.floor(Math.random() * 8900);
  return candidate === currentSeed ? ((candidate + 137) % 8900) + 100 : candidate;
}

export type RgbColor = [number, number, number]; // 0..1
export type RgbPixelGrid = RgbColor[][]; // 16 x 16

export interface DiffusionPromptMeta {
  id: DiffusionPromptId;
  label: string;
  promptText: string;
  secondaryHint: string;
}

export interface DiffusionFrame {
  stepIdx: number;
  tLabel: string;
  image: RgbPixelGrid;
  mse: number;
  psnr: number;
  promptMatchPct: number;
  overSaturated: boolean;
}

export interface DiffusionSimResult {
  promptId: DiffusionPromptId;
  seed: number;
  steps: number;
  cfgScale: number;
  schedule: DiffusionSchedule;
  frames: DiffusionFrame[];
  finalFrame: DiffusionFrame;
  diagnosis: "understep_noisy" | "cfg_oversaturated" | "weak_prompt" | "clean_sharp";
  diagnosisText: string;
}

export const DIFFUSION_PROMPTS: DiffusionPromptMeta[] = [
  {
    id: "sun_mountain",
    label: "朝阳雪山",
    promptText: "晨光照耀金色山峰与蓝色天空",
    secondaryHint: "山体 + 红日 + 蓝天",
  },
  {
    id: "cat_face",
    label: "橘猫头像",
    promptText: "竖起双耳的萌系橘猫正脸特写",
    secondaryHint: "尖耳 + 碧眼 + 胡须",
  },
  {
    id: "rocket",
    label: "星空火箭",
    promptText: "喷射橘红尾焰冲向夜空的银白火箭",
    secondaryHint: "白箭身 + 红尾焰 + 深空",
  },
  {
    id: "sailboat",
    label: "碧海帆船",
    promptText: "白色三角帆船航行在碧蓝海面",
    secondaryHint: "白风帆 + 棕船身 + 海波",
  },
];

const PALETTE: Record<string, RgbColor> = {
  ".": [0.95, 0.98, 1.0],
  B: [0.16, 0.45, 0.85], // sky blue
  D: [0.06, 0.14, 0.34], // deep space / navy
  M: [0.32, 0.44, 0.56], // mountain slate
  W: [0.98, 0.99, 1.0], // white snow / sail
  S: [0.98, 0.52, 0.14], // sun orange
  Y: [0.99, 0.84, 0.22], // golden yellow
  G: [0.18, 0.65, 0.42], // emerald green
  C: [0.95, 0.62, 0.25], // cat ginger
  P: [0.96, 0.45, 0.55], // pink nose/blush
  K: [0.14, 0.17, 0.22], // dark ink
  R: [0.88, 0.24, 0.22], // rocket / flame red
  N: [0.58, 0.34, 0.18], // wood brown
  A: [0.12, 0.66, 0.72], // ocean teal
};

const RAW_TEMPLATES: Record<DiffusionPromptId, string[]> = {
  sun_mountain: [
    "BBBBBBBBBBBBBBBB",
    "BBBBBBBBBBBSYBBB",
    "BBBBBBBBBBSSSSBB",
    "BBBBBBBBBBBYYBBB",
    "BBBBBBWWBBBBBBBB",
    "BBBBBWWWWBBBBBBB",
    "BBBBWMMMMWBBBBBB",
    "BBBMMMMMMMMBBBWW",
    "BBMMMMMMMMMMBWWW",
    "BMMMMMMMMMMMMWMM",
    "BMMMMMMMMMMMMMMM",
    "GGGGGGGGGGGGGGGG",
    "GGGGAAAAGGGGGGGG",
    "GGGAAAAAAAGGGGGG",
    "GGAAAAAAAAAAGGGG",
    "AAAAAAAAAAAAAAAA",
  ],
  cat_face: [
    "................",
    "..KK........KK..",
    ".KCCK......KCCK.",
    ".KCPCK....KCPCK.",
    ".KCCCCKKKKCCCCK.",
    ".KCCCCCCCCCCCCK.",
    ".KCCKKCCCCKKCCK.",
    ".KCCGKCCCCGKCCK.",
    ".KCCCCCCCCCCCCK.",
    "KKCCCCPKKPCCCCKK",
    ".KCCCCCCCCCCCCK.",
    "KKCCCCCCCCCCCCKK",
    "..KCCCCCCCCCCK..",
    "...KKKKKKKKKK...",
    "....YYYYYYYY....",
    "................",
  ],
  rocket: [
    "DDDDDDDDDDDDDDDD",
    "DDDDDDDWDDDDDDYD",
    "DYDDDDWWWDDDDDDD",
    "DDDDDDWRWDDDDDDD",
    "DDDDDWWBWWDDDDDD",
    "DDDDDWWBWWDDDDDD",
    "DDDDDWWWWWDDYDDD",
    "DDDDDWWWWWDDDDDD",
    "DDDDDWWWWWDDDDDD",
    "DDDDKRRRRRKDDDDD",
    "DDDKRRRRRRRKDDDD",
    "DDDDDDSSSDDDDDDD",
    "DDDDDSYYSDDDDDDD",
    "DYDDDDSSDDDDDDYD",
    "DDDDDDYDDDDDDDDD",
    "DDDDDDDDDDDDDDDD",
  ],
  sailboat: [
    "BBBBBBBBBBBBBBBB",
    "BBBBBBBBYBBBBBBB",
    "BBBBBBBBYYBBBBBB",
    "BBBBBBBWWBBBBBBB",
    "BBBBBBBWWWBBBBBB",
    "BBBBBBBWWWWBBBBB",
    "BBBBBBBWWWWWBBBB",
    "BBBBBBBWWWWWWBBB",
    "BBBBBBBWWWWWWWBB",
    "BBBBBBBBKBBBBBBB",
    "BBBBNNNNNNNNNNNB",
    "BBBBBNNNNNNNNNBB",
    "AAAAAAAAAAAAAAAA",
    "AAAWWAAAAAAAWWAA",
    "DDDDDDDDDDDDDDDD",
    "DDDDDDDDDDDDDDDD",
  ],
};

export function getPromptTemplateGrid(id: DiffusionPromptId): RgbPixelGrid {
  const rows = RAW_TEMPLATES[id];
  return rows.map((row) =>
    Array.from(row).map((ch) => {
      const col = PALETTE[ch] ?? PALETTE["."];
      return [col[0], col[1], col[2]] as RgbColor;
    }),
  );
}

function makeRng(seed: number): () => number {
  let s = (Math.abs(Math.round(seed)) % 2147483646) + 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

export function makeSeededNoiseGrid(seed: number): RgbPixelGrid {
  const rng = makeRng(seed * 97 + 13);
  return Array.from({ length: 16 }, () =>
    Array.from({ length: 16 }, () => {
      const nR = (rng() + rng() - 1) * 1.15;
      const nG = (rng() + rng() - 1) * 1.15;
      const nB = (rng() + rng() - 1) * 1.15;
      return [nR, nG, nB] as RgbColor;
    }),
  );
}

export function computeAlphaBar(
  t: number,
  totalT: number,
  schedule: DiffusionSchedule = "linear",
): number {
  const frac = clamp01(t / Math.max(1, totalT));
  if (schedule === "cosine") {
    const val = Math.cos(((frac + 0.008) / 1.008) * (Math.PI / 2));
    return clamp01(val * val);
  }
  return clamp01(1 - frac * 0.985);
}

export function applyForwardNoise(
  clean: RgbPixelGrid,
  noise: RgbPixelGrid,
  alphaBar: number,
): RgbPixelGrid {
  const sigW = Math.sqrt(clamp01(alphaBar));
  const noiseW = Math.sqrt(Math.max(0, 1 - clamp01(alphaBar)));

  return clean.map((row, r) =>
    row.map((px, c) => {
      const nPx = noise[r][c];
      return [
        clamp01(0.5 + (px[0] * 2 - 1) * sigW * 0.5 + nPx[0] * noiseW * 0.45),
        clamp01(0.5 + (px[1] * 2 - 1) * sigW * 0.5 + nPx[1] * noiseW * 0.45),
        clamp01(0.5 + (px[2] * 2 - 1) * sigW * 0.5 + nPx[2] * noiseW * 0.45),
      ] as RgbColor;
    }),
  );
}

export function computeGridPsnr(target: RgbPixelGrid, test: RgbPixelGrid): {
  mse: number;
  psnr: number;
} {
  let err = 0;
  let count = 0;
  for (let r = 0; r < 16; r += 1) {
    for (let c = 0; c < 16; c += 1) {
      for (let ch = 0; ch < 3; ch += 1) {
        const d = target[r][c][ch] - test[r][c][ch];
        err += d * d;
        count += 1;
      }
    }
  }
  const mse = err / Math.max(1, count);
  const psnr = mse <= 1e-6 ? 40 : Math.min(40, 10 * Math.log10(1 / mse));
  return {
    mse: Number(mse.toFixed(5)),
    psnr: Number(psnr.toFixed(2)),
  };
}

export function simulateReverseDiffusion(params: {
  promptId: DiffusionPromptId;
  seed: number;
  steps: number;
  cfgScale: number;
  schedule: DiffusionSchedule;
}): DiffusionSimResult {
  const safeSteps = Math.max(2, Math.min(25, Math.round(params.steps)));
  const clean = getPromptTemplateGrid(params.promptId);
  const distractorId: DiffusionPromptId =
    params.promptId === "sun_mountain" ? "rocket" : "sun_mountain";
  const distractor = getPromptTemplateGrid(distractorId);
  const baseNoise = makeSeededNoiseGrid(params.seed);

  // 高 CFG 产生对比过曝与硬裁切色斑，低 CFG 忽略文本提示词，低步数保留浓重残噪
  const overSatPenalty = params.cfgScale > 10.5 ? (params.cfgScale - 10.5) * 0.16 : 0;
  const promptAdherence = clamp01(Math.min(1, params.cfgScale / 5.0));
  const stepPenalty = Math.max(0, (12 - safeSteps) / 11);
  // 为不同 Seed 引入确定性的低频色调与光照纹理变化，保持主轮廓清晰可辨的同时产生可见的构图氛围差异
  const seedInt = Math.abs(Math.round(params.seed));
  const seedPhase = ((seedInt * 1.6180339) % 1) * Math.PI * 2;
  const seedTone = Math.sin(seedPhase) * 0.04;
  const seedWaveFreq = 0.35 + (seedInt % 7) * 0.04;

  const frames: DiffusionFrame[] = [];

  for (let s = 0; s <= safeSteps; s += 1) {
    const prog = s / safeSteps;
    const curvedProg =
      params.schedule === "cosine"
        ? Math.sin((prog * Math.PI) / 2)
        : Math.pow(prog, 0.85);

    // 残余未清除噪声随步数增多、进度前进迅速消减
    const residualNoise = Math.max(
      0.015 + stepPenalty * 0.24,
      (1 - curvedProg) * 0.96,
    );
    const sigStrength = clamp01(curvedProg * (1 - stepPenalty * 0.32));
    const satBoost = s === safeSteps ? 1 + overSatPenalty * 1.4 : 1 + overSatPenalty * curvedProg;

    const image: RgbPixelGrid = clean.map((row, r) =>
      row.map((px, c) => {
        const altPx = distractor[r][c];
        const nPx = baseNoise[r][c];
        const lowFreq =
          Math.sin(r * seedWaveFreq + seedPhase) *
          Math.cos(c * seedWaveFreq - seedPhase * 0.7) *
          0.06;
        return [0, 1, 2].map((ch) => {
          const cond = px[ch] * promptAdherence + altPx[ch] * (1 - promptAdherence);
          const seedVar =
            lowFreq +
            (ch === 0 ? seedTone : ch === 1 ? seedTone * 0.25 : -seedTone);
          const guided = 0.5 + (cond + seedVar - 0.5) * satBoost;
          const val = 0.5 + (guided - 0.5) * sigStrength + nPx[ch] * residualNoise * 0.52;
          return clamp01(val);
        }) as RgbColor;
      }),
    );

    const { mse, psnr } = computeGridPsnr(clean, image);
    const overSaturated = params.cfgScale >= 12.5 && s >= safeSteps - 1;
    const matchRaw =
      sigStrength * promptAdherence * 100 -
      overSatPenalty * 18 -
      stepPenalty * 32;
    const promptMatchPct = Math.round(clamp01(matchRaw / 100) * 100);

    frames.push({
      stepIdx: s,
      tLabel: s === 0 ? "T(纯雪花)" : s === safeSteps ? "0(成图)" : `t=${safeSteps - s}`,
      image,
      mse,
      psnr,
      promptMatchPct,
      overSaturated,
    });
  }

  const finalFrame = frames[frames.length - 1];
  let diagnosis: DiffusionSimResult["diagnosis"] = "clean_sharp";
  let diagnosisText = `经过 ${safeSteps} 步耐心去噪与适中 CFG(${params.cfgScale.toFixed(1)}) 引导，画面清晰还原且色彩自然（PSNR ${finalFrame.psnr.toFixed(1)} dB）！`;

  if (finalFrame.overSaturated) {
    diagnosis = "cfg_oversaturated";
    diagnosisText = `CFG=${params.cfgScale.toFixed(1)} 过强：模型被硬扯向关键词极端色彩，出现高饱和色斑失真！请调回 6～9 区间。`;
  } else if (safeSteps < 8) {
    diagnosis = "understep_noisy";
    diagnosisText = `仅去噪 ${safeSteps} 步过于仓促，画面残留大量高斯雪花噪点（PSNR ${finalFrame.psnr.toFixed(1)} dB）。建议提升到 16 步以上！`;
  } else if (params.cfgScale < 2.5) {
    diagnosis = "weak_prompt";
    diagnosisText = `CFG=${params.cfgScale.toFixed(1)} 几乎放飞提示词约束，画面偏向随机平均图而偏离文字指令。`;
  }

  return {
    promptId: params.promptId,
    seed: params.seed,
    steps: safeSteps,
    cfgScale: params.cfgScale,
    schedule: params.schedule,
    frames,
    finalFrame,
    diagnosis,
    diagnosisText,
  };
}

export function buildDiffusionSandboxScript(
  payload: { prompt: string; steps: number; cfg: number; seed: number },
  userCode: string,
): string {
  return [
    "import json",
    `DIFF_STATE = json.loads(${JSON.stringify(JSON.stringify(payload))})`,
    userCode,
  ].join("\n");
}

const RAW_DIFFUSION_QUIZ: ClassroomQuizQuestion[] = [
  {
    id: "diff-q1",
    prompt: "在扩散模型（Diffusion）的前向加噪与反向去噪过程中，神经网络在训练时真正学习预测的目标是什么？",
    options: [
      { key: "A", text: "准确预测每一步混入的高斯噪声，再分多步减除" },
      { key: "B", text: "死记硬背网上十亿张图片 JPG 文件名" },
      { key: "C", text: "在画布正中心先画出一个纯黑方框然后再用橡皮擦随意抹掉" },
      { key: "D", text: "利用均值平滑滤镜一脚把全部彩色像素强行平均变成单调灰色" },
    ],
    answer: "A",
    explanation: "从完全没有画作的雪花里直接一步猜出整幅画太难了；让网络预测当前一步「多加了哪一丁点噪声」并分 15～50 步减掉，稳定性大大提高。",
  },
  {
    id: "diff-q2",
    prompt: "当文生图生成过程中只设置极少的推理步数（如 3 步）vs 设置 15～20 步时，画面通常呈现怎样的对比？",
    options: [
      { key: "A", text: "3 步比 20 步细节更锐利清晰，色彩没有任何杂点" },
      { key: "B", text: "步数越多会导致原图信号完全消失只剩纯随机白噪" },
      { key: "C", text: "3 步仍残留明显雪花；充足步数轮廓更清晰" },
      { key: "D", text: "去噪步数只改文件名字而不改像素" },
    ],
    answer: "C",
    explanation: "每一步反向去噪只能安全消去一小部分不确定噪声；步数过少会保留明显噪点，适度增加步数能逐步雕刻纹理细节。",
  },
  {
    id: "diff-q3",
    prompt: "如果在使用文生图工具时，把提示词引导强度（CFG Scale）调到极端数值（如 16 以上），往往会产生什么不良效果？",
    options: [
      { key: "A", text: "图片自动变成透明并删光所有图层" },
      { key: "B", text: "电脑会自动切换到传统手写逻辑回归表格算法不再画图" },
      { key: "C", text: "提示词引导完全归零，导致生成出来的内容与输入文字毫无关联" },
      { key: "D", text: "过度放大指引信号，导致色彩过曝与纹理失真" },
    ],
    answer: "D",
    explanation: "CFG 利用「有文字方向 - 无文字方向」进行外推放大；适量（约 6～9）能紧扣描述，过度放大（≥14）会让像素冲撞到边界极限产生色斑过曝。",
  },
  {
    id: "diff-q4",
    prompt: "当输入完全相同的文字提示词、步数和 CFG 参数时，固定「随机种子（Seed）」和更换另一个 Seed 会有什么作用？",
    options: [
      { key: "A", text: "无论怎么换 Seed，两张图永远逐像素一样" },
      { key: "B", text: "固定 Seed 可精准复现；换新 Seed 会重新构图" },
      { key: "C", text: "Seed 数值越高代表显卡越贵，低于 100 只能画出黑白灰度线条" },
      { key: "D", text: "更换 Seed 会把扩散模型强行退化成卷积手写数字识别模型" },
    ],
    answer: "B",
    explanation: "Seed 决定了第 0 步那团初始高斯噪声的分布样式；同 Seed 配同超参可复现，换 Seed 则催生多样变体。",
  },
  {
    id: "diff-q5",
    prompt: "为什么现代主流文生图系统（如 Stable Diffusion）要引入「潜空间扩散（Latent Diffusion）」，而不是直接在 1024×1024 原像素图上加减噪？",
    options: [
      { key: "A", text: "压缩到低维潜空间去噪能大幅节省显存耗时" },
      { key: "B", text: "因为原图像素格没有办法转换成浮点数参与加减法与乘法运算" },
      { key: "C", text: "因为在潜空间里可以省略所有神经网络直接输出现成网页代码" },
      { key: "D", text: "高清彩图本来就无噪声而不必去噪" },
    ],
    answer: "A",
    explanation: "潜空间把高分辨率图像压缩成紧凑的低维语义张量（通常长宽缩小 8 倍），在潜空间跑多轮去噪后最后再用解码器还原高清画质。",
  },
];

export const DIFFUSION_QUIZ_QUESTIONS: ClassroomQuizQuestion[] = rebalanceQuizOptions(
  RAW_DIFFUSION_QUIZ,
  ["A", "C", "D", "B", "A"],
);
