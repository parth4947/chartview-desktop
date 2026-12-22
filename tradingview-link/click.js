// Only a real, top-level user click on a Chartview ticker can send a request.
if (window === window.top && /^http:\/\/(?:127\.0\.0\.1|localhost):876[56]$/.test(location.origin)) {
  const status = message => document.dispatchEvent(new CustomEvent('chartview-link-status', {detail:message}));
  window.addEventListener('click', event => {
    if (!event.isTrusted || event.defaultPrevented || event.button !== 0 ||
        event.altKey || event.ctrlKey || event.metaKey || !chrome.runtime?.id) return;
    const label = event.target.closest?.('#app [data-cv-tv], #grid-replay [data-cv-tv], #pockets [data-cv-tv]');
    if (!label || !document.title.startsWith('Chartview')) return;
    const {cvTv:symbol, cvTf:interval, cvStyle:style} = label.dataset;
    const background = event.shiftKey;
    const sent = chrome.runtime.sendMessage({symbol,interval,style,background});
    event.preventDefault();
    sent.then(reply => {
      if (reply?.error) status(reply.error);
      else if (background && reply?.ok) status('Sent '+symbol+' to TradingView');
    }).catch(() => status('TradingView Link disconnected. Refresh Chartview.'));
  }, true);
  document.addEventListener('DOMContentLoaded', () => {
    if (chrome.runtime?.id) document.documentElement.dataset.cvLinked='yes';
  }, {once:true});
}
