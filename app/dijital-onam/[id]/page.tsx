"use client";

import Link from "next/link";
import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { useParams, useRouter } from "next/navigation";
import { createClient } from "../../../lib/supabase/client";
import {
  getCurrentStudio,
  getPanelPathByRole,
  type CurrentStudio,
} from "../../../lib/saas/studio";

type ConsentStatus = "draft" | "signed" | "void";

type ConsentItem = {
  id: string;
  label: string;
  warning_on_yes?: boolean;
};

type ConsentFormData = {
  id: string;
  studio_id: string;
  studio_name: string;
  ticket_id: string;
  ticket_no: string;
  template_name: string;
  consent_type: string;
  intro_text: string;
  clauses: ConsentItem[];
  health_questions: ConsentItem[];
  customer_name: string;
  customer_phone: string | null;
  signer_name: string | null;
  guardian_name: string | null;
  answers: Record<string, boolean>;
  accepted_clauses: boolean;
  kvkk_accepted: boolean;
  media_permission: boolean;
  signature_data_url: string | null;
  status: ConsentStatus;
  signed_at: string | null;
  voided_at: string | null;
  void_reason: string | null;
  tattoo_date: string;
  appointment_time: string | null;
  created_at: string;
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

export default function DijitalOnamFormPage() {
  const params = useParams();
  const router = useRouter();
  const formId = Array.isArray(params.id) ? params.id[0] : params.id;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);

  const [studio, setStudio] = useState<CurrentStudio | null>(null);
  const [form, setForm] = useState<ConsentFormData | null>(null);
  const [signerName, setSignerName] = useState("");
  const [guardianName, setGuardianName] = useState("");
  const [answers, setAnswers] = useState<Record<string, boolean>>({});
  const [acceptedClauses, setAcceptedClauses] = useState(false);
  const [kvkkAccepted, setKvkkAccepted] = useState(false);
  const [mediaPermission, setMediaPermission] = useState(false);
  const [signatureDrawn, setSignatureDrawn] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  useEffect(() => {
    loadPage();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formId]);

  useEffect(() => {
    if (!form || form.status !== "draft") return;

    const canvas = canvasRef.current;
    if (!canvas) return;

    const resizeCanvas = () => {
      const rect = canvas.getBoundingClientRect();
      const ratio = window.devicePixelRatio || 1;

      canvas.width = Math.max(1, Math.floor(rect.width * ratio));
      canvas.height = Math.max(1, Math.floor(rect.height * ratio));

      const context = canvas.getContext("2d");
      if (!context) return;

      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.lineWidth = 2.4;
      context.lineCap = "round";
      context.lineJoin = "round";
      context.strokeStyle = "#111111";
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, rect.width, rect.height);
      setSignatureDrawn(false);
    };

    resizeCanvas();
    window.addEventListener("resize", resizeCanvas);

    return () => window.removeEventListener("resize", resizeCanvas);
  }, [form]);

  async function loadPage() {
    setLoading(true);
    setErrorMessage("");

    const currentStudio = await getCurrentStudio();

    if (!currentStudio) {
      router.replace("/login");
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

    if (!formId) {
      setErrorMessage("Onam formu bulunamadı.");
      setLoading(false);
      return;
    }

    const supabase = createClient();
    const { data, error } = await supabase.rpc("get_digital_consent_form", {
      p_form_id: formId,
    });

    if (error) {
      setErrorMessage(error.message);
      setLoading(false);
      return;
    }

    const loadedForm = data as ConsentFormData;
    setForm(loadedForm);
    setSignerName(loadedForm.signer_name || loadedForm.customer_name || "");
    setGuardianName(loadedForm.guardian_name || "");
    setAnswers(loadedForm.answers || {});
    setAcceptedClauses(Boolean(loadedForm.accepted_clauses));
    setKvkkAccepted(Boolean(loadedForm.kvkk_accepted));
    setMediaPermission(Boolean(loadedForm.media_permission));
    setLoading(false);
  }

  function getCanvasPoint(event: ReactPointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return null;

    const rect = canvas.getBoundingClientRect();

    return {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    };
  }

  function startDrawing(event: ReactPointerEvent<HTMLCanvasElement>) {
    const point = getCanvasPoint(event);
    if (!point) return;

    event.currentTarget.setPointerCapture(event.pointerId);
    drawingRef.current = true;
    lastPointRef.current = point;
  }

  function draw(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;

    const canvas = canvasRef.current;
    const currentPoint = getCanvasPoint(event);
    const lastPoint = lastPointRef.current;

    if (!canvas || !currentPoint || !lastPoint) return;

    const context = canvas.getContext("2d");
    if (!context) return;

    context.beginPath();
    context.moveTo(lastPoint.x, lastPoint.y);
    context.lineTo(currentPoint.x, currentPoint.y);
    context.stroke();

    lastPointRef.current = currentPoint;
    setSignatureDrawn(true);
  }

  function stopDrawing(event: ReactPointerEvent<HTMLCanvasElement>) {
    drawingRef.current = false;
    lastPointRef.current = null;

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function clearSignature() {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const context = canvas.getContext("2d");
    if (!context) return;

    const rect = canvas.getBoundingClientRect();
    context.clearRect(0, 0, rect.width, rect.height);
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, rect.width, rect.height);
    context.strokeStyle = "#111111";
    setSignatureDrawn(false);
  }

  async function submitForm() {
    if (!form) return;

    const unanswered = (form.health_questions || []).filter(
      (question) => answers[question.id] === undefined
    );

    if (unanswered.length > 0) {
      setErrorMessage("Tüm sağlık sorularını Evet veya Hayır olarak yanıtla.");
      return;
    }

    if (!signatureDrawn) {
      setErrorMessage("İmza alanına imza çizilmelidir.");
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;

    const confirmed = window.confirm(
      "Form imzalandıktan sonra içeriği değiştirilemez. Onaylıyor musun?"
    );

    if (!confirmed) return;

    setSaving(true);
    setErrorMessage("");
    setSuccessMessage("");

    const supabase = createClient();
    const { error } = await supabase.rpc("complete_digital_consent_form", {
      p_form_id: form.id,
      p_signer_name: signerName,
      p_guardian_name: guardianName || null,
      p_answers: answers,
      p_accepted_clauses: acceptedClauses,
      p_kvkk_accepted: kvkkAccepted,
      p_media_permission: mediaPermission,
      p_signature_data_url: canvas.toDataURL("image/png"),
      p_user_agent: navigator.userAgent,
    });

    if (error) {
      setErrorMessage(error.message);
      setSaving(false);
      return;
    }

    setSuccessMessage("Onam formu başarıyla imzalandı.");
    setSaving(false);
    await loadPage();
  }

  if (loading) {
    return (
      <main className="min-h-screen elegant-page p-4 text-white md:p-6">
        <div className="mx-auto max-w-5xl rounded-[2rem] elegant-card p-6">
          Onam formu hazırlanıyor...
        </div>
      </main>
    );
  }

  if (!studio || !form) {
    return (
      <main className="min-h-screen elegant-page p-4 text-white md:p-6">
        <div className="mx-auto max-w-5xl rounded-[2rem] border border-red-500/30 bg-red-500/10 p-6 text-red-200">
          {errorMessage || "Onam formu bulunamadı."}
        </div>
      </main>
    );
  }

  const isSigned = form.status === "signed";
  const isVoid = form.status === "void";

  return (
    <>
      <style jsx global>{`
        @media print {
          .no-print {
            display: none !important;
          }

          body {
            background: white !important;
          }

          .consent-print {
            color: black !important;
            background: white !important;
          }
        }
      `}</style>

      <main className="consent-print min-h-screen elegant-page p-4 text-white md:p-6">
        <div className="mx-auto max-w-5xl">
          <div className="no-print mb-5 flex flex-wrap items-center justify-between gap-3">
            <Link
              href="/dijital-onam"
              className="rounded-2xl border border-white/10 px-4 py-3 text-sm font-bold hover:bg-white/10"
            >
              ← Onam Listesine Dön
            </Link>

            <div className="flex gap-3">
              <Link
                href={`/biletler/${form.ticket_id}`}
                className="rounded-2xl border border-yellow-400/20 px-4 py-3 text-sm font-bold text-yellow-200 hover:bg-yellow-400/10"
              >
                Ana Bileti Aç
              </Link>

              {isSigned ? (
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="rounded-2xl elegant-button-gold px-4 py-3 text-sm font-black"
                >
                  Yazdır / PDF
                </button>
              ) : null}
            </div>
          </div>

          {errorMessage ? (
            <div className="no-print mb-5 rounded-3xl border border-red-500/30 bg-red-500/10 p-5 text-red-200">
              {errorMessage}
            </div>
          ) : null}

          {successMessage ? (
            <div className="no-print mb-5 rounded-3xl border border-emerald-500/30 bg-emerald-500/10 p-5 text-emerald-200">
              {successMessage}
            </div>
          ) : null}

          <article className="rounded-[2rem] elegant-card p-5 md:p-8 print:border-0 print:bg-white print:shadow-none">
            <header className="border-b border-white/10 pb-6 print:border-black/20">
              <p className="text-sm font-bold text-yellow-300 print:text-black">
                {form.studio_name}
              </p>
              <h1 className="mt-2 text-3xl font-black print:text-black">
                {form.template_name}
              </h1>
              <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm text-zinc-400 print:text-black">
                <span>Müşteri: {form.customer_name}</span>
                <span>Telefon: {form.customer_phone || "-"}</span>
                <span>Bilet: {form.ticket_no}</span>
                <span>
                  Randevu: {formatDate(form.tattoo_date)} / {form.appointment_time?.slice(0, 5) || "-"}
                </span>
                <span>Durum: {statusLabel(form.status)}</span>
              </div>
            </header>

            {isVoid ? (
              <div className="mt-6 rounded-3xl border border-red-500/30 bg-red-500/10 p-5 text-red-200 print:text-black">
                Bu form geçersiz kılınmıştır. Neden: {form.void_reason || "Belirtilmedi"}
              </div>
            ) : null}

            <section className="mt-7">
              <p className="leading-7 text-zinc-300 print:text-black">
                {form.intro_text}
              </p>
            </section>

            <section className="mt-7">
              <h2 className="text-xl font-black print:text-black">
                Sağlık Beyanı
              </h2>

              <div className="mt-4 space-y-3">
                {(form.health_questions || []).map((question, index) => {
                  const answer = answers[question.id];

                  return (
                    <div
                      key={question.id}
                      className="rounded-2xl elegant-card-soft p-4 print:border print:border-black/20 print:bg-white"
                    >
                      <p className="font-bold print:text-black">
                        {index + 1}. {question.label}
                      </p>

                      {isSigned || isVoid ? (
                        <p
                          className={`mt-2 font-black ${
                            answer ? "text-red-300" : "text-emerald-300"
                          } print:text-black`}
                        >
                          Yanıt: {answer ? "Evet" : "Hayır"}
                        </p>
                      ) : (
                        <div className="mt-3 flex gap-5">
                          <label className="flex items-center gap-2">
                            <input
                              type="radio"
                              name={question.id}
                              checked={answer === true}
                              onChange={() =>
                                setAnswers((current) => ({
                                  ...current,
                                  [question.id]: true,
                                }))
                              }
                            />
                            Evet
                          </label>

                          <label className="flex items-center gap-2">
                            <input
                              type="radio"
                              name={question.id}
                              checked={answer === false}
                              onChange={() =>
                                setAnswers((current) => ({
                                  ...current,
                                  [question.id]: false,
                                }))
                              }
                            />
                            Hayır
                          </label>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="mt-7">
              <h2 className="text-xl font-black print:text-black">
                Onam Maddeleri
              </h2>

              <div className="mt-4 space-y-3">
                {(form.clauses || []).map((clause, index) => (
                  <div
                    key={clause.id}
                    className="rounded-2xl elegant-card-soft p-4 print:border print:border-black/20 print:bg-white print:text-black"
                  >
                    {index + 1}. {clause.label}
                  </div>
                ))}
              </div>
            </section>

            <section className="mt-7 space-y-4">
              {isSigned || isVoid ? (
                <>
                  <ReadOnlyAcceptance
                    label="Onam maddeleri kabul edildi"
                    value={form.accepted_clauses}
                  />
                  <ReadOnlyAcceptance
                    label="KVKK bilgilendirmesi kabul edildi"
                    value={form.kvkk_accepted}
                  />
                  <ReadOnlyAcceptance
                    label="Fotoğraf ve video kullanımına izin verildi"
                    value={form.media_permission}
                  />
                </>
              ) : (
                <>
                  <label className="flex items-start gap-3 rounded-2xl border border-white/10 p-4">
                    <input
                      type="checkbox"
                      checked={acceptedClauses}
                      onChange={(event) => setAcceptedClauses(event.target.checked)}
                      className="mt-1 h-5 w-5"
                    />
                    <span>
                      Yukarıdaki sağlık beyanlarını doğru yanıtladığımı ve onam
                      maddelerini kabul ettiğimi beyan ederim.
                    </span>
                  </label>

                  <label className="flex items-start gap-3 rounded-2xl border border-white/10 p-4">
                    <input
                      type="checkbox"
                      checked={kvkkAccepted}
                      onChange={(event) => setKvkkAccepted(event.target.checked)}
                      className="mt-1 h-5 w-5"
                    />
                    <span>
                      Kişisel verilerimin randevu, işlem ve yasal kayıt amaçlarıyla
                      işlenmesi konusunda bilgilendirildim.
                    </span>
                  </label>

                  <label className="flex items-start gap-3 rounded-2xl border border-white/10 p-4">
                    <input
                      type="checkbox"
                      checked={mediaPermission}
                      onChange={(event) => setMediaPermission(event.target.checked)}
                      className="mt-1 h-5 w-5"
                    />
                    <span>
                      İşlem fotoğraf ve videolarının stüdyo tanıtımlarında
                      kullanılmasına izin veriyorum. Bu alan isteğe bağlıdır.
                    </span>
                  </label>
                </>
              )}
            </section>

            <section className="mt-8 grid gap-5 md:grid-cols-2">
              <div>
                <label className="mb-2 block text-sm text-zinc-400 print:text-black">
                  İmzalayan Ad Soyad
                </label>
                {isSigned || isVoid ? (
                  <div className="rounded-2xl elegant-card-soft p-4 font-black print:border print:border-black/20 print:bg-white print:text-black">
                    {form.signer_name || "-"}
                  </div>
                ) : (
                  <input
                    value={signerName}
                    onChange={(event) => setSignerName(event.target.value)}
                    className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
                  />
                )}
              </div>

              <div>
                <label className="mb-2 block text-sm text-zinc-400 print:text-black">
                  Veli / Vasi Adı — Gerekiyorsa
                </label>
                {isSigned || isVoid ? (
                  <div className="rounded-2xl elegant-card-soft p-4 font-black print:border print:border-black/20 print:bg-white print:text-black">
                    {form.guardian_name || "-"}
                  </div>
                ) : (
                  <input
                    value={guardianName}
                    onChange={(event) => setGuardianName(event.target.value)}
                    className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
                  />
                )}
              </div>
            </section>

            <section className="mt-8">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-xl font-black print:text-black">İmza</h2>
                {!isSigned && !isVoid ? (
                  <button
                    type="button"
                    onClick={clearSignature}
                    className="no-print rounded-xl border border-white/10 px-3 py-2 text-sm font-bold hover:bg-white/10"
                  >
                    İmzayı Temizle
                  </button>
                ) : null}
              </div>

              {isSigned && form.signature_data_url ? (
                <div className="mt-4 rounded-2xl bg-white p-4">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={form.signature_data_url}
                    alt="Müşteri imzası"
                    className="mx-auto h-44 max-w-full object-contain"
                  />
                </div>
              ) : isVoid ? (
                <div className="mt-4 rounded-2xl border border-white/10 p-5 text-zinc-500 print:text-black">
                  Geçersiz form
                </div>
              ) : (
                <canvas
                  ref={canvasRef}
                  onPointerDown={startDrawing}
                  onPointerMove={draw}
                  onPointerUp={stopDrawing}
                  onPointerCancel={stopDrawing}
                  className="mt-4 h-52 w-full touch-none rounded-2xl bg-white"
                />
              )}

              {isSigned ? (
                <p className="mt-3 text-sm text-zinc-400 print:text-black">
                  İmzalanma tarihi: {formatDateTime(form.signed_at)}
                </p>
              ) : null}
            </section>

            {!isSigned && !isVoid ? (
              <div className="no-print mt-8 flex justify-end">
                <button
                  type="button"
                  onClick={submitForm}
                  disabled={saving}
                  className="rounded-2xl elegant-button-gold px-8 py-4 font-black disabled:opacity-50"
                >
                  {saving ? "İmzalanıyor..." : "Formu İmzala ve Kilitle"}
                </button>
              </div>
            ) : null}
          </article>
        </div>
      </main>
    </>
  );
}

function ReadOnlyAcceptance({
  label,
  value,
}: {
  label: string;
  value: boolean;
}) {
  return (
    <div className="rounded-2xl border border-white/10 p-4 print:border-black/20 print:text-black">
      <strong>{value ? "✓" : "✕"}</strong> {label}
    </div>
  );
}