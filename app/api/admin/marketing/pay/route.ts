import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { getRazorpayClient } from '@/lib/razorpay';
import { db } from '@/lib/firebaseAdmin';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const snap = await db.collection('marketing_campaigns').orderBy('createdAt', 'desc').limit(20).get();
    const campaigns = snap.docs.map((d) => ({ _id: d.id, ...d.data() }));
    return NextResponse.json({ campaigns });
  } catch (error: any) {
    console.error('Marketing campaigns GET error:', error);
    return NextResponse.json({ campaigns: [] });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { action, campaignId, amount, razorpay_order_id, razorpay_payment_id, razorpay_signature, paymentMethod } = body;

    if (!campaignId) {
      return NextResponse.json({ error: 'campaignId is required' }, { status: 400 });
    }

    const docRef = db.collection('marketing_campaigns').doc(String(campaignId));
    const snap = await docRef.get();
    if (!snap.exists) {
      return NextResponse.json({ error: 'Campaign not found' }, { status: 404 });
    }
    const campData = snap.data() || {};

    if (action === 'verify') {
      const secret = process.env.RAZORPAY_KEY_SECRET || '';
      if (secret && razorpay_order_id && razorpay_payment_id && razorpay_signature) {
        const expected = crypto
          .createHmac('sha256', secret)
          .update(`${razorpay_order_id}|${razorpay_payment_id}`)
          .digest('hex');
        if (expected !== razorpay_signature) {
          return NextResponse.json({ error: 'Payment signature verification failed' }, { status: 400 });
        }
      }

      await docRef.update({
        paymentStatus: 'paid',
        status: 'Active / Paid',
        razorpayOrderId: razorpay_order_id || null,
        razorpayPaymentId: razorpay_payment_id || null,
        paidAt: new Date().toISOString(),
      });

      const updated = await docRef.get();
      return NextResponse.json({ success: true, campaign: { _id: updated.id, ...updated.data() } });
    }

    if (action === 'mark_google_paid') {
      await docRef.update({
        paymentStatus: 'paid_google',
        status: 'Active on Google Ads',
        paymentMethod: paymentMethod || 'Google Ads Billing',
        paidAt: new Date().toISOString(),
      });
      const updated = await docRef.get();
      return NextResponse.json({ success: true, campaign: { _id: updated.id, ...updated.data() } });
    }

    // Create Razorpay Order for Ad Budget Payment
    const payableRupees = Math.max(100, Number(amount) || Number(campData.totalBudget) || 3500);
    const razorpay = getRazorpayClient();
    const order = await razorpay.orders.create({
      amount: Math.round(payableRupees * 100),
      currency: 'INR',
      receipt: `sb_ads_${String(campaignId).slice(-10)}`,
      notes: {
        campaignId: String(campaignId),
        campaignName: String(campData.name || 'StayBuddy Growth Campaign'),
        city: String(campData.city || ''),
      },
    });

    await docRef.update({
      razorpayOrderId: order.id,
      payableAmount: payableRupees,
      updatedAt: new Date().toISOString(),
    });

    return NextResponse.json({
      success: true,
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      keyId: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY_ID || '',
    });
  } catch (error: any) {
    console.error('Marketing payment error:', error);
    return NextResponse.json({ error: error?.message || 'Failed to initiate campaign payment' }, { status: 500 });
  }
}
