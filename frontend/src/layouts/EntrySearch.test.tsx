import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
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
});
