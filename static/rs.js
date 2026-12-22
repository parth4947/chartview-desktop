// Match the server's rank tuple order. The legacy "rs" field always means weighted 12M.
const StockRS = (() => {
  const periods=['12M','3M','1M'], fields=['rs','rs3m','rs1m'];
  const initial=periods.indexOf('3M');
  const values=row=>fields.map(key=>row[key]);
  const tip=ranks=>periods.map((p,i)=>p+' RS '+(ranks[i]??'—')).join(' · ');
  function picker(id,selected=initial) {
    return '<select class="rs-period" id="'+id+'" aria-label="Relative strength period" '+
      'title="Market rank · 3M uses 63 sessions, 1M uses 21. Weighted 12M combines 3/6/9/12M returns at 40/20/20/20.">'+
      periods.map((p,i)=>'<option value="'+i+'"'+(i===selected?' selected':'')+'>RS '+p+'</option>').join('')+'</select>';
  }
  return {periods,fields,initial,values,tip,picker};
})();
if(typeof module!=='undefined')module.exports=StockRS;
