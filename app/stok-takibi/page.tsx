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

type InventoryItem = {
  id: string;
  name: string;
  category: string | null;
  sku: string | null;
  unit: string;
  current_quantity: number | string;
  minimum_quantity: number | string;
  average_unit_cost: number | string;
  supplier_name: string | null;
  expiry_date: string | null;
  is_active: boolean;
  is_low_stock: boolean;
  stock_value: number | string;
  created_at: string;
  updated_at: string;
};

type InventoryMovement = {
  id: string;
  item_id: string;
  item_name: string;
  unit: string;
  movement_type:
    | "purchase"
    | "usage"
    | "adjustment_in"
    | "adjustment_out"
    | "waste"
    | "return";
  quantity: number | string;
  signed_quantity: number | string;
  unit_cost: number | string | null;
  balance_after: number | string;
  ticket_id: string | null;
  session_id: string | null;
  session_number: number | string | null;
  customer_name: string | null;
  note: string | null;
  movement_date: string;
  created_at: string;
};

type SessionOption = {
  session_id: string;
  ticket_id: string;
  ticket_no: string;
  customer_name: string;
  session_number: number | string;
  session_title: string;
  appointment_date: string;
  appointment_time: string | null;
  session_status: string;
  artist_name: string | null;
};

type InventoryDashboard = {
  items: InventoryItem[];
  movements: InventoryMovement[];
  sessions: SessionOption[];
};

type MovementType = InventoryMovement["movement_type"];

function getTodayForInput() {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

function formatCurrency(value: number | string | null | undefined) {
  return new Intl.NumberFormat("tr-TR", {
    style: "currency",
    currency: "TRY",
    maximumFractionDigits: 2,
  }).format(Number(value || 0));
}

function formatNumber(value: number | string | null | undefined) {
  return Number(value || 0).toLocaleString("tr-TR", {
    maximumFractionDigits: 2,
  });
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

function movementLabel(type: MovementType) {
  if (type === "purchase") return "Satın Alma";
  if (type === "usage") return "Seans Kullanımı";
  if (type === "adjustment_in") return "Sayım Fazlası / Giriş";
  if (type === "adjustment_out") return "Sayım Eksiği / Çıkış";
  if (type === "waste") return "Fire / Kayıp";
  return "İade Girişi";
}

function movementClass(type: MovementType) {
  if (["purchase", "adjustment_in", "return"].includes(type)) {
    return "border-emerald-500/30 bg-emerald-500/10 text-emerald-200";
  }

  if (type === "waste") {
    return "border-red-500/30 bg-red-500/10 text-red-200";
  }

  return "border-orange-500/30 bg-orange-500/10 text-orange-200";
}

export default function StokTakibiPage() {
  const router = useRouter();

  const [studio, setStudio] = useState<CurrentStudio | null>(null);
  const [addonEnabled, setAddonEnabled] = useState<boolean | null>(null);
  const [dashboard, setDashboard] = useState<InventoryDashboard>({
    items: [],
    movements: [],
    sessions: [],
  });

  const [itemName, setItemName] = useState("");
  const [itemCategory, setItemCategory] = useState("");
  const [itemSku, setItemSku] = useState("");
  const [itemUnit, setItemUnit] = useState("adet");
  const [initialQuantity, setInitialQuantity] = useState("0");
  const [minimumQuantity, setMinimumQuantity] = useState("0");
  const [unitCost, setUnitCost] = useState("0");
  const [supplierName, setSupplierName] = useState("");
  const [expiryDate, setExpiryDate] = useState("");

  const [movementItemId, setMovementItemId] = useState("");
  const [movementType, setMovementType] =
    useState<MovementType>("purchase");
  const [movementQuantity, setMovementQuantity] = useState("1");
  const [movementUnitCost, setMovementUnitCost] = useState("");
  const [movementDate, setMovementDate] = useState(getTodayForInput());
  const [movementSessionId, setMovementSessionId] = useState("");
  const [movementNote, setMovementNote] = useState("");

  const [searchText, setSearchText] = useState("");
  const [stockFilter, setStockFilter] = useState<
    "all" | "low" | "active" | "inactive"
  >("all");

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
      { p_addon_code: "inventory_tracking" }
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

    const { data, error } = await supabase.rpc("get_inventory_dashboard", {
      target_studio_id: currentStudio.studio_id,
    });

    if (error) {
      setErrorMessage(error.message);
      setLoading(false);
      return;
    }

    const loaded = (data || {}) as InventoryDashboard;
    const items = Array.isArray(loaded.items) ? loaded.items : [];
    const movements = Array.isArray(loaded.movements)
      ? loaded.movements
      : [];
    const sessions = Array.isArray(loaded.sessions) ? loaded.sessions : [];

    setDashboard({ items, movements, sessions });
    setMovementItemId((current) => current || items[0]?.id || "");
    setLoading(false);
  }

  async function createItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!studio) return;

    setSaving(true);
    setErrorMessage("");
    setSuccessMessage("");

    const supabase = createClient();
    const { error } = await supabase.rpc("create_inventory_item", {
      target_studio_id: studio.studio_id,
      p_name: itemName,
      p_category: itemCategory || null,
      p_sku: itemSku || null,
      p_unit: itemUnit,
      p_initial_quantity: Number(initialQuantity || 0),
      p_minimum_quantity: Number(minimumQuantity || 0),
      p_average_unit_cost: Number(unitCost || 0),
      p_supplier_name: supplierName || null,
      p_expiry_date: expiryDate || null,
    });

    if (error) {
      setErrorMessage(error.message);
      setSaving(false);
      return;
    }

    setItemName("");
    setItemCategory("");
    setItemSku("");
    setInitialQuantity("0");
    setMinimumQuantity("0");
    setUnitCost("0");
    setSupplierName("");
    setExpiryDate("");
    setSuccessMessage("Stok kartı oluşturuldu.");
    setSaving(false);
    await loadPage();
  }

  async function addMovement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!movementItemId) {
      setErrorMessage("Stok kartı seçmelisin.");
      return;
    }

    if (movementType === "usage" && !movementSessionId) {
      const confirmed = window.confirm(
        "Seans seçilmedi. Kullanım genel sarf çıkışı olarak kaydedilsin mi?"
      );
      if (!confirmed) return;
    }

    setSaving(true);
    setErrorMessage("");
    setSuccessMessage("");

    const supabase = createClient();
    const { error } = await supabase.rpc("add_inventory_movement", {
      p_item_id: movementItemId,
      p_movement_type: movementType,
      p_quantity: Number(movementQuantity || 0),
      p_unit_cost:
        movementUnitCost === "" ? null : Number(movementUnitCost || 0),
      p_note: movementNote || null,
      p_movement_date: movementDate || null,
      p_session_id: movementSessionId || null,
    });

    if (error) {
      setErrorMessage(error.message);
      setSaving(false);
      return;
    }

    setMovementQuantity("1");
    setMovementUnitCost("");
    setMovementSessionId("");
    setMovementNote("");
    setSuccessMessage("Stok hareketi kaydedildi.");
    setSaving(false);
    await loadPage();
  }

  const filteredItems = useMemo(() => {
    const search = searchText.trim().toLocaleLowerCase("tr-TR");

    return dashboard.items.filter((item) => {
      if (stockFilter === "low" && !item.is_low_stock) return false;
      if (stockFilter === "active" && !item.is_active) return false;
      if (stockFilter === "inactive" && item.is_active) return false;

      if (!search) return true;

      return [item.name, item.category, item.sku, item.supplier_name]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase("tr-TR")
        .includes(search);
    });
  }, [dashboard.items, searchText, stockFilter]);

  const summary = useMemo(() => {
    const activeItems = dashboard.items.filter((item) => item.is_active);
    const totalStockValue = activeItems.reduce(
      (total, item) => total + Number(item.stock_value || 0),
      0
    );
    const lowStock = activeItems.filter((item) => item.is_low_stock).length;
    const expired = activeItems.filter(
      (item) => item.expiry_date && item.expiry_date < getTodayForInput()
    ).length;

    return {
      totalItems: activeItems.length,
      lowStock,
      expired,
      totalStockValue,
    };
  }, [dashboard.items]);

  if (loading) {
    return (
      <main className="min-h-screen elegant-page p-4 text-white md:p-6">
        <div className="mx-auto max-w-7xl rounded-[2rem] elegant-card p-6">
          Stok ve sarf sistemi yükleniyor...
        </div>
      </main>
    );
  }

  if (addonEnabled === false) {
    return (
      <main className="min-h-screen elegant-page p-4 text-white md:p-6">
        <div className="mx-auto max-w-4xl rounded-[2rem] elegant-card p-6 md:p-10">
          <div className="text-4xl">📦</div>
          <p className="mt-5 inline-flex rounded-full elegant-badge-gold px-3 py-1 text-xs font-semibold">
            Ücretli Eklenti
          </p>
          <h1 className="mt-4 text-3xl font-black">Stok ve Sarf Takibi</h1>
          <p className="mt-4 text-zinc-400">
            Malzeme girişlerini, seans kullanımlarını, fireleri ve kritik stok
            seviyelerini takip eder.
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
            Stok ve Sarf Takibi
          </h1>
          <p className="mt-3 max-w-3xl text-zinc-400">
            Boya, iğne, eldiven ve tüm sarf malzemelerinin stok seviyesini,
            maliyetini ve seans bazındaki kullanımını takip et.
          </p>
        </header>

        {errorMessage ? (
          <MessageBox type="error" text={errorMessage} />
        ) : null}
        {successMessage ? (
          <MessageBox type="success" text={successMessage} />
        ) : null}

        <section className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
          <SummaryCard label="Aktif Stok Kartı" value={String(summary.totalItems)} />
          <SummaryCard label="Kritik Stok" value={String(summary.lowStock)} />
          <SummaryCard label="Süresi Geçen" value={String(summary.expired)} />
          <SummaryCard
            label="Tahmini Stok Değeri"
            value={formatCurrency(summary.totalStockValue)}
          />
        </section>

        <section className="mb-8 grid gap-6 xl:grid-cols-2">
          <form
            onSubmit={createItem}
            className="rounded-[2rem] elegant-card p-5 md:p-6"
          >
            <h2 className="text-xl font-black md:text-2xl">
              Yeni Stok Kartı
            </h2>
            <p className="mt-1 text-sm text-zinc-500">
              Malzemenin ilk stok ve minimum uyarı seviyesini tanımla.
            </p>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <Field label="Malzeme Adı">
                <input
                  required
                  value={itemName}
                  onChange={(event) => setItemName(event.target.value)}
                  placeholder="Siyah boya 30 ml"
                  className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
                />
              </Field>

              <Field label="Kategori">
                <input
                  value={itemCategory}
                  onChange={(event) => setItemCategory(event.target.value)}
                  placeholder="Boya, iğne, hijyen..."
                  className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
                />
              </Field>

              <Field label="SKU / Stok Kodu">
                <input
                  value={itemSku}
                  onChange={(event) => setItemSku(event.target.value)}
                  className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
                />
              </Field>

              <Field label="Birim">
                <select
                  value={itemUnit}
                  onChange={(event) => setItemUnit(event.target.value)}
                  className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
                >
                  <option value="adet">Adet</option>
                  <option value="ml">ml</option>
                  <option value="gram">Gram</option>
                  <option value="kutu">Kutu</option>
                  <option value="paket">Paket</option>
                  <option value="çift">Çift</option>
                </select>
              </Field>

              <Field label="İlk Stok">
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={initialQuantity}
                  onChange={(event) => setInitialQuantity(event.target.value)}
                  className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
                />
              </Field>

              <Field label="Minimum Stok">
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={minimumQuantity}
                  onChange={(event) => setMinimumQuantity(event.target.value)}
                  className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
                />
              </Field>

              <Field label="Ortalama Birim Maliyeti">
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={unitCost}
                  onChange={(event) => setUnitCost(event.target.value)}
                  className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
                />
              </Field>

              <Field label="Tedarikçi">
                <input
                  value={supplierName}
                  onChange={(event) => setSupplierName(event.target.value)}
                  className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
                />
              </Field>

              <Field label="Son Kullanma Tarihi">
                <input
                  type="date"
                  value={expiryDate}
                  onChange={(event) => setExpiryDate(event.target.value)}
                  className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
                />
              </Field>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="mt-5 w-full rounded-2xl elegant-button-gold px-5 py-4 font-black disabled:opacity-50"
            >
              Stok Kartını Oluştur
            </button>
          </form>

          <form
            onSubmit={addMovement}
            className="rounded-[2rem] elegant-card p-5 md:p-6"
          >
            <h2 className="text-xl font-black md:text-2xl">Stok Hareketi</h2>
            <p className="mt-1 text-sm text-zinc-500">
              Giriş, kullanım, fire veya sayım düzeltmesi kaydet.
            </p>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Field label="Stok Kartı">
                  <select
                    required
                    value={movementItemId}
                    onChange={(event) => setMovementItemId(event.target.value)}
                    className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
                  >
                    <option value="">Malzeme seç</option>
                    {dashboard.items
                      .filter((item) => item.is_active)
                      .map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name} · {formatNumber(item.current_quantity)} {item.unit}
                        </option>
                      ))}
                  </select>
                </Field>
              </div>

              <Field label="Hareket Türü">
                <select
                  value={movementType}
                  onChange={(event) =>
                    setMovementType(event.target.value as MovementType)
                  }
                  className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
                >
                  <option value="purchase">Satın Alma</option>
                  <option value="usage">Seans / Sarf Kullanımı</option>
                  <option value="adjustment_in">Sayım Fazlası</option>
                  <option value="adjustment_out">Sayım Eksiği</option>
                  <option value="waste">Fire / Kayıp</option>
                  <option value="return">İade Girişi</option>
                </select>
              </Field>

              <Field label="Miktar">
                <input
                  required
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={movementQuantity}
                  onChange={(event) => setMovementQuantity(event.target.value)}
                  className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
                />
              </Field>

              <Field label="Birim Maliyeti — Satın almada">
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={movementUnitCost}
                  onChange={(event) => setMovementUnitCost(event.target.value)}
                  className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
                />
              </Field>

              <Field label="Hareket Tarihi">
                <input
                  type="date"
                  value={movementDate}
                  onChange={(event) => setMovementDate(event.target.value)}
                  className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
                />
              </Field>

              <div className="sm:col-span-2">
                <Field label="Bağlı Seans — Kullanım hareketinde önerilir">
                  <select
                    value={movementSessionId}
                    onChange={(event) => setMovementSessionId(event.target.value)}
                    className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
                  >
                    <option value="">Genel stok hareketi</option>
                    {dashboard.sessions.map((session) => (
                      <option key={session.session_id} value={session.session_id}>
                        {session.ticket_no} · {session.customer_name} · S{session.session_number} · {formatDate(session.appointment_date)}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>

              <div className="sm:col-span-2">
                <Field label="Not">
                  <textarea
                    rows={3}
                    value={movementNote}
                    onChange={(event) => setMovementNote(event.target.value)}
                    className="w-full rounded-2xl elegant-input px-4 py-4 text-white"
                  />
                </Field>
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="mt-5 w-full rounded-2xl elegant-button-gold px-5 py-4 font-black disabled:opacity-50"
            >
              Stok Hareketini Kaydet
            </button>
          </form>
        </section>

        <section className="mb-8">
          <div className="mb-5 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <h2 className="text-2xl font-black">Stok Kartları</h2>
              <p className="mt-1 text-sm text-zinc-500">
                {filteredItems.length} kart gösteriliyor.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 md:w-[620px]">
              <select
                value={stockFilter}
                onChange={(event) =>
                  setStockFilter(
                    event.target.value as "all" | "low" | "active" | "inactive"
                  )
                }
                className="rounded-2xl elegant-input px-4 py-3 text-white"
              >
                <option value="all">Tüm stok kartları</option>
                <option value="low">Kritik stok</option>
                <option value="active">Aktif</option>
                <option value="inactive">Pasif</option>
              </select>

              <input
                value={searchText}
                onChange={(event) => setSearchText(event.target.value)}
                placeholder="Malzeme, kategori, SKU..."
                className="rounded-2xl elegant-input px-4 py-3 text-white"
              />
            </div>
          </div>

          {filteredItems.length === 0 ? (
            <div className="rounded-[2rem] elegant-card p-6 text-zinc-400">
              Stok kartı bulunamadı.
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filteredItems.map((item) => {
                const isExpired =
                  item.expiry_date && item.expiry_date < getTodayForInput();

                return (
                  <article
                    key={item.id}
                    className={`rounded-[2rem] elegant-card p-5 ${
                      item.is_low_stock ? "border-yellow-500/30" : ""
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-lg font-black">{item.name}</h3>
                        <p className="mt-1 text-sm text-zinc-500">
                          {item.category || "Kategori yok"}
                          {item.sku ? ` · ${item.sku}` : ""}
                        </p>
                      </div>

                      <div className="flex flex-col items-end gap-2">
                        {item.is_low_stock ? (
                          <span className="rounded-full border border-yellow-500/30 bg-yellow-500/10 px-3 py-1 text-xs font-bold text-yellow-200">
                            Kritik
                          </span>
                        ) : (
                          <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-bold text-emerald-200">
                            Yeterli
                          </span>
                        )}

                        {!item.is_active ? (
                          <span className="rounded-full border border-zinc-500/30 bg-zinc-500/10 px-3 py-1 text-xs font-bold text-zinc-300">
                            Pasif
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div className="mt-5 grid grid-cols-2 gap-3">
                      <MiniCard
                        label="Mevcut"
                        value={`${formatNumber(item.current_quantity)} ${item.unit}`}
                      />
                      <MiniCard
                        label="Minimum"
                        value={`${formatNumber(item.minimum_quantity)} ${item.unit}`}
                      />
                      <MiniCard
                        label="Birim Maliyeti"
                        value={formatCurrency(item.average_unit_cost)}
                      />
                      <MiniCard
                        label="Stok Değeri"
                        value={formatCurrency(item.stock_value)}
                      />
                    </div>

                    <div className="mt-4 space-y-1 text-xs text-zinc-500">
                      <p>Tedarikçi: {item.supplier_name || "-"}</p>
                      <p
                        className={
                          isExpired ? "font-bold text-red-300" : undefined
                        }
                      >
                        Son kullanım: {formatDate(item.expiry_date)}
                      </p>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <section className="rounded-[2rem] elegant-card p-5 md:p-6">
          <h2 className="text-2xl font-black">Son Stok Hareketleri</h2>
          <p className="mt-1 text-sm text-zinc-500">
            Son 100 stok hareketi gösterilir.
          </p>

          {dashboard.movements.length === 0 ? (
            <div className="mt-5 rounded-2xl elegant-card-soft p-5 text-zinc-400">
              Henüz stok hareketi yok.
            </div>
          ) : (
            <div className="mt-5 space-y-3">
              {dashboard.movements.map((movement) => (
                <div
                  key={movement.id}
                  className="rounded-2xl elegant-card-soft p-4"
                >
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-black">{movement.item_name}</p>
                        <span
                          className={`rounded-full border px-3 py-1 text-xs font-bold ${movementClass(
                            movement.movement_type
                          )}`}
                        >
                          {movementLabel(movement.movement_type)}
                        </span>
                      </div>

                      <p className="mt-2 text-sm text-zinc-400">
                        {formatDate(movement.movement_date)} · Miktar: {formatNumber(movement.quantity)} {movement.unit} · Son bakiye: {formatNumber(movement.balance_after)} {movement.unit}
                      </p>
                      {movement.session_id ? (
                        <p className="mt-1 text-xs text-sky-300">
                          Seans: S{movement.session_number} · {movement.customer_name || "-"}
                        </p>
                      ) : null}
                      {movement.note ? (
                        <p className="mt-1 text-xs text-zinc-500">
                          Not: {movement.note}
                        </p>
                      ) : null}
                    </div>

                    <p
                      className={`text-lg font-black ${
                        Number(movement.signed_quantity) >= 0
                          ? "text-emerald-300"
                          : "text-orange-300"
                      }`}
                    >
                      {Number(movement.signed_quantity) >= 0 ? "+" : ""}
                      {formatNumber(movement.signed_quantity)} {movement.unit}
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
    <div className="rounded-2xl elegant-card-soft p-3">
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