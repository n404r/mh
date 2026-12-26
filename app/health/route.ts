import { db } from "../../db";
export async function GET() {
  await db`select 1 from plans limit 1`;
  return Response.json({ ok: true });
}
