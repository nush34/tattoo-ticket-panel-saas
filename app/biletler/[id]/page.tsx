"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { createClient } from "../../../lib/supabase/client";
import {
  CurrentStudio,
  getCurrentStudio,
  getPanelPathByRole,
  getStudioStaff,
} from "../../../lib/saas/studio";

type UserRole = "owner" | "admin" | "tasarimci" | "dovmeci";
type TicketStatus = "bekliyor" | "devam_ediyor" | "yapildi" | "iptal";
type SessionStatus = "planned" | "completed" | "postponed" | "cancelled";
type MusteriKaynagi = "kapi" | "sosyal_medya";
type SaasMusteriKaynagi = "kapi_musterisi" | "sosyal_medya";
type OdemeYontemi = "nakit" | "kart";

type Profile = {
  id: string;
  full_name: string;
  email: string;
  role: UserRole;
  is_active: boolean;
};

type Person = { full_name: string; email: string | null };

type Payment = {
  id: string;
  odeme_tarihi: string;
  odeme_tutari: number;
  odeme_yontemi: OdemeYontemi | null;
  session_id: string | null;
  session_number: number | null;
  session_title: string | null;
};

type PaymentForm = {
  id?: string;
  odeme_tarihi: string;
  odeme_tutari: string;
  odeme_yontemi: OdemeYontemi;
  session_id: string | null;
};

type TicketSession = {
  id: string;
  ticket_id: string;
  session_number: number;
  session_title: string | null;
  appointment_date: string;
  appointment_time: string | null;
  artist_member_id: string | null;
  artist_name: string | null;
  status: SessionStatus;
  planned_amount: number;
  paid_amount: number;
  notes: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
};

type SessionEdit = {
  session_title: string;
  appointment_date: string;
  appointment_time: string;
  artist_member_id: string;
  status: SessionStatus;
  planned_amount: string;
  notes: string;
};

type TicketRefresh = {
  id: string;
  ticket_id: string;
  refresh_tarihi: string;
  refresh_notu: string | null;
  created_by: string | null;
  created_at: string;
};

type PriceHistoryItem = {
  id: string;
  ticket_id: string;
  old_price: number;
  new_price: number;
  changed_by: string | null;
  changed_at: string;
  changed_by_profile: Person | null;
};

type Ticket = {
  id: string;
  bilet_no: string;
  dovme_gorseli_url: string | null;
  randevu_tarihi: string;
  randevu_saati: string | null;
  durum: TicketStatus;
  tasarimci_notu: string | null;
  garanti_kapsaminda: boolean;
  created_at: string;
  tasarimci_id: string;
  tasarimci: Person | null;
  customer_name: string;
  customer_phone: string;
  customer_source: MusteriKaynagi;
  price: number;
};

type MainForm = {
  musteri_ad_soyad: string;
  musteri_telefon: string;
  musteri_kaynagi: MusteriKaynagi;
  tasarimci_id: string;
  toplam_ucret: string;
  garanti_kapsaminda: boolean;
  tasarimci_notu: string;
};

type DetailRow = {
  ticket_id: string;
  ticket_no: string;
  customer_name: string;
  customer_phone: string | null;
  source: SaasMusteriKaynagi;
  tattoo_date: string;
  appointment_time: string | null;
  status: TicketStatus;
  has_guarantee: boolean;
  created_at: string;
  designer_member_id: string | null;
  designer_name: string | null;
  designer_email: string | null;
  price: number;
  image_url: string | null;
  designer_note: string | null;
  payments: Payment[] | null;
  refreshes: TicketRefresh[] | null;
  price_history: PriceHistoryItem[] | null;
  sessions: TicketSession[] | null;
};

function todayInputDate() {
  return new Date().toISOString().slice(0, 10);
}

function studioRoleToOldRole(role: CurrentStudio["role"]): UserRole {
  if (role === "owner") return "owner";
  if (role === "admin") return "admin";
  if (role === "artist") return "dovmeci";
  return "tasarimci";
}

function saasSourceToOld(source?: SaasMusteriKaynagi | null): MusteriKaynagi {
  return source === "kapi_musterisi" ? "kapi" : "sosyal_medya";
}

function oldSourceToSaas(source: MusteriKaynagi): SaasMusteriKaynagi {
  return source === "kapi" ? "kapi_musterisi" : "sosyal_medya";
}

function formatDate(value?: string | null) {
  if (!value) return "-";
  return new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString("tr-TR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

function formatDateTime(value?: string | null) {
  if (!value) return "-";
  return new Date(value).toLocaleString("tr-TR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatPrice(value: number) {
  return `${Number(value || 0).toLocaleString("tr-TR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}₺`;
}

function ticketStatusLabel(status: TicketStatus) {
  if (status === "devam_ediyor") return "Devam Ediyor";
  if (status === "yapildi") return "Yapıldı";
  if (status === "iptal") return "İptal";
  return "Bekliyor";
}

function ticketStatusClass(status: TicketStatus) {
  if (status === "yapildi") return "border-emerald-500/30 bg-emerald-500/10 text-emerald-200";
  if (status === "devam_ediyor") return "border-cyan-500/30 bg-cyan-500/10 text-cyan-200";
  if (status === "iptal") return "border-red-500/30 bg-red-500/10 text-red-200";
  return "border-yellow-500/30 bg-yellow-500/10 text-yellow-200";
}

function sessionStatusLabel(status: SessionStatus) {
  if (status === "completed") return "Tamamlandı";
  if (status === "postponed") return "Ertelendi";
  if (status === "cancelled") return "İptal Edildi";
  return "Planlandı";
}

function sessionStatusClass(status: SessionStatus) {
  if (status === "completed") return "border-emerald-500/30 bg-emerald-500/10 text-emerald-200";
  if (status === "postponed") return "border-orange-500/30 bg-orange-500/10 text-orange-200";
  if (status === "cancelled") return "border-red-500/30 bg-red-500/10 text-red-200";
  return "border-yellow-500/30 bg-yellow-500/10 text-yellow-200";
}

export default function TicketDetailPage() {
  const router = useRouter();
  const params = useParams();
  const ticketId = String(params.id || "");

  const [studio, setStudio] = useState<CurrentStudio | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [designers, setDesigners] = useState<Profile[]>([]);
  const [artists, setArtists] = useState<Profile[]>([]);
  const [form, setForm] = useState<MainForm>({
    musteri_ad_soyad: "",
    musteri_telefon: "",
    musteri_kaynagi: "sosyal_medya",
    tasarimci_id: "",
    toplam_ucret: "",
    garanti_kapsaminda: false,
    tasarimci_notu: "",
  });

  const [payments, setPayments] = useState<PaymentForm[]>([]);
  const [sessions, setSessions] = useState<TicketSession[]>([]);
  const [sessionEdits, setSessionEdits] = useState<Record<string, SessionEdit>>({});
  const [newSession, setNewSession] = useState<SessionEdit>({
    session_title: "",
    appointment_date: todayInputDate(),
    appointment_time: "",
    artist_member_id: "",
    status: "planned",
    planned_amount: "",
    notes: "",
  });

  const [refreshes, setRefreshes] = useState<TicketRefresh[]>([]);
  const [newRefreshDate, setNewRefreshDate] = useState(todayInputDate());
  const [newRefreshNote, setNewRefreshNote] = useState("");
  const [priceHistory, setPriceHistory] = useState<PriceHistoryItem[]>([]);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [sessionSavingId, setSessionSavingId] = useState<string | null>(null);
  const [refreshSaving, setRefreshSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deletingRefreshId, setDeletingRefreshId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  useEffect(() => {
    loadData();
  }, [ticketId]);

  const canChangeDesigner = profile?.role === "owner" || profile?.role === "admin";
  const canDeleteRecords = profile?.role === "owner" || profile?.role === "admin";
  const toplamAlinan = payments.reduce((total, payment) => total + Number(payment.odeme_tutari || 0), 0);
  const toplamUcret = Number(form.toplam_ucret || 0);
  const kalanTutar = toplamUcret - toplamAlinan;
  const completedCount = sessions.filter((session) => session.status === "completed").length;
  const activeSessionCount = sessions.filter((session) => session.status !== "cancelled").length;

  const nextSession = useMemo(
    () =>
      sessions
        .filter((session) => session.status === "planned" || session.status === "postponed")
        .sort((a, b) => `${a.appointment_date}${a.appointment_time || ""}`.localeCompare(`${b.appointment_date}${b.appointment_time || ""}`))[0] || null,
    [sessions]
  );

  async function getDisplayImageUrl(storedValue: string | null) {
    if (!storedValue) return null;
    if (storedValue.startsWith("http://") || storedValue.startsWith("https://")) return storedValue;

    const cleanPath = storedValue.replace(/^studio-assets\//, "").replace(/^\/+/, "");
    const supabase = createClient();
    const { data, error } = await supabase.storage
      .from("studio-assets")
      .createSignedUrl(cleanPath, 60 * 60);

    if (error) return null;
    return data.signedUrl;
  }

  async function loadData() {
    setLoading(true);
    setErrorMessage("");

    const supabase = createClient();
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session?.user) {
      router.push("/login");
      return;
    }

    const currentStudio = await getCurrentStudio();
    if (!currentStudio) {
      await supabase.auth.signOut();
      router.push("/login");
      return;
    }

    if (currentStudio.role === "artist") {
      router.push(getPanelPathByRole(currentStudio.role));
      return;
    }

    setStudio(currentStudio);
    setProfile({
      id: currentStudio.member_id,
      full_name: currentStudio.full_name,
      email: currentStudio.email || "",
      role: studioRoleToOldRole(currentStudio.role),
      is_active: true,
    });

    const staff = await getStudioStaff(currentStudio.studio_id);
    const people: Profile[] = staff.map((member) => ({
      id: member.member_id,
      full_name: member.full_name,
      email: member.email || "",
      role: studioRoleToOldRole(member.role),
      is_active: member.is_active,
    }));

    setDesigners(
      people.filter(
        (person) =>
          person.is_active &&
          (person.role === "owner" || person.role === "admin" || person.role === "tasarimci")
      )
    );
    setArtists(people.filter((person) => person.is_active && person.role === "dovmeci"));

    const { data, error } = await supabase.rpc("get_bilet_detail_page_v2", {
      target_studio_id: currentStudio.studio_id,
      target_ticket_id: ticketId,
    });

    if (error || !data || data.length === 0) {
      setErrorMessage(error?.message || "Bilet bulunamadı.");
      setLoading(false);
      return;
    }

    const row = data[0] as DetailRow;
    const loadedSessions = (row.sessions || []).map((session) => ({
      ...session,
      planned_amount: Number(session.planned_amount || 0),
      paid_amount: Number(session.paid_amount || 0),
    }));

    setTicket({
      id: row.ticket_id,
      bilet_no: row.ticket_no,
      dovme_gorseli_url: row.image_url,
      randevu_tarihi: row.tattoo_date,
      randevu_saati: row.appointment_time,
      durum: row.status,
      tasarimci_notu: row.designer_note,
      garanti_kapsaminda: Boolean(row.has_guarantee),
      created_at: row.created_at,
      tasarimci_id: row.designer_member_id || "",
      tasarimci: row.designer_name
        ? { full_name: row.designer_name, email: row.designer_email }
        : null,
      customer_name: row.customer_name || "",
      customer_phone: row.customer_phone || "",
      customer_source: saasSourceToOld(row.source),
      price: Number(row.price || 0),
    });

    setForm({
      musteri_ad_soyad: row.customer_name || "",
      musteri_telefon: row.customer_phone || "",
      musteri_kaynagi: saasSourceToOld(row.source),
      tasarimci_id: row.designer_member_id || "",
      toplam_ucret: String(Number(row.price || 0)),
      garanti_kapsaminda: Boolean(row.has_guarantee),
      tasarimci_notu: row.designer_note || "",
    });

    setPayments(
      (row.payments || []).map((payment) => ({
        id: payment.id,
        odeme_tarihi: payment.odeme_tarihi,
        odeme_tutari: String(Number(payment.odeme_tutari || 0)),
        odeme_yontemi: payment.odeme_yontemi || "nakit",
        session_id: payment.session_id || null,
      }))
    );

    setSessions(loadedSessions);
    const editMap: Record<string, SessionEdit> = {};
    loadedSessions.forEach((session) => {
      editMap[session.id] = {
        session_title: session.session_title || `${session.session_number}. Seans`,
        appointment_date: session.appointment_date,
        appointment_time: session.appointment_time?.slice(0, 5) || "",
        artist_member_id: session.artist_member_id || "",
        status: session.status,
        planned_amount: String(session.planned_amount || ""),
        notes: session.notes || "",
      };
    });
    setSessionEdits(editMap);
    setRefreshes(row.refreshes || []);
    setPriceHistory(row.price_history || []);
    setImagePreviewUrl(await getDisplayImageUrl(row.image_url));
    setImageFile(null);
    setLoading(false);
  }

  function updateForm<K extends keyof MainForm>(key: K, value: MainForm[K]) {
    setForm((previous) => ({ ...previous, [key]: value }));
  }

  function updatePayment(index: number, key: keyof PaymentForm, value: string | null) {
    setPayments((previous) =>
      previous.map((payment, paymentIndex) =>
        paymentIndex === index ? { ...payment, [key]: value } : payment
      )
    );
  }

  function addPayment() {
    setPayments((previous) => [
      ...previous,
      {
        odeme_tarihi: todayInputDate(),
        odeme_tutari: "",
        odeme_yontemi: "nakit",
        session_id: null,
      },
    ]);
  }

  function removePayment(index: number) {
    setPayments((previous) => previous.filter((_, paymentIndex) => paymentIndex !== index));
  }

  function updateSessionEdit<K extends keyof SessionEdit>(sessionId: string, key: K, value: SessionEdit[K]) {
    setSessionEdits((previous) => ({
      ...previous,
      [sessionId]: { ...previous[sessionId], [key]: value },
    }));
  }

  async function uploadImageIfNeeded() {
    if (!imageFile) return ticket?.dovme_gorseli_url || null;
    if (!studio) throw new Error("Stüdyo bilgisi bulunamadı.");

    const supabase = createClient();
    const ext = imageFile.name.split(".").pop() || "png";
    const path = `${studio.studio_id}/tickets/${ticketId}/${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from("studio-assets").upload(path, imageFile, {
      cacheControl: "3600",
      upsert: false,
    });
    if (error) throw new Error(error.message);
    return path;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ticket || !studio) return;

    setSaving(true);
    setErrorMessage("");
    setSuccessMessage("");

    try {
      const effectiveDesignerId = canChangeDesigner ? form.tasarimci_id : ticket.tasarimci_id;
      if (!form.musteri_ad_soyad.trim()) throw new Error("Müşteri adı zorunlu.");
      if (!effectiveDesignerId) throw new Error("Tasarımcı zorunlu.");

      const imageUrl = await uploadImageIfNeeded();
      const validPayments = payments
        .filter((payment) => payment.odeme_tarihi && Number(payment.odeme_tutari || 0) > 0)
        .map((payment) => ({
          id: payment.id || null,
          paid_date: payment.odeme_tarihi,
          amount: Number(payment.odeme_tutari || 0),
          method: payment.odeme_yontemi,
          session_id: payment.session_id || null,
        }));

      const supabase = createClient();
      const { error } = await supabase.rpc("update_bilet_detail_v2", {
        target_studio_id: studio.studio_id,
        target_ticket_id: ticket.id,
        p_customer_name: form.musteri_ad_soyad.trim(),
        p_customer_phone: form.musteri_telefon.trim(),
        p_source: oldSourceToSaas(form.musteri_kaynagi),
        p_designer_member_id: effectiveDesignerId,
        p_price: Number(form.toplam_ucret || 0),
        p_has_guarantee: form.garanti_kapsaminda,
        p_image_url: imageUrl,
        p_designer_note: form.tasarimci_notu.trim() || null,
        p_payments: validPayments,
      });

      if (error) throw new Error(error.message);
      await loadData();
      setSuccessMessage("Bilet ve ödemeler güncellendi.");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Bilet güncellenemedi.");
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateSession() {
    if (!studio || !ticket) return;
    setSessionSavingId("new");
    setErrorMessage("");

    try {
      if (!newSession.appointment_date) throw new Error("Seans tarihi zorunlu.");
      const supabase = createClient();
      const { error } = await supabase.rpc("create_ticket_session", {
        target_studio_id: studio.studio_id,
        target_ticket_id: ticket.id,
        p_session_title: newSession.session_title.trim() || null,
        p_appointment_date: newSession.appointment_date,
        p_appointment_time: newSession.appointment_time || null,
        p_artist_member_id: newSession.artist_member_id || null,
        p_status: newSession.status,
        p_planned_amount: Number(newSession.planned_amount || 0),
        p_notes: newSession.notes.trim() || null,
      });
      if (error) throw new Error(error.message);

      setNewSession({
        session_title: "",
        appointment_date: todayInputDate(),
        appointment_time: "",
        artist_member_id: "",
        status: "planned",
        planned_amount: "",
        notes: "",
      });
      await loadData();
      setSuccessMessage("Yeni seans eklendi.");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Seans eklenemedi.");
    } finally {
      setSessionSavingId(null);
    }
  }

  async function handleSaveSession(session: TicketSession) {
    if (!studio || !ticket) return;
    const edit = sessionEdits[session.id];
    if (!edit) return;

    setSessionSavingId(session.id);
    setErrorMessage("");

    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("update_ticket_session", {
        target_studio_id: studio.studio_id,
        target_ticket_id: ticket.id,
        target_session_id: session.id,
        p_session_title: edit.session_title.trim() || null,
        p_appointment_date: edit.appointment_date,
        p_appointment_time: edit.appointment_time || null,
        p_artist_member_id: edit.artist_member_id || null,
        p_status: edit.status,
        p_planned_amount: Number(edit.planned_amount || 0),
        p_notes: edit.notes.trim() || null,
      });
      if (error) throw new Error(error.message);
      await loadData();
      setSuccessMessage(`${session.session_number}. seans güncellendi.`);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Seans güncellenemedi.");
    } finally {
      setSessionSavingId(null);
    }
  }

  async function handleDeleteSession(session: TicketSession) {
    if (!studio || !ticket) return;
    if (!window.confirm(`${session.session_number}. seansı silmek istediğine emin misin?`)) return;

    setSessionSavingId(session.id);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("delete_ticket_session", {
        target_studio_id: studio.studio_id,
        target_ticket_id: ticket.id,
        target_session_id: session.id,
      });
      if (error) throw new Error(error.message);
      await loadData();
      setSuccessMessage("Seans silindi.");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Seans silinemedi.");
    } finally {
      setSessionSavingId(null);
    }
  }

  async function handleAddRefresh() {
    if (!ticket || !studio) return;
    setRefreshSaving(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("add_bilet_refresh", {
        target_studio_id: studio.studio_id,
        target_ticket_id: ticket.id,
        p_refresh_date: newRefreshDate,
        p_note: newRefreshNote.trim() || null,
      });
      if (error) throw new Error(error.message);
      setNewRefreshDate(todayInputDate());
      setNewRefreshNote("");
      await loadData();
      setSuccessMessage("Refresh kaydı eklendi.");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Refresh eklenemedi.");
    } finally {
      setRefreshSaving(false);
    }
  }

  async function handleDeleteRefresh(refreshId: string) {
    if (!canDeleteRecords) return;
    if (!window.confirm("Bu refresh kaydını silmek istediğine emin misin?")) return;
    setDeletingRefreshId(refreshId);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("admin_delete_ticket_refresh", {
        target_refresh_id: refreshId,
      });
      if (error) throw new Error(error.message);
      await loadData();
      setSuccessMessage("Refresh kaydı silindi.");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Refresh silinemedi.");
    } finally {
      setDeletingRefreshId(null);
    }
  }

  async function handleDeleteTicket() {
    if (!ticket || !canDeleteRecords) return;
    if (!window.confirm("Bu bileti ve bağlı seansları tamamen silmek istediğine emin misin?")) return;
    setDeleting(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("admin_delete_ticket", {
        target_ticket_id: ticket.id,
      });
      if (error) throw new Error(error.message);
      router.push("/biletler");
      router.refresh();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Bilet silinemedi.");
      setDeleting(false);
    }
  }

  if (loading) {
    return <main className="elegant-page min-h-screen p-6 text-zinc-400">Bilet yükleniyor...</main>;
  }

  if (!ticket) {
    return <main className="elegant-page min-h-screen p-6 text-white">{errorMessage || "Bilet bulunamadı."}</main>;
  }

  return (
    <main className="elegant-page min-h-screen p-4 md:p-8 text-white">
      <div className="mx-auto max-w-7xl">
        <header className="mb-8 flex flex-col lg:flex-row lg:items-end lg:justify-between gap-5">
          <div>
            <p className="inline-flex rounded-full elegant-badge-gold px-3 py-1 text-xs font-semibold">Bilet Detayı</p>
            <h1 className="text-3xl md:text-5xl font-black mt-4">#{ticket.bilet_no}</h1>
            <p className="text-zinc-500 mt-2">
              {ticket.customer_name} · {nextSession ? `${nextSession.session_number}. Seans: ${formatDate(nextSession.appointment_date)}` : "Aktif seans yok"}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <span className={`rounded-full border px-4 py-2 text-sm font-bold ${ticketStatusClass(ticket.durum)}`}>
              {ticketStatusLabel(ticket.durum)}
            </span>
            <span className="rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-zinc-300">
              {completedCount} / {activeSessionCount} seans tamamlandı
            </span>
          </div>
        </header>

        {errorMessage && <Message type="error" text={errorMessage} />}
        {successMessage && <Message type="success" text={successMessage} />}

        <form onSubmit={handleSubmit} className="space-y-8">
          <section className="rounded-[2rem] elegant-card p-4 md:p-6">
            <h2 className="text-xl md:text-2xl font-black">Müşteri ve Ana Bilet</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 mt-6">
              <Field label="Müşteri Ad Soyad">
                <input value={form.musteri_ad_soyad} onChange={(event) => updateForm("musteri_ad_soyad", event.target.value)} className="w-full rounded-2xl elegant-input px-4 py-4 text-white" />
              </Field>
              <Field label="Telefon">
                <input value={form.musteri_telefon} onChange={(event) => updateForm("musteri_telefon", event.target.value)} className="w-full rounded-2xl elegant-input px-4 py-4 text-white" />
              </Field>
              <Field label="Müşteri Kaynağı">
                <select value={form.musteri_kaynagi} onChange={(event) => updateForm("musteri_kaynagi", event.target.value as MusteriKaynagi)} className="w-full rounded-2xl elegant-input px-4 py-4 text-white">
                  <option value="sosyal_medya">Sosyal Medya</option>
                  <option value="kapi">Kapı</option>
                </select>
              </Field>
              <Field label="Tasarımcı">
                {canChangeDesigner ? (
                  <select value={form.tasarimci_id} onChange={(event) => updateForm("tasarimci_id", event.target.value)} className="w-full rounded-2xl elegant-input px-4 py-4 text-white">
                    <option value="">Tasarımcı seç</option>
                    {designers.map((designer) => <option key={designer.id} value={designer.id}>{designer.full_name}</option>)}
                  </select>
                ) : (
                  <div className="rounded-2xl elegant-input px-4 py-4">{ticket.tasarimci?.full_name || "-"}</div>
                )}
              </Field>
              <Field label="Toplam Ücret">
                <input type="number" min="0" step="0.01" value={form.toplam_ucret} onChange={(event) => updateForm("toplam_ucret", event.target.value)} className="w-full rounded-2xl elegant-input px-4 py-4 text-white" />
              </Field>
              <button type="button" onClick={() => updateForm("garanti_kapsaminda", !form.garanti_kapsaminda)} className={form.garanti_kapsaminda ? "rounded-2xl border border-yellow-500/30 bg-yellow-500/10 px-4 py-4 text-yellow-200" : "rounded-2xl border border-white/10 bg-white/5 px-4 py-4 text-zinc-300"}>
                {form.garanti_kapsaminda ? "Garanti Kapsamında" : "Garanti Yok"}
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3 mt-5">
              <MiniCard label="Toplam" value={formatPrice(toplamUcret)} />
              <MiniCard label="Alınan" value={formatPrice(toplamAlinan)} />
              <MiniCard label="Kalan" value={formatPrice(kalanTutar)} />
            </div>
          </section>

          <section className="rounded-[2rem] elegant-card p-4 md:p-6">
            <div className="flex items-center justify-between gap-3 mb-5">
              <div>
                <h2 className="text-xl md:text-2xl font-black">Seanslar</h2>
                <p className="text-zinc-500 text-sm mt-1">Bilet durumu, seans durumlarından otomatik hesaplanır.</p>
              </div>
            </div>

            <div className="space-y-4">
              {sessions.map((session) => {
                const edit = sessionEdits[session.id];
                if (!edit) return null;
                const sessionRemaining = Number(edit.planned_amount || 0) - Number(session.paid_amount || 0);
                return (
                  <div key={session.id} className="rounded-3xl elegant-card-soft p-4 md:p-5">
                    <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 mb-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-lg font-black">{session.session_number}. Seans</p>
                        <span className={`rounded-full border px-3 py-1 text-xs font-bold ${sessionStatusClass(edit.status)}`}>{sessionStatusLabel(edit.status)}</span>
                      </div>
                      <div className="text-sm text-zinc-400">Alınan: {formatPrice(session.paid_amount)} · Seans farkı: {formatPrice(sessionRemaining)}</div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
                      <Field label="Başlık"><input value={edit.session_title} onChange={(event) => updateSessionEdit(session.id, "session_title", event.target.value)} className="w-full rounded-2xl elegant-input px-4 py-3 text-white" /></Field>
                      <Field label="Tarih"><input type="date" value={edit.appointment_date} onChange={(event) => updateSessionEdit(session.id, "appointment_date", event.target.value)} className="w-full rounded-2xl elegant-input px-4 py-3 text-white" /></Field>
                      <Field label="Saat"><input type="time" value={edit.appointment_time} onChange={(event) => updateSessionEdit(session.id, "appointment_time", event.target.value)} className="w-full rounded-2xl elegant-input px-4 py-3 text-white" /></Field>
                      <Field label="Dövmeci"><select value={edit.artist_member_id} onChange={(event) => updateSessionEdit(session.id, "artist_member_id", event.target.value)} className="w-full rounded-2xl elegant-input px-4 py-3 text-white"><option value="">Atanmadı</option>{artists.map((artist) => <option key={artist.id} value={artist.id}>{artist.full_name}</option>)}</select></Field>
                      <Field label="Durum"><select value={edit.status} onChange={(event) => updateSessionEdit(session.id, "status", event.target.value as SessionStatus)} className="w-full rounded-2xl elegant-input px-4 py-3 text-white"><option value="planned">Planlandı</option><option value="completed">Tamamlandı</option><option value="postponed">Ertelendi</option><option value="cancelled">İptal Edildi</option></select></Field>
                      <Field label="Planlanan Tutar"><input type="number" min="0" value={edit.planned_amount} onChange={(event) => updateSessionEdit(session.id, "planned_amount", event.target.value)} className="w-full rounded-2xl elegant-input px-4 py-3 text-white" /></Field>
                      <div className="md:col-span-2"><Field label="Not"><input value={edit.notes} onChange={(event) => updateSessionEdit(session.id, "notes", event.target.value)} className="w-full rounded-2xl elegant-input px-4 py-3 text-white" /></Field></div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4">
                      <button type="button" onClick={() => handleSaveSession(session)} disabled={sessionSavingId === session.id} className="rounded-2xl elegant-button-gold px-4 py-3 font-black disabled:opacity-50">{sessionSavingId === session.id ? "Kaydediliyor..." : "Seansı Kaydet"}</button>
                      <button type="button" onClick={() => handleDeleteSession(session)} disabled={sessionSavingId === session.id || sessions.length === 1} className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-red-200 disabled:opacity-40">Seansı Sil</button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-6 rounded-3xl border border-yellow-400/20 bg-yellow-400/[0.04] p-4 md:p-5">
              <h3 className="font-black">Yeni Seans Ekle</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 mt-4">
                <Field label="Başlık"><input value={newSession.session_title} onChange={(event) => setNewSession((previous) => ({ ...previous, session_title: event.target.value }))} className="w-full rounded-2xl elegant-input px-4 py-3 text-white" /></Field>
                <Field label="Tarih"><input type="date" value={newSession.appointment_date} onChange={(event) => setNewSession((previous) => ({ ...previous, appointment_date: event.target.value }))} className="w-full rounded-2xl elegant-input px-4 py-3 text-white" /></Field>
                <Field label="Saat"><input type="time" value={newSession.appointment_time} onChange={(event) => setNewSession((previous) => ({ ...previous, appointment_time: event.target.value }))} className="w-full rounded-2xl elegant-input px-4 py-3 text-white" /></Field>
                <Field label="Dövmeci"><select value={newSession.artist_member_id} onChange={(event) => setNewSession((previous) => ({ ...previous, artist_member_id: event.target.value }))} className="w-full rounded-2xl elegant-input px-4 py-3 text-white"><option value="">Atanmadı</option>{artists.map((artist) => <option key={artist.id} value={artist.id}>{artist.full_name}</option>)}</select></Field>
                <Field label="Durum"><select value={newSession.status} onChange={(event) => setNewSession((previous) => ({ ...previous, status: event.target.value as SessionStatus }))} className="w-full rounded-2xl elegant-input px-4 py-3 text-white"><option value="planned">Planlandı</option><option value="completed">Tamamlandı</option><option value="postponed">Ertelendi</option><option value="cancelled">İptal Edildi</option></select></Field>
                <Field label="Planlanan Tutar"><input type="number" min="0" value={newSession.planned_amount} onChange={(event) => setNewSession((previous) => ({ ...previous, planned_amount: event.target.value }))} className="w-full rounded-2xl elegant-input px-4 py-3 text-white" /></Field>
                <div className="md:col-span-2"><Field label="Not"><input value={newSession.notes} onChange={(event) => setNewSession((previous) => ({ ...previous, notes: event.target.value }))} className="w-full rounded-2xl elegant-input px-4 py-3 text-white" /></Field></div>
              </div>
              <button type="button" onClick={handleCreateSession} disabled={sessionSavingId === "new"} className="mt-4 w-full rounded-2xl elegant-button-gold px-4 py-4 font-black disabled:opacity-50">{sessionSavingId === "new" ? "Ekleniyor..." : "Yeni Seansı Ekle"}</button>
            </div>
          </section>

          <section className="rounded-[2rem] elegant-card p-4 md:p-6">
            <div className="flex items-center justify-between gap-3 mb-4"><div><h2 className="text-xl md:text-2xl font-black">Ödemeler</h2><p className="text-zinc-500 text-sm mt-1">Genel ödeme veya seansa bağlı ödeme olarak kaydet.</p></div><button type="button" onClick={addPayment} className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-5 py-3 text-emerald-200">Ödeme Ekle</button></div>
            <div className="space-y-3">
              {payments.map((payment, index) => (
                <div key={`${payment.id || "new"}-${index}`} className="grid grid-cols-1 md:grid-cols-5 gap-3 rounded-3xl elegant-card-soft p-4">
                  <Field label="Tarih"><input type="date" value={payment.odeme_tarihi} onChange={(event) => updatePayment(index, "odeme_tarihi", event.target.value)} className="w-full rounded-2xl elegant-input px-4 py-3 text-white" /></Field>
                  <Field label="Tutar"><input type="number" min="0" step="0.01" value={payment.odeme_tutari} onChange={(event) => updatePayment(index, "odeme_tutari", event.target.value)} className="w-full rounded-2xl elegant-input px-4 py-3 text-white" /></Field>
                  <Field label="Yöntem"><select value={payment.odeme_yontemi} onChange={(event) => updatePayment(index, "odeme_yontemi", event.target.value as OdemeYontemi)} className="w-full rounded-2xl elegant-input px-4 py-3 text-white"><option value="nakit">Nakit</option><option value="kart">Kart</option></select></Field>
                  <Field label="Bağlı Olduğu Yer"><select value={payment.session_id || ""} onChange={(event) => updatePayment(index, "session_id", event.target.value || null)} className="w-full rounded-2xl elegant-input px-4 py-3 text-white"><option value="">Genel bilet ödemesi</option>{sessions.map((session) => <option key={session.id} value={session.id}>{session.session_number}. Seans</option>)}</select></Field>
                  <div className="flex items-end"><button type="button" onClick={() => removePayment(index)} className="w-full rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-red-200">Sil</button></div>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-[2rem] elegant-card p-4 md:p-6">
            <h2 className="text-xl md:text-2xl font-black">Görsel ve Not</h2>
            <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-5 mt-6">
              <div>{imagePreviewUrl ? <img src={imagePreviewUrl} alt="Dövme görseli" className="h-64 w-full rounded-3xl object-cover border border-white/10" /> : <div className="h-64 rounded-3xl bg-white/5 border border-white/10 flex items-center justify-center text-zinc-500">Görsel yok</div>}<input type="file" accept="image/*" onChange={(event) => setImageFile(event.target.files?.[0] || null)} className="mt-4 w-full rounded-2xl elegant-input px-4 py-4 text-white" /></div>
              <Field label="Tasarımcı Notu"><textarea value={form.tasarimci_notu} onChange={(event) => updateForm("tasarimci_notu", event.target.value)} rows={10} className="w-full rounded-2xl elegant-input px-4 py-4 text-white resize-none" /></Field>
            </div>
          </section>

          <section className="rounded-[2rem] elegant-card p-4 md:p-6">
            <h2 className="text-xl md:text-2xl font-black">Fiyat Değişiklik Geçmişi</h2>
            <div className="mt-5 space-y-3">{priceHistory.length === 0 ? <div className="rounded-3xl elegant-card-soft p-5 text-zinc-500">Henüz fiyat değişikliği yok.</div> : priceHistory.map((history) => <div key={history.id} className="rounded-3xl elegant-card-soft p-4"><p className="font-black">{formatPrice(history.old_price)} → <span className="text-yellow-200">{formatPrice(history.new_price)}</span></p><p className="text-zinc-500 text-sm mt-2">{history.changed_by_profile?.full_name || "Bilinmeyen"} · {formatDateTime(history.changed_at)}</p></div>)}</div>
          </section>

          <section className="rounded-[2rem] elegant-card p-4 md:p-6">
            <h2 className="text-xl md:text-2xl font-black">Refresh Geçmişi</h2>
            <div className="grid grid-cols-1 md:grid-cols-[220px_1fr_auto] gap-3 mt-6"><input type="date" value={newRefreshDate} onChange={(event) => setNewRefreshDate(event.target.value)} className="rounded-2xl elegant-input px-4 py-4 text-white" /><input value={newRefreshNote} onChange={(event) => setNewRefreshNote(event.target.value)} className="rounded-2xl elegant-input px-4 py-4 text-white" placeholder="Refresh notu" /><button type="button" onClick={handleAddRefresh} disabled={refreshSaving} className="rounded-2xl border border-cyan-500/30 bg-cyan-500/10 px-5 py-4 text-cyan-200">{refreshSaving ? "Ekleniyor..." : "Refresh Ekle"}</button></div>
            <div className="mt-5 space-y-3">{refreshes.map((refresh) => <div key={refresh.id} className="rounded-3xl elegant-card-soft p-4 flex items-center justify-between gap-3"><div><p className="font-black text-cyan-100">{formatDate(refresh.refresh_tarihi)}</p><p className="text-zinc-500 text-sm mt-1">{refresh.refresh_notu || "Not yok"}</p></div>{canDeleteRecords && <button type="button" onClick={() => handleDeleteRefresh(refresh.id)} disabled={deletingRefreshId === refresh.id} className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">Sil</button>}</div>)}</div>
          </section>

          <div className="flex flex-col md:flex-row gap-3"><a href={`/biletler/${ticket.id}/print`} target="_blank" rel="noreferrer" className="rounded-2xl border border-yellow-500/30 bg-yellow-500/10 px-6 py-4 text-center font-black text-yellow-200">Çıktı Al</a><button type="submit" disabled={saving} className="rounded-2xl elegant-button-gold px-8 py-4 font-black disabled:opacity-50">{saving ? "Kaydediliyor..." : "Bileti ve Ödemeleri Güncelle"}</button></div>
        </form>

        {canDeleteRecords && <section className="rounded-[2rem] border border-red-500/20 bg-red-500/5 p-4 md:p-6 mt-8"><h2 className="text-xl font-black text-red-100">Tehlikeli Alan</h2><p className="text-red-100/60 text-sm mt-2">Bilet silinirse bağlı seanslar da silinir.</p><button type="button" onClick={handleDeleteTicket} disabled={deleting} className="mt-5 rounded-2xl border border-red-500/30 bg-red-500/10 px-6 py-4 text-red-200">{deleting ? "Siliniyor..." : "Bileti Sil"}</button></section>}
      </div>
    </main>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><label className="block text-sm text-zinc-400 mb-2">{label}</label>{children}</div>;
}

function MiniCard({ label, value }: { label: string; value: string }) {
  return <div className="rounded-3xl elegant-card-soft p-4"><p className="text-xs text-zinc-500">{label}</p><p className="text-lg font-black mt-1">{value}</p></div>;
}

function Message({ type, text }: { type: "error" | "success"; text: string }) {
  return <div className={`rounded-3xl border p-4 mb-6 ${type === "error" ? "border-red-500/30 bg-red-500/10 text-red-100" : "border-emerald-500/30 bg-emerald-500/10 text-emerald-100"}`}>{text}</div>;
}