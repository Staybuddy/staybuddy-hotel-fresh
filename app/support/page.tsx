"use client";

import React, { useState } from "react";

type Message = {
  sender: "bot" | "user";
  text: string;
};

const categories = [
  "Booking enquiry",
  "Cancellation request",
  "Refund status",
  "Payment issue",
  "Hotel complaint",
  "General enquiry",
];

export default function CustomerSupport() {
  const [category, setCategory] = useState("General enquiry");
  const [message, setMessage] = useState("");
  const [bookingId, setBookingId] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);

  const [messages, setMessages] = useState<Message[]>([
    {
      sender: "bot",
      text: "Hello! Welcome to StayBuddy. I'm Hey Buddy, your customer support assistant. How can I help you today?",
    },
  ]);

  async function sendMessage(e: React.FormEvent) {
    e.preventDefault();

    if (!bookingId.trim()) {
      setMessages((prev) => [
        ...prev,
        {
          sender: "bot",
          text: "Please enter your Booking ID first so we can assist you.",
        },
      ]);
      return;
    }

    if (!message.trim()) return;

    const userMessage = message.trim();

    setMessages((prev) => [
      ...prev,
      { sender: "user", text: userMessage },
    ]);

    setMessage("");
    setLoading(true);

    try {
      const response = await fetch("/api/support/tickets", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          category,
          message: userMessage,
          bookingId: bookingId.trim(),
          customerName: name,
          customerEmail: email,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Request failed");
      }

      setMessages((prev) => [
        ...prev,
        {
          sender: "bot",
          text: data.reply,
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          sender: "bot",
          text: "We couldn't submit your request right now. Please call StayBuddy support at 9989099436.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="support-page">
      <div className="support-container">

        <header className="support-header">
          <div className="logo">STAY<span>BUDDY</span></div>
          <p>Customer Support Centre</p>
          <h1>How can we help you?</h1>
          <p>
            Your travel support partner. We are here to assist you.
          </p>
        </header>

        <section className="chat-card">

          <div className="chat-header">
            <div className="bot-avatar">SB</div>
            <div>
              <h2>Hey Buddy</h2>
              <p>StayBuddy AI Customer Support</p>
            </div>
            <span className="online">● Online</span>
          </div>

          <div className="customer-details">
            <input
              placeholder="Your name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />

            <input
              placeholder="Email address"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />

            <input
              placeholder="Booking ID * (Required)"
              value={bookingId}
              onChange={(e) => setBookingId(e.target.value)}
              required
            />
          </div>

          <div className="category-section">
            <label>Choose your issue</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              {categories.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </div>

          <div className="chat-messages">
            {messages.map((item, index) => (
              <div
                key={index}
                className={`message ${item.sender}`}
              >
                {item.text}
              </div>
            ))}

            {loading && (
              <div className="message bot">
                Hey Buddy is processing your request...
              </div>
            )}
          </div>

          <form className="chat-input" onSubmit={sendMessage}>
            <input
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Type your issue here..."
              maxLength={2000}
              required
            />

            <button type="submit" disabled={loading}>
              {loading ? "..." : "Send"}
            </button>
          </form>

          <div className="support-footer">
            Need immediate assistance?
            <a href="tel:+919989099436">
              Call StayBuddy: 9989099436
            </a>
          </div>

        </section>

        <p className="bottom-text">
          STAYBUDDY | Smooth Check-In | Better Price | Trusted Stays
        </p>

      </div>

      <style jsx>{`
        * {
          box-sizing: border-box;
        }

        .support-page {
          min-height: 100vh;
          background: #fff8f2;
          padding: 35px 16px;
          font-family: Arial, sans-serif;
        }

        .support-container {
          max-width: 650px;
          margin: auto;
        }

        .support-header {
          text-align: center;
          margin-bottom: 28px;
        }

        .logo {
          font-size: 29px;
          font-weight: 900;
          color: #e9782d;
          letter-spacing: 1px;
        }

        .logo span {
          color: #263b52;
        }

        .support-header h1 {
          color: #263b52;
          font-size: 30px;
          margin: 15px 0 8px;
        }

        .support-header p {
          color: #777;
        }

        .chat-card {
          background: white;
          border-radius: 18px;
          overflow: hidden;
          border: 1px solid #f2d8c5;
          box-shadow: 0 8px 30px #d98b5730;
        }

        .chat-header {
          display: flex;
          align-items: center;
          gap: 13px;
          padding: 19px;
          background: #e9782d;
          color: white;
        }

        .bot-avatar {
          width: 43px;
          height: 43px;
          border-radius: 50%;
          background: white;
          color: #e9782d;
          display: grid;
          place-items: center;
          font-weight: bold;
        }

        .chat-header h2 {
          margin: 0;
        }

        .chat-header p {
          margin: 5px 0 0;
          font-size: 12px;
        }

        .online {
          margin-left: auto;
          font-size: 12px;
        }

        .customer-details,
        .category-section {
          padding: 12px 16px 0;
          display: grid;
          gap: 9px;
        }

        input, select {
          width: 100%;
          padding: 12px;
          border: 1px solid #e5ddd7;
          border-radius: 9px;
          font-size: 14px;
          outline-color: #e9782d;
          background: white;
        }

        .category-section label {
          font-size: 13px;
          font-weight: bold;
          color: #555;
        }

        .chat-messages {
          height: 270px;
          overflow-y: auto;
          padding: 15px;
          background: #fffcf9;
          margin-top: 15px;
        }

        .message {
          padding: 12px 14px;
          border-radius: 13px;
          margin-bottom: 12px;
          max-width: 85%;
          font-size: 14px;
          line-height: 1.5;
          white-space: pre-wrap;
        }

        .message.bot {
          background: #f4eee9;
          color: #333;
        }

        .message.user {
          background: #ffe1cc;
          color: #333;
          margin-left: auto;
        }

        .chat-input {
          display: flex;
          gap: 8px;
          padding: 14px;
        }

        .chat-input button {
          border: 0;
          background: #e9782d;
          color: white;
          border-radius: 9px;
          padding: 0 22px;
          font-weight: bold;
          cursor: pointer;
        }

        .chat-input button:disabled {
          opacity: 0.6;
        }

        .support-footer {
          text-align: center;
          padding: 17px;
          border-top: 1px solid #eee;
          color: #777;
          font-size: 13px;
        }

        .support-footer a {
          display: block;
          color: #d96925;
          font-size: 17px;
          font-weight: bold;
          margin-top: 7px;
          text-decoration: none;
        }

        .bottom-text {
          text-align: center;
          font-size: 12px;
          color: #999;
          margin-top: 25px;
        }

        @media(max-width:480px) {
          .support-header h1 {
            font-size: 24px;
          }

          .chat-messages {
            height: 250px;
          }
        }
      `}</style>
    </main>
  );
}
