import { randomUUID } from "node:crypto";
import { requireUser } from "./auth";
import { and, desc, eq } from "drizzle-orm";
import { requireSpaceMember, requireNoteAccess } from "./access";
import { db } from "./db";
import { projectFiles } from "./db/schema";
import { attachmentIdPattern, containsAttachment, inspectAttachment, PACKAGE_LIMIT, type AttachmentKind } from "./attachment-input";
import { readAttachmentFile, removeAttachmentFile, uploadDirectory, writeAttachmentFile } from "./attachment-storage";
import { storageEndpoint } from "./storage-endpoint";
import { signStorageTicket } from "./storage-ticket";
import { findSharedNote } from "./shares";
import { isOwnOrigin } from "./request-origin";

export async function listProjectPackages(spaceId: string, page = 1) {
  await requireSpaceMember(spaceId);
  const pageSize = 100;
  const currentPage = Number.isSafeInteger(page) && page > 0 && Number.isSafeInteger((page - 1) * pageSize) ? page : 1;
  const rows = await db.select().from(projectFiles).where(and(eq(projectFiles.spaceId, spaceId), eq(projectFiles.kind, "package"))).orderBy(desc(projectFiles.createdAt), desc(projectFiles.id)).limit(pageSize + 1).offset((currentPage - 1) * pageSize);
  return { files: rows.slice(0, pageSize), hasNext: rows.length > pageSize, page: currentPage };
}

export async function uploadAttachment(request: Request, targetId: string, kind: AttachmentKind) {
  if (!attachmentIdPattern.test(targetId)) return Response.json({ error: "접근할 수 없습니다." }, { status: 404 });
  if (kind !== "package") return Response.json({ error: "지원하지 않는 파일입니다." }, { status: 400 });
  const access = await requireSpaceMember(targetId);
  if (request.headers.get("origin") && !isOwnOrigin(request)) return Response.json({ error: "이 화면에서 다시 올려 주세요." }, { status: 403 });
  try { uploadDirectory(); } catch { return Response.json({ error: "파일 저장소가 연결되지 않았어요. 관리자에게 문의해 주세요." }, { status: 503 }); }
  const max = PACKAGE_LIMIT + 65536;
  const length = Number(request.headers.get("content-length"));
  if (length > max) return Response.json({ error: "파일이 너무 큽니다." }, { status: 413 });
  if (!request.body || !request.headers.get("content-type")?.startsWith("multipart/form-data;")) return Response.json({ error: "파일을 선택해 주세요." }, { status: 400 });
  let form: FormData;
  try {
    let count = 0;
    const bounded = request.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({ transform(chunk, controller) {
      count += chunk.byteLength;
      if (count > max) throw new Error("파일이 너무 큽니다.");
      controller.enqueue(chunk);
    } }));
    form = await new Request(request.url, { method: "POST", headers: request.headers, body: bounded, duplex: "half" } as RequestInit & { duplex: string }).formData();
  } catch { return Response.json({ error: "파일 크기와 형식을 확인하고 다시 올려 주세요." }, { status: 400 }); }
  const file = form.get("file");
  if (!(file instanceof File)) return Response.json({ error: "파일을 선택해 주세요." }, { status: 400 });
  const versionLabel = String(form.get("version") ?? "").trim();
  const description = String(form.get("description") ?? "").trim();
  if (versionLabel.length > 60 || description.length > 1000) return Response.json({ error: "버전은 60자, 설명은 1,000자까지 입력해 주세요." }, { status: 400 });
  const bytes = new Uint8Array(await file.arrayBuffer());
  let metadata: ReturnType<typeof inspectAttachment>;
  try { metadata = inspectAttachment(file.name, bytes, kind); }
  catch (error) { return Response.json({ error: error instanceof Error ? error.message : "파일을 확인해 주세요." }, { status: 400 }); }
  const id = randomUUID();
  let stored = false;
  try {
    await writeAttachmentFile(id, bytes); stored = true;
    await db.insert(projectFiles).values({ id, spaceId: access.space.id, noteId: null, kind, ...metadata, versionLabel, description, uploadedBy: access.userId });
    return Response.json({ id, url: `/api/attachments/${id}`, ...metadata }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch {
    if (stored) await removeAttachmentFile(id).catch(() => {});
    return Response.json({ error: "파일을 저장하지 못했어요. 잠시 후 다시 시도해 주세요." }, { status: 503 });
  }
}

export async function downloadAttachment(request: Request, id: string) {
  const missing = () => new Response("접근할 수 없습니다.", { status: 404, headers: { "Cache-Control": "no-store" } });
  if (!attachmentIdPattern.test(id)) return missing();
  // 공유 링크로 읽는 사람은 로그인하지 않는다. 링크가 살아 있고 그 노트 본문에 지금 들어 있는 사진만 보여 준다.
  const shareToken = new URL(request.url).searchParams.get("share");
  const shared = shareToken ? await findSharedNote(shareToken) : null;
  if (shareToken && (!shared || !containsAttachment(shared.content, id))) return missing();
  const userId = shared ? shared.createdBy : (await requireUser()).id;
  const [file] = await db.select().from(projectFiles).where(eq(projectFiles.id, id)).limit(1);
  if (!file) return missing();
  if (file.kind !== "image" || !file.noteId) return missing();
  if (shared) { if (file.noteId !== shared.noteId) return missing(); }
  else await requireNoteAccess(file.noteId);
  const endpoint = await storageEndpoint();
  if (endpoint) {
    const ticket = signStorageTicket({ action: "download", kind: "image", noteId: file.noteId!, id, spaceId: file.spaceId, userId, expires: Date.now() + 120000 });
    return new Response(null, { status: 302, headers: { Location: endpoint + "/files?ticket=" + encodeURIComponent(ticket), "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" } });
  }
  if (process.env.VERCEL) return new Response("파일 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.", { status: 503, headers: { "Cache-Control": "no-store" } });
  let bytes: Buffer;
  try { bytes = await readAttachmentFile(id); } catch { return missing(); }
  if (bytes.length !== file.size) return missing();
  const headers = new Headers({ "Content-Type": file.mime, "Content-Length": String(bytes.length), "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "Content-Security-Policy": "default-src 'none'; sandbox", "Content-Disposition": `${file.kind === "image" ? "inline" : "attachment"}; filename="download"; filename*=UTF-8''${encodeURIComponent(file.name).replaceAll("'", "%27")}` });
  return new Response(new Uint8Array(bytes), { headers });
}
