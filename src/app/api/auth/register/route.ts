import { hash } from "bcryptjs";
import { database } from "@/lib/db";
import { createSession } from "@/lib/session";
import { jsonError, jsonObject, passwordValid, usernameValid } from "@/lib/validation";
export const runtime = "nodejs";
export async function POST(request: Request) {
  try {
    const body = await jsonObject(request);
    if (!body) return jsonError("Expected a JSON object.");
    if (!usernameValid(body.username) || !passwordValid(body.password)) {
      return jsonError("Username must be 3–24 letters, digits or underscores; password at least 12 characters and at most 72 UTF-8 bytes.");
    }
    if (body.ageConfirmed !== true) return jsonError("Registration is currently for ages 13+.");
    const username = body.username.toLowerCase();
    const sql = database();
    const passwordHash = await hash(body.password, 12);
    const rows = await sql`INSERT INTO zm_users (username, display_name, password_hash)
      VALUES (${username}, ${username}, ${passwordHash})
      ON CONFLICT (username) DO NOTHING
      RETURNING id, username, display_name, created_at`;
    if (!rows.length) return jsonError("Username already taken.", 409);
    await createSession(rows[0].id as string);
    return Response.json({ user: rows[0] }, { status: 201 });
  } catch (error) {
    console.error("Register failed");
    return jsonError("Could not register. Check server configuration.", 503);
  }
}
