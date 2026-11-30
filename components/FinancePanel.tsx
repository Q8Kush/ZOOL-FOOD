"use client";

import { useCallback,useEffect,useMemo,useState } from "react";
import { Wallet,RefreshCw,ArrowDownLeft,ArrowUpRight,BookOpen,Store,Truck } from "lucide-react";
import { supabase } from "../lib/supabase";
import "./finance.css";

type FinanceRole="admin"|"merchant"|"courier";
type Line={id:string;journal_id:string;account_code:string;courier_id:string|null;store_id:string|null;order_id:string|null;debit_sar:string|number;credit_sar:string|number;created_at:string;financial_journals?:{journal_number:string;description:string;source_type:string;status:string;created_at:string}|null};
type StoreOption={id:string;name:string};
const money=(cents:bigint)=>{const neg=cents<0n;const n=neg?-cents:cents;return (neg?"-":"")+(n/100n).toString()+"."+(n%100n).toString().padStart(2,"0")+" ر.س";};
const toCents=(v:string|number)=>{const s=String(v??"0");const [whole,frac=""]=s.split(".");return BigInt(whole||"0")*100n+BigInt((frac+"00").slice(0,2));};

export default function FinancePanel({role,storeId}: {role:FinanceRole;storeId?:string}) {
 const [user,setUser]=useState<any>(null);
 const [stores,setStores]=useState<StoreOption[]>([]);
 const [selectedStore,setSelectedStore]=useState(storeId||"");
 const [lines,setLines]=useState<Line[]>([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const load=useCallback(async()=>{
  if(!supabase||!user){setLoading(false);return;}
  setLoading(true);setError("");
  if(role==="merchant"&&!storeId){
   const s=await supabase.from("stores").select("id,name").eq("owner_id",user.id).order("name");
   if(s.error){setError(s.error.message);setLoading(false);return;}
   setStores((s.data||[]) as StoreOption[]);
   if(!selectedStore&&s.data?.[0])setSelectedStore(s.data[0].id);
  }
  let q=supabase.from("financial_journal_lines").select("id,journal_id,account_code,courier_id,store_id,order_id,debit_sar,credit_sar,created_at,financial_journals!inner(journal_number,description,source_type,status,created_at)").eq("financial_journals.status","posted").order("created_at",{ascending:false}).limit(300);
  if(role==="courier")q=q.eq("courier_id",user.id);
  if(role==="merchant")q=q.eq("store_id",storeId||selectedStore||"00000000-0000-0000-0000-000000000000");
  const r=await q;
  if(r.error)setError(r.error.message);else setLines((r.data||[]) as unknown as Line[]);
  setLoading(false);
 },[role,user,storeId,selectedStore]);
 useEffect(()=>{if(!supabase)return;supabase.auth.getUser().then(({data})=>setUser(data.user||null));const {data:{subscription}}=supabase.auth.onAuthStateChange((_e,s)=>setUser(s?.user||null));return()=>subscription.unsubscribe();},[]);
 useEffect(()=>{if(user)void load();},[user,load]);
 useEffect(()=>{if(!supabase||!user)return;const channel=supabase.channel("finance-"+role+"-"+user.id).on("postgres_changes",{event:"*",schema:"public",table:"financial_journal_lines"},()=>void load()).subscribe();return()=>{void supabase.removeChannel(channel)};},[user,role,load]);
 const totals=useMemo(()=>lines.reduce((a,l)=>({debit:a.debit+toCents(l.debit_sar),credit:a.credit+toCents(l.credit_sar)}),{debit:0n,credit:0n}),[lines]);
 const net=totals.credit-totals.debit;
 const title=role==="admin"?"دفتر الأستاذ العام":role==="merchant"?"المالية والتسوية — المنشأة":"المحفظة المالية — المندوب";
 return <section className="finance-panel" id="finance" dir="rtl">
  <div className="finance-head"><div><span>ZOOL - FOOD · FINANCE</span><h2><Wallet size={20}/>{title}</h2><p>حركات مالية مسجلة بدفتر أستاذ مزدوج القيد وبقيم عشرية دقيقة</p></div><button onClick={()=>void load()} disabled={loading}><RefreshCw size={15}/> تحديث</button></div>
  {role==="merchant"&&!storeId&&stores.length>1&&<label className="finance-store-select"><Store size={15}/><select value={selectedStore} onChange={e=>setSelectedStore(e.target.value)}>{stores.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
  <div className="finance-summary">
   <article><small><ArrowDownLeft size={14}/> إجمالي المدين</small><b>{money(totals.debit)}</b></article>
   <article><small><ArrowUpRight size={14}/> إجمالي الدائن</small><b>{money(totals.credit)}</b></article>
   <article><small><BookOpen size={14}/> صافي الحركة (دائن − مدين)</small><b className={net>=0n?"positive":"negative"}>{money(net)}</b></article>
  </div>
  {error&&<div className="finance-error">{error}</div>}
  <div className="finance-ledger-head"><b>سجل القيود المرحّلة</b><small>{lines.length} قيد ظاهر · آخر 300 حركة</small></div>
  {loading?<p className="finance-empty">جارٍ تحميل السجل المالي...</p>:lines.length===0?<p className="finance-empty">لا توجد قيود مالية مسجلة لهذا الحساب حتى الآن.</p>:<div className="finance-table-wrap"><table className="finance-table"><thead><tr><th>القيد</th><th>البيان</th><th>الحساب</th><th>مدين</th><th>دائن</th><th>التاريخ</th></tr></thead><tbody>{lines.map(l=><tr key={l.id}><td>{l.financial_journals?.journal_number||l.journal_id.slice(0,8)}</td><td>{l.financial_journals?.description||l.financial_journals?.source_type||"قيد مالي"}</td><td>{l.account_code}</td><td>{money(toCents(l.debit_sar))}</td><td>{money(toCents(l.credit_sar))}</td><td>{new Date(l.created_at).toLocaleDateString("ar-SA")}</td></tr>)}</tbody></table></div>}
  <p className="finance-note"><ShieldCheckIcon/> تظهر هنا القيود المسموح بها لهذا الحساب فقط. لا تتوفر بيانات الحسابات العامة أو أرصدة الأطراف الأخرى إلا لموظفي الإدارة المخولين.</p>
 </section>;
}
function ShieldCheckIcon(){return <span aria-hidden="true">🔒</span>}
