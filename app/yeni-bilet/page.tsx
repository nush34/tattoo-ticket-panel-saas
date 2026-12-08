"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "../../lib/supabase/client";
import {
  CurrentStudio,
  StudioStaffMember,
  getCurrentStudio,
  getPanelPathByRole,
  getStudioStaff,
} from "../../lib/saas/studio";

type UserRole = "owner" | "admin" | "tasarimci" | "dovmeci";
type MusteriKaynagi = "kapi" | "sosyal_medya" | "diger";
type OdemeYontemi = "nakit" | "kart";
type SessionStatus = "planned" | "completed" | "postponed" | "cancelled";

type Profile = {
  id: string;
  full_name: string;
  email: string;
  role: UserRole;
  is_active: boolean;
};

type SessionForm = {
  client_key: string;
  session_number: number;
  session_title: string;
  appointment_date: string;
  appointment_time: string;
  artist_member_id: string;
  status: SessionStatus;
  planned_amount: string;
  notes: string;
};

type PaymentForm = {
  odeme_tarihi: string;
  odeme_tutari: string;
  odeme_yontemi: OdemeYontemi;
  session_number: number | null;
};

type TicketForm = {
  musteri_ad_soyad: string;
  musteri_telefon: string;
  musteri_kaynagi: MusteriKaynagi;
  tasarimci_id: string;
  toplam_ucret: string;
  garanti_kapsaminda: boolean;
  tasarimci_notu: string;
};

type CreatedTicketRow = {
  ticket_id: string;
  ticket_no: string;
};

type LeadPrefillRow = {
  lead_id: string;
  studio_id: string;
  customer_name: string;
  customer_phone: string;
  source: "kapi_musterisi" | "sosyal_medya" | "diger";
  tattoo_idea: string | null;
  body_area: string | null;
  estimated_price: number | string | null;
  designer_member_id: string | null;
  designer_name: string | null;
  status: string;
};

function getTodayForInput() {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

function getCurrentTimeForInput() {
  const now = new Date();
  const hour = String(now.getHours()).padStart(2, "0");
  const minute = String(now.getMinutes()).padStart(2, "0");
  return `${hour}:${minute}`;
}

function createDefaultSession(sessionNumber = 1): SessionForm {
  return {
    client_key: crypto.randomUUID(),
    session_number: sessionNumber,
    session_title: `${sessionNumber}. Seans`,
    appointment_date: getTodayForInput(),
    appointment_time: getCurrentTimeForInput(),
    artist_member_id: "",
    status: "planned",
    planned_amount: "",
    notes: "",
  };
}

function studioRoleToOldRole(
  role: CurrentStudio["role"] | StudioStaffMember["role"]
): UserRole {
  if (role === "owner") return "owner";
  if (role === "admin") return "admin";
  if (role === "designer") return "tasarimci";
  return "dovmeci";
}

function oldSourceToSaas(source: MusteriKaynagi) {
  if (source === "kapi") return "kapi_musterisi";
  if (source === "diger") return "diger";
  return "sosyal_medya";
}

function saasSourceToOld(
  source: LeadPrefillRow["source"]
): MusteriKaynagi {
  if (source === "kapi_musterisi") return "kapi";
  if (source === "diger") return "diger";
  return "sosyal_medya";
}

function roleLabel(role: UserRole) {
  if (role === "owner") return "Owner";
  if (role === "admin") return "Admin";
  if (role === "tasarimci") return "Tasarımcı";
  return "Dövmeci";
}

function sessionStatusLabel(status: SessionStatus) {
  if (status === "completed") return "Tamamlandı";
  if (status === "postponed") return "Ertelendi";
  if (status === "cancelled") return "İptal Edildi";
  return "Planlandı";
}

export default function YeniBiletPage() {
  const router = useRouter();

  const [studio, setStudio] = useState<CurrentStudio | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [users, setUsers] = useState<Profile[]>([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [selectedImage, setSelectedImage] = useState<File | null>(null);
  const [sourceLeadId, setSourceLeadId] = useState<string | null>(null);
  const [sourceLeadName, setSourceLeadName] = useState("");

  const [form, setForm] = useState<TicketForm>({
    musteri_ad_soyad: "",
    musteri_telefon: "",
    musteri_kaynagi: "sosyal_medya",
    tasarimci_id: "",
    toplam_ucret: "",
    garanti_kapsaminda: false,
    tasarimci_notu: "",
  });

  const [sessions, setSessions] = useState<SessionForm[]>([
    createDefaultSession(1),
  ]);

  const [payments, setPayments] = useState<PaymentForm[]>([
    {
      odeme_tarihi: getTodayForInput(),
      odeme_tutari: "",
      odeme_yontemi: "nakit",
      session_number: null,
    },
  ]);

  useEffect(() => {
    loadData();
  }, []);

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

    const currentProfile: Profile = {
      id: currentStudio.member_id,
      full_name: currentStudio.full_name,
      email: currentStudio.email || "",
      role: studioRoleToOldRole(currentStudio.role),
      is_active: true,
    };

    setProfile(currentProfile);

    const staff = await getStudioStaff(currentStudio.studio_id);
    const cleanUsers: Profile[] = staff.map((member) => ({
      id: member.member_id,
      full_name: member.full_name,
      email: member.email || "",
      role: studioRoleToOldRole(member.role),
      is_active: member.is_active,
    }));

    setUsers(cleanUsers);

    const activeUsers = cleanUsers.filter((user) => user.is_active);
    const firstDesigner =
      activeUsers.find((user) => user.role === "tasarimci") ||
      activeUsers.find((user) => user.role === "admin") ||
      activeUsers.find((user) => user.role === "owner");

    const canChoose =
      currentStudio.role === "owner" || currentStudio.role === "admin";

    const defaultDesignerId = canChoose
      ? firstDesigner?.id || ""
      : currentStudio.member_id;

    setForm((previous) => ({
      ...previous,
      tasarimci_id: defaultDesignerId,
    }));

    const leadId =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search).get("lead_id")
        : null;

    if (leadId) {
      const { data: leadData, error: leadError } = await supabase.rpc(
        "get_sales_lead_for_conversion",
        { p_lead_id: leadId }
      );

      if (leadError) {
        setErrorMessage(
          `Potansiyel müşteri bilgileri alınamadı: ${leadError.message}`
        );
      } else {
        const lead = Array.isArray(leadData)
          ? ((leadData[0] || null) as LeadPrefillRow | null)
          : ((leadData || null) as LeadPrefillRow | null);

        if (lead && lead.studio_id === currentStudio.studio_id) {
          const leadNote = [
            lead.tattoo_idea
              ? `Dövme fikri: ${lead.tattoo_idea}`
              : "",
            lead.body_area ? `Dövme bölgesi: ${lead.body_area}` : "",
            "Potansiyel müşteri kaydından bilete dönüştürüldü.",
          ]
            .filter(Boolean)
            .join("\n");

          setSourceLeadId(lead.lead_id);
          setSourceLeadName(lead.customer_name);

          setForm((previous) => ({
            ...previous,
            musteri_ad_soyad: lead.customer_name || "",
            musteri_telefon: lead.customer_phone || "",
            musteri_kaynagi: saasSourceToOld(lead.source),
            tasarimci_id: canChoose
              ? lead.designer_member_id || defaultDesignerId
              : currentStudio.member_id,
            toplam_ucret:
              Number(lead.estimated_price || 0) > 0
                ? String(Number(lead.estimated_price || 0))
                : "",
            tasarimci_notu: leadNote,
          }));

          setSessions((previous) =>
            previous.map((session, index) =>
              index === 0
                ? {
                    ...session,
                    notes: leadNote,
                  }
                : session
            )
          );
        }
      }
    }

    setLoading(false);
  }

  const tasarimcilar = useMemo(
    () =>
      users.filter(
        (user) =>
          user.is_active &&
          (user.role === "owner" ||
            user.role === "admin" ||
            user.role === "tasarimci")
      ),
    [users]
  );

  const dovmeciler = useMemo(
    () => users.filter((user) => user.is_active && user.role === "dovmeci"),
    [users]
  );

  const canChooseDesigner =
    profile?.role === "owner" || profile?.role === "admin";

  const toplamUcretNumber = Number(form.toplam_ucret || 0);

  // Tek seanslı bir işte seans tutarı boş bırakılırsa ana bilet
  // toplamı seans tutarı olarak kabul edilir. Çok seanslı işlerde
  // ise her seansın tutarı ayrı ayrı girilir.
  const toplamPlanlanan =
    sessions.length === 1
      ? Number(sessions[0]?.planned_amount || toplamUcretNumber || 0)
      : sessions.reduce(
          (total, session) =>
            total + Number(session.planned_amount || 0),
          0
        );
  const toplamAlinan = payments.reduce(
    (total, payment) => total + Number(payment.odeme_tutari || 0),
    0
  );
  const toplamNakit = payments.reduce(
    (total, payment) =>
      payment.odeme_yontemi === "nakit"
        ? total + Number(payment.odeme_tutari || 0)
        : total,
    0
  );
  const toplamKart = payments.reduce(
    (total, payment) =>
      payment.odeme_yontemi === "kart"
        ? total + Number(payment.odeme_tutari || 0)
        : total,
    0
  );
  const toplamKalan = toplamUcretNumber - toplamAlinan;

  function formatPrice(value: number) {
    return `${Number(value || 0).toLocaleString("tr-TR")} TL`;
  }

  function updateForm<K extends keyof TicketForm>(
    key: K,
    value: TicketForm[K]
  ) {
    setForm((previous) => ({ ...previous, [key]: value }));
    setErrorMessage("");
    setSuccessMessage("");
  }

  function updateSession<K extends keyof SessionForm>(
    clientKey: string,
    key: K,
    value: SessionForm[K]
  ) {
    setSessions((previous) =>
      previous.map((session) =>
        session.client_key === clientKey
          ? { ...session, [key]: value }
          : session
      )
    );
  }

  function addSession() {
    const nextNumber = sessions.length + 1;
    const lastSession = sessions[sessions.length - 1];
    const nextSession = createDefaultSession(nextNumber);

    if (lastSession) {
      nextSession.appointment_date = lastSession.appointment_date;
      nextSession.appointment_time = lastSession.appointment_time;
      nextSession.artist_member_id = lastSession.artist_member_id;
    }

    setSessions((previous) => [...previous, nextSession]);
  }

  function removeSession(clientKey: string) {
    if (sessions.length === 1) {
      setErrorMessage("Bilette en az bir seans bulunmalıdır.");
      return;
    }

    const removed = sessions.find((session) => session.client_key === clientKey);
    const remaining = sessions
      .filter((session) => session.client_key !== clientKey)
      .map((session, index) => ({
        ...session,
        session_number: index + 1,
        session_title:
          session.session_title === `${session.session_number}. Seans`
            ? `${index + 1}. Seans`
            : session.session_title,
      }));

    const numberMap = new Map<number, number>();
    remaining.forEach((session) => {
      const oldSession = sessions.find(
        (item) => item.client_key === session.client_key
      );
      if (oldSession) numberMap.set(oldSession.session_number, session.session_number);
    });

    setSessions(remaining);
    setPayments((previous) =>
      previous.map((payment) => {
        if (payment.session_number === removed?.session_number) {
          return { ...payment, session_number: null };
        }

        if (payment.session_number !== null) {
          return {
            ...payment,
            session_number:
              numberMap.get(payment.session_number) ?? payment.session_number,
          };
        }

        return payment;
      })
    );
  }

  function updatePayment(
    index: number,
    key: keyof PaymentForm,
    value: string | number | null
  ) {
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
        odeme_tarihi: getTodayForInput(),
        odeme_tutari: "",
        odeme_yontemi: "nakit",
        session_number: null,
      },
    ]);
  }

  function removePayment(index: number) {
    setPayments((previous) =>
      previous.length === 1
        ? [
            {
              odeme_tarihi: getTodayForInput(),
              odeme_tutari: "",
              odeme_yontemi: "nakit",
              session_number: null,
            },
          ]
        : previous.filter((_, paymentIndex) => paymentIndex !== index)
    );
  }

  async function uploadImage() {
    if (!selectedImage) return null;
    if (!studio) throw new Error("Stüdyo bilgisi bulunamadı.");

    const supabase = createClient();
    const fileExt = selectedImage.name.split(".").pop() || "jpg";
    const filePath = `${studio.studio_id}/tickets/${crypto.randomUUID()}.${fileExt.toLowerCase()}`;

    const { error } = await supabase.storage
      .from("studio-assets")
      .upload(filePath, selectedImage, {
        cacheControl: "3600",
        upsert: false,
      });

    if (error) throw new Error(error.message);
    return filePath;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setErrorMessage("");
    setSuccessMessage("");

    try {
      if (!profile || !studio) throw new Error("Oturum bulunamadı.");
      if (!form.musteri_ad_soyad.trim())
        throw new Error("Müşteri adı soyadı zorunlu.");
      if (!form.musteri_telefon.trim())
        throw new Error("Müşteri telefonu zorunlu.");
      if (sessions.length === 0) throw new Error("En az bir seans zorunlu.");

      const invalidSession = sessions.find(
        (session) => !session.appointment_date
      );
      if (invalidSession) {
        throw new Error(`${invalidSession.session_number}. seans tarihi zorunlu.`);
      }

      const finalDesignerId = canChooseDesigner
        ? form.tasarimci_id
        : profile.id;
      if (!finalDesignerId) throw new Error("Tasarımcı seçimi zorunlu.");

      if (!toplamUcretNumber || toplamUcretNumber <= 0) {
        throw new Error("Toplam ücret sıfırdan büyük olmalı.");
      }

      const firstSession = sessions[0];
      const imageUrl = await uploadImage();
      const supabase = createClient();

      const validPayments = payments
        .map((payment) => ({
          paid_date: payment.odeme_tarihi,
          amount: Number(payment.odeme_tutari || 0),
          method: payment.odeme_yontemi,
          session_number: payment.session_number,
        }))
        .filter((payment) => payment.paid_date && payment.amount > 0);

      const sessionPayload = sessions.map((session) => ({
        session_number: session.session_number,
        session_title:
          session.session_title.trim() ||
          `${session.session_number}. Seans`,
        appointment_date: session.appointment_date,
        appointment_time: session.appointment_time || null,
        artist_member_id: session.artist_member_id || null,
        status: session.status,
        planned_amount:
          sessions.length === 1 &&
          Number(session.planned_amount || 0) <= 0
            ? toplamUcretNumber
            : Number(session.planned_amount || 0),
        notes: session.notes.trim() || null,
      }));

      // Çok seanslı işlerde sanatçı tutarlarının doğru raporlanabilmesi
      // için aktif seansların fiyat dağılımı ana bilet toplamına eşit olmalı.
      if (sessions.length > 1) {
        const activeSessions = sessionPayload.filter(
          (session) => session.status !== "cancelled"
        );

        if (
          activeSessions.some(
            (session) => Number(session.planned_amount || 0) <= 0
          )
        ) {
          throw new Error(
            "Çok seanslı işlerde her aktif seans için planlanan tutar girilmelidir."
          );
        }

        const activePlannedTotal = activeSessions.reduce(
          (total, session) =>
            total + Number(session.planned_amount || 0),
          0
        );

        if (
          Math.abs(activePlannedTotal - toplamUcretNumber) > 0.01
        ) {
          throw new Error(
            "Aktif seans tutarlarının toplamı bilet toplam ücretine eşit olmalıdır."
          );
        }
      }

      const { data, error } = await supabase.rpc(
        "create_yeni_bilet_page_ticket_v2",
        {
          target_studio_id: studio.studio_id,
          p_customer_name: form.musteri_ad_soyad.trim(),
          p_customer_phone: form.musteri_telefon.trim(),
          p_source: oldSourceToSaas(form.musteri_kaynagi),
          p_tattoo_date: firstSession.appointment_date,
          p_appointment_time: firstSession.appointment_time || null,
          p_status: "bekliyor",
          p_designer_member_id: finalDesignerId,
          p_artist_member_id: firstSession.artist_member_id || null,
          p_price: toplamUcretNumber,
          p_has_guarantee: form.garanti_kapsaminda,
          p_image_url: imageUrl,
          p_designer_note: form.tasarimci_notu.trim() || null,
          p_sessions: sessionPayload,
          p_payments: validPayments,
        }
      );

      if (error) throw new Error(error.message);

      const createdTicket = Array.isArray(data)
        ? ((data[0] || null) as CreatedTicketRow | null)
        : ((data || null) as CreatedTicketRow | null);

      if (!createdTicket?.ticket_id) {
        throw new Error("Bilet oluşturuldu ancak bilet kimliği alınamadı.");
      }

      if (sourceLeadId) {
        const { error: conversionError } = await supabase.rpc(
          "mark_sales_lead_converted",
          {
            p_lead_id: sourceLeadId,
            p_ticket_id: createdTicket.ticket_id,
          }
        );

        if (conversionError) {
          console.error(
            "Potansiyel müşteri dönüşüm bağlantısı kurulamadı:",
            conversionError.message
          );
        }
      }

      setSuccessMessage(`${createdTicket.ticket_no} numaralı bilet oluşturuldu.`);
      router.push(`/biletler/${createdTicket.ticket_id}`);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Bilet oluşturulamadı."
      );
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <main className="min-h-screen elegant-page text-white flex items-center justify-center p-4 md:p-6">
        <div className="rounded-[2rem] elegant-card p-6 md:p-8">
          <h1 className="text-2xl font-bold">Yeni bilet sayfası yükleniyor...</h1>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen elegant-page text-white p-4 md:p-6">
      <div className="mx-auto max-w-6xl">
        <div className="mb-8">
          <p className="inline-flex rounded-full elegant-badge-gold px-3 py-1 text-xs font-semibold">
            Yeni kayıt
          </p>
          <h1 className="text-3xl md:text-4xl font-black mt-4">
            Yeni Bilet Oluştur
          </h1>
          <p className="text-zinc-400 mt-2 text-sm md:text-base">
            Tek seanslı veya çok seanslı dövme işini aynı bilet altında planla.
          </p>
          {profile && (
            <p className="text-zinc-500 mt-2 text-xs md:text-sm">
              Giriş yapan: {profile.full_name} / {roleLabel(profile.role)}
            </p>
          )}
        </div>

        {sourceLeadId ? (
          <div className="mb-6 rounded-3xl border border-sky-500/30 bg-sky-500/10 p-5 text-sky-100">
            <p className="font-black">Potansiyel müşteri kaydı içe aktarıldı</p>
            <p className="mt-2 text-sm text-sky-100/80">
              {sourceLeadName || "Müşteri"} için ad, telefon, kaynak,
              tasarımcı, teklif tutarı ve tasarım notu otomatik dolduruldu.
              Seans tarihini ve ödeme bilgilerini kontrol ederek bileti oluştur.
            </p>
          </div>
        ) : null}

        {errorMessage && (
          <div className="rounded-3xl bg-red-500/10 border border-red-500/30 p-5 mb-6 text-red-100">
            {errorMessage}
          </div>
        )}
        {successMessage && (
          <div className="rounded-3xl bg-emerald-500/10 border border-emerald-500/30 p-5 mb-6 text-emerald-100">
            {successMessage}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          <section className="rounded-[2rem] elegant-card p-4 md:p-6">
            <h2 className="text-xl md:text-2xl font-black mb-4">
              Müşteri Bilgileri
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Field label="Müşteri Ad Soyad">
                <input
                  value={form.musteri_ad_soyad}
                  onChange={(event) =>
                    updateForm("musteri_ad_soyad", event.target.value)
                  }
                  required
                  className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
                />
              </Field>
              <Field label="Telefon">
                <input
                  value={form.musteri_telefon}
                  onChange={(event) =>
                    updateForm("musteri_telefon", event.target.value)
                  }
                  required
                  className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
                />
              </Field>
              <Field label="Müşteri Kaynağı">
                <select
                  value={form.musteri_kaynagi}
                  onChange={(event) =>
                    updateForm(
                      "musteri_kaynagi",
                      event.target.value as MusteriKaynagi
                    )
                  }
                  className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
                >
                  <option value="sosyal_medya">Sosyal medya</option>
                  <option value="kapi">Kapı müşterisi</option>
                  <option value="diger">Diğer</option>
                </select>
              </Field>
            </div>
          </section>

          <section className="rounded-[2rem] elegant-card p-4 md:p-6">
            <h2 className="text-xl md:text-2xl font-black mb-4">Tasarımcı</h2>
            {canChooseDesigner ? (
              <select
                value={form.tasarimci_id}
                onChange={(event) =>
                  updateForm("tasarimci_id", event.target.value)
                }
                required
                className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
              >
                <option value="">Tasarımcı seç</option>
                {tasarimcilar.map((designer) => (
                  <option key={designer.id} value={designer.id}>
                    {designer.full_name} / {roleLabel(designer.role)}
                  </option>
                ))}
              </select>
            ) : (
              <div className="rounded-2xl elegant-card-soft p-4">
                {profile?.full_name} — bilet otomatik olarak sana atanır.
              </div>
            )}
          </section>

          <section className="rounded-[2rem] elegant-card p-4 md:p-6">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 mb-5">
              <div>
                <h2 className="text-xl md:text-2xl font-black">Seans Planı</h2>
                <p className="text-zinc-500 text-sm mt-1">
                  Tek seanslı işte yalnızca 1. Seans kalır. Uzun işlerde yeni seans ekle.
                </p>
              </div>
              <button
                type="button"
                onClick={addSession}
                className="rounded-2xl border border-yellow-400/30 bg-yellow-400/10 px-5 py-3 font-bold text-yellow-200"
              >
                + Yeni Seans
              </button>
            </div>

            <div className="space-y-4">
              {sessions.map((session) => (
                <div
                  key={session.client_key}
                  className="rounded-3xl elegant-card-soft p-4 md:p-5"
                >
                  <div className="flex items-center justify-between gap-3 mb-4">
                    <div>
                      <p className="text-lg font-black">
                        {session.session_number}. Seans
                      </p>
                      <p className="text-xs text-zinc-500 mt-1">
                        {sessionStatusLabel(session.status)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeSession(session.client_key)}
                      disabled={sessions.length === 1}
                      className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-200 disabled:opacity-40"
                    >
                      Seansı Kaldır
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
                    <Field label="Seans Başlığı">
                      <input
                        value={session.session_title}
                        onChange={(event) =>
                          updateSession(
                            session.client_key,
                            "session_title",
                            event.target.value
                          )
                        }
                        className="w-full rounded-2xl elegant-input px-4 py-3 text-white"
                      />
                    </Field>
                    <Field label="Tarih">
                      <input
                        type="date"
                        value={session.appointment_date}
                        onChange={(event) =>
                          updateSession(
                            session.client_key,
                            "appointment_date",
                            event.target.value
                          )
                        }
                        required
                        className="w-full rounded-2xl elegant-input px-4 py-3 text-white"
                      />
                    </Field>
                    <Field label="Saat">
                      <input
                        type="time"
                        value={session.appointment_time}
                        onChange={(event) =>
                          updateSession(
                            session.client_key,
                            "appointment_time",
                            event.target.value
                          )
                        }
                        className="w-full rounded-2xl elegant-input px-4 py-3 text-white"
                      />
                    </Field>
                    <Field label="Dövmeci">
                      <select
                        value={session.artist_member_id}
                        onChange={(event) =>
                          updateSession(
                            session.client_key,
                            "artist_member_id",
                            event.target.value
                          )
                        }
                        className="w-full rounded-2xl elegant-input px-4 py-3 text-white"
                      >
                        <option value="">Daha sonra atanacak</option>
                        {dovmeciler.map((artist) => (
                          <option key={artist.id} value={artist.id}>
                            {artist.full_name}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Seans Durumu">
                      <select
                        value={session.status}
                        onChange={(event) =>
                          updateSession(
                            session.client_key,
                            "status",
                            event.target.value as SessionStatus
                          )
                        }
                        className="w-full rounded-2xl elegant-input px-4 py-3 text-white"
                      >
                        <option value="planned">Planlandı</option>
                        <option value="completed">Tamamlandı</option>
                        <option value="postponed">Ertelendi</option>
                        <option value="cancelled">İptal Edildi</option>
                      </select>
                    </Field>
                    <Field label="Planlanan Seans Tutarı">
                      <input
                        type="number"
                        min="0"
                        value={session.planned_amount}
                        onChange={(event) =>
                          updateSession(
                            session.client_key,
                            "planned_amount",
                            event.target.value
                          )
                        }
                        className="w-full rounded-2xl elegant-input px-4 py-3 text-white"
                        placeholder="Opsiyonel"
                      />
                    </Field>
                    <div className="md:col-span-2">
                      <Field label="Seans Notu">
                        <input
                          value={session.notes}
                          onChange={(event) =>
                            updateSession(
                              session.client_key,
                              "notes",
                              event.target.value
                            )
                          }
                          className="w-full rounded-2xl elegant-input px-4 py-3 text-white"
                        />
                      </Field>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-[2rem] elegant-card p-4 md:p-6">
            <h2 className="text-xl md:text-2xl font-black mb-4">
              Ücret ve Garanti
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Field label="Ana Bilet Toplam Ücreti">
                <input
                  type="number"
                  min="0"
                  value={form.toplam_ucret}
                  onChange={(event) =>
                    updateForm("toplam_ucret", event.target.value)
                  }
                  required
                  className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
                />
              </Field>
              <button
                type="button"
                onClick={() =>
                  updateForm(
                    "garanti_kapsaminda",
                    !form.garanti_kapsaminda
                  )
                }
                className={
                  form.garanti_kapsaminda
                    ? "rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-4 text-left font-semibold text-emerald-200"
                    : "rounded-2xl border border-white/10 bg-black/30 px-4 py-4 text-left font-semibold text-zinc-300"
                }
              >
                {form.garanti_kapsaminda
                  ? "Garanti kapsamında"
                  : "Garanti kapsamında değil"}
              </button>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-6 gap-3 mt-5">
              <MiniCard label="Toplam" value={formatPrice(toplamUcretNumber)} />
              <MiniCard label="Seans Planı" value={formatPrice(toplamPlanlanan)} />
              <MiniCard label="Alınan" value={formatPrice(toplamAlinan)} />
              <MiniCard label="Nakit" value={formatPrice(toplamNakit)} />
              <MiniCard label="Kart" value={formatPrice(toplamKart)} />
              <MiniCard label="Kalan" value={formatPrice(toplamKalan)} />
            </div>

            {toplamPlanlanan > 0 && toplamPlanlanan !== toplamUcretNumber && (
              <div className="mt-4 rounded-2xl border border-yellow-500/30 bg-yellow-500/10 p-4 text-sm text-yellow-100">
                Seanslara dağıtılan toplam {formatPrice(toplamPlanlanan)}, ana bilet toplamı ise {formatPrice(toplamUcretNumber)}. Bu fark genel bakiyeyi bozmaz; finansal gerçek ana bilet toplamıdır.
              </div>
            )}
          </section>

          <section className="rounded-[2rem] elegant-card p-4 md:p-6">
            <div className="flex items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="text-xl md:text-2xl font-black">Ödemeler</h2>
                <p className="text-zinc-500 text-sm mt-1">
                  Ödemeyi genel bilete veya belirli bir seansa bağlayabilirsin.
                </p>
              </div>
              <button
                type="button"
                onClick={addPayment}
                className="rounded-2xl border border-white/10 px-4 py-3 font-semibold"
              >
                Ödeme Ekle
              </button>
            </div>

            <div className="space-y-3">
              {payments.map((payment, index) => (
                <div
                  key={index}
                  className="grid grid-cols-1 md:grid-cols-5 gap-3 rounded-3xl elegant-card-soft p-4"
                >
                  <Field label="Ödeme Tarihi">
                    <input
                      type="date"
                      value={payment.odeme_tarihi}
                      onChange={(event) =>
                        updatePayment(index, "odeme_tarihi", event.target.value)
                      }
                      className="w-full rounded-2xl elegant-input px-4 py-3 text-white"
                    />
                  </Field>
                  <Field label="Tutar">
                    <input
                      type="number"
                      min="0"
                      value={payment.odeme_tutari}
                      onChange={(event) =>
                        updatePayment(index, "odeme_tutari", event.target.value)
                      }
                      className="w-full rounded-2xl elegant-input px-4 py-3 text-white"
                    />
                  </Field>
                  <Field label="Yöntem">
                    <select
                      value={payment.odeme_yontemi}
                      onChange={(event) =>
                        updatePayment(
                          index,
                          "odeme_yontemi",
                          event.target.value as OdemeYontemi
                        )
                      }
                      className="w-full rounded-2xl elegant-input px-4 py-3 text-white"
                    >
                      <option value="nakit">Nakit</option>
                      <option value="kart">Kart</option>
                    </select>
                  </Field>
                  <Field label="Bağlı Olduğu Yer">
                    <select
                      value={payment.session_number ?? ""}
                      onChange={(event) =>
                        updatePayment(
                          index,
                          "session_number",
                          event.target.value ? Number(event.target.value) : null
                        )
                      }
                      className="w-full rounded-2xl elegant-input px-4 py-3 text-white"
                    >
                      <option value="">Genel bilet ödemesi</option>
                      {sessions.map((session) => (
                        <option
                          key={session.client_key}
                          value={session.session_number}
                        >
                          {session.session_number}. Seans
                        </option>
                      ))}
                    </select>
                  </Field>
                  <div className="flex items-end">
                    <button
                      type="button"
                      onClick={() => removePayment(index)}
                      className="w-full rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-red-200"
                    >
                      Kaldır
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-[2rem] elegant-card p-4 md:p-6">
            <h2 className="text-xl md:text-2xl font-black mb-4">
              Görsel ve Not
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Field label="Dövme Görseli">
                <input
                  type="file"
                  accept="image/*"
                  onChange={(event) =>
                    setSelectedImage(event.target.files?.[0] || null)
                  }
                  className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
                />
              </Field>
              <Field label="Tasarımcı Notu">
                <textarea
                  value={form.tasarimci_notu}
                  onChange={(event) =>
                    updateForm("tasarimci_notu", event.target.value)
                  }
                  rows={5}
                  className="w-full rounded-2xl elegant-input px-4 py-4 text-white resize-none"
                />
              </Field>
            </div>
          </section>

          <div className="flex flex-col md:flex-row gap-3 md:justify-end">
            <a
              href="/biletler"
              className="rounded-2xl border border-white/10 px-6 py-4 text-center font-semibold"
            >
              Vazgeç
            </a>
            <button
              type="submit"
              disabled={saving}
              className="rounded-2xl elegant-button-gold px-8 py-4 font-black disabled:opacity-50"
            >
              {saving ? "Bilet oluşturuluyor..." : "Bileti Oluştur"}
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="block text-sm text-zinc-400 mb-2">{label}</label>
      {children}
    </div>
  );
}

function MiniCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl elegant-card-soft p-4">
      <p className="text-xs text-zinc-500">{label}</p>
      <p className="font-bold mt-1">{value}</p>
    </div>
  );
}
