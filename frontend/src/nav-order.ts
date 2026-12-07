import type { NavItem } from './components/layout/nav-item';

// #409 How the pages are grouped and which four stay as phone tabs (the components are in main-nav.tsx).

export type NavGroup = { heading: string; items: NavItem[] };

/** The four tabs that stay at the bottom of a phone, by page path. */
export const tabPaths = ['/today', '/weekly', '/twelve-week', '/records'] as const;

/**
 * Every page once: the groups in order, then the pages that belong to none (Settings). Each grouped page carries its
 * group's heading as `group`, so the sidebar shows Do, Plan and Review as headings.
 */
export function navOrder(groups: NavGroup[], others: NavItem[]) {
  return [
    ...groups.flatMap((group) => group.items.map((item) => ({ ...item, group: group.heading }))),
    ...others,
  ];
}

/** The tab bar's items: the four tabs first (the bar shows four and a More button), then the rest. */
export function tabItems(all: NavItem[]) {
  const tabs = tabPaths.flatMap((path) => all.filter((item) => item.to === path));
  return [...tabs, ...all.filter((item) => !tabPaths.some((path) => path === item.to))];
}
