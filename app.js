'use strict';
/* =========================================================
   きぶん記録 — 生活・体調・気分モニタリング
   データはすべてこの端末のブラウザ内(localStorage)に保存。
   ========================================================= */

// ---------- 小さな道具 ----------
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
const today = () => ymd(new Date());
const WD = '日月火水木金土';
const wd = s => WD[parse(s).getDay()];
const md = s => { const d = parse(s); return `${d.getMonth() + 1}/${d.getDate()}`; };
const mdj = s => { const d = parse(s); return `${d.getMonth() + 1}月${d.getDate()}日(${WD[d.getDay()]})`; };
const uid = () => Math.random().toString(36).slice(2, 9);
const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
const isNum = v => typeof v === 'number' && !isNaN(v);
const r1 = v => Math.round(v * 10) / 10;
const sgn = v => (v > 0 ? '+' : '') + (Number.isInteger(v) ? v : v.toFixed(1));
const fmtMin = m => m == null ? '—' : `${Math.floor(m / 60)}時間${pad(Math.round(m % 60))}分`;
const fmtHM = m => m == null ? '' : `${Math.floor(m / 60)}h${pad(Math.round(m % 60))}m`;
const toMin = t => { if (!t) return null; const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const clock = m => m == null ? '—' : `${Math.floor(((m % 1440) + 1440) % 1440 / 60)}:${pad(Math.round(((m % 1440) + 1440) % 1440 % 60))}`;
const shortT = t => t ? t.replace(/^0(\d):/, '$1:') : '';
function getPath(o, p) { return p.split('.').reduce((a, k) => a == null ? a : a[k], o); }
function setPath(o, p, v) { const ks = p.split('.'); let a = o; ks.slice(0, -1).forEach(k => { if (a[k] == null) a[k] = {}; a = a[k]; }); a[ks[ks.length - 1]] = v; }

// ---------- 地域(東京23区は即選択、それ以外は検索) ----------
const WARDS = [['千代田区', 35.694, 139.7536], ['中央区', 35.6707, 139.772], ['港区', 35.6581, 139.7516], ['新宿区', 35.6938, 139.7034], ['文京区', 35.708, 139.7524], ['台東区', 35.7126, 139.78], ['墨田区', 35.7107, 139.8016], ['江東区', 35.673, 139.817], ['品川区', 35.6092, 139.7302], ['目黒区', 35.6415, 139.6982], ['大田区', 35.5613, 139.716], ['世田谷区', 35.6464, 139.6532], ['渋谷区', 35.664, 139.6982], ['中野区', 35.7074, 139.6638], ['杉並区', 35.6995, 139.6364], ['豊島区', 35.7263, 139.7166], ['北区', 35.7528, 139.7337], ['荒川区', 35.7361, 139.7834], ['板橋区', 35.7512, 139.7094], ['練馬区', 35.7356, 139.6517], ['足立区', 35.775, 139.8044], ['葛飾区', 35.7434, 139.8472], ['江戸川区', 35.7067, 139.8683]];

// ---------- 初期設定 ----------
function defaultSettings() {
  const sg = (cat, arr) => arr.map(label => ({ id: uid(), label, cat }));
  return {
    mode: 'morning',              // morning: 朝に前日分 / night: 夜に当日分
    region: null,                 // 天気の地域(最初は未選択)
    wakeTarget: { weekday: '', weekend: '' },
    reviewDay: 0,                 // 振り返りの曜日(0=日)
    symptoms: ['頭痛', '肩こり', '腰痛', '腹痛', '胃痛', '吐き気', 'めまい', '倦怠感', '鼻炎', '目の疲れ', '動悸', 'まぶたの痙攣'],
    signs: [
      ...sg('down', ['起きるのがおっくう', '準備が遅い・急げない', '返信が遅れる', '刺激に敏感', '予定を休みたくなる']),
      ...sg('up', ['やりたいことが溢れる', '寝る時間が遅くなる', 'ソワソワする', '口数・ひとりごとが増える', 'お金を使いたくなる']),
      ...sg('other', ['不器用・ミスが増える', 'もの忘れ', '迷いが増える']),
    ],
    custom: [],                   // 自分で足す項目 {id,label,type:'scale'|'check'|'text'}
    lastBackup: null,
    onboarded: false,
  };
}
const CAT = { down: 'うつ側のサイン', up: '軽躁側のサイン', other: 'その他のサイン' };

// ---------- 保存 ----------
const K = { e: 'kibun.entries.v1', s: 'kibun.settings.v1', m: 'kibun.memos.v1' };
const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
let entries = load(K.e, {});
let memos = load(K.m, {});
let settings = Object.assign(defaultSettings(), load(K.s, {}));
let saveTimer;
function saveNow() {
  clearTimeout(saveTimer);
  try {
    localStorage.setItem(K.e, JSON.stringify(entries));
    localStorage.setItem(K.m, JSON.stringify(memos));
    localStorage.setItem(K.s, JSON.stringify(settings));
    const s = $('#saved'); if (s) { s.classList.add('on'); clearTimeout(s._t); s._t = setTimeout(() => s.classList.remove('on'), 1200); }
  } catch (err) { toast('保存に失敗しました:' + err.message); }
}
const save = () => { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 250); };
addEventListener('pagehide', saveNow);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });

function blank() {
  return {
    mood: null, moodNote: '', signs: [],
    bed: '', wake: '', sleepMin: null, sleepManual: false, quality: null, wakeEase: null,
    symptoms: {}, noSymptoms: false,
    weather: { tags: [], text: '', tmax: null, tmin: null, pressure: null, pdiff: null },
    meals: [{ k: '朝食', t: '', w: '' }, { k: '昼食', t: '', w: '' }, { k: '夕食', t: '', w: '' }],
    schedule: [], steps: null, sleepiness: null, social: null, custom: {}, memo: '',
  };
}
const get = d => entries[d] ? Object.assign(blank(), entries[d]) : blank();
function mut(d, fn) { const e = entries[d] = Object.assign(blank(), entries[d] || {}); fn(e); e.u = Date.now(); save(); }
const recorded = e => e && e.mood != null;

// ---------- 気分の色とエリア ----------
// うつ側=青、軽躁側=オレンジ。「+=良い」ではなく「0付近が安定」という読み方にそろえる
const DC = ['#dce8f2', '#a9c6e0', '#6c9bc9', '#3f71a6', '#24507f'];
const UC = ['#fae6d0', '#f3c08c', '#e6964f', '#c96f27', '#9a4f14'];
function moodIdx(v) { const a = Math.abs(v); return a <= 1 ? 0 : a <= 2 ? 1 : a <= 3 ? 2 : a <= 4 ? 3 : 4; }
function moodColor(v) { if (v == null) return '#eceeed'; if (v === 0) return '#dfe9e4'; return (v < 0 ? DC : UC)[moodIdx(v)]; }
const moodText = v => v != null && Math.abs(v) > 2 ? '#fff' : '#1f2a27';
function zone(v) {
  if (v == null) return null;
  const a = Math.abs(v);
  if (a <= 1) return { k: 'stable', label: '安定エリア' };
  if (a <= 2) return { k: 'caution', label: `注意エリア(${v < 0 ? 'うつ側' : '軽躁側'})` };
  return { k: 'danger', label: `危険エリア(${v < 0 ? 'うつ側' : '軽躁側'})` };
}
const fmtMood = v => v == null ? '—' : sgn(v);
const QUAL = ['', '非常に悪い', '悪い', '普通', '良い', '非常に良い'];

// ---------- 状態 ----------
const S = { tab: 'rec', date: today(), per: 'week', off: 0 };
const weatherTried = new Set();

// =========================================================
// 記録画面
// =========================================================
function scaleRow(d, f, val, from, to, colorFn, textFn = () => '#1f2a27', fmt = v => v) {
  const n = to - from + 1;
  let h = `<div class="scale" style="grid-template-columns:repeat(${n},minmax(0,1fr))">`;
  for (let v = from; v <= to; v++) {
    h += `<button data-act="set" data-d="${d}" data-f="${f}" data-v="${v}" class="${val === v ? 'sel' : ''}" style="background:${colorFn(v)};color:${textFn(v)}">${fmt(v)}</button>`;
  }
  return h + '</div>';
}
const wakeColor = v => v < 0 ? ['#f1e3e0', '#ead2cd', '#e2bfb8', '#d8aaa1', '#cc938a'][-v - 1] : v === 0 ? '#e9eeec' : ['#dbece6', '#c3dfd5', '#a8d0c2', '#8bc0ad', '#6faf98'][v - 1];
const sleepyColor = v => ['#f7f1e6', '#f0e2c8', '#e8cfa0', '#dfba78', '#d6a355', '#cc8b35'][v];
const socialColor = v => ['#efedf6', '#dcd7ee', '#c4bce3', '#ab9fd6', '#9282c9', '#7a68bb'][v];
const symColor = v => ['', '#f3dcd8', '#ebc4bd', '#e0a59b', '#d4857a', '#c4645a'][v];

function secMood(d, e, morning) {
  const v = e.mood, z = zone(v);
  return `<section class="card">
    <h2>気分スコア</h2>
    <p class="desc">${morning ? '今朝(記入時点)の気分' : '今日全体の気分'}。0.5刻みで細かく合わせられます</p>
    <div class="moodhead">
      <div class="moodval" style="background:${moodColor(v)};color:${moodText(v)}">${fmtMood(v)}</div>
      <div class="zonelabel" style="color:${v == null ? 'var(--sub)' : v < 0 ? 'var(--down)' : v > 0 ? 'var(--up)' : 'var(--g)'}">${z ? z.label : 'まだ入力していません'}</div>
      <div class="nudge"><button data-act="nudge" data-d="${d}" data-v="-0.5">−0.5</button><button data-act="nudge" data-d="${d}" data-v="0.5">+0.5</button></div>
    </div>
    ${scaleRow(d, 'mood', v, -5, 5, moodColor, moodText, x => x > 0 ? '+' + x : x)}
    <div class="zonebar"><span style="color:var(--down)">← うつ側</span><span style="background:#dfe9e4;color:var(--g2)">安定</span><span style="color:var(--up)">軽躁側 →</span></div>
    <h3>気分スコアをつけた理由 <span class="opt">任意</span></h3>
    <textarea class="field" data-in="moodNote" data-d="${d}" placeholder="例:起床時少し億劫さはあったが、受けたいプログラムに間に合うよう準備できた">${esc(e.moodNote)}</textarea>
  </section>`;
}

function secSigns(d, e) {
  const groups = ['down', 'up', 'other'].map(cat => {
    const tags = settings.signs.filter(s => s.cat === cat);
    if (!tags.length) return '';
    return `<div class="catlabel ${cat}">${CAT[cat]}</div><div class="chips">${tags.map(t =>
      `<button class="chip ${cat} ${e.signs.includes(t.id) ? 'sel' : ''}" data-act="sign" data-d="${d}" data-id="${t.id}">${esc(t.label)}</button>`).join('')}</div>`;
  }).join('');
  return `<section class="card">
    <h2>気付いた「きっかけ」や「注意サイン」 <span class="opt">任意</span></h2>
    <p class="desc">当てはまるものをタップ。タグは「設定」で自由に追加・削除できます</p>
    ${groups}
    <div class="row" style="margin-top:12px"><input class="field" id="signNew" placeholder="新しいサインを追加"><select class="field" id="signCat" style="width:110px"><option value="down">うつ側</option><option value="up">軽躁側</option><option value="other">その他</option></select><button class="btn small" data-act="signAdd" data-d="${d}">追加</button></div>
  </section>`;
}

function targetWake(d) {
  const day = parse(d).getDay();
  const t = (day === 0 || day === 6) ? settings.wakeTarget.weekend : settings.wakeTarget.weekday;
  return t || null;
}
function secSleep(d, e, morning) {
  const tw = targetWake(d);
  let diff = '';
  if (tw && e.wake) { const df = toMin(e.wake) - toMin(tw); diff = `目標起床 ${shortT(tw)} → ${df === 0 ? 'ぴったり' : (df > 0 ? `${df}分おそい` : `${-df}分はやい`)}`; }
  const sm = e.sleepMin;
  return `<section class="card">
    <h2>睡眠</h2>
    <p class="desc">${morning ? '昨夜の就寝と今朝の起床' : '昨夜の就寝と今朝の起床'}を入れると睡眠時間を自動計算します(手直しもできます)</p>
    <div class="grid2">
      <label><span class="lbl">就寝時刻(前日)</span><input type="time" class="field" data-in="bed" data-d="${d}" value="${esc(e.bed)}"></label>
      <label><span class="lbl">起床時刻</span><input type="time" class="field" data-in="wake" data-d="${d}" value="${esc(e.wake)}"></label>
    </div>
    ${diff ? `<div class="target">${diff}</div>` : ''}
    <div class="sleepcalc"><b>睡眠時間</b>
      <input class="field" id="sleepH" inputmode="numeric" data-in="sleepH" data-d="${d}" value="${sm == null ? '' : Math.floor(sm / 60)}">時間
      <input class="field" id="sleepM" inputmode="numeric" data-in="sleepM" data-d="${d}" value="${sm == null ? '' : sm % 60}">分
    </div>
    <h3>睡眠の質</h3>
    <div class="chips">${[1, 2, 3, 4, 5].map(q => `<button class="chip ${e.quality === q ? 'sel' : ''}" data-act="set" data-d="${d}" data-f="quality" data-v="${q}">${QUAL[q]}</button>`).join('')}</div>
    <h3>朝の起きやすさ <span class="val">${e.wakeEase == null ? '' : sgn(e.wakeEase)}</span></h3>
    ${scaleRow(d, 'wakeEase', e.wakeEase, -5, 5, wakeColor, undefined, x => x > 0 ? '+' + x : x)}
    <div class="ends"><span>-5 全く起きられない</span><span>+5 すっと起きられた</span></div>
  </section>`;
}

function secBody(d, e) {
  const sel = Object.keys(e.symptoms);
  const all = [...new Set([...settings.symptoms, ...sel])];
  return `<section class="card">
    <h2>体調</h2>
    <p class="desc">症状があれば強度(1〜5)と一緒に。なければ「症状なし」をタップ</p>
    <div class="chips">
      <button class="chip ${e.noSymptoms ? 'sel' : ''}" data-act="noSym" data-d="${d}">症状なし</button>
      ${all.map(n => `<button class="chip ${sel.includes(n) ? 'sel' : ''}" data-act="sym" data-d="${d}" data-n="${esc(n)}">${esc(n)}</button>`).join('')}
    </div>
    <div class="row" style="margin-top:10px"><input class="field" id="symNew" placeholder="その他の症状"><button class="btn small" data-act="symAdd" data-d="${d}">追加</button></div>
    ${sel.map(n => `<div class="symrow"><span class="nm">${esc(n)}</span><div class="lv">${[1, 2, 3, 4, 5].map(l =>
      `<button data-act="symLv" data-d="${d}" data-n="${esc(n)}" data-v="${l}" class="${e.symptoms[n] === l ? 'sel' : ''}" style="background:${symColor(l)}">${l}</button>`).join('')}</div>
      <button class="x" data-act="sym" data-d="${d}" data-n="${esc(n)}">×</button></div>`).join('')}
    ${sel.some(n => e.symptoms[n] == null) ? '<div class="hint">強度をタップしてください(未選択は1として集計します)</div>' : ''}
  </section>`;
}

const WTAGS = ['晴れ', '曇り', '雨', '雪', '強風', '暑い', '寒い', '蒸し暑い'];
function secWeather(d, e) {
  const w = e.weather, rg = settings.region;
  const pr = w.pressure != null ? `気圧 ${Math.round(w.pressure)}hPa${w.pdiff != null ? `(前日比 ${sgn(Math.round(w.pdiff))})` : ''}` : '';
  return `<section class="card">
    <h2>天気・気温</h2>
    ${rg ? `<p class="desc">${esc(rg.name)}の天気・最高気温・気圧を自動で入れます。手直しもできます</p>
    <button class="btn small" data-act="wfetch" data-d="${d}">${esc(rg.name)}の天気で更新</button>
    <span class="hint" id="wstat" style="margin-left:8px">${pr}</span>` : `<p class="desc">地域を選ぶと、天気・最高気温・気圧を自動で入れられます(手入力だけでも使えます)</p>
    <button class="btn small sub" data-act="tab" data-v="set">設定で地域を選ぶ</button>`}
    <div class="chips" style="margin-top:12px">${WTAGS.map(t => `<button class="chip ${w.tags.includes(t) ? 'sel' : ''}" data-act="wtag" data-d="${d}" data-v="${t}">${t}</button>`).join('')}</div>
    <div class="grid2" style="margin-top:12px">
      <label><span class="lbl">天気(自由入力)</span><input class="field" data-in="weather.text" data-d="${d}" value="${esc(w.text)}"></label>
      <label><span class="lbl">最高気温(℃)</span><input class="field" inputmode="decimal" data-in="weather.tmax" data-type="num" data-d="${d}" value="${w.tmax ?? ''}"></label>
    </div>
  </section>`;
}

function secActivity(d, e, label) {
  return `<section class="card">
    <h2>活動・刺激</h2>
    <p class="desc">${label}</p>
    <div class="row"><span class="lbl" style="margin:0;width:44px">歩数</span><input class="field" style="max-width:160px" inputmode="numeric" data-in="steps" data-type="num" data-d="${d}" value="${e.steps ?? ''}" placeholder="例:10761"><span>歩</span></div>
    <h3>日中の眠気 <span class="val">${e.sleepiness ?? ''}</span></h3>
    ${scaleRow(d, 'sleepiness', e.sleepiness, 0, 5, sleepyColor)}
    <div class="ends"><span>0 眠くない</span><span>5 強い眠気</span></div>
    <h3>対人刺激(強度) <span class="val">${e.social ?? ''}</span></h3>
    ${scaleRow(d, 'social', e.social, 0, 5, socialColor, v => v >= 4 ? '#fff' : '#1f2a27')}
    <div class="ends"><span>0 刺激なし</span><span>5 とても強い刺激</span></div>
  </section>`;
}

function secMeals(d, e) {
  return `<section class="card">
    <h2>食事 <span class="opt">任意</span></h2>
    <p class="desc">何時頃に何を食べたか。間食は追加できます</p>
    ${e.meals.map((m, i) => `<div class="mealrow"><span class="k">${esc(m.k)}</span>
      <input type="time" class="field" data-in="meals.${i}.t" data-d="${d}" value="${esc(m.t)}">
      <input class="field" data-in="meals.${i}.w" data-d="${d}" value="${esc(m.w)}" placeholder="メニュー">
      ${m.k === '間食' ? `<button class="x" data-act="mealDel" data-d="${d}" data-i="${i}">×</button>` : '<span></span>'}</div>`).join('')}
    <button class="btn sub small" data-act="mealAdd" data-d="${d}">+ 間食を追加</button>
  </section>`;
}

function timeline(items) {
  const ok = items.filter(s => s.s && s.e && toMin(s.e) > toMin(s.s));
  const rest = items.filter(s => !ok.includes(s) && (s.t || s.s));
  const un = rest.length ? `<div class="untimed"><span class="hint">時刻なし・途中まで</span>${rest.map(s => `<div>${s.s ? shortT(s.s) + ' ' : ''}${esc(s.t)}</div>`).join('')}</div>` : '';
  if (!ok.length) return un;
  const lo = Math.floor(Math.min(...ok.map(s => toMin(s.s))) / 60), hi = Math.ceil(Math.max(...ok.map(s => toMin(s.e))) / 60);
  const PX = 44, H = (hi - lo) * PX + 8;
  let h = `<div class="timeline" style="height:${H}px">`;
  for (let k = lo; k <= hi; k++) h += `<div class="hr" style="top:${(k - lo) * PX + 4}px">${k}:00</div>`;
  ok.forEach(s => {
    const t = (toMin(s.s) / 60 - lo) * PX + 4, hh = Math.max(18, (toMin(s.e) - toMin(s.s)) / 60 * PX);
    h += `<div class="blk" style="top:${t}px;height:${hh}px">${shortT(s.s)}–${shortT(s.e)} ${esc(s.t)}</div>`;
  });
  return h + '</div>' + un;
}
function secSchedule(d, e) {
  return `<section class="card">
    <h2>その日こなした予定 <span class="opt">任意</span></h2>
    <p class="desc">予定名だけでもOK。時刻も入れると、下にバーチカル(時間軸)表示されます</p>
    ${e.schedule.map((s, i) => `<div class="schitem">
      <div class="row"><input class="field" data-in="schedule.${i}.t" data-d="${d}" value="${esc(s.t)}" placeholder="予定(例:通所、面談)"><button class="x" data-act="schDel" data-d="${d}" data-i="${i}">×</button></div>
      <div class="schtime"><span>時刻(任意)</span><input type="time" class="field" data-in="schedule.${i}.s" data-d="${d}" value="${esc(s.s)}"><span>〜</span><input type="time" class="field" data-in="schedule.${i}.e" data-d="${d}" value="${esc(s.e)}"></div>
    </div>`).join('')}
    <button class="btn sub small" data-act="schAdd" data-d="${d}">+ 予定を追加</button>
    <div id="tl">${timeline(e.schedule)}</div>
  </section>`;
}

function secCustom(d, e) {
  if (!settings.custom.length) return '';
  return `<section class="card">
    <h2>自分で追加した項目</h2>
    ${settings.custom.map(c => {
    const v = e.custom[c.id];
    let body;
    if (c.type === 'scale') body = scaleRow(d, 'custom.' + c.id, v ?? null, 0, 5, socialColor, x => x >= 4 ? '#fff' : '#1f2a27');
    else if (c.type === 'check') body = `<div class="chips"><button class="chip ${v === 1 ? 'sel' : ''}" data-act="set" data-d="${d}" data-f="custom.${c.id}" data-v="1">はい</button><button class="chip ${v === 0 ? 'sel' : ''}" data-act="set" data-d="${d}" data-f="custom.${c.id}" data-v="0">いいえ</button></div>`;
    else body = `<input class="field" data-in="custom.${c.id}" data-d="${d}" value="${esc(v ?? '')}">`;
    return `<h3>${esc(c.label)} ${c.type === 'scale' ? `<span class="val">${v ?? ''}</span>` : ''}</h3>${body}`;
  }).join('')}
  </section>`;
}

function secMemo(d, e) {
  return `<section class="card">
    <h2>一言メモ <span class="opt">任意</span></h2>
    <textarea class="field" data-in="memo" data-d="${d}" placeholder="例:夜、家についてもまだ脳内が騒がしい感じがある">${esc(e.memo)}</textarea>
  </section>`;
}

// 記録の締めくくり。データは常に自動保存だが、「終わった」と区切れるように
function secDone(d, e, ad) {
  const [, , miss] = progress(d, ad);
  if (e.done) {
    const t = new Date(e.done);
    return `<section class="card donebox"><div class="ok">✓ ${md(d)}の記録は完了しています</div>
      <p class="hint">${t.getMonth() + 1}/${t.getDate()} ${t.getHours()}:${pad(t.getMinutes())}に完了。あとから直しても自動で保存されます</p></section>`;
  }
  return `<section class="card donebox">
    ${miss.length ? `<p class="hint" style="margin:0 0 10px">未入力:${miss.join('、')}(空のままでも完了できます)</p>` : '<p class="hint" style="margin:0 0 10px">すべての項目が入力されています</p>'}
    <button class="btn" data-act="done" data-d="${d}">記録を完了する</button>
    <p class="hint">入力内容はすでに自動で保存されています。完了したあとも修正できます</p></section>`;
}
function celebrate() {
  const n = recordStreak();
  const el = document.createElement('div'); el.className = 'celebrate';
  el.innerHTML = `<div class="in"><div class="big">🌱</div><b>記録おつかれさまでした</b><div class="hint">${n >= 2 ? `${n}日連続で記録できています` : '今日の分を記録できました'}</div></div>`;
  document.body.appendChild(el);
  const close = () => el.remove(); el.addEventListener('click', close); setTimeout(close, 1800);
}
function progress(d, ad) {
  const e = get(d), a = get(ad), w = e.weather;
  const items = [[e.mood != null, '気分スコア'], [!!e.bed, '就寝時刻'], [!!e.wake, '起床時刻'], [e.quality != null, '睡眠の質'], [e.wakeEase != null, '朝の起きやすさ'],
    [w.tags.length > 0 || !!w.text || w.tmax != null, '天気'], [e.noSymptoms || Object.keys(e.symptoms).length > 0, '体調'],
    [a.steps != null, '歩数'], [a.sleepiness != null, '日中の眠気'], [a.social != null, '対人刺激']];
  return [items.filter(x => x[0]).length, items.length, items.filter(x => !x[0]).map(x => x[1])];
}

function reviewTarget() { return range('week', 0, addDays(today(), -1)); }
function banners() {
  let h = '';
  const t = today();
  if (S.date === t && parse(t).getDay() === settings.reviewDay) {
    const r = reviewTarget(), m = memos['week:' + r.s];
    if (!m || !Object.values(m).some(Boolean)) h += `<div class="banner info"><div>📝 今日は週の振り返りの日です(${md(r.s)}〜${md(r.e)})</div><button class="btn small" data-act="goReview">振り返る</button></div>`;
  }
  const n = Object.keys(entries).length;
  const last = settings.lastBackup ? (Date.now() - settings.lastBackup) / 864e5 : Infinity;
  if (n >= 7 && last > 14) h += `<div class="banner warn"><div>💾 ${settings.lastBackup ? Math.floor(last) + '日' : 'まだ一度も'}バックアップしていません。端末の不調やブラウザの整理で消えることがあります</div><button class="btn small" data-act="tab" data-v="set">設定へ</button></div>`;
  return h;
}

function renderTopRec() {
  const d = S.date, morning = settings.mode === 'morning', ad = morning ? addDays(d, -1) : d;
  const [done, all] = progress(d, ad);
  $('#top').innerHTML = `<div class="top-in">
    <div class="datenav">
      <button class="nb" data-act="day" data-v="-1">← 前日</button>
      <div class="datebox">${mdj(d)}${d === today() ? '<small>今日</small>' : `<small>${(parse(today()) - parse(d)) / 864e5}日前</small>`}<input type="date" id="datePick" value="${d}" max="${today()}"></div>
      <button class="nb" data-act="day" data-v="1" ${d >= today() ? 'disabled' : ''}>翌日 →</button>
    </div>
    <div class="progress"><span class="bar"><i style="width:${done / all * 100}%"></i></span><span>${get(d).done ? `<b style="color:var(--g)">✓ 記録完了</b> ・${done}/${all} 項目` : `${done}/${all} 項目 ・入力すると自動保存`}</span><span class="saved" id="saved">✓ 保存</span></div>
  </div>`;
}

function renderRecord() {
  const d = S.date, morning = settings.mode === 'morning', ad = morning ? addDays(d, -1) : d;
  const e = get(d), a = get(ad);
  renderTopRec();
  let h = banners();
  h += secMood(d, e, morning) + secSigns(d, e) + secSleep(d, e, morning) + secBody(d, e) + secWeather(d, e);
  if (morning) {
    h += `<div class="divider">昨日 ${mdj(ad)} のこと <small>前日分</small></div>`;
    h += secActivity(ad, a, '昨日1日の歩数・眠気・人との関わり') + secMeals(ad, a) + secSchedule(ad, a) + secCustom(ad, a);
    h += `<div class="divider">今日のメモ</div>` + secMemo(d, e);
  } else {
    h += secActivity(d, e, '今日1日の歩数・眠気・人との関わり') + secMeals(d, e) + secSchedule(d, e) + secCustom(d, e) + secMemo(d, e);
  }
  h += secDone(d, e, ad);
  $('#view').innerHTML = h;
  // 天気が空なら自動取得(1日1回まで試す)
  const w = e.weather;
  if (settings.region && !w.tags.length && w.tmax == null && !w.text && d <= today() && navigator.onLine && !weatherTried.has(d)) {
    weatherTried.add(d); fetchWeather(d, true);
  }
}

// ---------- 天気(Open-Meteo:無料・キー不要) ----------
function wmo(c) {
  if (c == null) return null;
  if (c <= 1) return ['晴れ', '晴れ']; if (c === 2) return ['曇り', '晴れ時々曇り']; if (c === 3) return ['曇り', '曇り'];
  if (c === 45 || c === 48) return ['曇り', '霧']; if (c >= 51 && c <= 57) return ['雨', '霧雨']; if (c >= 61 && c <= 67) return ['雨', '雨'];
  if (c >= 71 && c <= 77) return ['雪', '雪']; if (c >= 80 && c <= 82) return ['雨', 'にわか雨']; if (c >= 85 && c <= 86) return ['雪', 'にわか雪'];
  if (c >= 95) return ['雨', '雷雨']; return null;
}
async function fetchWeather(d, silent) {
  const r = settings.region, prev = addDays(d, -1);
  if (!r) { if (!silent) toast('先に「設定」で地域を選んでください'); return; }
  const ago = (parse(today()) - parse(d)) / 864e5;
  const base = ago > 80 ? 'https://archive-api.open-meteo.com/v1/archive' : 'https://api.open-meteo.com/v1/forecast';
  const url = `${base}?latitude=${r.lat}&longitude=${r.lon}&timezone=auto&start_date=${prev}&end_date=${d}` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,wind_speed_10m_max&hourly=pressure_msl`;
  const st = $('#wstat'); if (st && !silent) st.textContent = '取得中…';
  try {
    const j = await (await fetch(url)).json();
    if (!j.daily) throw new Error(j.reason || '天気データなし');
    const i = j.daily.time.indexOf(d);
    const code = j.daily.weather_code[i], tmax = j.daily.temperature_2m_max[i], tmin = j.daily.temperature_2m_min[i], wind = j.daily.wind_speed_10m_max[i];
    const pm = day => avg(j.hourly.time.map((t, k) => t.startsWith(day) ? j.hourly.pressure_msl[k] : null).filter(isNum));
    const p = pm(d), pp = pm(prev);
    const w = wmo(code), tags = [];
    if (w) tags.push(w[0]);
    if (wind >= 36) tags.push('強風');
    if (tmax >= 30) tags.push('暑い'); else if (tmax != null && tmax <= 10) tags.push('寒い');
    mut(d, e => {
      e.weather = { tags, text: w ? w[1] : '', tmax: tmax != null ? r1(tmax) : null, tmin: tmin != null ? r1(tmin) : null, pressure: p != null ? r1(p) : null, pdiff: p != null && pp != null ? r1(p - pp) : null };
    });
    if (S.tab === 'rec' && S.date === d) renderRecord();
    if (!silent) toast(`${r.name}の天気を入れました`);
  } catch (err) {
    if (st) st.textContent = silent ? '' : '天気を取得できませんでした';
    if (!silent) toast('天気を取得できませんでした(電波を確認してください)');
  }
}

// =========================================================
// 振り返り・分析
// =========================================================
function range(per, off, base = today()) {
  const t = parse(base); let s, e;
  if (per === 'week') { const dow = (t.getDay() + 6) % 7; s = new Date(t); s.setDate(t.getDate() - dow + off * 7); e = new Date(s); e.setDate(s.getDate() + 6); }
  else if (per === 'month') { s = new Date(t.getFullYear(), t.getMonth() + off, 1); e = new Date(s.getFullYear(), s.getMonth() + 1, 0); }
  else { s = new Date(t.getFullYear() + off, 0, 1); e = new Date(s.getFullYear(), 11, 31); }
  return { s: ymd(s), e: ymd(e) };
}
function days(s, e) { const o = []; for (let d = s; d <= e; d = addDays(d, 1)) o.push(d); return o; }
const symLoad = e => e.noSymptoms ? 0 : Object.keys(e.symptoms || {}).length ? Object.values(e.symptoms).reduce((a, v) => a + (v || 1), 0) : null;
const bedMin = e => { const m = toMin(e.bed); return m == null ? null : (m < 720 ? m + 1440 : m); };
const signCount = (e, cat) => recorded(e) ? (e.signs || []).filter(id => !cat || (settings.signs.find(s => s.id === id) || {}).cat === cat).length : null;
const F = {
  mood: e => e.mood, sleep: e => e.sleepMin, quality: e => e.quality, wakeEase: e => e.wakeEase,
  steps: e => e.steps, sleepiness: e => e.sleepiness, social: e => e.social,
  tmax: e => e.weather?.tmax, pressure: e => e.weather?.pressure, pdiff: e => e.weather?.pdiff,
  bed: bedMin, wake: e => toMin(e.wake), sym: symLoad, signs: e => signCount(e),
  sdown: e => signCount(e, 'down'), sup: e => signCount(e, 'up'),
};
function vals(ds, fn) { return ds.map(d => entries[d] ? fn(entries[d]) : null).filter(isNum); }

function stats(ds) {
  const past = ds.filter(d => d <= today());
  const moods = vals(past, F.mood);
  const z = { dd: 0, dc: 0, st: 0, uc: 0, ud: 0 };
  moods.forEach(v => { const a = Math.abs(v); if (a <= 1) z.st++; else if (v < 0) a <= 2 ? z.dc++ : z.dd++; else a <= 2 ? z.uc++ : z.ud++; });
  const A = fn => avg(vals(past, fn));
  return { len: past.length, n: moods.length, mood: avg(moods), sleep: A(F.sleep), bed: A(F.bed), wake: A(F.wake), steps: A(F.steps), sleepiness: A(F.sleepiness), social: A(F.social), wakeEase: A(F.wakeEase), sym: A(F.sym), z };
}

// ---------- 目立つ傾向(直近7日 vs その前4週間) ----------
function computeAlerts() {
  const T = today(), out = [];
  const recentD = days(addDays(T, -6), T), baseD = days(addDays(T, -34), addDays(T, -7));
  const rec = recentD.filter(d => recorded(entries[d])), bas = baseD.filter(d => recorded(entries[d]));
  // 1) 注意・危険エリアの連続
  let start = recorded(entries[T]) ? T : addDays(T, -1);
  const latest = entries[start]?.mood;
  if (latest != null && Math.abs(latest) > 1) {
    const side = Math.sign(latest); let n = 0, d = start;
    while (recorded(entries[d]) && Math.sign(entries[d].mood) === side && Math.abs(entries[d].mood) > 1) { n++; d = addDays(d, -1); }
    const sideTxt = side < 0 ? 'うつ側' : '軽躁側';
    if (Math.abs(latest) > 2) out.push({ lv: 'alert', ic: '!', t: `直近の気分が危険エリア(${sideTxt} ${sgn(latest)})です`, d: `${n}日続いています。無理に予定をこなさず、主治医や支援者に早めに共有するのも一つの手です` });
    else if (n >= 3) out.push({ lv: 'warn', ic: '!', t: `注意エリア(${sideTxt})が${n}日続いています`, d: `${md(addDays(start, -n + 1))}〜${md(start)}。いつもの対処法を試すタイミングかもしれません` });
  }
  const enough = rec.length >= 3 && bas.length >= 4;
  if (enough) {
    const R = fn => avg(vals(rec, fn)), B = fn => avg(vals(bas, fn));
    const cmp = (fn, f = v => sgn(r1(v))) => { const a = R(fn), b = B(fn); return a == null || b == null ? null : { a, b, d: a - b, txt: `直近7日 平均 ${f(a)} ← その前 平均 ${f(b)}` }; };
    const mood = cmp(F.mood), sleep = cmp(F.sleep, fmtMin), bed = cmp(F.bed, clock);
    if (mood && Math.abs(mood.d) >= 0.75) out.push({ lv: Math.abs(mood.a) > 1 ? 'warn' : 'info', ic: mood.d > 0 ? '↑' : '↓', t: mood.d > 0 ? (mood.a > 1 ? '気分が軽躁側に上がってきています' : '気分が上向きです') : (mood.a < -1 ? '気分がうつ側に下がってきています' : '気分が下向き傾向です'), d: mood.txt });
    if (sleep) {
      if (sleep.d <= -45 && mood && mood.d > 0) out.push({ lv: 'warn', ic: '↓', t: '睡眠が減って、気分が上がっています', d: `軽躁のサインのことがあります。${sleep.txt}` });
      else if (sleep.d >= 60 && mood && mood.d < 0) out.push({ lv: 'warn', ic: '↑', t: '睡眠が増えて、気分が下がっています', d: `うつ側のサインのことがあります。${sleep.txt}` });
      else if (Math.abs(sleep.d) >= 45) out.push({ lv: 'info', ic: sleep.d > 0 ? '↑' : '↓', t: sleep.d > 0 ? '睡眠時間が長くなっています' : '睡眠時間が短くなっています', d: sleep.txt });
    }
    if (bed && bed.d >= 45) out.push({ lv: 'info', ic: '↓', t: '寝る時間が遅くなっています', d: bed.txt });
    const we = cmp(F.wakeEase);
    if (we && Math.abs(we.d) >= 1.5) out.push({ lv: 'info', ic: we.d > 0 ? '↑' : '↓', t: we.d > 0 ? '朝、起きやすくなっています' : '朝、起きにくくなっています', d: we.txt });
    [['sdown', 'うつ側'], ['sup', '軽躁側']].forEach(([k, nm]) => {
      const c = cmp(F[k], v => r1(v) + '個/日');
      if (c && c.d >= 0.5 && c.a >= 0.5) out.push({ lv: 'warn', ic: '↑', t: `${nm}の注意サインが増えています`, d: c.txt });
    });
    const sy = cmp(F.sym, v => r1(v));
    if (sy && Math.abs(sy.d) >= 1.5) out.push({ lv: 'info', ic: sy.d > 0 ? '↑' : '↓', t: sy.d > 0 ? '体調不良の負担が増えています' : '体調不良の負担が小さめです', d: '症状の強さの合計/日 ' + sy.txt });
    const so = cmp(F.social, v => r1(v));
    if (so && so.d >= 1) out.push({ lv: 'info', ic: '↑', t: '対人刺激が多めです', d: so.txt });
    const stp = cmp(F.steps, v => Math.round(v).toLocaleString() + '歩');
    if (stp && stp.b > 0 && Math.abs(stp.d / stp.b) >= 0.3) out.push({ lv: 'info', ic: stp.d > 0 ? '↑' : '↓', t: stp.d > 0 ? '歩数が増えています' : '歩数が減っています', d: stp.txt });
  }
  // 気圧の急な低下
  const drop = days(addDays(T, -2), T).map(d => [d, entries[d]?.weather?.pdiff]).filter(([, v]) => isNum(v) && v <= -5);
  if (drop.length) out.push({ lv: 'info', ic: '↓', t: '気圧が大きく下がった日があります', d: drop.map(([d, v]) => `${md(d)} ${sgn(Math.round(v))}hPa`).join('、') + '。体調や気分への影響に気をつけて' });
  const order = { alert: 0, warn: 1, info: 2 };
  out.sort((a, b) => order[a.lv] - order[b.lv]);
  return { out, enough, rec: rec.length, bas: bas.length };
}
function recordStreak() {
  let d = recorded(entries[today()]) ? today() : addDays(today(), -1), n = 0;
  while (recorded(entries[d])) { n++; d = addDays(d, -1); }
  return n;
}

// ---------- グラフ(SVGを自前で描く) ----------
function xlab(labels) { const n = labels.length, every = Math.ceil(n / 7); return (i) => i % every === 0 || (n <= 8); }
function lineChart(o) {
  const W = 340, H = o.h || 190, L = 30, R = 10, T = 10, B = 24, n = o.labels.length, iw = W - L - R, ih = H - T - B;
  const x = i => L + (n <= 1 ? iw / 2 : i * iw / (n - 1)), y = v => T + ih - (v - o.min) / (o.max - o.min) * ih;
  let g = '';
  (o.bands || []).forEach(b => { g += `<rect x="${L}" y="${y(b.to)}" width="${iw}" height="${y(b.from) - y(b.to)}" fill="${b.c}"/>`; });
  o.ticks.forEach(t => { g += `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" class="grid"/><text x="${L - 5}" y="${y(t) + 3}" class="tk" text-anchor="end">${o.tf ? o.tf(t) : t}</text>`; });
  const show = xlab(o.labels);
  o.labels.forEach((l, i) => { if (show(i)) g += `<text x="${x(i)}" y="${H - 7}" class="tk" text-anchor="middle">${l}</text>`; });
  o.series.forEach(s => {
    let p = '', pen = false;
    s.values.forEach((v, i) => { if (!isNum(v)) { pen = false; return; } p += (pen ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1); pen = true; });
    g += `<path d="${p}" fill="none" stroke="${s.c}" stroke-width="${s.dash ? 1.5 : 2.2}" stroke-linejoin="round" ${s.dash ? 'stroke-dasharray="4 3" opacity=".75"' : ''}/>`;
    if (!s.dash) s.values.forEach((v, i) => { if (isNum(v)) g += `<circle cx="${x(i)}" cy="${y(v)}" r="${n > 40 ? 1.8 : 3.2}" fill="${s.fill ? s.fill(v) : '#fff'}" stroke="${s.c}" stroke-width="1.5"/>`; });
  });
  return `<svg viewBox="0 0 ${W} ${H}" class="chart">${g}</svg>` + legend(o.series);
}
function barChart(o) {
  const W = 340, H = o.h || 180, L = 34, R = o.line ? 26 : 10, T = 10, B = 24, n = o.labels.length, iw = W - L - R, ih = H - T - B;
  const cx = i => L + (i + .5) * iw / n, bw = Math.max(2, iw / n * .62), y = v => T + ih - v / o.max * ih;
  let g = '';
  o.ticks.forEach(t => { g += `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" class="grid"/><text x="${L - 5}" y="${y(t) + 3}" class="tk" text-anchor="end">${o.tf ? o.tf(t) : t}</text>`; });
  const show = xlab(o.labels);
  o.labels.forEach((l, i) => { if (show(i)) g += `<text x="${cx(i)}" y="${H - 7}" class="tk" text-anchor="middle">${l}</text>`; });
  for (let i = 0; i < n; i++) {
    let cum = 0;
    o.stacks.forEach(s => { const v = s.values[i]; if (!isNum(v) || v <= 0) return; g += `<rect x="${cx(i) - bw / 2}" y="${y(Math.min(o.max, cum + v))}" width="${bw}" height="${y(cum) - y(Math.min(o.max, cum + v))}" rx="${Math.min(3, bw / 3)}" fill="${s.c}"/>`; cum += v; });
  }
  if (o.line) {
    const l = o.line, y2 = v => T + ih - (v - l.min) / (l.max - l.min) * ih;
    l.ticks.forEach(t => { g += `<text x="${W - R + 5}" y="${y2(t) + 3}" class="tk">${t}</text>`; });
    let p = '', pen = false;
    l.values.forEach((v, i) => { if (!isNum(v)) { pen = false; return; } p += (pen ? 'L' : 'M') + cx(i).toFixed(1) + ' ' + y2(v).toFixed(1); pen = true; });
    g += `<path d="${p}" fill="none" stroke="${l.c}" stroke-width="2"/>`;
    l.values.forEach((v, i) => { if (isNum(v)) g += `<circle cx="${cx(i)}" cy="${y2(v)}" r="${n > 40 ? 1.8 : 3}" fill="#fff" stroke="${l.c}" stroke-width="1.5"/>`; });
  }
  return `<svg viewBox="0 0 ${W} ${H}" class="chart">${g}</svg>` + legend([...o.stacks.map(s => ({ ...s, bar: 1 })), ...(o.line ? [o.line] : [])]);
}
function legend(series) {
  return `<div class="legend">${series.filter(s => s.name).map(s => `<span style="color:${s.c}"><i class="${s.dash ? 'dash' : ''}" style="background:${s.c};${s.bar ? 'height:9px;width:9px;vertical-align:0' : ''}"></i>${s.name}</span>`).join('')}</div>`;
}
function niceMax(v, step) { return Math.max(step, Math.ceil(v / step) * step); }

// 期間 → グラフの点(週・月は1日ずつ、年は週平均)
function points(r, per) {
  if (per !== 'year') return days(r.s, r.e).map(d => ({ label: per === 'week' ? `${md(d)}${wd(d)}` : String(parse(d).getDate()), ds: [d] }));
  const out = []; let d = r.s;
  const first = range('week', 0, r.s).s;
  for (let s = first; s <= r.e; s = addDays(s, 7)) {
    const ds = days(s < r.s ? r.s : s, addDays(s, 6) > r.e ? r.e : addDays(s, 6));
    out.push({ label: `${parse(ds[0]).getMonth() + 1}月`, ds });
  }
  // 年は各月の最初の週にだけ月名を出す
  let prevM = -1; out.forEach(p => { const m = parse(p.ds[0]).getMonth(); if (m === prevM) p.label = ''; prevM = m; });
  return out;
}
function seriesOf(pts, fn) { return pts.map(p => { const v = vals(p.ds, fn); return v.length ? avg(v) : null; }); }

// ---------- 相関 ----------
function pearson(xs, ys) {
  const n = xs.length; if (n < 5) return null;
  const mx = avg(xs), my = avg(ys);
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : null;
}
function corrRows(ds) {
  const defs = [['睡眠時間', F.sleep, 0], ['睡眠の質', F.quality, 0], ['朝の起きやすさ', F.wakeEase, 0], ['就寝時刻(遅いほど+)', F.bed, 0],
  ['最高気温', F.tmax, 0], ['気圧', F.pressure, 0], ['気圧の前日差', F.pdiff, 0], ['症状の負担', F.sym, 0], ['注意サインの数', F.signs, 0],
  ['歩数', F.steps, 1], ['対人刺激', F.social, 1], ['日中の眠気', F.sleepiness, 1]];
  settings.custom.filter(c => c.type !== 'text').forEach(c => defs.push([c.label, e => e.custom?.[c.id], 1]));
  const rows = [];
  defs.forEach(([nm, fn, lag]) => {
    const pair = (L) => { const xs = [], ys = []; ds.forEach(d => { const e = entries[d], m = entries[addDays(d, L)]; if (!e || !recorded(m)) return; const v = fn(e); if (isNum(v)) { xs.push(v); ys.push(m.mood); } }); return [pearson(xs, ys), xs.length]; };
    const [r0, n0] = pair(0); rows.push({ nm: `${nm} × その日の気分`, r: r0, n: n0 });
    if (lag) { const [r1v, n1] = pair(1); rows.push({ nm: `${nm} × 翌日の気分`, r: r1v, n: n1 }); }
  });
  return rows;
}
const strength = r => { const a = Math.abs(r); return a < .2 ? 'ほぼ関係なし' : a < .4 ? '弱い' : a < .7 ? '中くらい' : '強い'; };

// ---------- 分析画面の描画 ----------
const PER = { week: '週', month: '月', year: '年' };
function perTitle(r, per, off) {
  if (per === 'week') return [off === 0 ? '今週' : off === -1 ? '先週' : `${-off}週間前`, `${mdj(r.s)} 〜 ${mdj(r.e)}`];
  if (per === 'month') { const d = parse(r.s); return [`${d.getFullYear()}年${d.getMonth() + 1}月`, off === 0 ? '今月' : off === -1 ? '先月' : `${-off}か月前`]; }
  return [`${parse(r.s).getFullYear()}年`, off === 0 ? '今年' : `${-off}年前`];
}
function diffTxt(a, b, f) { if (a == null || b == null) return '前の期間のデータなし'; const d = a - b; return `前より ${f(d)}`; }

function renderAnalysis() {
  $('#top').innerHTML = `<div class="top-in"><div class="seg">${['week', 'month', 'year'].map(p => `<button class="${S.per === p ? 'on' : ''}" data-act="per" data-v="${p}">${PER[p]}</button>`).join('')}</div></div>`;
  const r = range(S.per, S.off), pr = range(S.per, S.off - 1), ds = days(r.s, r.e), pds = days(pr.s, pr.e);
  const st = stats(ds), ps = stats(pds);
  const [tt, sub] = perTitle(r, S.per, S.off);
  let h = '';

  // 目立つ傾向(常に最新データで)
  if (S.off === 0) {
    const al = computeAlerts(), sk = recordStreak();
    h += `<section class="card"><h2>最近の傾向 <span class="opt">これまでとの比較</span></h2>
      ${sk >= 2 ? `<div class="streak">🌱 ${sk}日連続で記録できています</div>` : ''}
      ${al.out.length ? `<ul class="alerts">${al.out.map(a => `<li class="${a.lv}"><span class="ic">${a.ic}</span><div><div class="tt">${a.t}</div><div class="dd">${a.d}</div></div></li>`).join('')}</ul>`
        : `<p class="desc" style="margin-top:10px">${al.enough ? '大きな変化は見られません。このまま記録を続けましょう' : `比較にはもう少し記録が必要です(直近7日で3日・その前4週間で4日以上。今は${al.rec}日/${al.bas}日)`}</p>`}
      ${al.enough && al.bas < 14 ? '<p class="hint">記録がまだ少ないため、参考程度に見てください</p>' : ''}
    </section>`;
  }

  h += `<div class="pernav"><button class="nb btn sub small" data-act="off" data-v="-1">← 前へ</button><div class="t">${tt}<small>${sub}</small></div><button class="btn sub small" data-act="off" data-v="1" ${S.off >= 0 ? 'disabled style="opacity:.35"' : ''}>次へ →</button></div>`;
  h += `<p class="hint" style="text-align:center;margin:0">「前より」は1つ前の${PER[S.per]}(${md(pr.s)}〜${md(pr.e)})との比較です</p>`;

  // 数字のカード
  const z = st.z, zt = st.n || 1;
  const zseg = [['dd', DC[3], '#fff'], ['dc', DC[1]], ['st', '#dfe9e4'], ['uc', UC[1]], ['ud', UC[3], '#fff']];
  h += `<div class="stats">
    <div class="stat"><div class="k">記録した日</div><div class="v">${st.n} / ${st.len}日</div><div class="d">前の期間の記録率 ${ps.len ? Math.round(ps.n / ps.len * 100) : 0}%</div></div>
    <div class="stat"><div class="k">平均気分</div><div class="v" style="color:${st.mood == null ? 'inherit' : st.mood < 0 ? 'var(--down)' : st.mood > 0 ? 'var(--up)' : 'var(--g)'}">${st.mood == null ? '—' : sgn(r1(st.mood))}</div><div class="d">${diffTxt(st.mood, ps.mood, v => sgn(r1(v)))}</div></div>
    <div class="stat wide"><div class="k">気分のエリア内訳</div>
      <div class="zones">${st.n ? zseg.map(([k, c, tc]) => z[k] ? `<span style="width:${z[k] / zt * 100}%;background:${c};color:${tc || '#1f2a27'}">${z[k]}</span>` : '').join('') : ''}</div>
      <div class="zlegend"><span><i style="background:${DC[3]}"></i>危険(うつ)</span><span><i style="background:${DC[1]}"></i>注意(うつ)</span><span><i style="background:#dfe9e4"></i>安定</span><span><i style="background:${UC[1]}"></i>注意(軽躁)</span><span><i style="background:${UC[3]}"></i>危険(軽躁)</span></div></div>
    <div class="stat"><div class="k">平均睡眠</div><div class="v">${fmtMin(st.sleep)}</div><div class="d">${diffTxt(st.sleep, ps.sleep, v => (v >= 0 ? '+' : '−') + Math.round(Math.abs(v)) + '分')}</div></div>
    <div class="stat"><div class="k">平均 就寝 / 起床</div><div class="v">${clock(st.bed)} / ${clock(st.wake)}</div><div class="d">${st.bed != null && ps.bed != null ? `就寝 ${sgn(Math.round(st.bed - ps.bed))}分・起床 ${sgn(Math.round(st.wake - ps.wake))}分` : '前の期間のデータなし'}</div></div>
    <div class="stat"><div class="k">平均歩数</div><div class="v">${st.steps == null ? '—' : Math.round(st.steps).toLocaleString() + '歩'}</div><div class="d">${diffTxt(st.steps, ps.steps, v => (v >= 0 ? '+' : '−') + Math.round(Math.abs(v)).toLocaleString() + '歩')}</div></div>
    <div class="stat"><div class="k">平均 眠気 / 対人刺激</div><div class="v">${st.sleepiness == null ? '—' : r1(st.sleepiness)} / ${st.social == null ? '—' : r1(st.social)}</div><div class="d">${[st.sleepiness != null && ps.sleepiness != null ? `眠気 前より ${sgn(r1(st.sleepiness - ps.sleepiness))}` : '', st.social != null && ps.social != null ? `刺激 前より ${sgn(r1(st.social - ps.social))}` : ''].filter(Boolean).join('・') || '前の期間のデータなし'}</div></div>
  </div>`;

  // グラフ
  const pts = points(r, S.per), ppts = points(pr, S.per), labels = pts.map(p => p.label);
  const moodS = seriesOf(pts, F.mood), prevMood = seriesOf(ppts, F.mood).slice(0, pts.length);
  h += `<section class="card"><h2>気分と朝の起きやすさ</h2><p class="desc">-5〜+5。帯は 緑=安定 / 薄い色=注意 / 濃い色=危険。破線は前の期間の気分${S.per === 'year' ? '(年は週ごとの平均)' : ''}</p>
    ${lineChart({ labels, min: -5, max: 5, ticks: [-5, -3, -1, 0, 1, 3, 5], h: 210,
    bands: [{ from: -5, to: -2, c: '#e6eef6' }, { from: -2, to: -1, c: '#f1f5fa' }, { from: -1, to: 1, c: '#e8f2ee' }, { from: 1, to: 2, c: '#fcf4ec' }, { from: 2, to: 5, c: '#f9ebdc' }],
    series: [{ name: '前の期間の気分', c: '#9aa7a2', dash: 1, values: prevMood }, { name: '起きやすさ', c: '#d9a441', values: seriesOf(pts, F.wakeEase) }, { name: '気分', c: '#3b7a6b', values: moodS, fill: moodColor }] })}</section>`;

  h += `<section class="card"><h2>睡眠時間と睡眠の質</h2><p class="desc">棒=睡眠時間(時間)、線=睡眠の質(1 非常に悪い〜5 非常に良い)</p>
    ${barChart({ labels, max: 12, ticks: [0, 3, 6, 9, 12], stacks: [{ name: '睡眠時間', c: '#6a96c4', values: seriesOf(pts, F.sleep).map(v => v == null ? null : v / 60) }],
    line: { name: '睡眠の質', c: '#3b7a6b', min: 1, max: 5, ticks: [1, 3, 5], values: seriesOf(pts, F.quality) } })}</section>`;

  h += `<section class="card"><h2>日中の眠気と対人刺激</h2><p class="desc">0〜5</p>
    ${lineChart({ labels, min: 0, max: 5, ticks: [0, 1, 2, 3, 4, 5], series: [{ name: '眠気', c: '#d6a355', values: seriesOf(pts, F.sleepiness) }, { name: '対人刺激', c: '#8a78c6', values: seriesOf(pts, F.social) }] })}</section>`;

  const stepS = seriesOf(pts, F.steps), smax = niceMax(Math.max(0, ...stepS.filter(isNum)), 5000);
  h += `<section class="card"><h2>歩数</h2>
    ${barChart({ labels, max: smax, ticks: [0, smax / 2, smax], tf: t => t >= 1000 ? (t / 1000) + 'k' : t, stacks: [{ c: '#3b7a6b', values: stepS }] })}</section>`;

  const sdn = seriesOf(pts, F.sdown), sup = seriesOf(pts, F.sup), sall = seriesOf(pts, F.signs);
  const soth = sall.map((v, i) => v == null ? null : v - (sdn[i] || 0) - (sup[i] || 0));
  const sgmax = niceMax(Math.max(0, ...sall.filter(isNum)), 2);
  h += `<section class="card"><h2>注意サインの数</h2>
    ${barChart({ labels, max: sgmax, ticks: [0, sgmax / 2, sgmax], stacks: [{ name: 'うつ側', c: '#6c9bc9', values: sdn }, { name: '軽躁側', c: '#e6964f', values: sup }, { name: 'その他', c: '#b4bfbb', values: soth }] })}</section>`;

  const tS = seriesOf(pts, F.tmax), pS = seriesOf(pts, F.pressure);
  const tv = tS.filter(isNum), pv = pS.filter(isNum);
  if (tv.length) {
    const tmin = Math.floor(Math.min(...tv) / 5) * 5, tmx = Math.ceil(Math.max(...tv) / 5) * 5 || tmin + 5;
    h += `<section class="card"><h2>最高気温(℃)</h2>${lineChart({ labels, min: tmin, max: tmx === tmin ? tmin + 5 : tmx, ticks: [tmin, (tmin + tmx) / 2, tmx], series: [{ c: '#d0614f', values: tS }] })}`;
    if (pv.length) {
      const pmin = Math.floor(Math.min(...pv) / 5) * 5, pmx = Math.ceil(Math.max(...pv) / 5) * 5;
      h += `<h3>気圧(hPa)</h3>${lineChart({ labels, h: 150, min: pmin, max: pmx === pmin ? pmin + 5 : pmx, ticks: [pmin, pmx === pmin ? pmin + 5 : pmx], series: [{ c: '#7d8f9c', values: pS }] })}`;
    }
    h += '</section>';
  }

  // 気分カレンダー
  h += `<section class="card"><h2>気分カレンダー</h2><p class="desc">タップでその日の記録を開きます</p>${calendar(r, S.per)}</section>`;

  // 相関
  const cr = corrRows(ds.filter(d => d <= today()));
  const shown = cr.filter(c => c.r != null);
  h += `<section class="card"><h2>気分との関係(相関係数)</h2>
    <p class="desc">+1に近いほど「増えると気分が上がる」、-1に近いほど「増えると気分が下がる」傾向。5日分以上そろった項目だけ計算します。※「上がる」が良いとは限りません(軽躁側)。関係があっても原因とは限りません</p>
    ${shown.length ? `<div class="corr">${shown.map(c => `<div class="cr"><div class="ct"><span class="nm">${esc(c.nm)}</span><span class="cv"><b>${sgn(Math.round(c.r * 100) / 100)}</b> ${strength(c.r)}・${c.n}日</span></div><div class="cb"><i style="${c.r >= 0 ? `left:50%;width:${c.r * 50}%;background:#3b7a6b` : `right:50%;width:${-c.r * 50}%;background:#d0614f`}"></i></div></div>`).join('')}</div>`
      : '<p class="empty">この期間はまだデータが足りません(5日分以上で表示)</p>'}
  </section>`;

  // 集計
  h += tallies(ds.filter(d => d <= today()));

  // 記録一覧
  const rec = ds.filter(d => d <= today() && entries[d]).reverse();
  h += `<section class="card list"><h2>この期間の記録(タップで開く)</h2>${rec.length ? rec.map(d => {
    const e = get(d);
    const sm = [e.sleepMin != null ? '睡眠' + fmtHM(e.sleepMin) : '', e.weather.tags[0] || e.weather.text, e.steps != null ? e.steps.toLocaleString() + '歩' : '', e.moodNote].filter(Boolean).join(' / ');
    return `<div class="it" data-act="open" data-v="${d}"><span class="dt">${md(d)}(${wd(d)})</span><span class="badge" style="background:${moodColor(e.mood)};color:${moodText(e.mood)}">${fmtMood(e.mood)}</span><span class="sm">${esc(sm)}</span></div>`;
  }).join('') : '<p class="empty">記録がありません</p>'}</section>`;

  // 振り返りメモ
  h += memoCard(r, S.per);
  $('#view').innerHTML = h;
  if (S.scrollMemo) { S.scrollMemo = false; setTimeout(() => $('#memoCard')?.scrollIntoView({ behavior: 'smooth' }), 50); }
}

function calendar(r, per) {
  const T = today();
  if (per !== 'year') {
    const first = parse(r.s), lead = (first.getDay() + 6) % 7;
    let h = '<div class="cal">' + '月火水木金土日'.split('').map(c => `<div class="h">${c}</div>`).join('');
    for (let i = 0; i < lead; i++) h += '<div class="c out"></div>';
    days(r.s, r.e).forEach(d => { const v = entries[d]?.mood ?? null; h += `<div class="c ${d === T ? 'today' : ''}" data-act="open" data-v="${d}" style="background:${d > T ? 'transparent' : moodColor(v)};color:${moodText(v)}">${parse(d).getDate()}</div>`; });
    return h + '</div>';
  }
  const y = parse(r.s).getFullYear();
  let h = '<div class="ycal"><span></span>' + Array.from({ length: 31 }, (_, i) => `<span style="text-align:center">${(i + 1) % 5 === 0 ? i + 1 : ''}</span>`).join('');
  for (let m = 0; m < 12; m++) {
    h += `<span>${m + 1}月</span>`;
    const dim = new Date(y, m + 1, 0).getDate();
    for (let dd = 1; dd <= 31; dd++) {
      if (dd > dim) { h += '<span></span>'; continue; }
      const d = ymd(new Date(y, m, dd)), v = entries[d]?.mood ?? null;
      h += `<i data-act="open" data-v="${d}" style="background:${d > T ? '#f6f8f7' : moodColor(v)}"></i>`;
    }
  }
  return h + '</div>';
}

function tallies(ds) {
  const sym = {}, sig = {}, wea = {};
  ds.forEach(d => {
    const e = entries[d]; if (!e) return;
    Object.entries(e.symptoms || {}).forEach(([n, v]) => { (sym[n] = sym[n] || []).push(v || 1); });
    (e.signs || []).forEach(id => { sig[id] = (sig[id] || 0) + 1; });
    if (recorded(e) && e.weather?.tags?.[0]) (wea[e.weather.tags[0]] = wea[e.weather.tags[0]] || []).push(e.mood);
  });
  const symH = Object.entries(sym).sort((a, b) => b[1].length - a[1].length).map(([n, a]) => `<div class="tally"><span>${esc(n)}</span><span>${a.length}日・平均強度 ${r1(avg(a))}・最大 ${Math.max(...a)}</span></div>`).join('');
  const sigH = Object.entries(sig).sort((a, b) => b[1] - a[1]).map(([id, n]) => { const s = settings.signs.find(x => x.id === id); if (!s) return ''; return `<div class="tally"><span style="color:${s.cat === 'down' ? 'var(--down)' : s.cat === 'up' ? 'var(--up)' : 'inherit'}">${esc(s.label)}</span><span>${n}日</span></div>`; }).join('');
  const weaH = Object.entries(wea).map(([w, a]) => `<div class="tally"><span>${esc(w)}</span><span>${a.length}日・平均気分 ${sgn(r1(avg(a)))}</span></div>`).join('');
  return `<section class="card"><h2>注意サインの集計</h2>${sigH || '<p class="empty">この期間はありません</p>'}</section>
    <section class="card"><h2>体調(症状)の集計</h2>${symH || '<p class="empty">この期間はありません</p>'}</section>
    <section class="card"><h2>天気ごとの平均気分</h2>${weaH || '<p class="empty">この期間はありません</p>'}</section>`;
}

const MEMO_FIELDS = {
  week: [['good', '良かったこと'], ['hard', 'つらかったこと'], ['try', '来週試すこと']],
  month: [['notice', '1か月を通して、気分の把握・コントロールについて気づいたこと'], ['up', '来月の行動実験:軽躁・躁への対処'], ['down', '来月の行動実験:うつへの対処']],
  year: [['notice', '1年の振り返り']],
};
function memoCard(r, per) {
  const key = per + ':' + r.s, m = memos[key] || {};
  return `<section class="card" id="memoCard"><h2>${PER[per]}の振り返りメモ</h2>
    <p class="desc">${per === 'week' ? '週に一度、グラフを見ながら書き残しましょう' : per === 'month' ? '月末に。事業所シートの「月末記入」と同じ内容です' : '1年をふり返って'}</p>
    ${MEMO_FIELDS[per].map(([k, l]) => `<h3>${l}</h3><textarea class="field" data-memo="${key}" data-k="${k}">${esc(m[k] || '')}</textarea>`).join('')}
  </section>`;
}

// =========================================================
// 設定
// =========================================================
function renderSettings() {
  $('#top').innerHTML = `<div class="top-in"><div class="datebox" style="text-align:left">設定</div></div>`;
  const s = settings;
  const thisMonth = today().slice(0, 7);
  let h = `
  <section class="card"><h2>記録のしかた</h2><p class="desc">いつでも切り替えられます。データはそのまま引き継がれます</p>
    <div class="mode">
      <button data-act="mode" data-v="morning" class="${s.mode === 'morning' ? 'sel' : ''}"><b>朝に「前日分」を記録する</b><span>事業所シートと同じリズム。今朝の気分・睡眠と、昨日の歩数・対人刺激・食事・予定を一緒に入れます</span></button>
      <button data-act="mode" data-v="night" class="${s.mode === 'night' ? 'sel' : ''}"><b>夜に「当日分」を記録する</b><span>今日1日の気分・活動を、その日の夜にまとめて入れます</span></button>
    </div></section>

  <section class="card"><h2>天気の地域</h2><p class="desc">いまの設定:<b>${s.region ? esc(s.region.name) : '未選択'}</b></p>
    <select class="field" id="wardSel"><option value="">東京23区から選ぶ</option>${WARDS.map(w => `<option ${w[0] === s.region?.name ? 'selected' : ''}>${w[0]}</option>`).join('')}</select>
    <div class="row" style="margin-top:8px"><input class="field" id="geoQ" placeholder="その他の地域を検索(例:横浜、さいたま)"><button class="btn small" data-act="geo">検索</button></div>
    <div id="geoRes" class="chips" style="margin-top:8px"></div></section>

  <section class="card"><h2>目標起床時刻 <span class="opt">任意</span></h2><p class="desc">入れておくと、記録画面に目標との差が出ます</p>
    <div class="grid2"><label><span class="lbl">平日</span><input type="time" class="field" data-set="wakeTarget.weekday" value="${esc(s.wakeTarget.weekday)}"></label>
    <label><span class="lbl">土日</span><input type="time" class="field" data-set="wakeTarget.weekend" value="${esc(s.wakeTarget.weekend)}"></label></div></section>

  <section class="card"><h2>週の振り返りの曜日</h2><p class="desc">この曜日に、記録画面へ振り返りのお知らせが出ます</p>
    <div class="chips">${[1, 2, 3, 4, 5, 6, 0].map(i => `<button class="chip ${s.reviewDay === i ? 'sel' : ''}" data-act="reviewDay" data-v="${i}">${WD[i]}</button>`).join('')}</div></section>

  <section class="card"><h2>注意サインのタグ</h2><p class="desc">自分のサインに合わせて追加・削除できます。消しても過去の記録の集計からは外れるだけです</p>
    ${['down', 'up', 'other'].map(cat => `<div class="catlabel ${cat}">${CAT[cat]}</div><div class="taglist">${s.signs.filter(x => x.cat === cat).map(x => `<span class="tg">${esc(x.label)}<button data-act="signDel" data-id="${x.id}">×</button></span>`).join('') || '<span class="hint">なし</span>'}</div>`).join('')}
    <div class="row" style="margin-top:10px"><input class="field" id="signNew" placeholder="新しいサイン"><select class="field" id="signCat" style="width:110px"><option value="down">うつ側</option><option value="up">軽躁側</option><option value="other">その他</option></select><button class="btn small" data-act="signAdd">追加</button></div></section>

  <section class="card"><h2>体調の症状リスト</h2>
    <div class="taglist">${s.symptoms.map((x, i) => `<span class="tg">${esc(x)}<button data-act="symListDel" data-i="${i}">×</button></span>`).join('')}</div>
    <div class="row" style="margin-top:8px"><input class="field" id="symNew" placeholder="症状を追加"><button class="btn small" data-act="symAdd">追加</button></div></section>

  <section class="card"><h2>自分で追加する項目</h2><p class="desc">例:「昨夜寝る前の刺激」「カフェイン」「服薬できた」など。朝モードでは「昨日のこと」に入ります</p>
    ${s.custom.map(c => `<div class="tally"><span>${esc(c.label)}</span><span>${{ scale: '0〜5', check: 'はい/いいえ', text: '文字' }[c.type]} <button class="x" style="margin-left:8px" data-act="customDel" data-id="${c.id}">×</button></span></div>`).join('') || '<p class="hint">まだありません</p>'}
    <div class="row" style="margin-top:10px"><input class="field" id="cuLabel" placeholder="項目名"><select class="field" id="cuType" style="width:120px"><option value="text">文字</option><option value="scale">0〜5</option><option value="check">はい/いいえ</option></select><button class="btn small" data-act="customAdd">追加</button></div></section>

  <section class="card"><h2>書き出し:事業所シート形式</h2>
    <p class="desc">月を選ぶと、モニタリングシートと同じ列順(就寝時刻〜注意サイン)でコピーできます。シートの1日目の「就寝時刻」のセルを選んで貼り付けてください</p>
    <div class="row"><input type="month" class="field" id="sheetMonth" value="${thisMonth}" style="max-width:180px"></div>
    <label class="check"><input type="checkbox" id="sheetDate"> 日付・曜日の列も含める</label>
    <label class="check"><input type="checkbox" id="sheetHead"> 見出し行を含める</label>
    <div class="row" style="flex-wrap:wrap"><button class="btn" data-act="sheetCopy">コピーする</button><button class="btn sub" data-act="sheetCsv">CSVで保存</button></div>
    <div class="preview" id="sheetPrev"></div>
    <p class="hint">「アレンジ項目」の列には、自分で追加した項目の1つ目(前日分)が入ります</p></section>

  <section class="card"><h2>バックアップ</h2>
    <p class="desc">データは<b>この端末のこのアプリの中だけ</b>に保存されています(どこにも送信しません)。機種変更や不具合に備えて、ときどき書き出してください。最終バックアップ:<b>${s.lastBackup ? new Date(s.lastBackup).toLocaleDateString('ja-JP') : 'まだ'}</b></p>
    <div class="row" style="flex-wrap:wrap"><button class="btn" data-act="backup">バックアップを書き出す</button><button class="btn sub" data-act="restore">読み込む</button><button class="btn sub" data-act="allCsv">全データCSV</button></div>
    <input type="file" id="restoreFile" accept="application/json,.json" hidden></section>

  <section class="card"><h2>データの取り扱い</h2>${PRIV_SUMMARY}<button class="btn sub small" data-act="privOpen">くわしく読む</button></section>

  <section class="card"><h2>データの削除</h2><button class="btn danger" data-act="wipe">すべてのデータを削除</button></section>
  <p class="hint" style="text-align:center">きぶん記録 v1 ・ 天気データ:Open-Meteo.com</p>`;
  $('#view').innerHTML = h;
  sheetPreview();
}

// ---------- シート形式 ----------
function sheetTable(month, withDate, withHead) {
  const [y, m] = month.split('-').map(Number);
  const ds = days(`${month}-01`, ymd(new Date(y, m, 0)));
  const arr = settings.custom[0];
  const head = [...(withDate ? ['日付', '曜日'] : []), '就寝時刻(前日)', '起床時刻', '睡眠時間', '歩数(前日)', '対人刺激(前日)', arr ? arr.label + '(前日)' : 'アレンジ項目', '気分スコア', '気分スコアをつけた理由', '気付いた「きっかけ」や「注意サイン」'];
  const rows = ds.map(d => {
    const e = entries[d] || {}, p = entries[addDays(d, -1)] || {};
    const signs = (e.signs || []).map(id => settings.signs.find(s => s.id === id)?.label).filter(Boolean).join('、');
    let a = arr ? p.custom?.[arr.id] : '';
    if (arr && arr.type === 'check') a = a === 1 ? 'はい' : a === 0 ? 'いいえ' : '';
    return [...(withDate ? [parse(d).getDate(), wd(d)] : []), shortT(e.bed), shortT(e.wake), fmtHM(e.sleepMin), p.steps ?? '', p.social ?? '', a ?? '', e.mood ?? '', (e.moodNote || '').replace(/[\t\r\n]+/g, ' '), signs];
  });
  return withHead ? [head, ...rows] : rows;
}
function sheetPreview() {
  const el = $('#sheetPrev'); if (!el) return;
  const t = sheetTable($('#sheetMonth').value || today().slice(0, 7), $('#sheetDate').checked, true);
  el.innerHTML = `<table><tr>${t[0].map(c => `<th>${esc(c)}</th>`).join('')}</tr>${t.slice(1).map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table>`;
}
const csvCell = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
function download(name, text, type) {
  const blob = new Blob([type.includes('csv') ? '﻿' + text : text], { type });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return true; }
  catch { const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok; }
}
function allCsv() {
  const cu = settings.custom;
  const head = ['日付', '曜日', '気分', '気分の理由', '注意サイン', '就寝', '起床', '睡眠(分)', '睡眠の質', '起きやすさ', '症状', '天気', '最高気温', '気圧', '気圧前日差', '歩数', '日中の眠気', '対人刺激', '朝食', '昼食', '夕食', '間食', '予定', ...cu.map(c => c.label), 'メモ'];
  const ds = Object.keys(entries).sort();
  const rows = ds.map(d => {
    const e = get(d), meal = k => e.meals.filter(m => m.k === k).map(m => [shortT(m.t), m.w].filter(Boolean).join(' ')).join(' / ');
    return [d, wd(d), e.mood ?? '', e.moodNote, e.signs.map(id => settings.signs.find(s => s.id === id)?.label).filter(Boolean).join('、'),
      e.bed, e.wake, e.sleepMin ?? '', e.quality ? QUAL[e.quality] : '', e.wakeEase ?? '',
      e.noSymptoms ? 'なし' : Object.entries(e.symptoms).map(([n, v]) => `${n}${v || ''}`).join('、'),
      [...e.weather.tags, e.weather.text].filter(Boolean).join('・'), e.weather.tmax ?? '', e.weather.pressure ?? '', e.weather.pdiff ?? '',
      e.steps ?? '', e.sleepiness ?? '', e.social ?? '', meal('朝食'), meal('昼食'), meal('夕食'), meal('間食'),
      e.schedule.map(s => [s.s || s.e ? `${shortT(s.s)}-${shortT(s.e)}` : '', s.t].filter(Boolean).join(' ')).join(' / '), ...cu.map(c => e.custom[c.id] ?? ''), e.memo];
  });
  return [head, ...rows].map(r => r.map(csvCell).join(',')).join('\n');
}

// =========================================================
// 操作
// =========================================================
function render() {
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === S.tab));
  if (S.tab === 'rec') renderRecord(); else if (S.tab === 'ana') renderAnalysis(); else renderSettings();
}
function rerenderKeepScroll() { const y = scrollY; render(); scrollTo(0, y); }
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('on'), 2400); }

const A = {
  tab: b => { S.tab = b.dataset.v; if (S.tab === 'rec') S.date = S.date || today(); render(); scrollTo(0, 0); },
  day: b => { const n = addDays(S.date, +b.dataset.v); if (n <= today()) { S.date = n; render(); scrollTo(0, 0); } },
  set: b => { const d = b.dataset.d, f = b.dataset.f, v = +b.dataset.v; mut(d, e => setPath(e, f, getPath(e, f) === v ? null : v)); rerenderKeepScroll(); },
  nudge: b => { mut(b.dataset.d, e => { e.mood = Math.max(-5, Math.min(5, (e.mood ?? 0) + +b.dataset.v)); }); rerenderKeepScroll(); },
  sign: b => { const id = b.dataset.id; mut(b.dataset.d, e => { e.signs = e.signs.includes(id) ? e.signs.filter(x => x !== id) : [...e.signs, id]; }); rerenderKeepScroll(); },
  signAdd: b => {
    const label = $('#signNew').value.trim(); if (!label) return;
    const id = uid(); settings.signs.push({ id, label, cat: $('#signCat').value });
    if (b.dataset.d) mut(b.dataset.d, e => { e.signs = [...e.signs, id]; }); else save();
    rerenderKeepScroll();
  },
  signDel: b => { const s = settings.signs.find(x => x.id === b.dataset.id); if (s && confirm(`「${s.label}」を削除しますか？`)) { settings.signs = settings.signs.filter(x => x.id !== s.id); save(); rerenderKeepScroll(); } },
  sym: b => { const n = b.dataset.n; mut(b.dataset.d, e => { if (n in e.symptoms) delete e.symptoms[n]; else { e.symptoms[n] = null; e.noSymptoms = false; } }); rerenderKeepScroll(); },
  symLv: b => { mut(b.dataset.d, e => { e.symptoms[b.dataset.n] = +b.dataset.v; }); rerenderKeepScroll(); },
  noSym: b => { mut(b.dataset.d, e => { e.noSymptoms = !e.noSymptoms; if (e.noSymptoms) e.symptoms = {}; }); rerenderKeepScroll(); },
  symAdd: b => {
    const n = $('#symNew').value.trim(); if (!n) return;
    if (!settings.symptoms.includes(n)) settings.symptoms.push(n);
    if (b.dataset.d) mut(b.dataset.d, e => { e.symptoms[n] = null; e.noSymptoms = false; }); else save();
    rerenderKeepScroll();
  },
  symListDel: b => { settings.symptoms.splice(+b.dataset.i, 1); save(); rerenderKeepScroll(); },
  wtag: b => { const t = b.dataset.v; mut(b.dataset.d, e => { e.weather.tags = e.weather.tags.includes(t) ? e.weather.tags.filter(x => x !== t) : [...e.weather.tags, t]; }); rerenderKeepScroll(); },
  wfetch: b => fetchWeather(b.dataset.d, false),
  mealAdd: b => { mut(b.dataset.d, e => { e.meals.push({ k: '間食', t: '', w: '' }); }); rerenderKeepScroll(); },
  mealDel: b => { mut(b.dataset.d, e => { e.meals.splice(+b.dataset.i, 1); }); rerenderKeepScroll(); },
  schAdd: b => { mut(b.dataset.d, e => { e.schedule.push({ s: '', e: '', t: '' }); }); rerenderKeepScroll(); },
  schDel: b => { mut(b.dataset.d, e => { e.schedule.splice(+b.dataset.i, 1); }); rerenderKeepScroll(); },
  done: b => { mut(b.dataset.d, e => { e.done = Date.now(); }); saveNow(); rerenderKeepScroll(); celebrate(); },
  goReview: () => { const r = reviewTarget(); S.tab = 'ana'; S.per = 'week'; S.off = Math.round((parse(r.s) - parse(range('week', 0).s)) / 864e5 / 7); S.scrollMemo = true; render(); },
  per: b => { S.per = b.dataset.v; S.off = 0; render(); },
  off: b => { S.off = Math.min(0, S.off + +b.dataset.v); rerenderKeepScroll(); },
  open: b => { if (b.dataset.v > today()) return; S.date = b.dataset.v; S.tab = 'rec'; render(); scrollTo(0, 0); },
  mode: b => { settings.mode = b.dataset.v; save(); rerenderKeepScroll(); toast(b.dataset.v === 'morning' ? '朝に前日分を記録するモードにしました' : '夜に当日分を記録するモードにしました'); },
  reviewDay: b => { settings.reviewDay = +b.dataset.v; save(); rerenderKeepScroll(); },
  geo: async () => {
    const q = $('#geoQ').value.trim(); if (!q) return;
    const box = $('#geoRes'); box.textContent = '検索中…';
    try {
      const j = await (await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=ja`)).json();
      box.innerHTML = (j.results || []).map(g => `<button class="chip" data-act="geoPick" data-n="${esc(g.name)}" data-lat="${g.latitude}" data-lon="${g.longitude}">${esc(g.name)}${g.admin1 ? `(${esc(g.admin1)})` : ''}</button>`).join('') || '見つかりませんでした';
    } catch { box.textContent = '検索できませんでした'; }
  },
  geoPick: b => { settings.region = { name: b.dataset.n, lat: +b.dataset.lat, lon: +b.dataset.lon }; save(); weatherTried.clear(); toast(`地域を${b.dataset.n}にしました`); rerenderKeepScroll(); },
  customAdd: () => { const l = $('#cuLabel').value.trim(); if (!l) return; settings.custom.push({ id: uid(), label: l, type: $('#cuType').value }); save(); rerenderKeepScroll(); },
  customDel: b => { const c = settings.custom.find(x => x.id === b.dataset.id); if (c && confirm(`「${c.label}」を削除しますか？(記録済みの値は残ります)`)) { settings.custom = settings.custom.filter(x => x !== c); save(); rerenderKeepScroll(); } },
  sheetCopy: async () => {
    const t = sheetTable($('#sheetMonth').value, $('#sheetDate').checked, $('#sheetHead').checked);
    const ok = await copyText(t.map(r => r.join('\t')).join('\n'));
    toast(ok ? 'コピーしました。シートに貼り付けてください' : 'コピーできませんでした');
  },
  sheetCsv: () => { const m = $('#sheetMonth').value; download(`モニタリングシート_${m}.csv`, sheetTable(m, true, true).map(r => r.map(csvCell).join(',')).join('\n'), 'text/csv'); },
  allCsv: () => download(`きぶん記録_全データ_${today()}.csv`, allCsv(), 'text/csv'),
  backup: () => {
    download(`きぶん記録_バックアップ_${today()}.json`, JSON.stringify({ app: 'kibun', v: 1, exported: new Date().toISOString(), entries, memos, settings }), 'application/json');
    settings.lastBackup = Date.now(); saveNow(); setTimeout(rerenderKeepScroll, 300);
  },
  restore: () => $('#restoreFile').click(),
  wipe: () => {
    if (!confirm('すべての記録と設定を削除します。元に戻せません。先にバックアップを書き出しましたか？')) return;
    if (!confirm('本当に削除しますか？')) return;
    entries = {}; memos = {}; settings = defaultSettings(); settings.onboarded = true; settings.privacyVer = PRIV_VER; saveNow(); render(); toast('削除しました');
  },
  privOpen: () => showPrivacy('read'),
  privClose: b => { if (b.dataset.v === 'accept') { settings.privacyVer = PRIV_VER; saveNow(); } $('#privModal')?.remove(); },
  onboardMode: b => { settings.mode = b.dataset.v; document.querySelectorAll('#onb .mode button').forEach(x => x.classList.toggle('sel', x === b)); },
  onboardDone: () => {
    const w = WARDS.find(x => x[0] === $('#onbWard').value); if (w) settings.region = { name: w[0], lat: w[1], lon: w[2] };
    settings.onboarded = true; settings.privacyVer = PRIV_VER; saveNow(); $('#onb').remove(); render();
  },
};
document.addEventListener('click', ev => { const b = ev.target.closest('[data-act]'); if (b && !b.disabled && A[b.dataset.act]) A[b.dataset.act](b, ev); });

// 入力欄:文字は打つたびに保存(再描画しない=入力中のフォーカスを奪わない)
document.addEventListener('input', ev => {
  const t = ev.target;
  if (t.dataset.memo) { (memos[t.dataset.memo] = memos[t.dataset.memo] || {})[t.dataset.k] = t.value; save(); return; }
  if (t.dataset.set) { setPath(settings, t.dataset.set, t.value); save(); return; }
  const f = t.dataset.in, d = t.dataset.d; if (!f || !d) return;
  if (f === 'sleepH' || f === 'sleepM') {
    const hh = parseInt($('#sleepH').value, 10), mm = parseInt($('#sleepM').value, 10);
    mut(d, e => { e.sleepMin = isNaN(hh) && isNaN(mm) ? null : (hh || 0) * 60 + (mm || 0); e.sleepManual = true; });
    return;
  }
  let v = t.value;
  if (t.dataset.type === 'num') { v = v.replace(/[^\d.\-]/g, ''); v = v === '' ? null : Number(v); if (v != null && isNaN(v)) return; }
  mut(d, e => {
    setPath(e, f, v);
    if (f === 'bed' || f === 'wake') {
      const b = toMin(e.bed), w = toMin(e.wake);
      if (b != null && w != null) { let m = w - b; if (m <= 0) m += 1440; e.sleepMin = m; e.sleepManual = false; }
    }
  });
  if (f === 'bed' || f === 'wake') { const e = get(d); if (e.sleepMin != null) { $('#sleepH').value = Math.floor(e.sleepMin / 60); $('#sleepM').value = e.sleepMin % 60; } }
  if (f.startsWith('schedule.')) $('#tl').innerHTML = timeline(get(d).schedule);
});
document.addEventListener('change', ev => {
  const t = ev.target;
  if (t.id === 'datePick' && t.value) { S.date = t.value > today() ? today() : t.value; render(); scrollTo(0, 0); }
  if (t.id === 'wardSel' && t.value) { const w = WARDS.find(x => x[0] === t.value); settings.region = { name: w[0], lat: w[1], lon: w[2] }; save(); weatherTried.clear(); toast(`地域を${w[0]}にしました`); rerenderKeepScroll(); }
  if (['sheetMonth', 'sheetDate'].includes(t.id)) sheetPreview();
  if (t.dataset.in && (t.type === 'time' || t.dataset.type === 'num')) renderTopRec(); // 進み具合を更新
  if (t.id === 'restoreFile' && t.files[0]) {
    const fr = new FileReader();
    fr.onload = () => {
      try {
        const j = JSON.parse(fr.result); if (j.app !== 'kibun') throw new Error('このアプリのバックアップではありません');
        const n = Object.keys(j.entries || {}).length;
        if (!confirm(`${n}日分の記録を読み込みます。同じ日付の記録はバックアップの内容で上書きされます。よろしいですか？`)) return;
        Object.assign(entries, j.entries || {}); Object.assign(memos, j.memos || {});
        if (j.settings) settings = Object.assign(defaultSettings(), j.settings, { onboarded: true });
        saveNow(); render(); toast('読み込みました');
      } catch (err) { alert('読み込めませんでした:' + err.message); }
    };
    fr.readAsText(t.files[0]); t.value = '';
  }
});


// ---------- データの取り扱い(同意画面・設定から読める) ----------
const PRIV_VER = '2026-12-16';
const PRIV_SUMMARY = `<ul class="priv">
  <li>📱 記録は<b>このスマホのこのアプリの中だけ</b>に保存されます。作成者を含め、ほかの誰にも見えません</li>
  <li>🚫 記録の内容を<b>外部に送る機能はありません</b>。広告やアクセス解析も入っていません</li>
  <li>🌤 天気の自動入力のときだけ、<b>地域の位置と日付</b>を天気サービスに送ります(記録の内容は送りません)</li>
  <li>🗑 データはいつでも自分で消せます</li>
</ul>`;
const PRIV_FULL = `
<h3>1. 記録が保存される場所</h3>
<p>入力した内容(気分・睡眠・体調・食事・予定・メモなど)は、すべて<b>このスマホのこのアプリの中(ブラウザの保存領域)</b>だけに保存されます。このアプリにはデータを集めるサーバーがなく、作成者を含めてほかの誰も、あなたの記録を見ることはできません。</p>
<h3>2. 外部と通信するもの</h3>
<p>記録の内容を外部に送る機能はありません。通信が発生するのは次の場合だけです。</p>
<ul>
  <li><b>天気の自動入力</b>:設定した地域の緯度・経度と日付を、天気サービス「Open-Meteo」に送り、天気・気温・気圧を受け取ります。</li>
  <li><b>地域の検索</b>:設定画面で地名を検索したとき、その地名をOpen-Meteoに送ります。</li>
  <li><b>アプリを開くとき</b>:アプリ本体はGitHub Pagesから配信されています。一般的なWebサイトと同じく、配信元にアクセス記録(IPアドレスなど)が残る場合がありますが、記録の内容は含まれません。</li>
</ul>
<p>広告、アクセス解析、外部へのデータ提供は行っていません。</p>
<h3>3. 自分で書き出したデータ</h3>
<p>バックアップ・CSV・シート形式の書き出しは、あなたが操作したときだけ作られます。書き出したファイルは、あなたの端末やクラウドに保存されるため、その後の保管・共有はご自身で管理してください(支援者に渡す場合なども含みます)。</p>
<h3>4. データの消し方</h3>
<ul>
  <li>「設定」→「すべてのデータを削除」で、この端末の記録と設定を消せます。</li>
  <li>ホーム画面からアプリを削除した場合も、記録が消えることがあります。</li>
</ul>
<h3>5. 気をつけてほしいこと</h3>
<ul>
  <li>端末の故障・機種変更・ブラウザのデータ整理などで、記録が消える場合があります。<b>ときどきバックアップ</b>を書き出してください。</li>
  <li>スマホを他の人と共有している場合は、画面ロックなどで記録を守ってください。</li>
  <li>「最近の傾向」などの表示は、記録から機械的に計算した<b>目安</b>であり、医学的な診断ではありません。つらさが続くとき、気になる変化があるときは、主治医や支援者に相談してください。</li>
</ul>
<h3>6. 今後の変更について</h3>
<p>将来、外部サービス(例:Google Healthの睡眠・歩数)との連携を追加する場合は、この説明を更新したうえで、<b>あなたが自分で許可したときだけ</b>動く仕組みにします。許可しなければ、今と同じく手入力で使えます。</p>
<p class="hint">この説明の版:${PRIV_VER}</p>`;
function showPrivacy(mode) { // mode: 'read' | 'accept'
  const el = document.createElement('div'); el.className = 'modal'; el.id = 'privModal';
  el.innerHTML = `<div class="sheet">
    <h2 style="margin:0 0 6px">データの取り扱いについて</h2>
    ${mode === 'accept' ? '<p class="desc">アプリに「データの取り扱い」の説明を追加しました。一度目を通してください</p>' : ''}
    <div class="card">${PRIV_SUMMARY}</div>
    <div class="card privfull">${PRIV_FULL}</div>
    <button class="btn" style="width:100%;padding:14px" data-act="privClose" data-v="${mode}">${mode === 'accept' ? '確認しました' : '閉じる'}</button>
  </div>`;
  document.body.appendChild(el);
}

// ---------- はじめて開いたとき ----------
function onboarding() {
  const el = document.createElement('div'); el.className = 'modal'; el.id = 'onb';
  el.innerHTML = `<div class="sheet">
    <h2 style="margin:0 0 4px">きぶん記録へようこそ</h2>
    <p class="desc">生活・体調・気分を毎日かんたんに記録して、週・月・年でふり返るアプリです。</p>
    <div class="card"><h2>記録のしかた</h2><p class="desc">あとで設定から変えられます</p>
      <div class="mode">
        <button data-act="onboardMode" data-v="morning" class="sel"><b>朝に「前日分」を記録する</b><span>事業所シートと同じリズム</span></button>
        <button data-act="onboardMode" data-v="night"><b>夜に「当日分」を記録する</b><span>その日の夜にまとめて</span></button>
      </div></div>
    <div class="card"><h2>天気の地域</h2><p class="desc">23区以外は、あとで設定から検索できます</p>
      <select class="field" id="onbWard"><option value="" selected>選択してください(あとからでもOK)</option>${WARDS.map(w => `<option>${w[0]}</option>`).join('')}</select></div>
    <div class="card"><h2>データの取り扱い</h2>${PRIV_SUMMARY}<button class="btn sub small" data-act="privOpen">くわしく読む</button></div>
    <p class="hint">💡 iPhoneはSafariの共有ボタン →「ホーム画面に追加」、Androidはメニュー →「ホーム画面に追加」で、アプリのように使えます</p>
    <button class="btn" style="width:100%;margin-top:8px;padding:14px" data-act="onboardDone">内容を確認してはじめる</button>
  </div>`;
  document.body.appendChild(el);
}

// ---------- 起動 ----------
render();
if (!settings.onboarded) onboarding();
else if (settings.privacyVer !== PRIV_VER) showPrivacy('accept');
if (navigator.storage?.persist) navigator.storage.persist().catch(() => { });
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => { });
