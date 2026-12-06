import { showMessage } from '@/lib/toast';
import React, { useState, useCallback, useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import type { DianmingClass, DianmingStudent } from '@/services/xxjs/dianming';
import { dianmingApi } from '@/services/xxjs/dianming';
import { ArrowLeft, Loader2, Monitor, PlayCircle, RotateCcw, Sparkles, Square, TreePine, UserCheck, Users, Volume2, VolumeX } from 'lucide-react';
import { MeadowCanvas } from '@/features/woodland/MeadowCanvas';
import { useWoodlandPreferences } from '@/features/woodland/preferences';
import { WoodlandSoundFX } from '@/features/woodland/soundFx';
function formatYearLabel(year: string | number | null | undefined): string {
  const raw = String(year ?? '').trim();
  if (!raw) return '';
  return raw.includes('级') ? raw : `${raw}级`;
}

interface Props {
  record: DianmingClass;
  onBack: () => void;
}

const INTERACTIVE_SELECTOR =
  'button, a, input, textarea, select, [contenteditable="true"], [role="button"]';

const MAX_RECENT_PICKS = 6;

const RollCallPlayer: React.FC<Props> = ({ record, onBack }) => {
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [students, setStudents] = useState<DianmingStudent[]>([]);
  const [currentName, setCurrentName] = useState<string>('准备就绪');
  const [isRunning, setIsRunning] = useState(false);
  const [hasPicked, setHasPicked] = useState(false);
  const [pickedHistory, setPickedHistory] = useState<string[]>([]);
  const [noRepeat, setNoRepeat] = useState(true);
  const [pickedIds, setPickedIds] = useState<number[]>([]);
  const {
    soundEnabled,
    animalsEnabled: showMeadow,
    projectionMode,
    toggleSound,
    toggleAnimals,
    toggleProjection,
  } = useWoodlandPreferences();
  const [celebrateSignal, setCelebrateSignal] = useState(0);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const studentsRef = useRef<DianmingStudent[]>([]);
  const pickedIdsRef = useRef<number[]>([]);
  const noRepeatRef = useRef<boolean>(true);
  const requestIdRef = useRef(0);
  const soundRef = useRef<WoodlandSoundFX | null>(null);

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
    noRepeatRef.current = noRepeat;
  }, [noRepeat]);

  useEffect(() => {
    pickedIdsRef.current = pickedIds;
  }, [pickedIds]);

  const getCandidatePool = useCallback(() => {
    const all = studentsRef.current;
    if (!noRepeatRef.current || all.length === 0) return all;
    const pickedSet = new Set(pickedIdsRef.current);
    const remaining = all.filter((s) => !pickedSet.has(s.id));
    return remaining.length > 0 ? remaining : all;
  }, []);

  const startAnimation = useCallback(() => {
    const availableStudents = getCandidatePool();
    if (availableStudents.length === 0) return;
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    setHasPicked(false);
    setIsRunning(true);
    intervalRef.current = setInterval(() => {
      const pool = getCandidatePool();
      if (pool.length === 0) return;
      const randomIndex = Math.floor(Math.random() * pool.length);
      setCurrentName(pool[randomIndex].student_name);
    }, 50);
  }, [getCandidatePool]);

  const stopAnimation = useCallback((finalize = true) => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    setIsRunning(false);
    const allStudents = studentsRef.current;
    if (finalize && allStudents.length > 0) {
      const pickedSet = new Set(pickedIdsRef.current);
      const remaining = noRepeatRef.current ? allStudents.filter((s) => !pickedSet.has(s.id)) : allStudents;
      const restartedRound = noRepeatRef.current && remaining.length === 0;
      const pool = remaining.length > 0 ? remaining : allStudents;
      const randomIndex = Math.floor(Math.random() * pool.length);
      const picked = pool[randomIndex];
      setCurrentName(picked.student_name);
      setHasPicked(true);
      setPickedHistory((prev) => [picked.student_name, ...prev]);
      if (noRepeatRef.current) {
        const nextIds = restartedRound ? [picked.id] : [...pickedIdsRef.current, picked.id];
        pickedIdsRef.current = nextIds;
        setPickedIds(nextIds);
        if (restartedRound) {
          showMessage.info('全班已轮抽一轮，已自动开启新一轮');
        }
      }
      setCelebrateSignal((c) => c + 1);
      soundRef.current?.playBloomChime();
    }
  }, []);

  const fetchStudents = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setLoadFailed(false);
    setHasPicked(false);
    setPickedHistory([]);
    pickedIdsRef.current = [];
    setPickedIds([]);
    stopAnimation(false);
    studentsRef.current = [];
    setStudents([]);
    setCurrentName('准备就绪');
    try {
      const res = await dianmingApi.listStudents(record.year, record.class_name);
      if (requestIdRef.current !== requestId) return;
      studentsRef.current = res;
      setStudents(res);
      setCurrentName(res.length > 0 ? '点击开始' : '暂无学生');
    } catch {
      if (requestIdRef.current !== requestId) return;
      setLoadFailed(true);
      setCurrentName('名单加载失败');
      showMessage.error('获取学生名单失败');
    } finally {
      if (requestIdRef.current === requestId) {
        setLoading(false);
      }
    }
  }, [record, stopAnimation]);

  useEffect(() => {
    void fetchStudents();
    return () => {
      requestIdRef.current += 1;
      stopAnimation(false);
    };
  }, [fetchStudents, stopAnimation]);

  const toggle = useCallback(() => {
    if (loading || studentsRef.current.length === 0) return;
    if (isRunning) {
      stopAnimation(true);
    } else {
      startAnimation();
    }
  }, [isRunning, loading, startAnimation, stopAnimation]);

  useEffect(() => {
    if (loading || students.length === 0) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.code !== 'Space' && event.key !== ' ') return;
      const target = event.target as HTMLElement | null;
      if (target?.closest(INTERACTIVE_SELECTOR)) return;
      event.preventDefault();
      toggle();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [loading, students.length, toggle]);

  const yearLabel = formatYearLabel(record.year);
  const isEmptyState = !loading && (students.length === 0 || loadFailed);
  const stageState = loading
    ? 'loading'
    : isRunning
      ? 'rolling'
      : hasPicked && students.length > 0
        ? 'picked'
        : isEmptyState
          ? 'empty'
          : 'idle';

  const statusText =
    stageState === 'loading'
      ? '正在加载'
      : stageState === 'rolling'
        ? '抽取中...'
        : stageState === 'picked'
          ? '已选中'
          : stageState === 'empty'
            ? loadFailed
              ? '加载失败'
              : '暂无名单'
            : '准备就绪';

  const recentPicks = pickedHistory.slice(0, MAX_RECENT_PICKS);
  const remainingCount = noRepeat ? Math.max(0, students.length - pickedIds.length) : students.length;
  const meadowMood = isRunning ? 'excited' : hasPicked && students.length > 0 ? 'celebrate' : 'idle';

  return (
    <div className="it-player-container" data-state={stageState} data-meadow={showMeadow ? 'on' : 'off'}>
      {showMeadow && (
        <div className="it-player-meadow-wrap">
          <MeadowCanvas
            mood={meadowMood}
            celebrateSignal={celebrateSignal}
            onInteract={() => soundRef.current?.playBirdChirp()}
            className="it-player-meadow-canvas"
          />
        </div>
      )}

      <header className="it-player-header">
        <Button variant="ghost" className="it-player-back-btn" onClick={onBack}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          返回选择
        </Button>

        <div className="it-player-header-right">
          <div className="it-player-info">
            <span className="it-player-info-icon" aria-hidden="true">
              <Users className="h-3.5 w-3.5" />
            </span>
            <span className="it-player-info-title">
              {yearLabel && (
                <span className="it-player-info-year font-mono tabular-nums">{yearLabel}</span>
              )}
              <span className="it-player-info-class">{record.class_name}</span>
            </span>
            <span className="it-player-info-sep" aria-hidden="true">·</span>
            <span className="it-player-info-count font-mono tabular-nums">共 {students.length} 人</span>
          </div>

          {pickedHistory.length > 0 && (
            <div className="it-player-picked-stat">
              <span className="font-mono tabular-nums">已抽 {pickedHistory.length} 次</span>
              {noRepeat && students.length > 0 && (
                <span className="it-player-remaining font-mono tabular-nums">· 剩 {remainingCount} 人</span>
              )}
              <button
                type="button"
                className="it-player-history-reset"
                onClick={() => {
                  setPickedHistory([]);
                  pickedIdsRef.current = [];
                  setPickedIds([]);
                }}
                aria-label="清空抽签记录"
                title="清空抽签记录并重置本轮"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          <div className="it-player-ambience-group">
            <button
              type="button"
              className={`it-player-mode-btn ${noRepeat ? 'is-active' : ''}`}
              onClick={() => setNoRepeat((prev) => !prev)}
              aria-pressed={noRepeat}
              title={noRepeat ? '当前为本轮不重复抽签（点击可允许重复）' : '当前允许重复抽签（点击开启不重复）'}
            >
              <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>不重复</span>
            </button>
            <button
              type="button"
              className={`it-player-mode-btn ${projectionMode ? 'is-active' : ''}`}
              onClick={toggleProjection}
              aria-pressed={projectionMode}
              title={projectionMode ? '教室投影高对比模式已开启（点击关闭）' : '开启教室大屏投影高对比模式'}
            >
              <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
              <span>投影</span>
            </button>
            <button
              type="button"
              className={`it-player-ambience-btn ${showMeadow ? 'is-active' : ''}`}
              onClick={toggleAnimals}
              aria-label={showMeadow ? '隐藏林间小动物' : '显示林间小动物'}
              title={showMeadow ? '林间小动物围观已开启（点击隐藏）' : '点击开启林间小动物围观'}
            >
              <TreePine className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              className={`it-player-ambience-btn ${soundEnabled ? 'is-active' : ''}`}
              onClick={toggleSound}
              aria-label={soundEnabled ? '关闭点名音效' : '开启点名音效'}
              title={soundEnabled ? '风铃与鸟鸣音效已开启（点击静音）' : '音效已静音（点击开启）'}
            >
              {soundEnabled ? (
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="it-player-main">
        <div className="it-player-stage" data-state={stageState}>
          {stageState === 'picked' && (
            <span
              key={pickedHistory.length}
              className="it-player-picked-ring"
              aria-hidden="true"
            />
          )}
          <div
            className="it-player-status-pill"
            data-state={stageState}
            role="status"
            aria-live="polite"
          >
            {stageState === 'picked' ? (
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <span className="it-player-status-dot" aria-hidden="true" />
            )}
            <span>{statusText}</span>
          </div>

          <div className="it-player-name-wrap">
            {loading ? (
              <div className="it-player-loading" role="status" aria-live="polite">
                <Loader2 className="h-8 w-8 animate-spin" aria-hidden="true" />
                <span>正在加载学生名单…</span>
              </div>
            ) : (
              <h1
                className={`it-player-name${isRunning ? ' it-player-name--rolling' : ''}${isEmptyState ? ' it-player-name--empty' : ''}${hasPicked && !isRunning ? ' it-player-name--picked' : ''}`}
              >
                {currentName}
              </h1>
            )}
          </div>

          {loadFailed && !loading && (
            <Button variant="outline" className="it-player-retry-btn" onClick={() => void fetchStudents()}>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              重新加载名单
            </Button>
          )}
        </div>

        {recentPicks.length > 0 && (
          <div className="it-player-history" aria-label="最近抽中记录">
            <span className="it-player-history-label">最近抽中</span>
            <div className="it-player-history-list">
              {recentPicks.map((name, idx) => (
                <span
                  key={`${pickedHistory.length - idx}-${name}`}
                  className="it-player-history-chip"
                  data-latest={idx === 0 ? 'true' : undefined}
                >
                  {name}
                </span>
              ))}
            </div>
          </div>
        )}

        <footer className="it-player-controls">
          <Button
            className={`it-player-btn ${isRunning ? 'it-player-btn-stop' : 'it-player-btn-start'}`}
            onClick={toggle}
            disabled={loading || students.length === 0}
          >
            {isRunning ? (
              <Square className="h-4 w-4" aria-hidden="true" />
            ) : (
              <PlayCircle className="h-4 w-4" aria-hidden="true" />
            )}
            {isRunning ? '停止抽取' : '开始点名'}
          </Button>
          {!loading && students.length > 0 && (
            <p className="it-player-shortcut-hint">
              <span>按</span>
              <kbd className="it-player-kbd">Space</kbd>
              <span>{isRunning ? '停止抽取' : '开始 / 停止'}</span>
            </p>
          )}
        </footer>
      </main>
    </div>
  );
};

export default RollCallPlayer;
