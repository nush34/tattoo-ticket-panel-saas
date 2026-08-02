"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "../../lib/supabase/client";
import {
  CurrentStudio,
  getCurrentStudio,
  getPanelPathByRole,
} from "../../lib/saas/studio";

type TicketStatus =
  | "bekliyor"
  | "devam_ediyor"
  | "yapildi"
  | "iptal";

type SessionStatus =
  | "planned"
  | "completed"
  | "postponed"
  | "cancelled";

type FilterStatus = "all" | SessionStatus;

type CalendarSession = {
  ticket_id: string;
  ticket_no: string;
  studio_id: string;

  session_id: string;
  session_number: number;
  session_title: string;
  appointment_date: string;
  appointment_time: string | null;
  session_status: SessionStatus;
  planned_amount: number;
  session_paid_amount: number;
  session_notes: string | null;

  ticket_status: TicketStatus;
  customer_name: string;
  customer_phone: string | null;
  source: "kapi_musterisi" | "sosyal_medya" | "diger" | null;
  has_guarantee: boolean;
  image_url: string | null;

  designer_member_id: string | null;
  designer_name: string | null;
  designer_email: string | null;

  artist_member_id: string | null;
  artist_name: string | null;
  artist_email: string | null;

  refresh_count: number;
  ticket_created_at: string;
  session_created_at: string;
};

type TakvimSessionRow = Omit<
  CalendarSession,
  "planned_amount" | "session_paid_amount" | "refresh_count"
> & {
  planned_amount: number | string | null;
  session_paid_amount: number | string | null;
  refresh_count: number | string | null;
};

function formatMonthInput(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");

  return `${year}-${month}`;
}

function todayKey() {
  const date = new Date();

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function dateKeyFromDate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function dateKeyFromValue(value: string) {
  if (!value) return "";

  return value.slice(0, 10);
}

function formatTime(value: string | null) {
  if (!value) return "Saat yok";

  return value.slice(0, 5);
}

function formatDateHuman(value: string) {
  return new Date(`${value}T12:00:00`).toLocaleDateString("tr-TR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

function monthTitle(value: string) {
  const [year, month] = value.split("-").map(Number);

  return new Date(year, month - 1, 1).toLocaleDateString("tr-TR", {
    month: "long",
    year: "numeric",
  });
}

function formatPrice(value: number) {
  return `${Number(value || 0).toLocaleString("tr-TR", {
    maximumFractionDigits: 2,
  })} TL`;
}

function sessionStatusLabel(status: SessionStatus) {
  if (status === "planned") return "Planlandı";
  if (status === "completed") return "Tamamlandı";
  if (status === "postponed") return "Ertelendi";

  return "İptal";
}

function sessionStatusClass(status: SessionStatus) {
  if (status === "planned") {
    return "border-yellow-500/30 bg-yellow-500/10 text-yellow-200";
  }

  if (status === "completed") {
    return "border-emerald-500/30 bg-emerald-500/10 text-emerald-200";
  }

  if (status === "postponed") {
    return "border-orange-500/30 bg-orange-500/10 text-orange-200";
  }

  return "border-red-500/30 bg-red-500/10 text-red-200";
}

function ticketStatusLabel(status: TicketStatus) {
  if (status === "bekliyor") return "Bekliyor";
  if (status === "devam_ediyor") return "Devam Ediyor";
  if (status === "yapildi") return "Yapıldı";

  return "İptal";
}

function ticketStatusClass(status: TicketStatus) {
  if (status === "bekliyor") {
    return "border-yellow-500/30 bg-yellow-500/10 text-yellow-200";
  }

  if (status === "devam_ediyor") {
    return "border-sky-500/30 bg-sky-500/10 text-sky-200";
  }

  if (status === "yapildi") {
    return "border-emerald-500/30 bg-emerald-500/10 text-emerald-200";
  }

  return "border-red-500/30 bg-red-500/10 text-red-200";
}

function kaynakEtiketi(value: CalendarSession["source"]) {
  if (value === "kapi_musterisi") return "Kapı müşterisi";
  if (value === "sosyal_medya") return "Sosyal medya";
  if (value === "diger") return "Diğer";

  return "Kaynak belirtilmedi";
}

function roleLabel(role: CurrentStudio["role"]) {
  if (role === "owner") return "Owner";
  if (role === "admin") return "Admin";
  if (role === "designer") return "Tasarımcı";
  if (role === "artist") return "Dövmeci";

  return role;
}

function createMonthDays(monthValue: string) {
  const [year, month] = monthValue.split("-").map(Number);

  const firstDay = new Date(year, month - 1, 1);
  const lastDay = new Date(year, month, 0);

  const days: (Date | null)[] = [];
  const mondayOffset = (firstDay.getDay() + 6) % 7;

  for (let index = 0; index < mondayOffset; index += 1) {
    days.push(null);
  }

  for (let day = 1; day <= lastDay.getDate(); day += 1) {
    days.push(new Date(year, month - 1, day));
  }

  return days;
}

function getMonthRange(monthValue: string) {
  const [year, month] = monthValue.split("-").map(Number);

  const start = `${year}-${String(month).padStart(2, "0")}-01`;
  const endDate = new Date(year, month, 1);
  const end = dateKeyFromDate(endDate);

  return { start, end };
}

export default function CalendarPage() {
  const router = useRouter();

  const [studio, setStudio] = useState<CurrentStudio | null>(null);
  const [sessions, setSessions] = useState<CalendarSession[]>([]);

  const [monthValue, setMonthValue] = useState(
    formatMonthInput(new Date())
  );
  const [selectedDate, setSelectedDate] = useState(todayKey());
  const [statusFilter, setStatusFilter] =
    useState<FilterStatus>("all");

  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    const currentToday = todayKey();

    if (currentToday.startsWith(monthValue)) {
      setSelectedDate(currentToday);
    } else {
      setSelectedDate(`${monthValue}-01`);
    }

    loadData(monthValue);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monthValue]);

  async function loadData(activeMonth: string) {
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

    const { start, end } = getMonthRange(activeMonth);

    const { data, error } = await supabase.rpc(
      "get_takvim_page_sessions",
      {
        target_studio_id: currentStudio.studio_id,
        p_start_date: start,
        p_end_date: end,
      }
    );

    if (error) {
      console.error("Seans takvimi yükleme hatası:", error);
      setErrorMessage(error.message);
      setSessions([]);
      setLoading(false);
      return;
    }

    const cleanSessions = ((data || []) as TakvimSessionRow[])
      .map((item) => ({
        ...item,
        session_title:
          item.session_title || `${item.session_number}. Seans`,
        planned_amount: Number(item.planned_amount || 0),
        session_paid_amount: Number(item.session_paid_amount || 0),
        refresh_count: Number(item.refresh_count || 0),
      }))
      .sort((firstItem, secondItem) => {
        const firstValue = `${firstItem.appointment_date} ${
          firstItem.appointment_time || "99:99"
        }`;

        const secondValue = `${secondItem.appointment_date} ${
          secondItem.appointment_time || "99:99"
        }`;

        return firstValue.localeCompare(secondValue);
      });

    setSessions(cleanSessions);
    setLoading(false);
  }

  function changeMonth(direction: number) {
    const [year, month] = monthValue.split("-").map(Number);
    const nextDate = new Date(year, month - 1 + direction, 1);

    setMonthValue(formatMonthInput(nextDate));
  }

  const filteredSessions = useMemo(() => {
    if (statusFilter === "all") return sessions;

    return sessions.filter(
      (session) => session.session_status === statusFilter
    );
  }, [sessions, statusFilter]);

  const sessionsByDay = useMemo(() => {
    const grouped: Record<string, CalendarSession[]> = {};

    filteredSessions.forEach((session) => {
      const key = dateKeyFromValue(session.appointment_date);

      if (!grouped[key]) {
        grouped[key] = [];
      }

      grouped[key].push(session);
    });

    return grouped;
  }, [filteredSessions]);

  const monthDays = useMemo(
    () => createMonthDays(monthValue),
    [monthValue]
  );

  const selectedDaySessions = sessionsByDay[selectedDate] || [];

  const uniqueTicketCount = useMemo(() => {
    return new Set(sessions.map((session) => session.ticket_id)).size;
  }, [sessions]);

  const plannedCount = sessions.filter(
    (session) => session.session_status === "planned"
  ).length;

  const completedCount = sessions.filter(
    (session) => session.session_status === "completed"
  ).length;

  const postponedCount = sessions.filter(
    (session) => session.session_status === "postponed"
  ).length;

  const cancelledCount = sessions.filter(
    (session) => session.session_status === "cancelled"
  ).length;

  return (
    <main className="elegant-page min-h-screen p-4 md:p-8">
      <div className="mx-auto max-w-7xl">
        <div className="mb-8 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="inline-flex rounded-full elegant-badge-gold px-3 py-1 text-xs font-semibold">
              Seans Takvimi
            </p>

            <h1 className="mt-4 text-3xl font-black md:text-5xl">
              Takvim
            </h1>

            <p className="mt-2 max-w-3xl text-zinc-500">
              Tek veya çok seanslı dövme işlerini, her seansın kendi
              tarih ve saati üzerinden takip et.
            </p>

            {studio ? (
              <p className="mt-2 text-xs text-zinc-600 md:text-sm">
                Aktif stüdyo: {studio.studio_name} /{" "}
                {studio.full_name} / {roleLabel(studio.role)}
              </p>
            ) : null}
          </div>

          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <SummaryCard
              title="Dövme İşi"
              value={uniqueTicketCount}
            />

            <SummaryCard title="Toplam Seans" value={sessions.length} />

            <SummaryCard
              title="Planlandı"
              value={plannedCount}
              valueClassName="text-yellow-200"
            />

            <SummaryCard
              title="Tamamlandı"
              value={completedCount}
              valueClassName="text-emerald-200"
            />

            <SummaryCard
              title="Ertelendi"
              value={postponedCount}
              valueClassName="text-orange-200"
            />

            <SummaryCard
              title="İptal"
              value={cancelledCount}
              valueClassName="text-red-200"
            />
          </div>
        </div>

        <section className="mb-8 rounded-[2rem] elegant-card p-4 md:p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                onClick={() => changeMonth(-1)}
                className="rounded-2xl border border-white/10 bg-white/5 px-5 py-3 font-semibold text-zinc-300 transition hover:bg-white/10 hover:text-white"
              >
                Önceki Ay
              </button>

              <input
                type="month"
                value={monthValue}
                onChange={(event) =>
                  setMonthValue(event.target.value)
                }
                className="rounded-2xl elegant-input px-5 py-3 text-white"
              />

              <button
                type="button"
                onClick={() => changeMonth(1)}
                className="rounded-2xl border border-white/10 bg-white/5 px-5 py-3 font-semibold text-zinc-300 transition hover:bg-white/10 hover:text-white"
              >
                Sonraki Ay
              </button>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                onClick={() => {
                  const now = new Date();

                  setMonthValue(formatMonthInput(now));
                  setSelectedDate(todayKey());
                }}
                className="rounded-2xl elegant-button-gold px-5 py-3 font-black"
              >
                Bugün
              </button>

              <select
                value={statusFilter}
                onChange={(event) =>
                  setStatusFilter(
                    event.target.value as FilterStatus
                  )
                }
                className="rounded-2xl elegant-input px-5 py-3 text-white"
              >
                <option value="all">Tüm Seans Durumları</option>
                <option value="planned">Planlandı</option>
                <option value="completed">Tamamlandı</option>
                <option value="postponed">Ertelendi</option>
                <option value="cancelled">İptal</option>
              </select>
            </div>
          </div>

          <h2 className="mt-8 text-2xl font-black capitalize md:text-3xl">
            {monthTitle(monthValue)}
          </h2>

          {errorMessage ? (
            <div className="mt-5 rounded-3xl border border-red-500/30 bg-red-500/10 p-4">
              <p className="font-semibold text-red-200">Hata</p>
              <p className="mt-1 text-sm text-red-100/80">
                {errorMessage}
              </p>
            </div>
          ) : null}

          {loading ? (
            <div className="mt-5 rounded-3xl elegant-card-soft p-5">
              <p className="text-zinc-500">
                Seans takvimi yükleniyor...
              </p>
            </div>
          ) : (
            <div className="mt-6 overflow-x-auto pb-2">
              <div className="min-w-[860px]">
                <div className="mb-2 grid grid-cols-7 gap-2">
                  {[
                    "Pzt",
                    "Sal",
                    "Çar",
                    "Per",
                    "Cum",
                    "Cmt",
                    "Paz",
                  ].map((day) => (
                    <div
                      key={day}
                      className="py-2 text-center text-xs font-bold text-zinc-500"
                    >
                      {day}
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-7 gap-2">
                  {monthDays.map((day, index) => {
                    if (!day) {
                      return (
                        <div
                          key={`empty-${index}`}
                          className="min-h-32 rounded-3xl border border-white/5 bg-white/[0.02]"
                        />
                      );
                    }

                    const key = dateKeyFromDate(day);
                    const daySessions = sessionsByDay[key] || [];
                    const isToday = key === todayKey();
                    const isSelected = key === selectedDate;

                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setSelectedDate(key)}
                        className={
                          isSelected
                            ? "min-h-36 rounded-3xl border border-yellow-500/40 bg-yellow-500/10 p-2 text-left transition"
                            : isToday
                              ? "min-h-36 rounded-3xl border border-emerald-500/30 bg-emerald-500/10 p-2 text-left transition hover:bg-white/10"
                              : "min-h-36 rounded-3xl border border-white/10 bg-white/5 p-2 text-left transition hover:bg-white/10"
                        }
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-black">
                            {day.getDate()}
                          </span>

                          {daySessions.length > 0 ? (
                            <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-bold text-zinc-200">
                              {daySessions.length}
                            </span>
                          ) : null}
                        </div>

                        <div className="mt-2 space-y-1">
                          {daySessions.slice(0, 3).map((session) => (
                            <div
                              key={session.session_id}
                              className={`rounded-xl border px-2 py-1 text-[10px] ${sessionStatusClass(
                                session.session_status
                              )}`}
                            >
                              <p className="truncate font-bold">
                                {formatTime(
                                  session.appointment_time
                                )}{" "}
                                · S{session.session_number} ·{" "}
                                {session.customer_name ||
                                  session.ticket_no}
                              </p>

                              <p className="mt-0.5 truncate opacity-70">
                                {session.artist_name || "Dövmeci yok"}
                              </p>
                            </div>
                          ))}

                          {daySessions.length > 3 ? (
                            <p className="px-1 text-[11px] text-zinc-500">
                              +{daySessions.length - 3} seans daha
                            </p>
                          ) : null}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </section>

        <section className="rounded-[2rem] elegant-card p-4 md:p-6">
          <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="inline-flex rounded-full elegant-badge-gold px-3 py-1 text-xs font-semibold">
                Günlük Seans Listesi
              </p>

              <h2 className="mt-4 text-xl font-black md:text-2xl">
                {formatDateHuman(selectedDate)}
              </h2>

              <p className="mt-2 text-sm text-zinc-500">
                Seçili güne ait tüm dövme seansları.
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/5 px-5 py-3 text-sm font-semibold text-zinc-300">
              {selectedDaySessions.length} seans
            </div>
          </div>

          {selectedDaySessions.length === 0 ? (
            <div className="rounded-3xl elegant-card-soft p-5">
              <p className="text-sm text-zinc-500">
                Bu gün için kayıtlı seans yok.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {selectedDaySessions.map((session) => {
                const sessionRemaining =
                  session.planned_amount -
                  session.session_paid_amount;

                return (
                  <a
                    key={session.session_id}
                    href={`/biletler/${session.ticket_id}`}
                    className="block rounded-3xl elegant-card-soft p-4 transition hover:bg-white/10 md:p-5"
                  >
                    <div className="flex flex-col gap-5 xl:flex-row xl:items-start xl:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-2xl border border-white/10 bg-white/5 px-3 py-1 text-sm font-black">
                            {formatTime(session.appointment_time)}
                          </span>

                          <span
                            className={`rounded-2xl border px-3 py-1 text-sm font-semibold ${sessionStatusClass(
                              session.session_status
                            )}`}
                          >
                            {sessionStatusLabel(
                              session.session_status
                            )}
                          </span>

                          <span
                            className={`rounded-2xl border px-3 py-1 text-sm font-semibold ${ticketStatusClass(
                              session.ticket_status
                            )}`}
                          >
                            İş:{" "}
                            {ticketStatusLabel(session.ticket_status)}
                          </span>

                          {session.has_guarantee ? (
                            <span className="rounded-2xl border border-yellow-500/30 bg-yellow-500/10 px-3 py-1 text-sm font-semibold text-yellow-200">
                              Garanti
                            </span>
                          ) : null}

                          {session.refresh_count > 0 ? (
                            <span className="rounded-2xl border border-sky-500/30 bg-sky-500/10 px-3 py-1 text-sm font-semibold text-sky-200">
                              Refresh: {session.refresh_count}
                            </span>
                          ) : null}
                        </div>

                        <h3 className="mt-3 text-lg font-black md:text-xl">
                          {session.customer_name || session.ticket_no}
                        </h3>

                        <p className="mt-1 text-sm font-semibold text-yellow-100">
                          {session.session_number}. Seans ·{" "}
                          {session.session_title}
                        </p>

                        <p className="mt-2 text-sm text-zinc-500">
                          Dövmeci: {session.artist_name || "-"} ·
                          Tasarımcı: {session.designer_name || "-"}
                        </p>

                        <p className="mt-1 text-xs text-zinc-600">
                          {kaynakEtiketi(session.source)}
                          {session.customer_phone
                            ? ` · Tel: ${session.customer_phone}`
                            : ""}
                        </p>

                        {session.session_notes ? (
                          <p className="mt-3 line-clamp-2 text-sm text-zinc-400">
                            {session.session_notes}
                          </p>
                        ) : null}
                      </div>

                      <div className="grid shrink-0 grid-cols-2 gap-3 sm:grid-cols-3 xl:w-[450px]">
                        <FinanceCard
                          title="Planlanan"
                          value={formatPrice(
                            session.planned_amount
                          )}
                        />

                        <FinanceCard
                          title="Bu Seansta Alınan"
                          value={formatPrice(
                            session.session_paid_amount
                          )}
                          valueClassName="text-emerald-200"
                        />

                        <FinanceCard
                          title="Seans Farkı"
                          value={formatPrice(sessionRemaining)}
                          valueClassName={
                            sessionRemaining > 0
                              ? "text-yellow-200"
                              : "text-emerald-200"
                          }
                          className="col-span-2 sm:col-span-1"
                        />
                      </div>
                    </div>

                    <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-4">
                      <p className="text-xs text-zinc-500">
                        #{session.ticket_no}
                      </p>

                      <p className="text-sm font-bold text-yellow-200">
                        Ana bileti aç →
                      </p>
                    </div>
                  </a>
                );
              })}
            </div>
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
  value: number;
  valueClassName?: string;
}) {
  return (
    <div className="rounded-3xl elegant-card-soft p-4">
      <p className="text-xs text-zinc-500">{title}</p>
      <p
        className={`mt-1 text-2xl font-black ${valueClassName}`}
      >
        {value}
      </p>
    </div>
  );
}

function FinanceCard({
  title,
  value,
  valueClassName = "",
  className = "",
}: {
  title: string;
  value: string;
  valueClassName?: string;
  className?: string;
}) {
  return (
    <div className={`rounded-2xl elegant-card p-4 ${className}`}>
      <p className="text-xs text-zinc-500">{title}</p>
      <p className={`mt-1 font-black ${valueClassName}`}>
        {value}
      </p>
    </div>
  );
}