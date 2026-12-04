import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const hotelName = typeof body.hotelName === 'string' ? body.hotelName.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
    const propertyType = typeof body.propertyType === 'string' && body.propertyType.trim() ? body.propertyType.trim() : 'Hotel';
    const category = typeof body.category === 'string' ? body.category.trim() : '';
    const address = typeof body.address === 'string' ? body.address.trim() : '';
    const city = typeof body.city === 'string' ? body.city.trim() : '';
    const state = typeof body.state === 'string' ? body.state.trim() : '';
    const pincode = typeof body.pincode === 'string' ? body.pincode.trim() : '';
    const rooms = body.rooms ? String(body.rooms).trim() : '';
    const amenities = typeof body.amenities === 'string' ? body.amenities.trim() : '';
    const gst = typeof body.gst === 'string' ? body.gst.trim().toUpperCase() : '';
    const pan = typeof body.pan === 'string' ? body.pan.trim().toUpperCase() : '';
    const bank = typeof body.bank === 'string' ? body.bank.trim() : '';
    const account = typeof body.account === 'string' ? body.account.trim() : '';
    const ifsc = typeof body.ifsc === 'string' ? body.ifsc.trim().toUpperCase() : '';
    const photoUrls = Array.isArray(body.photoUrls) ? body.photoUrls.filter(Boolean) : [];
    const documentUrls = Array.isArray(body.documentUrls) ? body.documentUrls.filter(Boolean) : [];

    if (!hotelName || !email || !phone) {
      return NextResponse.json({ error: 'Property name, official email, and contact number are required.' }, { status: 400 });
    }

    const now = new Date().toISOString();
    const regRef = db.collection('partner_registrations').doc();

    await regRef.set({
      _id: regRef.id,
      hotelName,
      email,
      phone,
      propertyType,
      category,
      address,
      city,
      state,
      pincode,
      rooms,
      amenities,
      gst: gst || null,
      pan,
      bank,
      account,
      ifsc,
      photoUrls,
      documentUrls,
      status: 'pending',
      createdAt: now,
    });

    // Also register a pending partner entry in users if not already present so Admin Partner Approvals sees it
    try {
      const existingUserSnap = await db.collection('users').where('email', '==', email).limit(1).get();
      if (existingUserSnap.empty) {
        const userRef = db.collection('users').doc();
        await userRef.set({
          _id: userRef.id,
          name: bank || hotelName,
          hotelName,
          email,
          phone,
          city,
          propertyType,
          role: 'partner',
          partnerStatus: 'pending',
          registrationId: regRef.id,
          createdAt: now,
        });
      }
    } catch (userErr) {
      console.warn('Partner user sync note:', userErr);
    }

    return NextResponse.json({
      success: true,
      registrationId: regRef.id,
      message: 'Partner registration submitted successfully!',
    }, { status: 201 });
  } catch (error: any) {
    console.error('Partner register POST error:', error);
    return NextResponse.json({ error: error?.message || 'Failed to submit registration' }, { status: 500 });
  }
}
