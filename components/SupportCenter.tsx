"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Headset, Send, X, MessageCircle, Archive, ArrowUpRight, RefreshCw, ShieldCheck, Clock3 } from "lucide-react";
import { supabase } from "../lib/supabase";
import "./support.css";

type UserRole = "customer" | "courier" | "merchant" | "admin";
type Ticket = {
  id: string; ticket_number: number; requester_id: string; requester_role: string;
  subject: string; category: string; priority: string; status: string;
  assigned_department: string | null; assigned_staff_id: string | null; created_at: string;
  resolution_note?: string | null;
};
type Message = { id: string; ticket_id: string; sender_id: string; body: string; created_at: string };
type Department = { code: string; name_ar: string; staff_title_ar: string; sort_order: number };
type ShiftSlot = {id:string;department_code:string;shift_code:string;shift_name_ar:string;starts_at:string;ends_at:string;assigned_staff_id:string|null};
type StaffMember = {user_id:string;display_name:string;is_active:boolean};
const roleLabels: Record<UserRole,string> = { customer:"عميل",courier:"مندوب",merchant:"تاجر",admin:"إدارة" };
const statusLabels: Record<string,string> = { open:"جديد",assigned:"تم التوجيه",in_progress:"قيد المعالجة",resolved:"تم الحل",closed:"مغلق",archived:"مؤرشف" };
const categories = [
  {id:"general",label:"استفسار عام"},
  {id:"order",label:"مشكلة في طلب"},
  {id:"dispute",label:"شكوى أو نزاع"},
  {id:"finance",label:"دفعة أو تسوية مالية"},
  {id:"merchant",label:"دعم متجر"},
  {id:"courier",label:"دعم توصيل"},
  {id:"pharmacy",label:"طلب صيدلية حساس"}
];

export default function SupportCenter({ role, mode="widget" }: { role: UserRole; mode?: "widget"|"office" }) {
  const [user,setUser]=useState<any>(null);
  const [open,setOpen]=useState(mode==="office");
  const [ticket,setTicket]=useState<Ticket|null>(null);
  const [tickets,setTickets]=useState<Ticket[]>([]);
  const [messages,setMessages]=useState<Message[]>([]);
  const [departments,setDepartments]=useState<Department[]>([]);
  const [shiftSlots,setShiftSlots]=useState<ShiftSlot[]>([]);
  const [staffMembers,setStaffMembers]=useState<StaffMember[]>([]);
  const [selectedId,setSelectedId]=useState("");
  const [subject,setSubject]=useState("");
  const [category,setCategory]=useState("general");
  const [priority,setPriority]=useState("normal");
  const [draft,setDraft]=useState("");
  const [routeDepartment,setRouteDepartment]=useState("triage");\n  const [routeStaffId,setRouteStaffId]=useState("");
  const [archiveNote,setArchiveNote]=useState("");
  const [view,setView]=useState<"active"|"archive">("active");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");

  const loadUser = useCallback(async()=>{
    if(!supabase)return;
    const {data}=await supabase.auth.getUser();
    setUser(data.user||null);
  },[]);

  const loadRequesterTicket = useCallback(async()=>{
    if(!supabase||!user)return;
    const {data,error:e}=await supabase.from("support_tickets").select("*")
      .eq("requester_id",user.id).in("status",["open","assigned","in_progress","resolved"])
      .order("created_at",{ascending:false}).limit(1).maybeSingle();
    if(e){setError(e.message);return;}
    setTicket(data as Ticket|null);
    if(data){const m=await supabase.from("support_messages").select("id,ticket_id,sender_id,body,created_at").eq("ticket_id",data.id).order("created_at");if(!m.error)setMessages((m.data||[]) as Message[]);}
    else{setMessages([]);setDraft("");setSubject("");setCategory("general");setPriority("normal");}
  },[user]);

  const loadOffice = useCallback(async()=>{
    if(!supabase||role!=="admin")return;
    setBusy(true);setError("");
    const [t,d,s,m]=await Promise.all([
      supabase.from("support_tickets").select("*").order("created_at",{ascending:false}).limit(200),
      supabase.from("support_departments").select("code,name_ar,staff_title_ar,sort_order").eq("is_active",true).order("sort_order"),
      supabase.from("support_shift_slots").select("id,department_code,shift_code,shift_name_ar,starts_at,ends_at,assigned_staff_id").eq("is_active",true).order("starts_at"),
      supabase.from("admin_staff").select("user_id,display_name,is_active").eq("is_active",true).order("display_name")
    ]);
    if(t.error)setError(t.error.message);else setTickets((t.data||[]) as Ticket[]);
    if(d.error)setError(d.error.message);else setDepartments((d.data||[]) as Department[]);
    if(s.error)setError(s.error.message);else setShiftSlots((s.data||[]) as ShiftSlot[]);
    if(m.error)setError(m.error.message);else setStaffMembers((m.data||[]) as StaffMember[]);
    setBusy(false);
  },[role]);

  const loadMessages = useCallback(async(id:string)=>{
    if(!supabase||!id)return;
    const {data,error:e}=await supabase.from("support_messages").select("id,ticket_id,sender_id,body,created_at").eq("ticket_id",id).order("created_at");
    if(e)setError(e.message);else setMessages((data||[]) as Message[]);
  },[]);

  useEffect(()=>{void loadUser();},[loadUser]);
  useEffect(()=>{if(!supabase||!user)return;supabase.from("support_departments").select("code,name_ar,staff_title_ar,sort_order").eq("is_active",true).order("sort_order").then(({data,error:e})=>{if(!e)setDepartments((data||[]) as Department[]);});},[user]);
  useEffect(()=>{if(user&&mode==="widget")void loadRequesterTicket();},[user,mode,loadRequesterTicket]);
  useEffect(()=>{if(user&&mode==="office")void loadOffice();},[user,mode,loadOffice]);
  useEffect(()=>{
    const client=supabase;if(!client||!user)return;
    const channel=client.channel("support-"+mode+"-"+user.id)
      .on("postgres_changes",{event:"*",schema:"public",table:"support_tickets",...(mode==="widget"?{filter:"requester_id=eq."+user.id}:{})},()=>{
        if(mode==="office")void loadOffice();else void loadRequesterTicket();
      })
      .on("postgres_changes",{event:"*",schema:"public",table:"support_messages"},(payload:any)=>{
        const id=(payload.new as any)?.ticket_id||(payload.old as any)?.ticket_id;
        if(mode==="office"){if(id&&id===selectedId)void loadMessages(id);else void loadOffice();}
        else if(ticket&&id===ticket.id)void loadMessages(id);
      }).subscribe();
    return()=>{void client.removeChannel(channel);};
  },[user,mode,selectedId,ticket,loadOffice,loadRequesterTicket,loadMessages]);

  async function startTicket(e:FormEvent){
    e.preventDefault();if(!supabase||!user)return;
    if(!subject.trim()||!draft.trim()){setError("اكتب عنوان الطلب ورسالتك الأولى.");return;}
    setBusy(true);setError("");
    const created=await supabase.from("support_tickets").insert({
      requester_id:user.id,requester_role:role,subject:subject.trim(),category,priority,status:"open"
    }).select("*").single();
    if(created.error){setError(created.error.message);setBusy(false);return;}
    const sent=await supabase.from("support_messages").insert({ticket_id:created.data.id,sender_id:user.id,body:draft.trim()});
    setBusy(false);
    if(sent.error){setError("تم فتح التذكرة، لكن تعذر إرسال الرسالة الأولى: "+sent.error.message);setTicket(created.data as Ticket);return;}
    setTicket(created.data as Ticket);setSubject("");setDraft("");setNotice("تم فتح محادثتك مع المكتب الإلكتروني.");
    await loadMessages(created.data.id);
  }

  async function sendMessage(e:FormEvent){
    e.preventDefault();if(!supabase||!user||!draft.trim())return;
    const active=mode==="office"?tickets.find(t=>t.id===selectedId):ticket;
    if(!active||["closed","archived"].includes(active.status))return;
    setBusy(true);setError("");
    const {error:e2}=await supabase.from("support_messages").insert({ticket_id:active.id,sender_id:user.id,body:draft.trim()});
    setBusy(false);
    if(e2)setError(e2.message);else{setDraft("");await loadMessages(active.id);}
  }

  async function routeTicket(){
    if(!supabase||!selectedId)return;
    setBusy(true);setError("");
    const {error:e}=await supabase.rpc("support_route_ticket",{p_ticket_id:selectedId,p_department:routeDepartment,p_staff_id:routeStaffId||null});
    setBusy(false);if(e)setError(e.message);else{setNotice("تم تحويل التذكرة إلى القسم المختص مع الاحتفاظ بنفس المحادثة.");await loadOffice();}
  }

  async function assignShift(slotId:string,staffId:string){if(!supabase)return;setBusy(true);setError("");const {error:e}=await supabase.from("support_shift_slots").update({assigned_staff_id:staffId||null}).eq("id",slotId);setBusy(false);if(e)setError(e.message);else setShiftSlots(old=>old.map(slot=>slot.id===slotId?{...slot,assigned_staff_id:staffId||null}:slot));}

  async function archiveTicket(){
    if(!supabase||!selectedId)return;
    setBusy(true);setError("");
    const {error:e}=await supabase.rpc("support_close_ticket",{p_ticket_id:selectedId,p_resolution_note:archiveNote.trim()||null});
    setBusy(false);if(e)setError(e.message);else{setNotice("أُغلقت المحادثة وأُرشفت بأمان. يمكن للمستخدم بدء محادثة جديدة.");setArchiveNote("");await loadOffice();await loadMessages(selectedId);}
  }

  const activeTicket=mode==="office"?tickets.find(t=>t.id===selectedId)||null:ticket;
  const visibleTickets=useMemo(()=>tickets.filter(t=>view==="archive"?["closed","archived"].includes(t.status):!["closed","archived"].includes(t.status)),[tickets,view]);
  const departmentName=(code:string|null)=>departments.find(d=>d.code===code)?.name_ar||"بانتظار الفرز";

  if(mode==="widget")return <>
    <button className="support-fab" onClick={()=>setOpen(true)} aria-label="التحدث مع الدعم"><Headset size={19}/><span>تواصل معنا</span></button>
    {open&&<div className="support-shade" onClick={()=>setOpen(false)}><section className="support-widget" dir="rtl" onClick={e=>e.stopPropagation()}>
      <header className="support-head"><div><span className="support-brand"><MessageCircle size={16}/> ZOOL - FOOD</span><b>المكتب الإلكتروني · متاح 24/7</b><small>فريق الدعم يتابع طلبك داخل محادثة واحدة</small></div><button onClick={()=>setOpen(false)} aria-label="إغلاق"><X/></button></header>
      {!user?<div className="support-login"><ShieldCheck size={30}/><b>سجّل الدخول للتواصل مع فريق الدعم</b><a href="/account">الانتقال إلى تسجيل الدخول <ArrowUpRight size={14}/></a></div>:ticket?<><div className="support-ticket-meta"><b>تذكرة #{ticket.ticket_number} · {statusLabels[ticket.status]||ticket.status}</b><small>{ticket.subject} · {departmentName(ticket.assigned_department)}</small></div><div className="support-messages">{messages.map(m=><article key={m.id} className={m.sender_id===user.id?"mine":"theirs"}><p>{m.body}</p><time>{new Date(m.created_at).toLocaleString("ar-SA",{hour:"2-digit",minute:"2-digit",day:"2-digit",month:"short"})}</time></article>)}{messages.length===0&&<p className="support-empty">تم فتح التذكرة. اكتب رسالتك للبدء.</p>}</div><form className="support-compose" onSubmit={sendMessage}><input value={draft} onChange={e=>setDraft(e.target.value)} placeholder="اكتب رسالتك..." maxLength={5000} disabled={["closed","archived"].includes(ticket.status)}/><button disabled={busy||!draft.trim()||["closed","archived"].includes(ticket.status)}><Send size={17}/></button></form><small className="support-footnote">رقم التذكرة محفوظ للمتابعة، ولا تحتاج لفتح محادثة أخرى لنفس المشكلة.</small></>:<form className="support-new" onSubmit={startTicket}><h3>كيف نقدر نساعدك؟</h3><label>نوع الطلب</label><select value={category} onChange={e=>setCategory(e.target.value)}>{categories.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}</select><label>عنوان مختصر</label><input value={subject} onChange={e=>setSubject(e.target.value)} required maxLength={180} placeholder="مثال: تأخر الطلب رقم 1234"/><label>الأولوية</label><select value={priority} onChange={e=>setPriority(e.target.value)}><option value="normal">عادية</option><option value="high">عالية</option><option value="urgent">عاجلة</option></select><label>اشرح لنا المشكلة</label><textarea value={draft} onChange={e=>setDraft(e.target.value)} required maxLength={5000} placeholder="اكتب التفاصيل هنا..."/><button className="support-submit" disabled={busy}>{busy?"جارٍ الإرسال...":"بدء المحادثة"} <Send size={16}/></button></form>}
      {(error||notice)&&<div className={error?"support-error":"support-notice"}>{error||notice}</div>}
    </section></div>}
  </>;

  return <section className="support-office" dir="rtl">
    <div className="support-office-head"><div><span>ZOOL - FOOD · OPERATIONS</span><h2>المكتب الإلكتروني</h2><p>مركز استقبال وتوجيه ومتابعة المحادثات على مدار الساعة — 3 مناوبات متتابعة</p></div><button onClick={()=>void loadOffice()} disabled={busy}><RefreshCw size={15}/> تحديث</button></div>
    <div className="support-team-grid">{departments.map(d=><article key={d.code}><b>{String(d.sort_order).padStart(2,"0")}</b><span>{d.staff_title_ar}</span><small>{d.name_ar} · تغطية مناوبات 24/7</small></article>)}</div>
    <div className="support-shift-summary"><b>جدول تغطية 24/7</b>{["day","evening","night"].map(code=>{const slots=shiftSlots.filter(s=>s.shift_code===code);return <div key={code}><span>{slots[0]?.shift_name_ar||code}</span><strong>{slots.filter(s=>s.assigned_staff_id).length} / {slots.length} مخصص</strong><small>{slots[0]?.starts_at?.slice(0,5)||"—"} – {slots[0]?.ends_at?.slice(0,5)||"—"}</small></div>})}<p>تم إعداد 24 خانة تغطية (8 أقسام × 3 مناوبات). اربط كل مناوبة بحساب موظف مضاف إلى فريق الإدارة.</p></div>
    <div className="support-roster-list">{shiftSlots.map(slot=><label key={slot.id}><span>{departments.find(d=>d.code===slot.department_code)?.staff_title_ar||slot.department_code}<small>{slot.shift_name_ar} · {slot.starts_at.slice(0,5)}–{slot.ends_at.slice(0,5)}</small></span><select value={slot.assigned_staff_id||""} onChange={e=>void assignShift(slot.id,e.target.value)} disabled={busy}><option value="">غير مخصص</option>{staffMembers.map(staff=><option key={staff.user_id} value={staff.user_id}>{staff.display_name}</option>)}</select></label>)}</div>
    <div className="support-office-layout">
      <aside className="support-inbox"><div className="support-inbox-tabs"><button className={view==="active"?"selected":""} onClick={()=>setView("active")}>التذاكر النشطة</button><button className={view==="archive"?"selected":""} onClick={()=>setView("archive")}>الأرشيف</button></div>
        {visibleTickets.map(t=><button key={t.id} className={"support-ticket-row "+(selectedId===t.id?"selected":"")} onClick={()=>{setSelectedId(t.id);setRouteDepartment(t.assigned_department||"triage");setRouteStaffId(t.assigned_staff_id||user?.id||"");setMessages([]);void loadMessages(t.id);}}><b>#{t.ticket_number} · {t.subject}</b><small>{roleLabels[t.requester_role as UserRole]||t.requester_role} · {new Date(t.created_at).toLocaleString("ar-SA")}</small><span>{statusLabels[t.status]||t.status} · {departmentName(t.assigned_department)}</span></button>)}
        {visibleTickets.length===0&&<p className="support-empty">لا توجد تذاكر في هذا العرض.</p>}
      </aside>
      <div className="support-thread">{activeTicket?<><div className="support-thread-head"><div><b>#{activeTicket.ticket_number} · {activeTicket.subject}</b><small>{roleLabels[activeTicket.requester_role as UserRole]||activeTicket.requester_role} · {statusLabels[activeTicket.status]||activeTicket.status} · {activeTicket.priority}</small></div><span>{departmentName(activeTicket.assigned_department)}</span></div>
        <div className="support-messages office-messages">{messages.map(m=><article key={m.id} className={m.sender_id===user?.id?"mine":"theirs"}><p>{m.body}</p><time>{m.sender_id===user?.id?"أنت":"صاحب الطلب"} · {new Date(m.created_at).toLocaleString("ar-SA")}</time></article>)}</div>
        {!["closed","archived"].includes(activeTicket.status)&&<><form className="support-compose office-compose" onSubmit={sendMessage}><input value={draft} onChange={e=>setDraft(e.target.value)} onFocus={()=>{}} placeholder="رد على صاحب الطلب داخل نفس المحادثة..." maxLength={5000}/><button disabled={busy||!draft.trim()}><Send size={17}/></button></form><div className="support-route"><select value={routeDepartment} onChange={e=>setRouteDepartment(e.target.value)}>{departments.map(d=><option key={d.code} value={d.code}>{d.staff_title_ar}</option>)}</select><select value={routeStaffId} onChange={e=>setRouteStaffId(e.target.value)}><option value={user?.id||""}>تعيين لي</option>{staffMembers.map(staff=><option key={staff.user_id} value={staff.user_id}>{staff.display_name}</option>)}</select><button onClick={()=>void routeTicket()} disabled={busy}>تحويل للقسم</button><input value={archiveNote} onChange={e=>setArchiveNote(e.target.value)} placeholder="ملخص الحل قبل الأرشفة"/><button className="archive-btn" onClick={()=>void archiveTicket()} disabled={busy||!archiveNote.trim()}><Archive size={14}/> حل وأرشفة</button></div></>}
      </>:<div className="support-office-empty"><Headset size={36}/><b>اختر تذكرة من قائمة الاستقبال</b><span>ستظهر جميع ردود المستخدم والفريق في نفس المحادثة.</span></div>}</div>
    </div>
    {(error||notice)&&<div className={error?"support-error":"support-notice"}>{error||notice}</div>}
    <p className="support-security-note"><ShieldCheck size={15}/> المحادثات المؤرشفة محفوظة كسجل تدقيق، ويُفتح للمستخدم مسار جديد عند تواصله لاحقاً.</p>
  </section>;
}
