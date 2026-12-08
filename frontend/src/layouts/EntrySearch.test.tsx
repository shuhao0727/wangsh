import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EntrySearch } from './EntrySearch';
import { publicTypstNotesApi } from '@/services/informatics/publicTypstNotes';
import { featureFlagsApi } from '@/services/system/featureFlags';

vi.mock('@/features/woodland/preferences', () => ({
  useWoodlandPreferences: () => ({
    soundEnabled: false,
    projectionMode: false,
    toggleSound: vi.fn(),
    toggleProjectionMode: vi.fn(),
  }),
}));

const Location = () => <div data-testid="loc">{useLocation().pathname}{useLocation().search}</div>;
const itEntry = { key: '/it-technology', label: '信息科技', alias: '信息技术' };

describe('EntrySearch', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(featureFlagsApi, 'getPublic').mockResolvedValue({
      key: 'xbk_public_enabled',
      value: { enabled: true },
    });
  });

  it('forwards an unmatched term to the visible IT catalog without launching an article search', async () => {
    render(<MemoryRouter><EntrySearch entries={[itEntry]} /><Location /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: '搜索入口' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('searchbox'), { target: { value: '二进制' } });
    fireEvent.click(within(dialog).getByRole('link', { name: /在学习目录中查找「二进制」/ }));
    expect(screen.getByTestId('loc')).toHaveTextContent('/it-technology?q=%E4%BA%8C%E8%BF%9B%E5%88%B6');
  });

  it.each([['个人项目', '/personal-programs'], ['AI 智能体', '/ai-agents']])('matches the home module name %s before offering a catalog search', async (word, url) => {
    render(<MemoryRouter><EntrySearch entries={[itEntry, { key: '/personal-programs', label: '个人程序', alias: '个人项目' }, { key: '/ai-agents', label: 'AI智能体' }]} /><Location /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: '搜索入口' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('searchbox'), { target: { value: word } });
    fireEvent.keyDown(within(dialog).getByRole('searchbox'), { key: 'Enter' });
    expect(screen.getByTestId('loc')).toHaveTextContent(url);
  });

  it('does not surface hidden modules or administrative routes', async () => {
    render(<MemoryRouter><EntrySearch entries={[{ key: '/home', label: '首页' }]} /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: '搜索入口' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('searchbox'), { target: { value: '用户管理' } });
    expect(within(dialog).queryByText('用户管理')).toBeNull();
  });

  it('supports quick workspace environment actions inside the command palette', async () => {
    render(<MemoryRouter><EntrySearch entries={[itEntry]} /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: '搜索入口' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('searchbox'), { target: { value: '投影' } });
    expect(within(dialog).getByRole('button', { name: /开启教室大屏投影模式/ })).toBeInTheDocument();
  });

  it('surfaces admin sub-workspaces only when the admin module is visible', async () => {
    render(<MemoryRouter><EntrySearch entries={[{ key: '/home', label: '首页' }, { key: '/admin/dashboard', label: '管理后台' }]} roleCode="teacher" /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: '搜索入口' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('searchbox'), { target: { value: '随机点名' } });
    expect(within(dialog).getByRole('link', { name: /信息科技管理/ })).toHaveAttribute('href', '/admin/it-technology?view=knn');
  });

  it('searches published informatics notes when the informatics module is visible', async () => {
    const spy = vi.spyOn(publicTypstNotesApi, 'list').mockResolvedValue([
      { id: 42, title: '动态规划入门', category_path: '算法', summary: '', created_at: '', updated_at: '' },
    ] as never);
    render(
      <MemoryRouter>
        <EntrySearch entries={[{ key: '/informatics', label: '信息学竞赛' }]} />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: '搜索入口' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('searchbox'), { target: { value: '动态规划' } });
    const noteLink = await within(dialog).findByRole('link', { name: /动态规划入门/ });
    expect(noteLink).toHaveAttribute('href', '/informatics/42');
    spy.mockRestore();
  });
  it('surfaces /admin/informatics quick destination for teacher role', async () => {
    render(
      <MemoryRouter>
        <EntrySearch entries={[{ key: '/admin/dashboard', label: '管理后台' }]} roleCode="teacher" />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: '搜索入口' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('searchbox'), { target: { value: '信息学管理' } });
    expect(within(dialog).getByRole('link', { name: /信息学管理/ })).toHaveAttribute('href', '/admin/informatics');
  });

  it('filters personal programs by live flag and role and links straight to program route', async () => {
    const visible = render(
      <MemoryRouter>
        <EntrySearch entries={[{ key: '/personal-programs', label: '个人程序', alias: '个人项目' }]} />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: '搜索入口' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('searchbox'), { target: { value: 'xbk' } });
    await waitFor(() => {
      expect(within(dialog).getByRole('link', { name: /校本课（XBK）选课系统/ })).toHaveAttribute(
        'href',
        '/xbk',
      );
    });
    visible.unmount();

    vi.spyOn(featureFlagsApi, 'getPublic').mockResolvedValue({
      key: 'xbk_public_enabled',
      value: { enabled: false },
    });
    const closedVisitor = render(
      <MemoryRouter>
        <EntrySearch entries={[{ key: '/personal-programs', label: '个人程序' }]} />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: '搜索入口' }));
    const closedDialog = await screen.findByRole('dialog');
    fireEvent.change(within(closedDialog).getByRole('searchbox'), { target: { value: '校本课' } });
    await waitFor(() => expect(featureFlagsApi.getPublic).toHaveBeenCalled());
    expect(within(closedDialog).queryByRole('link', { name: /校本课（XBK）选课系统/ })).toBeNull();
    closedVisitor.unmount();

    const closedTeacher = render(
      <MemoryRouter>
        <EntrySearch
          entries={[{ key: '/personal-programs', label: '个人程序' }]}
          roleCode="teacher"
        />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: '搜索入口' }));
    const teacherDialog = await screen.findByRole('dialog');
    fireEvent.change(within(teacherDialog).getByRole('searchbox'), { target: { value: '校本课' } });
    await waitFor(() => {
      expect(within(teacherDialog).getByRole('link', { name: /校本课（XBK）选课系统/ })).toHaveAttribute(
        'href',
        '/xbk',
      );
    });
    closedTeacher.unmount();
  });

  it('shows /admin/personal-programs only to super_admin in quick admin search', async () => {
    for (const roleCode of [undefined, 'admin', 'teacher'] as const) {
      const view = render(
        <MemoryRouter>
          <EntrySearch
            entries={[{ key: '/home', label: '首页' }, { key: '/admin/dashboard', label: '管理后台' }]}
            roleCode={roleCode}
          />
        </MemoryRouter>,
      );
      fireEvent.click(screen.getByRole('button', { name: '搜索入口' }));
      const dialog = await screen.findByRole('dialog');
      fireEvent.change(within(dialog).getByRole('searchbox'), { target: { value: '个人程序管理' } });
      expect(within(dialog).queryByRole('link', { name: /个人程序管理/ })).toBeNull();
      view.unmount();
    }

    render(
      <MemoryRouter>
        <EntrySearch
          entries={[{ key: '/home', label: '首页' }, { key: '/admin/dashboard', label: '管理后台' }]}
          roleCode="super_admin"
        />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: '搜索入口' }));
    const superDialog = await screen.findByRole('dialog');
    fireEvent.change(within(superDialog).getByRole('searchbox'), { target: { value: '个人程序管理' } });
    expect(within(superDialog).getByRole('link', { name: /个人程序管理/ })).toHaveAttribute(
      'href',
      '/admin/personal-programs',
    );
  });
});
