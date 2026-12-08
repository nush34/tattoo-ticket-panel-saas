"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "../../lib/supabase/client";
import {
  getCurrentStudio,
  getPanelPathByRole,
  type CurrentStudio,
} from "../../lib/saas/studio";

type StaffRole = "artist" | "designer";
type RoleFilter = "all" | StaffRole;

type StaffMember = {
  member_id: string;
  full_name: string;
  email: string | null;
  role: StaffRole;
  is_active: boolean;
};

type CommissionRule = {
  id: string;
  staff_role: StaffRole;
  member_id: string | null;
  member_name: string | null;
  percentage: number | string;
  effective_from: string;
  effective_to: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

type CommissionResult = {
  staff_role: StaffRole;
  member_id: string;
  member_name: string;
  completed_work_count: number | string;
  sales_total: number | string;
  commission_total: number | string;
  applied_percentages: Array<number | string>;
  no_rule_work_count: number | string;
};

type CommissionSummary = {
  completed_work_count: number | string;
  sales_total: number | string;
  commission_total: number | string;
  no_rule_work_count: number | string;
};

type CommissionWork = {
  ticket_id: string;
  ticket_no: string;
  customer_name: string | null;
  ticket_date: string;
  staff_role: StaffRole;
  member_id: string;
  member_name: string;
  sales_amount: number | string;
  percentage: number | string | null;
  commission_amount: number | string;
  has_rule: boolean;
};

type CommissionDashboard = {
  staff: StaffMember[];
  rules: CommissionRule[];
  results: CommissionResult[];
  works: CommissionWork[];
  summary: CommissionSummary;
};

function getTodayForInput() {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60_000;

  return new Date(now.getTime() - offset)
    .toISOString()
    .slice(0, 10);
}

function getFirstDayOfMonth() {
  const now = new Date();
  const first = new Date(
    now.getFullYear(),
    now.getMonth(),
    1
  );
  const offset = first.getTimezoneOffset() * 60_000;

  return new Date(first.getTime() - offset)
    .toISOString()
    .slice(0, 10);
}

function getPreviousMonthRange() {
  const now = new Date();
  const first = new Date(
    now.getFullYear(),
    now.getMonth() - 1,
    1
  );
  const last = new Date(
    now.getFullYear(),
    now.getMonth(),
    0
  );

  const firstOffset =
    first.getTimezoneOffset() * 60_000;
  const lastOffset =
    last.getTimezoneOffset() * 60_000;

  return {
    start: new Date(first.getTime() - firstOffset)
      .toISOString()
      .slice(0, 10),
    end: new Date(last.getTime() - lastOffset)
      .toISOString()
      .slice(0, 10),
  };
}

function getFirstDayOfYear() {
  const now = new Date();
  const first = new Date(now.getFullYear(), 0, 1);
  const offset = first.getTimezoneOffset() * 60_000;

  return new Date(first.getTime() - offset)
    .toISOString()
    .slice(0, 10);
}

function formatCurrency(
  value: number | string | null | undefined
) {
  return new Intl.NumberFormat("tr-TR", {
    style: "currency",
    currency: "TRY",
    maximumFractionDigits: 2,
  }).format(Number(value || 0));
}

function formatDate(value?: string | null) {
  if (!value) return "Süresiz";

  const clean = value.slice(0, 10);
  const date = new Date(`${clean}T12:00:00`);

  if (Number.isNaN(date.getTime())) {
    return clean;
  }

  return date.toLocaleDateString("tr-TR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

function roleLabel(role: StaffRole) {
  return role === "artist" ? "Dövmeci" : "Tasarımcı";
}

function percentageLabel(
  values: Array<number | string>
) {
  const unique = Array.from(
    new Set(
      (values || []).map((value) =>
        Number(value || 0)
      )
    )
  );

  if (unique.length === 0) return "Kural yok";

  return unique
    .map(
      (value) =>
        `%${value.toLocaleString("tr-TR", {
          maximumFractionDigits: 2,
        })}`
    )
    .join(" / ");
}

export default function PersonelPrimleriPage() {
  const router = useRouter();

  const [studio, setStudio] =
    useState<CurrentStudio | null>(null);

  const [addonEnabled, setAddonEnabled] =
    useState<boolean | null>(null);

  const [staff, setStaff] =
    useState<StaffMember[]>([]);

  const [rules, setRules] =
    useState<CommissionRule[]>([]);

  const [results, setResults] =
    useState<CommissionResult[]>([]);

  const [works, setWorks] =
    useState<CommissionWork[]>([]);

  const [summary, setSummary] =
    useState<CommissionSummary>({
      completed_work_count: 0,
      sales_total: 0,
      commission_total: 0,
      no_rule_work_count: 0,
    });

  const [ruleRole, setRuleRole] =
    useState<StaffRole>("artist");

  const [ruleMemberId, setRuleMemberId] =
    useState("");

  const [rulePercentage, setRulePercentage] =
    useState("40");

  const [ruleStart, setRuleStart] =
    useState(getFirstDayOfMonth());

  const [ruleEnd, setRuleEnd] =
    useState("");

  const [editingRuleId, setEditingRuleId] =
    useState<string | null>(null);

  const [filterStart, setFilterStart] =
    useState(getFirstDayOfMonth());

  const [filterEnd, setFilterEnd] =
    useState(getTodayForInput());

  const [filterRole, setFilterRole] =
    useState<RoleFilter>("all");

  const [filterMemberId, setFilterMemberId] =
    useState("");

  const [loading, setLoading] = useState(true);
  const [calculating, setCalculating] =
    useState(false);
  const [saving, setSaving] = useState(false);

  const [errorMessage, setErrorMessage] =
    useState("");

  const [successMessage, setSuccessMessage] =
    useState("");

  useEffect(() => {
    loadInitialPage();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ruleStaff = useMemo(
    () =>
      staff.filter(
        (member) => member.role === ruleRole
      ),
    [staff, ruleRole]
  );

  const filteredStaff = useMemo(() => {
    if (filterRole === "all") return staff;

    return staff.filter(
      (member) => member.role === filterRole
    );
  }, [staff, filterRole]);

  useEffect(() => {
    if (
      ruleMemberId &&
      !ruleStaff.some(
        (member) =>
          member.member_id === ruleMemberId
      )
    ) {
      setRuleMemberId("");
    }
  }, [ruleRole, ruleMemberId, ruleStaff]);

  useEffect(() => {
    if (
      filterMemberId &&
      !filteredStaff.some(
        (member) =>
          member.member_id === filterMemberId
      )
    ) {
      setFilterMemberId("");
    }
  }, [
    filterRole,
    filterMemberId,
    filteredStaff,
  ]);

  async function loadInitialPage() {
    setLoading(true);
    setErrorMessage("");

    const currentStudio =
      await getCurrentStudio();

    if (!currentStudio) {
      router.replace("/login");
      return;
    }

    if (
      currentStudio.studio_status ===
        "suspended" ||
      currentStudio.studio_status ===
        "cancelled"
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

    const supabase = createClient();

    const {
      data: addonData,
      error: addonError,
    } = await supabase.rpc("has_my_addon", {
      p_addon_code: "staff_commissions",
    });

    if (addonError) {
      setErrorMessage(addonError.message);
      setAddonEnabled(false);
      setLoading(false);
      return;
    }

    const enabled = Boolean(addonData);

    setAddonEnabled(enabled);

    if (!enabled) {
      setLoading(false);
      return;
    }

    await calculateDashboard(
      currentStudio,
      filterStart,
      filterEnd,
      filterRole,
      filterMemberId
    );

    setLoading(false);
  }

  async function calculateDashboard(
    currentStudio: CurrentStudio,
    startDate: string,
    endDate: string,
    role: RoleFilter,
    memberId: string
  ) {
    setCalculating(true);
    setErrorMessage("");

    const supabase = createClient();

    const {
      data,
      error,
    } = await supabase.rpc(
      "get_commission_percentage_dashboard",
      {
        target_studio_id:
          currentStudio.studio_id,
        p_start_date: startDate,
        p_end_date: endDate,
        p_staff_role:
          role === "all" ? null : role,
        p_member_id: memberId || null,
      }
    );

    if (error) {
      setErrorMessage(error.message);
      setCalculating(false);
      return;
    }

    const dashboard =
      (data || {}) as Partial<CommissionDashboard>;

    setStaff(
      Array.isArray(dashboard.staff)
        ? dashboard.staff
        : []
    );

    setRules(
      Array.isArray(dashboard.rules)
        ? dashboard.rules
        : []
    );

    setResults(
      Array.isArray(dashboard.results)
        ? dashboard.results
        : []
    );

    setWorks(
      Array.isArray(dashboard.works)
        ? dashboard.works
        : []
    );

    setSummary({
      completed_work_count: Number(
        dashboard.summary
          ?.completed_work_count || 0
      ),
      sales_total: Number(
        dashboard.summary?.sales_total || 0
      ),
      commission_total: Number(
        dashboard.summary
          ?.commission_total || 0
      ),
      no_rule_work_count: Number(
        dashboard.summary
          ?.no_rule_work_count || 0
      ),
    });

    setCalculating(false);
  }

  async function refreshDashboard() {
    if (!studio) return;

    await calculateDashboard(
      studio,
      filterStart,
      filterEnd,
      filterRole,
      filterMemberId
    );
  }

  function resetRuleForm() {
    setEditingRuleId(null);
    setRuleRole("artist");
    setRuleMemberId("");
    setRulePercentage("40");
    setRuleStart(getFirstDayOfMonth());
    setRuleEnd("");
  }

  function startEditRule(
    rule: CommissionRule
  ) {
    setErrorMessage("");
    setSuccessMessage("");

    setEditingRuleId(rule.id);
    setRuleRole(rule.staff_role);
    setRuleMemberId(rule.member_id || "");
    setRulePercentage(
      String(Number(rule.percentage || 0))
    );
    setRuleStart(
      rule.effective_from?.slice(0, 10) ||
        getFirstDayOfMonth()
    );
    setRuleEnd(
      rule.effective_to?.slice(0, 10) || ""
    );

    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  }

  async function saveRule(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (!studio) return;

    setSaving(true);
    setErrorMessage("");
    setSuccessMessage("");

    const percentage =
      Number(rulePercentage || 0);

    if (
      Number.isNaN(percentage) ||
      percentage < 0 ||
      percentage > 100
    ) {
      setErrorMessage(
        "Prim yüzdesi 0 ile 100 arasında olmalıdır."
      );
      setSaving(false);
      return;
    }

    const supabase = createClient();

    if (editingRuleId) {
      const {
        error,
      } = await supabase.rpc(
        "update_commission_percentage_rule",
        {
          p_rule_id: editingRuleId,
          p_member_id:
            ruleMemberId || null,
          p_percentage: percentage,
          p_effective_from: ruleStart,
          p_effective_to:
            ruleEnd || null,
        }
      );

      if (error) {
        setErrorMessage(error.message);
        setSaving(false);
        return;
      }

      setSuccessMessage(
        "Prim kuralı güncellendi."
      );
    } else {
      const {
        error,
      } = await supabase.rpc(
        "create_commission_percentage_rule",
        {
          target_studio_id:
            studio.studio_id,
          p_staff_role: ruleRole,
          p_member_id:
            ruleMemberId || null,
          p_percentage: percentage,
          p_effective_from: ruleStart,
          p_effective_to:
            ruleEnd || null,
        }
      );

      if (error) {
        setErrorMessage(error.message);
        setSaving(false);
        return;
      }

      setSuccessMessage(
        "Prim kuralı oluşturuldu."
      );
    }

    resetRuleForm();
    setSaving(false);
    await refreshDashboard();
  }

  async function toggleRule(
    rule: CommissionRule
  ) {
    if (!studio) return;

    setSaving(true);
    setErrorMessage("");
    setSuccessMessage("");

    const supabase = createClient();

    const {
      error,
    } = await supabase.rpc(
      "set_commission_percentage_rule_active",
      {
        p_rule_id: rule.id,
        p_is_active: !rule.is_active,
      }
    );

    if (error) {
      setErrorMessage(error.message);
      setSaving(false);
      return;
    }

    setSuccessMessage(
      rule.is_active
        ? "Prim kuralı pasif yapıldı."
        : "Prim kuralı aktif edildi."
    );

    setSaving(false);
    await refreshDashboard();
  }

  function applyThisMonth() {
    setFilterStart(getFirstDayOfMonth());
    setFilterEnd(getTodayForInput());
  }

  function applyPreviousMonth() {
    const range = getPreviousMonthRange();

    setFilterStart(range.start);
    setFilterEnd(range.end);
  }

  function applyThisYear() {
    setFilterStart(getFirstDayOfYear());
    setFilterEnd(getTodayForInput());
  }

  if (loading) {
    return (
      <main className="min-h-screen elegant-page p-4 text-white md:p-6">
        <div className="mx-auto max-w-7xl">
          <div className="rounded-[2rem] elegant-card p-6">
            Personel Prim Sistemi yükleniyor...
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
            <div className="text-3xl">🔒</div>

            <h1 className="mt-4 text-3xl font-black">
              Personel Prim Sistemi
            </h1>

            <p className="mt-3 text-zinc-400">
              Bu eklenti hesabında aktif değil.
            </p>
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
            Personel Prim Sistemi
          </h1>

          <p className="mt-3 max-w-4xl text-sm leading-7 text-zinc-400 md:text-base">
            Dövmeci ve tasarımcı primlerini,
            seçtiğin tarih aralığındaki tamamlanmış
            satışlar üzerinden yüzde olarak hesapla.
          </p>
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

        {successMessage ? (
          <div className="mb-6 rounded-3xl border border-emerald-500/30 bg-emerald-500/10 p-5">
            <p className="font-bold text-emerald-200">
              Başarılı
            </p>
            <p className="mt-2 text-sm text-emerald-100/80">
              {successMessage}
            </p>
          </div>
        ) : null}

        <section className="mb-8 grid gap-6 xl:grid-cols-[0.9fr_1.1fr]">
          <form
            onSubmit={saveRule}
            className="rounded-[2rem] elegant-card p-5 md:p-6"
          >
            <div>
              <h2 className="text-xl font-black md:text-2xl">
                {editingRuleId
                  ? "Prim Kuralını Düzenle"
                  : "Prim Kuralı Oluştur"}
              </h2>

              <p className="mt-2 text-sm leading-6 text-zinc-500">
                Personel seçmezsen oran, seçilen
                roldeki tüm personele uygulanır.
                Kişiye özel kural varsa grup
                kuralının önüne geçer.
              </p>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <Field label="Personel Türü">
                <select
                  value={ruleRole}
                  disabled={Boolean(
                    editingRuleId
                  )}
                  onChange={(event) =>
                    setRuleRole(
                      event.target
                        .value as StaffRole
                    )
                  }
                  className="w-full rounded-2xl elegant-input px-4 py-4 text-white disabled:opacity-50"
                >
                  <option value="artist">
                    Dövmeci
                  </option>
                  <option value="designer">
                    Tasarımcı
                  </option>
                </select>
              </Field>

              <Field label="Uygulanacak Personel">
                <select
                  value={ruleMemberId}
                  onChange={(event) =>
                    setRuleMemberId(
                      event.target.value
                    )
                  }
                  className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
                >
                  <option value="">
                    {ruleRole === "artist"
                      ? "Tüm Dövmeciler"
                      : "Tüm Tasarımcılar"}
                  </option>

                  {ruleStaff.map((member) => (
                    <option
                      key={member.member_id}
                      value={member.member_id}
                    >
                      {member.full_name}
                    </option>
                  ))}
                </select>
              </Field>

              <Field label="Prim Yüzdesi">
                <div className="relative">
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={rulePercentage}
                    onChange={(event) =>
                      setRulePercentage(
                        event.target.value
                      )
                    }
                    className="w-full rounded-2xl elegant-input px-4 py-4 pr-12 text-white"
                  />
                  <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 font-black text-yellow-300">
                    %
                  </span>
                </div>
              </Field>

              <div />

              <Field label="Kural Başlangıç Tarihi">
                <input
                  type="date"
                  value={ruleStart}
                  onChange={(event) =>
                    setRuleStart(
                      event.target.value
                    )
                  }
                  className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
                />
              </Field>

              <Field label="Kural Bitiş Tarihi">
                <input
                  type="date"
                  value={ruleEnd}
                  min={ruleStart}
                  onChange={(event) =>
                    setRuleEnd(
                      event.target.value
                    )
                  }
                  className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
                />
              </Field>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <button
                type="submit"
                disabled={saving}
                className={`rounded-2xl elegant-button-gold px-5 py-4 font-black disabled:opacity-50 ${
                  editingRuleId
                    ? ""
                    : "sm:col-span-2"
                }`}
              >
                {saving
                  ? "Kaydediliyor..."
                  : editingRuleId
                    ? "Değişiklikleri Kaydet"
                    : "Kuralı Oluştur"}
              </button>

              {editingRuleId ? (
                <button
                  type="button"
                  onClick={resetRuleForm}
                  disabled={saving}
                  className="rounded-2xl border border-white/10 px-5 py-4 font-bold text-zinc-200 transition hover:bg-white/10 disabled:opacity-50"
                >
                  İptal Et
                </button>
              ) : null}
            </div>
          </form>

          <section className="rounded-[2rem] elegant-card p-5 md:p-6">
            <h2 className="text-xl font-black md:text-2xl">
              Aktif Prim Kuralları
            </h2>

            <p className="mt-2 text-sm text-zinc-500">
              Aynı kişi için kişisel kural varsa,
              grup yüzdesi yerine kişisel yüzde
              kullanılır.
            </p>

            {rules.length === 0 ? (
              <div className="mt-5 rounded-2xl elegant-card-soft p-5 text-sm text-zinc-400">
                Henüz prim kuralı oluşturulmadı.
              </div>
            ) : (
              <div className="mt-5 space-y-3">
                {rules.map((rule) => (
                  <div
                    key={rule.id}
                    className="rounded-2xl elegant-card-soft p-4"
                  >
                    <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-black">
                            {roleLabel(
                              rule.staff_role
                            )}
                          </p>

                          <span className="rounded-full border border-yellow-400/30 bg-yellow-400/10 px-3 py-1 text-xs font-black text-yellow-200">
                            %
                            {Number(
                              rule.percentage || 0
                            ).toLocaleString(
                              "tr-TR",
                              {
                                maximumFractionDigits: 2,
                              }
                            )}
                          </span>

                          <span
                            className={`rounded-full border px-3 py-1 text-xs font-bold ${
                              rule.is_active
                                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                                : "border-zinc-700 bg-zinc-800/60 text-zinc-400"
                            }`}
                          >
                            {rule.is_active
                              ? "Aktif"
                              : "Pasif"}
                          </span>
                        </div>

                        <p className="mt-2 text-sm font-bold text-white">
                          {rule.member_id
                            ? rule.member_name ||
                              "Personel"
                            : rule.staff_role ===
                                "artist"
                              ? "Tüm Dövmeciler"
                              : "Tüm Tasarımcılar"}
                        </p>

                        <p className="mt-1 text-xs text-zinc-500">
                          {formatDate(
                            rule.effective_from
                          )}{" "}
                          →{" "}
                          {rule.effective_to
                            ? formatDate(
                                rule.effective_to
                              )
                            : "Süresiz"}
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            startEditRule(rule)
                          }
                          disabled={saving}
                          className="rounded-xl border border-yellow-400/30 bg-yellow-400/10 px-4 py-2 text-sm font-bold text-yellow-200 transition hover:bg-yellow-400/20 disabled:opacity-50"
                        >
                          Düzenle
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            toggleRule(rule)
                          }
                          disabled={saving}
                          className="rounded-xl border border-white/10 px-4 py-2 text-sm font-bold text-zinc-200 transition hover:bg-white/10 disabled:opacity-50"
                        >
                          {rule.is_active
                            ? "Pasif Yap"
                            : "Aktif Et"}
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </section>

        <section className="mb-8 rounded-[2rem] elegant-card p-5 md:p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <h2 className="text-xl font-black md:text-2xl">
                Prim Hesapla
              </h2>

              <p className="mt-2 text-sm leading-6 text-zinc-500">
                Seçilen tarih aralığında bilet tarihi bulunan
                ve durumu Yapıldı olan biletleri seçer.
                Seçilen personelin bu biletlerdeki satış toplamına
                geçerli yüzde kuralını uygular.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={applyThisMonth}
                className="rounded-xl border border-white/10 px-4 py-2 text-sm font-bold text-zinc-300 hover:bg-white/10"
              >
                Bu Ay
              </button>

              <button
                type="button"
                onClick={applyPreviousMonth}
                className="rounded-xl border border-white/10 px-4 py-2 text-sm font-bold text-zinc-300 hover:bg-white/10"
              >
                Geçen Ay
              </button>

              <button
                type="button"
                onClick={applyThisYear}
                className="rounded-xl border border-white/10 px-4 py-2 text-sm font-bold text-zinc-300 hover:bg-white/10"
              >
                Bu Yıl
              </button>
            </div>
          </div>

          <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <Field label="Başlangıç Tarihi">
              <input
                type="date"
                value={filterStart}
                max={filterEnd}
                onChange={(event) =>
                  setFilterStart(
                    event.target.value
                  )
                }
                className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
              />
            </Field>

            <Field label="Bitiş Tarihi">
              <input
                type="date"
                value={filterEnd}
                min={filterStart}
                onChange={(event) =>
                  setFilterEnd(
                    event.target.value
                  )
                }
                className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
              />
            </Field>

            <Field label="Personel Türü">
              <select
                value={filterRole}
                onChange={(event) =>
                  setFilterRole(
                    event.target
                      .value as RoleFilter
                  )
                }
                className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
              >
                <option value="all">
                  Dövmeci + Tasarımcı
                </option>
                <option value="artist">
                  Dövmeci
                </option>
                <option value="designer">
                  Tasarımcı
                </option>
              </select>
            </Field>

            <Field label="Personel">
              <select
                value={filterMemberId}
                onChange={(event) =>
                  setFilterMemberId(
                    event.target.value
                  )
                }
                className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
              >
                <option value="">
                  Tüm Personel
                </option>

                {filteredStaff.map((member) => (
                  <option
                    key={member.member_id}
                    value={member.member_id}
                  >
                    {member.full_name} —{" "}
                    {roleLabel(member.role)}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <button
            type="button"
            onClick={refreshDashboard}
            disabled={calculating}
            className="mt-5 w-full rounded-2xl elegant-button-gold px-5 py-4 font-black disabled:opacity-50"
          >
            {calculating
              ? "Hesaplanıyor..."
              : "Seçilen Dönemin Primini Hesapla"}
          </button>
        </section>

        <section className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <SummaryCard
            label="Tamamlanan İş"
            value={String(
              Number(
                summary.completed_work_count || 0
              )
            )}
          />

          <SummaryCard
            label="Tamamlanan Satış"
            value={formatCurrency(
              summary.sales_total
            )}
          />

          <SummaryCard
            label="Hesaplanan Prim"
            value={formatCurrency(
              summary.commission_total
            )}
            valueClassName="text-yellow-200"
          />
        </section>

        {Number(
          summary.no_rule_work_count || 0
        ) > 0 ? (
          <div className="mb-6 rounded-2xl border border-yellow-500/30 bg-yellow-500/10 p-4 text-sm text-yellow-100">
            Seçili dönemde{" "}
            <strong>
              {Number(
                summary.no_rule_work_count || 0
              )}
            </strong>{" "}
            tamamlanmış iş için geçerli prim
            kuralı bulunamadığından bu işler prim
            toplamına dahil edilmedi.
          </div>
        ) : null}

        <section className="mb-8">
          <div className="mb-5 flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
            <div>
              <h2 className="text-2xl font-black">
                Hesaba Dahil Edilen Biletler
              </h2>

              <p className="mt-1 text-sm text-zinc-500">
                Yalnızca {formatDate(filterStart)} – {formatDate(filterEnd)}
                tarihleri arasında bilet tarihi bulunan ve durumu Yapıldı olan işler.
              </p>
            </div>

            <p className="text-sm font-bold text-zinc-400">
              {works.length} kayıt
            </p>
          </div>

          {works.length === 0 ? (
            <div className="rounded-[2rem] elegant-card p-6 text-zinc-400">
              Bu tarih ve personel filtresinde hesaba dahil edilen bilet bulunamadı.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-[2rem] elegant-card">
              <table className="w-full min-w-[900px] text-left">
                <thead className="border-b border-white/10 text-xs uppercase tracking-wider text-zinc-500">
                  <tr>
                    <th className="px-5 py-4">Bilet</th>
                    <th className="px-5 py-4">Tarih</th>
                    <th className="px-5 py-4">Müşteri</th>
                    <th className="px-5 py-4">Personel</th>
                    <th className="px-5 py-4 text-right">Satış</th>
                    <th className="px-5 py-4 text-right">Yüzde</th>
                    <th className="px-5 py-4 text-right">Prim</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-white/10">
                  {works.map((work) => (
                    <tr
                      key={`${work.staff_role}-${work.member_id}-${work.ticket_id}`}
                      className="text-sm"
                    >
                      <td className="px-5 py-4 font-black text-white">
                        {work.ticket_no}
                      </td>

                      <td className="px-5 py-4 text-zinc-300">
                        {formatDate(work.ticket_date)}
                      </td>

                      <td className="px-5 py-4 text-zinc-300">
                        {work.customer_name || "-"}
                      </td>

                      <td className="px-5 py-4">
                        <p className="font-bold text-white">
                          {work.member_name}
                        </p>
                        <p className="mt-1 text-xs text-zinc-500">
                          {roleLabel(work.staff_role)}
                        </p>
                      </td>

                      <td className="px-5 py-4 text-right font-bold text-white">
                        {formatCurrency(work.sales_amount)}
                      </td>

                      <td className="px-5 py-4 text-right font-black text-yellow-200">
                        {work.has_rule && work.percentage !== null
                          ? `%${Number(work.percentage || 0).toLocaleString("tr-TR", {
                              maximumFractionDigits: 2,
                            })}`
                          : "Kural yok"}
                      </td>

                      <td className="px-5 py-4 text-right font-black text-yellow-200">
                        {work.has_rule
                          ? formatCurrency(work.commission_amount)
                          : "-"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section>
          <div className="mb-5">
            <h2 className="text-2xl font-black">
              Personel Prim Sonuçları
            </h2>

            <p className="mt-1 text-sm text-zinc-500">
              {formatDate(filterStart)} →{" "}
              {formatDate(filterEnd)}
            </p>
          </div>

          {results.length === 0 ? (
            <div className="rounded-[2rem] elegant-card p-6 text-zinc-400">
              Seçilen filtrelerde hesaplanabilecek
              tamamlanmış satış bulunamadı.
            </div>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {results.map((result) => (
                <article
                  key={`${result.staff_role}-${result.member_id}`}
                  className="rounded-[2rem] elegant-card p-5 md:p-6"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <p className="text-xl font-black">
                        {result.member_name}
                      </p>

                      <p className="mt-1 text-sm text-zinc-500">
                        {roleLabel(
                          result.staff_role
                        )}
                      </p>
                    </div>

                    <div className="rounded-full border border-yellow-400/30 bg-yellow-400/10 px-4 py-2 text-sm font-black text-yellow-200">
                      {percentageLabel(
                        result.applied_percentages
                      )}
                    </div>
                  </div>

                  <div className="mt-5 grid grid-cols-3 gap-3">
                    <MiniCard
                      label="Tamamlanan İş"
                      value={String(
                        Number(
                          result.completed_work_count ||
                            0
                        )
                      )}
                    />

                    <MiniCard
                      label="Satış"
                      value={formatCurrency(
                        result.sales_total
                      )}
                    />

                    <MiniCard
                      label="Prim"
                      value={formatCurrency(
                        result.commission_total
                      )}
                      valueClassName="text-yellow-200"
                    />
                  </div>

                  {Number(
                    result.no_rule_work_count || 0
                  ) > 0 ? (
                    <p className="mt-4 text-xs text-yellow-200/80">
                      {Number(
                        result.no_rule_work_count ||
                          0
                      )}{" "}
                      tamamlanmış iş, o tarihte
                      geçerli prim kuralı olmadığı
                      için hesaba katılmadı.
                    </p>
                  ) : null}
                </article>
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
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm text-zinc-400">
        {label}
      </span>
      {children}
    </label>
  );
}

function SummaryCard({
  label,
  value,
  valueClassName = "",
}: {
  label: string;
  value: string;
  valueClassName?: string;
}) {
  return (
    <div className="rounded-2xl elegant-card p-4 md:p-5">
      <p className="text-xs text-zinc-400 md:text-sm">
        {label}
      </p>

      <p
        className={`mt-2 text-xl font-black md:text-2xl ${valueClassName}`}
      >
        {value}
      </p>
    </div>
  );
}

function MiniCard({
  label,
  value,
  valueClassName = "",
}: {
  label: string;
  value: string;
  valueClassName?: string;
}) {
  return (
    <div className="rounded-2xl elegant-card-soft p-4">
      <p className="text-xs text-zinc-500">
        {label}
      </p>

      <p
        className={`mt-1 text-sm font-black text-white ${valueClassName}`}
      >
        {value}
      </p>
    </div>
  );
}