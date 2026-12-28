/* 전설로 떠나는 투자자 추천종목 — 화면 로직 (build.py 가 template.html 의 APP 자리표시자 위치에 이 파일을 넣는다) */
const TONES = {strong:"강력 매수 후보", buy:"매수 후보", wait:"훌륭한 기업 · 가격 부담", hold:"보통 · 관찰", pass:"부적합"};
const TONE_COLOR = {strong:"var(--strong)", buy:"var(--buy)", wait:"var(--wait)", hold:"var(--hold)", pass:"var(--pass)"};
const STAR = '<svg viewBox="0 0 24 24"><polygon points="12 3 14.8 9 21.5 9.8 16.5 14.3 17.9 21 12 17.6 6.1 21 7.5 14.3 2.5 9.8 9.2 9"/></svg>';
const TABS = [["home","순위"],["list","찾기"],["tags","태그"],["div","배당"],["watch","관심"],["about","안내"]];   // 투자자 소개는 '안내' 안에 둔다
const TITLES = {home:"전설 투자자", list:"찾기", tags:"태그", div:"배당", watch:"관심종목", about:"안내", guide:"투자 거장"};
const TONES_COIN = {strong:"강력 매수 신호", buy:"매수 신호", wait:"진입 대기", hold:"관망", pass:"신호 없음"};
const GROUPS_STOCK = ["growth","value","mixed","dividend","chart"], GROUPS_COIN = ["ctrend","cbreak","crev"];
const st = {view:"home", inv:0, market:"us", tone:"all", only:"all", tags:[], sort:"score", q:"", sheet:null, sheetInv:0, seq:[], detailErr:false, fold:{}, dsort:"yield", dfil:"all", dcalc:{}, more:1};
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));

/* 자료 풀기: pack.py 가 줄여 담은 것을 되돌린다. 투자자별 목록은 그 투자자를 처음 볼 때만 푼다 (폰 메모리·배터리 절약) */
const BY_ID = Object.fromEntries(DATA.investors.map((v,i) => [v.id, i]));
const TONE_CODES = ["strong","buy","wait","hold","pass"], LV_STATUS = ["buy","near","wait","late","sell"];
const untable = ts => { const m = {}; ts.forEach(({k, r}) => r.forEach(x => { const o = {}; k.forEach((n, i) => o[n] = x[i + 1]); m[x[0]] = o; })); return m; };
DATA.stocks = untable(DATA.stocks); DATA.px = untable(DATA.px);
Object.entries(untable(DATA.dps)).forEach(([t, d]) => DATA.stocks[t].dps = d);
const chartOf = t => { const c = DATA.charts[t]; if(!c) return null; const [lo, hi, q] = c, A = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_", out = [];
  for(let i = 0; i < q.length; i += 2) out.push(lo + (hi - lo) * (A.indexOf(q[i]) * 64 + A.indexOf(q[i + 1])) / 4095); return out; };
const rowOf = r => Array.isArray(r[0]) ? r[0] : r;
const ROWS = DATA.investors.map(() => null);
const rowsBy = i => ROWS[i] ||= new Map(DATA.investors[i].rows.map(r => [rowOf(r)[0], rowOf(r)]));
function levelsOf(r, v, t){
  if(r.length < 5) return null;
  const price = DATA.stocks[t].price, [, , , , buy, sell, stop, sc] = r, x = {...v.base, ...(r[8] || {})}, coin = x.kind === "coin", entry = coin ? buy : Math.min(price, buy);
  const L = {price, fair: sell, buy, sell, stop, entry, stop_pct: 1 - stop / entry, upside: sell / entry - 1, rr: entry === stop ? 0 : (sell - entry) / (entry - stop), to_buy: buy / price - 1, to_sell: sell / price - 1, status: LV_STATUS[sc]};
  if(coin){ L.atr = DATA.atr[t]; L.atr_pct = L.atr / price; }
  return Object.assign(L, x);
}
function unpack(v){
  const TL = v.domain === "coin" ? TONES_COIN : TONES;
  const mem = v.consensus ? DATA.investors.map((x, i) => [x, i]).filter(([x]) => !x.consensus && x.domain === v.domain && (v.group === "all" || x.group === v.id)) : [];
  return v.rows.map(R => {
    const r = rowOf(R), t = DATA.order[r[0]], tone = TONE_CODES[r[3]];
    const s = {...DATA.stocks[t], ticker: t, score: r[1], quality: r[2], tone, levels: levelsOf(r, v, t), verdict: TL[tone], summary: "", checks: []};
    if(v.consensus){
      s.verdict = R[1]; s.rank = R[2]; s.grp = {};
      s.votes = mem.flatMap(([x, i]) => { const y = rowsBy(i).get(r[0]); if(!y) return []; const k = TONE_CODES[y[3]];
        const g = s.grp[x.group] ||= [0, 0]; g[1]++; if(k === "strong" || k === "buy") g[0]++;
        return [{id: x.id, name: x.name, mono: x.mono, group: x.group, score: y[1], quality: y[2], tone: k, verdict: TL[k]}]; });
      s.total = s.votes.length; s.count = s.votes.filter(x => x.tone === "strong" || x.tone === "buy").length;
    }
    return s;
  });
}
DATA.investors.forEach(v => { let list; Object.defineProperty(v, "stocks", {get: () => list ||= unpack(v)}); });
/* 인덱스 (이것도 처음 쓸 때 만든다) */
const IDX = [];
DATA.investors.forEach((v, i) => { let m; Object.defineProperty(IDX, i, {get: () => m ||= new Map(v.stocks.map(s => [s.ticker, s]))}); });

/* 종목 상세(체크리스트·요약)는 무거워서 투자자별 파일로 나눠 두고, 필요할 때 한 번만 불러온다 */
const DETAIL = {};
function loadDetail(i){
  const v = DATA.investors[i];
  if(v.detailLoaded) return Promise.resolve(true);
  if(!DETAIL[v.id]){
    DETAIL[v.id] = fetch(`data/${v.id}.json`).then(r => { if(!r.ok) throw new Error(r.status); return r.json(); })
      .then(d => {
        IDX[i].forEach((s, t) => { const x = d[t]; if(!x) return; s.summary = x.s;
          s.checks = x.c.map(([name, g, points, max, ok, detail]) => ({name, group: g === "q" ? "quality" : "price", points, max, ok: ok === null ? null : !!ok, detail})); });
        v.detailLoaded = true; return true;
      })
      .catch(() => { delete DETAIL[v.id]; return false; });
  }
  return DETAIL[v.id];
}
const inv = () => DATA.investors[st.inv];
const sinv = () => DATA.investors[st.sheetInv];
const isCons = v => !!v.consensus;
const isAllCons = v => isCons(v) && v.group === "all";
const rankKey = s => s.rank ?? s.score;
/* 주식 / 코인 영역: 시장 탭(미국·한국·코인)에 따라 쓰는 평가자(투자 거장 ↔ 매매이론)가 달라진다 */
const dom = () => st.market === "coin" ? "coin" : "stock";
const isCoin = s => s.market === "coin";
const groupsNow = () => dom() === "coin" ? GROUPS_COIN : GROUPS_STOCK;
const tones = () => dom() === "coin" ? TONES_COIN : TONES;
const defaultInv = d => BY_ID[d === "coin" ? "call" : "all"];
const members = g => DATA.investors.filter(x => !isCons(x) && x.domain === dom() && (!g || x.group === g));
/* 종목 찾기: 주식·코인 종합 목록에서 (관심종목·상세 화면용) */
const baseOf = t => IDX[BY_ID.all].get(t) || (BY_ID.call !== undefined && IDX[BY_ID.call].get(t)) || null;
function setMarket(m){
  st.market = m; st.tone = "all"; st.tags = [];
  if(DATA.investors[st.inv].domain !== dom()) st.inv = defaultInv(dom());
}

/* 공유: 사이트 링크 복사 / 기기 공유 시트 */
const SITE_URL = "https://kachia84-blip.github.io/legend-picks/";
async function copyLink(){
  try{ await navigator.clipboard.writeText(SITE_URL); toast("링크를 복사했어요"); }
  catch(e){
    const ta = document.createElement("textarea"); ta.value = SITE_URL; ta.style.position = "fixed"; ta.style.opacity = "0"; document.body.appendChild(ta); ta.select();
    try{ document.execCommand("copy"); toast("링크를 복사했어요"); }catch(_){ toast("링크를 길게 눌러 복사해 주세요"); }
    ta.remove();
  }
}
async function shareLink(){
  if(navigator.share){ try{ await navigator.share({title: "전설로 떠나는 투자자 추천종목", text: "전설의 투자자 15인이 고른 종목을 한눈에 볼 수 있어요", url: SITE_URL}); }catch(e){} }
  else copyLink();
}

/* 데이터 기준 시각: 시세·재무를 실제로 받은 때(한국시간)와 얼마나 지났는지 */
function fresh(){
  // 코인 화면에서는 코인 시세를 받은 시각, 그 외에는 주식 데이터를 받은 시각
  const useCoin = st.market === "coin" && DATA.coin_fetched_ms;
  const at = useCoin ? DATA.coin_fetched : DATA.fetched, atMs = useCoin ? DATA.coin_fetched_ms : DATA.fetched_ms;
  const ms = Math.max(0, Date.now() - atMs), h = ms / 3.6e6;
  const rel = ms < 120000 ? "방금" : h < 1 ? `${Math.round(ms / 60000)}분 전` : h < 24 ? `${Math.floor(h)}시간 ${Math.round((h % 1) * 60)}분 전` : `${Math.floor(h / 24)}일 전`;
  return {rel, h, lvl: h < 3 ? "ok" : h < 8 ? "mid" : "old",
          abs: at.slice(5, 10).replace("-", "/") + " " + at.slice(11), full: at};
}
function updateStamp(){
  const f = fresh(), el = $("stamp");
  el.className = f.lvl === "old" ? "old" : "";
  el.innerHTML = `${f.abs} 시세<span class="hide-s"> · ${f.rel}</span>`;
}
setInterval(updateStamp, 60000);

/* 화면 모드: 라이트(기본) / 다크 / 자동(기기 설정 따라감) */
const THEMES = [["light","밝게"],["dark","어둡게"],["auto","기기 설정대로"]];
let themeMode = "light";
try{ themeMode = localStorage.getItem("legend-theme") || "light"; }catch(e){}
function applyTheme(){
  const t = themeMode === "auto" ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : themeMode;
  document.documentElement.dataset.theme = t;
}
function setTheme(m){ themeMode = m; try{ localStorage.setItem("legend-theme", m); }catch(e){} applyTheme(); }
try{ matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { if(themeMode === "auto") applyTheme(); }); }catch(e){}

/* 관심종목 (저장소를 못 쓰는 환경에서도 동작하도록 방어) */
let watch = new Set();
try{ watch = new Set(JSON.parse(localStorage.getItem("legend-watch") || "[]")); }catch(e){}
const saveWatch = () => { try{ localStorage.setItem("legend-watch", JSON.stringify([...watch])); }catch(e){} };

/* 포맷터 */
function money(v, cur){
  if(v == null) return "-";
  if(cur === "KRW") return v >= 1e12 ? (v/1e12).toFixed(1) + "조원" : Math.round(v/1e8).toLocaleString() + "억원";
  return v >= 1e12 ? "$" + (v/1e12).toFixed(2) + "T" : "$" + (v/1e9).toFixed(0) + "B";
}
/* 원화는 보통 정수로, 코인처럼 1000원 미만의 작은 가격은 소수점까지 보여준다 */
const krw = v => (Math.abs(v) >= 1000 ? Math.round(v).toLocaleString() : Math.abs(v) >= 100 ? v.toFixed(1).replace(/\.0$/, "") : Math.abs(v) >= 10 ? v.toFixed(2) : v.toFixed(4).replace(/0+$/, "").replace(/\.$/, "")) + "원";
const price = (v, cur) => v == null ? "-" : cur === "KRW" ? krw(v) : "$" + v.toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2});
/* 좁은 칸용 짧은 가격: 1천만 원 이상은 만원 단위(11,297만원), 100만~1천만 원은 소수 한 자리 만원(345.2만원). 나머지는 그대로 */
const priceS = (v, cur) => {
  if(v == null) return "-";
  if(cur === "KRW"){
    const a = Math.abs(v);
    if(a >= 1e7) return Math.round(v / 1e4).toLocaleString() + "만원";
    if(a >= 1e6) return (v / 1e4).toFixed(1).replace(/\.0$/, "") + "만원";
  }
  return price(v, cur);
};
const pct = v => v == null ? "-" : (v*100).toFixed(1) + "%";
const sgn = v => v == null ? "-" : (v >= 0 ? "+" : "") + (v*100).toFixed(0) + "%";
const tk = s => s.ticker.replace(/\.K[SQ]$/,"").replace("KRW-","");
const months = wk => Math.round(wk * 7 / 30.4);
/* 투자자 아바타: 사진이 있으면 사진, 없으면 이니셜 */
const pf = (v, sz = 30) => `<span class="pf" style="--sz:${sz}px">${v.photo ? `<img src="${esc(v.photo)}" alt="" loading="lazy">` : esc(v.mono)}</span>`;

/* 추세·체질 표시 */
const TREND = {up:"상승 추세", rebound:"반등 시도", flat:"횡보", down:"하락 추세"};
function trendPill(s){
  if(!s.trend) return "";
  const t = s.severe ? "급락 중" : s.knife ? "떨어지는 칼날" : TREND[s.trend];
  return `<span class="pill tr-${s.knife ? "knife" : s.trend}">${t}</span>`;
}
/* 이평선 정배열: 4·12·24·40주선(약 20·60·120·200일선)이 위에서부터 차례로 쌓이고 주가가 4주선 위 */
const alignPill = s => s.align ? `<span class="pill al" title="4·12·24·40주 이동평균이 위에서부터 차례로 배열 (약 20·60·120·200일선)">이평선 정배열</span>` : "";
/* ── 한눈에 보는 태그: 긍정은 초록, 주의는 빨강, 중립은 회색 ── */
/* 코인 태그: 재무가 없으니 차트·거래 지표로만 만든다 */
function computeTagsCoin(s){
  const T = [], add = (k, i, t, p, id) => T.push({k, i, t, p, id});
  const L = s.levels;
  if(L){
    if(L.status === "buy") add("pos", "", "지금 진입 구간", 95, "cbuy");
    else if(L.status === "near") add("pos", "", `진입가 근접 ${sgn(L.to_buy)}`, 85, "cnear");
    else if(L.status === "late") add("neg", "", "이미 올라 추격 주의", 88, "clate");
    else if(L.status === "sell") add("neu", "", "목표가 도달", 60, "csell");
    else add("neu", "", `진입가까지 ${sgn(L.to_buy)}`, 35, "cwait");
  } else add("neu", "", "가격 전략 없음", 20, "nolv");
  if(s.severe) add("neg", "", "급락 중", 95, "severe");
  else if(s.knife) add("neg", "", "떨어지는 칼날", 90, "knife");
  else if(s.trend === "down") add("neg", "", "하락 추세", 80, "down");
  else if(s.trend === "up") add("pos", "", "상승 추세", 80, "up");
  else if(s.trend === "rebound") add("pos", "", "반등 시도", 50, "rebound");
  else if(s.trend === "flat") add("neu", "", "횡보", 30, "flat");
  if(s.align) add("pos", "", "이평선 정배열", 90, "align");
  if((s.pain ?? 0) >= 75) add("neg", "", "버티기 어려움", 70, "pain");
  if(s.above200) add("pos", "", "200일선 위", 55, "a200");
  else add("neg", "", "200일선 아래", 65, "b200");
  if(s.hi55) add("pos", "", "55일 고점 돌파", 82, "brk55");
  if((s.vol_ratio3 ?? 0) >= 1.5) add("pos", "", `거래량 급증 ×${s.vol_ratio3.toFixed(1)}`, 78, "volhi");
  if((s.rs90 ?? 0) >= 0.10) add("pos", "", `BTC보다 강세 ${sgn(s.rs90)}p`, 72, "rshi");
  if((s.rsi2 ?? 100) <= 10 && s.above200) add("pos", "", `단기 과매도 RSI(2) ${s.rsi2.toFixed(0)}`, 84, "oversold");
  if((s.adx ?? 0) >= 25) add("pos", "", `추세 뚜렷 ADX ${s.adx.toFixed(0)}`, 60, "adxhi");
  if((s.bw_pct ?? 1) <= 0.2) add("pos", "", "변동성 수축(스퀴즈)", 66, "squeeze");
  if(s.macd_since != null && s.macd_since <= 3) add("pos", "", "MACD 골든크로스", 70, "macdx");
  if((s.ret30 ?? 0) >= 0.25) add("pos", "", `30일 ${sgn(s.ret30)}`, 62, "mom");
  if((s.value24 ?? 0) >= 5e10) add("pos", "", `거래대금 ${Math.round(s.value24 / 1e8).toLocaleString()}억`, 50, "liq");
  else if((s.value24 ?? 1e12) < 1e10) add("neg", "", "거래대금 적음", 68, "lowliq");
  if((s.rsi14 ?? 0) >= 75) add("neg", "", `과열 RSI ${s.rsi14.toFixed(0)}`, 76, "hot");
  if((s.atr_pct ?? 0) >= 0.07) add("neg", "", `변동성 매우 큼 ${(s.atr_pct * 100).toFixed(0)}%`, 66, "volx");
  if((s.dd365 ?? 0) <= -0.5) add("neg", "", `1년 고점 대비 ${sgn(s.dd365)}`, 72, "deepdd");
  const w = (s.warnings || []).length;
  if(w) add("neg", "", `추세 훼손 신호 ${w}`, 88, "cwarn");
  else add("pos", "", "추세 훼손 신호 없음", 40, "cclean");
  return T.sort((a, b) => b.p - a.p);
}
/* 더 풍부한 태그: 규모·업종·모멘텀·퀄리티 조합·배당 안전·진영 합의 */
const SECTOR_ID = {"기술":"sTech","금융":"sFin","헬스케어":"sHealth","경기소비재":"sCyc","필수소비재":"sDef","산업재":"sInd","에너지":"sEng","소재":"sMat","유틸리티":"sUtil","커뮤니케이션":"sComm","부동산":"sRE"};
function extraTags(s, add){
  const usd = s.currency !== "KRW", mc = s.market_cap, px = DATA.px[s.ticker] || {};
  // 규모
  if(mc != null){
    if(mc >= (usd ? 2e11 : 5e13)) add("neu", "", "초대형주", 28, "mega");
    else if(mc < (usd ? 3e9 : 1e12)) add("neu", "", "소형주", 30, "small");
  }
  // 업종
  if(s.sector && SECTOR_ID[s.sector]) add("neu", "", s.sector, 20, SECTOR_ID[s.sector]);
  // 모멘텀 (1년 수익률)
  if(px.ret_1y != null){
    if(px.ret_1y >= 0.5) add("pos", "", `1년 ${sgn(px.ret_1y)}`, 72, "r1hi");
    else if(px.ret_1y <= -0.3) add("neg", "", `1년 ${sgn(px.ret_1y)}`, 72, "r1lo");
  }
  if(px.dd_3y != null && px.dd_3y >= -0.05 && s.trend === "up") add("pos", "", "3년 고점 근처", 66, "nearhi");
  if(s.above200 === true && s.rsi14 != null) add("pos", "", "200일선 위", 45, "a200");
  else if(s.above200 === false && s.rsi14 != null) add("neg", "", "200일선 아래", 50, "b200");
  if((s.rsi14 ?? 100) <= 30) add("pos", "", `RSI ${s.rsi14.toFixed(0)} 과매도권`, 64, "rsilo");
  // 안전마진
  if(s.mos != null){
    if(s.mos >= 0.3) add("pos", "", `안전마진 ${(s.mos*100).toFixed(0)}%`, 74, "mos30");
    else if(s.mos <= -0.8) add("neg", "", "내재가치보다 매우 비쌈", 62, "mosneg");
  }
  if(s.ps != null && s.ps <= 1 && !s.loss) add("pos", "", `PSR ${s.ps.toFixed(1)}배`, 50, "pslo");
  // 퀄리티·가치 조합
  if(s.roe != null && s.roe >= 0.15 && !s.fin && s.op_margin != null && s.op_margin >= 0.15 && (s.debt0 || (s.debt_to_ni != null && s.debt_to_ni <= 3)))
    add("pos", "", "퀄리티 우량", 77, "quality");
  if(s.roe != null && s.roe >= 0.12 && ((s.pb != null && s.pb <= 1.5) || (s.per != null && s.per <= 12))) add("pos", "", "저평가 우량", 73, "cheapq");
  if(s.rev_cagr != null && s.rev_cagr >= 0.08 && s.ni_yoy != null && s.ni_yoy >= 0.1) add("pos", "", "매출·이익 동반 성장", 68, "dual");
  if(s.rev_yoy != null && s.rev_cagr != null && s.rev_yoy >= s.rev_cagr + 0.08 && s.rev_yoy >= 0.1) add("pos", "", "성장 가속", 66, "accel");
  // 배당 안전·함정
  if(s.div_yield != null && s.div_yield > 0){
    if(s.div_yield >= 0.05) add("pos", "", `고배당 ${(s.div_yield*100).toFixed(1)}%`, 58, "divhi");
    const po = s.dps ? s.dps.payout : null;
    if(po != null && po > 0 && po <= 0.6 && s.div_yield >= 0.015 && !(s.dps && s.dps.cuts)) add("pos", "", "배당 안전(성향 60%↓)", 60, "divsafe");
    if(s.dps && s.dps.cagr5 != null && s.dps.cagr5 >= 0.08) add("pos", "", `배당 성장 ${(s.dps.cagr5*100).toFixed(0)}%/년`, 63, "divcg");
    if(s.div_yield >= 0.08 || (po != null && po > 1)) add("neg", "", "배당 함정 주의", 70, "divtrap");
    if(s.dps && s.dps.safe){
      if(s.dps.safe.grade === "A") add("pos", "", "배당 안전 A", 72, "divA");
      else if(s.dps.safe.grade === "D") add("neg", "", "배당 안전 D", 68, "divD");
    }
    if(s.dps && s.dps.freq === 12) add("pos", "", "월배당", 57, "divmonthly");
    else if(s.dps && s.dps.freq === 4) add("neu", "", "분기배당", 24, "divqtr");
    if(s.dps && s.dps.yoc3 != null && s.dps.yoc3 >= 0.06) add("pos", "", `3년 전 매수 기준 ${(s.dps.yoc3 * 100).toFixed(0)}%`, 54, "yoc");
  }
  // 투자자 합의 (종합·진영 목록에서만)
  if(s.grp){
    const gs = Object.values(s.grp), backed = gs.filter(([b]) => b > 0).length;
    if(gs.length >= 4 && backed >= gs.length) add("pos", "", "모든 관점이 추천", 80, "allgrp");
    else if(gs.length >= 3 && backed === 1 && s.count >= 3) add("neu", "", "한 관점에만 편중", 40, "onegrp");
  }
}
function computeTags(s){
  if(isCoin(s)) return computeTagsCoin(s);
  const T = [], add = (k, i, t, p, id) => T.push({k, i, t, p, id});
  const L = s.levels;
  // 가격 위치 (추천 인원은 판정 태그에 이미 나오므로 중복해서 붙이지 않는다)
  if(L){
    if(L.status === "buy") rankGroup(s) === 0 ? add("pos", "", "지금 매수 구간", 95, "buyzone") : add("neu", "", "값은 싸지만 추천 아님", 86, "cheaponly");
    else if(L.status === "near") add("pos", "", `매수가 근접 ${sgn(L.to_buy)}`, 85, "near");
    else if(L.status === "late") add("neg", "", "이미 올라 추격 주의", 88, "clate");
    else if(L.status === "sell") add("neg", "", L.kind === "coin" ? "목표가 도달" : "적정가 초과", 90, "over");
    else add("neu", "", `매수가까지 ${sgn(L.to_buy)}`, 35, "wait");
    if(L.est) add("neu", "", "업종 기준 추정가", 60, "est");
  } else add("neu", "", "가격 산출 불가", 20, "nolv");
  if(s.sx != null) add("neg", "", s.sx ? `이익이 평년의 ${s.sx.toFixed(1)}배` : "적자 뒤 이익 급증", 79, "peak");
  if(wideFair(s)) add("neu", "", "가격 신뢰 낮음", 61, "wide");
  // 차트 지표 (차트 현인들이 보는 신호): 주식에도 같은 태그를 붙인다
  if((s.rsi2 ?? 100) <= 10 && s.above200) add("pos", "", `단기 과매도 RSI(2) ${s.rsi2.toFixed(0)}`, 84, "oversold");
  if(s.hi55) add("pos", "", "55일 고점 돌파", 82, "brk55");
  if((s.vol_ratio3 ?? 0) >= 1.5) add("pos", "", `거래량 급증 ×${s.vol_ratio3.toFixed(1)}`, 78, "volhi");
  if((s.adx ?? 0) >= 25) add("pos", "", `추세 뚜렷 ADX ${s.adx.toFixed(0)}`, 60, "adxhi");
  if((s.bw_pct ?? 1) <= 0.2) add("pos", "", "변동성 수축(스퀴즈)", 66, "squeeze");
  if(s.macd_since != null && s.macd_since <= 3) add("pos", "", "MACD 골든크로스", 70, "macdx");
  if((s.rsi14 ?? 0) >= 75) add("neg", "", `과열 RSI ${s.rsi14.toFixed(0)}`, 76, "hot");
  // 주가 흐름
  if(s.severe) add("neg", "", "급락 중", 95, "severe");
  else if(s.knife) add("neg", "", "떨어지는 칼날", 90, "knife");
  else if(s.trend === "down") add("neg", "", "하락 추세", 80, "down");
  else if(s.trend === "up") add("pos", "", "상승 추세", 80, "up");
  else if(s.trend === "rebound") add("pos", "", "반등 시도", 50, "rebound");
  else if(s.trend === "flat") add("neu", "", "횡보", 30, "flat");
  if(s.align) add("pos", "", "이평선 정배열", 90, "align");
  if((s.pain ?? 0) >= 75) add("neg", "", "버티기 어려움", 70, "pain");
  // 성장
  if(s.struct === "growth") add("pos", "", "성장 체질", 85, "growth");
  else if(s.struct === "slow") add("neg", "", "성장 둔화", 85, "slow");
  else if(s.struct === "mature") add("neu", "", "성숙·안정", 30, "mature");
  if(s.rev_cagr != null){
    if(s.rev_cagr >= 0.2) add("pos", "", `매출 고성장 ${sgn(s.rev_cagr)}`, 75, "revhi");
    else if(s.rev_cagr < 0) add("neg", "", "매출 역성장", 80, "revneg");
  }
  if(s.loss) add("neg", "", "최근 적자", 85, "loss");
  else if(s.ni_yoy != null){
    if(s.ni_yoy >= 0.25) add("pos", "", `이익 급증 ${sgn(s.ni_yoy)}`, 70, "nihi");
    else if(s.ni_yoy <= -0.15) add("neg", "", `이익 감소 ${sgn(s.ni_yoy)}`, 80, "nilo");
  }
  // 수익성·재무
  if(s.roe != null){
    if(s.roe >= 0.20) add("pos", "", `ROE ${(s.roe*100).toFixed(0)}%`, 70, "roehi");
    else if(s.roe < 0.08 && !s.loss) add("neg", "", "ROE 낮음", 60, "roelo");
  }
  if(!s.fin && s.op_margin != null){
    if(s.op_margin >= 0.20) add("pos", "", `고마진 ${(s.op_margin*100).toFixed(0)}%`, 65, "mgnhi");
    else if(s.op_margin < 0.05) add("neg", "", "낮은 마진", 55, "mgnlo");
  }
  if(!s.fin){
    if(s.debt0 || (s.debt_to_ni != null && s.debt_to_ni <= 1.5)) add("pos", "", "부채 낮음", 60, "debtlo");
    else if(s.debt_to_ni != null && s.debt_to_ni > 5) add("neg", "", "부채 과다", 75, "debthi");
    if(s.net_cash != null && s.net_cash >= 0) add("pos", "", "순현금", 55, "netcash");
    if(s.fcf_neg) add("neg", "", "현금흐름 적자", 75, "fcfneg");
    else if(s.fcf_yield != null && s.fcf_yield >= 0.06) add("pos", "", `FCF 수익률 ${(s.fcf_yield*100).toFixed(0)}%`, 65, "fcfhi");
  }
  // 가격 매력
  if(s.per != null){
    if(s.per <= 12) add("pos", "", `PER ${s.per.toFixed(0)}배`, 60, "perlo");
    else if(s.per >= 40) add("neg", "", `PER ${s.per.toFixed(0)}배`, 65, "perhi");
  }
  if(s.pb != null && s.pb <= 1) add("pos", "", "PBR 1배 이하", 55, "pblo");
  if(s.peg != null && s.peg <= 1) add("pos", "", `PEG ${s.peg.toFixed(1)}`, 60, "peglo");
  if(s.div_yield != null && s.div_yield >= 0.03) add("pos", "", `배당 ${(s.div_yield*100).toFixed(1)}%`, 55, "div");
  if(s.dps){
    if(s.dps.up >= 25) add("pos", "", `배당 귀족 ${s.dps.up}년`, 70, "divgrow");
    else if(s.dps.up >= 5) add("pos", "", `배당 ${s.dps.up}년 연속 증가`, 62, "divgrow");
    if(s.dps.cuts > 0 && s.dps.up < 3) add("neg", "", "배당 삭감 이력", 66, "divcut");
  }
  extraTags(s, add);
  // 재무 손절 신호
  const w = (s.warnings || []).length;
  if(w) add("neg", "", `재무 손절 신호 ${w}`, 88, "warn");
  else add("pos", "", "재무 신호 정상", 40, "clean");
  return T.sort((a, b) => b.p - a.p);
}
const TAGNAME = {divA:"배당 안전 A", divD:"배당 안전 D", divmonthly:"월배당", divqtr:"분기배당", yoc:"3년 전 매수 기준 배당 6%↑", mega:"초대형주", small:"소형주", sTech:"기술", sFin:"금융", sHealth:"헬스케어", sCyc:"경기소비재", sDef:"필수소비재", sInd:"산업재", sEng:"에너지", sMat:"소재", sUtil:"유틸리티", sComm:"커뮤니케이션", sRE:"부동산",
  r1hi:"1년 +50%↑", r1lo:"1년 -30%↓", nearhi:"3년 고점 근처", rsilo:"RSI 과매도권", mos30:"안전마진 30%↑", mosneg:"내재가치보다 비쌈", pslo:"PSR 1배 이하",
  quality:"퀄리티 우량", cheapq:"저평가 우량", dual:"매출·이익 동반 성장", accel:"성장 가속", divhi:"고배당 5%↑", divsafe:"배당 안전", divcg:"배당 성장 8%↑", divtrap:"배당 함정 주의", allgrp:"모든 관점이 추천", onegrp:"한 관점에만 편중",
  cons:"추천 다수", split:"의견 갈림", buyzone:"지금 매수 구간", cheaponly:"값은 싸지만 추천 아님", est:"업종 기준 추정가", peak:"이익 급증 주의", wide:"가격 신뢰 낮음", near:"매수가 근접", over:"적정가 초과", wait:"매수가 대기", nolv:"가격 산출 불가",
  severe:"급락 중", knife:"떨어지는 칼날", down:"하락 추세", up:"상승 추세", rebound:"반등 시도", flat:"횡보", align:"이평선 정배열", pain:"버티기 어려움",
  growth:"성장 체질", slow:"성장 둔화", mature:"성숙·안정", revhi:"매출 고성장", revneg:"매출 역성장", loss:"최근 적자", nihi:"이익 급증", nilo:"이익 감소",
  roehi:"ROE 높음", roelo:"ROE 낮음", mgnhi:"고마진", mgnlo:"낮은 마진", debtlo:"부채 낮음", debthi:"부채 과다", netcash:"순현금", fcfneg:"현금흐름 적자",
  fcfhi:"FCF 수익률 높음", perlo:"PER 낮음", perhi:"PER 높음", pblo:"PBR 1배 이하", peglo:"PEG 낮음", div:"배당", divgrow:"배당 연속 증가", divcut:"배당 삭감 이력", warn:"재무 손절 신호", clean:"재무 신호 정상",
  /* 코인 */
  cbuy:"지금 진입 구간", cnear:"진입가 근접", clate:"이미 올라 추격 주의", csell:"목표가 도달", cwait:"진입가 대기", a200:"200일선 위", b200:"200일선 아래",
  brk55:"55일 고점 돌파", volhi:"거래량 급증", rshi:"BTC보다 강세", oversold:"단기 과매도(눌림)", adxhi:"추세 뚜렷(ADX)", squeeze:"변동성 수축", macdx:"MACD 골든크로스",
  mom:"30일 강한 상승", liq:"거래대금 풍부", lowliq:"거래대금 적음", hot:"과열(RSI)", volx:"변동성 매우 큼", deepdd:"1년 고점 대비 -50%↓", cwarn:"추세 훼손 신호", cclean:"추세 훼손 신호 없음"};
/* 거장들의 적정가가 크게 갈리나: 가운데 절반의 위아래가 3배 넘게 벌어지거나, 값을 낸 거장이 3명 이하일 때 */
const wideFair = s => !!s.fr && (s.fr[2] < 4 || s.fr[1] >= s.fr[0] * 3);
/* 같은 시장·같은 업종의 중간값과 비교 (금융은 PBR, 나머지는 PER). 이익이 튀거나 적자면 PER 을 쓸 수 없어 비워 둔다 */
function sectorCmp(s){
  const d = (DATA.sec || {})[`${s.market}|${s.sector}`], k = s.fin ? "pb" : "per";
  if(!d || !d[k] || !(s[k] > 0)) return "";
  const r = s[k] / d[k], x = v => v >= 100 ? Math.round(v).toLocaleString() : v.toFixed(1);
  return `${s.fin ? "PBR" : "PER"} ${x(s[k])}배로, 같은 업종(${s.market === "us" ? "미국" : "한국"} ${s.sector} ${d.n}개) 중간값 ${x(d[k])}배${r <= 0.85 ? "보다 쌉니다" : r >= 1.15 ? "보다 비쌉니다" : "와 비슷합니다"}.`;
}
/* 가격 아래 참고 줄: 업종 비교 · 적정가 범위 · 이익 급증 */
function ctxHtml(s){
  if(isCoin(s)) return "";
  const c = s.currency, sc = sectorCmp(s), f = s.fr, L = [];
  if(sc) L.push(["업종 비교", sc]);
  if(f && f[2] >= 4) L.push([wideFair(s) ? "가격 신뢰 낮음" : "적정가 범위", `거장 ${f[2]}명 중 절반은 적정가를 ${priceS(f[0], c)}~${priceS(f[1], c)}로 봅니다.${wideFair(s) ? " 의견이 크게 갈려 가격은 참고만 하세요." : ""}`]);
  else if(f) L.push(["가격 신뢰 낮음", `재무로 적정가를 낸 거장이 ${f[2]}명뿐입니다. 가격은 참고만 하세요.`]);
  if(s.sx != null) L.push(["이익 급증", `${s.sx ? `최근 이익이 4년 평균의 ${s.sx.toFixed(1)}배입니다.` : "4년 평균은 적자인데 최근에 이익이 났습니다."} 계속될지 알 수 없어, 성장주 적정가는 최근과 평균의 중간으로 낮춰 잡았습니다.`]);
  return L.map(([a, b]) => `<p class="note"><b>${a}</b> ${esc(b)}</p>`).join("");
}
const tagsOf = s => s._tags || (s._tags = computeTags(s));
const tagScore = s => { const t = tagsOf(s); return t.filter(x => x.k === "pos").length - t.filter(x => x.k === "neg").length; };
/* 최대 max개: 중요도 순으로 고르되, 주의(빨강) 태그가 있으면 최소 2개는 보이게 한다 */
function pickTags(s, max){
  const all = tagsOf(s);
  if(!max || all.length <= max) return all;
  let sel = all.slice(0, max);
  const negs = all.filter(t => t.k === "neg");
  const have = sel.filter(t => t.k === "neg").length, need = Math.min(2, negs.length) - have;
  if(need > 0){
    const extra = negs.filter(t => !sel.includes(t)).slice(0, need);
    sel = [...sel.slice(0, max - extra.length), ...extra];
  }
  return sel.sort((a, b) => b.p - a.p);
}
function tagsHtml(s, max = 6, click = false){
  return pickTags(s, max).map(t => `<span class="tg ${t.k}${click ? " clk" : ""}" ${click ? `data-tag="${t.id}"` : ""}>${esc(t.t)}</span>`).join("");
}
/* 상세 화면용: 긍정 / 주의 / 참고로 나눠 전부 보여준다 */
function glanceHtml(s){
  const all = tagsOf(s), g = k => all.filter(t => t.k === k);
  const row = (k, label, cls) => g(k).length ? `<div class="gl-row"><span class="gl-l ${cls}">${label} ${g(k).length}</span><div class="gl-t">${g(k).map(t => `<span class="tg ${t.k}">${esc(t.t)}</span>`).join("")}</div></div>` : "";
  return `<div class="glance">${row("pos","긍정","pos")}${row("neg","주의","neg")}${row("neu","참고","neu")}</div>`;
}

function statusInfo(s){
  const L = s.levels;
  if(L && L.status === "buy" && !isCoin(s) && rankGroup(s) !== 0) return {k:"cheap", short:"값은 싸지만 추천 아님",
    long: s.severe ? "값은 매수가 아래지만 급락 중이라 추천하지 않습니다. 추세가 돌아서는지 먼저 보세요." : "값은 매수가 아래지만 매수 후보로 뽑히지는 않았습니다. 싼 이유가 있을 수 있으니 아래 평가를 확인하세요."};
  if(L && L.kind === "coin"){
    const m = {buy:{k:"buy", short:"지금 진입 구간", long:"현재가가 진입 구간 안에 있어요. 신호 조건이 맞는 자리입니다."},
      near:{k:"near", short:"진입가 근접", long:`진입가까지 ${sgn(L.to_buy)} 남았어요. 조건이 채워지는지 지켜보세요.`},
      wait:{k:"wait", short:`진입가까지 ${sgn(L.to_buy)}`, long:`아직 진입 자리가 아닙니다. 진입가(${price(L.buy, s.currency)})에 가까워질 때까지 기다리는 쪽입니다.`},
      late:{k:"near", short:"추격 주의", long:"이미 진입가보다 많이 올랐어요(1ATR 이상). 지금 따라 사면 손절폭이 커지니 눌림을 기다리는 쪽이 낫습니다."},
      sell:{k:"sell", short:"목표가 도달", long:"목표가에 도달했어요. 보유 중이라면 이익 실현을 검토할 구간이고, 신규 진입은 피하세요."}};
    return m[L.status];
  }
  if(!L) return {k:"none", short:"가격 산출 불가", long:"내재가치를 추정할 수 없어 가격 전략을 제공하지 못합니다. (현금흐름이 적자이거나 데이터 부족)"};
  if(L.status === "buy")  return {k:"buy",  short:"지금 매수 구간", long:"현재가가 매수가보다 낮아 안전마진이 확보된 구간입니다."};
  if(L.status === "near") return {k:"near", short:"매수가 근접", long:`매수가까지 ${sgn(L.to_buy)} 남았습니다. 조금만 더 내려오면 매수 구간입니다.`};
  if(L.status === "wait") return {k:"wait", short:`매수가까지 ${sgn(L.to_buy)}`, long:`아직 매수가보다 높습니다. ${sgn(L.to_buy)} 정도 내려올 때까지 기다리는 쪽입니다.`};
  return {k:"sell", short:"적정가 초과", long:"현재가가 추정 적정가(매도가)를 넘었습니다. 신규 매수는 피하고, 보유 중이라면 차익 실현을 검토할 구간입니다."};
}

/* ── 공통 조각 ── */
function segHtml(persp = false){
  const n = m => (m === "coin" ? DATA.investors[BY_ID.call] : DATA.investors[BY_ID.all]).stocks.filter(s => s.market === m).length;
  const ms = [["us","미국"],["kr","한국"], ...(BY_ID.call !== undefined ? [["coin","코인"]] : [])], v = inv();
  return `<div class="bar1"><div class="seg" role="tablist">${ms.map(([m, t]) => `<button role="tab" data-m="${m}" aria-selected="${st.market===m}">${t}<span>${n(m)}</span></button>`).join("")}</div>
    ${persp ? `<button class="pb car" data-persp aria-expanded="${!!st.persp}">${isAllCons(v) ? allName() : esc(v.short)}</button>` : ""}</div>${persp && st.persp ? perspHtml() : ""}`;
}
const allName = () => dom() === "coin" ? `${members().length}개 이론 종합` : `${members().length}명 종합`;
/* 누구 기준으로 볼지: 종합 / 진영 / 투자자(매매이론)를 한 판에 펼친다 */
function perspHtml(){
  const b = (i, t, c = "") => `<button class="${c}" data-inv="${i}" aria-pressed="${i === st.inv}">${esc(t)}</button>`;
  return `<div class="persp">${b(defaultInv(dom()), allName())}${groupsNow().map(g => `<div class="pg">${b(BY_ID[g], DATA.investors[BY_ID[g]].short, "pc")}<div>${members(g).map(x => b(BY_ID[x.id], x.short)).join("")}</div></div>`).join("")}</div>`;
}
/* 접는 블록: 열고 닫은 상태는 st.fold 에 기억해 다시 그려도 유지한다 */
function fold(key, title, inner, hint = "", cls = ""){
  return inner ? `<details class="fold ${cls}" data-fold="${key}" ${st.fold[key] ? "open" : ""}><summary><span>${title}</span>${hint ? `<small>${hint}</small>` : ""}</summary><div class="fold-b">${inner}</div></details>` : "";
}

/* 투자자 소개 카드 */
function creditHtml(v){
  const c = v.photo_credit;
  return c ? `<div class="credit">사진: ${esc(c.artist || "작성자 미상")} · ${esc(c.license)} · <a href="${esc(c.source)}" target="_blank" rel="noopener">Wikimedia Commons</a></div>` : "";
}
function profileCard(v){
  if(isAllCons(v)){
    return `<div class="prof"><div class="prof-t">${v.domain === "coin" ? `코인 종합 · 매매이론 ${members().length}개의 합의` : `종합 · ${members().length}인의 합의`}</div><p class="prof-b">${esc(v.intro)}</p>
      <div class="gtiles">${groupsNow().map(g => { const gi = BY_ID[g], gv = DATA.investors[gi];
        return `<button class="gt" data-inv="${gi}"><b>${esc(gv.short)}</b><small>${esc(gv.tagline)}</small></button>`; }).join("")}</div></div>`;
  }
  if(isCons(v)){
    return `<div class="prof"><div class="prof-t">${esc(v.name)}</div><p class="prof-b">${esc(v.intro)}</p>
      ${members(v.id).map(x => `<button class="mrow" data-inv="${BY_ID[x.id]}">${pf(x, 46)}<span><b>${esc(x.name)}</b><small>${esc(x.profile.role)}</small></span></button>`).join("")}</div>`;
  }
  const p = v.profile, gname = DATA.groups[v.group].name;
  return `<div class="prof">
    <div class="prof-h">${pf(v, 84)}<div><div class="prof-n">${esc(v.name)}</div><div class="prof-r">${esc(p.role)}</div>
      <div class="prof-m">${esc(p.meta)} · <span class="gtag g-${v.group}">${esc(gname)}</span></div></div></div>
    <p class="prof-b">${esc(p.bio)}</p>
    <div class="prof-p"><b>${v.domain === "coin" ? "이론의 핵심" : "투자 철학"}</b><p>${esc(p.philosophy)}</p><div class="kws">${p.keywords.map(k => `<span>${esc(k)}</span>`).join("")}</div></div>
    <div class="prof-w">대표 저서·활동 <b>${esc(p.works)}</b></div>
    <details class="prof-d"><summary>이 앱은 이렇게 평가해요</summary><ol class="steps">${v.principles.map(x => `<li>${esc(x)}</li>`).join("")}</ol></details>
    ${creditHtml(v)}</div>`;
}

/* 전체 순위: ① 매수 후보 → ② 나머지 → ③ 급락 중, 각 묶음 안에서는 종합 순위 점수 순. build.py 의 order_all 과 같은 규칙 */
const rankGroup = s => s.severe ? 2 : (s.tone === "strong" || s.tone === "buy") ? 0 : 1;
const orderAll = all => [...all].sort((a,b) => rankGroup(a) - rankGroup(b) || rankKey(b) - rankKey(a) || b.score - a.score);

/* 가격 3종: 주식은 매수가·매도가·손절가, 코인은 진입가·목표가·손절가 */
const lvLabels = s => (isCoin(s) || (s.levels && s.levels.kind === "coin")) ? ["진입가", "목표가", "손절가"] : ["매수가", "매도가", "손절가"];
function lvHtml(s, now = false){
  const L = s.levels, c = s.currency, [a, b, x] = lvLabels(s);
  return L ? `<div class="lv"><div class="b"><span>${a}</span><b>${priceS(L.buy,c)}</b>${now ? `<small>지금보다 ${sgn(L.to_buy)}</small>` : ""}</div><div><span>${b}</span><b>${priceS(L.sell,c)}</b>${now ? `<small>지금보다 ${sgn(L.to_sell)}</small>` : ""}</div><div><span>${x}</span><b>${priceS(L.stop,c)}</b>${now ? `<small>${a}보다 -${(L.stop_pct*100).toFixed(L.kind === "coin" ? 1 : 0)}%</small>` : ""}</div></div>` : "";
}
const chg24 = s => `<span class="${upDn(s.change24 ?? 0)}">${sgnP(s.change24 ?? 0)}</span>`;
/* 순위 변동(종합 관점에서만, 어제 대비) */
function chgBadge(t){
  const rc = DATA.hist && DATA.hist.rc;
  if(!rc || !["all","call"].includes(inv().id)) return "";
  const c = rc.chg[t];
  if(c === undefined || c === 0) return "";
  if(c === "N") return `<span class="chg new" title="${rc.label} 대비 순위권 신규 진입">NEW</span>`;
  return `<span class="chg ${c > 0 ? "up" : "dn"}" title="${rc.label} 대비 종합 순위 변동">${c > 0 ? "▲" : "▼"}${Math.abs(c)}</span>`;
}
const zero = v => Math.abs(v) < 0.0005;
const sgnP = v => zero(v) ? "0.0%" : (v >= 0 ? "+" : "") + (v * 100).toFixed(1) + "%";
const upDn = v => zero(v) ? "" : v >= 0 ? "pos" : "neg";
/* 지난 추천 성적표: N일 전 종합 TOP 5 를 샀다면 지금까지 수익률 */
const perfLine = () => { const w = (DATA.hist && DATA.hist.perf && DATA.hist.perf[st.market]) || [];
  return w.length ? `<b>1~5위 성적</b>` + w.map(x => `<span>${esc(x.label.replace(" 전", ""))} <b class="${upDn(x.avg)}">${sgnP(x.avg)}</b></span>`).join("") : `<b>1~5위 성적</b><span>기록을 쌓는 중</span>`; };
function perfHtml(){
  const H = DATA.hist;
  if(!H) return "";
  const wins = (H.perf && H.perf[st.market]) || [];
  const mk = {us: "미국", kr: "한국", coin: "코인"}[st.market];
  const rc = H.rc;
  const outs = rc && rc.out && rc.out[st.market] ? rc.out[st.market].map(t => baseOf(t)).filter(Boolean) : [];
  const outHtml = outs.length ? `<p class="disc" style="margin:10px 0 0">${rc.label} 1~5위에서 빠진 종목: <b>${outs.map(s => esc(s.name)).join(", ")}</b></p>` : "";
  if(!wins.length){
    return `<div class="perf">
      <p class="disc" style="margin:0">추천 기록을 쌓는 중이에요${H.since ? ` (${H.since}부터)` : ""}. 하루가 지나면 '어제의 1~5위'가 지금까지 얼마나 올랐는지 보여드립니다.</p>${outHtml}</div>`;
  }
  const rows = wins.map(w => {
    const ex = w.avg - w.bench;
    return `<div class="pf-row"><div class="pf-h"><b>${esc(w.label)} 1~5위</b><small>${esc(w.day)} 기준${w.old ? " · 예전 순위 방식" : ""}</small></div>
      <div class="pf-n ${upDn(w.avg)}">${sgnP(w.avg)}</div>
      <div class="pf-s"><span>시장 중간값 ${sgnP(w.bench)}</span><span class="${upDn(ex)}">${ex >= 0 ? "시장보다 +" : "시장보다 "}${(ex * 100).toFixed(1)}%p</span><span>${w.n}종목 중 ${w.up}개 상승</span></div>
      <div class="pf-p">${w.picks.map(([t, r]) => { const b = baseOf(t); return `<span data-open="${esc(t)}">${esc(b ? b.name : t)} <b class="${upDn(r)}">${sgnP(r)}</b></span>`; }).join("")}</div></div>`;
  }).join("");
  return `<div class="perf"><p class="note" style="margin:0 0 12px">그날 ${mk} 종합 1~5위를 똑같이 나눠 샀다면 지금 이만큼입니다.</p>${rows}${outHtml}
    <p class="note">${H.since}부터 기록한 순위로 계산한 참고용 수치이며 수수료·세금은 빠져 있습니다. 과거 성과가 미래를 보장하지 않습니다.</p></div>`;
}
/* 누가 골랐나: 점수를 높게 준 순서로 세 사람 이름 */
function who(s){
  if(!s.votes) return `${s.verdict} · ${s.score}점`;
  const b = s.votes.filter(v => v.tone === "strong" || v.tone === "buy").sort((x, y) => y.score - x.score).map(v => DATA.investors[BY_ID[v.id]].short);
  return b.length ? b.slice(0, 3).join(" · ") + (b.length > 3 ? ` 외 ${b.length - 3}${isCoin(s) ? "개" : "명"}` : "") : isCoin(s) ? "신호 낸 이론 없음" : "고른 거장 없음";
}
/* 줄 오른쪽 아래 한마디. 빨간색은 매수 후보이면서 지금 값이 매수가 아래일 때만 쓴다 */
function rowStat(s){
  const L = s.levels, C = L && L.kind === "coin";
  if(rankGroup(s) === 2) return ["급락 중", ""];
  if(!L) return ["", ""];
  if(L.status === "buy") return rankGroup(s) === 0 ? [C ? "진입 구간" : "살 만한 값", "hot"] : [isCoin(s) ? "진입 구간" : "싸지만 추천 아님", ""];
  if(L.status === "sell") return [C ? "목표가 도달" : "비쌈", ""];
  if(L.status === "late") return ["추격 주의", ""];
  return [`${lvLabels(s)[0]}까지 ${sgn(L.to_buy)}`, ""];
}
/* 이론을 한 컷으로: 검은 선 = 가격, 회색 = 이동평균·밴드, 점선 = 기준 가격, 빨간 점 = 사는 자리 */
const SK = (() => {
  const l = (p, c = "p") => `<polyline class="${c}" points="${p}"/>`, d = (y, a = 0, b = 112) => `<line class="d" x1="${a}" x2="${b}" y1="${y}" y2="${y}"/>`, o = (x, y) => `<circle cx="${x}" cy="${y}" r="4"/>`,
    t = (x, y, s, a = "start") => `<text x="${x}" y="${y}" text-anchor="${a}">${s}</text>`, r = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}"/>`;
  const k = {
    turtle: d(48) + l("6,78 16,60 26,82 36,56 46,76 56,52 66,70 76,48 86,34 94,40 106,18") + o(76, 48) + t(6, 43, "20일 고점"),
    weinstein: l("4,84 30,84 46,78 62,58 78,42 92,44 108,60", "m") + l("4,82 12,90 20,78 30,88 40,72 50,60 56,64 66,40 74,30 80,40 86,30 94,48 100,58 108,80") + o(40, 72) + t(12, 104, "1") + t(48, 104, "2") + t(78, 104, "3") + t(100, 104, "4"),
    minervini: l("4,96 22,60 30,40 38,64 48,42 56,56 64,43 71,50 78,43 86,30 106,12") + d(42, 26) + o(80, 41) + t(108, 100, "눌림이 점점 작게", "end"),
    dow: l("6,94 24,64 36,78 56,46 68,60 88,26 98,38 108,18") + d(46, 56) + o(76, 46) + t(108, 100, "고점·저점이 계속 높게", "end"),
    ichimoku: `<polygon class="c" points="4,84 30,78 56,72 82,58 108,48 108,64 82,76 56,88 30,92 4,98"/>` + l("4,90 16,96 28,80 40,84 52,60 64,64 78,40 90,46 106,20") + o(46, 70) + t(108, 104, "구름", "end"),
    williams: `<line class="p" x1="28" x2="28" y1="24" y2="84"/>` + t(28, 98, "어제", "middle") + l("60,72 68,78 76,66 84,58 92,42 104,20") + d(72, 50) + d(48, 50) + o(88, 48) + t(82, 43, "시가+½폭", "end") + t(82, 98, "오늘", "middle"),
    livermore: l("4,64 12,50 20,66 28,48 36,64 44,49 52,62 60,48 68,58 76,46 86,28 92,34 106,14") + d(46) + o(76, 46) + [8,20,32,44,56,68,80,92,104].map((x, i) => r(x - 3, 104 - [8,6,9,5,7,6,22,18,14][i], 6, [8,6,9,5,7,6,22,18,14][i])).join(""),
    darvas: `<path class="m" d="M4 100V72H40V100ZM40 72V46H76V72ZM76 46V18H108V46Z"/>` + l("6,96 14,76 22,96 30,76 42,68 50,50 58,68 66,49 78,42 86,24 94,40 106,20") + o(41, 71) + o(77, 45),
    oneil_c: l("4,36 14,40 22,62 34,80 48,84 60,76 70,54 78,38 84,48 90,44 96,34 108,12") + d(36) + o(95, 36) + t(48, 100, "컵과 손잡이", "middle"),
    bollinger: l("4,30 24,36 44,48 62,54 76,50 92,28 108,8", "m") + l("4,94 24,88 44,76 62,70 76,74 92,82 108,88", "m") + l("4,62 14,40 24,80 34,54 44,72 54,58 62,66 72,56 82,40 94,26 108,14") + o(76, 50) + t(62, 104, "좁아진 뒤", "middle"),
    connors: l("4,92 34,78 64,66 108,50", "m") + l("4,80 18,62 28,68 44,42 54,46 62,66 70,58 80,36 92,40 106,18") + o(62, 66) + t(62, 84, "과하게 눌린 날", "middle"),
    granville: l("4,92 34,76 64,58 108,34", "m") + l("4,82 18,58 28,56 38,74 50,48 60,42 70,56 82,30 92,28 106,10") + o(38, 74) + o(70, 56) + t(108, 100, "이평선에 닿고 반등", "end"),
    wilder: l("4,58 20,36 30,44 46,24 56,36 72,14 82,22 106,4") + l("4,84 18,74 30,94 44,76 56,98 72,72 88,80 108,70", "m") + d(94) + o(56, 36) + t(4, 110, "RSI가 눌린 자리"),
    appel: l("4,44 24,64 44,76 64,72 84,52 108,30", "m") + l("4,30 20,60 36,84 52,82 68,60 86,34 108,14") + o(60, 72) + t(108, 100, "MACD가 신호선 위로", "end"),
    elder: l("4,34 40,24 72,16 108,6") + `<line class="m" x1="0" x2="112" y1="42" y2="42"/>` + l("4,54 30,50 50,68 64,72 80,60 108,50") + `<line class="m" x1="0" x2="112" y1="78" y2="78"/>` + l("4,104 30,100 50,106 66,98 84,90 108,84") + o(68, 97) + t(108, 38, "주", "end") + t(108, 72, "일", "end")};
  return k; })();
/* 얼굴 자리: 사진 → 이론 그림 → 이름 */
const sketch = v => { const s = SK[v.id] || SK[v.id.replace(/_s$/, "")]; return s ? `<svg class="fc sk" viewBox="0 0 112 112" role="img" aria-label="${esc(v.name)} 그림">${s}</svg>` : ""; };
function face(v){
  if(v.photo) return `<img class="fc" src="${esc(v.photo)}" alt="${esc(v.name)}">`;
  return sketch(v) || `<span class="fc nm">${esc(v.short)}</span>`;
}
/* 투자자나 이론을 고르면 순위 위에 그가 무엇을 중시했는지부터 보여준다 */
function introHtml(v){
  if(isAllCons(v)) return "";
  if(isCons(v)) return `<section class="who">${members(v.id).map(x => `<button class="wm" data-inv="${BY_ID[x.id]}">${face(x)}<span><b>${esc(x.name)}</b><small>${esc(x.profile.philosophy)}</small></span></button>`).join("")}</section>`;
  const p = v.profile, C = v.domain === "coin";
  return `<section class="who"><div class="w1">${face(v)}<div><h2>${esc(v.name)}</h2><small>${esc(p.role)}<br>${esc(p.meta)}</small><p class="kw">${p.keywords.map(esc).join(" · ")}</p></div></div>
    ${v.photo && sketch(v) ? `<div class="w2">${sketch(v)}<p>${esc(p.philosophy)}</p></div>` : `<p>${esc(p.philosophy)}</p>`}${C ? `<p class="m">${esc(p.bio)}</p>` : ""}
    <details><summary class="car">${C ? "사고파는 규칙" : "이 앱이 점수를 매기는 기준"}</summary><ul class="steps">${v.principles.map(x => `<li>${esc(x)}</li>`).join("")}${C ? v.price_rules.map(x => `<li>${esc(x)}</li>`).join("") : ""}</ul>${C ? "" : `<p class="m">${esc(p.bio)}</p>`}</details>
    ${creditHtml(v)}</section>`;
}
/* 홈의 순위 줄 */
function rankRow(s, i){
  const [t, c] = rowStat(s);
  return `<div class="rk" data-open="${esc(s.ticker)}"><b class="no${i > 98 ? " d3" : ""}">${i + 1}</b>
    <div><div class="rk-n">${esc(s.name)}${chgBadge(s.ticker)}</div><p>${esc(who(s))}</p></div>
    <div class="rk-r">${price(s.price, s.currency)}<small class="${c}">${esc(t)}</small></div></div>`;
}
/* 1위는 크게: 5년 주가와 매수·매도·손절가 */
function leadHtml(s){
  return `<section class="lead" data-open="${esc(s.ticker)}"><div class="lead-h"><b class="no">1</b>
    <div><h2${s.name.length > 7 ? ' class="long"' : ""}>${esc(s.name)}</h2><p>${s.votes ? `${s.total}${isCoin(s) ? "개 이론 중 " : "명 중 "}${s.count}${isCoin(s) ? "개가 신호를 냈어요" : "명이 골랐어요"}<br>` : ""}${esc(who(s))}</p></div>
    <div class="px">${price(s.price, s.currency)}<small>${isCoin(s) ? `24시간 ${chg24(s)}` : esc(tk(s))}</small></div></div>
    ${chartSvg(s.ticker, s.levels, s.currency)}${lvHtml(s)}</section>`;
}
function rankHtml(all, more){
  const C = dom() === "coin", L = orderAll(all), n = [0, 0, 0];
  L.forEach(s => n[rankGroup(s)]++);
  const T = ["", C ? ["여기부터는 관망", `신호가 없어요 · ${n[1]}개`] : ["여기부터는 관찰", `비싸거나, 의견이 갈리거나, 기준에 못 미쳐요 · ${n[1]}개`], ["급락 중", `점수와 상관없이 맨 뒤로 보냈어요 · ${n[2]}개`]];
  let g = 0, put = false, out = "";
  cutTo(L).forEach((s, i) => {
    const k = rankGroup(s);
    if(k !== g){
      if(!put){ out += more; put = true; }
      out += `<div class="rk-g"><b>${T[k][0]}</b><small>${T[k][1]}</small></div>`; g = k;
    }
    out += i === 0 && k === 0 ? leadHtml(s) : rankRow(s, i);
  });
  return `<div class="rks">${out}${put ? "" : more}</div>${moreBtn(L.length)}`;
}

/* 긴 목록은 100개씩 끊어 그린다 */
const PAGE = 100, cutTo = L => L.slice(0, PAGE * st.more);
const moreBtn = n => n > PAGE * st.more ? `<button class="mb" data-more>${PAGE * st.more + 1}위부터 ${Math.min(n, PAGE * (st.more + 1))}위까지 보기 <small>전체 ${n}개</small></button>` : "";

/* ── 홈 ── */
const lnHtml = (s, r) => `<div class="ln" data-open="${esc(s.ticker)}"><b>${esc(s.name)}</b><span>${r}</span></div>`;
function viewHome(){
  const v = inv(), all = v.stocks.filter(s => s.market === st.market);
  const near = all.filter(s => s.quality >= 65 && s.levels && s.levels.status === "near" && !s.knife).sort((a,b) => Math.abs(a.levels.to_buy) - Math.abs(b.levels.to_buy)).slice(0,6);
  const knives = all.filter(s => s.knife && s.score >= 65).sort((a,b) => rankKey(b) - rankKey(a)).slice(0,8);
  const C = dom() === "coin";
  const nearHtml = near.length ? `<div class="mh">${C ? "곧 진입 구간" : "곧 매수 구간"}<small>${C ? "신호가 임박한 코인" : "좋은 기업인데 매수가에 가까워요"}</small></div>${near.map(s => lnHtml(s, `${price(s.price, s.currency)} → ${lvLabels(s)[0]} ${price(s.levels.buy, s.currency)}`)).join("")}` : "";
  const knifeHtml = knives.length ? `<div class="mh">${C ? "신호는 났지만 아직 떨어지는 중" : "저평가지만 아직 떨어지는 중"}<small>돌아설 때까지 관망</small></div>${knives.map(s => lnHtml(s, `${C ? "1년" : "3년"} 고점 대비 <span class="dn">${sgn(C ? s.dd365 : DATA.px[s.ticker]?.dd_3y)}</span>`)).join("")}` : "";
  const more = fold("homemore", C ? "곧 진입 구간 · 떨어지는 코인 · 시장 분포" : "곧 매수 구간 · 떨어지는 종목 · 시장 분포", nearHtml + knifeHtml + `<div class="mh">시장 분포</div>` + distHtml(all));
  const none = all.some(s => rankGroup(s) === 0) ? "" : `<div class="empty">${C ? `지금은 <b>${isAllCons(v) ? "종합" : esc(v.name)}</b> 기준의 매수 신호가 나온 코인이 없어요. 신호 없는 날에는 쉬는 것도 매매입니다. 아래는 점수 순서입니다.`
    : `지금은 이 시장에서 <b>${isAllCons(v) ? "종합" : esc(v.name)}</b> 기준을 통과한 종목이 없어요. 아래는 점수 순서입니다.`}</div>`;
  return `${segHtml(true)}${introHtml(v)}${isAllCons(v) ? fold("perf", perfLine(), perfHtml(), "", "strip") : ""}${none}${rankHtml(all, more)}
  <p class="note"><b>참고용 모의 평가</b>이며 투자 권유가 아닙니다. 판단과 책임은 본인에게 있습니다.${C ? " 코인은 변동성이 매우 커 원금을 크게 잃을 수 있습니다." : ""}</p>`;
}
function distHtml(all){
  const counts = {}; all.forEach(s => counts[s.tone] = (counts[s.tone]||0)+1);
  const TL = tones(), ks = Object.keys(TL).filter(k => counts[k]);
  return `<div class="dist">${ks.map(k => `<i style="width:${counts[k]/all.length*100}%;background:${TONE_COLOR[k]}"></i>`).join("")}</div>
    <div class="legend-chips">${ks.map(k => `<button class="chip" style="--c:${TONE_COLOR[k]}" data-legend="${k}">${TL[k]} <b>${counts[k]}</b></button>`).join("")}</div>
    <p class="note">누르면 그 평가의 종목만 모아 보여요.</p>`;
}

/* ── 종목 ── */
let rankMap = {};
const rankNo = s => { const k = st.inv + st.market; if(!rankMap[k]) rankMap[k] = new Map(orderAll(inv().stocks.filter(x => x.market === st.market)).map((x, i) => [x.ticker, i + 1])); return rankMap[k].get(s.ticker) ?? ""; };
function rowHtml(s, i, no = true){
  const [t, c] = rowStat(s);
  return `<div class="row" data-open="${esc(s.ticker)}"><span class="no">${no ? rankNo(s) : i + 1}</span>
    <div><div class="nm2">${esc(s.name)}<small>${tk(s) === s.name ? "" : esc(tk(s))}</small></div>
      <p class="t-${s.tone}">${esc(s.verdict)}${chgBadge(s.ticker)}</p><p>${isCoin(s) ? `24시간 ${chg24(s)}` : esc(s.sector || "")} · ${s.score}점</p>
      <div class="tgs">${tagsHtml(s, 3, st.view === "list" || st.view === "tags")}</div></div>
    <div class="rk-r">${price(s.price, s.currency)}<small class="${c}">${esc(t)}</small></div>
    <button class="star ${watch.has(s.ticker)?"on":""}" data-star="${esc(s.ticker)}" aria-label="관심종목" aria-pressed="${watch.has(s.ticker)}">${STAR}</button>
  </div>`;
}
function filtered(){
  const q = st.q.trim().toLowerCase();
  let a = inv().stocks.filter(s => s.market === st.market);
  if(st.tone !== "all") a = a.filter(s => s.tone === st.tone);
  if(st.only === "growth") a = a.filter(s => s.struct === "growth");
  if(st.only === "nodown") a = a.filter(s => s.trend !== "down");
  if(st.only === "align") a = a.filter(s => s.align);
  if(q) a = a.filter(s => s.name.toLowerCase().includes(q) || s.ticker.toLowerCase().includes(q));
  if(st.sort === "score") return orderAll(a);
  const key = {score:rankKey, mos:s=>s.mos ?? -9, roe:s=>s.roe ?? -9, quality:s=>s.quality, upside:s=>s.levels ? s.levels.to_buy : -99, growth:s=>s.gh ?? -1, tags:tagScore,
    chg:s=>s.change24 ?? -9, vol:s=>s.value24 ?? 0, mom:s=>s.ret30 ?? -9}[st.sort] || rankKey;
  return a.sort((x,y) => key(y) - key(x) || y.score - x.score);
}
const SORTS_STOCK = [["tags","긍정 태그 많은 순"],["growth","성장 체질순"],["mos","안전마진순"],["roe","ROE순"],["quality","기업 질순"],["upside","매수가 근접순"]];
const SORTS_COIN = [["tags","긍정 태그 많은 순"],["chg","24시간 상승률순"],["mom","30일 상승률순"],["vol","거래대금순"],["upside","진입가 근접순"]];
function viewList(){
  const first = "순위순";
  const sorts = dom() === "coin" ? SORTS_COIN : SORTS_STOCK;
  if(!["score", ...sorts.map(x => x[0])].includes(st.sort)) st.sort = "score";
  return `${segHtml(true)}
  <div class="tools"><input id="q" type="search" placeholder="종목 이름이나 티커" value="${esc(st.q)}" aria-label="종목 검색">
    <select id="sort" aria-label="정렬">${[["score",first], ...sorts].map(([v,t]) => `<option value="${v}" ${st.sort===v?"selected":""}>${t}</option>`).join("")}</select></div>
  <div id="listBody"></div>`;
}
function fillList(){
  const all = inv().stocks.filter(s => s.market === st.market);
  const counts = {}; all.forEach(s => counts[s.tone] = (counts[s.tone]||0)+1);
  const list = filtered();
  const ex = DATA.excluded.filter(e => e.market === st.market);
  $("listBody").innerHTML =
    `<div class="filters"><button class="chip" aria-pressed="${st.tone==='all'}" data-f="all">전체 <b>${all.length}</b></button>` +
    Object.keys(tones()).filter(k => counts[k]).map(k => `<button class="chip" aria-pressed="${st.tone===k}" data-f="${k}">${tones()[k]} <b>${counts[k]}</b></button>`).join("") + `</div>
    <details class="sub-f" ${st.only === "all" ? "" : "open"}><summary class="car">추세·체질로 거르기 <b>${st.only === "all" ? "" : "적용 중"}</b></summary><div class="filters">${(dom() === "coin" ? [["all","추세 전체"],["align","이평선 정배열만"],["nodown","하락 추세 제외"]] : [["all","추세·체질 전체"],["align","이평선 정배열만"],["growth","성장 체질만"],["nodown","하락 추세 제외"]]).map(([k,t]) => `<button class="chip" aria-pressed="${st.only===k}" data-o="${k}">${t}</button>`).join("")}</div></details>
    <div class="cnt">${list.length}개</div>` +
    (list.length ? cutTo(list).map(s => rowHtml(s)).join("") + moreBtn(list.length).replaceAll("위", "번째") : `<div class="empty">조건에 맞는 종목이 없어요.</div>`) +
    (ex.length ? `<details class="excl"><summary>데이터 부족으로 평가하지 못한 종목 ${ex.length}개</summary><ul>${ex.map(e => `<li>${esc(e.name)} (${esc(e.ticker)}): ${esc(e.issue)}</li>`).join("")}</ul></details>` : "");
}

/* ── 태그 탭: 태그를 고르면 그 태그를 가진 종목만 점수 높은 순으로 ── */
const TAGDESC = {divA:"배당 안전 점수 80점 이상", divD:"배당 안전 점수 50점 미만(함정 가능성)", divmonthly:"배당락이 매월 있음", divqtr:"배당락이 분기마다 있음", yoc:"3년 전에 샀다면 지금 받는 배당이 매수가의 6% 이상", mega:"시가총액 약 $2,000억(한국 50조 원) 이상", small:"시가총액 약 $30억(한국 1조 원) 미만", sTech:"기술 업종", sFin:"금융 업종", sHealth:"헬스케어 업종", sCyc:"경기소비재 업종", sDef:"필수소비재 업종", sInd:"산업재 업종", sEng:"에너지 업종", sMat:"소재 업종", sUtil:"유틸리티 업종", sComm:"커뮤니케이션 업종", sRE:"부동산 업종",
  r1hi:"최근 1년 수익률 +50% 이상(이미 많이 오른 종목)", r1lo:"최근 1년 수익률 -30% 이하", nearhi:"상승 추세이면서 3년 고점 대비 -5% 이내", rsilo:"RSI(14)가 30 이하", mos30:"내재가치 대비 30% 이상 싸게 거래", mosneg:"내재가치보다 80% 넘게 비싸게 거래", pslo:"주가매출비율(PSR) 1배 이하이고 흑자",
  quality:"ROE 15%↑ + 영업이익률 15%↑ + 부채 낮음(금융업 제외)", cheapq:"ROE 12%↑ + (PBR 1.5배↓ 또는 PER 12배↓)", dual:"매출 연평균 8%↑ + 최근 이익 +10%↑", accel:"최근 매출 성장이 평균보다 8%p 이상 빠름",
  divhi:"배당수익률 5% 이상", divsafe:"배당 성향 60% 이하 + 배당 삭감 이력 없음", divcg:"주당 배당 5년 연평균 8% 이상 성장", divtrap:"배당수익률 8% 이상이거나 배당 성향 100% 초과(삭감 위험)", allgrp:"성장주·저평가·복합·차트 거의 모든 진영에서 추천", onegrp:"한 진영만 추천하고 나머지는 외면(편중)",
  buyzone:"매수 후보이면서 현재가가 매수가 이하", cheaponly:"현재가는 매수가 이하지만 매수 후보로 뽑히지 않음(급락 중 포함)", est:"적정가를 낸 거장이 없어 업종 중간값으로 추정한 가격", peak:"최근 이익이 4년 평균의 2배 이상(적자에서 돌아선 경우 포함)", wide:"거장들의 적정가 가운데 절반이 3배 넘게 벌어지거나, 적정가를 낸 거장이 3명 이하", near:"현재가가 매수가의 +10% 이내", over:"현재가가 적정가(매도가) 이상", wait:"아직 매수가보다 한참 위", nolv:"내재가치를 추정할 수 없음",
  severe:"하락 추세 + 3년 고점 대비 -50% 이하(또는 1년 -40% 이하)", knife:"하락 추세 + 3년 고점 대비 -30% 이하", down:"주가가 40주선 아래 + 1년 -15% 이하(또는 40주선 하락)",
  up:"주가가 40주선 위 + 40주선 상승", rebound:"40주선 위인데 40주선은 아직 하락", flat:"뚜렷한 방향 없음", align:"4·12·24·40주선이 위에서부터 차례로 + 주가가 4주선 위",
  pain:"과거 5년 버티기 난이도 75 이상", growth:"성장 체질 점수 60 이상", slow:"성장 체질 점수 35 미만", mature:"성장 체질 점수 35~60", revhi:"매출 연평균 +20% 이상",
  revneg:"매출 연평균 마이너스", loss:"최근 연도 순이익 적자", nihi:"최근 이익 +25% 이상", nilo:"최근 이익 -15% 이하", roehi:"평균 ROE 20% 이상", roelo:"평균 ROE 8% 미만",
  mgnhi:"평균 영업이익률 20% 이상(금융업 제외)", mgnlo:"영업이익률 5% 미만", debtlo:"부채가 순이익의 1.5배 이하 또는 무차입", debthi:"부채가 순이익의 5배 초과",
  netcash:"현금이 부채보다 많음", fcfneg:"최근 잉여현금흐름 적자", fcfhi:"3년 평균 FCF 수익률 6% 이상", perlo:"PER 12배 이하", perhi:"PER 40배 이상", pblo:"PBR 1배 이하",
  peglo:"PEG 1 이하", div:"배당수익률 3% 이상", divgrow:"주당 배당 5년 이상 연속 증가", divcut:"최근 10년 안에 주당 배당을 25% 넘게 줄인 해가 있고 아직 연속 증가 3년 미만", warn:"재무 손절 신호 1개 이상", clean:"재무 손절 신호 없음",
  cbuy:"현재가가 진입 구간(진입가 −0.5ATR ~ +1ATR) 안", cnear:"진입 구간까지 1ATR 이내", clate:"진입가보다 1ATR 넘게 올라 추격하기엔 늦음", csell:"목표가 이상", cwait:"진입가보다 한참 아래",
  a200:"가격이 200일 이동평균선 위", b200:"가격이 200일 이동평균선 아래", brk55:"현재가가 직전 55일 최고가 위", volhi:"최근 3일 거래대금이 20일 평균의 1.5배 이상",
  rshi:"최근 90일 수익률이 BTC보다 10%p 이상 높음", oversold:"RSI(2) 10 이하인데 가격은 200일선 위(상승 추세 속 눌림)", adxhi:"ADX 25 이상 (추세가 뚜렷)", squeeze:"볼린저 밴드폭이 최근 120일 중 하위 20%",
  macdx:"MACD가 최근 3일 안에 시그널선을 상향 돌파", mom:"최근 30일 +25% 이상", liq:"24시간 거래대금 500억 원 이상", lowliq:"24시간 거래대금 100억 원 미만 (체결 위험)",
  hot:"RSI(14) 75 이상", volx:"하루 변동폭(ATR)이 가격의 7% 이상", deepdd:"1년 고점 대비 -50% 이하", cwarn:"200일선 이탈·데드크로스·과열 등 추세 훼손 신호 1개 이상", cclean:"추세 훼손 신호 없음"};
const PRESETS_COIN = [["눌림 + 상승 추세", ["oversold","up"]], ["55일 돌파 + 거래량 급증", ["brk55","volhi"]], ["정배열 + 추세 뚜렷", ["align","adxhi"]],
  ["MACD 골든크로스 + 200일선 위", ["macdx","a200"]], ["스퀴즈 + 200일선 위", ["squeeze","a200"]], ["급락 중 (피할 코인)", ["severe"]]];
const PRESETS = [["정배열 + 성장 체질", ["align","growth"]], ["매수 구간 + 상승 추세", ["buyzone","up"]], ["저PER + 고ROE", ["perlo","roehi"]],
  ["안전형 (부채 낮음·순현금)", ["debtlo","netcash"]], ["이익 급증 + 매출 고성장", ["nihi","revhi"]], ["급락 중 (피할 종목)", ["severe"]],
  ["배당 귀족 + 배당 안전", ["divgrow","divsafe"]], ["퀄리티 우량 + 매수 구간", ["quality","buyzone"]], ["저평가 우량 + 안전마진", ["cheapq","mos30"]],
  ["모든 관점 추천", ["allgrp"]], ["성장 가속 + 상승 추세", ["accel","up"]], ["과매도권 + 퀄리티", ["rsilo","quality"]], ["배당 함정 (피할 종목)", ["divtrap"]]];
const presets = () => dom() === "coin" ? PRESETS_COIN : PRESETS;
function tagResults(all){
  return all.filter(s => st.tags.every(id => tagsOf(s).some(t => t.id === id)))
    .sort((a, b) => b.score - a.score || rankKey(b) - rankKey(a));
}
function viewTags(){
  const v = inv(), all = v.stocks.filter(s => s.market === st.market);
  const cat = {};
  all.forEach(s => tagsOf(s).forEach(t => { (cat[t.id] ||= {k: t.k, n: 0, p: t.p}).n++; }));
  const group = (k, title) => {
    const ids = Object.keys(cat).filter(id => cat[id].k === k && TAGNAME[id]).sort((a, b) => cat[b].p - cat[a].p || cat[b].n - cat[a].n);
    return ids.length ? `<div class="tgroup"><div class="tg-h">${title}</div><div class="tgrid">${ids.map(id =>
      `<button class="tb ${k}${st.tags.includes(id) ? " on" : ""}" data-tagsel="${id}" title="${esc(TAGDESC[id] || "")}">${esc(TAGNAME[id])} <b>${cat[id].n}</b></button>`).join("")}</div></div>` : "";
  };
  const res = st.tags.length ? tagResults(all) : [];
  return `${segHtml(true)}
  <p class="lead-t">태그를 여러 개 고르면 <b>모두</b> 가진 ${dom() === "coin" ? "코인" : "종목"}만 나와요.</p>
  ${st.tags.length ? `<div class="selbar">${st.tags.map(id => `<button class="tb ${(cat[id] || {k:"neu"}).k} on" data-tagsel="${id}">${esc(TAGNAME[id] || id)} ✕</button>`).join("")}<button class="chip" data-tagclear="1">모두 해제</button></div>`
    : `<div class="tg-h">자주 쓰는 조합</div><div class="presets">${presets().map(([t, ids], i) => `<button data-preset="${i}">${esc(t)}</button>`).join("")}</div>`}
  ${st.tags.length ? `<div class="cnt">${res.length}개<small>점수 높은 순</small></div>` + (res.length ? cutTo(res).map(s => rowHtml(s)).join("") + moreBtn(res.length).replaceAll("위", "번째") : `<div class="empty">이 태그를 모두 가진 종목이 없어요. 태그를 하나 빼 보세요.</div>`) : ""}
  ${group("pos", "긍정")}${group("neg", "주의")}${group("neu", "참고")}
  <details class="excl" style="margin-top:16px"><summary>태그 기준 보기</summary><ul style="padding-left:18px">${Object.keys(TAGDESC).map(id => `<li><b>${esc(TAGNAME[id])}</b>: ${esc(TAGDESC[id])}</li>`).join("")}</ul></details>`;
}

/* ── 관심 / 투자자 / 정보 ── */
/* ══════════ 배당 탭 ══════════ */
const TAX = {us: 0.15, kr: 0.154};   // 배당소득세: 미국 원천징수 15%, 한국 15.4%
const FREQ = {12: "월배당", 4: "분기배당", 2: "반기배당", 1: "연 1회"};
const freqTxt = d => d && d.freq ? (FREQ[d.freq] || `연 ${d.freq}회`) : "";
const dmoney = (v, cur) => cur === "KRW" ? Math.round(v).toLocaleString() + "원" : "$" + Math.round(v).toLocaleString();
const monthsBar = ms => `<div class="mbar">${Array.from({length: 12}, (_, i) => `<i class="${(ms || []).includes(i + 1) ? "on" : ""}">${i + 1}</i>`).join("")}</div>`;
const gradeTag = d => d && d.safe ? `<span class="sg g${d.safe.grade}" title="배당 안전 점수 ${d.safe.score}/100">안전 ${d.safe.grade}</span>` : "";
const divMarket = () => { if(st.market === "coin") setMarket("us"); return st.market; };
const divGroupScore = t => { const i = BY_ID.dividend; const x = i !== undefined ? IDX[i].get(t) : null; return x ? x.score : null; };
const DFILTERS = [["all", "전체"], ["king", "배당 귀족 25년+"], ["up10", "10년+ 연속 증가"], ["hi", "고배당 4%+"], ["safe", "안전 A·B"], ["month", "월·분기 배당"]];
const DSORTS = [["yield", "배당수익률 높은 순"], ["up", "연속 증가 긴 순"], ["cagr", "배당 5년 성장 순"], ["safe", "배당 안전 점수 순"], ["score", "배당 투자자 평균 점수 순"]];
function divList(){
  const mk = divMarket();
  let a = DATA.investors[BY_ID.all].stocks.filter(s => s.market === mk && s.dps && (s.div_yield || 0) > 0);
  const f = st.dfil;
  if(f === "king") a = a.filter(s => s.dps.up >= 25);
  else if(f === "up10") a = a.filter(s => s.dps.up >= 10);
  else if(f === "hi") a = a.filter(s => s.div_yield >= 0.04);
  else if(f === "safe") a = a.filter(s => s.dps.safe && s.dps.safe.score >= 65);
  else if(f === "month") a = a.filter(s => s.dps.freq >= 4);
  const key = {yield: s => s.div_yield, up: s => s.dps.up, cagr: s => s.dps.cagr5 ?? -9, safe: s => s.dps.safe ? s.dps.safe.score : -1, score: s => divGroupScore(s.ticker) ?? -1}[st.dsort];
  return a.sort((x, y) => key(y) - key(x) || y.div_yield - x.div_yield);
}
function divRow(s, i){
  const d = s.dps;
  const facts = [d.cagr5 != null ? `5년 성장 ${sgn(d.cagr5)}/년` : null, d.payout != null ? `성향 ${(d.payout * 100).toFixed(0)}%` : null, d.next ? `다음 배당락 ~${+d.next.slice(5)}월` : null].filter(Boolean).join(" · ");
  const line = [gradeTag(d), d.up >= 3 ? `${d.up}년 연속 증가` : d.cuts ? `<span class="cut">삭감 이력</span>` : "", d.freq ? freqTxt(d) : ""].filter(Boolean).join(" · ");
  return `<div class="drow" data-open="${esc(s.ticker)}">
    <div class="dy"><b>${(s.div_yield * 100).toFixed(1)}<small>%</small></b></div>
    <div class="dm"><div class="nm2">${esc(s.name)}<small>${tk(s) === s.name ? "" : esc(tk(s))}</small></div><p class="a">${line}</p><p>${esc(facts)}</p></div>
    <button class="star ${watch.has(s.ticker) ? "on" : ""}" data-star="${esc(s.ticker)}" aria-label="관심종목" aria-pressed="${watch.has(s.ticker)}">${STAR}</button></div>`;
}
/* 달력·계산기에 쓰는 종목: 관심종목 중 배당주(이 시장), 없으면 지금 정렬의 상위 8개 */
function calcSet(list){
  const mk = divMarket();
  const w = [...watch].map(baseOf).filter(s => s && s.market === mk && s.dps && (s.div_yield || 0) > 0);
  return w.length ? {items: w, label: `관심종목 ${w.length}개`, own: true} : {items: list.slice(0, 8), label: `지금 목록 상위 ${Math.min(8, list.length)}개(예시)`, own: false};
}
function calcOut(items){
  const mk = divMarket(), usd = mk === "us", amt = st.dcalc[mk] ?? (usd ? 10000 : 10000000), cur = usd ? "USD" : "KRW";
  if(!items.length) return "";
  const per = amt / items.length;
  const gross = items.reduce((t, s) => t + per * s.div_yield, 0);
  const net = gross * (1 - TAX[mk]);
  const g = items.reduce((t, s) => t + Math.min(Math.max(s.dps.cagr5 ?? 0, 0), 0.08), 0) / items.length;
  const net10 = net * Math.pow(1 + g, 10);
  const avgY = amt ? gross / amt : 0;
  const safe = items.reduce((t, s) => t + (s.dps.safe ? s.dps.safe.score : 0), 0) / items.length;
  return `<div class="kv3"><div class="stat"><b>${dmoney(net, cur)}</b><span>연 세후 배당</span></div><div class="stat"><b>${dmoney(net / 12, cur)}</b><span>월 평균(세후)</span></div><div class="stat"><b>${(avgY * 100).toFixed(1)}%</b><span>평균 배당수익률</span></div></div>
    <div class="kv3"><div class="stat"><b>${dmoney(gross, cur)}</b><span>연 세전 배당</span></div><div class="stat good"><b>${dmoney(net10, cur)}</b><span>10년 뒤 연 세후<br>(재투자 없이)</span></div><div class="stat"><b>${safe.toFixed(0)}점</b><span>평균 배당 안전</span></div></div>
    <p class="note">${items.length}종목에 똑같이 나눠 투자한다고 가정합니다. 세금은 ${usd ? "미국 원천징수 15%" : "배당소득세 15.4%"}만 반영했고(금융소득종합과세 제외), 10년 뒤 금액은 종목별 5년 배당 성장률(최대 연 8%)을 이어간다고 본 단순 추정입니다. 주가 변동은 포함하지 않습니다.</p>`;
}
function calendarHtml(items){
  const by = Array.from({length: 12}, () => []);
  items.forEach(s => (s.dps.months || []).forEach(m => by[m - 1].push(s)));
  const cell = (list, m) => `<div class="mc ${list.length ? "on" : ""}"><b>${m + 1}월</b>${list.length ? list.slice(0, 3).map(s => `<span data-open="${esc(s.ticker)}">${esc(s.name.length > 6 ? s.name.slice(0, 6) + "…" : s.name)}</span>`).join("") + (list.length > 3 ? `<small>+${list.length - 3}</small>` : "") : `<small>-</small>`}</div>`;
  const miss = by.map((l, i) => l.length ? null : (i + 1) + "월").filter(Boolean);
  return `<div class="mcal">${by.map(cell).join("")}</div><p class="note">${miss.length === 0 ? "✓ 매달 배당이 들어오는 구성이에요." : `배당이 없는 달: ${miss.join(", ")}. 월·분기 배당 종목을 섞으면 빈 달을 채울 수 있어요.`} (달은 배당락일 기준이며 실제 입금은 보통 몇 주 뒤입니다.)</p>`;
}
function viewDiv(){
  const mk = divMarket();
  const all = DATA.investors[BY_ID.all].stocks.filter(s => s.market === mk && s.dps && (s.div_yield || 0) > 0);
  const list = divList();
  const kings = all.filter(s => s.dps.up >= 25).length;
  const med = all.length ? [...all].sort((a, b) => a.div_yield - b.div_yield)[Math.floor(all.length / 2)].div_yield : 0;
  const cs = calcSet(list), usd = mk === "us", amt = st.dcalc[mk] ?? (usd ? 10000 : 10000000);
  const seg = `<div class="bar1"><div class="seg" role="tablist"><button role="tab" data-m="us" aria-selected="${mk === "us"}">미국</button><button role="tab" data-m="kr" aria-selected="${mk === "kr"}">한국</button></div></div>`;
  return `${seg}
  <div class="kv3"><div class="stat"><b>${all.length}</b><span>배당 주는 종목</span></div><div class="stat"><b>${kings}</b><span>25년 넘게 늘린 종목</span></div><div class="stat"><b>${(med * 100).toFixed(1)}%</b><span>중간 배당수익률</span></div></div>
  <div class="tools"><select id="dsort" aria-label="정렬" style="max-width:none;flex:1">${DSORTS.map(([v, t]) => `<option value="${v}" ${st.dsort === v ? "selected" : ""}>${t}</option>`).join("")}</select></div>
  <div class="filters">${DFILTERS.map(([k, t]) => `<button class="chip" data-dfil="${k}" aria-pressed="${st.dfil === k}">${t}</button>`).join("")}</div>
  <p class="note"><b>안전 등급</b>은 이익 대비 배당 성향(30) · 현금흐름 여력(25) · 삭감 이력(20) · 지급 연수(15) · 이익 안정(10)을 합친 100점입니다. A 80점, B 65점, C 50점 이상, D는 그 아래. 수익률이 높아도 D면 배당 함정일 수 있어요.</p>
  <div class="cnt">${list.length}개<small>왼쪽 숫자는 배당수익률</small></div>
  ${list.length ? cutTo(list).map(divRow).join("") + moreBtn(list.length).replaceAll("위", "번째") : `<div class="empty">이 조건에 맞는 배당주가 없어요. 거르기를 바꿔 보세요.</div>`}
  <div class="sec">월별 배당 달력<small>${esc(cs.label)}</small></div>
  <div>${cs.items.length ? calendarHtml(cs.items) : ""}${cs.own ? "" : `<p class="note">종목 오른쪽 별을 눌러 배당주를 담으면 내 종목으로 달력과 계산기가 만들어져요.</p>`}</div>
  <div class="sec">배당 계산기<small>${esc(cs.label)} 균등 투자</small></div>
  <div><label class="calc-in">투자금 <input id="dcalc" inputmode="numeric" value="${Number(amt).toLocaleString()}" aria-label="투자금"><em>${usd ? "달러" : "원"}</em></label>
    <div id="dcalcOut">${calcOut(cs.items)}</div></div>
  <p class="note"><b>참고용 모의 평가</b>이며 투자 권유가 아닙니다. 배당은 회사가 언제든 줄이거나 없앨 수 있습니다.</p>`;
}
function viewWatch(){
  const list = [...watch].map(t => baseOf(t)).filter(Boolean).sort((a,b) => rankKey(b) - rankKey(a));
  return list.length ? `<div class="cnt">${list.length}개<small>종합 순위 점수 순</small></div>` + list.map((s, i) => rowHtml(s, i, false)).join("")
    : `<div class="empty">아직 담은 종목이 없어요. 찾기 화면이나 종목 상세에서 별을 누르면 여기에 모입니다.<br><button class="btn" style="margin-top:16px" data-go="list">종목 찾기</button></div>`;
}
function viewGuide(){
  const v = inv(), C = dom() === "coin";
  return `${segHtml()}
  ${profileCard(v)}
  ${groupsNow().map(g => `<div class="gh-t"><span class="gtag g-${g}">${esc(DATA.groups[g].name)}</span><small>${esc(DATA.investors[BY_ID[g]].tagline)}</small></div>
    ${members(g).map(x => `<button class="icard" data-inv="${BY_ID[x.id]}" aria-pressed="${x.id===v.id}">${pf(x, 54)}<span><b>${esc(x.name)}</b><small>${esc(x.profile.role)}</small></span></button>`).join("")}`).join("")}
  ${isCons(v) ? "" : `<div class="sec">점수는 이렇게 매겨요<small>${esc(v.name)} · 100점 만점</small></div>
  <div class="card">${(v.rubric || []).map(([name, max]) => `<div class="pts-row"><span>${esc(name)}</span><b>${max}점</b></div>`).join("")}
    <p class="note">${C ? "거래대금이 작은 코인은 점수를 최대 15% 깎습니다(체결·유동성 위험). 점수와 별개로 '신호 충족' 여부가 매수 신호 등급을 정합니다." : "금융업 등 일부 종목은 해당 없는 항목을 빼고 나머지 점수를 100점으로 환산합니다."}</p></div>`}
  <div class="sec">${C ? "진입가 · 목표가 · 손절가는요?" : "매수가 · 매도가 · 손절가는요?"}</div>
  <div class="card"><ol class="steps">${(v.price_rules||[]).map(p => `<li>${esc(p)}</li>`).join("")}</ol>
    <p class="note">${C ? "코인은 재무제표가 없어 가격 전략을 ATR(평균 변동폭)로 계산합니다. 가격 흐름은 '버틸 수 있나'를 점검하는 용도로 따로 보여줍니다." : "가격 전략은 차트가 아니라 재무제표로 추정한 내재가치에서 계산합니다. 주가 흐름은 '버틸 수 있나'를 점검하는 용도로 따로 보여줍니다."}</p></div>`;
}
function viewAbout(){
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) && !standalone;
  return `<div class="menu"><button data-go="guide"><b>투자 거장 소개</b><small>누가 어떤 기준으로 보는지</small></button></div>
  <div class="card"><h3>색과 말의 뜻</h3><div class="key"><div><b class="up">빨강</b><span>매수 후보, 오름</span></div><div><b class="dn">파랑</b><span>주의할 점, 내림</span></div><div><b>살 만한 값</b><span>매수 후보이고 지금 값이 매수가보다 낮아요</span></div><div><b>싸지만 추천 아님</b><span>값은 매수가보다 낮지만 매수 후보는 아니에요</span></div><div><b>비쌈</b><span>지금 값이 추정 적정가를 넘었어요</span></div></div></div>
  <div class="card"><h3>앱으로 설치</h3>
    ${standalone ? `<p class="disc" style="margin:0">이미 앱으로 실행 중입니다. ✓</p>` : `
    <p class="disc" style="margin:0 0 12px">홈 화면에 추가하면 앱처럼 열리고, 인터넷이 끊겨도 마지막 화면을 볼 수 있어요.</p>
    <button class="btn" id="installBtn" ${deferred ? "" : "hidden"}>앱으로 설치하기</button>
    ${ios ? `<div class="hint">Safari 하단의 공유 버튼 → "홈 화면에 추가"를 눌러 주세요.</div>` : (!deferred ? `<div class="hint">브라우저 메뉴(⋮)에서 "앱 설치" 또는 "홈 화면에 추가"를 선택하세요.</div>` : "")}`}
  </div>
  <div class="card"><h3>어떻게 순위를 정하나요?</h3><p class="disc" style="margin:0 0 8px">${DATA.investors.filter(x => !isCons(x) && x.domain === "stock").length}명의 투자자(재무로 판단하는 현인 15명 + 배당 투자자 5명 + 일봉 차트로 판단하는 차트 현인 5명)가 각자의 기준으로 종목을 채점합니다. 종합 순위는 투자자마다 시장별 1~10위에 10~1점을 주고 합산한 점수로 정하며(여러 명이 높게 1순위로 꼽을수록 위), 아래 두 가지 보정을 더합니다. 홈에는 매수 후보, 관찰, 급락 중 순서로 묶어 전 종목을 보여줍니다.</p>
    <ol class="steps"><li><b>성장 체질</b>: 매출 성장과 산업 성장이 멈춘 '가치 함정'은 등급을 낮춥니다.</li><li><b>주가 추세</b>: 싸 보여도 계속 떨어지는 종목(떨어지는 칼날)은 등급과 순위를 낮추고, 급락 중인 종목은 맨 뒤로 보냅니다.</li></ol>
    <p class="disc" style="margin:10px 0 0"><b>이평선 정배열</b>은 4·12·24·40주 이동평균(약 20·60·120·200일선)이 위에서부터 차례로 쌓이고 주가가 그 위에 있는 종목에 붙는 표시입니다. 순위에는 반영하지 않고 참고용으로만 보여줍니다.</p></div>
  <div class="card"><h3>업데이트 내용</h3>
    <p class="disc" style="margin:0 0 6px"><b>2026.12.28 · 가격 계산을 더 믿을 만하게</b></p>
    <ul class="steps" style="margin:0 0 14px"><li>같은 업종의 중간값과 비교해 싼지 비싼지 알려줍니다.</li><li>값이 싸도 매수 후보가 아니면 "값은 싸지만 추천 아님"으로 적습니다.</li><li>종합 가격은 평균 대신 가운데 값을 써서, 한 명의 극단적인 값에 끌려가지 않습니다.</li><li>거장들의 적정가 범위를 보여주고, 크게 갈리면 "가격 신뢰 낮음"을 붙입니다.</li><li>이익이 갑자기 뛴 회사는 성장주 적정가를 낮춰 잡습니다.</li></ul>
    <p class="disc" style="margin:0 0 6px"><b>2026.12.28 · 전 종목 순위와 새 화면</b></p>
    <ul class="steps" style="margin:0 0 14px"><li>종목 목록을 세 배로 늘렸습니다. 하루쯤에 걸쳐 차례로 채워집니다.</li><li>투자자나 이론을 고르면 무엇을 중시했는지부터 보여줍니다.</li><li>첫 화면에 5개만 보이던 것을 전 종목 순위로 바꿨습니다. 매수 후보, 관찰, 급락 중 순서입니다.</li><li>종목마다 고른 거장의 이름을 적고, 상세 화면에는 25명이 각각 어떻게 봤는지 한 판으로 보여줍니다.</li></ul>
    <p class="disc" style="margin:0 0 6px"><b>2026.10.21 · 배당 탭이 생겼어요</b></p>
    <ul class="steps" style="margin:0 0 14px"><li><b>배당 탭</b>: 배당 지급 종목만 모아 배당수익률·연속 증가·5년 성장·안전 점수 순으로 정렬하고, 배당 귀족·10년+ 증가·고배당·안전 A/B·월분기 배당으로 걸러 봅니다.</li>
    <li><b>배당 안전 등급 A~D</b>: 이익 대비 배당 성향, 현금흐름 여력, 삭감 이력, 지급 연수, 이익 안정을 100점으로 매겨요. 수익률이 높아도 D면 배당 함정일 수 있습니다.</li>
    <li><b>월별 배당 달력 · 배당 계산기</b>: 관심종목(없으면 상위 8개)이 어느 달에 배당을 주는지 달력으로, 투자금을 넣으면 연·월 세후 배당과 10년 뒤 추정치를 보여줍니다.</li>
    <li>종목 상세의 '배당 이력'에 지급 주기, 배당락 월, 다음 배당락 추정, 3년 전 매수가 기준 배당률, 안전 점검, '내가 넣으면?'이 생겼어요.</li></ul>
    <p class="disc" style="margin:0 0 6px"><b>2026.10.17 · 순위 변동 · 지난 추천 성적표 · 진짜 배당 이력</b></p>
    <ul class="steps" style="margin:0 0 14px"><li><b>순위 변동</b>: 종합 순위가 어제보다 오르면 ▲, 내리면 ▼, 새로 순위권에 들어오면 NEW로 카드에 표시합니다. 기록이 쌓이는 반나절~하루 뒤부터 보여요.</li>
    <li><b>지난 추천 성적표</b>: 홈에서 어제 · 1주 전 · 1개월 전의 종합 1~5위를 그때 샀다면 지금까지 수익률이 얼마인지, 시장 중간값과 비교해 보여줍니다. 지금부터 기록을 쌓기 시작해서 하루, 일주일, 한 달이 지나야 각각 나타납니다.</li>
    <li><b>진짜 배당 이력</b>: 주당 배당 전체 이력으로 연속 지급·연속 증가 연수, 5년 성장률, 삭감 이력을 계산합니다. 종목 상세에 '배당 이력'이 생겼고, 배당 투자자 5인의 채점에도 반영돼요.</li></ul>
    <p class="disc" style="margin:0 0 6px"><b>2026.10.17 · 배당성장 투자자 5인이 추가됐어요</b></p>
    <ul class="steps" style="margin:0 0 14px"><li>배당이 높기만 한 종목이 아니라 <b>배당을 안전하게 주고 늘려 가는 기업</b>을 보는 투자자들입니다: 로웰 밀러(배당 성장) · 제러미 시겔(배당 재투자) · 조슈아 피터스(수익률+성장) · 제럴딘 와이스(수익률로 싼 때 판단) · 데이비드 드레먼(외면받는 우량 배당주).</li>
    <li>배당성장·성장 여부, 배당 성향(이익 대비), 잉여현금흐름으로 배당을 감당하는지, 배당 삭감 이력, 수익률이 지나치게 높은 함정 여부를 채점합니다.</li>
    <li>배당을 지급하지 않는 종목은 이 5인의 평가 대상이 아닙니다. 종합 순위는 이들의 순위 점수도 똑같은 비중으로 더해, 투자자는 총 25명이 됐습니다. '배당성장' 탭에서 진영 종합도 볼 수 있어요.</li>
    <li>배당 투자자 평가에 주당 배당 이력(최대 30년)을 쓰도록 바꿨습니다: 연속 지급·연속 증가 연수, 5년 성장률, 삭감 이력, 최근 1년 배당수익률. 종목 상세의 '배당 이력'과 '배당 귀족'(25년 연속 증가)·'배당 N년 연속 증가' 태그로 볼 수 있어요.</li></ul>
    <p class="disc" style="margin:0 0 6px"><b>2026.10.11 · 종합 순위가 '순위 점수제'로 바뀌었어요</b></p>
    <ul class="steps" style="margin:0 0 8px"><li><b>이전</b>: "몇 명이 매수 후보로 꼽았나"(추천 비율)가 순위를 좌우해서, 여러 명이 겨우 통과시킨 종목이 소수가 강하게 1등으로 꼽은 종목보다 위에 올랐습니다.</li>
    <li><b>지금</b>: 투자자(코인은 매매이론)마다 자기 점수로 시장별 1~10위를 뽑고 1등 10점, 2등 9점 … 10등 1점을 줘서 모두 더합니다. 여러 명이 높은 순위로 꼽을수록 위로 올라갑니다.</li>
    <li>모든 투자자가 같은 점수표를 쓰므로 영향력은 같고, 점수가 같을 때만 추천 비율·평균 점수·성장 체질 순으로 앞섭니다. 떨어지는 칼날·급락 종목은 감점합니다.</li>
    <li>종합과 진영별 종합, 코인 탭에 모두 적용됩니다. '추천 N/N명' 표시와 매수 후보 등급은 그대로입니다.</li></ul></div>
  ${BY_ID.call !== undefined ? `<div class="card"><h3>코인은 어떻게 평가하나요?</h3>
    <p class="disc" style="margin:0 0 8px">코인은 재무제표가 없어서 <b>차트 매매이론 15개</b>(추세추종 5·돌파·변동성 5·눌림·역추세 5)가 각자의 규칙으로 채점합니다. 터틀, 와인스타인, 미너비니, 다우, 일목균형표, 래리 윌리엄스, 리버모어, 다바스, 오닐, 볼린저, 코너스, 그랜빌, 와일더, 아펠, 엘더의 공개된 규칙을 단순화한 모의 평가입니다.</p>
    <p class="disc" style="margin:0 0 8px">종합 순위는 이론마다 1~10위에 10~1점을 주고 합산해 정하며, 하락 추세(떨어지는 칼날)·급락 중 코인은 등급과 순위를 낮춥니다. 진입·목표·손절가는 ATR(평균 변동폭) 기준입니다.</p>
    <p class="disc" style="margin:0">시세는 <b>업비트 공개 시세</b>(원화마켓 거래대금 상위 ${DATA.coin_count ?? ""}개, 일봉 최대 600일)이고, <b>매시간</b> 주식과 함께 갱신되고, 업비트 4시간 봉이 마감되는 시각(01·05·09·13·17·21시)에도 반드시 갱신됩니다. 마지막 코인 갱신: ${esc(DATA.coin_fetched || "-")}. 코인은 24시간 거래되고 변동성이 매우 커 원금을 크게 잃을 수 있습니다.</p></div>` : ""}
  <div class="card"><h3>QR 코드 · 사이트 링크</h3>
    <div class="share"><img src="qr.png" alt="사이트로 연결되는 QR 코드" width="150" height="150">
      <div><div class="sub" style="margin-bottom:4px">폰 카메라로 찍으면 바로 열려요</div>
        <a class="url" href="${SITE_URL}" target="_blank" rel="noopener">${SITE_URL.replace("https://", "")}</a>
        <div class="btns"><button class="chip" data-copy="1">링크 복사</button><button class="chip" data-share="1">공유하기</button><a class="chip" href="qr.png" download="legend-picks-qr.png">QR 저장</a></div></div></div>
    <p class="note">친구에게 이 QR을 보여주거나 링크를 보내면 같은 앱을 바로 열 수 있어요. 열린 뒤 홈 화면에 추가하면 앱처럼 쓸 수 있습니다.</p></div>
  <div class="card"><h3>화면 모드</h3><div class="legend-chips">${THEMES.map(([k, t]) => `<button class="chip" data-theme-set="${k}" aria-pressed="${themeMode === k}">${t}</button>`).join("")}</div></div>
  <div class="card"><h3>데이터와 방법</h3><p class="disc" style="margin:0 0 8px">Yahoo Finance(yfinance) 연간 재무제표(최근 약 4년)와 최근 5년 주간 주가를 씁니다. 값은 장이 열려 있는 동안 매시간, 재무와 배당은 종목마다 한 달에 한 번쯤 새로 받습니다.</p>
    <p class="disc" style="margin:0 0 8px"><b>시세·평가 기준 시각</b>: ${esc(DATA.fetched)} (한국시간, ${esc(fresh().rel)}). 이 시각의 값으로 점수·가격 전략·태그를 다시 계산했어요. 장중에는 실시간 가격과 다를 수 있습니다.</p>
    <p class="disc" style="margin:0 0 8px"><b>재무제표 기준</b>: 대부분 ${DATA.fy}년 결산을 포함한 최근 연간 재무입니다. 새 결산이 나오면 데이터 제공처에 반영되는 시점부터 바뀌어요.</p>
    <p class="disc" style="margin:0">내재가치는 최근 3년 평균 잉여현금흐름(금융업은 순이익)을 할인율 10%·최대 8% 성장·영구성장 3%로 계산한 보수적 추정치이고, 성장주 투자자는 이익 성장률을 반영한 5년 뒤 가치를 씁니다(최근 이익이 4년 평균의 2배를 넘으면 둘의 중간 이익으로 계산). 일부 종목은 데이터가 비어 평가에서 제외됩니다. 투자자 소개는 공개된 정보를 요약한 것이며 사진은 Wikimedia Commons의 자유 이용 사진입니다.</p></div>
  <div class="card"><h3>꼭 읽어주세요</h3><p class="disc" style="margin:0"><b>참고용 모의 평가입니다.</b> 이 앱은 투자 거장들이 공개적으로 밝힌 원칙을 수치로 옮긴 것으로, 해당 투자자 본인의 판단이 아니며 투자 권유나 투자 자문이 아닙니다. 제시된 매수가·매도가·손절가도 재무 기반 추정치일 뿐 수익을 보장하지 않습니다. 투자 판단과 그 결과에 대한 책임은 본인에게 있습니다.</p></div>`;
}

/* ── 상세 시트 ── */
/* 분할 매수 계획: 한 번에 사지 않고 3번에 나눠, 떨어져도 버틸 수 있게 한다 */
function trancheHtml(s, L){
  const coin = L.kind === "coin";
  const c = s.currency, p1 = L.buy, p2 = coin ? L.buy - L.atr : L.buy * 0.92, p3 = coin ? L.buy - 2 * L.atr : L.buy * 0.85;
  const avg = (p1 + p2 + p3) / 3, stopAvg = coin ? L.stop : avg * (1 - L.stop_pct);
  const now = L.status === "buy", ref = now && !coin && rankGroup(s) !== 0;
  const down = s.trend === "down";
  return `<div class="plan"><div class="plan-t">분할 ${coin ? "진입" : "매수"} 계획 <span class="sub">3번에 나눠서 ${coin ? "들어가요" : "사요"}</span></div>
    <div class="tr3">
      <div class="t"><span>1차 · 1/3</span><b>${priceS(p1,c)}</b><small>${ref ? "추천은 아니라 참고용" : now ? "지금 가능한 가격" : "이 가격까지 기다리기"}</small></div>
      <div class="t"><span>2차 · 1/3</span><b>${priceS(p2,c)}</b><small>${coin ? "1ATR 더 눌렸거나, 추세가 확인되면" : "더 빠지거나, 추세가 돌아서면(40주선 회복)"}</small></div>
      <div class="t"><span>3차 · 1/3</span><b>${priceS(p3,c)}</b><small>${coin ? "추세 훼손 신호가 없을 때만" : "재무 손절 신호가 없을 때만"}</small></div>
    </div>
    <p class="note">3번 모두 ${coin ? "들어가면" : "사면"} 평균단가는 약 ${price(avg,c)}, 손절은 ${coin ? "처음 정한 손절가인" : `평균단가의 -${Math.round(L.stop_pct*100)}%인`} ${price(stopAvg,c)}입니다. 현재가가 이미 더 낮다면 현재가를 기준으로 같은 방식으로 나눠 ${coin ? "들어가세요" : "사세요"}.${down ? ` <b>지금은 하락 추세라 1차도 절반만 ${coin ? "들어가는" : "사는"} 편이 마음 편합니다.</b>` : ""}</p></div>`;
}
function stratHtml(s, v){
  const L = s.levels, c = s.currency, si = statusInfo(s), coin = L && L.kind === "coin";
  if(!L) return `<p class="status">${esc(si.long)}</p>${ctxHtml(s)}`;
  const lowQ = !isCons(v) && !coin && s.quality < 65 ? `<p class="note" style="color:var(--wait)">※ 기업 질 점수가 낮아 ${esc(v.name)} 기준으로는 매수 대상이 아닙니다. 가격 전략은 참고용입니다.</p>` : "";
  const how = coin ? (isCons(v) ? "신호를 낸 이론들이 제시한 가격의 평균입니다" : `진입가는 이론의 신호 가격, 손절가는 진입가 아래 ${(L.stop_pct*100).toFixed(1)}%(ATR 기준), 목표가는 위험의 ${(L.rr || 0).toFixed(1)}배입니다`)
    : (L.est ? "적정가를 낸 투자자가 없어 업종 중간값으로 추정했습니다" : isCons(v) ? "추천한 투자자들이 제시한 가격의 가운데 값입니다(추천이 없으면 전원의 가운데 값)" : `매수가 = 적정가 − 안전마진 ${Math.round(L.req_mos*100)}% · 매도가 = 적정가 · 손절가 = 진입가의 -${Math.round(L.stop_pct*100)}%`);
  return `${lvHtml(s, true)}<p class="status ${si.k === "buy" && rankGroup(s) !== 0 ? "" : si.k}">${esc(si.long)}</p>
    ${L.est ? `<p class="note"><b>업종 기준 추정</b> 재무로 적정가를 낸 거장이 없어, 같은 업종 중간값을 적용해 계산한 가격입니다.</p>` : ""}${ctxHtml(s)}
    ${fold("plan", coin ? "분할 진입 계획 · 기대수익" : "분할 매수 계획 · 기대수익", `<div class="kv3">
      <div class="stat"><b>${sgn(L.upside)}</b><span>${coin ? "목표까지 기대수익" : "진입 후 기대수익"}</span></div>
      <div class="stat"><b>1 : ${L.rr.toFixed(1)}</b><span>손익비</span></div>
      <div class="stat"><b>${coin ? pct(L.atr_pct) : Math.round(L.req_mos*100) + "%"}</b><span>${coin ? "하루 변동폭(ATR)" : "요구 안전마진"}</span></div>
    </div>
    <p class="note">${how}.</p>${lowQ}
    ${trancheHtml(s, L)}`, coin ? `ATR ${pct(L.atr_pct)}` : `적정가 ${price(L.fair, c)}`)}`;
}
/* 5년 주가 흐름: 사람이 이 종목을 들고 어떤 시간을 보냈을지 보여준다 */
function chartSvg(t, L, cur){
  const sp = chartOf(t);
  if(!sp || sp.length < 10) return "";
  const W = 390, H = 186, x1 = 370, lo0 = Math.min(...sp), hi0 = Math.max(...sp);
  const nm = L && L.kind === "coin" ? ["진입", "목표", "손절"] : ["매수", "매도", "손절"];
  const lines = L ? [[nm[0], L.buy], [nm[1], L.sell], [nm[2], L.stop]].filter(([, v]) => v > lo0 * 0.55 && v < hi0 * 1.35) : [];
  let lo = Math.min(lo0, ...lines.map(l => l[1])), hi = Math.max(hi0, ...lines.map(l => l[1]));
  const pad = (hi - lo) * 0.07 || 1; lo -= pad; hi += pad;
  const X = i => x1 * i / (sp.length - 1), Y = v => 32 + (H - 36) * (1 - (v - lo) / (hi - lo)), n = v => v.toFixed(1);
  const path = sp.map((v, i) => (i ? "L" : "M") + n(X(i)) + " " + n(Y(v))).join(""), last = sp[sp.length - 1];
  const col = last >= sp[0] ? "var(--red)" : "var(--blue)";
  // 가격선 이름표: 왼쪽에 두되 그래프 앞부분과 겹치면 오른쪽으로, 서로 겹치면 아래로 민다
  let used = [];
  const hl = lines.sort((a, b) => b[1] - a[1]).map(([k, v]) => {
    const y = Y(v), near = (a, b) => sp.slice(a, b).some(q => { const d = y - 6 - Y(q); return d > -14 && d < 14; }), k3 = Math.floor(sp.length * 0.34);
    const right = near(0, k3) && !near(sp.length - k3, sp.length);
    let ty = y - 5; if(used.some(u => Math.abs(u - ty) < 13)) ty = y + 14; used.push(ty);
    return [`<line x1="0" x2="${W}" y1="${n(y)}" y2="${n(y)}" style="stroke:var(--ink)" stroke-dasharray="2 4"/>`, `<text class="hl" x="${right ? W - 20 : 20}" y="${n(ty)}" ${right ? 'text-anchor="end"' : ""}>${k} ${priceS(v, cur)}</text>`];
  });
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" role="img" aria-label="최근 가격 흐름"><text x="20" y="13">${String(t).startsWith("KRW-") ? "지난 20개월" : "지난 5년"} <tspan style="fill:${col}">${sgn(last / sp[0] - 1)}</tspan></text>${hl.map(h => h[0]).join("")}
    <path d="${path}" fill="none" style="stroke:${col}" stroke-width="2.2" stroke-linejoin="round"/><circle cx="${x1}" cy="${n(Y(last))}" r="4.5" style="fill:${col}"/>${hl.map(h => h[1]).join("")}</svg>`;
}
function painHtml(s){
  const p = DATA.px[s.ticker];
  if(!p) return "";
  const C = isCoin(s);
  const pain = s.pain ?? 0;
  const lvl = pain < 25 ? ["낮음","ok"] : pain < 50 ? ["보통","mid"] : pain < 75 ? ["높음","high"] : ["매우 높음","max"];
  const why = C ? ((p.ret_1y ?? 0) < -0.3 ? "코인은 한 번 크게 빠지면 회복에 오래 걸리는 경우가 많아요. 추세가 돌아선 뒤에 들어가는 편이 안전합니다." : "")
    : (s.ni_yoy != null && s.ni_yoy < 0 && (p.ret_1y ?? 0) < -0.1) ? "주가가 빠지는 동안 이익도 줄었습니다. 하락 이유가 재무에 있을 수 있어요(가치 함정 주의)."
            : ((p.ret_1y ?? 0) < -0.15 && (s.ni_yoy == null || s.ni_yoy >= 0)) ? "이익은 줄지 않았는데 주가만 빠졌습니다. 시장의 불안 심리 때문일 수 있어요."
            : "";
  const span = C ? "약 20개월" : "5년";
  const wait = p.cur_uw > 8 ? ` 지금도 ${span} 내 최고가 아래에서 ${months(p.cur_uw)}개월째 머무는 중입니다.` : "";
  return `<div>
    <div class="line" style="margin:2px 0 6px">${trendPill(s)}${alignPill(s)}${s.knife ? `<span class="sub">${C ? "1년" : "3년"} 고점 대비 ${sgn(p.dd_3y)}</span>` : ""}</div>
    ${s.align ? `<p class="note" style="margin:0 0 6px"><b>이평선 정배열</b>: ${C ? "20·60·120·200일 이동평균" : "4주·12주·24주·40주 이동평균(약 20·60·120·200일선)"}이 위에서부터 차례로 쌓여 있고 ${C ? "가격이" : "주가가"} 그 위에 있어, 상승 추세가 이어지는 모양입니다.</p>` : ""}
    <div class="kv4">
      <div class="stat ${p.ret_1y<0?"bad":"good"}"><b>${sgn(p.ret_1y)}</b><span>1년 수익률</span></div>
      <div class="stat ${p.dd_3y<-0.3?"bad":""}"><b>${sgn(p.dd_3y)}</b><span>${C ? "1년" : "3년"} 고점 대비</span></div>
      <div class="stat"><b>${sgn(p.max_dd)}</b><span>${C ? "최대 낙폭" : "5년 최대 낙폭"}</span></div>
      <div class="stat"><b>${months(p.longest_uw)}개월</b><span>고점 회복 최장</span></div>
    </div>
    <div class="gauge"><div class="gl"><b>버티기 난이도 <em class="pn-${lvl[1]}">${lvl[0]}</em></b><span>${pain}/100</span></div><div class="bar"><i class="pn-${lvl[1]}" data-w="${pain}"></i></div></div>
    <p class="note">지난 ${span} 동안 이 ${C ? "코인은" : "종목은"} 최대 ${sgn(p.max_dd)}까지 빠졌고, 한 번 빠진 뒤 이전 고점을 되찾기까지 최장 ${months(p.longest_uw)}개월이 걸렸습니다.${wait} ${why}</p>
    ${s.knife ? `<div class="warn" style="margin:10px 0 0"><b>떨어지는 칼날 주의</b>${C ? "단기 신호가 있어도 장기 추세가 아직 아래를 향합니다. 반등이 짧게 끝나기 쉬워요. 한 번에 들어가지 말고 분할 진입 계획대로 나눠서, 추세가 돌아선 뒤에 비중을 늘리세요."
      : "재무상 싸 보여도 추세가 아직 아래를 향합니다. 저평가가 4~5년 이어져도 사람이 버티기는 쉽지 않아요. 한 번에 사지 말고 분할 매수 계획대로 나눠서, 추세가 돌아선 뒤에 비중을 늘리세요."}</div>` : ""}
  </div>`;
}
function growthHtml(s){
  if(s.gh == null) return "";
  const lab = {growth:["성장 체질","ok"], mature:["성숙·안정","mid"], slow:["성장 둔화 우려","high"], unknown:["미분류","mid"]}[s.struct];
  return `<div>
    <h4><em class="pn-${lab[1]}">${lab[0]}</em> <span class="sub">${s.gh}/100</span></h4>
    <div class="kv3"><div class="stat"><b>${pct(s.rev_cagr)}</b><span>매출 연평균</span></div><div class="stat"><b>${pct(s.rev_yoy)}</b><span>최근 매출 성장</span></div><div class="stat ${s.ni_yoy<0?"bad":""}"><b>${pct(s.ni_yoy)}</b><span>최근 이익 성장</span></div></div>
    <p class="note">${esc(s.industry || "")} 산업의 평균 성장까지 합쳐 계산합니다. 점수가 낮으면 '싸 보이지만 성장이 멈춘 업종(가치 함정)'일 수 있어 추천 등급을 낮춥니다.</p></div>`;
}
function divHtml(s){
  const d = s.dps;
  if(!d) return "";
  const mx = Math.max(...d.hist.map(x => x[1]));
  const bars = d.hist.map(([y, v]) => `<div class="db"><i style="height:${Math.max(4, v / mx * 68)}px"></i><small>${String(y).slice(2)}</small></div>`).join("");
  const mk = s.market === "kr" ? "kr" : "us", usd = mk === "us", ex = usd ? 10000 : 10000000, net = ex * (s.div_yield || 0) * (1 - TAX[mk]);
  const sf = d.safe;
  const why = [];
  if(d.payout != null) why.push(`이익의 ${(d.payout * 100).toFixed(0)}%를 배당${d.payout > 1 ? " (이익보다 많이 줌)" : d.payout <= 0.6 ? " ✓" : ""}`);
  if(d.payfcf != null) why.push(`잉여현금흐름의 ${(d.payfcf * 100).toFixed(0)}%를 배당${d.payfcf > 1 ? " (현금보다 많이 줌)" : d.payfcf <= 0.75 ? " ✓" : ""}`);
  why.push(d.cuts ? `최근 10년 안에 25% 넘게 줄인 해가 ${d.cuts}번` : "최근 10년 삭감 없음 ✓");
  why.push(`${d.paid}년 연속 지급`);
  return `<div>${sf ? `<h4><span class="sg g${sf.grade}">안전 ${sf.grade} · ${sf.score}점</span></h4>` : ""}
    <div class="kv3"><div class="stat"><b>${s.div_yield != null ? pct(s.div_yield) : "-"}</b><span>배당수익률(최근 1년)</span></div><div class="stat ${d.up >= 5 ? "good" : ""}"><b>${d.up}년</b><span>연속 증가</span></div><div class="stat"><b>${pct(d.cagr5)}</b><span>배당 5년 성장률</span></div></div>
    <div class="kv3"><div class="stat"><b>${d.yoc3 != null ? pct(d.yoc3) : "-"}</b><span>3년 전 매수가 기준<br>지금 배당률</span></div><div class="stat"><b>${d.ttm != null ? price(d.ttm, s.currency) : "-"}</b><span>최근 1년 주당 배당</span></div><div class="stat"><b>${freqTxt(d) || "-"}</b><span>지급 주기</span></div></div>
    <div class="dbars">${bars}</div>
    <div class="sec-t" style="margin-top:12px">배당락 월 <span class="sub">${d.last ? `최근 ${d.last[0]} · 주당 ${price(d.last[1], s.currency)}` : ""}${d.next ? ` · 다음 ~${+d.next.slice(5)}월(추정)` : ""}</span></div>
    ${monthsBar(d.months)}
    <div class="sec-t" style="margin-top:12px">배당 안전 점검</div>
    <ul class="why">${why.map(x => `<li>${x}</li>`).join("")}</ul>
    <div class="sec-t" style="margin-top:12px">내가 넣으면?</div>
    <p class="disc" style="margin:0">${dmoney(ex, s.currency)}를 이 종목에 넣으면 <b>연 세후 약 ${dmoney(net, s.currency)}</b>(월 약 ${dmoney(net / 12, s.currency)}), 세금은 ${usd ? "미국 원천징수 15%" : "배당소득세 15.4%"}만 반영했어요. 여러 종목 계산은 <button data-go="div" style="text-decoration:underline">배당 탭</button>의 계산기에서.</p>
    <p class="note">연도별 주당 배당 합계(최근 10년). '연속 증가'는 전년보다 0.5% 넘게 늘어난 해가 이어진 기간이라, 거의 같은 금액을 유지하면 끊긴 것으로 봅니다. 배당락 월은 최근 1년의 배당락일 기준이며 입금은 보통 몇 주 뒤입니다.</p></div>`;
}
function votesHtml(s){
  return s.votes.map(x => {
    const idx = BY_ID[x.id], iv = DATA.investors[idx];
    return `<div class="vote" data-sinv="${idx}">${pf(iv, 36)}
      <div><b>${esc(x.name)}</b><small>${esc(DATA.groups[x.group].name)}</small><div class="vb"><i style="width:${x.score}%;background:${TONE_COLOR[x.tone]}"></i></div></div>
      <div class="r"><span class="t-${x.tone}">${esc(x.verdict.replace("훌륭한 기업 · ", ""))}</span><div>${x.score}점</div></div></div>`;
  }).join("");
}
/* 거장 25명(코인은 이론 15개)이 각각 어떻게 봤는지 한 판으로. 누르면 그 사람 기준의 상세로 바뀐다 */
function voteGrid(t){
  const b = baseOf(t), C = isCoin(b), by = new Map(b.votes.map(x => [x.id, x])), all = C ? BY_ID.call : BY_ID.all;
  const v = sinv(), who = isCons(v) ? "" : v.name;
  return `<div class="h"><span>${C ? `이론 ${b.total}개 중 ${b.count}개가 신호` : `${b.total}명 중 ${b.count}명이 골랐어요`}</span>${st.sheetInv === all ? `<small>이름을 누르면 그 기준으로</small>` : `<button data-sinv="${all}">종합으로</button>`}</div>
  <div class="vg">${(C ? GROUPS_COIN : GROUPS_STOCK).map(g => `<div class="vg-r"><small>${esc(DATA.groups[g].name)}</small><div>${DATA.investors.filter(x => !isCons(x) && x.group === g).map(x => { const y = by.get(x.id);
    return `<button ${y ? `data-sinv="${BY_ID[x.id]}"` : "disabled"} class="v-${y ? y.tone : "na"}" aria-pressed="${x.name === who}">${esc(x.short)}</button>`; }).join("")}</div></div>`).join("")}
  <div class="vg-k"><span><i style="background:var(--red);border-color:var(--red)"></i>${C ? "강력 신호" : "강력 추천"}</span><span><i style="background:var(--red-soft);border-color:var(--red-soft)"></i>${C ? "신호" : "추천"}</span><span><i></i>${C ? "신호 없음" : "안 고름"}</span><span>흐린 이름은 평가 대상 아님</span></div></div>`;
}
function checksHtml(s){
  return s.checks.map(c => {
    const mk = c.ok === null ? `<span class="mk x">–</span>` : c.ok ? `<span class="mk y">✓</span>` : `<span class="mk n">✕</span>`;
    const r = c.max ? c.points / c.max : 0;
    const cls = c.ok === null ? "" : r >= .7 ? "" : r >= .4 ? "m" : "n";
    return `<div class="chk"><div class="h">${mk}${esc(c.name)}<span class="pts">${c.max ? c.points + " / " + c.max : "해당없음"}</span></div>
      ${c.max ? `<div class="bar"><i class="${cls}" data-w="${Math.round(r*100)}"></i></div>` : `<div style="height:8px"></div>`}<div class="d">${esc(c.detail)}</div></div>`;
  }).join("");
}
function sheetHtml(t){
  const v = sinv(), s = IDX[st.sheetInv].get(t), base = baseOf(t), C = isCoin(s);
  const w = s.warnings || [];
  const stats = C ? [[(base.rsi14 ?? 0).toFixed(0), "RSI(14)"], [(base.adx ?? 0).toFixed(0), "ADX(추세 강도)"], [pct(base.atr_pct), "하루 변동폭 ATR"], [Math.round((base.value24 ?? 0) / 1e8).toLocaleString() + "억", "24시간 거래대금"]]
    : [[pct(base.roe), "평균 ROE"], [pct(base.op_margin), "영업이익률"], [base.per ? base.per.toFixed(1)+"배" : "-", "PER"], [sgn(base.mos), "안전마진"]];
  const cls = C ? ["", "", "", ""] : ["", "", "", base.mos>=.15?"good":base.mos<0?"bad":""];
  const k = st.seq.indexOf(t);
  return `<div class="head">${st.seq.length > 1 && k >= 0 ? `<span class="nv"><button data-snav="-1" aria-label="이전 종목" ${k === 0 ? "disabled" : ""}>‹</button><small>${k + 1} / ${st.seq.length}</small><button data-snav="1" aria-label="다음 종목" ${k === st.seq.length - 1 ? "disabled" : ""}>›</button></span>` : ""}<span class="sp"></span>
    <button class="star ${watch.has(t)?"on":""}" data-star="${esc(t)}" aria-label="관심종목" aria-pressed="${watch.has(t)}">${STAR}</button>
    <button class="xbtn" data-close aria-label="닫기">✕</button></div>
  <div class="body">
    <div class="sh-t"><h3>${esc(s.name)}</h3><b>${price(s.price,s.currency)}</b></div>
    <div class="sub">${esc(tk(s))} · ${esc(s.sector||"")} · ${C ? `24시간 ${chg24(s)}` : `시총 ${money(s.market_cap,s.currency)}`}</div>
    <p class="sh-v t-${s.tone}">${isCons(v) ? "" : `${esc(v.name)} 기준 `}${esc(s.verdict)} · ${s.score}점</p>
    <div class="tgs">${tagsHtml(s, 4)}</div>
    ${chartSvg(t, s.levels, s.currency)}
    ${stratHtml(s, v)}
    ${voteGrid(t)}
    <p class="summary">${v.detailLoaded ? esc(s.summary) : (st.detailErr ? "상세 평가를 불러오지 못했어요. 인터넷 연결을 확인해 주세요." : "평가 상세를 불러오는 중…")}</p>
    ${w.length ? `<div class="warn"><b>${C ? "추세 훼손 신호" : "재무 손절 신호"}</b><ul>${w.map(x => `<li>${esc(x)}</li>`).join("")}</ul>${C ? "이런 신호가 겹치면 진입을 미루거나 비중을 줄이는 것을 검토하세요." : "이런 신호는 가격과 무관하게 매도를 검토할 이유입니다."}</div>`
               : `<p class="safe">${C ? "추세 훼손 신호 없음" : "재무 손절 신호 없음"}</p>`}
    ${isCons(v) ? "" : `<div class="h"><span>${esc(v.name)} 체크리스트</span><small>${C ? "" : `기업 질 ${s.quality}점 · `}총점 ${s.score}점</small></div>${v.detailLoaded ? checksHtml(s) : `<p class="note">${st.detailErr ? "체크리스트를 불러오지 못했어요." : "체크리스트를 불러오는 중…"}</p>`}`}
    <div class="folds">
    ${isCons(v) ? fold("who", C ? "이론별 점수" : "거장별 점수", votesHtml(s)) : ""}
    ${fold("flow", C ? "가격 흐름 · 버틸 수 있나?" : "주가 흐름 · 버틸 수 있나?", painHtml(base), "")}
    ${fold("div", "배당 이력", divHtml(base), "")}
    ${fold("growth", "성장 체질", growthHtml(base), "")}
    ${fold("tags", "태그 전체", glanceHtml(s), "")}
    ${fold("stats", C ? "지표" : "재무 지표", `<div class="kv">${stats.map(([val, lab], i) => `<div class="stat ${cls[i]}"><b>${val}</b><span>${lab}</span></div>`).join("")}</div>`, "")}</div>
    <p class="note">${C ? `시세는 ${fresh().full}(한국시간)에 업비트에서 받은 값이고, 지표는 일봉(마감 봉 + 오늘 진행 중인 봉) 기준입니다. 코인은 24시간 거래되고 변동성이 매우 커 원금을 크게 잃을 수 있어요. 참고용 추정이며 투자 권유가 아닙니다.`
      : `시세는 ${fresh().full}(한국시간) 수집 값이며 장중에는 실시간 가격과 다를 수 있어요. 재무 데이터는 ${esc(base.years)} 연간 결산 기준입니다. 참고용 추정이며 투자 권유가 아닙니다.`}</p>
  </div>`;
}
function renderSheet(keepScroll){
  const sh = $("sheet"), old = keepScroll ? (sh.querySelector(".body")||{}).scrollTop : 0;
  sh.innerHTML = sheetHtml(st.sheet);
  const b = sh.querySelector(".body"); b.scrollTop = old || 0;
  requestAnimationFrame(() => requestAnimationFrame(() => sh.querySelectorAll(".bar i").forEach(x => x.style.width = x.dataset.w + "%")));
}
/* 시트를 그리고, 상세가 아직 없으면 불러온 뒤 다시 그린다 */
function showSheet(){
  if(!st.seq.includes(st.sheet)) st.seq = currentSeq().includes(st.sheet) ? currentSeq() : [st.sheet];
  const i = st.sheetInv;
  st.detailErr = false;
  renderSheet(false);
  if(!DATA.investors[i].detailLoaded) loadDetail(i).then(ok => {
    if(st.sheet && st.sheetInv === i){ st.detailErr = !ok; renderSheet(true); }
  });
}
/* ── 뒤로가기: 탭 이동과 상세 팝업을 브라우저 기록에 남겨, 뒤로가기가 앱 종료가 아니라 이전 화면으로 가게 한다 ── */
const snap = () => ({k: "app", view: st.view, inv: st.inv, market: st.market, tags: st.tags, sheet: st.sheet, sheetInv: st.sheetInv});
const pushNav = () => { try{ history.pushState(snap(), ""); }catch(e){} };
/* 현재 기록 항목을 지금 화면 상태로 갱신 (필터·투자자·시장을 바꿔도 뒤로 갔다 오면 그대로 복원) */
const syncNav = () => { try{ if(history.state && history.state.k === "app") history.replaceState(snap(), ""); }catch(e){} };
const sheetVisual = on => { $("sheet").classList.toggle("on", on); $("scrim").classList.toggle("on", on); document.body.classList.toggle("lock", on); };
const sheetInvFor = t => IDX[st.inv].has(t) ? st.inv : (t.startsWith("KRW-") ? BY_ID.call : BY_ID.all);
/* 지금 보고 있는 목록의 순서(홈 전체 순위 · 종목 · 태그 결과 · 관심): 상세에서 옆으로 밀면 이 순서대로 넘어간다 */
function currentSeq(){
  const all = inv().stocks.filter(s => s.market === st.market);
  const L = st.view === "home" ? orderAll(all) : st.view === "list" ? filtered() : st.view === "tags" ? tagResults(all) : st.view === "div" ? divList()
          : st.view === "watch" ? [...watch].map(baseOf).filter(Boolean).sort((a,b) => rankKey(b) - rankKey(a)) : [];
  return L.map(s => s.ticker);
}
function openSheet(t, push = true){
  if(!baseOf(t)) return;
  st.sheet = t; st.fold = {};
  st.seq = currentSeq();
  st.sheetInv = sheetInvFor(t);
  showSheet();
  sheetVisual(true);
  if(push) pushNav();
}
function stepSheet(d){
  const i = st.seq.indexOf(st.sheet), j = i + d;
  if(i < 0 || j < 0 || j >= st.seq.length){ if(i >= 0) toast(d > 0 ? "마지막 종목이에요" : "첫 번째 종목이에요"); return; }
  st.sheet = st.seq[j];
  st.sheetInv = sheetInvFor(st.sheet);
  showSheet(); syncNav();
  const b = $("sheet").querySelector(".body");
  if(b && b.animate) b.animate([{transform: `translateX(${d > 0 ? 36 : -36}px)`, opacity: 0}, {transform: "none", opacity: 1}], {duration: 220, easing: "ease-out"});
}
function closeSheet(fromPop){
  if(!st.sheet) return;
  st.sheet = null;
  sheetVisual(false);
  if(!fromPop && history.state && history.state.sheet) history.back();   // 열 때 쌓은 기록을 되돌린다
}

/* ── 내비/렌더 ── */
function renderNav(){
  $("nav").innerHTML = TABS.map(([k,l]) => `<button data-go="${k}" ${(st.view===k || (k==="about" && st.view==="guide"))?'aria-current="page"':""}>${l}${k==="watch"&&watch.size?`<sup>${watch.size}</sup>`:""}</button>`).join("");
  $("title").textContent = TITLES[st.view];
}
function render(){
  updateStamp();
  renderNav();
  const f = fresh();
  const stale = f.lvl === "old" ? `<div class="stale">데이터가 오래됐어요. 마지막 갱신은 <b>${f.full}</b>(${f.rel})입니다. 갱신하는 PC가 꺼져 있었을 수 있어요. 지금 보이는 가격은 그 시각 기준입니다.</div>` : "";
  $("view").innerHTML = stale + {home:viewHome, list:viewList, tags:viewTags, div:viewDiv, watch:viewWatch, guide:viewGuide, about:viewAbout}[st.view]();
  if(st.view === "list") fillList();
  const ib = $("installBtn"); if(ib) ib.onclick = doInstall;
  syncNav();
}
function go(v){
  st.more = 1;
  if(v !== st.view){ st.view = v; pushNav(); } else st.view = v;   // 다른 탭으로 갈 때만 기록을 쌓는다
  render(); window.scrollTo(0,0);
}
function toast(msg){ const t = $("toast"); t.textContent = msg; t.classList.add("on"); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove("on"), 1600); }

document.addEventListener("click", e => {
  const star = e.target.closest("[data-star]");
  if(star){
    e.stopPropagation();
    const t = star.dataset.star;
    if(watch.has(t)){ watch.delete(t); toast("관심종목에서 뺐어요"); } else { watch.add(t); toast("관심종목에 담았어요"); }
    saveWatch(); renderNav();
    document.querySelectorAll(`[data-star="${CSS.escape(t)}"]`).forEach(b => { b.classList.toggle("on", watch.has(t)); b.setAttribute("aria-pressed", watch.has(t)); });
    if(st.view === "watch" && !st.sheet) render();
    return;
  }
  /* 종목의 태그를 누르면 태그 탭으로 이동(목록에서) 하거나 선택을 켜고 끈다(태그 탭에서) */
  const tg = e.target.closest("[data-tag]");
  if(tg && (st.view === "list" || st.view === "tags")){
    e.stopPropagation();
    const id = tg.dataset.tag;
    if(st.view === "list"){ st.tags = [id]; return go("tags"); }
    st.tags = st.tags.includes(id) ? st.tags.filter(x => x !== id) : [...st.tags, id];
    return render();
  }
  if(e.target.closest("[data-copy]")) return copyLink();
  if(e.target.closest("[data-share]")) return shareLink();
  const th = e.target.closest("[data-theme-set]");
  if(th){ setTheme(th.dataset.themeSet); return render(); }
  /* 시장 분포 칩: 눌러서 그 평가의 종목 목록으로 */
  const lg = e.target.closest("[data-legend]");
  if(lg){ st.tone = lg.dataset.legend; return go("list"); }
  const dfl = e.target.closest("[data-dfil]");
  if(dfl){ st.dfil = dfl.dataset.dfil; return render(); }
  const sel = e.target.closest("[data-tagsel]");
  if(sel){ const id = sel.dataset.tagsel; st.tags = st.tags.includes(id) ? st.tags.filter(x => x !== id) : [...st.tags, id]; return render(); }
  if(e.target.closest("[data-tagclear]")){ st.tags = []; return render(); }
  const pr = e.target.closest("[data-preset]");
  if(pr){ st.tags = [...presets()[+pr.dataset.preset][1]]; return render(); }
  const sn = e.target.closest("[data-snav]");
  if(sn) return stepSheet(+sn.dataset.snav);
  const t = e.target.closest("[data-open],[data-go],[data-m],[data-f],[data-o],[data-inv],[data-sinv],[data-close],[data-persp],[data-more]");
  if(!t) return;
  if(t.dataset.close !== undefined) return closeSheet();
  if(t.dataset.more !== undefined){ const y = scrollY; st.more++; render(); window.scrollTo(0, y); return; }
  if(t.dataset.persp !== undefined){ st.persp = !st.persp; return render(); }
  if(t.dataset.sinv !== undefined){ st.sheetInv = +t.dataset.sinv; return showSheet(); }
  if(t.dataset.open) return openSheet(t.dataset.open);
  if(t.dataset.go){
    const v = t.dataset.go;
    // 상세 팝업이 열려 있으면 먼저 그 기록을 되돌려 닫고(popstate 에서), 그다음 이동한다 → 같은 화면 기록이 중복되지 않는다
    if(st.sheet && history.state && history.state.sheet){ pendingGo = v; return closeSheet(); }
    if(st.sheet){ st.sheet = null; sheetVisual(false); }
    return go(v);
  }
  if(t.dataset.m){ st.more = 1; setMarket(t.dataset.m); return render(); }
  if(t.dataset.f){ st.more = 1; st.tone = t.dataset.f; return fillList(); }
  if(t.dataset.o){ st.more = 1; st.only = t.dataset.o; return fillList(); }
  if(t.dataset.inv !== undefined){
    st.more = 1; st.inv = +t.dataset.inv; st.tone = "all"; st.persp = false; render();
    if(st.view === "guide" || st.view === "home") window.scrollTo({top: 0, behavior: "smooth"});
    return;
  }
});
$("scrim").addEventListener("click", () => closeSheet());
document.addEventListener("keydown", e => {
  if(e.key === "Escape") closeSheet();
  if(st.sheet && e.key === "ArrowRight") stepSheet(1);
  if(st.sheet && e.key === "ArrowLeft") stepSheet(-1);
});
/* 상세 화면에서 손가락을 왼쪽으로 밀면 다음 순서(오른쪽에 있던 것이 나타남), 오른쪽으로 밀면 이전 순서 */
(() => {
  let x0 = 0, y0 = 0, ok = false;
  const sh = $("sheet");
  sh.addEventListener("touchstart", e => { const t = e.touches[0]; x0 = t.clientX; y0 = t.clientY; ok = e.touches.length === 1 && !e.target.closest(".stabs,.spark,.ichips,input,select"); }, {passive: true});
  sh.addEventListener("touchend", e => {
    if(!ok) return; ok = false;
    const t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0;
    if(Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.6) stepSheet(dx < 0 ? 1 : -1);
  }, {passive: true});
})();
let lastRootBack = 0, pendingGo = null;
window.addEventListener("popstate", e => {
  const s = e.state;
  if(s && s.k === "app"){
    // 기록 속 화면 상태로 되돌린다 (이전 탭, 상세 팝업 열림/닫힘)
    const same = s.view === st.view && s.inv === st.inv && s.market === st.market && JSON.stringify(s.tags || []) === JSON.stringify(st.tags);
    Object.assign(st, {view: s.view, inv: s.inv, market: s.market, tags: s.tags || [], sheet: s.sheet || null, sheetInv: s.sheetInv || 0});
    if(!same) render();
    if(st.sheet){ showSheet(); sheetVisual(true); } else sheetVisual(false);
    if(pendingGo){ const v = pendingGo; pendingGo = null; go(v); }
    return;
  }
  // 첫 기록(루트)까지 돌아왔다: 설치된 앱에서는 실수로 종료되지 않도록 '한 번 더 누르면 종료'
  if(standalone){
    if(Date.now() - lastRootBack < 2200) history.back();
    else { lastRootBack = Date.now(); toast("한 번 더 누르면 앱이 종료돼요"); pushNav(); }
  }
});
document.addEventListener("toggle", e => { const k = e.target.dataset && e.target.dataset.fold; if(k) st.fold[k] = e.target.open; }, true);
document.addEventListener("input", e => { if(e.target.id === "q"){ st.more = 1; st.q = e.target.value; fillList(); } });
document.addEventListener("change", e => {
  if(e.target.id === "sort"){ st.sort = e.target.value; fillList(); }
  if(e.target.id === "dsort"){ st.dsort = e.target.value; render(); }
});
document.addEventListener("input", e => {
  if(e.target.id !== "dcalc") return;
  const mk = divMarket(), n = parseInt(e.target.value.replace(/[^0-9]/g, ""), 10) || 0;
  st.dcalc[mk] = n;
  const out = $("dcalcOut"); if(out) out.innerHTML = calcOut(calcSet(divList()).items);
});
document.addEventListener("focusout", e => { if(e.target.id === "dcalc") e.target.value = (st.dcalc[divMarket()] || 0).toLocaleString(); });

/* ── 설치 (PWA) ── */
let deferred = null;
const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone || location.search.includes("standalone=1");  // 뒤의 조건은 테스트용
async function doInstall(){ if(!deferred) return; deferred.prompt(); await deferred.userChoice; deferred = null; if(st.view === "about") render(); }
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); deferred = e; if(st.view === "about") render(); });
window.addEventListener("appinstalled", () => { deferred = null; toast("앱이 설치됐어요"); });
if("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});

/* 기록 초기화: 설치 앱은 [루트] → [홈] 두 칸으로 시작해 첫 화면에서의 뒤로가기를 가로챈다 */
if(history.state && history.state.k === "app"){
  const s = history.state;   // 새로고침: 보던 화면으로 복원 (상세 팝업은 닫은 채)
  Object.assign(st, {view: s.view, inv: s.inv, market: s.market, tags: s.tags || []});
} else if(standalone){
  try{ history.replaceState({k: "root"}, ""); history.pushState(snap(), ""); }catch(e){}
} else {
  try{ history.replaceState(snap(), ""); }catch(e){}
}
render();
/* 첫 화면이 뜬 뒤 종합 상세를 미리 받아 둔다 (종목을 누르면 바로 열리도록) */
setTimeout(() => { [0, 1, 2, 3].forEach(i => loadDetail(i)); }, 1200);
