import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const rawId = request.nextUrl.searchParams.get('bookingId')?.trim() || '';
    if (!rawId) {
      return NextResponse.json({ found: false, error: 'Booking ID is required.' }, { status: 400 });
    }

    const upperId = rawId.toUpperCase();
    const candidates = Array.from(new Set([rawId, upperId, /^\d+$/.test(rawId) ? `SB-${rawId}` : ''].filter(Boolean)));

    let bookingDoc: FirebaseFirestore.DocumentSnapshot | null = null;

    // 1. Try matching by bookingId field
    for (const candidate of candidates) {
      const snap = await db.collection('bookings').where('bookingId', '==', candidate).limit(1).get();
      if (!snap.empty) {
        bookingDoc = snap.docs[0];
        break;
      }
    }

    // 2. Fallback to Firestore document ID
    if (!bookingDoc) {
      const byDocId = await db.collection('bookings').doc(rawId).get();
      if (byDocId.exists) {
        bookingDoc = byDocId;
      }
    }

    if (!bookingDoc || !bookingDoc.exists) {
      return NextResponse.json({ found: false, error: 'Booking not found.' }, { status: 404 });
    }

    const bookingData = bookingDoc.data() || {};
    const hotelId = typeof bookingData.hotelId === 'string'
      ? bookingData.hotelId
      : (bookingData.hotelId?._id || bookingData.hotelId?.id || '');

    let hotelName = bookingData.hotelName || 'StayBuddy Partner Hotel';
    let hotelCity = bookingData.hotelCity || '';
    let hotelOwnerName = '';
    let hotelOwnerPhone = '';

    if (hotelId) {
      const hotelSnap = await db.collection('hotels').doc(String(hotelId)).get();
      if (hotelSnap.exists) {
        const hData = hotelSnap.data() || {};
        hotelName = hData.name || hotelName;
        hotelCity = hData.city || hotelCity;
        hotelOwnerName = hData.partnerName || hData.contactName || '';
        hotelOwnerPhone = hData.partnerPhone || hData.contactPhone || '';

        if ((!hotelOwnerName || !hotelOwnerPhone) && hData.partnerId) {
          const pId = typeof hData.partnerId === 'string' ? hData.partnerId : (hData.partnerId?._id || hData.partnerId?.id || '');
          if (pId) {
            const partnerSnap = await db.collection('users').doc(String(pId)).get();
            if (partnerSnap.exists) {
              const pData = partnerSnap.data() || {};
              if (!hotelOwnerName) hotelOwnerName = pData.name || '';
              if (!hotelOwnerPhone) hotelOwnerPhone = pData.phone || '';
            }
          }
        }
      }
    }

    return NextResponse.json({
      found: true,
      booking: {
        id: bookingDoc.id,
        bookingId: bookingData.bookingId || bookingDoc.id,
        guestName: bookingData.guestName || 'Guest',
        guestEmail: bookingData.guestEmail || '',
        checkIn: bookingData.checkIn || '',
        checkOut: bookingData.checkOut || '',
        status: bookingData.status || 'confirmed',
        hotelName,
        hotelCity,
        hotelOwnerName: hotelOwnerName || 'Hotel Front Desk',
        hotelOwnerPhone: hotelOwnerPhone || '9989099436',
      },
    }, {
      headers: {
        'Cache-Control': 'no-cache, no-store, max-age=0, must-revalidate',
      },
    });
  } catch (error: any) {
    console.error('Booking lookup error:', error);
    return NextResponse.json({ found: false, error: 'Failed to lookup booking.' }, { status: 500 });
  }
}
