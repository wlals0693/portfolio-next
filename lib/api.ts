import { NextResponse } from "next/server";
import { hasDatabase } from "./db";
import { InputError, object } from "./validation";
export { InputError, text, url, choice, email, object } from "./validation";
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public retryAfterSeconds?: number,
  ) {
    super(message);
  }
}
export async function limitedText(request: Request, maxBytes = 32768) {
  const reader = request.body?.getReader();
  if (!reader) return "";
  let size = 0;
  const parts: Uint8Array[] = [];
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new HttpError(413, "요청 내용이 너무 큽니다.");
      }
      parts.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(parts).toString("utf8");
}
export async function jsonBody(request: Request) {
  if (
    !request.headers
      .get("content-type")
      ?.toLowerCase()
      .startsWith("application/json")
  )
    throw new HttpError(415, "JSON 형식으로 요청해주세요.");
  return object(JSON.parse(await limitedText(request)));
}
export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin)
    throw new HttpError(403, "허용되지 않은 요청입니다.");
}
export function databaseRequired() {
  if (!hasDatabase()) throw new Error("DB_NOT_CONFIGURED");
}
export function failure(error: unknown) {
  const headers: Record<string, string> = { "Cache-Control": "no-store" };
  if (error instanceof HttpError) {
    if (error.retryAfterSeconds)
      headers["Retry-After"] = String(error.retryAfterSeconds);
    return NextResponse.json(
      {
        error: error.message,
        ...(error.retryAfterSeconds
          ? { retryAfterSeconds: error.retryAfterSeconds }
          : {}),
      },
      { status: error.status, headers },
    );
  }
  if (error instanceof SyntaxError || error instanceof InputError)
    return NextResponse.json(
      {
        error:
          error instanceof InputError
            ? error.message
            : "요청 형식이 올바르지 않습니다.",
      },
      { status: 400, headers },
    );
  return NextResponse.json(
    {
      error:
        error instanceof Error && error.message === "DB_NOT_CONFIGURED"
          ? "MongoDB 연결 설정이 필요합니다. 관리자에게 문의해주세요."
          : "요청을 처리하지 못했습니다. 잠시 후 다시 시도해주세요.",
    },
    { status: 503, headers },
  );
}
