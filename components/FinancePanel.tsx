"use client";

import { useCallback,useEffect,useMemo,useState } from "react";
import { Wallet,RefreshCw,ArrowDownLeft,ArrowUpRight,BookOpen,Store } from "lucide-react";
import { supabase } from "../lib/supabase";
import "./finance.css";

type FinanceRole="admin"|"merchant"|"courier";
type Line={id:string;journal_id:string;account_code:string;courier_id:string|null;store_id:string|null;order_id:string|null;debit_sar:string|number;credit_sar:string|number;created_at:string;financial_journals?:{journal_number:string;description:string;source_type:string;status:string;created_at:string}|null};
type StoreOption={id:string;name:string};
type Settlement={id:string;store_id:string;amount_sar:string|number;method:string;reference:string|null;receipt_number:string;created_at:string;stores?:{name:string}|null};
type CourierSettlement={id:string;courier_id:string;amount_sar:string|number;method:string;reference:string|null;created_at:string};
const money=(cents:bigint)=>{const negative=cents<0n;const value=negative?-cents:cents;return (negative?"-":"")+(value/100n).toString()+"."+(value%100n).toString().padStart(2,"0")+" ر.س";};
const toCents=(value:string|number)=>{const [whole,fraction=""]=String(value??"0").split(".");return BigInt(whole||"0")*100n+BigInt((fraction+"00").slice(0,2));};

export default function FinancePanel({role,storeId,canSettle=false}: {role:FinanceRole;storeId?:string;canSettle?:boolean}) {
 const [user,setUser]=useState<any>(null);
 const [stores,setStores]=useState<StoreOption[]>([]);
 const [selectedStore,setSelectedStore]=useState(storeId||"");
 const [lines,setLines]=useState<Line[]>([]);
 const [settlements,setSettlements]=useState<Settlement[]>([]);
 const [courierSettlements,setCourierSettlements]=useState<CourierSettlement[]>([]);
 const [settlementStore,setSettlementStore]=useState("");
 const [settlementAmount,setSettlementAmount]=useState("");
 const [settlementMethod,setSettlementMethod]=useState("bank_transfer");
 const [settlementReference,setSettlementReference]=useState("");
 const [savingSettlement,setSavingSettlement]=useState(false);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");

 const load=useCallback(async()=>{
  if(!supabase||!user){setLoading(false);return;}
  setLoading(true);setError("");
  let storeOptions:StoreOption[]=[];
  if(role==="merchant"&&!storeId){
   const result=await supabase.from("stores").select("id,name").eq("owner_id",user.id).order("name");
   if(result.error){setError(result.error.message);setLoading(false);return;}
   storeOptions=(result.data||[]) as StoreOption[];setStores(storeOptions);
   if(!selectedStore&&storeOptions[0])setSelectedStore(storeOptions[0].id);
  }else if(role==="admin"){
   const result=await supabase.from("stores").select("id,name").order("name");
   if(result.error){setError(result.error.message);setLoading(false);return;}
   storeOptions=(result.data||[]) as StoreOption[];setStores(storeOptions);
   if(!settlementStore&&storeOptions[0])setSettlementStore(storeOptions[0].id);
  }
  let query=supabase.from("financial_journal_lines")
   .select("id,journal_id,account_code,courier_id,store_id,order_id,debit_sar,credit_sar,created_at,financial_journals!inner(journal_number,description,source_type,status,created_at)")
   .eq("financial_journals.status","posted").order("created_at",{ascending:false}).limit(300);
  if(role==="courier")query=query.eq("courier_id",user.id);
  if(role==="merchant")query=query.eq("store_id",storeId||selectedStore||storeOptions[0]?.id||"00000000-0000-0000-0000-000000000000");
  const [ledgerResult,merchantResult,courierResult]=await Promise.all([
   query,
   supabase.from("merchant_settlements").select("id,store_id,amount_sar,method,reference,receipt_number,created_at,stores(name)").order("created_at",{ascending:false}).limit(100),
   supabase.from("courier_settlements").select("id,courier_id,amount_sar,method,reference,created_at").order("created_at",{ascending:false}).limit(100)
  ]);
  if(ledgerResult.error)setError(ledgerResult.error.message);else setLines((ledgerResult.data||[]) as unknown as Line[]);
  if(merchantResult.error)setError(merchantResult.error.message);else setSettlements((merchantResult.data||[]) as unknown as Settlement[]);
  if(courierResult.error)setError(courierResult.error.message);else setCourierSettlements((courierResult.data||[]) as CourierSettlement[]);
  setLoading(false);
 },[role,user,storeId,selectedStore,settlementStore]);

 useEffect(()=>{
  if(!supabase)return;
  supabase.auth.getUser().then(({data})=>setUser(data.user||null));
  const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>setUser(session?.user||null));
  return()=>subscription.unsubscribe();
 },[]);
 useEffect(()=>{if(user)void load();},[user,load]);
 useEffect(()=>{
  const client=supabase;if(!client||!user)return;
  const channel=client.channel("finance-"+role+"-"+user.id)
   .on("postgres_changes",{event:"*",schema:"public",table:"financial_journal_lines"},()=>void load())
   .on("postgres_changes",{event:"*",schema:"public",table:"merchant_settlements"},()=>void load())
   .on("postgres_changes",{event:"*",schema:"public",table:"courier_settlements"},()=>void load()).subscribe();
  return()=>{void client.removeChannel(channel);};
 },[user,role,load]);

 const totals=useMemo(()=>lines.reduce((acc,line)=>({debit:acc.debit+toCents(line.debit_sar),credit:acc.credit+toCents(line.credit_sar)}),{debit:0n,credit:0n}),[lines]);
 const net=totals.credit-totals.debit;
 async function recordMerchantSettlement(){
  if(!supabase||!settlementStore||!/^\d+(?:\.\d{1,2})?$/.test(settlementAmount)||Number(settlementAmount)<=0)return;
  setSavingSettlement(true);setError("");
  const {error:rpcError}=await supabase.rpc("admin_record_merchant_settlement",{p_store_id:settlementStore,p_amount_sar:settlementAmount,p_method:settlementMethod,p_reference:settlementReference.trim()||null});
  setSavingSettlement(false);
  if(rpcError)setError(rpcError.message);else{setSettlementAmount("");setSettlementReference("");await load();}
 }

 const title=role==="admin"?"دفتر الأستاذ العام":role==="merchant"?"المالية والتسوية — المنشأة":"المحفظة المالية — المندوب";
 return <section className="finance-panel" id="finance" dir="rtl">
  <div className="finance-head"><div><span>ZOOL - FOOD · FINANCE</span><h2><Wallet size={20}/>{title}</h2><p>حركات مالية مسجلة بدفتر أستاذ مزدوج القيد وبقيم عشرية دقيقة</p></div><button onClick={()=>void load()} disabled={loading}><RefreshCw size={15}/> تحديث</button></div>
  {role==="merchant"&&!storeId&&stores.length>1&&<label className="finance-store-select"><Store size={15}/><select value={selectedStore} onChange={event=>setSelectedStore(event.target.value)}>{stores.map(store=><option key={store.id} value={store.id}>{store.name}</option>)}</select></label>}
  <div className="finance-summary">
   <article><small><ArrowDownLeft size={14}/> إجمالي المدين</small><b>{money(totals.debit)}</b></article>
   <article><small><ArrowUpRight size={14}/> إجمالي الدائن</small><b>{money(totals.credit)}</b></article>
   <article><small><BookOpen size={14}/> صافي الحركة (دائن − مدين)</small><b className={net>=0n?"positive":"negative"}>{money(net)}</b></article>
  </div>
  {error&&<div className="finance-error">{error}</div>}
  <div className="finance-ledger-head"><b>سجل القيود المرحّلة</b><small>{lines.length} قيد ظاهر · آخر 300 حركة</small></div>
  {loading?<p className="finance-empty">جارٍ تحميل السجل المالي...</p>:lines.length===0?<p className="finance-empty">لا توجد قيود مالية مسجلة لهذا الحساب حتى الآن.</p>:<div className="finance-table-wrap"><table className="finance-table"><thead><tr><th>القيد</th><th>البيان</th><th>الحساب</th><th>مدين</th><th>دائن</th><th>التاريخ</th></tr></thead><tbody>{lines.map(line=><tr key={line.id}><td>{line.financial_journals?.journal_number||line.journal_id.slice(0,8)}</td><td>{line.financial_journals?.description||line.financial_journals?.source_type||"قيد مالي"}</td><td>{line.account_code}</td><td>{money(toCents(line.debit_sar))}</td><td>{money(toCents(line.credit_sar))}</td><td>{new Date(line.created_at).toLocaleDateString("ar-SA")}</td></tr>)}</tbody></table></div>}
  {role==="admin"&&canSettle&&<section className="merchant-settlement-box"><h3>صرف مستحقات متجر</h3><p>يسجل النظام التسوية ويولّد قيداً مزدوجاً متوازناً في دفتر الأستاذ.</p><div><select value={settlementStore} onChange={event=>setSettlementStore(event.target.value)}><option value="">اختر المتجر</option>{stores.map(store=><option key={store.id} value={store.id}>{store.name}</option>)}</select><input value={settlementAmount} onChange={event=>setSettlementAmount(event.target.value)} inputMode="decimal" placeholder="المبلغ بالريال (مثال 125.50)"/><select value={settlementMethod} onChange={event=>setSettlementMethod(event.target.value)}><option value="bank_transfer">تحويل بنكي</option><option value="cash_office">نقداً بالمكتب</option><option value="wallet_offset">مقاصة المحفظة</option></select><input value={settlementReference} onChange={event=>setSettlementReference(event.target.value)} placeholder="مرجع التحويل / الإيصال (اختياري)"/><button onClick={()=>void recordMerchantSettlement()} disabled={savingSettlement||!settlementStore||!/^\d+(?:\.\d{1,2})?$/.test(settlementAmount)||Number(settlementAmount)<=0}>{savingSettlement?"جارٍ تسجيل التسوية...":"تسجيل وصرف المستحقات"}</button></div></section>}
  {settlements.length>0&&<section className="merchant-settlement-list"><h3>سجل تسويات المنشآت</h3>{settlements.map(settlement=><article key={settlement.id}><b>{settlement.stores?.name||"متجر"}</b><span>{settlement.receipt_number} · {settlement.method==="bank_transfer"?"تحويل بنكي":settlement.method==="cash_office"?"نقداً بالمكتب":"مقاصة المحفظة"}</span><strong>{Number(settlement.amount_sar).toFixed(2)} ر.س</strong><small>{new Date(settlement.created_at).toLocaleString("ar-SA")} · {settlement.reference||"بدون مرجع"}</small></article>)}</section>}
  {role==="courier"&&courierSettlements.length>0&&<section className="merchant-settlement-list"><h3>سجل تسويات المحفظة</h3>{courierSettlements.map(settlement=><article key={settlement.id}><b>{settlement.method==="bank_transfer"?"تحويل بنكي":settlement.method==="cash_office"?"تسوية نقدية":"مقاصة المحفظة"}</b><span>{settlement.reference||"بدون مرجع"}</span><strong>{Number(settlement.amount_sar).toFixed(2)} ر.س</strong><small>{new Date(settlement.created_at).toLocaleString("ar-SA")}</small></article>)}</section>}
  <p className="finance-note"><span aria-hidden="true">🔒</span> تظهر هنا القيود المسموح بها لهذا الحساب فقط. لا تتوفر بيانات الحسابات العامة أو أرصدة الأطراف الأخرى إلا لموظفي الإدارة المخولين.</p>
 </section>;
}
