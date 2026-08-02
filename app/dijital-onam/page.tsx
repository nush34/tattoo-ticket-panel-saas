"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "../../lib/supabase/client";
import {
  getCurrentStudio,
  getPanelPathByRole,
  type CurrentStudio,
} from "../../lib/saas/studio";

type ConsentStatus = "draft" | "signed" | "void";

type ConsentTemplate = {
  id: string;
  code: string;
  name: string;
  consent_type: string;
  intro_text: string;
  clauses: Array<{ id: string; label: string }>;
  health_questions: Array<{
    id: string;
    label: string;
    warning_on_yes?: boolean;
  }>;
  is_active: boolean;
  updated_at: string;
};

type ConsentForm = {
  id: string;
  ticket_id: string;
  ticket_no: string;
  template_name: string;
  customer_name: string;
  customer_phone: string | null;
  signer_name: string | null;
  status: ConsentStatus;
  signed_at: string | null;
  created_at: string;
  tattoo_date: string;
  ticket_status: string;
};

type TicketOption = {
  ticket_id: string;
  ticket_no: string;
  customer_name: string;
  customer_phone: string | null;
  tattoo_date: string;
  appointment_time: string | null;
  status: string;
  latest_form_id: string | null;
  latest_form_status: ConsentStatus | null;
};

type DashboardData = {
  templates: ConsentTemplate[];
  forms: ConsentForm[];
  tickets: TicketOption[];
};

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

function formatDateTime(value?: string | null) {
  if (!value) return "-";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "-";

  return date.toLocaleString("tr-TR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function statusLabel(status: ConsentStatus) {
  if (status === "signed") return "İmzalandı";
  if (status === "void") return "Geçersiz";
  return "İmza Bekliyor";
}

function statusClass(status: ConsentStatus) {
  if (status === "signed") {
    return "border-emerald-500/30 bg-emerald-500/10 text-emerald-200";
  }

  if (status === "void") {
    return "border-red-500/30 bg-red-500/10 text-red-200";
  }

  return "border-yellow-400/30 bg-yellow-400/10 text-yellow-200";
}

function textLinesToItems(value: string, prefix: string) {
  return value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((label, index) => ({
      id: `${prefix}_${index + 1}`,
      label,
      ...(prefix === "health" ? { warning_on_yes: true } : {}),
    }));
}

export default function DijitalOnamPage() {
  const router = useRouter();

  const [studio, setStudio] = useState<CurrentStudio | null>(null);
  const [addonEnabled, setAddonEnabled] = useState<boolean | null>(null);
  const [data, setData] = useState<DashboardData>({
    templates: [],
    forms: [],
    tickets: [],
  });

  const [selectedTicketId, setSelectedTicketId] = useState("");
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [searchText, setSearchText] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | ConsentStatus>(
    "all"
  );

  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(
    null
  );
  const [templateName, setTemplateName] = useState("");
  const [templateType, setTemplateType] = useState("tattoo");
  const [templateIntro, setTemplateIntro] = useState("");
  const [templateClauses, setTemplateClauses] = useState("");
  const [templateQuestions, setTemplateQuestions] = useState("");
  const [templateActive, setTemplateActive] = useState(true);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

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
      router.replace(getPanelPathByRole(currentStudio.role));
      return;
    }

    setStudio(currentStudio);

    const { data: licenseData, error: licenseError } = await supabase.rpc(
      "has_my_addon",
      { p_addon_code: "digital_consent" }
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

    const { data: dashboardData, error: dashboardError } = await supabase.rpc(
      "get_digital_consent_dashboard",
      { target_studio_id: currentStudio.studio_id }
    );

    if (dashboardError) {
      setErrorMessage(dashboardError.message);
      setLoading(false);
      return;
    }

    const cleanData = (dashboardData || {}) as DashboardData;
    const templates = Array.isArray(cleanData.templates)
      ? cleanData.templates
      : [];
    const forms = Array.isArray(cleanData.forms) ? cleanData.forms : [];
    const tickets = Array.isArray(cleanData.tickets) ? cleanData.tickets : [];

    setData({ templates, forms, tickets });

    const firstTemplate = templates.find((item) => item.is_active);
    if (firstTemplate) {
      setSelectedTemplateId((current) => current || firstTemplate.id);
      if (!editingTemplateId) loadTemplateIntoEditor(firstTemplate);
    }

    const firstTicket = tickets[0];
    if (firstTicket) {
      setSelectedTicketId((current) => current || firstTicket.ticket_id);
    }

    setLoading(false);
  }

  function loadTemplateIntoEditor(template: ConsentTemplate) {
    setEditingTemplateId(template.id);
    setTemplateName(template.name);
    setTemplateType(template.consent_type || "tattoo");
    setTemplateIntro(template.intro_text);
    setTemplateClauses(
      (template.clauses || []).map((item) => item.label).join("\n")
    );
    setTemplateQuestions(
      (template.health_questions || [])
        .map((item) => item.label)
        .join("\n")
    );
    setTemplateActive(template.is_active);
  }

  function startNewTemplate() {
    setEditingTemplateId(null);
    setTemplateName("Yeni Onam Şablonu");
    setTemplateType("tattoo");
    setTemplateIntro(
      "Aşağıdaki beyanları okuyup doğru ve eksiksiz yanıtladığımı kabul ediyorum."
    );
    setTemplateClauses("");
    setTemplateQuestions("");
    setTemplateActive(true);
  }

  async function createForm() {
    if (!selectedTicketId || !selectedTemplateId) {
      setErrorMessage("Bilet ve onam şablonu seçmelisin.");
      return;
    }

    setSaving(true);
    setErrorMessage("");
    setSuccessMessage("");

    const supabase = createClient();
    const { data: formId, error } = await supabase.rpc(
      "create_digital_consent_form",
      {
        target_ticket_id: selectedTicketId,
        p_template_id: selectedTemplateId,
      }
    );

    if (error) {
      setErrorMessage(error.message);
      setSaving(false);
      return;
    }

    setSaving(false);
    router.push(`/dijital-onam/${String(formId)}`);
  }

  async function saveTemplate() {
    if (!studio) return;

    setSaving(true);
    setErrorMessage("");
    setSuccessMessage("");

    const clauses = textLinesToItems(templateClauses, "clause");
    const questions = textLinesToItems(templateQuestions, "health");

    const supabase = createClient();
    const { data: templateId, error } = await supabase.rpc(
      "save_digital_consent_template",
      {
        target_studio_id: studio.studio_id,
        p_template_id: editingTemplateId,
        p_name: templateName,
        p_consent_type: templateType,
        p_intro_text: templateIntro,
        p_clauses: clauses,
        p_health_questions: questions,
        p_is_active: templateActive,
      }
    );

    if (error) {
      setErrorMessage(error.message);
      setSaving(false);
      return;
    }

    setSuccessMessage("Onam şablonu kaydedildi.");
    setEditingTemplateId(String(templateId));
    setSaving(false);
    await loadPage();
  }

  async function voidForm(form: ConsentForm) {
    const reason = window.prompt(
      "Formu geçersiz kılma nedenini yazabilirsin:",
      "Yanlış veya yenilenmiş form"
    );

    if (reason === null) return;

    const confirmed = window.confirm(
      `${form.customer_name} adına oluşturulan form geçersiz kılınacak. Devam edilsin mi?`
    );

    if (!confirmed) return;

    setSaving(true);
    setErrorMessage("");

    const supabase = createClient();
    const { error } = await supabase.rpc("void_digital_consent_form", {
      p_form_id: form.id,
      p_reason: reason,
    });

    if (error) {
      setErrorMessage(error.message);
      setSaving(false);
      return;
    }

    setSuccessMessage("Onam formu geçersiz kılındı.");
    setSaving(false);
    await loadPage();
  }

  const filteredForms = useMemo(() => {
    const cleanSearch = searchText.trim().toLocaleLowerCase("tr-TR");

    return data.forms.filter((form) => {
      if (statusFilter !== "all" && form.status !== statusFilter) {
        return false;
      }

      if (!cleanSearch) return true;

      return [
        form.customer_name,
        form.customer_phone,
        form.ticket_no,
        form.template_name,
      ]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase("tr-TR")
        .includes(cleanSearch);
    });
  }, [data.forms, searchText, statusFilter]);

  const summary = useMemo(() => {
    return {
      total: data.forms.length,
      draft: data.forms.filter((form) => form.status === "draft").length,
      signed: data.forms.filter((form) => form.status === "signed").length,
      void: data.forms.filter((form) => form.status === "void").length,
    };
  }, [data.forms]);

  if (loading) {
    return (
      <main className="min-h-screen elegant-page p-4 text-white md:p-6">
        <div className="mx-auto max-w-7xl rounded-[2rem] elegant-card p-6">
          Dijital onam sistemi yükleniyor...
        </div>
      </main>
    );
  }

  if (addonEnabled === false) {
    return (
      <main className="min-h-screen elegant-page p-4 text-white md:p-6">
        <div className="mx-auto max-w-4xl rounded-[2rem] elegant-card p-6 md:p-10">
          <div className="text-4xl">🔒</div>
          <p className="mt-5 inline-flex rounded-full elegant-badge-gold px-3 py-1 text-xs font-semibold">
            Ücretli Eklenti
          </p>
          <h1 className="mt-4 text-3xl font-black">Dijital Onam Formu</h1>
          <p className="mt-4 text-zinc-400">
            Dijital imza, sağlık beyanı ve KVKK onamlarını biletlerle birlikte
            saklar.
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
            Dijital Onam Formu
          </h1>
          <p className="mt-3 max-w-3xl text-zinc-400">
            Bilete bağlı onam formu oluştur, müşteriye tablet veya bilgisayar
            üzerinden imzalat ve imzalı kaydı değiştirilemez biçimde sakla.
          </p>
        </header>

        {errorMessage ? (
          <MessageBox type="error" text={errorMessage} />
        ) : null}
        {successMessage ? (
          <MessageBox type="success" text={successMessage} />
        ) : null}

        <section className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
          <SummaryCard label="Toplam Form" value={summary.total} />
          <SummaryCard label="İmza Bekliyor" value={summary.draft} />
          <SummaryCard label="İmzalandı" value={summary.signed} />
          <SummaryCard label="Geçersiz" value={summary.void} />
        </section>

        <section className="mb-8 rounded-[2rem] elegant-card p-5 md:p-6">
          <h2 className="text-xl font-black md:text-2xl">
            Yeni Onam Formu Oluştur
          </h2>
          <p className="mt-1 text-sm text-zinc-500">
            Bilet ve şablon seçildikten sonra müşteri imza ekranı açılır.
          </p>

          <div className="mt-5 grid gap-4 lg:grid-cols-[1fr_1fr_auto]">
            <div>
              <label className="mb-2 block text-sm text-zinc-400">Bilet</label>
              <select
                value={selectedTicketId}
                onChange={(event) => setSelectedTicketId(event.target.value)}
                className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
              >
                <option value="">Bilet seç</option>
                {data.tickets.map((ticket) => (
                  <option key={ticket.ticket_id} value={ticket.ticket_id}>
                    {ticket.ticket_no} · {ticket.customer_name} · {formatDate(ticket.tattoo_date)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-2 block text-sm text-zinc-400">
                Onam Şablonu
              </label>
              <select
                value={selectedTemplateId}
                onChange={(event) => setSelectedTemplateId(event.target.value)}
                className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
              >
                <option value="">Şablon seç</option>
                {data.templates
                  .filter((template) => template.is_active)
                  .map((template) => (
                    <option key={template.id} value={template.id}>
                      {template.name}
                    </option>
                  ))}
              </select>
            </div>

            <div className="flex items-end">
              <button
                type="button"
                onClick={createForm}
                disabled={saving}
                className="w-full rounded-2xl elegant-button-gold px-5 py-4 font-black disabled:opacity-50"
              >
                İmza Ekranını Aç
              </button>
            </div>
          </div>
        </section>

        <section className="mb-8 rounded-[2rem] elegant-card p-5 md:p-6">
          <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
            <div>
              <h2 className="text-xl font-black md:text-2xl">
                Onam Şablonları
              </h2>
              <p className="mt-1 text-sm text-zinc-500">
                Her satır ayrı bir onam maddesi veya sağlık sorusudur.
              </p>
            </div>
            <button
              type="button"
              onClick={startNewTemplate}
              className="rounded-2xl border border-white/10 px-4 py-3 text-sm font-bold hover:bg-white/10"
            >
              Yeni Şablon
            </button>
          </div>

          <div className="mt-5 flex flex-wrap gap-2">
            {data.templates.map((template) => (
              <button
                key={template.id}
                type="button"
                onClick={() => loadTemplateIntoEditor(template)}
                className={`rounded-xl border px-3 py-2 text-sm font-bold ${
                  editingTemplateId === template.id
                    ? "border-yellow-400 bg-yellow-400/10 text-yellow-200"
                    : "border-white/10 text-zinc-300 hover:bg-white/10"
                }`}
              >
                {template.name}
              </button>
            ))}
          </div>

          <div className="mt-5 grid gap-4 md:grid-cols-2">
            <Field label="Şablon Adı">
              <input
                value={templateName}
                onChange={(event) => setTemplateName(event.target.value)}
                className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
              />
            </Field>

            <Field label="Form Türü">
              <select
                value={templateType}
                onChange={(event) => setTemplateType(event.target.value)}
                className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
              >
                <option value="tattoo">Dövme Onamı</option>
                <option value="piercing">Piercing Onamı</option>
                <option value="minor_guardian">Veli Onamı</option>
                <option value="media_release">Görsel Kullanım İzni</option>
                <option value="kvkk">KVKK Açık Rıza</option>
              </select>
            </Field>

            <div className="md:col-span-2">
              <Field label="Bilgilendirme Metni">
                <textarea
                  rows={4}
                  value={templateIntro}
                  onChange={(event) => setTemplateIntro(event.target.value)}
                  className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
                />
              </Field>
            </div>

            <Field label="Onam Maddeleri — Her satıra bir madde">
              <textarea
                rows={8}
                value={templateClauses}
                onChange={(event) => setTemplateClauses(event.target.value)}
                className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
              />
            </Field>

            <Field label="Sağlık Soruları — Her satıra bir soru">
              <textarea
                rows={8}
                value={templateQuestions}
                onChange={(event) => setTemplateQuestions(event.target.value)}
                className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
              />
            </Field>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-3 text-sm text-zinc-300">
              <input
                type="checkbox"
                checked={templateActive}
                onChange={(event) => setTemplateActive(event.target.checked)}
                className="h-5 w-5"
              />
              Şablon aktif
            </label>

            <button
              type="button"
              onClick={saveTemplate}
              disabled={saving}
              className="rounded-2xl elegant-button-gold px-6 py-4 font-black disabled:opacity-50"
            >
              Şablonu Kaydet
            </button>
          </div>
        </section>

        <section>
          <div className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <h2 className="text-2xl font-black">Onam Kayıtları</h2>
              <p className="mt-1 text-sm text-zinc-500">
                {filteredForms.length} kayıt gösteriliyor.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:w-[620px]">
              <select
                value={statusFilter}
                onChange={(event) =>
                  setStatusFilter(event.target.value as "all" | ConsentStatus)
                }
                className="rounded-2xl elegant-input px-4 py-3 text-white"
              >
                <option value="all">Tüm durumlar</option>
                <option value="draft">İmza bekliyor</option>
                <option value="signed">İmzalandı</option>
                <option value="void">Geçersiz</option>
              </select>

              <input
                value={searchText}
                onChange={(event) => setSearchText(event.target.value)}
                placeholder="Müşteri, telefon veya bilet ara..."
                className="rounded-2xl elegant-input px-4 py-3 text-white"
              />
            </div>
          </div>

          {filteredForms.length === 0 ? (
            <div className="rounded-[2rem] elegant-card p-6 text-zinc-400">
              Onam kaydı bulunamadı.
            </div>
          ) : (
            <div className="space-y-4">
              {filteredForms.map((form) => (
                <article
                  key={form.id}
                  className="rounded-[2rem] elegant-card p-5 md:p-6"
                >
                  <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-lg font-black">
                          {form.customer_name}
                        </h3>
                        <span
                          className={`rounded-full border px-3 py-1 text-xs font-bold ${statusClass(
                            form.status
                          )}`}
                        >
                          {statusLabel(form.status)}
                        </span>
                      </div>

                      <p className="mt-2 text-sm text-zinc-400">
                        {form.ticket_no} · {form.template_name}
                      </p>
                      <p className="mt-1 text-xs text-zinc-500">
                        Randevu: {formatDate(form.tattoo_date)} · Oluşturma: {formatDateTime(form.created_at)}
                      </p>
                      {form.signed_at ? (
                        <p className="mt-1 text-xs text-emerald-300">
                          İmza: {formatDateTime(form.signed_at)} · {form.signer_name}
                        </p>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap gap-3">
                      <Link
                        href={`/dijital-onam/${form.id}`}
                        className="rounded-2xl elegant-button-gold px-4 py-3 text-sm font-black"
                      >
                        {form.status === "draft" ? "İmzaya Aç" : "Formu Gör"}
                      </Link>

                      {form.status !== "void" ? (
                        <button
                          type="button"
                          onClick={() => voidForm(form)}
                          disabled={saving}
                          className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-bold text-red-200 disabled:opacity-50"
                        >
                          Geçersiz Kıl
                        </button>
                      ) : null}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

function SummaryCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl elegant-card p-4 md:p-5">
      <p className="text-xs text-zinc-400">{label}</p>
      <p className="mt-2 text-2xl font-black">{value}</p>
    </div>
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