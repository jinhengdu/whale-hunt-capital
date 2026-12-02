import nodemailer, { type Transporter } from "nodemailer";

// 验证码邮件通过站长自己的 Gmail 发出（Gmail SMTP + 应用专用密码）。
// 账号与密码只从环境变量 GMAIL_USER / GMAIL_APP_PASSWORD 读取，绝不写进代码。
let transporter: Transporter | null = null;

function getTransporter(): Transporter {
const user = process.env.GMAIL_USER;
const pass = process.env.GMAIL_APP_PASSWORD;
if (!user ||!pass) {
throw new Error("邮件服务未配置：请设置 GMAIL_USER 与 GMAIL_APP_PASSWORD");
}
if (!transporter) {
transporter = nodemailer.createTransport({
host: "smtp.gmail.com",
port: 465,
secure: true,
auth: { user, pass},
});
}
return transporter;
}

export async function sendVerificationCode(
to: string,
code: string,
purpose: "register" | "reset",
): Promise<void> {
const user = process.env.GMAIL_USER;
const subject =
purpose === "register"? "注册验证码": "重置密码验证码";
const text = `你的验证码是 ${code}，10 分钟内有效。请勿将验证码告诉他人。\n\n猎鲸资本 WHALE HUNT CAPITAL`;
await getTransporter().sendMail({
from: `猎鲸资本 <${user}>`,
to,
subject,
text,
});
}
