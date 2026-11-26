import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import type { DianmingClass } from '@/services/xxjs/dianming';
import { dianmingApi } from '@/services/xxjs/dianming';
import { logger } from '@/services/logger';
import {
  ArrowLeft,
  ArrowRight,
  GraduationCap,
  LogIn,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  TriangleAlert,
  Users,
} from 'lucide-react';
import rollcallHeroUrl from '@/assets/it-technology/rollcall-hero.svg';
import rollcallStateUrl from '@/assets/it-technology/rollcall-state.svg';

interface Props {
  onSelect: (record: DianmingClass) => void;
}

type LoadErrorKind = 'unauthenticated' | 'forbidden' | 'error';

const CLASS_CARD_TONES = ['teal', 'indigo', 'sky', 'violet'] as const;

function formatYearLabel(year: string | number | null | undefined): string {
  const raw = String(year ?? '').trim();
  if (!raw) return '';
  return raw.includes('级') ? raw : `${raw}级`;
}

const ClassSelector: React.FC<Props> = ({ onSelect }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [loading, setLoading] = useState(true);
  const [classes, setClasses] = useState<DianmingClass[]>([]);
  const [loadError, setLoadError] = useState<{ kind: LoadErrorKind; message: string } | null>(null);
  const requestIdRef = useRef(0);

  const loadClasses = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setLoadError(null);
    try {
      const res = await dianmingApi.listClasses();
      if (requestIdRef.current !== requestId) return;
      setClasses(res);
    } catch (error: unknown) {
      if (requestIdRef.current !== requestId) return;
      const errObj = error as { response?: { status?: number }; status?: number };
      const status = errObj?.response?.status ?? errObj?.status;
      if (status === 401) {
        setLoadError({
          kind: 'unauthenticated',
          message: '随机点名班级名单仅对已登录教师与管理员开放',
        });
      } else if (status === 403) {
        logger.error(error);
        setLoadError({
          kind: 'forbidden',
          message: '无权限查看班级名单，请联系管理员',
        });
      } else {
        logger.error(error);
        setLoadError({
          kind: 'error',
          message: '班级名单加载失败，请检查网络后重试',
        });
      }
    } finally {
      if (requestIdRef.current === requestId) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadClasses();
    return () => {
      requestIdRef.current += 1;
    };
  }, [loadClasses]);

  if (loading) {
    return (
      <div className="it-class-panel" role="status" aria-label="正在加载班级名单" aria-busy="true">
        <div className="it-rollcall-hero it-rollcall-hero--skeleton" aria-hidden="true">
          <div className="it-rollcall-hero-copy">
            <div className="it-rollcall-hero-head">
              <Skeleton className="h-6 w-32" />
              <Skeleton className="h-5 w-40 rounded-full" />
            </div>
            <div className="it-rollcall-hero-stats">
              <Skeleton className="h-5 w-28" />
              <Skeleton className="h-5 w-32" />
            </div>
          </div>
          <Skeleton className="it-rollcall-hero-art-skeleton rounded-[var(--ws-radius-md)]" />
        </div>
        <div className="it-class-section-meta" aria-hidden="true">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-5 w-16 rounded-full" />
        </div>
        <div className="it-class-grid" aria-hidden="true">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="it-class-card it-class-card--skeleton">
              <div className="it-class-card-head">
                <Skeleton className="h-11 w-11 shrink-0 rounded-[var(--ws-radius-sm)]" />
                <div className="min-w-0 flex-1 space-y-2">
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-3.5 w-1/2" />
                </div>
              </div>
              <div className="it-class-card-foot">
                <Skeleton className="h-3.5 w-20" />
                <Skeleton className="h-3.5 w-16" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (loadError) {
    if (loadError.kind === 'unauthenticated') {
      const redirectTarget = `${location.pathname}${location.search}${location.hash}`;
      return (
        <div className="it-rollcall-state-wrap">
          <div className="it-rollcall-state-card" role="status" aria-live="polite">
            <div className="it-rollcall-state-visual">
              <img src={rollcallStateUrl} alt="" aria-hidden="true" className="it-rollcall-state-art" />
              <span className="it-rollcall-state-badge" data-tone="indigo" aria-hidden="true">
                <LogIn className="h-4 w-4" />
              </span>
            </div>
            <h2 className="it-rollcall-state-title">请先登录查看班级名单</h2>
            <p className="it-rollcall-state-desc">{loadError.message}</p>
            <div className="it-rollcall-empty-actions">
              <Button
                className="it-rollcall-primary-btn"
                onClick={() => navigate(`/login?redirect=${encodeURIComponent(redirectTarget)}`)}
              >
                <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                前往登录
              </Button>
              <Button variant="outline" onClick={() => navigate('/it-technology')}>
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                返回学习目录
              </Button>
            </div>
          </div>
        </div>
      );
    }

    const isForbidden = loadError.kind === 'forbidden';
    return (
      <div className="it-rollcall-state-wrap">
        <div
          className="it-rollcall-state-card"
          role={isForbidden ? 'status' : 'alert'}
          aria-live={isForbidden ? 'polite' : 'assertive'}
        >
          <div className="it-rollcall-state-visual">
            <img src={rollcallStateUrl} alt="" aria-hidden="true" className="it-rollcall-state-art" />
            <span
              className="it-rollcall-state-badge"
              data-tone={isForbidden ? 'error' : 'warning'}
              aria-hidden="true"
            >
              {isForbidden ? <ShieldAlert className="h-4 w-4" /> : <TriangleAlert className="h-4 w-4" />}
            </span>
          </div>
          <h2 className="it-rollcall-state-title">
            {isForbidden ? '暂无访问权限' : '班级名单加载失败'}
          </h2>
          <p className="it-rollcall-state-desc">{loadError.message}</p>
          <div className="it-rollcall-empty-actions">
            {!isForbidden && (
              <Button className="it-rollcall-primary-btn" onClick={() => void loadClasses()}>
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                重试
              </Button>
            )}
            <Button variant="outline" onClick={() => navigate('/it-technology')}>
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              返回学习目录
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (classes.length === 0) {
    return (
      <div className="it-rollcall-state-wrap">
        <div className="it-rollcall-state-card" role="status" aria-live="polite">
          <div className="it-rollcall-state-visual">
            <img src={rollcallStateUrl} alt="" aria-hidden="true" className="it-rollcall-state-art" />
            <span className="it-rollcall-state-badge" data-tone="primary" aria-hidden="true">
              <Users className="h-4 w-4" />
            </span>
          </div>
          <h2 className="it-rollcall-state-title">暂无班级名单</h2>
          <p className="it-rollcall-state-desc">暂无班级数据，请联系管理员添加</p>
          <div className="it-rollcall-empty-actions">
            <Button variant="outline" onClick={() => navigate('/it-technology')}>
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              返回学习目录
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const totalStudents = classes.reduce((sum, item) => sum + (Number(item.count) || 0), 0);

  return (
    <div className="it-class-panel">
      <section className="it-rollcall-hero" aria-label="课堂随机点名概览">
        <div className="it-rollcall-hero-copy">
          <div className="it-rollcall-hero-head">
            <h1 className="it-rollcall-hero-title">课堂随机点名</h1>
            <span className="it-rollcall-hero-hint">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>选择班级即刻开启全屏抽签</span>
            </span>
          </div>
          <div className="it-rollcall-hero-stats">
            <span className="it-rollcall-hero-stat" data-tone="teal">
              <span className="it-rollcall-hero-stat-icon" aria-hidden="true">
                <Users className="h-3.5 w-3.5" />
              </span>
              <span>
                共 <strong className="font-mono tabular-nums">{classes.length}</strong> 个班级
              </span>
            </span>
            <span className="it-rollcall-hero-divider" aria-hidden="true" />
            <span className="it-rollcall-hero-stat" data-tone="indigo">
              <span className="it-rollcall-hero-stat-icon" aria-hidden="true">
                <GraduationCap className="h-3.5 w-3.5" />
              </span>
              <span>
                累计 <strong className="font-mono tabular-nums">{totalStudents}</strong> 名学生
              </span>
            </span>
          </div>
        </div>
        <div className="it-rollcall-hero-visual" aria-hidden="true">
          <img src={rollcallHeroUrl} alt="" className="it-rollcall-hero-art" />
        </div>
      </section>

      <section className="it-class-section" aria-label="选择班级">
        <div className="it-class-section-meta">
          <div className="it-class-section-title">
            <span className="it-section-accent-bar it-class-accent-bar" aria-hidden="true" />
            <span>全部班级</span>
          </div>
          <span className="it-class-section-count">共 {classes.length} 个班级</span>
        </div>
        <div className="it-class-grid">
          {classes.map((cls, index) => {
            const yearLabel = formatYearLabel(cls.year);
            const tone = CLASS_CARD_TONES[index % CLASS_CARD_TONES.length];
            return (
              <button
                key={`${cls.year}-${cls.class_name}`}
                type="button"
                onClick={() => onSelect(cls)}
                className="it-class-card"
                data-tone={tone}
              >
                <span className="it-class-card-head">
                  <span className="it-class-card-icon" aria-hidden="true">
                    <Users className="h-4 w-4" />
                  </span>
                  <span className="it-class-card-info">
                    <span className="it-class-card-name">{cls.class_name}</span>
                    <span className="it-class-card-meta">
                      {yearLabel && (
                        <span className="it-class-card-year font-mono tabular-nums">{yearLabel}</span>
                      )}
                      <span className="it-class-card-count font-mono tabular-nums">
                        共 {cls.count} 人
                      </span>
                    </span>
                  </span>
                </span>
                <span className="it-class-card-foot">
                  <span className="it-class-card-status">
                    {cls.count > 0 ? '全屏投影点名' : '暂无学生名单'}
                  </span>
                  <span className="it-class-card-enter" aria-hidden="true">
                    <span>进入点名</span>
                    <ArrowRight className="it-class-card-arrow" />
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
};

export default ClassSelector;
