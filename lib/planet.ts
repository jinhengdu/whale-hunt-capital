// 星球讨论区：发帖屏蔽词表（可配置：按需增删）。
// 命中任一词即拒绝发帖；按分组返回类别，方便给用户明确的修改提示。
// 注意：此处只放词表本身，不放任何密钥或账号信息。

export const BLOCKED_WORDS: { category: string; words: string[] }[] = [
  {
    category: "涉政敏感",
    words: [
      "颠覆", "煽动", "政变", "六四", "法轮功", "疆独", "藏独", "台独",
      "港独", "反党", "反共", "颜色革命", "境外势力", "游行示威", "暴动",
    ],
  },
  {
    category: "色情低俗",
    words: ["色情", "裸聊", "约炮", "援交", "成人视频", "性爱", "裸体", "做爱"],
  },
  {
    category: "暴力血腥",
    words: ["杀人", "爆炸", "炸弹", "恐怖袭击", "自杀", "跳楼", "枪支", "砍人"],
  },
  {
    category: "辱骂攻击",
    words: ["傻逼", "蠢货", "白痴", "脑残", "智障", "去死", "滚蛋", "他妈的", "操你"],
  },
  {
    category: "广告引流",
    words: ["加微信", "加微", "微信号", "QQ群", "进群", "扫码", "兼职赚钱", "代投", "带单", "VX"],
  },
  {
    category: "承诺收益",
    words: ["保本", "稳赚", "必赚", "翻倍", "保证收益", "稳赚不赔", "包赚", "内幕消息", "带你赚钱"],
  },
];

// 检查文本是否命中屏蔽词；命中返回所属类别，未命中返回 null。
export function findBlockedCategory(text: string): string | null {
  const lower = text.toLowerCase();
  for (const group of BLOCKED_WORDS) {
    for (const word of group.words) {
      if (lower.includes(word.toLowerCase())) return group.category;
    }
  }
  return null;
}
