"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import TicketImagePreview from "../../components/TicketImagePreview";
import { createClient } from "../../lib/supabase/client";
import {
  getCurrentStudio,
  getPanelPathByRole,
  type CurrentStudio,
} from "../../lib/saas/studio";

type SessionStatus =
  | "planned"
  | "completed"
  | "postponed"
  | "cancelled";

type TicketStatus =
  | "bekliyor"
  | "devam_ediyor"
  | "yapildi"
  | "iptal";

type StatusFilter = "all" | SessionStatus;

type ArtistSession = {
  session_id: string;
  ticket_id: string;
  ticket_no: string;
  studio_id: string;

  session_number: number;
  session_title: string;
  appointment_date: string;
  appointment_time: string | null;
  session_status: SessionStatus;
  session_notes: string | null;

  ticket_status: TicketStatus;
  has_guarantee: boolean;
  image_url: string | null;

  designer_member_id: string | null;
  designer_name: string | null;
  designer_email: string | null;

  visible_session_price: number | null;
  refresh_count: number;

  ticket_created_at: string;
  session_created_at: string;
};

type ArtistSessionRow = Omit<
  ArtistSession,
  "session_number" | "visible_session_price" | "refresh_count"
> & {
  session_number: number | string;
  visible_session_price: number | string | null;
  refresh_count: number | string | null;
};

type StudioSettings = {
  artist_can_see_completed_price: boolean | null;
};

const MONTH_NAMES = [
  "Ocak",
  "Şubat",
  "Mart",
  "Nisan",
  "Mayıs",
  "Haziran",
  "Temmuz",
  "Ağustos",
  "Eylül",
  "Ekim",
  "Kasım",
  "Aralık",
];

const DAY_NAMES = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];

function formatCurrency(value: number | null | undefined) {
  return new Intl.NumberFormat("tr-TR", {
    style: "currency",
    currency: "TRY",
    maximumFractionDigits: 0,
  }).format(Number(value || 0));
}

function formatDate(value: string | null | undefined) {
  if (!value) return "-";

  const date = new Date(`${value.slice(0, 10)}T12:00:00`);

  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleDateString("tr-TR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

function formatTime(value: string | null | undefined) {
  if (!value) return "Saat yok";

  return value.slice(0, 5);
}

function toDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function createMonthDays(monthDate: Date) {
  const year = monthDate.getFullYear();
  const month = monthDate.getMonth();

  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);
  const leadingEmptyDays = (firstDay.getDay() + 6) % 7;

  const days: Array<Date | null> = [];

  for (let index = 0; index < leadingEmptyDays; index += 1) {
    days.push(null);
  }

  for (let day = 1; day <= lastDay.getDate(); day += 1) {
    days.push(new Date(year, month, day));
  }

  while (days.length % 7 !== 0) {
    days.push(null);
  }

  return days;
}

function sessionStatusLabel(status: SessionStatus) {
  if (status === "planned") return "Planlandı";
  if (status === "completed") return "Tamamlandı";
  if (status === "postponed") return "Ertelendi";

  return "İptal";
}

function sessionStatusClass(status: SessionStatus) {
  if (status === "completed") {
    return "border-emerald-500/30 bg-emerald-500/10 text-emerald-200";
  }

  if (status === "postponed") {
    return "border-orange-500/30 bg-orange-500/10 text-orange-200";
  }

  if (status === "cancelled") {
    return "border-red-500/30 bg-red-500/10 text-red-200";
  }

  return "border-yellow-400/30 bg-yellow-400/10 text-yellow-300";
}

function ticketStatusLabel(status: TicketStatus) {
  if (status === "devam_ediyor") return "Devam Ediyor";
  if (status === "yapildi") return "Yapıldı";
  if (status === "iptal") return "İptal";

  return "Bekliyor";
}

function ticketStatusClass(status: TicketStatus) {
  if (status === "devam_ediyor") {
    return "border-sky-500/30 bg-sky-500/10 text-sky-200";
  }

  if (status === "yapildi") {
    return "border-emerald-500/30 bg-emerald-500/10 text-emerald-200";
  }

  if (status === "iptal") {
    return "border-red-500/30 bg-red-500/10 text-red-200";
  }

  return "border-yellow-500/30 bg-yellow-500/10 text-yellow-200";
}

export default function DovmeciPanelPage() {
  const router = useRouter();

  const [currentStudio, setCurrentStudio] =
    useState<CurrentStudio | null>(null);

  const [sessions, setSessions] = useState<ArtistSession[]>([]);
  const [canSeeCompletedPrice, setCanSeeCompletedPrice] =
    useState(false);

  const [displayedMonth, setDisplayedMonth] = useState(() => {
    const today = new Date();

    return new Date(today.getFullYear(), today.getMonth(), 1);
  });

  const [selectedDay, setSelectedDay] = useState("");
  const [statusFilter, setStatusFilter] =
    useState<StatusFilter>("all");

  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    loadPage();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function loadPage() {
    setLoading(true);
    setErrorMessage("");

    const supabase = createClient();
    const studio = await getCurrentStudio();

    if (!studio) {
      router.replace("/login");
      return;
    }

    if (studio.account_type === "individual") {
      router.replace("/solo-panel");
      return;
    }

    if (
      studio.studio_status === "suspended" ||
      studio.studio_status === "cancelled"
    ) {
      router.replace("/abonelik");
      return;
    }

    if (studio.role !== "artist") {
      router.replace(getPanelPathByRole(studio.role));
      return;
    }

    setCurrentStudio(studio);

    const [
      { data: settingsData, error: settingsError },
      { data: sessionData, error: sessionError },
    ] = await Promise.all([
      supabase
        .from("studio_settings")
        .select("artist_can_see_completed_price")
        .eq("studio_id", studio.studio_id)
        .maybeSingle(),

      supabase.rpc("get_dovmeci_panel_sessions", {
        target_studio_id: studio.studio_id,
        p_start_date: null,
        p_end_date: null,
      }),
    ]);

    if (settingsError) {
      console.error(
        "Dövmeci fiyat yetkisi yükleme hatası:",
        settingsError.message
      );
    }

    const loadedSettings = settingsData as StudioSettings | null;

    setCanSeeCompletedPrice(
      loadedSettings?.artist_can_see_completed_price ?? false
    );

    if (sessionError) {
      setErrorMessage(sessionError.message);
      setSessions([]);
      setLoading(false);
      return;
    }

    const cleanSessions = (
      (sessionData || []) as ArtistSessionRow[]
    )
      .map((session) => ({
        ...session,
        session_number: Number(session.session_number || 0),
        visible_session_price:
          session.visible_session_price === null
            ? null
            : Number(session.visible_session_price || 0),
        refresh_count: Number(session.refresh_count || 0),
        session_title:
          session.session_title ||
          `${Number(session.session_number || 0)}. Seans`,
      }))
      .sort((firstSession, secondSession) => {
        const firstValue = `${firstSession.appointment_date} ${
          firstSession.appointment_time || "99:99"
        }`;

        const secondValue = `${secondSession.appointment_date} ${
          secondSession.appointment_time || "99:99"
        }`;

        return firstValue.localeCompare(secondValue);
      });

    setSessions(cleanSessions);
    setLoading(false);
  }

  const statusFilteredSessions = useMemo(() => {
    if (statusFilter === "all") return sessions;

    return sessions.filter(
      (session) => session.session_status === statusFilter
    );
  }, [sessions, statusFilter]);

  const sessionsByDate = useMemo(() => {
    const map = new Map<string, ArtistSession[]>();

    statusFilteredSessions.forEach((session) => {
      const dateKey = session.appointment_date.slice(0, 10);

      if (!dateKey) return;

      const existing = map.get(dateKey) || [];

      existing.push(session);
      map.set(dateKey, existing);
    });

    map.forEach((daySessions) => {
      daySessions.sort((firstSession, secondSession) =>
        formatTime(firstSession.appointment_time).localeCompare(
          formatTime(secondSession.appointment_time)
        )
      );
    });

    return map;
  }, [statusFilteredSessions]);

  const monthDays = useMemo(
    () => createMonthDays(displayedMonth),
    [displayedMonth]
  );

  const filteredSessions = useMemo(() => {
    return statusFilteredSessions.filter((session) => {
      const sessionDate = session.appointment_date.slice(0, 10);

      const matchesSelectedDay =
        !selectedDay || sessionDate === selectedDay;

      const matchesStartDate =
        !startDate || sessionDate >= startDate;

      const matchesEndDate =
        !endDate || sessionDate <= endDate;

      return (
        matchesSelectedDay &&
        matchesStartDate &&
        matchesEndDate
      );
    });
  }, [
    statusFilteredSessions,
    selectedDay,
    startDate,
    endDate,
  ]);

  const summary = useMemo(() => {
    const uniqueJobCount = new Set(
      filteredSessions.map((session) => session.ticket_id)
    ).size;

    const plannedCount = filteredSessions.filter(
      (session) => session.session_status === "planned"
    ).length;

    const completedCount = filteredSessions.filter(
      (session) => session.session_status === "completed"
    ).length;

    const postponedCount = filteredSessions.filter(
      (session) => session.session_status === "postponed"
    ).length;

    const cancelledCount = filteredSessions.filter(
      (session) => session.session_status === "cancelled"
    ).length;

    const completedRevenue = filteredSessions.reduce(
      (total, session) => {
        if (session.session_status !== "completed") return total;

        return total + Number(session.visible_session_price || 0);
      },
      0
    );

    return {
      uniqueJobCount,
      totalSessionCount: filteredSessions.length,
      plannedCount,
      completedCount,
      postponedCount,
      cancelledCount,
      completedRevenue,
    };
  }, [filteredSessions]);

  function goToPreviousMonth() {
    setDisplayedMonth(
      (current) =>
        new Date(
          current.getFullYear(),
          current.getMonth() - 1,
          1
        )
    );
  }

  function goToNextMonth() {
    setDisplayedMonth(
      (current) =>
        new Date(
          current.getFullYear(),
          current.getMonth() + 1,
          1
        )
    );
  }

  function goToCurrentMonth() {
    const today = new Date();

    setDisplayedMonth(
      new Date(today.getFullYear(), today.getMonth(), 1)
    );

    setSelectedDay("");
  }

  function selectCalendarDay(date: Date) {
    const dateKey = toDateKey(date);

    setSelectedDay((current) =>
      current === dateKey ? "" : dateKey
    );
  }

  function clearFilters() {
    setSelectedDay("");
    setStartDate("");
    setEndDate("");
    setStatusFilter("all");
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-neutral-950 px-4 py-8 text-white">
        <div className="mx-auto max-w-7xl">
          <div className="rounded-3xl border border-white/10 bg-white/[0.04] p-6">
            Dövmeci seansları yükleniyor...
          </div>
        </div>
      </main>
    );
  }

  if (!currentStudio) return null;

  const currentTodayKey = toDateKey(new Date());

  return (
    <main className="min-h-screen bg-neutral-950 px-4 py-8 text-white">
      <div className="mx-auto max-w-7xl">
        <header className="mb-8">
          <div className="mb-4 inline-flex rounded-full border border-yellow-400/30 bg-yellow-400/10 px-4 py-2 text-sm font-bold text-yellow-300">
            Dövmeci Paneli
          </div>

          <h1 className="text-4xl font-black">
            Atanan Seanslar
          </h1>

          <p className="mt-3 max-w-3xl text-sm leading-6 text-neutral-300">
            Sana atanmış tek veya çok seanslı dövme çalışmalarını,
            seans tarihlerini ve tasarım görsellerini buradan takip
            edebilirsin.
          </p>

          <p className="mt-2 text-xs text-neutral-500">
            Müşteri bilgileri gizlidir. Aynı dövme işinin farklı
            seansları ayrı kayıtlar olarak gösterilir.
          </p>
        </header>

        {errorMessage ? (
          <div className="mb-6 rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
            {errorMessage}
          </div>
        ) : null}

        <section className="mb-6 rounded-3xl border border-white/10 bg-white/[0.04] p-4 md:p-6">
          <div className="mb-5 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="text-xl font-black">
                Aylık Seans Takvimi
              </h2>

              <p className="mt-1 text-sm text-neutral-400">
                Bir güne tıklayarak yalnızca o gün sana atanmış
                seansları görüntüleyebilirsin.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={goToPreviousMonth}
                className="rounded-xl border border-white/10 px-3 py-2 text-sm font-bold text-neutral-300 transition hover:bg-white/10"
              >
                ←
              </button>

              <button
                type="button"
                onClick={goToCurrentMonth}
                className="rounded-xl border border-white/10 px-4 py-2 text-sm font-bold text-neutral-300 transition hover:bg-white/10"
              >
                Bugün
              </button>

              <button
                type="button"
                onClick={goToNextMonth}
                className="rounded-xl border border-white/10 px-3 py-2 text-sm font-bold text-neutral-300 transition hover:bg-white/10"
              >
                →
              </button>
            </div>
          </div>

          <div className="mb-5 text-center text-xl font-black">
            {MONTH_NAMES[displayedMonth.getMonth()]}{" "}
            {displayedMonth.getFullYear()}
          </div>

          <div className="overflow-x-auto pb-2">
            <div className="min-w-[760px]">
              <div className="grid grid-cols-7 gap-1 md:gap-2">
                {DAY_NAMES.map((dayName) => (
                  <div
                    key={dayName}
                    className="py-2 text-center text-[10px] font-bold text-neutral-500 md:text-xs"
                  >
                    {dayName}
                  </div>
                ))}

                {monthDays.map((day, index) => {
                  if (!day) {
                    return (
                      <div
                        key={`empty-${index}`}
                        className="min-h-[100px] rounded-xl border border-transparent"
                      />
                    );
                  }

                  const dateKey = toDateKey(day);
                  const daySessions =
                    sessionsByDate.get(dateKey) || [];

                  const isToday =
                    dateKey === currentTodayKey;

                  const isSelected =
                    dateKey === selectedDay;

                  return (
                    <button
                      key={dateKey}
                      type="button"
                      onClick={() => selectCalendarDay(day)}
                      className={`min-h-[115px] overflow-hidden rounded-xl border p-2 text-left transition ${
                        isSelected
                          ? "border-yellow-400 bg-yellow-400/10"
                          : isToday
                            ? "border-yellow-400/40 bg-white/[0.04]"
                            : "border-white/10 bg-neutral-900/60 hover:bg-white/[0.07]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={`text-xs font-black md:text-sm ${
                            isToday
                              ? "text-yellow-300"
                              : "text-white"
                          }`}
                        >
                          {day.getDate()}
                        </span>

                        {daySessions.length > 0 ? (
                          <span className="rounded-full bg-yellow-400 px-2 py-0.5 text-[9px] font-black text-neutral-950 md:text-[10px]">
                            {daySessions.length}
                          </span>
                        ) : null}
                      </div>

                      <div className="mt-2 space-y-1">
                        {daySessions
                          .slice(0, 3)
                          .map((session) => (
                            <div
                              key={session.session_id}
                              className={`rounded-lg border px-2 py-1 text-[9px] ${sessionStatusClass(
                                session.session_status
                              )}`}
                            >
                              <p className="truncate font-bold">
                                {formatTime(
                                  session.appointment_time
                                )}{" "}
                                · S{session.session_number}
                              </p>
                            </div>
                          ))}

                        {daySessions.length > 3 ? (
                          <div className="text-[9px] font-bold text-neutral-500">
                            +{daySessions.length - 3} seans
                          </div>
                        ) : null}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {selectedDay ? (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-yellow-400/20 bg-yellow-400/[0.06] px-4 py-3">
              <div className="text-sm font-bold text-yellow-300">
                Seçili gün: {formatDate(selectedDay)}
              </div>

              <button
                type="button"
                onClick={() => setSelectedDay("")}
                className="text-sm font-bold text-neutral-300 hover:text-white"
              >
                Gün filtresini kaldır
              </button>
            </div>
          ) : null}
        </section>

        <section
          className={`mb-6 grid grid-cols-2 gap-4 ${
            canSeeCompletedPrice
              ? "md:grid-cols-4 xl:grid-cols-7"
              : "md:grid-cols-3 xl:grid-cols-6"
          }`}
        >
          <SummaryCard
            title="Dövme İşi"
            value={summary.uniqueJobCount}
          />

          <SummaryCard
            title="Toplam Seans"
            value={summary.totalSessionCount}
          />

          <SummaryCard
            title="Planlandı"
            value={summary.plannedCount}
            valueClassName="text-yellow-300"
          />

          <SummaryCard
            title="Tamamlandı"
            value={summary.completedCount}
            valueClassName="text-emerald-300"
          />

          <SummaryCard
            title="Ertelendi"
            value={summary.postponedCount}
            valueClassName="text-orange-300"
          />

          <SummaryCard
            title="İptal"
            value={summary.cancelledCount}
            valueClassName="text-red-200"
          />

          {canSeeCompletedPrice ? (
            <SummaryCard
              title="Tamamlanan Seans Tutarı"
              value={formatCurrency(
                summary.completedRevenue
              )}
            />
          ) : null}
        </section>

        <section className="mb-6 rounded-3xl border border-white/10 bg-white/[0.04] p-5">
          <div className="grid gap-4 md:grid-cols-4">
            <div>
              <label className="mb-2 block text-xs font-bold text-neutral-400">
                Başlangıç Tarihi
              </label>

              <input
                type="date"
                value={startDate}
                onChange={(event) =>
                  setStartDate(event.target.value)
                }
                className="w-full rounded-2xl border border-white/10 bg-neutral-900 px-4 py-3 text-sm text-white outline-none focus:border-yellow-400"
              />
            </div>

            <div>
              <label className="mb-2 block text-xs font-bold text-neutral-400">
                Bitiş Tarihi
              </label>

              <input
                type="date"
                value={endDate}
                onChange={(event) =>
                  setEndDate(event.target.value)
                }
                className="w-full rounded-2xl border border-white/10 bg-neutral-900 px-4 py-3 text-sm text-white outline-none focus:border-yellow-400"
              />
            </div>

            <div>
              <label className="mb-2 block text-xs font-bold text-neutral-400">
                Seans Durumu
              </label>

              <select
                value={statusFilter}
                onChange={(event) =>
                  setStatusFilter(
                    event.target.value as StatusFilter
                  )
                }
                className="w-full rounded-2xl border border-white/10 bg-neutral-900 px-4 py-3 text-sm text-white outline-none focus:border-yellow-400"
              >
                <option value="all">
                  Tüm seans durumları
                </option>
                <option value="planned">Planlandı</option>
                <option value="completed">Tamamlandı</option>
                <option value="postponed">Ertelendi</option>
                <option value="cancelled">İptal</option>
              </select>
            </div>

            <div className="flex items-end">
              <button
                type="button"
                onClick={clearFilters}
                className="w-full rounded-2xl border border-white/10 px-4 py-3 text-sm font-bold text-neutral-300 transition hover:bg-white/10 hover:text-white"
              >
                Filtreleri Temizle
              </button>
            </div>
          </div>
        </section>

        <section className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-2xl font-black">
              Atanan Seanslar
            </h2>

            <div className="text-sm text-neutral-500">
              {filteredSessions.length} kayıt
            </div>
          </div>

          {filteredSessions.length === 0 ? (
            <div className="rounded-3xl border border-white/10 bg-white/[0.04] p-6 text-sm text-neutral-400">
              Bu filtrelere uygun atanmış seans bulunamadı.
            </div>
          ) : (
            filteredSessions.map((session) => (
              <article
                key={session.session_id}
                className="rounded-3xl border border-white/10 bg-white/[0.04] p-5"
              >
                <div className="flex flex-col gap-5 md:flex-row md:items-start md:justify-between">
                  <div className="flex min-w-0 flex-1 gap-4">
                    <TicketImagePreview
                      rawImageUrl={session.image_url}
                      alt="Dövme tasarım görseli"
                    />

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full border px-3 py-1 text-xs font-bold ${sessionStatusClass(
                            session.session_status
                          )}`}
                        >
                          {sessionStatusLabel(
                            session.session_status
                          )}
                        </span>

                        <span
                          className={`rounded-full border px-3 py-1 text-xs font-bold ${ticketStatusClass(
                            session.ticket_status
                          )}`}
                        >
                          İş:{" "}
                          {ticketStatusLabel(
                            session.ticket_status
                          )}
                        </span>

                        {session.has_guarantee ? (
                          <span className="rounded-full border border-yellow-500/30 bg-yellow-500/10 px-3 py-1 text-xs font-bold text-yellow-200">
                            Garanti
                          </span>
                        ) : null}

                        {session.refresh_count > 0 ? (
                          <span className="rounded-full border border-sky-500/30 bg-sky-500/10 px-3 py-1 text-xs font-bold text-sky-200">
                            Yenileme
                          </span>
                        ) : null}
                      </div>

                      <h3 className="mt-4 text-lg font-black text-white">
                        {session.session_number}. Seans ·{" "}
                        {session.session_title}
                      </h3>

                      <div className="mt-4 grid gap-2 text-sm text-neutral-300">
                        <InfoLine
                          label="Tarih"
                          value={formatDate(
                            session.appointment_date
                          )}
                        />

                        <InfoLine
                          label="Saat"
                          value={formatTime(
                            session.appointment_time
                          )}
                        />

                        <InfoLine
                          label="Tasarımcı"
                          value={session.designer_name || "-"}
                        />

                        <InfoLine
                          label="Bilet"
                          value={session.ticket_no}
                        />
                      </div>

                      {session.session_notes ? (
                        <div className="mt-4 rounded-2xl border border-white/10 bg-neutral-900/70 p-4">
                          <p className="text-xs font-bold text-neutral-500">
                            Seans Notu
                          </p>

                          <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-neutral-300">
                            {session.session_notes}
                          </p>
                        </div>
                      ) : null}
                    </div>
                  </div>

                  <div className="grid gap-3 md:min-w-[230px]">
                    {canSeeCompletedPrice &&
                    session.session_status === "completed" &&
                    session.visible_session_price !== null ? (
                      <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/[0.06] p-4">
                        <div className="text-xs text-neutral-500">
                          Tamamlanan Seans Tutarı
                        </div>

                        <div className="mt-1 text-xl font-black text-emerald-300">
                          {formatCurrency(
                            session.visible_session_price
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-2xl border border-white/10 bg-neutral-900 p-4">
                        <div className="text-xs text-neutral-500">
                          Fiyat bilgisi
                        </div>

                        <div className="mt-1 text-sm font-bold text-neutral-300">
                          {session.session_status !== "completed"
                            ? "Seans tamamlanınca görünür"
                            : "Stüdyo tarafından gizlendi"}
                        </div>
                      </div>
                    )}

                    <div className="rounded-2xl border border-white/10 bg-neutral-900 p-4">
                      <div className="text-xs text-neutral-500">
                        Seans
                      </div>

                      <div className="mt-1 text-sm font-black text-white">
                        S{session.session_number}
                      </div>
                    </div>
                  </div>
                </div>
              </article>
            ))
          )}
        </section>
      </div>
    </main>
  );
}

function SummaryCard({
  title,
  value,
  valueClassName = "",
}: {
  title: string;
  value: number | string;
  valueClassName?: string;
}) {
  return (
    <div className="rounded-3xl border border-white/10 bg-white/[0.04] p-5">
      <div className="text-xs text-neutral-500">
        {title}
      </div>

      <div
        className={`mt-2 text-2xl font-black ${valueClassName}`}
      >
        {value}
      </div>
    </div>
  );
}

function InfoLine({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div>
      <span className="text-neutral-500">{label}:</span>{" "}
      <strong className="text-white">{value}</strong>
    </div>
  );
}