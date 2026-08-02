"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "../../lib/supabase/client";
import {
  getCurrentStudio,
  getPanelPathByRole,
  type CurrentStudio,
} from "../../lib/saas/studio";

type TicketStatus =
  | "bekliyor"
  | "devam_ediyor"
  | "yapildi"
  | "iptal";

type CustomerSource =
  | "kapi_musterisi"
  | "sosyal_medya"
  | "diger";

type Payment = {
  id: string;
  odeme_tarihi: string;
  odeme_tutari: number | string;
  odeme_yontemi: "nakit" | "kart" | null;
  session_id?: string | null;
};

type SessionRow = {
  id: string;
  session_number: number | string;
  session_title: string | null;
  appointment_date: string;
  appointment_time: string | null;
  artist_member_id: string | null;
  artist_name: string | null;
  status: "planned" | "completed" | "postponed" | "cancelled";
  planned_amount: number | string | null;
  paid_amount: number | string | null;
};

type TicketRow = {
  ticket_id: string;
  ticket_no: string;
  studio_id: string;
  customer_name: string;
  customer_phone: string | null;
  source: CustomerSource | null;
  tattoo_date: string;
  appointment_time: string | null;
  status: TicketStatus;
  has_guarantee: boolean;
  designer_member_id: string | null;
  designer_name: string | null;
  artist_member_id: string | null;
  artist_name: string | null;
  price: number | string | null;
  payments: Payment[] | null;
  sessions: SessionRow[] | null;
  total_session_count: number | string | null;
  completed_session_count: number | string | null;
  next_session_date: string | null;
  next_session_time: string | null;
  next_session_number: number | string | null;
  next_session_title: string | null;
  next_session_artist_name: string | null;
  created_at: string;
};

type MyAddonRow = {
  addon_code: string;
  addon_name: string;
  is_enabled: boolean;
  license_status: string | null;
};

type CustomerTicket = {
  id: string;
  ticketNo: string;
  date: string;
  status: TicketStatus;
  price: number;
  collected: number;
  remaining: number;
  sessionCount: number;
  completedSessionCount: number;
  nextSessionDate: string | null;
  nextSessionTime: string | null;
  designerName: string | null;
  artistName: string | null;
};

type CustomerSummary = {
  key: string;
  name: string;
  phone: string | null;
  source: CustomerSource | null;
  ticketCount: number;
  completedTicketCount: number;
  activeTicketCount: number;
  cancelledTicketCount: number;
  totalSessionCount: number;
  completedSessionCount: number;
  totalRevenue: number;
  totalCollected: number;
  totalRemaining: number;
  firstVisitDate: string | null;
  lastVisitDate: string | null;
  nextSessionDate: string | null;
  nextSessionTime: string | null;
  nextSessionNumber: number | null;
  nextSessionTitle: string | null;
  nextSessionArtistName: string | null;
  latestTicketId: string;
  tickets: CustomerTicket[];
};

type CustomerFilter =
  | "all"
  | "repeat"
  | "active"
  | "outstanding";

type SortType =
  | "recent"
  | "revenue"
  | "visits"
  | "outstanding";

function normalizeAddonText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("tr-TR");
}

function isCustomerCrmAddon(addon: MyAddonRow) {
  if (!addon.is_enabled) return false;

  const searchable = normalizeAddonText(
    `${addon.addon_code || ""} ${addon.addon_name || ""}`
  );

  return (
    searchable.includes("crm") ||
    searchable.includes("musteri") ||
    searchable.includes("customer")
  );
}

function normalizePhone(value?: string | null) {
  if (!value) return "";

  return value.replace(/\D/g, "");
}

function normalizeCustomerName(value?: string | null) {
  return (value || "İsimsiz müşteri")
    .trim()
    .toLocaleLowerCase("tr-TR");
}

function customerKey(name: string, phone?: string | null) {
  const cleanPhone = normalizePhone(phone);

  if (cleanPhone) return `phone:${cleanPhone}`;

  return `name:${normalizeCustomerName(name)}`;
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat("tr-TR", {
    style: "currency",
    currency: "TRY",
    maximumFractionDigits: 0,
  }).format(Number(value || 0));
}

function formatDate(value?: string | null) {
  if (!value) return "-";

  const cleanValue = value.slice(0, 10);
  const date = new Date(`${cleanValue}T12:00:00`);

  if (Number.isNaN(date.getTime())) return cleanValue;

  return date.toLocaleDateString("tr-TR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

function formatTime(value?: string | null) {
  if (!value) return "Saat yok";

  return value.slice(0, 5);
}

function sourceLabel(source?: CustomerSource | null) {
  if (source === "kapi_musterisi") return "Kapı müşterisi";
  if (source === "sosyal_medya") return "Sosyal medya";
  if (source === "diger") return "Diğer";

  return "Belirtilmedi";
}

function statusLabel(status: TicketStatus) {
  if (status === "devam_ediyor") return "Devam Ediyor";
  if (status === "yapildi") return "Yapıldı";
  if (status === "iptal") return "İptal";

  return "Bekliyor";
}

function statusClass(status: TicketStatus) {
  if (status === "devam_ediyor") {
    return "border-sky-500/30 bg-sky-500/10 text-sky-200";
  }

  if (status === "yapildi") {
    return "border-emerald-500/30 bg-emerald-500/10 text-emerald-200";
  }

  if (status === "iptal") {
    return "border-red-500/30 bg-red-500/10 text-red-200";
  }

  return "border-yellow-400/30 bg-yellow-400/10 text-yellow-200";
}

function getPaymentTotal(payments?: Payment[] | null) {
  return (payments || []).reduce(
    (total, payment) =>
      total + Number(payment.odeme_tutari || 0),
    0
  );
}

export default function MusteriCrmPage() {
  const router = useRouter();

  const [studio, setStudio] =
    useState<CurrentStudio | null>(null);

  const [addonEnabled, setAddonEnabled] =
    useState<boolean | null>(null);

  const [tickets, setTickets] = useState<TicketRow[]>([]);
  const [searchText, setSearchText] = useState("");
  const [customerFilter, setCustomerFilter] =
    useState<CustomerFilter>("all");
  const [sortType, setSortType] =
    useState<SortType>("recent");
  const [expandedCustomer, setExpandedCustomer] =
    useState<string | null>(null);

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
    const currentStudio = await getCurrentStudio();

    if (!currentStudio) {
      router.replace("/login");
      return;
    }

    if (
      currentStudio.studio_status === "suspended" ||
      currentStudio.studio_status === "cancelled"
    ) {
      router.replace("/abonelik");
      return;
    }

    if (
      currentStudio.role !== "owner" &&
      currentStudio.role !== "admin"
    ) {
      router.replace(
        getPanelPathByRole(currentStudio.role)
      );
      return;
    }

    setStudio(currentStudio);

    const { data: addonData, error: addonError } =
      await supabase.rpc("get_my_addons");

    if (addonError) {
      setErrorMessage(addonError.message);
      setAddonEnabled(false);
      setLoading(false);
      return;
    }

    const addons = Array.isArray(addonData)
      ? (addonData as MyAddonRow[])
      : [];

    const isEnabled = addons.some(isCustomerCrmAddon);

    setAddonEnabled(isEnabled);

    if (!isEnabled) {
      setLoading(false);
      return;
    }

    const { data: ticketData, error: ticketError } =
      await supabase.rpc(
        "get_session_aware_ticket_overview",
        {
          target_studio_id: currentStudio.studio_id,
        }
      );

    if (ticketError) {
      setErrorMessage(ticketError.message);
      setTickets([]);
      setLoading(false);
      return;
    }

    setTickets(
      Array.isArray(ticketData)
        ? (ticketData as TicketRow[])
        : []
    );

    setLoading(false);
  }

  const customers = useMemo<CustomerSummary[]>(() => {
    const map = new Map<string, CustomerSummary>();

    tickets.forEach((ticket) => {
      const key = customerKey(
        ticket.customer_name,
        ticket.customer_phone
      );

      const price = Number(ticket.price || 0);
      const collected = getPaymentTotal(ticket.payments);
      const remaining = Math.max(price - collected, 0);
      const sessionCount = Number(
        ticket.total_session_count ||
          ticket.sessions?.length ||
          0
      );
      const completedSessionCount = Number(
        ticket.completed_session_count ||
          ticket.sessions?.filter(
            (session) => session.status === "completed"
          ).length ||
          0
      );

      const ticketDate =
        ticket.tattoo_date?.slice(0, 10) ||
        ticket.created_at?.slice(0, 10) ||
        "";

      const existing = map.get(key);

      const customerTicket: CustomerTicket = {
        id: ticket.ticket_id,
        ticketNo: ticket.ticket_no,
        date: ticketDate,
        status: ticket.status,
        price,
        collected,
        remaining,
        sessionCount,
        completedSessionCount,
        nextSessionDate: ticket.next_session_date,
        nextSessionTime: ticket.next_session_time,
        designerName: ticket.designer_name,
        artistName: ticket.artist_name,
      };

      if (!existing) {
        map.set(key, {
          key,
          name:
            ticket.customer_name ||
            "İsimsiz müşteri",
          phone: ticket.customer_phone || null,
          source: ticket.source || null,
          ticketCount: 1,
          completedTicketCount:
            ticket.status === "yapildi" ? 1 : 0,
          activeTicketCount:
            ticket.status === "bekliyor" ||
            ticket.status === "devam_ediyor"
              ? 1
              : 0,
          cancelledTicketCount:
            ticket.status === "iptal" ? 1 : 0,
          totalSessionCount: sessionCount,
          completedSessionCount,
          totalRevenue: price,
          totalCollected: collected,
          totalRemaining: remaining,
          firstVisitDate: ticketDate || null,
          lastVisitDate: ticketDate || null,
          nextSessionDate: ticket.next_session_date,
          nextSessionTime: ticket.next_session_time,
          nextSessionNumber:
            ticket.next_session_number === null
              ? null
              : Number(ticket.next_session_number),
          nextSessionTitle:
            ticket.next_session_title || null,
          nextSessionArtistName:
            ticket.next_session_artist_name || null,
          latestTicketId: ticket.ticket_id,
          tickets: [customerTicket],
        });

        return;
      }

      existing.ticketCount += 1;
      existing.completedTicketCount +=
        ticket.status === "yapildi" ? 1 : 0;
      existing.activeTicketCount +=
        ticket.status === "bekliyor" ||
        ticket.status === "devam_ediyor"
          ? 1
          : 0;
      existing.cancelledTicketCount +=
        ticket.status === "iptal" ? 1 : 0;
      existing.totalSessionCount += sessionCount;
      existing.completedSessionCount +=
        completedSessionCount;
      existing.totalRevenue += price;
      existing.totalCollected += collected;
      existing.totalRemaining += remaining;
      existing.tickets.push(customerTicket);

      if (
        ticketDate &&
        (!existing.firstVisitDate ||
          ticketDate < existing.firstVisitDate)
      ) {
        existing.firstVisitDate = ticketDate;
      }

      if (
        ticketDate &&
        (!existing.lastVisitDate ||
          ticketDate > existing.lastVisitDate)
      ) {
        existing.lastVisitDate = ticketDate;
        existing.latestTicketId = ticket.ticket_id;
      }

      if (
        ticket.next_session_date &&
        (!existing.nextSessionDate ||
          ticket.next_session_date <
            existing.nextSessionDate)
      ) {
        existing.nextSessionDate =
          ticket.next_session_date;
        existing.nextSessionTime =
          ticket.next_session_time;
        existing.nextSessionNumber =
          ticket.next_session_number === null
            ? null
            : Number(ticket.next_session_number);
        existing.nextSessionTitle =
          ticket.next_session_title || null;
        existing.nextSessionArtistName =
          ticket.next_session_artist_name || null;
      }
    });

    return Array.from(map.values()).map((customer) => ({
      ...customer,
      tickets: [...customer.tickets].sort((a, b) =>
        b.date.localeCompare(a.date)
      ),
    }));
  }, [tickets]);

  const filteredCustomers = useMemo(() => {
    const cleanSearch = searchText
      .trim()
      .toLocaleLowerCase("tr-TR");

    const filtered = customers.filter((customer) => {
      if (
        customerFilter === "repeat" &&
        customer.ticketCount < 2
      ) {
        return false;
      }

      if (
        customerFilter === "active" &&
        customer.activeTicketCount < 1
      ) {
        return false;
      }

      if (
        customerFilter === "outstanding" &&
        customer.totalRemaining <= 0
      ) {
        return false;
      }

      if (!cleanSearch) return true;

      const searchable = [
        customer.name,
        customer.phone,
        sourceLabel(customer.source),
      ]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase("tr-TR");

      return searchable.includes(cleanSearch);
    });

    return [...filtered].sort((a, b) => {
      if (sortType === "revenue") {
        return b.totalRevenue - a.totalRevenue;
      }

      if (sortType === "visits") {
        return b.ticketCount - a.ticketCount;
      }

      if (sortType === "outstanding") {
        return b.totalRemaining - a.totalRemaining;
      }

      return (b.lastVisitDate || "").localeCompare(
        a.lastVisitDate || ""
      );
    });
  }, [
    customers,
    searchText,
    customerFilter,
    sortType,
  ]);

  const summary = useMemo(() => {
    return {
      totalCustomers: customers.length,
      repeatCustomers: customers.filter(
        (customer) => customer.ticketCount > 1
      ).length,
      activeCustomers: customers.filter(
        (customer) => customer.activeTicketCount > 0
      ).length,
      totalRevenue: customers.reduce(
        (total, customer) =>
          total + customer.totalRevenue,
        0
      ),
      totalCollected: customers.reduce(
        (total, customer) =>
          total + customer.totalCollected,
        0
      ),
      totalRemaining: customers.reduce(
        (total, customer) =>
          total + customer.totalRemaining,
        0
      ),
    };
  }, [customers]);

  if (loading) {
    return (
      <main className="min-h-screen elegant-page p-4 text-white md:p-6">
        <div className="mx-auto max-w-7xl">
          <div className="rounded-[2rem] elegant-card p-6">
            <h1 className="text-2xl font-black">
              Müşteri CRM yükleniyor...
            </h1>

            <p className="mt-2 text-sm text-zinc-400">
              Eklenti lisansı ve müşteri geçmişi
              kontrol ediliyor.
            </p>
          </div>
        </div>
      </main>
    );
  }

  if (addonEnabled === false) {
    return (
      <main className="min-h-screen elegant-page p-4 text-white md:p-6">
        <div className="mx-auto max-w-4xl">
          <section className="rounded-[2rem] elegant-card p-6 md:p-10">
            <div className="flex h-16 w-16 items-center justify-center rounded-3xl border border-yellow-400/30 bg-yellow-400/10 text-3xl">
              🔒
            </div>

            <p className="mt-6 inline-flex rounded-full elegant-badge-gold px-3 py-1 text-xs font-semibold">
              Ücretli Eklenti
            </p>

            <h1 className="mt-4 text-3xl font-black md:text-4xl">
              Müşteri CRM
            </h1>

            <p className="mt-4 max-w-2xl text-sm leading-7 text-zinc-400 md:text-base">
              Müşteri geçmişini, toplam harcamayı,
              tahsilatı, açık bakiyeyi ve yaklaşan
              seansları tek ekrandan takip et.
            </p>

            {errorMessage ? (
              <div className="mt-5 rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">
                {errorMessage}
              </div>
            ) : null}

            <Link
              href="/eklentiler"
              className="mt-7 inline-flex rounded-2xl elegant-button-gold px-6 py-4 font-black"
            >
              Eklenti Mağazasına Git
            </Link>
          </section>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen elegant-page p-4 text-white md:p-6">
      <div className="mx-auto max-w-7xl">
        <header className="mb-8">
          <p className="inline-flex rounded-full elegant-badge-gold px-3 py-1 text-xs font-semibold">
            Premium Eklenti
          </p>

          <h1 className="mt-4 text-3xl font-black md:text-4xl">
            Müşteri CRM
          </h1>

          <p className="mt-3 max-w-3xl text-sm leading-6 text-zinc-400 md:text-base">
            Müşterilerin dövme geçmişini, seanslarını,
            harcamalarını, tahsilatlarını ve yaklaşan
            randevularını tek ekrandan takip et.
          </p>

          {studio ? (
            <p className="mt-2 text-xs text-zinc-500">
              Aktif stüdyo: {studio.studio_name}
            </p>
          ) : null}
        </header>

        {errorMessage ? (
          <div className="mb-6 rounded-3xl border border-red-500/30 bg-red-500/10 p-5">
            <p className="font-bold text-red-200">
              Hata
            </p>

            <p className="mt-2 text-sm text-red-100/80">
              {errorMessage}
            </p>
          </div>
        ) : null}

        <section className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          <SummaryCard
            title="Toplam Müşteri"
            value={String(summary.totalCustomers)}
          />

          <SummaryCard
            title="Tekrar Gelen"
            value={String(summary.repeatCustomers)}
          />

          <SummaryCard
            title="Aktif Müşteri"
            value={String(summary.activeCustomers)}
          />

          <SummaryCard
            title="Toplam Ciro"
            value={formatCurrency(summary.totalRevenue)}
          />

          <SummaryCard
            title="Tahsil Edilen"
            value={formatCurrency(
              summary.totalCollected
            )}
          />

          <SummaryCard
            title="Açık Bakiye"
            value={formatCurrency(
              summary.totalRemaining
            )}
          />
        </section>

        <section className="mb-6 rounded-[2rem] elegant-card p-4 md:p-6">
          <div className="grid gap-4 md:grid-cols-3">
            <div>
              <label className="mb-2 block text-sm text-zinc-400">
                Müşteri Ara
              </label>

              <input
                value={searchText}
                onChange={(event) =>
                  setSearchText(event.target.value)
                }
                placeholder="Ad, telefon veya kaynak..."
                className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm text-zinc-400">
                Müşteri Filtresi
              </label>

              <select
                value={customerFilter}
                onChange={(event) =>
                  setCustomerFilter(
                    event.target
                      .value as CustomerFilter
                  )
                }
                className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
              >
                <option value="all">
                  Tüm müşteriler
                </option>
                <option value="repeat">
                  Tekrar gelenler
                </option>
                <option value="active">
                  Aktif işi olanlar
                </option>
                <option value="outstanding">
                  Açık bakiyesi olanlar
                </option>
              </select>
            </div>

            <div>
              <label className="mb-2 block text-sm text-zinc-400">
                Sıralama
              </label>

              <select
                value={sortType}
                onChange={(event) =>
                  setSortType(
                    event.target.value as SortType
                  )
                }
                className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
              >
                <option value="recent">
                  Son iş tarihine göre
                </option>
                <option value="revenue">
                  Toplam harcamaya göre
                </option>
                <option value="visits">
                  İş sayısına göre
                </option>
                <option value="outstanding">
                  Açık bakiyeye göre
                </option>
              </select>
            </div>
          </div>
        </section>

        <section>
          <div className="mb-5 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-2xl font-black">
                Müşteriler
              </h2>

              <p className="mt-1 text-sm text-zinc-500">
                {filteredCustomers.length} müşteri
                gösteriliyor.
              </p>
            </div>
          </div>

          {filteredCustomers.length === 0 ? (
            <div className="rounded-[2rem] elegant-card p-6 text-zinc-400">
              Bu filtrelere uygun müşteri bulunamadı.
            </div>
          ) : (
            <div className="space-y-4">
              {filteredCustomers.map((customer) => {
                const isExpanded =
                  expandedCustomer === customer.key;

                return (
                  <article
                    key={customer.key}
                    className="rounded-[2rem] elegant-card p-4 md:p-6"
                  >
                    <div className="flex flex-col gap-5 xl:flex-row xl:items-start xl:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-xl font-black">
                            {customer.name}
                          </h3>

                          {customer.ticketCount > 1 ? (
                            <span className="rounded-full border border-purple-500/30 bg-purple-500/10 px-3 py-1 text-xs font-bold text-purple-200">
                              Tekrar Gelen
                            </span>
                          ) : null}

                          {customer.activeTicketCount >
                          0 ? (
                            <span className="rounded-full border border-sky-500/30 bg-sky-500/10 px-3 py-1 text-xs font-bold text-sky-200">
                              Aktif İş
                            </span>
                          ) : null}

                          {customer.totalRemaining > 0 ? (
                            <span className="rounded-full border border-yellow-500/30 bg-yellow-500/10 px-3 py-1 text-xs font-bold text-yellow-200">
                              Açık Bakiye
                            </span>
                          ) : null}
                        </div>

                        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm text-zinc-400">
                          <span>
                            Telefon:{" "}
                            <strong className="text-white">
                              {customer.phone || "-"}
                            </strong>
                          </span>

                          <span>
                            Kaynak:{" "}
                            <strong className="text-white">
                              {sourceLabel(
                                customer.source
                              )}
                            </strong>
                          </span>

                          <span>
                            İlk iş:{" "}
                            <strong className="text-white">
                              {formatDate(
                                customer.firstVisitDate
                              )}
                            </strong>
                          </span>

                          <span>
                            Son iş:{" "}
                            <strong className="text-white">
                              {formatDate(
                                customer.lastVisitDate
                              )}
                            </strong>
                          </span>
                        </div>

                        {customer.nextSessionDate ? (
                          <div className="mt-4 rounded-2xl border border-yellow-400/20 bg-yellow-400/[0.06] p-4">
                            <p className="text-xs font-bold uppercase tracking-wider text-yellow-300">
                              Sonraki Seans
                            </p>

                            <p className="mt-2 font-black text-white">
                              {customer.nextSessionNumber
                                ? `${customer.nextSessionNumber}. Seans · `
                                : ""}
                              {customer.nextSessionTitle ||
                                "Planlanan seans"}
                            </p>

                            <p className="mt-1 text-sm text-zinc-300">
                              {formatDate(
                                customer.nextSessionDate
                              )}{" "}
                              /{" "}
                              {formatTime(
                                customer.nextSessionTime
                              )}
                              {customer.nextSessionArtistName
                                ? ` · ${customer.nextSessionArtistName}`
                                : ""}
                            </p>
                          </div>
                        ) : null}
                      </div>

                      <div className="grid shrink-0 grid-cols-2 gap-3 sm:grid-cols-3 xl:w-[560px]">
                        <MiniCard
                          title="Dövme İşi"
                          value={String(
                            customer.ticketCount
                          )}
                        />

                        <MiniCard
                          title="Seans"
                          value={`${customer.completedSessionCount}/${customer.totalSessionCount}`}
                        />

                        <MiniCard
                          title="Toplam"
                          value={formatCurrency(
                            customer.totalRevenue
                          )}
                        />

                        <MiniCard
                          title="Tahsilat"
                          value={formatCurrency(
                            customer.totalCollected
                          )}
                        />

                        <MiniCard
                          title="Kalan"
                          value={formatCurrency(
                            customer.totalRemaining
                          )}
                          valueClassName={
                            customer.totalRemaining > 0
                              ? "text-yellow-200"
                              : "text-emerald-200"
                          }
                        />

                        <MiniCard
                          title="Tamamlanan İş"
                          value={String(
                            customer.completedTicketCount
                          )}
                        />
                      </div>
                    </div>

                    <div className="mt-5 flex flex-wrap justify-end gap-3 border-t border-white/10 pt-4">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedCustomer(
                            isExpanded
                              ? null
                              : customer.key
                          )
                        }
                        className="rounded-2xl border border-white/10 px-4 py-3 text-sm font-bold text-zinc-200 hover:bg-white/10"
                      >
                        {isExpanded
                          ? "Geçmişi Gizle"
                          : "İş Geçmişini Göster"}
                      </button>

                      <Link
                        href={`/biletler/${customer.latestTicketId}`}
                        className="rounded-2xl elegant-button-gold px-4 py-3 text-sm font-black"
                      >
                        Son Bileti Aç
                      </Link>
                    </div>

                    {isExpanded ? (
                      <div className="mt-5 space-y-3">
                        {customer.tickets.map(
                          (ticket) => (
                            <Link
                              key={ticket.id}
                              href={`/biletler/${ticket.id}`}
                              className="block rounded-2xl elegant-card-soft p-4 transition hover:border-yellow-400/30"
                            >
                              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                                <div>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <p className="font-black">
                                      {ticket.ticketNo}
                                    </p>

                                    <span
                                      className={`rounded-full border px-3 py-1 text-xs font-bold ${statusClass(
                                        ticket.status
                                      )}`}
                                    >
                                      {statusLabel(
                                        ticket.status
                                      )}
                                    </span>
                                  </div>

                                  <p className="mt-2 text-sm text-zinc-500">
                                    {formatDate(
                                      ticket.date
                                    )}{" "}
                                    · Tasarımcı:{" "}
                                    {ticket.designerName ||
                                      "-"}{" "}
                                    · Dövmeci:{" "}
                                    {ticket.artistName ||
                                      "-"}
                                  </p>
                                </div>

                                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:min-w-[560px]">
                                  <HistoryValue
                                    title="Seans"
                                    value={`${ticket.completedSessionCount}/${ticket.sessionCount}`}
                                  />

                                  <HistoryValue
                                    title="Toplam"
                                    value={formatCurrency(
                                      ticket.price
                                    )}
                                  />

                                  <HistoryValue
                                    title="Alınan"
                                    value={formatCurrency(
                                      ticket.collected
                                    )}
                                  />

                                  <HistoryValue
                                    title="Kalan"
                                    value={formatCurrency(
                                      ticket.remaining
                                    )}
                                  />
                                </div>
                              </div>
                            </Link>
                          )
                        )}
                      </div>
                    ) : null}
                  </article>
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
}: {
  title: string;
  value: string;
}) {
  return (
    <div className="rounded-2xl elegant-card p-4 md:p-5">
      <p className="text-xs text-zinc-400 md:text-sm">
        {title}
      </p>

      <p className="mt-2 text-lg font-black md:text-2xl">
        {value}
      </p>
    </div>
  );
}

function MiniCard({
  title,
  value,
  valueClassName = "",
}: {
  title: string;
  value: string;
  valueClassName?: string;
}) {
  return (
    <div className="rounded-2xl elegant-card-soft p-4">
      <p className="text-xs text-zinc-500">{title}</p>

      <p
        className={`mt-1 text-sm font-black text-white ${valueClassName}`}
      >
        {value}
      </p>
    </div>
  );
}

function HistoryValue({
  title,
  value,
}: {
  title: string;
  value: string;
}) {
  return (
    <div className="rounded-xl elegant-card p-3">
      <p className="text-xs text-zinc-500">{title}</p>

      <p className="mt-1 text-sm font-bold text-white">
        {value}
      </p>
    </div>
  );
}