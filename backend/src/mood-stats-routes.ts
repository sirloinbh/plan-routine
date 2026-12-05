import { Router } from 'express';
import type { Pool } from 'pg';

import { type DayRow, listDayTallies, listDiaryScores, type ScoreRow } from './data/mood-stats.js';
import { addDays, weekStart } from './periods.js';

// Twelve weeks (Sunday to Saturday, as on the stats page), the current one included.
export const moodWeeks = 12;

export type MoodWeek = {
  start: string;
  end: string;
  /** Daily routines checked and expected over the week's days up to today, as on the stats page: skipped ones are left out (#262), and today counts only the routines already done (#294). */
  checked: number;
  total: number;
  /** Average score to one decimal, or null when no day of the week has one. */
  mood: number | null;
  energy: number | null;
  moodDays: number;
  energyDays: number;
};

const average = (values: number[]) =>
  values.length === 0
    ? null
    : Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 10) / 10;

/** Puts per-day tallies and scores into weeks, oldest first. */
export function buildMoodWeeks(today: string, days: DayRow[], scores: ScoreRow[]): MoodWeek[] {
  const first = addDays(weekStart(today), -7 * (moodWeeks - 1));
  return Array.from({ length: moodWeeks }, (_, index) => {
    const start = addDays(first, 7 * index);
    const end = addDays(start, 6);
    const inWeek = (date: string) => date >= start && date <= end;
    const weekDays = days.filter((day) => inWeek(day.date));
    const weekScores = scores.filter((score) => inWeek(score.date));
    const moods = weekScores.flatMap((score) => (score.mood === null ? [] : [score.mood]));
    const energies = weekScores.flatMap((score) => (score.energy === null ? [] : [score.energy]));
    return {
      start,
      end,
      checked: weekDays.reduce((sum, day) => sum + day.checked, 0),
      total: weekDays.reduce((sum, day) => sum + day.total, 0),
      mood: average(moods),
      energy: average(energies),
      moodDays: moods.length,
      energyDays: energies.length,
    };
  });
}

export function moodStatsRoutes(pool: Pool, today: () => string) {
  const router = Router();

  // Read-only. Weekly averages of the diary scores next to the daily routine completion of the same
  // weeks, so mood can be compared with practice (no correlation number).
  router.get('/', async (_req, res) => {
    const current = today();
    const first = addDays(weekStart(current), -7 * (moodWeeks - 1));
    const [days, scores] = await Promise.all([
      listDayTallies(pool, first, current),
      listDiaryScores(pool, first, current),
    ]);
    res.json({ today: current, weeks: buildMoodWeeks(current, days, scores) });
  });

  return router;
}
