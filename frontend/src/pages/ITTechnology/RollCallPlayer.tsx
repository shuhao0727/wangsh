import { showMessage } from "@/lib/toast";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { DianmingClass, DianmingStudent } from "@/services/xxjs/dianming";
import { dianmingApi } from "@/services/xxjs/dianming";
import {
  ArrowLeft,
  History,
  Loader2,
  Maximize2,
  Minimize2,
  Monitor,
  RotateCcw,
  Search,
  Sparkles,
  TreePine,
  Users,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { MeadowCanvas } from "@/features/woodland/MeadowCanvas";
import { useWoodlandPreferences } from "@/features/woodland/preferences";
import { WoodlandSoundFX, prefersReducedMotion } from "@/features/woodland/soundFx";
import { GachaponCanvas } from "./GachaponCanvas";

function formatYearLabel(year: string | number | null | undefined): string {
  const raw = String(year ?? "").trim();
  if (!raw) return "";
  return raw.includes("级") ? raw : `${raw}级`;
}

interface DrawLogItem {
  id: string;
  picked: string[];
  time: string;
}

interface Props {
  record: DianmingClass;
  onBack: () => void;
}

const DRAW_COUNT_OPTIONS: readonly (1 | 3 | 5)[] = [1, 3, 5];
const MAX_RECENT_TAGS = 12;
const MAX_HISTORY_LOGS = 40;

const RollCallPlayer: React.FC<Props> = ({ record, onBack }) => {
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [students, setStudents] = useState<DianmingStudent[]>([]);

  const [drawCount, setDrawCount] = useState<1 | 3 | 5>(1);
  const [noRepeat, setNoRepeat] = useState(true);
  const [drawnIds, setDrawnIds] = useState<number[]>([]);
  const [absentIds, setAbsentIds] = useState<number[]>([]);
  const [recentNames, setRecentNames] = useState<string[]>([]);
  const [drawLogs, setDrawLogs] = useState<DrawLogItem[]>([]);

  const [spinning, setSpinning] = useState(false);
  const [spinTrigger, setSpinTrigger] = useState(0);
  const [chuteActive, setChuteActive] = useState(false);
  const [celebrateSignal, setCelebrateSignal] = useState(0);

  const [revealOpen, setRevealOpen] = useState(false);
  const [lastPicked, setLastPicked] = useState<DianmingStudent[]>([]);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<"roster" | "history">("roster");
  const [rosterSearch, setRosterSearch] = useState("");
  const [isFullscreen, setIsFullscreen] = useState(false);

  const {
    soundEnabled,
    animalsEnabled: showMeadow,
    projectionMode,
    toggleSound,
    toggleAnimals,
    toggleProjection,
  } = useWoodlandPreferences();

  const requestIdRef = useRef(0);
  const spinGenRef = useRef(0);
  const spinningRef = useRef(false);
  const chuteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finishTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const soundRef = useRef<WoodlandSoundFX | null>(null);
  const closeRevealBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const fx = new WoodlandSoundFX(soundEnabled);
    soundRef.current = fx;
    return () => {
      fx.dispose();
      soundRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    soundRef.current?.setEnabled(soundEnabled);
  }, [soundEnabled]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const cancelSpin = useCallback(() => {
    spinGenRef.current += 1;
    if (chuteTimerRef.current) {
      clearTimeout(chuteTimerRef.current);
      chuteTimerRef.current = null;
    }
    if (finishTimerRef.current) {
      clearTimeout(finishTimerRef.current);
      finishTimerRef.current = null;
    }
    spinningRef.current = false;
    setSpinning(false);
    setChuteActive(false);
  }, []);

  const fetchStudents = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    cancelSpin();
    setLoading(true);
    setLoadFailed(false);
    setStudents([]);
    setDrawnIds([]);
    setAbsentIds([]);
    setRecentNames([]);
    setDrawLogs([]);
    setLastPicked([]);
    setRevealOpen(false);
    setRosterSearch("");

    try {
      const res = await dianmingApi.listStudents(record.year, record.class_name);
      if (requestIdRef.current !== requestId) return;
      setStudents(res);
    } catch {
      if (requestIdRef.current !== requestId) return;
      setLoadFailed(true);
      showMessage.error("获取学生名单失败");
    } finally {
      if (requestIdRef.current === requestId) {
        setLoading(false);
      }
    }
  }, [cancelSpin, record]);

  useEffect(() => {
    void fetchStudents();
    return () => {
      requestIdRef.current += 1;
      cancelSpin();
    };
  }, [cancelSpin, fetchStudents]);

  const absentSet = useMemo(() => new Set(absentIds), [absentIds]);
  const drawnSet = useMemo(() => new Set(drawnIds), [drawnIds]);

  const eligibleStudents = useMemo(
    () => students.filter((s) => !absentSet.has(s.id)),
    [absentSet, students],
  );

  const drawnEligibleCount = useMemo(
    () => eligibleStudents.filter((s) => drawnSet.has(s.id)).length,
    [drawnSet, eligibleStudents],
  );

  const remainingStudents = useMemo(() => {
    if (!noRepeat) return eligibleStudents;
    return eligibleStudents.filter((s) => !drawnSet.has(s.id));
  }, [drawnSet, eligibleStudents, noRepeat]);

  const toggleFullscreen = useCallback(() => {
    if (typeof document === "undefined") return;
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      void document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  const handleResetRound = useCallback(() => {
    cancelSpin();
    setDrawnIds([]);
    setRecentNames([]);
    setDrawLogs([]);
    setLastPicked([]);
    setRevealOpen(false);
    showMessage.info("已重置本轮名单，所有待抽同学重新放回扭蛋池");
  }, [cancelSpin]);

  const toggleStudentAbsent = useCallback((studentId: number) => {
    setAbsentIds((prev) =>
      prev.includes(studentId) ? prev.filter((id) => id !== studentId) : [...prev, studentId],
    );
  }, []);

  const triggerSpin = useCallback(() => {
    if (spinningRef.current || loading || loadFailed) return;

    if (eligibleStudents.length === 0) {
      if (students.length === 0) {
        showMessage.info("当前班级暂无学生名单");
      } else {
        showMessage.info("当前暂无可抽取学生，请检查名单或取消跳过");
      }
      return;
    }

    let pool = noRepeat
      ? eligibleStudents.filter((s) => !drawnSet.has(s.id))
      : eligibleStudents;
    let autoRestarted = false;

    if (noRepeat && pool.length === 0) {
      autoRestarted = true;
      pool = eligibleStudents;
      setDrawnIds([]);
      showMessage.info("全班已轮抽一轮，已自动开启新一轮");
    }

    const actualCount = Math.min(drawCount, pool.length);
    const copy = pool.slice();
    const picked: DianmingStudent[] = [];
    for (let i = 0; i < actualCount; i += 1) {
      const idx = Math.floor(Math.random() * copy.length);
      picked.push(copy.splice(idx, 1)[0]);
    }

    cancelSpin();
    const myGen = ++spinGenRef.current;
    spinningRef.current = true;
    setSpinning(true);
    setRevealOpen(false);
    setSpinTrigger((c) => c + 1);
    soundRef.current?.playGachaSpin();

    const reduced = prefersReducedMotion();
    const chuteDelay = reduced ? 120 : 950;
    const finishDelay = reduced ? 240 : 1480;

    chuteTimerRef.current = setTimeout(() => {
      if (spinGenRef.current !== myGen) return;
      setChuteActive(true);
    }, chuteDelay);

    finishTimerRef.current = setTimeout(() => {
      if (spinGenRef.current !== myGen) return;
      spinningRef.current = false;
      setSpinning(false);
      setChuteActive(false);

      const pickedIds = picked.map((s) => s.id);
      if (noRepeat) {
        setDrawnIds((prev) =>
          autoRestarted ? pickedIds : Array.from(new Set([...prev, ...pickedIds])),
        );
      }

      const pickedNames = picked.map((s) => s.student_name);
      setRecentNames((prev) => [...pickedNames.slice().reverse(), ...prev].slice(0, MAX_RECENT_TAGS));

      const now = new Date();
      const timeStr = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
      setDrawLogs((prev) =>
        [{ id: `${Date.now()}-${myGen}`, picked: pickedNames, time: timeStr }, ...prev].slice(
          0,
          MAX_HISTORY_LOGS,
        ),
      );

      setLastPicked(picked);
      setRevealOpen(true);
      setCelebrateSignal((c) => c + 1);
      soundRef.current?.playBloomChime();
    }, finishDelay);
  }, [cancelSpin, drawCount, drawnSet, eligibleStudents, loadFailed, loading, noRepeat, students.length]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
      const targetEl = event.target instanceof Element ? event.target : null;
      if (targetEl?.closest('input, textarea, select, [contenteditable="true"]')) return;

      if (event.key === "Escape") {
        if (revealOpen || drawerOpen) {
          event.preventDefault();
          setRevealOpen(false);
          setDrawerOpen(false);
        }
        return;
      }

      if (drawerOpen) return;

      if (event.key === "f" || event.key === "F") {
        event.preventDefault();
        toggleFullscreen();
        return;
      }

      if (event.code === "Space" || event.key === " ") {
        const interactiveTarget = targetEl?.closest('button, a, [role="button"]');
        if (interactiveTarget) {
          if (!revealOpen || interactiveTarget === closeRevealBtnRef.current) {
            return;
          }
        }
        event.preventDefault();
        triggerSpin();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [drawerOpen, revealOpen, toggleFullscreen, triggerSpin]);

  const yearLabel = formatYearLabel(record.year);
  const hasStudents = !loading && !loadFailed && students.length > 0;
  const stageState = loading
    ? "loading"
    : loadFailed || students.length === 0
      ? "empty"
      : spinning
        ? "rolling"
        : revealOpen
          ? "picked"
          : "idle";
  const meadowMood = spinning ? "excited" : revealOpen ? "celebrate" : "idle";

  const filteredStudents = useMemo(() => {
    const q = rosterSearch.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        s.student_name.toLowerCase().includes(q) ||
        String(s.student_no ?? "").toLowerCase().includes(q),
    );
  }, [rosterSearch, students]);

  const drawCtaLabel = spinning
    ? "扭蛋转动中..."
    : drawCount === 1
      ? "扭一颗幸运蛋"
      : `扭 ${drawCount} 颗幸运蛋`;

  return (
    <div
      className="it-gacha-container"
      data-state={stageState}
      data-meadow={showMeadow ? "on" : "off"}
    >
      {showMeadow && (
        <div className="it-gacha-meadow-wrap">
          <MeadowCanvas
            mood={meadowMood}
            celebrateSignal={celebrateSignal}
            onInteract={() => soundRef.current?.playBirdChirp()}
            className="it-gacha-meadow-canvas"
          />
        </div>
      )}

      <GachaponCanvas
        spinning={spinning}
        spinTrigger={spinTrigger}
        chuteActive={chuteActive}
        celebrateSignal={celebrateSignal}
        showBackdropHills={!showMeadow}
        disabled={!hasStudents}
        onMachineClick={triggerSpin}
        className="it-gacha-canvas"
      />

      {/* Top Floating Frosted Bar */}
      <header className="it-gacha-top-wrap">
        <div className="it-gacha-topbar">
          <div className="it-gacha-top-left">
            <Button variant="ghost" className="it-gacha-pill-btn it-gacha-back-btn" onClick={onBack}>
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>返回选择</span>
            </Button>

            <div className="it-gacha-brand">
              <span className="it-gacha-brand-icon" aria-hidden="true">
                <Sparkles className="h-4 w-4" />
              </span>
              <div className="it-gacha-brand-copy">
                <div className="it-gacha-brand-title">森林扭蛋点名</div>
                <div className="it-gacha-brand-sub">物理碰撞扭蛋 · 趣味公平课堂点名</div>
              </div>
            </div>
          </div>

          <div className="it-gacha-pool-pill" aria-live="polite">
            {yearLabel && (
              <span className="it-gacha-pool-year font-mono tabular-nums">{yearLabel}</span>
            )}
            <span className="it-gacha-pool-class">{record.class_name}</span>
            <span className="it-gacha-pool-sep" aria-hidden="true">·</span>
            <span className="it-gacha-pool-count">
              待抽 <strong className="font-mono tabular-nums">{remainingStudents.length}</strong> /{" "}
              <span className="font-mono tabular-nums">{eligibleStudents.length}</span> 人
            </span>
            {absentIds.length > 0 && (
              <span className="it-gacha-pool-skipped">（跳过 {absentIds.length}）</span>
            )}
          </div>

          <div className="it-gacha-actions">
            <button
              type="button"
              className="it-gacha-pill-btn"
              onClick={() => setDrawerOpen(true)}
            >
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              <span>名单与记录</span>
            </button>
            <button
              type="button"
              className="it-gacha-pill-btn"
              onClick={handleResetRound}
              disabled={!hasStudents}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>重置本轮</span>
            </button>

            <div className="it-gacha-ambience-group">
              <button
                type="button"
                className={`it-gacha-mode-btn ${projectionMode ? "is-active" : ""}`}
                onClick={toggleProjection}
                aria-pressed={projectionMode}
                title={projectionMode ? "教室投影高对比模式已开启（点击关闭）" : "开启教室大屏投影高对比模式"}
              >
                <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
                <span>投影</span>
              </button>
              <button
                type="button"
                className={`it-gacha-icon-btn ${showMeadow ? "is-active" : ""}`}
                onClick={toggleAnimals}
                aria-pressed={showMeadow}
                aria-label={showMeadow ? "隐藏林间小动物" : "显示林间小动物"}
                title={showMeadow ? "林间小动物围观已开启（点击隐藏）" : "点击开启林间小动物围观"}
              >
                <TreePine className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                className={`it-gacha-icon-btn ${soundEnabled ? "is-active" : ""}`}
                onClick={toggleSound}
                aria-pressed={soundEnabled}
                aria-label={soundEnabled ? "关闭点名音效" : "开启点名音效"}
                title={soundEnabled ? "风铃与鸟鸣音效已开启（点击静音）" : "音效已静音（点击开启）"}
              >
                {soundEnabled ? (
                  <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                className={`it-gacha-icon-btn ${isFullscreen ? "is-active" : ""}`}
                onClick={toggleFullscreen}
                aria-pressed={isFullscreen}
                aria-label={isFullscreen ? "退出全屏" : "全屏"}
                title="全屏（按 F 键）"
              >
                {isFullscreen ? (
                  <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Loading / Empty / Error Centered Frosted Card */}
      {(loading || loadFailed || students.length === 0) && (
        <div className="it-gacha-status-overlay">
          <div
            className="it-gacha-status-card"
            role={loadFailed ? "alert" : "status"}
            aria-live={loadFailed ? "assertive" : "polite"}
          >
            {loading ? (
              <>
                <Loader2 className="h-7 w-7 animate-spin text-primary" aria-hidden="true" />
                <h2 className="it-gacha-status-title">正在加载班级名单…</h2>
                <div className="it-gacha-status-desc">请稍候，扭蛋池即将就绪</div>
              </>
            ) : loadFailed ? (
              <>
                <h2 className="it-gacha-status-title">班级名单加载失败</h2>
                <div className="it-gacha-status-desc">请检查网络连接后重新尝试加载名单</div>
                <div className="it-gacha-status-actions">
                  <Button className="it-gacha-cta-sm" onClick={() => void fetchStudents()}>
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>重新加载名单</span>
                  </Button>
                  <Button variant="outline" onClick={onBack}>
                    返回班级列表
                  </Button>
                </div>
              </>
            ) : (
              <>
                <h2 className="it-gacha-status-title">当前班级暂无学生</h2>
                <div className="it-gacha-status-desc">请联系管理员在后台导入该班学生名单</div>
                <div className="it-gacha-status-actions">
                  <Button variant="outline" onClick={onBack}>
                    返回班级列表
                  </Button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Bottom-Left Recent Winners Strip */}
      <aside className="it-gacha-history-card" aria-label="本轮已抽中">
        <div className="it-gacha-history-head">
          <span>本轮已抽中</span>
          <span className="font-mono tabular-nums">{drawnEligibleCount} 人</span>
        </div>
        <div className="it-gacha-history-tags">
          {recentNames.length === 0 ? (
            <span className="it-gacha-history-empty">点击扭蛋机或下方按钮开始抽签</span>
          ) : (
            recentNames.map((name, idx) => (
              <span
                key={`${idx}-${name}`}
                className="it-gacha-history-tag"
                data-latest={idx === 0 ? "true" : undefined}
              >
                {name}
              </span>
            ))
          )}
        </div>
      </aside>

      {/* Bottom Center Control Dock */}
      <footer className="it-gacha-dock">
        <div className="it-gacha-count-seg" role="group" aria-label="每次抽取人数">
          {DRAW_COUNT_OPTIONS.map((count) => (
            <button
              key={count}
              type="button"
              className={`it-gacha-count-btn ${drawCount === count ? "is-active" : ""}`}
              aria-pressed={drawCount === count}
              disabled={spinning}
              onClick={() => setDrawCount(count)}
            >
              {count === 1 ? "抽 1 人" : `${count} 连抽`}
            </button>
          ))}
        </div>

        <button
          type="button"
          className="it-gacha-draw-cta"
          disabled={!hasStudents || spinning}
          onClick={triggerSpin}
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          <span>{drawCtaLabel}</span>
        </button>

        <label className="it-gacha-check-pill">
          <input
            type="checkbox"
            checked={noRepeat}
            onChange={(e) => setNoRepeat(e.target.checked)}
          />
          <span>本轮不重复</span>
        </label>

        {hasStudents && (
          <div className="it-gacha-shortcut-hint" aria-hidden="true">
            <kbd className="it-gacha-kbd">Space</kbd>
            <span>抽签</span>
            <kbd className="it-gacha-kbd">F</kbd>
            <span>全屏</span>
          </div>
        )}
      </footer>

      {/* Lucky Winner Reveal Modal */}
      {revealOpen && (
        <div
          className="it-gacha-reveal-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="幸运扭蛋中签结果"
          onClick={(e) => {
            if (e.target === e.currentTarget) setRevealOpen(false);
          }}
        >
          <div className="it-gacha-reveal-card">
            <div className="it-gacha-reveal-badge">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>幸运扭蛋已开启</span>
            </div>
            <div className="it-gacha-reveal-names">
              {lastPicked.map((student) => (
                <div
                  key={student.id}
                  className={`it-gacha-lucky-chip${lastPicked.length > 1 ? " is-multi" : ""}`}
                >
                  {student.student_name}
                </div>
              ))}
            </div>
            <div className="it-gacha-reveal-sub">
              {yearLabel ? `${yearLabel} ` : ""}
              {record.class_name} · 恭喜以上 {lastPicked.length} 位幸运同学！
            </div>
            <div className="it-gacha-reveal-actions">
              <Button
                ref={closeRevealBtnRef}
                variant="outline"
                className="it-gacha-reveal-close"
                onClick={() => setRevealOpen(false)}
              >
                好的
              </Button>
              <Button className="it-gacha-cta-sm" onClick={triggerSpin}>
                再扭一颗
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Right Slide-Over Roster & History Drawer */}
      {drawerOpen && (
        <>
          <div
            className="it-gacha-drawer-backdrop"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside
            className="it-gacha-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="班级名单与抽签记录"
          >
        <div className="it-gacha-drawer-head">
          <div>
            <div className="it-gacha-drawer-title">班级名单与抽签记录</div>
            <div className="it-gacha-drawer-sub">
              {yearLabel ? `${yearLabel} ` : ""}
              {record.class_name} · 共 {students.length} 人
            </div>
          </div>
          <button
            type="button"
            className="it-gacha-drawer-close"
            onClick={() => setDrawerOpen(false)}
            aria-label="关闭抽屉"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="it-gacha-drawer-tabs" role="tablist" aria-label="抽屉内容切换">
          <button
            type="button"
            role="tab"
            aria-selected={drawerTab === "roster"}
            className={`it-gacha-drawer-tab ${drawerTab === "roster" ? "is-active" : ""}`}
            onClick={() => setDrawerTab("roster")}
          >
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
            <span>班级名单 ({students.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={drawerTab === "history"}
            className={`it-gacha-drawer-tab ${drawerTab === "history" ? "is-active" : ""}`}
            onClick={() => setDrawerTab("history")}
          >
            <History className="h-3.5 w-3.5" aria-hidden="true" />
            <span>抽签记录 ({drawLogs.length})</span>
          </button>
        </div>

        <div className="it-gacha-drawer-body">
          {drawerTab === "roster" ? (
            <>
              <div className="it-gacha-roster-search-wrap">
                <Search className="it-gacha-roster-search-icon" aria-hidden="true" />
                <Input
                  value={rosterSearch}
                  onChange={(e) => setRosterSearch(e.target.value)}
                  placeholder="搜索学生姓名或学号…"
                  aria-label="搜索学生"
                  className="it-gacha-roster-search"
                />
              </div>
              <div className="it-gacha-roster-summary">
                <span>
                  待抽 <strong>{remainingStudents.length}</strong> 人
                </span>
                <span>
                  本轮已抽 <strong>{drawnEligibleCount}</strong> 人
                </span>
                <span>
                  本节跳过 <strong>{absentIds.length}</strong> 人
                </span>
              </div>
              <div className="it-gacha-roster-list">
                {filteredStudents.length === 0 ? (
                  <div className="it-gacha-drawer-empty">未找到匹配的学生</div>
                ) : (
                  filteredStudents.map((student) => {
                    const isAbsent = absentSet.has(student.id);
                    const isDrawn = noRepeat && drawnSet.has(student.id);
                    const badgeLabel = isAbsent ? "本节跳过" : isDrawn ? "已抽中" : "待抽";
                    const badgeTone = isAbsent ? "skipped" : isDrawn ? "drawn" : "ready";

                    return (
                      <div key={student.id} className="it-gacha-roster-row" data-tone={badgeTone}>
                        <div className="it-gacha-roster-meta">
                          <span className="it-gacha-roster-name">{student.student_name}</span>
                          {student.student_no && (
                            <span className="it-gacha-roster-no font-mono tabular-nums">
                              {student.student_no}
                            </span>
                          )}
                        </div>
                        <div className="it-gacha-roster-right">
                          <span className="it-gacha-roster-badge" data-tone={badgeTone}>
                            {badgeLabel}
                          </span>
                          <button
                            type="button"
                            className="it-gacha-skip-btn"
                            aria-label={`${isAbsent ? "恢复" : "跳过"} ${student.student_name}`}
                            onClick={() => toggleStudentAbsent(student.id)}
                          >
                            {isAbsent ? "恢复" : "跳过"}
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </>
          ) : drawLogs.length === 0 ? (
            <div className="it-gacha-drawer-empty">暂无抽签记录</div>
          ) : (
            <div className="it-gacha-log-list">
              {drawLogs.map((item) => (
                <div key={item.id} className="it-gacha-log-item">
                  <strong className="it-gacha-log-names">{item.picked.join("、")}</strong>
                  <span className="it-gacha-log-time font-mono tabular-nums">{item.time}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="it-gacha-drawer-foot">
          <span className="it-gacha-drawer-foot-meta">
            {noRepeat
              ? `本轮已抽 ${drawnEligibleCount} / ${eligibleStudents.length} 人`
              : "当前允许重复抽签"}
          </span>
          <Button
            variant="outline"
            size="sm"
            className="it-gacha-drawer-reset"
            onClick={handleResetRound}
            disabled={!hasStudents}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>重置本轮</span>
          </Button>
        </div>
      </aside>
        </>
      )}
    </div>
  );
};

export default RollCallPlayer;
