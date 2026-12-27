/* Chartview v16_2 - Market Pulse, Julius de Kempenaer RRG, Swing Setup Screens & Fast ChartView */
// Snapshot the switch once per page so open tabs do not change each other's view.
// Each market has its own origin. Preserve existing US preferences.
const majorKey='chartview.us.major';
const majorMode=localStorage.getItem(majorKey)==='1';
function chartRequest(url,options={}){
  if(!majorMode)return fetch(url,options);
  return fetch(url,{...options,headers:{...options.headers,'X-Major-Stocks':'1'}});
}
(function () {
  const LW = window.LightweightCharts;
  const MAXC = 9;
  const LAYOUTS = { '2x2': [2, 2], '3x2': [3, 2], '3x3': [3, 3], '2x1': [2, 1], '1x1': [1, 1] };
  const TYPES = ['c', 'ha', 'l'];
  const EMAS = [10, 20, 50, 200];
  const ECOL = { 10: '#000000', 20: '#2962ff', 50: '#e53935', 200: '#2e7d32' };
  const EW = { 10: 1, 20: 1, 50: 1, 200: 1 };
  const FC = ['red', 'orange', 'yellow', 'green', 'blue', 'purple'];
  const FHEX = { red: '#f23645', orange: '#ff9800', yellow: '#fbc02d', green: '#089981', blue: '#2962ff', purple: '#9c27b0' };
  const UP = '#089981', DOWN = '#f23645', UPV = 'rgba(8,153,129,0.35)', DOWNV = 'rgba(242,54,69,0.35)';
  const VDRY = 0.5, VCLX = 2.0, VDRYC = 'rgba(148,163,184,0.4)', VCLXC = '#7c4dff';
  const IB = {
    up: { past: { fill: '#90caf9', edge: '#1e88e5' }, now: { fill: '#1e88e5', edge: '#0d47a1' } },
    dn: { past: { fill: '#ffe082', edge: '#f9a825' }, now: { fill: '#ff9100', edge: '#e65100' } }
  };
  const TFNAME = { D: '1D', W: '1W', M: '1M', Q: '3M' };
  const TFL = { D: 'Daily', W: 'Weekly', M: 'Monthly' };
  const TFRANK = { D: 0, W: 1, M: 2, Q: 3 };
  const FOCUS_TF = ['D', 'W', 'M', 'Q'];
  const LN_COL = '#0097a7', LN_WIDTH = 3, CLEAR = 'rgba(0,0,0,0)';
  const AV_COL = '#b71c1c', AV_WIDTH = 3, AV_MAX = 3;
  const PV_WAIT = '#ff6d00', PV_UP = '#089981', PV_WIDTH = 2, PV_STYLE = LW.LineStyle.LargeDashed;
  const ATH_COL = '#8e24aa', ATH_WIDTH = 1, ATH_STYLE = LW.LineStyle.Solid;
  const LIME = '#00c853', RSIRED = '#f23645', RAIL_TOP = 0.93;
  const RAILC = { '1': 'rgba(38,166,154,0.85)', '-1': 'rgba(239,83,80,0.85)', '0': 'rgba(150,155,165,0.4)' };
  const RAILNAME = { D: 'Wk', W: 'Mo' };
  const HD_LINE = 'rgba(0,0,0,0.5)', HD_SMA = 'rgba(255,82,82,0.5)';
  const HD_ZERO_UP = 'rgba(8,153,129,0.9)', HD_ZERO_DN = 'rgba(242,54,69,0.9)', HD_ZERO_R = 2; // colored zero-line dots (change radius 1-3)
  const HD_BLUE = 'rgba(41,98,255,0.30)', HD_RED = 'rgba(255,82,82,0.30)';
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const ATHOPT = [
    ['b35', '-35% to 0'], ['b30', '-30% to 0'], ['b25', '-25% to 0'], ['b20', '-20% to 0'],
    ['b15', '-15% to 0'], ['b10', '-10% to 0'], ['b5', '-5% to 0'],
    ['a5', '0 to +5% above old ATH'], ['a10', '0 to +10% above old ATH'], ['at', 'New ATH on latest candle']
  ];

  const newFlt = () => ({
    rskon: false, rskmin: 80, rs3mon: false, rs3mmin: 85, rs1mon: false, rs1mmin: 80, rscon: false, rscmin: 15,
    rson: false, rsd: 'pos', rstf: 'W', rsrun: true,
    hson: false, hsd: 'neg', hstf: 'W',
    son: false, slen: [10, 20], stf: 'D', sdir: 'up',
    aton: false, atr: 'b10', attf: 'W',
    won: false, wr: 'b10',
    ton: false, tmax: 0.6,
    eon: false, etf: 'D', esrc: 'c', elen: [50],
    aon: false, amin: 2.5, alen: 20,
    ion: false, itf: 'D', ida: 0, isrc: 'ha',
    hds: false, hdz: false, htf: 'W', hda: 0,
    ron: false, rdir: 'above', rtf: 'W', rrun: true, rda: 0
  });

  const state = {
    tab: 'chartview',
    tf: 'D', type: 'ha', forming: true, page: 0, view: 'list', wl: '', fc: 'all', layout: '2x2',
    rsi: true, rankPane:false, crossCircle:true, rh: 25, vals: true, dc: 'green',
    ema: { 10: false, 20: false, 50: true, 200: false },
    hd: false, vc: true, vl: '20', vln: false, sort: '', ib: false, wh: true, rsb: true,
    flt: newFlt(), alv: 'new', athl: false, focus: null, mem: '', av: true, pat: true, presets: {},
    setupId: 'rising_cup', setupStage: 'all', setupScope: 'all', setupSortKey: 'stage', setupSortDir: 1, showDismissed: false, setupMiniTf:'W',
    rrgGroup: 'major', rrgTf: 'W', rrgTail: 6, rrgQuad: 'all', rrgParent: '', rrgBench: 'auto', rrgSize: 'std', rrgSortKey: 'x', rrgSortDir: -1, issKind: 'all'
  };

  try {
    const sv = JSON.parse(localStorage.getItem('chartview.v16_2') || localStorage.getItem('chartview.v16') || localStorage.getItem('chartview.v15') || localStorage.getItem('chartview.v14') || localStorage.getItem('chartview') || '{}');
    if (!localStorage.getItem('chartview.v16_2') && !localStorage.getItem('chartview.v16')) {sv.rrgGroup='major';sv.rrgParent='';}
    Object.assign(state, sv, {
      page: 0, focus: null, forming: true,
      ema: Object.assign({}, state.ema, sv.ema || {}),
      flt: Object.assign(newFlt(), sv.flt || {}),
      presets: sv.presets || {}
    });
    if (!LAYOUTS[state.layout]) state.layout = '2x2';
    if (!TYPES.includes(state.type)) state.type = 'ha';
    if (!['chartview', 'overview', 'rrg', 'setups', 'radar', 'journal','markets'].includes(state.tab)) state.tab = 'chartview';
  } catch (_) {}

  // Rank periods belong to the open page. Keep unrelated saved sort preferences.
  const periodSorts=StockRS.fields.map(key=>key+':-1');
  if(periodSorts.includes(state.sort))state.sort=periodSorts[StockRS.initial];
  if(StockRS.fields.includes(state.setupSortKey))state.setupSortKey='rs3m';
  let chartRank=StockRS.initial, rotationRank=StockRS.initial;
  function saveState() {
    try {
      const copy = Object.assign({}, state, { page: 0, focus: null });
      delete copy.setupOrder;
      if (copy.view === 'queue') copy.view = 'list';
      localStorage.setItem('chartview.v16_2', JSON.stringify(copy));
    } catch (_) {}
  }

  // Runtime Data Stores
  let NTF = { D: 80, W: 60, M: 52, Q: 52 };
  let META = {}, SETUP_CATALOG = [], GROUPS = [], INPUT_FILES = [], ISSUES = [];
  let flags = {}, wls = [], alerts = [], aevents = [], astate = {}, pivots = [], avwaps = [];
  let vers = { flags: '', watchlists: '', alerts: '', pivots: '', avwaps: '' };
  let curSyms = [], symNames = {}, totalInView = 0, pages = 1, PER = 4;
  let rrgData = { mode: 'groups', nodes: [], dates: [], parent: null, bench_label: '', bench_series: [] }, rrgDates = [], rrgCurIdx = 0, rrgPlayTimer = null, rrgFocus = new Set(), rrgHitTargets = [], rrgLastList = [], setupRows = [], setupCounts = { all: 0, forming: 0, breakout: 0, climbing: 0 }, setupCatalogCounts = {}, setupScopeLabel = 'Full Universe';
  const chartCache = new Map();
  const avc = {}, avPend = new Set();
  const focusSync = { on: false };
  let hov = null, pvOpened = 0, syncTimer = null, querySeq = 0;

  // Helpers (strictly plain ASCII)
  const $ = id => document.getElementById(id);
  const esc = t => String(t ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  // Keep the actual denominator (priced members for breadth, full roster for coverage).
  const fraction = (count,total) => count + '/' + total + (total > 0 ? ' (' + Math.round(100*count/total) + '%)' : '');
  const fmt = x => (x == null ? '-' : Number(x).toFixed(2));
  const priceText = x => (x != null && x > 0 && x < 1 ? x.toFixed(4) : fmt(x));
  const fmtD = v => Number(v).toFixed(2);
  const pad = n => String(n).padStart(2, '0');
  const fmtTime = t => (typeof t === 'string' ? t : t.year + '-' + pad(t.month) + '-' + pad(t.day));
  const cap = s => s ? s[0].toUpperCase() + s.slice(1) : '';
  const fpct = x => (x == null ? '-' : (x >= 0 ? '+' : '') + Number(x).toFixed(2) + '%');
  const shortDate = s => { const p = String(s).split('-'); return p.length === 3 ? p[2] + ' ' + MON[+p[1] - 1] : s; };
  const todayIso = () => { const t = new Date(); return t.getFullYear() + '-' + pad(t.getMonth() + 1) + '-' + pad(t.getDate()); };
  let replay = null;
  const focusTv = () => replay ? replay.focus : state.focus;
  const tfOf = c => c.tracker?.tf ?? (focusTv() ? FOCUS_TF[c.i] : (replay?.tf ?? state.tf));
  const chartType = c => c.tracker?.type ?? replay?.type ?? state.type;

  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.style.display = 'block';
    clearTimeout(toast._h);
    toast._h = setTimeout(() => { t.style.display = 'none'; }, 2800);
  }

  // Master Tab Navigation (Instant zero-reload switching)
  function stockLabel(tv, text) {
    const cap=META.low_caps?.[tv];
    if(!cap)return esc(text);
    const value=META.market==='us'?'$'+cap+'M':'₹'+cap.toLocaleString('en-IN')+' Cr';
    return '<span class="caution-cap" title="Lower market cap · '+value+'">'+esc(text)+'</span>';
  }
  const tradingView=createTradingViewLink({stockLabel,settings:()=>state,toast});
  function switchTab(tabName) {
    if(tabName!=='setups')setupCharts.clear();
    if (tabName !== 'rrg') { stopRrgPlay(); rotationCharts.clear(); }
    const changedScreen = state.view === 'setup' && tabName === 'chartview' && lastScreen && lastScreen !== screenKey();
    state.tab = tabName;
    $('app').classList.remove('zen');
    if (tabName !== 'chartview') $('filter-drawer').classList.remove('open');
    document.querySelectorAll('#g-tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tabName));
    document.querySelectorAll('.tab-pane').forEach(p => p.classList.toggle('active', p.id === 'tab-' + tabName));
    saveState();
    lab.show(tabName);
    markets.show(tabName);
    if (tabName === 'overview') loadOverview();
    else if (tabName === 'rrg') loadRrg();
    else if (tabName === 'setups') loadSetups(true);
    else if (tabName === 'chartview') {
      if (changedScreen && !state.focus && !openingResults) runQuery(false);
      requestAnimationFrame(() => cells.forEach(c => { if (c.sym) applyRange(c); }));
      if (!gridBusy() && !openingResults && !changedScreen) prefetchAdjacent();
    }
  }
  document.querySelectorAll('#g-tabs button').forEach(b => b.onclick = () => switchTab(b.dataset.tab));

  // Inline Modal
  let modalCb = null;
  function openModal({ title, desc = '', value = '', multiline = false, okText = 'Save', onOk }) {
    $('modal-title').textContent = title;
    $('modal-desc').textContent = desc;
    const inp = $('modal-input'), ta = $('modal-textarea');
    inp.style.display = multiline ? 'none' : 'block';
    ta.style.display = multiline ? 'block' : 'none';
    const fld = multiline ? ta : inp;
    fld.value = value;
    $('modal-ok').textContent = okText;
    modalCb = () => onOk(fld.value);
    $('modal-bg').style.display = 'flex';
    setTimeout(() => { fld.focus(); fld.select(); }, 20);
  }
  function closeModal() { $('modal-bg').style.display = 'none'; modalCb = null; }
  $('modal-cancel').onclick = closeModal;
  $('modal-bg').onclick = e => { if (e.target === $('modal-bg')) closeModal(); };
  $('modal-ok').onclick = () => { const fn = modalCb; closeModal(); if (fn) fn(); };
  $('modal-input').addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); $('modal-ok').click(); }
    if (e.key === 'Escape') closeModal();
    e.stopPropagation();
  });
  $('modal-textarea').addEventListener('keydown', e => {
    if (e.key === 'Escape') closeModal();
    e.stopPropagation();
  });

  // Popovers
  const ALL_POPS = ['column-pop','rotation-actions', 'review-pop', 'display-pop', 'emp', 'vlp', 'pop-sync', 'pal', 'wlp', 'alp', 'pvp'];
  const anyPopOpen = () => ALL_POPS.some(id => { const el = $(id); return el && el.style.display && el.style.display !== 'none'; });
  function closePops(e) {
    ALL_POPS.forEach(id => {
      if (id === 'pvp' && e && e.type === 'click' && performance.now() - pvOpened < 350) return;
      const el = $(id); if (el) el.style.display = 'none';
    });
  }
  function placePop(p, rect, gap = 5) {
    p.style.maxHeight = ''; p.style.overflowY = '';
    const h = p.offsetHeight, below = innerHeight - rect.bottom - gap - 8, above = rect.top - gap - 8;
    if (h <= below || below >= above) {
      if (h > below) { p.style.maxHeight = Math.max(90, below) + 'px'; p.style.overflowY = 'auto'; }
      p.style.top = (rect.bottom + gap) + 'px';
    } else {
      if (h > above) { p.style.maxHeight = Math.max(90, above) + 'px'; p.style.overflowY = 'auto'; }
      p.style.top = Math.max(6, rect.top - gap - Math.min(h, above)) + 'px';
    }
    p.style.left = Math.max(6, Math.min(rect.left, innerWidth - p.offsetWidth - 8)) + 'px';
  }
  function togglePop(anchorEl, popId, builderFn) {
    const p = $(popId);
    const was = p.style.display && p.style.display !== 'none';
    closePops();
    if (was) return;
    if (builderFn) builderFn(p);
    p.style.display = popId === 'pal' ? 'flex' : 'block';
    placePop(p, anchorEl.getBoundingClientRect());
  }
  document.addEventListener('click', closePops);

  // Versioned Persistence API
  const busyPost = {}, againPost = {};
  async function postStore(name, bodyFn, reloadFn, label) {
    if (busyPost[name]) { againPost[name] = [bodyFn, reloadFn, label]; return; }
    busyPost[name] = true;
    try {
      const r = await fetch('/api/' + name, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Chartview-Version': vers[name] || '' },
        body: JSON.stringify(bodyFn())
      });
      if (r.status === 409) {
        againPost[name] = null;
        await reloadFn();
        toast(label + ' changed in another tab or newer run. Reloaded saved data.');
      } else if (r.ok) {
        vers[name] = r.headers.get('X-Chartview-Version') || vers[name];
      } else {
        throw new Error('HTTP ' + r.status);
      }
    } catch (_) {
      toast('Could not save ' + label + '. Is the Chartview window still open?');
    } finally {
      busyPost[name] = false;
      const nx = againPost[name]; againPost[name] = null;
      if (nx) postStore(name, nx[0], nx[1], nx[2]);
    }
  }

  // Primitives: haDelta Fill & Pivot Segment
  function fillPolys(rows, X, Y) {
    const out = [];
    for (let j = 1; j < rows.length; j++) {
      const p = rows[j - 1], q = rows[j], x0 = X(p.t), x1 = X(q.t);
      if (x0 == null || x1 == null) continue;
      const d0 = p.a - p.b, d1 = q.a - q.b, c0 = d0 >= 0 ? HD_BLUE : HD_RED, c1 = d1 >= 0 ? HD_BLUE : HD_RED;
      const ya0 = Y(p.a), yb0 = Y(p.b), ya1 = Y(q.a), yb1 = Y(q.b);
      if (ya0 == null || yb0 == null || ya1 == null || yb1 == null) continue;
      if (c0 === c1) { out.push({ color: c0, pts: [[x0, ya0], [x1, ya1], [x1, yb1], [x0, yb0]] }); continue; }
      const t = d0 / (d0 - d1), xi = x0 + t * (x1 - x0), yi = Y(p.a + t * (q.a - p.a));
      if (yi == null) continue;
      out.push({ color: c0, pts: [[x0, ya0], [xi, yi], [x0, yb0]] });
      out.push({ color: c1, pts: [[xi, yi], [x1, ya1], [x1, yb1]] });
    }
    return out;
  }

  class HdFill {
    constructor() {
      this._rows = []; this._chart = null; this._series = null; this._req = null;
      this._view = { zOrder: () => 'bottom', renderer: () => ({ draw: target => this._draw(target) }) };
    }
    attached(p) { this._chart = p.chart; this._series = p.series; this._req = p.requestUpdate; }
    detached() { this._chart = null; this._series = null; this._req = null; }
    updateAllViews() {}
    paneViews() { return [this._view]; }
    setRows(r) { this._rows = r; if (this._req) this._req(); }
    _draw(target) {
      if (!this._chart || !this._series || !this._rows.length) return;
      const ts = this._chart.timeScale(), se = this._series;
      const polys = fillPolys(this._rows, t => ts.timeToCoordinate(t), v => se.priceToCoordinate(v));
      target.useBitmapCoordinateSpace(sc => {
        const ctx = sc.context, hr = sc.horizontalPixelRatio, vr = sc.verticalPixelRatio;
        [HD_BLUE, HD_RED].forEach(col => {
          ctx.beginPath();
          polys.filter(pg => pg.color === col).forEach(pg => {
            pg.pts.forEach((q, k) => { if (k) ctx.lineTo(q[0] * hr, q[1] * vr); else ctx.moveTo(q[0] * hr, q[1] * vr); });
            ctx.closePath();
          });
          ctx.fillStyle = col; ctx.fill();
        });
      });
    }
  }

  const PV_DASH = { [LW.LineStyle.Solid]: [], [LW.LineStyle.Dotted]: [1, 1], [LW.LineStyle.Dashed]: [2, 2], [LW.LineStyle.LargeDashed]: [6, 6], [LW.LineStyle.SparseDotted]: [1, 4] };
  function pvEnd(tf, d) {
    if (tf === 'D') return d;
    const t = new Date(d + 'T00:00:00Z');
    if (tf === 'W') t.setUTCDate(t.getUTCDate() + (7 - t.getUTCDay()) % 7);
    else t.setUTCFullYear(t.getUTCFullYear(), tf === 'M' ? t.getUTCMonth() + 1 : (Math.floor(t.getUTCMonth() / 3) + 1) * 3, 0);
    return t.toISOString().slice(0, 10);
  }

  class PvSeg {
    constructor() {
      this._rows = []; this._chart = null; this._series = null; this._req = null;
      this._view = { zOrder: () => 'top', renderer: () => ({ draw: target => this._draw(target) }) };
    }
    attached(p) { this._chart = p.chart; this._series = p.series; this._req = p.requestUpdate; }
    detached() { this._chart = null; this._series = null; this._req = null; }
    updateAllViews() {}
    paneViews() { return [this._view]; }
    setRows(r) { this._rows = r; if (this._req) this._req(); }
    _draw(target) {
      if (!this._chart || !this._series || !this._rows.length) return;
      const ts = this._chart.timeScale(), se = this._series;
      target.useBitmapCoordinateSpace(sc => {
        const ctx = sc.context, hr = sc.horizontalPixelRatio, vr = sc.verticalPixelRatio, W = sc.bitmapSize.width;
        this._rows.forEach(r => {
          const y = se.priceToCoordinate(r.lv), x = r.k < 0 ? 0 : ts.logicalToCoordinate(r.k);
          if (y == null || x == null) return;
          const lw = Math.max(1, Math.round(PV_WIDTH * vr)), yy = Math.round(y * vr) + (lw % 2 ? 0.5 : 0);
          ctx.save(); ctx.strokeStyle = r.color; ctx.lineWidth = lw;
          ctx.setLineDash((PV_DASH[PV_STYLE] || []).map(v => v * lw));
          ctx.beginPath(); ctx.moveTo(Math.round(x * hr), yy); ctx.lineTo(W, yy); ctx.stroke(); ctx.restore();
        });
      });
    }
  }

  // Minimal BananaPatterns-style Pattern Shape Overlay Primitive (zOrder: bottom so candles stay 100% crisp)
  // Styling constants (change here if you want darker/lighter fills):
  const PAT_FILL_G = 'rgba(8, 153, 129, 0.055)';   // light mint tint for boxes / VCP / cups
  const PAT_FILL_B = 'rgba(41, 98, 255, 0.055)';   // light blue tint for flags / wedges
  const PAT_LINE_G = 'rgba(8, 153, 129, 0.72)';    // thin dotted/dashed green border & pivot
  const PAT_LINE_B = 'rgba(41, 98, 255, 0.68)';    // thin dotted blue trendlines
  const PAT_PIVOT  = 'rgba(8, 153, 129, 0.85)';    // dashed ceiling pivot line
  const PAT_LBL    = 'rgba(15, 118, 110, 0.85)';   // quiet corner label

  // Use the replay series only, even when the chart also draws future bars.
  class SpreadCircle {
    setValues(values){
      const i=values.findLastIndex((v,k)=>v>0 && values[k-1]!=null && values[k-1]<=0);
      this.point=i>0?{i,a:values[i-1],b:values[i]}:null;
      this.redraw();
    }
    constructor(){
      this.view={zOrder:()=> 'top',renderer:()=>({draw:target=>this.draw(target)})};
    }
    attached({chart,series,requestUpdate}){this.chart=chart;this.series=series;this.redraw=requestUpdate;}
    paneViews(){return [this.view];}
    updateAllViews(){}
    draw(target){
      if(!state.crossCircle || !this.point)return;
      const {i,a,b}=this.point, scale=this.chart.timeScale();
      const right=scale.logicalToCoordinate(i), left=scale.logicalToCoordinate(i-1);
      const y=this.series.priceToCoordinate(0);
      if(right==null||left==null||y==null)return;
      const x=left+(right-left)*(-a/(b-a));
      target.useMediaCoordinateSpace(({context:ctx})=>{
        ctx.save();ctx.beginPath();ctx.arc(x,y,10,0,2*Math.PI);
        ctx.fillStyle='rgba(255,74,86,.16)';ctx.fill();
        ctx.strokeStyle='#e93449';ctx.lineWidth=1.6;ctx.stroke();ctx.restore();
      });
    }
  }

  class PatternOverlay {
    constructor() {
      this._spec = null; this._chart = null; this._series = null; this._req = null;
      this._view = { zOrder: () => 'bottom', renderer: () => ({ draw: target => this._draw(target) }) };
    }
    attached(p) { this._chart = p.chart; this._series = p.series; this._req = p.requestUpdate; }
    detached() { this._chart = null; this._series = null; this._req = null; }
    updateAllViews() {}
    paneViews() { return [this._view]; }
    setSpec(spec) { this._spec = spec; if (this._req) this._req(); }
    _draw(target) {
      if (!this._chart || !this._series || !this._spec) return;
      const sp = this._spec, ts = this._chart.timeScale(), se = this._series;
      const barX = k => {
        if (k == null) return null;
        if (k < 0) return 0;
        const c = ts.logicalToCoordinate(k);
        return c == null ? null : c;
      };
      const pxY = v => (v == null ? null : se.priceToCoordinate(v));

      target.useBitmapCoordinateSpace(sc => {
        const ctx = sc.context, hr = sc.horizontalPixelRatio, vr = sc.verticalPixelRatio;
        const W = sc.bitmapSize.width;
        const X = x => Math.round(x * hr) + 0.5;
        const Y = y => Math.round(y * vr) + 0.5;
        const lw = Math.max(1, Math.round(1.25 * vr));
        const dotDash = [Math.round(2.5 * vr), Math.round(3.5 * vr)];
        const pivDash = [Math.round(5.5 * vr), Math.round(4.0 * vr)];

        const drawLabel = (txt, xPx, yPx, col) => {
          if (!txt) return;
          ctx.save();
          ctx.font = '600 ' + Math.round(10 * vr) + 'px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
          ctx.fillStyle = col || PAT_LBL;
          // Short coils often start too near the price axis for a label on the right.
          const width = ctx.measureText(txt).width;
          const left = xPx + width + 10 * hr > W ? xPx - width - 4 * hr : xPx + 4 * hr;
          ctx.fillText(txt, Math.max(6 * hr, left), Math.max(12 * vr, yPx - 4 * vr));
          ctx.restore();
        };

        const drawPivotLine = (x1, yPiv, lbl) => {
          if (x1 == null || yPiv == null) return;
          ctx.save();
          ctx.strokeStyle = PAT_PIVOT;
          ctx.lineWidth = Math.max(1, Math.round(1.4 * vr));
          ctx.setLineDash(pivDash);
          ctx.beginPath();
          ctx.moveTo(X(x1), Y(yPiv));
          ctx.lineTo(W, Y(yPiv));
          ctx.stroke();
          ctx.restore();
          if (lbl) drawLabel(lbl, X(x1), Y(yPiv), PAT_LBL);
        };

        if (sp.kind === 'box' || sp.kind === 'ceiling') {
          const x1 = barX(sp.k1), x2 = barX(sp.k2), yHi = pxY(sp.hi), yLo = pxY(sp.lo);
          if (x1 == null || x2 == null || yHi == null || yLo == null) return;
          const bx1 = X(x1), bx2 = Math.max(bx1 + 6 * hr, X(x2));
          const by1 = Y(yHi), by2 = Y(yLo);
          ctx.save();
          ctx.fillStyle = PAT_FILL_G;
          ctx.fillRect(bx1, by1, bx2 - bx1, by2 - by1);
          if (sp.kind === 'box') {
            ctx.strokeStyle = PAT_LINE_G;
            ctx.lineWidth = lw;
            ctx.setLineDash(dotDash);
            ctx.strokeRect(bx1, by1, bx2 - bx1, by2 - by1);
          } else {
            ctx.strokeStyle = PAT_LINE_G;
            ctx.lineWidth = lw;
            ctx.setLineDash(dotDash);
            ctx.beginPath(); ctx.moveTo(bx1, by2); ctx.lineTo(bx2, by2); ctx.stroke();
          }
          ctx.restore();
          drawPivotLine(x1, yHi, sp.lbl);
        } else if (sp.kind === 'vcp') {
          const x1 = barX(sp.k1), x2 = barX(sp.k2), yPiv = pxY(sp.piv);
          if (x1 == null || x2 == null || yPiv == null) return;
          const pts = (sp.lows || []).map(p => [barX(p[0]), pxY(p[1])]).filter(p => p[0] != null && p[1] != null);
          if (pts.length >= 2) {
            ctx.save();
            ctx.fillStyle = PAT_FILL_G;
            ctx.beginPath();
            ctx.moveTo(X(x1), Y(yPiv));
            ctx.lineTo(X(x2), Y(yPiv));
            ctx.lineTo(X(pts[pts.length - 1][0]), Y(pts[pts.length - 1][1]));
            for (let i = pts.length - 2; i >= 0; i--) ctx.lineTo(X(pts[i][0]), Y(pts[i][1]));
            ctx.closePath();
            ctx.fill();

            ctx.strokeStyle = PAT_LINE_G;
            ctx.lineWidth = Math.max(1, Math.round(1.5 * vr));
            ctx.setLineDash(dotDash);
            ctx.beginPath();
            ctx.moveTo(X(pts[0][0]), Y(pts[0][1]));
            for (let i = 1; i < pts.length; i++) ctx.lineTo(X(pts[i][0]), Y(pts[i][1]));
            ctx.stroke();

            ctx.setLineDash([]);
            ctx.fillStyle = PAT_LINE_G;
            pts.forEach(p => {
              ctx.beginPath(); ctx.arc(X(p[0]), Y(p[1]), Math.round(2.4 * vr), 0, Math.PI * 2); ctx.fill();
            });
            ctx.restore();
          }
          drawPivotLine(x1, yPiv, sp.lbl);
        } else if (sp.kind === 'flag') {
          const xp1 = barX(sp.kp1), yp1 = pxY(sp.p1), xp2 = barX(sp.kp2), yp2 = pxY(sp.p2);
          const xf2 = barX(sp.kf2), yfl = pxY(sp.f_lo);
          if (xp2 == null || yp2 == null || xf2 == null || yfl == null) return;
          ctx.save();
          // Faint dotted impulse pole
          if (xp1 != null && yp1 != null) {
            ctx.strokeStyle = 'rgba(8, 153, 129, 0.45)';
            ctx.lineWidth = Math.max(1, Math.round(1.4 * vr));
            ctx.setLineDash(dotDash);
            ctx.beginPath(); ctx.moveTo(X(xp1), Y(yp1)); ctx.lineTo(X(xp2), Y(yp2)); ctx.stroke();
          }
          // Translucent flag box
          const bx1 = X(xp2), bx2 = Math.max(bx1 + 6 * hr, X(xf2));
          const by1 = Y(yp2), by2 = Y(yfl);
          ctx.fillStyle = PAT_FILL_B;
          ctx.fillRect(bx1, by1, bx2 - bx1, by2 - by1);
          ctx.strokeStyle = PAT_LINE_B;
          ctx.lineWidth = lw;
          ctx.setLineDash(dotDash);
          ctx.strokeRect(bx1, by1, bx2 - bx1, by2 - by1);
          ctx.restore();
          drawPivotLine(xp2, yp2, sp.lbl);
        } else if (sp.kind === 'cup_handle') {
          const xl = barX(sp.kl), yl = pxY(sp.pl), xm = barX(sp.km), ym = pxY(sp.pm);
          const xr = barX(sp.kr), yr = pxY(sp.pr), xhe = barX(sp.khe), yhlo = pxY(sp.hlo);
          if (xl == null || yl == null || xm == null || ym == null || xr == null || yr == null) return;
          ctx.save();
          // Smooth dotted U-arc along the cup bottom
          const cpy = 2 * Y(ym) - 0.5 * (Y(yl) + Y(yr));
          ctx.fillStyle = PAT_FILL_G;
          ctx.beginPath();
          ctx.moveTo(X(xl), Y(yl));
          ctx.quadraticCurveTo(X(xm), cpy, X(xr), Y(yr));
          ctx.lineTo(X(xl), Y(yl));
          ctx.closePath();
          ctx.fill();

          ctx.strokeStyle = PAT_LINE_G;
          ctx.lineWidth = Math.max(1, Math.round(1.5 * vr));
          ctx.setLineDash(dotDash);
          ctx.beginPath();
          ctx.moveTo(X(xl), Y(yl));
          ctx.quadraticCurveTo(X(xm), cpy, X(xr), Y(yr));
          ctx.stroke();

          // Shaded handle box
          if (xhe != null && yhlo != null) {
            const hx1 = X(xr), hx2 = Math.max(hx1 + 5 * hr, X(xhe));
            ctx.fillStyle = PAT_FILL_B;
            ctx.fillRect(hx1, Y(yr), hx2 - hx1, Y(yhlo) - Y(yr));
            ctx.strokeStyle = PAT_LINE_B;
            ctx.lineWidth = lw;
            ctx.strokeRect(hx1, Y(yr), hx2 - hx1, Y(yhlo) - Y(yr));
          }
          ctx.restore();
          drawPivotLine(xl, yr, sp.lbl);
        } else if (sp.kind === 'wedge') {
          const xu1 = barX(sp.ku1), yu1 = pxY(sp.u1), xu2 = barX(sp.ku2), yu2 = pxY(sp.u2);
          const xl1 = barX(sp.kl1), yl1 = pxY(sp.l1), xl2 = barX(sp.kl2), yl2 = pxY(sp.l2);
          if (xu1 == null || yu1 == null || xu2 == null || yu2 == null || xl1 == null || yl1 == null || xl2 == null || yl2 == null) return;
          const xEnd = barX(sp.kend) ?? xu2;
          ctx.save();
          ctx.fillStyle = PAT_FILL_B;
          ctx.beginPath();
          ctx.moveTo(X(xu1), Y(yu1));
          ctx.lineTo(X(xu2), Y(yu2));
          ctx.lineTo(X(xl2), Y(yl2));
          ctx.lineTo(X(xl1), Y(yl1));
          ctx.closePath();
          ctx.fill();

          ctx.strokeStyle = PAT_LINE_B;
          ctx.lineWidth = Math.max(1, Math.round(1.5 * vr));
          ctx.setLineDash(dotDash);
          ctx.beginPath(); ctx.moveTo(X(xu1), Y(yu1)); ctx.lineTo(X(Math.max(xu2, xEnd)), Y(yu2)); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(X(xl1), Y(yl1)); ctx.lineTo(X(Math.max(xl2, xEnd)), Y(yl2)); ctx.stroke();
          ctx.restore();
          drawLabel(sp.lbl, X(Math.min(xu1, xl1)), Y(Math.min(yu1, yu2)), 'rgba(41, 98, 255, 0.82)');
        } else if (sp.kind === 'rising_cup') {
          const x1 = barX(sp.k1), xt = barX(sp.ktr), x2 = barX(sp.k2), yPiv = pxY(sp.piv), yLo = pxY(sp.lo);
          if (x1 == null || xt == null || x2 == null || yPiv == null || yLo == null) return;
          ctx.save();
          const cpy = 2 * Y(yLo) - Y(yPiv);
          ctx.fillStyle = PAT_FILL_G;
          ctx.beginPath();
          ctx.moveTo(X(x1), Y(yPiv));
          ctx.quadraticCurveTo(X(xt), cpy, X(x2), Y(yPiv));
          ctx.closePath();
          ctx.fill();

          ctx.strokeStyle = PAT_LINE_G;
          ctx.lineWidth = Math.max(1, Math.round(1.4 * vr));
          ctx.setLineDash(dotDash);
          ctx.beginPath();
          ctx.moveTo(X(x1), Y(yPiv));
          ctx.quadraticCurveTo(X(xt), cpy, X(x2), Y(yPiv));
          ctx.stroke();
          ctx.restore();
          drawPivotLine(x1, yPiv, sp.lbl);
        } else if (sp.kind === 'burst') {
          const xb = barX(sp.kb), yHi = pxY(sp.hi), yLo = pxY(sp.lo);
          if (xb == null || yHi == null || yLo == null) return;
          ctx.save();
          const bw = Math.max(6 * hr, 8 * hr);
          ctx.fillStyle = 'rgba(8, 153, 129, 0.11)';
          ctx.fillRect(X(xb) - bw * 0.5, Y(yHi) - 4 * vr, bw, (Y(yLo) - Y(yHi)) + 8 * vr);
          ctx.strokeStyle = PAT_LINE_G;
          ctx.lineWidth = lw;
          ctx.setLineDash(dotDash);
          ctx.beginPath(); ctx.moveTo(X(xb), Y(yLo)); ctx.lineTo(W, Y(yLo)); ctx.stroke();
          ctx.restore();
          drawLabel(sp.lbl, X(xb), Y(yHi), PAT_LBL);
        }
      });
    }
  }

  // Create Reusable Chart Cells (MAXC = 9)
  const gridEl = $('grid');
  const cells = [];

  function pivotScale(r, c) {
    if (!r || !c || !c.pvl || !c.pvl.length) return r;
    let lo = r.priceRange.minValue, hi = r.priceRange.maxValue;
    c.pvl.forEach(v => { if (v <= hi * 1.15 && v >= lo * 0.85) { hi = Math.max(hi, v); lo = Math.min(lo, v); } });
    r.priceRange.minValue = lo; r.priceRange.maxValue = hi; return r;
  }

  let trackerCell = null;
  function makeCell(i, container, tracker = null) {
    let c;
    const cell = document.createElement('div'); cell.className = 'cell';
    const h1 = document.createElement('div'); h1.className = 'cell-head';
    const cwrap = document.createElement('div'); cwrap.className = 'chart-wrap';
    const el = document.createElement('div'); el.className = 'chart';
    const h2 = document.createElement('div'); h2.className = 'hover-legend';
    const shade = document.createElement('div');
    shade.className = 'forward-shade';
    shade.hidden = true;
    cwrap.append(el,shade);
    cell.appendChild(h1); cell.appendChild(h2); cell.appendChild(cwrap);
    container.appendChild(cell);

    const chart = LW.createChart(el, {
      autoSize: true,
      layout: { background: { type: LW.ColorType.Solid, color: '#ffffff' }, textColor: '#50647d', fontSize: 11, fontFamily: 'Segoe UI, sans-serif' },
      grid: { vertLines: { color: '#f4f7fa' }, horzLines: { color: '#e9eff5' } },
      rightPriceScale: { borderColor: '#e4e7ef', scaleMargins: { top: 0.08, bottom: 0.18 } },
      timeScale: { borderColor: '#e4e7ef', timeVisible: false, secondsVisible: false },
      crosshair: { mode: LW.CrosshairMode.Normal, vertLine: {color:'#8299b2'}, horzLine: {color:'#8299b2'} },
      localization: { locale: 'en-IN' },
      handleScroll: !!tracker, handleScale: !!tracker
    });

    const candle = chart.addSeries(LW.CandlestickSeries, {
      upColor: UP, downColor: DOWN, borderUpColor: UP, borderDownColor: DOWN, wickUpColor: UP, wickDownColor: DOWN,
      autoscaleInfoProvider: orig => pivotScale(orig(), c)
    });
    const ln = chart.addSeries(LW.LineSeries, {
      color: LN_COL, lineWidth: LN_WIDTH, priceLineVisible: false, lastValueVisible: false, crosshairMarkerRadius: 4
    });
    const avS = Array.from({ length: AV_MAX }, () => chart.addSeries(LW.LineSeries, {
      color: AV_COL, lineWidth: AV_WIDTH, priceLineVisible: false, lastValueVisible: true,
      crosshairMarkerVisible: false, autoscaleInfoProvider: () => null
    }));
    const prevAvS = chart.addSeries(LW.LineSeries, {
      color: '#d32f2f', lineWidth: 2, lineStyle: LW.LineStyle.Dashed,
      priceLineVisible: false, lastValueVisible: true, crosshairMarkerVisible: false, autoscaleInfoProvider: () => null
    });
    const vol = chart.addSeries(LW.HistogramSeries, {
      priceScaleId: 'vol', priceFormat: { type: 'volume' }, lastValueVisible: false, priceLineVisible: false
    });
    vol.priceScale().applyOptions({ scaleMargins: { top: 0.84, bottom: 0 } });
    const vsma = chart.addSeries(LW.LineSeries, {
      color: '#455a64', lineWidth: 1, priceScaleId: 'vol', priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false
    });
    const emaS = EMAS.map(n => chart.addSeries(LW.LineSeries, {
      color: ECOL[n], lineWidth: EW[n], priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false
    }));

    c = {
      tracker, i, cell, el, shade, h1, h2, chart, candle, ln, avS, prevAvS, vol, vsma, emaS,
      rs: null, hd: null, ind: '', sym: null, bars: [], ema: {}, r: [], rl: [], pc: [], ad: [], hdv: [], hsv: [], tr: [],
      hi: null, pls: [], pvl: [], pvs: null
    };

    chart.timeScale().subscribeVisibleLogicalRangeChange(() => {
      if (c.future) positionShade(c);
    });
    if (!tracker) cell.addEventListener('mouseenter', () => { hov = c; });
    cell.addEventListener('mouseleave', () => { if (hov === c) hov = null; });
    chart.subscribeCrosshairMove(p => {
      let idx = -1;
      if (p && p.time) { const t = fmtTime(p.time); idx = c.bars.findIndex(r => r[0] === t); }
      paintRow(c, idx < 0 ? c.bars.length - 1 : idx);
      if (!tracker && focusTv() && !focusSync.on) syncFocus(c, p && p.time ? fmtTime(p.time) : null);
    });
    cell.addEventListener('dblclick', e => {
      if (e.altKey || !c.sym || e.target.closest('.cell-head')) return;
      if (tracker) return c.tracker.expand();
      if (replay) return replayFocus(c.sym.tv);
      if (state.focus) exitFocus(); else enterFocus(c.sym.tv);
    });
    chart.subscribeClick(p => {
      if (c.tracker?.replaying) return;
      if (!p?.time || !(p.sourceEvent?.altKey || c.tracker?.drawing || replay?.drawing)) return;
      const t = fmtTime(p.time), k = c.bars.findIndex(r => r[0] === t);
      if (k >= 0) {
        if (c.tracker) c.tracker.disarm();
        if (replay && !c.tracker) openReplayTools(c,k);
        else openPivotMenu(c,k);
      }
    });
    new ResizeObserver(() => requestAnimationFrame(() => applyRange(c))).observe(el);
    return c;
  }
  for (let i = 0; i < MAXC; i++) cells.push(makeCell(i, gridEl));

  function trackerPlot(el, options, sym) {
    if (!trackerCell) trackerCell = makeCell(-1, el, options);
    if (trackerCell.cell.parentNode !== el) el.appendChild(trackerCell.cell);
    trackerCell.tracker = options;
    renderCell(trackerCell, sym);
  }

  // Panes & Height Slider
  const indN = () => Number(state.rsi) + Number(state.hd) + Number(state.rankPane);
  const rhMax = () => indN()===3 ? 20 : (indN() === 2 ? 35 : 50);

  function syncRh() {
    const v = Math.min(state.rh, rhMax());
    const el = $('rh');
    el.max = rhMax(); el.value = v;
    $('rhv').textContent = v + '%';
    $('rhw').style.display = indN() ? '' : 'none';
  }

  function ensurePanes(c) {
    const opts = c.tracker || state;
    const sig = (opts.rsi ? 'r' : '') + (opts.hd ? 'h' : '') + (opts.rankPane ? 's' : '');
    if (c.ind === sig) return;
    if (c.ranks) { c.chart.removeSeries(c.ranks.base); c.ranks=null; }
    if (c.rs) { c.chart.removeSeries(c.rs.line); c.chart.removeSeries(c.rs.rail); c.rs = null; }
    if (c.hd) { c.chart.removeSeries(c.hd.line); c.chart.removeSeries(c.hd.sma); c.chart.removeSeries(c.hd.zero); c.hd = null; }
    if (typeof c.chart.removePane === 'function') {
      const p = c.chart.panes();
      for (let k = p.length - 1; k >= 1; k--) if (typeof p[k].getSeries === 'function' && p[k].getSeries().length === 0) c.chart.removePane(k);
    }
    c.ind = sig;
    let pane = 1;
    if (opts.rsi) {
      const line = c.chart.addSeries(LW.LineSeries, {
        color: LIME, lineWidth: 2, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false,
        priceFormat: { type: 'price', precision: 2, minMove: 0.01 }
      }, pane);
      line.priceScale().applyOptions({ scaleMargins: { top: 0.1, bottom: 1 - RAIL_TOP + 0.08 } });
      line.createPriceLine({ price: 0, color: '#9aa0ad', lineWidth: 1, lineStyle: LW.LineStyle.Dashed, axisLabelVisible: false });
      const rail = c.chart.addSeries(LW.HistogramSeries, {
        priceScaleId: 'rail', priceLineVisible: false, lastValueVisible: false,
        autoscaleInfoProvider: () => ({ priceRange: { minValue: 0, maxValue: 1 } })
      }, pane);
      rail.priceScale().applyOptions({ scaleMargins: { top: RAIL_TOP, bottom: 0 } });
      const circle=new SpreadCircle();
      line.attachPrimitive(circle);
      const readout=new RankPane.Readout();
      line.attachPrimitive(readout);
      c.rs = { line, rail, circle, readout };
      pane++;
    }
    if (opts.hd) {
      const fmt2 = { type: 'custom', formatter: fmtD, minMove: 0.01 };
      const zero = c.chart.addSeries(LW.LineSeries, {
        lineVisible: false, pointMarkersVisible: true, pointMarkersRadius: HD_ZERO_R,
        priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, priceFormat: fmt2
      }, pane);
      const line = c.chart.addSeries(LW.LineSeries, {
        color: HD_LINE, lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, priceFormat: fmt2,
        autoscaleInfoProvider: orig => {
          const r = orig(); if (r === null) return r;
          r.priceRange.minValue = Math.min(r.priceRange.minValue, 0);
          r.priceRange.maxValue = Math.max(r.priceRange.maxValue, 0);
          return r;
        }
      }, pane);
      line.priceScale().applyOptions({ scaleMargins: { top: 0.12, bottom: 0.12 } });
      const sma = c.chart.addSeries(LW.LineSeries, {
        color: HD_SMA, lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, priceFormat: fmt2
      }, pane);
      let prim = null;
      try { prim = new HdFill(); line.attachPrimitive(prim); } catch (_) { prim = null; }
      const readout=new RankPane.Readout();
      line.attachPrimitive(readout);
      c.hd = { line, sma, prim, zero, readout };
      pane++;
    }
    if(opts.rankPane){
      const base=c.chart.addSeries(LW.LineSeries,{
        priceScaleId:'rs-rank',lineVisible:false,lastValueVisible:false,
        priceLineVisible:false,crosshairMarkerVisible:false
      },pane);
      const plot=new RankPane.Plot(!!c.tracker);
      base.attachPrimitive(plot);
      c.ranks={base,plot};
    }
    applyPaneHeights(c);
  }

  function applyPaneHeights(c) {
    const n = c.tracker ? Number(!!c.rs) + Number(!!c.hd) + Number(!!c.ranks) : indN(); if (!n) return;
    const p = c.chart.panes(); if (p.length < 2) return;
    const h = c.tracker ? 17 : Math.min(state.rh, rhMax());
    const extra=c.tracker && c.ranks ? (n===3?5:10) : 0;
    p[0].setStretchFactor(100 - n * h - extra);
    for (let k = 1; k < p.length; k++) p[k].setStretchFactor(h+(k===p.length-1?extra:0));
  }

  function positionShade(c) {
    const scale = c.chart.timeScale();
    // Lightweight Charts accepts integer bar indices. Place the divider
    // halfway between the last replay candle and the first revealed one.
    const left = scale.logicalToCoordinate(c.bars.length - 1);
    const right = scale.logicalToCoordinate(c.bars.length);
    if (left == null || right == null) return;
    const edge = (left + right) / 2;
    c.shade.style.left = Math.max(0, Math.min(scale.width(), edge)) + 'px';
    c.shade.style.width = Math.max(0, scale.width() - Math.max(0,edge)) + 'px';
    c.shade.style.bottom = scale.height() + 'px';
  }

  function applyRange(c) {
    const n = c.bars.length;
    if (!n) return;
    const N = c.tracker ? Math.min(n, NTF[tfOf(c)] || 80) : NTF[tfOf(c)] || 52;
    c.chart.timeScale().setVisibleLogicalRange({ from: n - N - 1, to: n + c.future + 2 });
    if (c.future) requestAnimationFrame(() => { if(c.future) positionShade(c); });
  }

  function applyLayout() {
    const L = focusTv() ? [2, 2] : (LAYOUTS[state.layout] || LAYOUTS['2x2']);
    PER = L[0] * L[1];
    gridEl.style.gridTemplateColumns = 'repeat(' + L[0] + ',1fr)';
    gridEl.style.gridTemplateRows = 'repeat(' + L[1] + ',1fr)';
    cells.forEach((c, i) => { c.cell.style.display = i < PER ? '' : 'none'; });
  }

  // Icons & Badges
  const flagSvg = col => {
    const c = col ? FHEX[col] : '#9aa0ad';
    return '<svg width="14" height="14" viewBox="0 0 16 16"><path d="M3 1.5v13" stroke="' + c + '" stroke-width="1.6" stroke-linecap="round" fill="none"/><path d="M3.8 2.5h9l-2.2 3.2 2.2 3.2h-9z" fill="' + (col ? c : 'none') + '" stroke="' + c + '" stroke-width="1.3" stroke-linejoin="round"/></svg>';
  };
  const wlSvg = on => {
    const c = on ? '#2962ff' : '#9aa0ad';
    return '<svg width="13" height="14" viewBox="0 0 14 16"><path d="M2.5 1.5h9v13l-4.5-3.4-4.5 3.4z" fill="' + (on ? c : 'none') + '" stroke="' + c + '" stroke-width="1.4" stroke-linejoin="round"/></svg>';
  };
  const bellSvg = (col, fill) => '<svg width="14" height="14" viewBox="0 0 16 16"><path d="M8 1.8c-2.4 0-4 1.8-4 4.2v2.4L2.8 10.6v.9h10.4v-.9L12 8.4V6c0-2.4-1.6-4.2-4-4.2z" fill="' + (fill ? col : 'none') + '" stroke="' + col + '" stroke-width="1.3" stroke-linejoin="round"/><path d="M6.4 13.2a1.7 1.7 0 0 0 3.2 0" fill="none" stroke="' + col + '" stroke-width="1.3" stroke-linecap="round"/></svg>';

  const inLists = tv => wls.filter(l => l.symbols.includes(tv)).map(l => l.name);
  const alOf = tv => alerts.filter(a => a.tv === tv);
  const evOf = tv => aevents.filter(e => e.tv === tv);
  const isDone = a => !!(astate[a.id] && astate[a.id].done);
  const pvOf = tv => pivots.filter(p => p.tv === tv);
  const avOf = tv => avwaps.filter(a => a.tv === tv);

  function ruleText(a) {
    const tail = a.tf === 'D' ? '' : (a.live ? (a.type === 'price' ? ', any daily close' : ', running bar') : ', finished bar');
    if (a.type === 'rsi') return TFL[a.tf] + ' RSI spread crosses ' + a.dir + ' 0' + tail;
    if (a.type === 'hd') return TFL[a.tf] + ' haDelta crosses ' + a.dir + (a.ref === 'sma' ? ' SMA3' : ' 0') + tail;
    if (a.type === 'av') return TFL[a.tf] + ' close ' + a.dir + ' AVWAP ' + a.ad + tail;
    return TFL[a.tf] + ' close ' + a.dir + ' ' + a.level + tail;
  }
  const evTag = e => (e.type === 'price' || e.type === 'av' ? (e.dir === 'above' ? 'BREAKOUT' : 'BREAKDOWN') : (e.dir === 'above' ? 'BUY' : 'SELL'));
  const evText = e => ruleText(e) + ' on ' + shortDate(e.date);

  function athBadge(s) {
    const f = state.flt;
    if (!f.aton || s.ath == null) return '';
    let v, lab;
    if (f.atr[0] === 'b') { v = s.dath; lab = 'ATH'; }
    else {
      const p = s.path && s.path[f.attf];
      if (!p) return '';
      v = (s.last / p - 1) * 100; lab = 'old ATH';
    }
    if (v == null) return '';
    return '<span class="bdg up"><span class="k">' + lab + '</span>' + (v > 0 ? '+' : '') + v.toFixed(1) + '%</span>';
  }

  function paintHead(c) {
    const s = c.sym;
    if (!s) { c.h1.innerHTML = ''; c.h2.innerHTML = ''; c.h2.dataset.html = ''; return; }
    const tf = tfOf(c);
    if (c.tracker) {
      c.h1.innerHTML = '<b>'+tradingView.link(s.tv,s.s,tf,chartType(c))+'</b><span class="tf-tag">'+TFNAME[tf]+'</span><span class="hv"></span><span class="meta">'+esc(s.last_day)+'</span>';
      return;
    }
    if (replay) {
      const record = s.k==='idx' || (replay.focus && c.i!==0) ? '' :
        '<span class="actions"><button class="act-icon cv-note" data-cell="'+c.i+'" title="Record this replay date (K)" aria-label="Record '+esc(s.s)+'">'+icon('book')+'</button></span>';
      c.h1.innerHTML = '<b>'+esc(s.s)+'</b><span class="tf-tag">'+TFNAME[tf]+'</span><span class="meta">'+esc(s.last_day)+'</span><span class="hv"></span>'+record;
      return;
    }
    const fl = flags[s.tv], il = inLists(s.tv), ix = s.k === 'idx';
    const un = evOf(s.tv).filter(e => !e.seen), wait = alOf(s.tv).filter(a => !isDone(a));
    let bCol = '#9aa0ad', bFill = false, bTip = 'Set alert (key A)';
    if (un.length) { bCol = un[0].dir === 'above' ? UP : DOWN; bFill = true; bTip = un.length + ' new trigger(s)'; }
    else if (wait.length) { bCol = '#2962ff'; bFill = true; bTip = wait.length + ' alert(s) waiting'; }

    let rsHtml = '';
    const rating=s[StockRS.fields[chartRank]];
    if (state.rsb && !c.ranks && !ix && rating != null) {
      const rTip = StockRS.tip(StockRS.values(s)) +
        (s.rs_chg != null ? ' · 12M RS change over 1M ' + (s.rs_chg >= 0 ? '+' : '') + s.rs_chg : '');
      rsHtml = '<span class="rs-pill' + (rating >= 80 ? ' hi' : '') + '" title="' + rTip + '">RS '+StockRS.periods[chartRank]+' ' + rating + '</span>';
    }
    let whHtml = '';
    if ((state.wh || state.flt.won) && s.pct_52wh != null) {
      whHtml = '<span class="bdg' + (s.pct_52wh >= -5 ? ' up' : '') + '" title="Last close against 52-week high (' + fmt(s.h52) + ')"><span class="k">52WH</span>' + (s.pct_52wh > 0 ? '+' : '') + s.pct_52wh.toFixed(1) + '%</span>';
    }
    let brHtml = '';
    if (ix && s.br) {
      brHtml = '<span class="bdg' + (s.br[0] * 2 > s.br[1] ? ' up' : '') + '" title="Members above 10-week EMA">' + fraction(...s.br) + ' &gt;10W</span>';
    }
    let alRow = '';
    if (state.view === 'alert' && (!state.focus || c.i===0)) {
      const list = (state.alv === 'all' ? evOf(s.tv) : un).slice(0, 2);
      if (list.length) {
        alRow = '<div class="alrow">' + list.map(e => '<span class="bdg ' + (e.dir === 'above' ? 'up' : 'dn') + '"><span class="k">' + evTag(e) + '</span>' + esc(evText(e)) + '</span>').join(' ') + '</div>';
      }
    }
    let setupInline = '';
    const sid = patternId(s);
    if (sid && s.setups?.[sid] && (!state.focus || c.i===0)) {
      const hit = s.setups[sid];
      const stLbl = hit.stage === 'breakout' ? 'Breakout' : cap(hit.stage);
      setupInline = '<span class="setup-inline"><span class="q-badge st-' + esc(hit.stage) + '">' + esc(stLbl) + '</span>' +
        (hit.note ? '<span class="muted">' + esc(hit.note) + '</span>' : '') +
        (state.view === 'queue' ? '<b>' + esc(SETUP_CATALOG.find(m => m.id === sid)?.name) + '</b></span>' :
        '<button class="dis-x" data-cv-dis="' + esc(s.tv) + '" title="Remove this stock from the current setup screen">x</button></span>');
    }

    c.h1.innerHTML =
      (ix
        ? '<span class="idxn" data-list="' + esc(s.list) + '"' + (['ind','ref'].includes(s.g) ? ' data-mem="' + esc(s.tv) + '"' : '') + ' title="Open ' + s.n + ' member stocks">' + esc(s.s) + '</span>'
        : tradingView.link(s.tv,s.s,tf,chartType(c))) +
      (s.link ? '<a class="ref-link" href="https://www.tradingview.com/chart/?symbol='+encodeURIComponent(s.link)+'" target="_blank" rel="noopener" title="TradingView / '+esc(s.link)+'">'+esc(s.link.split(':')[1])+' &#8599;</a>' : '') +
      (ix ? '<span class="meta">' + (s.g==='ref' ? fraction(s.available,s.n)+' local' : s.n + ' stocks') + '</span>' :
       '<button class="stock-info" data-company="'+esc(s.tv)+'" aria-label="Memberships for '+esc(s.s)+'" title="Sector, industry and memberships (Shift+I)">'+esc(s.ex)+'<span> &#8964;</span></button>') +
      '<span class="tf-tag">' + TFNAME[tf] + '</span>' +
      '<span class="hv"></span>' + whHtml + athBadge(s) + brHtml + rsHtml + '<span class="actions">' +
      '<span class="act-icon flag" data-cell="' + c.i + '" title="' + (fl ? 'Flag: ' + fl + ' (click to change)' : 'Quick flag ' + state.dc + ' (key X). Right-click: palette') + '">' + flagSvg(fl) + '</span>' +
      (ix ? '' : '<span class="act-icon wl" data-cell="' + c.i + '" title="' + (il.length ? 'Watchlists: ' + esc(il.join(', ')) : 'Add to watchlist') + '">' + wlSvg(il.length > 0) + '</span>') +
      (ix ? '' : '<button class="act-icon cv-note" title="Add observation (K) or replay (B)" aria-label="Study ' + esc(s.s) + '" data-cell="' + c.i + '">' + icon('book') + '</button>') +
      '<span class="act-icon bell" data-cell="' + c.i + '" title="' + bTip + '">' + bellSvg(bCol, bFill) + '</span>' +
      '</span>' + setupInline + alRow;
    paintHv(c, c.hi);
  }

  function paintHv(c, i) {
    const el = c.h1.querySelector('.hv'); if (!el) return;
    const pc = c.pc[i], ad = c.ad[i], tr = c.tr && c.tr[i];
    if (el.dataset.bar === String(i)) return;
    el.dataset.bar = String(i);
    const real = c.sym[tfOf(c)].c;
    const close = real[real.length - c.bars.length + i]?.[4];
    el.innerHTML =
      '<strong title="Real close for the selected bar"><span class="k">Real</span>' + priceText(close) + '</strong>' +
      '<span class="' + (pc == null ? '' : (pc >= 0 ? 'up' : 'down')) + '" title="Change of real close vs previous bar">' + fpct(pc) + '</span>' +
      '<span class="adr" title="Daily ADR(20)%' + (tr != null ? '. Tightness ADR(5)/ADR(20) = ' + tr.toFixed(2) : '') + '"><span class="k">ADR</span>' + (ad == null ? '-' : ad.toFixed(2) + '%') + '</span>';
  }

  function paintRow(c, i) {
    if (!c.sym) return;
    c.hi = i; paintHv(c, i);
    const tone=v=>v==null?'#60738a':v>0?'#007861':'#c8364d';
    if(c.rs){
      const v=c.r[i], rail=c.rl[i], name=RAILNAME[tfOf(c)];
      const parts=[['RSI Spread'],[v==null?'—':(v>0?'+':'')+fmt(v),tone(v)]];
      if(name && rail)parts.push([name+(rail>0?' up':' down'),tone(rail)]);
      c.rs.readout.set(parts);
    }
    if(c.hd){
      const v=c.hdv[i], avg=c.hsv[i];
      c.hd.readout.set([['haDelta'],[v==null?'—':fmtD(v),tone(v)],['SMA3'],[avg==null?'—':fmtD(avg),tone(avg)]]);
    }
    c.ranks?.plot.hover(i);
    const b = c.bars[i];
    if (!b || (!c.tracker && !state.vals)) { c.h2.innerHTML = ''; c.h2.dataset.html = ''; return; }
    const cls = b[4] >= b[1] ? 'up' : 'down';
    let h = '<div class="row2 ' + cls + '"><span class="k">' + shortDate(b[0]) + ' ' + b[0].slice(2,4) + '</span>' +
      (chartType(c) === 'ha' ? '<b title="Heiken Ashi OHLC">HA</b>' : '') +
      '<span><span class="k">O</span>' + priceText(b[1]) + '</span><span><span class="k">H</span>' + priceText(b[2]) + '</span>' +
      '<span><span class="k">L</span>' + priceText(b[3]) + '</span><span><span class="k">C</span>' + priceText(b[4]) + '</span></div>';
    const ev = EMAS.filter(n => state.ema[n] && c.ema[n] && c.ema[n][i] != null)
      .map(n => '<span style="color:' + ECOL[n] + '"><span class="k">EMA' + n + '</span>' + fmt(c.ema[n][i]) + '</span>').join('');
    if (ev) h += '<div class="row2">' + ev + '</div>';
    if (c.h2.dataset.html !== h) {
      c.h2.dataset.html = h;
      c.h2.innerHTML = h;
    }
  }

  function sliceSeries(s, tf, c, N = NTF[tf] || 52) {
    const x = s[tf];
    const key = chartType(c) === 'ha' ? 'h' : 'c';
    const rc = x.c.map(q => q[4]);
    const pcAll = rc.map((q, j) => (j > 0 && rc[j - 1] ? (q / rc[j - 1] - 1) * 100 : null));
    const e = {};
    EMAS.forEach(n => { e[n] = (x.e[n] || []).slice(-N); });
    return {
      b: x[key].slice(-N),
      v: x.v.slice(-N),
      r: x.r.slice(-N),
      rl: (x.rail || []).slice(-N),
      pc: pcAll.slice(-N),
      ad: x.a.slice(-N),
      ib: (x[chartType(c) === 'ha' ? 'ibh' : 'ib'] || '').slice(-N),
      vs: (x.vs[state.vl] || x.vs['20'] || []).slice(-N),
      hd: x.hd.slice(-N),
      hs: x.hs.slice(-N),
      t: (x.t || []).slice(-N),
      fm: !!x.f,
      e
    };
  }

  // Even clearing an empty series makes Lightweight Charts rebuild its time
  // scale. Clear only on the transition from populated to empty.
  const populated = new WeakSet();
  function updateSeries(c, series, points) {
    if (points.length) populated.add(series);
    else if (!populated.delete(series)) return;
    replaySeries(series,points,!!replay || !!c.tracker?.replaying);
  }

  function drawPivotsAndAvwap(c, s) {
    const setOverlay = (series, points) => updateSeries(c, series, points);
    (c.pls || []).forEach(pl => c.candle.removePriceLine(pl));
    c.pls = []; c.pvl = [];
    if (!c.pvs) { c.pvs = new PvSeg(); try { c.candle.attachPrimitive(c.pvs); } catch (_) {} }
    if (!s) {
      c.pvs.setRows([]);
      c.avS.forEach(ser => setOverlay(ser, []));
      setOverlay(c.prevAvS, []);
      if (c.patOv) c.patOv.setSpec(null);
      return;
    }
    const lc = s.D.c[s.D.c.length - 1][4];
    if (c.future) c.pls.push(c.candle.createPriceLine({price:c.bars.at(-1)[4], color:'#416ca5',
      lineWidth:1, lineStyle:LW.LineStyle.Dotted, axisLabelVisible:true, title:''}));
    const rows = [];
    const marks = c.tracker?.replaying ? {pivots:pvOf(s.tv), av:avOf(s.tv).slice(0,AV_MAX)} : replay?.marks[s.tv];
    (marks ? marks.pivots.filter(p => pivotAvailable(p,s)) : pvOf(s.tv)).forEach(p => {
      c.pvl.push(p.lv);
      const e = p.until || pvEnd(p.tf, p.d);
      let k = -1;
      for (let j = c.bars.length - 1; j >= 0; j--) if (c.bars[j][0] <= e) { k = j; break; }
      rows.push({ lv: p.lv, k, color: lc > p.lv ? PV_UP : PV_WAIT });
    });
    c.pvs.setRows(rows);
    if (state.athl && s.ath) {
      c.pvl.push(s.ath);
      c.pls.push(c.candle.createPriceLine({ price: s.ath, color: ATH_COL, lineWidth: ATH_WIDTH, lineStyle: ATH_STYLE, axisLabelVisible: false, title: '' }));
    }
    const list = marks ? marks.av : (c.tracker || state.av) ? avOf(s.tv).slice(0, AV_MAX) : [];
    const tf = tfOf(c), have = new Set(c.bars.map(b => b[0]));
    const avPoints = (rows,day) => (rows[tf] || []).filter(p => have.has(p[0]))
      .concat(s.forward?.av?.[day]?.[tf] || []).map(([time,value]) => ({time,value}));
    c.avS.forEach((ser, k) => {
      const a = list[k], key = a ? a.tv + '|' + a.d : '';
      // Replay series must never read or populate the live chart cache.
      if (!marks && a && s.av?.[a.d] && !avc[key]) avc[key] = s.av[a.d];
      const avRows = a && (marks ? s.av?.[a.d] : avc[key]);
      if (!marks && a && !avRows && !avPend.has(key)) {
        avPend.add(key);
        fetchAv(a.tv, 'D', a.d, 'day').then(() => renderVisible()).catch(() => {}).finally(() => avPend.delete(key));
      }
      const pts = avRows ? avPoints(avRows,a.d) : [];
      // Show even a single developing bar. Use purple for practice anchors.
      const style = (a?.local ? 'practice' : 'saved') + (pts.length === 1 ? '-point' : '');
      c.avStyles ??= [];
      if (c.avStyles[k] !== style) {
        ser.applyOptions({color:a?.local ? '#8336be' : AV_COL, lineWidth:a?.local ? 2 : AV_WIDTH,
          pointMarkersVisible:pts.length===1, pointMarkersRadius:2.5});
        c.avStyles[k] = style;
      }
      setOverlay(ser, pts);
      pts.forEach(p => c.pvl.push(p.value));
    });

    // Automatic dashed Swing-High AVWAP preview (skip if AVWAP toggle is off OR saved AVWAP already exists on same anchor day)
    const preview = marks && !c.tracker ? {d:marks.preview,rows:s.av?.[marks.preview]} : s.preview_av;
    if ((c.tracker ? c.tracker.auto : state.av) && preview?.rows && !list.some(a => a.d === preview.d)) {
      const pPts = avPoints(preview.rows,preview.d);
      setOverlay(c.prevAvS, pPts);
      pPts.forEach(p => c.pvl.push(p.value));
    } else {
      setOverlay(c.prevAvS, []);
    }

    if (c.tracker) return;
    // Minimal BananaPatterns-style Setup Shape Overlay
    if (!c.patOv) { c.patOv = new PatternOverlay(); try { c.candle.attachPrimitive(c.patOv); } catch (_) {} }
    drawPatternShape(c, s);
  }

  function mapDateToBarIdx(bars, isoDate) {
    if (!isoDate || !bars || !bars.length) return -1;
    if (isoDate < bars[0][0]) return -1;
    for (let j = bars.length - 1; j >= 0; j--) {
      if (bars[j][0] <= isoDate) return j;
    }
    return 0;
  }

  function drawPatternShape(c, s) {
    if (!c.patOv) return;
    if (!state.pat || !s?.setups?.[patternId(s)]) {
      c.patOv.setSpec(null);
      return;
    }
    const g = s.setups[patternId(s)].geom;
    if (!g) { c.patOv.setSpec(null); return; }
    const b = c.bars, m = d => mapDateToBarIdx(b, d);
    let spec = null;
    if (g.kind === 'box' || g.kind === 'ceiling') {
      spec = { kind: g.kind, k1: m(g.t1), k2: m(g.t2), hi: g.hi, lo: g.lo, lbl: g.lbl };
      c.pvl.push(g.hi, g.lo);
    } else if (g.kind === 'vcp') {
      spec = { kind: 'vcp', k1: m(g.t1), k2: m(g.t2), piv: g.piv, lows: (g.lows || []).map(p => [m(p[0]), p[1]]), lbl: g.lbl };
      c.pvl.push(g.piv);
    } else if (g.kind === 'flag') {
      spec = { kind: 'flag', kp1: m(g.t_p1), p1: g.p1, kp2: m(g.t_p2), p2: g.p2, kf2: m(g.t_f2), f_lo: g.f_lo, lbl: g.lbl };
      c.pvl.push(g.p2, g.f_lo);
    } else if (g.kind === 'cup_handle') {
      spec = { kind: 'cup_handle', kl: m(g.t_l), pl: g.p_l, km: m(g.t_m), pm: g.p_m, kr: m(g.t_r), pr: g.p_r, khe: m(g.t_he), hlo: g.h_lo, lbl: g.lbl };
      c.pvl.push(g.p_r, g.p_m);
    } else if (g.kind === 'wedge') {
      spec = { kind: 'wedge', ku1: m(g.t_u1), u1: g.u1, ku2: m(g.t_u2), u2: g.u2, kl1: m(g.t_l1), l1: g.l1, kl2: m(g.t_l2), l2: g.l2, kend: m(g.t_end), lbl: g.lbl };
      c.pvl.push(g.u2, g.l2);
    } else if (g.kind === 'rising_cup') {
      spec = { kind: 'rising_cup', k1: m(g.t1), ktr: m(g.t_tr), k2: m(g.t2), piv: g.piv, lo: g.lo, lbl: g.lbl };
      c.pvl.push(g.piv, g.lo);
    } else if (g.kind === 'burst') {
      spec = { kind: 'burst', kb: m(g.t_bar), hi: g.hi, lo: g.lo, lbl: g.lbl };
    }
    c.patOv.setSpec(spec);
  }

  function renderCell(c, s) {
    const setOverlay = (series, points) => updateSeries(c, series, points);
    ensurePanes(c);
    c.cell.style.visibility = s ? 'visible' : 'hidden';
    c.sym = s || null;
    if (!s) {
      c.bars = []; c.ema = {}; c.pc = []; c.ad = [];
      drawPivotsAndAvwap(c, null);
      paintHead(c);
      return;
    }
    const tf = tfOf(c);
    let d = sliceSeries(s, tf, c);
    c.bars = d.b; c.ema = d.e; c.r = d.r; c.rl = d.rl; c.pc = d.pc; c.ad = d.ad; c.hdv = d.hd; c.hsv = d.hs; c.tr = d.t;
    // Only plotted points extend past the cutoff. Hover, drawings, notes
    // and the legend keep their original historical arrays.
    const last = d.b.length - 1, isLn = chartType(c) === 'l';
    c.future = s.forward?.[tf].c.length || 0;
    c.shade.hidden = !c.future;
    if (c.future) {
      const tail = sliceSeries(s.forward, tf, c, c.future);
      d = {...d, e:{...d.e}};
      for (const key of ['b','v','r','rl','vs','hd','hs','ib']) d[key] = d[key].concat(tail[key]);
      for (const n of EMAS) d.e[n] = d.e[n].concat(tail.e[n]);
    }
    const precision = s.last > 0 && s.last < 1 ? 4 : 2;
    if (c.precision !== precision) {
      const priceFormat = {type: 'price', precision, minMove: 10 ** -precision};
      [c.candle, c.ln, c.prevAvS, ...c.avS, ...c.emaS].forEach(series => series.applyOptions({priceFormat}));
      c.precision = precision;
    }

    setOverlay(c.candle, d.b.map((r, k) => {
      const p = { time: r[0], open: r[1], high: r[2], low: r[3], close: r[4] };
      if (isLn) { p.color = CLEAR; p.borderColor = CLEAR; p.wickColor = CLEAR; return p; }
      if (state.ib && d.ib[k] === '1') {
        const z = (r[4] >= r[1] ? IB.up : IB.dn)[k === last ? 'now' : 'past'];
        p.color = z.fill; p.borderColor = z.edge; p.wickColor = z.edge;
      }
      return p;
    }));
    setOverlay(c.ln, isLn ? d.b.map(r => ({ time: r[0], value: r[4] })) : []);
    if (c.lineMode !== isLn || c.revealed !== !!c.future) {
      c.revealed = !!c.future;
      c.candle.applyOptions({ lastValueVisible: !isLn && !c.future, priceLineVisible: !isLn && !c.future });
      c.ln.applyOptions({ lastValueVisible: isLn && !c.future, priceLineVisible: isLn && !c.future });
      for (const line of [...c.avS,c.prevAvS]) line.applyOptions({lastValueVisible:!c.future});
      c.lineMode = isLn;
    }

    setOverlay(c.vol, d.b.map((r, k) => {
      const v = d.v[k], m = d.vs[k], up = r[4] >= r[1];
      let col = up ? UPV : DOWNV;
      if (m && state.vc) {
        if (up && v >= VCLX * m) col = VCLXC;
        else if (v < VDRY * m && !(d.fm && k === last)) col = VDRYC;
      }
      return { time: r[0], value: v, color: col };
    }));
    setOverlay(c.vsma, state.vln ? d.b.map((r, k) => (d.vs[k] == null ? { time: r[0] } : { time: r[0], value: d.vs[k] })) : []);
    EMAS.forEach((n, k) => setOverlay(c.emaS[k], state.ema[n] ? d.b.map((r, j) => (d.e[n][j] == null ? { time: r[0] } : { time: r[0], value: d.e[n][j] })) : []));

    if (c.rs) {
      c.rs.circle.setValues(c.r);
      setOverlay(c.rs.line, d.b.map((row, j) => {
        const v = d.r[j]; if (v == null) return { time: row[0] };
        const ref = d.r[j + 1] == null ? v : d.r[j + 1];
        return { time: row[0], value: v, color: ref > 0 ? LIME : RSIRED };
      }));
      setOverlay(c.rs.rail, d.rl.length ? d.b.map((row, j) => ({ time: row[0], value: 1, color: RAILC[d.rl[j]] })) : []);
    }
    if (c.hd) {
      setOverlay(c.hd.line, d.b.map((r, j) => (d.hd[j] == null ? { time: r[0] } : { time: r[0], value: d.hd[j] })));
      setOverlay(c.hd.sma, d.b.map((r, j) => (d.hs[j] == null ? { time: r[0] } : { time: r[0], value: d.hs[j] })));
      setOverlay(c.hd.zero, d.b.map((r, j) => (d.hd[j] == null ? { time: r[0] } : { time: r[0], value: 0, color: d.hd[j] > 0 ? HD_ZERO_UP : HD_ZERO_DN })));
      if (c.hd.prim) c.hd.prim.setRows(d.b.map((r, j) => ({ t: r[0], a: d.hd[j], b: d.hs[j] })).filter(q => q.a != null && q.b != null));
    }

    if(c.ranks){
      setOverlay(c.ranks.base,d.b.map(r=>({time:r[0],value:0})));
      c.ranks.plot.load(s,d.b,last);
    }
    drawPivotsAndAvwap(c, s);
    applyRange(c);
    paintHead(c);
    paintRow(c, last);
  }

  // Local-Only Page Fetching + Silent Prefetch
  // Collapse overlapping requests from page flips and prefetch. Never reuse a
  // late response under a different setup, or across a data refresh.
  const pending = new Map();
  let epoch = 0, renderSeq = 0, loadingPage = false, loadingQuery = false;
  const setupKey = () => state.view === 'setup' ? state.setupId : state.view === 'queue' ? queue.patterns : '';
  // Only the Rising Cup response adds an anchored VWAP preview.
  const chartCacheKey = (tv, setup = setupKey()) => tv + '|' + (setup === 'swing' ? 'swing' : setup === 'rising_cup' || setup?.[tv] === 'rising_cup' ? 'rising_cup' : '');
  function clearCharts() {
    MarketMatrix.clearPreviews();
    epoch++; ++renderSeq; ++prefetchSeq; foreground = null; pending.clear(); chartCache.clear(); RankPane.clear();
    Object.keys(avc).forEach(key => delete avc[key]);
  }
  function gridBusy() { return loadingPage || loadingQuery; }
  function showLoading() {
    $('loading').hidden = !gridBusy();
    $('grid').setAttribute('aria-busy', gridBusy());
  }
  function cacheCharts(data, setup) {
    Object.entries(data.charts || {}).forEach(([tv, obj]) => {
      const key = chartCacheKey(tv, setup);
      chartCache.delete(key);
      chartCache.set(key, obj);
      if (obj.av) Object.entries(obj.av).forEach(([d, rows]) => { avc[tv + '|' + d] = rows; });
    });
    while (chartCache.size > 256) {
      const first = chartCache.keys().next().value;
      const item = chartCache.get(first);
      chartCache.delete(first);
      if (trackerCell?.sym === item || cells.some(c => c.sym === item)) chartCache.set(first, item);
    }
  }
  async function loadPageFromLocal(syms, setup = setupKey()) {
    const version = epoch;
    const missing = [], jobs = new Set();
    for (const tv of new Set(syms)) {
      const key = chartCacheKey(tv, setup);
      if (!tv) continue;
      if (chartCache.has(key)) continue;
      if (pending.has(key)) jobs.add(pending.get(key));
      else missing.push(tv);
    }
    if (missing.length) {
      const job = fetch('/api/page', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({symbols: missing, swing_preview: setup === 'swing', setup_id: typeof setup === 'string' && setup !== 'swing' ? setup : '',
          preview_symbols: missing.filter(tv => setup?.[tv] === 'rising_cup')})
      }).then(r => {
        if (!r.ok) throw new Error('Page unavailable');
        return r.json();
      }).then(data => {
        if (version === epoch) cacheCharts(data, setup);
      }).finally(() => {
        if (version === epoch) missing.forEach(tv => pending.delete(chartCacheKey(tv, setup)));
      });
      missing.forEach(tv => pending.set(chartCacheKey(tv, setup), job));
      jobs.add(job);
    }
    await Promise.all(jobs);
  }
  // Fetch one grid at a time. A turn must never wait for symbols on the
  // opposite side. Replan after every navigation, including a reversal.
  let prefetchSeq = 0, previousList, previousStart = 0, direction = 1, prefetchJob = null;
  async function prefetchAdjacent() {
    const seq = ++prefetchSeq, list = curSyms;
    const step = state.focus ? 1 : PER;
    const start = state.focus ? list.indexOf(state.focus) : state.page * step;
    if (start < 0 || !list.length || state.tab !== 'chartview') return;
    if (list !== previousList) direction = 1;
    else if (start !== previousStart) direction = Math.sign(start - previousStart);
    previousList = list;
    previousStart = start;
    const offsets = [direction, 2 * direction, -direction, 3 * direction];
    if (prefetchJob) await prefetchJob;
    for (const offset of offsets) {
      if (seq !== prefetchSeq || state.tab !== 'chartview') return;
      const from = start + step * offset;
      if (from < 0 || from >= list.length) continue;
      const wanted = list.slice(from, from + step).filter(tv => !chartCache.has(chartCacheKey(tv)));
      if (!wanted.length) continue;
      prefetchJob = loadPageFromLocal(wanted).catch(() => {});
      await prefetchJob;
      prefetchJob = null;
    }
  }

  // Holding an arrow can move faster than a cold SQLite read. Allow a single
  // visible-page job and drop superseded destinations before issuing more.
  let foreground = null;
  // Historical charts live only inside this dialog. The saved query and page
  // stay untouched even if none of these names would pass on the chosen day.
  const rpDialog = $('grid-replay');
  $('rp-type').innerHTML = $('g-type').innerHTML;
  $('rp-tf').innerHTML = $('g-tf').innerHTML;
  function replayDisplay() {
    $('rp-tf').hidden = !!replay.focus;
    for (const key of ['type','tf']) {
      for (const button of $('rp-'+key).children) {
        const on = button.dataset[key] === replay[key];
        button.classList.toggle('on',on);
        button.setAttribute('aria-pressed',on);
      }
    }
  }
  function changeReplayDisplay(key, value) {
    if (!value || replay[key]===value || (key==='tf' && replay.focus)) return;
    replay[key]=value;
    replayDisplay();
    if (replay.frame) paintReplay();
  }
  $('rp-type').onclick = e => changeReplayDisplay('type',e.target.dataset.type);
  $('rp-tf').onclick = e => changeReplayDisplay('tf',e.target.dataset.tf);
  function replayAnchors(r) {
    return Object.fromEntries(r.symbols.map(tv=>{
      const {av,preview}=r.marks[tv];
      return [tv,[...new Set([...av.map(a=>a.d),preview].filter(Boolean))]];
    }));
  }
  function pivotAvailable(p,s) {
    if (p.until) return p.until<=s.last_day;
    if (p.d>s.last_day) return false;
    // A W/M/Q pivot is stored against the first day of its candle. Keep
    // the closing price hidden while that candle is still developing.
    const bar=s[p.tf];
    return !bar.f || bar.c.at(-1)[0]!==p.d || p.created<=s.last_day;
  }
  function replayHint() {
    $('rp-tip').textContent = replay.drawing ? 'Click a bar for AVWAP or pivot · Draw again to cancel' :
      'Fixed selection · P or Alt+click to draw' + (replay.focus ? ' · D / W / M / Q' : ' · Double-click for Focus');
  }
  function setDrawing(on) {
    replay.drawing=on;
    $('rp-draw').setAttribute('aria-pressed',on);
    replayHint();
  }
  $('rp-draw').onclick=()=>{
    if (!replay.frame || replay.busy) return;
    pauseReplay();
    setDrawing(!replay.drawing);
  };
  function openReplayTools(c,index) {
    const r=replay, s=c.sym, tf=tfOf(c), bar=c.bars[index], tools=$('rp-tools');
    if (!s || !bar || !r.frame || r.busy || tools.open) return;
    pauseReplay();
    setDrawing(false);
    const d=bar[0], price=s[tf].c.find(row=>row[0]===d)?.[4], marks=r.marks[s.tv];
    if (!Number.isFinite(price))return;
    const rows=(arr,kind)=>arr.map((m,i)=>{
      const pivot=kind==='pivots';
      if (pivot ? !pivotAvailable(m,s) : m.d>s.last_day) return '';
      const title=pivot ? 'Pivot · '+TFNAME[m.tf]+' · '+m.d+' · '+priceText(m.lv) :
        'AVWAP · '+m.d+' · '+(s.av?.[m.d]?.D?.at(-1)?.[1] != null ? priceText(s.av[m.d].D.at(-1)[1]) : 'No volume');
      return '<div class="rp-mark"><span>'+esc(title)+'</span><button class="btn btn-sm" data-kind="'+kind+'" data-index="'+i+'">'+(m.local?'Remove':'Hide')+'</button></div>';
    }).join('');
    const addAv = s.k==='idx' ? '' : tf==='D' ?
      '<button class="btn btn-primary" data-anchor="day">AVWAP from this day</button>' :
      '<button class="btn btn-primary" data-anchor="hi">AVWAP from high day</button><button class="btn" data-anchor="lo">From low day</button>';
    tools.innerHTML='<div class="rp-mark"><b>'+esc(s.s)+' · '+TFNAME[tf]+' · '+d+'</b><button class="btn btn-sm" data-close>Close</button></div>'+
      '<p>Through '+s.last_day+' · Changes last until you exit replay.</p>'+
      '<div class="rp-choices">'+addAv+'<button class="btn" data-pivot>Pivot at real close '+priceText(price)+'</button></div>'+
      rows(marks.av,'av')+rows(marks.pivots,'pivots')+
      '<div class="rp-mark"><span id="rp-error" role="status"></span><button class="btn btn-sm" data-reset>Restore saved lines</button></div>';
    tools.showModal();
    const error=$('rp-error');
    const finish=()=>{
      tools.close();
      r.cache.clear();
      paintReplay();
    };
    tools.onclick=async e=>{
      const button=e.target.closest('button');
      if (!button)return;
      const action=button.dataset;
      if ('close' in action) return tools.close();
      if ('reset' in action){
        marks.av=avOf(s.tv);
        marks.pivots=pvOf(s.tv);
        tools.close();r.cache.clear();
        seekReplay(r.index);
        return;
      }
      if (action.kind) {
        marks[action.kind].splice(+action.index,1);
        return finish();
      }
      if ('pivot' in action) {
        if(marks.pivots.some(p=>p.tf===tf && p.d===d && p.lv===price))return error.textContent='Pivot already placed.';
        if(marks.pivots.length>=3)return error.textContent='Three pivots in use. Hide one first.';
        const until=d===s[tf].c.at(-1)[0]?s.last_day:null;
        marks.pivots.push({d,tf,lv:price,until,local:true});
        return finish();
      }
      if(!action.anchor)return;
      if(marks.av.length>=AV_MAX)return error.textContent='Three AVWAPs in use. Hide one first.';
      tools.querySelectorAll('button:not([data-close])').forEach(b=>b.disabled=true);
      error.textContent='Calculating…';
      try {
        const url=new URLSearchParams({tv:s.tv,tf,d,how:action.anchor,through:s.last_day});
        const response=await fetch('/api/avwap?'+url);
        if(!response.ok)throw Error('No anchor on this bar.');
        const anchor=await response.json();
        if(!tools.open || !button.isConnected || r!==replay)return;
        if(!anchor.rows.D?.length)throw Error('No trading volume since that anchor.');
        if(marks.av.some(a=>a.d===anchor.d))throw Error('AVWAP already placed.');
        // Freeze the resolved day, even when the rest of the week changes.
        marks.av.push({d:anchor.d,local:true});
        s.av ??= {};
        s.av[anchor.d]=anchor.rows;
        finish();
      } catch(err) {
        if(button.isConnected){
          error.textContent=err.message;
          tools.querySelectorAll('button').forEach(b=>b.disabled=false);
        }
      }
    };
  }
  function replayNote(stock) {
    if (!stock || stock.k==='idx' || replay.busy) return;
    pauseReplay();
    lab.note(stock,{replay:true});
  }
  function paintReplay() {
    const r = replay;
    if (r.layoutFocus !== r.focus) {
      r.layoutFocus = r.focus;
      applyLayout();
      replayDisplay();
    }
    for (let i = 0; i < MAXC; ++i) {
      const tv = i < PER && (r.focus || r.symbols[i]);
      const chart = tv && r.frame.charts[tv], c = cells[i];
      if (tv && !chart) c.cell.dataset.unpriced = tv + ' · No prices by this date';
      else delete c.cell.dataset.unpriced;
      if (i < PER) renderCell(c, chart || null);
    }
    $('rp-title').textContent = r.focus ? 'Focus replay' : 'Grid replay';
    $('rp-grid').hidden = !r.focus || !!state.focus;
    replayHint();
    $('rp-status').textContent = r.frame.day + ' · ' + (r.days.length - 1 - r.days.indexOf(r.frame.day)) + ' sessions to latest';
    $('replay-stage').classList.remove('initial');
  }
  function replayFocus(tv) {
    if (!replay.frame || state.focus || replay.busy) return;
    replay.focus = replay.focus ? null : tv;
    paintReplay();
  }
  function pauseReplay() {
    clearTimeout(replay.timer);
    replay.playing = false;
    $('rp-play').textContent = 'Play';
  }
  // Fetch one frame ahead during playback. A cancelled step may populate
  // the bounded cache, but only the active request can change the screen.
  function replayFrame(r,day) {
    if (r.cache.has(day)) return r.cache.get(day);
    const job = chartRequest('/api/grid-replay', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({symbols:r.symbols,day,forward:r.forward,anchors:replayAnchors(r)})
    }).then(async response => {
      const frame = await response.json();
      if (!response.ok) throw Error(frame.error || 'Replay unavailable');
      return frame;
    });
    if (day) {
      r.cache.set(day,job);
      if (r.cache.size > 8) r.cache.delete(r.cache.keys().next().value);
      job.catch(() => { if (r.cache.get(day)===job) r.cache.delete(day); });
    }
    return job;
  }
  function scheduleStep() {
    const r = replay;
    if (!r.playing || r.busy) return;
    if (r.index >= r.days.length - 1) return pauseReplay();
    replayFrame(r,r.days[r.index+1]);
    r.timer = setTimeout(() => seekReplay(r.index + 1, true), 450);
  }
  function playReplay() {
    if (replay.playing) return pauseReplay();
    setDrawing(false);
    replay.playing = true;
    $('rp-play').textContent = 'Pause';
    scheduleStep();
  }
  function seekReplay(index, automatic = false, debounce = false) {
    const r = replay;
    if (!automatic) pauseReplay();
    clearTimeout(r.debounce);
    index = Math.max(0, Math.min(r.days.length - 1, index));
    r.index = index;
    if (!automatic) {
      $('rp-seek').value = index;
      $('rp-date').value = r.days[index] || '';
    }
    $('rp-prev').disabled = !index;
    $('rp-next').disabled = $('rp-end').disabled = $('rp-play').disabled = index >= r.days.length - 1;
    if (!automatic) {
      $('rp-status').textContent = r.frame ? 'Showing '+r.frame.day+' · Loading '+r.days[index] : 'Loading session…';
    }
    r.busy = true;
    const ticket = ++r.ticket;
    r.debounce = setTimeout(async () => {
      const day = r.days[index];
      try {
        const frame = await replayFrame(r,day);
        if (r !== replay || ticket !== r.ticket) return;
        if (!r.days.length) {
          r.days = frame.dates;
          $('rp-seek').max = r.days.length-1;
          $('rp-date').min = r.days[0];
          $('rp-date').max = r.days.at(-1);
          $('rp-date').disabled = $('rp-seek').disabled = false;
          r.cache.set(frame.day, frame);
          return seekReplay(r.days.length-1);
        }
        r.frame = frame;
        $('rp-seek').value = r.index;
        $('rp-date').value = frame.day;
        paintReplay();
        r.busy = false;
        scheduleStep();
      } catch (error) {
        if (r !== replay || ticket !== r.ticket) return;
        pauseReplay();
        r.busy = false;
        if (r.frame) {
          r.index = r.days.indexOf(r.frame.day);
          $('rp-date').value = r.frame.day;
          $('rp-seek').value = r.index;
          $('rp-prev').disabled = !r.index;
          $('rp-next').disabled = $('rp-end').disabled = $('rp-play').disabled = r.index===r.days.length-1;
        }
        $('rp-status').textContent = 'Could not load this date. ' + error.message;
      }
    }, debounce ? 95 : 0);
  }
  $('b-replay').onclick = () => {
    if (gridBusy() || $('sync-dot').classList.contains('busy')) return toast('Let Chartview finish loading first.');
    const symbols = state.focus ? [state.focus] : curSyms.slice(state.page*PER,(state.page+1)*PER);
    if (!symbols.length) return toast('Open a page of charts first.');
    closePops();
    const marks = Object.fromEntries(symbols.map(tv=>[tv,{
      av:avOf(tv), pivots:pvOf(tv),
      preview:state.av ? chartCache.get(chartCacheKey(tv))?.preview_av?.d : null
    }]));
    replay = {symbols, marks, focus:state.focus, type:state.type, tf:state.tf, days:[], ticket:0, cache:new Map()};
    $('rp-draw').setAttribute('aria-pressed','false');
    replayDisplay();
    $('replay-stage').classList.add('initial');
    $('rp-date').disabled = $('rp-seek').disabled = true;
    $('rp-date').value = '';
    $('rp-grid').hidden = true;
    $('rp-rankPane').setAttribute('aria-pressed',String(state.rankPane));
    $('rp-cross').hidden=!state.rsi;
    $('rp-cross').setAttribute('aria-pressed',String(state.crossCircle));
    $('rp-forward').setAttribute('aria-pressed','false');
    $('rp-title').textContent = 'Replay';
    $('rp-tip').textContent = '';
    $('replay-stage').append(gridEl);
    rpDialog.showModal();
    $('rp-exit').focus();
    seekReplay(0);
  };
  $('rp-grid').onclick = () => replayFocus(null);
  $('rp-prev').onclick = () => seekReplay(replay.index - 1);
  $('rp-next').onclick = () => seekReplay(replay.index + 1);
  $('rp-forward').onclick = () => {
    if (!replay.frame) return;
    replay.forward = !replay.forward;
    $('rp-forward').setAttribute('aria-pressed',String(replay.forward));
    replay.cache.clear();
    seekReplay(replay.index);
  };
  $('rp-play').onclick = playReplay;
  $('rp-end').onclick = () => seekReplay(replay.days.length-1);
  $('rp-seek').oninput = e => seekReplay(+e.target.value, false, true);
  $('rp-date').onchange = e => {
    if (e.target.value) seekReplay(replay.days.findLastIndex(d => d <= e.target.value));
  };
  $('rp-exit').onclick = () => rpDialog.close();
  rpDialog.onclose = () => {
    pauseReplay();
    clearTimeout(replay.debounce);
    replay = null;
    cells.forEach(c => delete c.cell.dataset.unpriced);
    $('wrap').prepend(gridEl);
    renderVisible();
  };
  function replayKeys(e) {
    if ($('rp-tools').open) return;
    if (!replay.frame || e.target === $('rp-date') || $('write-note').open || e.ctrlKey || e.altKey || e.metaKey) return;
    const key=e.key.toLowerCase();
    if (key==='p') return hov?.sym ? openReplayTools(hov,hov.hi) : $('rp-draw').click();
    if (key==='k') return replayNote((replay.focus ? cells[0] : hov)?.sym);
    if (['d','w','m','q'].includes(key)) return changeReplayDisplay('tf',key.toUpperCase());
    if (['c','h','l'].includes(key)) return changeReplayDisplay('type',key==='h'?'ha':key);
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      seekReplay(replay.index + (e.key === 'ArrowRight' ? 1 : -1), false, e.repeat);
    } else if (e.key === ' ') {
      e.preventDefault();
      if (!e.repeat) playReplay();
    }
  }

  async function renderVisible() {
    if (replay) return;
    if (state.tab === 'markets' && trackerCell?.cell.isConnected && trackerCell.sym)
      drawPivotsAndAvwap(trackerCell, trackerCell.sym);
    ++prefetchSeq;
    const seq = ++renderSeq;
    applyLayout();
    const targetSyms = state.focus ? [state.focus] : curSyms.slice(state.page * PER, (state.page + 1) * PER);
    loadingPage = targetSyms.some(tv => !chartCache.has(chartCacheKey(tv)));
    showLoading();
    try {
      if (loadingPage) {
        if (foreground) await foreground.catch(() => {});
        if (seq !== renderSeq) return;
        const job = loadPageFromLocal(targetSyms);
        foreground = job;
        try { await job; }
        finally { if (foreground === job) foreground = null; }
      }
    } catch (_) {
      if (seq === renderSeq) toast('Could not load this page. Check the local Chartview server.');
    } finally {
      if (seq === renderSeq) { loadingPage = false; showLoading(); }
    }
    if (seq !== renderSeq) return;
    if (!targetSyms.includes(selectedTv)) selectedTv = null;

    for (let i = 0; i < PER; i++) {
      const tv = state.focus ? state.focus : targetSyms[i];
      const key = tv && chartCacheKey(tv);
      const obj = key && chartCache.get(key);
      if (obj) { chartCache.delete(key); chartCache.set(key, obj); }
      renderCell(cells[i], obj);
    }

    const emp = $('empty');
    const hasContent = targetSyms.some(tv => chartCache.has(chartCacheKey(tv)));
    emp.style.display = hasContent ? 'none' : 'flex';
    if (!hasContent) {
      let msg = 'No symbols with data in this view.';
      if (activeFilterCount() > 0) msg = 'No stocks match the active filter rules.';
      else if (state.view === 'setup') msg = 'No active candidates in this setup screen.';
      else if (state.view === 'flag') msg = 'No flagged stocks yet. Click a flag icon (or press X) on a chart.';
      else if (state.view === 'wl') msg = 'This watchlist has no stocks with data.';
      else if (state.view === 'alert') msg = 'No alert triggers here.';
      else if (state.view === 'idx') msg = 'No indices yet. Put "IDX Name.csv" in data/lists and click Sync EOD.';
      else if (state.view === 'ind') msg = 'Run Sync EOD to load prices for the built-in industries.';
      emp.textContent = targetSyms.length ? 'Chart data unavailable for this page.' : msg;
      if (targetSyms.length || activeFilterCount()) {
        const action = document.createElement('button');
        action.className = 'btn btn-primary';
        action.textContent = targetSyms.length ? 'Retry' : 'Clear filters';
        action.onclick = () => targetSyms.length ? renderVisible() : $('b-flt-clear').click();
        emp.appendChild(action);
      }
    }

    updateToolbarUI();
    saveState();
    prefetchAdjacent();
  }

  async function runQuery(keepPage = false) {
    if (replay) return;
    const seq = ++querySeq, setup = setupKey();
    ++renderSeq; ++prefetchSeq;
    loadingPage = false; loadingQuery = true; showLoading();
    applyLayout();
    try { await fetchView(seq, setup, keepPage); }
    catch (e) {
      if (seq === querySeq) {
        console.error(e);
        $('empty').style.display = 'flex';
        $('empty').textContent = 'View unavailable. Check the local server and reload.';
      }
    } finally {
      if (seq === querySeq) { loadingQuery = false; showLoading(); }
    }
  }

  async function fetchView(seq, setup, keepPage) {
    if (!keepPage) state.page = 0;
    const r = await chartRequest('/api/query', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        queue: state.view === 'queue' ? queue.symbols : undefined,
        view: state.view, wl: state.wl, fc: state.fc, alv: state.alv, mem: state.mem,
        flt: state.flt, sort: state.sort, per_page: PER, page: state.page, focus: state.focus,
        setup_id: typeof setup === 'string' ? setup : '', setup_stage: state.setupStage, setup_scope: state.setupScope || 'all',
        include_charts: !setup
      })
    });
    if (!r.ok) throw new Error('Query failed');
    const data = await r.json();
    if (seq !== querySeq) return;
    lastScreen = state.view === 'setup' ? screenKey() : null;
    curSyms = data.symbols || [];
    gridBase=data.base || curSyms;
    symNames = data.names || {};
    totalInView = data.total || 0;
    if (data.asof) META.asof = data.asof;
    cacheCharts(data, setup);
    if (state.view === 'setup' && state.setupOrder?.key === screenKey()) {
      const rank = new Map(state.setupOrder.symbols.map((tv,i) => [tv,i]));
      curSyms = curSyms.filter(tv => rank.has(tv));
      if (!state.sort) curSyms.sort((a,b) => rank.get(a) - rank.get(b));
      totalInView = state.setupOrder.symbols.length;
    }

    applyLayout();
    pages = Math.max(1, Math.ceil(curSyms.length / PER));
    state.page = Math.min(state.page, pages - 1);

    $('symlist').innerHTML = curSyms.map(tv => '<option value="' + esc(symNames[tv] || tv.split(':')[1] || tv) + '">').join('');
    await renderVisible();
  }

  // =========================================================================
  // TAB 2: OVERVIEW / MARKET PULSE
  // =========================================================================
  const pulse = window.createPulse($, (symbols, title) => lab.charts(symbols.map(tv=>({tv})),null,title));
  const leaders = window.createLeaders($,esc,(family,tv)=>{
    markets.targetTracker(family,tv);
    switchTab('markets');
  });
  let overviewSeq = 0;
  async function loadOverview() {
    const seq = ++overviewSeq;
    $('ov-leaders').hidden=true;
    $('ov-sub').textContent = 'Updating market breadth…';
    const r = await chartRequest('/api/overview');
    if (seq !== overviewSeq || !r.ok) return;
    const d = await r.json();
    if (seq !== overviewSeq) return;
    if (!d.total) {
      $('ov-sub').textContent = 'No cached stocks yet. Run Sync EOD.';
      return;
    }
    $('ov-sub').textContent = d.total.toLocaleString('en-US') + ' stocks in the current universe · ' + (d.asof || '');
    pulse.start(d.breadth, d.priced);
    leaders(META.market==='us');
    chartRequest('/api/breadth').then(r => {
      if (!r.ok) throw Error();
      return r.json();
    }).then(data => {
      if (seq === overviewSeq) pulse.show(data);
    }).catch(() => {
      if (seq === overviewSeq) pulse.error();
    });

    // Setup summary cards
    const cards = d.setups || [];
    const maxCount = Math.max(1, ...cards.map(c => c.total));
    const stages = ['forming','breakout','climbing'];
    $('ov-setups').innerHTML =
      '<table class="data-table activity"><thead><tr><th>Pattern</th><th>Matches</th><th>Forming</th><th>Breakout</th><th>Climbing</th><th>Total</th></tr></thead><tbody>' +
      cards.map(c => {
        const sample = c.sample.length ? 'Highest 3M RS · ' + c.sample.join(', ') : 'No active matches';
        const stageButton = stage => '<td><button class="stage-count st-' + stage + '" data-stage="' + stage +
          '" title="Open ' + esc(c.name) + ' / ' + stage + '" ' + (!c[stage] ? 'disabled' : '') + '>' + c[stage] + '</button></td>';
        return '<tr data-goto-setup="' + esc(c.id) + '" title="' + esc(sample) + '">' +
          '<td><button class="setup-name" ' + (c.total ? '' : 'disabled') + '>' + esc(c.name) + '</button></td>' +
          '<td><div class="stack">' + stages.map(stage => '<i class="st-' + stage + '" style="width:' +
            c[stage] * 100 / maxCount + '%"></i>').join('') + '</div></td>' +
          stages.map(stageButton).join('') + '<td><b>' + c.total + '</b></td></tr>';
      }).join('') + '</tbody></table>';
  }


  $('b-ov-open-charts').onclick = () => { state.focus = null; state.view = 'list'; switchTab('chartview'); runQuery(false); };
  const groupSource=g=>g==='idx'?'My IDX':g==='ind'?'Industry':'Market';
  $('b-ov-to-setups').onclick = () => switchTab('setups');
  $('ov-setups').addEventListener('click', e => {
    const c = e.target.closest('[data-goto-setup]'); if (!c) return;
    if (!c.querySelector('.setup-name:enabled')) return;
    state.setupId = c.dataset.gotoSetup;
    $('setup-search').value = '';
    state.setupStage = e.target.closest('[data-stage]')?.dataset.stage || 'all';
    state.setupScope = 'all';
    switchTab('setups');
  });

  let groupReturn=null;
  const groupTitles={major:'Major markets',Broad:'Broad market',Sector:'Sectors',Theme:'Themes',ref:'All markets',idx:'My IDX',ind:'Industries'};
  function openGroupInChartView(tv, gtype, listName) {
    groupReturn=null;
    state.focus = null;
    if (gtype === 'ind' || gtype === 'ref') { state.view = 'mem'; state.mem = tv; }
    else { state.view = 'wl'; state.wl = listName; }
    switchTab('chartview');
    runQuery(false);
  }

  // =========================================================================
  // TAB 3: STOCKCHARTS-STYLE JdK RRG (NIFTY50/SP500, Up/Down Nav, Resize, Sortable Headers)
  // =========================================================================
  const rotationCharts=MarketMatrix.chartStrip();
  $('rrg-minis').onclick=()=>{
    state.rrgMinis=state.rrgMinis===false;
    saveState();
    renderRrgFrame(true);
  };
  function stopRrgPlay() {
    if (rrgPlayTimer) { clearInterval(rrgPlayTimer); rrgPlayTimer = null; }
    const pb = $('b-rrg-play');
    if (pb) pb.textContent = 'Play';
  }

  function openParentInRrg(parentKey) {
    stopRrgPlay();
    $('rrg-search').value = '';
    state.rrgParent = parentKey;
    state.rrgBench = 'auto';
    state.rrgQuad = 'all';
    rrgFocus.clear();
    switchTab('rrg');
  }

  function applyRrgSize() {
    const lay = $('rrg-layout');
    if (!lay) return;
    const sz = ['std', 'lg', 'full'].includes(state.rrgSize) ? state.rrgSize : 'std';
    state.rrgSize = sz;
    lay.classList.remove('sz-std', 'sz-lg', 'sz-full');
    lay.classList.add('sz-' + sz);
    document.querySelectorAll('#rrg-size button').forEach(b => b.classList.toggle('on', b.dataset.sz === sz));
    requestAnimationFrame(() => {
      if (state.tab === 'rrg') {
        drawBenchmarkStrip();
        drawSmoothRrgCanvas(rrgLastList);
      }
    });
  }

  function syncRrgToolbar() {
    const inMembers = !!state.rrgParent;
    const mktName = rrgData.market_bench_name || META.bench_name || (META.market === 'us' ? 'S&P 500' : 'NIFTY 50');
    const effBench = rrgData.bench || state.rrgBench;

    $('rrg-adr').hidden=!inMembers;
    $('rrg-group').style.display = inMembers ? 'none' : '';
    $('rrg-crumb').style.display = inMembers ? 'inline-flex' : 'none';
    $('b-rrg-open-cv').style.display = inMembers ? '' : 'none';
    $('b-rrg-open-setups').style.display = inMembers ? '' : 'none';
    $('b-rrg-bench-mkt').textContent = 'vs ' + mktName + (rrgData.has_market_bench === false ? ' (Fetch)' : '');
    $('b-rrg-bench-par').style.display = (inMembers && rrgData.has_parent_bench) ? '' : 'none';
    $('rrg-main-title').textContent = inMembers ? 'Component Rotation (RRG)' : 'Sector & Industry Rotation (RRG)';

    document.querySelectorAll('#rrg-group button').forEach(b => b.classList.toggle('on', b.dataset.g === state.rrgGroup));
    document.querySelectorAll('#rrg-tf button').forEach(b => b.classList.toggle('on', b.dataset.tf === state.rrgTf));
    document.querySelectorAll('#rrg-bench button').forEach(b => b.classList.toggle('on', b.dataset.b === effBench));
    document.querySelectorAll('#rrg-quads button').forEach(b => b.classList.toggle('on', b.dataset.q === state.rrgQuad));
    document.querySelectorAll('#rrg-size button').forEach(b => b.classList.toggle('on', b.dataset.sz === state.rrgSize));
    $('rrg-tail').value = String(state.rrgTail);
    $('rrg-dots').classList.toggle('on', !!state.rrgDots);
    $('rrg-dots').setAttribute('aria-pressed', !!state.rrgDots);

    // Sort indicator arrows on column headers
    document.querySelectorAll('#rrg-thead th.sortable').forEach(th => {
      const k = th.dataset.rsort;
      const on = k === state.rrgSortKey;
      th.classList.toggle('on', on);
      const ind = th.querySelector('.sort-ind');
      if (ind) ind.textContent = on ? (state.rrgSortDir > 0 ? '^' : 'v') : '';
    });

    // Populate Watchlist RRG selector
    const wsel = $('rrg-wl-sel');
    if (wsel._lists !== wls) {
      wsel._lists = wls;
      wsel.innerHTML = '<option value="">Watchlist in RRG...</option>' +
      wls.map(l => '<option value="WL:' + esc(l.name) + '">' + esc(l.name) + ' (' + l.symbols.length + ')</option>').join('');
    }
    wsel.value = state.rrgParent.startsWith('WL:') ? state.rrgParent : '';

    if (inMembers && rrgData.parent) {
      $('rrg-crumb-name').textContent = rrgData.parent.name + ' (' + rrgData.nodes.length + ' stocks | vs ' + (rrgData.bench_label || mktName) + ')';
      $('rrg-list-title').textContent = rrgData.parent.name + ' Constituents';
    } else {
      $('rrg-list-title').textContent = 'Sector & Industry Rankings';
    }

    // Focus Spotlight bar
    const fbar = $('rrg-focus-bar');
    if (rrgFocus.size > 0) {
      const names = [...rrgFocus].map(tv => {
        const nd = (rrgData.nodes || []).find(x => x.tv === tv);
        return nd ? nd.name + (state.rrgGroup==='all' && !inMembers?' · '+groupSource(nd.g):'') : tv.split(':')[1];
      });
      $('rrg-focus-label').textContent = 'Focused: ' + names.slice(0, 2).join(', ') + (names.length > 2 ? ' +' + (names.length - 2) : '');
      $('rrg-focus-label').title=names.join(', ');
      const singleNode = rrgFocus.size === 1 ? (rrgData.nodes || []).find(x => x.tv === [...rrgFocus][0]) : null;
      $('b-rrg-focus-mem').style.display = (!inMembers && singleNode) ? '' : 'none';
      $('b-rrg-focus-setups').style.display = (!inMembers && singleNode) ? '' : 'none';
      fbar.style.display = 'inline-flex';
    } else {
      fbar.style.display = 'none';
    }
  }

  let rrgSeq = 0, memberPage=0, priorParent='';
  $('member-page').onchange=e=>{memberPage=+e.target.value;rrgFocus.clear();loadRrg();};
  async function loadRrg() {
    const seq = ++rrgSeq;
    if(priorParent!==state.rrgParent){memberPage=0;priorParent=state.rrgParent;}
    stopRrgPlay();
    const qs = new URLSearchParams({
      group: state.rrgGroup, mp: memberPage,
      tf: state.rrgTf,
      tail: state.rrgTail,
      parent: state.rrgParent || '',
      bench: state.rrgBench || 'auto',
      history: state.rrgTf === 'D' ? '60' : '52'
    });
    $('rrg-sub').textContent = 'Loading rotation...';
    const r = await chartRequest('/api/rrg?' + qs.toString());
    if (!r.ok) return;
    const result = await r.json();
    if (seq !== rrgSeq) return;
    rrgData = result;
    const total=result.available||0;
    $('member-page').hidden=total<=60;
    $('member-page').innerHTML=Array.from({length:Math.ceil(total/60)},(_,i)=>'<option value="'+i+'">Members '+(i*60+1)+'-'+Math.min(total,(i+1)*60)+' of '+total+'</option>').join('');
    $('member-page').value=String(result.member_page||0);
    $('rrg-sub').textContent = 'Up / Down to spotlight, Left / Right to move through time, Enter to open members.';
    rrgDates = rrgData.dates || [];
    rrgCurIdx = Math.max(0, rrgDates.length - 1);
    const sl = $('rrg-slider');
    sl.min = '0';
    sl.max = String(Math.max(0, rrgDates.length - 1));
    sl.value = String(rrgCurIdx);
    const validSet = new Set((rrgData.nodes || []).map(n => n.tv));
    [...rrgFocus].forEach(k => { if (!validSet.has(k)) rrgFocus.delete(k); });
    applyRrgSize();
    syncRrgToolbar();
    renderRrgFrame(true);
  }

  const QUAD_RANK = { Leading: 4, Improving: 3, Weakening: 2, Lagging: 1 };

  function sortRrgList(list) {
    const k = state.rrgSortKey || 'x';
    const dir = state.rrgSortDir || -1;
    const valOf = n => {
      if (k === 'name') return (n.name || '').toLowerCase();
      if (k === 'quad') return QUAD_RANK[n.quad] || 0;
      if (k === 'x') return n.cx;
      if (k === 'y') return n.cy;
      if (k === 'tchg') return n.tchg;
      if (k === 'p1w') return n.p1w;
      if (k === 'p1m') return n.p1m;
      if (k === 'br') return n.br_pct;
      if (k === 'rs') return n.med_rs;
      return n.cx;
    };
    list.sort((a, b) => {
      const va = valOf(a), vb = valOf(b);
      if (va == null && vb == null) return 0;
      if (va == null) return 1;
      if (vb == null) return -1;
      if (typeof va === 'string') return va.localeCompare(vb, 'en', { numeric: true, sensitivity: 'base' }) * dir;
      return (va - vb) * dir || (b.cx - a.cx);
    });
    return list;
  }

  function activeRrgSnapshots() {
    const q = ($('rrg-search').value || '').trim().toUpperCase();
    const activeDate = rrgDates[rrgCurIdx] || '';
    const tailN = Math.max(2, +state.rrgTail || 6);
    const out = [];
    (rrgData.nodes || []).forEach(n => {
      if (q && !n.name.toUpperCase().includes(q) && !n.tv.toUpperCase().includes(q)) return;
      const ser = n.series || n.tail || [];
      let endIdx = ser.length - 1;
      if (activeDate) {
        endIdx = -1;
        for (let i = ser.length - 1; i >= 0; i--) {
          if (ser[i][0] <= activeDate) { endIdx = i; break; }
        }
      }
      if (endIdx < 1) return;
      const tail = ser.slice(Math.max(0, endIdx - tailN + 1), endIdx + 1);
      const head = tail[tail.length - 1];
      if(n.g==='stock' && !adrFilter.accepts(head))return;
      const startPt = tail[0];
      const cx = head[1], cy = head[2];
      const tchg = (head[3] != null && startPt[3] != null && startPt[3] > 0)
        ? ((head[3] / startPt[3] - 1.0) * 100.0)
        : null;
      const quad = cx >= 100 && cy >= 100 ? 'Leading' : (cx >= 100 ? 'Weakening' : (cy < 100 ? 'Lagging' : 'Improving'));
      if (state.rrgQuad !== 'all' && quad !== state.rrgQuad && !rrgFocus.has(n.tv)) return;
      out.push(Object.assign({}, n, { cx, cy, quad, tchg, activeTail: tail, endIdx, med_rs:n.ranks?.[rotationRank] }));
    });
    return sortRrgList(out);
  }

  function drawBenchmarkStrip() {
    const canvas = $('rrg-bench-canvas');
    const strip = $('rrg-bench-strip');
    if (!canvas || !strip) return;
    const pts = rrgData.bench_series || [];
    const activeDate = rrgDates[rrgCurIdx] || '';
    if (pts.length < 2) {
      strip.style.display = 'none';
      return;
    }
    strip.style.display = 'flex';
    const lastIdx = activeDate ? Math.max(0, pts.findIndex(p => p[0] >= activeDate)) : (pts.length - 1);
    const curPt = pts[lastIdx < 0 ? pts.length - 1 : lastIdx];
    const firstVal = pts[0][1], curVal = curPt[1];
    const chg = firstVal > 0 ? ((curVal / firstVal - 1) * 100) : 0;
    $('rrg-bench-meta').textContent = (rrgData.bench_label || 'Benchmark') + '  ' + fmt(curVal) + ' (' + (chg >= 0 ? '+' : '') + chg.toFixed(1) + '%)';

    const wrap = $('rrg-bench-canvas-wrap') || canvas.parentElement;
    const rect = wrap.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const W = Math.max(120, Math.min(Math.floor(rect.width), window.innerWidth));
    const H = Math.max(22, Math.min(Math.floor(rect.height), 40));
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const vals = pts.map(p => p[1]);
    const lo = Math.min(...vals), hi = Math.max(...vals);
    const span = Math.max(1e-6, hi - lo);
    const toX = i => 4 + (i / (pts.length - 1)) * (W - 8);
    const toY = v => (H - 4) - ((v - lo) / span) * (H - 8);

    // Subtle area fill + line
    ctx.beginPath();
    pts.forEach((p, i) => { if (i === 0) ctx.moveTo(toX(i), toY(p[1])); else ctx.lineTo(toX(i), toY(p[1])); });
    ctx.strokeStyle = '#3b4a66';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Vertical marker at active time-travel date
    const mIdx = lastIdx < 0 ? pts.length - 1 : lastIdx;
    const mx = toX(mIdx), my = toY(pts[mIdx][1]);
    ctx.strokeStyle = '#2962ff';
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(mx, 1); ctx.lineTo(mx, H - 1); ctx.stroke();
    ctx.fillStyle = '#2962ff';
    ctx.beginPath(); ctx.arc(mx, my, 2.6, 0, Math.PI * 2); ctx.fill();
  }

  function renderRrgFrame(scrollFocusedRow = false) {
    const activeDate = rrgDates[rrgCurIdx] || '';
    const isLatest = rrgCurIdx >= rrgDates.length - 1;
    $('rrg-date-pill').textContent = activeDate ? (activeDate + (isLatest ? ' (Latest)' : '')) : 'No data';
    $('rrg-slider').value = String(rrgCurIdx);
    const list = activeRrgSnapshots();
    if($('rrg-search').value.trim() || adrFilter.active){
      for(const tv of rrgFocus)if(!list.some(n=>n.tv===tv))rrgFocus.delete(tv);
    }
    syncRrgToolbar();
    $('b-rrg-open-cv').disabled=!!adrFilter.active&&!list.length;
    $('rrg-match-count').textContent = list.length + ' shown';
    rrgLastList = list;
    drawBenchmarkStrip();
    drawSmoothRrgCanvas(list);
    const hasFocus = rrgFocus.size > 0;
    const inMembers = rrgData.mode === 'members';
    const minis=state.rrgMinis!==false;
    $('rrg-minis').setAttribute('aria-pressed',String(minis));
    $('rrg-avwap').hidden=!minis||!inMembers;
    $('rrg-table-wrap').classList.toggle('with-traces',minis);

    $('rrg-tbody').innerHTML = list.map(n => {
      const isFoc = rrgFocus.has(n.tv);
      const rowCls = 'rrg-row' + (isFoc ? ' focused' : (hasFocus ? ' dimmed' : ''));
      const actions = inMembers
        ? '<button class="btn btn-sm btn-primary" data-rrg-stock="' + esc(n.tv) + '">Chart</button>'
        : '<button class="btn btn-sm" data-rrg-drill="' + esc(n.tv) + '" title="View constituent stocks in RRG">RRG</button> ' +
          '<button class="btn btn-sm" data-rrg-setups="' + esc(n.tv) + '" data-gtype="' + esc(n.g) + '" title="Scan constituents in Setups &amp; Screens">Setups</button> ' +
          '<button class="btn btn-sm btn-primary" data-rrg-mem="' + esc(n.tv) + '" data-gtype="' + esc(n.g) + '" data-glist="' + esc(n.list) + '" title="Open constituents in ChartView">Charts</button>';
      // Paint the selected tail immediately while the visible rows load full previews.
      const trace=minis?'<i class="cv-trace" data-trace="'+esc(n.tv)+'" data-period-start="'+n.activeTail.at(-1)[0]+'"'+
        (inMembers?'':' data-group-name="'+esc(n.name)+'"')+'>'+
        MarketMatrix.sparkline(n.series.slice(Math.max(0,n.endIdx-59),n.endIdx+1).map(pt=>pt[3]),null,true)+'</i>':'';
      const name='<b>'+(inMembers?tradingView.link(n.tv,n.name,state.rrgTf,minis?'c':null):stockLabel(n.tv,n.name))+'</b>'+(inMembers?'':' <span class="muted">('+n.n+')'+
        (state.rrgGroup==='all'?' · '+groupSource(n.g):'')+'</span>');
      return '<tr tabindex="-1" class="' + rowCls + '" data-rrg-tv="' + esc(n.tv) + '">' +
        '<td><div class="rrg-identity"><span>'+name+'</span>'+trace+'</div></td>' +
        '<td><span class="q-badge q-' + n.quad + '">' + n.quad + '</span></td>' +
        '<td><b>' + n.cx.toFixed(2) + '</b></td>' +
        '<td>' + n.cy.toFixed(2) + '</td>' +
        '<td class="' + ((n.tchg || 0) >= 0 ? 'up' : 'down') + '">' + fpct(n.tchg) + '</td>' +
        '<td class="' + ((n.p1w || 0) >= 0 ? 'up' : 'down') + '">' + fpct(n.p1w) + '</td>' +
        '<td class="' + ((n.p1m || 0) >= 0 ? 'up' : 'down') + '">' + fpct(n.p1m) + '</td>' +
        '<td>' + (inMembers ? (n.br[0] ? '<span class="up">Yes</span>' : '<span class="muted">No</span>') :
          n.br[0]+'/'+n.br[1]+(n.br[1]?' <span class="rrg-breadth-pct">('+Math.round(100*n.br[0]/n.br[1])+'%)</span>':'')) + '</td>' +
        '<td>' + (n.med_rs != null ? n.med_rs : '-') + '</td>' +
        '<td class="rotation-cell"><span class="rotation-inline">' + actions + '</span>' +
        '<button class="btn btn-sm rotation-more" aria-label="Actions for ' + esc(n.name) + '" title="Actions for ' +
        esc(n.name) + '" aria-haspopup="true">...</button></td></tr>';
    }).join('') || '<tr><td colspan="10" class="muted">No items match this filter.</td></tr>';
    if(minis && state.tab==='rrg'){
      rotationCharts.show($('rrg-table-wrap'),rrgData.tf,META.asof,inMembers);
    }else rotationCharts.clear();

    // Scroll ONLY inside the table box itself (never scrolls the outer page away from the RRG chart!)
    if (scrollFocusedRow && rrgFocus.size === 1) {
      const focRow = $('rrg-tbody').querySelector('tr.focused');
      // Large scrolls horizontally and Full stacks the table below the chart.
      // scrollIntoView would also move those ancestors, taking the plot off screen.
      if(focRow){
        const wrap=$('rrg-table-wrap'), box=wrap.getBoundingClientRect();
        const row=focRow.getBoundingClientRect();
        const top=box.top+wrap.clientTop+$('rrg-thead').getBoundingClientRect().height;
        const bottom=box.top+wrap.clientTop+wrap.clientHeight;
        if(row.top<top)wrap.scrollTop-=Math.ceil(top-row.top);
        else if(row.bottom>bottom)wrap.scrollTop+=Math.ceil(row.bottom-bottom);
      }
    }
  }

  function stepRrgFocus(delta) {
    if (!rrgLastList.length) return;
    let nextIdx = delta > 0 ? 0 : rrgLastList.length - 1;
    if (rrgFocus.size > 0) {
      const curTv = [...rrgFocus][0];
      const curIdx = rrgLastList.findIndex(n => n.tv === curTv);
      if (curIdx >= 0) {
        nextIdx = (curIdx + delta + rrgLastList.length) % rrgLastList.length;
      }
    }
    rrgFocus.clear();
    rrgFocus.add(rrgLastList[nextIdx].tv);
    renderRrgFrame(true);
    $('rrg-tbody').querySelector('tr.focused')?.focus({preventScroll:true});
  }

  // Catmull-Rom to Cubic Bezier smooth curve helper
  function strokeCatmullRom(ctx, pts) {
    if (pts.length < 2) return;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    if (pts.length === 2) {
      ctx.lineTo(pts[1][0], pts[1][1]);
      ctx.stroke();
      return;
    }
    const tension = 0.5;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[Math.min(pts.length - 1, i + 2)];
      const cp1x = p1[0] + (p2[0] - p0[0]) * tension / 3;
      const cp1y = p1[1] + (p2[1] - p0[1]) * tension / 3;
      const cp2x = p2[0] - (p3[0] - p1[0]) * tension / 3;
      const cp2y = p2[1] - (p3[1] - p1[1]) * tension / 3;
      ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, p2[0], p2[1]);
    }
    ctx.stroke();
  }

  function drawArrowHead(ctx, x1, y1, x2, y2, size, color) {
    const ang = Math.atan2(y2 - y1, x2 - x1);
    ctx.save();
    ctx.translate(x2, y2);
    ctx.rotate(ang);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(2, 0);
    ctx.lineTo(-size, -size * 0.58);
    ctx.lineTo(-size * 0.72, 0);
    ctx.lineTo(-size, size * 0.58);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawSmoothRrgCanvas(nodes) {
    const canvas = $('rrg-canvas');
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const W = Math.max(1, canvas.clientWidth);
    const H = Math.max(1, canvas.clientHeight);
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    // Stable symmetric axis bounds around (100, 100)
    let maxDev = 2.6;
    const refNodes = rrgFocus.size > 0 ? nodes.filter(n => rrgFocus.has(n.tv)) : (rrgData.nodes || nodes);
    refNodes.forEach(n => {
      const pts = rrgFocus.size > 0 ? (n.activeTail || []) : (n.series || n.tail || []).slice(-24);
      pts.forEach(pt => {
        maxDev = Math.max(maxDev, Math.abs(pt[1] - 100) * 1.15, Math.abs(pt[2] - 100) * 1.15);
      });
    });
    maxDev = Math.min(12, Math.max(2.8, Math.ceil(maxDev * 2) / 2));
    const minX = 100 - maxDev, maxX = 100 + maxDev;
    const minY = 100 - maxDev, maxY = 100 + maxDev;
    const padL = 40, padR = 18, padT = 18, padB = 28;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    const toX = v => padL + ((v - minX) / (maxX - minX)) * plotW;
    const toY = v => padT + ((maxY - v) / (maxY - minY)) * plotH;
    const cx = toX(100), cy = toY(100);

    // StockCharts quadrant tints (Green Leading, Blue Improving, Red Lagging, Amber/Yellow Weakening)
    ctx.fillStyle = 'rgba(8, 153, 129, 0.07)';
    ctx.fillRect(cx, padT, padL + plotW - cx, cy - padT);
    ctx.fillStyle = 'rgba(41, 98, 255, 0.06)';
    ctx.fillRect(padL, padT, cx - padL, cy - padT);
    ctx.fillStyle = 'rgba(242, 54, 69, 0.06)';
    ctx.fillRect(padL, cy, cx - padL, padT + plotH - cy);
    ctx.fillStyle = 'rgba(245, 158, 11, 0.08)';
    ctx.fillRect(cx, cy, padL + plotW - cx, padT + plotH - cy);

    // Grid & axis ticks
    ctx.strokeStyle = '#e7eaf2';
    ctx.lineWidth = 1;
    ctx.fillStyle = '#8b92a1';
    ctx.font = '10px sans-serif';
    const step = maxDev <= 4 ? 1 : (maxDev <= 8 ? 2 : 3);
    for (let v = Math.ceil(minX); v <= Math.floor(maxX); v += step) {
      const gx = toX(v);
      ctx.beginPath(); ctx.moveTo(gx, padT); ctx.lineTo(gx, padT + plotH); ctx.stroke();
      ctx.fillText(String(v), gx - 7, padT + plotH + 12);
    }
    for (let v = Math.ceil(minY); v <= Math.floor(maxY); v += step) {
      const gy = toY(v);
      ctx.beginPath(); ctx.moveTo(padL, gy); ctx.lineTo(padL + plotW, gy); ctx.stroke();
      ctx.fillText(String(v), 6, gy + 3);
    }

    // Center (100, 100) crosshairs
    ctx.strokeStyle = '#9aa0ad';
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(cx, padT); ctx.lineTo(cx, padT + plotH); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(padL, cy); ctx.lineTo(padL + plotW, cy); ctx.stroke();

    // Quadrant labels
    ctx.font = '700 11px sans-serif';
    ctx.fillStyle = 'rgba(8, 153, 129, 0.80)'; ctx.fillText('LEADING', padL + plotW - 58, padT + 15);
    ctx.fillStyle = 'rgba(41, 98, 255, 0.80)'; ctx.fillText('IMPROVING', padL + 8, padT + 15);
    ctx.fillStyle = 'rgba(242, 54, 69, 0.80)'; ctx.fillText('LAGGING', padL + 8, padT + plotH - 8);
    ctx.fillStyle = 'rgba(217, 119, 6, 0.86)'; ctx.fillText('WEAKENING', padL + plotW - 76, padT + plotH - 8);

    ctx.fillStyle = '#6a7180';
    ctx.font = '10.5px sans-serif';
    ctx.fillText('JdK RS-Ratio (vs ' + (rrgData.bench_label || 'Benchmark') + ')', padL + plotW / 2 - 90, H - 5);

    const qCol = { Leading: '#089981', Improving: '#2962ff', Weakening: '#d97706', Lagging: '#f23645' };
    const hasFocus = rrgFocus.size > 0;
    rrgHitTargets = [];

    const ordered = hasFocus
      ? [...nodes.filter(n => !rrgFocus.has(n.tv)), ...nodes.filter(n => rrgFocus.has(n.tv))]
      : nodes;

    ctx.save();
    ctx.beginPath();
    ctx.rect(padL,padT,plotW,plotH);
    ctx.clip();
    const placedBoxes = [];
    const overlaps = box => placedBoxes.some(b => !(box.x2 < b.x1 || box.x1 > b.x2 || box.y2 < b.y1 || box.y1 > b.y2));

    ordered.forEach(n => {
      const isFoc = rrgFocus.has(n.tv);
      const col = qCol[n.quad] || '#2962ff';
      const pts = n.activeTail.map(p => [toX(p[1]), toY(p[2]), p[0]]);
      const alpha = hasFocus ? (isFoc ? 1.0 : 0.12) : (nodes.length > 25 ? 0.4 : 0.8);
      // StockCharts-style distance-weighted line width (stronger distance from 100,100 = slightly bolder line)
      const distCenter = Math.hypot(n.cx - 100, n.cy - 100);
      const baseW = Math.min(2.6, 1.3 + distCenter * 0.22);

      ctx.save();
      ctx.globalAlpha = alpha;

      if (pts.length > 1 && (!state.rrgDots || isFoc)) {
        ctx.strokeStyle = col;
        ctx.lineWidth = isFoc ? 3.2 : baseW;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        strokeCatmullRom(ctx, pts);

        for (let k = 0; k < pts.length - 1; k++) {
          const frac = (k + 1) / pts.length;
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(pts[k][0], pts[k][1], isFoc ? (2.2 + frac * 1.8) : 1.9, 0, Math.PI * 2);
          ctx.fill();
          if (isFoc && (k === 0 || k === Math.floor(pts.length / 2))) {
            ctx.fillStyle = '#4b5563';
            ctx.font = '9.5px sans-serif';
            ctx.fillText(shortDate(pts[k][2]), pts[k][0] + 5, pts[k][1] - 4);
          }
        }
        const prevPt = pts[pts.length - 2];
        const headPt = pts[pts.length - 1];
        if (Math.hypot(headPt[0] - prevPt[0], headPt[1] - prevPt[1]) > 2) {
          drawArrowHead(ctx, prevPt[0], prevPt[1], headPt[0], headPt[1], isFoc ? 10.5 : 7.5, col);
        }
      }

      const head = pts[pts.length - 1];
      if (!hasFocus) ctx.globalAlpha = 0.95;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(head[0], head[1], isFoc ? 6.4 : 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = isFoc ? 1.8 : 1.1;
      ctx.stroke();

      const label = n.name.slice(0, 18);
      ctx.font = isFoc ? '700 11.5px sans-serif' : '600 10px sans-serif';
      const tw = ctx.measureText(label).width;
      const x = head[0] + tw + 10 > W - padR ? head[0] - tw - 8 : head[0] + 8;
      const box = { x1: x, y1: head[1] - 8, x2: x + tw + 2, y2: head[1] + 5 };
      if (isFoc || (!hasFocus && !overlaps(box))) {
        if (isFoc || nodes.length > 25) {
          ctx.fillStyle = 'rgba(255,255,255,0.84)';
          ctx.fillRect(box.x1 - 2, box.y1 - 1, tw + 4, 14);
        }
        ctx.fillStyle = isFoc ? '#0d1321' : '#262d3d';
        ctx.fillText(label, x, head[1] + 3);
        placedBoxes.push(box);
      }
      ctx.restore();
      rrgHitTargets.push({ x: head[0], y: head[1], node: n });
    });
    ctx.restore();
  }

  function rrgFindHit(e) {
    const rect = $('rrg-canvas').getBoundingClientRect();
    const mx = e.clientX - rect.left, my = e.clientY - rect.top;
    let best = null, bestD = 16;
    for (let i = rrgHitTargets.length - 1; i >= 0; i--) {
      const t = rrgHitTargets[i];
      const d = Math.hypot(t.x - mx, t.y - my);
      if (d < bestD) { bestD = d; best = t.node; }
    }
    return { best, mx, my, rect };
  }

  $('rrg-canvas').addEventListener('mousemove', e => {
    const { best, mx, my, rect } = rrgFindHit(e);
    const tip = $('rrg-tip');
    if (!best) { tip.style.display = 'none'; return; }
    tip.style.display = 'block';
    tip.style.left = Math.min(rect.width - 240, mx + 14) + 'px';
    tip.style.top = Math.max(8, my - 14) + 'px';
    tip.innerHTML =
      '<b>' + esc(best.name) + '</b>' + (best.g === 'stock' ? '' : ' (' + best.n + ' stocks)') + '<br>' +
      'Quadrant: <b>' + best.quad + '</b><br>' +
      'RS-Ratio: ' + best.cx.toFixed(2) + ' | RS-Mom: ' + best.cy.toFixed(2) + '<br>' +
      'Tail %: ' + fpct(best.tchg) + ' | 1W: ' + fpct(best.p1w) + ' | 1M: ' + fpct(best.p1m) + '<br>' +
      '<span style="opacity:0.75">Click to Spotlight (Up/Down to step) | Double-click for ' + (best.g === 'stock' ? 'Chart' : 'Members RRG') + '</span>';
  });

  $('rrg-canvas').addEventListener('mouseleave', () => { $('rrg-tip').style.display = 'none'; });

  $('rrg-canvas').addEventListener('click', e => {
    const { best } = rrgFindHit(e);
    if (!best) {
      if (rrgFocus.size > 0) { rrgFocus.clear(); renderRrgFrame(); }
      return;
    }
    if (e.ctrlKey || e.metaKey || e.shiftKey) {
      if (rrgFocus.has(best.tv)) rrgFocus.delete(best.tv); else rrgFocus.add(best.tv);
    } else {
      if (rrgFocus.size === 1 && rrgFocus.has(best.tv)) rrgFocus.clear();
      else { rrgFocus.clear(); rrgFocus.add(best.tv); }
    }
    renderRrgFrame(true);
  });

  $('rrg-canvas').addEventListener('dblclick', e => {
    const { best } = rrgFindHit(e);
    if (!best) return;
    if (best.g === 'stock') openSingleStockInChartView(best.tv);
    else openParentInRrg(best.tv);
  });

  function openSingleStockInChartView(tv) {
    state.focus = tv;
    switchTab('chartview');
    runQuery(true);
  }

  // Time-Travel Playback Controls
  $('rrg-slider').oninput = e => { stopRrgPlay(); rrgCurIdx = +e.target.value; renderRrgFrame(); };
  $('b-rrg-first').onclick = () => { stopRrgPlay(); rrgCurIdx = Math.min(rrgDates.length - 1, Math.max(0, +state.rrgTail - 1)); renderRrgFrame(); };
  $('b-rrg-last').onclick = () => { stopRrgPlay(); rrgCurIdx = Math.max(0, rrgDates.length - 1); renderRrgFrame(); };
  $('b-rrg-prev').onclick = () => { stopRrgPlay(); if (rrgCurIdx > 0) { rrgCurIdx--; renderRrgFrame(); } };
  $('b-rrg-next').onclick = () => { stopRrgPlay(); if (rrgCurIdx < rrgDates.length - 1) { rrgCurIdx++; renderRrgFrame(); } };
  $('b-rrg-play').onclick = () => {
    if (rrgPlayTimer) { stopRrgPlay(); return; }
    if (!rrgDates.length) return;
    if (rrgCurIdx >= rrgDates.length - 1) rrgCurIdx = Math.min(rrgDates.length - 1, Math.max(0, +state.rrgTail));
    $('b-rrg-play').textContent = 'Pause';
    rrgPlayTimer = setInterval(() => {
      if (rrgCurIdx >= rrgDates.length - 1) { stopRrgPlay(); return; }
      rrgCurIdx++;
      renderRrgFrame();
    }, 320);
  };

  // Focus Bar Buttons
  $('b-rrg-focus-clear').onclick = () => { rrgFocus.clear(); renderRrgFrame(); };
  $('b-rrg-focus-mem').onclick = () => {
    if (rrgFocus.size !== 1) return;
    openParentInRrg([...rrgFocus][0]);
  };
  $('b-rrg-focus-setups').onclick = () => {
    if (rrgFocus.size !== 1) return;
    const tv = [...rrgFocus][0];
    const nd = (rrgData.nodes || []).find(x => x.tv === tv);
    if (nd) openGroupInSetups(nd.tv, nd.g);
  };
  $('b-rrg-open-setups').onclick = () => {
    if (!rrgData.parent) return;
    const p = rrgData.parent;
    if (p.g === 'wl') openScopeInSetups('wl:' + p.list);
    else openGroupInSetups(p.tv, p.g);
  };
  $('b-rrg-focus-cv').onclick = () => {
    if (rrgFocus.size === 0) return;
    const firstTv = [...rrgFocus][0];
    const nd = (rrgData.nodes || []).find(x => x.tv === firstTv);
    if (!nd) return;
    if (nd.g === 'stock') openSingleStockInChartView(nd.tv);
    else openGroupInChartView(nd.tv, nd.g, nd.list);
  };

  // RRG Toolbar & Sortable Headers Controls
  $('b-rrg-back').onclick = () => { state.rrgParent = ''; state.rrgBench = 'auto'; rrgFocus.clear(); loadRrg(); };
  $('b-rrg-open-cv').onclick = () => {
    if (!rrgData.parent) return;
    const p = rrgData.parent;
    if(adrFilter.active)return lab.charts(rrgLastList,null,p.name+' · '+adrFilter.label);
    if (p.g === 'wl') openGroupInChartView(p.tv, 'idx', p.list);
    else openGroupInChartView(p.tv, p.g, p.list);
  };
  $('rrg-wl-sel').onchange = e => {
    const v = e.target.value; e.target.blur();
    if (!v) return;
    state.rrgParent = v; state.rrgBench = 'auto'; state.rrgQuad = 'all'; rrgFocus.clear(); loadRrg();
  };
  document.querySelectorAll('#rrg-group button').forEach(b => b.onclick = () => {
    state.rrgGroup = b.dataset.g; loadRrg();
  });
  document.querySelectorAll('#rrg-tf button').forEach(b => b.onclick = () => {
    state.rrgTf = b.dataset.tf; loadRrg();
  });
  document.querySelectorAll('#rrg-bench button').forEach(b => b.onclick = async () => {
    const targetB = b.dataset.b;
    if (targetB === 'market' && rrgData.has_market_bench === false) {
      toast('Downloading ' + (rrgData.market_bench_name || 'market benchmark') + '...');
      const r = await fetch('/api/fetch_benchmark', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const d = await r.json();
      if (!r.ok) { toast(d.error || 'Could not fetch benchmark'); return; }
      toast((d.bench_name || 'Benchmark') + ' cached.');
    }
    state.rrgBench = targetB;
    loadRrg();
  });
  document.querySelectorAll('#rrg-quads button').forEach(b => b.onclick = () => {
    state.rrgQuad = b.dataset.q; renderRrgFrame();
  });
  document.querySelectorAll('#rrg-size button').forEach(b => b.onclick = () => {
    state.rrgSize = b.dataset.sz;
    saveState();
    applyRrgSize();
  });
  $('rrg-dots').onclick = () => { state.rrgDots = !state.rrgDots; saveState(); renderRrgFrame(); };
  $('rrg-tail').onchange = e => { state.rrgTail = +e.target.value; e.target.blur(); saveState(); renderRrgFrame(); };
  $('rrg-search').oninput = () => renderRrgFrame();

  // Clickable Column Header Sorting (1 click = sort, 2nd click = flip asc/desc)
  $('rrg-rank-slot').innerHTML=StockRS.picker('rrg-rank');
  $('rrg-rank').onchange=e=>{
    rotationRank=+e.target.value;
    e.target.blur();
    state.rrgSortKey='rs';state.rrgSortDir=-1;
    renderRrgFrame(true);
  };
  $('rrg-thead').addEventListener('click', e => {
    const th = e.target.closest('th.sortable'); if (!th) return;
    const k = th.dataset.rsort;
    if (state.rrgSortKey === k) {
      state.rrgSortDir = -state.rrgSortDir;
    } else {
      state.rrgSortKey = k;
      state.rrgSortDir = (k === 'name') ? 1 : -1;
    }
    saveState();
    renderRrgFrame(true);
  });

  $('rotation-actions').onclick = e => {
    const button = e.target.closest('button');
    if (!button) return;
    closePops();
    rotationClick(e);
  };
  $('rrg-tbody').addEventListener('click', rotationClick);
  function rotationClick(e) {
    const more = e.target.closest('.rotation-more');
    if (more) {
      e.stopPropagation();
      stopRrgPlay();
      const pop = $('rotation-actions');
      if (pop.dataset.tv !== more.closest('tr').dataset.rrgTv) closePops();
      togglePop(more, pop.id, p => {
        p.dataset.tv = more.closest('tr').dataset.rrgTv;
        const title = document.createElement('div');
        title.className = 'pop-h';
        title.textContent = more.closest('tr').querySelector('b').textContent;
        p.replaceChildren(title, ...Array.from(more.previousElementSibling.children, b => b.cloneNode(true)));
      });
      return;
    }
    const dr = e.target.closest('[data-rrg-drill]');
    if (dr) { e.stopPropagation(); openParentInRrg(dr.dataset.rrgDrill); return; }
    const stp = e.target.closest('[data-rrg-setups]');
    if (stp) { e.stopPropagation(); openGroupInSetups(stp.dataset.rrgSetups, stp.dataset.gtype); return; }
    const mem = e.target.closest('[data-rrg-mem]');
    if (mem) { e.stopPropagation(); openGroupInChartView(mem.dataset.rrgMem, mem.dataset.gtype, mem.dataset.glist); return; }
    const stk = e.target.closest('[data-rrg-stock]');
    if (stk) { e.stopPropagation(); openSingleStockInChartView(stk.dataset.rrgStock); return; }
    const tr = e.target.closest('tr[data-rrg-tv]');
    if (!tr) return;
    const tv = tr.dataset.rrgTv;
    if (e.ctrlKey || e.metaKey || e.shiftKey) {
      if (rrgFocus.has(tv)) rrgFocus.delete(tv); else rrgFocus.add(tv);
    } else {
      if (rrgFocus.size === 1 && rrgFocus.has(tv)) rrgFocus.clear();
      else { rrgFocus.clear(); rrgFocus.add(tv); }
    }
    renderRrgFrame(true);
    $('rrg-tbody').querySelector('tr.focused')?.focus({preventScroll:true});
  }

  // Auto-redraw RRG smoothly ONLY when wrapper size genuinely changes (>= 2px)
  let _rrgLastW = 0, _rrgLastH = 0;
  new ResizeObserver(entries => {
    if (state.tab !== 'rrg' || !rrgLastList.length) return;
    const cr = entries[0] && entries[0].contentRect;
    const nw = cr ? Math.round(cr.width) : 0, nh = cr ? Math.round(cr.height) : 0;
    if (nw < 100 || nh < 100) return;
    if (Math.abs(nw - _rrgLastW) < 2 && Math.abs(nh - _rrgLastH) < 2) return;
    _rrgLastW = nw; _rrgLastH = nh;
    requestAnimationFrame(() => {
      drawBenchmarkStrip();
      drawSmoothRrgCanvas(rrgLastList);
    });
  }).observe($('rrg-canvas-wrap'));

  // =========================================================================
  // TAB 4: SWING SETUPS & SCREENS (Scoped to Universe / Watchlists / IDX / Industries / Flags)
  // =========================================================================
  function openGroupInSetups(tv, gtype) {
    const scope = (gtype === 'ind' ? 'ind:' : 'idx:') + tv;
    openScopeInSetups(scope);
  }

  function openScopeInSetups(scopeKey) {
    $('setup-search').value = '';
    state.setupScope = scopeKey || 'all';
    state.setupStage = 'all';
    saveState();
    switchTab('setups');
  }

  function scopeOptions() {
    const fCnt = Object.keys(flags).length;
    const fByCol = {};
    Object.values(flags).forEach(c => { fByCol[c] = (fByCol[c] || 0) + 1; });

    const idxGroups = GROUPS.filter(g => g.g === 'idx');
    const indGroups = GROUPS.filter(g => g.g === 'ind');
    const customWls = wls.filter(l => !l.name.toUpperCase().startsWith('IDX '));

    let h = '<optgroup label="Universe">' +
      '<option value="all">'+(META.major_only?'Major stocks':'Full Universe')+' (' + (META.export_count || META.shown || 0) + ')</option>' +
      '</optgroup>';

    h += '<optgroup label="Flagged">' +
      '<option value="flag:all">Flagged: All (' + fCnt + ')</option>' +
      FC.filter(c => fByCol[c] > 0).map(c =>
        '<option value="flag:' + c + '">Flagged: ' + cap(c) + ' (' + fByCol[c] + ')</option>'
      ).join('') + '</optgroup>';

    const refs=GROUPS.filter(g=>g.g==='ref');
    if(refs.length) h+='<optgroup label="Market groups">'+refs.map(g=>'<option value="idx:'+esc(g.tv)+'">'+esc(g.name)+' ('+g.n+')</option>').join('')+'</optgroup>';
    if (idxGroups.length) {
      h += '<optgroup label="My lists (equal weight)">' +
        idxGroups.map(g => '<option value="idx:' + esc(g.tv) + '">' + esc(g.name) + ' (' + g.n + ')</option>').join('') +
        '</optgroup>';
    }
    if (indGroups.length) {
      h += '<optgroup label="Industries">' +
        indGroups.map(g => '<option value="ind:' + esc(g.tv) + '">' + esc(g.name) + ' (' + g.n + ')</option>').join('') +
        '</optgroup>';
    }
    if (customWls.length) {
      h += '<optgroup label="Watchlists">' +
        customWls.map(l => '<option value="wl:' + esc(l.name) + '">' + esc(l.name) + ' (' + l.symbols.length + ')</option>').join('') +
        '</optgroup>';
    }

    return h;
  }
  function paintSetupScopeSelect() {
    const sel = $("setup-scope");
    sel.innerHTML = scopeOptions();
    // Validate saved scope still exists in options
    const hasOpt = Array.from(sel.options).some(o => o.value === state.setupScope);
    if (!hasOpt) state.setupScope = 'all';
    sel.value = state.setupScope;
    sel.classList.toggle('on', state.setupScope !== 'all');
    $('b-setup-scope-reset').style.display = state.setupScope !== 'all' ? '' : 'none';
  }

  let setupSeq = 0, activeResults = [], lastScreen = null, openingResults = false;
  const setupCharts=MarketMatrix.chartStrip();
  $('setup-minis').onclick=e=>{
    const btn=e.target.closest('[data-mini-tf]');
    if(!btn)return;
    state.setupMiniTf=btn.dataset.miniTf;
    saveState();
    renderSetupTable();
  };
  const screenKey = () => JSON.stringify([state.setupId,state.setupStage,state.setupScope]);
  async function loadSetups(autoPickIfEmpty = false) {
    setupCharts.clear();
    const seq = ++setupSeq;
    $('setup-tbody').setAttribute('inert', '');
    $('setup-search').disabled = true;
    $('setup-pockets').disabled = $('b-setup-open-cv').disabled = $('export-setup').disabled = true;
    paintSetupScopeSelect();
    document.querySelectorAll('#setup-stages button').forEach(b => b.classList.toggle('on', b.dataset.st === state.setupStage));
    $('chk-show-dismissed').checked = !!state.showDismissed;

    const qs = new URLSearchParams({
      id: state.setupId,
      stage: state.setupStage,
      scope: state.setupScope || 'all',
      ...adrFilter.params,
      show_dismissed: state.showDismissed ? '1' : '0'
    });
    let d;
    try {
      const r = await chartRequest('/api/setups?' + qs.toString());
      if (!r.ok) throw new Error();
      d = await r.json();
    } catch (_) {
      if (seq === setupSeq) {
        $('setup-tbody').innerHTML = '<tr><td colspan="13">Unable to load results. Select a setup to retry.</td></tr>';
        $('setup-tbody').removeAttribute('inert');
        $('setup-search').disabled = false;
        setupRows = []; activeResults = [];
      }
      return;
    }
    if (seq !== setupSeq) return;
    $('setup-tbody').removeAttribute('inert');
    $('setup-search').disabled = false;
    setupCatalogCounts = d.catalog_counts || {};
    setupScopeLabel = d.scope_label || 'Full Universe';
    if (state.setupScope === 'all' && d.scope_total != null) {
      $('setup-scope').options[0].textContent = (META.major_only?'Major stocks':'Full Universe')+' (' + d.scope_total + ')';
    }

    // If user just jumped to a scoped sector/watchlist and current setup has 0 matches, auto-select the first setup with matches
    if (autoPickIfEmpty && (setupCatalogCounts[state.setupId] || 0) === 0) {
      const firstHit = SETUP_CATALOG.find(s => (setupCatalogCounts[s.id] || 0) > 0);
      if (firstHit && firstHit.id !== state.setupId) {
        state.setupId = firstHit.id;
        return loadSetups(false);
      }
    }

    setupRows = d.rows || [];
    setupCounts = d.counts || setupCounts;
    $('lbl-hidden-cnt').parentElement.hidden=!state.showDismissed&&!d.hidden_count;
    $('lbl-hidden-cnt').textContent = 'Show hidden (' + (d.hidden_count || 0) + ')';

    $('setup-selector').innerHTML = SETUP_CATALOG.map(s => {
      const cnt = setupCatalogCounts[s.id] != null ? setupCatalogCounts[s.id] : 0;
      const cls = 'setup-pill-btn' + (s.id === state.setupId ? ' on' : '') + (cnt === 0 ? ' zero' : '');
      const short=s.name.replace('Weekly Rising Cup + AVWAP','Weekly Cup + AVWAP').replace('VCP (Volatility Contraction)','VCP').replace('Bonde 4%+ Momentum Burst','Bonde 4%+').replace('High-Tight / Bull Flag','Bull Flag').replace('Rising Wedge / Coil','Rising Wedge');
      return '<button title="'+esc(s.name)+'" class="' + cls + '" data-sid="' + esc(s.id) + '">' +
        esc(short) + ' <span class="pill-cnt">' + cnt + '</span></button>';
    }).join('');

    const meta = SETUP_CATALOG.find(s => s.id === state.setupId);
    const scopeNote = state.setupScope !== 'all'
      ? ('[' + setupScopeLabel + ': ' + (d.scope_total || 0) + ' stocks] ')
      : '';
    $('setup-desc-text').textContent = scopeNote + (meta ? meta.desc : '');

    const stLabels = {
      all: 'All (' + setupCounts.all + ')',
      forming: 'Forming (' + setupCounts.forming + ')',
      breakout: 'Fresh Breakout (' + setupCounts.breakout + ')',
      climbing: 'Climbing (' + setupCounts.climbing + ')'
    };
    document.querySelectorAll('#setup-stages button').forEach(b => { b.textContent = stLabels[b.dataset.st] || b.textContent; });
    renderSetupTable();
  }

  const STAGE_RANK = { breakout: 1, forming: 2, climbing: 3 };

  function sortSetupList(list) {
    const k = state.setupSortKey || 'stage';
    const dir = state.setupSortDir || 1;
    const valOf = r => {
      if (k === 's') return (r.s || '').toLowerCase();
      if(k==='sector'||k==='industry')return refine.info(r.tv)[k]||null;
      if(k==='groups')return refine.info(r.tv).groups.length;
      if (k === 'stage') return STAGE_RANK[r.stage] || 9;
      return r[k];
    };
    list.sort((a, b) => {
      const va = valOf(a), vb = valOf(b);
      if (va == null && vb == null) return 0;
      if (va == null) return 1;
      if (vb == null) return -1;
      if (typeof va === 'string') return va.localeCompare(vb, 'en', { numeric: true, sensitivity: 'base' }) * dir;
      return (va - vb) * dir || ((b.rs3m || 0) - (a.rs3m || 0));
    });
    return list;
  }

  // Optional columns stay in the original result order and never change the scan.
  const setupFields=['s','sector','industry','groups','stage','rs3m','rs','rs1m','last','chg','p1w','p1m','adr','pivot','dist','note','actions'];
  const columnsKey=()=>'chartview.v16_2.columns.'+(META.market||'in');
  const hiddenColumns=()=>{
    try{return new Set(JSON.parse(localStorage.getItem(columnsKey()))||['rs1m','p1w','p1m','note']);}
    catch{return new Set(['rs1m','p1w','p1m','note']);}
  };
  function applyColumns(){
    const hidden=hiddenColumns();
    for(const row of $('setup-thead').parentElement.rows){
      if(row.cells.length!==setupFields.length)continue;
      for(const key of hidden){
        const i=setupFields.indexOf(key);
        if(i>0&&i<setupFields.length-1)row.cells[i].hidden=true;
      }
    }
    Array.from($('setup-thead').rows[0].cells).forEach((th,i)=>th.hidden=hidden.has(setupFields[i]));
  }
  $('setup-columns').onclick=e=>{
    e.stopPropagation();
    togglePop(e.currentTarget,'column-pop',p=>{
      const hidden=hiddenColumns();
      const names=['','Sector','Industry','Groups','Stage','3M RS','12M RS','1M RS','Close','Today %','1W %','1M %','ADR %','Pivot','Distance %','Structure'];
      p.innerHTML='<div class="pop-h">Setup columns</div><div class="column-list">'+setupFields.slice(1,-1).map((key,i)=>
        '<label><input type="checkbox" data-field="'+key+'" '+(hidden.has(key)?'':'checked')+'>'+names[i+1]+'</label>').join('')+'</div>';
    });
  };
  $('column-pop').onclick=e=>e.stopPropagation();
  $('column-pop').onchange=()=>{
    const hidden=Array.from($('column-pop').querySelectorAll('[data-field]:not(:checked)'),el=>el.dataset.field);
    localStorage.setItem(columnsKey(),JSON.stringify(hidden));
    if(hidden.includes(state.setupSortKey)){state.setupSortKey='s';state.setupSortDir=1;saveState();}
    renderSetupTable();
  };
  function membershipCells(tv){
    const {sector,industry,groups,title}=refine.info(tv);
    const label=groups.length?groups[0].name.replace(/^Nifty /,'').replace(/ Index$/,''):'';
    const group=groups.length?'<span>'+esc(label==='50'?'Nifty 50':label)+'</span>'+(groups.length>1?'<b>+'+(groups.length-1)+'</b>':''):'—';
    const text=v=>'<td class="member-col"><span title="'+esc(v)+'">'+esc(v||'—')+'</span></td>';
    return text(sector)+text(industry)+'<td class="member-col"><button class="group-cell" data-company="'+esc(tv)+'" title="'+esc(title||'Stock details')+'">'+group+'</button></td>';
  }
  let setupCursor='';
  function markSetup(row,focus=false){
    const body=$('setup-tbody');
    body.querySelector('.selected')?.classList.remove('selected');
    setupCursor=row?.dataset.setupTv||'';
    if(!row)return;
    row.classList.add('selected');
    if(focus)row.focus({preventScroll:true});
    row.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  function renderSetupTable() {
    const restore=$('setup-tbody').contains(document.activeElement);
    const tf=state.setupMiniTf;
    $('setup-minis').querySelectorAll('[data-mini-tf]').forEach(btn=>{
      btn.classList.toggle('on',tf===btn.dataset.miniTf);
      btn.setAttribute('aria-pressed',String(tf===btn.dataset.miniTf));
    });
    $('setup-minis').querySelector('.trace-key').hidden=!tf;
    $('setup-tbody').closest('table').classList.toggle('with-traces',!!tf);
    document.querySelectorAll('#setup-thead th.sortable').forEach(th => {
      const k = th.dataset.ssort;
      const on = k === state.setupSortKey;
      th.classList.toggle('on', on);
      const ind = th.querySelector('.sort-ind');
      if (ind) ind.textContent = on ? (state.setupSortDir > 0 ? '^' : 'v') : '';
    });

    const q = ($('setup-search').value || '').trim().toUpperCase();
    const raw = q ? setupRows.filter(r => r.s.toUpperCase().includes(q) || r.tv.toUpperCase().includes(q) || refine.info(r.tv).search.includes(q)) : setupRows.slice();
    const list = sortSetupList(raw);
    activeResults = list.filter(r => !r.dismissed).map(r => r.tv);
    $('b-setup-open-cv').textContent = 'Open charts (' + activeResults.length + ')';
    $('b-setup-open-cv').title = activeFilterCount() ? 'Active chart filters will also apply' : 'Open active results in table order';
    $('setup-pockets').disabled = $('b-setup-open-cv').disabled = $('export-setup').disabled = !activeResults.length;

    $('setup-tbody').innerHTML = list.map(r => {
      const fl = flags[r.tv];
      return '<tr tabindex="-1" data-setup-tv="'+esc(r.tv)+'" class="' + (r.dismissed ? 'dismissed' : '') + '">' +
        '<td><button class="stock-link" data-sc-chart="'+esc(r.tv)+'" aria-label="Open chart for '+esc(r.tv)+'">'+tradingView.link(r.tv,r.s,tf,tf?'c':null,true)+
          (tf?'<i class="cv-trace" aria-hidden="true" data-trace="'+esc(r.tv)+'"></i>':'')+'</button></td>' +
        membershipCells(r.tv) +
        '<td title="'+esc(r.note||'')+'"><span class="q-badge st-' + r.stage + '">' + (r.stage === 'breakout' ? 'Fresh Breakout' : cap(r.stage)) + '</span></td>' +
        '<td title="'+StockRS.tip(StockRS.values(r))+'"><span class="rs-pill' + (r.rs3m >= 80 ? ' hi' : '') + '">' + (r.rs3m ?? '-') + '</span></td>' +
        '<td title="12M RS: ' + (r.rs ?? '-') + ' | 1M Delta: ' + (r.rs_chg != null ? (r.rs_chg >= 0 ? '+' : '') + r.rs_chg : '-') + '"><span class="rs-pill' + ((r.rs || 0) >= 80 ? ' hi' : '') + '">' + (r.rs ?? '-') + '</span>' +
          (r.rs_chg != null ? ' <span class="muted">(' + (r.rs_chg >= 0 ? '+' : '') + r.rs_chg + ')</span>' : '') + '</td>' +
        '<td><span class="rs-pill' + (r.rs1m >= 80 ? ' hi' : '') + '">' + (r.rs1m ?? '-') + '</span></td>' +
        '<td>' + fmt(r.last) + '</td>' +
        '<td class="' + ((r.chg || 0) >= 0 ? 'up' : 'down') + '">' + fpct(r.chg) + '</td>' +
        '<td class="' + ((r.p1w || 0) >= 0 ? 'up' : 'down') + '">' + fpct(r.p1w) + '</td>' +
        '<td class="' + ((r.p1m || 0) >= 0 ? 'up' : 'down') + '">' + fpct(r.p1m) + '</td>' +
        '<td>' + (r.adr != null ? r.adr.toFixed(2) + '%' : '-') + '</td>' +
        '<td>' + fmt(r.pivot) + '</td>' +
        '<td class="' + ((r.dist || 0) >= 0 ? 'up' : 'down') + '">' + fpct(r.dist) + '</td>' +
        '<td class="muted">' + esc(r.note) + '</td>' +
        '<td>' +
          '<button class="btn btn-sm sc-note" data-sc-note="'+esc(r.tv)+'" title="Record in Journal (K)" aria-label="Record '+esc(r.s)+' in Journal">'+icon('book')+'</button> '+
          '<button class="btn btn-sm" data-sc-flag="' + esc(r.tv) + '" title="Toggle Flag">' + (fl ? cap(fl) : 'Flag') + '</button> ' +
          (r.dismissed
            ? '<button class="btn btn-sm" data-sc-restore="' + esc(r.tv) + '">Restore</button>'
            : '<button class="btn btn-sm" data-sc-dismiss="' + esc(r.tv) + '" title="Remove from this screen result">x</button>') +
        '</td></tr>';
    }).join('') || '<tr><td colspan="17" class="muted">No stocks found for this setup and stage.</td></tr>';
    applyColumns();
    if(setupCursor)markSetup([...$('setup-tbody').rows].find(row=>row.dataset.setupTv===setupCursor),restore);
    if(state.tab==='setups')setupCharts.show($('setup-tbody').closest('.table-wrap'),tf,META.asof);
  }

  $('setup-thead').addEventListener('click', e => {
    const th = e.target.closest('th.sortable'); if (!th) return;
    const k = th.dataset.ssort;
    if (state.setupSortKey === k) {
      state.setupSortDir = -state.setupSortDir;
    } else {
      state.setupSortKey = k;
      state.setupSortDir = (['s','stage','sector','industry'].includes(k)) ? 1 : -1;
    }
    saveState();
    renderSetupTable();
  });

  $('setup-selector').addEventListener('click', e => {
    const b = e.target.closest('[data-sid]'); if (!b) return;
    state.setupId = b.dataset.sid; saveState(); loadSetups();
  });
  document.querySelectorAll('#setup-stages button').forEach(b => b.onclick = () => {
    state.setupStage = b.dataset.st; saveState(); loadSetups();
  });
  $('chk-show-dismissed').onchange = e => { state.showDismissed = e.target.checked; loadSetups(); };
  $('setup-search').oninput = () => renderSetupTable();
  $('setup-scope').onchange = e => {
    state.setupScope = e.target.value || 'all';
    e.target.blur();
    saveState();
    loadSetups(true);
  };
  $('b-setup-scope-reset').onclick = () => {
    state.setupScope = 'all';
    saveState();
    loadSetups(false);
  };

  $('export-setup').onclick = () => {
    downloadTxt('chartview_' + state.setupId + '_' + todayIso() + '.txt', activeResults.join(','));
    toast(activeResults.length + ' symbols exported for TradingView.');
  };

  const SETUP_DEFAULT_TF = { ha_coil_w: 'W', ha_coil_m: 'M', ha_coil_q: 'Q' };

  async function openResults(tv) {
    if (SETUP_DEFAULT_TF[state.setupId]) state.tf = SETUP_DEFAULT_TF[state.setupId];
    state.setupOrder = {key: screenKey(), symbols: activeResults.slice(), search: $('setup-search').value.trim()};
    state.sort = '';
    state.view = 'setup';
    state.focus = null;
    openingResults = true;
    switchTab('chartview');
    openingResults = false;
    await runQuery(false);
    if (tv && curSyms.includes(tv)) jumpTo(curSyms.indexOf(tv));
    else if (activeFilterCount()) toast('Chart filters are active. Use Filter to adjust the results.');
  }
  $('b-setup-open-cv').onclick = () => openResults();

  $('setup-tbody').addEventListener('click', async e => {
    const row=e.target.closest('[data-setup-tv]');
    if(row&&!e.target.closest('button,a,input'))markSetup(row,true);
    const ch = e.target.closest('[data-sc-chart]');
    if (ch) {
      if (!activeResults.includes(ch.dataset.scChart)) openSingleStockInChartView(ch.dataset.scChart);
      else await openResults(ch.dataset.scChart);
      return;
    }
    const note = e.target.closest('[data-sc-note]');
    if (note) return lab.note({tv:note.dataset.scNote},{asOf:META.asof});
    const fl = e.target.closest('[data-sc-flag]');
    if (fl) {
      const tv = fl.dataset.scFlag;
      if (flags[tv]) delete flags[tv]; else flags[tv] = state.dc;
      saveFlags(); renderSetupTable(); updateToolbarUI();
      return;
    }
    const dis = e.target.closest('[data-sc-dismiss]');
    if (dis) {
      const tv = dis.dataset.scDismiss;
      await fetch('/api/setups/dismiss', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ setup_id: state.setupId, tv, dismissed: true })
      });
      toast('Removed ' + tv.split(':')[1] + ' from this screen');
      loadSetups();
      return;
    }
    const res = e.target.closest('[data-sc-restore]');
    if (res) {
      const tv = res.dataset.scRestore;
      await fetch('/api/setups/dismiss', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ setup_id: state.setupId, tv, dismissed: false })
      });
      toast('Restored ' + tv.split(':')[1]);
      loadSetups();
    }
  });

  $('b-setup-ctx-exit').onclick = () => {
    state.view = 'list'; state.focus = null; runQuery(false);
  };

  // =========================================================================
  // CHARTVIEW CONTROLS (Focus, EMA, Volume, Filter Drawer, Sync, Flags, etc.)
  // =========================================================================
  function enterFocus(tv) {
    if (!tv) { toast('Point at a chart first (or double-click it).'); return; }
    closePops();
    cells.forEach(c => c.chart.clearCrosshairPosition());
    state.focus = tv;
    renderVisible();
  }
  function exitFocus() {
    if (!state.focus) return;
    const i = curSyms.indexOf(state.focus);
    state.focus = null;
    cells.forEach(c => c.chart.clearCrosshairPosition());
    applyLayout();
    pages = Math.max(1, Math.ceil(curSyms.length / PER));
    if (i >= 0) state.page = Math.floor(i / PER);
    renderVisible();
  }
  function syncFocus(src, t) {
    focusSync.on = true;
    try {
      for (let i = 0; i < 4; i++) {
        const o = cells[i]; if (o === src || !o.sym || !o.bars.length) continue;
        if (!t) { o.chart.clearCrosshairPosition(); paintRow(o, o.bars.length - 1); continue; }
        const finer = TFRANK[tfOf(o)] < TFRANK[tfOf(src)];
        const end = finer ? pvEnd(tfOf(src), t) : t;
        let k = -1;
        for (let j = o.bars.length - 1; j >= 0; j--) if (o.bars[j][0] <= end) { k = j; break; }
        if (k < 0 || (finer && o.bars[k][0] < t)) { o.chart.clearCrosshairPosition(); paintRow(o, o.bars.length - 1); continue; }
        const b = o.bars[k];
        o.chart.setCrosshairPosition(b[4], b[0], o.candle);
        paintRow(o, k);
      }
    } finally { focusSync.on = false; }
  }
  function focusStep(delta, absIdx = null) {
    if (!curSyms.length) return;
    const i = curSyms.indexOf(state.focus);
    const j = absIdx != null ? absIdx : (i < 0 ? 0 : Math.min(curSyms.length - 1, Math.max(0, i + delta)));
    if (curSyms[j] === state.focus) return;
    state.focus = curSyms[j];
    renderVisible();
  }

  function buildEmp(p) {
    p.innerHTML = '<div class="pop-h">EMAs (keys 1 to 4)</div>' + EMAS.map(n =>
      '<label><input type="checkbox" data-n="' + n + '"' + (state.ema[n] ? ' checked' : '') + '><i class="dot" style="background:' + ECOL[n] + '"></i>EMA ' + n + '</label>'
    ).join('');
  }
  $('b-ema').onclick = e => { e.stopPropagation(); togglePop(e.currentTarget, 'emp', buildEmp); };
  $('emp').addEventListener('click', e => {
    e.stopPropagation();
    const cb = e.target.closest('input[data-n]'); if (!cb) return;
    state.ema[+cb.dataset.n] = cb.checked;
    renderVisible();
  });

  function buildVlp(p) {
    p.innerHTML = '<div class="pop-h">Volume</div>' +
      '<label><input type="checkbox" data-v="vc"' + (state.vc ? ' checked' : '') + '>Color bars: dry-up (grey) &amp; climax (purple)</label>' +
      '<div class="pop-row">Volume SMA <select data-v="vl">' + ['10', '20', '50'].map(v => '<option value="' + v + '"' + (state.vl === v ? ' selected' : '') + '>' + v + '</option>').join('') + '</select></div>' +
      '<label><input type="checkbox" data-v="vln"' + (state.vln ? ' checked' : '') + '>Show SMA line</label>';
  }
  $('b-vol').onclick = e => { e.stopPropagation(); togglePop(e.currentTarget, 'vlp', buildVlp); };
  $('vlp').addEventListener('click', e => e.stopPropagation());
  $('vlp').addEventListener('change', e => {
    const k = e.target.dataset.v; if (!k) return;
    state[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    renderVisible();
    buildVlp($('vlp'));
  });

  function activeFilterCount() {
    const f = state.flt;
    let n = 0;
    if (f.rskon) n++;
    if (f.rs3mon) n++;
    if (f.rs1mon) n++;
    if (f.rscon) n++;
    if (f.eon && f.elen.length) n++;
    if (f.son && f.slen.length > 1) n++;
    if (f.aton) n++;
    if (f.won) n++;
    if (f.aon) n++;
    if (f.ton) n++;
    if (f.ion) n++;
    if (f.rson) n++;
    if (f.hson) n++;
    if (f.ron) n++;
    if (f.hds || f.hdz) n++;
    return n;
  }

  function paintFilterDrawer() {
    const f = state.flt;
    const tfOpts = v => ['D', 'W', 'M', 'Q'].map(t => '<option value="' + t + '"' + (t === v ? ' selected' : '') + '>' + TFNAME[t] + '</option>').join('');
    const fSel = (k, v, opts) => '<select data-f="' + k + '">' + opts.map(o => '<option value="' + o[0] + '"' + (o[0] === v ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select>';
    const fTf = k => '<select data-f="' + k + '">' + tfOpts(f[k]) + '</select>';
    const fNum = (k, attrs) => '<input type="number" data-f="' + k + '" ' + attrs + ' value="' + f[k] + '">';
    const fEmas = (attr, list) => EMAS.map(n => '<label><input type="checkbox" data-' + attr + '="' + n + '"' + (list.includes(n) ? ' checked' : '') + '>' + n + '</label>').join('');
    const card = (on, key, title, ctl, hint = '') =>
      '<div class="flt-card' + (on ? ' on' : '') + '">' +
      '<div class="flt-card-head"><label>' + (key ? '<input type="checkbox" data-f="' + key + '"' + (on ? ' checked' : '') + '>' : '') + title + '</label></div>' +
      '<div class="flt-ctl">' + ctl + '</div>' + (hint ? '<div class="flt-hint">' + hint + '</div>' : '') + '</div>';

    $('flt-body').innerHTML =
      '<div class="flt-sec">Relative Strength &amp; Trend</div>' +
      card(f.rs3mon, 'rs3mon', '3M RS Rating at least', fNum('rs3mmin', 'min="1" max="99" step="1"') + '<span>(1-99 short-term)</span>', 'Catches emerging leaders before 12M RS catches up.') +
      card(f.rs1mon, 'rs1mon', '1M RS Rating at least', fNum('rs1mmin', 'min="1" max="99" step="1"') + '<span>(1-99 · 21 sessions)</span>', 'Ranks the 21-session return across the market.') +
      card(f.rskon, 'rskon', '12M RS Rating at least', fNum('rskmin', 'min="1" max="99" step="1"') + '<span>(1-99 weighted 12M)</span>') +
      card(f.rscon, 'rscon', '12M RS Surge (1M Delta) >=', fNum('rscmin', 'min="1" max="90" step="1"') + '<span>rank points gained in 1M</span>', 'Spot stocks accelerating fastest in weighted RS rank.') +
      card(f.eon && f.elen.length > 0, 'eon', 'Price above EMA', fEmas('fe', f.elen) + fTf('etf') + fSel('esrc', f.esrc, [['c', 'Close'], ['ha', 'HA close']])) +
      card(f.son && f.slen.length > 1, 'son', 'EMAs stacked', fEmas('fs', f.slen) + fTf('stf') + fSel('sdir', f.sdir, [['up', 'short above long'], ['dn', 'short below long']])) +
      card(f.aton, 'aton', 'All-time high', fSel('atr', f.atr, ATHOPT) + (f.atr[0] === 'b' ? '' : fTf('attf'))) +
      card(f.won, 'won', '52-week high', fSel('wr', f.wr, ATHOPT.filter(o => o[0][0] === 'b'))) +
      '<div class="flt-sec">Range</div>' +
      card(f.aon, 'aon', 'ADR% at least', fNum('amin', 'step="0.1" min="0"') + '% over ' + fNum('alen', 'min="2" max="80"') + ' days') +
      card(f.ton, 'ton', 'Tight ADR5/ADR20', 'at most ' + fNum('tmax', 'step="0.05" min="0"')) +
      card(f.ion, 'ion', 'Inside bar', fSel('isrc', f.isrc, [['ha', 'Heiken Ashi'], ['c', 'Candles']]) + fTf('itf') + fNum('ida', 'min="0" max="5"') + ' ago') +
      '<div class="flt-sec">Momentum</div>' +
      card(f.rson, 'rson', 'RSI spread is', fSel('rsd', f.rsd, [['pos', 'above 0 (green)'], ['neg', 'at or below 0 (red)']]) + fTf('rstf') + '<label><input type="checkbox" data-f="rsrun"' + (f.rsrun ? ' checked' : '') + '>running</label>') +
      card(f.hson, 'hson', 'haDelta is', fSel('hsd', f.hsd, [['pos', 'above 0'], ['neg', 'at or below 0'], ['asma', 'above SMA 3'], ['bsma', 'at or below SMA 3']]) + fTf('hstf')) +
      card(f.ron, 'ron', 'RSI spread crossed', fSel('rdir', f.rdir, [['above', 'above 0 (buy)'], ['below', 'below 0 (sell)']]) + fTf('rtf') + fNum('rda', 'min="0" max="5"') + ' ago <label><input type="checkbox" data-f="rrun"' + (f.rrun ? ' checked' : '') + '>running</label>') +
      card(f.hds || f.hdz, null, 'haDelta crossed', '<label><input type="checkbox" data-f="hds"' + (f.hds ? ' checked' : '') + '>above SMA 3</label><label><input type="checkbox" data-f="hdz"' + (f.hdz ? ' checked' : '') + '>above 0</label>' + fTf('htf') + fNum('hda', 'min="0" max="5"') + ' ago');

    const names = Object.keys(state.presets || {}).sort();
    $('s-presets').innerHTML = '<option value="">Saved presets (' + names.length + ')</option>' +
      names.map(n => '<option value="' + esc(n) + '">' + esc(n) + '</option>').join('');
    $('flt-summary').textContent = activeFilterCount() ? (curSyms.length + ' of ' + totalInView + ' match') : ('All ' + totalInView + ' stocks in view');
  }

  $('flt-body').addEventListener('change', e => {
    const t = e.target, f = state.flt;
    if (t.dataset.fe) {
      const n = +t.dataset.fe;
      f.elen = t.checked ? [...new Set([...f.elen, n])] : f.elen.filter(x => x !== n);
    } else if (t.dataset.fs) {
      const n = +t.dataset.fs;
      f.slen = t.checked ? [...new Set([...f.slen, n])] : f.slen.filter(x => x !== n);
    } else if (t.dataset.f) {
      const k = t.dataset.f;
      if (t.type === 'checkbox') f[k] = t.checked;
      else if (t.type === 'number') {
        let v = parseFloat(t.value); if (!(v >= 0)) v = newFlt()[k];
        if (k === 'rs1mmin') v = Math.max(1, Math.min(99, Math.round(v)));
        f[k] = k === 'alen' ? Math.max(2, Math.min(81, Math.round(v))) : ((k === 'hda' || k === 'rda' || k === 'ida') ? Math.max(0, Math.min(5, Math.round(v))) : v);
        t.value = f[k];
      } else f[k] = t.value;
    } else return;
    runQuery(false).then(paintFilterDrawer);
  });

  $('b-flt-clear').onclick = () => { state.flt = newFlt(); runQuery(false).then(paintFilterDrawer); };
  $('b-flt-close').onclick = () => $('filter-drawer').classList.remove('open');
  $('b-filter').onclick = () => {
    $('ops-drawer').classList.remove('open');
    const dr = $('filter-drawer');
    dr.classList.toggle('open');
    if (dr.classList.contains('open')) paintFilterDrawer();
  };
  $('b-preset-save').onclick = () => {
    openModal({
      title: 'Save Filter Preset', desc: 'Save current filter rules under a name.', okText: 'Save',
      onOk: name => {
        const clean = name.trim().slice(0, 36);
        if (!clean) return;
        state.presets[clean] = JSON.parse(JSON.stringify(state.flt));
        saveState(); paintFilterDrawer(); $('s-presets').value = clean;
        toast('Saved preset "' + clean + '"');
      }
    });
  };
  $('s-presets').onchange = e => {
    const n = e.target.value; e.target.blur();
    if (!n || !state.presets[n]) return;
    state.flt = Object.assign(newFlt(), JSON.parse(JSON.stringify(state.presets[n])));
    runQuery(false).then(() => { paintFilterDrawer(); $('s-presets').value = n; });
  };
  $('b-preset-del').onclick = () => {
    const n = $('s-presets').value;
    if (!n || !state.presets[n]) return;
    delete state.presets[n]; saveState(); paintFilterDrawer();
    toast('Deleted preset "' + n + '"');
  };

  // Sync EOD & Issues Drawer
  function paintOpsDrawer(syncObj) {
    if (syncObj) {
      const pct = syncObj.total > 0 ? Math.min(100, Math.round((syncObj.done / syncObj.total) * 100)) : (syncObj.running ? 15 : 0);
      $('sync-progress-fill').style.width = pct + '%';
      $('sync-msg').textContent = syncObj.message || (syncObj.running ? 'Syncing...' : 'Ready');
      $('sync-logs').textContent = (syncObj.logs || []).join('\n') || 'No sync run yet.';
      $('sync-logs').scrollTop = $('sync-logs').scrollHeight;
      $('sync-dot').classList.toggle('busy', !!syncObj.running);
      $('sync-label').textContent = syncObj.running ? (syncObj.total ? 'Sync ' + syncObj.done + '/' + syncObj.total : 'Syncing...') : 'Sync EOD';
    }
    const realIssues = ISSUES.filter(i => i.kind !== 'note');
    $('b-issues').style.display = ISSUES.length ? '' : 'none';
    $('issues-count').textContent = realIssues.length;
    $('ops-iss-cnt').textContent = '(' + ISSUES.length + ')';
    document.querySelectorAll('#g-iss-flt button').forEach(b => b.classList.toggle('on', b.dataset.ik === state.issKind));
    const listEl = $('issues-list');
    const filteredIss = ISSUES.map((it, idx) => ({ it, idx })).filter(({ it }) => {
      if (state.issKind === 'all') return true;
      if (state.issKind === 'failed') return it.kind === 'failed' || it.kind === 'unmapped';
      return it.kind === state.issKind;
    });
    if (!filteredIss.length) {
      listEl.innerHTML = '<div class="muted">No items in this category.</div>';
      return;
    }
    listEl.innerHTML = filteredIss.map(({ it, idx }) => {
      let acts = '';
      if (it.cliff && it.tv_sym && it.ex && it.fac) {
        acts = '<div class="issue-acts">' +
          '<button class="btn btn-sm btn-primary" data-adj="apply" data-i="' + idx + '">Apply x' + it.fac + '</button>' +
          '<button class="btn btn-sm" data-adj="real" data-i="' + idx + '">Mark Real (1)</button>' +
          '<button class="btn btn-sm" data-adj="audit" data-i="' + idx + '">Audit RSI</button></div>';
      }
      return '<div class="issue-item"><div class="issue-top"><span class="tag t-' + esc(it.kind) + '">' + esc(it.kind) + '</span><b>' + esc(it.tv) + '</b></div>' +
        '<div>' + esc(it.msg) + '</div>' + acts + '</div>';
    }).join('');
  }

  $('issues-list').addEventListener('click', async e => {
    const b = e.target.closest('[data-adj]'); if (!b) return;
    const it = ISSUES[+b.dataset.i]; if (!it) return;
    if (b.dataset.adj === 'audit') {
      toast('Auditing ' + it.tv_sym + '...');
      const r = await fetch('/api/audit?tv=' + encodeURIComponent(it.tv_sym));
      const d = await r.json();
      if (d.error) { toast(d.error); return; }
      const txt = d.rows.map(x => x.variant + ':  D=' + x.D + ', W=' + x.W + ', M=' + x.M).join('\n');
      openModal({ title: 'RSI Spread Audit: ' + d.tv, desc: 'Yahoo ' + d.yf + ' (' + d.bars + ' bars, last ' + d.last_date + ')', value: txt, multiline: true, okText: 'Close', onOk: () => {} });
      return;
    }
    const fac = b.dataset.adj === 'real' ? 1 : it.fac;
    const r = await fetch('/api/adjust', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tv: it.tv_sym, ex: it.ex, fac })
    });
    const d = await r.json();
    if (!r.ok) { toast(d.error || 'Adjustment failed'); return; }
    ISSUES = d.issues || [];
    clearCharts();
    paintOpsDrawer();
    toast(it.tv_sym + (fac === 1 ? ' marked as real move.' : ' adjusted x' + fac + '.'));
    runQuery(true);
  });

  async function triggerSync(full = false) {
    const r = await fetch('/api/sync', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ full, backup: true })
    });
    const d = await r.json();
    paintOpsDrawer(d.sync);
    const message=full?'Full 30-year sync started.':'Sync EOD started.';
    toast(d.started ? message+(META.backup_configured?' Backup follows sync.':' Local only.') : 'Sync already running.');
    startSyncPoll();
  }

  function startSyncPoll() {
    clearInterval(syncTimer);
    syncTimer = setInterval(async () => {
      try {
        const r = await fetch('/api/sync/status');
        const d = await r.json();
        ISSUES = d.issues || ISSUES;
        if (d.asof) META.asof = d.asof;
        if (d.shown != null) META.shown = d.shown;
        if (d.idx_count != null) META.idx_count = d.idx_count;
        if (d.ind_count != null) META.ind_count = d.ind_count;
        if (d.alerts) { alerts = d.alerts.alerts || alerts; aevents = d.alerts.events || aevents; astate = d.alerts.state || astate; }
        paintOpsDrawer(d.sync);
        updateToolbarUI();
        if (!d.sync.running) {
          clearInterval(syncTimer);
          clearCharts();
          if(META.market==='us'){
            await bootstrap();
            toast(d.sync.message || 'Sync complete.');
            return;
          }
          refine.refresh();refine.repaint();
          state.setupOrder = null;
          if (['markets','radar','journal'].includes(state.tab)) {markets.show(state.tab);lab.show(state.tab);}
          else if (state.tab === 'overview') await loadOverview();
          else if (state.tab === 'rrg') await loadRrg();
          else if (state.tab === 'setups') await loadSetups();
          await runQuery(true);
          toast(d.sync.message || 'Sync complete.');
        }
      } catch (_) { clearInterval(syncTimer); }
    }, 800);
  }

  $('b-sync').onclick = () => triggerSync(false);
  $('b-ops-sync').onclick = () => triggerSync(false);
  $('b-ops-full').onclick = () => triggerSync(true);
  $('b-ops-backup').onclick = async () => {
    if(!META.backup_configured)return toast('No backup folder configured. Set backup_dir in config.json first.');
    toast('Saving to your backup folder...');
    const r = await fetch('/api/backup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    const d = await r.json();
    toast(r.ok ? 'Backup saved in ' + d.path : (d.error || 'Backup failed'));
  };
  $('b-issues').onclick = () => { $('filter-drawer').classList.remove('open'); $('ops-drawer').classList.toggle('open'); paintOpsDrawer(); };
  $('b-ops-close').onclick = () => $('ops-drawer').classList.remove('open');
  document.querySelectorAll('#g-iss-flt button').forEach(b => b.onclick = () => {
    state.issKind = b.dataset.ik;
    paintOpsDrawer();
  });

  $('b-sync-menu').onclick = e => {
    e.stopPropagation();
    togglePop(e.currentTarget, 'pop-sync', p => {
      let h = '<div class="pop-h">Sync &amp; Backup</div>' +
        '<div class="pop-item" data-sm="inc"><b>Sync EOD</b><span class="muted">'+(META.backup_configured?'with backup':'local only')+'</span></div>' +
        '<div class="pop-item" data-sm="full"><b>Force Full 30Y Download</b><span class="muted">rebuild</span></div>' +
        '<div class="pop-item" data-sm="bak"><b>Back up now</b><span class="muted">' + (META.backup_configured ? 'ready' : 'folder not set') + '</span></div>' +
        '<div class="pop-item" data-sm="ops"><b>Open Sync Logs &amp; Issues</b></div>' +
        '<hr><div class="pop-h">' + esc(META.source || 'Universe / Export') + '</div>' +
        (META.market==='us'?'<div class="pop-item" data-sm="import"><b>Import watchlist…</b><span>Excel / CSV</span></div>':
        '<div class="pop-item" data-sm="upload"><b>Upload Excel / CSV...</b><span class="muted">or drag-drop</span></div>');
      if (INPUT_FILES.length) {
        h += INPUT_FILES.slice(0, 8).map(f =>
          '<div class="pop-item" data-infile="' + esc(f.name) + '"><span>' + esc(f.name) + '</span><span class="muted">' + f.mtime.slice(5) + '</span></div>'
        ).join('');
      }
      p.innerHTML = h;
    });
  };
  $('pop-sync').addEventListener('click', async e => {
    e.stopPropagation();
    const it = e.target.closest('.pop-item'); if (!it) return;
    closePops();
    if (it.dataset.sm === 'inc') triggerSync(false);
    else if (it.dataset.sm === 'full') triggerSync(true);
    else if (it.dataset.sm === 'bak') $('b-ops-backup').click();
    else if (it.dataset.sm === 'ops') { $('filter-drawer').classList.remove('open'); $('ops-drawer').classList.add('open'); paintOpsDrawer(); }
    else if (it.dataset.sm === 'upload') $('file-input').click();
    else if (it.dataset.sm === 'import') $('watch-file').click();
    else if (it.dataset.infile) {
      const r = await fetch('/api/select_input', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: it.dataset.infile })
      });
      const d = await r.json();
      if (!r.ok) { toast(d.error || 'Could not load file'); return; }
      META.source = d.source; state.view = 'list'; state.focus = null;
      if (d.missing > 0) {
        toast('Switched to ' + d.source + '. Downloading ' + d.missing + ' new symbols...');
        $('ops-drawer').classList.add('open');
        startSyncPoll();
      } else {
        toast('Switched to ' + d.source + ' (' + d.count + ' symbols)');
        runQuery(false);
      }
    }
  });

  $('major-stocks').onclick=()=>{
    if(Object.values(busyPost).some(Boolean)){toast('Finishing your save. Try again in a moment.');return;}
    markets.rememberTracker();
    localStorage.setItem(majorKey,META.major_only?'0':'1');
    location.reload();
  };
  $('market-switch').onclick=async e=>{
    const btn=e.currentTarget;
    if(Object.values(busyPost).some(Boolean)){toast('Finishing your save. Try again in a moment.');return;}
    btn.disabled=true;
    try{
      const peer=await (await fetch('/api/peer')).json();
      if(!peer.ready){toast('Other market is not ready. Open Chartview.bat and let it finish loading.');return;}
      const url=new URL('/',location.href);
      url.port=peer.port;
      url.searchParams.set('panel',state.tab);
      location.assign(url);
    }catch{toast('Open Chartview.bat to start both markets.');}
    finally{btn.disabled=false;}
  };

  $('watch-file').onchange=e=>{importWatchlist(e.target.files[0]); e.target.value='';};
  $('watch-cancel').onclick=()=>$('watch-import').close();
  async function importWatchlist(file){
    if(!file)return;
    if(file.size>12*1024*1024){toast('Select a file smaller than 12 MB.');return;}
    const modal=$('watch-import'),target=$('watch-target'),name=$('watch-name'),add=$('watch-add');
    try{
      const data=await readUpload(file,'/api/watchlist-preview');
      const skipped=$('watch-skipped');
      $('watch-info').textContent=file.name+' · '+data.symbols.length+' matched'+
        (META.market==='us'?' · Nasdaq / NYSE common stocks, ≥ $500M and > $10':'')+
        (META.major_only?' · Turn off Major stocks to see all imported names.':'');
      skipped.hidden=!data.skipped.length;
      skipped.querySelector('summary').textContent=data.skipped.length+' skipped · outside the eligible list or wrong exchange';
      skipped.querySelector('p').textContent=data.skipped.join(', ');
      target.replaceChildren(new Option('New watchlist',''));
      wls.forEach((l,i)=>target.add(new Option('Add to '+l.name,String(i))));
      const current=wls.findIndex(l=>l.name===state.wl);
      if(state.view==='wl' && current>=0)target.value=String(current);
      name.value=file.name.replace(/\.[^.]+$/,'').slice(0,40);
      function preview(){
        const list=target.value===''?null:wls[+target.value];
        const old=new Set(list?.symbols);
        const extra=data.symbols.filter(t=>!old.has(t));
        $('watch-new').hidden=name.disabled=!!list;
        const error=old.size+extra.length>data.limit?'Watchlist limit exceeded':
          !list&&wls.length>=data.lists?'Choose an existing watchlist':
          !list&&wls.some(l=>l.name.toLowerCase()===name.value.trim().toLowerCase())?'Name already exists. Choose Add to or enter a new name.':'';
        $('watch-summary').textContent=error||extra.length+' new · '+(data.symbols.length-extra.length)+' already listed'+
          (data.missing.length?' · '+data.missing.length+' need price data':'');
        add.disabled=!!error||!extra.length||(!list&&!name.value.trim());
        add.textContent='Add '+extra.length+' stocks';
        return {list,extra};
      }
      target.onchange=name.oninput=preview;
      modal.querySelector('form').onsubmit=async e=>{
        e.preventDefault();
        const {list,extra}=preview();
        if(add.disabled||busyPost.watchlists)return;
        const dest=list?.name||name.value.trim();
        const lists=wls.slice();
        const row={name:dest,symbols:[...(list?.symbols||[]),...extra]};
        if(list)lists[+target.value]=row;else lists.push(row);
        add.disabled=true;
        try{
          const res=await fetch('/api/watchlists',{method:'POST',
            headers:{'Content-Type':'application/json','X-Chartview-Version':vers.watchlists||''},
            body:JSON.stringify({lists,imported:extra})});
          if(!res.ok){modal.close();await bootstrap();toast('Could not save. Check the list and retry.');return;}
          vers.watchlists=res.headers.get('X-Chartview-Version')||vers.watchlists;
          wls=lists;
          $('rrg-wl-sel')._lists=null;
          modal.close();
          state.view='wl';state.wl=dest;state.focus=null;
          switchTab('chartview');runQuery(false);
          if(data.missing.length)startSyncPoll();
          toast('Added '+extra.length+' stocks to '+dest);
        }catch{toast('Could not save watchlist.');preview();}
      };
      preview();
      modal.showModal();
    }catch(err){toast(err.message||'Unable to read file.');}
  }
  async function readUpload(file,url){
    if (!file) return;
    toast('Reading ' + file.name + '...');
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    const r = await fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename: file.name, content_b64: btoa(bin) })
    });
    const d = await r.json();
    if(!r.ok)throw Error(d.error||'Upload failed');
    return d;
  }
  async function handleFileUpload(file) {
    if(!file)return;
    let d;
    try{d=await readUpload(file,'/api/upload');}catch(err){toast(err.message);return;}
    META.source = d.source;
    INPUT_FILES = d.input_files || INPUT_FILES;
    state.view = 'list'; state.focus = null;
    if (d.missing > 0) {
      toast('Loaded ' + file.name + ' (' + d.count + ' symbols). Downloading ' + d.missing + ' missing symbols...');
      $('ops-drawer').classList.add('open');
      startSyncPoll();
    } else {
      toast('Loaded ' + file.name + ' (' + d.count + ' symbols, all cached)');
      runQuery(false);
    }
  }
  $('file-input').onchange = e => { if (e.target.files[0]) handleFileUpload(e.target.files[0]); e.target.value = ''; };

  const dropEl = $('drop-overlay');
  window.addEventListener('dragover', e => { e.preventDefault(); dropEl.classList.add('on'); });
  window.addEventListener('dragleave', e => { if (e.relatedTarget === null) dropEl.classList.remove('on'); });
  window.addEventListener('drop', e => {
    e.preventDefault(); dropEl.classList.remove('on');
    if (e.dataTransfer.files[0]) {
      const handler=META.market==='us'||state.view==='wl'?importWatchlist:handleFileUpload;
      handler(e.dataTransfer.files[0]);
    }
  });

  // Flags, Watchlists, Alerts, Pivots & AVWAP
  function saveFlags() { postStore('flags', () => flags, () => bootstrap(), 'Flags'); }
  function saveWls() { $('rrg-wl-sel')._lists = null; postStore('watchlists', () => ({ lists: wls }), () => bootstrap(), 'Watchlists'); }
  function saveAlerts() { postStore('alerts', () => ({ alerts }), () => bootstrap(), 'Alerts'); }
  function savePivots() { postStore('pivots', () => ({ pivots }), () => bootstrap(), 'Pivots'); }
  function saveAvwaps() { postStore('avwaps', () => ({ avwaps }), () => bootstrap(), 'AVWAP lines'); }

  function openFlagPalette(anchor, cellIdx) {
    togglePop(anchor, 'pal', p => {
      p.dataset.cell = cellIdx;
      p.innerHTML = FC.map(c => '<button class="swatch" data-c="' + c + '" title="' + cap(c) + '" style="background:' + FHEX[c] + '"></button>').join('') +
        '<button class="btn btn-sm" data-c="">Clear</button>';
    });
  }
  $('pal').addEventListener('click', e => {
    e.stopPropagation();
    const b = e.target.closest('[data-c]'); if (!b) return;
    const c = cells[+$('pal').dataset.cell]; if (!c || !c.sym) return;
    if (b.dataset.c) { flags[c.sym.tv] = b.dataset.c; state.dc = b.dataset.c; saveState(); }
    else delete flags[c.sym.tv];
    closePops(); saveFlags(); paintHead(c); updateToolbarUI();
    if (state.view === 'flag') runQuery(true);
  });

  function quickFlagHovered() {
    const c = hov; if (!c || !c.sym) return;
    if (flags[c.sym.tv]) { delete flags[c.sym.tv]; toast(c.sym.s + ' unflagged'); }
    else { flags[c.sym.tv] = state.dc; toast(c.sym.s + ' flagged ' + state.dc); }
    saveFlags(); paintHead(c); updateToolbarUI();
    if (state.view === 'flag') runQuery(true);
  }

  const isBasket=l=>/^IDX /i.test(l.name);
  function watchChoices(tv){
    const rows=custom=>wls.map((l,k)=>isBasket(l)===custom?
      '<label><input type="checkbox" data-k="'+k+'"'+(l.symbols.includes(tv)?' checked':'')+'>'+esc(l.name)+'</label>':'').join('');
    const baskets=rows(true);
    return rows(false)+(baskets?'<details><summary>Custom index lists ('+wls.filter(isBasket).length+')</summary>'+baskets+'</details>':'');
  }
  function stockMark(tv) {
    return flags[tv] ? flagSvg(flags[tv]) : '';
  }
  function refreshStock(tv) {
    document.querySelectorAll('[data-tr-mark]').forEach(el => {
      if (el.dataset.trMark === tv) el.innerHTML = stockMark(tv);
    });
    cells.forEach(c => { if (c.sym?.tv === tv) paintHead(c); });
    document.querySelectorAll('.mx-stock .mx-tile').forEach(el => {
      if (el.dataset.instrument === tv) el.nextElementSibling.innerHTML = stockMark(tv);
    });
    updateToolbarUI();
  }
  function stockMenu(anchor,tv,day) {
    closePops();
    openWlPop(anchor,null,tv);
    const record = document.createElement('button');
    record.className='btn btn-sm';
    record.textContent='Record in Journal · '+day;
    record.onclick=()=>{
      closePops();
      lab.note({tv},{asOf:day,replay:day<META.asof});
    };
    $('wlp').querySelector('.mx-palette').after(record);
    const industry=refine.info(tv).industry;
    if(industry && GROUPS.some(g=>g.g==='ind' && g.name===industry)){
      const peers=document.createElement('button');
      peers.className='btn btn-sm';
      peers.textContent='Industry peers · '+industry;
      peers.onclick=()=>{closePops();markets.peers(industry);};
      record.before(peers);
    }
    placePop($('wlp'),anchor.getBoundingClientRect());
  }
  function openWlPop(anchor, cellIdx, matrixTv) {
    const tv = matrixTv || cells[cellIdx]?.sym?.tv;
    if (!tv) return;
    togglePop(anchor, 'wlp', p => {
      p.dataset.tv = tv;
      p.dataset.matrix = matrixTv ? '1' : '';
      const palette = matrixTv ? '<div class="mx-palette pop-pal">' +
        FC.map(color=>'<button class="swatch" data-color="'+color+'" aria-label="Flag '+color+'" title="'+cap(color)+'" style="background:'+FHEX[color]+'">'+(flags[tv]===color?'✓':'')+'</button>').join('')+
        '<button class="btn btn-sm" data-color="">Clear flag</button></div><hr>' : '';
      p.innerHTML = '<div class="pop-h">' + esc(tv.split(':').at(-1)) + (matrixTv ? ' · Flag or watchlist' : ' in watchlists') + '</div>' + palette +
        watchChoices(tv) +
        '<hr><div class="pop-item" data-new="1" style="color:var(--accent);font-weight:600">+ New watchlist with this stock</div>';
    });
  }
  $('wlp').addEventListener('click', e => {
    e.stopPropagation();
    const {tv,matrix} = $('wlp').dataset;
    if (!tv) return;
    const name = tv.split(':').at(-1);
    const swatch = e.target.closest('[data-color]');
    if (swatch && matrix) {
      const color = swatch.dataset.color;
      if (color) { flags[tv] = color; state.dc = color; saveState(); }
      else delete flags[tv];
      saveFlags();refreshStock(tv);closePops();
      toast(name + (color ? ' flagged ' + color : ' unflagged'));
      return;
    }
    if (e.target.closest('[data-new]')) {
      closePops();
      openModal({
        title: 'New Watchlist', desc: 'Adds ' + name + ' to the new watchlist.', okText: 'Create',
        onOk: name => {
          const clean = name.trim().slice(0, 40);
          if (!clean || wls.some(l => l.name.toLowerCase() === clean.toLowerCase())) { toast('Invalid or duplicate name'); return; }
          wls.push({ name: clean, symbols: [tv] }); saveWls(); refreshStock(tv);
          toast(tv.split(':').at(-1) + ' added to "' + clean + '"');
        }
      });
      return;
    }
    const cb = e.target.closest('input[data-k]'); if (!cb) return;
    const l = wls[+cb.dataset.k], at = l.symbols.indexOf(tv);
    if (cb.checked && at < 0) l.symbols.push(tv);
    else if (!cb.checked && at >= 0) l.symbols.splice(at, 1);
    saveWls(); refreshStock(tv);
    if (!matrix && state.view === 'wl' && l.name === state.wl && !cb.checked) { closePops(); runQuery(true); }
  });

  // Alerts Popover
  let alf = { type: 'rsi', tf: 'W', dir: 'above', level: '', live: true, repeat: false, ref: 'sma' };
  function paintAlertPop(p) {
    const s = chartCache.get(chartCacheKey(p.dataset.tv)) || chartCache.get(p.dataset.tv + '|'); if (!s) return;
    const f = alf, un = evOf(s.tv).filter(e => !e.seen), mine = alOf(s.tv);
    const opt = (v, t, cur) => '<option value="' + v + '"' + (v === cur ? ' selected' : '') + '>' + t + '</option>';
    let h = '<div class="pop-h">Alerts for ' + esc(s.s) + '<button class="log-link">History</button></div>';
    if (un.length) h += un.slice(0, 5).map(e => '<div class="pop-row"><span class="' + (e.dir === 'above' ? 'up' : 'down') + '" style="font-weight:700">' + evTag(e) + '</span><span>' + esc(evText(e)) + '</span><button class="pop-x" data-seen="' + esc(e.id) + '">x</button></div>').join('') + '<hr>';
    if (mine.length) h += mine.map(a => '<div class="pop-row" style="justify-content:space-between"><span>' + (isDone(a)?'Fired &middot; ':'') + esc(ruleText(a)) + '</span><button class="pop-x" data-del="' + esc(a.id) + '">x</button></div>').join('') + '<hr>';
    h += '<div class="pop-h">New alert</div>' +
      '<div class="pop-row"><select data-a="type">' + opt('rsi', 'RSI spread', f.type) + opt('hd', 'haDelta', f.type) + opt('price', 'Price close', f.type) + '</select>' +
      '<select data-a="tf">' + opt('D', 'Daily', f.tf) + opt('W', 'Weekly', f.tf) + opt('M', 'Monthly', f.tf) + '</select>' +
      '<select data-a="dir">' + opt('above', 'Above', f.dir) + opt('below', 'Below', f.dir) + '</select></div>';
    if (f.type === 'hd') h += '<div class="pop-row"><select data-a="ref">' + opt('sma', 'against SMA 3', f.ref) + opt('zero', 'against zero line', f.ref) + '</select></div>';
    if (f.type === 'price') h += '<div class="pop-row">Level <input type="number" step="any" min="0" data-a="level" value="' + esc(f.level) + '"></div>';
    if (f.tf !== 'D') h += '<label><input type="checkbox" data-a="live"' + (f.live ? ' checked' : '') + '>Count running candle</label>';
    h += '<label><input type="checkbox" data-a="repeat"' + (f.repeat ? ' checked' : '') + '>Keep watching after it fires</label>' +
      '<div class="pop-foot"><span class="muted">Checked on Sync/Run</span><button class="btn btn-sm btn-primary" data-a="add">Create alert</button></div>';
    p.innerHTML = h;
  }
  function openAlertPop(c) {
    if (!c || !c.sym) return;
    const bell = c.h1.querySelector('.bell') || c.h1;
    alf.level = String(c.sym.last);
    togglePop(bell, 'alp', p => { p.dataset.tv = c.sym.tv; paintAlertPop(p); });
  }
  $('alp').addEventListener('click', e => {
    e.stopPropagation();
    const p = $('alp'), s = chartCache.get(chartCacheKey(p.dataset.tv)) || chartCache.get(p.dataset.tv + '|'); if (!s) return;
    if(e.target.closest('.log-link')){refine.log(s.tv);return;}
    const t = e.target.closest('[data-del],[data-seen],[data-a="add"]'); if (!t) return;
    if (t.dataset.del) {
      alerts = alerts.filter(a => a.id !== t.dataset.del); saveAlerts(); paintAlertPop(p); cells.forEach(c => { if (c.sym) paintHead(c); }); updateToolbarUI();
    } else if (t.dataset.seen) {
      setSeen([t.dataset.seen]).then(()=>paintAlertPop(p)).catch(()=>toast('Could not update alert history.'));
    } else {
      if (alf.type === 'price' && !(+alf.level > 0)) { toast('Enter a price level above 0'); return; }
      const a = {
        id: 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        tv: s.tv, type: alf.type, tf: alf.tf, dir: alf.dir,
        level: alf.type === 'price' ? +alf.level : null,
        ref: alf.type === 'hd' ? alf.ref : null,
        live: alf.tf !== 'D' && !!alf.live, repeat: !!alf.repeat,
        from: s.last_day || todayIso(), created: todayIso()
      };
      alerts.push(a); saveAlerts(); paintAlertPop(p); cells.forEach(c => { if (c.sym) paintHead(c); }); updateToolbarUI();
      toast('Alert set: ' + ruleText(a));
    }
  });
  $('alp').addEventListener('change', e => {
    const k = e.target.dataset.a; if (!k || k === 'add' || k === 'level') return;
    alf[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    if (k === 'type') alf.live = alf.type !== 'price';
    paintAlertPop($('alp'));
  });
  $('alp').addEventListener('input', e => { if (e.target.dataset.a === 'level') alf.level = e.target.value; });

  // Pivots & AVWAP Menu
  async function fetchAv(tv, tf, d, how) {
    const r = await fetch('/api/avwap?' + new URLSearchParams({ tv, tf, d, how }).toString());
    if (!r.ok) throw new Error('AVWAP failed');
    const obj = await r.json();
    avc[tv + '|' + obj.d] = obj.rows;
    return obj;
  }

  function pivotSymbol(tv) {
    if (state.tab === 'markets' && trackerCell?.sym?.tv === tv) return trackerCell.sym;
    return chartCache.get(chartCacheKey(tv)) || chartCache.get(tv + '|');
  }
  function paintPivotPop(p) {
    const s = pivotSymbol(p.dataset.tv); if (!s) return;
    const tf = p.dataset.tf, d = p.dataset.d, lv = +p.dataset.lv;
    const mine = pvOf(s.tv), here = mine.find(x => x.tf === tf && x.d === d);
    const avMine = avOf(s.tv);
    let h = '<div class="pop-h">Pivot line for ' + esc(s.s) + '</div>';
    if (here) {
      h += '<div class="pop-row">Pivot at <b>' + fmt(here.lv) + '</b> (' + TFNAME[here.tf] + ' ' + here.d + ')</div>' +
        '<div class="pop-foot"><span></span><button class="btn btn-sm" data-pv="del" data-id="' + here.id + '">Remove pivot</button></div>';
    } else if (mine.length >= 3) {
      h += '<div class="muted">This stock has 3 pivot lines. Remove one first.</div>';
    } else {
      h += '<div class="pop-row">Real close <b>' + fmt(lv) + '</b> (' + TFNAME[tf] + ' ' + d + ')</div>' +
        '<div class="pop-foot"><button class="btn btn-sm" data-pv="line">Pivot only</button><button class="btn btn-sm btn-primary" data-pv="alert">Pivot + daily alert</button></div>';
    }
    if (mine.length) {
      h += '<hr>' + mine.map(x => '<div class="pop-row" style="justify-content:space-between"><span>' + TFNAME[x.tf] + ' ' + x.d + ' | <b>' + fmt(x.lv) + '</b></span><button class="pop-x" data-pv="del" data-id="' + x.id + '">x</button></div>').join('');
    }
    h += '<hr><div class="pop-h">AVWAP (anchored VWAP)</div>';
    if (s.preview_av && !avMine.some(a => a.d === s.preview_av.d)) {
      h += '<div class="pop-row" style="justify-content:space-between"><span>Swing-High ' + s.preview_av.d + '</span><button class="pop-lk" data-av="save_prev" data-d="' + s.preview_av.d + '">Save AVWAP</button></div>';
    }
    if (avMine.length >= AV_MAX) {
      h += '<div class="muted">This stock has ' + AV_MAX + ' AVWAP lines. Remove one first.</div>';
    } else {
      h += '<div class="pop-foot">' + (tf === 'D'
        ? '<button class="btn btn-sm" data-av="day">AVWAP from this day</button>'
        : '<button class="btn btn-sm" data-av="hi">AVWAP from peak day</button><button class="btn btn-sm" data-av="lo">from low day</button>') + '</div>';
    }
    h += avMine.map(a => {
      const bt = (t, lbl) => alerts.some(x => x.vid === a.id && x.tf === t)
        ? '<span class="muted">' + lbl + ' alert set</span>'
        : '<button class="pop-lk" data-av="al" data-tf="' + t + '" data-id="' + a.id + '">' + lbl + ' close above</button>';
      return '<div class="pop-row" style="justify-content:space-between"><span>AVWAP ' + a.d + '</span><span>' + bt('D', 'D') + ' ' + bt('W', 'W') + '<button class="pop-x" data-av="del" data-id="' + a.id + '">x</button></span></div>';
    }).join('');
    p.innerHTML = h;
  }

  function openPivotMenu(c, k) {
    if (!c || !c.sym) return;
    const b = c.bars[k]; if (!b) return;
    const tf = tfOf(c), raw = c.sym[tf].c.find(r => r[0] === b[0]); if (!raw) return;
    const anchor = c.h1.querySelector('.bell') || c.h1;
    togglePop(anchor, 'pvp', p => {
      Object.assign(p.dataset, { tv: c.sym.tv, tf, d: b[0], lv: raw[4] });
      paintPivotPop(p);
    });
    pvOpened = performance.now();
  }

  $('pvp').addEventListener('click', async e => {
    e.stopPropagation();
    const p = $('pvp'), s = pivotSymbol(p.dataset.tv); if (!s) return;
    const av = e.target.closest('[data-av]');
    if (av) {
      if (av.dataset.av === 'save_prev') {
        const dStr = av.dataset.d;
        if (!avOf(s.tv).some(a => a.d === dStr) && avOf(s.tv).length < AV_MAX) {
          avwaps.push({ id: 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), tv: s.tv, d: dStr, created: todayIso() });
          saveAvwaps(); state.av = true;
          toast('Saved Swing-High AVWAP from ' + dStr);
        }
        closePops(); renderVisible(); return;
      }
      if (av.dataset.av === 'del') {
        const n = alerts.length;
        avwaps = avwaps.filter(a => a.id !== av.dataset.id);
        alerts = alerts.filter(a => a.vid !== av.dataset.id);
        saveAvwaps(); if (alerts.length !== n) saveAlerts();
        closePops(); renderVisible(); toast('AVWAP removed'); return;
      }
      if (av.dataset.av === 'al') {
        const a = avwaps.find(x => x.id === av.dataset.id); if (!a) return;
        alerts.push({
          id: 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
          tv: s.tv, type: 'av', tf: av.dataset.tf, dir: 'above', level: null, ref: null,
          live: false, repeat: false, from: s.last_day || todayIso(), created: todayIso(), ad: a.d, vid: a.id
        });
        saveAlerts(); closePops(); renderVisible(); toast((av.dataset.tf === 'D' ? 'Daily' : 'Weekly') + ' close above AVWAP alert set.'); return;
      }
      closePops();
      try {
        const r = await fetchAv(s.tv, p.dataset.tf, p.dataset.d, av.dataset.av);
        if (avOf(s.tv).some(a => a.d === r.d)) { toast('An AVWAP from ' + r.d + ' already exists.'); return; }
        avwaps.push({ id: 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), tv: s.tv, d: r.d, created: todayIso() });
        saveAvwaps(); state.av = true; renderVisible(); toast('AVWAP from ' + r.d + ' (start ' + fmt(r.src) + ').');
      } catch (_) { toast('Could not compute AVWAP.'); }
      return;
    }
    const pv = e.target.closest('[data-pv]'); if (!pv) return;
    if (pv.dataset.pv === 'del') {
      const id = pv.dataset.id, n = alerts.length;
      pivots = pivots.filter(x => x.id !== id); alerts = alerts.filter(a => a.pid !== id);
      savePivots(); if (alerts.length !== n) saveAlerts();
      closePops(); renderVisible(); toast('Pivot removed'); return;
    }
    const id = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const obj = { id, tv: s.tv, tf: p.dataset.tf, d: p.dataset.d, lv: +p.dataset.lv, created: todayIso() };
    pivots.push(obj); savePivots();
    if (pv.dataset.pv === 'alert') {
      alerts.push({
        id: 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        tv: s.tv, type: 'price', tf: 'D', dir: 'above', level: obj.lv, ref: null,
        live: false, repeat: false, from: s.last_day || todayIso(), created: todayIso(), pid: id
      });
      saveAlerts(); toast('Pivot and daily alert set at ' + fmt(obj.lv));
    } else toast('Pivot set at ' + fmt(obj.lv));
    closePops(); renderVisible();
  });

  // Grid Click & Contextmenu
  gridEl.addEventListener('click', async e => {
    const note = e.target.closest('.cv-note');
    if (note) {
      const stock = cells[+note.dataset.cell].sym;
      if (replay) replayNote(stock);
      else if (!gridBusy()) lab.note(stock);
      return;
    }
    const dx = e.target.closest('[data-cv-dis]');
    if (dx) {
      e.stopPropagation();
      const tv = dx.dataset.cvDis;
      await fetch('/api/setups/dismiss', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ setup_id: state.setupId, tv, dismissed: true })
      });
      toast('Removed ' + tv.split(':')[1] + ' from this setup screen');
      if (state.focus === tv) {
        const i = curSyms.indexOf(tv);
        state.focus = curSyms[i + 1] || curSyms[i - 1] || null;
      }
      runQuery(true);
      return;
    }
    const ix = e.target.closest('.idxn');
    if (ix) {
      e.stopPropagation();
      const title=state.view==='queue'?queue.title:groupTitles[state.view];
      if(title && (ix.dataset.mem||ix.dataset.list)){
        const {view,sort,page,focus,layout,tf,type,mem,wl}=state;
        groupReturn={title,child:ix.dataset.mem||ix.dataset.list,
          parent:{view,sort,page,focus,layout,tf,type,mem,wl,flt:structuredClone(state.flt)}};
      }
      if (ix.dataset.mem) { state.view = 'mem'; state.mem = ix.dataset.mem; state.focus = null; runQuery(false); return; }
      if (ix.dataset.list) { state.view = 'wl'; state.wl = ix.dataset.list; state.focus = null; runQuery(false); return; }
    }
    const fl = e.target.closest('.flag');
    if (fl) {
      e.stopPropagation();
      const c = cells[+fl.dataset.cell]; if (!c || !c.sym) return;
      if (e.shiftKey || flags[c.sym.tv]) openFlagPalette(fl, c.i);
      else { flags[c.sym.tv] = state.dc; saveFlags(); paintHead(c); updateToolbarUI(); toast(c.sym.s + ' flagged ' + state.dc); }
      return;
    }
    const wl = e.target.closest('.wl');
    if (wl) { e.stopPropagation(); openWlPop(wl, +wl.dataset.cell); return; }
    const bl = e.target.closest('.bell');
    if (bl) { e.stopPropagation(); openAlertPop(cells[+bl.dataset.cell]); return; }
  });
  gridEl.addEventListener('contextmenu', e => {
    const fl = e.target.closest('.flag');
    if (fl) { e.preventDefault(); e.stopPropagation(); openFlagPalette(fl, +fl.dataset.cell); }
  });

  // Toolbar UI Sync
  function updateToolbarUI() {
    const market = META.market ? META.market.toUpperCase() : 'India';
    document.title = 'Chartview v16_2 | ' + market;
    $('grid-pockets').hidden=!curSyms.some(t=>!t.startsWith('IDX:'));
    const child=state.view==='mem'?state.mem:state.view==='wl'?state.wl:null;
    if(groupReturn && child!==groupReturn.child)groupReturn=null;
    $('group-back').hidden=!groupReturn;
    if(groupReturn)$('group-back').textContent='Back to '+groupReturn.title;
    $('context').hidden = !groupReturn && !['wl','alert','flag','setup','queue'].includes(state.view);
    $('queue-back').hidden = $('queue-info').hidden = state.view !== 'queue';
    if (state.view === 'queue') {
      $('queue-back').textContent = 'Back to ' + cap(queue.from);
      $('queue-info').textContent = queue.title + ' / ' + curSyms.length + (queue.symbols[0]?.startsWith('IDX:')?' groups':' stocks') + (activeFilterCount() ? ' / Chart filters active' : '');
    }
    $('s-sort').options[0].textContent = state.view === 'setup' ? 'Setup order' : state.view === 'queue' ? cap(queue.from) + ' order' : 'Export order';
    document.querySelectorAll('#g-tf button').forEach(b => b.classList.toggle('on', !state.focus && b.dataset.tf === state.tf));
    document.querySelectorAll('#g-type button').forEach(b => b.classList.toggle('on', b.dataset.type === state.type));
    document.querySelectorAll('#g-view button').forEach(b => b.classList.toggle('on', b.dataset.view === state.view));

    $('s-layout').value = state.layout;
    $('s-sort').value = state.sort;
    $('s-sort').title = $('s-sort').selectedOptions[0]?.textContent || 'Sort charts';

    const onEmas = EMAS.filter(n => state.ema[n]);
    $('b-ema').textContent = 'EMA ' + (onEmas.length > 2 ? '(' + onEmas.length + ')' : onEmas.join(' ') || 'off');
    $('b-ema').title = 'EMAs (1 to 4) | ' + (onEmas.join(', ') || 'None');
    $('b-ema').classList.toggle('on', onEmas.length > 0);
    $('b-rankPane').classList.toggle('on',state.rankPane);
    $('b-rsi').classList.toggle('on', state.rsi);
    $('b-hd').classList.toggle('on', state.hd);
    syncRh();
    $('b-ib').classList.toggle('on', state.ib);
    $('b-av').classList.toggle('on', state.av);
    $('b-pat').classList.toggle('on', state.pat);
    $('b-rsb').classList.toggle('on', state.rsb);
    $('b-52').classList.toggle('on', state.wh);
    $('b-athl').classList.toggle('on', state.athl);
    $('b-vol').classList.toggle('on', state.vc || state.vln);
    $('b-cross').classList.toggle('on', state.crossCircle);
    $('b-vals').classList.toggle('on', state.vals);
    $('b-focus').classList.toggle('on', !!state.focus);
    $('app').classList.toggle('focus', !!state.focus);

    // Setup Context Banner
    const inSetup = state.view === 'setup';
    $('setup-ctx-bar').style.display = inSetup ? 'inline-flex' : 'none';
    if (inSetup) {
      const m = SETUP_CATALOG.find(x => x.id === state.setupId);
      const scTxt = (state.setupScope && state.setupScope !== 'all') ? (' | ' + setupScopeLabel) : '';
      const search = state.setupOrder?.key === screenKey() ? state.setupOrder.search : '';
      $('setup-ctx-label').textContent = (m ? m.name : state.setupId) + scTxt +
        (state.setupStage !== 'all' ? ' / ' + cap(state.setupStage) : '') +
        (search ? ' / ' + search : '') + ' (' + curSyms.length + ')';
    }

    const fc = activeFilterCount();
    $('b-filter').classList.toggle('on', fc > 0);
    $('flt-badge').style.display = fc > 0 ? '' : 'none';
    $('flt-badge').textContent = fc;

    const unseen = aevents.filter(e => !e.seen).length;
    $('b-alview').innerHTML = bellSvg('currentColor',false)+'<span>Alerts</span>'+(unseen?'<b>'+unseen+'</b>':'');
    $('b-alview').setAttribute('aria-label','Alert log, '+unseen+' unread');
    refine.identity(state.focus);
    $('b-alview').classList.toggle('hot', unseen > 0);

    const idxSel = $('s-idx');
    const inMem = state.view === 'mem';
    idxSel.innerHTML = '<option value="">Indices / Industries</option>' +
      '<optgroup label="Market data">'+['major','Broad','Sector','Theme','ref'].map(k=>
        '<option value="'+k+'">'+groupTitles[k]+(k==='ref'?' ('+META.refs+')':'')+'</option>').join('')+'</optgroup>'+
      '<option value="idx">My IDX (' + (META.idx_count || 0) + ')</option>' +
      '<option value="ind">Industries (' + (META.ind_count || 0) + ')</option>' +
      (inMem ? '<option value="mem">' + esc(GROUPS.find(g=>g.tv===state.mem)?.name || state.mem.replace('IDX:IND_', '')) + ' (' + totalInView + ')</option>' : '');
    idxSel.value = inMem ? 'mem' : (['idx','ind','major','Broad','Sector','Theme','ref'].includes(state.view) ? state.view : '');
    idxSel.classList.toggle('on', !!idxSel.value);

    const wlSel = $('s-wl');
    const options = custom => wls.map((l,k)=>isBasket(l)===custom?
      '<option value="'+k+'">'+esc(l.name)+' ('+l.symbols.length+')</option>':'').join('');
    const baskets=options(true);
    wlSel.innerHTML='<option value="">Watchlists</option><option value="+">+ New watchlist...</option><option value="import">Import CSV / Excel…</option>'+
      options(false)+(baskets?'<optgroup label="Custom index lists">'+baskets+'</optgroup>':'');
    const wk = state.view === 'wl' ? wls.findIndex(l => l.name === state.wl) : -1;
    wlSel.value = wk >= 0 ? String(wk) : '';
    wlSel.classList.toggle('on', wk >= 0);

    $('g-wl').style.display = state.view === 'wl' ? 'inline-flex' : 'none';
    $('g-al').style.display = state.view === 'alert' ? 'inline-flex' : 'none';
    $('s-alv').value = state.alv;
    const inFlag = state.view === 'flag';
    $('g-fc').style.display = inFlag ? 'inline-flex' : 'none';
    $('b-export').style.display = inFlag ? '' : 'none';
    if (inFlag) {
      const cnt = {}; Object.values(flags).forEach(c => { cnt[c] = (cnt[c] || 0) + 1; });
      $('g-fc').innerHTML = '<button data-fc="all" class="' + (state.fc === 'all' ? 'on' : '') + '">All ' + Object.keys(flags).length + '</button>' +
        FC.map(c => '<button data-fc="' + c + '" title="' + cap(c) + '" class="' + (state.fc === c ? 'on' : '') + '"><i class="dot" style="background:' + FHEX[c] + '"></i>' + (cnt[c] || 0) + '</button>').join('');
    }

    $('market-switch').textContent=market+' ⇄';
    $('market-switch').title='Switch to '+(META.market?'India':'US')+(META.market?' · Orange names mark $500M to under $1B':'');
    $('status').innerHTML = esc(META.asof || '') +
      '<span>' + curSyms.length.toLocaleString('en-US') + (fc ? ' / ' + totalInView : '') + ' in view</span>';
    $('status').title = (META.source || '') + ' | ' + Object.keys(flags).length + ' flagged | ' + (META.shown || 0) + ' cached symbols';
    paintReview();

    const fi = state.focus ? curSyms.indexOf(state.focus) : -1;
    $('page').textContent = state.focus
      ? (fi >= 0 ? 'Stock ' + (fi + 1) + ' / ' + curSyms.length : 'Focus')
      : (curSyms.length ? 'Page ' + (state.page + 1) + ' / ' + pages : 'No charts');
    $('b-prev').disabled = state.focus ? fi <= 0 : state.page <= 0;
    $('b-next').disabled = state.focus ? fi >= curSyms.length - 1 : state.page >= pages - 1;
  }

  // Toolbar Event Wiring
  document.querySelectorAll('#g-tf button').forEach(b => b.onclick = () => { if (state.focus) exitFocus(); state.tf = b.dataset.tf; renderVisible(); });
  document.querySelectorAll('#g-type button').forEach(b => b.onclick = () => { state.type = b.dataset.type; renderVisible(); });
  document.querySelectorAll('#g-view button').forEach(b => b.onclick = () => { state.view = b.dataset.view; state.focus = null; runQuery(false); });
  $('s-layout').onchange = e => {
    const first = state.focus ? Math.max(0, curSyms.indexOf(state.focus)) : state.page * PER;
    state.focus = null; state.layout = e.target.value; e.target.blur();
    applyLayout(); pages = Math.max(1, Math.ceil(curSyms.length / PER));
    state.page = Math.min(pages - 1, Math.floor(first / PER));
    renderVisible();
  };
  $('rp-rankPane').onclick=$('b-rankPane').onclick=()=>{
    state.rankPane=!state.rankPane;
    $('rp-rankPane').setAttribute('aria-pressed',String(state.rankPane));
    $('b-rankPane').classList.toggle('on',state.rankPane);
    saveState();
    if(replay)paintReplay();else renderVisible();
  };
  $('b-rsi').onclick = () => { state.rsi = !state.rsi; renderVisible(); };
  $('b-hd').onclick = () => { state.hd = !state.hd; renderVisible(); };
  $('rh').oninput = e => { state.rh = Math.max(10, Math.min(50, +e.target.value)); cells.forEach(applyPaneHeights); syncRh(); saveState(); };
  $('rh').onchange = e => e.target.blur();
  $('chart-rank-slot').innerHTML=StockRS.picker('chart-rank');
  $('chart-rank').onchange=e=>{
    chartRank=+e.target.value;
    e.target.blur();
    if(periodSorts.includes(state.sort)){
      state.sort=periodSorts[chartRank];
      runQuery(false);
    }else cells.forEach(c=>{if(c.sym)paintHead(c);});
  };
  $('s-sort').onchange = e => {
    state.sort = e.target.value;
    if(periodSorts.includes(state.sort)){
      chartRank=periodSorts.indexOf(state.sort);
      $('chart-rank').value=String(chartRank);
    }
    e.target.blur(); runQuery(false);
  };
  $('b-ib').onclick = () => { state.ib = !state.ib; renderVisible(); };
  $('b-av').onclick = () => { state.av = !state.av; renderVisible(); };
  $('b-pat').onclick = () => { state.pat = !state.pat; renderVisible(); };
  $('b-rsb').onclick = () => { state.rsb = !state.rsb; renderVisible(); };
  $('b-52').onclick = () => { state.wh = !state.wh; renderVisible(); };
  $('b-athl').onclick = () => { state.athl = !state.athl; renderVisible(); };
  $('rp-cross').onclick=$('b-cross').onclick=()=>{
    state.crossCircle=!state.crossCircle;
    $('rp-cross').setAttribute('aria-pressed',String(state.crossCircle));
    $('b-cross').classList.toggle('on',state.crossCircle);
    saveState();
    if(replay)paintReplay();else renderVisible();
  };
  $('b-vals').onclick = () => { state.vals = !state.vals; renderVisible(); };
  $('b-focus').onclick = () => { if (state.focus) exitFocus(); else enterFocus(hov && hov.sym ? hov.sym.tv : curSyms[state.page * PER]); };
  $('b-prev').onclick = () => { if (state.focus) focusStep(-1); else if (state.page > 0) { state.page--; renderVisible(); } };
  $('b-next').onclick = () => { if (state.focus) focusStep(1); else if (state.page < pages - 1) { state.page++; renderVisible(); } };

  $('s-idx').onchange = e => {
    const v = e.target.value; e.target.blur();
    if (['idx','ind','ref','major','Broad','Sector','Theme'].includes(v)) { state.view = v; state.focus = null; runQuery(false); }
    else if (v === '') { state.view = 'list'; state.focus = null; runQuery(false); }
  };
  $('g-fc').onclick = e => { const b = e.target.closest('button'); if (!b) return; state.fc = b.dataset.fc; runQuery(false); };
  $('s-alv').onchange = e => { state.alv = e.target.value; e.target.blur(); runQuery(false); };
  $('b-al-seen').onclick = () => setSeen(aevents.filter(e=>!e.seen).map(e=>e.id)).then(()=>toast('Triggers marked read')).catch(()=>toast('Could not update alert history.'));

  $('s-wl').onchange = e => {
    const v = e.target.value; e.target.blur();
    if(v==='import'){updateToolbarUI();$('watch-file').click();return;}
    if (v === '+') {
      openModal({
        title: 'New Watchlist', okText: 'Create',
        onOk: name => {
          const clean = name.trim().slice(0, 40);
          if (!clean || wls.some(l => l.name.toLowerCase() === clean.toLowerCase())) { toast('Invalid or duplicate name'); updateToolbarUI(); return; }
          wls.push({ name: clean, symbols: [] }); saveWls();
          state.view = 'wl'; state.wl = clean; state.focus = null; runQuery(false);
        }
      });
    } else if (v === '') { state.view = 'list'; state.focus = null; runQuery(false); }
    else { state.view = 'wl'; state.wl = wls[+v].name; state.focus = null; runQuery(false); }
  };
  $('b-wl-ren').onclick = () => {
    const l = wls.find(x => x.name === state.wl); if (!l) return;
    openModal({
      title: 'Rename Watchlist', value: l.name, okText: 'Rename',
      onOk: name => { const clean = name.trim().slice(0, 40); if (!clean) return; l.name = clean; state.wl = clean; saveWls(); updateToolbarUI(); }
    });
  };
  $('b-wl-del').onclick = () => {
    const k = wls.findIndex(x => x.name === state.wl); if (k < 0) return;
    if (!confirm('Delete watchlist "' + wls[k].name + '" with ' + wls[k].symbols.length + ' symbols?')) return;
    wls.splice(k, 1); saveWls(); state.view = 'list'; runQuery(false); toast('Watchlist deleted');
  };

  function downloadTxt(filename, content) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type: 'text/plain' }));
    a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  }
  $('b-wl-exp').onclick = () => {
    const l = wls.find(x => x.name === state.wl); if (!l || !l.symbols.length) return toast('Nothing to export');
    downloadTxt('chartview_list_' + l.name.replace(/[^A-Za-z0-9_-]+/g, '_') + '_' + todayIso() + '.txt', ['###' + l.name, ...l.symbols].join(','));
    toast(l.symbols.length + ' symbols exported for TradingView.');
  };
  $('b-export').onclick = () => {
    const parts = []; let n = 0;
    FC.forEach(c => {
      if (state.fc !== 'all' && state.fc !== c) return;
      const l = Object.keys(flags).filter(k => flags[k] === c);
      if (l.length) { parts.push('###' + cap(c) + ' flag', ...l); n += l.length; }
    });
    if (!n) return toast('Nothing to export');
    downloadTxt('chartview_' + state.fc + '_' + todayIso() + '.txt', parts.join(','));
    toast(n + ' flagged symbols exported for TradingView.');
  };

  // Symbol Search
  const qEl = $('q');
  function doSearch() {
    const v = qEl.value.trim().toUpperCase(); if (!v) return;
    let i = curSyms.findIndex(tv => tv.toUpperCase() === v || (symNames[tv] || '').toUpperCase() === v);
    if (i < 0) i = curSyms.findIndex(tv => (symNames[tv] || tv).toUpperCase().startsWith(v));
    if (i >= 0) {
      jumpTo(i);
      qEl.value = '';
    } else toast(v + ' is not in this view');
  }
  qEl.addEventListener('change', () => { doSearch(); qEl.blur(); });
  qEl.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); doSearch(); qEl.blur(); }
    if (e.key === 'Escape') qEl.blur();
    e.stopPropagation();
  });

  // Keyboard Shortcuts (all v11.1 shortcuts preserved)
  document.addEventListener('keydown', e => {
    if (replay) return replayKeys(e);
    if ($('wlp').style.display === 'block' && e.key==='Escape') { closePops();return; }
    if($('watch-import').open)return;
    if ($('company').open || $('alert-history').open || $('pockets').open || $('study').open || $('write-note').open || $('shortcuts').open || $('modal-bg').style.display !== 'none') return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = e.target && e.target.tagName;
    if (e.defaultPrevented || e.target.isContentEditable || tag === 'SELECT' || tag === 'TEXTAREA' || tag === 'INPUT') return;
    const k = e.key;
    if(e.shiftKey&&k.toLowerCase()==='a'){e.preventDefault();refine.log();return;}
    if (k === '?') { e.preventDefault(); $('keys').click(); return; }
    if(state.tab==='setups'&&!$('setup-tbody').inert){
      const body=$('setup-tbody');
      if(k==='ArrowUp'||k==='ArrowDown'){
        const rows=[...body.querySelectorAll('[data-setup-tv]')];
        if(!rows.length)return;
        e.preventDefault();
        const i=rows.findIndex(r=>r.dataset.setupTv===setupCursor),d=k==='ArrowDown'?1:-1;
        markSetup(rows[i<0?(d>0?0:rows.length-1):Math.max(0,Math.min(rows.length-1,i+d))],true);
        return;
      }
      if(k.toLowerCase()==='k'){
        const row=e.target.closest('[data-setup-tv]') || body.querySelector('tr:hover');
        if(row){e.preventDefault();row.querySelector('[data-sc-note]').click();}
        return;
      }
      if(k==='Enter' && e.target.matches('tr[data-setup-tv]')){
        e.preventDefault();e.target.querySelector('[data-sc-chart]').click();return;
      }
    }
    if (state.tab === 'radar' && lab.key(e)) return;
    if (state.tab === 'markets' && markets.key(e)) return;
    if (k === 'Escape') {
      if (anyPopOpen()) closePops();
      else if ($('filter-drawer').classList.contains('open')) $('filter-drawer').classList.remove('open');
      else if ($('ops-drawer').classList.contains('open')) $('ops-drawer').classList.remove('open');
      else if (state.tab === 'rrg' && rrgFocus.size > 0) { rrgFocus.clear(); renderRrgFrame(); }
      else if (state.tab === 'rrg' && state.rrgParent) { $('b-rrg-back').click(); }
      else if ($('app').classList.contains('zen')) $('zen').click();
      else if (state.focus) exitFocus();
      return;
    }
    if (state.tab === 'rrg') {
      if (k === 'ArrowDown') { e.preventDefault(); stepRrgFocus(1); }
      else if (k === 'ArrowUp') { e.preventDefault(); stepRrgFocus(-1); }
      else if (k === 'Enter' && rrgFocus.size === 1) {
        e.preventDefault();
        const tv = [...rrgFocus][0];
        const nd = (rrgData.nodes || []).find(x => x.tv === tv);
        if (nd) {
          if (nd.g === 'stock') openSingleStockInChartView(nd.tv);
          else openParentInRrg(nd.tv);
        }
      }
      else if (k === ' ') { e.preventDefault(); $('b-rrg-play').click(); }
      else if (k === 'ArrowLeft') { e.preventDefault(); $('b-rrg-prev').click(); }
      else if (k === 'ArrowRight') { e.preventDefault(); $('b-rrg-next').click(); }
      return;
    }
    if (state.tab !== 'chartview') return;
    if(e.shiftKey&&k.toLowerCase()==='i'){e.preventDefault();refine.profile(state.focus||hov?.sym?.tv);return;}
    if (k === ' ' && (tag === 'BUTTON' || tag === 'INPUT')) return;
    if (['b', 'k'].includes(k.toLowerCase())) {
      if (e.repeat || gridBusy()) return;
      const target = (hov || cells[0])?.sym;
      if (!target || target.k === 'idx') return toast('Point to a stock chart.');
      if (k.toLowerCase() === 'b') lab.replay(target.tv);
      else lab.note(target);
      return;
    }
    if (gridBusy() && ['x','a','p'].includes(k.toLowerCase())) return;
    const command = {' ': 'mark', n:'resume', u:'undo-review', j:'page', z:'zen'}[k.toLowerCase()];
    if (command) {
      e.preventDefault();
      if (!e.repeat) $(command).click();
      return;
    }

    if (state.focus && (k === 'ArrowRight' || k === 'PageDown')) focusStep(1);
    else if (state.focus && (k === 'ArrowLeft' || k === 'PageUp')) focusStep(-1);
    else if (state.focus && k === 'Home') focusStep(0, 0);
    else if (state.focus && k === 'End') focusStep(0, curSyms.length - 1);
    else if (k === 'ArrowRight' || k === 'PageDown') { if (state.page < pages - 1) { state.page++; renderVisible(); } }
    else if (k === 'ArrowLeft' || k === 'PageUp') { if (state.page > 0) { state.page--; renderVisible(); } }
    else if (k === 'Home') { state.page = 0; renderVisible(); }
    else if (k === 'End') { state.page = pages - 1; renderVisible(); }
    else if (k === 'f' || k === 'F') $('b-focus').click();
    else if ('dDwWmMqQ'.includes(k)) { if (state.focus) exitFocus(); state.tf = k.toUpperCase(); renderVisible(); }
    else if (k === 'c' || k === 'C') { state.type = 'c'; renderVisible(); }
    else if (k === 'h' || k === 'H') { state.type = 'ha'; renderVisible(); }
    else if (k === 'l' || k === 'L') { state.type = 'l'; renderVisible(); }
    else if (e.code === 'Backquote') {
      e.preventDefault();
      state.type = TYPES[(TYPES.indexOf(state.type) + (e.shiftKey ? -1 : 1) + TYPES.length) % TYPES.length];
      renderVisible();
    }
    else if (k === 'ArrowDown' || k === 'ArrowUp') {
      e.preventDefault();
      state.type = TYPES[(TYPES.indexOf(state.type) + (k === 'ArrowDown' ? 1 : -1) + TYPES.length) % TYPES.length];
      renderVisible();
    }
    else if (k === 'v' || k === 'V') {
      const seq = [['list'], ['flag'], ['alert'], ['idx'], ['ind'], ...wls.map(l => ['wl', l.name])];
      const vw = state.view === 'mem' ? 'ind' : state.view;
      const idx = seq.findIndex(q => q[0] === vw && (q[0] !== 'wl' || q[1] === state.wl));
      const nx = seq[(idx + 1) % seq.length];
      state.view = nx[0]; if (nx[0] === 'wl') state.wl = nx[1]; state.focus = null; runQuery(false);
    }
    else if (k === 's' || k === 'S') { state.vals = !state.vals; renderVisible(); }
    else if (k === 'i' || k === 'I') { state.ib = !state.ib; renderVisible(); }
    else if (k === 'o' || k === 'O') { state.pat = !state.pat; renderVisible(); }
    else if (k === 'y' || k === 'Y') { state.wh = !state.wh; renderVisible(); }
    else if (k === 'x' || k === 'X') quickFlagHovered();
    else if (k === 'a' || k === 'A') openAlertPop(hov);
    else if (k === 'p' || k === 'P') openPivotMenu(hov, hov ? hov.hi : -1);
    else if (k === '[' || k === ']') { state.rh = Math.max(10, Math.min(rhMax(), state.rh + (k === ']' ? 5 : -5))); cells.forEach(applyPaneHeights); syncRh(); saveState(); }
    else if (k >= '1' && k <= '4') { const n = EMAS[+k - 1]; state.ema[n] = !state.ema[n]; renderVisible(); }
    else if (k === 'r' || k === 'R') { state.rsi = !state.rsi; renderVisible(); }
    else if (k === 't' || k === 'T') { state.hd = !state.hd; renderVisible(); }
    else if (k === 'g' || k === 'G') {
      const ks = Object.keys(LAYOUTS);
      $('s-layout').value = ks[(ks.indexOf(state.layout) + 1) % ks.length];
      $('s-layout').dispatchEvent(new Event('change'));
    }
    else if (k === '/') { e.preventDefault(); qEl.focus(); qEl.select(); }
    else return;
    if (k.startsWith('Arrow') || k.startsWith('Page')) e.preventDefault();
  });

  window.addEventListener('resize', () => {
    if (state.tab === 'rrg') { drawBenchmarkStrip(); drawSmoothRrgCanvas(rrgLastList); }
  });

  // Explicit review marks. A page visit alone never marks a symbol.
  let reviewKey = '', checked = new Set(), undo = [], selectedTv = null;
  function readReview() {
    const key = 'chartview.v16_2.review.' + (META.market || 'in');
    const stamp = key + '|' + META.asof;
    if (reviewKey === stamp) return;
    reviewKey = stamp;
    checked.clear(); undo = [];
    try {
      const saved = JSON.parse(localStorage.getItem(key) || localStorage.getItem(key.replace("v16_2","v16")));
      if (saved && saved.date === META.asof) checked = new Set(saved.symbols);
    } catch (_) {}
  }
  function saveReview() {
    try {
      localStorage.setItem(reviewKey.split('|')[0], JSON.stringify({date: META.asof, symbols: [...checked]}));
    } catch (_) { toast('Review progress is available in this tab only.'); }
    paintReview();
  }
  function paintReview() {
    readReview();
    let count = 0;
    for (const tv of curSyms) if (checked.has(tv)) count++;
    const total = curSyms.length;
    $('review-label').textContent = 'Review ' + count + ' / ' + total;
    $('review-summary').textContent = (total - count) + ' unchecked in this view';
    $('review-progress').max = total || 1;
    $('review-progress').value = count;
    $('mark').disabled = !total || count === total || (state.focus && !curSyms.includes(state.focus));
    $('resume').disabled = count === total;
    $('undo-review').disabled = !undo.length;
    $('reset-review').disabled = !count;
    cells.forEach(c => {
      c.cell.classList.toggle('reviewed', !!c.sym && checked.has(c.sym.tv));
      c.cell.classList.toggle('located', !state.focus && !!c.sym && c.sym.tv === selectedTv);
    });
  }
  function jumpTo(i, highlight = true) {
    if (i < 0 || i >= curSyms.length) return;
    selectedTv = highlight ? curSyms[i] : null;
    if (state.focus) focusStep(0, i);
    else { state.page = Math.floor(i / PER); renderVisible(); }
  }
  function nextUnchecked(from) {
    for (let n = 0; n < curSyms.length; n++) {
      const i = (from + n) % curSyms.length;
      if (!checked.has(curSyms[i])) { jumpTo(i); return; }
    }
    toast('All ' + curSyms.length + ' symbols reviewed.');
  }
  function markVisible() {
    if (gridBusy() || $('mark').disabled) return;
    const shown = [...new Set(cells.slice(0, PER).map(c => c.sym?.tv).filter(Boolean))];
    const added = shown.filter(tv => !checked.has(tv));
    if (added.length) {
      undo.push(added);
      added.forEach(tv => checked.add(tv));
      saveReview();
    }
    nextUnchecked(state.focus ? curSyms.indexOf(state.focus) + 1 : (state.page + 1) * PER);
  }
  $('mark').onclick = markVisible;
  $('resume').onclick = () => nextUnchecked(0);
  $('undo-review').onclick = () => {
    const last = undo.pop();
    if (!last) return;
    last.forEach(tv => checked.delete(tv));
    saveReview();
    jumpTo(curSyms.indexOf(last[0]));
    toast('Unmarked ' + last.length + ' symbol(s).');
  };
  $('reset-review').onclick = () => {
    if (!confirm('Remove review marks for the symbols in this view? Flags and watchlists will stay unchanged.')) return;
    curSyms.forEach(tv => checked.delete(tv));
    undo = [];
    saveReview();
  };
  $('page').onclick = () => {
    if (!curSyms.length) return;
    const max = state.focus ? curSyms.length : pages;
    openModal({title: state.focus ? 'Go to stock number' : 'Go to page', desc: 'Enter a number from 1 to ' + max,
      value: String(state.focus ? curSyms.indexOf(state.focus) + 1 : state.page + 1), okText: 'Go',
      onOk: value => {
        const n = Number(value);
        if (!Number.isInteger(n) || n < 1 || n > max) return toast('Enter a number from 1 to ' + max);
        jumpTo((n - 1) * (state.focus ? 1 : PER), false);
      }});
  };
  $('review-menu').onclick = e => { e.stopPropagation(); togglePop(e.currentTarget, 'review-pop'); };
  $('display').onclick = e => { e.stopPropagation(); togglePop(e.currentTarget, 'display-pop'); };
  $('display-pop').onclick = e => e.stopPropagation();
  $('zen').onclick = () => {
    const expanded = $('app').classList.toggle('zen');
    $('zen').title = expanded ? 'Restore toolbars (Z or Esc)' : 'Maximize charts (Z)';
    $('zen').setAttribute('aria-pressed', expanded);
  };

  // A mouse click on a toolbar button should leave Space available for review.
  document.addEventListener('click', e => {
    if (e.detail && e.target.closest('button') === document.activeElement) document.activeElement.blur();
  }, true);
  const shortcuts = {
    'Tracker': [['Left / Right','Move through groups'],['Up / Down','Move through stocks'],['Shift + ← / →','Step through replay'],['F','Expand or restore the chart'],['X','Toggle flag'],['Esc','Restore chart or exit replay']],
    'Markets': [['Up / Down','Move through groups or members'],['Enter','Go to members / open chart'],['Esc','Return to groups or unlock'],['Hover','Isolate a bar'],['Click','Lock or release'],['Left / Right','Step one session'],['Esc','Release selection']],
    'Rotation': [['Up / Down','Spotlight a group'],['Left / Right','Step through history'],['Space','Play / pause']],
    'Research': [['Up / Down','Move through Setups'],['Enter','Chart selected setup'],['K','Record a chart in Journal'],['B','Replay a stock'],['Up / Down','Select in Radar'],['Enter','Focus Radar selection'],['Space','Compare Radar selection'],['Left / Right','Step through replay']],
    'Review': [['Space','Mark visible and advance'],['N','First unchecked symbol'],['U','Undo last review'],['J','Jump to page or stock'],['/','Find symbol'],['Left / Right','Previous / next'],['Home / End','First / last']],
    'Charts': [['D W M Q','Timeframe'],['C H L','Candles, HA, line'],['Up / Down','Cycle chart type'],['G','Cycle grid'],['F','Focus on hovered stock'],['V','Cycle views'],['Z','Maximize charts']],
    'Indicators': [['1 2 3 4','EMA 10, 20, 50, 200'],['R','RSI spread'],['T','haDelta'],['[ ]','Pane height'],['S','Values'],['I / O','Inside bars / patterns'],['Y','52-week high distance']],
    'Actions': [['X','Quick flag'],['A','Alert'],['Shift+A','Alert log'],['Shift+I','Stock memberships'],['P','Pivot / AVWAP'],['?','Keyboard shortcuts'],['Esc','Back or close'],['Up / Down','Spotlight in rotation'],['Space','Play / pause rotation']]
  };
  $('key-list').innerHTML = Object.entries(shortcuts).map(([title,rows]) =>
    '<section><h4>' + title + '</h4>' + rows.map(([keys,action]) =>
      '<div><span>' + action + '</span><kbd>' + keys + '</kbd></div>').join('') + '</section>').join('');
  $('keys').onclick = () => {
    $('tv-link-status').textContent=document.documentElement.dataset.cvLinked==='yes'
      ? 'TradingView Link enabled · Click a ticker to switch charts. Shift-click keeps Chartview in front. Alt-click copies the symbol.'
      : 'TradingView · Click a ticker to open a chart. For existing tabs, load the tradingview-link extension and refresh Chartview.';
    $('shortcuts').showModal();
  };
  $('keys-close').onclick = () => $('shortcuts').close();

  // Small inline icons stay available without a network connection.
  const glyphs = {
    markets:'M2 12h20M5 12V5h3v7m3 0v8h3v-8m3 0V2h3v10',
    radar:'M20 9a9 9 0 1 1-5-5M17 12a5 5 0 1 1-5-5M12 12l9-9',
    book:'M5 4a2 2 0 0 1 2-2h12v20H7a2 2 0 0 1-2-2zM5 19a2 2 0 0 1 2-2h12M9 7h6M9 11h4',
    grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    pulse:'M2 12h5l3-9 4 18 3-9h5',
    orbit:'M20 7a9 9 0 1 0 1 8M20 2v5h-5M12 9v6M9 12h6',
    scan:'M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5M6 15l4-5 4 3 4-5',
    keys:'M2 5h20v16H2zM6 9h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1M6 12h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1M8 15h8',
    chevron:'M6 9l6 6 6-6', left:'M15 5l-7 7 7 7', right:'M9 5l7 7-7 7',
    filter:'M3 5h18l-7 8v6l-4 2v-8z', search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0zm-2 5 6 6',
    expand:'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6',
    sliders:'M3 7h7m4 0h7M3 17h3m4 0h11M10 5h4v4h-4zM6 15h4v4H6z',
    check:'M4 12l5 5L20 6', focus:'M3 12h4m10 0h4M12 3v4m0 10v4M19 12a7 7 0 1 1-14 0 7 7 0 1 1 14 0',
    sort:'M3 5h13M3 11h9M3 17h5M18 10v11m-4-4 4 4 4-4'
  };
  const icon = name => '<svg aria-hidden="true" class="ico" viewBox="0 0 24 24"><path d="' + glyphs[name] + '"/></svg>';
  const icons = {'#keys':'keys','#display':'sliders','#b-sync-menu':'chevron','#review-menu':'chevron','#mark':'check','#b-prev':'left','#b-next':'right','#b-filter':'filter','#b-focus':'focus','#zen':'expand','.search-box':'search','#sort-icon':'sort'};
  document.querySelectorAll('#g-tabs button').forEach((b,i) => b.insertAdjacentHTML('afterbegin',icon(['grid','radar','markets','pulse','orbit','scan','book'][i])));
  Object.entries(icons).forEach(([selector,name]) => {
    const el = document.querySelector(selector);
    if (el.title && !el.textContent.trim()) el.setAttribute('aria-label',el.title);
    el.insertAdjacentHTML('afterbegin',icon(name));
  });


  let gridBase=[], queue = {symbols:[], patterns:{}};
  // Shared for this tab only. The Charts drawer has its own configurable ADR length.
  const adrFilter = {
    params:{},
    get key(){return new URLSearchParams(this.params).toString();},
    accepts(point){
      const {adrMin,adrMax,spread,spreadTf}=this.params;
      const adr=point[4];
      if((adrMin!=null||adrMax!=null) && (adr==null||adr<adrMin||adr>adrMax))return false;
      if(!spread)return true;
      const code=point[5+'DWMQ'.indexOf(spreadTf)];
      return {positive:code>0,negative:code<0,up:code===2,down:code===-2}[spread];
    },
    bind(button,refresh){
      button.onclick=e=>{
        e.stopPropagation();
        const dialog=$('adr-range'), low=$('adr-low'), high=$('adr-high');
        const rule=$('spread-rule'),tf=$('spread-tf'),circle=$('spread-circle');
        rule.value=this.params.spread||'';
        tf.value=this.params.spreadTf||'D';
        circle.checked=state.crossCircle;
        low.value=this.params.adrMin??'';
        high.value=this.params.adrMax??'';
        high.setCustomValidity('');
        low.oninput=high.oninput=()=>high.setCustomValidity('');
        $('adr-note').textContent=state.tab==='rrg'?'Applies to the current member page at the selected point in time.':
          state.tab==='markets'?'Uses the selected date. Group returns and RS ranks stay unchanged.':'Uses the latest available session.';
        dialog.onkeydown=event=>event.stopPropagation();
        $('adr-cancel').onclick=()=>dialog.close();
        const apply=()=>{
          const a=low.value,b=high.value;
          if(a && b && +a>+b){
            high.setCustomValidity('Maximum must be at least the minimum.');
            high.reportValidity();return;
          }
          this.params={};
          if(a)this.params.adrMin=+a;
          if(b)this.params.adrMax=+b;
          const labels=[];
          if(a||b)labels.push('ADR '+(a&&b?+a+'–'+(+b):a?'≥'+(+a):'≤'+(+b))+'%');
          if(rule.value){
            this.params.spread=rule.value;
            this.params.spreadTf=tf.value;
            labels.push(tf.value+' Spread '+({positive:'>0',negative:'<0',up:'↑0',down:'↓0'})[rule.value]);
          }
          state.crossCircle=circle.checked;
          $('b-cross').classList.toggle('on',state.crossCircle);
          saveState();
          this.active=!!labels.length;
          this.label=labels.join(' · ');
          document.querySelectorAll('.adr-filter').forEach(btn=>this.paint(btn));
          dialog.close();
          refresh();
        };
        dialog.querySelector('form').onsubmit=event=>{event.preventDefault();apply();};
        $('adr-reset').onclick=()=>{low.value=high.value=rule.value='';apply();};
        dialog.showModal();
      };
      this.paint(button);
    },
    paint(button){
      button.title='Filter stocks by ADR % and RSI Spread';
      button.textContent=this.label||'ADR / RSI';
      button.classList.toggle('active',!!this.active);
    }
  };
  adrFilter.bind($('setup-adr'),()=>loadSetups());
  adrFilter.bind($('rrg-adr'),()=>renderRrgFrame());
  const markets=window.createMarkets({
    adrFilter,
    trackerPlot, anyPopOpen,
    trackerPeek:tv=>chartCache.get(chartCacheKey(tv,'swing')),
    trackerLoad:syms=>loadPageFromLocal(syms,'swing'),
    async trackerFrame(tv,day,signal,forward){
      const anchors = {[tv]:avOf(tv).slice(0,AV_MAX).map(a=>a.d)};
      const response = await chartRequest('/api/grid-replay',{
        method:'POST',signal,headers:{'Content-Type':'application/json'},
        body:JSON.stringify({symbols:[tv],day,anchors,forward,swing_preview:true})
      });
      if(!response.ok)throw Error('Replay unavailable');
      const frame=await response.json();
      return frame.charts[tv];
    },
    trackerFlag(tv){
      if (flags[tv]) delete flags[tv]; else flags[tv] = state.dc;
      saveFlags(); refreshStock(tv);
    },
    tradingView,stockLabel,stockMenu,stockMark,info:tv=>refine.info(tv),groupTitles,
    $,esc,fmt,fpct,fraction,toast,downloadTxt,cap,switchTab,openParentInRrg,setup:tv=>openGroupInSetups(tv,"ref"),
    context:()=>({meta:META,tab:state.tab,setupMiniTf:state.setupMiniTf}),
    rotation:group=>{state.rrgGroup=group;state.rrgParent='';state.rrgQuad='all';state.rrgBench='auto';rrgFocus.clear();$('rrg-search').value='';switchTab('rrg');},
    charts:(rows,focus,title)=>lab.charts(rows,focus,title)
  });
  $('setup-pockets').onclick=()=>markets.strength(activeResults.map(tv=>({tv,main:{id:state.setupId}})),{scope:state.setupScope,stage:state.setupStage,setup:adrFilter.active||$('setup-search').value.trim()?null:state.setupId},'Setups / '+(SETUP_CATALOG.find(m=>m.id===state.setupId)?.name||'')+' / '+setupScopeLabel);
  $('grid-pockets').onclick=()=>{
    if(gridBusy())return;
    const fromSetup=state.view==='setup';
    markets.strength(curSyms.map(tv=>({tv,main:{id:patternId({tv})}})),fromSetup?{scope:state.setupScope}:state.view==='queue'&&queue.scope?queue.scope:{base:gridBase},'Current charts');
  };
  const patternId = s => state.view === 'queue' ? queue.patterns[s.tv] : state.view === 'setup' ? state.setupId : null;
  $('queue-back').onclick = () => switchTab(queue.from);
  $('group-back').onclick=()=>{
    if(!groupReturn)return;
    Object.assign(state,groupReturn.parent);
    groupReturn=null;
    runQuery(true);
  };
  const lab = window.createResearch({
    stockLabel,tradingView,
    $, esc, priceText, fpct, fmt, cap, toast, downloadTxt, scopeOptions, icon, switchTab,
    strength:markets.strength,
    info:tv=>refine.info(tv),membershipCells,
    context: () => ({meta:META, catalog:SETUP_CATALOG, seen:checked}),
    list(symbols) {
      if (wls.length >= 60 || symbols.length > 5000) return toast('Watchlist limit reached.');
      openModal({title:'Create watchlist',desc:'Save '+symbols.length+' stocks in their current order.',okText:'Create',
        onOk: raw => {
          const name=raw.trim().slice(0,40);
          if(!name || wls.some(l=>l.name.toLowerCase()===name.toLowerCase())) return toast('Choose a unique name.');
          wls.push({name, symbols});saveWls();updateToolbarUI();
          toast('Added '+name+' to watchlists.');
        }});
    },
    pivotAlert(row, level) {
      if (alerts.length>=500) return toast('Alert limit reached.');
      if (alerts.some(a=>a.tv===row.tv && a.type==='price' && a.tf==='D' && a.dir==='above' && a.level===level))
        return toast('This daily alert is already set.');
      alerts.push({id:'a'+Date.now().toString(36),tv:row.tv,type:'price',dir:'above',level,
        tf:'D',live:false,repeat:false,from:row.last_day,created:todayIso()});
      saveAlerts();cells.forEach(c=>{if(c.sym?.tv===row.tv)paintHead(c);});
      toast(row.s+' / Daily close crossing above '+priceText(level));
    },
    async charts(rows, focus, title, scope=null) {
      queue = {scope,symbols:rows.map(r => r.tv), patterns:Object.fromEntries(rows.map(r => [r.tv, r.main?.id])), from:state.tab==='chartview'?'markets':state.tab, title};
      state.view = 'queue';
      state.focus = null;
      state.sort = '';
      openingResults = true;
      switchTab('chartview');
      openingResults = false;
      await runQuery(false);
      if (state.view !== 'queue' || state.tab !== 'chartview') return;
      if (focus && curSyms.includes(focus)) enterFocus(focus);
      else if (activeFilterCount()) toast('Chart filters are active. Use Filter to adjust the results.');
    }
  });

  async function setSeen(ids,read=true){
    if(!ids.length)return;
    const r=await fetch('/api/alertlog',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({[read?'seen':'unseen']:ids})});
    if(!r.ok)throw Error('Alert history unavailable');
    const d=await r.json();
    aevents=d.events;astate=d.state;
    cells.forEach(c=>{if(c.sym)paintHead(c);});
    updateToolbarUI();
    if(state.view==='alert')runQuery(true);
  }
  const refine=window.createRefinements({
    $,esc,closePops,toast,ruleText,setSeen,openGroupInChartView,
    refreshSetups(){
      if(state.tab==='setups'&&setupRows.length)renderSetupTable();
      if(state.tab==='radar')lab.refreshMemberships();
    },
    context:()=>({events:aevents,alerts,astate,focus:state.focus,wls,market:META.market}),
    replay:(tv,day)=>lab.replay(tv,day),
    showAlerts(tv,mode){
      state.view='alert';state.alv=mode;state.focus=null;
      switchTab('chartview');
      runQuery(false).then(()=>{
        if(!tv)return;
        if(curSyms.includes(tv))enterFocus(tv);
        else toast('Stock unavailable here. Check local prices and chart filters.');
      });
    }
  });

  // Boot
  async function bootstrap() {
    const r = await chartRequest('/api/bootstrap');
    const d = await r.json();
    META = d.meta || {};
    $('b-ops-sync').textContent=META.backup_configured?'Sync EOD + Backup':'Sync EOD';
    $('b-sync').title=META.backup_configured?'Refresh prices and setups, then save a backup':'Refresh prices and setups locally. No backup folder configured.';
    const libraryName=META.market==='us'?'US':'Nifty';
    Object.assign(groupTitles,{major:'Quick view',Theme:libraryName+' themes',ref:libraryName+' library'});
    for(const btn of $('rrg-group').querySelectorAll('[data-g]')){
      if(['major','Theme','ref'].includes(btn.dataset.g))btn.textContent=groupTitles[btn.dataset.g];
    }
    const major=$('major-stocks');
    major.hidden=!META.major_count;
    major.setAttribute('aria-pressed',String(!!META.major_only));
    major.title=META.market!=='us'?META.major_count+' priced stocks · cap ≥ ₹5,000 Cr. No turnover filter. Group prices and RS ranks stay unchanged.':(META.major_count||0)+' stocks · cap ≥ $1B and estimated daily turnover ≥ $25M (30-day average volume × price). Filters stock lists only. Group prices and RS ranks stay unchanged.';
    if(META.market==='us')document.querySelector('.drop-box').textContent='Import Excel, CSV or TXT into a US watchlist';
    SETUP_CATALOG = d.setup_catalog || [];
    GROUPS = d.groups || [];
    refine.refresh();
    NTF = META.candles || NTF;
    INPUT_FILES = d.input_files || [];
    ISSUES = d.issues || [];
    flags = d.flags || {};
    wls = d.watchlists || [];
    alerts = d.alerts || [];
    aevents = d.events || [];
    astate = d.astate || {};
    pivots = d.pivots || [];
    avwaps = d.avwaps || [];
    vers = d.versions || vers;
    paintOpsDrawer(d.sync);
    if (d.sync && d.sync.running) startSyncPoll();


    if (state.view === 'queue') state.view = 'list';
    readReview();
    const requested=new URLSearchParams(location.search).get('panel');
    if(requested && [...document.querySelectorAll('[data-tab]')].some(b=>b.dataset.tab===requested)){
      state.tab=requested;
      history.replaceState(null,'',location.pathname);
    }
    switchTab(state.tab);
    await runQuery(false);
    const nu = aevents.filter(e => !e.seen).length;
    if (nu) toast(nu + ' new alert trigger' + (nu === 1 ? '' : 's') + '. Open Alerts (Shift+A).');
  }

  bootstrap();
})();

