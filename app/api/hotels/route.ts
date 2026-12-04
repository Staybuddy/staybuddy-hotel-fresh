import { NextRequest, NextResponse } from 'next/server';
export const dynamic = 'force-dynamic';
import { db } from '@/lib/firebaseAdmin';
import { applyMarginToRoom, getRoomPriceForOccupancy } from '@/lib/occupancyPricing';
import { getCached, setCached, invalidateCache, getFallback } from '@/lib/cache';
import { getStayNights, isHotelBlockedForDates, getRoomBlockedCountForNight } from '@/lib/inventoryBlocks';
import { calculateSmartScore, getSignificantTokens, cleanText } from '@/lib/smartSearch';
import { VERIFIED_HOTELS } from '@/lib/verifiedFallbackData';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);

    // 1. Ultra-fast In-Memory Cache (30s TTL)
    const cacheKey = `hotels_search_${request.url}`;
    const cachedResponse = getCached<any>(cacheKey);
    if (cachedResponse) {
      return NextResponse.json(cachedResponse, {
        headers: {
          'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=120',
          'X-Cache': 'HIT',
        },
      });
    }

    const status = searchParams.get('status') || 'approved';
    const partnerId = searchParams.get('partnerId');
    const city = searchParams.get('city');
    const category = searchParams.get('category');
    const collection = searchParams.get('collection');
    const isPremiumFilter = category === 'premium' || category === 'luxury' || collection === 'premium';
    const propertyType = searchParams.get('propertyType');
    const starRatingParam = searchParams.get('starRating') || searchParams.get('minRating');
    const limitParam = parseInt(searchParams.get('limit') || '12');
    const searchCheckIn = searchParams.get('checkIn');
    const searchCheckOut = searchParams.get('checkOut');
    const searchAdults = parseInt(searchParams.get('adults') || '2', 10);
    const searchRooms = parseInt(searchParams.get('rooms') || '1', 10);
    const occPerRoom = Math.max(1, Math.min(3, Math.ceil(searchAdults / Math.max(1, searchRooms))));

    let hotelsRef: any = db.collection('hotels');
    
    if (status && status !== 'all') {
      hotelsRef = hotelsRef.where('status', '==', status);
    }
    
    const snapshot = await hotelsRef.get();
    let hotels = snapshot.docs.map((doc: any) => ({ ...doc.data(), _id: doc.id, id: doc.id }));

    // Helper: compute accurate star rating (1-5) for any property
    const getHotelStar = (h: any): number => {
      const parsed = Number(h.starRating);
      if (!isNaN(parsed) && parsed > 0) {
        return Math.min(5, Math.max(1, parsed));
      }
      const cat = (h.category || '').toLowerCase();
      if (cat === 'luxury' || cat.includes('5 star')) return 5;
      if (cat === 'premium' || cat.includes('4 star')) return 4;
      if (cat === 'standard' || cat.includes('3 star')) return 3;
      if (cat === 'budget' || cat.includes('2 star')) return 2;
      return 3;
    };

    // Memory filter for partnerId (handles string, object, partnerEmail, and onboardedBy formats)
    if (partnerId) {
      const pIdLower = partnerId.toLowerCase();
      hotels = hotels.filter((h: any) => {
        // Direct string partnerId match
        if (typeof h.partnerId === 'string' && h.partnerId.toLowerCase() === pIdLower) return true;
        // Object partnerId match
        if (typeof h.partnerId === 'object' && h.partnerId) {
          if (h.partnerId._id && String(h.partnerId._id).toLowerCase() === pIdLower) return true;
          if (h.partnerId.id && String(h.partnerId.id).toLowerCase() === pIdLower) return true;
          if (h.partnerId.email && String(h.partnerId.email).toLowerCase() === pIdLower) return true;
        }
        // Match onboardedBy (so staff who onboarded the property can see & manage it!)
        if (h.onboardedBy) {
          if (typeof h.onboardedBy === 'string' && h.onboardedBy.toLowerCase() === pIdLower) return true;
          if (typeof h.onboardedBy === 'object' && h.onboardedBy) {
            if (h.onboardedBy.id && String(h.onboardedBy.id).toLowerCase() === pIdLower) return true;
            if (h.onboardedBy.email && String(h.onboardedBy.email).toLowerCase() === pIdLower) return true;
          }
        }
        // Match partnerEmail or contactEmail
        if (h.partnerEmail && String(h.partnerEmail).toLowerCase() === pIdLower) return true;
        if (h.contactEmail && String(h.contactEmail).toLowerCase() === pIdLower) return true;
        return false;
      });
    }

    // Smart AI Memory Filter: handles city, area, hotel name, multi-token combinations, phonetic variations & typos
    if (city) {
      const cityClean = cleanText(city);
      const cityLower = city.toLowerCase().trim();
      const cityTokens = getSignificantTokens(city);

      hotels = hotels
        .map((h: any) => {
          const hName = (h.name || '').trim();
          const hCity = (h.city || '').trim();
          const hArea = (h.area || '').trim();
          const hAddress = (h.address || '').trim();

          const score = Math.max(
            calculateSmartScore(city, hName),
            calculateSmartScore(city, hCity),
            calculateSmartScore(city, hArea),
            calculateSmartScore(city, hAddress)
          );

          const hNameLower = hName.toLowerCase();
          const hCityLower = hCity.toLowerCase();
          const hAreaLower = hArea.toLowerCase();
          const hAddressLower = hAddress.toLowerCase();

          // Substring match on trimmed text
          const directMatch =
            (hCityLower && (hCityLower.includes(cityLower) || cityLower.includes(hCityLower))) ||
            (hAreaLower && (hAreaLower.includes(cityLower) || cityLower.includes(hAreaLower))) ||
            (hNameLower && (hNameLower.includes(cityLower) || cityLower.includes(hNameLower))) ||
            (hAddressLower && hAddressLower.includes(cityLower));

          // Multi-token match: If query contains multiple words (e.g. "Vijayawada India" or "Hotel Minerva"), check tokens
          const tokenMatch = cityTokens.some(token => {
            if (!token || token.length < 3) return false;
            return (
              hCityLower.includes(token) ||
              hAreaLower.includes(token) ||
              hNameLower.includes(token) ||
              calculateSmartScore(token, hCity) >= 75 ||
              calculateSmartScore(token, hName) >= 75
            );
          });

          return { ...h, smartScore: score, isTextMatched: directMatch || tokenMatch };
        })
        .filter((h: any) => {
          if (h.smartScore >= 75) return true;
          return Boolean(h.isTextMatched);
        })
        .sort((a: any, b: any) => (b.smartScore || 0) - (a.smartScore || 0));
    }

    // Property Type filter (case-insensitive, default to Hotel)
    if (propertyType && propertyType.toLowerCase() !== 'all') {
      const ptLower = propertyType.toLowerCase().trim();
      hotels = hotels.filter((h: any) => {
        const hPt = (h.propertyType || 'Hotel').toLowerCase().trim();
        return hPt === ptLower;
      });
    }

    // Exact Star Rating filter (e.g. user selects 2-Star -> strictly only 2-star hotels show)
    if (starRatingParam && starRatingParam !== 'all') {
      const targetStar = parseInt(starRatingParam, 10);
      if (!isNaN(targetStar)) {
        hotels = hotels.filter((h: any) => getHotelStar(h) === targetStar);
      }
    }

    // Category filter
    if (category && category !== 'all') {
      const catLower = category.toLowerCase().trim();
      if (catLower === 'business') {
        hotels = hotels.filter((h: any) => 
          !h.category || h.category === 'business' || h.category === 'premium' || h.category === 'standard' ||
          (Array.isArray(h.amenities) && (h.amenities.includes('Free WiFi') || h.amenities.includes('Business Center') || h.amenities.includes('24-hour Front Desk')))
        );
      } else if (catLower === 'premium') {
        hotels = hotels.filter((h: any) => getHotelStar(h) >= 4);
      } else if (catLower === 'luxury') {
        hotels = hotels.filter((h: any) => getHotelStar(h) >= 5);
      } else if (catLower === 'standard') {
        hotels = hotels.filter((h: any) => getHotelStar(h) === 3);
      } else if (catLower === 'budget') {
        hotels = hotels.filter((h: any) => getHotelStar(h) <= 2);
      } else {
        hotels = hotels.filter((h: any) => (h.category || '').toLowerCase() === catLower);
      }
    } else if (isPremiumFilter) {
      hotels = hotels.filter((h: any) => getHotelStar(h) >= 4);
    }

    const stayNights = getStayNights(searchCheckIn, searchCheckOut);
    const hasExplicitDates = Boolean(searchCheckIn && searchCheckOut);
    const blocksByHotelId: Record<string, any[]> = {};

    if (status !== 'all') {
      try {
        const blocksSnap = await db.collection('inventory_blocks').get();
        blocksSnap.docs.forEach((doc: any) => {
          const blk = doc.data();
          if (blk?.hotelId) {
            if (!blocksByHotelId[blk.hotelId]) blocksByHotelId[blk.hotelId] = [];
            blocksByHotelId[blk.hotelId].push(blk);
          }
        });
      } catch (blkErr) {
        console.warn('Batch inventory_blocks fetch error:', blkErr);
      }

      hotels = hotels.filter((h: any) => {
        const check = isHotelBlockedForDates(h, blocksByHotelId[h._id] || [], stayNights, hasExplicitDates);
        return !check.blocked;
      });
    }

    hotels = hotels.sort((a: any, b: any) => (b.avgRating || 0) - (a.avgRating || 0));
    
    const maxPriceParam = searchParams.get('maxPrice') ? parseFloat(searchParams.get('maxPrice')!) : null;
    const page = parseInt(searchParams.get('page') || '1');
    const skip = (page - 1) * limitParam;

    // When filtering by maxPrice (e.g. Hotels under 1,199), inspect all candidate hotels
    const candidateHotels = maxPriceParam !== null ? hotels : hotels.slice(skip, skip + limitParam);
    const hotelIds = candidateHotels.map((h: any) => h._id).filter(Boolean);

    const roomsByHotelId: Record<string, any[]> = {};
    if (hotelIds.length > 0) {
      try {
        const roomsSnap = await db.collection('rooms')
          .where('hotelId', 'in', hotelIds.slice(0, 30))
          .get();
        roomsSnap.docs.forEach((doc: any) => {
          const r = { _id: doc.id, ...doc.data() };
          if (r.isActive !== false && r.hotelId) {
            if (!roomsByHotelId[r.hotelId]) roomsByHotelId[r.hotelId] = [];
            roomsByHotelId[r.hotelId].push(r);
          }
        });
      } catch (rErr) {
        console.warn('Batch rooms fetch error', rErr);
      }
    }

    const bookingsByHotelId: Record<string, any[]> = {};
    if (hotelIds.length > 0) {
      try {
        const bookingsSnap = await db.collection('bookings')
          .where('hotelId', 'in', hotelIds.slice(0, 30))
          .get();
        bookingsSnap.docs.forEach((doc: any) => {
          const b = doc.data();
          if (b.status === 'confirmed' && b.hotelId) {
            if (!bookingsByHotelId[b.hotelId]) bookingsByHotelId[b.hotelId] = [];
            bookingsByHotelId[b.hotelId].push(b);
          }
        });
      } catch (bErr) {
        console.warn('Batch bookings fetch error', bErr);
      }
    }

    // 3. Instant In-Memory Aggregation: 0ms per hotel instead of 100ms
    const hotelsWithPrices = candidateHotels.map((hotel: any) => {
      let collRooms = roomsByHotelId[hotel._id] || [];
      let rooms: any[] = [];
      if (hotel.rooms && Array.isArray(hotel.rooms) && hotel.rooms.length > 0) {
        rooms = hotel.rooms.map((hr: any) => {
          const matchingColl = collRooms.find((cr: any) => 
            (cr._id && (cr._id === hr._id || cr._id === hr.id)) ||
            (cr.id && (cr.id === hr._id || cr.id === hr.id)) ||
            (cr.type && hr.type && cr.type.toLowerCase().trim() === hr.type.toLowerCase().trim())
          );
          const pSingle = Number(matchingColl?.priceSingle) > 0
            ? Number(matchingColl.priceSingle)
            : Number(hr.priceSingle !== undefined && hr.priceSingle !== '' ? hr.priceSingle : (matchingColl?.priceSingle || 0)) || 0;

          const pDouble = Number(matchingColl?.priceDouble) > 0
            ? Number(matchingColl.priceDouble)
            : Number(hr.priceDouble !== undefined && hr.priceDouble !== '' ? hr.priceDouble : (matchingColl?.priceDouble || 0)) || 0;

          const pTriple = Number(matchingColl?.priceTriple) > 0
            ? Number(matchingColl.priceTriple)
            : Number(hr.priceTriple !== undefined && hr.priceTriple !== '' ? hr.priceTriple : (matchingColl?.priceTriple || 0)) || 0;

          return {
            ...hr,
            ...(matchingColl || {}),
            _id: matchingColl?._id || hr._id || hr.id || `room_${Date.now()}`,
            priceSingle: pSingle,
            priceDouble: pDouble,
            priceTriple: pTriple,
          };
        });
        collRooms.forEach((cr: any) => {
          const already = rooms.some((r: any) => 
            (r._id && r._id === cr._id) ||
            (r.type && cr.type && r.type.toLowerCase().trim() === cr.type.toLowerCase().trim())
          );
          if (!already) rooms.push(cr);
        });
      } else {
        rooms = collRooms;
      }
      const margin = Number(hotel.marginPercentage) || 0;
      rooms = rooms.map((r: any) => applyMarginToRoom(r, margin));
      
      // Calculate starting rate matching requested occupancy
      const validPrices: number[] = [];
      const fallbackPrices: number[] = [];
      rooms.forEach((r: any) => {
        const occPrice = getRoomPriceForOccupancy(r, occPerRoom);
        if (occPrice > 0) {
          validPrices.push(occPrice);
        }
        const fallback = Number(r.priceDouble) || Number(r.priceSingle) || Number(r.price) || Number(r.clientPrice) || 0;
        if (fallback > 0) fallbackPrices.push(fallback);
      });
      // CRITICAL: Only show starting price if rooms support the requested occupancy (single/double/triple)!
      // If partner has not added a rate for the requested occupancy, do NOT fall back to other occupancies.
      if (validPrices.length === 0) {
        const hasAnyOccupancyPricing = rooms.some((r: any) => 
          Number(r.priceSingle) > 0 || Number(r.priceDouble) > 0 || Number(r.priceTriple) > 0
        );
        // Only legacy properties without modern occupancy pricing may fall back to hotel basePrice for 1-2 guests
        if (!hasAnyOccupancyPricing && occPerRoom <= 2 && hotel.basePrice && Number(hotel.basePrice) > 0) {
          const baseNum = Number(hotel.basePrice);
          const baseWithMargin = margin > 0 ? Math.round(baseNum * (1 + margin / 100)) : baseNum;
          validPrices.push(baseWithMargin);
        }
      }
      const startingPrice = validPrices.length > 0 ? Math.min(...validPrices) : 0;

      // Calculate contracted B2B Net starting price for Partner Extranet view
      const rawRooms = (roomsByHotelId[hotel._id] && roomsByHotelId[hotel._id].length > 0)
        ? roomsByHotelId[hotel._id]
        : (Array.isArray(hotel.rooms) ? hotel.rooms : []);
      const validB2BPrices: number[] = [];
      rawRooms.forEach((r: any) => {
        const candidates = [
          Number(r.b2bPriceSingle),
          Number(r.b2bPriceDouble),
          Number(r.b2bPrice),
          Number(r.b2bPriceTriple),
          Number(r.priceSingle),
          Number(r.priceDouble),
          Number(r.priceTriple),
          Number(r.price),
          Number(r.clientPrice),
        ].filter((n) => !isNaN(n) && n > 0);
        if (candidates.length > 0) {
          validB2BPrices.push(Math.min(...candidates));
        }
      });
      if (hotel.basePrice && Number(hotel.basePrice) > 0) {
        validB2BPrices.push(Number(hotel.basePrice));
      }
      const startingB2BPrice = validB2BPrices.length > 0 ? Math.min(...validB2BPrices) : startingPrice;

      // Image fallback
      const roomImages = rooms.flatMap((r: any) => r.images || []).filter(Boolean);
      const hotelImages = (Array.isArray(hotel.images) && hotel.images.length > 0)
        ? hotel.images
        : roomImages;

      let baseAllocation = hotel.staybuddyAllocation 
        ? Number(hotel.staybuddyAllocation) 
        : rooms.reduce((sum: number, r: any) => sum + Number(r.staybuddyAllocation || 0) + Number(r.extraInventoryToday || 0), 0);
      let roomsLeft = baseAllocation;

      const hotelBookings = bookingsByHotelId[hotel._id] || [];
      let activeBookingsCount = 0;

      hotelBookings.forEach((b: any) => {
        const bCheckIn = new Date(b.checkIn).getTime();
        const bCheckOut = new Date(b.checkOut).getTime();
        
        let overlap = false;
        if (searchCheckIn && searchCheckOut) {
          const sCheckIn = new Date(searchCheckIn).getTime();
          const sCheckOut = new Date(searchCheckOut).getTime();
          if (bCheckIn < sCheckOut && bCheckOut > sCheckIn) {
            overlap = true;
          }
        } else {
          const today = Date.now();
          if (bCheckOut > today) overlap = true;
        }

        if (overlap) {
          activeBookingsCount += (b.rooms || 1);
        }
      });

      // Subtract rooms blocked by partner extranet on requested stay nights
      const hotelBlocks = blocksByHotelId[hotel._id] || [];
      let maxBlockedRoomsOnStay = 0;
      if (hotelBlocks.length > 0 && rooms.length > 0) {
        for (const nightStr of stayNights) {
          let blockedOnNight = 0;
          rooms.forEach((r: any) => {
            const cap = Number(r.staybuddyAllocation !== undefined ? r.staybuddyAllocation : (r.totalRooms || 0)) + Number(r.extraInventoryToday || 0);
            blockedOnNight += getRoomBlockedCountForNight(r._id, nightStr, hotelBlocks, cap);
          });
          if (blockedOnNight > maxBlockedRoomsOnStay) {
            maxBlockedRoomsOnStay = blockedOnNight;
          }
        }
      }

      roomsLeft = Math.max(0, roomsLeft - activeBookingsCount - maxBlockedRoomsOnStay);

      return { ...hotel, images: hotelImages, startingPrice, startingB2BPrice, roomsLeft, _blockedOutAllRooms: status !== 'all' && rooms.length > 0 && maxBlockedRoomsOnStay > 0 && roomsLeft <= 0 };
    });

    let filteredHotelsWithPrices = hotelsWithPrices
      .filter((h: any) => !h._blockedOutAllRooms)
      .map(({ _blockedOutAllRooms, ...rest }: any) => rest);

    if (maxPriceParam !== null) {
      filteredHotelsWithPrices = filteredHotelsWithPrices.filter((h: any) => 
        Number(h.startingPrice) > 0 && Number(h.startingPrice) <= maxPriceParam
      );
    }

    const adjustedTotal = maxPriceParam !== null 
      ? filteredHotelsWithPrices.length 
      : Math.max(0, hotels.length - (hotelsWithPrices.length - filteredHotelsWithPrices.length));

    const finalPaginatedHotels = maxPriceParam !== null 
      ? filteredHotelsWithPrices.slice(skip, skip + limitParam) 
      : filteredHotelsWithPrices;

    const responsePayload = {
      hotels: finalPaginatedHotels,
      total: adjustedTotal,
      page,
      pages: Math.max(1, Math.ceil(adjustedTotal / limitParam)),
    };

    setCached(cacheKey, responsePayload, 300); // 5 minutes cache to protect quota
    setCached('hotels_search_fallback', responsePayload, 86400);

    return NextResponse.json(responsePayload, {
      headers: {
        'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
      },
    });
  } catch (error) {
    console.error('Hotels GET error (serving fallback cache):', error);
    const fallback = getFallback<any>(cacheKey) || getFallback<any>('hotels_search_fallback') || getFallback<any>('admin_hotels_list');
    if (fallback && Array.isArray(fallback.hotels) && fallback.hotels.length > 0) {
      return NextResponse.json(fallback, {
        headers: { 'X-Cache': 'FALLBACK_EXHAUSTED_PROTECTION' },
      });
    }
    return NextResponse.json({ hotels: VERIFIED_HOTELS, total: VERIFIED_HOTELS.length, page: 1, pages: 1 }, {
      headers: { 'X-Cache': 'VERIFIED_STAYBUDDY_FALLBACK' },
    });
  }
}

import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { partnerId, name, description, location, city, area, country, address, images, amenities, extraAmenities, propertyType, category, starRating, checkInTime, checkOutTime, policies, lat, lng, rooms, totalPropertyRooms, staybuddyAllocation, totalFloors, contactName, contactDesignation, contactPhone, contactEmail, transitHubs, resortTheme, resortAcreage, dayOutingAvailable } = body;

    let sessionUser: any = null;
    try {
      const session = await getServerSession(authOptions);
      if (session?.user) {
        sessionUser = session.user;
      }
    } catch (e) {
      console.warn('Could not resolve server session:', e);
    }

    const cleanedContactEmail = (contactEmail || '').trim().toLowerCase();
    const cleanedContactPhone = (contactPhone || '').trim();
    const cleanedContactName = (contactName || '').trim();

    let finalPartnerId = partnerId;

    // Strict Partner Account Isolation:
    // When an onboarding specialist or admin adds the hotel, if contactEmail is provided,
    // ensure the hotel's partnerId links to the Hotel Partner's user account (not the onboarding staff's account).
    if (cleanedContactEmail) {
      try {
        const partnerUserSnap = await db.collection('users').where('email', '==', cleanedContactEmail).limit(1).get();
        if (!partnerUserSnap.empty) {
          finalPartnerId = partnerUserSnap.docs[0].id;
        } else {
          // Auto-provision an official partner record for this hotel's official email
          const newPartnerDoc = await db.collection('users').add({
            name: cleanedContactName || `${name} Partner`,
            email: cleanedContactEmail,
            phone: cleanedContactPhone || '',
            role: 'partner',
            partnerStatus: 'approved',
            isActive: true,
            onboardedBy: sessionUser?.email || 'StayBuddy Onboarding Specialist',
            createdAt: new Date(),
          });
          finalPartnerId = newPartnerDoc.id;
        }
      } catch (e) {
        console.warn('Error auto-resolving partner user for contactEmail:', e);
      }
    }

    if (!finalPartnerId && sessionUser) {
      finalPartnerId = sessionUser.id || (sessionUser as any)._id;
      if (!finalPartnerId && sessionUser.email) {
        try {
          const userSnap = await db.collection('users').where('email', '==', sessionUser.email).limit(1).get();
          if (!userSnap.empty) finalPartnerId = userSnap.docs[0].id;
        } catch (_) {}
      }
    }

    const onboardedBy = sessionUser ? {
      id: sessionUser.id || (sessionUser as any)._id || null,
      email: sessionUser.email ? sessionUser.email.toLowerCase().trim() : null,
      name: sessionUser.name || 'Onboarding Executive',
      at: new Date().toISOString()
    } : null;

    const missing = [];
    if (!finalPartnerId) missing.push('partnerId (user session ID)');
    if (!name) missing.push('Property Name');
    if (!city) missing.push('City');
    if (!description) missing.push('Description');

    if (missing.length > 0) {
      return NextResponse.json({ error: `Missing required fields: ${missing.join(', ')}` }, { status: 400 });
    }

    const coordinates = lat && lng ? { lat: parseFloat(lat), lng: parseFloat(lng) } : undefined;

    const hotelRef = db.collection('hotels').doc();
    const counterRef = db.collection('metadata').doc('counters');

    let hotelIdString = `SBHO-${Math.floor(Math.random() * 900) + 100}`;
    try {
      const counterPromise = db.runTransaction(async (t) => {
        const doc = await t.get(counterRef);
        let count = 1;
        if (doc.exists) {
          count = (doc.data()?.hotelCount || 0) + 1;
          t.update(counterRef, { hotelCount: count });
        } else {
          t.set(counterRef, { hotelCount: count });
        }
        return `SBHO-${count.toString().padStart(3, '0')}`;
      });
      // Safety timeout: 2000ms max
      hotelIdString = await Promise.race([
        counterPromise,
        new Promise<string>((_, reject) => setTimeout(() => reject(new Error('timeout')), 2000))
      ]);
    } catch (e) {
      console.warn('Hotel counter transaction skipped or timed out, used fallback ID:', hotelIdString);
    }

    // Ensure no oversized Base64 data URLs are saved into the hotel or room documents
    const sanitizeImage = async (img: string): Promise<string> => {
      if (typeof img === 'string' && img.startsWith('data:image/')) {
        try {
          const parts = img.split(';base64,');
          const contentType = parts[0].replace('data:', '') || 'image/jpeg';
          const base64Data = parts[1];
          if (base64Data) {
            const imgDoc = db.collection('hotel_images').doc();
            await imgDoc.set({
              data: base64Data,
              contentType,
              createdAt: new Date().toISOString()
            });
            return `/api/images/${imgDoc.id}`;
          }
        } catch (err) {
          console.warn('Failed to offload base64 image:', err);
        }
      }
      return img;
    };

    let finalHotelImages = Array.isArray(images) ? images.filter(Boolean) : [];
    if (finalHotelImages.length === 0 && rooms && Array.isArray(rooms)) {
      finalHotelImages = Array.from(new Set(rooms.flatMap((r: any) => Array.isArray(r.images) ? r.images : []).filter(Boolean)));
    }
    finalHotelImages = await Promise.all(finalHotelImages.map(sanitizeImage));

    const hotel = {
      _id: hotelRef.id,
      hotelId: hotelIdString,
      partnerId: finalPartnerId, 
      name, 
      description, 
      location, 
      city, 
      area, 
      country, 
      address, 
      coordinates, 
      images: finalHotelImages, 
      amenities, 
      extraAmenities, 
      propertyType: propertyType || 'Hotel', 
      resortTheme: propertyType === 'Resort' ? (resortTheme || 'Beachfront Resort') : undefined,
      resortAcreage: propertyType === 'Resort' && resortAcreage ? resortAcreage : undefined,
      dayOutingAvailable: propertyType === 'Resort' ? Boolean(dayOutingAvailable) : undefined,
      category, 
      starRating, 
      checkInTime, 
      checkOutTime, 
      policies, 
      status: 'pending', 
      totalPropertyRooms, 
      staybuddyAllocation: staybuddyAllocation ? parseInt(staybuddyAllocation) : undefined, 
      totalFloors, 
      contactName: cleanedContactName || undefined, 
      contactDesignation: contactDesignation || undefined, 
      contactPhone: cleanedContactPhone || undefined, 
      contactEmail: cleanedContactEmail || undefined, 
      partnerEmail: cleanedContactEmail || undefined,
      partnerPhone: cleanedContactPhone || undefined,
      partnerName: cleanedContactName || undefined, 
      onboardedBy: onboardedBy || undefined,
      transitHubs: transitHubs || undefined,
      avgRating: 0,
      totalReviews: 0,
      createdAt: new Date().toISOString()
    };

    await hotelRef.set(hotel);

    if (rooms && Array.isArray(rooms)) {
      const batch = db.batch();
      for (const r of rooms) {
        const roomRef = db.collection('rooms').doc();
        const sanitizedRoomImages = Array.isArray(r.images)
          ? await Promise.all(r.images.filter(Boolean).map(sanitizeImage))
          : [];

        batch.set(roomRef, {
          _id: roomRef.id,
          hotelId: hotelRef.id,
          type: r.type,
          description: r.description || `${r.type} at ${name}`,
          priceSingle: parseInt(r.priceSingle) || 0,
          priceDouble: parseInt(r.priceDouble) || parseInt(r.priceSingle) || 0,
          priceTriple: parseInt(r.priceTriple) || 0,
          b2bPrice: parseInt(r.b2bPrice) || 0,
          maxGuests: (parseInt(r.priceTriple) || 0) > 0 ? (parseInt(r.maxGuests) || 3) : 2,
          totalRooms: r.totalRooms !== undefined && r.totalRooms !== '' ? Math.max(0, parseInt(r.totalRooms, 10) || 0) : 0,
          staybuddyAllocation: r.staybuddyAllocation !== undefined && r.staybuddyAllocation !== ''
            ? Math.max(0, parseInt(r.staybuddyAllocation, 10) || 0)
            : (r.totalRooms !== undefined && r.totalRooms !== '' ? Math.max(0, parseInt(r.totalRooms, 10) || 0) : 0),
          ratePlan: r.ratePlan || 'EP',
          bedType: r.bedType || 'Double',
          size: r.size ? parseInt(r.size) : undefined,
          amenities: r.amenities || [],
          images: sanitizedRoomImages,
          isActive: true
        });
      }
      await batch.commit();
    }

    // Invalidate search and autocomplete caches so new hotel is instantly visible
    invalidateCache('hotels_search_');
    invalidateCache('approved_hotels_directory');

    return NextResponse.json({ hotel }, { status: 201 });
  } catch (error: any) {
    console.error('Hotels POST error:', error);
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}
