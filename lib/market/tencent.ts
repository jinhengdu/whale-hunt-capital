// 腾讯行情单品种快照：给 /api/history 补昨收用。
// 字段布局与 app/api/ashares/route.ts 里的腾讯解析完全一致（两处独立来源核对过）：
//   qt.gtimg.cn/q=<sh/sz 代码> 返回 GBK 文本 v_代码="..."，~ 分隔；
//   [3]现价 [4]昨收 [5]今开 [30]行情时间 [33]最高 [34]最低 [36]成交量（手）[37]成交额（万元）。
// 本模块只取现价与昨收两个字段；若腾讯布局有变，两处须同步改。
// 拿不到或字段非法返回 null，调用方不得用开盘价等其他值冒充昨收。

function decodeGb(text: ArrayBuffer): string {
  try {
    return new TextDecoder("gbk").decode(text);
  } catch {
    return new TextDecoder().decode(text);
  }
}

export async function fetchTencentQuote(
  code: string,
): Promise<{ price: number; prevClose: number } | null> {
  try {
    const r = await fetch(`https://qt.gtimg.cn/q=${encodeURIComponent(code)}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
      headers: { "User-Agent": "Mozilla/5.0" },
    });
    if (!r.ok) return null;
    const text = decodeGb(await r.arrayBuffer());
    const m = new RegExp(`v_${code}="([^"]*)"`).exec(text);
    if (!m) return null;
    const f = m[1].split("~");
    if (f.length < 38) return null;
    const price = Number(f[3]);
    const prevClose = Number(f[4]);
    if (!Number.isFinite(price) || price <= 0) return null;
    if (!Number.isFinite(prevClose) || prevClose <= 0) return null;
    return { price, prevClose };
  } catch {
    return null;
  }
}
