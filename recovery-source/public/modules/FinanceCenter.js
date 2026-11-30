import { createElement as h, Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { BadgeDollarSign, Building2, CalendarDays, CheckCircle2, FileText, Landmark, PencilLine, Plus, Printer, RefreshCw, Save, Trash2, TrendingDown, TrendingUp, Users, WalletCards } from 'lucide-react';
import { addDoc, collection, deleteDoc, doc, getDoc, onSnapshot, serverTimestamp, setDoc, updateDoc, getActiveSchoolId, normalizeSchoolId, schoolCollectionRef, schoolDocRef } from './schoolFirestore.js?v=V45-FIREBASE-DEEP-FIX';
import { db } from './firebase.js?v=V45-FIREBASE-DEEP-FIX';

// FINANCE_A4_BOTTOM_THREE_TABS_V68: in all three Finance tabs operational controls/ledgers stay above; the A4 monthly page stack is always at the bottom. Newest/current A4 remains first within the bottom stack.
const INCOME_CATEGORIES = [
  'Tuition Fees','Admission / Registration Fee','Academy Fee','Examination / Friday Test','Transport Income','Books Income','Uniform Income','School Shop Income','Canteen Income','Generator Fund','Donation','Grant / Support','Extra Classes','Events Income','Fine / Late Fee','Other Income'
];
const EXPENSE_CATEGORIES = [
  'Teacher Salary','Staff Salary','Building Monthly Rent','Electricity','Water','Gas','Internet / Telephone','Cleaning','Security','Stationery','Printing / Photocopy','Examination Expense','Teaching Material','Minor Repair','Computer / IT Repair','Generator / Fuel','Transport / Petrol','Refreshments / Food','Events Expense','Advertisement / Marketing','Bank Charges','Government / Licence Fee','Software / IT','Medical / First Aid','Canteen Expense','Miscellaneous Expense'
];
const INVESTMENT_CATEGORIES = [
  'Building Security Deposit / Pagri','Building Rent Advance','Renovation / Construction','Painting','Electrical Installation','Plumbing','Classroom Partitions','School Signboard','Reception / Office Setup','Student Desks','Chairs / Tables','Whiteboards / Smart Boards','Computers / Printers','CCTV / Security','UPS / Generator / Solar','Fans / AC','Library Setup','Lab Equipment','Playground Equipment','Canteen / Kitchen Setup','School Vehicle','Initial Books / Assets','Other Capital Asset'
];
const TABS = [
  ['roznamcha','01','روزنامچہ','Daily Income • Expense • Monthly P&L',BadgeDollarSign,'#21d4a4'],
  ['investment','02','School Structure Investment','Capital • Assets • Recovery',Building2,'#f0b429'],
  ['partnership','03','Partnership','Partners • Capital • Profit Ledger',Users,'#9b7cff']
];

const n = (v) => Number.isFinite(Number(v)) ? Number(v) : 0;
const isoToday = () => { const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
const monthKey = (date) => { const key=String(date || '').slice(0,7); return /^\d{4}-(0[1-9]|1[0-2])$/.test(key) ? key : ''; };
const MAX_FINANCE_MONTH_SPAN = 600;
const monthIndex = (key) => { const match=/^(\d{4})-(0[1-9]|1[0-2])$/.exec(String(key||'')); return match ? Number(match[1])*12 + Number(match[2])-1 : null; };
const monthFromIndex = (index) => `${Math.floor(index/12)}-${String((index%12)+1).padStart(2,'0')}`;
const monthLabel = (key) => {
  const [y,m] = String(key || '').split('-').map(Number);
  if (!y || !m) return key || '';
  return new Date(y,m-1,1).toLocaleDateString('en-US',{month:'long',year:'numeric'});
};

const currentFinanceMonth = () => monthKey(isoToday());
const isLockedFinanceMonth = (key) => Boolean(key && key < currentFinanceMonth());
const monthStartDate = (key) => `${key}-01`;
const monthEndDate = (key) => { const [y,m]=String(key||'').split('-').map(Number); if(!y||!m)return ''; return `${key}-${String(new Date(y,m,0).getDate()).padStart(2,'0')}`; };
const countedMonthEndDate = (key) => { const current=currentFinanceMonth(); if(!key || key>current)return ''; return key===current ? isoToday() : monthEndDate(key); };
const dateInMonth = (date,key) => monthKey(date)===key;
const dateLocked = (date) => isLockedFinanceMonth(monthKey(date));
const dayNumber = (date) => Number(String(date||'').slice(8,10)) || 0;
const dateForMonthDay = (key,day) => `${key}-${String(day).padStart(2,'0')}`;
const daysCountedInMonth = (key) => { const end=countedMonthEndDate(key); return end ? dayNumber(end) : 0; };
const ownerProfilePhoto = (session) => String(session?.profile?.photoDataUrl || session?.profile?.photoURL || session?.profile?.photo || session?.user?.photoURL || '');
const ptNumber = (value) => { const m=/^PT\s*0*(\d+)$/i.exec(String(value||'').trim()); return m ? Number(m[1]) : 0; };
const normalizePtCode = (value) => { const num=ptNumber(value); return num>=2 ? `PT${num}` : ''; };
function nextPartnerCode(rows){ const max=(Array.isArray(rows)?rows:[]).reduce((m,p)=>Math.max(m,ptNumber(p?.partnerCode)),1); return `PT${Math.max(2,max+1)}`; }
function partnerDisplayCode(partner,index=0){ return normalizePtCode(partner?.partnerCode) || `PT${index+2}`; }
function imageFileToDataUrl(file,maxSide=240){
  if(!file || !file.size) return Promise.resolve('');
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onerror=()=>reject(new Error('Photo could not be read.'));
    reader.onload=()=>{
      const img=new Image();
      img.onerror=()=>reject(new Error('Photo format is not supported.'));
      img.onload=()=>{
        const scale=Math.min(1,maxSide/Math.max(img.width||1,img.height||1));
        const w=Math.max(1,Math.round(img.width*scale)), hh=Math.max(1,Math.round(img.height*scale));
        const canvas=document.createElement('canvas'); canvas.width=w; canvas.height=hh;
        const ctx=canvas.getContext('2d'); ctx.drawImage(img,0,0,w,hh);
        resolve(canvas.toDataURL('image/jpeg',0.78));
      };
      img.src=String(reader.result||'');
    };
    reader.readAsDataURL(file);
  });
}
function ownerCapitalOnDate(investments,date){
  return (Array.isArray(investments)?investments:[]).reduce((sum,row)=>String(row?.date||'') && String(row.date)<=date ? sum+n(row.amount) : sum,0);
}
function partnerCapitalOnDate(partner,date){
  const join=String(partner?.joinDate||''); if(!join || date<join) return 0;
  const left=String(partner?.status||'Active').toLowerCase()==='left'; const exit=String(partner?.exitDate||'') || (left?isoToday():''); if(exit && date>=exit) return 0;
  let capital=n(partner?.capital);
  const addDate=String(partner?.additionalCapitalDate||'');
  if(n(partner?.additionalCapital)>0 && addDate && date>=addDate) capital+=n(partner.additionalCapital);
  const withdrawalDate=String(partner?.withdrawalDate||'');
  if(n(partner?.withdrawals)>0 && withdrawalDate && date>=withdrawalDate) capital-=n(partner.withdrawals);
  return Math.max(0,capital);
}
function capitalDayStats(investments,partners,key){
  const count=daysCountedInMonth(key);
  let ownerCapitalDays=0, ownerActiveDays=0, ownerClosingCapital=0;
  const partnerMap=new Map((Array.isArray(partners)?partners:[]).map((p)=>[p.id,{partner:p,capitalDays:0,activeDays:0,closingCapital:0}]));
  for(let day=1;day<=count;day+=1){
    const date=dateForMonthDay(key,day);
    const ownerCapital=ownerCapitalOnDate(investments,date);
    ownerCapitalDays+=ownerCapital; if(ownerCapital>0)ownerActiveDays+=1; ownerClosingCapital=ownerCapital;
    partnerMap.forEach((item)=>{ const cap=partnerCapitalOnDate(item.partner,date); item.capitalDays+=cap; if(cap>0)item.activeDays+=1; item.closingCapital=cap; });
  }
  return {countedDays:count,owner:{capitalDays:ownerCapitalDays,activeDays:ownerActiveDays,closingCapital:ownerClosingCapital},partners:[...partnerMap.values()]};
}
function financeMonthSequence(monthly,investments,partners){
  const keys=[];
  (Array.isArray(monthly)?monthly:[]).forEach(x=>x?.month&&keys.push(x.month));
  (Array.isArray(investments)?investments:[]).forEach(x=>monthKey(x?.date)&&keys.push(monthKey(x.date)));
  (Array.isArray(partners)?partners:[]).forEach(p=>[p?.joinDate,p?.additionalCapitalDate,p?.withdrawalDate,p?.exitDate].forEach(d=>monthKey(d)&&keys.push(monthKey(d))));
  keys.push(currentFinanceMonth());
  const indexes=[...new Set(keys)].map(monthIndex).filter(Number.isInteger);
  if(!indexes.length)return [currentFinanceMonth()];
  const end=monthIndex(currentFinanceMonth()); let start=Math.min(...indexes.filter(x=>x<=end));
  if(end-start+1>MAX_FINANCE_MONTH_SPAN)start=end-MAX_FINANCE_MONTH_SPAN+1;
  const out=[]; for(let i=start;i<=end;i+=1)out.push(monthFromIndex(i)); return out;
}

const money = (value, currency='PKR') => `${currency} ${n(value).toLocaleString(undefined,{maximumFractionDigits:2})}`;
const esc = (value) => String(value ?? '').replace(/[&<>"']/g,(c)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]));
const role = (session) => String(session?.profile?.role || '').toLowerCase();
const full = (session) => session?.profile?.permissions?.all === true;
const canViewFinance = (session) => role(session)==='owner' || full(session) || session?.profile?.permissions?.['finance.view'] || session?.profile?.permissions?.['finance.manage'];
const canManageFinance = (session) => role(session)==='owner' || full(session) || session?.profile?.permissions?.['finance.manage'];

function useRows(name, session, enabled=true, requestedSchoolId=getActiveSchoolId()) {
  const schoolScope = normalizeSchoolId(requestedSchoolId);
  const [state,setState] = useState({scope:'',rows:[],loading:Boolean(enabled),error:''});
  useEffect(()=>{
    if (!enabled) { setState({scope:schoolScope,rows:[],loading:false,error:''}); return undefined; }
    if (!db || session?.demo) { setState({scope:schoolScope,rows:[],loading:false,error:''}); return undefined; }
    // STRICT CAMPUS ISOLATION: clear the previous campus immediately, then subscribe
    // to the explicit campus path. Never reuse rows from the prior school while switching.
    setState({scope:schoolScope,rows:[],loading:true,error:''});
    const ref = schoolCollectionRef(db,schoolScope,name);
    const unsub = onSnapshot(ref,(snap)=>{
      const rows=snap.docs.map(d=>({id:d.id,...d.data()})).filter(row=>{
        const explicit=String(row?.schoolId || row?.schoolCode || row?.campusId || '').trim();
        // Legacy untagged root rows belong to SCH-001; nested campus rows inherit their path scope.
        const rowSchool=explicit ? normalizeSchoolId(explicit) : schoolScope;
        return rowSchool===schoolScope;
      });
      setState({scope:schoolScope,rows,loading:false,error:''});
    },(err)=>{ setState({scope:schoolScope,rows:[],loading:false,error:err?.message || String(err)}); });
    return unsub;
  },[name,session?.demo,schoolScope,enabled]);
  const current=state.scope===schoolScope;
  return {rows:current?state.rows:[],loading:Boolean(enabled)&&(!current||state.loading),error:current?state.error:''};
}

function feeAutoRows(ledgers) {
  const result=[];
  const fieldMap=[
    ['tuitionFeePaid','Tuition Fees'],['academyFeePaid','Academy Fee'],['testFundPaid','Examination / Friday Test'],['booksPaid','Books Income'],['generatorFundPaid','Generator Fund'],['uniformPaid','Uniform Income'],['transportPaid','Transport Income'],['canteenPaid','Canteen Income'],['shopPaid','School Shop Income'],['otherPaid','Other Income'],['previousPaid','Previous Dues Received']
  ];
  ledgers.forEach((ledger)=>{
    Object.entries(ledger.months || {}).forEach(([m,row])=>{
      fieldMap.forEach(([field,category])=>{
        const amount=n(row?.[field]); if(amount<=0) return;
        result.push({id:`fee:${ledger.id}:${m}:${field}`,source:'auto-fee',type:'income',month:m,date:`${m}-01`,category,description:`${ledger.accountNo || 'Parent'} · ${row.monthLabel || monthLabel(m)}`,amount,sourceRecordId:ledger.id});
      });
    });
  });
  return result;
}
function payrollAutoRows(payroll) {
  return payroll.filter(r=>String(r.status || '').toLowerCase()==='paid' && n(r.net)>0 && r.month).map(r=>({
    id:`payroll:${r.id}`,source:'auto-payroll',type:'expense',month:String(r.month),date:r.paidDate || `${r.month}-01`,category:/teacher/i.test(String(r.employee || ''))?'Teacher Salary':'Staff Salary',description:`${r.employee || 'Employee'} · Paid salary`,amount:n(r.net),sourceRecordId:r.id
  }));
}
function grouped(rows,type) {
  const out={};
  rows.filter(r=>r.type===type).forEach(r=>{ const k=r.category || (type==='income'?'Other Income':'Miscellaneous Expense'); out[k]=n(out[k])+n(r.amount); });
  return out;
}
function sumMap(map){return Object.values(map || {}).reduce((a,b)=>a+n(b),0);}

// V65 PARTNERSHIP BASIS: Owner capital is always the School Structure Investment.
// Other investors are added on top. Monthly profit/loss is allocated only by
// capital actually effective in that month; there is no manual profit percentage.
const personKey = (value) => String(value || '').toLowerCase().replace(/@.*$/,'').replace(/\d+$/,'').replace(/[^a-z0-9]+/g,'');
const ownerDisplayName = (session) => String(session?.profile?.displayName || session?.profile?.name || session?.user?.displayName || session?.user?.email?.split('@')[0] || 'School Owner').trim() || 'School Owner';
const ownerIdentityKeys = (session) => [
  session?.profile?.displayName,
  session?.profile?.name,
  session?.user?.displayName,
  session?.profile?.email,
  session?.user?.email
].map(personKey).filter(Boolean);
const isLegacyOwnerPartner = (partner,session) => {
  if (partner?.isOwner === true || String(partner?.partnerCode || '').toLowerCase()==='owner') return true;
  const key=personKey(partner?.name);
  if (!key || key.length<4) return false;
  return ownerIdentityKeys(session).some(ownerKey => ownerKey===key || (ownerKey.length>=6 && key.length>=6 && (ownerKey.includes(key) || key.includes(ownerKey))));
};
const investmentCapitalAtMonth = (investments,month) => (Array.isArray(investments)?investments:[]).reduce((sum,row)=>{
  const key=monthKey(row?.date);
  return key && key<=month ? sum+n(row.amount) : sum;
},0);
const partnerCapitalAtMonth = (partner,month) => {
  const join=monthKey(partner?.joinDate);
  if (!join || month<join) return 0;
  const left=String(partner?.status || 'Active').toLowerCase()==='left';
  const exit=monthKey(partner?.exitDate) || (left ? monthKey(isoToday()) : '9999-12');
  if (exit && month>exit) return 0;
  let capital=n(partner?.capital);
  const additional=n(partner?.additionalCapital);
  const additionalFrom=monthKey(partner?.additionalCapitalDate) || join;
  if (additional>0 && month>=additionalFrom) capital+=additional;
  const withdrawn=n(partner?.withdrawals);
  const withdrawnFrom=monthKey(partner?.withdrawalDate) || (monthKey(partner?.exitDate) || '9999-12');
  if (withdrawn>0 && month>=withdrawnFrom) capital-=withdrawn;
  return Math.max(0,capital);
};

function buildMonthlyLedger(manual,feeLedgers,payroll) {
  const auto=[...feeAutoRows(feeLedgers),...payrollAutoRows(payroll)];
  const current=monthKey(isoToday());
  const bucket=new Map();
  const accept=(row)=>{
    const normalized=monthKey(row?.month || row?.date);
    if(!normalized) return;
    const item={...row,month:normalized,source:row.source || 'manual'};
    if(!bucket.has(normalized)) bucket.set(normalized,[]);
    bucket.get(normalized).push(item);
  };
  auto.forEach(accept);
  (Array.isArray(manual)?manual:[]).forEach(accept);
  if(current && !bucket.has(current)) bucket.set(current,[]);
  const validIndexes=[...bucket.keys()].map(monthIndex).filter(Number.isInteger).sort((a,b)=>a-b);
  if(!validIndexes.length) return [];
  let start=validIndexes[0], end=validIndexes.at(-1);
  if(end-start+1>MAX_FINANCE_MONTH_SPAN) start=end-MAX_FINANCE_MONTH_SPAN+1;
  const sorted=[];
  for(let idx=start; idx<=end; idx+=1) sorted.push(monthFromIndex(idx));
  let carry=0;
  return sorted.map((m,index)=>{
    const rows=bucket.get(m) || [];
    const income=grouped(rows,'income'); const expenses=grouped(rows,'expense');
    const totalIncome=sumMap(income), totalExpenses=sumMap(expenses), net=totalIncome-totalExpenses;
    const opening=carry; const closing=opening+net; carry=closing;
    return {month:m,label:monthLabel(m),index:index+1,rows,income,expenses,totalIncome,totalExpenses,net,opening,closing};
  });
}

function printHtml(title,body,school,currency,extraCss='') {
  const logo=school.logoDataUrl || '';
  const html=`<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
  @page{size:A4 portrait;margin:10mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#172033;margin:0;background:#fff}.sheet{min-height:277mm;border:2px solid #183a63;border-radius:10px;padding:12mm;position:relative}.head{display:flex;align-items:center;gap:14px;border-bottom:3px solid #d5a726;padding-bottom:12px;margin-bottom:14px}.head img{width:64px;height:64px;object-fit:contain}.head h1{font-size:22px;margin:0}.head p{margin:3px 0;color:#536273}.meta{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:12px 0}.meta div{border:1px solid #d7dee8;padding:8px;border-radius:6px;font-size:11px}.sec{margin-top:14px}.sec h2{font-size:15px;background:#0d2b4b;color:white;padding:8px 10px;border-radius:6px;margin:0 0 7px}.income h2{background:#087f5b}.expense h2{background:#b42318}table{width:100%;border-collapse:collapse;font-size:11px}th,td{border:1px solid #d6dde8;padding:7px;text-align:left}th{background:#f2f5f9}.amt{text-align:right;font-weight:700}.summary{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:16px}.summary div{padding:10px;border-radius:7px;border:1px solid #d8dfea}.summary strong{display:block;font-size:16px;margin-top:5px}.foot{position:absolute;left:12mm;right:12mm;bottom:9mm;border-top:1px solid #ccd4df;padding-top:6px;font-size:9px;color:#677487;display:flex;justify-content:space-between}${extraCss}</style></head><body><div class="sheet"><div class="head">${logo?`<img src="${esc(logo)}">`:''}<div><h1>${esc(school.displayName || 'THE ONE SCHOOL SYSTEM')}</h1><p>${esc(school.branchLabel || '')} · ${esc(normalizeSchoolId(school.id || getActiveSchoolId()))}</p><p>${esc(school.address || '')}</p></div></div>${body}<div class="foot"><span>TOSS Finance · School-scoped ledger</span><span>Generated ${esc(new Date().toLocaleString())}</span></div></div><script>window.onload=()=>setTimeout(()=>window.print(),300)</script></body></html>`;
  const w=window.open('','_blank','width=900,height=1000'); if(!w) return false; w.document.open(); w.document.write(html); w.document.close(); return true;
}
function monthlyPrint(statement,school,currency) {
  const incomeRows=Object.entries(statement.income).map(([k,v],i)=>`<tr><td>${i+1}</td><td>${esc(k)}</td><td class="amt">${esc(money(v,currency))}</td></tr>`).join('') || '<tr><td colspan="3">No income recorded.</td></tr>';
  const expenseRows=Object.entries(statement.expenses).map(([k,v],i)=>`<tr><td>${i+1}</td><td>${esc(k)}</td><td class="amt">${esc(money(v,currency))}</td></tr>`).join('') || '<tr><td colspan="3">No expense recorded.</td></tr>';
  const body=`<div class="meta"><div><b>Statement No.</b><br>FIN-${esc(statement.month.replace('-',''))}</div><div><b>Month</b><br>${esc(statement.label)}</div><div><b>Opening Balance</b><br>${esc(money(statement.opening,currency))}</div><div><b>School</b><br>${esc(school.branchLabel || '')}</div></div><div class="sec income"><h2>MONTHLY INCOME</h2><table><thead><tr><th>#</th><th>Income Head</th><th class="amt">Amount</th></tr></thead><tbody>${incomeRows}<tr><th colspan="2">TOTAL INCOME</th><th class="amt">${esc(money(statement.totalIncome,currency))}</th></tr></tbody></table></div><div class="sec expense"><h2>MONTHLY EXPENSES</h2><table><thead><tr><th>#</th><th>Expense Head</th><th class="amt">Amount</th></tr></thead><tbody>${expenseRows}<tr><th colspan="2">TOTAL EXPENSES</th><th class="amt">${esc(money(statement.totalExpenses,currency))}</th></tr></tbody></table></div><div class="summary"><div><span>Monthly Profit / Loss</span><strong>${esc(money(statement.net,currency))}</strong></div><div><span>Previous / Opening</span><strong>${esc(money(statement.opening,currency))}</strong></div><div><span>Closing Balance</span><strong>${esc(money(statement.closing,currency))}</strong></div></div>`;
  printHtml(`Finance ${statement.label}`,body,school,currency);
}

export default function FinanceCenter({session}) {
  const schoolId=getActiveSchoolId();
  const [tab,setTab]=useState('roznamcha');
  const [school,setSchool]=useState({id:schoolId,branchLabel:schoolId==='SCH-001'?'School 1':'School',displayName:'THE ONE SCHOOL SYSTEM',currency:'PKR',address:''});
  const entries=useRows('financeEntries',session,true,schoolId), feeLedgers=useRows('feeLedgers',session,true,schoolId), payroll=useRows('payroll',session,true,schoolId);
  const financeDetailEnabled=tab!=='roznamcha';
  const investments=useRows('financeInvestments',session,financeDetailEnabled,schoolId);
  const partners=useRows('financePartners',session,financeDetailEnabled,schoolId);
  const saved=useRows('financeMonthlyStatements',session,true,schoolId);
  const [selectedMonth,setSelectedMonth]=useState(monthKey(isoToday()));
  const [message,setMessage]=useState('');
  const [entryOpen,setEntryOpen]=useState(false); const [editEntry,setEditEntry]=useState(null);
  const [investmentOpen,setInvestmentOpen]=useState(false); const [editInvestment,setEditInvestment]=useState(null);
  const [partnerOpen,setPartnerOpen]=useState(false); const [editPartner,setEditPartner]=useState(null);
  const [reportFrom,setReportFrom]=useState(''); const [reportTo,setReportTo]=useState(isoToday());
  const archiveGuard=useRef(new Set());
  const canManage=canManageFinance(session);
  const ownerOnly=role(session)==='owner';
  // Every Finance read/write is pinned to the school that rendered this FinanceCenter.
  // This prevents a campus switch during an async action from ever writing into another school.
  const financeCollection=(name)=>schoolCollectionRef(db,schoolId,name);
  const financeDoc=(name,id)=>schoolDocRef(db,schoolId,name,id);
  useEffect(()=>{
    if(!db) return; const unsub=onSnapshot(doc(db,'schools',schoolId),(snap)=>{if(snap.exists())setSchool({id:snap.id,...snap.data()});}); return unsub;
  },[schoolId]);
  const monthly=useMemo(()=>buildMonthlyLedger(entries.rows,feeLedgers.rows,payroll.rows),[entries.rows,feeLedgers.rows,payroll.rows]);
  const statement=monthly.find(x=>x.month===selectedMonth) || monthly.at(-1) || {month:selectedMonth,label:monthLabel(selectedMonth),income:{},expenses:{},rows:[],totalIncome:0,totalExpenses:0,net:0,opening:0,closing:0};
  useEffect(()=>{ if(!monthly.some(x=>x.month===selectedMonth) && monthly.length) setSelectedMonth(monthly.at(-1).month); },[monthly.length]);
  const currency=school.currency || 'PKR';
  const totalInvestment=investments.rows.reduce((s,r)=>s+n(r.amount),0);
  const cumulativeNet=monthly.reduce((s,r)=>s+n(r.net),0);
  const recovered=Math.max(0,Math.min(totalInvestment,cumulativeNet));
  const remaining=Math.max(0,totalInvestment-recovered);
  const recoveryPct=totalInvestment>0?Math.min(100,(recovered/totalInvestment)*100):0;
  const ownerName=ownerDisplayName(session);
  const legacyOwnerRows=partners.rows.filter(p=>isLegacyOwnerPartner(p,session));
  const externalPartners=partners.rows.filter(p=>!isLegacyOwnerPartner(p,session));
  const activePartners=externalPartners.filter(p=>String(p.status || 'Active').toLowerCase()!=='left');
  const ownerInvestment=totalInvestment;
  const otherPartnerCapital=activePartners.reduce((sum,p)=>sum+partnerCapitalOnDate(p,isoToday()),0);
  const totalActiveCapital=ownerInvestment+otherPartnerCapital;
  const currentMonth=currentFinanceMonth();
  const selectedMonthLocked=isLockedFinanceMonth(selectedMonth);
  const monthBaseMap=useMemo(()=>new Map(monthly.map(m=>[m.month,m])),[monthly]);
  const financeMonths=useMemo(()=>financeMonthSequence(monthly,investments.rows,externalPartners),[monthly,investments.rows,externalPartners]);
  const partnerMonthly=useMemo(()=>financeMonths.map(key=>{
    const base=monthBaseMap.get(key) || {month:key,label:monthLabel(key),net:0,totalIncome:0,totalExpenses:0,opening:0,closing:0};
    const stats=capitalDayStats(investments.rows,externalPartners,key);
    const eligible=stats.partners.filter(x=>x.capitalDays>0 || x.closingCapital>0);
    const externalCapitalDays=eligible.reduce((sum,x)=>sum+n(x.capitalDays),0);
    const totalCapitalDays=n(stats.owner.capitalDays)+externalCapitalDays;
    const externalShares=eligible.map((x,index)=>({
      partner:x.partner,code:partnerDisplayCode(x.partner,externalPartners.findIndex(p=>p.id===x.partner.id)),capital:x.closingCapital,
      activeDays:x.activeDays,capitalDays:x.capitalDays,ratio:totalCapitalDays>0?n(x.capitalDays)/totalCapitalDays:0,
      share:totalCapitalDays>0?n(base.net)*n(x.capitalDays)/totalCapitalDays:0
    }));
    const distributedExternal=externalShares.reduce((sum,x)=>sum+n(x.share),0);
    const ownerShare=totalCapitalDays>0 ? n(base.net)-distributedExternal : n(base.net);
    return {month:key,label:monthLabel(key),net:n(base.net),totalIncome:n(base.totalIncome),totalExpenses:n(base.totalExpenses),
      countedDays:stats.countedDays,ownerCapital:stats.owner.closingCapital,ownerActiveDays:stats.owner.activeDays,ownerCapitalDays:stats.owner.capitalDays,
      externalCapital:eligible.reduce((sum,x)=>sum+n(x.closingCapital),0),totalCapital:stats.owner.closingCapital+eligible.reduce((sum,x)=>sum+n(x.closingCapital),0),
      totalCapitalDays,ownerRatio:totalCapitalDays>0?n(stats.owner.capitalDays)/totalCapitalDays:(n(base.net)!==0?1:0),ownerShare,shares:externalShares};
  }),[financeMonths,monthBaseMap,investments.rows,externalPartners]);
  const partnerMonthlyMap=useMemo(()=>new Map(partnerMonthly.map(m=>[m.month,m])),[partnerMonthly]);
  const investmentMonthly=useMemo(()=>financeMonths.map(key=>{
    const start=monthStartDate(key), end=countedMonthEndDate(key) || monthEndDate(key);
    const opening=investments.rows.reduce((sum,r)=>String(r?.date||'')<start?sum+n(r.amount):sum,0);
    const monthRows=investments.rows.filter(r=>dateInMonth(r?.date,key) && (!end || String(r.date)<=end)).slice().sort((a,b)=>String(a.date).localeCompare(String(b.date)));
    const added=monthRows.reduce((sum,r)=>sum+n(r.amount),0);
    const closing=opening+added;
    const pm=partnerMonthlyMap.get(key) || {net:0,ownerShare:0};
    return {statementType:'investment',month:key,label:monthLabel(key),schoolId,schoolName:school.displayName||'',currency,locked:key<currentMonth,status:key===currentMonth?'LIVE':'LOCKED',openingInvestment:opening,addedInvestment:added,closingInvestment:closing,schoolNetPL:n(pm.net),ownerProfitShare:n(pm.ownerShare),rows:monthRows.map(r=>({id:r.id,date:r.date,category:r.category,item:r.item,amount:n(r.amount),paymentMethod:r.paymentMethod||'',supplier:r.supplier||'',remarks:r.remarks||''}))};
  }),[financeMonths,investments.rows,partnerMonthlyMap,schoolId,school.displayName,currency,currentMonth]);
  const partnershipMonthly=useMemo(()=>partnerMonthly.map(pm=>({statementType:'partnership',month:pm.month,label:pm.label,schoolId,schoolName:school.displayName||'',currency,locked:pm.month<currentMonth,status:pm.month===currentMonth?'LIVE':'LOCKED',totalIncome:pm.totalIncome,totalExpenses:pm.totalExpenses,net:pm.net,countedDays:pm.countedDays,totalCapital:pm.totalCapital,totalCapitalDays:pm.totalCapitalDays,members:[{partnerId:'PT1-OWNER',code:'PT1',name:ownerName,role:'Owner',photoDataUrl:ownerProfilePhoto(session),capital:pm.ownerCapital,activeDays:pm.ownerActiveDays,capitalDays:pm.ownerCapitalDays,ratio:pm.ownerRatio,share:pm.ownerShare},...pm.shares.map(x=>({partnerId:x.partner.id,code:x.code,name:x.partner.name,role:'Partner',photoDataUrl:x.partner.photoDataUrl||'',capital:x.capital,activeDays:x.activeDays,capitalDays:x.capitalDays,ratio:x.ratio,share:x.share}))]})),[partnerMonthly,schoolId,school.displayName,currency,currentMonth,ownerName,session]);
  const savedRoznamcha=useMemo(()=>saved.rows.filter(r=>(!r.statementType || r.statementType==='roznamcha') && normalizeSchoolId(r.schoolId||schoolId)===schoolId),[saved.rows,schoolId]);
  const savedInvestment=useMemo(()=>saved.rows.filter(r=>r.statementType==='investment' && r.schoolId===schoolId),[saved.rows,schoolId]);
  const savedPartnership=useMemo(()=>saved.rows.filter(r=>r.statementType==='partnership' && r.schoolId===schoolId),[saved.rows,schoolId]);
  const savedInvestmentMap=useMemo(()=>new Map(savedInvestment.map(r=>[r.month,r])),[savedInvestment]);
  const savedPartnershipMap=useMemo(()=>new Map(savedPartnership.map(r=>[r.month,r])),[savedPartnership]);

  const audit=async(action,entity,oldData,newData,reason='')=>{ if(!db||session?.demo)return; await addDoc(financeCollection('financeAuditLogs'),{action,entity,oldData:oldData||null,newData:newData||null,reason,actorUid:session?.user?.uid||'',actorName:session?.profile?.displayName||session?.user?.email||'',schoolId,dateTime:new Date().toISOString(),createdAt:serverTimestamp()}); };
  const saveEntry=async(e)=>{e.preventDefault(); if(!canManage)return setMessage('Finance Data Entry permission is required.'); const f=new FormData(e.currentTarget); const payload={date:String(f.get('date')||isoToday()),month:monthKey(f.get('date')||isoToday()),type:String(f.get('type')||'expense'),category:String(f.get('category')||'Miscellaneous Expense'),description:String(f.get('description')||'').trim(),amount:n(f.get('amount')),paymentMethod:String(f.get('paymentMethod')||'Cash'),reference:String(f.get('reference')||'').trim(),remarks:String(f.get('remarks')||'').trim(),source:'manual',schoolId,updatedAt:serverTimestamp()}; if(payload.month!==currentMonth)return setMessage('Previous month is LOCKED. Only the current month can be edited.'); if(editEntry&&dateLocked(editEntry.date))return setMessage('Previous month entry is LOCKED and cannot be edited.'); if(!payload.description||payload.amount<=0)return setMessage('Description and amount are required.'); try{if(editEntry){await updateDoc(financeDoc('financeEntries',editEntry.id),payload);await audit('edit','financeEntry',editEntry,payload,'Current-month manual edit');}else{const ref=await addDoc(financeCollection('financeEntries'),{...payload,createdAt:serverTimestamp()});await audit('create','financeEntry',null,{...payload,id:ref.id});}setEntryOpen(false);setEditEntry(null);setSelectedMonth(payload.month);setMessage('Daily finance entry saved.');}catch(err){setMessage(`Save failed: ${err.message||err}`);} };
  const removeEntry=async(row)=>{if(!canManage)return; if(dateLocked(row?.date))return setMessage('Previous month entry is LOCKED and cannot be deleted.'); const reason=window.prompt('Reason for deleting this finance entry?'); if(reason===null)return; if(!window.confirm('Delete this manual finance entry? Audit history will remain.'))return; try{await deleteDoc(financeDoc('financeEntries',row.id));await audit('delete','financeEntry',row,null,reason);setMessage('Entry deleted; audit record retained.');}catch(err){setMessage(`Delete failed: ${err.message||err}`);} };
  const saveInvestment=async(e)=>{e.preventDefault();if(!ownerOnly)return setMessage('School Structure Investment is Owner-only.');const f=new FormData(e.currentTarget);const payload={date:String(f.get('date')||isoToday()),category:String(f.get('category')||INVESTMENT_CATEGORIES[0]),item:String(f.get('item')||'').trim(),amount:n(f.get('amount')),paymentMethod:String(f.get('paymentMethod')||'Cash'),supplier:String(f.get('supplier')||'').trim(),remarks:String(f.get('remarks')||'').trim(),ownerCode:'PT1',ownerOnly:true,schoolId,updatedAt:serverTimestamp()};if(monthKey(payload.date)!==currentMonth)return setMessage('Previous month is LOCKED. Owner Investment can be added only in the current month.');if(editInvestment&&dateLocked(editInvestment.date))return setMessage('Previous month Investment is LOCKED and cannot be edited.');if(!payload.item||payload.amount<=0)return setMessage('Investment item and amount are required.');try{if(editInvestment){await updateDoc(financeDoc('financeInvestments',editInvestment.id),payload);await audit('edit','investment',editInvestment,payload,'Current-month Owner investment edit');}else{await addDoc(financeCollection('financeInvestments'),{...payload,createdAt:serverTimestamp()});}setInvestmentOpen(false);setEditInvestment(null);setMessage('PT1 Owner School Structure Investment saved.');}catch(err){setMessage(`Investment save failed: ${err.message||err}`);} };
  const removeInvestment=async(row)=>{if(!ownerOnly)return setMessage('School Structure Investment is Owner-only.');if(dateLocked(row?.date))return setMessage('Previous month Investment is LOCKED and cannot be deleted.');if(!window.confirm('Delete this current-month Owner investment entry?'))return;await deleteDoc(financeDoc('financeInvestments',row.id));await audit('delete','investment',row,null,'Deleted current-month Owner investment');};
  const savePartner=async(e)=>{e.preventDefault();if(!canManage)return;const f=new FormData(e.currentTarget);let photoDataUrl=editPartner?.photoDataUrl||'';const photoFile=f.get('photo');try{if(photoFile&&photoFile.size)photoDataUrl=await imageFileToDataUrl(photoFile);}catch(err){return setMessage(`Partner photo failed: ${err.message||err}`);}const generatedCode=editPartner?partnerDisplayCode(editPartner,externalPartners.findIndex(p=>p.id===editPartner.id)):nextPartnerCode(externalPartners);let payload={name:String(f.get('name')||'').trim(),partnerCode:generatedCode,joinDate:String(f.get('joinDate')||isoToday()),capital:n(f.get('capital')),additionalCapital:n(f.get('additionalCapital')),additionalCapitalDate:String(f.get('additionalCapitalDate')||''),withdrawals:n(f.get('withdrawals')),withdrawalDate:String(f.get('withdrawalDate')||''),profitShare:null,allocationMode:'capital-days',status:String(f.get('status')||'Active'),exitDate:String(f.get('exitDate')||''),settlementAmount:n(f.get('settlementAmount')),remarks:String(f.get('remarks')||'').trim(),photoDataUrl,schoolId,updatedAt:serverTimestamp()};if(!payload.name)return setMessage('Partner name is required.');if(isLegacyOwnerPartner(payload,session))return setMessage('PT1 is the System Owner automatically. Do not add the Owner as a separate Partner.');if(!editPartner && monthKey(payload.joinDate)!==currentMonth)return setMessage('A new Partner starts in the current month only. Previous months are LOCKED.');if(payload.additionalCapitalDate && monthKey(payload.additionalCapitalDate)!==currentMonth && !(editPartner&&payload.additionalCapitalDate===editPartner.additionalCapitalDate))return setMessage('Additional Share purchase date must be in the current month.');if(payload.withdrawalDate && monthKey(payload.withdrawalDate)!==currentMonth && !(editPartner&&payload.withdrawalDate===editPartner.withdrawalDate))return setMessage('Capital withdrawal date must be in the current month.');if(payload.exitDate && monthKey(payload.exitDate)!==currentMonth && !(editPartner&&payload.exitDate===editPartner.exitDate))return setMessage('Exit date must be in the current month.');if(editPartner){
      if(dateLocked(editPartner.joinDate)){payload.joinDate=editPartner.joinDate;payload.capital=n(editPartner.capital);}
      if(editPartner.additionalCapitalDate&&dateLocked(editPartner.additionalCapitalDate)){payload.additionalCapital=n(editPartner.additionalCapital);payload.additionalCapitalDate=editPartner.additionalCapitalDate;}
      if(editPartner.withdrawalDate&&dateLocked(editPartner.withdrawalDate)){payload.withdrawals=n(editPartner.withdrawals);payload.withdrawalDate=editPartner.withdrawalDate;}
      if(editPartner.exitDate&&dateLocked(editPartner.exitDate)){payload.status=editPartner.status;payload.exitDate=editPartner.exitDate;payload.settlementAmount=n(editPartner.settlementAmount);}
    }
    if(payload.withdrawals>n(payload.capital)+n(payload.additionalCapital))return setMessage('Capital withdrawal cannot exceed the Partner active investment.');
    try{if(editPartner){await updateDoc(financeDoc('financePartners',editPartner.id),payload);await audit('edit','partner',editPartner,payload,'Current/future Partner profile update; locked history preserved');}else{await addDoc(financeCollection('financePartners'),{...payload,createdAt:serverTimestamp()});}setPartnerOpen(false);setEditPartner(null);setMessage(`${payload.partnerCode} Partner saved. Live P/L starts from the actual investment date.`);}catch(err){setMessage(`Partner save failed: ${err.message||err}`);} };
  const removePartner=async(row)=>{if(!ownerOnly)return setMessage('Only the Owner can permanently delete a Partner.');if(!window.confirm(`Delete ${partnerDisplayCode(row,externalPartners.findIndex(p=>p.id===row.id))} partner profile? Locked A4 month-end snapshots will remain unchanged.`))return;await deleteDoc(financeDoc('financePartners',row.id));await audit('delete','partner',row,null,'Owner deleted Partner profile during testing');};
  const saveStatement=async()=>{if(!canManage)return;if(selectedMonthLocked)return setMessage('Previous month A4 is LOCKED and cannot be overwritten.');try{await setDoc(financeDoc('financeMonthlyStatements',statement.month),{...statement,statementType:'roznamcha',locked:false,status:'LIVE',schoolId,schoolName:school.displayName||'',currency,savedAt:serverTimestamp(),savedBy:session?.user?.uid||''},{merge:true});setMessage(`${statement.label} current-month A4 saved.`);}catch(err){setMessage(`Statement save failed: ${err.message||err}`);} };
  const prevMonth=()=>{const d=new Date(`${selectedMonth}-01T00:00:00`);d.setMonth(d.getMonth()-1);setSelectedMonth(d.toISOString().slice(0,7));}; const nextMonth=()=>{const d=new Date(`${selectedMonth}-01T00:00:00`);d.setMonth(d.getMonth()+1);setSelectedMonth(d.toISOString().slice(0,7));};


  useEffect(()=>{
    if(!db || session?.demo || !canManage || !financeDetailEnabled || investments.loading || partners.loading || saved.loading)return;
    const pastInvestment=investmentMonthly.filter(x=>x.month<currentMonth);
    const pastPartnership=partnershipMonthly.filter(x=>x.month<currentMonth);
    const jobs=[];
    const queue=(type,item,existingMap)=>{
      const key=`${schoolId}:${type}:${item.month}`; if(existingMap.has(item.month)||archiveGuard.current.has(key))return;
      archiveGuard.current.add(key);
      jobs.push((async()=>{ try{ const ref=financeDoc('financeMonthlyStatements',`${type}_${item.month}`); const snap=await getDoc(ref); if(!snap.exists())await setDoc(ref,{...item,locked:true,status:'LOCKED',archivedAt:serverTimestamp(),archivedBy:session?.user?.uid||''}); }catch(err){archiveGuard.current.delete(key);} })());
    };
    pastInvestment.forEach(x=>queue('investment',x,savedInvestmentMap));
    pastPartnership.forEach(x=>queue('partnership',x,savedPartnershipMap));
    if(jobs.length)Promise.allSettled(jobs);
  },[db,session?.demo,session?.user?.uid,canManage,financeDetailEnabled,investments.loading,partners.loading,saved.loading,investmentMonthly,partnershipMonthly,currentMonth,schoolId,savedInvestmentMap,savedPartnershipMap]);

  if(!canViewFinance(session)) return h('section',{className:'finance-denied'},h(BadgeDollarSign,{size:44}),h('h2',null,'Finance access not allowed'),h('p',null,'Ask the Master Owner to enable Finance View or Data Entry.'));
  const tabHeader=h('div',{className:'finance-tabbar'},...TABS.map(([key,no,title,sub,Icon,color])=>h('button',{key,type:'button',className:`finance-main-tab ${tab===key?'active':''}`,style:{'--finance-tab':color},onClick:()=>setTab(key)},h('span',{className:'finance-tab-no'},no),h(Icon,{size:24}),h('span',null,h('strong',null,title),h('small',null,sub)))));
  const schoolHead=h('section',{className:'finance-hero'},h('div',null,h('span',{className:'finance-eyebrow'},'FINANCE · CONTINUOUS SCHOOL LEDGER'),h('h1',null,'School Finance & Investment Center'),h('p',null,`${school.branchLabel || ''} · ${school.displayName || ''} · ${schoolId} · ${currency}`)),h('div',{className:'finance-school-chip'},h(Landmark,{size:22}),h('span',null,h('strong',null,school.branchLabel || schoolId),h('small',null,`${schoolId} Finance only · no cross-campus mixing`))));

  const roznamchaA4=h('section',{className:'finance-a4-preview'},h('header',null,school.logoDataUrl?h('img',{src:school.logoDataUrl}):h(Landmark,{size:48}),h('div',null,h('h2',null,school.displayName||'THE ONE SCHOOL SYSTEM'),h('p',null,`${school.branchLabel||''} · ${schoolId} · ${school.address||''}`)),h('div',{className:'finance-statement-tag'},h('strong',null,statement.label),h('small',null,`FIN-${statement.month.replace('-','')}`))),
      h('div',{className:'finance-a4-meta'},h('span',null,'Opening',h('strong',null,money(statement.opening,currency))),h('span',null,'Income',h('strong',null,money(statement.totalIncome,currency))),h('span',null,'Expense',h('strong',null,money(statement.totalExpenses,currency))),h('span',null,'Closing',h('strong',null,money(statement.closing,currency)))),
      h('div',{className:'finance-a4-columns'},h('div',{className:'income'},h('h3',null,'MONTHLY INCOME'),...Object.entries(statement.income).map(([k,v])=>h('p',{key:k},h('span',null,k),h('strong',null,money(v,currency)))),h('p',{className:'total'},h('span',null,'TOTAL INCOME'),h('strong',null,money(statement.totalIncome,currency)))),h('div',{className:'expense'},h('h3',null,'MONTHLY EXPENSES'),...Object.entries(statement.expenses).map(([k,v])=>h('p',{key:k},h('span',null,k),h('strong',null,money(v,currency)))),h('p',{className:'total'},h('span',null,'TOTAL EXPENSES'),h('strong',null,money(statement.totalExpenses,currency))))),
      h('div',{className:`finance-profit-banner ${statement.net>=0?'profit':'loss'}`},h('span',null,statement.net>=0?'MONTHLY PROFIT':'MONTHLY LOSS'),h('strong',null,money(statement.net,currency)),h('em',null,`Next month previous balance: ${money(statement.closing,currency)}`))
    );
  const roznamcha=tab==='roznamcha'?h(Fragment,null,
    h('section',{className:'finance-action-row'},h('div',null,h('button',{className:'finance-btn primary',disabled:!canManage||selectedMonthLocked,onClick:()=>{if(selectedMonthLocked)return setMessage('Previous month is LOCKED.');setEditEntry(null);setEntryOpen(true);}},h(Plus,{size:18}),' Add Daily Entry'),h('button',{className:'finance-btn',onClick:saveStatement,disabled:!canManage||selectedMonthLocked},h(Save,{size:18}),' Save A4 Page'),h('button',{className:'finance-btn',onClick:()=>monthlyPrint(statement,school,currency)},h(Printer,{size:18}),' Print / PDF')),h('div',{className:'finance-month-nav'},h('button',{onClick:prevMonth},'‹'),h('input',{type:'month',value:selectedMonth,onChange:e=>setSelectedMonth(e.target.value)}),h('button',{onClick:nextMonth},'›'))),
    h('div',{className:'finance-metric-grid'},
      h('article',{className:'finance-metric green'},h(TrendingUp,{size:22}),h('span',null,'Income',h('strong',null,money(statement.totalIncome,currency)))),
      h('article',{className:'finance-metric red'},h(TrendingDown,{size:22}),h('span',null,'Expenses',h('strong',null,money(statement.totalExpenses,currency)))),
      h('article',{className:`finance-metric ${statement.net>=0?'blue':'red'}`},h(WalletCards,{size:22}),h('span',null,'Monthly P / L',h('strong',null,money(statement.net,currency)))),
      h('article',{className:`finance-metric ${statement.closing>=0?'purple':'red'}`},h(BadgeDollarSign,{size:22}),h('span',null,'Closing Balance',h('strong',null,money(statement.closing,currency))))
    ),
    entryOpen?h('section',{className:'finance-form-card'},h('div',{className:'finance-form-head'},h('div',null,h('h2',null,editEntry?'Edit Daily Entry':'Add Daily Income / Expense'),h('p',null,'Manual entries are date-wise and automatically join the selected monthly A4 statement.')),h('button',{onClick:()=>{setEntryOpen(false);setEditEntry(null);}},'×')),h('form',{className:'finance-form-grid',onSubmit:saveEntry},
      h('label',null,'Date',h('input',{name:'date',type:'date',min:`${currentMonth}-01`,max:monthEndDate(currentMonth),defaultValue:editEntry?.date||isoToday(),required:true})),
      h('label',null,'Type',h('select',{name:'type',defaultValue:editEntry?.type||'expense',onChange:e=>{const form=e.currentTarget.form; if(form){const sel=form.elements.category; sel.innerHTML='';(e.target.value==='income'?INCOME_CATEGORIES:EXPENSE_CATEGORIES).forEach(x=>sel.add(new Option(x,x)));}}},h('option',{value:'income'},'Income'),h('option',{value:'expense'},'Expense'))),
      h('label',null,'Category',h('select',{name:'category',defaultValue:editEntry?.category||'Miscellaneous Expense'},...(editEntry?.type==='income'?INCOME_CATEGORIES:EXPENSE_CATEGORIES).map(x=>h('option',{key:x,value:x},x)))),
      h('label',null,'Amount',h('input',{name:'amount',type:'number',min:'0.01',step:'0.01',defaultValue:editEntry?.amount||'',required:true})),
      h('label',{className:'wide'},'Description',h('input',{name:'description',defaultValue:editEntry?.description||'',placeholder:'e.g. Teachers meeting food / Donation received',required:true})),
      h('label',null,'Payment',h('input',{name:'paymentMethod',defaultValue:editEntry?.paymentMethod||'Cash'})),
      h('label',null,'Reference',h('input',{name:'reference',defaultValue:editEntry?.reference||'',placeholder:'Receipt / Voucher no.'})),
      h('label',{className:'wide'},'Remarks',h('input',{name:'remarks',defaultValue:editEntry?.remarks||''})),
      h('button',{className:'finance-btn primary wide',type:'submit'},h(Save,{size:17}),editEntry?' Update Entry':' Save Daily Entry'))):null,
    h('section',{className:'finance-source-panel'},h('div',null,h('h2',null,'Daily Entries · ',statement.label),h('p',null,'AUTO = linked from Parent Fee Ledger / Paid Payroll. MANUAL = entries created here.')),h('div',{className:'finance-rows'},...statement.rows.slice().sort((a,b)=>String(b.date).localeCompare(String(a.date))).map(r=>h('article',{key:r.id,className:`finance-row ${r.type}`},h('div',null,h('strong',null,r.description),h('small',null,`${r.date} · ${r.category} · ${r.source?.startsWith('auto')?'AUTO LINKED':'MANUAL'}`)),h('b',null,`${r.type==='expense'?'-':'+'}${money(r.amount,currency)}`),r.source==='manual'&&canManage&&!dateLocked(r.date)?h('span',{className:'finance-row-actions'},h('button',{onClick:()=>{setEditEntry(r);setEntryOpen(true);}},h(PencilLine,{size:15})),h('button',{onClick:()=>removeEntry(r)},h(Trash2,{size:15}))):null)))),
    h('section',{className:'finance-saved-pages'},h('h2',null,'Saved Monthly A4 Pages'),h('p',null,'Latest page first. Saving a month updates that month snapshot without deleting the source ledger.'),h('div',{className:'finance-saved-grid'},...savedRoznamcha.slice().sort((a,b)=>String(b.month).localeCompare(String(a.month))).map(r=>h('button',{key:r.id,onClick:()=>setSelectedMonth(r.month)},h(FileText,{size:20}),h('span',null,h('strong',null,r.label||monthLabel(r.month)),h('small',null,`${money(r.totalIncome,r.currency||currency)} income · ${money(r.totalExpenses,r.currency||currency)} expense`)))))),
    roznamchaA4
  ):null;


  const a4ShellStyle={width:'min(100%,900px)',minHeight:'760px',margin:'0 auto',background:'#ffffff',color:'#182235',border:'8px solid #e5ebf3',borderRadius:'8px',padding:'34px',boxShadow:'0 18px 50px #0007'};
  const a4TableStyle={width:'100%',borderCollapse:'collapse',fontSize:'12px'};
  const a4CellStyle={border:'1px solid #d8dee8',padding:'7px',textAlign:'left'};
  const a4Header=(item,title)=>h('header',{style:{display:'grid',gridTemplateColumns:'auto 1fr auto',gap:'14px',alignItems:'center',borderBottom:'4px solid #d5a726',paddingBottom:'14px'}},school.logoDataUrl?h('img',{src:school.logoDataUrl,style:{width:'64px',height:'64px',objectFit:'contain'}}):h(Landmark,{size:46}),h('div',null,h('h2',{style:{margin:0}},school.displayName||'THE ONE SCHOOL SYSTEM'),h('p',{style:{margin:'5px 0 0',color:'#5b6878'}},`${school.branchLabel||''} · ${schoolId} · ${school.address||''}`)),h('div',{style:{textAlign:'right'}},h('strong',null,title),h('div',{style:{fontSize:'12px',marginTop:'4px'}},item.label),h('span',{style:{display:'inline-block',marginTop:'6px',padding:'4px 8px',borderRadius:'12px',fontWeight:900,background:item.locked?'#e5e7eb':'#dcfce7',color:item.locked?'#374151':'#087f5b'}},item.locked?'LOCKED':'LIVE')));
  const printInvestmentMonth=(item)=>{const rows=(item.rows||[]).map((r,i)=>`<tr><td>${i+1}</td><td>${esc(r.date)}</td><td>${esc(r.category)}</td><td>${esc(r.item)}</td><td class="amt">${esc(money(r.amount,item.currency||currency))}</td></tr>`).join('')||'<tr><td colspan="5">No new Owner investment this month.</td></tr>';const body=`<div class="meta"><div><b>School</b><br>${esc(item.schoolId||schoolId)}</div><div><b>Month</b><br>${esc(item.label)}</div><div><b>Status</b><br>${esc(item.locked?'LOCKED':'LIVE')}</div><div><b>Owner</b><br>PT1</div></div><div class="sec"><h2>OWNER SCHOOL STRUCTURE INVESTMENT</h2><table><thead><tr><th>#</th><th>Date</th><th>Category</th><th>Item</th><th class="amt">Amount</th></tr></thead><tbody>${rows}</tbody></table></div><div class="summary"><div><span>Opening Owner Capital</span><strong>${esc(money(item.openingInvestment,item.currency||currency))}</strong></div><div><span>Added This Month</span><strong>${esc(money(item.addedInvestment,item.currency||currency))}</strong></div><div><span>Closing Owner Capital</span><strong>${esc(money(item.closingInvestment,item.currency||currency))}</strong></div><div><span>PT1 Monthly P/L Share</span><strong>${esc(money(item.ownerProfitShare,item.currency||currency))}</strong></div></div>`;printHtml(`${item.schoolId||schoolId} Investment ${item.label}`,body,school,item.currency||currency);};
  const printPartnershipMonth=(item)=>{const rows=(item.members||[]).map(x=>`<tr><td>${esc(x.code)}</td><td>${esc(x.name)}</td><td class="amt">${esc(money(x.capital,item.currency||currency))}</td><td>${esc(x.activeDays)}</td><td class="amt">${esc(n(x.capitalDays).toLocaleString())}</td><td>${esc((n(x.ratio)*100).toFixed(2))}%</td><td class="amt">${esc(money(x.share,item.currency||currency))}</td></tr>`).join('');const body=`<div class="meta"><div><b>School</b><br>${esc(item.schoolId||schoolId)}</div><div><b>Month</b><br>${esc(item.label)}</div><div><b>Status</b><br>${esc(item.locked?'LOCKED':'LIVE')}</div><div><b>Counted Days</b><br>${esc(item.countedDays)}</div></div><div class="sec"><h2>PARTNERSHIP — CAPITAL × ACTIVE DAYS</h2><table><thead><tr><th>PT</th><th>Investor</th><th>Capital</th><th>Days</th><th>Capital-Days</th><th>Ratio</th><th>P/L</th></tr></thead><tbody>${rows}</tbody></table></div><div class="summary"><div><span>Income</span><strong>${esc(money(item.totalIncome,item.currency||currency))}</strong></div><div><span>Expenses</span><strong>${esc(money(item.totalExpenses,item.currency||currency))}</strong></div><div><span>School Net P/L</span><strong>${esc(money(item.net,item.currency||currency))}</strong></div><div><span>Allocated</span><strong>${esc(money((item.members||[]).reduce((a,x)=>a+n(x.share),0),item.currency||currency))}</strong></div></div>`;printHtml(`${item.schoolId||schoolId} Partnership ${item.label}`,body,school,item.currency||currency);};
  const investmentA4Items=[investmentMonthly.find(x=>x.month===currentMonth),...financeMonths.filter(m=>m<currentMonth).slice().reverse().map(m=>savedInvestmentMap.get(m)||investmentMonthly.find(x=>x.month===m))].filter(Boolean);
  const partnershipA4Items=[partnershipMonthly.find(x=>x.month===currentMonth),...financeMonths.filter(m=>m<currentMonth).slice().reverse().map(m=>savedPartnershipMap.get(m)||partnershipMonthly.find(x=>x.month===m))].filter(Boolean);
  const metricBox=(label,value)=>h('div',{key:label,style:{border:'1px solid #d8dee8',borderRadius:'7px',padding:'9px'}},h('small',null,label),h('strong',{style:{display:'block',marginTop:'4px'}},value));
  const investmentA4Page=(item)=>{
    const bodyRows=(item.rows||[]).length
      ? (item.rows||[]).map(r=>{
          const liveAction=!item.locked&&ownerOnly&&!dateLocked(r.date);
          return h('tr',{key:r.id||`${r.date}-${r.item}`},
            h('td',{style:a4CellStyle},r.date),
            h('td',{style:a4CellStyle},r.category),
            h('td',{style:a4CellStyle},r.item),
            h('td',{style:{...a4CellStyle,textAlign:'right',fontWeight:800}},money(r.amount,item.currency||currency)),
            h('td',{style:{...a4CellStyle,width:'92px'}},liveAction
              ? h('span',{className:'finance-row-actions'},
                  h('button',{type:'button',title:'Edit Investment',onClick:()=>{setEditInvestment(r);setInvestmentOpen(true);}},h(PencilLine,{size:15})),
                  h('button',{type:'button',title:'Delete Investment',onClick:()=>removeInvestment(r)},h(Trash2,{size:15})))
              : h('strong',{style:{fontSize:'10px',color:item.locked?'#64748b':'#0f766e'}},item.locked?'LOCKED':'VIEW')));
        })
      : [h('tr',{key:'none'},h('td',{colSpan:5,style:a4CellStyle},'No new Owner investment this month.'))];
    return h('article',{key:`inv-a4-${item.month}`,style:a4ShellStyle},
      a4Header(item,'SCHOOL INVESTMENT · PT1'),
      h('div',{style:{display:'grid',gridTemplateColumns:'repeat(4,1fr)',gap:'8px',margin:'16px 0'}},
        metricBox('Opening',money(item.openingInvestment,item.currency||currency)),
        metricBox('Added',money(item.addedInvestment,item.currency||currency)),
        metricBox('Closing',money(item.closingInvestment,item.currency||currency)),
        metricBox('PT1 P/L',money(item.ownerProfitShare,item.currency||currency))),
      h('div',{style:{display:'grid',gridTemplateColumns:'1fr 1fr',gap:'10px',margin:'4px 0 16px'}},
        h('div',{style:{border:'1px solid #d5a726',borderRadius:'10px',padding:'12px',background:'#fffdf3'}},
          h('strong',{style:{color:'#9a6a00'}},'INVESTMENT'),
          h('p',{style:{margin:'5px 0 0',fontSize:'11px',lineHeight:1.45,color:'#526070'}},'Initial building deposit, renovation, new furniture, computers, CCTV, generator, library/lab setup, vehicle and other setup assets.')),
        h('div',{style:{border:'1px solid #4a7899',borderRadius:'10px',padding:'12px',background:'#f5fbff'}},
          h('strong',{style:{color:'#174e72'}},'DAILY EXPENSE'),
          h('p',{style:{margin:'5px 0 0',fontSize:'11px',lineHeight:1.45,color:'#526070'}},'Monthly rent, electricity, food, fuel, small repairs and normal running costs after the school starts.'))),
      h('h3',{style:{margin:'0 0 8px',fontSize:'16px'}},'Investment Ledger'),
      h('div',{style:{overflow:'auto'}},h('table',{style:{...a4TableStyle,minWidth:'680px'}},
        h('thead',null,h('tr',null,...['Date','Category','Item','Amount','Action'].map(x=>h('th',{key:x,style:{...a4CellStyle,background:'#edf2f7'}},x)))),
        h('tbody',null,...bodyRows))),
      h('div',{style:{display:'flex',justifyContent:'space-between',alignItems:'center',gap:'12px',marginTop:'18px'}},
        h('strong',null,item.locked?'Previous month is permanently read-only.':'Current month updates live. Edit/Delete is available only for current-month Owner investment.'),
        h('button',{className:'finance-btn',onClick:()=>printInvestmentMonth(item)},h(Printer,{size:16}),' Print / PDF')));
  };
  const partnershipA4Page=(item)=>{
    const memberRows=(item.members||[]).map(x=>h('tr',{key:x.partnerId||x.code},
      h('td',{style:a4CellStyle},x.code),
      h('td',{style:a4CellStyle},h('div',{style:{display:'flex',alignItems:'center',gap:'7px'}},x.photoDataUrl?h('img',{src:x.photoDataUrl,style:{width:'30px',height:'30px',borderRadius:'50%',objectFit:'cover'}}):null,h('span',null,x.name))),
      h('td',{style:{...a4CellStyle,textAlign:'right'}},money(x.capital,item.currency||currency)),
      h('td',{style:a4CellStyle},String(x.activeDays||0)),
      h('td',{style:{...a4CellStyle,textAlign:'right'}},n(x.capitalDays).toLocaleString()),
      h('td',{style:a4CellStyle},`${(n(x.ratio)*100).toFixed(2)}%`),
      h('td',{style:{...a4CellStyle,textAlign:'right',fontWeight:800}},money(x.share,item.currency||currency))));
    return h('article',{key:`pt-a4-${item.month}`,style:a4ShellStyle},
      a4Header(item,'PARTNERSHIP MONTHLY LEDGER'),
      h('div',{style:{display:'grid',gridTemplateColumns:'repeat(4,1fr)',gap:'8px',margin:'16px 0'}},
        metricBox('Income',money(item.totalIncome,item.currency||currency)),
        metricBox('Expenses',money(item.totalExpenses,item.currency||currency)),
        metricBox('Net P/L',money(item.net,item.currency||currency)),
        metricBox('Counted Days',String(item.countedDays))),
      h('div',{style:{overflow:'auto'}},h('table',{style:{...a4TableStyle,minWidth:'720px'}},
        h('thead',null,h('tr',null,...['PT','Investor','Capital','Days','Capital-Days','Ratio','P/L'].map(x=>h('th',{key:x,style:{...a4CellStyle,background:'#edf2f7'}},x)))),
        h('tbody',null,...memberRows))),
      h('div',{style:{display:'flex',justifyContent:'space-between',alignItems:'center',marginTop:'18px'}},
        h('strong',null,item.locked?'Month-end snapshot is LOCKED.':'Live P/L changes with Roznamcha through today.'),
        h('button',{className:'finance-btn',onClick:()=>printPartnershipMonth(item)},h(Printer,{size:16}),' Print / PDF')));
  };
  const investmentCurrentA4=investmentA4Items[0]?investmentA4Page(investmentA4Items[0]):null;
  const partnershipCurrentA4=partnershipA4Items[0]?partnershipA4Page(partnershipA4Items[0]):null;
  const investmentA4Stack=h('section',{style:{display:'grid',gap:'24px'}},...investmentA4Items.slice(1).map(investmentA4Page));
  const partnershipA4Stack=h('section',{style:{display:'grid',gap:'24px'}},...partnershipA4Items.slice(1).map(partnershipA4Page));

  const filteredInv=tab==='investment'?investments.rows.filter(r=>(!reportFrom||String(r.date)>=reportFrom)&&(!reportTo||String(r.date)<=reportTo)).sort((a,b)=>String(a.date).localeCompare(String(b.date))):[];
  const printInvestment=()=>{const rows=filteredInv.map((r,i)=>`<tr><td>${i+1}</td><td>${esc(r.date)}</td><td>${esc(r.category)}</td><td>${esc(r.item)}</td><td class="amt">${esc(money(r.amount,currency))}</td></tr>`).join('');const body=`<div class="meta"><div><b>School ID</b><br>${esc(schoolId)}</div><div><b>From</b><br>${esc(reportFrom||'Opening')}</div><div><b>To</b><br>${esc(reportTo||'Today')}</div><div><b>Recovery</b><br>${recoveryPct.toFixed(1)}%</div></div><div class="sec"><h2>SCHOOL STRUCTURE INVESTMENT</h2><table><thead><tr><th>#</th><th>Date</th><th>Category</th><th>Item</th><th class="amt">Amount</th></tr></thead><tbody>${rows}<tr><th colspan="4">TOTAL INVESTMENT</th><th class="amt">${esc(money(filteredInv.reduce((s,r)=>s+n(r.amount),0),currency))}</th></tr></tbody></table></div><div class="summary"><div><span>Total Capital Investment</span><strong>${esc(money(totalInvestment,currency))}</strong></div><div><span>Accumulated Net P/L</span><strong>${esc(money(cumulativeNet,currency))}</strong></div><div><span>Still To Recover</span><strong>${esc(money(remaining,currency))}</strong></div></div>`;printHtml('School Investment Statement',body,school,currency);};
  const investmentTab=tab==='investment'?h(Fragment,null,
    h('section',{className:'finance-action-row'},h('div',null,h('button',{className:'finance-btn primary',disabled:!ownerOnly,onClick:()=>{setEditInvestment(null);setInvestmentOpen(true);}},h(Plus,{size:18}),' Add Investment'),h('button',{className:'finance-btn',onClick:printInvestment},h(Printer,{size:18}),' Print / PDF')),h('div',{className:'finance-date-range'},h('input',{type:'date',value:reportFrom,onChange:e=>setReportFrom(e.target.value)}),h('span',null,'to'),h('input',{type:'date',value:reportTo,onChange:e=>setReportTo(e.target.value)}))),
    h('div',{className:'finance-metric-grid'},h('article',{className:'finance-metric gold'},h(Building2,{size:22}),h('span',null,'Total Investment',h('strong',null,money(totalInvestment,currency)))),h('article',{className:'finance-metric green'},h(TrendingUp,{size:22}),h('span',null,'Accumulated Net P/L',h('strong',null,money(cumulativeNet,currency)))),h('article',{className:'finance-metric blue'},h(CheckCircle2,{size:22}),h('span',null,'Recovered',h('strong',null,money(recovered,currency)))),h('article',{className:'finance-metric red'},h(TrendingDown,{size:22}),h('span',null,'Still To Recover',h('strong',null,money(remaining,currency))))),
    h('section',{className:'finance-recovery'},h('div',null,h('strong',null,`${recoveryPct.toFixed(1)}%`),h('span',null,'Investment Recovery')),h('div',{className:'finance-progress'},h('i',{style:{width:`${recoveryPct}%`}}))),
    investmentOpen?h('section',{className:'finance-form-card'},h('div',{className:'finance-form-head'},h('div',null,h('h2',null,editInvestment?'Edit Investment':'Add School Structure Investment'),h('p',null,'PT1 System Owner only. Use this only for Owner capital/setup assets; Partners buy shares only in Partnership.')),h('button',{onClick:()=>{setInvestmentOpen(false);setEditInvestment(null);}},'×')),h('form',{className:'finance-form-grid',onSubmit:saveInvestment},h('label',null,'Date',h('input',{name:'date',type:'date',min:`${currentMonth}-01`,max:monthEndDate(currentMonth),defaultValue:editInvestment?.date||isoToday(),required:true})),h('label',null,'Category',h('select',{name:'category',defaultValue:editInvestment?.category||INVESTMENT_CATEGORIES[0]},...INVESTMENT_CATEGORIES.map(x=>h('option',{key:x},x)))),h('label',{className:'wide'},'Investment Item',h('input',{name:'item',defaultValue:editInvestment?.item||'',placeholder:'e.g. 20 Student Desks',required:true})),h('label',null,'Amount',h('input',{name:'amount',type:'number',min:'0.01',step:'0.01',defaultValue:editInvestment?.amount||'',required:true})),h('label',null,'Payment',h('input',{name:'paymentMethod',defaultValue:editInvestment?.paymentMethod||'Cash'})),h('label',null,'Supplier',h('input',{name:'supplier',defaultValue:editInvestment?.supplier||''})),h('label',{className:'wide'},'Remarks',h('input',{name:'remarks',defaultValue:editInvestment?.remarks||''})),h('button',{className:'finance-btn primary wide'},h(Save,{size:17}),editInvestment?' Update Investment':' Save Investment'))):null,
    investmentCurrentA4,
    investmentA4Stack
  ):null;

  const ownerLifetime=partnerMonthly.reduce((sum,m)=>sum+n(m.ownerShare),0);
  const latestAllocation=partnerMonthlyMap.get(currentMonth) || partnerMonthly.at(-1) || {ownerCapital:ownerInvestment,externalCapital:otherPartnerCapital,totalCapital:totalActiveCapital,ownerShare:0,ownerActiveDays:0,ownerRatio:0,shares:[]};
  const currentExternalCapital=(p)=>partnerCapitalOnDate(p,isoToday());
  const printPartners=()=>{
    const capitalRows=[`<tr><td>PT1</td><td>${esc(ownerName)}</td><td>Owner</td><td>Active</td><td class="amt">${esc(money(ownerInvestment,currency))}</td><td>Calculated from School Structure Investment</td></tr>`]
      .concat(externalPartners.map((p,i)=>`<tr><td>${esc(partnerDisplayCode(p,i))}</td><td>${esc(p.name)}</td><td>${esc(p.joinDate)}</td><td>${esc(p.status||'Active')}</td><td class="amt">${esc(money(currentExternalCapital(p),currency))}</td><td>Capital × Active Days allocation</td></tr>`)).join('');
    const profitRows=partnerMonthly.slice().reverse().map(m=>`<tr><td>${esc(m.label)}</td><td class="amt">${esc(money(m.net,currency))}</td><td>${esc(ownerName)}: ${esc(money(m.ownerShare,currency))}<br>${m.shares.map(s=>`${esc(s.partner.name)}: ${esc(money(s.share,currency))}`).join('<br>')}</td></tr>`).join('');
    const body=`<div class="meta"><div><b>Owner Investment</b><br>${esc(money(ownerInvestment,currency))}</div><div><b>Other Partner Capital</b><br>${esc(money(otherPartnerCapital,currency))}</div><div><b>Allocation Basis</b><br>Capital × Active Days</div><div><b>School</b><br>${esc(schoolId)}</div></div><div class="sec"><h2>OWNER / PARTNERS CAPITAL</h2><table><thead><tr><th>#</th><th>Investor</th><th>Join / Role</th><th>Status</th><th>Current Investment</th><th>Basis</th></tr></thead><tbody>${capitalRows}</tbody></table></div><div class="sec"><h2>MONTHLY PROFIT / LOSS DISTRIBUTION</h2><table><thead><tr><th>Month</th><th>School Net P/L</th><th>Investment-Based Distribution</th></tr></thead><tbody>${profitRows}</tbody></table></div>`;
    printHtml('Partnership Profit Ledger',body,school,currency);
  };
  const ownerCard=h('article',{key:'owner-auto',className:'finance-partner-card owner-auto'},
    h('header',null,h('div',{style:{display:'flex',gap:'10px',alignItems:'center'}},ownerProfilePhoto(session)?h('img',{src:ownerProfilePhoto(session),alt:'PT1',style:{width:'48px',height:'48px',objectFit:'cover',borderRadius:'50%',border:'2px solid #f0b429'}}):null,h('div',null,h('span',null,'PT1 · SYSTEM OWNER'),h('h3',null,ownerName)))),
    h('p',null,'Owner investment is calculated directly from School Structure Investment.'),
    h('div',{className:'finance-partner-numbers'},
      h('span',null,'Owner Investment',h('strong',null,money(ownerInvestment,currency))),
      h('span',null,'P/L Allocated',h('strong',null,money(ownerLifetime,currency))),
      h('span',null,'Other Partner Capital',h('strong',null,money(otherPartnerCapital,currency))),
      h('span',null,'Owner Ledger Value',h('strong',null,money(ownerInvestment+ownerLifetime,currency))),
      h('span',null,'Live Active Days',h('strong',null,String(latestAllocation.ownerActiveDays||0))),
      h('span',null,'Live Profit Ratio',h('strong',null,`${(n(latestAllocation.ownerRatio)*100).toFixed(2)}%`)),
      h('span',null,'Live P/L',h('strong',null,money(latestAllocation.ownerShare,currency)))
    ));
  const partnerCards = externalPartners
    .slice()
    .sort((a,b)=>String(a.joinDate || '').localeCompare(String(b.joinDate || '')))
    .map((p)=>{
      const lifetime=partnerMonthly.reduce((sum,m)=>sum+n(m.shares.find(x=>x.partner.id===p.id)?.share),0);
      const currentCapital=currentExternalCapital(p);
      const live=partnerMonthlyMap.get(currentMonth)?.shares.find(x=>x.partner.id===p.id) || {activeDays:0,capitalDays:0,ratio:0,share:0};
      const closing=n(p.capital)+n(p.additionalCapital)+lifetime-n(p.withdrawals)-n(p.settlementAmount);
      const actions=canManage
        ? h('footer',null,
            h('button',{type:'button',onClick:()=>{setEditPartner(p);setPartnerOpen(true);}},h(PencilLine,{size:15}),' Edit / Leave'),
            ownerOnly?h('button',{type:'button',onClick:()=>removePartner(p)},h(Trash2,{size:15}),' Delete'):null)
        : null;
      return h('article',{key:p.id,className:`finance-partner-card ${String(p.status||'Active').toLowerCase()==='left'?'left':''}`},
        h('header',null,h('div',{style:{display:'flex',gap:'10px',alignItems:'center'}},p.photoDataUrl?h('img',{src:p.photoDataUrl,alt:partnerDisplayCode(p,externalPartners.findIndex(x=>x.id===p.id)),style:{width:'48px',height:'48px',objectFit:'cover',borderRadius:'50%',border:'2px solid #9b7cff'}}):null,h('div',null,h('span',null,partnerDisplayCode(p,externalPartners.findIndex(x=>x.id===p.id))),h('h3',null,p.name)))),
        h('p',null,`Join: ${p.joinDate||'—'}${p.exitDate?` · Exit: ${p.exitDate}`:''}`),
        h('div',{className:'finance-partner-numbers'},
          h('span',null,'Current Investment',h('strong',null,money(currentCapital,currency))),
          h('span',null,'P/L Allocated',h('strong',null,money(lifetime,currency))),
          h('span',null,'Capital Withdrawn / Settled',h('strong',null,money(n(p.withdrawals)+n(p.settlementAmount),currency))),
          h('span',null,'Ledger Balance',h('strong',null,money(closing,currency))),
          h('span',null,'Live Active Days',h('strong',null,String(live.activeDays||0))),
          h('span',null,'Live Profit Ratio',h('strong',null,`${(n(live.ratio)*100).toFixed(2)}%`)),
          h('span',null,'Live P/L',h('strong',null,money(live.share,currency)))),
        actions);
    });
  const partnerHeadCells = [h('th',{key:'owner'},ownerName),...externalPartners.map((p)=>h('th',{key:p.id},p.name))];
  const partnerLedgerRows = partnerMonthly.slice().reverse().map((m)=>{
    const locked=savedPartnershipMap.get(m.month);
    const ownerValue=locked?.members?.find(x=>x.code==='PT1')?.share ?? m.ownerShare;
    const cells=[h('td',{key:'owner',className:'money'},money(ownerValue,currency)),...externalPartners.map((p)=>{const code=partnerDisplayCode(p,externalPartners.findIndex(x=>x.id===p.id));const val=locked?.members?.find(x=>x.code===code)?.share ?? m.shares.find(x=>x.partner.id===p.id)?.share ?? 0;return h('td',{key:p.id,className:'money'},money(val,currency));})];
    return h('tr',{key:m.month},h('td',null,`${m.label}${m.month<currentMonth?' · LOCKED':' · LIVE'}`),h('td',{className:'money'},money(locked?.net ?? m.net,currency)),...cells);
  });
  const partnershipTab=tab==='partnership'?h(Fragment,null,
    h('section',{className:'finance-action-row'},
      h('div',null,
        h('button',{className:'finance-btn primary',disabled:!canManage,onClick:()=>{setEditPartner(null);setPartnerOpen(true);}},h(Plus,{size:18}),' Add Partner'),
        h('button',{className:'finance-btn',onClick:printPartners},h(Printer,{size:18}),' Print / PDF')),
      h('div',{className:'finance-share-check ok'},
        h('strong',null,'AUTO'),h('span',null,'Profit/Loss follows Capital × Active Days'))),
    h('div',{className:'finance-metric-grid'},
      h('article',{className:'finance-metric gold'},h(Building2,{size:22}),h('span',null,'Owner Investment',h('strong',null,money(ownerInvestment,currency)))),
      h('article',{className:'finance-metric purple'},h(Users,{size:22}),h('span',null,'Active Investors',h('strong',null,String(activePartners.length+1)))),
      h('article',{className:'finance-metric green'},h(TrendingUp,{size:22}),h('span',null,'Latest Monthly P/L',h('strong',null,money(monthly.at(-1)?.net||0,currency)))),
      h('article',{className:'finance-metric blue'},h(WalletCards,{size:22}),h('span',null,'Other Partner Capital',h('strong',null,money(otherPartnerCapital,currency))))),
    partnerOpen
      ? h('section',{className:'finance-form-card'},
          h('div',{className:'finance-form-head'},
            h('div',null,h('h2',null,editPartner?'Edit Partner':'Add Partner / Investor'),h('p',null,'PT1 is the Owner. PT2, PT3… buy shares here. Profit/Loss starts from the exact investment date and is calculated live by Capital × Active Days.')),
            h('button',{type:'button',onClick:()=>{setPartnerOpen(false);setEditPartner(null);}},'×')),
          h('form',{className:'finance-form-grid',onSubmit:savePartner},
            h('label',null,'Partner Name',h('input',{name:'name',defaultValue:editPartner?.name||'',required:true})),
            h('label',null,'Partner ID',h('input',{value:editPartner?partnerDisplayCode(editPartner,externalPartners.findIndex(p=>p.id===editPartner.id)):nextPartnerCode(externalPartners),readOnly:true})),
            h('label',null,'Partner Photo',h('input',{name:'photo',type:'file',accept:'image/*'})),
            h('label',null,'Join Date',h('input',{name:'joinDate',type:'date',min:editPartner&&dateLocked(editPartner.joinDate)?undefined:`${currentMonth}-01`,max:editPartner&&dateLocked(editPartner.joinDate)?undefined:monthEndDate(currentMonth),defaultValue:editPartner?.joinDate||isoToday(),required:true})),
            h('label',null,'Initial Investment',h('input',{name:'capital',type:'number',min:'0',step:'0.01',defaultValue:editPartner?.capital||0})),
            h('label',null,'Additional Investment',h('input',{name:'additionalCapital',type:'number',min:'0',step:'0.01',defaultValue:editPartner?.additionalCapital||0})),
            h('label',null,'Additional Investment Date',h('input',{name:'additionalCapitalDate',type:'date',defaultValue:editPartner?.additionalCapitalDate||''})),
            h('label',null,'Capital Withdrawn',h('input',{name:'withdrawals',type:'number',min:'0',step:'0.01',defaultValue:editPartner?.withdrawals||0})),
            h('label',null,'Withdrawal Date',h('input',{name:'withdrawalDate',type:'date',defaultValue:editPartner?.withdrawalDate||''})),
            h('label',null,'Status',h('select',{name:'status',defaultValue:editPartner?.status||'Active'},h('option',null,'Active'),h('option',null,'Left'))),
            h('label',null,'Exit Date',h('input',{name:'exitDate',type:'date',defaultValue:editPartner?.exitDate||''})),
            h('label',null,'Settlement Amount',h('input',{name:'settlementAmount',type:'number',min:'0',step:'0.01',defaultValue:editPartner?.settlementAmount||0})),
            h('label',{className:'wide'},'Remarks',h('input',{name:'remarks',defaultValue:editPartner?.remarks||''})),
            h('button',{className:'finance-btn primary wide',type:'submit'},h(Save,{size:17}),editPartner?' Update Partner':' Save Partner')))
      : null,
    legacyOwnerRows.length
      ? h('div',{className:'finance-warning'},'Old manual Owner partner record is ignored. Owner investment now comes automatically from School Structure Investment, so it is not counted twice.')
      : null,
    h('section',{className:'finance-investment-rule'},
      h('article',null,h('strong',null,'OWNER CAPITAL'),h('p',null,'Owner Investment = total School Structure Investment. If there is no other investor, the Owner receives the full school Profit/Loss.')),
      h('article',null,h('strong',null,'AUTOMATIC ALLOCATION'),h('p',null,'Every month Profit/Loss is divided by Capital × Active Days. A Partner starts earning from the exact date the share payment becomes active. Equal capital means equal allocation; smaller capital receives a proportionally smaller allocation.'))),
    h('section',{className:'finance-partner-grid'},ownerCard,...partnerCards),
    h('section',{className:'finance-table-card'},
      h('h2',null,'Monthly Partnership Profit / Loss Ledger'),
      h('div',{className:'finance-table-wrap'},
        h('table',null,
          h('thead',null,h('tr',null,h('th',null,'Month'),h('th',null,'School Net P/L'),...partnerHeadCells)),
          h('tbody',null,...partnerLedgerRows)))),
    partnershipCurrentA4,
    partnershipA4Stack
  ):null;

  const coreLoading=entries.loading || feeLedgers.loading || payroll.loading;
  if(coreLoading) return h('section',{className:'finance-center finance-loading'},schoolHead,tabHeader,h('div',{className:'finance-loading-card'},h(RefreshCw,{size:22}),h('strong',null,'Loading Finance Ledger…'),h('span',null,'Fees and paid payroll are being linked for this campus.')));

  return h('div',{className:'finance-center'},schoolHead,tabHeader,message?h('div',{className:'finance-message'},message):null,tab==='roznamcha'?roznamcha:tab==='investment'?investmentTab:partnershipTab);
}
