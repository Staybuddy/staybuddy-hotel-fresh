import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';

export const dynamic = 'force-dynamic';

function buildAutoReply(category: string, ticketId: string, bookingId: string, customerName: string): string {
  const greeting = customerName ? `Hi ${customerName}, thank` : 'Thank';
  const bookingNote = bookingId ? ` for Booking ID ${bookingId}` : '';

  switch (category) {
    case 'Cancellation request':
      return `${greeting} you for reaching out. Your cancellation request${bookingNote} has been logged under Ticket #${ticketId}. Our team will review the property's cancellation policy and update you shortly. For urgent cancellations, call 9989099436.`;
    case 'Refund status':
      return `${greeting} you for checking in. Your refund status enquiry${bookingNote} is recorded under Ticket #${ticketId}. Refunds are typically processed within 5–7 business days after cancellation confirmation. Call 9989099436 if you need an immediate update.`;
    case 'Payment issue':
      return `${greeting} you for reporting this. Your payment issue${bookingNote} has been escalated under Ticket #${ticketId}. If an amount was debited without confirmation, it will be verified and reconciled promptly. For urgent help, call 9989099436.`;
    case 'Hotel complaint':
      return `${greeting} you for bringing this to our attention. We apologize for the inconvenience${bookingNote}. Your concern is logged as priority Ticket #${ticketId}, and our partner escalation team will contact you shortly. Need immediate help? Call 9989099436.`;
    case 'Booking enquiry':
      return `${greeting} you for your booking enquiry${bookingNote}! Ticket #${ticketId} has been created, and a StayBuddy travel specialist will assist you shortly. You can also reach us directly at 9989099436.`;
    default:
      return `${greeting} you for contacting StayBuddy Support! Your request${bookingNote} has been received under Ticket #${ticketId}. Our team will get back to you shortly. For immediate assistance, call 9989099436.`;
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const category = typeof body.category === 'string' && body.category.trim() ? body.category.trim() : 'General enquiry';
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    const bookingId = typeof body.bookingId === 'string' ? body.bookingId.trim() : '';
    const customerName = typeof body.customerName === 'string' ? body.customerName.trim() : '';
    const customerEmail = typeof body.customerEmail === 'string' ? body.customerEmail.trim().toLowerCase() : '';
    const hotelName = typeof body.hotelName === 'string' ? body.hotelName.trim() : '';
    const hotelOwnerName = typeof body.hotelOwnerName === 'string' ? body.hotelOwnerName.trim() : '';
    const hotelOwnerPhone = typeof body.hotelOwnerPhone === 'string' ? body.hotelOwnerPhone.trim() : '';

    if (!bookingId) {
      return NextResponse.json({ error: 'Booking ID is required.' }, { status: 400 });
    }

    if (!message) {
      return NextResponse.json({ error: 'Please enter your message.' }, { status: 400 });
    }

    if (message.length > 2000) {
      return NextResponse.json({ error: 'Message cannot exceed 2000 characters.' }, { status: 400 });
    }

    const docRef = db.collection('support_tickets').doc();
    const ticketId = `SB-${docRef.id.slice(0, 6).toUpperCase()}`;

    await docRef.set({
      _id: docRef.id,
      ticketId,
      category,
      message,
      bookingId,
      customerName: customerName || null,
      customerEmail: customerEmail || null,
      hotelName: hotelName || null,
      hotelOwnerName: hotelOwnerName || null,
      hotelOwnerPhone: hotelOwnerPhone || null,
      status: 'open',
      createdAt: new Date().toISOString(),
    });

    const reply = buildAutoReply(category, ticketId, bookingId, customerName);

    return NextResponse.json({ success: true, ticketId, reply }, { status: 201 });
  } catch (error: any) {
    console.error('Support ticket POST error:', error);
    return NextResponse.json({ error: error?.message || 'Failed to submit support ticket' }, { status: 500 });
  }
}

export async function GET() {
  try {
    const snap = await db.collection('support_tickets').orderBy('createdAt', 'desc').limit(100).get();
    const tickets = snap.docs.map((doc) => ({ _id: doc.id, ...doc.data() }));
    return NextResponse.json({ tickets }, {
      headers: {
        'Cache-Control': 'no-cache, no-store, max-age=0, must-revalidate',
        'Pragma': 'no-cache',
      },
    });
  } catch (error: any) {
    console.error('Support ticket GET error:', error);
    return NextResponse.json({ error: error?.message || 'Failed to fetch support tickets' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const body = await request.json();
    const id = typeof body.id === 'string' ? body.id.trim() : '';
    const status = typeof body.status === 'string' ? body.status.trim() : '';
    const allowedStatuses = new Set(['open', 'in_progress', 'resolved', 'closed']);

    if (!id) {
      return NextResponse.json({ error: 'Ticket ID is required.' }, { status: 400 });
    }
    if (!allowedStatuses.has(status)) {
      return NextResponse.json({ error: 'Invalid ticket status.' }, { status: 400 });
    }

    const docRef = db.collection('support_tickets').doc(id);
    const snap = await docRef.get();
    if (!snap.exists) {
      return NextResponse.json({ error: 'Ticket not found.' }, { status: 404 });
    }

    await docRef.update({
      status,
      updatedAt: new Date().toISOString(),
    });

    const updated = await docRef.get();
    return NextResponse.json({ success: true, ticket: { _id: updated.id, ...updated.data() } });
  } catch (error: any) {
    console.error('Support ticket PATCH error:', error);
    return NextResponse.json({ error: error?.message || 'Failed to update ticket status' }, { status: 500 });
  }
}
