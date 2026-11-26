import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import BasicLayout from './BasicLayout';

const getPublic = vi.hoisted(() => vi.fn());
vi.mock('@services/system/featureFlags', () => ({ featureFlagsApi: { getPublic } }));
vi.mock('@hooks/useAuth', () => ({ default: () => ({ isLoading: false, isAuthenticated: false, isLoggedIn: () => false, getToken: () => null }) }));
vi.mock('@components/Auth', () => ({ UserMenu: () => null }));
vi.mock('@hooks/useBreakpoint', () => ({ useBreakpoint: () => ({ md: true }) }));

it('does not offer an unknown or disabled module in entry search and recovers after retry', async () => {
  let ready = false;
  getPublic.mockImplementation(async (key: string) => {
    if (key === 'it_technology_nav_enabled' && !ready) throw Error('fixture unavailable');
    return { value: key === 'articles_nav_enabled' ? { enabled: false } : {} };
  });
  render(<MemoryRouter><BasicLayout /></MemoryRouter>);
  fireEvent.click(screen.getByRole('button', { name: '搜索入口' }));
  const dialog = await screen.findByRole('dialog');
  const retry = await within(dialog).findByRole('button', { name: '重试加载导航' });
  expect(within(dialog).queryByRole('link', { name: '信息技术' })).toBeNull();
  expect(within(dialog).queryByRole('link', { name: '管理后台' })).toBeNull();
  ready = true; fireEvent.click(retry);
  expect(await within(dialog).findByRole('link', { name: '信息技术' })).toHaveAttribute('href', '/it-technology');
  expect(within(dialog).queryByRole('link', { name: '文章' })).toBeNull();
});
