import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Clock,
  ClipboardList,
  Download,
  GraduationCap,
  Leaf,
  Maximize2,
  Mic,
  Minimize2,
  Monitor,
  Pause,
  Play,
  Save,
  Settings2,
  SlidersHorizontal,
  Sprout,
  Sun,
  TreePine,
  Trees,
  TriangleAlert,
  Upload,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { showMessage } from "@/lib/toast";
import useAuth from "@hooks/useAuth";
import { dianmingApi, type DianmingClass } from "@/services/xxjs/dianming";
import { useWoodlandPreferences } from "@/features/woodland/preferences";
import { AnimatedNumber } from "@/components/Common/AnimatedNumber";
import { WoodlandSoundFX, prefersReducedMotion } from "@/features/woodland/soundFx";
import { BotanicalTreeRenderer, type QuietMode, type QuietTheme } from "./botanicalEngine";
import { QuietAudioMonitor, type AudioInputMode, type MicStatusState } from "./audioMonitor";
import "./QuietTree.css";

const STORAGE_SETTINGS_KEY = "ws_quiet_tree_settings_v1";
const STORAGE_RECORDS_KEY = "ws_quiet_tree_records_v1";

const PERIOD_PRESETS = ["早读", "正课", "机房练习", "自习课", "模拟考"] as const;
const TIMER_PRESETS = [3, 10, 15, 25, 40] as const;
const GROWTH_PRESETS = [1, 5, 15, 30, 45] as const;

interface QuietSettings {
  quietThreshold: number;
  dangerThreshold: number;
  dangerDuration: number;
  deathDuration: number;
  growthMinutes: number;
  calibrationOffset: number;
  lastClassName: string;
  periodLabel: string;
  theme: QuietTheme;
  showAnimals: boolean;
  soundEnabled: boolean;
  timerEnabled: boolean;
  timerMinutes: number;
  timerSeconds: number;
  syncGrowthToTimer: boolean;
}

interface QuietRecord {
  id: string;
  className: string;
  period: string;
  dateTime: string;
  durationSec: number;
  avgDb: number;
  maxDb: number;
  growthPct: number;
  score: number;
  status: "alive" | "dead";
  note: string;
}

const DEFAULT_SETTINGS: QuietSettings = {
  quietThreshold: 50,
  dangerThreshold: 75,
  dangerDuration: 10,
  deathDuration: 3,
  growthMinutes: 5,
  calibrationOffset: 0,
  lastClassName: "高一(1)班",
  periodLabel: "机房练习",
  theme: "dawn",
  showAnimals: true,
  soundEnabled: true,
  timerEnabled: false,
  timerMinutes: 15,
  timerSeconds: 0,
  syncGrowthToTimer: true,
};

function loadSettings(): QuietSettings {
  try {
    const raw = localStorage.getItem(STORAGE_SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function loadRecords(): QuietRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_RECORDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, "0");
}

function formatDuration(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${pad2(Math.floor(s / 60))}:${pad2(s % 60)}`;
}

function getGrowthStageName(g: number, mode: QuietMode): string {
  if (mode === "dead") return "已枯萎";
  if (mode === "dying") return "正在枯萎";
  if (g < 0.16) return "嫩芽初生";
  if (g < 0.36) return "幼苗拔节";
  if (g < 0.6) return "枝叶初展";
  if (g < 0.84) return "绿荫渐成";
  return "繁茂花开";
}

function computeQuietScore(params: {
  status: "alive" | "dead";
  quietRatio: number;
  avgDb: number;
  quietThreshold: number;
  warningCount: number;
}): number {
  if (params.status === "dead") {
    return Math.max(15, Math.min(55, Math.round(45 * params.quietRatio + 12)));
  }
  const ratioPts = params.quietRatio * 68;
  const dbBonus = clamp((params.quietThreshold - params.avgDb) * 1.4, -15, 22);
  const warnPenalty = Math.min(20, params.warningCount * 6);
  return Math.round(clamp(15 + ratioPts + dbBonus - warnPenalty, 20, 100));
}

function scoreToStars(score: number): string {
  if (score >= 92) return "★★★★★";
  if (score >= 80) return "★★★★☆";
  if (score >= 66) return "★★★☆☆";
  if (score >= 50) return "★★☆☆☆";
  return "★☆☆☆☆";
}

function describeArc(cx: number, cy: number, r: number, startAngle: number, endAngle: number): string {
  const rad = (deg: number) => ((deg - 90) * Math.PI) / 180;
  const sx = cx + r * Math.cos(rad(startAngle));
  const sy = cy + r * Math.sin(rad(startAngle));
  const ex = cx + r * Math.cos(rad(endAngle));
  const ey = cy + r * Math.sin(rad(endAngle));
  const large = endAngle - startAngle > 180 ? 1 : 0;
  return `M ${sx.toFixed(2)} ${sy.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${ex.toFixed(2)} ${ey.toFixed(2)}`;
}

const GAUGE_START = -130;
const GAUGE_END = 130;
const GAUGE_TRACK_D = describeArc(90, 92, 68, GAUGE_START, GAUGE_END);

const QuietTreePage: React.FC = () => {
  const navigate = useNavigate();
  const auth = useAuth();
  const {
    soundEnabled: prefSoundEnabled,
    animalsEnabled: prefAnimalsEnabled,
    projectionMode,
    setSoundEnabled: setPrefSoundEnabled,
    setAnimalsEnabled: setPrefAnimalsEnabled,
    toggleProjection,
  } = useWoodlandPreferences();
  const [settings, setSettings] = useState<QuietSettings>(() => ({
    ...loadSettings(),
    soundEnabled: prefSoundEnabled,
    showAnimals: prefAnimalsEnabled,
  }));
  const [records, setRecords] = useState<QuietRecord[]>(() => loadRecords());
  const [platformClasses, setPlatformClasses] = useState<DianmingClass[]>([]);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const [audioMode, setAudioMode] = useState<AudioInputMode>("sim");
  const [simOpen, setSimOpen] = useState(true);
  const [simDb, setSimDb] = useState(38);
  const [micStatus, setMicStatus] = useState<{ state: MicStatusState; message: string }>({
    state: "sim",
    message: "声音模拟模式（可随时切换真实麦克风）",
  });
  const [isPaused, setIsPaused] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [activeDrawer, setActiveDrawer] = useState<"none" | "settings" | "records">("none");
  const [recordsTab, setRecordsTab] = useState<"list" | "rank">("list");
  const [recordQuery, setRecordQuery] = useState("");
  const [timerPopoverOpen, setTimerPopoverOpen] = useState(false);
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [saveNote, setSaveNote] = useState("");

  // Live HUD state synced smoothly (~12Hz) to keep React renders light while canvas runs at 60fps
  const [hud, setHud] = useState({
    db: 38,
    bands: Array.from({ length: 12 }, () => 0.14),
    mode: "quiet" as QuietMode,
    growth: 0.42,
    avgDb: 38,
    maxDb: 38,
    durationSec: 0,
    dangerElapsed: 0,
    deathElapsed: 0,
    timerRemaining: 900,
    warningCount: 0,
    quietRatio: 1,
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sparklineRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<BotanicalTreeRenderer | null>(null);
  const audioRef = useRef<QuietAudioMonitor | null>(null);
  const soundRef = useRef<WoodlandSoundFX | null>(null);
  const settingsRef = useRef<QuietSettings>(settings);
  const pausedRef = useRef<boolean>(isPaused);

  // Mutable 60fps simulation refs
  const simRef = useRef({
    db: 38,
    bands: Array.from({ length: 12 }, () => 0.14),
    mode: "quiet" as QuietMode,
    growth: 0.42,
    dangerElapsed: 0,
    deathElapsed: 0,
    durationSec: 0,
    quietSec: 0,
    dbSum: 0,
    dbSamples: 0,
    maxDb: 38,
    warningCount: 0,
    bloomPlayed: false,
    deadArchived: false,
    timerRemaining: settings.timerMinutes * 60 + settings.timerSeconds,
    sparkSamples: Array.from({ length: 90 }, () => 38),
    lastSparkPush: 0,
    lastHudSync: 0,
  });

  useEffect(() => {
    settingsRef.current = settings;
    try {
      localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // ignore storage quota errors
    }
    soundRef.current?.setEnabled(settings.soundEnabled);
    audioRef.current?.setCalibrationOffset(settings.calibrationOffset);
  }, [settings]);

  useEffect(() => {
    pausedRef.current = isPaused;
  }, [isPaused]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_RECORDS_KEY, JSON.stringify(records));
    } catch {
      // ignore storage quota errors
    }
  }, [records]);

  // Load WangSh platform classes only when authenticated (avoids guest 401 console noise)
  useEffect(() => {
    if (!auth.isAuthenticated) return;
    let active = true;
    void dianmingApi
      .listClasses()
      .then((list) => {
        if (!active || !Array.isArray(list)) return;
        setPlatformClasses(list);
      })
      .catch(() => {
        // Keep manual class input seamlessly if role cannot list classes
      });
    return () => {
      active = false;
    };
  }, [auth.isAuthenticated]);

  const updateSetting = useCallback(
    <K extends keyof QuietSettings>(key: K, value: QuietSettings[K]) => {
      setSettings((prev) => ({ ...prev, [key]: value }));
      if (key === "soundEnabled") setPrefSoundEnabled(Boolean(value));
      if (key === "showAnimals") setPrefAnimalsEnabled(Boolean(value));
    },
    [setPrefAnimalsEnabled, setPrefSoundEnabled],
  );

  // Sync when global preference is toggled from another view/tab
  useEffect(() => {
    setSettings((prev) => {
      if (prev.soundEnabled === prefSoundEnabled && prev.showAnimals === prefAnimalsEnabled) {
        return prev;
      }
      return { ...prev, soundEnabled: prefSoundEnabled, showAnimals: prefAnimalsEnabled };
    });
  }, [prefAnimalsEnabled, prefSoundEnabled]);

  const handleSaveRecordDirect = useCallback(
    (status: "alive" | "dead", noteText: string) => {
      const s = simRef.current;
      const cfg = settingsRef.current;
      const avgDb = s.dbSamples > 0 ? s.dbSum / s.dbSamples : s.db;
      const quietRatio = s.durationSec > 0 ? s.quietSec / s.durationSec : 1;
      const score = computeQuietScore({
        status,
        quietRatio,
        avgDb,
        quietThreshold: cfg.quietThreshold,
        warningCount: s.warningCount,
      });
      const now = new Date();
      const dateTime = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())} ${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
      const rec: QuietRecord = {
        id: `${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
        className: cfg.lastClassName.trim() || "未命名班级",
        period: cfg.periodLabel || "课堂",
        dateTime,
        durationSec: Math.round(s.durationSec),
        avgDb: Number(avgDb.toFixed(1)),
        maxDb: Number(s.maxDb.toFixed(1)),
        growthPct: Math.round(s.growth * 100),
        score,
        status,
        note: noteText.trim(),
      };
      setRecords((prev) => [rec, ...prev].slice(0, 120));
    },
    [],
  );

  const handleReplant = useCallback(() => {
    rendererRef.current?.replant();
    const cfg = settingsRef.current;
    simRef.current = {
      ...simRef.current,
      mode: "quiet",
      growth: 0.16,
      dangerElapsed: 0,
      deathElapsed: 0,
      durationSec: 0,
      quietSec: 0,
      dbSum: 0,
      dbSamples: 0,
      maxDb: simRef.current.db,
      warningCount: 0,
      bloomPlayed: false,
      deadArchived: false,
      timerRemaining: cfg.timerMinutes * 60 + cfg.timerSeconds,
    };
    setIsPaused(false);
    soundRef.current?.playMilestone();
    showMessage.success("已重新种下一棵玉露小树");
  }, []);

  // Main Engine Lifecycle & 60fps Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let renderer: BotanicalTreeRenderer;
    try {
      renderer = new BotanicalTreeRenderer(canvas);
    } catch {
      return;
    }
    rendererRef.current = renderer;

    const sound = new WoodlandSoundFX(settingsRef.current.soundEnabled);
    soundRef.current = sound;

    const audio = new QuietAudioMonitor({
      onFrame: (calibratedDb, bands) => {
        simRef.current.db = calibratedDb;
        simRef.current.bands = bands;
      },
      onMicStatus: (state, message) => {
        setMicStatus({ state, message });
      },
    });
    audio.setCalibrationOffset(settingsRef.current.calibrationOffset);
    audio.setSimDb(38);
    audio.setMode("sim");
    audioRef.current = audio;

    const handleResize = () => renderer.resize();
    window.addEventListener("resize", handleResize);

    const drawSparkline = () => {
      const spCanvas = sparklineRef.current;
      if (!spCanvas) return;
      const ctx = spCanvas.getContext("2d");
      if (!ctx) return;
      const rect = spCanvas.getBoundingClientRect();
      const w = Math.max(120, rect.width || 180);
      const h = Math.max(28, rect.height || 34);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (spCanvas.width !== Math.round(w * dpr) || spCanvas.height !== Math.round(h * dpr)) {
        spCanvas.width = Math.round(w * dpr);
        spCanvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const cfg = settingsRef.current;
      const samples = simRef.current.sparkSamples;
      const toY = (dbVal: number) => h - clamp((dbVal - 25) / 75, 0, 1) * (h - 6) - 3;

      // Quiet threshold dashed guide
      const qy = toY(cfg.quietThreshold);
      ctx.strokeStyle = "rgba(8, 111, 96, 0.28)";
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, qy);
      ctx.lineTo(w, qy);
      ctx.stroke();
      ctx.setLineDash([]);

      // Sparkline path
      ctx.beginPath();
      samples.forEach((val, idx) => {
        const x = (idx / Math.max(1, samples.length - 1)) * w;
        const y = toY(val);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.strokeStyle =
        simRef.current.mode === "danger" || simRef.current.mode === "dying"
          ? "#C97230"
          : simRef.current.mode === "warn"
            ? "#C9A834"
            : "#086F60";
      ctx.lineWidth = 1.6;
      ctx.stroke();
    };

    const reduced = prefersReducedMotion();
    let rafId = 0;
    let lastTs = performance.now();

    const loop = (now: number) => {
      const dt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;
      const nowSec = now / 1000;
      const cfg = settingsRef.current;
      const s = simRef.current;

      audio.tick(nowSec);

      if (!pausedRef.current && s.mode !== "dead") {
        s.durationSec += dt;
        s.dbSum += s.db;
        s.dbSamples += 1;
        if (s.db > s.maxDb) s.maxDb = s.db;

        // Countdown timer
        if (cfg.timerEnabled && s.timerRemaining > 0) {
          s.timerRemaining = Math.max(0, s.timerRemaining - dt);
          if (s.timerRemaining === 0 && !s.bloomPlayed) {
            s.growth = 1;
            s.bloomPlayed = true;
            sound.playBloomChime();
          }
        }

        const totalGrowthSec =
          cfg.timerEnabled && cfg.syncGrowthToTimer && cfg.timerMinutes * 60 + cfg.timerSeconds > 0
            ? cfg.timerMinutes * 60 + cfg.timerSeconds
            : Math.max(30, cfg.growthMinutes * 60);

        if (s.mode === "dying") {
          s.deathElapsed += dt;
          if (s.deathElapsed >= cfg.deathDuration) {
            s.mode = "dead";
            sound.playWither();
            if (!s.deadArchived) {
              s.deadArchived = true;
              handleSaveRecordDirect("dead", "噪音超标导致小树枯萎（自动归档）");
            }
          }
        } else if (s.db > cfg.dangerThreshold) {
          if (s.mode !== "danger") {
            s.warningCount += 1;
            sound.playDangerWarn();
          }
          s.mode = "danger";
          s.dangerElapsed += dt;
          if (s.dangerElapsed >= cfg.dangerDuration) {
            s.mode = "dying";
            s.deathElapsed = 0;
          }
        } else if (s.db >= cfg.quietThreshold) {
          s.mode = "warn";
          s.dangerElapsed = Math.max(0, s.dangerElapsed - dt * 1.4);
        } else {
          s.mode = "quiet";
          s.quietSec += dt;
          s.dangerElapsed = Math.max(0, s.dangerElapsed - dt * 2.2);
          s.growth = clamp(s.growth + dt / totalGrowthSec, 0, 1);
          if (s.growth >= 0.995 && !s.bloomPlayed) {
            s.bloomPlayed = true;
            sound.playBloomChime();
          }
        }
      }

      const displayMode: QuietMode = pausedRef.current && s.mode !== "dead" ? "paused" : s.mode;
      renderer.render(dt, {
        growth: s.growth,
        mode: displayMode,
        deathProgress: clamp(s.deathElapsed / Math.max(0.5, cfg.deathDuration), 0, 1),
        dangerProgress: clamp(s.dangerElapsed / Math.max(1, cfg.dangerDuration), 0, 1),
        db: s.db,
        theme: cfg.theme,
        showAnimals: cfg.showAnimals,
        reducedMotion: reduced,
      });

      if (nowSec - s.lastSparkPush >= 0.5) {
        s.lastSparkPush = nowSec;
        s.sparkSamples.push(s.db);
        if (s.sparkSamples.length > 90) s.sparkSamples.shift();
        drawSparkline();
      }

      if (nowSec - s.lastHudSync >= 0.09) {
        s.lastHudSync = nowSec;
        const avgDb = s.dbSamples > 0 ? s.dbSum / s.dbSamples : s.db;
        setHud({
          db: s.db,
          bands: [...s.bands],
          mode: displayMode,
          growth: s.growth,
          avgDb,
          maxDb: s.maxDb,
          durationSec: s.durationSec,
          dangerElapsed: s.dangerElapsed,
          deathElapsed: s.deathElapsed,
          timerRemaining: s.timerRemaining,
          warningCount: s.warningCount,
          quietRatio: s.durationSec > 0 ? s.quietSec / s.durationSec : 1,
        });
      }

      rafId = window.requestAnimationFrame(loop);
    };

    rafId = window.requestAnimationFrame(loop);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", handleResize);
      audio.stopMic();
      sound.dispose();
    };
  }, [handleSaveRecordDirect]);

  // Fullscreen keyboard shortcut (F) + auto-hide floating simulator in fullscreen projection
  useEffect(() => {
    const onFsChange = () => {
      const entering = Boolean(document.fullscreenElement);
      setIsFullscreen(entering);
      if (entering) {
        setSimOpen(false);
        setActiveDrawer("none");
        setTimerPopoverOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, select")) return;
      if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        if (document.fullscreenElement) {
          void document.exitFullscreen().catch(() => {});
        } else {
          void document.documentElement.requestFullscreen?.().catch(() => {});
        }
      } else if (e.key === "Escape") {
        setActiveDrawer("none");
        setTimerPopoverOpen(false);
        setSaveModalOpen(false);
      }
    };
    document.addEventListener("fullscreenchange", onFsChange);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("fullscreenchange", onFsChange);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const switchAudioMode = (nextMode: AudioInputMode) => {
    setAudioMode(nextMode);
    audioRef.current?.setMode(nextMode);
    if (nextMode === "sim") {
      setSimOpen(true);
    } else {
      setSimOpen(false);
    }
  };

  const applySimDb = (val: number) => {
    setSimDb(val);
    audioRef.current?.setSimDb(val);
    if (audioMode !== "sim") {
      setAudioMode("sim");
      audioRef.current?.setMode("sim");
    }
  };

  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    } else {
      void document.documentElement.requestFullscreen?.().catch(() => {});
    }
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    rendererRef.current?.triggerDelight(e.clientX, e.clientY);
    if (hud.mode === "quiet" || hud.mode === "paused") {
      soundRef.current?.playBirdChirp();
    }
  };

  const handleExportCsv = () => {
    if (records.length === 0) {
      showMessage.info("暂无记录可导出");
      return;
    }
    const escapeCell = (v: unknown) => {
      const s = String(v ?? "");
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = ["班级", "时段", "日期时间", "时长(秒)", "平均分贝", "峰值分贝", "成长进度(%)", "安静评分", "状态", "备注"];
    const rows = records.map((r) => [
      r.className,
      r.period,
      r.dateTime,
      r.durationSec,
      r.avgDb,
      r.maxDb,
      r.growthPct,
      r.score,
      r.status === "alive" ? "存活" : "枯萎",
      r.note,
    ]);
    const csv = "\uFEFF" + [header, ...rows].map((row) => row.map(escapeCell).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `安静树班级成长档案_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showMessage.success("已导出 CSV 表格");
  };

  const handleExportJson = () => {
    if (records.length === 0) {
      showMessage.info("暂无档案可备份");
      return;
    }
    const payload = { version: 1, exportedAt: new Date().toISOString(), records };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `安静树档案备份_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showMessage.success("已导出 JSON 档案备份");
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as { records?: QuietRecord[] } | QuietRecord[];
      const incoming = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.records) ? parsed.records : [];
      const valid = incoming.filter(
        (item): item is QuietRecord =>
          Boolean(item && typeof item.id === "string" && typeof item.className === "string" && typeof item.score === "number"),
      );
      if (valid.length === 0) {
        showMessage.warning("备份文件中没有可识别的成长记录");
        return;
      }
      setRecords((prev) => {
        const existingIds = new Set(prev.map((r) => r.id));
        const merged = [...valid.filter((r) => !existingIds.has(r.id)), ...prev];
        return merged.slice(0, 150);
      });
      showMessage.success(`已导入 ${valid.length} 条成长记录`);
    } catch {
      showMessage.error("无法解析 JSON 备份文件，请检查文件格式");
    }
  };

  const handleAutoCalibrate = () => {
    const raw = audioRef.current?.getLatestRawDb() ?? hud.db;
    const offset = clamp(Math.round(38 - raw), -25, 25);
    updateSetting("calibrationOffset", offset);
    showMessage.success(`已按当前环境校准（偏移 ${offset >= 0 ? `+${offset}` : offset} dB）`);
  };

  // Computed metrics
  const gaugeNorm = clamp((hud.db - 20) / 85, 0, 1);
  const gaugeProgressD = describeArc(90, 92, 68, GAUGE_START, GAUGE_START + (GAUGE_END - GAUGE_START) * Math.max(0.02, gaugeNorm));
  const gaugeStroke =
    hud.mode === "danger" || hud.mode === "dying" || hud.mode === "dead"
      ? "var(--ws-color-terracotta)"
      : hud.mode === "warn"
        ? "var(--ws-color-amber-warm)"
        : "var(--ws-color-primary)";

  const statusText =
    hud.mode === "paused"
      ? "已暂停监测"
      : hud.mode === "warn"
        ? "环境偏吵 · 暂停生长"
        : hud.mode === "danger"
          ? "分贝超标 · 请保持安静"
          : hud.mode === "dying"
            ? "小树正在枯萎…"
            : hud.mode === "dead"
              ? "小树已枯萎"
              : "安静生长中";

  const wildlifeText =
    hud.mode === "danger" || hud.mode === "dying" || hud.mode === "dead"
      ? "动物躲藏中"
      : hud.mode === "warn"
        ? "竖耳观望中"
        : "林间生机盎然";

  const filteredRecords = useMemo(() => {
    const q = recordQuery.trim().toLowerCase();
    if (!q) return records;
    return records.filter((r) => `${r.className} ${r.period} ${r.note}`.toLowerCase().includes(q));
  }, [records, recordQuery]);

  const classLeaderboard = useMemo(() => {
    const map = new Map<string, { className: string; count: number; alive: number; scoreSum: number; avgDbSum: number }>();
    records.forEach((r) => {
      const cur = map.get(r.className) ?? { className: r.className, count: 0, alive: 0, scoreSum: 0, avgDbSum: 0 };
      cur.count += 1;
      if (r.status === "alive") cur.alive += 1;
      cur.scoreSum += r.score;
      cur.avgDbSum += r.avgDb;
      map.set(r.className, cur);
    });
    return [...map.values()]
      .map((item) => ({
        ...item,
        avgScore: Math.round(item.scoreSum / item.count),
        survivalPct: Math.round((item.alive / item.count) * 100),
        avgDb: (item.avgDbSum / item.count).toFixed(1),
      }))
      .sort((a, b) => b.avgScore - a.avgScore);
  }, [records]);

  const survivalRate = records.length
    ? `${Math.round((records.filter((r) => r.status === "alive").length / records.length) * 100)}%`
    : "--";
  const avgArchiveScore = records.length
    ? String(Math.round(records.reduce((acc, r) => acc + r.score, 0) / records.length))
    : "--";

  const currentQuietScore = computeQuietScore({
    status: hud.mode === "dead" ? "dead" : "alive",
    quietRatio: hud.quietRatio,
    avgDb: hud.avgDb,
    quietThreshold: settings.quietThreshold,
    warningCount: hud.warningCount,
  });

  const classSuggestions = useMemo(() => {
    const names = new Set<string>();
    platformClasses.forEach((c) => {
      const label = c.year ? `${c.year}级 ${c.class_name}` : c.class_name;
      names.add(label);
    });
    records.forEach((r) => names.add(r.className));
    return [...names];
  }, [platformClasses, records]);

  return (
    <div className="qt-shell" data-state={hud.mode} data-theme={settings.theme}>
      <div className="qt-paper-grain" aria-hidden="true" />

      <canvas
        ref={canvasRef}
        className="qt-canvas"
        onClick={handleCanvasClick}
        title="安静时轻点小树或小动物可互动"
      />

      {/* 顶部悬浮毛玻璃导航栏 */}
      <header className="qt-topbar-wrap">
        <div className="qt-topbar">
          <div className="qt-brand-group">
            <button
              type="button"
              className="qt-back-btn"
              onClick={() => void navigate("/it-technology")}
              title="返回信息科技目录"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>返回</span>
            </button>
            <div className="qt-brand-icon" aria-hidden="true">
              <TreePine className="h-4 w-4" />
            </div>
            <div>
              <div className="qt-brand-title">安静树</div>
              <div className="qt-brand-sub">玉露林间静音守护</div>
            </div>
          </div>

          <div className="qt-session-center">
            <div className="qt-session-pill">
              <label className="qt-session-field" title="输入或选择班级名称">
                <GraduationCap className="h-3.5 w-3.5" aria-hidden="true" />
                <input
                  type="text"
                  className="qt-class-input"
                  list="qt-class-options"
                  value={settings.lastClassName}
                  onChange={(e) => updateSetting("lastClassName", e.target.value)}
                  placeholder="输入班级"
                  aria-label="班级名称"
                />
                <datalist id="qt-class-options">
                  {classSuggestions.map((cls) => (
                    <option key={cls} value={cls} />
                  ))}
                </datalist>
              </label>

              <span className="qt-session-divider" aria-hidden="true" />

              <button
                type="button"
                className="qt-time-trigger"
                onClick={() => setTimerPopoverOpen((v) => !v)}
                title="设置课堂时段与倒计时"
              >
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="qt-period-chip">{settings.periodLabel}</span>
              </button>
            </div>

            {settings.timerEnabled && (
              <button
                type="button"
                className="qt-countdown-pill"
                onClick={() => setTimerPopoverOpen((v) => !v)}
                title="课堂定时剩余时间"
              >
                <span>⏳</span>
                <span>{formatDuration(hud.timerRemaining)}</span>
              </button>
            )}

            {timerPopoverOpen && (
              <div className="qt-popover" role="dialog" aria-label="时段与课堂定时">
                <div className="qt-popover-head">
                  <span className="qt-popover-title">课堂时段与定时守护</span>
                  <Button variant="ghost" size="icon" onClick={() => setTimerPopoverOpen(false)} aria-label="关闭定时设置">
                    <X className="h-4 w-4" />
                  </Button>
                </div>

                <div className="qt-popover-block">
                  <div className="qt-popover-label"><span>课堂时段标签</span></div>
                  <div className="flex flex-wrap gap-1.5">
                    {PERIOD_PRESETS.map((p) => (
                      <button
                        key={p}
                        type="button"
                        className={`qt-chip ${settings.periodLabel === p ? "active" : ""}`}
                        onClick={() => updateSetting("periodLabel", p)}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="qt-popover-block">
                  <div className="qt-popover-label">
                    <span>课堂倒计时</span>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settings.timerEnabled}
                        onChange={(e) => {
                          updateSetting("timerEnabled", e.target.checked);
                          if (e.target.checked) {
                            simRef.current.timerRemaining = settings.timerMinutes * 60 + settings.timerSeconds;
                          }
                        }}
                      />
                      <span>开启定时</span>
                    </label>
                  </div>
                  <div className="qt-timer-row">
                    <input
                      type="number"
                      className="qt-compact-input"
                      min={0}
                      max={180}
                      value={settings.timerMinutes}
                      onChange={(e) => {
                        const mins = clamp(Number(e.target.value) || 0, 0, 180);
                        updateSetting("timerMinutes", mins);
                        simRef.current.timerRemaining = mins * 60 + settings.timerSeconds;
                      }}
                      aria-label="定时分钟"
                    />
                    <span className="text-xs text-text-secondary">分</span>
                    <input
                      type="number"
                      className="qt-compact-input"
                      min={0}
                      max={59}
                      value={settings.timerSeconds}
                      onChange={(e) => {
                        const secs = clamp(Number(e.target.value) || 0, 0, 59);
                        updateSetting("timerSeconds", secs);
                        simRef.current.timerRemaining = settings.timerMinutes * 60 + secs;
                      }}
                      aria-label="定时秒数"
                    />
                    <span className="text-xs text-text-secondary">秒</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {TIMER_PRESETS.map((m) => (
                      <button
                        key={m}
                        type="button"
                        className={`qt-chip ${settings.timerEnabled && settings.timerMinutes === m && settings.timerSeconds === 0 ? "active" : ""}`}
                        onClick={() => {
                          setSettings((prev) => ({ ...prev, timerEnabled: true, timerMinutes: m, timerSeconds: 0 }));
                          simRef.current.timerRemaining = m * 60;
                        }}
                      >
                        {m} 分钟
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="qt-toolbar-actions">
            <button
              type="button"
              className={`qt-icon-btn ${audioMode === "mic" ? "active" : ""}`}
              onClick={() => switchAudioMode("mic")}
              aria-label="真实麦克风监测"
              title="切换真实麦克风监测"
            >
              <Mic className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              className={`qt-icon-btn ${audioMode === "sim" && simOpen ? "sim-active" : ""}`}
              onClick={() => {
                if (audioMode !== "sim") switchAudioMode("sim");
                else setSimOpen((v) => !v);
              }}
              aria-label="声音模拟测试滑块"
              title="声音模拟测试滑块（课堂演示）"
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              className={`qt-icon-btn ${settings.soundEnabled ? "active" : ""}`}
              onClick={() => updateSetting("soundEnabled", !settings.soundEnabled)}
              aria-label={settings.soundEnabled ? "关闭自然音效" : "开启自然音效"}
              title={settings.soundEnabled ? "轻柔自然音效已开启（点击静音）" : "自然音效已静音（点击开启）"}
            >
              {settings.soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>

            <button
              type="button"
              className={`qt-icon-btn ${activeDrawer === "records" ? "active" : ""}`}
              onClick={() => setActiveDrawer((cur) => (cur === "records" ? "none" : "records"))}
              aria-label="班级成长档案与排行榜"
              title="班级成长档案与排行榜"
            >
              <ClipboardList className="h-4 w-4" aria-hidden="true" />
              {records.length > 0 && <span className="qt-icon-badge">{records.length}</span>}
            </button>

            <button
              type="button"
              className={`qt-icon-btn ${activeDrawer === "settings" ? "active" : ""}`}
              onClick={() => setActiveDrawer((cur) => (cur === "settings" ? "none" : "settings"))}
              aria-label="参数与氛围调节"
              title="参数、阈值与氛围设置"
            >
              <Settings2 className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              className={`qt-icon-btn ${projectionMode ? "active" : ""}`}
              onClick={toggleProjection}
              aria-pressed={projectionMode}
              aria-label={projectionMode ? "关闭教室投影高对比模式" : "开启教室投影高对比模式"}
              title={projectionMode ? "大屏投影高对比模式已开启（点击关闭）" : "开启教室大屏投影高对比模式"}
            >
              <Monitor className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              className="qt-icon-btn"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? "退出全屏" : "全屏投影"}
              title="进入 / 退出全屏投影（按 F 键）"
            >
              {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* 麦克风权限提示 */}
      {audioMode === "mic" && micStatus.state === "denied" && (
        <div className="qt-banner" role="alert">
          <div>
            <div className="qt-banner-title">麦克风暂未开启</div>
            <div className="qt-banner-sub">{micStatus.message}</div>
          </div>
          <Button size="sm" variant="outline" onClick={() => switchAudioMode("sim")}>
            先用模拟测试
          </Button>
        </div>
      )}

      {/* 高分贝警戒 / 枯萎横幅 */}
      {(hud.mode === "danger" || hud.mode === "dying") && (
        <div className="qt-banner qt-banner--danger" role="status" aria-live="polite">
          <div>
            <div className="qt-banner-title">
              {hud.mode === "dying"
                ? "噪音超时 · 小树正在落叶枯萎！"
                : `分贝超过 ${settings.dangerThreshold} dB · 请立即保持安静`}
            </div>
            <div className="qt-banner-sub">
              {hud.mode === "dying"
                ? `枯萎进度 ${Math.min(100, Math.round((hud.deathElapsed / Math.max(0.5, settings.deathDuration)) * 100))}%`
                : `持续超标 ${hud.dangerElapsed.toFixed(1)}s / ${settings.dangerDuration.toFixed(1)}s`}
            </div>
          </div>
        </div>
      )}

      {hud.mode === "dead" && (
        <div className="qt-banner qt-banner--dead" role="status" aria-live="polite">
          <div>
            <div className="qt-banner-title">小树已枯萎，小动物们躲起来了</div>
            <div className="qt-banner-sub">本次记录已自动归档至班级成长档案</div>
          </div>
          <Button size="sm" onClick={handleReplant}>
            重新种一棵
          </Button>
        </div>
      )}

      {/* 左下角声学仪表盘卡片 */}
      <section className="qt-gauge-card" aria-label="实时分贝仪表盘">
        <div className="qt-gauge-wrap">
          <svg className="qt-gauge-svg" viewBox="0 0 180 156" aria-hidden="true">
            <path className="qt-gauge-track" d={GAUGE_TRACK_D} />
            <path className="qt-gauge-progress" d={gaugeProgressD} style={{ stroke: gaugeStroke }} />
          </svg>
          <div className="qt-gauge-readout">
            <div className="qt-db-value">{hud.db.toFixed(1)}</div>
            <div className="qt-db-unit">dB</div>
          </div>
        </div>

        <div className="qt-wave-bars" aria-hidden="true">
          {hud.bands.map((level, idx) => (
            <span
              key={idx}
              className="qt-wave-bar"
              style={{
                height: `${Math.round(clamp(level, 0.14, 1) * 100)}%`,
                backgroundColor: gaugeStroke,
              }}
            />
          ))}
        </div>

        <div className="qt-status-pill" data-state={hud.mode} role="status" aria-live="polite">
          <span className="qt-status-dot" aria-hidden="true" />
          <span>{statusText}</span>
        </div>

        <div className="qt-sparkline-wrap" title="近 45 秒分贝趋势曲线">
          <canvas ref={sparklineRef} className="qt-sparkline-canvas" />
        </div>

        <div className="qt-gauge-meta">
          <span>均值 <strong className="font-medium">{hud.avgDb.toFixed(1)}</strong></span>
          <span>峰值 <strong className="font-medium">{hud.maxDb.toFixed(1)}</strong></span>
          <span>{formatDuration(hud.durationSec)}</span>
        </div>
      </section>

      {/* 右侧状态图例与小动物生态徽章 */}
      <aside className="qt-right-rail" aria-label="分贝状态图例">
        <div className="qt-legend-card">
          <button
            type="button"
            className={`qt-legend-item ${hud.mode === "quiet" ? "active" : ""}`}
            onClick={() => applySimDb(38)}
            title="点击体验安静区间"
          >
            <span className="qt-legend-range">&lt;{settings.quietThreshold} dB</span>
            <span className="qt-legend-desc">翠绿生长</span>
          </button>
          <button
            type="button"
            className={`qt-legend-item ${hud.mode === "warn" ? "active" : ""}`}
            onClick={() => applySimDb(Math.round((settings.quietThreshold + settings.dangerThreshold) / 2))}
            title="点击体验偏吵区间"
          >
            <span className="qt-legend-range">{settings.quietThreshold}-{settings.dangerThreshold}</span>
            <span className="qt-legend-desc">浅黄暂停</span>
          </button>
          <button
            type="button"
            className={`qt-legend-item ${hud.mode === "danger" || hud.mode === "dying" ? "active" : ""}`}
            onClick={() => applySimDb(settings.dangerThreshold + 9)}
            title="点击体验高分贝警戒"
          >
            <span className="qt-legend-range">&gt;{settings.dangerThreshold} dB</span>
            <span className="qt-legend-desc">{settings.dangerDuration}s枯萎</span>
          </button>
        </div>

        <div className="qt-wildlife-pill" title="安静时草地与林间 18 只小动物欢快嬉戏，轻点画布可互动">
          <Trees className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          <span>{wildlifeText}</span>
        </div>
      </aside>

      {/* 声音模拟浮卡 */}
      {simOpen && (
        <div className="qt-sim-card" role="region" aria-label="声音模拟测试模式">
          <div className="qt-sim-head">
            <span>声音模拟测试（可切麦克风）</span>
            <button
              type="button"
              className="border-0 bg-transparent text-text-tertiary hover:text-text-base"
              onClick={() => setSimOpen(false)}
              aria-label="收起声音模拟面板"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="qt-sim-slider-row">
            <input
              type="range"
              className="qt-sim-slider"
              min={25}
              max={100}
              step={0.5}
              value={simDb}
              onChange={(e) => applySimDb(Number(e.target.value))}
              aria-label="模拟环境分贝"
            />
            <span className="qt-sim-db">{simDb.toFixed(1)} dB</span>
          </div>
          <div className="qt-sim-presets">
            <button type="button" className="qt-chip" onClick={() => applySimDb(38)}>
              <Leaf className="h-3.5 w-3.5 text-[var(--ws-color-success)]" aria-hidden="true" />
              安静 38
            </button>
            <button type="button" className="qt-chip" onClick={() => applySimDb(62)}>
              <Sun className="h-3.5 w-3.5 text-[var(--ws-color-warning)]" aria-hidden="true" />
              偏吵 62
            </button>
            <button type="button" className="qt-chip" onClick={() => applySimDb(84)}>
              <TriangleAlert className="h-3.5 w-3.5 text-[var(--ws-color-error)]" aria-hidden="true" />
              噪音 84
            </button>
          </div>
        </div>
      )}

      {/* 底部中央控制坞 */}
      <div className="qt-dock-wrap">
        <div className="qt-dock">
          <button
            type="button"
            className={`qt-dock-btn ${isPaused ? "qt-dock-btn--paused" : "qt-dock-btn--primary"}`}
            onClick={() => setIsPaused((p) => !p)}
          >
            {isPaused ? <Play className="h-4 w-4" aria-hidden="true" /> : <Pause className="h-4 w-4" aria-hidden="true" />}
            <span>{isPaused ? "继续" : "暂停"}</span>
          </button>

          <button
            type="button"
            className="qt-dock-btn"
            onClick={() => {
              setSaveNote("");
              setSaveModalOpen(true);
            }}
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            <span>保存记录</span>
          </button>

          <button type="button" className="qt-dock-btn" onClick={handleReplant}>
            <Sprout className="h-4 w-4" aria-hidden="true" />
            <span>重新种植</span>
          </button>

          <span className="qt-dock-sep" aria-hidden="true" />

          <div className="qt-growth-group">
            <div className="qt-growth-head">
              <span className="qt-growth-stage">{getGrowthStageName(hud.growth, hud.mode)}</span>
              <span>{Math.round(hud.growth * 100)}%</span>
            </div>
            <div className="qt-growth-track" aria-hidden="true">
              <div className="qt-growth-fill" style={{ width: `${Math.round(hud.growth * 100)}%` }} />
            </div>
          </div>
        </div>
      </div>

      {/* 抽屉遮罩 */}
      {activeDrawer !== "none" && (
        <div className="qt-backdrop" onClick={() => setActiveDrawer("none")} aria-hidden="true" />
      )}

      {/* 参数与氛围抽屉 */}
      {activeDrawer === "settings" && (
        <aside className="qt-drawer" aria-label="参数与氛围调节">
          <div className="qt-drawer-head">
            <div>
              <div className="qt-drawer-title">参数与氛围调节</div>
              <div className="qt-drawer-sub">保持 WangSh 玉露浅色体系，可微调晨光暖度与阈值</div>
            </div>
            <Button variant="ghost" size="icon" onClick={() => setActiveDrawer("none")} aria-label="关闭设置抽屉">
              <X className="h-4 w-4" />
            </Button>
          </div>

          <div className="qt-drawer-body">
            <div className="qt-section">
              <div className="qt-section-title">画面氛围（浅色玉露系列）</div>
              <div className="qt-theme-grid">
                <button
                  type="button"
                  className={`qt-theme-btn ${settings.theme === "dawn" ? "active" : ""}`}
                  onClick={() => updateSetting("theme", "dawn")}
                >
                  <span className="qt-swatch-pill qt-swatch-dawn" aria-hidden="true" />
                  <span>玉露晨光</span>
                </button>
                <button
                  type="button"
                  className={`qt-theme-btn ${settings.theme === "sunroom" ? "active" : ""}`}
                  onClick={() => updateSetting("theme", "sunroom")}
                >
                  <span className="qt-swatch-pill qt-swatch-sunroom" aria-hidden="true" />
                  <span>午后暖阳</span>
                </button>
              </div>
              <label className="flex items-center gap-2 text-xs text-text-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.showAnimals}
                  onChange={(e) => updateSetting("showAnimals", e.target.checked)}
                />
                <span>显示 18 只林间小动物（小鹿/狐狸/小兔/绵羊/小鸡/刺猬/松鼠/小鸟/蝴蝶）</span>
              </label>
            </div>

            <div className="qt-section">
              <div className="qt-section-title">分贝区间阈值</div>
              <div className="qt-threshold-strip" aria-hidden="true">
                <div className="qt-strip-quiet" style={{ width: `${clamp((settings.quietThreshold - 20) / 85, 0.1, 0.7) * 100}%` }} />
                <div className="qt-strip-warn" style={{ width: `${clamp((settings.dangerThreshold - settings.quietThreshold) / 85, 0.08, 0.6) * 100}%` }} />
                <div className="qt-strip-danger" />
              </div>

              <div className="qt-setting-row">
                <span>安静生长上限</span>
                <strong className="font-mono font-medium text-primary">{settings.quietThreshold} dB</strong>
              </div>
              <input
                type="range"
                className="qt-sim-slider"
                min={25}
                max={75}
                value={settings.quietThreshold}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setSettings((prev) => ({
                    ...prev,
                    quietThreshold: val,
                    dangerThreshold: Math.max(prev.dangerThreshold, val + 5),
                  }));
                }}
                aria-label="安静生长阈值"
              />

              <div className="qt-setting-row">
                <span>噪音警戒触发线</span>
                <strong className="font-mono font-medium text-[var(--ws-color-terracotta)]">{settings.dangerThreshold} dB</strong>
              </div>
              <input
                type="range"
                className="qt-sim-slider"
                min={45}
                max={105}
                value={settings.dangerThreshold}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setSettings((prev) => ({
                    ...prev,
                    dangerThreshold: Math.max(val, prev.quietThreshold + 5),
                  }));
                }}
                aria-label="噪音警告阈值"
              />
            </div>

            <div className="qt-section">
              <div className="qt-section-title">生长周期与忍耐时长</div>
              <div className="flex flex-wrap gap-1.5">
                {GROWTH_PRESETS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`qt-chip ${settings.growthMinutes === m ? "active" : ""}`}
                    onClick={() => updateSetting("growthMinutes", m)}
                  >
                    {m} 分钟{m === 1 ? "（演示）" : ""}
                  </button>
                ))}
              </div>
              <div className="qt-setting-row">
                <span>持续噪音容忍</span>
                <strong className="font-mono font-medium">{settings.dangerDuration} 秒</strong>
              </div>
              <input
                type="range"
                className="qt-sim-slider"
                min={3}
                max={60}
                value={settings.dangerDuration}
                onChange={(e) => updateSetting("dangerDuration", Number(e.target.value))}
                aria-label="持续噪音容忍时长"
              />
            </div>

            <div className="qt-section">
              <div className="qt-section-title">麦克风分贝校准</div>
              <div className="qt-setting-row">
                <span>灵敏度偏移</span>
                <strong className="font-mono font-medium">{settings.calibrationOffset >= 0 ? `+${settings.calibrationOffset}` : settings.calibrationOffset} dB</strong>
              </div>
              <input
                type="range"
                className="qt-sim-slider"
                min={-25}
                max={25}
                value={settings.calibrationOffset}
                onChange={(e) => updateSetting("calibrationOffset", Number(e.target.value))}
                aria-label="麦克风分贝偏移"
              />
              <div className="qt-setting-row">
                <span className="text-xs text-text-tertiary">当前读取 {hud.db.toFixed(1)} dB</span>
                <Button variant="outline" size="sm" onClick={handleAutoCalibrate}>
                  设为安静基准 (38 dB)
                </Button>
              </div>
            </div>
          </div>

          <div className="qt-drawer-foot">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setSettings(DEFAULT_SETTINGS);
                showMessage.info("已恢复默认参数");
              }}
            >
              恢复默认
            </Button>
            <Button size="sm" onClick={() => setActiveDrawer("none")}>完成</Button>
          </div>
        </aside>
      )}

      {/* 班级成长档案与排行榜抽屉 */}
      {activeDrawer === "records" && (
        <aside className="qt-drawer" aria-label="班级成长档案">
          <div className="qt-drawer-head">
            <div>
              <div className="qt-drawer-title">班级成长档案</div>
              <div className="qt-drawer-sub">本地记录归档、安静评分与班级排行</div>
            </div>
            <Button variant="ghost" size="icon" onClick={() => setActiveDrawer("none")} aria-label="关闭成长档案">
              <X className="h-4 w-4" />
            </Button>
          </div>

          <div className="qt-drawer-body">
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                className={`qt-chip ${recordsTab === "list" ? "active" : ""}`}
                onClick={() => setRecordsTab("list")}
              >
                历史记录
              </button>
              <button
                type="button"
                className={`qt-chip ${recordsTab === "rank" ? "active" : ""}`}
                onClick={() => setRecordsTab("rank")}
              >
                班级排行榜
              </button>
            </div>

            <div className="qt-stats-grid">
              <div className="qt-stat-tile">
                <div className="qt-stat-num">
                  <AnimatedNumber value={records.length} />
                </div>
                <div className="qt-stat-lbl">累计场次</div>
              </div>
              <div className="qt-stat-tile">
                <div className="qt-stat-num">{survivalRate}</div>
                <div className="qt-stat-lbl">小树存活率</div>
              </div>
              <div className="qt-stat-tile">
                <div className="qt-stat-num">
                  {records.length ? (
                    <AnimatedNumber value={Number(avgArchiveScore)} />
                  ) : (
                    "--"
                  )}
                </div>
                <div className="qt-stat-lbl">平均安静分</div>
              </div>
            </div>

            {recordsTab === "list" ? (
              <>
                <Input
                  value={recordQuery}
                  onChange={(e) => setRecordQuery(e.target.value)}
                  placeholder="按班级名称、时段或备注筛选…"
                  aria-label="筛选成长记录"
                />
                {filteredRecords.length === 0 ? (
                  <p className="py-8 text-center text-xs text-text-tertiary">
                    暂无成长记录，点击底部「保存记录」即可留存本次课堂表现。
                  </p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {filteredRecords.map((rec) => (
                      <div key={rec.id} className="qt-record-card">
                        <div className="qt-record-head">
                          <span>{rec.className} · {rec.period}</span>
                          <span className="font-mono text-primary">{rec.score} 分 {scoreToStars(rec.score)}</span>
                        </div>
                        <div className="qt-record-meta">
                          <span>{rec.dateTime}</span>
                          <span>均 {rec.avgDb} / 峰 {rec.maxDb} dB</span>
                          <span>成长 {rec.growthPct}%</span>
                        </div>
                        {rec.note && <div className="text-xs text-text-secondary">{rec.note}</div>}
                      </div>
                    ))}
                  </div>
                )}
              </>
            ) : classLeaderboard.length === 0 ? (
              <p className="py-8 text-center text-xs text-text-tertiary">暂无班级排行数据。</p>
            ) : (
              <div className="flex flex-col gap-2">
                {classLeaderboard.map((row, idx) => (
                  <div key={row.className} className="qt-record-card">
                    <div className="qt-record-head">
                      <span>#{idx + 1} {row.className}</span>
                      <span className="font-mono text-primary">均分 {row.avgScore}</span>
                    </div>
                    <div className="qt-record-meta">
                      <span>{row.count} 场</span>
                      <span>存活率 {row.survivalPct}%</span>
                      <span>平均 {row.avgDb} dB</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="qt-drawer-foot">
            <div className="flex items-center gap-1.5">
              <Button variant="outline" size="sm" onClick={() => importInputRef.current?.click()}>
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                导入
              </Button>
              <Button variant="outline" size="sm" onClick={handleExportJson}>
                备份
              </Button>
              <input
                ref={importInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => void handleImportJson(e)}
              />
            </div>
            <Button size="sm" onClick={handleExportCsv}>
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              导出 CSV
            </Button>
          </div>
        </aside>
      )}

      {/* 保存记录弹窗 */}
      {saveModalOpen && (
        <div className="qt-modal-overlay" role="dialog" aria-modal="true" aria-label="保存本次班级成长记录">
          <div className="qt-modal-card">
            <h2 className="text-base font-medium text-text-base">保存本次班级成长记录</h2>
            <div className="qt-stats-grid">
              <div className="qt-stat-tile">
                <div className="qt-stat-num">{currentQuietScore}</div>
                <div className="qt-stat-lbl">安静评分</div>
              </div>
              <div className="qt-stat-tile">
                <div className="qt-stat-num">{Math.round(hud.growth * 100)}%</div>
                <div className="qt-stat-lbl">成长进度</div>
              </div>
              <div className="qt-stat-tile">
                <div className="qt-stat-num">{hud.avgDb.toFixed(0)}/{hud.maxDb.toFixed(0)}</div>
                <div className="qt-stat-lbl">均值 / 峰值</div>
              </div>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="qt-save-class" className="text-xs font-medium text-text-secondary">班级名称</label>
              <Input
                id="qt-save-class"
                value={settings.lastClassName}
                onChange={(e) => updateSetting("lastClassName", e.target.value)}
                placeholder="例如：高一(3)班"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="qt-save-note" className="text-xs font-medium text-text-secondary">课堂备注（可选）</label>
              <Input
                id="qt-save-note"
                value={saveNote}
                onChange={(e) => setSaveNote(e.target.value)}
                placeholder="例如：整体非常专注，小鸟和小松鼠都来了"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setSaveModalOpen(false)}>取消</Button>
              <Button
                onClick={() => {
                  handleSaveRecordDirect(hud.mode === "dead" ? "dead" : "alive", saveNote);
                  setSaveModalOpen(false);
                  showMessage.success("已保存到班级成长档案");
                }}
              >
                确认保存
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default QuietTreePage;
