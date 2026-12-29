import { lazyPage } from './lib/lazy-page';

// #401: each page is its own chunk; the start page stays in the entry bundle. The app preloads the rest when the browser is idle.
export const Diary = lazyPage(() => import('./diary').then((m) => m.Diary));
export const ExportSection = lazyPage(() =>
  import('./settings-sections').then((m) => m.ExportSection),
);
export const LevelPage = lazyPage(() => import('./level/level-page').then((m) => m.LevelPage));
export const Mandalarts = lazyPage(() => import('./mandalarts').then((m) => m.Mandalarts));
export const MandalartView = lazyPage(() => import('./mandalarts').then((m) => m.MandalartView));
export const MoodStats = lazyPage(() => import('./mood-stats').then((m) => m.MoodStats));
export const FourWeekRoutines = lazyPage(() =>
  import('./period-routines').then((m) => m.FourWeekRoutines),
);
export const WeeklyRoutines = lazyPage(() =>
  import('./period-routines').then((m) => m.WeeklyRoutines),
);
export const Plans = lazyPage(() => import('./plans').then((m) => m.Plans));
export const ProjectLinks = lazyPage(() =>
  import('./settings-sections').then((m) => m.ProjectLinks),
);
export const Records = lazyPage(() => import('./records').then((m) => m.Records));
export const ReminderSection = lazyPage(() =>
  import('./settings-sections').then((m) => m.ReminderSection),
);
export const DailyRoutines = lazyPage(() => import('./routines').then((m) => m.DailyRoutines));
export const Stats = lazyPage(() => import('./stats').then((m) => m.Stats));
export const TwelveWeek = lazyPage(() => import('./twelve-week').then((m) => m.TwelveWeek));
export const WeeklyReview = lazyPage(() => import('./weekly-review').then((m) => m.WeeklyReview));

const all = [
  Diary,
  ExportSection,
  LevelPage,
  Mandalarts,
  MandalartView,
  MoodStats,
  FourWeekRoutines,
  WeeklyRoutines,
  Plans,
  ProjectLinks,
  Records,
  ReminderSection,
  DailyRoutines,
  Stats,
  TwelveWeek,
  WeeklyReview,
];

/** Loads every page chunk; a failure is ignored here because the page itself retries when it is opened. */
export const preloadPages = () => Promise.allSettled(all.map((page) => page.preload()));
