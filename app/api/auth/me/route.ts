import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";

// 查询当前登录状态：返回当前会话对应的账号，未登录返回 user: null。
export async function GET() {
  try {
    const user = await getSessionUser();
    return NextResponse.json({ user: user ?? null });
  } catch {
    return NextResponse.json({ user: null });
  }
}
