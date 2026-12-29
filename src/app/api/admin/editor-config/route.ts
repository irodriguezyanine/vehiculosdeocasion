import { cookies } from "next/headers";
import { ADMIN_SESSION_COOKIE_NAME, verifyAdminSessionToken } from "@/lib/admin-session";
import { getEditorConfig, getEditorScopeId, saveEditorConfig } from "@/lib/editor-config";
import { restorePrivateConfigFields, toPublicEditorConfig } from "@/lib/public-data";
import { DEFAULT_EDITOR_CONFIG, type EditorConfig } from "@/types/editor";

async function readAdminSession() {
  const cookieStore = await cookies();
  return verifyAdminSessionToken(cookieStore.get(ADMIN_SESSION_COOKIE_NAME)?.value);
}

export async function GET() {
  const [session, result] = await Promise.all([readAdminSession(), getEditorConfig()]);
  return Response.json({
    ok: true,
    config: session.valid ? result.config : toPublicEditorConfig(result.config),
    persisted: result.persisted,
    scopeId: result.scopeId,
  });
}

export async function PUT(req: Request) {
  const session = await readAdminSession();
  if (!session.valid || !session.email) {
    return Response.json({ ok: false, error: "No autorizado." }, { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as { config?: EditorConfig };
  const stored = await getEditorConfig();
  if (body.config?.publicCopy && !stored.persisted) {
    return Response.json({ ok: false, error: "No se pudo leer lo guardado. Intenta de nuevo." }, { status: 503 });
  }
  const config = restorePrivateConfigFields(body.config ?? DEFAULT_EDITOR_CONFIG, stored.config);
  const result = await saveEditorConfig(config, session.email);
  if (!result.ok) {
    return Response.json({ ok: false, error: result.error }, { status: 400 });
  }
  return Response.json({ ok: true, scopeId: getEditorScopeId() });
}
