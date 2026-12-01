import { rebalanceQuizOptions, type ClassroomQuizQuestion } from "../../../../classroom/types";

export type PhotoSceneKey = "ginkgo_campus" | "sunset_lake" | "sakura_library";
export type ClusterPresetKey =
  | "four_blobs"
  | "two_moons"
  | "noisy_rings"
  | "varied_density";
export type KMeansInitMode = "bad_trap" | "random" | "kmeans_pp";
export type ClusterAlgoMode = "kmeans" | "dbscan";
export type DbscanRole = "core" | "border" | "noise";

export type RgbTuple = [number, number, number];

export interface CampusPhotoData {
  key: PhotoSceneKey;
  title: string;
  subtitle: string;
  width: number;
  height: number;
  pixels: RgbTuple[];
}

export interface PaletteSwatch {
  index: number;
  rgb: RgbTuple;
  hex: string;
  css: string;
  count: number;
  ratio: number;
}

export interface PhotoQuantizationResult {
  scene: CampusPhotoData;
  K: number;
  palette: PaletteSwatch[];
  assignments: number[];
  quantizedPixels: RgbTuple[];
  sse: number;
  mse: number;
}

export interface CompressionStats {
  pixelCount: number;
  K: number;
  rawBitsPerPixel: number;
  rawBytes: number;
  paletteBytes: number;
  bitsPerIndex: number;
  indexBytes: number;
  compressedBytes: number;
  savedBytes: number;
  savingsPercent: number;
  compressionRatio: number;
}

export interface Rgb3DPointProjection {
  x2d: number;
  y2d: number;
  depth: number;
  scale: number;
}

export interface ManualSeedPkResult {
  directResult: PhotoQuantizationResult;
  convergedResult: PhotoQuantizationResult;
  kmeansPpResult: PhotoQuantizationResult;
}

export interface ClusterPoint {
  id: string;
  name: string;
  x: number;
  y: number;
  trueGroup: number;
  isNoise?: boolean;
}

export interface KMeansFrame {
  step: number;
  round: number;
  phase: "init" | "assign" | "update" | "converged";
  centroids: [number, number][];
  prevCentroids?: [number, number][];
  assignments: number[];
  sse: number;
  movedDist: number;
  reassignedCount: number;
  note: string;
}

export interface KMeansTraceResult {
  K: number;
  initMode: KMeansInitMode;
  frames: KMeansFrame[];
  finalCentroids: [number, number][];
  finalAssignments: number[];
  finalSse: number;
  iterations: number;
  ari: number;
  silhouette: number;
}

export interface KMeansPlusPlusStep {
  seedIndex: number;
  chosenSeeds: [number, number][];
  newSeedPointIndex: number;
  d2Weights: number[];
  probabilities: number[];
  maxProb: number;
  note: string;
}

export interface InitTrialResult {
  trial: number;
  randomSse: number;
  randomAri: number;
  kmeansPpSse: number;
  kmeansPpAri: number;
}

export interface InitStabilityBenchmark {
  trials: InitTrialResult[];
  randomMeanSse: number;
  randomMaxSse: number;
  randomMinSse: number;
  randomSuccessCount: number;
  ppMeanSse: number;
  ppMaxSse: number;
  ppMinSse: number;
  ppSuccessCount: number;
}

export interface ElbowPoint {
  K: number;
  sse: number;
  silhouette: number;
}

export interface SilhouetteBarItem {
  pointId: string;
  name: string;
  clusterId: number;
  score: number;
}

export interface SilhouetteClusterBlade {
  clusterId: number;
  size: number;
  meanScore: number;
  negativeCount: number;
  bars: SilhouetteBarItem[];
}

export interface SilhouetteProfile {
  avgScore: number;
  validCount: number;
  negativeCount: number;
  blades: SilhouetteClusterBlade[];
}

export interface KDistancePoint {
  rank: number;
  pointId: string;
  name: string;
  kDist: number;
  isNoiseTruth: boolean;
}

export interface KDistanceResult {
  k: number;
  sorted: KDistancePoint[];
  suggestedEps: number;
  maxDist: number;
}

export interface DbscanResult {
  eps: number;
  minPts: number;
  labels: number[];
  roles: DbscanRole[];
  neighborCounts: number[];
  clusterCount: number;
  coreCount: number;
  borderCount: number;
  noiseCount: number;
  ari: number;
  silhouette: number;
}

export interface DbscanTraceFrame {
  step: number;
  activeClusterId: number;
  seedPointIdx: number | null;
  wavePointIndices: number[];
  labels: number[];
  roles: DbscanRole[];
  note: string;
}

export interface DbscanTraceResult extends DbscanResult {
  frames: DbscanTraceFrame[];
}

export interface ClusterLabLog {
  id: string;
  summary: string;
  preset: ClusterPresetKey;
  algo: ClusterAlgoMode;
  paramLabel: string;
  clusters: number;
  noiseCount: number;
  ari: number;
  silhouette: number;
}

export const PHOTO_SCENE_META: Record<
  PhotoSceneKey,
  { title: string; subtitle: string; badge: string }
> = {
  ginkgo_campus: {
    title: "金秋银杏教学楼",
    subtitle: "渐变晴空 + 立体银杏 + 光影红砖楼 + 林荫草坪",
    badge: "48×30 · 1,440 像素",
  },
  sunset_lake: {
    title: "晚霞静湖山影",
    subtitle: "暮紫橙霞 + 炽金落日 + 重峦远山 + 波光湖面",
    badge: "48×30 · 1,440 像素",
  },
  sakura_library: {
    title: "春樱图书馆",
    subtitle: "澄澈春空 + 粉樱花海 + 光影白馆 + 落樱草坡",
    badge: "48×30 · 1,440 像素",
  },
};

export const CLUSTER_PRESET_META: Record<
  ClusterPresetKey,
  { label: string; badge: string; desc: string }
> = {
  four_blobs: {
    label: "四季社团方阵（球状 4 簇）",
    badge: "48 点 · K-Means 主场",
    desc: "4 个紧凑清晰的球状样本簇，专治初始点扎堆卡死，直观对比 K-Means++ 远距选种与肘部拐点 K=4。",
  },
  two_moons: {
    label: "交错双月牙 + 离群噪点",
    badge: "48 点 · DBSCAN 破局",
    desc: "两条弯曲交错的半月与 4 颗孤立噪点。K-Means 只按直线切距离会被迫从中间劈断月牙；DBSCAN 顺着高密度链条自动串成两条月牙并揪出噪点。",
  },
  noisy_rings: {
    label: "大小同心环 + 角落噪点",
    badge: "64 点 · 环形挑战",
    desc: "内圈与外环中心重合，任何把质心放在圆心的直线切分（K-Means）都会彻底失效；DBSCAN 凭局部密度完美分离内外两环。",
  },
  varied_density: {
    label: "高低双密度簇（DBSCAN 盲区）",
    badge: "48 点 · 变密度陷阱",
    desc: "左侧为高密紧缩团，右侧为宽幅稀疏团且两团间距小于稀疏团内部步长。单一固定 ε 在此必然翻车：ε 小则稀疏团全成噪点，ε 大则两团直接粘连合并！",
  },
};

function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

export function rgbToHex(rgb: RgbTuple): string {
  return (
    "#" +
    rgb
      .map((c) => clampByte(c).toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase()
  );
}

export function rgbToCss(rgb: RgbTuple): string {
  return `rgb(${clampByte(rgb[0])}, ${clampByte(rgb[1])}, ${clampByte(rgb[2])})`;
}

export function computeRgbCompressionStats(
  pixelCount: number,
  requestedK: number,
): CompressionStats {
  const n = Math.max(1, Math.round(pixelCount));
  const K = Math.max(1, Math.min(256, Math.round(requestedK)));
  const rawBitsPerPixel = 24;
  const rawBytes = n * 3;
  const paletteBytes = K * 3;
  const bitsPerIndex = K <= 1 ? 0 : Math.ceil(Math.log2(K));
  const indexBytes = Math.ceil((n * bitsPerIndex) / 8);
  const compressedBytes = paletteBytes + indexBytes;
  const savedBytes = Math.max(0, rawBytes - compressedBytes);
  const savingsPercent = Number(((savedBytes / rawBytes) * 100).toFixed(1));
  const compressionRatio = Number((rawBytes / Math.max(1, compressedBytes)).toFixed(2));
  return {
    pixelCount: n,
    K,
    rawBitsPerPixel,
    rawBytes,
    paletteBytes,
    bitsPerIndex,
    indexBytes,
    compressedBytes,
    savedBytes,
    savingsPercent,
    compressionRatio,
  };
}

export function projectRgbTo2D(
  rgb: RgbTuple,
  yawDeg: number,
  pitchDeg: number,
): Rgb3DPointProjection {
  const nx = rgb[0] / 255 - 0.5;
  const ny = rgb[1] / 255 - 0.5;
  const nz = rgb[2] / 255 - 0.5;

  const yaw = (yawDeg * Math.PI) / 180;
  const pitch = (pitchDeg * Math.PI) / 180;
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const cosP = Math.cos(pitch);
  const sinP = Math.sin(pitch);

  // 先绕 Y 轴旋转，再绕 X 轴俯仰
  const rx = nx * cosY + nz * sinY;
  const rz1 = -nx * sinY + nz * cosY;
  const ry = ny * cosP - rz1 * sinP;
  const rz = ny * sinP + rz1 * cosP;

  const cameraDist = 2.6;
  const scale = cameraDist / (cameraDist - rz);
  return {
    x2d: rx * scale,
    y2d: -ry * scale,
    depth: rz,
    scale,
  };
}

export function buildCampusPhoto(sceneKey: PhotoSceneKey): CampusPhotoData {
  const width = 48;
  const height = 30;
  const rng = createMulberry32(
    sceneKey === "ginkgo_campus" ? 701 : sceneKey === "sunset_lake" ? 702 : 703,
  );
  const pixels: RgbTuple[] = [];
  const meta = PHOTO_SCENE_META[sceneKey];

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const jitter = Math.round((rng() - 0.5) * 8);
      let rgb: RgbTuple;

      if (sceneKey === "ginkgo_campus") {
        const treeDist = Math.hypot((x - 14) / 7.8, (y - 12.6) / 7.0);
        const cloud1 = Math.hypot((x - 24) / 5.2, (y - 4.8) / 2.2);
        const cloud2 = Math.hypot((x - 9) / 4.2, (y - 4.2) / 1.9);
        const inBuilding = x >= 29 && x <= 44 && y >= 7 && y <= 20;
        const isRoof = x >= 28 && x <= 45 && y >= 5 && y <= 7;
        const isWindow =
          inBuilding &&
          x >= 31 &&
          x <= 42 &&
          (x - 31) % 4 <= 1 &&
          ((y >= 10 && y <= 12) || (y >= 15 && y <= 17));
        const isDoor = inBuilding && x >= 35 && x <= 38 && y >= 17 && y <= 20;
        const isTrunk = x >= 13 && x <= 15 && y >= 17 && y <= 21;
        const isPath = y >= 21 && Math.abs(x - (21 + (y - 21) * 1.15)) <= 2.6;
        const treeShadow = y >= 21 && Math.abs(x - 14) <= 6.5 && y <= 24;

        if (y >= 21) {
          if (isPath) {
            const pathLight = (y - 21) * 2.5 + ((x + y) % 3 === 0 ? -8 : 6);
            rgb = [212 + pathLight, 202 + pathLight, 180 + pathLight];
          } else {
            const grassGrad = (y - 21) * 2.6;
            const shade = treeShadow ? -24 : 0;
            rgb = [
              38 + grassGrad * 0.5 + shade + jitter,
              136 + grassGrad + shade + jitter,
              64 + grassGrad * 0.4 + shade + jitter,
            ];
          }
        } else if (isTrunk) {
          const lit = x === 13 ? 16 : x === 15 ? -14 : 0;
          rgb = [104 + lit, 66 + lit, 38 + Math.round(lit * 0.5)];
        } else if (treeDist <= 1.0) {
          // 银杏树冠由左上向右下形成丰富金黄→琥珀渐变
          const sunAngle = ((x - 10) * 0.65 + (y - 8) * 0.75) / 14;
          const foliageTex = ((x * 7 + y * 13) % 5) - 2;
          rgb = [
            252 - sunAngle * 34 + foliageTex * 3 + jitter,
            214 - sunAngle * 56 + foliageTex * 4 + jitter,
            52 - sunAngle * 24 + jitter,
          ];
        } else if (isDoor) {
          rgb = [94, 58, 42];
        } else if (isWindow) {
          const skyRef = (y - 10) * 4;
          rgb = [208 + skyRef, 230 + Math.round(skyRef * 0.5), 248];
        } else if (isRoof) {
          const roofShade = y === 5 ? 18 : y === 7 ? -12 : 0;
          rgb = [126 + roofShade, 44 + Math.round(roofShade * 0.4), 38 + Math.round(roofShade * 0.3)];
        } else if (inBuilding) {
          const wallGrad = (x - 29) * 1.8;
          const mortar = (x + y) % 3 === 0 ? -10 : 4;
          rgb = [
            196 - wallGrad + mortar + jitter,
            78 - Math.round(wallGrad * 0.6) + mortar,
            64 - Math.round(wallGrad * 0.5) + mortar,
          ];
        } else if (cloud1 <= 1.0 || cloud2 <= 1.0) {
          const underside = y >= 5 ? -18 : 0;
          rgb = [250 + underside, 252 + underside, 255 + Math.round(underside * 0.4)];
        } else {
          const skyT = y / 21;
          rgb = [
            52 + Math.round(skyT * 102),
            134 + Math.round(skyT * 74),
            224 + Math.round(skyT * 22),
          ];
        }
      } else if (sceneKey === "sunset_lake") {
        const sunDist = Math.hypot(x - 24, y - 12.5);
        const farMountain =
          17 -
          Math.max(
            0,
            Math.round(
              5.5 * Math.exp(-Math.pow((x - 11) / 8.5, 2)) +
                6.4 * Math.exp(-Math.pow((x - 36) / 9.0, 2)),
            ),
          );
        const nearMountain =
          19 -
          Math.max(
            0,
            Math.round(
              4.8 * Math.exp(-Math.pow((x - 6) / 6.5, 2)) +
                5.4 * Math.exp(-Math.pow((x - 41) / 7.5, 2)),
            ),
          );
        const shimmerHalfWidth = 1.2 + (y - 19) * 0.32;
        const isReflection =
          y >= 19 &&
          Math.abs(x - 24) <= shimmerHalfWidth &&
          ((x + y) % 2 === 0 || Math.abs(x - 24) <= 1.2);

        if (y >= 19) {
          const lakeT = (y - 19) / 11;
          if (isReflection) {
            rgb = [
              252 - lakeT * 28,
              204 - lakeT * 52 + jitter,
              92 - lakeT * 24,
            ];
          } else {
            const ripple = y % 2 === 0 ? 6 : -6;
            rgb = [
              26 + lakeT * 28 + ripple + jitter,
              74 + lakeT * 46 + ripple,
              134 + lakeT * 34 + jitter,
            ];
          }
        } else if (y >= nearMountain) {
          const mGrad = (y - nearMountain) * 4;
          rgb = [34 + mGrad * 0.4 + jitter, 40 + mGrad * 0.4, 70 + mGrad * 0.5];
        } else if (y >= farMountain) {
          const fGrad = (y - farMountain) * 3;
          rgb = [76 + fGrad * 0.5 + jitter, 68 + fGrad * 0.4, 114 + fGrad * 0.4];
        } else if (sunDist <= 3.6) {
          const core = 1 - sunDist / 3.6;
          rgb = [255, 212 + Math.round(core * 38), 96 + Math.round(core * 82)];
        } else if (sunDist <= 8.0) {
          const glow = 1 - (sunDist - 3.6) / 4.4;
          const t = y / 19;
          rgb = [
            clampByte(142 + t * 98 + glow * 45 + jitter),
            clampByte(68 + t * 90 + glow * 52),
            clampByte(126 - t * 52 + glow * 16 + jitter),
          ];
        } else {
          const t = y / 19;
          rgb = [
            clampByte(62 + t * 176 + jitter),
            clampByte(46 + t * 104),
            clampByte(132 - t * 62 + jitter),
          ];
        }
      } else {
        const canopy1 = Math.hypot((x - 13.5) / 9.2, (y - 12.0) / 7.2);
        const canopy2 = Math.hypot((x - 36.5) / 6.8, (y - 14.2) / 5.8);
        const inLib = x >= 20 && x <= 34 && y >= 7 && y <= 20;
        const isGlass = inLib && x >= 22 && x <= 32 && y >= 10 && y <= 17 && x % 2 === 0;
        const isTrunk =
          (x >= 12 && x <= 14 && y >= 17 && y <= 21) ||
          (x >= 36 && x <= 37 && y >= 18 && y <= 21);

        if (y >= 21) {
          const petalPool = Math.hypot(x - 13.5, (y - 23) * 2.1) <= 5.2;
          const grassT = (y - 21) / 9;
          if (petalPool && (x + y) % 3 !== 0) {
            rgb = [244 - grassT * 18, 184 - grassT * 16, 204 - grassT * 14];
          } else {
            rgb = [
              48 + grassT * 32 + jitter,
              146 + grassT * 36 + jitter,
              84 + grassT * 24 + jitter,
            ];
          }
        } else if (isTrunk) {
          rgb = [94 + (x % 2) * 12, 66, 56];
        } else if (canopy1 <= 1.0 || canopy2 <= 1.0) {
          const d = Math.min(canopy1, canopy2);
          const petalLight = (1 - d) * 26 + (((x * 5 + y * 11) % 3) - 1) * 10;
          rgb = [
            clampByte(234 + petalLight * 0.8 + jitter),
            clampByte(132 + petalLight * 1.9 + jitter),
            clampByte(172 + petalLight * 1.4),
          ];
        } else if (isGlass) {
          const glassT = (y - 10) / 7;
          rgb = [108 + glassT * 42, 174 + glassT * 34, 218 + glassT * 20];
        } else if (inLib) {
          const wallT = (x - 20) / 14;
          rgb = [244 - wallT * 32, 246 - wallT * 28, 250 - wallT * 22];
        } else {
          const skyT = y / 21;
          rgb = [
            78 + Math.round(skyT * 86),
            162 + Math.round(skyT * 54),
            234 + Math.round(skyT * 14),
          ];
        }
      }

      pixels.push([clampByte(rgb[0]), clampByte(rgb[1]), clampByte(rgb[2])]);
    }
  }

  return {
    key: sceneKey,
    title: meta.title,
    subtitle: meta.subtitle,
    width,
    height,
    pixels,
  };
}

function rgbSqDist(a: RgbTuple, b: RgbTuple): number {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return dr * dr + dg * dg + db * db;
}

function finalizePhotoQuantization(
  scene: CampusPhotoData,
  centroids: RgbTuple[],
  assignments: number[],
): PhotoQuantizationResult {
  const pixels = scene.pixels;
  const n = pixels.length;
  const K = centroids.length;

  const rawCounts = new Array<number>(K).fill(0);
  for (let i = 0; i < n; i += 1) {
    rawCounts[assignments[i]] += 1;
  }
  const order = Array.from({ length: K }, (_, k) => k).sort(
    (a, b) => rawCounts[b] - rawCounts[a],
  );
  const remap = new Array<number>(K).fill(0);
  order.forEach((oldIdx, sortedIdx) => {
    remap[oldIdx] = sortedIdx;
  });

  const sortedAssignments = assignments.map((old) => remap[old]);
  const palette: PaletteSwatch[] = order.map((oldIdx, sortedIdx) => {
    const rgb = centroids[oldIdx];
    const count = rawCounts[oldIdx];
    return {
      index: sortedIdx,
      rgb,
      hex: rgbToHex(rgb),
      css: rgbToCss(rgb),
      count,
      ratio: Number(((count / Math.max(1, n)) * 100).toFixed(1)),
    };
  });

  let sse = 0;
  const quantizedPixels: RgbTuple[] = sortedAssignments.map((idx, i) => {
    const swatchRgb = palette[idx]?.rgb ?? pixels[i];
    sse += rgbSqDist(pixels[i], swatchRgb);
    return swatchRgb;
  });

  return {
    scene,
    K,
    palette,
    assignments: sortedAssignments,
    quantizedPixels,
    sse: Math.round(sse),
    mse: Number((sse / Math.max(1, n)).toFixed(1)),
  };
}

function runRgbKMeansFromCentroids(
  scene: CampusPhotoData,
  initialCentroids: RgbTuple[],
  maxIter = 18,
): PhotoQuantizationResult {
  const pixels = scene.pixels;
  const n = pixels.length;
  const K = initialCentroids.length;
  const centroids: RgbTuple[] = initialCentroids.map((c) => [c[0], c[1], c[2]]);
  const assignments = new Array<number>(n).fill(0);

  for (let iter = 0; iter < maxIter; iter += 1) {
    let changed = false;
    for (let i = 0; i < n; i += 1) {
      let bestK = 0;
      let bestD = rgbSqDist(pixels[i], centroids[0]);
      for (let k = 1; k < K; k += 1) {
        const d = rgbSqDist(pixels[i], centroids[k]);
        if (d < bestD) {
          bestD = d;
          bestK = k;
        }
      }
      if (assignments[i] !== bestK) {
        assignments[i] = bestK;
        changed = true;
      }
    }

    if (iter === maxIter - 1) break;

    const sums: [number, number, number][] = Array.from({ length: K }, () => [0, 0, 0]);
    const counts = new Array<number>(K).fill(0);
    for (let i = 0; i < n; i += 1) {
      const g = assignments[i];
      sums[g][0] += pixels[i][0];
      sums[g][1] += pixels[i][1];
      sums[g][2] += pixels[i][2];
      counts[g] += 1;
    }

    for (let k = 0; k < K; k += 1) {
      if (counts[k] > 0) {
        centroids[k] = [
          Math.round(sums[k][0] / counts[k]),
          Math.round(sums[k][1] / counts[k]),
          Math.round(sums[k][2] / counts[k]),
        ];
      } else {
        let worstIdx = 0;
        let worstErr = -1;
        for (let i = 0; i < n; i += 1) {
          const err = rgbSqDist(pixels[i], centroids[assignments[i]]);
          if (err > worstErr) {
            worstErr = err;
            worstIdx = i;
          }
        }
        centroids[k] = [...pixels[worstIdx]];
      }
    }
    if (!changed && iter > 0) break;
  }

  return finalizePhotoQuantization(scene, centroids, assignments);
}

export function quantizeCampusPhoto(
  scene: CampusPhotoData,
  requestedK: number,
): PhotoQuantizationResult {
  const pixels = scene.pixels;
  const n = pixels.length;
  const K = Math.max(1, Math.min(12, Math.round(requestedK)));
  const rng = createMulberry32(2026 + K * 37);

  // K-Means++ 确定性 RGB 初始色选取
  const centroids: RgbTuple[] = [];
  const firstIdx = Math.floor(rng() * n);
  centroids.push([...pixels[firstIdx]]);

  const minSqDists = new Array<number>(n).fill(Number.POSITIVE_INFINITY);
  for (let c = 1; c < K; c += 1) {
    let totalWeight = 0;
    const prev = centroids[c - 1];
    for (let i = 0; i < n; i += 1) {
      const d = rgbSqDist(pixels[i], prev);
      if (d < minSqDists[i]) minSqDists[i] = d;
      totalWeight += minSqDists[i];
    }
    let nextIdx = 0;
    if (totalWeight > 0) {
      let target = rng() * totalWeight;
      for (let i = 0; i < n; i += 1) {
        target -= minSqDists[i];
        if (target <= 0) {
          nextIdx = i;
          break;
        }
      }
    } else {
      nextIdx = c % n;
    }
    centroids.push([...pixels[nextIdx]]);
  }

  return runRgbKMeansFromCentroids(scene, centroids, 18);
}

export function quantizePhotoWithInitialSeeds(
  scene: CampusPhotoData,
  seeds: RgbTuple[],
): ManualSeedPkResult {
  const safeSeeds: RgbTuple[] =
    seeds.length > 0 ? seeds : [scene.pixels[0] ?? [128, 128, 128]];
  const pixels = scene.pixels;
  const K = safeSeeds.length;

  // 1. 直接把手选的 K 颗像素当作色卡（0 轮移心），测人类挑色的直接保真度
  const directAssignments = pixels.map((px) => {
    let bestK = 0;
    let bestD = rgbSqDist(px, safeSeeds[0]);
    for (let k = 1; k < K; k += 1) {
      const d = rgbSqDist(px, safeSeeds[k]);
      if (d < bestD) {
        bestD = d;
        bestK = k;
      }
    }
    return bestK;
  });
  const directResult = finalizePhotoQuantization(scene, safeSeeds, directAssignments);

  // 2. 以学生手选的 5 颗点作为初始质心跑 K-Means 至收敛（注意：不自动重启空簇，真实体现人类扎堆选种的局部最优代价）
  const centroids: RgbTuple[] = safeSeeds.map((s) => [s[0], s[1], s[2]]);
  const convAssign = [...directAssignments];
  for (let iter = 0; iter < 18; iter += 1) {
    const sums: [number, number, number][] = Array.from({ length: K }, () => [0, 0, 0]);
    const counts = new Array<number>(K).fill(0);
    for (let i = 0; i < pixels.length; i += 1) {
      const g = convAssign[i];
      sums[g][0] += pixels[i][0];
      sums[g][1] += pixels[i][1];
      sums[g][2] += pixels[i][2];
      counts[g] += 1;
    }
    for (let k = 0; k < K; k += 1) {
      if (counts[k] > 0) {
        centroids[k] = [
          Math.round(sums[k][0] / counts[k]),
          Math.round(sums[k][1] / counts[k]),
          Math.round(sums[k][2] / counts[k]),
        ];
      }
    }
    let changed = false;
    for (let i = 0; i < pixels.length; i += 1) {
      let bestK = 0;
      let bestD = rgbSqDist(pixels[i], centroids[0]);
      for (let k = 1; k < K; k += 1) {
        const d = rgbSqDist(pixels[i], centroids[k]);
        if (d < bestD) {
          bestD = d;
          bestK = k;
        }
      }
      if (convAssign[i] !== bestK) {
        convAssign[i] = bestK;
        changed = true;
      }
    }
    if (!changed) break;
  }
  const convergedResult = finalizePhotoQuantization(scene, centroids, convAssign);
  const kmeansPpResult = quantizeCampusPhoto(scene, K);

  return {
    directResult,
    convergedResult,
    kmeansPpResult,
  };
}

export function createExtremeOutlier(idSuffix = "poison"): ClusterPoint {
  return {
    id: `outlier-${idSuffix}`,
    name: "极端离群毒点",
    x: 3.2,
    y: 2.9,
    trueGroup: -1,
    isNoise: true,
  };
}

export function buildClusterDataset(preset: ClusterPresetKey): ClusterPoint[] {
  const rng = createMulberry32(
    preset === "four_blobs"
      ? 711
      : preset === "two_moons"
        ? 722
        : preset === "noisy_rings"
          ? 733
          : 744,
  );
  const pts: ClusterPoint[] = [];

  if (preset === "four_blobs") {
    // 4 个疏朗清晰的球状社团簇：保证簇内点铺展饱满不被质心遮挡，
    // K=4 时轮廓系数 > 0.80，K=3 时中簇被两侧牵扯产生负轮廓条，K=5 时中簇被劈成两半
    const clusterSpecs: {
      cx: number;
      cy: number;
      count: number;
      rx: number;
      ry: number;
    }[] = [
      { cx: -0.62, cy: 0.48, count: 14, rx: 0.14, ry: 0.13 },
      { cx: 0.0, cy: 0.5, count: 12, rx: 0.24, ry: 0.11 },
      { cx: 0.62, cy: 0.48, count: 10, rx: 0.14, ry: 0.13 },
      { cx: 0.34, cy: -0.56, count: 12, rx: 0.14, ry: 0.14 },
    ];
    clusterSpecs.forEach((spec, g) => {
      for (let i = 0; i < spec.count; i += 1) {
        const angle = (i / spec.count) * Math.PI * 2 + rng() * 0.25;
        const radial = 0.3 + rng() * 0.65;
        const x = Number((spec.cx + spec.rx * radial * Math.cos(angle)).toFixed(3));
        const y = Number((spec.cy + spec.ry * radial * Math.sin(angle)).toFixed(3));
        pts.push({
          id: `fb-${g}-${i}`,
          name: `社团${g + 1}-#${i + 1}`,
          x,
          y,
          trueGroup: g,
        });
      }
    });
    return pts;
  }

  if (preset === "two_moons") {
    for (let i = 0; i < 22; i += 1) {
      const t = (0.03 + (i / 21) * 0.94) * Math.PI;
      const rShift = (rng() - 0.5) * 0.04;
      const x = Number((-0.28 + (0.56 + rShift) * Math.cos(t)).toFixed(3));
      const y = Number((-0.02 + (0.56 + rShift) * Math.sin(t)).toFixed(3));
      pts.push({
        id: `tm-u-${i}`,
        name: `上月牙#${i + 1}`,
        x,
        y,
        trueGroup: 0,
      });
    }
    for (let i = 0; i < 22; i += 1) {
      const t = (0.03 + (i / 21) * 0.94) * Math.PI;
      const rShift = (rng() - 0.5) * 0.04;
      const x = Number((0.28 + (0.56 + rShift) * Math.cos(t)).toFixed(3));
      const y = Number((0.02 - (0.56 + rShift) * Math.sin(t)).toFixed(3));
      pts.push({
        id: `tm-l-${i}`,
        name: `下月牙#${i + 1}`,
        x,
        y,
        trueGroup: 1,
      });
    }
    const noiseCoords: [number, number][] = [
      [-0.86, 0.84],
      [0.88, 0.8],
      [-0.86, -0.82],
      [0.86, -0.82],
    ];
    noiseCoords.forEach(([x, y], idx) => {
      pts.push({
        id: `tm-n-${idx}`,
        name: `离群噪点#${idx + 1}`,
        x,
        y,
        trueGroup: -1,
        isNoise: true,
      });
    });
    return pts;
  }

  if (preset === "noisy_rings") {
    // noisy_rings: 内环 r=0.25 (24 点), 外环 r=0.72 (36 点) + 4 颗角落噪点
    for (let i = 0; i < 24; i += 1) {
      const a = (i / 24) * Math.PI * 2 + rng() * 0.06;
      const r = 0.25 + (rng() - 0.5) * 0.04;
      pts.push({
        id: `nr-in-${i}`,
        name: `内圈点#${i + 1}`,
        x: Number((r * Math.cos(a)).toFixed(3)),
        y: Number((r * Math.sin(a)).toFixed(3)),
        trueGroup: 0,
      });
    }
    for (let i = 0; i < 36; i += 1) {
      const a = (i / 36) * Math.PI * 2 + rng() * 0.05;
      const r = 0.72 + (rng() - 0.5) * 0.04;
      pts.push({
        id: `nr-out-${i}`,
        name: `外环点#${i + 1}`,
        x: Number((r * Math.cos(a)).toFixed(3)),
        y: Number((r * Math.sin(a)).toFixed(3)),
        trueGroup: 1,
      });
    }
    const corners: [number, number][] = [
      [-0.92, 0.9],
      [0.92, 0.9],
      [-0.92, -0.9],
      [0.92, -0.9],
    ];
    corners.forEach(([x, y], idx) => {
      pts.push({
        id: `nr-n-${idx}`,
        name: `孤立噪点#${idx + 1}`,
        x,
        y,
        trueGroup: -1,
        isNoise: true,
      });
    });
    return pts;
  }

  // varied_density:
  // 左团为高密紧缩簇（24 点，x ∈ [-0.72, -0.44], y ∈ [-0.14, 0.14]，内部间距 ~0.06）
  // 右团为宽幅稀疏簇（24 点，4×6 稀疏格点 x ∈ [-0.18, 0.84], y ∈ [-0.66, 0.66]，内部间距 ~0.27~0.34）
  // 左团右边缘 (-0.44, 0) 到右团最左列 (-0.18, ±0.13) 的距离约 0.29 < 右团内部步长 0.34，
  // 从而让单一固定 ε 的 DBSCAN 在“右团碎成噪点”和“左右两团融合为一”之间进退两难
  for (let i = 0; i < 24; i += 1) {
    const ring = i < 8 ? 0.045 : i < 16 ? 0.095 : 0.14;
    const angle = (i / 8) * Math.PI * 2 + rng() * 0.18;
    const x = Number((-0.58 + ring * Math.cos(angle)).toFixed(3));
    const y = Number((0.0 + ring * Math.sin(angle)).toFixed(3));
    pts.push({
      id: `vd-dense-${i}`,
      name: `高密紧团#${i + 1}`,
      x,
      y,
      trueGroup: 0,
    });
  }
  const cols = 4;
  const rows = 6;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const idx = r * cols + c;
      const baseX = -0.18 + c * 0.33;
      const baseY = -0.64 + r * 0.256;
      const jx = (rng() - 0.5) * 0.03;
      const jy = (rng() - 0.5) * 0.03;
      pts.push({
        id: `vd-sparse-${idx}`,
        name: `稀疏宽团#${idx + 1}`,
        x: Number((baseX + jx).toFixed(3)),
        y: Number((baseY + jy).toFixed(3)),
        trueGroup: 1,
      });
    }
  }
  const vdNoise: [number, number][] = [
    [-0.9, 0.88],
    [-0.9, -0.88],
  ];
  vdNoise.forEach(([x, y], idx) => {
    pts.push({
      id: `vd-n-${idx}`,
      name: `边角噪点#${idx + 1}`,
      x,
      y,
      trueGroup: -1,
      isNoise: true,
    });
  });
  return pts;
}

function sqDist2D(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

function choose2(n: number): number {
  return n < 2 ? 0 : (n * (n - 1)) / 2;
}

export function computeAdjustedRandIndex(trueLabels: number[], predLabels: number[]): number {
  const n = Math.min(trueLabels.length, predLabels.length);
  if (n < 2) return 0;

  const trueMap = new Map<number, number>();
  const predMap = new Map<string, number>();
  const rowSums: number[] = [];
  const colSums: number[] = [];
  const table = new Map<string, number>();

  for (let i = 0; i < n; i += 1) {
    const tVal = trueLabels[i];
    const pVal = predLabels[i];
    // 真实归属有效簇 (trueGroup >= 0) 却被标为噪点 (-1) 的漏检点不能打包成同簇，否则会伪造高 ARI
    const predKey = pVal < 0 && tVal >= 0 ? `missed-${i}` : `c-${pVal}`;
    if (!trueMap.has(tVal)) {
      trueMap.set(tVal, trueMap.size);
      rowSums.push(0);
    }
    if (!predMap.has(predKey)) {
      predMap.set(predKey, predMap.size);
      colSums.push(0);
    }
    const r = trueMap.get(tVal)!;
    const c = predMap.get(predKey)!;
    rowSums[r] += 1;
    colSums[c] += 1;
    const key = `${r}:${c}`;
    table.set(key, (table.get(key) ?? 0) + 1);
  }

  let sumComb = 0;
  for (const cnt of table.values()) {
    sumComb += choose2(cnt);
  }
  let rowComb = 0;
  for (const r of rowSums) rowComb += choose2(r);
  let colComb = 0;
  for (const c of colSums) colComb += choose2(c);

  const totalComb = choose2(n);
  if (totalComb === 0) return 0;
  const expectedIndex = (rowComb * colComb) / totalComb;
  const maxIndex = 0.5 * (rowComb + colComb);
  const denom = maxIndex - expectedIndex;
  if (Math.abs(denom) < 1e-12) return 1;
  const ari = (sumComb - expectedIndex) / denom;
  return Number(Math.max(-1, Math.min(1, ari)).toFixed(3));
}

export function computeSilhouetteProfile(
  points: ClusterPoint[],
  labels: number[],
): SilhouetteProfile {
  const validIndices: number[] = [];
  const clusterGroups = new Map<number, number[]>();

  for (let i = 0; i < points.length; i += 1) {
    const lb = labels[i];
    if (lb < 0) continue;
    validIndices.push(i);
    const list = clusterGroups.get(lb) ?? [];
    list.push(i);
    clusterGroups.set(lb, list);
  }

  if (clusterGroups.size < 2 || validIndices.length < 3) {
    return {
      avgScore: 0,
      validCount: validIndices.length,
      negativeCount: 0,
      blades: [],
    };
  }

  const perClusterBars = new Map<number, SilhouetteBarItem[]>();
  let totalSil = 0;
  let negativeCount = 0;

  for (const i of validIndices) {
    const myLabel = labels[i];
    const myGroup = clusterGroups.get(myLabel) ?? [];
    let score = 0;

    if (myGroup.length > 1) {
      let aSum = 0;
      for (const j of myGroup) {
        if (j === i) continue;
        aSum += Math.sqrt(sqDist2D(points[i].x, points[i].y, points[j].x, points[j].y));
      }
      const a = aSum / (myGroup.length - 1);

      let b = Number.POSITIVE_INFINITY;
      for (const [otherLabel, otherGroup] of clusterGroups.entries()) {
        if (otherLabel === myLabel || otherGroup.length === 0) continue;
        let oSum = 0;
        for (const j of otherGroup) {
          oSum += Math.sqrt(sqDist2D(points[i].x, points[i].y, points[j].x, points[j].y));
        }
        const meanDist = oSum / otherGroup.length;
        if (meanDist < b) b = meanDist;
      }

      const denom = Math.max(a, b);
      if (denom > 1e-9 && Number.isFinite(b)) {
        score = (b - a) / denom;
      }
    }

    const rounded = Number(score.toFixed(3));
    if (rounded < 0) negativeCount += 1;
    totalSil += score;

    const list = perClusterBars.get(myLabel) ?? [];
    list.push({
      pointId: points[i].id,
      name: points[i].name,
      clusterId: myLabel,
      score: rounded,
    });
    perClusterBars.set(myLabel, list);
  }

  const blades: SilhouetteClusterBlade[] = Array.from(perClusterBars.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([clusterId, bars]) => {
      const sortedBars = [...bars].sort((a, b) => b.score - a.score);
      const meanScore =
        sortedBars.reduce((acc, item) => acc + item.score, 0) /
        Math.max(1, sortedBars.length);
      return {
        clusterId,
        size: sortedBars.length,
        meanScore: Number(meanScore.toFixed(3)),
        negativeCount: sortedBars.filter((b) => b.score < 0).length,
        bars: sortedBars,
      };
    });

  return {
    avgScore: Number((totalSil / Math.max(1, validIndices.length)).toFixed(3)),
    validCount: validIndices.length,
    negativeCount,
    blades,
  };
}

export function computeSilhouette(points: ClusterPoint[], labels: number[]): number {
  return computeSilhouetteProfile(points, labels).avgScore;
}

function initCentroids(
  points: ClusterPoint[],
  K: number,
  initMode: KMeansInitMode,
  seed: number,
): [number, number][] {
  const n = points.length;
  if (n === 0) return Array.from({ length: K }, () => [0, 0]);
  const rng = createMulberry32(seed);

  if (initMode === "bad_trap") {
    const sorted = [...points].sort((a, b) => a.x - b.x - (a.y - b.y) * 0.65);
    const anchor = sorted[0];
    const nearAnchor = [...points].sort(
      (a, b) =>
        sqDist2D(a.x, a.y, anchor.x, anchor.y) - sqDist2D(b.x, b.y, anchor.x, anchor.y),
    );
    const chosen: [number, number][] = [];
    for (let k = 0; k < K; k += 1) {
      const base = nearAnchor[Math.min(k, nearAnchor.length - 1)];
      if (K >= 4 && k === K - 1 && points.some((p) => p.x > 0.3)) {
        const rightPts = points.filter((p) => p.x > 0.25);
        const rx = rightPts.reduce((acc, p) => acc + p.x, 0) / Math.max(1, rightPts.length);
        const ry = rightPts.reduce((acc, p) => acc + p.y, 0) / Math.max(1, rightPts.length);
        chosen.push([Number(rx.toFixed(3)), Number(ry.toFixed(3))]);
      } else {
        chosen.push([base.x, base.y]);
      }
    }
    return chosen;
  }

  if (initMode === "random") {
    const pool = [...points];
    for (let i = pool.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }
    return Array.from({ length: K }, (_, k) => {
      const p = pool[k % pool.length];
      return [p.x, p.y];
    });
  }

  // K-Means++ 远距 D² 选种
  const firstIdx = Math.floor(rng() * n);
  const chosen: [number, number][] = [[points[firstIdx].x, points[firstIdx].y]];
  const minD2 = new Array<number>(n).fill(Number.POSITIVE_INFINITY);

  for (let c = 1; c < K; c += 1) {
    const last = chosen[c - 1];
    let sumW = 0;
    for (let i = 0; i < n; i += 1) {
      const d2 = sqDist2D(points[i].x, points[i].y, last[0], last[1]);
      if (d2 < minD2[i]) minD2[i] = d2;
      sumW += minD2[i];
    }
    let pickIdx = c % n;
    if (sumW > 0) {
      let target = rng() * sumW;
      for (let i = 0; i < n; i += 1) {
        target -= minD2[i];
        if (target <= 0) {
          pickIdx = i;
          break;
        }
      }
    }
    chosen.push([points[pickIdx].x, points[pickIdx].y]);
  }
  return chosen;
}

export function computeKMeansPlusPlusSteps(
  points: ClusterPoint[],
  requestedK = 4,
  seed = 407,
): KMeansPlusPlusStep[] {
  const n = points.length;
  const K = Math.max(1, Math.min(8, Math.round(requestedK)));
  if (n === 0) return [];
  const rng = createMulberry32(seed);
  const steps: KMeansPlusPlusStep[] = [];

  const firstIdx = Math.floor(rng() * n);
  const chosen: [number, number][] = [[points[firstIdx].x, points[firstIdx].y]];
  steps.push({
    seedIndex: 1,
    chosenSeeds: chosen.map(([x, y]) => [x, y]),
    newSeedPointIndex: firstIdx,
    d2Weights: new Array<number>(n).fill(1),
    probabilities: new Array<number>(n).fill(1 / n),
    maxProb: 1 / n,
    note: `第 1 颗种子均匀随机落在 ${points[firstIdx].name}，其余各点等待计算 D(x)²`,
  });

  const minD2 = new Array<number>(n).fill(Number.POSITIVE_INFINITY);
  for (let c = 1; c < K; c += 1) {
    const last = chosen[c - 1];
    let sumW = 0;
    for (let i = 0; i < n; i += 1) {
      const d2 = sqDist2D(points[i].x, points[i].y, last[0], last[1]);
      if (d2 < minD2[i]) minD2[i] = d2;
      sumW += minD2[i];
    }
    const probabilities = minD2.map((w) => (sumW > 0 ? w / sumW : 1 / n));
    const maxProb = Math.max(...probabilities);

    let pickIdx = c % n;
    if (sumW > 0) {
      let target = rng() * sumW;
      for (let i = 0; i < n; i += 1) {
        target -= minD2[i];
        if (target <= 0) {
          pickIdx = i;
          break;
        }
      }
    }
    chosen.push([points[pickIdx].x, points[pickIdx].y]);
    steps.push({
      seedIndex: c + 1,
      chosenSeeds: chosen.map(([x, y]) => [x, y]),
      newSeedPointIndex: pickIdx,
      d2Weights: [...minD2],
      probabilities,
      maxProb,
      note: `计算各点距已有 ${c} 颗种子的最小距离平方 D²：远处空白簇气泡胀大，第 ${c + 1} 颗高概率选中 ${points[pickIdx].name}（P=${(probabilities[pickIdx] * 100).toFixed(1)}%）`,
    });
  }

  return steps;
}

function computeAssignedSse(
  points: ClusterPoint[],
  centroids: [number, number][],
  assignments: number[],
): number {
  let sse = 0;
  for (let i = 0; i < points.length; i += 1) {
    const c = assignments[i];
    if (c >= 0 && centroids[c]) {
      sse += sqDist2D(points[i].x, points[i].y, centroids[c][0], centroids[c][1]);
    }
  }
  return Number(sse.toFixed(3));
}

function assignPointsToCentroids(
  points: ClusterPoint[],
  centroids: [number, number][],
): { assignments: number[]; sse: number } {
  let sse = 0;
  const assignments = points.map((pt) => {
    let bestK = 0;
    let bestD = sqDist2D(pt.x, pt.y, centroids[0][0], centroids[0][1]);
    for (let k = 1; k < centroids.length; k += 1) {
      const d = sqDist2D(pt.x, pt.y, centroids[k][0], centroids[k][1]);
      if (d < bestD) {
        bestD = d;
        bestK = k;
      }
    }
    sse += bestD;
    return bestK;
  });
  return { assignments, sse: Number(sse.toFixed(3)) };
}

export function runKMeansTrace(
  points: ClusterPoint[],
  opts?: { K?: number; initMode?: KMeansInitMode; seed?: number },
): KMeansTraceResult {
  const K = Math.max(1, Math.min(8, Math.round(opts?.K ?? 4)));
  const initMode: KMeansInitMode = opts?.initMode ?? "kmeans_pp";
  const seed = opts?.seed ?? (K * 97 + (initMode === "kmeans_pp" ? 19 : 7));

  if (points.length === 0) {
    const emptyCentroids: [number, number][] = Array.from({ length: K }, () => [0, 0]);
    return {
      K,
      initMode,
      frames: [
        {
          step: 0,
          round: 0,
          phase: "converged",
          centroids: emptyCentroids,
          assignments: [],
          sse: 0,
          movedDist: 0,
          reassignedCount: 0,
          note: "当前画布暂无样本点",
        },
      ],
      finalCentroids: emptyCentroids,
      finalAssignments: [],
      finalSse: 0,
      iterations: 0,
      ari: 0,
      silhouette: 0,
    };
  }

  let centroids = initCentroids(points, K, initMode, seed);
  let { assignments, sse } = assignPointsToCentroids(points, centroids);

  // Frame 0 (init): 放置初始质心，样本尚未归队 (-1 灰色待命)
  const frames: KMeansFrame[] = [
    {
      step: 0,
      round: 0,
      phase: "init",
      centroids: centroids.map(([x, y]) => [x, y]),
      assignments: points.map(() => -1),
      sse,
      movedDist: 0,
      reassignedCount: 0,
      note:
        initMode === "bad_trap"
          ? `初始布种：${K} 颗质心扎堆在同一区域（请点「仅归队 Assign」开始第 1 轮）`
          : initMode === "kmeans_pp"
            ? `K-Means++ 初始布种完成（请点「仅归队 Assign」把样本按最近质心归队）`
            : `随机初始质心就位（初始潜在 SSE=${sse.toFixed(2)}，等待首次归队）`,
    },
  ];

  // Frame 1 (Round 1 Assign): 仅归队 Assign
  frames.push({
    step: 1,
    round: 1,
    phase: "assign",
    centroids: centroids.map(([x, y]) => [x, y]),
    assignments: [...assignments],
    sse,
    movedDist: 0,
    reassignedCount: points.length,
    note: `第 1 轮 · 仅归队 (Assign)：${points.length} 个样本找最近质心上色，质心未动（SSE=${sse.toFixed(2)}）`,
  });

  let iterations = 1;
  for (let round = 1; round <= 15; round += 1) {
    iterations = round;
    const prevCentroids = centroids.map(([x, y]): [number, number] => [x, y]);

    // Update 半步：仅移心，当前样本归属保持不变
    const sumX = new Array<number>(K).fill(0);
    const sumY = new Array<number>(K).fill(0);
    const counts = new Array<number>(K).fill(0);
    for (let i = 0; i < points.length; i += 1) {
      const c = assignments[i];
      sumX[c] += points[i].x;
      sumY[c] += points[i].y;
      counts[c] += 1;
    }

    const nextCentroids: [number, number][] = prevCentroids.map((old, k) => {
      if (counts[k] > 0) {
        return [
          Number((sumX[k] / counts[k]).toFixed(4)),
          Number((sumY[k] / counts[k]).toFixed(4)),
        ];
      }
      return old;
    });

    let movedDist = 0;
    for (let k = 0; k < K; k += 1) {
      movedDist += Math.sqrt(
        sqDist2D(prevCentroids[k][0], prevCentroids[k][1], nextCentroids[k][0], nextCentroids[k][1]),
      );
    }
    movedDist = Number(movedDist.toFixed(4));
    const sseAfterUpdate = computeAssignedSse(points, nextCentroids, assignments);
    centroids = nextCentroids;
    sse = sseAfterUpdate;

    frames.push({
      step: frames.length,
      round,
      phase: "update",
      centroids: centroids.map(([x, y]) => [x, y]),
      prevCentroids,
      assignments: [...assignments],
      sse,
      movedDist,
      reassignedCount: 0,
      note: `第 ${round} 轮 · 仅移心 (Update)：质心挪往队内均值（累计移动 ${movedDist.toFixed(3)}，SSE 降至 ${sse.toFixed(2)}）`,
    });

    // 下一轮 Assign 半步：仅归队
    const nextAssigned = assignPointsToCentroids(points, centroids);
    let reassignedCount = 0;
    for (let i = 0; i < points.length; i += 1) {
      if (nextAssigned.assignments[i] !== assignments[i]) reassignedCount += 1;
    }
    assignments = nextAssigned.assignments;
    sse = nextAssigned.sse;

    const converged = reassignedCount === 0 && movedDist < 1e-3;
    if (reassignedCount === 0) {
      frames.push({
        step: frames.length,
        round: round + 1,
        phase: "converged",
        centroids: centroids.map(([x, y]) => [x, y]),
        assignments: [...assignments],
        sse,
        movedDist: 0,
        reassignedCount: 0,
        note: converged
          ? `第 ${round + 1} 轮检查无样本换队且质心静止，完全收敛（最终 SSE=${sse.toFixed(2)}）`
          : `第 ${round + 1} 轮 · 归队后 0 个样本换队，质心已达稳定均值，收敛完成（SSE=${sse.toFixed(2)}）`,
      });
      break;
    }

    frames.push({
      step: frames.length,
      round: round + 1,
      phase: "assign",
      centroids: centroids.map(([x, y]) => [x, y]),
      assignments: [...assignments],
      sse,
      movedDist: 0,
      reassignedCount,
      note: `第 ${round + 1} 轮 · 仅归队 (Assign)：${reassignedCount} 个边界样本改投更近质心，SSE 降至 ${sse.toFixed(2)}`,
    });
  }

  const trueLabels = points.map((p) => p.trueGroup);
  return {
    K,
    initMode,
    frames,
    finalCentroids: centroids,
    finalAssignments: assignments,
    finalSse: sse,
    iterations,
    ari: computeAdjustedRandIndex(trueLabels, assignments),
    silhouette: computeSilhouette(points, assignments),
  };
}

export function runInitStabilityBenchmark(
  points: ClusterPoint[],
  K = 4,
  trialCount = 10,
): InitStabilityBenchmark {
  const count = Math.max(1, Math.min(20, Math.round(trialCount)));
  const trials: InitTrialResult[] = [];
  for (let i = 0; i < count; i += 1) {
    const rSeed = 101 + i * 31;
    const pSeed = 211 + i * 31;
    const randRes = runKMeansTrace(points, { K, initMode: "random", seed: rSeed });
    const ppRes = runKMeansTrace(points, { K, initMode: "kmeans_pp", seed: pSeed });
    trials.push({
      trial: i + 1,
      randomSse: randRes.finalSse,
      randomAri: randRes.ari,
      kmeansPpSse: ppRes.finalSse,
      kmeansPpAri: ppRes.ari,
    });
  }

  const randSses = trials.map((t) => t.randomSse);
  const ppSses = trials.map((t) => t.kmeansPpSse);
  return {
    trials,
    randomMeanSse: Number(
      (randSses.reduce((a, b) => a + b, 0) / count).toFixed(3),
    ),
    randomMaxSse: Math.max(...randSses),
    randomMinSse: Math.min(...randSses),
    randomSuccessCount: trials.filter((t) => t.randomAri >= 0.95).length,
    ppMeanSse: Number((ppSses.reduce((a, b) => a + b, 0) / count).toFixed(3)),
    ppMaxSse: Math.max(...ppSses),
    ppMinSse: Math.min(...ppSses),
    ppSuccessCount: trials.filter((t) => t.kmeansPpAri >= 0.95).length,
  };
}

export function computeElbowSweep(points: ClusterPoint[], maxK = 7): ElbowPoint[] {
  const limit = Math.max(2, Math.min(maxK, points.length || 2));
  const out: ElbowPoint[] = [];
  for (let K = 1; K <= limit; K += 1) {
    const res = runKMeansTrace(points, { K, initMode: "kmeans_pp", seed: 700 + K * 17 });
    out.push({
      K,
      sse: res.finalSse,
      silhouette: res.silhouette,
    });
  }
  return out;
}

export function computeKDistanceCurve(
  points: ClusterPoint[],
  minPts = 4,
): KDistanceResult {
  const n = points.length;
  const k = Math.max(1, Math.min(Math.max(1, n - 1), Math.round(minPts) - 1));
  if (n <= 1) {
    return { k, sorted: [], suggestedEps: 0.26, maxDist: 0 };
  }

  const raw: Omit<KDistancePoint, "rank">[] = points.map((pt, i) => {
    const dists: number[] = [];
    for (let j = 0; j < n; j += 1) {
      if (i === j) continue;
      dists.push(Math.sqrt(sqDist2D(pt.x, pt.y, points[j].x, points[j].y)));
    }
    dists.sort((a, b) => a - b);
    const kDist = Number((dists[Math.min(dists.length - 1, k - 1)] ?? 0).toFixed(3));
    return {
      pointId: pt.id,
      name: pt.name,
      kDist,
      isNoiseTruth: Boolean(pt.isNoise),
    };
  });

  raw.sort((a, b) => a.kDist - b.kDist);
  const sorted: KDistancePoint[] = raw.map((item, idx) => ({
    ...item,
    rank: idx + 1,
  }));

  const maxDist = sorted[sorted.length - 1]?.kDist ?? 0;
  const minDist = sorted[0]?.kDist ?? 0;
  const range = Math.max(1e-6, maxDist - minDist);

  // 用曲线相对首尾连线的最大垂直距离寻找科学拐点（Elbow Knee）
  let bestKneeIdx = Math.max(0, sorted.length - 5);
  let maxPerp = -1;
  const xN = Math.max(1, sorted.length - 1);
  const y0 = (sorted[0].kDist - minDist) / range;
  const y1 = (sorted[sorted.length - 1].kDist - minDist) / range;
  const dx = 1;
  const dy = y1 - y0;
  const chordLen = Math.hypot(dx, dy);

  for (let i = 1; i < sorted.length - 1; i += 1) {
    const xi = i / xN;
    const yi = (sorted[i].kDist - minDist) / range;
    const perp = Math.abs(dy * xi - dx * yi + y0) / Math.max(1e-6, chordLen);
    if (perp > maxPerp) {
      maxPerp = perp;
      bestKneeIdx = i;
    }
  }

  // 从后半段寻找第一个脱离高密平缓谷底的显著肘部陡坡，略加安全余量作为建议 ε
  let cliffIdx = bestKneeIdx;
  const searchStart = Math.max(1, Math.floor(sorted.length * 0.55));
  for (let i = searchStart; i < sorted.length - 1; i += 1) {
    const gap = sorted[i + 1].kDist - sorted[i].kDist;
    if (gap > Math.max(0.06, range * 0.14) && sorted[i + 1].kDist > sorted[i].kDist * 1.45) {
      cliffIdx = i;
      break;
    }
  }
  const kneeDist = sorted[cliffIdx]?.kDist ?? 0.24;
  const suggestedEps = Number(
    Math.max(0.08, Math.min(0.65, kneeDist + 0.02)).toFixed(2),
  );

  return {
    k,
    sorted,
    suggestedEps,
    maxDist: Number(maxDist.toFixed(3)),
  };
}

export function runDbscanTrace(
  points: ClusterPoint[],
  opts?: { eps?: number; minPts?: number },
): DbscanTraceResult {
  const eps = Math.max(0.05, Math.min(1.2, opts?.eps ?? 0.26));
  const minPts = Math.max(2, Math.min(12, Math.round(opts?.minPts ?? 4)));
  const n = points.length;
  const epsSq = eps * eps;

  const neighborsList: number[][] = Array.from({ length: n }, () => []);
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < n; j += 1) {
      if (sqDist2D(points[i].x, points[i].y, points[j].x, points[j].y) <= epsSq) {
        neighborsList[i].push(j);
      }
    }
  }

  const neighborCounts = neighborsList.map((arr) => arr.length);
  const isCore = neighborCounts.map((cnt) => cnt >= minPts);
  const labels = new Array<number>(n).fill(-1);
  const visited = new Array<boolean>(n).fill(false);

  const rolesFromState = (curLabels: number[]): DbscanRole[] =>
    curLabels.map((lb, idx) => {
      if (lb === -1) return "noise";
      return isCore[idx] ? "core" : "border";
    });

  const frames: DbscanTraceFrame[] = [
    {
      step: 0,
      activeClusterId: -1,
      seedPointIdx: null,
      wavePointIndices: [],
      labels: [...labels],
      roles: rolesFromState(labels),
      note: `准备扫描 ${n} 个样本（ε=${eps}, MinPts=${minPts}）：点击「单步扩散」开启密度波蔓延`,
    },
  ];

  let clusterId = 0;
  for (let i = 0; i < n; i += 1) {
    if (visited[i]) continue;
    visited[i] = true;
    if (!isCore[i]) continue;

    labels[i] = clusterId;
    let frontier: number[] = [];
    for (const nb of neighborsList[i]) {
      if (labels[nb] === -1) labels[nb] = clusterId;
      if (!visited[nb]) {
        visited[nb] = true;
        if (isCore[nb]) frontier.push(nb);
      }
    }

    frames.push({
      step: frames.length,
      activeClusterId: clusterId,
      seedPointIdx: i,
      wavePointIndices: [...neighborsList[i]],
      labels: [...labels],
      roles: rolesFromState(labels),
      note: `发现核心种子 ${points[i].name}（ε 内 ${neighborsList[i].length} 邻 ≥ ${minPts}），建立簇 #${clusterId + 1}`,
    });

    let waveNum = 1;
    while (frontier.length > 0) {
      const nextFrontier: number[] = [];
      const waveExpanded: number[] = [];
      const primaryCore = frontier[0];
      for (const coreIdx of frontier) {
        for (const nb of neighborsList[coreIdx]) {
          if (labels[nb] === -1) {
            labels[nb] = clusterId;
            waveExpanded.push(nb);
          }
          if (!visited[nb]) {
            visited[nb] = true;
            if (isCore[nb]) {
              nextFrontier.push(nb);
            }
          }
        }
      }
      if (waveExpanded.length > 0 || nextFrontier.length > 0) {
        frames.push({
          step: frames.length,
          activeClusterId: clusterId,
          seedPointIdx: primaryCore,
          wavePointIndices: waveExpanded.length > 0 ? waveExpanded : [...frontier],
          labels: [...labels],
          roles: rolesFromState(labels),
          note: `簇 #${clusterId + 1} 第 ${waveNum} 波密度接力：从 ${frontier.length} 个核心点向外扩圈，新吸纳 ${waveExpanded.length} 个密度可达点`,
        });
      }
      frontier = nextFrontier;
      waveNum += 1;
    }

    clusterId += 1;
  }

  const finalRoles = rolesFromState(labels);
  const coreCount = finalRoles.filter((r) => r === "core").length;
  const borderCount = finalRoles.filter((r) => r === "border").length;
  const noiseCount = finalRoles.filter((r) => r === "noise").length;

  frames.push({
    step: frames.length,
    activeClusterId: -1,
    seedPointIdx: null,
    wavePointIndices: [],
    labels: [...labels],
    roles: finalRoles,
    note: `BFS 密度波全部收敛：共 ${clusterId} 簇 · ${coreCount} 核心点 · ${borderCount} 边界点 · ${noiseCount} 颗离群噪点`,
  });

  return {
    eps,
    minPts,
    labels,
    roles: finalRoles,
    neighborCounts,
    clusterCount: clusterId,
    coreCount,
    borderCount,
    noiseCount,
    ari: computeAdjustedRandIndex(
      points.map((p) => p.trueGroup),
      labels,
    ),
    silhouette: computeSilhouette(points, labels),
    frames,
  };
}

export function runDbscan(
  points: ClusterPoint[],
  opts?: { eps?: number; minPts?: number },
): DbscanResult {
  const res = runDbscanTrace(points, opts);
  return {
    eps: res.eps,
    minPts: res.minPts,
    labels: res.labels,
    roles: res.roles,
    neighborCounts: res.neighborCounts,
    clusterCount: res.clusterCount,
    coreCount: res.coreCount,
    borderCount: res.borderCount,
    noiseCount: res.noiseCount,
    ari: res.ari,
    silhouette: res.silhouette,
  };
}

const CLUSTERING_QUIZ_QUESTIONS_RAW: ClassroomQuizQuestion[] = [
  {
    id: "cl-q1",
    prompt: "用 K-Means 从校园风景照里自动提取「5 色主题色卡」时，本质上是在做什么操作？",
    options: [
      { key: "A", text: "无标签下按 RGB 距离将像素聚成 5 簇，取各簇均值代表主色" },
      { key: "B", text: "在训练前先由人工逐一给整张照片的每一个像素提前标注颜色类别" },
      { key: "C", text: "直接对图片文件名的字符哈希取模，随机生成 5 种常见网页主题色" },
      { key: "D", text: "把图像按画布从左到右的横坐标位置等宽切分成 5 条并直接取首像素" },
    ],
    answer: "A",
    explanation:
      "K-Means 属于无监督学习，无需人工像素标签即可在三维特征空间 (R,G,B) 把相似像素聚成 K 簇并提炼代表色中心。",
  },
  {
    id: "cl-q2",
    prompt: "为什么有时把初始质心随意放进同一片点云后，K-Means 收敛出来会一边劈成两半、另一边把两团合并？",
    options: [
      { key: "A", text: "目标非凸易陷局部最优；K-Means++ 按 D² 远距选种避开扎堆" },
      { key: "B", text: "因为欧氏距离公式在遇到包含负坐标的样本点时会发生符号反转错误" },
      { key: "C", text: "因为 K-Means 在首轮归队分配后没有重新计算簇内均值移心这一步" },
      { key: "D", text: "因为迭代停止条件限制算法在首轮赋值后只能运行 1 步，无法继续调整质心" },
    ],
    answer: "A",
    explanation:
      "K-Means 目标函数是非凸的，扎堆的初始种子会停在局部极小值；K-Means++ 按距离平方权重 D² 分散选种能稳定收敛。",
  },
  {
    id: "cl-q3",
    prompt: "在「肘部法则 + 轮廓系数刀锋图」中，如何判断 K 选小了或选大了？",
    options: [
      { key: "A", text: "K 过小会混簇并出负轮廓条；K 过大会劈裂完整簇；最优在拐点" },
      { key: "B", text: "只要设定的簇数 K 超过 5，欧氏距离计算矩阵就会溢出导致卡死" },
      { key: "C", text: "因为在聚类的误差评价标准中，类内误差平方和 SSE 越高说明分得越准" },
      { key: "D", text: "因为轮廓系数的数学定义要求把全部样本尽量归进同一个大簇里" },
    ],
    answer: "A",
    explanation:
      "手肘处之后再增加 K，SSE 降幅急剧变缓而原有簇会被切碎；轮廓系数刀锋图还能直接暴露错配负值条与拆分细窄簇。",
  },
  {
    id: "cl-q4",
    prompt: "在「交错双月牙」或「同心环」数据集上，为什么 K-Means（K=2）几乎一定会切碎原本的月牙/圆环，而 DBSCAN 能完整串出两弯月牙？",
    options: [
      { key: "A", text: "K-Means 仅划凸球分区；DBSCAN 顺核心点密度链连成任意形状" },
      { key: "B", text: "因为 DBSCAN 聚类时不需要任何点坐标，只根据样本编号奇偶分组" },
      { key: "C", text: "因为 K-Means 遇到弯曲分布时会自动把指定簇数 K=2 强行改大成 10" },
      { key: "D", text: "因为 DBSCAN 的底层本质是先拟合一条高次直线再沿法线切开圆环" },
    ],
    answer: "A",
    explanation:
      "基于质心欧氏距离的 Voronoi 分区天生呈凸多边形；而 DBSCAN 依赖局部密度可达性，能沿弯曲高密带生长出非凸簇。",
  },
  {
    id: "cl-q5",
    prompt: "面对「一团极紧密 + 一团极稀疏」的高低双密度数据集，为什么固定单一 ε 的 DBSCAN 也可能会失效？",
    options: [
      { key: "A", text: "ε 小则稀疏簇凑不够 MinPts 成噪点；ε 大则邻近两簇跨间隙粘连" },
      { key: "B", text: "因为 DBSCAN 的邻域计数算法在设计上无法处理二维平面直角坐标数据" },
      { key: "C", text: "因为标准 DBSCAN 算法在内部写死了最大只允许识别 5 个点的小簇" },
      { key: "D", text: "因为稀疏团里的样本点在邻域扫描中会自动向高密团中心漂移并引发边界混叠" },
    ],
    answer: "A",
    explanation:
      "标准 DBSCAN 使用全局统一的邻域半径 ε，当簇间密度差异悬殊时单一尺度无法兼顾（进阶算法如 HDBSCAN / OPTICS 通过变尺度解决此盲区）。",
  },
];

export const CLUSTERING_QUIZ_QUESTIONS = rebalanceQuizOptions(CLUSTERING_QUIZ_QUESTIONS_RAW, ['B', 'C', 'D', 'A', 'B']);
