"use client";

import React, { useState } from "react";

type Keyword = {
  keyword: string;
  averageMonthlySearches: number;
  competition: string;
  lowTopOfPageBidRupees: number;
  highTopOfPageBidRupees: number;
};

type Campaign = {
  name: string;
  city: string;
  locality: string;
  propertyFocus?: string;
  dailyBudget: number;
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
  };
  status: string;
};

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

export default function StayBuddyGrowthEngine() {
  const [budget, setBudget] = useState("500");
  const [city, setCity] = useState("Hyderabad");
  const [locality, setLocality] = useState("All areas");
  const [propertyFocus, setPropertyFocus] = useState("Hotels & Resorts");
  const [loading, setLoading] = useState(false);
  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [error, setError] = useState("");
  const [approved, setApproved] = useState(false);
  const [copiedNotice, setCopiedNotice] = useState("");
  const [googleAdsId, setGoogleAdsId] = useState(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("staybuddy_google_ads_id") || "";
    }
    return "";
  });

  async function discoverKeywords() {
    setLoading(true);
    setError("");
    setCampaign(null);
    setApproved(false);

    try {
      const response = await fetch("/api/admin/marketing/discover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          city,
          locality,
          propertyFocus,
          dailyBudget: Number(budget),
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Keyword discovery failed.");
      }

      setCampaign(result.campaign);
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

  function copyFullCampaignSetup() {
    if (!campaign) return;
    const lines = [
      `CAMPAIGN: ${campaign.name}`,
      `GOOGLE ADS ACCOUNT: ${googleAdsId || "Not set"}`,
      `TARGET: ${campaign.city} (${campaign.locality})`,
      `DAILY BUDGET: ₹${campaign.dailyBudget}`,
      `LANDING PAGE URL: ${campaign.ads.finalUrl}`,
      "",
      "KEYWORDS:",
      ...campaign.keywords.map((k) => `- ${k.keyword} (Est. CPC: ₹${k.lowTopOfPageBidRupees.toFixed(2)} - ₹${k.highTopOfPageBidRupees.toFixed(2)})`),
      "",
      "NEGATIVE KEYWORDS:",
      ...campaign.negativeKeywords.map((n) => `- ${n}`),
      "",
      "AD HEADLINES:",
      ...campaign.ads.headlines.map((h, i) => `${i + 1}. ${h}`),
      "",
      "AD DESCRIPTIONS:",
      ...campaign.ads.descriptions.map((d, i) => `${i + 1}. ${d}`),
    ].join("\n");
    copyText(lines, "Copied full campaign setup (Keywords + Ads + URL)!");
  }

  function downloadCampaign() {
    if (!campaign) return;
    const blob = new Blob([JSON.stringify(campaign, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `staybuddy-${campaign.city.toLowerCase().replace(/\s+/g, "-")}-campaign.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function downloadGoogleAdsCsv() {
    if (!campaign) return;
    const header = "Campaign,Ad Group,Keyword,Criterion Type,Max CPC (INR),Final URL";
    const rows = campaign.keywords.map(
      (k) =>
        `"${campaign.name}","${campaign.city} ${campaign.locality}","${k.keyword}","Phrase",${k.lowTopOfPageBidRupees.toFixed(2)},"${campaign.ads.finalUrl}"`
    );
    const negRows = campaign.negativeKeywords.map(
      (n) => `"${campaign.name}","${campaign.city} ${campaign.locality}","${n}","Campaign Negative Phrase","",""`
    );
    const csv = [header, ...rows, ...negRows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `staybuddy-${campaign.city.toLowerCase().replace(/\s+/g, "-")}-google-ads.csv`;
    link.click();
    URL.revokeObjectURL(url);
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
            STAYBUDDY ADMIN · MARKETING INTELLIGENCE
          </p>
          <h1 style={{ margin: "6px 0 6px", fontSize: "1.9rem", fontWeight: 900 }}>
            🚀 Growth Engine
          </h1>
          <p style={{ margin: 0, fontSize: "0.92rem", color: "#fff7ed" }}>
            Discover high-intent local Google searches, CPC bids, and AI ad copy to grow StayBuddy bookings.
          </p>
        </div>
        <div style={{ background: "rgba(255,255,255,0.2)", backdropFilter: "blur(6px)", padding: "12px 18px", borderRadius: 14, minWidth: 160 }}>
          <div style={{ fontSize: "0.75rem", opacity: 0.9 }}>Campaign Status</div>
          <div style={{ fontSize: "1.15rem", fontWeight: 800, marginTop: 2 }}>
            {campaign ? (approved ? "✅ Approved Draft" : "📝 Draft Ready") : "⚡ Ready to Discover"}
          </div>
        </div>
      </header>

      {copiedNotice && (
        <div style={{ background: "#ecfdf5", border: "1px solid #a7f3d0", color: "#065f46", padding: "10px 14px", borderRadius: 10, fontSize: "0.85rem", fontWeight: 700 }}>
          ✓ {copiedNotice}
        </div>
      )}

      {/* CAMPAIGN SETTINGS */}
      <section style={{ background: "white", borderRadius: 16, border: "1px solid #fed7aa", padding: 22, boxShadow: "0 2px 10px rgba(0,0,0,0.03)" }}>
        <h2 style={{ margin: 0, fontSize: "1.15rem", fontWeight: 800, color: "#0f172a" }}>Campaign Discovery</h2>
        <p style={{ margin: "4px 0 0", fontSize: "0.85rem", color: "#64748b" }}>
          Configure the local market, property focus, and daily ad budget you want to plan.
        </p>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 14, marginTop: 18 }}>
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
              placeholder="e.g. All areas, Hitech City, Baga"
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
            <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, color: "#334155", marginBottom: 6 }}>Google Ads Account ID (Optional)</label>
            <input
              type="text"
              placeholder="e.g. 123-456-7890"
              value={googleAdsId}
              onChange={(e) => {
                setGoogleAdsId(e.target.value);
                try { localStorage.setItem("staybuddy_google_ads_id", e.target.value); } catch (_) {}
              }}
              style={{ width: "100%", padding: "10px 12px", borderRadius: 10, border: "1px solid #cbd5e1", fontSize: "0.9rem" }}
            />
          </div>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12, marginTop: 14, background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 12, padding: "12px 16px" }}>
          <div style={{ fontSize: "0.84rem", color: "#166534", fontWeight: 600 }}>
            💳 <strong>Google Ads Payment &amp; Billing Setup:</strong> Add funds (UPI / Card / NetBanking) to your Google Ads account before launching.
          </div>
          <a
            href="https://ads.google.com/aw/billing/summary"
            target="_blank"
            rel="noopener noreferrer"
            style={{
              background: "#16a34a",
              color: "white",
              padding: "9px 16px",
              borderRadius: 8,
              fontWeight: 800,
              fontSize: "0.82rem",
              textDecoration: "none",
              whiteSpace: "nowrap",
            }}
          >
            💳 Pay to Google Ads ↗
          </a>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14, marginTop: 16 }}>
          <div style={{ background: "#fff7ed", padding: "14px 16px", borderRadius: 12, border: "1px solid #ffedd5" }}>
            <div style={{ fontSize: "0.78rem", color: "#64748b", fontWeight: 600 }}>Daily Budget</div>
            <div style={{ fontSize: "1.45rem", fontWeight: 800, color: "#ea580c", marginTop: 4 }}>
              ₹{Number(budget || 0).toLocaleString("en-IN")}
            </div>
          </div>
          <div style={{ background: "#fff7ed", padding: "14px 16px", borderRadius: 12, border: "1px solid #ffedd5" }}>
            <div style={{ fontSize: "0.78rem", color: "#64748b", fontWeight: 600 }}>30-Day Planning Budget</div>
            <div style={{ fontSize: "1.45rem", fontWeight: 800, color: "#ea580c", marginTop: 4 }}>
              ₹{(Number(budget || 0) * 30).toLocaleString("en-IN")}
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
          {loading ? "⏳ Discovering Google Keywords..." : `⚡ Discover ${city} Keywords`}
        </button>

        {error && (
          <div style={{ marginTop: 14, background: "#fef2f2", border: "1px solid #fecaca", color: "#b91c1c", padding: "10px 14px", borderRadius: 10, fontSize: "0.85rem", fontWeight: 600 }}>
            {error}
          </div>
        )}
      </section>

      {/* KEYWORD RESULTS */}
      {campaign && (
        <>
          <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 14 }}>
            {[
              ["Keywords Discovered", campaign.keywords.length],
              ["Negative Keywords", campaign.negativeKeywords.length],
              ["Est. Monthly Clicks", (campaign.estimatedMonthlyClicks || 0).toLocaleString("en-IN")],
              ["Est. Monthly Bookings", `~${campaign.estimatedMonthlyBookings || 0}`],
            ].map(([label, value]) => (
              <div key={String(label)} style={{ background: "white", borderRadius: 14, border: "1px solid #e2e8f0", padding: 18 }}>
                <div style={{ fontSize: "0.78rem", color: "#64748b", fontWeight: 600 }}>{label}</div>
                <div style={{ fontSize: "1.45rem", fontWeight: 800, color: "#ea580c", marginTop: 6 }}>{value}</div>
              </div>
            ))}
          </section>

          <section style={{ background: "white", borderRadius: 16, border: "1px solid #e2e8f0", overflow: "hidden" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, padding: "18px 20px", borderBottom: "1px solid #e2e8f0" }}>
              <div>
                <h2 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 800 }}>Google Keyword Intelligence</h2>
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

          {/* AD SUGGESTIONS */}
          <section style={{ background: "white", borderRadius: 16, border: "1px solid #e2e8f0", padding: 22 }}>
            <h2 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 800 }}>AI Advertisement Suggestions &amp; Live Google Ad Preview</h2>
            <p style={{ margin: "4px 0 0", fontSize: "0.82rem", color: "#64748b" }}>
              Review these draft headlines and descriptions pointing to your live StayBuddy landing page.
            </p>

            <div style={{ marginTop: 16, borderRadius: 12, background: "#f8fafc", padding: 18, border: "1px solid #e2e8f0" }}>
              <div style={{ fontSize: "0.72rem", fontWeight: 700, color: "#475569", marginBottom: 4 }}>Sponsored · staybuddy.in</div>
              <div style={{ fontSize: "0.8rem", color: "#1d4ed8", fontWeight: 600 }}>{campaign.ads.finalUrl}</div>
              <div style={{ fontSize: "1.2rem", color: "#1d4ed8", fontWeight: 800, marginTop: 4 }}>{campaign.ads.headlines[0]}</div>
              <p style={{ fontSize: "0.88rem", color: "#475569", margin: "6px 0 0", lineHeight: 1.5 }}>{campaign.ads.descriptions[0]}</p>
            </div>

            <div style={{ fontWeight: 800, fontSize: "0.9rem", marginTop: 18, marginBottom: 8 }}>Suggested Headlines</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 8 }}>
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

            <div style={{ fontWeight: 800, fontSize: "0.9rem", marginTop: 18, marginBottom: 8 }}>Suggested Descriptions</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {campaign.ads.descriptions.map((description, index) => (
                <div
                  key={index}
                  onClick={() => copyText(description, "Description copied!")}
                  title="Click to copy"
                  style={{ border: "1px solid #e2e8f0", padding: "10px 12px", borderRadius: 8, fontSize: "0.85rem", color: "#334155", cursor: "pointer" }}
                >
                  {description}
                </div>
              ))}
            </div>
          </section>

          {/* NEGATIVE KEYWORDS */}
          <section style={{ background: "white", borderRadius: 16, border: "1px solid #e2e8f0", padding: 22 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 800 }}>Negative Keyword Suggestions</h2>
                <p style={{ margin: "4px 0 0", fontSize: "0.82rem", color: "#64748b" }}>Exclude irrelevant searches to save ad budget.</p>
              </div>
              <button
                type="button"
                onClick={() => copyText(campaign.negativeKeywords.join("\n"), "Negative keywords copied!")}
                style={{ padding: "7px 12px", borderRadius: 8, border: "1px solid #cbd5e1", background: "#f8fafc", fontWeight: 700, fontSize: "0.8rem", cursor: "pointer" }}
              >
                Copy Negative Keywords
              </button>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 14 }}>
              {campaign.negativeKeywords.map((word) => (
                <span key={word} style={{ borderRadius: 999, background: "#fef2f2", border: "1px solid #fecaca", color: "#b91c1c", padding: "5px 12px", fontSize: "0.82rem", fontWeight: 600 }}>
                  − {word}
                </span>
              ))}
            </div>
          </section>

          {/* APPROVAL */}
          <section style={{ background: "white", borderRadius: 16, border: "2px solid #fdba74", padding: 22 }}>
            <h2 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 800 }}>Campaign Approval &amp; Export</h2>
            <p style={{ margin: "4px 0 0", fontSize: "0.82rem", color: "#64748b" }}>Review and export your approved campaign draft.</p>

            <div style={{ background: "#fff7ed", borderRadius: 12, padding: 16, marginTop: 14, fontSize: "0.88rem", lineHeight: 1.6 }}>
              <div style={{ fontWeight: 800, color: "#0f172a" }}>{campaign.name}</div>
              <div>{campaign.city} · {campaign.locality}</div>
              <div>Daily Budget: ₹{campaign.dailyBudget.toLocaleString("en-IN")} · 30-Day Budget: ₹{(campaign.dailyBudget * 30).toLocaleString("en-IN")} · Est. Monthly Clicks: {(campaign.estimatedMonthlyClicks || 0).toLocaleString("en-IN")}</div>
            </div>

            <label style={{ display: "flex", gap: 10, alignItems: "flex-start", marginTop: 16, fontSize: "0.86rem", cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={approved}
                onChange={(e) => setApproved(e.target.checked)}
                style={{ marginTop: 3, accentColor: "#f97316" }}
              />
              <span>I have reviewed the proposed keywords, advertisements, landing page URL, targeting, and budget.</span>
            </label>

            <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 16 }}>
              <a
                href={approved ? "https://ads.google.com/aw/billing/summary" : undefined}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => {
                  if (!approved) {
                    e.preventDefault();
                    alert("Please tick the review checkbox above first.");
                  }
                }}
                style={{
                  borderRadius: 10,
                  background: approved ? "linear-gradient(135deg, #16a34a, #15803d)" : "#86efac",
                  color: "white",
                  padding: "11px 20px",
                  fontWeight: 800,
                  fontSize: "0.88rem",
                  textDecoration: "none",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  cursor: approved ? "pointer" : "not-allowed",
                  boxShadow: approved ? "0 4px 12px rgba(22, 163, 74, 0.25)" : "none",
                }}
              >
                💳 Pay to Google Ads (Billing) ↗
              </a>
              <a
                href={approved ? "https://ads.google.com/aw/campaigns/new" : undefined}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => {
                  if (!approved) {
                    e.preventDefault();
                    alert("Please tick the review checkbox above first.");
                  } else {
                    copyKeywords();
                  }
                }}
                style={{
                  borderRadius: 10,
                  background: approved ? "#2563eb" : "#93c5fd",
                  color: "white",
                  padding: "11px 20px",
                  fontWeight: 800,
                  fontSize: "0.88rem",
                  textDecoration: "none",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  cursor: approved ? "pointer" : "not-allowed",
                }}
              >
                🚀 Launch in Google Ads (Copies Keywords) ↗
              </a>
              <button
                type="button"
                disabled={!approved}
                onClick={copyFullCampaignSetup}
                style={{
                  borderRadius: 10,
                  background: approved ? "#0f172a" : "#94a3b8",
                  color: "white",
                  border: "none",
                  padding: "11px 18px",
                  fontWeight: 800,
                  fontSize: "0.88rem",
                  cursor: approved ? "pointer" : "not-allowed",
                }}
              >
                📋 Copy Full Setup
              </button>
              <button
                type="button"
                disabled={!approved}
                onClick={downloadGoogleAdsCsv}
                style={{
                  borderRadius: 10,
                  background: approved ? "#f97316" : "#fdba74",
                  color: "white",
                  border: "none",
                  padding: "11px 18px",
                  fontWeight: 800,
                  fontSize: "0.88rem",
                  cursor: approved ? "pointer" : "not-allowed",
                }}
              >
                ⬇ Export Google Ads CSV
              </button>
              <button
                type="button"
                disabled={!approved}
                onClick={downloadCampaign}
                style={{
                  borderRadius: 10,
                  background: "white",
                  color: "#0f172a",
                  border: "1px solid #cbd5e1",
                  padding: "11px 16px",
                  fontWeight: 700,
                  fontSize: "0.88rem",
                  cursor: approved ? "pointer" : "not-allowed",
                }}
              >
                ⬇ JSON Draft
              </button>
              <button
                type="button"
                onClick={() => {
                  setCampaign(null);
                  setApproved(false);
                }}
                style={{
                  borderRadius: 10,
                  background: "white",
                  color: "#64748b",
                  border: "1px solid #e2e8f0",
                  padding: "11px 16px",
                  fontWeight: 700,
                  fontSize: "0.88rem",
                  cursor: "pointer",
                }}
              >
                Discard Draft
              </button>
            </div>
            <p style={{ margin: "12px 0 0", fontSize: "0.78rem", color: "#64748b" }}>
              Tip: Click <strong>💳 Pay to Google Ads (Billing)</strong> to add funds via UPI, NetBanking, or Card in your Google Ads account, then click <strong>🚀 Launch in Google Ads</strong> or import the CSV into Google Ads Editor.
            </p>
          </section>
        </>
      )}
    </div>
  );
}
