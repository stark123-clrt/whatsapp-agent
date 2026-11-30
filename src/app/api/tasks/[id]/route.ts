import type { NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { deleteTask, updateTask } from "@/lib/db";
import { updateTaskFull, type TaskInput } from "@/lib/tasks";

// Coche / décoche une tâche (panneau de discussion).
export async function PATCH(req: NextRequest, ctx: RouteContext<"/api/tasks/[id]">) {
  const id = Number((await ctx.params).id);
  const { done } = (await req.json().catch(() => ({}))) as { done?: boolean };
  if (!Number.isInteger(id) || typeof done !== "boolean") return Response.json({ error: "Requête invalide" }, { status: 400 });
  updateTask(id, done);
  return Response.json({ ok: true });
}

// Modifie une tâche (tableau des tâches) : titre, étape, type, priorité, échéance, liens, tags, notes.
export async function PUT(req: NextRequest, ctx: RouteContext<"/api/tasks/[id]">) {
  const id = Number((await ctx.params).id);
  const me = await currentUser();
  try {
    return Response.json({ task: updateTaskFull(id, (await req.json().catch(() => ({}))) as TaskInput, me?.id ?? null) });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Modification impossible" }, { status: 400 });
  }
}

// Supprime une tâche.
export async function DELETE(_req: NextRequest, ctx: RouteContext<"/api/tasks/[id]">) {
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id)) return Response.json({ error: "Requête invalide" }, { status: 400 });
  deleteTask(id);
  return Response.json({ ok: true });
}
