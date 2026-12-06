/**
 * 微信 · 内置表情库
 * ----------------------------------------------------------------------------
 * 三层，共 309 个，全部零体积、断网可用：
 *   1) emoji 系 241 个 —— 8 个常用分类，走系统彩色 emoji 字体渲染（不占包体）。
 *      只用 Emoji 12.0（2019）及以下的码位，避开 🫠 🫡 🫥 这类新码位 ——
 *      老一点的 Windows 10 字体渲染不出来会变成豆腐块。
 *   2) 颜文字 32 个 —— 日式 kaomoji，聊天里最“有网感”的一档。
 *   3) 网络梗图 36 个 —— 「emoji + 中文」的文字表情包（狗头 / 裂开 / 破防 / 在吗…），
 *      这是微信里最常见的形态，不需要图片也认得出来。
 *
 * 为什么不做成真正的图片表情包：交付物是 12MB 单文件、要求断网可开，
 * 任何外链图都会变破图；而 300 张图 base64 内嵌会让包体再涨十几 MB。
 * 文字表情是这里唯一「既有网感又零成本」的解法。
 */

export type StickerCatMeta = {
  id: string;
  label: string;
  /** 分类 tab 上的小图标（emoji 单字） */
  icon: string;
  /** emoji 系用大字号展示，文字系（颜文字/梗图）用中字号 */
  kind: 'emoji' | 'text';
  items: string[];
};

/** 各分类用空格分隔的紧凑写法，避免三百行数组字面量 */
const PACKS: Array<[string, string, string, string, StickerCatMeta['kind']]> = [
  ['face', '表情', '😊', `
    😀 😃 😄 😁 😆 😅 🤣 😂 🙂 🙃 😉 😊 😇 🥰 😍 🤩 😘 😗 😙 😋 😛 😜 🤪 😝
    🤗 🤭 🤫 🤔 🤐 🤨 😐 😑 😶 😏 😒 🙄 😬 🤥 😌 😔 😪 🤤 😴 😷 🤒 🤕 🤢
    🤮 🤧 🥵 🥶 🥴 😵 🤯 🤠 🥳 😎 🤓`, 'emoji'],
  ['mood', '心情', '🥺', `
    🥺 😢 😭 😱 😨 😰 😥 😓 😩 😫 🥱 😤 😡 😠 🤬 😈 👿 💀 💩 🤡 👻 👽 🤖
    😺 😸 😹 😻 😼 😽 🙀`, 'emoji'],
  ['hand', '手势', '👍', `
    👍 👎 👌 ✌️ 🤞 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ ✋ 🤚 🖐️ 🖖 👋 🤝 🙏 💪 🖕 ✊
    👊 👀 👁️`, 'emoji'],
  ['heart', '爱心', '💗', `
    ❤️ 🧡 💛 💚 💙 💜 🤎 🖤 🤍 💔 ❣️ 💕 💞 💓 💗 💖 💘 💝 💟 💯 💢 💥 💫 💦`, 'emoji'],
  ['animal', '动物', '🐱', `
    🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🐔 🐧 🐦 🐤 🦄 🐝 🦋 🐢
    🐙 🐳 🐬 🌸 🌈`, 'emoji'],
  ['food', '吃货', '🍰', `
    🍎 🍊 🍋 🍉 🍇 🍓 🍑 🍒 🥭 🍍 🥝 🍅 🥑 🌽 🥕 🍞 🧀 🍗 🍔 🍟 🍕 🍰 🧁
    🍫 🍬 🍭 ☕ 🍺`, 'emoji'],
  ['life', '生活', '🎉', `
    🎉 🎊 🎁 🎈 🎂 🎀 🏆 🥇 ⚽ 🏀 🎮 🎲 🎤 🎧 🎵 🎬 📱 💻 ⌚ 📷 💡 🔥 ⭐ 🌙
    ☀️ ❄️`, 'emoji'],
  ['symbol', '符号', '❗', `
    ✅ ❌ ❓ ❗ ⭕ 🚫 💤 🆗 🆒 🆕 ♻️ ⚠️ 🔔 🔒 🔓 📌 📍 🎯 💬 🕐 🔞 📢`, 'emoji'],
  // 注意：颜文字本身带空格（`( ˘ω˘ )`、`¯\_(ツ)_/¯`），必须用 ` | ` 分隔；
  // 按空格切会把一条颜文字拆成三个「(」「˘ω˘」「)」的碎片。
  ['kao', '颜文字', '🎭', `
    (＾▽＾) | (￣▽￣) | (｡･ω･｡) | (๑•̀ㅂ•́)و✧ | ( ˘ω˘ ) | (・∀・) | (´･ω･\`) | (￣ε￣)
    | (｀・ω・´) | (≧▽≦) | (๑>؂<๑) | (´；ω；\`) | (￣^￣) | (¬‿¬) | ( ͡° ͜ʖ ͡°)
    | ¯\\_(ツ)_/¯ | (づ｡◕‿‿◕｡)づ | (っ°Д°;)っ | (ノಠ益ಠ)ノ彡┻━┻ | ヽ(´ー｀)┌
    | (灬ºωº灬) | (๑´ω\`๑) | (⁄ ⁄•⁄ω⁄•⁄ ⁄) | (´,,•ω•,,)♡ | ٩(ˊᗜˋ*)و | (•̀ᴗ•́)و
    | (๑¯ω¯๑) | (´▽\`ʃ♡ƪ) | (ง •̀_•́)ง | (๑•̀ㅁ•́ฅ) | (￣ω￣;)`, 'text'],
  ['meme', '梗图', '🐶', `
    🐶 狗头 | 💥 裂开 | 🤣 笑死 | 💔 破防 | 📞 在吗 | 😑 无语 | 😅 汗流浃背
    | 🙃 摆烂 | 🛌 躺平 | 🐟 摸鱼 | 🐂 牛逼 | 💯 666 | 🤡 小丑是我 | 🍉 吃瓜
    | 🐼 熊猫头 | 🙈 社死 | 😴 emo | 🤏 差一点 | 🧎 求求了 | 🔪 刀我
    | 🌚 阴阳微笑 | 🐔 菜鸡 | 🍋 柠檬精 | 🐸 蛤 | 👴 地铁老人 | 🌝 阴阳
    | 🚀 起飞 | 💤 告辞 | 🤺 开摆 | 👍 收到 | 🧠 脑子空了 | 📉 心凉
    | 🔥 燃 | 🥶 冷笑 | 😇 无辜 | 🐷 猪队友`, 'text'],
];

/** 解析：emoji 分类按空格切，梗图分类按 ` | ` 切（一项里本身带空格） */
function parseItems(raw: string, kind: StickerCatMeta['kind']): string[] {
  const src = raw.replace(/\s+/g, ' ').trim();
  const parts = kind === 'text' && src.includes('|')
    ? src.split('|').map(s => s.trim())
    : src.split(' ');
  return parts.map(s => s.trim()).filter(Boolean);
}

export const STICKER_CATS: StickerCatMeta[] = PACKS.map(([id, label, icon, raw, kind]) => ({
  id, label, icon, kind, items: parseItems(raw, kind),
}));

export const STICKER_TOTAL = STICKER_CATS.reduce((n, c) => n + c.items.length, 0);

/** 内置 id 前缀：用来把「内置」与「玩家自定义」区分开 */
export const BUILTIN_PREFIX = 'st_bi_';

export function isBuiltinStickerId(id: string): boolean {
  return id.startsWith(BUILTIN_PREFIX);
}

/** 老版本那 8 个 emoji 占位（升级后应被丢弃，否则会和新的重复） */
export const LEGACY_BUILTIN_IDS = new Set([
  'st_smile', 'st_laugh', 'st_love', 'st_cry', 'st_shy', 'st_angry', 'st_ok', 'st_heart',
]);

let _cache: Array<{ id: string; name: string; cat: string; desc?: string }> | null = null;

/** 展开成 store 用的扁平列表，id 稳定（跨会话一致，便于 localStorage 复用） */
export function builtinStickers(): Array<{ id: string; name: string; cat: string; desc?: string }> {
  if (_cache) return _cache;
  const out: Array<{ id: string; name: string; cat: string; desc?: string }> = [];
  for (const cat of STICKER_CATS) {
    cat.items.forEach((name, i) => {
      // 梗图「🐶 狗头」→ name 保留整体（气泡就显示这个），desc 取中文部分做检索词
      const desc = cat.kind === 'text' ? name.replace(/^\S+\s*/, '') : undefined;
      out.push({ id: `${BUILTIN_PREFIX}${cat.id}_${i}`, name, cat: cat.id, desc });
    });
  }
  _cache = out;
  return out;
}
