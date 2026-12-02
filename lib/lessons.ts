// lib/lessons.ts
// The one place to load lesson content. Built-in lessons live in
// lib/lesson-content.ts; an admin's saved edits (table lesson_overrides)
// replace a lesson's title, XP reward and slides. Every page and route that
// shows or checks a lesson must use these functions, not LESSONS directly,
// or admin edits will not reach students.
import sql from "@/lib/db";
import { LESSONS } from "@/lib/lesson-content";
import { CURRICULUM } from "@/lib/curriculum";
import type { LessonContent, Slide } from "@/lib/lesson-types";
import type { Level } from "@/lib/types";

interface OverrideRow {
  lesson_id: string;
  title:     string;
  xp_reward: number;
  slides:    Slide[];
}

// Lessons in the curriculum without built-in content can still be created
// in the admin editor; this gives them their metadata.
function curriculumBase(lessonId: string): LessonContent | undefined {
  const c = CURRICULUM.flatMap((l) => l.lessons).find((l) => l.id === lessonId);
  if (!c) return undefined;
  return {
    id: c.id, levelId: c.levelId, number: c.number,
    title: c.title, xpReward: c.xpReward, badgeId: c.badgeId, slides: [],
  };
}

/** True for ids the app knows about (built-in or in the curriculum). */
export function isKnownLessonId(lessonId: string): boolean {
  return lessonId in LESSONS || curriculumBase(lessonId) !== undefined;
}

function merge(row: OverrideRow): LessonContent | undefined {
  const base = LESSONS[row.lesson_id] ?? curriculumBase(row.lesson_id);
  if (!base) return undefined;
  return { ...base, title: row.title || base.title, xpReward: Number(row.xp_reward), slides: row.slides };
}

// Before the migration is run the table doesn't exist: fall back to the
// built-in lessons rather than breaking every lesson page.
function isMissingTable(err: unknown) {
  return (err as { code?: string })?.code === "42P01";
}

async function loadOverrides(lessonId?: string): Promise<OverrideRow[]> {
  try {
    const rows = lessonId
      ? await sql`SELECT lesson_id, title, xp_reward, slides FROM lesson_overrides WHERE lesson_id = ${lessonId}`
      : await sql`SELECT lesson_id, title, xp_reward, slides FROM lesson_overrides`;
    return rows as OverrideRow[];
  } catch (err) {
    if (!isMissingTable(err)) console.error("[lessons] could not load admin edits:", err);
    return [];
  }
}

/** A lesson with any admin edits applied, or undefined if it has no content. */
export async function getLesson(lessonId: string): Promise<LessonContent | undefined> {
  const [row] = await loadOverrides(lessonId);
  return (row && merge(row)) ?? LESSONS[lessonId];
}

/** Every lesson that has content, with admin edits applied. */
export async function getAllLessons(): Promise<Record<string, LessonContent>> {
  const all: Record<string, LessonContent> = { ...LESSONS };
  for (const row of await loadOverrides()) {
    const lesson = merge(row);
    if (lesson) all[lesson.id] = lesson;
  }
  return all;
}

/** Ids of lessons that currently have admin edits saved. */
export async function getEditedLessonIds(): Promise<Set<string>> {
  return new Set((await loadOverrides()).map((r) => r.lesson_id));
}

export { isMissingTable };

/**
 * The curriculum with admin-edited titles and XP rewards applied, for lesson
 * lists (admin list, student lesson map, dashboard).
 */
export async function getCurriculum(): Promise<Level[]> {
  const lessons = await getAllLessons();
  return CURRICULUM.map((level) => ({
    ...level,
    lessons: level.lessons.map((l) => {
      const c = lessons[l.id];
      return c ? { ...l, title: c.title, xpReward: c.xpReward } : l;
    }),
  }));
}
