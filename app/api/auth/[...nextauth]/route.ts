import { handlers } from "@/auth";
import { NextRequest, NextResponse } from "next/server";
import { enforceLimit, clientAddress, limits } from "@/lib/rate-limit";
import {
  limitedText,
  object,
  email,
  text,
  failure,
  sameOrigin,
} from "@/lib/api";
export const GET = handlers.GET;
export async function POST(request: NextRequest) {
  if (!new URL(request.url).pathname.endsWith("/callback/credentials"))
    return handlers.POST(request);
  try {
    sameOrigin(request);
    const raw = await limitedText(request.clone(), 8192);
    const contentType = request.headers.get("content-type") || "";
    let body: Record<string, unknown>;
    if (contentType.startsWith("application/x-www-form-urlencoded"))
      body = Object.fromEntries(new URLSearchParams(raw));
    else if (contentType.startsWith("application/json"))
      body = object(JSON.parse(raw));
    else
      return NextResponse.json(
        { url: new URL("/login?error=CredentialsSignin", request.url).href },
        { status: 415 },
      );
    const identifier = email(body.email);
    text(body.password, 72);
    // Auth.js 처리 전에 검사해 실제 로그인 POST를 직접 호출해도 제한됩니다.
    await enforceLimit(
      "login-ip",
      clientAddress(request),
      limits.loginIp.max,
      limits.loginIp.windowMs,
    );
    await enforceLimit(
      "login",
      identifier,
      limits.login.max,
      limits.login.windowMs,
    );
    return handlers.POST(request);
  } catch (error) {
    const response = failure(error);
    const data = await response.json();
    const target = new URL("/login", request.url);
    target.searchParams.set(
      "error",
      response.status === 429 ? "RateLimited" : "CredentialsSignin",
    );
    if (data.retryAfterSeconds)
      target.searchParams.set("code", `retry_${data.retryAfterSeconds}`);
    // next-auth/react signIn(redirect:false)가 기대하는 응답 형태를 유지합니다.
    return NextResponse.json(
      { ...data, url: target.href },
      { status: response.status, headers: response.headers },
    );
  }
}
