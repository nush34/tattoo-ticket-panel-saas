"use client";

import Link from "next/link";
import { FormEvent, useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "../../lib/supabase/client";
import {
  getCurrentStudio,
  getPanelPathByRole,
  type CurrentStudio,
} from "../../lib/saas/studio";

type StaffRole = "artist" | "designer";
type BasisType = "completed_session" | "ticket_payment";
type CalculationType = "percent" | "fixed";
type EntryStatus = "pending" | "paid" | "cancelled";

type StaffMember = {
  member_id: string;
  full_name: string;
  email: string | null;
  role: StaffRole;
  is_active: boolean;
};

type CommissionRule = {
  id: string;
  name: string;
  staff_role: StaffRole;
  member_id: string | null;
  member_name: string | null;
  basis: BasisType;
  calculation_type: CalculationType;
  rate: number | string;
  payment_method: "nakit" | "kart" | null;
  effective_from: string;
  effective_to: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

type CommissionEntry = {
  id: string;
  rule_id: string;
  rule_name: string;
  member_id: string;
  member_name: string;
  staff_role: StaffRole;
  source_type: "session" | "payment";
  source_id: string;
  ticket_id: string;
  ticket_no: string;
  session_id: string | null;
  session_number: number | string | null;
  payment_id: string | null;
  base_amount: number | string;
  commission_amount: number | string;
  status: EntryStatus;
  earned_at: string;
  paid_at: string | null;
  commission_payment_id: string | null;
};

type CommissionPayment = {
  id: string;
  member_id: string;
  member_name: string;
  amount: number | string;
  payment_date: string;
  note: string | null;
  created_at: string;
};

type CommissionDashboard = {
  staff: StaffMember[];
  rules: CommissionRule[];
  entries: CommissionEntry[];
  payments: CommissionPayment[];
};

function getTodayForInput() {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

function getFirstDayOfMonth() {
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth(), 1);
  const offset = first.getTimezoneOffset() * 60_000;
  return new Date(first.getTime() - offset).toISOString().slice(0, 10);
}

function formatCurrency(value: number | string | null | undefined) {
  return new Intl.NumberFormat("tr-TR", {
    style: "currency",
    currency: "TRY",
    maximumFractionDigits: 2,
  }).format(Number(value || 0));
}

function formatDate(value?: string | null) {
  if (!value) return "-";
  const clean = value.slice(0, 10);
  const date = new Date(`${clean}T12:00:00`);

  if (Number.isNaN(date.getTime())) return clean;

  return date.toLocaleDateString("tr-TR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

function roleLabel(role: StaffRole) {
  return role === "artist" ? "Dövmeci" : "Tasarımcı";
}

function basisLabel(basis: BasisType) {
  return basis === "completed_session"
    ? "Tamamlanan Seans"
    : "Tahsil Edilen Ödeme";
}

function calculationLabel(rule: CommissionRule) {
  if (rule.calculation_type === "percent") {
    return `%${Number(rule.rate || 0).toLocaleString("tr-TR")}`;
  }

  return formatCurrency(rule.rate);
}

function entryStatusLabel(status: EntryStatus) {
  if (status === "paid") return "Ödendi";
  if (status === "cancelled") return "İptal";
  return "Bekliyor";
}

function entryStatusClass(status: EntryStatus) {
  if (status === "paid") {
    return "border-emerald-500/30 bg-emerald-500/10 text-emerald-200";
  }

  if (status === "cancelled") {
    return "border-red-500/30 bg-red-500/10 text-red-200";
  }

  return "border-yellow-400/30 bg-yellow-400/10 text-yellow-200";
}

export default function PersonelPrimleriPage() {
  const router = useRouter();

  const [studio, setStudio] = useState<CurrentStudio | null>(null);
  const [addonEnabled, setAddonEnabled] = useState<boolean | null>(null);
  const [dashboard, setDashboard] = useState<CommissionDashboard>({
    staff: [],
    rules: [],
    entries: [],
    payments: [],
  });

  const [ruleName, setRuleName] = useState("Dövmeci Seans Primi");
  const [staffRole, setStaffRole] = useState<StaffRole>("artist");
  const [memberId, setMemberId] = useState("");
  const [calculationType, setCalculationType] =
    useState<CalculationType>("percent");
  const [rate, setRate] = useState("40");
  const [paymentMethod, setPaymentMethod] = useState<"" | "nakit" | "kart">(
    ""
  );
  const [effectiveFrom, setEffectiveFrom] = useState(getFirstDayOfMonth());
  const [effectiveTo, setEffectiveTo] = useState("");

  const [entryFilter, setEntryFilter] = useState<"all" | EntryStatus>("all");
  const [memberFilter, setMemberFilter] = useState("all");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  useEffect(() => {
    loadPage();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (staffRole === "artist") {
      setRuleName("Dövmeci Seans Primi");
      setPaymentMethod("");
    } else {
      setRuleName("Tasarımcı Tahsilat Primi");
    }
    setMemberId("");
  }, [staffRole]);

  async function loadPage() {
    setLoading(true);
    setErrorMessage("");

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
      router.replace(getPanelPathByRole(currentStudio.role));
      return;
    }

    setStudio(currentStudio);

    const supabase = createClient();
    const { data: licenseData, error: licenseError } = await supabase.rpc(
      "has_my_addon",
      { p_addon_code: "staff_commissions" }
    );

    if (licenseError) {
      setErrorMessage(licenseError.message);
      setAddonEnabled(false);
      setLoading(false);
      return;
    }

    const enabled = Boolean(licenseData);
    setAddonEnabled(enabled);

    if (!enabled) {
      setLoading(false);
      return;
    }

    const { data, error } = await supabase.rpc("get_commission_dashboard", {
      target_studio_id: currentStudio.studio_id,
    });

    if (error) {
      setErrorMessage(error.message);
      setLoading(false);
      return;
    }

    const loaded = (data || {}) as CommissionDashboard;
    setDashboard({
      staff: Array.isArray(loaded.staff) ? loaded.staff : [],
      rules: Array.isArray(loaded.rules) ? loaded.rules : [],
      entries: Array.isArray(loaded.entries) ? loaded.entries : [],
      payments: Array.isArray(loaded.payments) ? loaded.payments : [],
    });
    setLoading(false);
  }

  async function createRule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!studio) return;

    setSaving(true);
    setErrorMessage("");
    setSuccessMessage("");

    const basis: BasisType =
      staffRole === "artist" ? "completed_session" : "ticket_payment";

    const supabase = createClient();
    const { error } = await supabase.rpc("create_commission_rule", {
      target_studio_id: studio.studio_id,
      p_name: ruleName,
      p_staff_role: staffRole,
      p_member_id: memberId || null,
      p_basis: basis,
      p_calculation_type: calculationType,
      p_rate: Number(rate || 0),
      p_payment_method:
        staffRole === "designer" && paymentMethod ? paymentMethod : null,
      p_effective_from: effectiveFrom || getTodayForInput(),
      p_effective_to: effectiveTo || null,
    });

    if (error) {
      setErrorMessage(error.message);
      setSaving(false);
      return;
    }

    setSuccessMessage("Prim kuralı oluşturuldu.");
    setSaving(false);
    await loadPage();
  }

  async function recalculate() {
    if (!studio) return;

    setSaving(true);
    setErrorMessage("");
    setSuccessMessage("");

    const supabase = createClient();
    const { data, error } = await supabase.rpc("recalculate_commissions", {
      target_studio_id: studio.studio_id,
    });

    if (error) {
      setErrorMessage(error.message);
      setSaving(false);
      return;
    }

    setSuccessMessage(`${Number(data || 0)} prim kaydı yeniden hesaplandı.`);
    setSaving(false);
    await loadPage();
  }

  async function toggleRule(rule: CommissionRule) {
    setSaving(true);
    setErrorMessage("");

    const supabase = createClient();
    const { error } = await supabase.rpc("set_commission_rule_active", {
      p_rule_id: rule.id,
      p_is_active: !rule.is_active,
    });

    if (error) {
      setErrorMessage(error.message);
      setSaving(false);
      return;
    }

    setSuccessMessage(
      rule.is_active ? "Prim kuralı pasif yapıldı." : "Prim kuralı aktif edildi."
    );
    setSaving(false);
    await loadPage();
  }

  async function payMember(member: StaffMember, entries: CommissionEntry[]) {
    if (!studio || entries.length === 0) return;

    const total = entries.reduce(
      (sum, entry) => sum + Number(entry.commission_amount || 0),
      0
    );

    const note = window.prompt(
      `${member.full_name} için ${formatCurrency(total)} prim ödenecek. Açıklama:`,
      "Aylık prim ödemesi"
    );

    if (note === null) return;

    const confirmed = window.confirm(
      `${member.full_name} adına ${formatCurrency(total)} prim ödemesi kaydedilsin mi?`
    );

    if (!confirmed) return;

    setSaving(true);
    setErrorMessage("");
    setSuccessMessage("");

    const supabase = createClient();
    const { error } = await supabase.rpc("pay_member_commissions", {
      target_studio_id: studio.studio_id,
      p_member_id: member.member_id,
      p_entry_ids: entries.map((entry) => entry.id),
      p_payment_date: getTodayForInput(),
      p_note: note || null,
    });

    if (error) {
      setErrorMessage(error.message);
      setSaving(false);
      return;
    }

    setSuccessMessage("Prim ödemesi kaydedildi.");
    setSaving(false);
    await loadPage();
  }

  const selectableStaff = useMemo(
    () => dashboard.staff.filter((member) => member.role === staffRole),
    [dashboard.staff, staffRole]
  );

  const pendingByMember = useMemo(() => {
    return dashboard.staff
      .map((member) => {
        const entries = dashboard.entries.filter(
          (entry) =>
            entry.member_id === member.member_id && entry.status === "pending"
        );
        const total = entries.reduce(
          (sum, entry) => sum + Number(entry.commission_amount || 0),
          0
        );

        return { member, entries, total };
      })
      .filter((group) => group.entries.length > 0)
      .sort((a, b) => b.total - a.total);
  }, [dashboard.entries, dashboard.staff]);

  const filteredEntries = useMemo(() => {
    return dashboard.entries.filter((entry) => {
      if (entryFilter !== "all" && entry.status !== entryFilter) return false;
      if (memberFilter !== "all" && entry.member_id !== memberFilter) {
        return false;
      }
      return true;
    });
  }, [dashboard.entries, entryFilter, memberFilter]);

  const summary = useMemo(() => {
    const pending = dashboard.entries
      .filter((entry) => entry.status === "pending")
      .reduce(
        (sum, entry) => sum + Number(entry.commission_amount || 0),
        0
      );

    const paid = dashboard.entries
      .filter((entry) => entry.status === "paid")
      .reduce(
        (sum, entry) => sum + Number(entry.commission_amount || 0),
        0
      );

    const monthStart = getFirstDayOfMonth();
    const monthPaid = dashboard.payments
      .filter((payment) => payment.payment_date >= monthStart)
      .reduce((sum, payment) => sum + Number(payment.amount || 0), 0);

    return {
      activeRules: dashboard.rules.filter((rule) => rule.is_active).length,
      pending,
      paid,
      monthPaid,
    };
  }, [dashboard.entries, dashboard.payments, dashboard.rules]);

  if (loading) {
    return (
      <main className="min-h-screen elegant-page p-4 text-white md:p-6">
        <div className="mx-auto max-w-7xl rounded-[2rem] elegant-card p-6">
          Personel prim sistemi yükleniyor...
        </div>
      </main>
    );
  }

  if (addonEnabled === false) {
    return (
      <main className="min-h-screen elegant-page p-4 text-white md:p-6">
        <div className="mx-auto max-w-4xl rounded-[2rem] elegant-card p-6 md:p-10">
          <div className="text-4xl">💰</div>
          <p className="mt-5 inline-flex rounded-full elegant-badge-gold px-3 py-1 text-xs font-semibold">
            Ücretli Eklenti
          </p>
          <h1 className="mt-4 text-3xl font-black">Personel Prim Sistemi</h1>
          <p className="mt-4 text-zinc-400">
            Dövmeci ve tasarımcı primlerini gerçek seans ve ödeme kayıtlarından
            hesaplar.
          </p>
          <Link
            href="/eklentiler"
            className="mt-7 inline-flex rounded-2xl elegant-button-gold px-6 py-4 font-black"
          >
            Eklenti Mağazasına Git
          </Link>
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
            Personel Prim Sistemi
          </h1>
          <p className="mt-3 max-w-3xl text-zinc-400">
            Dövmeci primini tamamlanan seans tutarından, tasarımcı primini ise
            gerçek tahsilat kayıtlarından otomatik hesapla.
          </p>
        </header>

        {errorMessage ? (
          <MessageBox type="error" text={errorMessage} />
        ) : null}
        {successMessage ? (
          <MessageBox type="success" text={successMessage} />
        ) : null}

        <section className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
          <SummaryCard
            label="Aktif Prim Kuralı"
            value={String(summary.activeRules)}
          />
          <SummaryCard
            label="Bekleyen Prim"
            value={formatCurrency(summary.pending)}
          />
          <SummaryCard
            label="Toplam Ödenen"
            value={formatCurrency(summary.paid)}
          />
          <SummaryCard
            label="Bu Ay Ödenen"
            value={formatCurrency(summary.monthPaid)}
          />
        </section>

        <section className="mb-8 grid gap-6 xl:grid-cols-[1fr_1.2fr]">
          <form
            onSubmit={createRule}
            className="rounded-[2rem] elegant-card p-5 md:p-6"
          >
            <h2 className="text-xl font-black md:text-2xl">
              Yeni Prim Kuralı
            </h2>
            <p className="mt-1 text-sm text-zinc-500">
              Personel seçmezsen kural aynı roldeki tüm personele uygulanır.
            </p>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Field label="Kural Adı">
                  <input
                    required
                    value={ruleName}
                    onChange={(event) => setRuleName(event.target.value)}
                    className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
                  />
                </Field>
              </div>

              <Field label="Personel Rolü">
                <select
                  value={staffRole}
                  onChange={(event) =>
                    setStaffRole(event.target.value as StaffRole)
                  }
                  className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
                >
                  <option value="artist">Dövmeci</option>
                  <option value="designer">Tasarımcı</option>
                </select>
              </Field>

              <Field label="Personel — İsteğe bağlı">
                <select
                  value={memberId}
                  onChange={(event) => setMemberId(event.target.value)}
                  className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
                >
                  <option value="">Bu roldeki tüm personel</option>
                  {selectableStaff.map((member) => (
                    <option key={member.member_id} value={member.member_id}>
                      {member.full_name}
                    </option>
                  ))}
                </select>
              </Field>

              <Field label="Prim Kaynağı">
                <input
                  readOnly
                  value={
                    staffRole === "artist"
                      ? "Tamamlanan seans tutarı"
                      : "Tahsil edilen ödeme"
                  }
                  className="w-full rounded-2xl elegant-input px-4 py-4 text-zinc-400"
                />
              </Field>

              <Field label="Hesaplama">
                <select
                  value={calculationType}
                  onChange={(event) =>
                    setCalculationType(
                      event.target.value as CalculationType
                    )
                  }
                  className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
                >
                  <option value="percent">Yüzde</option>
                  <option value="fixed">Sabit Tutar</option>
                </select>
              </Field>

              <Field
                label={
                  calculationType === "percent"
                    ? "Prim Oranı (%)"
                    : "Sabit Prim Tutarı"
                }
              >
                <input
                  required
                  type="number"
                  min="0"
                  max={calculationType === "percent" ? "100" : undefined}
                  step="0.01"
                  value={rate}
                  onChange={(event) => setRate(event.target.value)}
                  className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
                />
              </Field>

              {staffRole === "designer" ? (
                <Field label="Ödeme Yöntemi — İsteğe bağlı">
                  <select
                    value={paymentMethod}
                    onChange={(event) =>
                      setPaymentMethod(
                        event.target.value as "" | "nakit" | "kart"
                      )
                    }
                    className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
                  >
                    <option value="">Nakit + Kart</option>
                    <option value="nakit">Sadece Nakit</option>
                    <option value="kart">Sadece Kart</option>
                  </select>
                </Field>
              ) : null}

              <Field label="Başlangıç Tarihi">
                <input
                  type="date"
                  value={effectiveFrom}
                  onChange={(event) => setEffectiveFrom(event.target.value)}
                  className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
                />
              </Field>

              <Field label="Bitiş Tarihi — İsteğe bağlı">
                <input
                  type="date"
                  value={effectiveTo}
                  onChange={(event) => setEffectiveTo(event.target.value)}
                  className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
                />
              </Field>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="mt-5 w-full rounded-2xl elegant-button-gold px-5 py-4 font-black disabled:opacity-50"
            >
              Prim Kuralını Oluştur
            </button>
          </form>

          <section className="rounded-[2rem] elegant-card p-5 md:p-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="text-xl font-black md:text-2xl">
                  Prim Kuralları
                </h2>
                <p className="mt-1 text-sm text-zinc-500">
                  Kural değişikliğinden sonra primleri yeniden hesapla.
                </p>
              </div>

              <button
                type="button"
                onClick={recalculate}
                disabled={saving}
                className="rounded-2xl elegant-button-gold px-4 py-3 text-sm font-black disabled:opacity-50"
              >
                Primleri Yeniden Hesapla
              </button>
            </div>

            {dashboard.rules.length === 0 ? (
              <div className="mt-5 rounded-2xl elegant-card-soft p-5 text-zinc-400">
                Henüz prim kuralı yok.
              </div>
            ) : (
              <div className="mt-5 space-y-3">
                {dashboard.rules.map((rule) => (
                  <div
                    key={rule.id}
                    className="rounded-2xl elegant-card-soft p-4"
                  >
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-black">{rule.name}</p>
                          <span className="rounded-full border border-white/10 px-3 py-1 text-xs font-bold text-zinc-300">
                            {roleLabel(rule.staff_role)}
                          </span>
                          <span
                            className={`rounded-full border px-3 py-1 text-xs font-bold ${
                              rule.is_active
                                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                                : "border-zinc-500/30 bg-zinc-500/10 text-zinc-300"
                            }`}
                          >
                            {rule.is_active ? "Aktif" : "Pasif"}
                          </span>
                        </div>

                        <p className="mt-2 text-sm text-zinc-400">
                          {rule.member_name || "Tüm personel"} · {basisLabel(rule.basis)} · {calculationLabel(rule)}
                          {rule.payment_method
                            ? ` · ${rule.payment_method === "nakit" ? "Nakit" : "Kart"}`
                            : ""}
                        </p>
                        <p className="mt-1 text-xs text-zinc-500">
                          {formatDate(rule.effective_from)} — {formatDate(rule.effective_to)}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => toggleRule(rule)}
                        disabled={saving}
                        className="rounded-xl border border-white/10 px-4 py-2 text-sm font-bold hover:bg-white/10 disabled:opacity-50"
                      >
                        {rule.is_active ? "Pasif Yap" : "Aktif Et"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </section>

        <section className="mb-8">
          <div className="mb-5 flex items-end justify-between gap-4">
            <div>
              <h2 className="text-2xl font-black">Ödenmeyi Bekleyen Primler</h2>
              <p className="mt-1 text-sm text-zinc-500">
                Personel bazında tüm bekleyen kayıtlar tek ödeme halinde kapatılır.
              </p>
            </div>
          </div>

          {pendingByMember.length === 0 ? (
            <div className="rounded-[2rem] elegant-card p-6 text-zinc-400">
              Bekleyen prim kaydı yok. Aktif kurallar için yeniden hesaplama
              yapabilirsin.
            </div>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {pendingByMember.map(({ member, entries, total }) => (
                <article
                  key={member.member_id}
                  className="rounded-[2rem] elegant-card p-5"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h3 className="text-lg font-black">{member.full_name}</h3>
                      <p className="mt-1 text-sm text-zinc-500">
                        {roleLabel(member.role)} · {entries.length} prim kaydı
                      </p>
                    </div>
                    <p className="text-xl font-black text-yellow-200">
                      {formatCurrency(total)}
                    </p>
                  </div>

                  <div className="mt-4 max-h-72 space-y-2 overflow-y-auto pr-1">
                    {entries.map((entry) => (
                      <Link
                        key={entry.id}
                        href={`/biletler/${entry.ticket_id}`}
                        className="block rounded-2xl elegant-card-soft p-3 hover:border-yellow-400/30"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <p className="text-sm font-bold">
                              {entry.ticket_no}
                              {entry.session_number
                                ? ` · S${entry.session_number}`
                                : ""}
                            </p>
                            <p className="mt-1 text-xs text-zinc-500">
                              {entry.rule_name} · {formatDate(entry.earned_at)}
                            </p>
                          </div>
                          <p className="font-black">
                            {formatCurrency(entry.commission_amount)}
                          </p>
                        </div>
                      </Link>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => payMember(member, entries)}
                    disabled={saving}
                    className="mt-4 w-full rounded-2xl elegant-button-gold px-4 py-3 font-black disabled:opacity-50"
                  >
                    Tüm Bekleyen Primi Öde
                  </button>
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="mb-8 rounded-[2rem] elegant-card p-5 md:p-6">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <h2 className="text-2xl font-black">Prim Hareketleri</h2>
              <p className="mt-1 text-sm text-zinc-500">
                Kaynak, baz tutar ve hesaplanan prim ayrıntıları.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 md:w-[600px]">
              <select
                value={entryFilter}
                onChange={(event) =>
                  setEntryFilter(event.target.value as "all" | EntryStatus)
                }
                className="rounded-2xl elegant-input px-4 py-3 text-white"
              >
                <option value="all">Tüm durumlar</option>
                <option value="pending">Bekliyor</option>
                <option value="paid">Ödendi</option>
                <option value="cancelled">İptal</option>
              </select>

              <select
                value={memberFilter}
                onChange={(event) => setMemberFilter(event.target.value)}
                className="rounded-2xl elegant-input px-4 py-3 text-white"
              >
                <option value="all">Tüm personel</option>
                {dashboard.staff.map((member) => (
                  <option key={member.member_id} value={member.member_id}>
                    {member.full_name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {filteredEntries.length === 0 ? (
            <div className="mt-5 rounded-2xl elegant-card-soft p-5 text-zinc-400">
              Prim hareketi bulunamadı.
            </div>
          ) : (
            <div className="mt-5 space-y-3">
              {filteredEntries.slice(0, 100).map((entry) => (
                <Link
                  key={entry.id}
                  href={`/biletler/${entry.ticket_id}`}
                  className="block rounded-2xl elegant-card-soft p-4 hover:border-yellow-400/30"
                >
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-black">{entry.member_name}</p>
                        <span
                          className={`rounded-full border px-3 py-1 text-xs font-bold ${entryStatusClass(
                            entry.status
                          )}`}
                        >
                          {entryStatusLabel(entry.status)}
                        </span>
                      </div>
                      <p className="mt-2 text-sm text-zinc-400">
                        {entry.ticket_no}
                        {entry.session_number
                          ? ` · ${entry.session_number}. Seans`
                          : ""}
                        {` · ${entry.rule_name}`}
                      </p>
                      <p className="mt-1 text-xs text-zinc-500">
                        Kazanım tarihi: {formatDate(entry.earned_at)}
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-3 sm:min-w-[360px]">
                      <MiniCard
                        label="Baz Tutar"
                        value={formatCurrency(entry.base_amount)}
                      />
                      <MiniCard
                        label="Prim"
                        value={formatCurrency(entry.commission_amount)}
                      />
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-[2rem] elegant-card p-5 md:p-6">
          <h2 className="text-2xl font-black">Prim Ödeme Geçmişi</h2>

          {dashboard.payments.length === 0 ? (
            <div className="mt-5 rounded-2xl elegant-card-soft p-5 text-zinc-400">
              Henüz prim ödemesi yok.
            </div>
          ) : (
            <div className="mt-5 space-y-3">
              {dashboard.payments.map((payment) => (
                <div
                  key={payment.id}
                  className="rounded-2xl elegant-card-soft p-4"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="font-black">{payment.member_name}</p>
                      <p className="mt-1 text-sm text-zinc-500">
                        {formatDate(payment.payment_date)} · {payment.note || "Prim ödemesi"}
                      </p>
                    </div>
                    <p className="text-lg font-black text-emerald-300">
                      {formatCurrency(payment.amount)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div>
      <label className="mb-2 block text-sm text-zinc-400">{label}</label>
      {children}
    </div>
  );
}

function SummaryCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl elegant-card p-4 md:p-5">
      <p className="text-xs text-zinc-400">{label}</p>
      <p className="mt-2 text-lg font-black md:text-2xl">{value}</p>
    </div>
  );
}

function MiniCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl elegant-card p-3">
      <p className="text-xs text-zinc-500">{label}</p>
      <p className="mt-1 text-sm font-black">{value}</p>
    </div>
  );
}

function MessageBox({
  type,
  text,
}: {
  type: "error" | "success";
  text: string;
}) {
  return (
    <div
      className={`mb-6 rounded-3xl border p-5 text-sm ${
        type === "error"
          ? "border-red-500/30 bg-red-500/10 text-red-200"
          : "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
      }`}
    >
      {text}
    </div>
  );
}