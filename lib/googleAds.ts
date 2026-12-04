import { db } from '@/lib/firebaseAdmin';

export type GoogleAdsPublishInput = {
  name: string;
  dailyBudgetRupees: number;
  keywords: Array<{ keyword: string }>;
  negativeKeywords: string[];
  headlines: string[];
  descriptions: string[];
  finalUrl: string;
  callPhone?: string;
};

export type GoogleAdsPublishResult = {
  published: boolean;
  configured: boolean;
  campaignResourceName?: string;
  adGroupResourceName?: string;
  error?: string;
};

export type GoogleAdsCreds = {
  developerToken: string;
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  customerId: string;
  loginCustomerId?: string;
};

export async function getGoogleAdsCreds(): Promise<GoogleAdsCreds | null> {
  if (
    process.env.GOOGLE_ADS_DEVELOPER_TOKEN &&
    process.env.GOOGLE_ADS_CLIENT_ID &&
    process.env.GOOGLE_ADS_CLIENT_SECRET &&
    process.env.GOOGLE_ADS_REFRESH_TOKEN &&
    process.env.GOOGLE_ADS_CUSTOMER_ID
  ) {
    return {
      developerToken: process.env.GOOGLE_ADS_DEVELOPER_TOKEN.trim(),
      clientId: process.env.GOOGLE_ADS_CLIENT_ID.trim(),
      clientSecret: process.env.GOOGLE_ADS_CLIENT_SECRET.trim(),
      refreshToken: process.env.GOOGLE_ADS_REFRESH_TOKEN.trim(),
      customerId: process.env.GOOGLE_ADS_CUSTOMER_ID.replace(/-/g, '').trim(),
      loginCustomerId: (process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID || '').replace(/-/g, '').trim(),
    };
  }

  try {
    const snap = await db.collection('admin_settings').doc('google_ads').get();
    if (snap.exists) {
      const d = snap.data() || {};
      if (d.developerToken && d.clientId && d.clientSecret && d.refreshToken && d.customerId) {
        return {
          developerToken: String(d.developerToken).trim(),
          clientId: String(d.clientId).trim(),
          clientSecret: String(d.clientSecret).trim(),
          refreshToken: String(d.refreshToken).trim(),
          customerId: String(d.customerId).replace(/-/g, '').trim(),
          loginCustomerId: String(d.loginCustomerId || '').replace(/-/g, '').trim(),
        };
      }
    }
  } catch (err) {
    console.warn('Error reading Google Ads settings from Firestore:', err);
  }
  return null;
}

export async function isGoogleAdsConfiguredAsync(): Promise<boolean> {
  const creds = await getGoogleAdsCreds();
  return Boolean(creds);
}

export function isGoogleAdsConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_ADS_DEVELOPER_TOKEN &&
    process.env.GOOGLE_ADS_CLIENT_ID &&
    process.env.GOOGLE_ADS_CLIENT_SECRET &&
    process.env.GOOGLE_ADS_REFRESH_TOKEN &&
    process.env.GOOGLE_ADS_CUSTOMER_ID
  );
}

async function getGoogleAdsAccessToken(creds: GoogleAdsCreds): Promise<string> {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: creds.clientId,
      client_secret: creds.clientSecret,
      refresh_token: creds.refreshToken,
      grant_type: 'refresh_token',
    }),
  });
  const data = await res.json();
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || 'Failed to obtain Google Ads OAuth token');
  }
  return data.access_token;
}

export async function publishCampaignToGoogleAds(input: GoogleAdsPublishInput): Promise<GoogleAdsPublishResult> {
  const creds = await getGoogleAdsCreds();
  if (!creds) {
    return {
      published: false,
      configured: false,
      error: 'Google Ads API keys are not configured yet.',
    };
  }

  const customerId = creds.customerId;
  const developerToken = creds.developerToken;
  const loginCustomerId = creds.loginCustomerId || '';

  try {
    const accessToken = await getGoogleAdsAccessToken(creds);
    const headers: Record<string, string> = {
      Authorization: `Bearer ${accessToken}`,
      'developer-token': developerToken,
      'Content-Type': 'application/json',
    };
    if (loginCustomerId) {
      headers['login-customer-id'] = loginCustomerId;
    }

    const baseUrl = `https://googleads.googleapis.com/v17/customers/${customerId}`;
    const budgetMicros = Math.max(100, Math.round(input.dailyBudgetRupees)) * 1_000_000;

    // 1. Create Campaign Budget
    const budgetRes = await fetch(`${baseUrl}/campaignBudgets:mutate`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        operations: [
          {
            create: {
              name: `${input.name} Budget ${Date.now()}`,
              amountMicros: String(budgetMicros),
              deliveryMethod: 'STANDARD',
            },
          },
        ],
      }),
    });
    const budgetData = await budgetRes.json();
    if (!budgetRes.ok || !budgetData.results?.[0]?.resourceName) {
      throw new Error(budgetData.error?.message || 'Failed to create Google Ads campaign budget');
    }
    const budgetResourceName = budgetData.results[0].resourceName;

    // 2. Create Search Campaign (ENABLED or PAUSED based on preference — PAUSED is safer until billing is verified)
    const campRes = await fetch(`${baseUrl}/campaigns:mutate`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        operations: [
          {
            create: {
              name: `${input.name} (${new Date().toISOString().slice(0, 10)})`,
              advertisingChannelType: 'SEARCH',
              status: 'ENABLED',
              manualCpc: { enhancedCpcEnabled: false },
              campaignBudget: budgetResourceName,
              networkSettings: {
                targetGoogleSearch: true,
                targetSearchNetwork: true,
                targetContentNetwork: false,
              },
            },
          },
        ],
      }),
    });
    const campData = await campRes.json();
    if (!campRes.ok || !campData.results?.[0]?.resourceName) {
      throw new Error(campData.error?.message || 'Failed to create Google Ads campaign');
    }
    const campaignResourceName = campData.results[0].resourceName;

    // 3. Create Ad Group
    const agRes = await fetch(`${baseUrl}/adGroups:mutate`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        operations: [
          {
            create: {
              name: `${input.name} - Ad Group`,
              campaign: campaignResourceName,
              status: 'ENABLED',
              type: 'SEARCH_STANDARD',
              cpcBidMicros: String(20 * 1_000_000),
            },
          },
        ],
      }),
    });
    const agData = await agRes.json();
    if (!agRes.ok || !agData.results?.[0]?.resourceName) {
      throw new Error(agData.error?.message || 'Failed to create Google Ads ad group');
    }
    const adGroupResourceName = agData.results[0].resourceName;

    // 4. Add Keywords (Phrase match)
    if (input.keywords.length > 0) {
      await fetch(`${baseUrl}/adGroupCriteria:mutate`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          operations: input.keywords.slice(0, 50).map((k) => ({
            create: {
              adGroup: adGroupResourceName,
              status: 'ENABLED',
              keyword: {
                text: k.keyword,
                matchType: 'PHRASE',
              },
            },
          })),
        }),
      });
    }

    // 5. Add Negative Keywords at Campaign Level
    if (input.negativeKeywords.length > 0) {
      await fetch(`${baseUrl}/campaignCriteria:mutate`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          operations: input.negativeKeywords.slice(0, 50).map((neg) => ({
            create: {
              campaign: campaignResourceName,
              negative: true,
              keyword: {
                text: neg,
                matchType: 'PHRASE',
              },
            },
          })),
        }),
      });
    }

    // 6. Create Responsive Search Ad
    const safeHeadlines = input.headlines.slice(0, 15).map((h) => ({ text: h.slice(0, 30) }));
    const safeDescriptions = input.descriptions.slice(0, 4).map((d) => ({ text: d.slice(0, 90) }));
    if (safeHeadlines.length >= 3 && safeDescriptions.length >= 2) {
      await fetch(`${baseUrl}/adGroupAds:mutate`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          operations: [
            {
              create: {
                adGroup: adGroupResourceName,
                status: 'ENABLED',
                ad: {
                  finalUrls: [input.finalUrl],
                  responsiveSearchAd: {
                    headlines: safeHeadlines,
                    descriptions: safeDescriptions,
                  },
                },
              },
            },
          ],
        }),
      });
    }

    return {
      published: true,
      configured: true,
      campaignResourceName,
      adGroupResourceName,
    };
  } catch (err: any) {
    console.error('Google Ads publish error:', err);
    return {
      published: false,
      configured: true,
      error: err?.message || 'Failed to publish campaign to Google Ads.',
    };
  }
}
