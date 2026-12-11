/* Original deterministic question generators for D2-DATA（代表値・データ読み取り）。
 * データはすべて架空。問題文・表・正答・ヒント・解説は同じ params から作る。
 * 数はすべて整数データ。代表値は「10倍した整数（t10）」で持ち、小数第1位までで割り切れるものだけを出す。 */
(function () {
  'use strict';
  const COURSE_ID = 'descriptive-statistics';
  const RNG_VERSION = 'mulberry32-v1';
  // [templateId, subskillTag, difficulty]
  // Q7（階級値）と Q8（相対度数）は、同じセットで必ず一方が度数分布表、もう一方がヒストグラム（form）。
  // reverse_median_range（中央値・範囲の逆算）は出題しない（2026-12-11 よしはるさん決定。沖縄の大問2で未出題）。生成のコードは残す。
  const SLOT_PLAN = [
    ['mean_raw', 'data.mean_raw', 1],
    ['median_odd', 'data.median', 1],
    ['median_even', 'data.median', 2],
    ['mode_range', 'data.mode_range', 1],
    ['freq_mean', 'data.discrete_frequency', 2],
    ['freq_mode_median', 'data.discrete_frequency', 2],
    ['grouped_class', 'data.grouped_median_class', 2],
    ['rel_freq', 'data.relative_frequency', 2],
    ['reverse_mean', 'data.reverse', 2],
    ['transfer', 'data.transfer', 3]
  ];
  // 出題しないテンプレートも makeProblem で作れるよう、タグはここで別に持つ
  const TAG_OF = Object.assign(Object.fromEntries(SLOT_PLAN.map(s => [s[0], [s[1], s[2]]])), { reverse_median_range: ['data.reverse', 3] });
  const coverageRequiredGroups = ['data.mean', 'data.median', 'data.discrete_frequency', 'data.grouped_median_class', 'data.relative_frequency', 'data.reverse'];
  // 表とヒストグラムを切り替えるテンプレート
  const FORM_TEMPLATES = ['grouped_class', 'rel_freq'];
  const FORMS = ['table', 'histogram'];

  function hash32(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return h >>> 0; }
  function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = (t + Math.imul(t ^ t >>> 7, 61 | t)) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function pick(r, a) { return a[Math.floor(r() * a.length)]; }
  function rint(r, lo, hi) { return lo + Math.floor(r() * (hi - lo + 1)); }
  function shuffle(r, a) { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; }
  function sum(a) { return a.reduce((s, v) => s + v, 0); }
  function asc(a) { return a.slice().sort((x, y) => x - y); }
  // 10倍の整数 → 小数の文字列（例 65 → "6.5", 70 → "7"）
  function dec(t10) { const neg = t10 < 0, a = Math.abs(t10); const s = a % 10 === 0 ? String(a / 10) : `${Math.floor(a / 10)}.${a % 10}`; return neg ? '-' + s : s; }
  // 100倍の整数 → 最も短い小数の文字列（例 20 → "0.2", 15 → "0.15", 5 → "0.05", 100 → "1"）。相対度数用
  function dec2(t100) { const neg = t100 < 0, a = Math.abs(t100), i = Math.floor(a / 100), f = String(a % 100).padStart(2, '0').replace(/0+$/, ''); const s = f ? `${i}.${f}` : String(i); return neg ? '-' + s : s; }
  // 合計 / 個数 が小数第1位までで割り切れるときの t10。割り切れなければ null
  function meanT10(total, n) { return (total * 10) % n === 0 ? (total * 10) / n : null; }
  function medianT10(values) { const s = asc(values), n = s.length; return n % 2 ? s[(n - 1) / 2] * 10 : (s[n / 2 - 1] + s[n / 2]) * 5; }
  function modeOf(values) { const c = new Map(); values.forEach(v => c.set(v, (c.get(v) || 0) + 1)); const max = Math.max(...c.values()); const top = [...c.keys()].filter(k => c.get(k) === max); return { value: top.length === 1 ? top[0] : null, count: max, unique: top.length === 1 }; }
  function joinPlus(a) { return a.join('+'); }
  function listText(a) { return a.join(', '); }

  // 架空の場面。lo〜hi は1つ1つのデータの範囲（すべて1以上。範囲の問題で最小値0を避けるため）
  const RAW_CONTEXTS = [
    { who: 'ある班の生徒', what: '小テスト（10点満点）の点数', unit: '点', lo: 2, hi: 10 },
    { who: 'ある班の生徒', what: 'ハンドボール投げの記録', unit: 'm', lo: 11, hi: 29 },
    { who: 'ある班の生徒', what: '上体起こしの回数', unit: '回', lo: 14, hi: 34 },
    { who: 'ある班の生徒', what: '通学時間', unit: '分', lo: 4, hi: 28 },
    { who: 'ある班の生徒', what: '1か月に読んだ本の冊数', unit: '冊', lo: 1, hi: 12 }
  ];
  const FREQ_CONTEXTS = [
    { who: 'あるクラスの生徒', what: '1か月に読んだ本の冊数', unit: '冊', valueHead: '冊数（冊）', start: [0, 1] },
    { who: 'あるクラスの生徒', what: 'シュートを5回ずつしたときに入った回数', unit: '回', valueHead: '入った回数（回）', start: [0], fixedK: 6 },
    { who: 'あるクラスの生徒', what: '1週間のうち朝食の手伝いをした日数', unit: '日', valueHead: '日数（日）', start: [1, 2] },
    { who: 'あるクラスの生徒', what: '家にあるかさの本数', unit: '本', valueHead: '本数（本）', start: [1, 2] }
  ];
  const GROUP_CONTEXTS = [
    { who: '1年生', what: '通学時間', unit: '分', head: '通学時間（分）', width: 5, starts: [0, 5] },
    { who: '1年生', what: 'ハンドボール投げの記録', unit: 'm', head: '記録（m）', width: 5, starts: [5, 10] },
    { who: '1年生', what: '数学のテスト（100点満点）の点数', unit: '点', head: '点数（点）', width: 10, starts: [30, 40] },
    { who: '1年生', what: '上体起こしの回数', unit: '回', head: '回数（回）', width: 5, starts: [10, 15] }
  ];

  // ---------- 各テンプレート ----------
  function genMeanRaw(r) {
    const c = pick(r, RAW_CONTEXTS), n = pick(r, [5, 6, 8]);
    for (let t = 0; t < 400; t++) {
      const values = Array.from({ length: n }, () => rint(r, c.lo, c.hi)), S = sum(values), m = meanT10(S, n);
      if (m === null) continue;
      if (m === medianT10(values)) continue;
      const mo = modeOf(values); if (mo.unique && mo.count > 1 && mo.value * 10 === m) continue;
      const mis = [{ t10: S * 10, code: 'DATA-DIVISOR', message: '合計を求めたら、データの個数でわろう。' }];
      const m1 = meanT10(S, n - 1); if (m1 !== null) mis.push({ t10: m1, code: 'DATA-DIVISOR', message: `データは ${n} 個あるよ。個数を数え直そう。` });
      const m2 = meanT10(S, n + 1); if (m2 !== null) mis.push({ t10: m2, code: 'DATA-DIVISOR', message: `データは ${n} 個あるよ。個数を数え直そう。` });
      return {
        c, params: { ctx: c.what, values }, answerT10: m, mis,
        prompt: `下の資料は、${c.who}${n}人の${c.what}です。平均値を求めなさい。`,
        display: { kind: 'cards', values, label: `${c.what}（${c.unit}）` },
        hints: [
          { text: `平均値＝（データの合計）÷（データの個数）です。データが何個あるかも数えよう。` },
          { text: `合計は ${joinPlus(values)}＝${S} です。データの個数は ${n} 個です。` }
        ],
        solution: `平均値＝（データの合計）÷（データの個数）です。合計は ${joinPlus(values)}＝${S}、データは ${n} 個なので、${S}÷${n}＝${dec(m)} です。平均値は ${dec(m)}${c.unit} です。`
      };
    }
    return null;
  }

  function genMedian(r, odd) {
    const c = pick(r, RAW_CONTEXTS), n = odd ? pick(r, [5, 7, 9]) : pick(r, [6, 8, 10]);
    for (let t = 0; t < 400; t++) {
      const values = Array.from({ length: n }, () => rint(r, c.lo, c.hi)), s = asc(values), med = medianT10(values);
      const shown = shuffle(r, values);
      if (shown.every((v, i) => v === s[i])) continue; // 並べ替え済みの順では出さない
      const S = sum(values), mean = meanT10(S, n);
      if (mean !== null && mean === med) continue;
      const mis = [];
      if (odd) {
        const mid = shown[(n - 1) / 2];
        if (mid * 10 === med) continue;
        mis.push({ t10: mid * 10, code: 'DATA-ORDER', message: '中央値は、小さい順に並べてから真ん中の値を選ぼう。' });
      } else {
        const a = s[n / 2 - 1], b = s[n / 2];
        if (a === b) continue;
        const um = (shown[n / 2 - 1] + shown[n / 2]) * 5;
        if (um === med) continue;
        mis.push({ t10: a * 10, code: 'DATA-EVEN', message: 'データが偶数個のときは、真ん中の2つの値の平均が中央値だよ。' });
        mis.push({ t10: b * 10, code: 'DATA-EVEN', message: 'データが偶数個のときは、真ん中の2つの値の平均が中央値だよ。' });
        mis.push({ t10: (a + b) * 10, code: 'DATA-EVEN', message: '真ん中の2つの値をたしたら、2でわろう。' });
        mis.push({ t10: um, code: 'DATA-ORDER', message: '中央値は、小さい順に並べてから真ん中の値を選ぼう。' });
      }
      if (mean !== null) mis.push({ t10: mean, code: 'DATA-WHICH', message: 'それは平均値だよ。中央値は、小さい順に並べたときの真ん中の値だよ。' });
      const posText = odd ? `${(n + 1) / 2}番目` : `${n / 2}番目と${n / 2 + 1}番目`;
      const solution = odd
        ? `データを小さい順に並べると ${listText(s)} です。データは ${n} 個（奇数個）なので、真ん中は ${posText} の値です。中央値は ${dec(med)}${c.unit} です。`
        : `データを小さい順に並べると ${listText(s)} です。データは ${n} 個（偶数個）なので、真ん中の ${n / 2}番目は ${s[n / 2 - 1]}、${n / 2 + 1}番目は ${s[n / 2]} です。中央値は（${s[n / 2 - 1]}＋${s[n / 2]}）÷2＝${dec(med)} で、${dec(med)}${c.unit} です。`;
      return {
        c, params: { ctx: c.what, values: shown }, answerT10: med, mis,
        prompt: `下の資料は、${c.who}${n}人の${c.what}です。中央値を求めなさい。`,
        display: { kind: 'cards', values: shown, label: `${c.what}（${c.unit}）` },
        hints: [
          { text: `中央値は、データを小さい順に並べたときの真ん中の値です。データは ${n} 個（${odd ? '奇数' : '偶数'}個）なので、真ん中は ${posText} です。${odd ? '' : '真ん中が2つあるときは、その2つの平均を求めます。'}` },
          { text: `小さい順に並べると ${listText(s)} です。` }
        ],
        solution
      };
    }
    return null;
  }

  function genModeRange(r) {
    const c = pick(r, RAW_CONTEXTS), askMode = r() < 0.5;
    for (let t = 0; t < 400; t++) {
      if (askMode) {
        const n = pick(r, [8, 9, 10]), fm = pick(r, [3, 4]), m = rint(r, c.lo, c.hi);
        if (fm === m) continue;
        const values = Array(fm).fill(m), others = new Map();
        let guard = 0;
        while (values.length < n && guard++ < 500) { const v = rint(r, c.lo, c.hi); if (v === m || (others.get(v) || 0) >= fm - 2) continue; others.set(v, (others.get(v) || 0) + 1); values.push(v); }
        if (values.length < n) continue;
        const mo = modeOf(values); if (!mo.unique || mo.value !== m) continue;
        const med = medianT10(values); if (med === m * 10) continue;
        const shown = shuffle(r, values), s = asc(values);
        const mis = [{ t10: fm * 10, code: 'DATA-MODE', message: '最頻値は、いちばん多く出てくる「値」だよ。出てくる回数ではないよ。' }];
        mis.push({ t10: med, code: 'DATA-WHICH', message: 'それは中央値だよ。最頻値は、いちばん多く出てくる値だよ。' });
        return {
          c, params: { ctx: c.what, values: shown, ask: 'mode' }, answerT10: m * 10, mis,
          prompt: `下の資料は、${c.who}${n}人の${c.what}です。最頻値を求めなさい。`,
          display: { kind: 'cards', values: shown, label: `${c.what}（${c.unit}）` },
          hints: [
            { text: '最頻値は、データの中でいちばん多く出てくる値です。同じ値が何個ずつあるか数えよう。' },
            { text: `小さい順に並べると ${listText(s)} です。同じ値どうしがとなりに集まります。` }
          ],
          solution: `小さい順に並べると ${listText(s)} です。${m} が ${fm} 個でいちばん多いので、最頻値は ${m}${c.unit} です。（${fm} は個数なので、答えではありません。）`
        };
      }
      const n = pick(r, [6, 7, 8, 9]), values = Array.from({ length: n }, () => rint(r, c.lo, c.hi));
      const mx = Math.max(...values), mn = Math.min(...values), R = mx - mn;
      if (R < 3 || R === mx || R === mn || R * 10 === medianT10(values)) continue;
      const shown = shuffle(r, values);
      const mis = [
        { t10: mx * 10, code: 'DATA-RANGE', message: '範囲は（最大値）−（最小値）だよ。最大値だけではないよ。' },
        { t10: mn * 10, code: 'DATA-RANGE', message: '範囲は（最大値）−（最小値）だよ。' },
        { t10: (mx + mn) * 10, code: 'DATA-RANGE', message: '範囲は（最大値）−（最小値）だよ。たすのではなく、ひこう。' }
      ];
      return {
        c, params: { ctx: c.what, values: shown, ask: 'range' }, answerT10: R * 10, mis,
        prompt: `下の資料は、${c.who}${n}人の${c.what}です。範囲を求めなさい。`,
        display: { kind: 'cards', values: shown, label: `${c.what}（${c.unit}）` },
        hints: [
          { text: '範囲は、データの散らばりの大きさを表す値で、（最大値）−（最小値）で求めます。' },
          { text: `いちばん大きい値は ${mx}、いちばん小さい値は ${mn} です。` }
        ],
        solution: `最大値は ${mx}、最小値は ${mn} なので、範囲は ${mx}−${mn}＝${R} です。範囲は ${R}${c.unit} です。`
      };
    }
    return null;
  }

  // 値―度数表を作る
  function makeFreqTable(r, c) {
    const k = c.fixedK || pick(r, [5, 6]), s0 = pick(r, c.start);
    const values = Array.from({ length: k }, (_, i) => s0 + i);
    const freqs = values.map(() => rint(r, 1, 9));
    return { values, freqs, N: sum(freqs), S: sum(values.map((v, i) => v * freqs[i])) };
  }
  function freqDisplay(c, tb) { return { kind: 'freqTable', valueHead: c.valueHead, freqHead: '人数（人）', values: tb.values, freqs: tb.freqs, total: tb.N }; }
  function productsText(tb) { return tb.values.map((v, i) => `${v}×${tb.freqs[i]}`).join('＋'); }
  function cumulative(freqs) { let acc = 0; return freqs.map(f => (acc += f)); }

  function genFreqMean(r) {
    const c = pick(r, FREQ_CONTEXTS);
    for (let t = 0; t < 400; t++) {
      const tb = makeFreqTable(r, c);
      if (tb.N < 15 || tb.N > 32) continue;
      const m = meanT10(tb.S, tb.N); if (m === null) continue;
      const k = tb.values.length;
      const wrongs = [meanT10(sum(tb.values), k), meanT10(tb.S, k), meanT10(tb.N, k), tb.S * 10];
      if (wrongs.some(w => w === m)) continue;
      const mis = [];
      if (wrongs[0] !== null) mis.push({ t10: wrongs[0], code: 'DATA-FREQ', message: '人数（度数）を考えよう。（値）×（度数）をたしたものが、データの合計だよ。' });
      if (wrongs[1] !== null) mis.push({ t10: wrongs[1], code: 'DATA-DIVISOR', message: `わる数は値の種類の数ではなく、人数の合計（${tb.N}人）だよ。` });
      mis.push({ t10: tb.S * 10, code: 'DATA-DIVISOR', message: '合計を求めたら、人数の合計でわろう。' });
      return {
        c, params: { ctx: c.what, values: tb.values, freqs: tb.freqs }, answerT10: m, mis,
        prompt: `下の表は、${c.who}${tb.N}人の${c.what}を調べてまとめたものです。平均値を求めなさい。`,
        display: freqDisplay(c, tb),
        hints: [
          { text: '度数分布表では、（値）×（度数）をすべてたしたものがデータの合計です。それを人数の合計でわります。' },
          { text: `データの合計は ${productsText(tb)}＝${tb.S}、人数の合計は ${tb.N} 人です。` }
        ],
        solution: `データの合計は ${productsText(tb)}＝${tb.S} です。人数の合計は ${tb.N} 人なので、平均値は ${tb.S}÷${tb.N}＝${dec(m)} です。平均値は ${dec(m)}${c.unit} です。`
      };
    }
    return null;
  }

  function genFreqModeMedian(r) {
    const c = pick(r, FREQ_CONTEXTS), askMode = r() < 0.5;
    for (let t = 0; t < 400; t++) {
      const tb = makeFreqTable(r, c), k = tb.values.length;
      if (tb.N < 15 || tb.N > 32) continue;
      const midRowT10 = k % 2 ? tb.values[(k - 1) / 2] * 10 : (tb.values[k / 2 - 1] + tb.values[k / 2]) * 5;
      if (askMode) {
        const maxF = Math.max(...tb.freqs); if (tb.freqs.filter(f => f === maxF).length !== 1) continue;
        const mode = tb.values[tb.freqs.indexOf(maxF)];
        if (maxF === mode || mode * 10 === midRowT10) continue;
        const mis = [{ t10: maxF * 10, code: 'DATA-MODE', message: '最頻値は、度数がいちばん多い「値」だよ。度数（人数）ではないよ。' }];
        return {
          c, params: { ctx: c.what, values: tb.values, freqs: tb.freqs, ask: 'mode' }, answerT10: mode * 10, mis,
          prompt: `下の表は、${c.who}${tb.N}人の${c.what}を調べてまとめたものです。最頻値を求めなさい。`,
          display: freqDisplay(c, tb),
          hints: [
            { text: '最頻値は、度数（人数）がいちばん多い値です。人数の行で、いちばん大きい数をさがそう。' },
            { text: `いちばん多い人数は ${maxF} 人です。その人数の上の値を読もう。` }
          ],
          solution: `人数がいちばん多いのは ${maxF} 人で、そのときの値は ${mode} です。最頻値は ${mode}${c.unit} です。（${maxF} は人数なので、答えではありません。）`
        };
      }
      const cum = cumulative(tb.freqs), N = tb.N;
      const valueAt = rank => tb.values[cum.findIndex(x => x >= rank)];
      const ranks = N % 2 ? [(N + 1) / 2] : [N / 2, N / 2 + 1];
      const vs = ranks.map(valueAt); if (vs.length === 2 && vs[0] !== vs[1]) continue;
      const med = vs[0];
      if (med * 10 === midRowT10) continue;
      const fAtMed = tb.freqs[tb.values.indexOf(med)]; if (fAtMed === med) continue;
      const maxF = Math.max(...tb.freqs), modeVals = tb.values.filter((v, i) => tb.freqs[i] === maxF);
      if (modeVals.length === 1 && modeVals[0] === med) continue;
      const mis = [
        { t10: midRowT10, code: 'DATA-FREQ', message: '表の真ん中の列ではなく、人数を数えて真ん中の人をさがそう。' },
        { t10: fAtMed * 10, code: 'DATA-MODE', message: '答えは人数（度数）ではなく、値だよ。' }
      ];
      if (modeVals.length === 1) mis.push({ t10: modeVals[0] * 10, code: 'DATA-WHICH', message: 'それは最頻値だよ。中央値は、小さい順に並べたときの真ん中の人の値だよ。' });
      const rankText = ranks.length === 1 ? `${ranks[0]}番目` : `${ranks[0]}番目と${ranks[1]}番目`;
      const cumText = tb.values.map((v, i) => `${v}${c.unit}まで${cum[i]}人`).join('、');
      return {
        c, params: { ctx: c.what, values: tb.values, freqs: tb.freqs, ask: 'median' }, answerT10: med * 10, mis,
        prompt: `下の表は、${c.who}${N}人の${c.what}を調べてまとめたものです。中央値を求めなさい。`,
        display: freqDisplay(c, tb),
        hints: [
          { text: `人数の合計は ${N} 人です。小さい値から順に並べたとき、真ん中は ${rankText} の人です。` },
          { text: `小さい値から人数をたしていくと、${cumText} です。` }
        ],
        solution: `人数の合計は ${N} 人なので、真ん中は ${rankText} の人です。小さい値から人数をたしていくと、${cumText} です。${rankText}の人は${ranks.length === 1 ? '' : 'どちらも'} ${med}${c.unit} のところに入るので、中央値は ${med}${c.unit} です。`
      };
    }
    return null;
  }

  // 階級の資料の表示。form='table' は度数分布表、'histogram' はヒストグラム（main.js が SVG で描く）
  function classDisplay(c, s0, w, freqs, form) {
    const N = sum(freqs), lo = i => s0 + i * w;
    if (form === 'histogram') {
      return {
        kind: 'histogram', axisLabel: c.head.split('（')[0], unit: c.unit, start: s0, width: w, freqs, total: N,
        note: `ヒストグラムの階級の幅は${w}${c.unit}で、たとえば${lo(0)}${c.unit}以上${lo(1)}${c.unit}未満のように区切っています。`
      };
    }
    return { kind: 'classTable', head: c.head, rows: freqs.map((f, i) => ({ label: `${lo(i)}以上${lo(i + 1)}未満`, f })), total: N };
  }
  // ヒストグラムの度数の読み方（ヒント・解説で使う）
  const HIST_READ = '柱の高さがその階級の度数（人数）です。柱の上の辺から横に目盛りを読もう。';

  function genGroupedClass(r, form) {
    const c = pick(r, GROUP_CONTEXTS), hist = form === 'histogram';
    for (let t = 0; t < 600; t++) {
      const k = pick(r, [5, 6]), s0 = pick(r, c.starts), w = c.width;
      const freqs = Array.from({ length: k }, () => rint(r, 1, 9)), N = sum(freqs);
      if (N < 20 || N > 36) continue;
      const cum = cumulative(freqs), clsAt = rank => cum.findIndex(x => x >= rank);
      const ranks = N % 2 ? [(N + 1) / 2] : [N / 2, N / 2 + 1];
      const cl = ranks.map(clsAt); if (cl.length === 2 && cl[0] !== cl[1]) continue;
      const ci = cl[0], maxF = Math.max(...freqs);
      if (freqs.filter(f => f === maxF).length !== 1) continue;
      const modal = freqs.indexOf(maxF); if (modal === ci) continue;
      const midRows = k % 2 ? [(k - 1) / 2] : [k / 2 - 1, k / 2]; if (midRows.includes(ci)) continue;
      const lo = i => s0 + i * w, mark10 = i => (lo(i) * 2 + w) * 5;
      const ans = mark10(ci);
      const wrongs = [freqs[ci] * 10, lo(ci) * 10, lo(ci + 1) * 10, mark10(modal), ...midRows.map(mark10), cum[ci] * 10];
      if (wrongs.includes(ans)) continue;
      const label = i => hist ? `${lo(i)}${c.unit}以上${lo(i + 1)}${c.unit}未満` : `${lo(i)}以上${lo(i + 1)}未満`;
      const mis = [
        { t10: freqs[ci] * 10, code: 'DATA-FREQ', message: '答えるのは度数（人数）ではなく、階級値だよ。' },
        { t10: lo(ci) * 10, code: 'DATA-CLASS', message: '階級値は、階級のまん中の値だよ。（以上の値＋未満の値）÷2 で求めよう。' },
        { t10: lo(ci + 1) * 10, code: 'DATA-CLASS', message: '階級値は、階級のまん中の値だよ。（以上の値＋未満の値）÷2 で求めよう。' },
        { t10: mark10(modal), code: 'DATA-WHICH', message: `度数がいちばん多い階級${hist ? '（いちばん高い柱）' : ''}ではなく、真ん中の人が入る階級をさがそう。` },
        ...midRows.map(i => ({ t10: mark10(i), code: 'DATA-FREQ', message: hist ? '横じくの真ん中の柱ではなく、人数を数えて真ん中の人が入る階級をさがそう。' : '表の真ん中の行ではなく、人数を数えて真ん中の人が入る階級をさがそう。' }))
      ];
      const rankText = ranks.length === 1 ? `${ranks[0]}番目` : `${ranks[0]}番目と${ranks[1]}番目`;
      const cumText = cum.join('→');
      const from = hist ? '左の柱（小さい階級）' : '表の上（小さい階級）';
      const readText = hist ? `ヒストグラムから度数を読むと、左から ${freqs.join('、')} 人です。` : '';
      return {
        c, form: hist ? 'histogram' : 'table', params: { ctx: c.what, start: s0, width: w, freqs, form: hist ? 'histogram' : 'table' }, answerT10: ans, mis,
        prompt: hist
          ? `下のヒストグラムは、${c.who}${N}人の${c.what}をまとめたものです。中央値が入っている階級の階級値を求めなさい。`
          : `下の表は、${c.who}${N}人の${c.what}を度数分布表にまとめたものです。中央値が入っている階級の階級値を求めなさい。`,
        display: classDisplay(c, s0, w, freqs, hist ? 'histogram' : 'table'),
        hints: [
          { text: `${hist ? HIST_READ : ''}${N}人の真ん中は、小さいほうから数えて ${rankText} の人です。その人がどの階級に入るかをさがします。度数がいちばん多い階級とは限りません。` },
          { text: `${readText}${from}から順に度数をたしていくと（累積度数）、${cumText} です。` }
        ],
        solution: `${readText}${N}人の真ん中は ${rankText} の人です。${from}から順に度数をたしていくと（累積度数）${cumText} なので、${rankText}の人は「${label(ci)}」の階級に入ります。階級値はその階級のまん中の値なので、（${lo(ci)}＋${lo(ci + 1)}）÷2＝${dec(ans)} です。答えは ${dec(ans)}${c.unit} です。`
      };
    }
    return null;
  }

  // 相対度数（小数第2位までで割り切れる値。100倍の整数 t100 で持つ）
  const REL_MAX_FREQ = 11; // ヒストグラムの縦じくが 12 人までに収まるように（1人分の高さを 20px 以上にするため）
  function genRelFreq(r, form) {
    const c = pick(r, GROUP_CONTEXTS), hist = form === 'histogram';
    for (let t = 0; t < 600; t++) {
      const N = pick(r, [20, 25, 50]), k = N === 50 ? 6 : pick(r, [5, 6]), s0 = pick(r, c.starts), w = c.width;
      // 山の形になりやすいよう、真ん中の階級ほど選ばれやすくして1人ずつ配る（どの階級も1人以上）
      const weights = Array.from({ length: k }, (_, i) => Math.min(i + 1, k - i) + 1), W = sum(weights);
      const freqs = Array(k).fill(1);
      let guard = 0;
      while (sum(freqs) < N && guard++ < 2000) {
        let x = r() * W, i = 0; while (x >= weights[i]) { x -= weights[i]; i++; }
        if (freqs[i] < REL_MAX_FREQ) freqs[i]++;
      }
      if (sum(freqs) !== N) continue;
      const maxF = Math.max(...freqs), modalSet = freqs.map((f, i) => f === maxF ? i : -1).filter(i => i >= 0);
      // 聞く階級：いちばん上（最初）といちばん下（最後）の階級、最頻値の階級を避ける。相対度数は 0.05〜0.40
      const cand = freqs.map((f, i) => i).filter(i => i > 0 && i < k - 1 && !modalSet.includes(i) && freqs[i] * 100 >= N * 5 && freqs[i] * 100 <= N * 40);
      if (!cand.length) continue;
      const ci = pick(r, cand), f = freqs[ci];
      if ((f * 100) % N !== 0) continue; // N は 20・25・50 なので必ず割り切れる（念のため）
      const ans = (f * 100) / N, cum = cumulative(freqs);
      const lo = i => s0 + i * w, subject = c.head.split('（')[0];
      const clsText = `${lo(ci)}${c.unit}以上${lo(ci + 1)}${c.unit}未満`;
      const mis = [
        { t100: f * 100, code: 'DATA-REL-FREQ', message: '相対度数は、その階級の度数を全体の人数でわった値だよ。' },
        { t100: ans * 100, code: 'DATA-REL-PCT', message: '百分率ではなく、全体を1とした割合（小数）で答えよう。' }
      ];
      if ((N * 100) % f === 0) mis.push({ t100: (N * 100) / f, code: 'DATA-REL-INV', message: '度数÷全体の人数の順だよ。わられる数はその階級の度数。' });
      mis.push({ t100: (cum[ci] * 100) / N, code: 'DATA-REL-CUM', message: hist ? 'その階級だけの度数を使おう。左の柱からたさないよ。' : 'その階級だけの度数を使おう。上からたさないよ。' });
      const fm = hist ? 'histogram' : 'table';
      return {
        c, form: fm, answerT100: ans, mis, unit: '', answerForm: 'decimal', difficulty: hist ? 2 : 1,
        params: { ctx: c.what, start: s0, width: w, freqs, ask: ci, form: fm },
        prompt: `${hist ? `下のヒストグラムは、${c.who}${N}人の${c.what}をまとめたもの` : `下の表は、${c.who}${N}人の${c.what}を度数分布表にまとめたもの`}です。${subject}が${clsText}の階級の相対度数を求めなさい。小数で答えなさい。`,
        display: classDisplay(c, s0, w, freqs, fm),
        hints: [
          { text: `${hist ? HIST_READ : ''}相対度数＝（その階級の度数）÷（度数の合計）です。度数の合計は ${N} 人です。` },
          { text: `「${clsText}」の階級の度数は ${f} 人です。${f}÷${N} を計算しよう。` }
        ],
        solution: `${hist ? `ヒストグラムで「${clsText}」の柱の高さを読むと、度数は ${f} 人です。` : `表から「${clsText}」の階級の度数は ${f} 人です。`}度数の合計は ${N} 人なので、相対度数は（その階級の度数）÷（度数の合計）＝${f}÷${N}＝${dec2(ans)} です。答えは ${dec2(ans)} です。`
      };
    }
    return null;
  }

  function genReverseMean(r) {
    const c = pick(r, RAW_CONTEXTS.slice(0, 4));
    for (let t = 0; t < 400; t++) {
      const n = pick(r, [5, 6, 8]), m = rint(r, c.lo + 2, c.hi - 2);
      const known = Array.from({ length: n - 1 }, () => rint(r, c.lo, c.hi));
      const T = n * m, K = sum(known), x = T - K;
      if (x < c.lo || x > c.hi || x === m) continue;
      const km = meanT10(K, n - 1); if (km !== null && km === x * 10) continue;
      const mis = [
        { t10: m * 10, code: 'DATA-REVERSE', message: '平均値と同じとは限らないよ。まず全員の合計を求めよう。' },
        { t10: T * 10, code: 'DATA-REVERSE', message: 'それは全員の合計だよ。そこから、わかっている人の合計をひこう。' }
      ];
      if (km !== null) mis.push({ t10: km, code: 'DATA-REVERSE', message: 'それはわかっている人だけの平均値だよ。（平均値）×（人数）で全員の合計を求めよう。' });
      return {
        c, params: { ctx: c.what, n, mean: m, known }, answerT10: x * 10, mis,
        prompt: `${c.who}${n}人の${c.what}の平均値は ${m}${c.unit} でした。下の資料は、そのうち ${n - 1} 人の記録です。残りの1人の記録を求めなさい。`,
        display: { kind: 'cards', values: known, label: `${n - 1}人の${c.what}（${c.unit}）`, extra: '？' },
        hints: [
          { text: `（平均値）×（人数）＝（全員の合計）です。まず ${n} 人全員の合計を求めよう。` },
          { text: `全員の合計は ${m}×${n}＝${T}、わかっている ${n - 1} 人の合計は ${joinPlus(known)}＝${K} です。` }
        ],
        solution: `全員の合計は（平均値）×（人数）＝${m}×${n}＝${T} です。わかっている ${n - 1} 人の合計は ${joinPlus(known)}＝${K} なので、残りの1人は ${T}−${K}＝${x} です。答えは ${x}${c.unit} です。`
      };
    }
    return null;
  }

  // 6個のデータ（5個＋x）の中央値が M になる整数 x の個数を、外側の一定の区間も含めて数える
  function medianSolutions(known, M10) {
    const lo = Math.min(...known) - 60, hi = Math.max(...known) + 60, sols = [];
    for (let x = lo; x <= hi; x++) if (medianT10([...known, x]) === M10) sols.push(x);
    // 範囲の外では中央値が一定（端の値）なので、端で一致していれば解が無数にある
    if (sols.includes(lo) || sols.includes(hi)) return null;
    return sols;
  }
  function genReverseMedianRange(r) {
    const c = pick(r, RAW_CONTEXTS), askMedian = r() < 0.5;
    for (let t = 0; t < 600; t++) {
      const known = Array.from({ length: 5 }, () => rint(r, c.lo, c.hi)), a = asc(known);
      if (askMedian) {
        if (!(a[1] < a[2] && a[2] < a[3])) continue;
        const x = rint(r, a[1] + 1, a[3] - 1); if (x === a[2]) continue;
        const M10 = (a[2] + x) * 5;
        if (M10 === x * 10 || M10 === a[2] * 10) continue;
        const sols = medianSolutions(known, M10); if (!sols || sols.length !== 1 || sols[0] !== x) continue;
        const shown = shuffle(r, known);
        const mis = [
          { t10: M10, code: 'DATA-REVERSE', message: '\\(x\\) が中央値と同じとは限らないよ。6個のときの中央値は、真ん中の2つの平均だよ。' },
          { t10: a[2] * 10, code: 'DATA-REVERSE', message: '\\(x\\) を入れて6個を小さい順に並べ、真ん中の2つを考えよう。' }
        ];
        mis.push({ t10: M10 * 2, code: 'DATA-REVERSE', message: '真ん中の2つの和から、わかっている方の値をひこう。' });
        return {
          c, params: { ctx: c.what, known: shown, ask: 'median', M10 }, answerT10: x * 10, mis,
          prompt: `下の資料は、${c.who}6人の${c.what}で、1人の記録を \\(x\\) ${c.unit}としています。6人の記録の中央値は ${dec(M10)}${c.unit} でした。\\(x\\) は整数です。\\(x\\) の値を求めなさい。`,
          display: { kind: 'cards', values: shuffle(r, [...shown, 'x']), label: `${c.what}（${c.unit}）` },
          hints: [
            { text: 'データは6個（偶数個）なので、中央値は小さい順に並べたときの3番目と4番目の平均です。\\(x\\) 以外の5個を小さい順に並べてみよう。' },
            { text: `\\(x\\) 以外を小さい順に並べると ${listText(a)} です。中央値が ${dec(M10)} なので、真ん中の2つは ${a[2]} と \\(x\\) になります。（${a[2]}＋\\(x\\)）÷2＝${dec(M10)} を考えよう。` }
          ],
          solution: `\\(x\\) 以外を小さい順に並べると ${listText(a)} です。中央値 ${dec(M10)} は ${a[1]} と ${a[2]} の平均や ${a[2]} と ${a[3]} の平均とはちがうので、真ん中の2つは ${a[2]} と \\(x\\) です。（${a[2]}＋\\(x\\)）÷2＝${dec(M10)} より、${a[2]}＋\\(x\\)＝${dec(M10 * 2)}、\\(x\\)＝${x} です。答えは ${x}${c.unit} です。`
        };
      }
      const mx = a[4], mn = a[0], R = rint(r, mx - mn + 1, mx - mn + 8), x = mn + R;
      if (x > c.hi || R === x) continue;
      const shown = shuffle(r, known);
      const mis = [
        { t10: R * 10, code: 'DATA-RANGE', message: '範囲は（最大値）−（最小値）だよ。\\(x\\) は最大値なので、\\(x\\)−（最小値）＝範囲 になるよ。' },
        { t10: (mx + R) * 10, code: 'DATA-RANGE', message: '範囲は（最大値）−（最小値）だよ。最小値に範囲をたそう。' }
      ];
      if (mx + R === x) continue;
      return {
        c, params: { ctx: c.what, known: shown, ask: 'range', R }, answerT10: x * 10, mis,
        prompt: `下の資料は、${c.who}6人の${c.what}で、1人の記録を \\(x\\) ${c.unit}としています。\\(x\\) はこの6人の中でいちばん大きい値で、6人の記録の範囲は ${R}${c.unit} でした。\\(x\\) の値を求めなさい。`,
        display: { kind: 'cards', values: shuffle(r, [...shown, 'x']), label: `${c.what}（${c.unit}）` },
        hints: [
          { text: '範囲＝（最大値）−（最小値）です。\\(x\\) がいちばん大きい値なので、最大値は \\(x\\) です。' },
          { text: `最小値は ${mn} なので、\\(x\\)−${mn}＝${R} になります。` }
        ],
        solution: `\\(x\\) がいちばん大きい値なので、範囲＝\\(x\\)−（最小値）です。最小値は ${mn} なので、\\(x\\)−${mn}＝${R}、\\(x\\)＝${mn}＋${R}＝${x} です。答えは ${x}${c.unit} です。`
      };
    }
    return null;
  }

  function genTransfer(r) {
    const c = pick(r, RAW_CONTEXTS.slice(0, 4));
    for (let t = 0; t < 800; t++) {
      const nA = pick(r, [5, 6, 7]), nB = pick(r, [5, 6]);
      const A = Array.from({ length: nA }, () => rint(r, c.lo, c.hi)), B = Array.from({ length: nB }, () => rint(r, c.lo, c.hi));
      const medA = medianT10(A), medB = medianT10(B), meanA = meanT10(sum(A), nA), meanB = meanT10(sum(B), nB);
      if (meanA === null || meanB === null) continue;
      const ans = medA - meanB; if (ans <= 0) continue;
      const others = [meanA - medB, meanA - meanB, medA - medB, medA, meanB, meanB - medA];
      if (others.includes(ans)) continue;
      const mis = [
        { t10: meanA - medB, code: 'DATA-WHICH', message: 'A班は中央値、B班は平均値だよ。どちらの代表値を使うか確かめよう。' },
        { t10: meanA - meanB, code: 'DATA-WHICH', message: 'A班は平均値ではなく中央値を使うよ。' },
        { t10: medA - medB, code: 'DATA-WHICH', message: 'B班は中央値ではなく平均値を使うよ。' }
      ];
      const sA = asc(A);
      return {
        c, params: { ctx: c.what, A, B }, answerT10: ans, mis,
        prompt: `下の資料は、A班${nA}人とB班${nB}人の${c.what}です。A班の中央値から、B班の平均値をひいた値を求めなさい。`,
        display: { kind: 'groups', groups: [{ name: 'A班', values: A }, { name: 'B班', values: B }], label: `${c.what}（${c.unit}）` },
        hints: [
          { text: `A班は中央値（小さい順に並べた真ん中の値）、B班は平均値（合計÷人数）を求めてから、ひき算をします。A班は ${nA} 人（${nA % 2 ? '奇数' : '偶数'}）です。` },
          { text: `A班を小さい順に並べると ${listText(sA)}、B班の合計は ${joinPlus(B)}＝${sum(B)} です。` }
        ],
        solution: `A班を小さい順に並べると ${listText(sA)} なので、A班の中央値は ${dec(medA)} です。B班の平均値は ${sum(B)}÷${nB}＝${dec(meanB)} です。${dec(medA)}−${dec(meanB)}＝${dec(ans)} なので、答えは ${dec(ans)}${c.unit} です。`
      };
    }
    return null;
  }

  const GENERATORS = {
    mean_raw: genMeanRaw,
    median_odd: r => genMedian(r, true),
    median_even: r => genMedian(r, false),
    mode_range: genModeRange,
    freq_mean: genFreqMean,
    freq_mode_median: genFreqModeMedian,
    grouped_class: genGroupedClass,
    rel_freq: genRelFreq,
    reverse_mean: genReverseMean,
    reverse_median_range: genReverseMedianRange,
    transfer: genTransfer
  };

  function canonicalJSON(o) { if (Array.isArray(o)) return `[${o.map(canonicalJSON).join(',')}]`; if (o && typeof o === 'object') return `{${Object.keys(o).sort().map(k => `${JSON.stringify(k)}:${canonicalJSON(o[k])}`).join(',')}}`; return JSON.stringify(o); }

  // 表とヒストグラムのどちらで出すか。opts.form が無ければ seed から決める（同じ seed なら同じ形）
  function formOf(templateId, seed, opts) {
    if (!FORM_TEMPLATES.includes(templateId)) return null;
    if (opts && FORMS.includes(opts.form)) return opts.form;
    return FORMS[hash32(`${seed}|form|${templateId}|${COURSE_ID}`) & 1];
  }
  // opts（省略可）: { form: 'table' | 'histogram' }。復習では元の問題の form を渡して同じ形で作り直す
  function makeProblem(templateId, difficulty, seed, retry, opts) {
    const [tag, diff] = TAG_OF[templateId];
    const form = formOf(templateId, seed, opts);
    let g = null;
    for (let k = 0; k < 50 && !g; k++) g = GENERATORS[templateId](rng(hash32(`${seed}|${templateId}|${retry}|${k}|${COURSE_ID}`)), form);
    if (!g) throw new Error('問題生成に失敗しました。');
    // 相対度数は 100倍の整数（小数第2位まで）、それ以外は 10倍の整数（小数第1位まで）で持つ
    const centi = Number.isInteger(g.answerT100);
    const toText = centi ? dec2 : dec, ansScaled = centi ? g.answerT100 : g.answerT10, scaledOf = m => centi ? m.t100 : m.t10;
    const answerText = toText(ansScaled);
    // 誤答の見分け：正答と同じ値は除く。同じ値が2つあれば先のものを残す
    const seen = new Set([ansScaled]);
    const misconceptions = g.mis.filter(m => m && Number.isInteger(scaledOf(m)) && !seen.has(scaledOf(m)) && seen.add(scaledOf(m))).map(m => ({ latex: toText(scaledOf(m)), code: m.code, message: m.message }));
    const full = `【解き方】${g.solution}`;
    const decimalOnly = g.answerForm === 'decimal';
    return {
      templateId, courseId: COURSE_ID, subskillTag: tag, difficulty: g.difficulty || difficulty || diff, seed, rngVersion: RNG_VERSION,
      form: form || null, answerForm: decimalOnly ? 'decimal' : 'any',
      generatedParams: g.params, fingerprint: `${templateId}:${canonicalJSON(g.params)}`,
      prompt: g.prompt, display: g.display, unit: g.unit != null ? g.unit : g.c.unit,
      answerT10: centi ? null : g.answerT10, answerT100: centi ? g.answerT100 : null, answerLatex: answerText, answerText,
      answerSpec: { kind: 'number', canonicalValue: answerText, formPolicy: decimalOnly
        ? { form: 'decimal', acceptEquivalentDecimal: true, acceptReducedFraction: false, rejectUnreducedFraction: true, rounding: null }
        : { acceptEquivalentDecimal: true, acceptReducedFraction: true, rejectUnreducedFraction: true, rounding: null } },
      misconceptions, misconceptionCodes: [...new Set(misconceptions.map(m => m.code))],
      hintSteps: g.hints, hints: [g.hints[0].text, g.hints[1].text, full], workedSolution: full,
      eligibleForD2Mix: true, evidenceYears: [],
      provenance: 'Original generated problem structure with fictional data; no past-exam text, figures, or real data.'
    };
  }
  // 同じセットの Q7（grouped_class）と Q8（rel_freq）は、必ず一方が表、もう一方がヒストグラム。
  // opts.histogramTemplate（'grouped_class' | 'rel_freq'）でどちらをヒストグラムにするか指定できる（main.js が回ごとに交互に渡す）。
  // 指定が無ければ sessionSeed から決める。
  function histogramTemplateOf(sessionSeed, opts) {
    if (opts && FORM_TEMPLATES.includes(opts.histogramTemplate)) return opts.histogramTemplate;
    return FORM_TEMPLATES[hash32(`${sessionSeed}|histogram|${COURSE_ID}`) & 1];
  }
  function buildSession(sessionSeed, opts) {
    const used = new Set(), histT = histogramTemplateOf(sessionSeed, opts);
    return SLOT_PLAN.map(([templateId, , difficulty], index) => {
      const form = FORM_TEMPLATES.includes(templateId) ? (templateId === histT ? 'histogram' : 'table') : undefined;
      for (let retry = 0; retry < 50; retry++) {
        const p = makeProblem(templateId, difficulty, hash32(`${sessionSeed}|normal|${index}|${COURSE_ID}`), retry, form ? { form } : undefined);
        if (!used.has(p.fingerprint)) { used.add(p.fingerprint); return p; }
      }
      throw new Error('問題生成に失敗しました。');
    });
  }
  const api = { COURSE_ID, RNG_VERSION, SLOT_PLAN, FORM_TEMPLATES, coverageRequiredGroups, buildSession, histogramTemplateOf, makeProblem, hash32, dec, dec2, medianT10, meanT10 };
  if (typeof window !== 'undefined') window.DataQuestions = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}());
