"use client";

import React, { useState } from "react";
import Link from "next/link";
import { getPropertyTypeConfig } from "@/lib/propertyTypes";

export default function HotelPartnerRegistration() {
  const [step, setStep] = useState(1);
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [uploadingFiles, setUploadingFiles] = useState(false);

  const [form, setForm] = useState({
    propertyType: "Hotel",
    hotelName: "",
    email: "",
    phone: "",
    category: "",
    address: "",
    city: "",
    state: "",
    pincode: "",
    rooms: "",
    amenities: "",
    gst: "",
    pan: "",
    bank: "",
    account: "",
    ifsc: "",
    photoUrls: [] as string[],
    documentUrls: [] as string[],
  });

  const typeCfg = getPropertyTypeConfig(form.propertyType);

  const update = (field: string, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  async function handleFileUpload(
    e: React.ChangeEvent<HTMLInputElement>,
    targetField: "photoUrls" | "documentUrls"
  ) {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    setUploadingFiles(true);
    try {
      const formData = new FormData();
      files.forEach((f) => formData.append("files", f));
      const res = await fetch("/api/upload", { method: "POST", body: formData });
      const data = await res.json();
      const urls: string[] = data.urls || (data.url ? [data.url] : []);
      if (urls.length > 0) {
        setForm((prev) => ({ ...prev, [targetField]: [...prev[targetField], ...urls] }));
      }
    } catch (err) {
      console.error("File upload error:", err);
    } finally {
      setUploadingFiles(false);
      e.target.value = "";
    }
  }

  const next = () => setStep((s) => Math.min(s + 1, 4));
  const back = () => setStep((s) => Math.max(s - 1, 1));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setSubmitError("");
    try {
      const res = await fetch("/api/partner/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to submit registration");
      }
      setSubmitted(true);
    } catch (err: any) {
      setSubmitError(err?.message || "Failed to submit registration. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const steps = [
    "Business Details",
    "Property Information",
    "Documents",
    "Review & Submit",
  ];

  if (submitted) {
    return (
      <main className="success">
        <div className="success-card">
          <div className="success-icon">✓</div>
          <h1>Thank You, Partner!</h1>
          <p>
            Your {typeCfg.label.toLowerCase()} registration has been submitted to StayBuddy.
            Our onboarding team will verify your details and get back to you shortly.
          </p>
          <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
            <button onClick={() => {
              setSubmitted(false);
              setStep(1);
            }}>
              Back to Registration
            </button>
            <Link href="/partner/login" className="login-btn">
              Partner Login →
            </Link>
          </div>
        </div>
        <style jsx>{`
          .success {
            min-height: 100vh;
            display: grid;
            place-items: center;
            background: #fff5ed;
            font-family: Arial, sans-serif;
            padding: 20px;
          }
          .success-card {
            background: white;
            padding: 50px;
            border-radius: 24px;
            text-align: center;
            max-width: 470px;
            box-shadow: 0 15px 50px #172b4915;
          }
          .success-icon {
            background: #fff0e5;
            color: #ff710d;
            width: 70px;
            height: 70px;
            border-radius: 50%;
            display: grid;
            place-items: center;
            margin: 0 auto 16px;
            font-size: 35px;
          }
          button, .login-btn {
            background: #ff710d;
            color: white;
            border: 0;
            padding: 14px 22px;
            border-radius: 10px;
            cursor: pointer;
            font-weight: bold;
            text-decoration: none;
            font-size: 14px;
          }
          .login-btn {
            background: #102448;
          }
        `}</style>
      </main>
    );
  }

  return (
    <main className="page">
      <div className="overlay" />

      <header className="header">
        <Link href="/" className="logo">
          <span className="logo-icon">✈</span>
          Stay<span>Buddy</span>
        </Link>
        <div className="partner">PARTNER EXTRANET</div>
        <Link href="/partner/login" className="login">
          Already a Partner? Login →
        </Link>
      </header>

      <section className="content">
        <div className="hero">
          <div className="tag">▣ HOTEL PARTNER ONBOARDING</div>

          <h1>
            Welcome to <span>StayBuddy</span>
            <br />
            Grow Your {typeCfg.label} Business
          </h1>

          <p className="description">
            Reach more travellers, increase your occupancy
            and grow with India&apos;s trusted travel platform.
          </p>

          <div className="benefits">
            <div><b>↗</b><section><strong>Get More Bookings</strong><small>Reach a wider customer base</small></section></div>
            <div><b>♧</b><section><strong>Grow Your Business</strong><small>Partner with a trusted brand</small></section></div>
            <div><b>♢</b><section><strong>Secure &amp; Reliable</strong><small>Transparent and hassle-free</small></section></div>
          </div>

          <div className="tagline">
            Together, we travel further.
          </div>
        </div>

        <div className="form-card">
          <div className="progress">
            {steps.map((item, index) => (
              <div className="progress-item" key={item}>
                <div className={`circle ${step >= index + 1 ? "active" : ""}`}>
                  {index + 1}
                </div>
                <small>{item}</small>
              </div>
            ))}
          </div>

          <form onSubmit={submit}>
            {step === 1 && (
              <>
                <h2>{typeCfg.label} Partner Registration</h2>
                <p className="sub">Let&apos;s get started with your business details.</p>

                <label>Property Type *</label>
                <div className="type-grid">
                  {[
                    { type: "Hotel", icon: "🏨" },
                    { type: "Resort", icon: "🏖️" },
                    { type: "Villa", icon: "🏡" },
                    { type: "Homestay", icon: "🏠" },
                    { type: "Serviced Apartment", icon: "🏢" },
                    { type: "Hostel / Backpacker", icon: "🛏️" },
                  ].map((pt) => (
                    <button
                      type="button"
                      key={pt.type}
                      className={`type-pill ${form.propertyType === pt.type ? "selected" : ""}`}
                      onClick={() => update("propertyType", pt.type)}
                    >
                      <span>{pt.icon}</span>
                      <span>{pt.type}</span>
                    </button>
                  ))}
                </div>

                <label>{typeCfg.nameLabel} *</label>
                <input required value={form.hotelName}
                  onChange={e => update("hotelName", e.target.value)}
                  placeholder={typeCfg.namePlaceholder} />

                <label>Official Email Address *</label>
                <input required type="email" value={form.email}
                  onChange={e => update("email", e.target.value)}
                  placeholder="partner@example.com" />

                <label>Contact Number *</label>
                <input required type="tel" value={form.phone}
                  onChange={e => update("phone", e.target.value)}
                  placeholder="+91 Enter mobile number" />

                <label>{typeCfg.label} Category *</label>
                <select required value={form.category}
                  onChange={e => update("category", e.target.value)}>
                  <option value="">Select category</option>
                  <option>1 Star</option>
                  <option>2 Star</option>
                  <option>3 Star</option>
                  <option>4 Star</option>
                  <option>5 Star</option>
                  <option>Luxury / Boutique</option>
                </select>
              </>
            )}

            {step === 2 && (
              <>
                <h2>Property Information</h2>
                <p className="sub">Tell us more about your {typeCfg.label.toLowerCase()}.</p>

                <label>Full Property Address *</label>
                <textarea required value={form.address}
                  onChange={e => update("address", e.target.value)}
                  placeholder={`Enter complete ${typeCfg.label.toLowerCase()} address`} />

                <div className="two">
                  <div>
                    <label>City *</label>
                    <input required value={form.city}
                      onChange={e => update("city", e.target.value)}
                      placeholder="City" />
                  </div>
                  <div>
                    <label>State *</label>
                    <input required value={form.state}
                      onChange={e => update("state", e.target.value)}
                      placeholder="State" />
                  </div>
                </div>

                <label>PIN Code *</label>
                <input required value={form.pincode}
                  onChange={e => update("pincode", e.target.value)}
                  placeholder="PIN code" />

                <label>{typeCfg.unitsLabel} *</label>
                <input required type="number" min="1"
                  value={form.rooms}
                  onChange={e => update("rooms", e.target.value)}
                  placeholder={typeCfg.unitsPlaceholder} />

                <label>Facilities &amp; Amenities</label>
                <textarea value={form.amenities}
                  onChange={e => update("amenities", e.target.value)}
                  placeholder={typeCfg.amenities.slice(0, 6).join(", ") + "..."} />

                <label>{typeCfg.label} Photos {form.photoUrls.length > 0 ? `(${form.photoUrls.length} uploaded)` : ""}</label>
                <input type="file" accept="image/*" multiple disabled={uploadingFiles} onChange={(e) => handleFileUpload(e, "photoUrls")} />
              </>
            )}

            {step === 3 && (
              <>
                <h2>Business Documents</h2>
                <p className="sub">Provide your business and banking details.</p>

                <label>GST Number</label>
                <input value={form.gst}
                  onChange={e => update("gst", e.target.value)}
                  placeholder="Enter GSTIN" />

                <label>PAN Number *</label>
                <input required value={form.pan}
                  onChange={e => update("pan", e.target.value)}
                  placeholder="Enter PAN number" />

                <label>Bank Account Holder Name *</label>
                <input required value={form.bank}
                  onChange={e => update("bank", e.target.value)}
                  placeholder="Account holder name" />

                <label>Bank Account Number *</label>
                <input required value={form.account}
                  onChange={e => update("account", e.target.value)}
                  placeholder="Account number" />

                <label>IFSC Code *</label>
                <input required value={form.ifsc}
                  onChange={e => update("ifsc", e.target.value)}
                  placeholder="Bank IFSC code" />

                <label>PAN / GST / Property Documents {form.documentUrls.length > 0 ? `(${form.documentUrls.length} uploaded)` : ""}</label>
                <input type="file" multiple accept=".pdf,.jpg,.jpeg,.png" disabled={uploadingFiles} onChange={(e) => handleFileUpload(e, "documentUrls")} />

                <p className="note">
                  Documents must be verified by StayBuddy before approval.
                </p>
              </>
            )}

            {step === 4 && (
              <>
                <h2>Review Your Registration</h2>
                <p className="sub">Please check your details before submitting.</p>

                {[
                  ["Property Type", `${typeCfg.icon} ${form.propertyType}`],
                  [typeCfg.nameLabel, form.hotelName],
                  ["Email", form.email],
                  ["Phone", form.phone],
                  ["Category", form.category],
                  ["Address", form.address],
                  ["City", form.city],
                  ["State", form.state],
                  ["PIN Code", form.pincode],
                  [typeCfg.unitsLabel, form.rooms],
                  ["Amenities", form.amenities],
                  ["GST", form.gst],
                  ["PAN", form.pan],
                  ["Bank Account Holder", form.bank],
                  ["Account Number", form.account],
                  ["IFSC", form.ifsc],
                ].map(([label, value]) => (
                  <div className="review-row" key={label}>
                    <span>{label}</span>
                    <strong>{value || "Not provided"}</strong>
                  </div>
                ))}

                {submitError && <div className="error-box">{submitError}</div>}

                <p className="note">
                  By submitting, you agree to let StayBuddy verify
                  the information provided.
                </p>
              </>
            )}

            <div className="actions">
              {step > 1 && (
                <button type="button" className="back" onClick={back}>
                  ← Back
                </button>
              )}

              {step < 4 ? (
                <button type="button" className="continue" onClick={next}>
                  Continue →
                </button>
              ) : (
                <button type="submit" className="continue" disabled={submitting || uploadingFiles}>
                  {submitting ? "Submitting..." : "Submit Registration →"}
                </button>
              )}
            </div>

            <div className="secure">🔒 Your information is safe with us</div>
          </form>
        </div>
      </section>

      <style jsx>{`
        * { box-sizing: border-box; }
        .page {
          min-height: 100vh;
          position: relative;
          font-family: Arial, sans-serif;
          color: white;
          background:
            linear-gradient(90deg, rgba(8,28,62,.92), rgba(8,28,62,.55) 48%, rgba(8,28,62,.2)),
            url("https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=2200&q=90")
            center / cover fixed;
          padding: 25px 4%;
          overflow: hidden;
        }
        .overlay {
          position: absolute;
          inset: 0;
          background: linear-gradient(0deg, rgba(5,20,45,.2), transparent);
          pointer-events: none;
        }
        .header {
          position: relative;
          z-index: 1;
          display: flex;
          align-items: center;
          gap: 25px;
          max-width: 1500px;
          margin: auto;
        }
        .header :global(.logo) {
          color: white;
          text-decoration: none;
          font-size: 29px;
          font-weight: 800;
          white-space: nowrap;
        }
        .header :global(.logo) span:not(.logo-icon) { color: #ff790d; }
        .logo-icon {
          color: white;
          background: #ff790d;
          border-radius: 50%;
          padding: 9px;
          margin-right: 8px;
        }
        .partner {
          border-left: 1px solid #ffffff70;
          padding-left: 25px;
          font-size: 16px;
        }
        .header :global(.login) {
          margin-left: auto;
          color: white;
          border: 1px solid #ffffff80;
          border-radius: 30px;
          padding: 12px 20px;
          text-decoration: none;
          font-size: 13px;
        }
        .content {
          position: relative;
          z-index: 1;
          max-width: 1500px;
          margin: 65px auto 25px;
          display: grid;
          grid-template-columns: 1.05fr .95fr;
          align-items: center;
          gap: 45px;
        }
        .hero { padding: 15px 0; }
        .tag {
          display: inline-block;
          padding: 12px 17px;
          border: 1px solid #ffffff70;
          background: #ffffff20;
          border-radius: 25px;
          font-size: 13px;
          margin-bottom: 20px;
        }
        h1 {
          font-size: clamp(35px, 4vw, 60px);
          line-height: 1.12;
          margin: 0 0 20px;
          letter-spacing: -2px;
        }
        h1 span { color: #ff831b; }
        .description {
          font-size: 18px;
          line-height: 1.6;
          max-width: 530px;
          color: #edf2ff;
        }
        .benefits {
          display: grid;
          gap: 22px;
          margin-top: 55px;
        }
        .benefits > div {
          display: flex;
          align-items: center;
          gap: 17px;
        }
        .benefits b {
          width: 53px;
          height: 53px;
          display: grid;
          place-items: center;
          border-radius: 50%;
          background: #ff831b;
          font-size: 24px;
          box-shadow: 0 4px 20px #ff831b70;
        }
        .benefits section { display: grid; gap: 5px; }
        .benefits strong { font-size: 16px; }
        .benefits small { color: #e5eafa; }
        .tagline {
          margin-top: 65px;
          font-size: 25px;
          font-style: italic;
          color: #fff0d9;
        }
        .form-card {
          background: rgba(255,255,255,.97);
          color: #102448;
          padding: 35px;
          border-radius: 24px;
          box-shadow: 0 20px 70px #0005;
          animation: enter .8s ease both;
        }
        @keyframes enter {
          from { opacity: 0; transform: translateY(25px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .progress {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 8px;
          margin-bottom: 35px;
        }
        .progress-item {
          text-align: center;
          display: grid;
          justify-items: center;
          gap: 9px;
        }
        .circle {
          width: 40px;
          height: 40px;
          border-radius: 50%;
          background: #e8eaf0;
          display: grid;
          place-items: center;
          color: #52617d;
          font-weight: bold;
        }
        .circle.active {
          color: white;
          background: #ff790d;
          box-shadow: 0 4px 15px #ff790d60;
        }
        .progress-item small {
          font-size: 11px;
          color: #5b6880;
        }
        h2 { font-size: 29px; margin: 0 0 8px; }
        .sub { color: #69758a; margin-bottom: 20px; font-size: 14px; }
        .type-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 8px;
          margin-bottom: 8px;
        }
        .type-pill {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          padding: 10px 8px;
          border-radius: 10px;
          border: 1.5px solid #dce0e8;
          background: #fff;
          color: #172744;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
        }
        .type-pill.selected {
          border-color: #ff790d;
          background: #fff5ed;
          color: #c2410c;
        }
        label {
          display: block;
          font-size: 13px;
          font-weight: 700;
          margin: 15px 0 7px;
        }
        input, select, textarea {
          width: 100%;
          padding: 14px;
          border: 1px solid #dce0e8;
          background: #fff;
          border-radius: 10px;
          color: #172744;
          font: inherit;
          font-size: 14px;
          outline: none;
        }
        input:focus, select:focus, textarea:focus {
          border-color: #ff790d;
          box-shadow: 0 0 0 3px #ff790d18;
        }
        textarea { min-height: 85px; resize: vertical; }
        input[type=file] { font-size: 12px; }
        .two { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
        .actions {
          display: flex;
          gap: 12px;
          margin-top: 28px;
        }
        button {
          padding: 15px 20px;
          border: none;
          border-radius: 11px;
          cursor: pointer;
          font-weight: bold;
          font-size: 15px;
        }
        .continue {
          flex: 1;
          color: white;
          background: linear-gradient(100deg,#ff8b16,#ff5c00);
          box-shadow: 0 6px 16px #ff790d40;
        }
        .continue:hover { filter: brightness(1.06); transform: translateY(-1px); }
        .continue:disabled { opacity: 0.6; cursor: not-allowed; }
        .back { background: #edf0f5; color: #263751; }
        .secure {
          text-align: center;
          margin-top: 22px;
          color: #74839b;
          font-size: 12px;
        }
        .note {
          background: #fff4e9;
          color: #9a591e;
          border-radius: 9px;
          padding: 12px;
          font-size: 12px;
          line-height: 1.5;
          margin-top: 18px;
        }
        .error-box {
          background: #fef2f2;
          color: #b91c1c;
          border: 1px solid #fecaca;
          border-radius: 9px;
          padding: 10px 12px;
          font-size: 13px;
          font-weight: 600;
          margin-top: 14px;
        }
        .review-row {
          display: flex;
          justify-content: space-between;
          gap: 12px;
          padding: 10px 0;
          border-bottom: 1px solid #edf0f4;
          font-size: 12px;
        }
        .review-row span { color: #78849a; }
        .review-row strong {
          max-width: 60%;
          text-align: right;
          overflow-wrap: anywhere;
        }
        @media(max-width: 900px) {
          .content { grid-template-columns: 1fr; margin-top: 40px; }
          .hero { padding: 15px; }
          .benefits { margin-top: 30px; }
          .tagline { margin-top: 30px; }
          .form-card { max-width: 650px; width: 100%; margin: auto; }
        }
        @media(max-width: 550px) {
          .header { flex-wrap: wrap; gap: 12px; }
          .header :global(.logo) { font-size: 23px; }
          .partner { font-size: 12px; padding-left: 12px; }
          .header :global(.login) { font-size: 11px; padding: 9px 12px; }
          .content { gap: 20px; }
          h1 { font-size: 36px; }
          .form-card { padding: 22px 16px; }
          h2 { font-size: 23px; }
          .type-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
          .progress-item small { font-size: 9px; }
          .circle { width: 34px; height: 34px; }
        }
      `}</style>
    </main>
  );
}
