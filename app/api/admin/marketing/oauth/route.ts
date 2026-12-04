import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { getGoogleAdsCreds } from '@/lib/googleAds';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get('code');
  const error = searchParams.get('error');
  const redirectUri = `${origin}/api/admin/marketing/oauth`;

  if (error) {
    return NextResponse.redirect(`${origin}/admin?tab=growth_engine&google_error=${encodeURIComponent(error)}`);
  }

  // Read partial or existing credentials from Firestore or env
  const docSnap = await db.collection('admin_settings').doc('google_ads').get();
  const saved = docSnap.exists ? (docSnap.data() || {}) : {};
  const existingCreds = await getGoogleAdsCreds();

  const clientId = String(saved.clientId || existingCreds?.clientId || process.env.GOOGLE_ADS_CLIENT_ID || '').trim();
  const clientSecret = String(saved.clientSecret || existingCreds?.clientSecret || process.env.GOOGLE_ADS_CLIENT_SECRET || '').trim();

  if (!clientId || !clientSecret) {
    return NextResponse.redirect(
      `${origin}/admin?tab=growth_engine&google_error=${encodeURIComponent('Please save your OAuth Client ID and Client Secret first.')}`
    );
  }

  // Step 1: Redirect user to Google OAuth consent screen
  if (!code) {
    const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    authUrl.searchParams.set('client_id', clientId);
    authUrl.searchParams.set('redirect_uri', redirectUri);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('scope', 'https://www.googleapis.com/auth/adwords');
    authUrl.searchParams.set('access_type', 'offline');
    authUrl.searchParams.set('prompt', 'consent');
    return NextResponse.redirect(authUrl.toString());
  }

  // Step 2: Exchange code for refresh_token and save directly to Firestore
  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });

    const tokenData = await tokenRes.json();
    if (!tokenRes.ok || !tokenData.refresh_token) {
      const msg = tokenData.error_description || tokenData.error || 'Google did not return a refresh token. Try removing app access in Google Account and re-authorizing.';
      return NextResponse.redirect(`${origin}/admin?tab=growth_engine&google_error=${encodeURIComponent(msg)}`);
    }

    await db.collection('admin_settings').doc('google_ads').set(
      {
        refreshToken: tokenData.refresh_token,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );

    return NextResponse.redirect(`${origin}/admin?tab=growth_engine&google_connected=1`);
  } catch (err: any) {
    return NextResponse.redirect(
      `${origin}/admin?tab=growth_engine&google_error=${encodeURIComponent(err?.message || 'OAuth exchange failed')}`
    );
  }
}
