import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { connectDB } from "@/lib/db";
import { UserModel } from "@/lib/models";
import {
  text,
  InputError,
  failure,
  jsonBody,
  email as parseEmail,
  sameOrigin,
} from "@/lib/api";
import { limitRequest } from "@/lib/rate-limit";
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const body = await jsonBody(request);
    const name = text(body.name, 40);
    const email = parseEmail(body.email);
    const password = typeof body.password === "string" ? body.password : "";
    if (password.length < 10 || Buffer.byteLength(password) > 72)
      throw new InputError(
        "비밀번호는 10자 이상, UTF-8 기준 72바이트 이하여야 합니다.",
      );
    await limitRequest(request, "register");
    await connectDB();
    await UserModel.init();
    // role 등 요청의 다른 값은 사용하지 않습니다. 모든 가입자는 user입니다.
    await UserModel.create({
      name,
      email,
      passwordHash: await bcrypt.hash(password, 12),
      role: "user",
    });
    return NextResponse.json(
      { message: "가입되었습니다. 로그인해주세요." },
      { status: 201 },
    );
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === 11000
    )
      return NextResponse.json(
        { error: "이미 가입된 이메일입니다." },
        { status: 409 },
      );
    return failure(error);
  }
}
