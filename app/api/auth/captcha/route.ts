import { NextResponse } from "next/server";
import { createCaptchaChallenge } from "@/lib/captcha";

// 获取图形验证码：创建一条挑战，返回 { id, svg }。
// 本站自研验证码，不依赖任何第三方服务。
export async function GET() {
  try {
    const { id, svg } = await createCaptchaChallenge();
    return NextResponse.json({ id, svg }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    if (msg.includes("Supabase 未配置")) {
      return NextResponse.json({ error: "服务未配置，请联系站长" }, { status: 503 });
    }
    return NextResponse.json({ error: "验证码获取失败，请稍后再试" }, { status: 502 });
  }
}
