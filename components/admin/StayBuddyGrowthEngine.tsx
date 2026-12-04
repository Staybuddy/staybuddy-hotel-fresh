"use client";

import React, { useEffect, useState } from "react";

type Keyword = {
  keyword: string;
  averageMonthlySearches: number;
  competition: string;
  lowTopOfPageBidRupees: number;
  highTopOfPageBidRupees: number;
};

type Campaign = {
  _id?: string;
  campaignId?: string;
  name: string;
  campaignType?: string;
  city: string;
  locality: string;
  propertyFocus?: string;
  dailyBudget: number;
  durationDays?: number;
  totalBudget?: number;
  radiusKm?: number;
  hyperLocalAnchor?: string;
  audienceIntent?: string;
  cityHotelCount?: number;
  lowestPrice?: number;
  estimatedMonthlyClicks?: number;
  estimatedMonthlyBookings?: number;
  keywords: Keyword[];
  negativeKeywords: string[];
  ads: {
    headlines: string[];
    descriptions: string[];
    finalUrl: string;
    callExtension?: {
      enabled: boolean;
      phone: string;
      label?: string;
    };
  };
  status: string;
  paymentStatus?: string;
  createdAt?: string;
};

const CAMPAIGN_PRESETS = [
  {
    id: "Google Search Ads",
    icon: "🔍",
    title: "Google Search Ads",
    desc: "Capture travellers searching for hotels in your target city & locality.",
    focus: "Hotels & Resorts",
  },
  {
    id: "Google Hotel & Maps Ads",
    icon: "🗺️",
    title: "Google Hotel & Maps Ads",
    desc: "Appear for 'hotels near me', airport & transit hub searches.",
    focus: "Hotels",
  },
  {
    id: "Resort & Staycation Ads",
    icon: "🏖️",
    title: "Resort & Staycation Ads",
    desc: "Promote weekend getaways, pool villas, and day-pass resorts.",
    focus: "Resorts",
  },
  {
    id: "Brand & Direct Booking Ads",
    icon: "⚡",
    title: "Brand & Direct Booking Ads",
    desc: "Drive zero-commission direct bookings to StayBuddy.in.",
    focus: "Hotels & Resorts",
  },
  {
    id: "Hyper-Local Marketing",
    icon: "📍",
    title: "Hyper-Local Marketing",
    desc: "Target guests within 2–25 km of airports, stations, IT parks & venues.",
    focus: "Hotels",
  },
];

const HYPER_LOCAL_ANCHORS = [
  "✈️ Near Airport",
  "🚆 Near Railway Station",
  "🏢 IT Park / Tech Hub",
  "🏥 Hospital / Medical Hub",
  "🎪 Trade Show / Exhibition",
  "💒 Wedding / Banquet Venue",
];

const TARGET_CITIES = [
  "Hyderabad",
  "Bangalore",
  "Mumbai",
  "Goa",
  "Delhi",
  "Chennai",
  "Jaipur",
  "Udaipur",
  "Kochi",
  "Pune",
];

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === "undefined") return resolve(false);
    if ((window as any).Razorpay) return resolve(true);
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export default function StayBuddyGrowthEngine() {
  const [campaignType, setCampaignType] = useState("Google Search Ads");
  const [budget, setBudget] = useState("500");
  const [durationDays, setDurationDays] = useState(7);
  const [city, setCity] = useState("Hyderabad");
  const [locality, setLocality] = useState("All areas");
  const [propertyFocus, setPropertyFocus] = useState("Hotels & Resorts");
  const [radiusKm, setRadiusKm] = useState(5);
  const [hyperLocalAnchor, setHyperLocalAnchor] = useState("✈️ Near Airport");
  const [audienceIntent, setAudienceIntent] = useState("Walk-in / Same-Day Check-In");
  const [enableCallExtension, setEnableCallExtension] = useState(true);
  const [callPhone, setCallPhone] = useState("+91 9989099436");
  const [loading, setLoading] = useState(false);
  const [paying, setPaying] = useState(false);
  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [savedCampaigns, setSavedCampaigns] = useState<Campaign[]>([]);
  const [error, setError] = useState("");
  const [paymentSuccessMsg, setPaymentSuccessMsg] = useState("");
  const [copiedNotice, setCopiedNotice] = useState("");
  const [checkedGoogleSetup, setCheckedGoogleSetup] = useState(false);
  const [googleAdsConfigured, setGoogleAdsConfigured] = useState(false);
  const [showGoogleConfig, setShowGoogleConfig] = useState(false);
  const [savingGoogleConfig, setSavingGoogleConfig] = useState(false);
  const [liveGoogleCampaigns, setLiveGoogleCampaigns] = useState<any[]>([]);
  const [liveGoogleError, setLiveGoogleError] = useState("");
  const [loadingLiveMetrics, setLoadingLiveMetrics] = useState(false);
  const [publishingToGoogle, setPublishingToGoogle] = useState(false);
  const [gAdsForm, setGAdsForm] = useState({
    customerId: "",
    developerToken: "",
    clientId: "",
    clientSecret: "",
    refreshToken: "",
    loginCustomerId: "",
  });

  async function saveAndAuthorizeWithGoogle() {
    if (!gAdsForm.customerId.trim() || !gAdsForm.developerToken.trim() || !gAdsForm.clientId.trim() || !gAdsForm.clientSecret.trim()) {
      setError("Please fill Customer ID, Developer Token, OAuth Client ID, and OAuth Client Secret first.");
      return;
    }
    setSavingGoogleConfig(true);
    setError("");
    try {
      const res = await fetch("/api/admin/marketing/pay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_google_ads_partial",
          ...gAdsForm,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to save credentials");
      }
      window.location.href = "/api/admin/marketing/oauth";
    } catch (err: any) {
      setError(err?.message || "Failed to start Google authorization.");
      setSavingGoogleConfig(false);
    }
  }

  async function toggleLiveGoogleCampaign(resourceName: string, currentStatus: string) {
    const newStatus = currentStatus === "ENABLED" ? "PAUSED" : "ENABLED";
    try {
      const res = await fetch("/api/admin/marketing/pay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "toggle_google_campaign",
          resourceName,
          status: newStatus,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || "Failed to update campaign status");
        return;
      }
      fetchSavedCampaigns(true);
    } catch (e) {
      console.error(e);
    }
  }

  async function saveGoogleAdsConfig(e: React.FormEvent) {
    e.preventDefault();
    setSavingGoogleConfig(true);
    setError("");
    try {
      const res = await fetch("/api/admin/marketing/pay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_google_ads_config",
          ...gAdsForm,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to save Google Ads credentials");
      }
      setGoogleAdsConfigured(true);
      setShowGoogleConfig(false);
      setPaymentSuccessMsg("✅ Google Ads account connected! Paid campaigns will now auto-create inside ads.google.com.");
    } catch (err: any) {
      setError(err?.message || "Failed to save Google Ads credentials.");
    } finally {
      setSavingGoogleConfig(false);
    }
  }

  async function fetchSavedCampaigns(withMetrics = false) {
    if (withMetrics) setLoadingLiveMetrics(true);
    try {
      const res = await fetch(`/api/admin/marketing/pay${withMetrics ? "?metrics=1" : ""}`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setSavedCampaigns(data.campaigns || []);
        setGoogleAdsConfigured(Boolean(data.googleAdsConfigured));
        if (data.liveMetrics?.campaigns) {
          setLiveGoogleCampaigns(data.liveMetrics.campaigns);
        }
        setLiveGoogleError(data.liveMetrics?.error || "");
      }
    } catch (_) {} finally {
      if (withMetrics) setLoadingLiveMetrics(false);
    }
  }

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("google_connected") === "1") {
        setPaymentSuccessMsg("✅ Google Ads account connected via 1-Click OAuth! Your campaigns now sync and track live.");
      }
      const gErr = params.get("google_error");
      if (gErr) {
        setError(`Google Ads authorization error: ${gErr}`);
      }
    }
    fetchSavedCampaigns(true);
  }, []);

  const totalBudget = Math.max(100, (Number(budget) || 0) * durationDays);

  async function discoverKeywords() {
    setLoading(true);
    setError("");
    setPaymentSuccessMsg("");
    setCheckedGoogleSetup(false);
    setCampaign(null);

    try {
      const response = await fetch("/api/admin/marketing/discover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          campaignType,
          city,
          locality,
          propertyFocus,
          dailyBudget: Number(budget),
          durationDays,
          radiusKm,
          hyperLocalAnchor: campaignType === "Hyper-Local Marketing" ? hyperLocalAnchor : "",
          audienceIntent: campaignType === "Hyper-Local Marketing" ? audienceIntent : "",
          enableCallExtension,
          callPhone,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Campaign setup failed.");
      }

      setCampaign(result.campaign);
      fetchSavedCampaigns();
    } catch (err: any) {
      setError(err.message || "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  function copyText(text: string, label: string) {
    navigator.clipboard.writeText(text);
    setCopiedNotice(label);
    setTimeout(() => setCopiedNotice(""), 2500);
  }

  function copyKeywords() {
    if (!campaign) return;
    const text = campaign.keywords.map((item) => item.keyword).join("\n");
    copyText(text, "Copied all keywords!");
  }

  async function handlePayViaRazorpay() {
    if (!campaign) return;
    const cId = campaign._id || campaign.campaignId;
    if (!cId) return;

    setPaying(true);
    setError("");
    try {
      const loaded = await loadRazorpayScript();
      if (!loaded) {
        throw new Error("Could not load Razorpay checkout. Please try Google Ads Billing instead.");
      }

      const orderRes = await fetch("/api/admin/marketing/pay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          campaignId: cId,
          amount: campaign.totalBudget || totalBudget,
        }),
      });
      const orderData = await orderRes.json();
      if (!orderRes.ok) {
        throw new Error(orderData.error || "Could not create payment order.");
      }

      const rzp = new (window as any).Razorpay({
        key: orderData.keyId,
        amount: orderData.amount,
        currency: orderData.currency || "INR",
        name: "StayBuddy Growth Engine",
        description: `${campaign.name} (${durationDays} Days)`,
        order_id: orderData.orderId,
        theme: { color: "#f97316" },
        handler: async (resp: any) => {
          try {
            const verifyRes = await fetch("/api/admin/marketing/pay", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                action: "verify",
                campaignId: cId,
                razorpay_order_id: resp.razorpay_order_id,
                razorpay_payment_id: resp.razorpay_payment_id,
                razorpay_signature: resp.razorpay_signature,
              }),
            });
            const verifyData = await verifyRes.json();
            if (verifyRes.ok && verifyData.campaign) {
              setCampaign(verifyData.campaign);
              if (verifyData.googleResult?.published) {
                setPaymentSuccessMsg(`✅ Payment of ₹${(campaign.totalBudget || totalBudget).toLocaleString("en-IN")} completed & Campaign created in your real Google Ads account!`);
              } else {
                setPaymentSuccessMsg(`✅ Payment of ₹${(campaign.totalBudget || totalBudget).toLocaleString("en-IN")} completed! ${verifyData.googleResult?.error ? `(${verifyData.googleResult.error})` : ""}`);
              }
              fetchSavedCampaigns();
            } else {
              setError(verifyData.error || "Payment verification failed.");
            }
          } catch (e: any) {
            setError(e?.message || "Payment verification failed.");
          } finally {
            setPaying(false);
          }
        },
        modal: {
          ondismiss: () => setPaying(false),
        },
      });
      rzp.open();
    } catch (err: any) {
      setError(err?.message || "Failed to initiate payment.");
      setPaying(false);
    }
  }

  async function handlePublishDirectlyToGoogle() {
    if (!campaign) return;
    const cId = campaign._id || campaign.campaignId;
    if (!cId) return;
    setPublishingToGoogle(true);
    setError("");
    setPaymentSuccessMsg("");
    try {
      const res = await fetch("/api/admin/marketing/pay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "publish_to_google",
          campaignId: cId,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to publish campaign to Google Ads.");
      }
      if (data.campaign) setCampaign(data.campaign);
      setPaymentSuccessMsg(`🚀 Campaign "${campaign.name}" is now created & LIVE inside your Google Ads account! Make sure Google Ads Billing has funds.`);
      fetchSavedCampaigns(true);
    } catch (err: any) {
      setError(err?.message || "Failed to publish directly to Google Ads.");
    } finally {
      setPublishingToGoogle(false);
    }
  }

  async function handlePayViaGoogleAds() {
    if (!campaign) return;
    const cId = campaign._id || campaign.campaignId;
    copyKeywords();
    window.open("https://ads.google.com/aw/billing/summary", "_blank", "noopener,noreferrer");
    if (cId) {
      try {
        const res = await fetch("/api/admin/marketing/pay", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "mark_google_paid",
            campaignId: cId,
            paymentMethod: "Google Ads Billing",
          }),
        });
        const data = await res.json();
        if (res.ok && data.campaign) {
          setCampaign(data.campaign);
          setPaymentSuccessMsg("🌐 Google Ads Billing opened & keywords copied! Complete payment in Google Ads to start serving.");
          fetchSavedCampaigns();
        }
      } catch (_) {}
    }
  }

  const formatRupees = (value: number) => `₹${Number(value || 0).toFixed(2)}`;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 22, color: "#1e293b" }}>
      {/* HEADER */}
      <header
        style={{
          borderRadius: 20,
          background: "linear-gradient(135deg, #f97316 0%, #fb923c 100%)",
          padding: "26px 28px",
          color: "white",
          boxShadow: "0 10px 28px rgba(249, 115, 22, 0.25)",
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 16,
        }}
      >
        <div>
          <p style={{ margin: 0, fontSize: "0.75rem", fontWeight: 800, letterSpacing: "0.1em", textTransform: "uppercase", opacity: 0.9 }}>
            STAYBUDDY ADMIN · SMART CAMPAIGN &amp; PAYMENT ENGINE
          </p>
          <h1 style={{ margin: "6px 0 6px", fontSize: "1.9rem", fontWeight: 900 }}>
            ⚡ Growth Engine
          </h1>
          <p style={{ margin: 0, fontSize: "0.92rem", color: "#fff7ed" }}>
            Choose your campaign, auto-generate StayBuddy keywords &amp; ads for your page, and pay directly.
          </p>
        </div>
        <div style={{ background: "rgba(255,255,255,0.2)", backdropFilter: "blur(6px)", padding: "12px 18px", borderRadius: 14, minWidth: 190 }}>
          <div style={{ fontSize: "0.75rem", opacity: 0.9 }}>Google Ads Auto-Sync</div>
          <div style={{ fontSize: "1rem", fontWeight: 800, marginTop: 2 }}>
            {googleAdsConfigured ? "✅ Connected (API Live)" : "⚙️ Needs Google Ads API Keys"}
          </div>
          <button
            type="button"
            onClick={() => setShowGoogleConfig((v) => !v)}
            style={{ marginTop: 8, background: "white", color: "#ea580c", border: "none", borderRadius: 8, padding: "5px 10px", fontSize: "0.75rem", fontWeight: 800, cursor: "pointer" }}
          >
            {showGoogleConfig ? "Hide Settings" : googleAdsConfigured ? "Update Google Ads Keys" : "⚙️ Connect Google Ads Now"}
          </button>
        </div>
      </header>

      {showGoogleConfig && (
        <form onSubmit={saveGoogleAdsConfig} style={{ background: "white", borderRadius: 16, border: "2px solid #93c5fd", padding: 20, boxShadow: "0 6px 20px rgba(37, 99, 235, 0.08)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 800, color: "#0f172a" }}>⚙️ Connect Your Real Google Ads Account</h2>
              <p style={{ margin: "2px 0 0", fontSize: "0.82rem", color: "#64748b" }}>
                Paste your Google Ads API credentials once — no Vercel redeploy needed.
              </p>
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
            <div>
              <label style={{ display: "block", fontSize: "0.76rem", fontWeight: 700, marginBottom: 4 }}>Google Ads Customer ID *</label>
              <input required placeholder="e.g. 123-456-7890" value={gAdsForm.customerId} onChange={(e) => setGAdsForm((p) => ({ ...p, customerId: e.target.value }))} style={{ width: "100%", padding: "9px 11px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: "0.86rem" }} />
            </div>
            <div>
              <label style={{ display: "block", fontSize: "0.76rem", fontWeight: 700, marginBottom: 4 }}>Developer Token *</label>
              <input required placeholder="From Google Ads API Center" value={gAdsForm.developerToken} onChange={(e) => setGAdsForm((p) => ({ ...p, developerToken: e.target.value }))} style={{ width: "100%", padding: "9px 11px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: "0.86rem" }} />
            </div>
            <div>
              <label style={{ display: "block", fontSize: "0.76rem", fontWeight: 700, marginBottom: 4 }}>OAuth Client ID *</label>
              <input required placeholder="From Google Cloud Console" value={gAdsForm.clientId} onChange={(e) => setGAdsForm((p) => ({ ...p, clientId: e.target.value }))} style={{ width: "100%", padding: "9px 11px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: "0.86rem" }} />
            </div>
            <div>
              <label style={{ display: "block", fontSize: "0.76rem", fontWeight: 700, marginBottom: 4 }}>OAuth Client Secret *</label>
              <input required type="password" placeholder="From Google Cloud Console" value={gAdsForm.clientSecret} onChange={(e) => setGAdsForm((p) => ({ ...p, clientSecret: e.target.value }))} style={{ width: "100%", padding: "9px 11px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: "0.86rem" }} />
            </div>
            <div>
              <label style={{ display: "block", fontSize: "0.76rem", fontWeight: 700, marginBottom: 4 }}>OAuth Refresh Token (Auto-filled by 1-Click below)</label>
              <input type="password" placeholder="Optional if using 1-Click Sign in with Google" value={gAdsForm.refreshToken} onChange={(e) => setGAdsForm((p) => ({ ...p, refreshToken: e.target.value }))} style={{ width: "100%", padding: "9px 11px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: "0.86rem" }} />
            </div>
            <div>
              <label style={{ display: "block", fontSize: "0.76rem", fontWeight: 700, marginBottom: 4 }}>Manager (MCC) ID (Optional)</label>
              <input placeholder="Optional 10-digit MCC ID" value={gAdsForm.loginCustomerId} onChange={(e) => setGAdsForm((p) => ({ ...p, loginCustomerId: e.target.value }))} style={{ width: "100%", padding: "9px 11px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: "0.86rem" }} />
            </div>
          </div>
          <div style={{ marginTop: 12, padding: "8px 12px", borderRadius: 8, background: "#eff6ff", border: "1px solid #bfdbfe", fontSize: "0.76rem", color: "#1e40af" }}>
            Authorized Redirect URI for Google Cloud Console:{" "}
            <strong style={{ userSelect: "all" }}>
              {typeof window !== "undefined" ? `${window.location.origin}/api/admin/marketing/oauth` : "https://staybuddy.in/api/admin/marketing/oauth"}
            </strong>
          </div>
          <div style={{ marginTop: 14, display: "flex", flexWrap: "wrap", gap: 10 }}>
            <button
              type="button"
              disabled={savingGoogleConfig}
              onClick={saveAndAuthorizeWithGoogle}
              style={{ background: "linear-gradient(135deg, #16a34a, #15803d)", color: "white", border: "none", borderRadius: 8, padding: "10px 18px", fontWeight: 800, fontSize: "0.85rem", cursor: "pointer" }}
            >
              {savingGoogleConfig ? "Redirecting..." : "🔐 Save & Authorize with Google (1-Click)"}
            </button>
            <button type="submit" disabled={savingGoogleConfig} style={{ background: "#2563eb", color: "white", border: "none", borderRadius: 8, padding: "10px 18px", fontWeight: 800, fontSize: "0.85rem", cursor: "pointer" }}>
              {savingGoogleConfig ? "Saving..." : "Save All 5 Keys Manually"}
            </button>
            <button type="button" onClick={() => setShowGoogleConfig(false)} style={{ background: "white", color: "#475569", border: "1px solid #cbd5e1", borderRadius: 8, padding: "10px 16px", fontWeight: 700, fontSize: "0.85rem", cursor: "pointer" }}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {copiedNotice && (
        <div style={{ background: "#ecfdf5", border: "1px solid #a7f3d0", color: "#065f46", padding: "10px 14px", borderRadius: 10, fontSize: "0.85rem", fontWeight: 700 }}>
          ✓ {copiedNotice}
        </div>
      )}

      {paymentSuccessMsg && (
        <div style={{ background: "#f0fdf4", border: "1.5px solid #86efac", color: "#166534", padding: "14px 16px", borderRadius: 12, fontSize: "0.9rem", fontWeight: 700 }}>
          {paymentSuccessMsg}
        </div>
      )}

      {/* STEP 1: CHOOSE CAMPAIGN & SETUP */}
      <section style={{ background: "white", borderRadius: 16, border: "1px solid #fed7aa", padding: 22, boxShadow: "0 2px 10px rgba(0,0,0,0.03)" }}>
        <h2 style={{ margin: 0, fontSize: "1.15rem", fontWeight: 800, color: "#0f172a" }}>1. Choose Your Campaign &amp; Setup</h2>
        <p style={{ margin: "4px 0 0", fontSize: "0.85rem", color: "#64748b" }}>
          Pick a campaign type — StayBuddy will automatically write keywords, ad copy, and landing URLs for our website.
        </p>

        {/* Campaign Type Selector Cards */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 12, marginTop: 16 }}>
          {CAMPAIGN_PRESETS.map((preset) => {
            const selected = campaignType === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  setCampaignType(preset.id);
                  setPropertyFocus(preset.focus);
                }}
                style={{
                  textAlign: "left",
                  padding: "14px 16px",
                  borderRadius: 12,
                  border: selected ? "2px solid #f97316" : "1.5px solid #e2e8f0",
                  background: selected ? "#fff7ed" : "white",
                  cursor: "pointer",
                  transition: "all 0.15s ease",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 800, fontSize: "0.92rem", color: selected ? "#c2410c" : "#0f172a" }}>
                  <span>{preset.icon}</span>
                  <span>{preset.title}</span>
                </div>
                <div style={{ fontSize: "0.78rem", color: "#64748b", marginTop: 6, lineHeight: 1.4 }}>{preset.desc}</div>
              </button>
            );
          })}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 14, marginTop: 18 }}>
          <div>
            <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, color: "#334155", marginBottom: 6 }}>Target City</label>
            <select
              value={city}
              onChange={(e) => setCity(e.target.value)}
              style={{ width: "100%", padding: "10px 12px", borderRadius: 10, border: "1px solid #cbd5e1", fontSize: "0.9rem", background: "white" }}
            >
              {TARGET_CITIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          <div>
            <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, color: "#334155", marginBottom: 6 }}>Target Locality</label>
            <input
              value={locality}
              onChange={(e) => setLocality(e.target.value)}
              placeholder="e.g. Shamshabad, Hitech City"
              style={{ width: "100%", padding: "10px 12px", borderRadius: 10, border: "1px solid #cbd5e1", fontSize: "0.9rem" }}
            />
          </div>

          <div>
            <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, color: "#334155", marginBottom: 6 }}>Property Focus</label>
            <select
              value={propertyFocus}
              onChange={(e) => setPropertyFocus(e.target.value)}
              style={{ width: "100%", padding: "10px 12px", borderRadius: 10, border: "1px solid #cbd5e1", fontSize: "0.9rem", background: "white" }}
            >
              <option value="Hotels & Resorts">🏨 Hotels &amp; Resorts</option>
              <option value="Hotels">🏨 Hotels Only</option>
              <option value="Resorts">🏖️ Resorts &amp; Staycations</option>
              <option value="Villas">🏡 Private Villas</option>
            </select>
          </div>

          <div>
            <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, color: "#334155", marginBottom: 6 }}>Daily Budget (₹)</label>
            <input
              type="number"
              min="100"
              max="50000"
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              style={{ width: "100%", padding: "10px 12px", borderRadius: 10, border: "1.5px solid #fdba74", fontSize: "0.9rem", fontWeight: 700 }}
            />
          </div>

          <div>
            <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, color: "#334155", marginBottom: 6 }}>Campaign Duration</label>
            <select
              value={durationDays}
              onChange={(e) => setDurationDays(Number(e.target.value))}
              style={{ width: "100%", padding: "10px 12px", borderRadius: 10, border: "1px solid #cbd5e1", fontSize: "0.9rem", background: "white", fontWeight: 700 }}
            >
              <option value={7}>7 Days</option>
              <option value={15}>15 Days</option>
              <option value={30}>30 Days</option>
            </select>
          </div>
        </div>

        {/* GOOGLE ADS CALL EXTENSION (DIRECT CALL & HOTEL AVAILABILITY ENQUIRY) */}
        <div style={{ marginTop: 16, padding: 14, borderRadius: 12, background: "#eff6ff", border: "1px solid #bfdbfe", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12, alignItems: "center" }}>
          <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer", fontSize: "0.85rem", fontWeight: 700, color: "#1e3a8a" }}>
            <input
              type="checkbox"
              checked={enableCallExtension}
              onChange={(e) => setEnableCallExtension(e.target.checked)}
              style={{ width: 17, height: 17, accentColor: "#2563eb" }}
            />
            <span>📞 Include Google Ads Call Button (Direct Availability Enquiry)</span>
          </label>
          {enableCallExtension && (
            <div>
              <label style={{ display: "block", fontSize: "0.74rem", fontWeight: 700, color: "#1e40af", marginBottom: 4 }}>Enquiry Phone Number</label>
              <input
                type="tel"
                value={callPhone}
                onChange={(e) => setCallPhone(e.target.value)}
                placeholder="+91 9989099436"
                style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1px solid #93c5fd", fontSize: "0.88rem", fontWeight: 700, background: "white" }}
              />
            </div>
          )}
        </div>

        {/* HYPER-LOCAL TARGETING OPTIONS */}
        <div style={{ marginTop: 16, padding: 16, borderRadius: 12, background: campaignType === "Hyper-Local Marketing" ? "#f0fdfa" : "#f8fafc", border: campaignType === "Hyper-Local Marketing" ? "1.5px solid #5eead4" : "1px solid #e2e8f0" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
            <div style={{ fontSize: "0.84rem", fontWeight: 800, color: "#0f766e" }}>
              📍 Hyper-Local Radius &amp; Micro-Zone Targeting
            </div>
            {campaignType !== "Hyper-Local Marketing" && (
              <button
                type="button"
                onClick={() => setCampaignType("Hyper-Local Marketing")}
                style={{ fontSize: "0.75rem", fontWeight: 700, padding: "4px 10px", borderRadius: 999, border: "1px solid #0f766e", background: "white", color: "#0f766e", cursor: "pointer" }}
              >
                Enable Hyper-Local Mode
              </button>
            )}
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 12 }}>
            <div>
              <label style={{ display: "block", fontSize: "0.76rem", fontWeight: 700, color: "#334155", marginBottom: 5 }}>Pin Radius (km)</label>
              <select
                value={radiusKm}
                onChange={(e) => {
                  setRadiusKm(Number(e.target.value));
                  setCampaignType("Hyper-Local Marketing");
                }}
                style={{ width: "100%", padding: "9px 11px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: "0.85rem", background: "white" }}
              >
                <option value={2}>2 km (Ultra-Local)</option>
                <option value={5}>5 km (Neighbourhood)</option>
                <option value={10}>10 km (Zone / Hub)</option>
                <option value={25}>25 km (City + Airport)</option>
              </select>
            </div>

            <div>
              <label style={{ display: "block", fontSize: "0.76rem", fontWeight: 700, color: "#334155", marginBottom: 5 }}>Guest Intent</label>
              <select
                value={audienceIntent}
                onChange={(e) => {
                  setAudienceIntent(e.target.value);
                  setCampaignType("Hyper-Local Marketing");
                }}
                style={{ width: "100%", padding: "9px 11px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: "0.85rem", background: "white" }}
              >
                <option value="Walk-in / Same-Day Check-In">⚡ Walk-in / Same-Day Check-In</option>
                <option value="Transit / Layover Guests">✈️ Transit / Layover Guests</option>
                <option value="Corporate Travellers">💼 Corporate Travellers</option>
                <option value="Weekend Staycationers">🏖️ Weekend Staycationers</option>
              </select>
            </div>
          </div>

          <div style={{ marginTop: 10 }}>
            <div style={{ fontSize: "0.74rem", fontWeight: 700, color: "#475569", marginBottom: 6 }}>Landmark / Micro-Zone Anchor:</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {HYPER_LOCAL_ANCHORS.map((anchor) => {
                const active = hyperLocalAnchor === anchor && campaignType === "Hyper-Local Marketing";
                return (
                  <button
                    key={anchor}
                    type="button"
                    onClick={() => {
                      setHyperLocalAnchor(anchor);
                      setCampaignType("Hyper-Local Marketing");
                    }}
                    style={{
                      padding: "5px 11px",
                      borderRadius: 999,
                      border: active ? "1.5px solid #0f766e" : "1px solid #cbd5e1",
                      background: active ? "#ccfbf1" : "white",
                      color: active ? "#115e59" : "#334155",
                      fontSize: "0.76rem",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    {anchor}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14, marginTop: 16 }}>
          <div style={{ background: "#fff7ed", padding: "14px 16px", borderRadius: 12, border: "1px solid #ffedd5" }}>
            <div style={{ fontSize: "0.78rem", color: "#64748b", fontWeight: 600 }}>Daily Ad Spend</div>
            <div style={{ fontSize: "1.45rem", fontWeight: 800, color: "#ea580c", marginTop: 4 }}>
              ₹{Number(budget || 0).toLocaleString("en-IN")}/day
            </div>
          </div>
          <div style={{ background: "#fff7ed", padding: "14px 16px", borderRadius: 12, border: "1px solid #ffedd5" }}>
            <div style={{ fontSize: "0.78rem", color: "#64748b", fontWeight: 600 }}>Total Campaign Budget ({durationDays} Days)</div>
            <div style={{ fontSize: "1.45rem", fontWeight: 800, color: "#ea580c", marginTop: 4 }}>
              ₹{totalBudget.toLocaleString("en-IN")}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={discoverKeywords}
          disabled={loading || Number(budget) < 100 || Number(budget) > 50000}
          style={{
            marginTop: 18,
            background: "linear-gradient(135deg, #f97316, #ea580c)",
            color: "white",
            border: "none",
            borderRadius: 10,
            padding: "13px 26px",
            fontWeight: 800,
            fontSize: "0.95rem",
            cursor: loading ? "wait" : "pointer",
            boxShadow: "0 4px 14px rgba(234, 88, 12, 0.25)",
          }}
        >
          {loading ? "⏳ Setting up campaign & keywords..." : `⚡ Setup ${city} Campaign & Write Keywords`}
        </button>

        {error && (
          <div style={{ marginTop: 14, background: "#fef2f2", border: "1px solid #fecaca", color: "#b91c1c", padding: "10px 14px", borderRadius: 10, fontSize: "0.85rem", fontWeight: 600 }}>
            {error}
          </div>
        )}
      </section>

      {/* STEP 2: CHECK GOOGLE ADS SETUP + STEP 3: DIRECT PAYMENT */}
      {campaign && (
        <>
          {/* STEP 2: CHECK WHAT WE ARE CREATING IN GOOGLE ADS */}
          <section style={{ background: "white", borderRadius: 16, border: "2px solid #bfdbfe", padding: 22, boxShadow: "0 6px 20px rgba(37, 99, 235, 0.08)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: "1.2rem", fontWeight: 900, color: "#0f172a" }}>2. Check What We Are Creating in Google Ads</h2>
                <p style={{ margin: "4px 0 0", fontSize: "0.85rem", color: "#64748b" }}>
                  Review the exact Google Ads campaign structure, live ad preview, keywords, and budget before making payment.
                </p>
              </div>
              <span style={{ background: checkedGoogleSetup ? "#dcfce7" : "#eff6ff", color: checkedGoogleSetup ? "#166534" : "#1d4ed8", padding: "5px 12px", borderRadius: 999, fontSize: "0.78rem", fontWeight: 800 }}>
                {checkedGoogleSetup ? "✓ Verified & Ready to Pay" : "👀 Review Before Payment"}
              </span>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12, marginTop: 16, background: "#f8fafc", padding: 16, borderRadius: 12, border: "1px solid #e2e8f0", fontSize: "0.85rem" }}>
              <div>
                <div style={{ color: "#64748b", fontSize: "0.72rem", fontWeight: 700, textTransform: "uppercase" }}>Google Campaign Name</div>
                <div style={{ fontWeight: 800, color: "#0f172a", marginTop: 3 }}>{campaign.name}</div>
              </div>
              <div>
                <div style={{ color: "#64748b", fontSize: "0.72rem", fontWeight: 700, textTransform: "uppercase" }}>Target Location</div>
                <div style={{ fontWeight: 700, color: "#0f172a", marginTop: 3 }}>
                  📍 {campaign.city} · {campaign.locality}
                  {campaign.radiusKm ? ` (${campaign.radiusKm} km radius)` : ""}
                </div>
                {(campaign.hyperLocalAnchor || campaign.audienceIntent) && (
                  <div style={{ fontSize: "0.75rem", color: "#0f766e", fontWeight: 700, marginTop: 2 }}>
                    {[campaign.hyperLocalAnchor, campaign.audienceIntent].filter(Boolean).join(" · ")}
                  </div>
                )}
              </div>
              <div>
                <div style={{ color: "#64748b", fontSize: "0.72rem", fontWeight: 700, textTransform: "uppercase" }}>Destination URL</div>
                <div style={{ fontWeight: 700, color: "#2563eb", marginTop: 3, wordBreak: "break-all" }}>{campaign.ads.finalUrl}</div>
              </div>
              <div>
                <div style={{ color: "#64748b", fontSize: "0.72rem", fontWeight: 700, textTransform: "uppercase" }}>Keywords &amp; Negatives</div>
                <div style={{ fontWeight: 800, color: "#0f172a", marginTop: 3 }}>{campaign.keywords.length} Target · {campaign.negativeKeywords.length} Excluded</div>
              </div>
              <div>
                <div style={{ color: "#64748b", fontSize: "0.72rem", fontWeight: 700, textTransform: "uppercase" }}>Budget &amp; Duration</div>
                <div style={{ fontWeight: 800, color: "#ea580c", marginTop: 3 }}>₹{campaign.dailyBudget.toLocaleString("en-IN")}/day × {campaign.durationDays || durationDays} days = ₹{(campaign.totalBudget || totalBudget).toLocaleString("en-IN")}</div>
              </div>
              <div>
                <div style={{ color: "#64748b", fontSize: "0.72rem", fontWeight: 700, textTransform: "uppercase" }}>Est. Monthly Reach</div>
                <div style={{ fontWeight: 800, color: "#0f172a", marginTop: 3 }}>{(campaign.estimatedMonthlyClicks || 0).toLocaleString("en-IN")} clicks (~{campaign.estimatedMonthlyBookings || 0} bookings)</div>
              </div>
            </div>

            {/* Live Google Search Ad Preview inside Check */}
            <div style={{ marginTop: 14, borderRadius: 12, background: "#ffffff", padding: 16, border: "1px solid #cbd5e1" }}>
              <div style={{ fontSize: "0.72rem", fontWeight: 800, color: "#475569", marginBottom: 4 }}>Sponsored · Google Search Ad Preview</div>
              <div style={{ fontSize: "0.78rem", color: "#1d4ed8", fontWeight: 600 }}>{campaign.ads.finalUrl}</div>
              <div style={{ fontSize: "1.12rem", color: "#1d4ed8", fontWeight: 800, marginTop: 3 }}>{campaign.ads.headlines[0]}</div>
              <p style={{ fontSize: "0.85rem", color: "#475569", margin: "4px 0 0", lineHeight: 1.45 }}>{campaign.ads.descriptions[0]}</p>
              {(campaign.ads.callExtension?.enabled ?? enableCallExtension) && (
                <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px dashed #e2e8f0", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                  <a
                    href={`tel:${(campaign.ads.callExtension?.phone || callPhone).replace(/\s+/g, "")}`}
                    style={{ display: "inline-flex", alignItems: "center", gap: 8, background: "#f0fdf4", color: "#15803d", border: "1.5px solid #86efac", padding: "7px 14px", borderRadius: 8, fontSize: "0.85rem", fontWeight: 800, textDecoration: "none" }}
                  >
                    <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 22, height: 22, borderRadius: "50%", background: "#16a34a", color: "white", fontSize: "0.75rem" }}>📞</span>
                    <span>Call {campaign.ads.callExtension?.phone || callPhone}</span>
                    <span style={{ fontWeight: 600, color: "#475569" }}>· Check Available Hotels</span>
                  </a>
                  <span style={{ fontSize: "0.74rem", color: "#16a34a", fontWeight: 700 }}>✓ Google Call Extension Active</span>
                </div>
              )}
            </div>

            <label style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 16, padding: "12px 14px", borderRadius: 10, background: checkedGoogleSetup ? "#f0fdf4" : "#fff7ed", border: checkedGoogleSetup ? "1.5px solid #86efac" : "1.5px solid #fdba74", cursor: "pointer", fontSize: "0.88rem", fontWeight: 700, color: checkedGoogleSetup ? "#166534" : "#9a3412" }}>
              <input
                type="checkbox"
                checked={checkedGoogleSetup}
                onChange={(e) => setCheckedGoogleSetup(e.target.checked)}
                style={{ width: 18, height: 18, accentColor: "#16a34a" }}
              />
              <span>✓ I checked the Google Ads campaign setup, keywords, ad preview, and budget — proceed to payment</span>
            </label>
          </section>

          {/* STEP 3: DIRECT PAYMENT & ACTIVATION CARD */}
          <section style={{ background: "linear-gradient(135deg, #ffffff 0%, #fff7ed 100%)", borderRadius: 16, border: "2px solid #f97316", padding: 22, boxShadow: "0 8px 24px rgba(249, 115, 22, 0.12)", opacity: checkedGoogleSetup ? 1 : 0.72 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: "1.2rem", fontWeight: 900, color: "#0f172a" }}>3. Pay &amp; Launch Google Ads Campaign</h2>
                <p style={{ margin: "4px 0 0", fontSize: "0.85rem", color: "#64748b" }}>
                  {checkedGoogleSetup
                    ? "Confirmed! Complete your ad budget payment below."
                    : "Tick the confirmation box above after checking your Google Ads setup to unlock payment."}
                </p>
              </div>
              <span style={{ background: campaign.paymentStatus === "paid" || campaign.paymentStatus === "paid_google" ? "#dcfce7" : "#ffedd5", color: campaign.paymentStatus === "paid" || campaign.paymentStatus === "paid_google" ? "#166534" : "#c2410c", padding: "5px 12px", borderRadius: 999, fontSize: "0.78rem", fontWeight: 800 }}>
                {campaign.status}
              </span>
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginTop: 18 }}>
              <button
                type="button"
                disabled={!checkedGoogleSetup || publishingToGoogle}
                onClick={handlePublishDirectlyToGoogle}
                style={{
                  borderRadius: 10,
                  background: !checkedGoogleSetup ? "#fdba74" : "linear-gradient(135deg, #f97316, #ea580c)",
                  color: "white",
                  border: "none",
                  padding: "13px 22px",
                  fontWeight: 800,
                  fontSize: "0.92rem",
                  cursor: !checkedGoogleSetup ? "not-allowed" : publishingToGoogle ? "wait" : "pointer",
                  boxShadow: checkedGoogleSetup ? "0 4px 14px rgba(234, 88, 12, 0.25)" : "none",
                }}
              >
                {publishingToGoogle ? "⏳ Publishing to Google Ads..." : "🚀 Publish Directly to Google Ads Now"}
              </button>

              <button
                type="button"
                disabled={paying || campaign.paymentStatus === "paid" || !checkedGoogleSetup}
                onClick={handlePayViaRazorpay}
                style={{
                  borderRadius: 10,
                  background: !checkedGoogleSetup ? "#86efac" : campaign.paymentStatus === "paid" ? "#16a34a" : "linear-gradient(135deg, #16a34a, #15803d)",
                  color: "white",
                  border: "none",
                  padding: "13px 22px",
                  fontWeight: 800,
                  fontSize: "0.92rem",
                  cursor: !checkedGoogleSetup ? "not-allowed" : paying ? "wait" : "pointer",
                  boxShadow: checkedGoogleSetup ? "0 4px 14px rgba(22, 163, 74, 0.25)" : "none",
                }}
              >
                {campaign.paymentStatus === "paid"
                  ? "✅ Paid via Razorpay"
                  : paying
                  ? "⏳ Opening Payment..."
                  : `💳 Pay ₹${(campaign.totalBudget || totalBudget).toLocaleString("en-IN")} Now (UPI / Card / NetBanking)`}
              </button>

              <button
                type="button"
                disabled={!checkedGoogleSetup}
                onClick={handlePayViaGoogleAds}
                style={{
                  borderRadius: 10,
                  background: checkedGoogleSetup ? "#2563eb" : "#93c5fd",
                  color: "white",
                  border: "none",
                  padding: "13px 22px",
                  fontWeight: 800,
                  fontSize: "0.92rem",
                  cursor: checkedGoogleSetup ? "pointer" : "not-allowed",
                }}
              >
                🌐 Pay on Google Ads Billing ↗
              </button>

              <a
                href={checkedGoogleSetup ? "https://ads.google.com/aw/campaigns/new" : undefined}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => {
                  if (!checkedGoogleSetup) {
                    e.preventDefault();
                    alert("Please check and confirm Step 2 above first.");
                  } else {
                    copyKeywords();
                  }
                }}
                style={{
                  borderRadius: 10,
                  background: "white",
                  color: "#0f172a",
                  border: "1.5px solid #cbd5e1",
                  padding: "12px 18px",
                  fontWeight: 700,
                  fontSize: "0.88rem",
                  textDecoration: "none",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  cursor: checkedGoogleSetup ? "pointer" : "not-allowed",
                }}
              >
                🚀 Open Google Ads Campaign (Copies Keywords) ↗
              </a>
            </div>
          </section>

          {/* GENERATED KEYWORDS */}
          <section style={{ background: "white", borderRadius: 16, border: "1px solid #e2e8f0", overflow: "hidden" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, padding: "18px 20px", borderBottom: "1px solid #e2e8f0" }}>
              <div>
                <h2 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 800 }}>Auto-Generated Keywords ({campaign.keywords.length})</h2>
                <p style={{ margin: "2px 0 0", fontSize: "0.82rem", color: "#64748b" }}>
                  {campaign.city} · {campaign.locality} · {campaign.cityHotelCount || 0} live verified properties on StayBuddy
                </p>
              </div>
              <button
                type="button"
                onClick={copyKeywords}
                style={{ padding: "8px 14px", borderRadius: 8, border: "1px solid #cbd5e1", background: "#f8fafc", fontWeight: 700, fontSize: "0.82rem", cursor: "pointer" }}
              >
                📋 Copy All Keywords
              </button>
            </div>

            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.88rem", textAlign: "left" }}>
                <thead style={{ background: "#fff7ed", color: "#9a3412" }}>
                  <tr>
                    <th style={{ padding: "12px 16px" }}>Search Keyword</th>
                    <th style={{ padding: "12px 16px" }}>Monthly Searches</th>
                    <th style={{ padding: "12px 16px" }}>Competition</th>
                    <th style={{ padding: "12px 16px" }}>Low Bid</th>
                    <th style={{ padding: "12px 16px" }}>High Bid</th>
                  </tr>
                </thead>
                <tbody>
                  {campaign.keywords.map((item, index) => (
                    <tr key={`${item.keyword}-${index}`} style={{ borderTop: "1px solid #f1f5f9" }}>
                      <td style={{ padding: "12px 16px", fontWeight: 700, color: "#0f172a" }}>{item.keyword}</td>
                      <td style={{ padding: "12px 16px" }}>{item.averageMonthlySearches.toLocaleString("en-IN")}</td>
                      <td style={{ padding: "12px 16px" }}>
                        <span
                          style={{
                            padding: "3px 9px",
                            borderRadius: 999,
                            fontSize: "0.74rem",
                            fontWeight: 700,
                            background: item.competition === "High" ? "#fee2e2" : item.competition === "Medium" ? "#fef3c7" : "#dcfce7",
                            color: item.competition === "High" ? "#b91c1c" : item.competition === "Medium" ? "#92400e" : "#166534",
                          }}
                        >
                          {item.competition}
                        </span>
                      </td>
                      <td style={{ padding: "12px 16px" }}>{formatRupees(item.lowTopOfPageBidRupees)}</td>
                      <td style={{ padding: "12px 16px" }}>{formatRupees(item.highTopOfPageBidRupees)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* LIVE AD PREVIEW */}
          <section style={{ background: "white", borderRadius: 16, border: "1px solid #e2e8f0", padding: 22 }}>
            <h2 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 800 }}>Live Google Search Ad Preview &amp; Negative Keywords</h2>
            <div style={{ marginTop: 14, borderRadius: 12, background: "#f8fafc", padding: 18, border: "1px solid #e2e8f0" }}>
              <div style={{ fontSize: "0.72rem", fontWeight: 700, color: "#475569", marginBottom: 4 }}>Sponsored · staybuddy.in</div>
              <div style={{ fontSize: "0.8rem", color: "#1d4ed8", fontWeight: 600 }}>{campaign.ads.finalUrl}</div>
              <div style={{ fontSize: "1.2rem", color: "#1d4ed8", fontWeight: 800, marginTop: 4 }}>{campaign.ads.headlines[0]}</div>
              <p style={{ fontSize: "0.88rem", color: "#475569", margin: "6px 0 0", lineHeight: 1.5 }}>{campaign.ads.descriptions[0]}</p>
              {(campaign.ads.callExtension?.enabled ?? enableCallExtension) && (
                <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px dashed #cbd5e1", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                  <a
                    href={`tel:${(campaign.ads.callExtension?.phone || callPhone).replace(/\s+/g, "")}`}
                    style={{ display: "inline-flex", alignItems: "center", gap: 8, background: "#f0fdf4", color: "#15803d", border: "1.5px solid #86efac", padding: "7px 14px", borderRadius: 8, fontSize: "0.85rem", fontWeight: 800, textDecoration: "none" }}
                  >
                    <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 22, height: 22, borderRadius: "50%", background: "#16a34a", color: "white", fontSize: "0.75rem" }}>📞</span>
                    <span>Call {campaign.ads.callExtension?.phone || callPhone} · Check Available Hotels</span>
                  </a>
                </div>
              )}
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 8, marginTop: 14 }}>
              {campaign.ads.headlines.map((headline, index) => (
                <div
                  key={index}
                  onClick={() => copyText(headline, "Headline copied!")}
                  title="Click to copy"
                  style={{ background: "#fff7ed", border: "1px solid #ffedd5", padding: "10px 12px", borderRadius: 8, fontSize: "0.85rem", fontWeight: 600, cursor: "pointer" }}
                >
                  {headline}
                </div>
              ))}
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 16 }}>
              {campaign.negativeKeywords.map((word) => (
                <span key={word} style={{ borderRadius: 999, background: "#fef2f2", border: "1px solid #fecaca", color: "#b91c1c", padding: "4px 10px", fontSize: "0.78rem", fontWeight: 600 }}>
                  − {word}
                </span>
              ))}
            </div>
          </section>
        </>
      )}

      {/* LIVE GOOGLE ADS TRACKER & CONTROLS */}
      {googleAdsConfigured && (
        <section style={{ background: "white", borderRadius: 16, border: "1.5px solid #86efac", padding: 20 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: "1.08rem", fontWeight: 800, color: "#0f172a" }}>📊 Live Google Ads Tracker &amp; Controls</h2>
              <p style={{ margin: "2px 0 0", fontSize: "0.82rem", color: "#64748b" }}>Track real Impressions, Clicks, Spend, and Pause/Enable campaigns directly.</p>
            </div>
            <button
              type="button"
              onClick={() => fetchSavedCampaigns(true)}
              disabled={loadingLiveMetrics}
              style={{ padding: "7px 14px", borderRadius: 8, border: "1px solid #cbd5e1", background: "#f8fafc", fontWeight: 700, fontSize: "0.8rem", cursor: "pointer" }}
            >
              {loadingLiveMetrics ? "Refreshing..." : "↻ Refresh Live Stats"}
            </button>
          </div>
          {liveGoogleError && (
            <div style={{ padding: 12, marginBottom: 12, background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 10, fontSize: "0.82rem", color: "#b91c1c", fontWeight: 600 }}>
              Google Ads API Note: {liveGoogleError}
            </div>
          )}
          {liveGoogleCampaigns.length === 0 ? (
            <div style={{ padding: 16, background: "#f8fafc", borderRadius: 10, fontSize: "0.85rem", color: "#64748b" }}>
              Connected! No active campaigns returned yet — publish your first campaign above or click Refresh Live Stats.
            </div>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.85rem", textAlign: "left" }}>
                <thead style={{ background: "#f0fdf4", color: "#166534" }}>
                  <tr>
                    <th style={{ padding: "10px 12px" }}>Campaign</th>
                    <th style={{ padding: "10px 12px" }}>Status</th>
                    <th style={{ padding: "10px 12px" }}>Impressions</th>
                    <th style={{ padding: "10px 12px" }}>Clicks</th>
                    <th style={{ padding: "10px 12px" }}>Spend</th>
                    <th style={{ padding: "10px 12px" }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {liveGoogleCampaigns.map((gc: any) => (
                    <tr key={gc.id} style={{ borderTop: "1px solid #f1f5f9" }}>
                      <td style={{ padding: "10px 12px", fontWeight: 700 }}>{gc.name}</td>
                      <td style={{ padding: "10px 12px" }}>
                        <span style={{ padding: "2px 8px", borderRadius: 999, fontSize: "0.72rem", fontWeight: 800, background: gc.status === "ENABLED" ? "#dcfce7" : "#fef3c7", color: gc.status === "ENABLED" ? "#166534" : "#92400e" }}>
                          {gc.status}
                        </span>
                      </td>
                      <td style={{ padding: "10px 12px" }}>{gc.impressions.toLocaleString("en-IN")}</td>
                      <td style={{ padding: "10px 12px" }}>{gc.clicks.toLocaleString("en-IN")}</td>
                      <td style={{ padding: "10px 12px", fontWeight: 700 }}>₹{gc.costRupees.toLocaleString("en-IN")}</td>
                      <td style={{ padding: "10px 12px" }}>
                        <button
                          type="button"
                          onClick={() => toggleLiveGoogleCampaign(gc.resourceName, gc.status)}
                          style={{ padding: "5px 10px", borderRadius: 6, border: "1px solid #cbd5e1", background: "white", fontWeight: 700, fontSize: "0.76rem", cursor: "pointer" }}
                        >
                          {gc.status === "ENABLED" ? "⏸ Pause" : "▶ Enable"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* RECENT / PAID CAMPAIGNS */}
      {savedCampaigns.length > 0 && (
        <section style={{ background: "white", borderRadius: 16, border: "1px solid #e2e8f0", padding: 20 }}>
          <h2 style={{ margin: "0 0 12px", fontSize: "1.05rem", fontWeight: 800 }}>Recent &amp; Paid Campaigns</h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {savedCampaigns.slice(0, 6).map((sc, idx) => (
              <div key={sc._id || idx} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, padding: "10px 14px", borderRadius: 10, background: "#f8fafc", border: "1px solid #e2e8f0", fontSize: "0.85rem" }}>
                <div>
                  <span style={{ fontWeight: 800, color: "#0f172a" }}>{sc.name}</span>
                  <span style={{ color: "#64748b", marginLeft: 8 }}>₹{(sc.totalBudget || sc.dailyBudget || 0).toLocaleString("en-IN")}</span>
                </div>
                <span style={{ padding: "3px 10px", borderRadius: 999, fontSize: "0.74rem", fontWeight: 800, background: sc.paymentStatus === "paid" || sc.paymentStatus === "paid_google" ? "#dcfce7" : "#ffedd5", color: sc.paymentStatus === "paid" || sc.paymentStatus === "paid_google" ? "#166534" : "#c2410c" }}>
                  {sc.status || "Draft"}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
