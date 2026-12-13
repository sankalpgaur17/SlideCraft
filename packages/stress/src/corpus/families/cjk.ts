import { scriptCase } from '../scripts.js';
import type { ScriptSpec } from '../scripts.js';
import type { Family } from '../types.js';

const ZH: ScriptSpec = {
  family: 'cjk',
  lang: 'zh-CN',
  fonts: ['Microsoft YaHei', 'DengXian', 'SimSun'],
  vertical: true,
  titles: ['执行摘要', '第三季度业绩', '2027年工作计划', '团队介绍'],
  lines: [
    '收入同比增长18%，达到420万美元',
    '我们在上海、深圳和成都开设了3个新办公室',
    '本季度新增客户1,240家',
    '联系方式：sales@example.com',
    '目标是在2027年6月30日前将成本降低7%',
  ],
};

const JA: ScriptSpec = {
  family: 'cjk',
  lang: 'ja-JP',
  fonts: ['Yu Gothic', 'Meiryo', 'MS Gothic'],
  vertical: true,
  titles: ['エグゼクティブサマリー', '第3四半期の業績', '2027年の計画'],
  lines: [
    '売上高は前年比18%増の420万ドルとなりました',
    '東京、大阪、福岡に新しいオフィスを3つ開設しました',
    '今四半期の新規顧客は1,240社です',
    '2027年6月30日までにコストを7%削減します',
  ],
};

const KO: ScriptSpec = {
  family: 'cjk',
  lang: 'ko-KR',
  fonts: ['Malgun Gothic', 'Batang'],
  titles: ['요약', '3분기 실적', '2027년 계획'],
  lines: [
    '매출이 전년 대비 18% 증가한 420만 달러를 기록했습니다',
    '서울과 부산에 새 사무실 3곳을 열었습니다',
    '이번 분기 신규 고객은 1,240곳입니다',
  ],
};

export const family: Family = {
  name: 'cjk',
  cases: [
    scriptCase(ZH, 'zh-plain', { slides: 4, seed: 21 }),
    scriptCase(ZH, 'zh-mixed', { slides: 5, seed: 22, mixLatin: true, table: true }),
    scriptCase(JA, 'ja-plain', { slides: 4, seed: 23, placeholders: true }),
    scriptCase(JA, 'ja-mixed', { slides: 4, seed: 24, mixLatin: true }),
    scriptCase(KO, 'ko-plain', { slides: 3, seed: 25, table: true }),
  ],
};
