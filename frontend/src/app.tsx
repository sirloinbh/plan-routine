import { QueryClientProvider } from '@tanstack/react-query';
import {
  CalendarCheck,
  CalendarClock,
  ChartNoAxesColumn,
  ClipboardCheck,
  Flag,
  Grid2x2,
  History,
  ListChecks,
  Milestone,
  Target,
} from 'lucide-react';
import { type ReactNode, Suspense, useEffect, useRef, useState } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router';

import { AppShell, type NavItem } from './components/layout/app-shell';
import { Button } from './components/ui/button';
import { Skeleton } from './components/ui/skeleton';
import { Toaster } from './components/ui/sonner';
import { DailyChecklist } from './daily-checklist';
import { FirstRunGuide } from './first-run-guide';
import { GuardedNavigation } from './guarded-navigation';
import { type Health, healthText } from './health';
import { CalendarIcon, DayLogIcon, SettingsIcon } from './lib/icons';
import { createQueryClient } from './lib/query';
import { PhoneNav } from './main-nav';
import { type NavGroup, navOrder } from './nav-order';
import { LastPage, pageHeadingId, usePageArrival } from './page-arrival';
import { PageErrorBoundary } from './page-error-boundary';
import {
  DailyRoutines,
  Diary,
  ExportSection,
  FourWeekRoutines,
  LevelPage,
  Mandalarts,
  MandalartView,
  MoodStats,
  Plans,
  preloadPages,
  ProjectLinks,
  Records,
  ReminderSection,
  Stats,
  TwelveWeek,
  WeeklyReview,
  WeeklyRoutines,
} from './pages';
import { FourWeekDue, TwelveWeekDue, WeeklyDue } from './period-due';
import { searchContent } from './search-content';
import { AccountActions, SignInGate } from './sign-in';

// Every page URL lives here (central docs/directory-rules.md).
const pages = {
  home: '/',
  today: '/today',
  diary: '/diary',
  routines: '/routines',
  weekly: '/weekly',
  fourWeek: '/four-week',
  twelveWeek: '/twelve-week',
  mandalarts: '/mandalarts',
  plans: '/plans',
  records: '/records',
  stats: '/stats',
  review: '/review',
  level: '/level',
  settings: '/settings',
} as const;

// #392: the Level menu's goal in plain words; the goal values are entered on the page.
const levelGoal = 'Routines and habits';

// Main menu (LNB) items in groups (#409, project-standards#1128, plan-routine#328).
const doPages: NavItem[] = [
  { to: pages.today, label: 'Today', icon: CalendarCheck },
  { to: pages.diary, label: 'Diary', icon: DayLogIcon },
  { to: pages.routines, label: 'Daily routines', icon: ListChecks },
  { to: pages.weekly, label: 'Weekly routines', icon: CalendarIcon },
  { to: pages.fourWeek, label: '4-week routines', icon: CalendarClock },
];
const planPages: NavItem[] = [
  { to: pages.plans, label: 'Plans', icon: Flag },
  { to: pages.twelveWeek, label: '12-week routines', icon: Target },
  { to: pages.mandalarts, label: 'Mandalart', icon: Grid2x2 },
];
const reviewPages: NavItem[] = [
  { to: pages.records, label: 'Records', icon: History },
  { to: pages.review, label: 'Weekly review', icon: ClipboardCheck },
  { to: pages.stats, label: 'Completion rates', icon: ChartNoAxesColumn },
  { to: pages.level, label: 'Level', icon: Milestone },
];
const otherPages: NavItem[] = [{ to: pages.settings, label: 'Settings', icon: SettingsIcon }];
// #409 Do, Plan and Review: the phone's More sheet shows these headings; the sidebar lists the pages in this order.
const navGroups: NavGroup[] = [
  { heading: 'Do', items: doPages },
  { heading: 'Plan', items: planPages },
  { heading: 'Review', items: reviewPages },
];
const nav = navOrder(navGroups, otherPages);

function useHealth() {
  const [health, setHealth] = useState<Health>({ state: 'loading' });
  useEffect(() => {
    fetch('/api/health')
      .then(async (response) => {
        const data = (await response.json()) as { today?: string; error?: string };
        setHealth(
          response.ok && data.today
            ? { state: 'ok', today: data.today }
            : { state: 'error', message: data.error ?? 'Cannot check the server status' },
        );
      })
      .catch(() => setHealth({ state: 'error', message: 'Cannot reach the server' }));
  }, []);
  return health;
}

function Page({
  title,
  description,
  health,
  children,
}: {
  title: string;
  description?: string;
  health: Health;
  children: ReactNode;
}) {
  usePageArrival(title);
  return (
    <section aria-labelledby={pageHeadingId} className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        {/* The top bar is sticky, so the heading keeps a margin when the focus scrolls to it. */}
        <h1 id={pageHeadingId} tabIndex={-1} className="scroll-mt-20 outline-none">
          {title}
        </h1>
        {description ? <p className="text-body text-muted-foreground">{description}</p> : null}
        {health.state === 'error' ? (
          <p role="alert" className="text-body-sm text-destructive">
            {healthText(health)}
          </p>
        ) : (
          <p role="status" className="text-caption text-muted-foreground">
            {healthText(health)}
          </p>
        )}
      </header>
      {children}
    </section>
  );
}

// LevelPage renders its own page header.
function Level() {
  usePageArrival('Level');
  return <LevelPage goal={levelGoal} />;
}

export function App() {
  const health = useHealth();
  // Fetch the other pages' chunks once the first screen has settled.
  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((run: () => void) => window.setTimeout(run, 2000));
    idle(() => void preloadPages());
  }, []);
  // One client for the life of the app, so screens share loads and cached answers.
  const [queryClient] = useState(() => createQueryClient());
  const lastPage = useRef<string | null>(null);
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <GuardedNavigation>
          <SignInGate>
            <FirstRunGuide>
              <AppShell
                appName="Plan · Practice · Routine · Feedback"
                nav={nav}
                navigation="bottom-tabs"
                actions={<AccountActions />}
                searchContent={searchContent}
              >
                <PageErrorBoundary>
                  <LastPage value={lastPage}>
                    <Suspense
                      fallback={
                        <div role="status" aria-label="Loading the page">
                          <Skeleton className="h-40 w-full" />
                        </div>
                      }
                    >
                      <Routes>
                        {/* Today is the first screen: opening the app lands on the checklist. */}
                        <Route path={pages.home} element={<Navigate to={pages.today} replace />} />
                        <Route
                          path={pages.today}
                          element={
                            <Page title="Today" health={health}>
                              <DailyChecklist />
                              <WeeklyDue />
                              <FourWeekDue />
                              <TwelveWeekDue />
                              <Button asChild variant="outline" className="self-start">
                                <Link to={pages.diary}>Write today's diary</Link>
                              </Button>
                            </Page>
                          }
                        />
                        <Route
                          path={pages.diary}
                          element={
                            <Page title="Diary" health={health}>
                              <Diary />
                            </Page>
                          }
                        />
                        <Route
                          path={pages.routines}
                          element={
                            <Page title="Daily routines" health={health}>
                              <DailyRoutines />
                            </Page>
                          }
                        />
                        <Route
                          path={pages.weekly}
                          element={
                            <Page title="Weekly routines" health={health}>
                              <WeeklyRoutines />
                            </Page>
                          }
                        />
                        <Route
                          path={pages.fourWeek}
                          element={
                            <Page title="4-week routines" health={health}>
                              <FourWeekRoutines />
                            </Page>
                          }
                        />
                        <Route
                          path={pages.twelveWeek}
                          element={
                            <Page title="12-week routines" health={health}>
                              <TwelveWeek />
                            </Page>
                          }
                        />
                        <Route
                          path={pages.mandalarts}
                          element={
                            <Page title="Mandalart" health={health}>
                              <Mandalarts />
                            </Page>
                          }
                        />
                        <Route
                          path={`${pages.mandalarts}/:id`}
                          element={
                            <Page title="Mandalart" health={health}>
                              <MandalartView />
                            </Page>
                          }
                        />
                        <Route
                          path={pages.plans}
                          element={
                            <Page title="Plans" health={health}>
                              <Plans />
                            </Page>
                          }
                        />
                        <Route
                          path={pages.records}
                          element={
                            <Page title="Records" health={health}>
                              <Records />
                            </Page>
                          }
                        />
                        <Route
                          path={pages.stats}
                          element={
                            <Page title="Completion rates" health={health}>
                              <div className="flex flex-col gap-6">
                                <Stats />
                                <MoodStats />
                              </div>
                            </Page>
                          }
                        />
                        <Route
                          path={pages.review}
                          element={
                            <Page title="Weekly review" health={health}>
                              <WeeklyReview />
                            </Page>
                          }
                        />
                        <Route path={pages.level} element={<Level />} />
                        <Route
                          path={pages.settings}
                          element={
                            <Page title="Settings" health={health}>
                              <div className="flex flex-col gap-6">
                                <ProjectLinks />
                                <ReminderSection />
                                <ExportSection />
                              </div>
                            </Page>
                          }
                        />
                        <Route path="*" element={<Navigate to={pages.today} replace />} />
                      </Routes>
                    </Suspense>
                  </LastPage>
                </PageErrorBoundary>
              </AppShell>
            </FirstRunGuide>
            <PhoneNav groups={navGroups} others={otherPages} />
            <Toaster />
          </SignInGate>
        </GuardedNavigation>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
