// app/api/admin/lessons/route.ts
// Saves (POST) or discards (DELETE) an admin's edits to a lesson. The whole
// lesson is stored as one row in lesson_overrides; lib/lessons.ts applies it
// everywhere the lesson is shown or checked.
import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import sql from "@/lib/db";
import { isAdmin } from "@/lib/admin-auth";
import { isKnownLessonId, isMissingTable } from "@/lib/lessons";
import type { Slide, SlideType } from "@/lib/lesson-types";

const SLIDE_TYPES: SlideType[] = ["overview", "explanation", "video", "mcq", "completion"];
const MAX_BYTES = 500_000;

const MIGRATION_HINT =
  "The lesson_overrides table is missing. Run migrations/lesson-overrides.sql in the Neon SQL editor, then save again.";

// Returns a message for the admin, or null if the slides are usable.
function checkSlides(slides: unknown): string | null {
  if (!Array.isArray(slides) || slides.length === 0) return "A lesson needs at least one slide.";
  if (slides.length > 100) return "A lesson can have at most 100 slides.";
  const ids = new Set<string>();
  for (const [i, s] of slides.entries()) {
    const n = i + 1;
    if (!s || typeof s !== "object") return `Slide ${n} is invalid.`;
    const { id, type } = s as { id?: unknown; type?: unknown };
    if (typeof id !== "string" || !id.trim()) return `Slide ${n} has no id.`;
    if (ids.has(id)) return `Two slides share the id "${id}".`;
    ids.add(id);
    if (!SLIDE_TYPES.includes(type as SlideType)) return `Slide ${n} has an unknown type.`;
    if (type === "mcq") {
      const opts = (s as { options?: unknown }).options;
      if (!Array.isArray(opts) || opts.length < 2) return `Question on slide ${n} needs at least two options.`;
      const optIds = new Set(opts.map((o) => (o as { id?: unknown })?.id));
      if (optIds.size !== opts.length || [...optIds].some((x) => typeof x !== "string" || !x)) {
        return `Options on slide ${n} need unique ids.`;
      }
      if (!opts.some((o) => (o as { isCorrect?: unknown })?.isCorrect === true)) {
        return `Question on slide ${n} needs a correct answer.`;
      }
    }
  }
  return null;
}

async function adminId(): Promise<string | null> {
  const { userId } = await auth();
  return userId && (await isAdmin()) ? userId : null;
}

export async function POST(request: Request) {
  try {
    const userId = await adminId();
    if (!userId) return NextResponse.json({ error: "Admins only. Please sign in again." }, { status: 403 });

    const { lessonId, title, xpReward, slides } = await request.json();
    if (typeof lessonId !== "string" || !isKnownLessonId(lessonId)) {
      return NextResponse.json({ error: "Unknown lesson id." }, { status: 400 });
    }
    if (typeof title !== "string" || !title.trim()) {
      return NextResponse.json({ error: "The lesson needs a title." }, { status: 400 });
    }
    const xp = Number(xpReward);
    if (!Number.isInteger(xp) || xp < 0 || xp > 10_000) {
      return NextResponse.json({ error: "XP reward must be a whole number." }, { status: 400 });
    }
    const problem = checkSlides(slides);
    if (problem) return NextResponse.json({ error: problem }, { status: 400 });

    // Order always follows position in the list.
    const ordered = (slides as Slide[]).map((s, i) => ({ ...s, order: i + 1 }));
    const json = JSON.stringify(ordered);
    if (json.length > MAX_BYTES) {
      return NextResponse.json({ error: "This lesson is too large to save." }, { status: 400 });
    }

    await sql`
      INSERT INTO lesson_overrides (lesson_id, title, xp_reward, slides, updated_by, updated_at)
      VALUES (${lessonId}, ${title.trim()}, ${xp}, ${json}::jsonb, ${userId}, NOW())
      ON CONFLICT (lesson_id) DO UPDATE SET
        title      = EXCLUDED.title,
        xp_reward  = EXCLUDED.xp_reward,
        slides     = EXCLUDED.slides,
        updated_by = EXCLUDED.updated_by,
        updated_at = NOW()
    `;

    return NextResponse.json({ success: true, slidesSaved: ordered.length });
  } catch (err) {
    if (isMissingTable(err)) return NextResponse.json({ error: MIGRATION_HINT }, { status: 500 });
    console.error("[admin/lessons] save error:", err);
    return NextResponse.json({ error: "Server error while saving. Please try again." }, { status: 500 });
  }
}

// Discard the edits and go back to the built-in lesson content.
export async function DELETE(request: Request) {
  try {
    if (!(await adminId())) return NextResponse.json({ error: "Admins only." }, { status: 403 });
    const lessonId = new URL(request.url).searchParams.get("lessonId");
    if (!lessonId) return NextResponse.json({ error: "Missing lesson id." }, { status: 400 });
    await sql`DELETE FROM lesson_overrides WHERE lesson_id = ${lessonId}`;
    return NextResponse.json({ success: true });
  } catch (err) {
    if (isMissingTable(err)) return NextResponse.json({ success: true });
    console.error("[admin/lessons] reset error:", err);
    return NextResponse.json({ error: "Server error. Please try again." }, { status: 500 });
  }
}
