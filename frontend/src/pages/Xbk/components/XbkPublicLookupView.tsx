import React, { useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  Loader2,
  MapPin,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import {
  xbkDataApi,
  type XbkCourseStatItem,
  type XbkPublicLookupResponse,
} from "@services";
import useAuth from "@hooks/useAuth";
import {
  useXbkCourseStats,
  useXbkMeta,
} from "@/hooks/queries/useXbkQueries";
import { queryKeys } from "@/hooks/queries/queryKeys";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  formatAcademicYear,
  getCurrentAcademicYear,
  getCurrentTerm,
} from "../academicYear";
import { formatXbkClassName } from "../className";
import { XBK_GRADES, type XbkGrade } from "../grades";
import { extractXbkErrorMessage } from "../utils/error";

const CURRENT_ACADEMIC_YEAR = getCurrentAcademicYear();
const CURRENT_START = Number(CURRENT_ACADEMIC_YEAR.slice(0, 4));
const FILTER_ALL = "__all__";

export const XbkPublicLookupView: React.FC = () => {
  const auth = useAuth();
  const [year, setYear] = useState(CURRENT_ACADEMIC_YEAR);
  const [term, setTerm] = useState<string>(getCurrentTerm());
  const [studentNo, setStudentNo] = useState("");
  const [name, setName] = useState("");
  const [lookupError, setLookupError] = useState<{
    title: string;
    detail: string;
  } | null>(null);
  const [lookupResult, setLookupResult] =
    useState<XbkPublicLookupResponse | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [catalogGrade, setCatalogGrade] = useState<XbkGrade | undefined>(undefined);
  const [catalogSearch, setCatalogSearch] = useState("");
  const [debouncedCatalogSearch, setDebouncedCatalogSearch] = useState("");

  useEffect(() => {
    setLookupResult(null);
    setLookupError(null);
  }, [year, term]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedCatalogSearch(catalogSearch.trim());
    }, 200);
    return () => window.clearTimeout(timer);
  }, [catalogSearch]);

  const metaQuery = useXbkMeta({ year, term }, true);
  const coursesQuery = useQuery({
    queryKey: queryKeys.xbk.list("public-catalog", {
      year,
      term,
      grade: catalogGrade,
      search_text: debouncedCatalogSearch || undefined,
    }),
    queryFn: () =>
      xbkDataApi.listCourses({
        year,
        term,
        grade: catalogGrade,
        search_text: debouncedCatalogSearch || undefined,
        page: 1,
        size: 100,
      }),
    retry: false,
  });
  const statsQuery = useXbkCourseStats({ year, term, grade: catalogGrade }, true);

  const yearOptions = useMemo(() => {
    const recent = [0, 1, 2].map((offset) => formatAcademicYear(CURRENT_START - offset));
    const merged = Array.from(
      new Set([...(metaQuery.data?.years ?? []), ...recent, year].filter(Boolean)),
    );
    return merged.sort((a, b) => b.localeCompare(a));
  }, [metaQuery.data?.years, year]);

  const termOptions = useMemo(() => {
    const base = metaQuery.data?.terms?.length ? metaQuery.data.terms : ["上学期", "下学期"];
    return Array.from(new Set([...base, term].filter(Boolean)));
  }, [metaQuery.data?.terms, term]);

  const statByCode = useMemo(() => {
    const map = new Map<string, XbkCourseStatItem>();
    for (const item of statsQuery.data?.items ?? []) {
      if (item.course_code) map.set(item.course_code, item);
    }
    return map;
  }, [statsQuery.data?.items]);

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    const no = studentNo.trim();
    const stuName = name.trim();
    if (!no || !stuName) {
      setLookupError({ title: "请输入完整信息", detail: "请输入学号和姓名" });
      return;
    }
    setSubmitting(true);
    setLookupError(null);
    try {
      const res = await xbkDataApi.publicLookup({
        year,
        term,
        student_no: no,
        name: stuName,
      });
      setLookupResult(res);
    } catch (err) {
      setLookupResult(null);
      const status = (err as { response?: { status?: number } } | null)?.response?.status;
      setLookupError({
        title: status === 404 ? "未能查询到选课记录" : "查询失败",
        detail: extractXbkErrorMessage(
          err,
          "未查到匹配的选课记录，请核对学年、学期、学号与姓名",
        ),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleMySelection = async () => {
    setSubmitting(true);
    setLookupError(null);
    try {
      const res = await xbkDataApi.getMySelection({ year, term });
      setLookupResult(res);
    } catch (err) {
      setLookupResult(null);
      const status = (err as { response?: { status?: number } } | null)?.response?.status;
      setLookupError({
        title: status === 404 ? "未能查询到选课记录" : "查询失败",
        detail: extractXbkErrorMessage(
          err,
          "未能获取本人选课记录，请尝试输入学号与姓名查询",
        ),
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="xbk-lookup-page">
      <div className="xbk-lookup-grid">
        <section
          aria-labelledby="xbk-lookup-heading"
          className="xbk-lookup-card"
        >
          <div className="xbk-lookup-card-head">
            <div className="flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-primary" aria-hidden="true" />
              <h1 id="xbk-lookup-heading" className="text-base font-medium text-text-base">
                校本课（XBK）本人选课查询
              </h1>
            </div>
            <Badge variant="primary">自助查课</Badge>
          </div>

          <p className="text-xs leading-relaxed text-text-secondary">
            为保护同学隐私，公共访问仅支持凭本人学号与姓名精确核对选课结果，不公开全校名册。
          </p>

          <form onSubmit={(e) => void handleLookup(e)} className="mt-4 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="xbk-lookup-year"
                  className="mb-1 block text-xs text-text-secondary"
                >
                  学年
                </label>
                <Select value={year} onValueChange={setYear}>
                  <SelectTrigger id="xbk-lookup-year" aria-label="查询学年">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {yearOptions.map((y) => (
                      <SelectItem key={y} value={y}>
                        {y}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label
                  htmlFor="xbk-lookup-term"
                  className="mb-1 block text-xs text-text-secondary"
                >
                  学期
                </label>
                <Select value={term} onValueChange={setTerm}>
                  <SelectTrigger id="xbk-lookup-term" aria-label="查询学期">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {termOptions.map((t) => (
                      <SelectItem key={t} value={t}>
                        {t}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="xbk-lookup-student-no"
                  className="mb-1 block text-xs text-text-secondary"
                >
                  学号
                </label>
                <Input
                  id="xbk-lookup-student-no"
                  value={studentNo}
                  onChange={(e) => setStudentNo(e.target.value)}
                  placeholder="请输入学号"
                  autoComplete="off"
                />
              </div>
              <div>
                <label
                  htmlFor="xbk-lookup-name"
                  className="mb-1 block text-xs text-text-secondary"
                >
                  姓名
                </label>
                <Input
                  id="xbk-lookup-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="请输入姓名"
                  autoComplete="off"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button type="submit" disabled={submitting}>
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    查询中…
                  </>
                ) : (
                  <>
                    <Search className="h-4 w-4" aria-hidden="true" />
                    查询本人选课
                  </>
                )}
              </Button>
              {auth.isAuthenticated && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={submitting}
                  onClick={() => void handleMySelection()}
                >
                  一键查我的选课
                </Button>
              )}
            </div>
          </form>

          {lookupError && (
            <Alert variant="warning" role="alert" className="mt-4">
              <AlertTitle>{lookupError.title}</AlertTitle>
              <AlertDescription>{lookupError.detail}</AlertDescription>
            </Alert>
          )}

          {lookupResult && (
            <div
              role="region"
              aria-label="本人选课结果"
              className="mt-4 rounded-md border border-[var(--ws-color-border)] bg-[var(--ws-color-surface-2)] p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] pb-2.5">
                <div>
                  <span className="text-base font-medium text-text-base">
                    {lookupResult.name}
                  </span>
                  <span className="ml-2 font-mono text-xs text-text-tertiary tabular-nums">
                    {lookupResult.student_no}
                  </span>
                </div>
                <Badge
                  variant={
                    lookupResult.selection_status === "已选"
                      ? "success"
                      : lookupResult.selection_status === "未选"
                        ? "warning"
                        : "neutral"
                  }
                >
                  {lookupResult.selection_status}
                </Badge>
              </div>

              <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
                <div>
                  <dt className="text-xs text-text-tertiary">班级</dt>
                  <dd className="text-text-base">
                    {formatXbkClassName(lookupResult.grade, lookupResult.class_name)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-text-tertiary">学年学期</dt>
                  <dd className="font-mono text-text-base tabular-nums">
                    {lookupResult.year} · {lookupResult.term}
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-xs text-text-tertiary">选课结果</dt>
                  <dd className="mt-0.5 flex flex-wrap items-center gap-2 font-medium text-text-base">
                    {lookupResult.selection_status === "已选" ? (
                      <>
                        <CheckCircle2
                          className="h-4 w-4 text-success"
                          aria-hidden="true"
                        />
                        <span className="font-mono tabular-nums">
                          {lookupResult.course_code}
                        </span>
                        <span>{lookupResult.course_name}</span>
                      </>
                    ) : (
                      <span>{lookupResult.course_name || lookupResult.selection_status}</span>
                    )}
                  </dd>
                </div>
                {(lookupResult.teacher || lookupResult.location) && (
                  <div className="col-span-2 flex flex-wrap items-center gap-4 text-xs text-text-secondary">
                    {lookupResult.teacher && <span>负责人：{lookupResult.teacher}</span>}
                    {lookupResult.location && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                        {lookupResult.location}
                      </span>
                    )}
                  </div>
                )}
              </dl>
            </div>
          )}

          <p className="mt-4 flex items-center gap-1.5 text-xs text-text-tertiary">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
            查询仅限本人核验，请勿批量尝试他人学号。
          </p>
        </section>

        <section
          aria-labelledby="xbk-public-catalog-heading"
          className="xbk-lookup-card"
        >
          <div className="xbk-lookup-card-head">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-primary" aria-hidden="true" />
              <h2
                id="xbk-public-catalog-heading"
                className="text-base font-medium text-text-base"
              >
                公开课程目录
              </h2>
            </div>
            <span className="font-mono text-xs text-text-tertiary tabular-nums">
              共 {coursesQuery.data?.total ?? 0} 门
            </span>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            <Select
              value={catalogGrade || FILTER_ALL}
              onValueChange={(val) =>
                setCatalogGrade(val === FILTER_ALL ? undefined : (val as XbkGrade))
              }
            >
              <SelectTrigger className="w-32" aria-label="目录年级筛选">
                <SelectValue placeholder="全部年级" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={FILTER_ALL}>全部年级</SelectItem>
                {XBK_GRADES.map((g) => (
                  <SelectItem key={g} value={g}>
                    {g}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              className="flex-1 min-w-[10rem]"
              value={catalogSearch}
              onChange={(e) => setCatalogSearch(e.target.value)}
              placeholder="筛选课程代码、名称或地点…"
              aria-label="筛选公开课程"
            />
          </div>

          {coursesQuery.data && coursesQuery.data.total > coursesQuery.data.items.length ? (
            <p className="mt-2 text-xs text-text-tertiary">
              当前展示前 {coursesQuery.data.items.length} 门，共 {coursesQuery.data.total} 门，可通过筛选缩小范围。
            </p>
          ) : null}

          <div className="mt-3 max-h-[26rem] overflow-auto rounded-sm border border-[var(--ws-color-border-secondary)]">
            {coursesQuery.isError ? (
              <div className="flex flex-col items-center gap-2 p-6 text-center text-sm text-text-secondary">
                <span>课程目录加载失败，请稍后重试。</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void coursesQuery.refetch()}
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  重试
                </Button>
              </div>
            ) : coursesQuery.isLoading ? (
              <div className="p-6 text-center text-sm text-text-tertiary">
                正在加载课程目录…
              </div>
            ) : (coursesQuery.data?.items.length ?? 0) === 0 ? (
              <div className="p-6 text-center text-sm text-text-tertiary">
                当前学年学期暂无课程目录
              </div>
            ) : (
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-[var(--ws-color-surface-2)] text-xs text-text-secondary">
                  <tr>
                    <th className="px-3 py-2 font-medium">代码</th>
                    <th className="px-3 py-2 font-medium">课程名称</th>
                    <th className="px-3 py-2 font-medium">年级</th>
                    <th className="px-3 py-2 font-medium">负责人</th>
                    <th className="px-3 py-2 font-medium">地点</th>
                    <th className="px-3 py-2 text-right font-medium">每班限额</th>
                    <th className="px-3 py-2 text-right font-medium">已选 / 总容量</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--ws-color-border-secondary)]">
                  {(coursesQuery.data?.items ?? []).map((course) => {
                    const stat = statByCode.get(course.course_code);
                    const statsUnavailable = statsQuery.isLoading || statsQuery.isError;
                    const selectedCount = stat?.count ?? 0;
                    const capacityLabel = statsUnavailable
                      ? "—"
                      : stat && typeof stat.allowed_total === "number" && stat.allowed_total > 0
                        ? `${selectedCount} / ${stat.allowed_total}`
                        : String(selectedCount);
                    return (
                      <tr key={course.id}>
                        <td className="px-3 py-2 font-mono text-xs tabular-nums text-text-base">
                          {course.course_code}
                        </td>
                        <td className="px-3 py-2 font-medium text-text-base">
                          {course.course_name}
                        </td>
                        <td className="px-3 py-2 text-xs text-text-secondary">
                          {course.grade || "不限"}
                        </td>
                        <td className="px-3 py-2 text-xs text-text-secondary">
                          {course.teacher || "-"}
                        </td>
                        <td className="px-3 py-2 text-xs text-text-secondary">
                          {course.location || "-"}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-xs tabular-nums text-text-secondary">
                          {course.quota}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-xs tabular-nums text-text-secondary">
                          {capacityLabel}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};

export default XbkPublicLookupView;
