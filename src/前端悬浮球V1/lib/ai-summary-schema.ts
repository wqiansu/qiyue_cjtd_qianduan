// AI 总结 schema + 解析容错 + 归一化
// 统一直出纯业务 JSON：{ results: [{ task_id, items: [...] }] }
import { jsonrepair } from 'jsonrepair';
import { z } from 'zod';
import type { AiSummaryPromptKind } from './config';

// ==================== json_schema 定义（对齐 OpenAI Strict 与 Gemini）====================
const locEventItemSchema = {
  type: 'object',
  properties: {
    name: { type: 'string', description: '对象名称' },
    desc: { type: 'string', description: '简洁事实简介' },
  },
  required: ['name', 'desc'],
  additionalProperties: false,
};

const itemSchema = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    数量: { type: 'integer', description: '数量，未提及填 1' },
    简介: { type: 'string', description: '外观、来历或用途，无则留空字符串' },
    效果: { type: 'string', description: '明确效果或限制，无则留空字符串' },
    评价: { type: 'string', description: '简短点评，无则留空字符串' },
  },
  required: ['name', '数量', '简介', '效果', '评价'],
  additionalProperties: false,
};

const skillSchema = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    等级: { type: 'integer', description: '等级，未提及填 1' },
    简介: { type: 'string', description: '来源或机制说明，无则留空字符串' },
    效果: { type: 'string', description: '效果、消耗或限制条件，无则留空字符串' },
    评价: { type: 'string', description: '简短点评，无则留空字符串' },
  },
  required: ['name', '等级', '简介', '效果', '评价'],
  additionalProperties: false,
};

const statusSchema = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    效果: { type: 'string', description: '对当事人的实际影响，无则留空字符串' },
    来源: { type: 'string', description: '触发原因或施放来源，无则留空字符串' },
    持续时间: { type: 'string', description: '持续时长或解除条件，无则留空字符串' },
  },
  required: ['name', '效果', '来源', '持续时间'],
  additionalProperties: false,
};

const clothingSchema = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    穿着部位: { type: 'string', description: '上身/下身/全身/外套/内衣/足部/头饰/配饰' },
    穿着情况: { type: 'string', enum: ['穿着', '脱下'] },
    破损状态: { type: 'string', enum: ['完好无缺', '轻微破损', '中度破损', '严重破坏'] },
    外观详情: { type: 'string', description: '材质、颜色与剪裁特征，无则留空字符串' },
    衣物状态: { type: 'string', description: '沾染、潮湿、褶皱等即时状态，无则留空字符串' },
    评价: { type: 'string', description: '简短印象，无则留空字符串' },
  },
  required: ['name', '穿着部位', '穿着情况', '破损状态', '外观详情', '衣物状态', '评价'],
  additionalProperties: false,
};

const ITEM_SCHEMA_BY_KIND: Record<AiSummaryPromptKind, object> = {
  location: locEventItemSchema,
  event: locEventItemSchema,
  'stash-item': itemSchema,
  'stash-skill': skillSchema,
  'stash-status': statusSchema,
  'stash-clothing': clothingSchema,
};

/** 统一输出 schema（纯业务净荷）：{ results: [{ task_id, items: [...] }] } */
export function buildJsonSchema(kind: AiSummaryPromptKind): object {
  return {
    type: 'object',
    properties: {
      results: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            task_id: { type: 'string' },
            items: { type: 'array', items: ITEM_SCHEMA_BY_KIND[kind] },
          },
          required: ['task_id', 'items'],
          additionalProperties: false,
        },
      },
    },
    required: ['results'],
    additionalProperties: false,
  };
}

export const SUMMARY_EXTRACT_ACTION_ID = 'summary.extract';

/** 兼容导出名：现在直接返回纯业务 JSON Schema（不再要求模型手写 version/kind/meta 外壳）。 */
export function buildSummaryEnvelopeSchema(kind: AiSummaryPromptKind): object {
  return buildJsonSchema(kind);
}

const optText = z.preprocess(v => (v == null ? '' : typeof v === 'string' ? v : String(v)), z.string()).optional();
const optInt = z.preprocess(v => {
  if (v == null || v === '') return undefined;
  if (typeof v === 'number' && Number.isFinite(v)) return Math.trunc(v);
  if (typeof v === 'string' && /^-?\d+(?:\.\d+)?$/.test(v.trim())) return Math.trunc(Number(v.trim()));
  return v;
}, z.number().int()).optional();

const summaryItemValidators = {
  location: z.object({ name: z.string().trim().min(1), desc: optText.transform(v => v ?? '') }).strict(),
  event: z.object({ name: z.string().trim().min(1), desc: optText.transform(v => v ?? '') }).strict(),
  'stash-item': z.object({ name: z.string().trim().min(1), 数量: optInt, 简介: optText, 效果: optText, 评价: optText }).strict(),
  'stash-skill': z.object({ name: z.string().trim().min(1), 等级: optInt, 简介: optText, 效果: optText, 评价: optText }).strict(),
  'stash-status': z.object({ name: z.string().trim().min(1), 效果: optText, 来源: optText, 持续时间: optText }).strict(),
  'stash-clothing': z.object({
    name: z.string().trim().min(1),
    穿着部位: optText,
    穿着情况: z.enum(['穿着', '脱下']).optional(),
    破损状态: z.enum(['完好无缺', '轻微破损', '中度破损', '严重破坏']).optional(),
    外观详情: optText,
    衣物状态: optText,
    评价: optText,
  }).strict(),
};

/** 数据校验：拒绝未知字段、漏任务、重复任务与串任务；容忍 null 文本与纯数字字符串并规范化。 */
export function validateSummaryData(kind: AiSummaryPromptKind, value: unknown, expectedTaskIds: string[]): ParsedAiResult {
  const schema = z.object({
    results: z.array(z.object({
      task_id: z.string(),
      items: z.array(summaryItemValidators[kind]),
    }).strict()),
  }).strict();
  const checked = schema.safeParse(value);
  if (!checked.success) throw new Error(`提取结果字段不符合 ${kind} schema：${z.prettifyError(checked.error)}`);
  const expected = new Set(expectedTaskIds);
  const seen = new Set<string>();
  for (const result of checked.data.results) {
    if (!expected.has(result.task_id)) throw new Error(`提取结果包含未知 task_id：${result.task_id}`);
    if (seen.has(result.task_id)) throw new Error(`提取结果重复 task_id：${result.task_id}`);
    seen.add(result.task_id);
  }
  const missing = expectedTaskIds.filter(id => !seen.has(id));
  if (missing.length) throw new Error(`提取结果缺少任务：${missing.join('、')}；无条目也须返回对应空 items`);
  return checked.data;
}

export function repairSummaryJson(raw: string): string {
  return jsonrepair(raw);
}

// ==================== 归一化 ====================
export type ParsedAiResult = { results: { task_id: string; items: any[] }[] };

const CLOTHING_WEAR = ['穿着', '脱下'];
const CLOTHING_DAMAGE = ['完好无缺', '轻微破损', '中度破损', '严重破坏'];

export type NormalizedItem = {
  name: string;
  desc?: string;
  fields?: Record<string, string | number>;
};

export type NormalizeOutput = {
  items: NormalizedItem[];
};

export function normalizeItems(kind: AiSummaryPromptKind, rawItems: any[]): NormalizeOutput {
  const items: NormalizedItem[] = [];
  for (const it of rawItems) {
    if (!it || typeof it !== 'object') continue;
    const name = String(it.name ?? '').trim();
    if (!name) continue;
    if (kind === 'location' || kind === 'event') {
      items.push({ name, desc: String(it.desc ?? '').trim() });
    } else if (kind === 'stash-item') {
      items.push({ name, fields: { 数量: num(it.数量, 1), 简介: str(it.简介), 效果: str(it.效果), 评价: str(it.评价) } });
    } else if (kind === 'stash-skill') {
      items.push({ name, fields: { 等级: num(it.等级, 1), 简介: str(it.简介), 效果: str(it.效果), 评价: str(it.评价) } });
    } else if (kind === 'stash-status') {
      items.push({ name, fields: { 效果: str(it.效果), 来源: str(it.来源), 持续时间: str(it.持续时间) } });
    } else if (kind === 'stash-clothing') {
      const wear = CLOTHING_WEAR.includes(it.穿着情况) ? it.穿着情况 : '穿着';
      const dmg = CLOTHING_DAMAGE.includes(it.破损状态) ? it.破损状态 : '完好无缺';
      items.push({
        name,
        fields: {
          穿着部位: str(it.穿着部位),
          穿着情况: wear,
          破损状态: dmg,
          外观详情: str(it.外观详情),
          衣物状态: str(it.衣物状态),
          评价: str(it.评价),
        },
      });
    }
  }
  return { items };
}

function num(v: any, dft: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : dft;
}
function str(v: any): string { return v == null ? '' : String(v).trim(); }
