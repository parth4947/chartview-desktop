/* Stock names are explicit external links. Row and preview actions stay local. */
function createTradingViewLink({stockLabel,settings,toast}) {
  const intervals={D:'1D',W:'1W',M:'1M',Q:'3M'};
  const styles={c:1,l:2,ha:8,h:8};
  const labels={1:'Candles',2:'Line',8:'Heikin Ashi'};
  function attributes(symbol,tf,type) {
    const interval=intervals[tf]||'1D',style=styles[type]||1;
    const href='https://www.tradingview.com/chart/?symbol='+encodeURIComponent(symbol)+'&interval='+interval+'&style='+style;
    const title='TradingView · '+symbol+' · '+interval+' '+labels[style]+
      ' · Shift-click to send in background with Link · Alt-click to copy';
    return {interval,style,href,title};
  }
  function link(tv,text,tf,type,inline=false) {
    const label=stockLabel(tv,text);
    if(!/^(NSE|BSE|NASDAQ|NYSE|AMEX|NYSEARCA|ARCA|BATS|CBOE):[A-Z0-9_&.-]{1,48}$/.test(tv))return label;
    const defaults=settings();
    const {interval,style,href,title}=attributes(tv,tf||defaults.tf,type||defaults.type);
    const tag=inline?'span':'a';
    const safe=value=>value.replaceAll('&','&amp;');
    return '<'+tag+' class="cv-tv" data-cv-tv="'+safe(tv)+'" data-cv-tf="'+interval+'" data-cv-style="'+style+'" '+
      (inline?'':'href="'+safe(href)+'" target="ChartviewTradingView" ')+
      'title="'+safe(title)+'">'+label+'</'+tag+'>';
  }
  function refresh(root,tf,type) {
    for(const label of root.querySelectorAll('[data-cv-tv]')){
      const {interval,style,href,title}=attributes(label.dataset.cvTv,tf,type);
      label.dataset.cvTf=interval;
      label.dataset.cvStyle=style;
      label.title=title;
      if(label.tagName==='A')label.href=href;
    }
  }
  function click(event) {
    const el=event.target.closest?.('[data-cv-tv]');
    if(!el||event.button!==0)return;
    // The extension handles a physical click first, in the window capture phase.
    const handled=event.defaultPrevented;
    event.preventDefault();
    if(!el.closest('[data-ts]')||event.altKey||event.ctrlKey||event.metaKey)event.stopPropagation();
    if(handled)return;
    const {cvTv:symbol,cvTf:interval,cvStyle:style}=el.dataset;
    if(event.altKey){
      navigator.clipboard.writeText(symbol).then(()=>toast(symbol+' copied.')).catch(()=>toast('Copy unavailable.'));
      return;
    }
    const url='https://www.tradingview.com/chart/?symbol='+encodeURIComponent(symbol)+'&interval='+interval+'&style='+style;
    if(event.ctrlKey||event.metaKey){
      window.open(url,'_blank','noopener');
      return;
    }
    const target=window.open(url,'ChartviewTradingView');
    if(!target)toast('Allow TradingView links or load Chartview TradingView Link.');
    else {
      target.focus();
      toast('Load Chartview TradingView Link to reuse an existing chart and match styles.');
    }
  }
  document.addEventListener('click',click,true);
  document.addEventListener('chartview-link-status',e=>toast(e.detail));
  return {link,refresh};
}
if(typeof module!=='undefined')module.exports=createTradingViewLink;
