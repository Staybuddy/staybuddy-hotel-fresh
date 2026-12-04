import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { getRazorpayClient } from '@/lib/razorpay';
import { db } from '@/lib/firebaseAdmin';
import {
  fetchGoogleAdsMetrics,
  isGoogleAdsConfiguredAsync,
  publishCampaignToGoogleAds,
  toggleGoogleAdsCampaignStatus,
} from '@/lib/googleAds';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const includeMetrics = request.nextUrl.searchParams.get('metrics') === '1';
    const [snap, googleAdsConfigured] = await Promise.all([
      db.collection('marketing_campaigns').orderBy('createdAt', 'desc').limit(20).get(),
      isGoogleAdsConfiguredAsync(),
    ]);
    const campaigns = snap.docs.map((d) => ({ _id: d.id, ...d.data() }));
    const liveMetrics = includeMetrics && googleAdsConfigured ? await fetchGoogleAdsMetrics() : null;
    return NextResponse.json({ campaigns, googleAdsConfigured, liveMetrics });
  } catch (error: any) {
    console.error('Marketing campaigns GET error:', error);
    return NextResponse.json({ campaigns: [], googleAdsConfigured: await isGoogleAdsConfiguredAsync() });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { action, campaignId, amount, razorpay_order_id, razorpay_payment_id, razorpay_signature, paymentMethod } = body;

    if (action === 'save_google_ads_config' || action === 'save_google_ads_partial') {
      const developerToken = String(body.developerToken || '').trim();
      const clientId = String(body.clientId || '').trim();
      const clientSecret = String(body.clientSecret || '').trim();
      const refreshToken = String(body.refreshToken || '').trim();
      const customerId = String(body.customerId || '').replace(/-/g, '').trim();
      const loginCustomerId = String(body.loginCustomerId || '').replace(/-/g, '').trim();

      if (!developerToken || !clientId || !clientSecret || !customerId) {
        return NextResponse.json({ error: 'Customer ID, Developer Token, Client ID, and Client Secret are required.' }, { status: 400 });
      }
      if (action === 'save_google_ads_config' && !refreshToken) {
        return NextResponse.json({ error: 'Refresh Token is required (or use 1-Click Sign in with Google).' }, { status: 400 });
      }

      const payload: Record<string, any> = {
        developerToken,
        clientId,
        clientSecret,
        customerId,
        loginCustomerId: loginCustomerId || null,
        updatedAt: new Date().toISOString(),
      };
      if (refreshToken) {
        payload.refreshToken = refreshToken;
      }

      await db.collection('admin_settings').doc('google_ads').set(payload, { merge: true });

      return NextResponse.json({ success: true, googleAdsConfigured: await isGoogleAdsConfiguredAsync() });
    }

    if (action === 'toggle_google_campaign') {
      const resourceName = String(body.resourceName || '').trim();
      const newStatus = body.status === 'PAUSED' ? 'PAUSED' : 'ENABLED';
      if (!resourceName) {
        return NextResponse.json({ error: 'resourceName is required' }, { status: 400 });
      }
      const res = await toggleGoogleAdsCampaignStatus(resourceName, newStatus);
      if (!res.ok) {
        return NextResponse.json({ error: res.error || 'Failed to update campaign status' }, { status: 500 });
      }
      return NextResponse.json({ success: true, status: newStatus });
    }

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

      // Attempt real Google Ads publishing right after payment verification
      const googleResult = await publishCampaignToGoogleAds({
        name: campData.name || 'StayBuddy Campaign',
        dailyBudgetRupees: Number(campData.dailyBudget) || 500,
        keywords: Array.isArray(campData.keywords) ? campData.keywords : [],
        negativeKeywords: Array.isArray(campData.negativeKeywords) ? campData.negativeKeywords : [],
        headlines: Array.isArray(campData.ads?.headlines) ? campData.ads.headlines : [],
        descriptions: Array.isArray(campData.ads?.descriptions) ? campData.ads.descriptions : [],
        finalUrl: campData.ads?.finalUrl || 'https://staybuddy.in/hotels',
        callPhone: campData.ads?.callExtension?.phone,
      });

      await docRef.update({
        paymentStatus: 'paid',
        status: googleResult.published ? 'Live on Google Ads' : 'Paid (Ready for Google Ads)',
        googleAdsPublished: googleResult.published,
        googleAdsCampaignResourceName: googleResult.campaignResourceName || null,
        googleAdsAdGroupResourceName: googleResult.adGroupResourceName || null,
        googleAdsSyncError: googleResult.error || null,
        razorpayOrderId: razorpay_order_id || null,
        razorpayPaymentId: razorpay_payment_id || null,
        paidAt: new Date().toISOString(),
      });

      const updated = await docRef.get();
      return NextResponse.json({
        success: true,
        campaign: { _id: updated.id, ...updated.data() },
        googleResult,
      });
    }

    if (action === 'publish_to_google') {
      const googleResult = await publishCampaignToGoogleAds({
        name: campData.name || 'StayBuddy Campaign',
        dailyBudgetRupees: Number(campData.dailyBudget) || 500,
        keywords: Array.isArray(campData.keywords) ? campData.keywords : [],
        negativeKeywords: Array.isArray(campData.negativeKeywords) ? campData.negativeKeywords : [],
        headlines: Array.isArray(campData.ads?.headlines) ? campData.ads.headlines : [],
        descriptions: Array.isArray(campData.ads?.descriptions) ? campData.ads.descriptions : [],
        finalUrl: campData.ads?.finalUrl || 'https://staybuddy.in/hotels',
        callPhone: campData.ads?.callExtension?.phone,
      });

      if (!googleResult.published) {
        return NextResponse.json({
          success: false,
          error: googleResult.error || 'Failed to publish campaign to Google Ads.',
          googleResult,
        }, { status: 400 });
      }

      await docRef.update({
        status: 'Live on Google Ads',
        googleAdsPublished: true,
        googleAdsCampaignResourceName: googleResult.campaignResourceName || null,
        googleAdsAdGroupResourceName: googleResult.adGroupResourceName || null,
        googleAdsSyncError: null,
        updatedAt: new Date().toISOString(),
      });

      const updated = await docRef.get();
      return NextResponse.json({
        success: true,
        campaign: { _id: updated.id, ...updated.data() },
        googleResult,
      });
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
