import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { MessageModel } from "@/lib/models";
import { databaseRequired, failure, jsonBody, InputError } from "@/lib/api";
import { requireAdmin } from "@/lib/permissions";

export async function POST(request: Request) {
  try {
    await requireAdmin(request);
    const body = await jsonBody(request);
    if (
      body.page !== undefined &&
      (!Number.isSafeInteger(body.page) ||
        typeof body.page !== "number" ||
        body.page < 1 ||
        body.page > 100000)
    )
      throw new InputError("페이지 번호를 확인해주세요.");
    databaseRequired();
    await connectDB();
    const page =
      typeof body.page === "number" &&
      Number.isSafeInteger(body.page) &&
      body.page > 0
        ? Math.min(body.page, 100000)
        : 1;
    const limit = 20;
    const [docs, total] = await Promise.all([
      MessageModel.find()
        .select("name email content createdAt")
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      MessageModel.countDocuments(),
    ]);
    return NextResponse.json(
      {
        messages: docs.map((doc) => ({
          id: String(doc._id),
          name: doc.name,
          email: doc.email,
          content: doc.content,
          createdAt: new Date(doc.createdAt).toISOString(),
        })),
        page,
        total,
        pages: Math.max(1, Math.ceil(total / limit)),
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return failure(error);
  }
}
