"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "../lib/supabase/client";
import { getCurrentStudio, type CurrentStudio } from "../lib/saas/studio";

type StudioSettings = {
  studio_name: string | null;
  logo_url: string | null;
};

type MyAddonRow = {
  addon_id?: string;
  addon_code: string;
  addon_name: string;
  addon_description?: string | null;
  is_enabled: boolean;
  license_status: string | null;
};

type ExtraLink = {
  href: string;
  label: string;
  description: string;
};

function addCacheBuster(url: string) {
  const separator = url.includes("?") ? "&" : "?";
  return `${url}${separator}v=${Date.now()}`;
}

function normalizeAddonText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("tr-TR");
}

function addonEnabled(
  addons: MyAddonRow[],
  codes: string[],
  nameWords: string[] = []
) {
  return addons.some((addon) => {
    if (!addon.is_enabled) return false;

    const code = normalizeAddonText(addon.addon_code || "");
    const name = normalizeAddonText(addon.addon_name || "");

    if (codes.map(normalizeAddonText).includes(code)) return true;

    return nameWords.some((word) =>
      `${code} ${name}`.includes(normalizeAddonText(word))
    );
  });
}

async function resolveNavbarLogo(
  supabase: ReturnType<typeof createClient>,
  rawLogoUrl: string | null
) {
  if (!rawLogoUrl) return null;

  const cleanValue = rawLogoUrl.trim();
  if (!cleanValue) return null;

  if (
    cleanValue.startsWith("http://") ||
    cleanValue.startsWith("https://")
  ) {
    return addCacheBuster(cleanValue);
  }

  const storagePath = cleanValue
    .replace(/^studio-assets\//, "")
    .replace(/^\/+/, "");

  const { data, error } = await supabase.storage
    .from("studio-assets")
    .createSignedUrl(storagePath, 60 * 60);

  if (error) {
    console.error("Navbar logo signed url error:", error.message);
    return null;
  }

  return data?.signedUrl ? addCacheBuster(data.signedUrl) : null;
}

export default function AppNavbar() {
  const pathname = usePathname();
  const router = useRouter();
  const extrasMenuRef = useRef<HTMLDivElement | null>(null);

  const [currentStudio, setCurrentStudio] =
    useState<CurrentStudio | null>(null);
  const [settings, setSettings] = useState<StudioSettings | null>(null);
  const [logoSrc, setLogoSrc] = useState<string | null>(null);
  const [activeAddons, setActiveAddons] = useState<MyAddonRow[]>([]);
  const [extrasOpen, setExtrasOpen] = useState(false);
  const [loading, setLoading] = useState(true);

  const hideNavbar =
    pathname === "/" ||
    pathname === "/login" ||
    pathname === "/abonelik" ||
    pathname === "/uyelik-satin-al" ||
    pathname.startsWith("/kayit") ||
    pathname.includes("/print");

  useEffect(() => {
    if (hideNavbar) {
      setLoading(false);
      return;
    }

    loadNavbar();

    function handleSettingsUpdated() {
      loadNavbar();
    }

    window.addEventListener(
      "studio-settings-updated",
      handleSettingsUpdated
    );

    return () => {
      window.removeEventListener(
        "studio-settings-updated",
        handleSettingsUpdated
      );
    };

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, hideNavbar]);

  useEffect(() => {
    setExtrasOpen(false);
  }, [pathname]);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      const target = event.target as Node;

      if (
        extrasMenuRef.current &&
        !extrasMenuRef.current.contains(target)
      ) {
        setExtrasOpen(false);
      }
    }

    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  async function loadNavbar() {
    setLoading(true);

    const studio = await getCurrentStudio();

    if (!studio) {
      setCurrentStudio(null);
      setSettings(null);
      setLogoSrc(null);
      setActiveAddons([]);
      setLoading(false);
      return;
    }

    setCurrentStudio(studio);

    const supabase = createClient();
    const { data, error } = await supabase
      .from("studio_settings")
      .select("studio_name, logo_url")
      .eq("studio_id", studio.studio_id)
      .maybeSingle();

    if (error) {
      console.error("Navbar settings error:", error.message);
      setSettings(null);
      setLogoSrc(null);
    } else {
      setSettings(data || null);
      setLogoSrc(
        await resolveNavbarLogo(supabase, data?.logo_url || null)
      );
    }

    const canReadAddons =
      studio.role === "owner" ||
      studio.role === "admin" ||
      studio.role === "designer";

    if (canReadAddons) {
      // get_my_addons katalog bilgisini verir. Buna ek olarak her bilinen
      // eklentiyi has_my_addon ile doğruluyoruz. Böylece katalog/list RPC'si
      // eski bir kayıt döndürse bile aktif lisans Ekstralar menüsünde kaybolmaz.
      const knownAddonCodes =
        studio.role === "designer"
          ? ["lead_tracking"]
          : [
              "advanced_reports",
              "whatsapp_reminders",
              "customer_crm",
              "digital_consent",
              "inventory_tracking",
              "staff_commissions",
              "lead_tracking",
            ];

      const [addonListResult, directChecks] = await Promise.all([
        supabase.rpc("get_my_addons"),
        Promise.all(
          knownAddonCodes.map(async (code) => {
            const { data, error } = await supabase.rpc(
              "has_my_addon",
              { p_addon_code: code }
            );

            if (error) {
              console.error(
                `Navbar ${code} addon error:`,
                error.message
              );
            }

            return {
              addon_code: code,
              enabled: !error && Boolean(data),
            };
          })
        ),
      ]);

      const merged = new Map<string, MyAddonRow>();

      if (addonListResult.error) {
        console.error(
          "Navbar addon list error:",
          addonListResult.error.message
        );
      } else if (Array.isArray(addonListResult.data)) {
        (addonListResult.data as MyAddonRow[]).forEach((addon) => {
          if (!addon.is_enabled) return;

          merged.set(
            normalizeAddonText(addon.addon_code || addon.addon_name || ""),
            addon
          );
        });
      }

      directChecks.forEach((check) => {
        if (!check.enabled) return;

        const key = normalizeAddonText(check.addon_code);
        const existing = merged.get(key);

        merged.set(key, {
          addon_code: check.addon_code,
          addon_name: existing?.addon_name || check.addon_code,
          addon_description: existing?.addon_description || null,
          is_enabled: true,
          license_status: existing?.license_status || "active",
        });
      });

      setActiveAddons(Array.from(merged.values()));
    } else {
      setActiveAddons([]);
    }

    setLoading(false);
  }

  async function handleLogout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  if (hideNavbar || loading || !currentStudio) return null;

  const isIndividual = currentStudio.account_type === "individual";
  const role = currentStudio.role;
  const hasLeadTracking = addonEnabled(
    activeAddons,
    ["lead_tracking"],
    ["potansiyel müşteri", "potansiyel musteri", "lead tracking"]
  );

  const canManageAddonSettings =
    isIndividual || role === "owner" || role === "admin";

  const canSeeExtrasMenu =
    canManageAddonSettings || (role === "designer" && hasLeadTracking);

  const studioDisplayName =
    settings?.studio_name || currentStudio.studio_name || "Tattoo Panel";

  const homeHref = isIndividual
    ? "/solo-panel"
    : role === "designer"
      ? "/tasarimci-panel"
      : role === "artist"
        ? "/dovmeci-panel"
        : "/admin-panel";

  const activeExtraLinks: ExtraLink[] = [];

  if (canManageAddonSettings && addonEnabled(activeAddons, ["advanced_reports"])) {
    activeExtraLinks.push({
      href: "/gelismis-raporlar",
      label: "Gelişmiş Raporlar",
      description: "Detaylı performans ve finans analizleri",
    });
  }

  if (canManageAddonSettings && addonEnabled(activeAddons, ["whatsapp_reminders"])) {
    activeExtraLinks.push({
      href: "/whatsapp-hatirlatma",
      label: "WhatsApp Hatırlatma",
      description: "Seanslar için hazır WhatsApp mesajları",
    });
  }

  if (
    canManageAddonSettings &&
    addonEnabled(
      activeAddons,
      ["customer_crm", "musteri_crm"],
      ["müşteri crm", "musteri crm", "customer crm"]
    )
  ) {
    activeExtraLinks.push({
      href: "/musteri-crm",
      label: "Müşteri CRM",
      description: "Müşteri geçmişi, iletişim ve finans özeti",
    });
  }

  if (
    canManageAddonSettings &&
    addonEnabled(
      activeAddons,
      ["digital_consent"],
      ["dijital onam", "digital consent"]
    )
  ) {
    activeExtraLinks.push({
      href: "/dijital-onam",
      label: "Dijital Onam Formu",
      description: "Sağlık beyanı, KVKK ve dijital imza",
    });
  }

  if (
    canManageAddonSettings &&
    addonEnabled(
      activeAddons,
      ["inventory_tracking"],
      ["stok ve sarf", "stok takibi", "inventory"]
    )
  ) {
    activeExtraLinks.push({
      href: "/stok-takibi",
      label: "Stok ve Sarf Takibi",
      description: "Malzeme giriş, kullanım ve kritik stok takibi",
    });
  }

  if (
    canManageAddonSettings &&
    addonEnabled(
      activeAddons,
      ["staff_commissions"],
      ["personel prim", "prim sistemi", "commission"]
    )
  ) {
    activeExtraLinks.push({
      href: "/personel-primleri",
      label: "Personel Prim Sistemi",
      description: "Dövmeci ve tasarımcı prim hesapları",
    });
  }

  if (hasLeadTracking) {
    activeExtraLinks.push({
      href: "/potansiyel-musteriler",
      label: "Potansiyel Müşteriler",
      description: "Teklif, takip tarihi ve WhatsApp satış yoklamaları",
    });
  }

  const isExtrasRouteActive = activeExtraLinks.some(
    (extra) =>
      pathname === extra.href || pathname.startsWith(`${extra.href}/`)
  );

  const linkClass = (href: string) => {
    const isActive =
      pathname === href ||
      (href !== "/" && pathname.startsWith(`${href}/`));

    return `rounded-xl px-3 py-2 text-sm font-semibold transition ${
      isActive
        ? "bg-yellow-400 text-neutral-950"
        : "text-neutral-200 hover:bg-white/10 hover:text-white"
    }`;
  };

  return (
    <header className="sticky top-0 z-50 border-b border-white/10 bg-neutral-950/90 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3 md:flex-row md:items-center md:justify-between">
        <Link href={homeHref} className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center overflow-visible rounded-2xl">
            {logoSrc ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={logoSrc}
                alt={studioDisplayName}
                className="h-full w-full object-contain"
                style={{
                  filter:
                    "drop-shadow(0.45px 0 0 white) drop-shadow(-0.45px 0 0 white) drop-shadow(0 0.45px 0 white) drop-shadow(0 -0.45px 0 white)",
                }}
              />
            ) : (
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-yellow-400 text-sm font-black text-neutral-950">
                TP
              </div>
            )}
          </div>

          <div>
            <div className="text-sm font-black text-white">
              {studioDisplayName}
            </div>
            <div className="text-xs text-neutral-400">
              {isIndividual ? "Bireysel Solo Panel" : "Stüdyo Paneli"}
            </div>
          </div>
        </Link>

        <nav className="flex flex-wrap items-center gap-2">
          {isIndividual ? (
            <Link href="/solo-panel" className={linkClass("/solo-panel")}>
              Solo Panel
            </Link>
          ) : (
            <>
              {(role === "owner" || role === "admin") && (
                <>
                  <Link
                    href="/admin-panel"
                    className={linkClass("/admin-panel")}
                  >
                    Admin Panel
                  </Link>
                  <Link
                    href="/yeni-bilet"
                    className={linkClass("/yeni-bilet")}
                  >
                    Yeni Bilet
                  </Link>
                  <Link href="/biletler" className={linkClass("/biletler")}>
                    Biletler
                  </Link>
                  <Link href="/takvim" className={linkClass("/takvim")}>
                    Takvim
                  </Link>
                  <Link href="/raporlar" className={linkClass("/raporlar")}>
                    Raporlar
                  </Link>
                </>
              )}

              {role === "designer" && (
                <>
                  <Link
                    href="/tasarimci-panel"
                    className={linkClass("/tasarimci-panel")}
                  >
                    Tasarımcı Paneli
                  </Link>
                  <Link
                    href="/yeni-bilet"
                    className={linkClass("/yeni-bilet")}
                  >
                    Yeni Bilet
                  </Link>
                  <Link href="/biletler" className={linkClass("/biletler")}>
                    Biletler
                  </Link>
                  <Link href="/takvim" className={linkClass("/takvim")}>
                    Takvim
                  </Link>
                </>
              )}

              {role === "artist" && (
                <Link
                  href="/dovmeci-panel"
                  className={linkClass("/dovmeci-panel")}
                >
                  Dövmeci Paneli
                </Link>
              )}
            </>
          )}

          {canSeeExtrasMenu ? (
            <>
              {activeExtraLinks.length > 0 ? (
                <div ref={extrasMenuRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setExtrasOpen((current) => !current)}
                    aria-expanded={extrasOpen}
                    className={`flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold transition ${
                      isExtrasRouteActive
                        ? "bg-yellow-400 text-neutral-950"
                        : "text-neutral-200 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    Ekstralar
                    <span
                      className={`text-xs transition-transform ${
                        extrasOpen ? "rotate-180" : ""
                      }`}
                    >
                      ▼
                    </span>
                  </button>

                  {extrasOpen ? (
                    <div className="absolute right-0 top-[calc(100%+0.5rem)] z-[60] w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-white/10 bg-neutral-950 p-2 shadow-2xl shadow-black/50">
                      <div className="border-b border-white/10 px-3 py-2">
                        <p className="text-xs font-bold uppercase tracking-wider text-yellow-300">
                          Aktif Ekstralar
                        </p>
                        <p className="mt-1 text-xs text-neutral-500">
                          Hesabına tanımlanmış özellikler
                        </p>
                      </div>

                      <div className="mt-2 max-h-[70vh] space-y-1 overflow-y-auto">
                        {activeExtraLinks.map((extra) => {
                          const isActive =
                            pathname === extra.href ||
                            pathname.startsWith(`${extra.href}/`);

                          return (
                            <Link
                              key={extra.href}
                              href={extra.href}
                              onClick={() => setExtrasOpen(false)}
                              className={`block rounded-xl px-3 py-3 transition ${
                                isActive
                                  ? "bg-yellow-400 text-neutral-950"
                                  : "text-white hover:bg-white/10"
                              }`}
                            >
                              <p className="text-sm font-black">
                                {extra.label}
                              </p>
                              <p
                                className={`mt-1 text-xs ${
                                  isActive
                                    ? "text-neutral-800"
                                    : "text-neutral-500"
                                }`}
                              >
                                {extra.description}
                              </p>
                            </Link>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {canManageAddonSettings ? (
                <>
                  <Link
                    href="/eklentiler"
                    className={linkClass("/eklentiler")}
                  >
                    Eklentiler
                  </Link>
                  <Link href="/ayarlar" className={linkClass("/ayarlar")}>
                    Ayarlar
                  </Link>
                </>
              ) : null}
            </>
          ) : null}

          <button
            type="button"
            onClick={handleLogout}
            className="rounded-xl border border-white/10 px-3 py-2 text-sm font-semibold text-neutral-300 transition hover:bg-red-500/10 hover:text-red-200"
          >
            Çıkış
          </button>
        </nav>
      </div>
    </header>
  );
}
