import{useLiveSync,useBranch,useDateFilter,apiReq,F as e,Ft as t,G as n,H as r,J as i,Mt as ee,O as te,U as ne,X as a,Y as o,Z as s,_ as c,_t as re,a as l,at as u,c as ie,ft as d,h as f,h as fl,ht as p,i as ae,k as oe,lt as m,m as h,mt as g,nt as _,o as v,pt as y,r as b,t as se,ut as x,vt as S,wt as C,yt as w,z as T}from"./ui-D4_WaMI9.js";import{a as ce,c as le,d as E,f as ue,i as de,r as fe,u as D}from"./index-DG0_cRQu.js";import{i as O,n as pe,r as me,t as he}from"./charts-rP94NVff.js";var k=t(),A=w();function F(t){let i=o(),f=te();oe();let {activeBranch,matches}=useBranch();let df=useDateFilter();let effCyc=df.isFiltered&&df.startDate?{startDate:df.startDate,endDate:df.endDate||df.startDate}:(df.getCurrentBillingCycleRange?df.getCurrentBillingCycleRange(new Date()):{startDate:``,endDate:``});let[w,E]=(0,k.useState)(`won`),[F,L]=(0,k.useState)(`12`),[R,ge]=(0,k.useState)(`weighted`),[dashState,setDashState]=(0,k.useState)(()=>i.dashboard||null);const[dashTick,setDashTick]=(0,k.useState)(0);useLiveSync(()=>setDashTick(n=>n+1),[`*`,`deals`,`invoices`,`clients`,`projects`,`workspace`,`tasks`,`branches`,`accounts`]);(0,k.useEffect)(()=>{if(activeBranch===`All Branches`&&!df.isFiltered&&i.dashboard&&i.dashboard.overallPnl!==void 0&&!dashTick){setDashState(i.dashboard);return}let alive=!0;const qp=[];if(activeBranch&&activeBranch!==`All Branches`)qp.push(`branch=${encodeURIComponent(activeBranch)}`);if(effCyc.startDate)qp.push(`startDate=${encodeURIComponent(effCyc.startDate)}`);if(effCyc.endDate)qp.push(`endDate=${encodeURIComponent(effCyc.endDate)}`);if(df.isFiltered&&df.startDate){qp.push(`pnlFrom=${encodeURIComponent(df.startDate)}`);qp.push(`pnlTo=${encodeURIComponent(df.endDate||df.startDate)}`);}const bq=qp.length?`?${qp.join(`&`)}`:``;apiReq(`/api/workspace/dashboard${bq}`).then(r=>{if(alive&&r?.data)setDashState(r.data)}).catch(()=>{});return()=>{alive=!1}},[i.dashboard,i.deals.length,activeBranch,effCyc.startDate,effCyc.endDate,df.isFiltered,df.startDate,df.endDate,dashTick]);let dash=(activeBranch===`All Branches`&&!df.isFiltered?i.dashboard:null)||dashState||i.dashboard||{labels:[],wonSeries:[],pipelineSeries:[],targetSeries:[],ytdPriorWon:0,winRatePct:0,avgCycleDays:0},j=dash.labels||[],z=ne(i),bDeals=i.deals.filter(e=>matches(e.branch)),bTasks=i.tasks.filter(e=>matches(e.branch)),bTouches=i.touches.filter(e=>matches(e.branch)),bPeople=i.people.filter(e=>matches(e.branch)),bThreads=i.threads.filter(e=>matches(e.branch)),B=bDeals.filter(e=>{if(e.stage!==`won`)return!1;const dt=String(e.close||``).slice(0,10);if(effCyc.startDate)return dt&&dt>=effCyc.startDate&&(!effCyc.endDate||dt<=effCyc.endDate);return dt.startsWith(dash.currentMonthKey||globalThis.__tsMonthKey)}).reduce((e,t)=>e+t.value,0),V=bDeals.filter(r),H=V.reduce((e,t)=>e+t.value,0),_e=V.reduce((e,t)=>e+s(t),0),baseWon=(dash.wonSeries||[]).slice(0,Math.max(0,(dash.wonSeries||[]).length-1)),basePipe=(dash.pipelineSeries||[]).slice(0,Math.max(0,(dash.pipelineSeries||[]).length-1)),P=dash.targetSeries||[],U=j.length?[...baseWon,B]:[B],W=j.length?[...basePipe,H]:[H],G=Number(F),ve=(j.length?j:[`Current`]).slice(-G),K=w===`won`?[{name:`Won`,values:U.slice(-G),tone:`cobalt`},{name:`Target`,values:(P.length?P:[B]).slice(-G),tone:`slate`,dashed:!0}]:[{name:`Open pipeline`,values:W.slice(-G),tone:`teal`}],ye=baseWon.slice(-2).reduce((e,t)=>e+t,0)+B,q=bDeals.filter(e=>e.stage===`won`&&e.owner===z.id&&e.close>=`${new Date().getFullYear()}-01-01`).reduce((e,t)=>e+t.value,0)+(z.quota?(Number(dash.ytdPriorWon)||0):0),J=z.quota?q/z.quota*100:0,Y=bTasks.filter(e=>e.due===_).sort((e,t)=>(e.time??`99`).localeCompare(t.time??`99`)),X=Y.find(e=>!e.done&&e.time&&e.time>=globalThis.__tsNow),be=[...V].sort((e,t)=>s(t)-s(e)).slice(0,5),xe=[...bTouches].sort((e,t)=>(t.at+t.time).localeCompare(e.at+e.time)).slice(0,7),Se=bPeople.filter(e=>e.stage!==`dormant`).sort((e,t)=>e.lastContact.localeCompare(t.lastContact)).slice(0,5),Ce=bTasks.filter(e=>(e.kind===`meeting`||e.kind===`visit`)&&e.due>=globalThis.__tsWeekStart&&e.due<=globalThis.__tsWeekEnd).length,Z=e.filter(e=>e.id!==`won`&&e.id!==`lost`).map(e=>{let t=V.filter(t=>t.stage===e.id);return{label:e.label.replace(` sent`,``),value:t.reduce((e,t)=>e+(R===`weighted`?s(t):t.value),0),tone:`cobalt`}}),Q=bThreads.filter(e=>e.unread>0&&!e.archived).length,$=V.filter(e=>e.close<=globalThis.__tsMonthEnd).reduce((e,t)=>e+s(t),0),we=(0,k.useMemo)(()=>(0,A.jsxs)(A.Fragment,{children:[Y.filter(e=>!e.done).length,` things on today, `,Q,` replies waiting and `,(0,A.jsx)(`b`,{children:d($)}),` likely to close before the month ends`,activeBranch!==`All Branches`?` · Branch: ${activeBranch}`:``]}),[Y,Q,$,activeBranch]);return(0,A.jsxs)(`div`,{className:`page td`,ref:f,children:[(0,A.jsx)(h,{title:`${(h=>h<12?`Good morning`:h<17?`Good afternoon`:`Good evening`)(new Date().getHours())}, ${z.name.split(` `)[0]}`,sub:we}),(0,A.jsx)(AccountsOverviewSection,{df,effCyc,activeBranch,dashTick}),(0,A.jsxs)(`div`,{className:`td-top`,children:[(0,A.jsxs)(`div`,{className:`td-tiles`,children:[(0,A.jsxs)(`div`,{className:`kpi`,"data-tone":`cobalt`,"data-tile":``,children:[(0,A.jsxs)(`span`,{className:`kpi__label`,children:[(0,A.jsx)(`span`,{className:`kpi__icon`,children:(0,A.jsx)(S,{name:`trophy`})}),`Won in ${new Date(`${globalThis.__tsMonthKey}-01T00:00:00`).toLocaleString(`en-US`,{month:`long`})}`]}),(0,A.jsx)(O,{values:U.slice(-8)}),(0,A.jsx)(l,{className:`kpi__value`,value:B,fmt:d}),(0,A.jsx)(`span`,{className:`kpi__foot`,children:(0,A.jsxs)(`span`,{children:[bDeals.filter(e=>e.stage===`won`&&e.close.startsWith(dash.currentMonthKey||globalThis.__tsMonthKey)).length,` deals · month to date`]})})]}),(0,A.jsxs)(`div`,{className:`kpi`,"data-tone":`citron`,"data-tile":``,children:[(0,A.jsxs)(`span`,{className:`kpi__label`,children:[(0,A.jsx)(`span`,{className:`kpi__icon`,children:(0,A.jsx)(S,{name:`target`})}),`Weighted pipeline`]}),(0,A.jsx)(O,{values:[_e]}),(0,A.jsx)(l,{className:`kpi__value`,value:_e,fmt:d}),(0,A.jsxs)(`span`,{className:`kpi__foot`,children:[(0,A.jsxs)(`span`,{children:[V.length,` open deals`]})]})]}),(0,A.jsxs)(`div`,{className:`kpi`,"data-tile":``,children:[(0,A.jsxs)(`span`,{className:`kpi__label`,children:[(0,A.jsx)(`span`,{className:`kpi__icon`,children:(0,A.jsx)(S,{name:`meeting`})}),`Meetings this week`]}),(0,A.jsx)(l,{className:`kpi__value`,value:Ce,fmt:g}),(0,A.jsxs)(`span`,{className:`kpi__foot`,children:[(0,A.jsx)(`span`,{children:`site visits included`})]})]}),(0,A.jsxs)(`div`,{className:`kpi td-quota`,"data-tile":``,children:[(0,A.jsx)(me,{value:J,size:64,stroke:8,tone:`cobalt`,children:(0,A.jsx)(`b`,{className:`td-quota__pct`,children:(0,A.jsx)(l,{value:J,fmt:p})})}),(0,A.jsxs)(`span`,{children:[(0,A.jsx)(`span`,{className:`kpi__label`,children:`Your quota · ${new Date().getFullYear()}`}),(0,A.jsxs)(`b`,{className:`td-quota__val`,children:[y(q),` `,(0,A.jsxs)(`small`,{children:[`of `,y(z.quota)]})]})]})]})]}),(0,A.jsxs)(b,{className:`td-rev`,title:w===`won`?`Closed revenue`:`Open pipeline`,sub:w===`won`?`Won deals by month against the target`:`Value of open deals at month end`,tools:(0,A.jsxs)(A.Fragment,{children:[(0,A.jsx)(c,{label:`Metric`,value:w,onChange:E,options:[{id:`won`,label:`Won`},{id:`pipe`,label:`Pipeline`}]}),(0,A.jsx)(c,{label:`Range`,value:F,onChange:L,options:[{id:`6`,label:`6M`},{id:`12`,label:`12M`}]})]}),children:[(0,A.jsxs)(`div`,{className:`td-rev__hero`,children:[(0,A.jsx)(`span`,{className:`muted`,children:w===`won`?`Won this quarter`:`Open right now`}),(0,A.jsx)(l,{className:`td-rev__fig`,value:w===`won`?ye:H,fmt:d})]}),(0,A.jsx)(he,{series:K,labels:ve,height:232,fmt:d,axisFmt:y}),(0,A.jsx)(`div`,{className:`legend`,style:{marginTop:8},children:K.map(e=>(0,A.jsxs)(`span`,{style:{"--tone":`var(--${e.tone})`},children:[(0,A.jsx)(`i`,{className:`dashed`in e&&e.dashed?`is-dash`:``}),e.name]},e.name))})]})]}),(0,A.jsxs)(`div`,{className:`td-mid`,children:[(0,A.jsxs)(b,{title:`Your day`,sub:`${Y.filter(e=>e.done).length} of ${Y.length} done`,tools:(0,A.jsx)(`button`,{className:`ibtn ibtn--sm`,type:`button`,"aria-label":`Add a task for today`,onClick:e=>D({due:_},e.currentTarget),children:(0,A.jsx)(S,{name:`plus`})}),children:[X&&(0,A.jsxs)(`div`,{className:`td-next`,"data-pop":``,children:[(0,A.jsxs)(`span`,{className:`td-next__tag`,children:[`Next up · `,u(X.time)]}),(0,A.jsx)(`b`,{children:X.title}),(0,A.jsxs)(`span`,{className:`td-next__who`,children:[n(i,X.contactId)?.name??`Internal`,` · in `,(()=>{let d=new Date();return Math.max(1,Number(X.time.slice(0,2))*60+Number(X.time.slice(3))-(d.getHours()*60+d.getMinutes()))})(),` min`]})]}),(0,A.jsxs)(`ul`,{className:`td-agenda`,children:[Y.map(e=>(0,A.jsxs)(`li`,{className:`td-agenda__row${e.done?` is-done`:``}`,"data-row":``,"data-flip-id":e.id,children:[(0,A.jsx)(ae,{on:e.done,label:`Mark “${e.title}” done`,onChange:()=>{C(`.td-agenda__row`),ue(e.id)}}),(0,A.jsxs)(`span`,{className:`li__main`,children:[(0,A.jsx)(`b`,{children:e.title}),(0,A.jsxs)(`small`,{children:[e.time?u(e.time):`Any time`,` · `,a(i,e.owner)?.name.split(` `)[0]]})]})]},e.id)),!Y.length&&(0,A.jsx)(ie,{icon:`calendar`,title:`A clear day`,text:`Nothing is due today.`})]}),(0,A.jsxs)(`a`,{className:`link`,href:`/calendar`,style:{marginTop:10},children:[`Open the calendar`,(0,A.jsx)(S,{name:`arrow-r`})]})]}),(0,A.jsx)(b,{title:`Hot deals`,sub:`Biggest weighted value first`,tools:(0,A.jsxs)(`a`,{className:`link`,href:`/deals/board`,children:[`Board`,(0,A.jsx)(S,{name:`arrow-r`})]}),children:(0,A.jsx)(`div`,{className:`list`,children:be.map(e=>(0,A.jsx)(I,{d:e},e.id))})}),(0,A.jsxs)(b,{title:`Stage mix`,sub:R===`weighted`?`Open value × likelihood`:`Open value, unweighted`,tools:(0,A.jsx)(c,{label:`Value`,value:R,onChange:ge,options:[{id:`weighted`,label:`Weighted`},{id:`total`,label:`Total`}]}),children:[(0,A.jsx)(pe,{data:Z,height:196,fmt:y}),(0,A.jsxs)(`div`,{className:`td-mix-foot`,children:[(0,A.jsxs)(`span`,{children:[(0,A.jsx)(`small`,{className:`muted`,children:`Win rate · 90 days`}),(0,A.jsx)(`b`,{children:p(Number(dash.winRatePct)||0)})]}),(0,A.jsxs)(`span`,{children:[(0,A.jsx)(`small`,{className:`muted`,children:`Avg. deal`}),(0,A.jsx)(`b`,{children:y(V.reduce((e,t)=>e+t.value,0)/Math.max(1,V.length))})]}),(0,A.jsxs)(`span`,{children:[(0,A.jsx)(`small`,{className:`muted`,children:`Avg. cycle`}),(0,A.jsx)(`b`,{children:`${Number(dash.avgCycleDays)||0} days`})]})]})]})]}),(0,A.jsxs)(`div`,{className:`td-low`,children:[(0,A.jsx)(b,{title:`Activity`,sub:`Every touchpoint, newest first`,children:(0,A.jsx)(`ol`,{className:`td-feed`,children:xe.map(e=>{let t=n(i,e.contactId),r=a(i,e.by);return(0,A.jsxs)(`li`,{"data-row":``,children:[(0,A.jsx)(`span`,{className:`tico`,style:{"--tone":`var(--${de[e.kind]})`},children:(0,A.jsx)(S,{name:fe[e.kind]})}),(0,A.jsxs)(`span`,{className:`li__main`,children:[(0,A.jsx)(`b`,{style:{whiteSpace:`normal`},children:e.title}),(0,A.jsxs)(`small`,{children:[(0,A.jsx)(`a`,{className:`link`,href:`/clients/c/${t?.id}`,children:t?.name}),` · `,T(i,t?.companyId)?.name,` · `,r?.name.split(` `)[0],` · `,re(e.at)]})]})]},e.id)})})}),(0,A.jsx)(b,{title:`Going quiet`,sub:`Clients you haven’t reached in a while`,children:(0,A.jsx)(`div`,{className:`list`,children:Se.map(e=>{let t=x(e.lastContact,_);return(0,A.jsxs)(`div`,{className:`li`,"data-row":``,children:[(0,A.jsx)(se,{name:e.name,tone:e.tone,size:34}),(0,A.jsxs)(`a`,{className:`li__main`,href:`/clients/c/${e.id}`,children:[(0,A.jsx)(`b`,{children:e.name}),(0,A.jsxs)(`small`,{children:[T(i,e.companyId)?.name,` · last `,m(e.lastContact)]})]}),(0,A.jsxs)(`span`,{className:`td-quiet__days${t>14?` is-late`:``}`,children:[t,`d`]}),(0,A.jsxs)(`button`,{className:`btn btn--sm`,type:`button`,onClick:t=>{ee(t.currentTarget),ce(e.id,`call`,`Check-in call`)},children:[(0,A.jsx)(S,{name:`call`}),`Log call`]})]},e.id)})})})]})]})}function I({d:e}){let t=o(),n=i(e.stage);return(0,A.jsxs)(`button`,{type:`button`,className:`li li--click td-hot`,"data-row":``,onClick:()=>E(e.id),"data-tone":e.tone,children:[(0,A.jsx)(`i`,{className:`td-hot__bar`,style:{"--p":n.prob/100},"aria-hidden":`true`}),(0,A.jsxs)(`span`,{className:`li__main`,children:[(0,A.jsx)(`b`,{children:e.title}),(0,A.jsxs)(`small`,{children:[T(t,e.companyId)?.name,` · closes `,m(e.close)]})]}),(0,A.jsxs)(`span`,{className:`td-hot__val`,children:[(0,A.jsx)(`b`,{children:d(e.value)}),(0,A.jsx)(f,{kind:`info`,plain:!0,children:n.label})]})]})}
const ACCT_DONUT_COLORS = ['var(--cobalt)', 'var(--teal)', 'var(--amber)', 'var(--sky)', 'var(--good)', 'var(--slate)', 'var(--warn)', 'var(--primary)', 'var(--citron)', 'var(--bad)'];
const ACCT_PENDING_ACTIONS = [
  { key: 'payments', label: 'Payments outstanding', sub: 'Invoices due or partially collected', href: '/accounts/sales', icon: 'card', tone: 'amber' },
  { key: 'expenses', label: 'Expenses recorded', sub: 'Operating receipts awaiting audit', href: '/accounts/expenses', icon: 'finance', tone: 'cobalt' },
  { key: 'activeEmis', label: 'Running EMIs', sub: 'Product instalments still being repaid', href: '/accounts/emi', icon: 'calendar', tone: 'teal' },
  { key: 'salesInvoices', label: 'Draft invoices to approve', sub: 'Unposted client draft invoices', href: '/accounts/sales', icon: 'receipt', tone: 'sky' },
  { key: 'journalVouchers', label: 'Vouchers awaiting posting', sub: 'Adjustment debit/credit vouchers', href: '/accounts/adjustment-entry', icon: 'note', tone: 'slate' },
  { key: 'creditNotes', label: 'Credit notes to settle', sub: 'Returns and client credit memos', href: '/accounts/credit-notes', icon: 'layers', tone: 'citron' }
];
const fmtAcctINR = (val) => '₹ ' + Number(val || 0).toLocaleString('en-IN');
const fmtAcctAxisINR = (val) => {
  const n = Math.abs(Number(val || 0));
  const sign = Number(val || 0) < 0 ? '-' : '';
  if (n >= 10000000) return `${sign}₹${(n / 10000000).toFixed(1)}Cr`;
  if (n >= 100000) return `${sign}₹${(n / 100000).toFixed(1)}L`;
  if (n >= 1000) return `${sign}₹${Math.round(n / 1000)}k`;
  return `${sign}₹${Math.round(n)}`;
};
const acctPeriodLabel = (period) => {
  if (!period) return '';
  const parts = String(period).split('-');
  if (parts.length < 2) return period;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[Number(parts[1]) - 1] || parts[1]} ${String(parts[0]).slice(2)}`;
};
const acctDonutGradient = (mix) => {
  const total = mix.reduce((sum, item) => sum + Math.max(0, Number(item.amount || 0)), 0);
  if (!total) return 'conic-gradient(var(--line) 0 100%)';
  let acc = 0;
  const stops = mix.map((item, idx) => {
    const share = (Math.max(0, Number(item.amount || 0)) / total) * 100;
    const from = acc;
    acc += share;
    return `${ACCT_DONUT_COLORS[idx % ACCT_DONUT_COLORS.length]} ${from.toFixed(2)}% ${acc.toFixed(2)}%`;
  });
  return `conic-gradient(${stops.join(', ')})`;
};
function AccountsOverviewSection({ df, effCyc, activeBranch, dashTick }) {
  const [acctData, setAcctData] = k.useState(null);
  const [acctLoading, setAcctLoading] = k.useState(true);
  const [forbidden, setForbidden] = k.useState(false);

  const rangeQuery = [
    effCyc.startDate ? `from=${effCyc.startDate}` : '',
    effCyc.endDate ? `to=${effCyc.endDate}` : '',
    effCyc.startDate ? `startDate=${effCyc.startDate}` : '',
    effCyc.endDate ? `endDate=${effCyc.endDate}` : '',
    df.label ? `label=${encodeURIComponent(df.label)}` : '',
    `isFiltered=${df.isFiltered ? '1' : '0'}`,
    activeBranch && activeBranch !== 'All Branches' ? `branch=${encodeURIComponent(activeBranch)}` : ''
  ].filter(Boolean).join('&');

  k.useEffect(() => {
    let alive = true;
    if (acctData === null) setAcctLoading(true);
    apiReq(`/api/accounts/dashboard${rangeQuery ? `?${rangeQuery}` : ''}`)
      .then((res) => {
        if (!alive) return;
        if (res && res.data) setAcctData(res.data);
        setForbidden(false);
        setAcctLoading(false);
      })
      .catch((err) => {
        if (!alive) return;
        if (err && (err.status === 401 || err.status === 403)) setForbidden(true);
        setAcctLoading(false);
      });
    return () => { alive = false; };
  }, [rangeQuery, dashTick]);

  const d = acctData || {};
  const kpi = d.kpis || {};
  const pending = d.pending || {};
  const trends = Array.isArray(d.trends) ? d.trends : [];
  const mix = Array.isArray(d.expenseMix) ? d.expenseMix : [];

  const nets = k.useMemo(() => trends.map((pt) => Number(pt.income || 0) - Number(pt.expense || 0)), [trends]);
  const maxNet = k.useMemo(() => Math.max(1, ...nets.map((n) => Math.abs(n))), [nets]);
  const mixTotal = k.useMemo(() => mix.reduce((sum, item) => sum + Number(item.amount || 0), 0), [mix]);
  const revSpark = k.useMemo(() => trends.map((pt) => Math.max(0, Number(pt.income || 0))), [trends]);
  const expSpark = k.useMemo(() => trends.map((pt) => Math.max(0, Number(pt.expense || 0))), [trends]);
  const treasurySpark = k.useMemo(() => {
    if (!trends.length) return [];
    const running = Number(kpi.cashBalance || 0) + Number(kpi.bankBalance || 0);
    return trends.map((pt) => Math.max(0, running + Number(pt.income || 0) - Number(pt.expense || 0)));
  }, [trends, kpi.cashBalance, kpi.bankBalance]);
  const netSpark = k.useMemo(() => nets.map((n) => Number(n || 0)), [nets]);
  const chartLabels = k.useMemo(() => trends.map((pt) => acctPeriodLabel(pt.period)), [trends]);
  const chartSeries = k.useMemo(() => {
    if (!trends.length) return [];
    return [
      { name: 'Revenue', values: trends.map((pt) => Math.max(0, Number(pt.income || 0))), tone: 'cobalt' },
      { name: 'Operating spend', values: trends.map((pt) => Math.max(0, Number(pt.expense || 0))), tone: 'amber' }
    ];
  }, [trends]);

  if (forbidden) return null;

  const liquidTreasury = Number(kpi.cashBalance || 0) + Number(kpi.bankBalance || 0);
  const netMargin = Number(kpi.netProfit || 0);

  return A.jsxs('div', {
    className: 'td-acct-overview',
    'data-acct-overview': '',
    children: [
      A.jsxs('div', {
        className: 'acct-bento-kpis',
        children: [
          A.jsxs('div', {
            className: 'kpi',
            'data-tone': 'cobalt',
            'data-tile': '',
            children: [
              A.jsxs('span', {
                className: 'kpi__label',
                children: [A.jsx('span', { className: 'kpi__icon', children: A.jsx(S, { name: 'finance' }) }), 'Operating Revenue']
              }),
              A.jsx(O, { values: revSpark, delay: 0.2 }),
              A.jsx(l, { className: 'kpi__value', value: Number(kpi.totalSales || 0), fmt: fmtAcctINR }),
              A.jsx('span', { className: 'kpi__foot', children: A.jsx('span', { children: `Receivables: ${fmtAcctINR(kpi.totalReceivables)}` }) })
            ]
          }),
          A.jsxs('div', {
            className: 'kpi',
            'data-tone': 'amber',
            'data-tile': '',
            children: [
              A.jsxs('span', {
                className: 'kpi__label',
                children: [A.jsx('span', { className: 'kpi__icon', children: A.jsx(S, { name: 'card' }) }), 'Operating Expenses']
              }),
              A.jsx(O, { values: expSpark, delay: 0.3 }),
              A.jsx(l, { className: 'kpi__value', value: Number(kpi.totalExpenses || 0), fmt: fmtAcctINR }),
              A.jsx('span', { className: 'kpi__foot', children: A.jsx('span', { children: `${mix.length} active ledger heads` }) })
            ]
          }),
          A.jsxs('div', {
            className: 'kpi',
            'data-tone': 'teal',
            'data-tile': '',
            children: [
              A.jsxs('span', {
                className: 'kpi__label',
                children: [A.jsx('span', { className: 'kpi__icon', children: A.jsx(S, { name: 'building' }) }), 'Liquid Treasury']
              }),
              A.jsx(O, { values: treasurySpark, delay: 0.4 }),
              A.jsx(l, { className: 'kpi__value', value: liquidTreasury, fmt: fmtAcctINR }),
              A.jsx('span', { className: 'kpi__foot', children: A.jsx('span', { children: `Cash ${fmtAcctAxisINR(kpi.cashBalance)} · Bank ${fmtAcctAxisINR(kpi.bankBalance)}` }) })
            ]
          }),
          A.jsxs('div', {
            className: 'kpi',
            'data-tone': netMargin >= 0 ? 'cobalt' : 'citron',
            'data-tile': '',
            children: [
              A.jsxs('span', {
                className: 'kpi__label',
                children: [A.jsx('span', { className: 'kpi__icon', children: A.jsx(S, { name: 'forecast' }) }), 'Net Position']
              }),
              A.jsx(O, { values: netSpark, delay: 0.5 }),
              A.jsx(l, {
                className: 'kpi__value',
                style: { color: netMargin >= 0 ? 'var(--good)' : 'var(--bad)' },
                value: netMargin,
                fmt: fmtAcctINR
              }),
              A.jsxs('span', {
                className: 'kpi__foot',
                children: [
                  A.jsx('span', { children: df?.label || 'All time' }),
                  A.jsx(fl, { kind: netMargin >= 0 ? 'good' : 'warn', plain: false, children: netMargin >= 0 ? 'Surplus' : 'Deficit' })
                ]
              })
            ]
          })
        ]
      }),

      A.jsxs('div', {
        className: 'acct-telemetry-ribbon',
        children: [
          A.jsxs('a', {
            className: 'acct-telemetry-item',
            href: '/accounts/sales',
            children: [
              A.jsx('div', { className: 'acct-telemetry-icon', style: { background: 'color-mix(in srgb, var(--cobalt) 14%, transparent)', color: 'var(--cobalt)' }, children: A.jsx(S, { name: 'receipt' }) }),
              A.jsxs('div', {
                className: 'acct-telemetry-meta',
                children: [
                  A.jsx('span', { className: 'acct-telemetry-lbl', children: 'Receivables' }),
                  A.jsx(l, { className: 'acct-telemetry-val', value: Number(kpi.totalReceivables || 0), fmt: fmtAcctINR })
                ]
              }),
              A.jsx('span', { className: 'acct-telemetry-tag', children: 'Outstanding' })
            ]
          }),
          A.jsxs('a', {
            className: 'acct-telemetry-item',
            href: '/accounts/assets',
            children: [
              A.jsx('div', { className: 'acct-telemetry-icon', style: { background: 'color-mix(in srgb, var(--teal) 14%, transparent)', color: 'var(--teal)' }, children: A.jsx(S, { name: 'building' }) }),
              A.jsxs('div', {
                className: 'acct-telemetry-meta',
                children: [
                  A.jsx('span', { className: 'acct-telemetry-lbl', children: 'Fixed Assets' }),
                  A.jsx(l, { className: 'acct-telemetry-val', value: Number(kpi.totalAssets || 0), fmt: fmtAcctINR })
                ]
              }),
              A.jsx('span', { className: 'acct-telemetry-tag', children: 'Book Value' })
            ]
          }),
          A.jsxs('a', {
            className: 'acct-telemetry-item',
            href: '/accounts/credit-notes',
            children: [
              A.jsx('div', { className: 'acct-telemetry-icon', style: { background: 'color-mix(in srgb, var(--amber) 14%, transparent)', color: 'var(--amber)' }, children: A.jsx(S, { name: 'layers' }) }),
              A.jsxs('div', {
                className: 'acct-telemetry-meta',
                children: [
                  A.jsx('span', { className: 'acct-telemetry-lbl', children: 'Credit Notes' }),
                  A.jsx(l, { className: 'acct-telemetry-val', value: Number(kpi.totalCredits || 0), fmt: fmtAcctINR })
                ]
              }),
              A.jsx('span', { className: 'acct-telemetry-tag', children: 'Settled' })
            ]
          }),
          A.jsxs('div', {
            className: 'acct-telemetry-item',
            children: [
              A.jsx('div', { className: 'acct-telemetry-icon', style: { background: 'color-mix(in srgb, var(--sky) 14%, transparent)', color: 'var(--sky)' }, children: A.jsx(S, { name: 'send' }) }),
              A.jsxs('div', {
                className: 'acct-telemetry-meta',
                children: [
                  A.jsx('span', { className: 'acct-telemetry-lbl', children: 'Primary Bank' }),
                  A.jsx(l, { className: 'acct-telemetry-val', value: Number(kpi.bankBalance || 0), fmt: fmtAcctINR })
                ]
              }),
              A.jsx('span', { className: 'acct-telemetry-tag', children: 'Reconciled' })
            ]
          })
        ]
      }),

      A.jsxs('div', {
        className: 'acct-bento-row',
        children: [
          A.jsx(b, {
            title: 'Income vs Expense Dynamics',
            sub: 'Audited 6-month general ledger postings and comparative trajectory.',
            tools: A.jsxs('div', {
              className: 'acct-chart-legends',
              children: [
                A.jsxs('span', { className: 'acct-chart-legend', children: [A.jsx('i', { style: { background: 'var(--cobalt)' } }), 'Income'] }),
                A.jsxs('span', { className: 'acct-chart-legend', children: [A.jsx('i', { style: { background: 'var(--amber)' } }), 'Operating spend'] })
              ]
            }),
            children: acctLoading && !acctData
              ? A.jsx(ie, { icon: 'clock', title: 'Loading…', text: 'Fetching ledger trend.' })
              : chartSeries.length
                ? A.jsx(he, { series: chartSeries, labels: chartLabels, height: 250, fmt: fmtAcctINR, axisFmt: fmtAcctAxisINR })
                : A.jsx(ie, { icon: 'forecast', title: 'No ledger trend yet', text: 'Post a transaction to generate dynamics.' })
          }),
          A.jsx(b, {
            title: 'Pending Actions & Decisions',
            sub: 'Operational tasks awaiting executive review and sign-off.',
            flush: true,
            children: A.jsx('div', {
              className: 'acct-docket-list',
              children: ACCT_PENDING_ACTIONS.map((action) => {
                const count = Number(pending[action.key] || 0);
                return A.jsxs('a', {
                  className: 'acct-docket-row',
                  href: action.href,
                  children: [
                    A.jsx('span', { className: 'acct-docket-icon', 'data-tone': action.tone, children: A.jsx(S, { name: action.icon }) }),
                    A.jsxs('span', {
                      className: 'acct-docket-body',
                      children: [
                        A.jsx('b', { className: 'acct-docket-title', children: action.label }),
                        A.jsx('small', { className: 'acct-docket-sub', children: action.sub })
                      ]
                    }),
                    A.jsx('span', {
                      className: `acct-docket-pill ${count > 0 ? 'is-pending' : 'is-clear'}`,
                      children: count > 0 ? `${count} pending` : 'Clear'
                    }),
                    A.jsx('span', { className: 'acct-docket-chev', children: A.jsx(S, { name: 'chev-r' }) })
                  ]
                }, action.key);
              })
            })
          })
        ]
      }),

      A.jsxs('div', {
        className: 'acct-bento-row acct-bento-row--half',
        children: [
          A.jsx(b, {
            title: 'Expense Allocation by Head',
            sub: 'Category breakdown and weight across operational cost centers.',
            children: A.jsxs('div', {
              className: 'acct-mix-card',
              children: [
                A.jsx('div', {
                  className: 'acct-donut-box',
                  children: A.jsx('div', {
                    className: 'acct-donut',
                    style: { background: acctDonutGradient(mix) },
                    children: A.jsxs('div', {
                      className: 'acct-donut__hole',
                      children: [
                        A.jsx('b', { children: fmtAcctINR(mixTotal) }),
                        A.jsx('small', { children: 'Total spend' })
                      ]
                    })
                  })
                }),
                A.jsx('div', {
                  className: 'acct-mix-bars',
                  children: mix.length
                    ? mix.slice(0, 5).map((item, idx) => {
                        const pct = mixTotal > 0 ? (Number(item.amount || 0) / mixTotal) * 100 : 0;
                        const color = ACCT_DONUT_COLORS[idx % ACCT_DONUT_COLORS.length];
                        return A.jsxs('div', {
                          className: 'acct-mix-row',
                          children: [
                            A.jsxs('div', {
                              className: 'acct-mix-row__head',
                              children: [
                                A.jsxs('span', {
                                  className: 'acct-mix-row__title',
                                  children: [A.jsx('i', { className: 'acct-mix-row__dot', style: { background: color } }), String(item.category || '—')]
                                }),
                                A.jsxs('span', {
                                  className: 'acct-mix-row__meta',
                                  children: [A.jsx('b', { children: fmtAcctINR(item.amount) }), A.jsx('small', { children: `${Math.round(pct)}%` })]
                                })
                              ]
                            }),
                            A.jsx('div', {
                              className: 'acct-mix-row__track',
                              children: A.jsx('div', { className: 'acct-mix-row__bar', style: { width: `${pct}%`, background: color } })
                            })
                          ]
                        }, item.category || `mix-${idx}`);
                      })
                    : A.jsx('span', { className: 'muted', children: 'No expenses recorded yet.' })
                })
              ]
            })
          }),
          A.jsx(b, {
            title: 'Cash Book Trajectory',
            sub: 'Net movement recorded in cash & bank books per posting period.',
            children: acctLoading && !acctData
              ? A.jsx(ie, { icon: 'clock', title: 'Loading…', text: 'Fetching cash flow.' })
              : trends.length
                ? A.jsxs('div', {
                    className: 'acct-flow-box',
                    children: [
                      A.jsx('div', {
                        className: 'acct-flow-tracks',
                        children: trends.map((pt, idx) => {
                          const net = nets[idx] || 0;
                          const isPos = net >= 0;
                          const heightPct = maxNet > 0 ? Math.min(100, Math.max(14, (Math.abs(net) / maxNet) * 100)) : 14;
                          return A.jsxs('div', {
                            className: 'acct-flow-col',
                            children: [
                              A.jsx('span', { className: `acct-flow-tag ${isPos ? 'is-pos' : 'is-neg'}`, children: (isPos ? '+' : '') + fmtAcctAxisINR(net) }),
                              A.jsxs('div', {
                                className: 'acct-flow-stage',
                                children: [
                                  A.jsx('div', { className: 'acct-flow-center-line' }),
                                  A.jsx('div', {
                                    className: `acct-flow-pill ${isPos ? 'is-pos' : 'is-neg'}`,
                                    style: { height: `${heightPct * 0.42}px`, [isPos ? 'bottom' : 'top']: '50%' }
                                  })
                                ]
                              }),
                              A.jsx('span', { className: 'acct-flow-label', children: acctPeriodLabel(pt.period) })
                            ]
                          }, pt.period || `f-${idx}`);
                        })
                      }),
                      A.jsxs('div', {
                        className: 'acct-flow-summary',
                        children: [
                          A.jsxs('div', {
                            className: 'acct-flow-summary-cell',
                            children: [
                              A.jsx('small', { children: 'Total Inflow' }),
                              A.jsx('b', { children: fmtAcctINR(trends.reduce((sum, pt) => sum + Math.max(0, Number(pt.income || 0)), 0)) })
                            ]
                          }),
                          A.jsxs('div', {
                            className: 'acct-flow-summary-cell',
                            children: [
                              A.jsx('small', { children: 'Total Outflow' }),
                              A.jsx('b', { children: fmtAcctINR(trends.reduce((sum, pt) => sum + Math.max(0, Number(pt.expense || 0)), 0)) })
                            ]
                          }),
                          A.jsxs('div', {
                            className: 'acct-flow-summary-cell',
                            children: [
                              A.jsx('small', { children: 'Net Variance' }),
                              A.jsx('b', { style: { color: netMargin >= 0 ? 'var(--good)' : 'var(--bad)' }, children: fmtAcctINR(netMargin) })
                            ]
                          })
                        ]
                      })
                    ]
                  })
                : A.jsx(ie, { icon: 'forecast', title: 'No cash flow yet', text: 'Nothing has moved through the cash book.' })
          })
        ]
      })
    ]
  });
}
export{F as default};