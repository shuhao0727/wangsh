import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ClassSelector from './ClassSelector';
import { dianmingApi, type DianmingClass } from '@/services/xxjs/dianming';

vi.mock('@/services/xxjs/dianming', () => ({
  dianmingApi: {
    listClasses: vi.fn(),
  },
}));

vi.mock('@/services/logger', () => ({
  logger: {
    debug: vi.fn(),
    error: vi.fn(),
  },
}));

const renderSelector = (onSelect = vi.fn()) =>
  render(
    <MemoryRouter initialEntries={['/it-technology?view=rollcall']}>
      <ClassSelector onSelect={onSelect} />
    </MemoryRouter>,
  );

describe('ClassSelector (UI-03 fail-closed & retry states)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders login prompt when listClasses fails with 401', async () => {
    vi.mocked(dianmingApi.listClasses).mockRejectedValueOnce({ response: { status: 401 } });
    renderSelector();

    expect(await screen.findByText('请先登录查看班级名单')).toBeInTheDocument();
    expect(screen.getByText('随机点名班级名单仅对已登录教师与管理员开放')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '前往登录' })).toBeInTheDocument();
    expect(screen.queryByText('暂无班级名单')).not.toBeInTheDocument();
  });

  it('renders forbidden state without retry or empty fallback on 403', async () => {
    vi.mocked(dianmingApi.listClasses).mockRejectedValueOnce({ response: { status: 403 } });
    renderSelector();

    expect(await screen.findByRole('status')).toHaveTextContent('暂无访问权限');
    expect(screen.getByText('无权限查看班级名单，请联系管理员')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '重试' })).not.toBeInTheDocument();
    expect(screen.queryByText('暂无班级名单')).not.toBeInTheDocument();
  });

  it('renders error alert with retry and recovers when listClasses subsequently succeeds', async () => {
    const recovered: DianmingClass[] = [{ year: '2026', class_name: '高一(1)班', count: 42 }];
    vi.mocked(dianmingApi.listClasses)
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce(recovered);

    renderSelector();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('班级名单加载失败');
    expect(alert).toHaveTextContent('班级名单加载失败，请检查网络后重试');
    expect(screen.queryByText('暂无班级名单')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '重试' }));

    await waitFor(() => expect(dianmingApi.listClasses).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('高一(1)班')).toBeInTheDocument();
    expect(screen.getByText('2026级')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('renders empty state only when listClasses succeeds with an empty array', async () => {
    vi.mocked(dianmingApi.listClasses).mockResolvedValueOnce([]);
    renderSelector();

    expect(await screen.findByText('暂无班级名单')).toBeInTheDocument();
  });

  it('invokes onSelect when clicking a loaded class card', async () => {
    const record: DianmingClass = { year: '2026', class_name: '高一(2)班', count: 38 };
    vi.mocked(dianmingApi.listClasses).mockResolvedValueOnce([record]);
    const onSelect = vi.fn();

    renderSelector(onSelect);

    const card = await screen.findByRole('button', { name: /高一\(2\)班/ });
    fireEvent.click(card);
    expect(onSelect).toHaveBeenCalledWith(record);
  });
});
