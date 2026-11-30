import { connection, type NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { db, listChats } from "@/lib/db";
import { createTask, listStages, listTasks, listTypes, type TaskInput } from "@/lib/tasks";
import { listUsers } from "@/lib/users";

// Tableau des tâches + de quoi remplir les menus (étapes, types, équipe, contacts, opportunités).
export async function GET() {
  await connection();
  const me = await currentUser();
  let deals: { id: number; title: string }[] = [];
  try {
    deals = db.prepare(`SELECT id, title FROM deals ORDER BY updated_at DESC LIMIT 500`).all() as typeof deals;
  } catch {
    deals = [];
  }
  return Response.json({
    me: me ? { id: me.id, name: me.name } : null,
    tasks: listTasks(me?.id ?? null),
    stages: listStages(),
    types: listTypes(),
    users: listUsers().map((u) => ({ id: u.id, name: u.name, avatar: u.avatar })),
    contacts: listChats()
      .filter((c) => !c.spam)
      .slice(0, 1000)
      .map((c) => ({ jid: c.jid, name: c.customName ?? c.name ?? (c.phone ? `+${c.phone}` : "Contact"), channel: c.channel })),
    deals,
  });
}

export async function POST(req: NextRequest) {
  const me = await currentUser();
  const b = (await req.json().catch(() => ({}))) as TaskInput & { title?: string };
  try {
    return Response.json({ task: createTask({ ...b, title: b.title ?? "" }, { source: "manual", userId: me?.id ?? null }) });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Création impossible" }, { status: 400 });
  }
}
