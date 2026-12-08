import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { publicTypstNotesApi } from '@/services/informatics/publicTypstNotes';
import { EntrySearch } from './EntrySearch';

function Location() { const l = useLocation(); return <output>{l.pathname}{l.search}</output>; }
const itEntry = { key: '/it-technology', label: '信息技术' };

describe('EntrySearch', () => {
  it('forwards an unmatched term to the visible IT catalog without launching an application', async () => {
    render(<MemoryRouter><EntrySearch entries={[itEntry]} /><Location /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: '搜索入口' }));
    const input = await screen.findByRole('searchbox');
    fireEvent.change(input, { target: { value: 'Python' } });
    expect(screen.getByRole('link', { name: /Python/ })).toHaveAttribute('href', '/it-technology?q=Python');
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('/it-technology?q=Python'));
  });
  it.each([['个人项目', '/personal-programs'], ['AI 智能体', '/ai-agents']])('matches the home module name %s before offering a catalog search', async (word, url) => {
    render(<MemoryRouter><EntrySearch entries={[itEntry, { key: '/personal-programs', label: '个人程序', alias: '个人项目' }, { key: '/ai-agents', label: 'AI智能体' }]} /><Location /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: '搜索入口' }));
    const input = await screen.findByRole('searchbox');
    fireEvent.change(input, { target: { value: word } }); fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(url));
  });
  it('does not surface hidden modules or administrative routes', async () => {
    render(<MemoryRouter><EntrySearch entries={[{ key: '/home', label: '首页' }]} /></MemoryRouter>);
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('searchbox'), { target: { value: '管理' } });
    expect(within(dialog).queryByRole('link')).toBeNull();
    expect(within(dialog).getByRole('status')).toHaveTextContent('没有匹配');
  });
  it('supports quick workspace environment actions inside the command palette', async () => {
    localStorage.clear();
    render(<MemoryRouter><EntrySearch entries={[{ key: '/home', label: '首页' }]} /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: '搜索入口' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('searchbox'), { target: { value: '投影' } });
    const projBtn = within(dialog).getByRole('button', { name: /教室大屏投影模式/ });
    fireEvent.click(projBtn);
    expect(document.documentElement.getAttribute('data-ws-projection')).toBe('on');
    fireEvent.click(within(dialog).getByRole('button', { name: /关闭教室大屏投影模式/ }));
    expect(document.documentElement.getAttribute('data-ws-projection')).toBe('off');
  });
  it('surfaces admin sub-workspaces only when the admin module is visible', async () => {
    render(
      <MemoryRouter>
        <EntrySearch entries={[{ key: '/home', label: '首页' }, { key: '/admin/dashboard', label: '管理后台' }]} />
        <Location />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: '搜索入口' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('searchbox'), { target: { value: '用户' } });
    const link = within(dialog).getByRole('link', { name: /用户管理/ });
    expect(link).toHaveAttribute('href', '/admin/users');
  });
  it('searches published informatics notes when the informatics module is visible', async () => {
    const spy = vi.spyOn(publicTypstNotesApi, 'list').mockResolvedValueOnce([
      { id: 42, title: '动态规划入门', category_path: '算法', updated_at: '2026-12-06' },
    ]);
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
});
