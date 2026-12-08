import { act, cleanup, fireEvent, render, screen, within, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/services/api';
import { openLessonsApi, type OpenLessonsCatalog } from '@/services/it/openLessons';
import type * as FeatureFlagsModule from '@/services/system/featureFlags';
import ITTechnologyPage from './index';
import RollCallPage from './RollCallPage';

const { auth, getPublic, getProgress, listClasses, listStudents } = vi.hoisted(() => ({
  auth: { role: 'student' }, getPublic: vi.fn(), getProgress: vi.fn(), listClasses: vi.fn(), listStudents: vi.fn(),
}));
vi.mock('@hooks/useAuth', () => ({ default: () => ({ isAuthenticated: auth.role !== 'guest', user: auth.role === 'guest' ? null : { id: 1, role_code: auth.role } }) }));
vi.mock('@/services/system/featureFlags', () => ({ featureFlagsApi: { getPublic } }));
vi.mock('@services', () => ({ api: { get: getProgress } }));
vi.mock('@services/logger', () => ({ logger: { debug: vi.fn(), error: vi.fn() } }));
vi.mock('@/services/xxjs/dianming', () => ({ dianmingApi: { listClasses, listStudents } }));

function showDirectory(entry = '/it-technology', options?: { reactStrictMode: boolean }) {
  const router = createMemoryRouter([
    { path: '/it-technology', element: <ITTechnologyPage /> },
    { path: '/it-technology/exam', element: <p>会考路由</p> },
    { path: '/admin/it-technology', element: <p>管理路由</p> },
  ], { initialEntries: [entry] });
  render(<RouterProvider router={router} />, options);
  return router;
}

beforeEach(() => {
  auth.role = 'student';
  getPublic.mockReset().mockImplementation(async key => ({ key, value: { enabled: true } }));
  getProgress.mockReset().mockResolvedValue({ data: { data: { overall_percent: 25 } } });
  listClasses.mockReset().mockResolvedValue([{ year: 2026, class_name: '测试班', count: 0 }]);
  listStudents.mockReset().mockResolvedValue([]);
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
  vi.restoreAllMocks();
});

describe('信息技术学习目录', () => {
  it('访客可浏览已启用的课程，不请求私有进度', async () => {
    auth.role = 'guest';
    showDirectory();
    expect(await screen.findByRole('link', { name: '机器学习' })).not.toHaveAccessibleDescription(/已学/);
    expect(getProgress).not.toHaveBeenCalled();
  });
  it('按实际分组显示全开的 15 个入口，课程保留进度，各项沿用正式目的地', async () => {
    showDirectory();
    const menu = await screen.findByRole('navigation', { name: '学习目录' });
    expect(within(menu).getByRole('button', { name: /全部资源\s*15/, pressed: true })).toBeInTheDocument();
    expect(screen.getByText('15 个入口')).toBeInTheDocument();
    const courses = within(screen.getByRole('region', { name: 'AI 课程' }));
    expect(courses.getAllByRole('link')).toHaveLength(3);
    await waitFor(() => expect(courses.getByRole('link', { name: '机器学习' })).toHaveAccessibleDescription(/已学 25%/));
    for (const [name, href] of [
      ['机器学习', '/it-technology/ml'],
      ['深度学习与大模型', '/it-technology/ai'],
      ['AI 智能体', '/it-technology/agents'],
    ] as const) {
      const link = courses.getByRole('link', { name });
      expect(link).toHaveAttribute('href', href);
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    }
    const tools = within(screen.getByRole('region', { name: '课堂工具' }));
    for (const [name, href] of [
      ['随机点名', '/it-technology/roll-call'],
      ['安静树', '/it-technology/quiet-tree'],
      ['Python 实验室', '/it-technology/python-lab'],
      ['思维导图', '/mindmaps'],
    ] as const) {
      const link = tools.getByRole('link', { name });
      expect(link).toHaveAttribute('href', href);
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    }
    const gameRepo = tools.getByRole('link', { name: '游戏资源' });
    expect(gameRepo).toHaveAttribute('href', '/it-technology/games');
    expect(gameRepo).not.toHaveAttribute('target', '_blank');

    const lessons = within(screen.getByRole('region', { name: '公开课' }));
    for (const [name, href] of [
      ['KNN 运动习惯采集', '/games/knn'],
      ['密码锁破解', '/games/lock-cracker'],
      ['召唤一名AI同学', '/games/ai-partner/index.html'],
    ] as const) {
      const link = lessons.getByRole('link', { name });
      expect(link).toHaveAttribute('href', href);
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    }
  });

  it('兼容旧课程进度，一门课程进度获取失败时不隐藏入口或伪造进度', async () => {
    getProgress.mockImplementation(async (path: string) => {
      if (path === '/learning/progress/ai') throw new Error('无法读取进度');
      return { data: { data: { overall_progress: 12.5, total_completed: 1, total_items: 8 } } };
    });
    showDirectory();
    const ml = await screen.findByRole('link', { name: '机器学习' });
    await waitFor(() => expect(ml).toHaveAccessibleDescription(/已学 13%/));
    expect(within(ml).getByTitle('已完成 1/8 项')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '深度学习与大模型' })).not.toHaveAccessibleDescription(/已学/);
  });

  it('分类计数排除关闭和获取失败的入口，分类内搜索无结果后可以恢复全部', async () => {
    getPublic.mockImplementation(async key => {
      if (key === 'it_game_lock_cracker_enabled') throw new Error('配置读取失败');
      const enabled = !['it_exam_enabled', 'it_machine_learning_enabled'].includes(key);
      return { key, value: { enabled } };
    });
    const router = showDirectory('/it-technology?source=home');
    const menu = await screen.findByRole('navigation', { name: '学习目录' });
    expect(within(menu).getByRole('button', { name: /全部资源\s*7/ })).toBeInTheDocument();
    expect(within(menu).getByRole('button', { name: /AI 课程\s*2/ })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: '公开课' })).not.toBeInTheDocument();
    expect(getProgress).not.toHaveBeenCalledWith('/learning/progress/ml');
    fireEvent.click(within(menu).getByRole('button', { name: /会考练习\s*0/ }));
    expect(screen.getByText('该分类暂无已启用的资源')).toBeInTheDocument();
    fireEvent.click(within(menu).getByRole('button', { name: /课堂工具\s*5/ }));
    const search = screen.getByRole('searchbox');
    fireEvent.change(search, { target: { value: ' 可视化 ' } });
    expect(screen.getByText('1 个入口')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Python 实验室' })).toBeInTheDocument();
    fireEvent.change(search, { target: { value: '智能体' } });
    expect(screen.getByText('0 个入口')).toBeInTheDocument();
    expect(screen.getByText('没有匹配的资源')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '查看全部资源' }));
    expect(search).toHaveValue('');
    expect(search).toHaveFocus();
    expect(screen.getByText('7 个入口')).toBeInTheDocument();
    expect(router.state.location.search).toBe('?source=home');
    fireEvent.change(search, { target: { value: '机器学习' } });
    expect(screen.getByText('0 个入口')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '机器学习' })).not.toBeInTheDocument();
  });

  it('站点搜索传来的 q 在首次和同路由切换时只筛选目录，不会自动打开或重取资源', async () => {
    const router = showDirectory('/it-technology?q=knn');
    const search = await screen.findByRole('searchbox');
    expect(search).toHaveValue('knn');
    expect(screen.getByRole('link', { name: 'KNN 运动习惯采集' })).toBeInTheDocument();
    expect(screen.getByText('1 个入口')).toBeInTheDocument();
    const initialFlags = getPublic.mock.calls.map(call => call[0]);
    expect(initialFlags.length).toBe(new Set(initialFlags).size);
    fireEvent.click(screen.getByRole('button', { name: /课堂工具\s*5/ }));
    await act(() => router.navigate('/it-technology?q=模拟考试'));
    expect(search).toHaveValue('模拟考试');
    expect(screen.getByRole('link', { name: '模拟考试' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/it-technology');
    expect(getPublic).toHaveBeenCalledTimes(initialFlags.length);
    expect(getProgress).toHaveBeenCalledTimes(3);
  });

  it.each([
    ['选择题库', 'choice'], ['操作题库', 'operation'], ['综合分析题', 'comprehensive'], ['模拟考试', 'mock'],
  ])('%s入口指向对应会考标签并在新标签页打开', async (name, tab) => {
    showDirectory();
    const link = await screen.findByRole('link', { name });
    expect(link).toHaveAttribute('href', `/it-technology/exam?tab=${tab}`);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('从筛选结果点名、选班、返回目录时保留查询和其他参数', async () => {
    const router = showDirectory('/it-technology?source=home&category=tools&q=抽签');
    const rollCallLink = await screen.findByRole('link', { name: '随机点名' });
    expect(rollCallLink).toHaveAttribute('href', '/it-technology/roll-call');
    expect(rollCallLink).toHaveAttribute('target', '_blank');
    await act(async () => {
      await router.navigate('/it-technology?source=home&category=tools&q=抽签&view=rollcall');
    });
    expect(new URLSearchParams(router.state.location.search).get('view')).toBe('rollcall');
    fireEvent.click(await screen.findByText('测试班'));
    expect(await screen.findByRole('heading', { name: '当前班级暂无学生' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /扭一颗幸运蛋/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '返回选择' }));
    expect(await screen.findByText('测试班')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '管理班级名单' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '信息技术' }));
    expect(await screen.findByRole('searchbox')).toHaveValue('抽签');
    expect(screen.getByRole('button', { name: /课堂工具\s*5/, pressed: true })).toBeInTheDocument();
    expect(screen.getByText('1 个入口')).toBeInTheDocument();
    expect(Object.fromEntries(new URLSearchParams(router.state.location.search))).toEqual({ source: 'home', category: 'tools', q: '抽签' });
    expect(listStudents).toHaveBeenCalledWith(2026, '测试班');
  });

  it('点名直达保留 403 提示和管理角色入口', async () => {
    auth.role = 'admin';
    listClasses.mockRejectedValue({ response: { status: 403 } });
    const router = showDirectory('/it-technology?view=rollcall&q=点名');
    expect(await screen.findByText('无权限查看班级名单，请联系管理员')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '管理班级名单' }));
    expect(await screen.findByText('管理路由')).toBeInTheDocument();
    expect(router.state.location.search).toBe('?view=dianming');
  });

  it.each(['student', 'teacher', 'admin', 'super_admin'])('所有开关关闭时按 %s 的原有管理权限展示空态', async role => {
    auth.role = role;
    getPublic.mockImplementation(async key => ({ key, value: { enabled: false } }));
    showDirectory();
    expect(await screen.findByText('当前暂无已启用的信息技术应用')).toBeInTheDocument();
    expect(screen.getByText('0 个入口')).toBeInTheDocument();
    const manage = screen.queryByRole('button', { name: '前往后台开启应用' });
    if (role === 'super_admin') expect(manage).toBeInTheDocument();
    else expect(manage).not.toBeInTheDocument();
    expect(getProgress).not.toHaveBeenCalled();
  });

  it.each(['重试中', '重试成功后'])('严格模式下第一次目录响应在%s才返回，保留最新加载状态', async phase => {
    auth.role = 'admin';
    const { featureFlagsApi } = await vi.importActual<typeof FeatureFlagsModule>('@/services/system/featureFlags');
    getPublic.mockImplementation(featureFlagsApi.getPublic);
    const batchUrl = '/system/public/feature-flags';
    const batch = vi.spyOn(api.client, 'get')
      .mockRejectedValueOnce({ isAxiosError: true, response: { status: 500 } })
      .mockResolvedValueOnce({ data: { it_machine_learning_enabled: true } });
    const emptyCatalog = { categories: [], lessons: [] };
    let finishFirst!: (data: OpenLessonsCatalog) => void;
    let finishRetry!: (data: OpenLessonsCatalog) => void;
    const catalogs = vi.spyOn(openLessonsApi, 'getPublicCatalog')
      .mockImplementationOnce(() => new Promise(resolve => { finishFirst = resolve; }))
      .mockResolvedValueOnce(emptyCatalog)
      .mockImplementationOnce(() => new Promise(resolve => { finishRetry = resolve; }));

    showDirectory('/it-technology', { reactStrictMode: true });
    const retry = await screen.findByRole('button', { name: '重试' });
    expect(catalogs).toHaveBeenCalledTimes(2);
    expect(batch.mock.calls.map(([url]) => url)).toEqual([batchUrl]);
    fireEvent.click(retry);
    expect(catalogs).toHaveBeenCalledTimes(3);
    expect(batch.mock.calls.map(([url]) => url)).toEqual([batchUrl, batchUrl]);

    if (phase === '重试中') {
      await act(async () => finishFirst(emptyCatalog));
      expect(screen.getByRole('status', { name: '正在加载学习目录' })).toBeInTheDocument();
    }
    await act(async () => finishRetry(emptyCatalog));
    expect(await screen.findByRole('link', { name: '机器学习' })).toBeInTheDocument();
    if (phase === '重试成功后') await act(async () => finishFirst(emptyCatalog));
    expect(screen.getByRole('link', { name: '机器学习' })).toBeInTheDocument();
    expect(screen.queryByText('加载失败')).not.toBeInTheDocument();
  });

  it('配置全失败可重试，随后保持会考兼容默认值和其他入口的显式启用规则', async () => {
    getPublic.mockRejectedValue(new Error('网络错误'));
    showDirectory();
    expect(screen.getByRole('status', { name: '正在加载学习目录' })).toBeInTheDocument();
    expect(await screen.findByText('加载失败')).toBeInTheDocument();
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    getPublic.mockImplementation(async key => {
      if (key === 'it_exam_enabled') throw new Error('无公开配置');
      return { key, value: {} };
    });
    fireEvent.click(screen.getByRole('button', { name: '重试' }));
    expect(await screen.findByText('当前没有已确认开放的入口，部分配置仍未读取。')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '模拟考试' })).not.toBeInTheDocument();
    getPublic.mockImplementation(async key => ({ key, value: {} }));
    fireEvent.click(screen.getByRole('button', { name: '重试配置' }));
    expect(await screen.findByText('4 个入口')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: '会考练习' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: '课堂工具' })).not.toBeInTheDocument();
  });

  it('it_exam_enabled 返回 HTTP 404 时静默降级为未开放，不展示部分加载告警也不阻断管理员入口', async () => {
    auth.role = 'super_admin';
    getPublic.mockImplementation(async key => {
      if (key === 'it_exam_enabled') throw { response: { status: 404 } };
      return { key, value: { enabled: true } };
    });
    const router = showDirectory();
    const menu = await screen.findByRole('navigation', { name: '学习目录' });
    expect(within(menu).getByRole('button', { name: /全部资源\s*11/, pressed: true })).toBeInTheDocument();
    expect(within(menu).getByRole('button', { name: /AI 课程\s*3/ })).toBeInTheDocument();
    expect(within(menu).getByRole('button', { name: /课堂工具\s*5/ })).toBeInTheDocument();
    expect(within(menu).getByRole('button', { name: /公开课\s*3/ })).toBeInTheDocument();
    expect(within(menu).getByRole('button', { name: /会考练习\s*0/ })).toBeInTheDocument();
    expect(screen.getByText('11 个入口')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: '会考练习' })).not.toBeInTheDocument();
    expect(screen.queryByText('部分入口配置未加载。')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '重试配置' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '前往管理' }));
    expect(await screen.findByText('管理路由')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/admin/it-technology');
  });

  it('全部公开开关返回 HTTP 404 时按全部关闭空态渲染而非整页加载失败', async () => {
    auth.role = 'super_admin';
    getPublic.mockImplementation(async key => {
      throw key === 'it_exam_enabled' ? { status: 404 } : { response: { status: 404 } };
    });
    showDirectory();
    expect(await screen.findByText('当前暂无已启用的信息技术应用')).toBeInTheDocument();
    expect(screen.getByText('0 个入口')).toBeInTheDocument();
    expect(screen.queryByText('加载失败')).not.toBeInTheDocument();
    expect(screen.queryByText('部分入口配置未加载。')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '前往后台开启应用' })).toBeInTheDocument();
  });

  it('点名班级页规范拼接年级且不重复“级”字，展示真实班级与学生汇总并在舞台同步复用', async () => {
    listClasses.mockResolvedValue([
      { year: '2026级', class_name: '高一(1)班', count: 18 },
      { year: '2025', class_name: '高二(2)班', count: 22 },
    ]);
    listStudents.mockResolvedValue([
      { id: 1, year: '2026级', class_name: '高一(1)班', student_name: '林知夏', created_at: '' },
      { id: 2, year: '2026级', class_name: '高一(1)班', student_name: '沈清川', created_at: '' },
    ]);

    showDirectory('/it-technology?view=rollcall');

    const overview = await screen.findByRole('region', { name: '课堂随机点名概览' });
    expect(overview).toHaveTextContent('课堂随机点名');
    expect(overview).toHaveTextContent('共 2 个班级');
    expect(overview).toHaveTextContent('累计 40 名学生');
    expect(screen.getByText('2026级')).toBeInTheDocument();
    expect(screen.getByText('2025级')).toBeInTheDocument();
    expect(screen.queryByText(/2026级级/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByText('高一(1)班'));
    expect(await screen.findByText('森林扭蛋点名')).toBeInTheDocument();
    expect(screen.getByText('2026级')).toBeInTheDocument();
    expect(screen.queryByText(/2026级级/)).not.toBeInTheDocument();
    expect(
      screen.getByText((_, el) => el?.className === 'it-gacha-pool-count' && /待抽\s*2\s*\/\s*2\s*人/.test(el.textContent || '')),
    ).toBeInTheDocument();

    vi.useFakeTimers();
    try {
      fireEvent.click(screen.getByRole('button', { name: /扭一颗幸运蛋/ }));
      expect(screen.getByRole('button', { name: /扭蛋转动中/ })).toBeDisabled();
      await act(async () => {
        vi.advanceTimersByTime(1550);
      });

      const firstReveal = screen.getByRole('dialog', { name: '幸运扭蛋中签结果' });
      const firstPicked = within(firstReveal).getAllByText(/^(林知夏|沈清川)$/)[0].textContent;
      expect(
        screen.getByText((_, el) => el?.className === 'it-gacha-pool-count' && /待抽\s*1\s*\/\s*2\s*人/.test(el.textContent || '')),
      ).toBeInTheDocument();
      const historyStrip = screen.getByLabelText('本轮已抽中');
      expect(within(historyStrip).getByText('1 人')).toBeInTheDocument();
      expect(within(historyStrip).getByText(firstPicked!)).toBeInTheDocument();

      // 再抽一次：本轮 2 人全部抽完（待抽 0 / 2 人），且两名学生互不重复
      fireEvent.click(within(firstReveal).getByRole('button', { name: '再扭一颗' }));
      await act(async () => {
        vi.advanceTimersByTime(1550);
      });

      const secondReveal = screen.getByRole('dialog', { name: '幸运扭蛋中签结果' });
      const secondPicked = within(secondReveal).getAllByText(/^(林知夏|沈清川)$/)[0].textContent;
      expect(secondPicked).not.toBe(firstPicked);
      expect(
        screen.getByText((_, el) => el?.className === 'it-gacha-pool-count' && /待抽\s*0\s*\/\s*2\s*人/.test(el.textContent || '')),
      ).toBeInTheDocument();

      // 切换关闭“本轮不重复”后剩余可抽恢复全班人数
      const noRepeatCheckbox = screen.getByRole('checkbox', { name: '本轮不重复' });
      expect(noRepeatCheckbox).toBeChecked();
      fireEvent.click(noRepeatCheckbox);
      expect(noRepeatCheckbox).not.toBeChecked();
      expect(
        screen.getByText((_, el) => el?.className === 'it-gacha-pool-count' && /待抽\s*2\s*\/\s*2\s*人/.test(el.textContent || '')),
      ).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /重置本轮/ }));
      expect(screen.queryByRole('dialog', { name: '幸运扭蛋中签结果' })).not.toBeInTheDocument();
      expect(within(screen.getByLabelText('本轮已抽中')).getByText('0 人')).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('点名页 401 未登录态展示引导卡片与登录/返回目录操作', async () => {
    auth.role = 'guest';
    listClasses.mockRejectedValue({ response: { status: 401 } });
    showDirectory('/it-technology?view=rollcall');

    expect(await screen.findByText('请先登录查看班级名单')).toBeInTheDocument();
    expect(screen.getByText('随机点名班级名单仅对已登录教师与管理员开放')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '前往登录' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '返回学习目录' })).toBeInTheDocument();
  });

  it('独立全屏点名页 RollCallPage 展示班级选择、管理入口与扭蛋点名舞台', async () => {
    auth.role = 'admin';
    const rollCallRouter = createMemoryRouter([
      { path: '/it-technology/roll-call', element: <RollCallPage /> },
      { path: '/it-technology', element: <p>目录路由</p> },
      { path: '/admin/it-technology', element: <p>管理路由</p> },
    ], { initialEntries: ['/it-technology/roll-call'] });
    render(<RouterProvider router={rollCallRouter} />);

    expect(await screen.findByText('测试班')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '管理班级名单' })).toBeInTheDocument();
    fireEvent.click(screen.getByText('测试班'));
    expect(await screen.findByRole('heading', { name: '当前班级暂无学生' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '返回选择' }));
    expect(await screen.findByText('测试班')).toBeInTheDocument();
  });
});
