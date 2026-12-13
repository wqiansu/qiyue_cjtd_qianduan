/** 动作级返回契约。只校验/规范化数据，不访问宿主、DOM 或业务存储。 */
export type ActionJsonSchema = {
  type?: 'object' | 'array' | 'string' | 'number' | 'boolean';
  properties?: Record<string, ActionJsonSchema>;
  required?: string[];
  items?: ActionJsonSchema;
  minItems?: number;
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  enum?: unknown[];
  anyOf?: ActionJsonSchema[];
  additionalProperties?: boolean;
};
export type WorldActionContract = {
  actionId: string;
  label: string;
  shape: string;
  schema: ActionJsonSchema;
  dataSchema: ActionJsonSchema;
  output: 'json' | 'text';
  description: string;
  normalize: (value: unknown) => unknown;
};

const text: ActionJsonSchema = { type: 'string' };
const nonempty: ActionJsonSchema = { type: 'string', minLength: 1 };
const number: ActionJsonSchema = { type: 'number' };
const bool: ActionJsonSchema = { type: 'boolean' };
// 展示量级在现有提示词/消费者中可为 "1.2万" 或数字，保留原值而不猜单位。
const displayNumber: ActionJsonSchema = { anyOf: [text, number] };
const strings = (minItems = 0): ActionJsonSchema => array(nonempty, minItems);
function object(properties: Record<string, ActionJsonSchema>, required: string[] = [], strict = false): ActionJsonSchema {
  // 结构化结果默认拒绝未声明字段，避免模型把解释、调试字段或另一动作的
  // 数据混入成功结果。历史动作维持兼容，已审查完整的合同可显式开启严格模式。
  return { type: 'object', properties, required, additionalProperties: !strict };
}
function array(items: ActionJsonSchema, minItems = 1): ActionJsonSchema { return { type: 'array', items, minItems }; }
function fields(names: string): Record<string, ActionJsonSchema> {
  return Object.fromEntries(names.split(/\s+/).filter(Boolean).map(key => [key, text]));
}
function requiredText(names: string, optional = ''): ActionJsonSchema {
  const keys = names.split(/\s+/).filter(Boolean);
  return object({ ...fields(optional), ...Object.fromEntries(keys.map(key => [key, nonempty])) }, keys);
}
function oneOfFields(properties: Record<string, ActionJsonSchema>, keys: string[]): ActionJsonSchema {
  return { ...object(properties), anyOf: keys.map(key => ({ required: [key] })) };
}
function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** 与导出的 schema 使用同一规则，防止请求约束和成功判定各走一套。 */
function validate(schema: ActionJsonSchema, value: unknown, path = 'data'): unknown {
  if (schema.anyOf) {
    let matched = false;
    for (const branch of schema.anyOf) {
      try { validate(branch, value, path); matched = true; break; } catch { /* try next branch */ }
    }
    if (!matched) throw new Error(`${path} 不符合该动作的任何有效结构`);
  }
  if (schema.type === 'object' || schema.required || schema.properties) {
    if (!record(value)) throw new Error(`${path} 必须为对象`);
    for (const key of schema.required || []) if (!(key in value)) throw new Error(`${path}.${key} 缺失`);
    if (schema.additionalProperties === false) {
      const declared = new Set(Object.keys(schema.properties || {}));
      const extra = Object.keys(value).filter(key => !declared.has(key));
      if (extra.length) throw new Error(`${path} 含未声明字段：${extra.join('、')}`);
    }
    const requiredSet = new Set(schema.required || []);
    const copy = { ...value };
    for (const [key, child] of Object.entries(schema.properties || {})) {
      if (key in copy) {
        if (!requiredSet.has(key) && (copy[key] === null || copy[key] === undefined)) {
          delete copy[key];
        } else {
          copy[key] = validate(child, copy[key], `${path}.${key}`);
        }
      }
    }
    return copy;
  }
  if (schema.type === 'array') {
    if (!Array.isArray(value)) throw new Error(`${path} 必须为数组`);
    if (value.length < (schema.minItems || 0)) throw new Error(`${path} 没有有效条目`);
    return value.map((item, index) => schema.items ? validate(schema.items, item, `${path}[${index}]`) : item);
  }
  if (schema.type === 'string') {
    if (typeof value !== 'string') throw new Error(`${path} 必须为文本`);
    const normalized = value.trim();
    if (normalized.length < (schema.minLength || 0)) throw new Error(`${path} 不能为空`);
    if (schema.maxLength !== undefined && normalized.length > schema.maxLength) throw new Error(`${path} 超出允许长度`);
    if (schema.enum && !schema.enum.includes(normalized)) throw new Error(`${path} 不在允许值中`);
    return normalized;
  }
  if (schema.type === 'number') {
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`${path} 必须为有限数字`);
    if (schema.minimum !== undefined && value < schema.minimum) throw new Error(`${path} 小于最小值`);
    if (schema.maximum !== undefined && value > schema.maximum) throw new Error(`${path} 超出最大值`);
  }
  if (schema.type === 'boolean' && typeof value !== 'boolean') throw new Error(`${path} 必须为布尔值`);
  if (schema.enum && !schema.enum.includes(value)) throw new Error(`${path} 不在允许值中`);
  return value;
}

const contracts = new Map<string, WorldActionContract>();
function register(id: string, label: string, schema: ActionJsonSchema, shape: string, normalize?: (value: unknown) => unknown): void {
  contracts.set(id, {
    actionId: id, label, shape, schema, dataSchema: schema, output: 'json',
    description: `${label}：${shape}；只有通过字段校验的结果才可提交。`,
    normalize: value => validate(schema, normalize ? normalize(value) : value),
  });
}
function list(id: string, label: string, item: ActionJsonSchema, allowEmpty = false): void {
  const schema = array(item, allowEmpty ? 0 : 1);
  register(id, label, schema, '条目数组', value => record(value) && Array.isArray(value.items) ? value.items : value);
}
function prose(id: string, label: string): void {
  const schema = object({ content: nonempty }, ['content']);
  contracts.set(id, {
    actionId: id, label, shape: '纯文本正文', schema, dataSchema: schema, output: 'text',
    description: `${label}：直接输出纯文本正文，不包裹 JSON。`,
    normalize: value => {
      if (typeof value === 'string') {
        const trimmed = value.trim();
        if (!trimmed) throw new Error('正文不能为空');
        return trimmed;
      }
      return (validate(schema, value) as Record<string, unknown>).content;
    },
  });
}

const comment = object({ ...fields('author content replyTo ip'), content: nonempty, likes: number }, ['content']);
const danmu = { anyOf: [nonempty, object({ text: nonempty }, ['text'])] };
const video = object({ ...fields('title up duration views partition coverTag coverDesc desc'), title: nonempty }, ['title']);
for (const [id, label] of [['bili.feed', '视频流'], ['bili.derivative', '二创视频']] as const) list(id, label, video);
register('bili.persona', '角色投稿', video, '视频对象');
const videoDetail = object({ desc: nonempty, danmus: array(danmu, 0), comments: array(comment, 0) }, ['desc'], true);
register('bili.detail', '视频详情', videoDetail, '{desc,danmus?,comments?}');
const echoData = { ...oneOfFields({ danmus: array(danmu, 1), comments: array(comment, 1) }, ['danmus', 'comments']), additionalProperties: false };
register('bili.echo', '视频回响', echoData, '{danmus?:nonempty[],comments?:nonempty[]}');
register('bili.urge', '视频催更', oneOfFields({ upReply: text, comments: array(comment, 0) }, ['upReply', 'comments']), '{upReply?,comments?}');

const searchResult = object({ ...fields('title site url snippet'), title: nonempty, kind: text, suspicious: bool }, ['title']);
const news = object({ ...fields('title source url category snippet hot coverDesc'), title: nonempty }, ['title']);
list('browser.feed', '世界资讯', news);
list('browser.search', '搜索结果', searchResult);
register('browser.url', '站点首页', object({ ...fields('siteName siteDesc'), entries: array(searchResult) }, ['entries']), '{siteName?,siteDesc?,entries}', value => Array.isArray(value) ? { entries: value } : value);
prose('browser.page', '网页正文');
register('browser.landing', '浏览器首页聚合', object({ news: array(news), hot: array(object({ term: nonempty, heat: displayNumber, tag: text }, ['term']), 0) }, ['news']), '{news,hot?}');
register('browser.summary', '网页总结', object({ summary: nonempty }, ['summary']), '{summary}');
register('browser.ask', '网页追问', object({ answer: nonempty }, ['answer']), '{answer}');
list('browser.replies', '网页跟帖', comment);
register('browser.entity', '百科词条', oneOfFields({ summary: nonempty, sections: array(oneOfFields({ h: nonempty, t: nonempty }, ['h', 't'])), related: strings() }, ['summary', 'sections']), '{summary?,sections?,related?}');
list('browser.hotsearch', '浏览器热搜', object({ term: nonempty, heat: displayNumber, tag: text }, ['term']));

list('cal.schedule', '日程规划', object({ ...fields('date dateKey time title type note'), title: nonempty }, ['title']));
list('cal.festival', '节日提取', object({ ...fields('date dateKey title desc'), title: nonempty }, ['title']), true);
prose('diary.write', '角色日记');
prose('diary.ghost', '代笔日记');
prose('diary.continue', '续写日记');
prose('diary.polish', '润色日记');
register('diary.digest', '日记要点', object({ summary: nonempty, mood: text, tags: strings() }, ['summary']), '{summary,mood?,tags?}');

const forumReply = object({ ...fields('author content replyTo stance'), content: nonempty }, ['content']);
const forumPost = object({ ...fields('title content author chapterTitle bounty'), title: nonempty, content: nonempty, poll: strings(), anon: bool, likes: number, hot: bool, essence: bool, type: text, replies: array(forumReply, 0) }, ['title', 'content']);
register('forum.post', '论坛发帖', forumPost, '{title,content,...}');
register('forum.continue', '论坛连载续章', object({ content: nonempty, chapterTitle: text }, ['content']), '{content,chapterTitle?}');
for (const [id, label] of [['forum.populate', '论坛铺帖'], ['forum.echo', '民间热议']] as const) list(id, label, forumPost);
register('forum.batch', '论坛多版聚合刷帖', object({ boards: array(object({ boardName: nonempty, posts: array(forumPost) }, ['boardName', 'posts'])) }, ['boards']), '{boards}');
list('forum.replies', '论坛回帖', forumReply);
const forumMetadata = {
  match: object({
    teamA: nonempty, teamB: nonempty, score: displayNumber,
    winner: text, round: text, mvp: text,
  }, ['teamA', 'teamB', 'score']),
  news: object({
    issueNumber: displayNumber,
    articles: array(object({ title: nonempty, content: nonempty, author: nonempty, column: nonempty }, ['title', 'content', 'author', 'column']), 1),
  }, ['articles']),
  rank: object({
    title: nonempty,
    items: array(object({ name: nonempty, score: { ...number, minimum: 1, maximum: 5 }, note: nonempty }, ['name', 'score', 'note']), 1),
  }, ['title', 'items']),
  qa: object({
    question: nonempty,
    answers: array(object({ author: nonempty, votes: number, content: nonempty }, ['author', 'votes', 'content']), 1),
  }, ['question', 'answers']),
} satisfies Record<string, ActionJsonSchema>;
for (const [id, kind] of [['forum.match', 'match'], ['forum.news', 'news'], ['forum.rank', 'rank'], ['forum.qa', 'qa']] as const) {
  register(id, '论坛专题', object({ title: nonempty, content: nonempty, metadata: forumMetadata[kind] }, ['title', 'content', 'metadata']), '{title,content,metadata}');
}
prose('forum.consensus', '民间共识');
list('forum.hot', '全网实时热搜', object({ keyword: nonempty, tag: text, desc: text, heat: text }, ['keyword']));

const note = object({ ...fields('title author body category authorType location imgTag coverDesc activityTag sponsor'), title: nonempty, body: nonempty, topics: strings(), likes: displayNumber, collects: displayNumber, imgCount: number, isAd: bool, goods: array(object({ name: text, price: displayNumber, desc: text }), 0), comments: array(comment, 0) }, ['title', 'body']);
list('red.feed', '小红书笔记', note);
register('red.persona', '角色笔记', note, '笔记对象');
list('red.comments', '笔记评论', comment);
register('red.urge', '笔记催更', oneOfFields({ authorReply: text, comments: array(comment, 0) }, ['authorReply', 'comments']), '{authorReply?,comments?}');
register('red.echo', '笔记回响', object({ comments: array(comment, 0), fansDelta: number }, ['comments']), '{comments,fansDelta?}');
register('red.brandDeal', '品牌邀约', object({ brand: nonempty, ...fields('agentName persona greeting') }, ['brand']), '{brand,agentName?,persona?,greeting?}');
// 投流量级字段在提示词与消费者中既可能是数字，也可能是“1.2万”这类展示文本。
// newFans 仍保留数字，便于直接累加到粉丝状态；其余漏斗量级不强制单位。
register('red.touliu', '投流复盘', object({ impressions: displayNumber, clicks: displayNumber, newLikes: displayNumber, newFans: number, verdict: text }, ['impressions']), '{impressions,clicks?,newLikes?,newFans?,verdict?}');
list('red.activity', '话题投稿', note);

const product = object({ ...fields('title shopName desc sales ratingCount imgTag mainImgDesc'), title: nonempty, price: number, oldPrice: number, rating: number, tags: strings(), skus: array(object({ name: nonempty, price: number }, ['name']), 0) }, ['title']);
const shop = object({ ...fields('name monthSold deliverTime distance notice coverDesc'), name: nonempty, rating: number, deliverFee: number, deliverMin: number, promo: strings(), dishes: array(object({ name: nonempty, price: number, desc: text, spicy: number, hot: bool }, ['name']), 0) }, ['name']);
const review = object({ ...fields('author content sku showImgDesc reply'), content: nonempty, rating: number }, ['content']);
list('taobao.feed', '商品流', product);
list('taobao.reviews', '商品评价', review);
list('taobao.live', '带货直播间', object({ title: nonempty, hostName: nonempty, viewers: displayNumber, coverDesc: text, products: array(product, 0) }, ['title', 'hostName']));
list('taobao.logistics', '物流轨迹', nonempty);
prose('taobao.service', '淘宝客服');
list('meituan.feed', '商家流', shop);
list('meituan.reviews', '商家评价', review);
register('meituan.track', '配送轨迹', object({ rider: requiredText('name', 'persona'), track: strings(1) }, ['track']), '{rider?,track}');
for (const [id, label] of [['meituan.rider', '骑手回应'], ['meituan.service', '美团客服'], ['meituan.store', '到店体验']] as const) prose(id, label);

const act = object({ kind: text, speaker: text, text: nonempty }, ['text']);
const acts = object({ title: text, tagline: text, acts: array(act), danmu: strings(), nextBranches: strings(), posterDesc: text }, ['acts']);
for (const id of ['theater.play', 'theater.continue', 'theater.improv', 'theater.ng', 'theater.reroll']) register(id, '小剧场切片', acts, '{title?,tagline?,acts}');
register('theater.branch', '番外分支', object({ options: strings(1) }, ['options']), '{options}');
register('theater.banter', '番外吐槽', object({ danmu: strings(1) }, ['danmu']), '{danmu}');
register('theater.review', '番外随评', object({ rating: { ...number, minimum: 1, maximum: 5 }, review: nonempty }, ['rating', 'review']), '{rating,review}');
prose('theater.poster', '番外意象');
for (const [id, label] of [
  ['theater.prose.open', '小剧场开篇正文'],
  ['theater.prose.continue', '小剧场互动续写'],
  ['theater.prose.rewrite', '小剧场重写本节'],
  ['theater.prose.summary', '小剧场前情提要'],
  ['theater.prose.polish', '小剧场精装排版'],
] as const) prose(id, label);

const liveLine = requiredText('content', 'author');
const liveReply = oneOfFields({ host: strings(), danmu: array(liveLine, 0), scene: text, sceneDesc: text, myDelta: number, rivalDelta: number, favor: number }, ['host', 'danmu', 'scene', 'sceneDesc']);
for (const id of ['tangxin.open', 'tangxin.live', 'tangxin.order', 'tangxin.link']) register(id, '直播互动', liveReply, '{host?,danmu?,scene?,sceneDesc?,...}');
register('tangxin.luckybag', '福袋开奖', object({ winner: nonempty, host: strings(), danmu: array(liveLine, 0) }, ['winner']), '{winner,host?,danmu?}');
register('tangxin.hostprofile', '主播资料', oneOfFields({ ...fields('age height figure bio history priceList'), tags: strings() }, ['age', 'height', 'figure', 'bio', 'history', 'tags', 'priceList']), '主播资料对象');
list('tangxin.recommend', '推荐直播间', object({ ...fields('category tag scene sceneDesc notice'), online: displayNumber, title: nonempty, host: nonempty }, ['title', 'host']));
// 私密直播明确允许 comments=[]、gifts=[]、live/scene=""，不能因此判整个响应失败。
register('tangxin.userlive', '我的直播', oneOfFields({ online: displayNumber, fansNow: number, gifts: array(requiredText('name gift'), 0), comments: array(liveLine, 0), friendReqs: array(requiredText('name', 'words hiddenBg'), 0), live: text, scene: text, sceneDesc: text }, ['online', 'fansNow', 'live', 'comments', 'gifts', 'friendReqs', 'scene', 'sceneDesc']), '直播实况与数据对象');
register('tangxin.settle', '下播结算', object({ income: number, newFans: number, peakOnline: number, topGifters: array(object({ name: nonempty, coins: number }, ['name']), 0), ...fields('highlight words summary report') }, ['income', 'newFans']), '{income,newFans,...}');

const fanDish = object({ name: nonempty, price: number, signature: bool, spicy: number, imgDesc: text }, ['name']);
list('fanfan.populate', '探店流', object({ ...fields('cat district heatTrend blurb coverDesc hiddenMenu'), name: nonempty, perCap: number, rating: number, env: number, taste: number, service: number, queue: number, hot: bool, season: bool, dishes: array(fanDish, 0) }, ['name']));
list('fanfan.reviews', '探店评价', object({ ...fields('author authorRef content imgDesc kind reply'), content: nonempty, rating: number, env: number, taste: number, service: number, likes: number, certified: bool, toxic: bool }, ['content']));
list('fanfan.note', '探店笔记', object({ ...fields('author authorRef title content coverDesc shopName'), title: nonempty, content: nonempty, rating: number, likes: number, collects: number, tags: strings() }, ['title', 'content']));
register('fanfan.rank', '探店榜单', object({ note: text, entries: array(requiredText('shopName reason')) }, ['entries']), '{note?,entries}');
list('fanfan.menu', '招牌菜单', fanDish);
// The UI asks for several tasks in one request, so keep this as an array
// contract to match the prompt and the fanfan consumer.
list('fanfan.quest', '试吃任务', requiredText('task', 'shopName reward'));

const episode = object({ no: number, title: nonempty, durationSec: number, synopsis: nonempty, hot: bool }, ['no', 'title', 'durationSec', 'synopsis']);
const album = object({ ...fields('hostRef coverDesc'), title: nonempty, host: nonempty, cat: nonempty, voiceTone: nonempty, intro: nonempty, plays: number, subs: number, updatedEp: number, finished: bool, live: bool, isAdult: bool, episodes: array(episode, 1) }, ['title', 'host', 'cat', 'voiceTone', 'intro', 'plays', 'subs', 'updatedEp', 'episodes']);
list('xmly.populate', '声音节目', album);
list('xmly.episodes', '单集列表', episode);
prose('xmly.epcontent', '单集播讲');
list('xmly.comments', '声控评论', object({ ...fields('author authorRef content'), content: nonempty, likes: number, isDanmu: bool }, ['content']));
list('xmly.live.open', '声音电台开播', object({ ...fields('cat voiceTone notice nowSong'), host: nonempty, topic: nonempty, listeners: number, isAdult: bool }, ['host', 'topic']));
list('xmly.live.interact', '声音电台互动', object({ kind: text, author: text, content: nonempty, authorRef: text }, ['content']));
register('xmly.rank', '声音榜单', object({ note: text, entries: array(requiredText('name reason')) }, ['entries']), '{note?,entries}');
prose('xmly.asmr', '沉浸口播');

prose('wkb.craft', '工作台造物');

const entry = object({ summary: nonempty, mood: text, events: strings(), rumor: text, goals: array(object({ text: nonempty, stage: number, status: text, secret: bool, resolved: bool }, ['text']), 0), relations: array(requiredText('to tie'), 0), worldEvents: array(requiredText('name', 'phase stage desc visibility publicTrace'), 0), growth: array(object({ text: nonempty, kind: text }, ['text']), 0), collided: strings() }, ['summary']);
register('evolution.advance', '单人演化', entry, '{summary,events?,goals?,relations?,worldEvents?,growth?,...}');
register('evolution.world', '世界演化', entry, '{summary,events?,worldEvents?,...}');
register('evolution.coadvance', '联合演化', object({ actors: array({ ...entry, properties: { ...entry.properties, name: nonempty }, required: ['name', 'summary'] }) }, ['actors']), '{actors}');
prose('evolution.return', '回归简报');
prose('evolution.ripple', '演化微信涟漪');
prose('evolution.message', '演化主动消息');

const wxMessages = object({ messages: strings(1) }, ['messages']);
for (const id of ['wechat.single', 'wechat.initiate', 'call.talk']) register(id, '角色回应', wxMessages, '{messages}');
register('wechat.single.reply', '微信单聊回应', wxMessages, '{messages}');
const wxGroup = object({ replies: array(object({ speaker: nonempty, messages: strings(1) }, ['speaker', 'messages'])) }, ['replies']);
register('wechat.group', '微信群聊回应', wxGroup, '{replies}');
register('wechat.group.reply', '微信群聊回应', wxGroup, '{replies}');
prose('wechat.moment_post', '角色朋友圈');
for (const id of ['wechat.moment_comment', 'wechat.moment_echo']) register(id, '朋友圈评论', object({ comments: array(requiredText('speaker text', 'replyTo')) }, ['comments']), '{comments}');
// 联系人提取允许两个空数组：这是“没有找到”而非模型格式失败。
register('wechat.loadContacts', '联系人提取', object({ contacts: array(requiredText('name', 'gender relation persona'), 0), groups: array(object({ name: nonempty, members: strings(1) }, ['name', 'members']), 0) }, ['contacts', 'groups']), '{contacts,groups}');
register('wechat.walletEval', '资产评估', object({ reasoning: nonempty, amount: { ...number, minimum: 0 } }, ['reasoning', 'amount']), '{reasoning,amount}');

const place = requiredText('name busy', 'who mood traces');
// 地点可以本轮无动静：空列表是合法 no-op；保留 store 原本支持的裸数组输入。
register('wplace.advance', '地点演化', object({ places: array(place, 0) }, ['places']), '{places}', value => Array.isArray(value) ? { places: value } : value);
const ranking = object({ title: nonempty, note: text, entries: array(object({ name: nonempty, rank: number, trend: text, reason: text }, ['name']), 0) }, ['title']);
const charm = oneOfFields(fields('beauty soul rank topic lastChange'), ['beauty', 'soul', 'rank', 'topic', 'lastChange']);
// 世界态是增量 patch：空数组是合法的“本轮无该类新增”，其中 secrets/incidents 还用 [] 清空快照。
// 仍要求至少一个已知维度，拒绝 {} 与只有无关字段的错误数据。
const worldFields: Record<string, ActionJsonSchema> = {
  digest: nonempty,
  threads: array(object({ ...fields('name stage desc visibility publicTrace'), name: nonempty, heat: number, stall: bool }, ['name']), 0),
  palaces: array(requiredText('name', 'busy mood toward'), 0),
  buzz: array(object({ topic: nonempty, ...fields('content kind source truth told drift'), spread: number, quiet: number }, ['topic']), 0),
  charm,
  vibe: oneOfFields({ mood: text, signals: array(requiredText('summary', 'scope'), 0) }, ['mood', 'signals']),
  rivalries: array(requiredText('who', 'over stage desc'), 0),
  season: array(requiredText('name', 'scope status desc visibility publicTrace'), 0),
  secrets: array(object({ what: nonempty, witnesses: text, exposure: number }, ['what']), 0),
  places: array(requiredText('name', 'busy mood traces'), 0),
  ranking,
  variety: array(requiredText('name', 'kind stage hook host'), 0),
  clubs: array(requiredText('name', 'lead doing mood'), 0),
  calendar: oneOfFields(fields('season festival daysToNext ambiance'), ['season', 'festival', 'ambiance']),
  ambience3: oneOfFields(Object.fromEntries(['palace', 'academy', 'public'].map(key => [key, object({ words: strings(), line: text }, ['words', 'line'])])), ['palace', 'academy', 'public']),
  subRankings: array(ranking, 0), identities: array(requiredText('name', 'academy palace'), 0),
  palaceEntities: array(requiredText('name', 'duty recent mood'), 0), incidents: array(object({ text: nonempty, from: text, cooldown: number }, ['text']), 0),
};
for (const id of ['wstate.advance', 'wstate.seed']) register(id, '世界态更新', oneOfFields(worldFields, Object.keys(worldFields)), '世界态有效 patch');
register('wstate.advance.palaces', '势力更新', oneOfFields({ palaces: worldFields.palaces, palaceEntities: worldFields.palaceEntities }, ['palaces', 'palaceEntities']), '{palaces?,palaceEntities?}');
register('wstate.advance.mirror', '榜单更新', oneOfFields({ ranking, subRankings: worldFields.subRankings, charm }, ['ranking', 'subRankings', 'charm']), '{ranking?,subRankings?,charm?}');

register('world.pulse', '世界统一脉搏', oneOfFields({
  worldState: oneOfFields(worldFields, Object.keys(worldFields)),
  actors: array({ ...entry, properties: { ...entry.properties, name: nonempty }, required: ['name', 'summary'] }, 0),
  places: array(place, 0),
  ripples: array(requiredText('speaker message'), 0),
  clockAdvanceMinutes: number,
  ledgerUpdates: array(object({ title: nonempty, kind: text, statusText: text, dueDays: number, cycleDays: number, actors: strings(), done: bool, action: text, op: text }, ['title']), 0),
  lore: object({ category: text, title: nonempty, text: nonempty }, ['title', 'text']),
  dashedLore: array(object({ title: nonempty, text: nonempty, tag: text }, ['title', 'text']), 0),
}, ['worldState', 'actors', 'places', 'ripples', 'ledgerUpdates', 'lore', 'dashedLore']), '{worldState?,actors?,places?,ripples?,clockAdvanceMinutes?,ledgerUpdates?,lore?,dashedLore?}');

register('social.pulse', '全网社区联动脉搏', oneOfFields({
  forum: object({
    posts: array(object({ ...fields('boardName title content author'), title: nonempty, content: nonempty, replies: array(forumReply, 0) }, ['title', 'content']), 0),
    hot: array(requiredText('keyword', 'tag desc'), 0),
  }, []),
  wechat: object({
    messages: array(requiredText('speaker text'), 0),
    moments: array(object({ speaker: nonempty, text: nonempty, comments: array(requiredText('speaker text'), 0) }, ['speaker', 'text']), 0),
  }, []),
  red: array(oneOfFields({ ...fields('title body content author category coverDesc tag'), title: nonempty, body: text, content: text, topics: strings(), likes: displayNumber }, ['body', 'content']), 0),
  bili: array(object({ ...fields('title desc up partition zone duration coverDesc'), title: nonempty, views: displayNumber, danmus: strings(), danmaku: strings() }, ['title']), 0),
  diary: object({ author: nonempty, title: text, body: nonempty, mood: text, summary: text, tags: strings() }, ['author', 'body']),
  cal: array(object({ ...fields('dateKey time title note'), title: nonempty }, ['title']), 0),
}, ['forum', 'wechat', 'red', 'bili', 'diary', 'cal']), '{forum?,wechat?,red?,bili?,diary?,cal?}');

/** 共用提示词 xmly.live 必须由调用方显式选择 open / interact，不在这里猜动作。 */
export function getWorldActionContract(id: string): WorldActionContract | undefined { return contracts.get(id); }
export function listWorldActionContracts(): WorldActionContract[] { return [...contracts.values()]; }
