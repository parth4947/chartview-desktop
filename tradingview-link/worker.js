// One destination for both markets. Only the three TradingView hosts are visible.
const chartPatterns = ['www.tradingview.com','in.tradingview.com','tradingview.com']
  .map(host => 'https://'+host+'/chart/*');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function validClick(msg, sender) {
  return sender.frameId === 0 && /^http:\/\/(?:127\.0\.0\.1|localhost):876[56]\//.test(sender.url) &&
    typeof msg?.symbol === 'string' &&
    /^(NSE|BSE|NASDAQ|NYSE|AMEX|NYSEARCA|ARCA|BATS|CBOE):[A-Z0-9_&.-]{1,48}$/.test(msg.symbol) &&
    ['1D','1W','1M','3M'].includes(msg.interval) && ['1','2','8'].includes(msg.style) &&
    typeof msg.background === 'boolean';
}

function chartURL(url) {
  return /^https:\/\/(?:(?:www|in)\.)?tradingview\.com\/chart\/(?:[a-zA-Z0-9_-]+\/?)?(?:[?#].*)?$/.test(url);
}

function chooseTab(tabs) {
  return tabs.filter(t => chartURL(t.pendingUrl || t.url))
    .sort((a,b) => (b.lastAccessed || 0)-(a.lastAccessed || 0) || Number(b.active)-Number(a.active))[0];
}

function destination(base, req) {
  const url = new URL(base);
  url.searchParams.set('symbol', req.symbol);
  url.searchParams.set('interval', req.interval);
  url.searchParams.set('style', req.style);
  return url.href;
}

// Runs only in the chart's main frame. The web app exposes different handles
// across versions. Send values as structured arguments, never executable text.
async function switchChart(symbol, interval, style) {
  if (!/^\/chart\/(?:[a-zA-Z0-9_-]+\/?)?$/.test(location.pathname)) return 'left';
  const api = window.TradingViewApi;
  const chart = api?.activeChart?.() ?? api?._activeChartWidgetWV?.value?.();
  if (!chart?.setSymbol || !chart.setResolution || !chart.setChartType) return 'waiting';
  const normalize = value => String(value).replace(/^([DWM])$/, '1$1');
  const matches = () => String(chart.symbol?.() || '').toUpperCase() === symbol;
  const sameInterval = () => normalize(chart.resolution?.()) === interval;
  const sameStyle = () => chart.chartType?.() === style;
  async function apply(result) {
    if (result && typeof result.then === 'function') {
      const ok = await Promise.race([result,new Promise(resolve=>setTimeout(()=>resolve(false),4500))]);
      if (ok === false) throw Error('Chart rejected the change');
    }
  }
  try {
    if (!matches()) await apply(chart.setSymbol(symbol, {}));
    if (!sameInterval()) await apply(chart.setResolution(interval, {}));
    if (!sameStyle()) await apply(chart.setChartType(style));
    // Some builds update their getters asynchronously and return void.
    for (let i=0;i<25;i++) {
      if ((!chart.symbol || matches()) && (!chart.resolution || sameInterval()) &&
          (!chart.chartType || sameStyle())) return 'ok';
      await new Promise(resolve=>setTimeout(resolve,80));
    }
  } catch { /* A chart operation can be rejected by the site. */ }
  return 'unconfirmed';
}

let newest = 0, queue = Promise.resolve();
async function openChart(req, sequence) {
  const tabs = await chrome.tabs.query({url:chartPatterns});
  if (sequence !== newest) return {};
  let tab = chooseTab(tabs);
  let launched = false;
  if (!tab) {
    tab = await chrome.tabs.create({url:destination('https://www.tradingview.com/chart/',req),
                                    active:!req.background});
    launched = true;
  } else if (!req.background) {
    await chrome.tabs.update(tab.id,{active:true});
    await chrome.windows.update(tab.windowId,{focused:true});
  }
  const start = Date.now();
  while (sequence === newest && Date.now()-start < 18000) {
    const live = await chrome.tabs.get(tab.id);
    if (!chartURL(live.pendingUrl || live.url)) break;
    if (sequence !== newest) return {};
    let status;
    try {
      const [result] = await chrome.scripting.executeScript({
        target:{tabId:tab.id}, world:'MAIN', func:switchChart,
        args:[req.symbol,req.interval,Number(req.style)]
      });
      status = result?.result;
    } catch {
      if (live.status !== 'loading') break;
    }
    if (sequence !== newest) return {};
    if (status === 'ok') return {ok:true};
    if (status === 'left') break;
    if (status === 'unconfirmed') return {error:'Check '+req.symbol+' in TradingView. The chart change was not confirmed.'};
    if (!launched && live.status === 'complete' && Date.now()-start > 900) {
      // A site update can remove the in-place API. Preserve the layout path,
      // and navigate only the selected chart, at most once per click.
      await chrome.tabs.update(tab.id,{url:destination(live.url,req)});
      launched = true;
    }
    await sleep(180);
  }
  return {error:'TradingView could not confirm the chart. Check the symbol, interval and style.'};
}

if (typeof chrome !== 'undefined') {
  chrome.runtime.onMessage.addListener((req,sender,reply)=>{
    if (!validClick(req,sender)) return false;
    const sequence = ++newest;
    // Serialize chart mutations, discarding superseded clicks before creating tabs.
    queue = queue.then(()=>openChart(req,sequence))
      .catch(()=>({error:'Could not reach the TradingView chart. Check the tab and extension access.'}));
    queue.then(reply);
    return true;
  });
}
if (typeof module !== 'undefined') module.exports={validClick,chooseTab,destination,switchChart};
