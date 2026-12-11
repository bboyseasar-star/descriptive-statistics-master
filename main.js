/* ===== 採点（DOM に触らない。回帰テストが node から呼ぶ。部品 GraderCore を使う） ===== */
// 単位や文字（点・冊・m など）を書いたときは、採点せずに書き直しを促す
var DATA_UNIT_RE = /[぀-ヿ㐀-鿿]|\\text|\\mathrm|[a-wyzA-Z]/;
// 生徒の答えを安全に描き直した LaTeX（数・分数だけ。生の入力は MathJax へ渡さない）。読めないときは null
function dataStudentLatex(raw) {
  const s = String(raw || '').normalize('NFKC').replace(/[−－ー]/g, '-').replace(/\\[,:;! ]|~/g, '').replace(/\s+/g, '').replace(/\\[dt]frac/g, '\\frac');
  if (/^-?\d+(?:\.\d+)?$/.test(s)) return s;
  const dv = s.match(/^(-?\d+(?:\.\d+)?)(?:\\div|÷)(\d+(?:\.\d+)?)$/); if (dv) return `${dv[1]}\\div ${dv[2]}`;
  const f = s.match(/^(-?)\\frac\{?(-?\d+)\}?\{?(-?\d+)\}?$/) || s.match(/^(-?)\\frac\{(-?\d+)\}\{(-?\d+)\}$/);
  if (f) return `${f[1]}\\frac{${f[2]}}{${f[3]}}`;
  return null;
}
// 1問の採点。q は questions.js の問題（answerLatex・misconceptions を使う）、raw は欄の入力
function gradeAnswer(q, raw) {
  raw = String(raw == null ? '' : raw);
  if (GraderCore.isBlank(raw)) return { status: 'empty', message: '答えを入力してから決定しよう。', code: 'INCOMPLETE', raw: '', studentLatex: null };
  // 全角の英字・記号（日本語入力のままの「ｍ」「ｘ＝」など）も見分けられるよう、判定用に半角へそろえた写しを使う（採点は raw のまま）
  const probe = raw.normalize('NFKC');
  // 「10~15」のように階級（範囲）を書いたとき。採点せず書き直しを促す
  if (/~|\\sim(?![A-Za-z])|〜/.test(probe)) return { status: 'unreadable', message: '階級ではなく、1つの数で答えよう。', code: 'INCOMPLETE', raw, studentLatex: null };
  // 「x=23」のように x や = を書いたとき（Q9 は欄の前に「x =」がある）。採点せず書き直しを促す
  if (/[xX]|=/.test(probe.replace(/\\(?:times|text|mathrm)/g, ''))) return { status: 'unreadable', message: q && q.templateId === 'reverse_median_range' ? '「x =」は欄の前に書いてあるよ。数だけを入力しよう。' : '文字や = は入れずに、数だけを入力しよう。', code: 'INCOMPLETE', raw, studentLatex: null };
  const decimalOnly = !!q && q.answerForm === 'decimal';
  // 相対度数（小数で答える問題）で「20%」のように百分率の記号を付けたとき。採点せず書き直しを促す
  if (decimalOnly && /%|％/.test(probe)) return { status: 'unreadable', message: '％は付けずに、全体を1とした割合（小数）で答えよう。', code: 'INCOMPLETE', raw, studentLatex: null };
  if (DATA_UNIT_RE.test(probe.replace(/\\(?:frac|dfrac|tfrac|placeholder|left|right|cdot|times|div)/g, ''))) return { status: 'unreadable', message: q && q.unit ? '単位や文字は入れずに、数だけを入力しよう。単位は欄の右に書いてあるよ。' : '単位や文字は入れずに、数だけを入力しよう。', code: 'INCOMPLETE', raw, studentLatex: null };
  const r = Object.assign({}, GraderCore.gradeNumber(raw, q.answerLatex, decimalOnly ? { form: 'decimal' } : undefined));
  r.message = GraderCore.message(r) || '';
  if (r.status === 'unreadable' && /spaced/i.test(r.reason || '')) r.message = '数字と数字のあいだに空白が入っているよ。空白を消して書き直そう。';
  else if (r.status === 'unreadable' && !r.message) r.message = '答えを読み取れませんでした。数だけを入力しよう。';
  // 「7÷2」は計算の途中。値が合っていても「あと一歩」にする（÷ を分数と同じに扱う部品の動きをここで分ける）
  if ((r.status === 'correct' || r.status === 'notReduced') && /\\div(?![A-Za-z])|÷/.test(probe)) { r.status = 'notReduced'; r.kind = 'unfinished'; r.message = '計算を最後までして、1つの数で答えよう。'; }
  // 小数で答える問題（相対度数）で、値は合っているが分数・わり算の式で書いたとき。×で採点する
  if (r.status === 'wrong' && r.reason === 'decimalOnly') {
    if (/\\div(?![A-Za-z])|÷/.test(probe)) { r.status = 'notReduced'; r.kind = 'unfinished'; r.code = 'UNFINISHED'; r.message = '計算を最後までして、小数で答えよう。'; }
    else { r.status = 'notReduced'; r.kind = 'notation'; r.code = 'DECIMAL_ONLY'; r.message = '小数で答えよう。'; } // 値は合っている分数：×（書き方）
  }
  else if (r.status === 'correct') r.code = '';
  else if (r.status === 'notReduced') { r.code = 'NOT_REDUCED'; r.message = r.message || ''; }
  else if (r.status === 'negDenominator') r.code = 'NEG_DENOMINATOR';
  else if (r.status === 'wrong' && r.reason === 'expression') {
    // 値は合っているが計算の途中（32-14、\\frac{3+4}{2} など）。×のまま「あと一歩」にする
    r.status = 'notReduced'; r.kind = 'unfinished'; r.code = 'UNFINISHED'; r.message = '計算を最後までして、1つの数で答えよう。';
  } else if (r.status === 'wrong' && r.reason === 'mixedNumber') {
    // 帯分数。値が合っていれば「書き方」、違えば値の誤りとして扱う
    const m = probe.replace(/\s+/g, '').replace(/\\[dt]frac/g, '\\frac').match(/^(-?)(\d+)\\frac\{?(\d+)\}?\{?(\d+)\}?$/);
    let same = false;
    if (m) { try { const st = GraderCore.gradeNumber(`${m[1]}\\frac{${Number(m[2]) * Number(m[4]) + Number(m[3])}}{${m[4]}}`, q.answerLatex).status; same = st === 'correct' || st === 'notReduced'; } catch (_) { same = false; } }
    if (same) { r.status = 'notReduced'; r.kind = 'notation'; r.code = 'MIXED_NUMBER'; r.message = '帯分数は使わずに、小数か仮分数で書こう。'; }
    else r.code = 'WRONG_VALUE';
  } else if (r.status === 'wrong') {
    r.code = 'WRONG_VALUE';
    // よくある誤答（並べ替え忘れ・度数の無視・個数のまちがい など）は、合う一言を出す
    for (const m of (q.misconceptions || [])) {
      let hit = false;
      try { hit = GraderCore.gradeNumber(raw, m.latex).status === 'correct'; } catch (_) { hit = false; }
      if (hit) { r.code = m.code; r.message = m.message; break; }
    }
  } else r.code = 'INCOMPLETE';
  r.raw = raw;
  r.studentLatex = consumes(r) ? dataStudentLatex(raw) : null;
  return r;
}
// 採点する（1問を消費する）答えか。空欄・書きかけ・読めない答えは採点しない
function consumes(r) { return !!r && r.status !== 'empty' && r.status !== 'unreadable'; }

// ===== 共通の小さな部品（linear-equation-master の手本と同じ） =====
// 入力欄の「決定」を、実キーの Enter（GraderCore.setupMathField の onEnter）と、仮想キーボードの ↵（MathLive の change）の
// 両方で受ける。change は欄からフォーカスが外れたときにも出るので、欄にフォーカスがあるときだけ受ける。
// 同じ操作で両方が来ても、400ms 以内の2回目は無視して二重採点を防ぐ。欄ごとに1回だけ。
function bindMathFieldSubmit(mf, onSubmit) {
  if (!mf || mf.dataset.submitBound) return; mf.dataset.submitBound = '1';
  let last = 0; const fire = () => { const now = Date.now(); if (now - last < 400) return; last = now; onSubmit(); };
  if (window.GraderCore) window.GraderCore.setupMathField(mf, { onEnter: event => { if (!event.repeat) fire(); } });
  mf.addEventListener('change', () => { const focused = typeof mf.hasFocus === 'function' ? mf.hasFocus() : document.activeElement === mf; if (focused) fire(); });
}
// 仮想キーボードが出ている間は、<html> に vk-open を付けて高さ固定をゆるめ（CSS 側）、
// getTargets() が返す要素（入力欄・判定・決定ボタン）がキーボードの上に見えるようにスクロールする。閉じたら先頭へ戻す。
function followVirtualKeyboard(getTargets) {
  const vk = window.mathVirtualKeyboard; if (!vk || followVirtualKeyboard.bound) return; followVirtualKeyboard.bound = true;
  followVirtualKeyboard.getTargets = getTargets;
  const update = () => {
    const h = Math.round((vk.boundingRect && vk.boundingRect.height) || 0), open = vk.visible !== false && h > 0, root = document.documentElement;
    const was = root.classList.contains('vk-open'); root.classList.toggle('vk-open', open); root.style.setProperty('--vk-height', `${open ? h : 0}px`);
    if (!open) { if (was) { const msgBox = document.getElementById('next') && document.getElementById('message'); if (msgBox) msgBox.scrollIntoView({ block: 'end' }); else window.scrollTo(0, 0); } return; }
    requestAnimationFrame(() => {
      // 隠れている要素（位置が 0,0 で大きさの無いもの）は位置合わせの対象から外す
      const els = (followVirtualKeyboard.getTargets() || []).filter(e => { if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 || r.height > 0 || r.top !== 0 || r.left !== 0; }); if (!els.length) return;
      const rects = els.map(e => e.getBoundingClientRect()), top = Math.min(...rects.map(r => r.top)), bottom = Math.max(...rects.map(r => r.bottom));
      const visibleBottom = window.innerHeight - h - 8; let dy = 0;
      if (bottom > visibleBottom) dy = bottom - visibleBottom; if (top - dy < 8) dy = top - 8;
      if (dy) window.scrollBy(0, dy);
    });
  };
  vk.addEventListener('geometrychange', update); window.addEventListener('resize', update);
  // 開いた・閉じた直後は大きさがまだ決まっていないことがあるので、少し待って測り直す
  vk.addEventListener('virtual-keyboard-toggle', () => { update(); setTimeout(update, 120); setTimeout(update, 360); });
  followVirtualKeyboard.update = update;
}

(function () {
  'use strict';
  const Q = window.DataQuestions, TOTAL_QUESTIONS = 10, PASS_THRESHOLD = 9;
  const KEYS = { course: `nyushi-daimon2:v2:course:${Q.COURSE_ID}`, history: `nyushi-daimon2:v2:history:${Q.COURSE_ID}` };
  const memory = new Map();
  const store = { get(k) { try { return localStorage.getItem(k); } catch (_) { return memory.get(k) || null; } }, set(k,v) { try { localStorage.setItem(k,v); } catch (_) { memory.set(k,v); } }, remove(k) { try { localStorage.removeItem(k); } catch (_) { memory.delete(k); } } };
  let state = { screen: 'HOME', sessionMode: 'normal', questions: [], index: 0, answers: [], round: 0 };
  const app = document.getElementById('app');
  function safeJSON(key, fallback) { try { const v = JSON.parse(store.get(key)); return v && v.schemaVersion === 2 ? v : fallback; } catch (_) { return fallback; } }
  function data() { return safeJSON(KEYS.course, { schemaVersion: 2, rngVersion: Q.RNG_VERSION, highest: 0, failed: [] }); }
  function history() { return safeJSON(KEYS.history, { schemaVersion: 2, items: [] }).items; }
  function saveCourse(patch) { store.set(KEYS.course, JSON.stringify({ ...data(), ...patch, schemaVersion: 2, rngVersion: Q.RNG_VERSION })); }
  function typeset() { return window.MathJax && MathJax.typesetPromise ? MathJax.typesetPromise([app]).catch(() => {}) : Promise.resolve(); }
  function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c])); }
  let handwriting;
  function setupHandwriting() {
    const canvas = document.createElement('canvas');
    canvas.id = 'handwriting-canvas';
    canvas.className = 'handwriting-canvas hidden';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.append(canvas);
    const ink = { canvas, ctx: canvas.getContext('2d'), mode: 'pen', pointerId: null, drawing: false, hasMarks: false, visible: false, active: false };
    const protectedTarget = target => Boolean(target.closest('button, math-field, input, textarea, select, a, [role="button"], label, .ML__keyboard, .ML__keyboard *, [class^="MLK__"], [class*=" MLK__"]'));
    const configure = () => { ink.ctx.lineCap = 'round'; ink.ctx.lineJoin = 'round'; ink.ctx.lineWidth = ink.mode === 'eraser' ? 23 : 3; ink.ctx.globalCompositeOperation = ink.mode === 'eraser' ? 'destination-out' : 'source-over'; };
    const resize = () => {
      if (!ink.visible) return;
      const old = document.createElement('canvas'), oldWidth = canvas.width, oldHeight = canvas.height;
      if (oldWidth && oldHeight) { old.width = oldWidth; old.height = oldHeight; old.getContext('2d').drawImage(canvas, 0, 0); }
      const ratio = Math.max(1, window.devicePixelRatio || 1);
      canvas.width = Math.ceil(window.innerWidth * ratio); canvas.height = Math.ceil(window.innerHeight * ratio);
      canvas.style.width = `${window.innerWidth}px`; canvas.style.height = `${window.innerHeight}px`;
      ink.ctx.setTransform(1, 0, 0, 1, 0, 0);
      ink.ctx.globalCompositeOperation = 'source-over';
      if (oldWidth && oldHeight) ink.ctx.drawImage(old, 0, 0, oldWidth, oldHeight, 0, 0, canvas.width, canvas.height);
      ink.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      configure();
    };
    const endStroke = () => { ink.drawing = false; ink.pointerId = null; ink.ctx.beginPath(); };
    const draw = (event, dot = false) => {
      configure();
      const x = event.clientX, y = event.clientY;
      if (dot) { ink.ctx.beginPath(); ink.ctx.arc(x, y, ink.mode === 'eraser' ? 11.5 : 1.5, 0, Math.PI * 2); ink.ctx.fill(); }
      else { ink.ctx.lineTo(x, y); ink.ctx.stroke(); }
      ink.ctx.beginPath(); ink.ctx.moveTo(x, y); ink.hasMarks = true; updateHandwritingControls();
    };
    document.addEventListener('pointerdown', event => {
      if (!ink.visible || !ink.active || event.button > 0 || protectedTarget(event.target)) return;
      ink.drawing = true; ink.pointerId = event.pointerId; draw(event, true);
      if (event.cancelable) event.preventDefault();
    }, { capture: true, passive: false });
    document.addEventListener('pointermove', event => {
      if (!ink.drawing || event.pointerId !== ink.pointerId) return;
      if (protectedTarget(event.target)) { endStroke(); return; }
      draw(event);
      if (event.cancelable) event.preventDefault();
    }, { capture: true, passive: false });
    document.addEventListener('pointerup', event => { if (event.pointerId === ink.pointerId) endStroke(); }, true);
    document.addEventListener('pointercancel', event => { if (event.pointerId === ink.pointerId) endStroke(); }, true);
    window.addEventListener('resize', resize);
    handwriting = {
      setVisible(visible) { ink.visible = visible; canvas.classList.toggle('hidden', !visible); if (visible) resize(); else { ink.active = false; this.clear(); } },
      toggle(mode) { ink.active = !(ink.active && ink.mode === mode); ink.mode = mode; configure(); updateHandwritingControls(); },
      deactivate() { ink.active = false; updateHandwritingControls(); },
      clear() { ink.ctx.clearRect(0, 0, window.innerWidth, window.innerHeight); ink.hasMarks = false; endStroke(); updateHandwritingControls(); },
      get mode() { return ink.mode; }, get active() { return ink.active; }, get hasMarks() { return ink.hasMarks; }
    };
  }
  function updateHandwritingControls() {
    if (!handwriting) return;
    const pen = document.getElementById('handwriting-pen'), eraser = document.getElementById('handwriting-eraser'), clear = document.getElementById('handwriting-clear');
    if (!pen || !eraser || !clear) return;
    pen.setAttribute('aria-pressed', String(handwriting.active && handwriting.mode === 'pen'));
    eraser.setAttribute('aria-pressed', String(handwriting.active && handwriting.mode === 'eraser'));
    clear.disabled = !handwriting.hasMarks;
  }
  function bindHandwritingControls() {
    handwriting.setVisible(true);
    handwriting.clear();
    handwriting.deactivate();
    document.getElementById('handwriting-pen').onclick = () => handwriting.toggle('pen');
    document.getElementById('handwriting-eraser').onclick = () => handwriting.toggle('eraser');
    document.getElementById('handwriting-clear').onclick = () => handwriting.clear();
    updateHandwritingControls();
  }
  function renderHome() { state.screen = 'HOME'; const list = history(); app.innerHTML = `<section class="home"><div class="home-start"><div><h1><span class="emoji-icon">👹</span> 高校入試対策シリーズ<br>～大問2・代表値・データ読み取り～</h1><button class="primary" id="start">▶ スタート！</button><a class="legal-link" href="legal.html">このアプリについて</a></div></div><aside class="history-card"><h2>学習の履歴</h2><div class="history-list">${list.length ? list.map(x => `<div class="history-item"><time>${esc(x.when)}</time><strong>${x.status === 'clear' ? 'クリア' : x.status === 'interrupted' ? '中断' : '挑戦中'}　${x.score} / ${TOTAL_QUESTIONS}</strong></div>`).join('') : '<p class="empty">まだ記録はありません。</p>'}</div><div class="history-actions"><button class="danger" id="erase">この端末の記録を消す</button></div></aside></section>`; document.getElementById('start').onclick = startNormal; document.getElementById('erase').onclick = () => { if (confirm('このアプリの記録だけを消します。よろしいですか？')) { store.remove(KEYS.course); store.remove(KEYS.history); renderHome(); } }; }
  // Q7・Q8 のどちらをヒストグラムにするかは、この端末で回ごとに交互にする（初回は seed から決める）
  function startNormal() {
    const seed = (Date.now() >>> 0), prev = data().histogramTemplate, T = Q.FORM_TEMPLATES;
    const histogramTemplate = T.includes(prev) ? T[1 - T.indexOf(prev)] : Q.histogramTemplateOf(seed);
    saveCourse({ histogramTemplate });
    state = { screen: 'QUESTION', sessionMode: 'normal', questions: Q.buildSession(seed, { histogramTemplate }), index: 0, answers: [], round: 0 }; renderQuestion();
  }
  function mathText(latex) { return `\\(${latex}\\)`; }
  // 正しい答え（数＋単位）。x を答える問題は x= を付ける
  function answerHtml(p) { return `${mathText((p.templateId === 'reverse_median_range' ? 'x=' : '') + p.answerLatex)}<span class="unit-text">${esc(p.unit)}</span>`; }
  function cell(v) { return v === 'x' ? mathText('x') : esc(v); }
  // 資料の表示（カード列・値―度数表・階級―度数分布表・2つの班）
  function displayHtml(d) {
    if (!d) return '';
    if (d.kind === 'cards') return `<figure class="data-block"><figcaption>${esc(d.label)}</figcaption><div class="data-cards">${d.values.map(v => `<span class="data-card${v === 'x' ? ' is-unknown' : ''}">${cell(v)}</span>`).join('')}</div></figure>`;
    if (d.kind === 'groups') return `<figure class="data-block"><figcaption>${esc(d.label)}</figcaption>${d.groups.map(g => `<div class="data-group"><span class="group-name">${esc(g.name)}</span><div class="data-cards">${g.values.map(v => `<span class="data-card">${cell(v)}</span>`).join('')}</div></div>`).join('')}</figure>`;
    if (d.kind === 'freqTable') return `<div class="table-wrap"><table class="data-table freq-table"><tbody><tr><th scope="row">${esc(d.valueHead)}</th>${d.values.map(v => `<td>${esc(v)}</td>`).join('')}<td class="total">計</td></tr><tr><th scope="row">${esc(d.freqHead)}</th>${d.freqs.map(f => `<td>${esc(f)}</td>`).join('')}<td class="total">${esc(d.total)}</td></tr></tbody></table></div>`;
    if (d.kind === 'histogram') return histogramHtml(d);
    if (d.kind === 'classTable') return `<div class="table-wrap"><table class="data-table class-table"><thead><tr><th scope="col">${esc(d.head)}</th><th scope="col">度数（人）</th></tr></thead><tbody>${d.rows.map(rw => `<tr><td>${esc(rw.label)}</td><td>${esc(rw.f)}</td></tr>`).join('')}<tr class="total"><td>計</td><td>${esc(d.total)}</td></tr></tbody></table></div>`;
    return '';
  }
  // ヒストグラム（SVG）。横じくの目盛りは階級の境目、縦じくは1人ごとの薄い線。柱の上に度数は書かない（目で読む練習）。
  // 画面には数を出さないが、読み上げ用に aria-label で度数を伝える。大きさは viewBox で縮む
  const HIST = { barW: 56, left: 46, right: 58, top: 30, bottom: 34, maxPlot: 240, minUnit: 20, maxUnit: 26 };
  function histogramHtml(d) {
    const k = d.freqs.length, maxF = Math.max(...d.freqs);
    let yMax = maxF + 1; if (yMax % 2) yMax++;
    const unitPx = Math.max(HIST.minUnit, Math.min(HIST.maxUnit, HIST.maxPlot / yMax)), plotH = unitPx * yMax, plotW = HIST.barW * k;
    const W = HIST.left + plotW + HIST.right, H = HIST.top + plotH + HIST.bottom, x0 = HIST.left, y0 = HIST.top + plotH;
    const yStep = yMax <= 12 ? 1 : 2, fx = n => +n.toFixed(2);
    const lo = i => d.start + i * d.width;
    const parts = [];
    for (let v = 1; v <= yMax; v++) { const y = fx(y0 - v * unitPx); parts.push(`<line class="hist-grid" x1="${x0}" y1="${y}" x2="${x0 + plotW}" y2="${y}"/>`); }
    for (let v = 0; v <= yMax; v += yStep) { const y = fx(y0 - v * unitPx); parts.push(`<line class="hist-tick" x1="${x0 - 5}" y1="${y}" x2="${x0}" y2="${y}"/><text class="hist-num" x="${x0 - 9}" y="${y}" text-anchor="end" dominant-baseline="central">${esc(v)}</text>`); }
    d.freqs.forEach((f, i) => { if (f > 0) parts.push(`<rect class="hist-bar" x="${x0 + i * HIST.barW}" y="${fx(y0 - f * unitPx)}" width="${HIST.barW}" height="${fx(f * unitPx)}"/>`); });
    for (let i = 0; i <= k; i++) { const x = x0 + i * HIST.barW; parts.push(`<line class="hist-tick" x1="${x}" y1="${y0}" x2="${x}" y2="${y0 + 5}"/><text class="hist-num" x="${x}" y="${y0 + 20}" text-anchor="middle">${esc(lo(i))}</text>`); }
    parts.push(`<line class="hist-axis" x1="${x0}" y1="${y0}" x2="${x0 + plotW + 12}" y2="${y0}"/><line class="hist-axis" x1="${x0}" y1="${y0}" x2="${x0}" y2="${HIST.top - 8}"/>`);
    parts.push(`<text class="hist-unit" x="${x0 + plotW + 16}" y="${y0 + 20}" text-anchor="start">（${esc(d.unit)}）</text><text class="hist-unit" x="${x0}" y="${HIST.top - 14}" text-anchor="middle">（人）</text>`);
    const aria = `ヒストグラム。横じくは${d.axisLabel}（${d.unit}）、縦じくは人数（人）。` + d.freqs.map((f, i) => `${lo(i)}${d.unit}以上${lo(i + 1)}${d.unit}未満は${f}人`).join('、') + `。合計${d.total}人。`;
    return `<figure class="data-block histogram-block">${d.note ? `<p class="hist-note">${esc(d.note)}</p>` : ''}<svg class="histogram" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" preserveAspectRatio="xMinYMin meet" role="img" aria-label="${esc(aria)}">${parts.join('')}</svg></figure>`;
  }
  // 生徒の答えの表示（描き直した LaTeX があれば数式で、無ければ MathJax にかけない文字で）
  function studentAnswerHtml(entry) {
    if (entry.code === 'GIVE_UP') return mathText('\\text{ギブアップ（答えを見た）}');
    if (!entry.raw) return mathText('\\text{未入力}');
    if (entry.studentLatex) return mathText(entry.studentLatex);
    return `<span class="mathjax_ignore tex2jax_ignore raw-answer">${esc(entry.raw)}</span>`;
  }
  function feedbackView(r) {
    if (r.status === 'correct') return { cls: 'is-correct', icon: '○', title: '○ 正解' };
    if (r.status === 'negDenominator') return { cls: 'is-partial', icon: '△', title: '△ 書き直そう', note: 'この答えは正解には数えません。' };
    if (r.status === 'notReduced' && r.kind === 'unfinished') return { cls: 'is-unfinished', icon: '×', title: '× 不正解（あと一歩）' };
    if (r.status === 'notReduced') return { cls: 'is-notation', icon: '×', title: '× 不正解（書き方）' };
    return { cls: 'bad is-wrong', icon: '×', title: '× 不正解' };
  }
  // 結果一覧の印（×は あと一歩／書き方／値の誤り を分ける）
  function markOf(r) {
    if (r.status === 'correct') return '○';
    if (r.status === 'negDenominator') return '△';
    if (r.status === 'notReduced') return r.kind === 'unfinished' ? '×（あと一歩）' : '×（書き方）';
    return '×';
  }
  const NEXT_GUARD_MS = 500;
  let lockedAt = 0;
  // 「次へ」（ボタン・ロック中の Enter・↵）。採点・ギブアップから 500ms は受け付けない（Enter の続きで飛ばさないため）
  function goNext() {
    if (Date.now() - lockedAt < NEXT_GUARD_MS) return;
    if (!document.getElementById('next')) return;
    next();
  }
  // 採点後・ギブアップ後：欄は read-only（disabled にするとフォーカスが BODY に落ちて Enter で進めない）にして「次へ」へフォーカス
  function lockFields() {
    lockedAt = Date.now();
    document.querySelectorAll('[data-answer-field]').forEach(field => {
      field.dataset.locked = '1';
      try { field.readOnly = true; } catch (_) {}
      field.setAttribute('read-only', '');
    });
  }
  function focusNext() {
    const nextButton = document.getElementById('next');
    if (!nextButton) return;
    nextButton.onclick = goNext;
    const typing = document.activeElement && document.activeElement.matches && document.activeElement.matches('[data-answer-field]');
    if (!(window.mathVirtualKeyboard && mathVirtualKeyboard.visible) || !typing) nextButton.focus({ preventScroll: true });
    // 判定文が長くても「次へ」が見えるよう、枠の中（せまい画面ではページ）をそこまで動かす
    nextButton.scrollIntoView({ block: 'nearest' });
  }
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229 || e.repeat || state.screen !== 'QUESTION') return;
    const field = document.querySelector('[data-answer-field]');
    if (!field || !field.dataset.locked) return;
    if (e.target && e.target.closest && e.target.closest('button, a, math-field, input, textarea, select')) return;
    e.preventDefault();
    goNext();
  });
  function submit() {
    const fields = [...document.querySelectorAll('[data-answer-field]')], submitButton = document.getElementById('submit');
    if (fields.length && fields[0].dataset.locked) { goNext(); return; }
    if (!fields.length || !submitButton || submitButton.hidden) return;
    const p = state.questions[state.index];
    let r;
    try { r = gradeAnswer(p, fields[0].value || ''); }
    catch (_) { r = { status: 'unreadable', kind: 'incomplete', reason: 'ERROR', message: '答えを読み取れませんでした。書き方を確かめよう。' }; }
    if (!consumes(r)) {
      // 空欄・書きかけは採点しない・消費しない・記録しない。そのまま入力を続けられる
      const box = document.getElementById('message');
      box.innerHTML = `<div class="feedback is-pending" role="status"><div class="answer-reaction" aria-hidden="true">?</div><div><strong>${esc(r.message || '答えを入力してから決定しよう。')}</strong></div></div>`;
      if (followVirtualKeyboard.update) followVirtualKeyboard.update();
      fields[0].focus();
      return;
    }
    lockAndRecord(r);
  }
  function lockAndRecord(r) {
    lockFields();
    document.getElementById('hint').disabled = true;
    const submitButton = document.getElementById('submit'); submitButton.disabled = true; submitButton.hidden = true;
    const p = state.questions[state.index], ok = r.status === 'correct';
    const entry = { p, ok, mark: markOf(r), code: r.code || '', raw: r.raw || '', studentLatex: r.studentLatex || null };
    state.answers.push(entry);
    const view = feedbackView(r), box = document.getElementById('message');
    const msg = (r.message || view.note) ? `<p class="judge-message">${esc([r.message, view.note].filter(Boolean).map(t => /[。！？!?]$/.test(t) ? t : t + '。').join(''))}</p>` : '';
    box.innerHTML = `<div class="feedback ${view.cls}"><div class="answer-reaction" aria-hidden="true">${view.icon}</div><div><strong>${view.title}</strong>${ok ? '<p>次の問題へ進もう。</p>' : `${msg}<p>あなたの答え：${studentAnswerHtml(entry)}</p><p>正しい答え：${answerHtml(p)}</p><p class="helper">解き方は右の「ヒント・解説」を見よう。</p>`}</div></div><button class="primary" id="next">${state.index + 1 === state.questions.length ? '結果を見る' : '次へ'}</button>`;
    // まちがえたときの解き方は、左の枠に収まるよう右の「ヒント・解説」に出す（ギブアップと同じ場所）
    if (!ok) { const support = document.getElementById('support-content'); if (support && !support.querySelector('.final-step')) { support.insertAdjacentHTML('beforeend', `<section class="hint-step final-step"><div class="hint-step-heading"><strong>解き方</strong></div><p>${String(p.workedSolution).replace(/^【解き方】/, '')}</p></section>`); support.lastElementChild.scrollIntoView({ block: 'nearest' }); } }
    focusNext();
    if (followVirtualKeyboard.update) followVirtualKeyboard.update();
    if (ok && window.confetti) confetti({ particleCount: 38, spread: 52, startVelocity: 24, origin: { x: .35, y: .58 }, colors: ['#235a9f', '#64a6e8', '#f4c95d'] });
    typeset().then(() => { const n = document.getElementById('next'); if (n) n.scrollIntoView({ block: 'nearest' }); });
  }
  function next() { state.index++; state.index < state.questions.length ? renderQuestion() : finish(); }
  function finish() { state.screen = 'RESULT'; const score = state.answers.filter(a => a.ok).length; if (state.sessionMode === 'normal') { const failed = state.answers.filter(a => !a.ok).map(a => ({ templateId: a.p.templateId, tag: a.p.subskillTag, difficulty: a.p.difficulty, seed: a.p.seed, form: a.p.form || null })); saveCourse({ highest: Math.max(data().highest || 0, score), failed }); const items = [{ when: new Date().toLocaleString('ja-JP'), score, status: score >= PASS_THRESHOLD ? 'clear' : 'challenging' }, ...history()].slice(0,20); store.set(KEYS.history, JSON.stringify({ schemaVersion: 2, items })); if (score >= PASS_THRESHOLD && window.confetti) confetti({ particleCount: 110, spread: 70, origin: { y: .65 } }); } renderResult(score); }
  function renderResult(score) { const failures = state.answers.filter(a => !a.ok); const normal = state.sessionMode === 'normal'; app.innerHTML = `<section class="screen"><article class="result-body"><p>${normal ? (score >= PASS_THRESHOLD ? 'クリア！ よくできました。' : 'もう一度、解き方を確かめよう。') : (failures.length ? 'もう一度、まちがいを直そう。' : '復習できました！')}</p><div class="score">${score} / ${state.questions.length}</div><div class="review-list">${state.answers.map((a,i) => `<div class="review-item"><strong class="${a.ok ? 'ok' : 'ng'}">Q${i+1} ${a.mark || (a.ok ? '○' : '×')}</strong><div>あなたの答え：${studentAnswerHtml(a)}</div><div>正答：${answerHtml(a.p)}</div></div>`).join('')}</div><div class="result-actions">${failures.length ? '<button class="primary" id="review">まちがいだけ復習</button>' : ''}<button class="secondary" id="again">もう一度</button><button class="secondary" id="home">ホームへ</button></div></article></section>`; document.getElementById('again').onclick = startNormal; document.getElementById('home').onclick = renderHome; const review = document.getElementById('review'); if (review) review.onclick = startReview; typeset(); }
  function startReview() { const failed = state.answers.filter(a => !a.ok); const questions = failed.map((a,i) => Q.makeProblem(a.p.templateId, a.p.difficulty, Q.hash32(`${a.p.seed}|review|${state.round}|${i}`), 0, a.p.form ? { form: a.p.form } : undefined)); state = { screen: 'QUESTION', sessionMode: 'review', questions, index: 0, answers: [], round: state.round + 1 }; renderQuestion(); }
  function quit() { if (state.sessionMode === 'normal' && confirm('中断してホームへ戻りますか？')) { if (!state.answers.length) { renderHome(); return; } const items = [{ when: new Date().toLocaleString('ja-JP'), score: state.answers.filter(a => a.ok).length, status: 'interrupted' }, ...history()].slice(0,20); store.set(KEYS.history, JSON.stringify({ schemaVersion: 2, items })); renderHome(); } else if (state.sessionMode === 'review' && confirm('復習をやめてホームへ戻りますか？')) renderHome(); }
  function renderQuestion() {
    state.screen = 'QUESTION';
    window.scrollTo(0, 0);
    const p = state.questions[state.index], n = state.index + 1, denom = state.questions.length;
    app.innerHTML = `<section class="screen play"><header class="topbar"><button class="secondary" id="quit">中断</button><h2>${state.sessionMode === 'review' ? 'まちがいだけ復習' : '代表値・データ読み取り'}</h2><strong>Q ${n} / ${denom}</strong></header><div class="progress"><span style="width:${(n - 1) / denom * 100}%"></span></div><div class="work-layout"><article class="problem-card"><p class="question">${esc(p.prompt)}</p>${displayHtml(p.display)}<label for="answer-field">答えを入力</label><div class="answer-line">${p.templateId === 'reverse_median_range' ? `<span class="answer-prefix" aria-hidden="true">${mathText('x=')}</span>` : ''}<div class="input-wrap answer-input-wrap"><math-field id="answer-field" data-answer-field aria-label="答えを数で入力してください"></math-field></div><span class="answer-unit">${esc(p.unit)}</span>${p.answerForm === 'decimal' ? '' : '<div class="tools input-tools"><button class="secondary" id="insert-fraction" type="button">分数</button></div>'}</div><p class="helper">${p.answerForm === 'decimal' ? '※ 数だけを小数で入力してね（分数や％は使わない）。' : '※ 数だけを入力してね（単位は入れなくてよい）。小数でも分数でもよいよ（帯分数は使わない）。'}</p><div class="tools"><button class="primary" id="submit" disabled>決定</button></div><div id="message"></div></article><aside class="support-card"><h2>ヒント・解説</h2><button class="secondary hint-button" id="hint">ヒント1を見る</button><div class="support-content" id="support-content"><p>資料をよく見ながら、ヒントを順に使おう。</p></div></aside></div></section>`;
    document.querySelector('.helper').insertAdjacentHTML('afterend', '<div class="handwriting-tools" role="group" aria-label="手書きメモ"><button class="secondary" id="handwriting-pen" type="button" aria-pressed="false">ペン</button><button class="secondary" id="handwriting-eraser" type="button" aria-pressed="false">消しゴム</button><button class="secondary" id="handwriting-clear" type="button" disabled>全消去</button></div>');
    bindHandwritingControls();
    document.getElementById('quit').onclick = quit;
    document.getElementById('hint').onclick = showHint;
    document.getElementById('submit').onclick = submit;
    let activeField = document.getElementById('answer-field');
    // ボタンで式を入れる。√・分数はプレースホルダ型で、入れたあとカーソルを枠の中へ置く
    const insertMath = (latex) => {
      const field = activeField || document.getElementById('answer-field');
      if (!field || field.dataset.locked) return;
      let inserted = false;
      try { field.insert(latex, { selectionMode: 'placeholder', focus: true }); inserted = true; } catch (_) {}
      if (!inserted) { try { field.executeCommand(['insert', latex, { selectionMode: 'placeholder', focus: true }]); } catch (_) {} }
      field.focus();
    };
    const fractionButton = document.getElementById('insert-fraction');
    if (fractionButton) fractionButton.onclick = () => insertMath('\\frac{#0}{#?}');
    const fields = [...document.querySelectorAll('[data-answer-field]')], submitButton = document.getElementById('submit');
    customElements.whenDefined('math-field').then(() => {
      submitButton.disabled = false;
      fields.forEach(field => {
        field.addEventListener('focus', () => { activeField = field; });
        // Enter は部品の capture の keydown で受ける（IME 変換中・押しっぱなしでは決定しない）。欄ごとに1回だけ
        bindMathFieldSubmit(field, submit);
        // 空白キーで数字がくっつかない（-2 5 が -25 にならない）ように、空白を \\: として残す。採点では書きかけ扱い
        try { field.mathModeSpace = '\\:'; } catch (_) {}
      });
      followVirtualKeyboard(() => [document.querySelector('.answer-line'), document.querySelector('#message'), document.querySelector('#submit:not([hidden])'), document.querySelector('#next')]);
      fields[0].focus();
      if (followVirtualKeyboard.update) followVirtualKeyboard.update();
    }).catch(() => {});
    typeset();
  }
  function showHint() {
    const p = state.questions[state.index], support = document.getElementById('support-content'), button = document.getElementById('hint'), count = Number(support.dataset.hints || 0);
    if (count < p.hintSteps.length) {
      support.dataset.hints = count + 1;
      const step = p.hintSteps[count];
      support.insertAdjacentHTML('beforeend', `<section class="hint-step"><div class="hint-step-heading"><span class="hint-step-badge">${count + 1}</span><strong>ヒント${count + 1}</strong></div><p>${esc(step.text)}</p>${step.formula ? `<p class="formula-label">乗法公式</p><div class="hint-math">${mathText(step.formula)}</div>` : ''}${step.math ? `<div class="hint-math">${mathText(step.math)}</div>` : ''}</section>`);
      button.textContent = count + 1 < p.hintSteps.length ? `ヒント${count + 2}を見る` : '答えを見る';
      typeset().then(() => support.scrollTo({ top: support.scrollHeight, behavior: 'smooth' }));
      return;
    }
    if (!confirm('⚠️ 次のヒントは答えだよ！ この問題はギブアップになります。')) return;
    lockFields();
    button.disabled = true; const submitButton = document.getElementById('submit'); submitButton.disabled = true; submitButton.hidden = true;
    state.answers.push({ p, ok: false, code: 'GIVE_UP', raw: '' });
    support.insertAdjacentHTML('beforeend', `<section class="hint-step final-step"><div class="hint-step-heading"><strong>答え・解説</strong></div><p>${p.workedSolution}</p></section>`);
    document.getElementById('message').innerHTML = `<div class="feedback bad"><strong>答えまで確認しました。</strong></div><button class="primary" id="next">${state.index + 1 === state.questions.length ? '結果を見る' : '次へ'}</button>`;
    focusNext();
    if (followVirtualKeyboard.update) followVirtualKeyboard.update();
    typeset().then(() => support.scrollTo({ top: support.scrollHeight, behavior: 'smooth' }));
  }
  setupHandwriting();
  const renderHomeBase = renderHome, renderResultBase = renderResult;
  renderHome = function () { handwriting.setVisible(false); return renderHomeBase(); };
  renderResult = function (score) { handwriting.setVisible(false); return renderResultBase(score); };
  renderHome();
}());
