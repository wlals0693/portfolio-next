import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { MessageModel } from "@/lib/models";
import {
  text,
  failure,
  databaseRequired,
  jsonBody,
  email,
  sameOrigin,
} from "@/lib/api";
import { limitRequest } from "@/lib/rate-limit";
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    databaseRequired();
    const b = await jsonBody(request);
    const data = {
      name: text(b.name, 40),
      email: email(b.email),
      content: text(b.content, 1000),
    };
    await limitRequest(request, "message");
    await connectDB();
    await MessageModel.create(data);
    return NextResponse.json(
      { message: "메시지가 전달되었습니다. 방문해주셔서 감사합니다!" },
      { status: 201 },
    );
  } catch (e) {
    return failure(e);
  }
}
