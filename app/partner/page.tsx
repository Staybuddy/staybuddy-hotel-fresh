'use client';
import { useState, useEffect, useRef, Fragment } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import Logo from '@/components/Logo';
import DateRangePicker from '@/components/DateRangePicker';
import { compressImage } from '@/lib/imageUtils';
import { getPropertyTypeConfig } from '@/lib/propertyTypes';
import HotelPartnerRegistration from '@/components/HotelPartnerRegistration';
import { parseCoordinates } from '@/lib/coordinates';
import { detectCityFromCoordinates } from '@/lib/transitHubs';
import PartnerExtranetIntroModal from '@/components/PartnerExtranetIntroModal';
import OnboardingExecutiveCard from '@/components/OnboardingExecutiveCard';
import OnboardingTrainingVideoModal from '@/components/OnboardingTrainingVideoModal';
import { VERIFIED_HOTELS, VERIFIED_BOOKINGS } from '@/lib/verifiedFallbackData';
import { applyMarginToRoom, calculateBookingPricing } from '@/lib/occupancyPricing';

const NAV_ITEMS = [
  { id: 'hotels', label: 'My Properties', icon: '🏨' },
  { id: 'availability', label: 'Availability', icon: '📅' },
  { id: 'bookings', label: 'Bookings', icon: '📋' },
  { id: 'add-hotel', label: 'Add Property', icon: '➕' },
];

const PROPERTY_AMENITY_LIST = ['Free WiFi', 'Pool', 'Spa', 'Gym', 'Restaurant', 'Parking', 'Bar', 'Pet Friendly', 'Laundry', '24-hour Front Desk', 'Elevator', 'Business Center'];
const RESORT_AMENITY_LIST = ['Swimming Pool', 'Private Beach / Waterfront', 'Spa & Wellness', 'Bonfire / Campfire', 'Kids Play Area', 'Indoor & Outdoor Games', 'Rain Dance', 'Nature Trails', 'Bar / Lounge', 'Banquet / Lawn', 'Water Sports', 'Yoga & Meditation'];
const RESORT_STAY_TYPES = ['Pool Villa', 'Garden Cottage', 'Luxury Tent', 'Beachfront Suite', 'Family Bungalow', 'Deluxe Resort Room'];
const ROOM_AMENITY_LIST = ['AC', 'Free WiFi', 'Room Service', 'Mini Bar', 'TV', 'Balcony', 'Bathtub', 'Coffee Maker', 'Safe'];

export default function PartnerDashboard() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [activeTab, setActiveTab] = useState('hotels');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [hotels, setHotels] = useState<any[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const cached = localStorage.getItem('staybuddy_partner_hotels_cache');
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        }
      } catch (_) {}
    }
    return VERIFIED_HOTELS;
  });
  const [bookings, setBookings] = useState<any[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const cached = localStorage.getItem('staybuddy_partner_bookings_cache');
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        }
      } catch (_) {}
    }
    return VERIFIED_BOOKINGS;
  });
  const [isServingCache, setIsServingCache] = useState(false);
  const [stats, setStats] = useState({ totalHotels: 0, totalBookings: 0, totalRevenue: 0, pendingHotels: 0 });
  const [loading, setLoading] = useState(true);
  const [hasShownSplash, setHasShownSplash] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return Boolean(sessionStorage.getItem('staybuddy_extranet_splash_shown'));
    }
    return false;
  });
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [aiSuccessMsg, setAiSuccessMsg] = useState('');
  const [aiTransitBadges, setAiTransitBadges] = useState<{
    railway?: any;
    bus?: any;
    airport?: any;
    metroOrLandmark?: any;
  } | null>(null);
  const [addLoading, setAddLoading] = useState(false);
  const [addError, setAddError] = useState('');
  const [addSuccess, setAddSuccess] = useState('');
  const [addRoomModal, setAddRoomModal] = useState<string | null>(null);
  const [isTrainingVideoOpen, setIsTrainingVideoOpen] = useState(false);
  const [inventoryModal, setInventoryModal] = useState<any>(null);
  const [hotelRooms, setHotelRooms] = useState<any[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [inventoryDate, setInventoryDate] = useState<string>(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  const [inventoryMeta, setInventoryMeta] = useState<any>({ isToday: true, todayStr: '' });
  const [expandedRoomBookings, setExpandedRoomBookings] = useState<string | null>(null);
  const [roomForm, setRoomForm] = useState({ type: 'Standard', description: '', priceSingle: '', priceDouble: '', priceTriple: '', b2bPrice: '', ratePlan: 'EP', maxGuests: '3', bedType: 'Double', size: '', totalRooms: '0', staybuddyAllocation: '0', images: '' });
  const [formStep, setFormStep] = useState(1);
  const [bookingFilter, setBookingFilter] = useState('All');
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [bookingSearch, setBookingSearch] = useState('');

  const [showOfflineBookingModal, setShowOfflineBookingModal] = useState(false);
  const [offlineBookingSaving, setOfflineBookingSaving] = useState(false);
  const [offlineBookingError, setOfflineBookingError] = useState('');
  const getOfflineTodayStr = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const getOfflineTomorrowStr = () => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const [offlineBookingForm, setOfflineBookingForm] = useState({
    hotelId: '',
    roomId: '',
    roomType: '',
    guestName: '',
    guestPhone: '',
    guestEmail: '',
    guestEmail2: '',
    checkIn: getOfflineTodayStr(),
    checkOut: getOfflineTomorrowStr(),
    rooms: 1 as number | string,
    guests: 2 as number | string,
    totalPrice: '',
    totalPartnerPrice: '',
    paymentMethod: 'StayBuddy Admin Offline',
    specialRequests: '',
    couponCode: '',
    couponDiscount: 0,
    couponMessage: '',
    couponError: '',
    showGstDetails: false,
    gstRegistrationNo: '',
    gstCompanyName: '',
    gstCompanyAddress: '',
  });
  const [extranetModal, setExtranetModal] = useState<any>(null);
  const [extranetModalTab, setExtranetModalTab] = useState<'property' | 'location' | 'amenities' | 'rooms' | 'photos' | 'policies'>('property');
  const [extranetAiLoading, setExtranetAiLoading] = useState(false);
  const [extranetIntroTarget, setExtranetIntroTarget] = useState<any>(null);
  const [approveLoading, setApproveLoading] = useState<string | null>(null);
  const [deleteHotelModal, setDeleteHotelModal] = useState<any>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [selectedBookingModal, setSelectedBookingModal] = useState<any>(null);

  // ===== SMART INVENTORY & PROPERTY BLOCKING CRM STATES =====
  const [blockModalHotel, setBlockModalHotel] = useState<any>(null);
  const [blockHotelRooms, setBlockHotelRooms] = useState<any[]>([]);
  const [blockLoading, setBlockLoading] = useState(false);
  const [existingBlocks, setExistingBlocks] = useState<any[]>([]);
  const [loadingBlocks, setLoadingBlocks] = useState(false);
  const [selectedAvailHotelId, setSelectedAvailHotelId] = useState<string>('');
  const [allPartnerBlocks, setAllPartnerBlocks] = useState<any[]>([]);
  const [loadingAllBlocks, setLoadingAllBlocks] = useState(false);
  const [blockForm, setBlockForm] = useState({
    blockScope: 'property', // 'property' | 'room'
    roomId: 'all',
    roomType: 'Entire Property',
    roomsCount: 1,
    startDate: '',
    endDate: '',
    isEntireDay: true,
    reason: 'Walk-in / Offline Booking',
    customReason: '',
  });

  const [showBlockDatePicker, setShowBlockDatePicker] = useState(false);
  const [blockActiveDateSelection, setBlockActiveDateSelection] = useState<'checkIn' | 'checkOut'>('checkIn');
  const [showInventoryCustomDatePicker, setShowInventoryCustomDatePicker] = useState(false);

  function formatBlockDisplayDate(dateStr: string) {
    if (!dateStr) return 'Select date';
    const parts = dateStr.split('-');
    if (parts.length === 3) {
      const [y, m, d] = parts;
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const monthIdx = parseInt(m, 10) - 1;
      return `${d} ${months[monthIdx] || ''} ${y}`;
    }
    return dateStr;
  }

  async function generateAiDescriptionAndDistances(triggerSource: 'location' | 'property' = 'location') {
    setIsGeneratingAi(true);
    setAiSuccessMsg('');
    try {
      const res = await fetch('/api/partner/ai-description', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: hotelForm.name,
          propertyType: hotelForm.propertyType,
          starRating: hotelForm.starRating,
          category: hotelForm.category,
          totalPropertyRooms: hotelForm.totalPropertyRooms,
          city: hotelForm.city,
          area: hotelForm.area,
          address: hotelForm.address,
          lat: hotelForm.lat,
          lng: hotelForm.lng,
          amenities: hotelForm.amenities,
          extraAmenities: hotelForm.extraAmenities
        })
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to auto-generate description');
      }

      setHotelForm(p => ({
        ...p,
        location: data.locationDescription || p.location,
        description: data.propertyDescription || p.description,
        city: p.city || data.detectedCity || p.city,
        area: p.area || data.detectedArea || p.area,
        transitHubs: data.transitHubs || (p as any).transitHubs
      }));

      setAiTransitBadges(data.transitHubs || null);
      setAiSuccessMsg(
        triggerSource === 'property'
          ? '✨ Property description enriched with hotel standard & amenities!'
          : '✨ Nearby transit distances (railway, bus, airport) & description successfully generated!'
      );
      setTimeout(() => setAiSuccessMsg(''), 6000);
    } catch (err: any) {
      console.error(err);
      alert('Could not auto-generate description: ' + (err.message || 'Please check your inputs and try again.'));
    } finally {
      setIsGeneratingAi(false);
    }
  }

  function getCurrentLocation() {
    if (!navigator.geolocation) {
      alert("Geolocation is not supported by your browser");
      return;
    }
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const lat = position.coords.latitude.toFixed(6);
        const lng = position.coords.longitude.toFixed(6);
        setHotelForm(p => ({ 
          ...p, 
          lat, 
          lng 
        }));
        setIsLocating(false);

        // Auto-fetch nearby transit distances & auto-populate descriptions from GPS coordinates
        try {
          const res = await fetch('/api/partner/ai-description', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              name: hotelForm.name,
              propertyType: hotelForm.propertyType,
              starRating: hotelForm.starRating,
              category: hotelForm.category,
              totalPropertyRooms: hotelForm.totalPropertyRooms,
              city: hotelForm.city,
              area: hotelForm.area,
              address: hotelForm.address,
              lat,
              lng,
              amenities: hotelForm.amenities,
              extraAmenities: hotelForm.extraAmenities
            })
          });
          const data = await res.json();
          if (data && data.success) {
            setHotelForm(p => ({
              ...p,
              lat,
              lng,
              location: data.locationDescription || p.location,
              description: data.propertyDescription || p.description,
              city: p.city || data.detectedCity || p.city,
              area: p.area || data.detectedArea || p.area,
              transitHubs: data.transitHubs || (p as any).transitHubs
            }));
            setAiTransitBadges(data.transitHubs || null);
            setAiSuccessMsg('✨ GPS coordinates & transit distances (Railway, Bus Stand, Airport) detected & auto-filled!');
            setTimeout(() => setAiSuccessMsg(''), 6000);
          }
        } catch (e) {
          console.error('Auto transit detection error:', e);
        }
      },
      (error) => {
        alert("Unable to retrieve your location. Please check your browser permissions.");
        setIsLocating(false);
      }
    );
  }

  const [coordsInput, setCoordsInput] = useState('');
  const [showDetailedCoords, setShowDetailedCoords] = useState(false);

  const [hotelForm, setHotelForm] = useState({
    name: '', description: '', location: '', city: '', area: '', country: 'India', address: '', lat: '', lng: '', propertyType: 'Hotel',
    category: 'standard', starRating: '3', checkInTime: '14:00', checkOutTime: '11:00',
    totalPropertyRooms: '', staybuddyAllocation: '', totalFloors: '',
    contactName: '', contactDesignation: '', contactPhone: '', contactEmail: '',
    resortTheme: 'Beachfront Resort', resortAcreage: '', dayOutingAvailable: false,
    transitHubs: null as any,
    amenities: [] as string[], roomAmenities: [] as string[], extraAmenities: '', policies: '', images: [] as string[],
    rooms: [
      { id: Date.now().toString(), type: 'Standard Room', priceSingle: '', priceDouble: '', priceTriple: '', b2bPrice: '', amenities: [] as string[], images: [] as string[], size: '', bedType: 'Double', maxGuests: 3, totalRooms: 0, ratePlan: 'EP', description: '' }
    ]
  });

  // Keep single-line coordinates input synced with form state
  useEffect(() => {
    if (hotelForm.lat && hotelForm.lng) {
      setCoordsInput(`${hotelForm.lat}, ${hotelForm.lng}`);
    } else if (!hotelForm.lat && !hotelForm.lng) {
      setCoordsInput('');
    }
  }, [hotelForm.lat, hotelForm.lng]);

  function handleCoordinateInput(val: string) {
    const parsed = parseCoordinates(val);
    if (parsed) {
      const latNum = Number(parsed.lat);
      const lngNum = Number(parsed.lng);
      const detected = (!isNaN(latNum) && !isNaN(lngNum)) ? detectCityFromCoordinates(latNum, lngNum) : null;
      setHotelForm(p => ({ 
        ...p, 
        lat: parsed.lat, 
        lng: parsed.lng,
        ...(detected && (!p.city || p.city === '') ? { city: detected } : {})
      }));
    } else {
      const trimmed = val.trim();
      if (!trimmed) {
        setHotelForm(p => ({ ...p, lat: '', lng: '' }));
      } else {
        const parts = trimmed.split(/[,\s;/|]+/).map(s => s.trim()).filter(Boolean);
        if (parts.length >= 2) {
          const latNum = Number(parts[0]);
          const lngNum = Number(parts[1]);
          const detected = (!isNaN(latNum) && !isNaN(lngNum)) ? detectCityFromCoordinates(latNum, lngNum) : null;
          setHotelForm(p => ({ 
            ...p, 
            lat: parts[0], 
            lng: parts[1],
            ...(detected && (!p.city || p.city === '') ? { city: detected } : {})
          }));
        } else if (parts.length === 1) {
          setHotelForm(p => ({ ...p, lat: parts[0] }));
        }
      }
    }
  }

  async function handleQuickPasteCoordinates() {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.readText) {
        const text = await navigator.clipboard.readText();
        if (text) {
          setCoordsInput(text);
          handleCoordinateInput(text);
        }
      }
    } catch (e) {
      console.warn('Clipboard read failed:', e);
    }
  }

  useEffect(() => {
    if (status === 'unauthenticated') { setLoading(false); return; }
    if (status === 'authenticated') {
      const role = (session.user as any)?.role;
      if (role !== 'partner' && role !== 'admin' && role !== 'onboarder' && role !== 'agent') { setLoading(false); return; }
      fetchData();
    }
  }, [status, session]);

  useEffect(() => {
    if (activeTab === 'availability' && hotels.length > 0) {
      fetchAllPartnerBlocks();
    }
  }, [activeTab, hotels]);

  useEffect(() => {
    if (!loading && status !== 'loading') {
      if (typeof window !== 'undefined') {
        sessionStorage.setItem('staybuddy_extranet_splash_shown', 'true');
      }
      setHasShownSplash(true);
    }
  }, [loading, status]);

  // Keep browser/mobile Back button inside Extranet previous step/tab/modal instead of exiting to main page
  const isPoppingPartnerRef = useRef(false);
  const partnerHistorySnapshotRef = useRef<{ tab: string; step: number }>({ tab: 'hotels', step: 1 });
  const partnerModalsRef = useRef({
    showOfflineBookingModal: false,
    extranetModal: null as any,
    inventoryModal: null as any,
    addRoomModal: null as any,
    selectedBookingModal: null as any,
    activeTab: 'hotels',
    formStep: 1,
  });

  useEffect(() => {
    partnerModalsRef.current = {
      showOfflineBookingModal,
      extranetModal,
      inventoryModal,
      addRoomModal,
      selectedBookingModal,
      activeTab,
      formStep,
    };
  }, [showOfflineBookingModal, extranetModal, inventoryModal, addRoomModal, selectedBookingModal, activeTab, formStep]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (isPoppingPartnerRef.current) {
      isPoppingPartnerRef.current = false;
      return;
    }
    const prev = partnerHistorySnapshotRef.current;
    const changedTabOrStep = prev.tab !== activeTab || prev.step !== formStep;
    const openedModal = Boolean(showOfflineBookingModal || extranetModal || inventoryModal || addRoomModal || selectedBookingModal);
    if (changedTabOrStep || openedModal) {
      try {
        window.history.pushState(
          { ...(window.history.state || {}), partnerExtranet: true, tab: activeTab, step: formStep },
          '',
          `${window.location.pathname}${window.location.search}#${activeTab}${activeTab === 'add-hotel' ? `-step${formStep}` : ''}`
        );
      } catch (_) {}
      partnerHistorySnapshotRef.current = { tab: activeTab, step: formStep };
    }
  }, [activeTab, formStep, showOfflineBookingModal, extranetModal, inventoryModal, addRoomModal, selectedBookingModal]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePartnerPopState = (e: PopStateEvent) => {
      const cur = partnerModalsRef.current;
      if (cur.showOfflineBookingModal) {
        isPoppingPartnerRef.current = true;
        setShowOfflineBookingModal(false);
        return;
      }
      if (cur.extranetModal) {
        isPoppingPartnerRef.current = true;
        setExtranetModal(null);
        return;
      }
      if (cur.inventoryModal) {
        isPoppingPartnerRef.current = true;
        setInventoryModal(null);
        return;
      }
      if (cur.addRoomModal) {
        isPoppingPartnerRef.current = true;
        setAddRoomModal(null);
        return;
      }
      if (cur.selectedBookingModal) {
        isPoppingPartnerRef.current = true;
        setSelectedBookingModal(null);
        return;
      }
      if (cur.activeTab === 'add-hotel' && cur.formStep > 1) {
        isPoppingPartnerRef.current = true;
        const prevStep = cur.formStep - 1;
        partnerHistorySnapshotRef.current = { tab: 'add-hotel', step: prevStep };
        setFormStep(prevStep);
        return;
      }
      if (cur.activeTab !== 'hotels') {
        isPoppingPartnerRef.current = true;
        const targetTab = (e.state && e.state.partnerExtranet && e.state.tab && e.state.tab !== cur.activeTab)
          ? e.state.tab
          : 'hotels';
        partnerHistorySnapshotRef.current = { tab: targetTab, step: 1 };
        setActiveTab(targetTab);
      }
    };
    window.addEventListener('popstate', handlePartnerPopState);
    return () => window.removeEventListener('popstate', handlePartnerPopState);
  }, []);

  async function fetchData(showLoadingIndicator = !hasShownSplash) {
    if (showLoadingIndicator) setLoading(true);
    const partnerId = (session?.user as any)?.id || (session?.user as any)?.email;
    const role = (session?.user as any)?.role;
    const isAdmin = role === 'admin' || session?.user?.email?.toLowerCase().includes('staybuddy') || session?.user?.name?.toLowerCase().includes('stay buddy');

    try {
      let h: any[] = [];
      let allBookings: any[] = [];

      if (isAdmin) {
        // Admin gets full 19 property inventory and all bookings
        const [adminHotelsRes, adminBookingsRes] = await Promise.allSettled([
          fetch('/api/admin/hotels').then(r => r.ok ? r.json() : null),
          fetch('/api/admin/bookings').then(r => r.ok ? r.json() : null),
        ]);

        if (adminHotelsRes.status === 'fulfilled' && adminHotelsRes.value?.hotels?.length) {
          h = adminHotelsRes.value.hotels;
        } else {
          // Fallback to standard hotels route
          const stdRes = await fetch('/api/hotels?status=all&limit=50', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null);
          if (stdRes?.hotels?.length) h = stdRes.hotels;
        }

        if (adminBookingsRes.status === 'fulfilled' && adminBookingsRes.value?.bookings?.length) {
          allBookings = adminBookingsRes.value.bookings;
        } else {
          const stdBRes = await fetch('/api/bookings?limit=50').then(r => r.ok ? r.json() : null).catch(() => null);
          if (stdBRes?.bookings?.length) allBookings = stdBRes.bookings;
        }
      } else {
        // Partner gets properties associated with their ID or email
        const hotelUrl = `/api/hotels?partnerId=${encodeURIComponent(partnerId || '')}&status=all&limit=50`;
        const bookingUrl = `/api/bookings?partnerId=${encodeURIComponent(partnerId || '')}&limit=50`;
        const [hotelData, bookingData] = await Promise.all([
          fetch(hotelUrl, { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null),
          fetch(bookingUrl, { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null)
        ]);
        h = hotelData?.hotels || [];
        allBookings = bookingData?.bookings || [];

        // If 0 hotels returned by id, try partner email if different
        if (h.length === 0 && session?.user?.email && session?.user?.email !== partnerId) {
          const emailHotelData = await fetch(`/api/hotels?partnerId=${encodeURIComponent(session.user.email)}&status=all&limit=50`, { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null);
          if (emailHotelData?.hotels?.length) h = emailHotelData.hotels;
        }
      }

      // Safe fallback for admin/onboarding roles if database was temporarily busy
      if (isAdmin) {
        if (h.length === 0) h = VERIFIED_HOTELS;
        if (allBookings.length === 0) allBookings = VERIFIED_BOOKINGS;
      }

      // Check if we received live data or need to fall back to localStorage
      if (h.length > 0) {
        setHotels(h);
        setIsServingCache(false);
        try { localStorage.setItem('staybuddy_partner_hotels_cache', JSON.stringify(h)); } catch (_) {}
      } else {
        // Fallback to cached hotels
        try {
          const cached = localStorage.getItem('staybuddy_partner_hotels_cache');
          if (cached) {
            const parsed = JSON.parse(cached);
            if (Array.isArray(parsed) && parsed.length > 0) {
              setHotels(parsed);
              h = parsed;
              setIsServingCache(true);
            }
          }
        } catch (_) {}
      }

      if (allBookings.length > 0) {
        setBookings(allBookings);
        try { localStorage.setItem('staybuddy_partner_bookings_cache', JSON.stringify(allBookings)); } catch (_) {}
      } else {
        // Fallback to cached bookings
        try {
          const cachedB = localStorage.getItem('staybuddy_partner_bookings_cache');
          if (cachedB) {
            const parsedB = JSON.parse(cachedB);
            if (Array.isArray(parsedB) && parsedB.length > 0) {
              setBookings(parsedB);
              allBookings = parsedB;
              setIsServingCache(true);
            }
          }
        } catch (_) {}
      }

      const revenue = allBookings.filter((bk: any) => bk.paymentStatus === 'paid' || bk.status === 'confirmed' || bk.status === 'completed').reduce((sum: number, bk: any) => {
        const b2b = Number(bk.totalPartnerPrice) > 0 
          ? Number(bk.totalPartnerPrice) 
          : (Number(bk.partnerPricePerNight) > 0 ? Number(bk.partnerPricePerNight) * (Number(bk.nights) || 1) * (Number(bk.rooms) || 1) : Math.round(Number(bk.totalPrice || 0) / 1.15));
        return sum + b2b;
      }, 0);

      setStats({
        totalHotels: h.length,
        totalBookings: allBookings.length,
        totalRevenue: revenue,
        pendingHotels: h.filter((h: any) => h.status === 'pending').length,
      });
    } catch (e) {
      console.error('fetchData error:', e);
      try {
        const cachedH = localStorage.getItem('staybuddy_partner_hotels_cache');
        const cachedB = localStorage.getItem('staybuddy_partner_bookings_cache');
        if (cachedH) setHotels(JSON.parse(cachedH));
        if (cachedB) setBookings(JSON.parse(cachedB));
        setIsServingCache(true);
      } catch (_) {}
    } finally {
      if (showLoadingIndicator) setLoading(false);
    }
  }

  async function handleAddHotel(e: React.FormEvent) {
    e.preventDefault();
    setAddError(''); setAddSuccess('');
    setAddLoading(true);

    try {
      const partnerId = (session?.user as any)?.id || (session?.user as any)?.email;
      if (!partnerId) {
        setAddError('You must be logged in as a partner to submit a property. Please log in again.');
        setAddLoading(false);
        return;
      }

      if (!hotelForm.name.trim()) {
        setAddError('Please enter the Property Name in Step 1.');
        setFormStep(1);
        setAddLoading(false);
        return;
      }
      if (!hotelForm.city.trim()) {
        setAddError('Please enter the City in Step 2.');
        setFormStep(2);
        setAddLoading(false);
        return;
      }
      if (!hotelForm.description.trim()) {
        setAddError('Please enter a Description in Step 1.');
        setFormStep(1);
        setAddLoading(false);
        return;
      }

      const finalLocation = hotelForm.location || [hotelForm.area, hotelForm.city].filter(Boolean).join(', ');
      const roomPhotos = (hotelForm.rooms || []).flatMap((r: any) => Array.isArray(r.images) ? r.images : []).filter(Boolean);
      let finalHotelImages = Array.isArray(hotelForm.images) ? [...hotelForm.images] : [];
      if (finalHotelImages.length === 0 && roomPhotos.length > 0) {
        finalHotelImages = Array.from(new Set(roomPhotos));
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 25000); // 25s safety limit

      const res = await fetch('/api/hotels', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({ 
          ...hotelForm, 
          images: finalHotelImages,
          location: finalLocation, 
          partnerId, 
          starRating: parseInt(hotelForm.starRating) || 3
        }),
      });
      clearTimeout(timeoutId);

      let data: any = {};
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        data = await res.json();
      } else {
        const text = await res.text();
        data = { error: text || `Server error (${res.status})` };
      }

      if (!res.ok) { 
        setAddError(data.error || 'Failed to add property. Please verify your details.'); 
        return; 
      }

      setAddSuccess('🎉 Property submitted for approval! Our team will review it within 24 hours.');
      setHotelForm({ name: '', description: '', location: '', city: '', area: '', country: 'India', address: '', lat: '', lng: '', propertyType: 'Hotel', category: 'standard', starRating: '3', checkInTime: '14:00', checkOutTime: '11:00', totalPropertyRooms: '', staybuddyAllocation: '', totalFloors: '', contactName: '', contactDesignation: '', contactPhone: '', contactEmail: '', resortTheme: 'Beachfront Resort', resortAcreage: '', dayOutingAvailable: false, transitHubs: null as any, amenities: [], roomAmenities: [], extraAmenities: '', policies: '', images: [], rooms: [] });
      setFormStep(1);
      fetchData();
      setTimeout(() => setActiveTab('hotels'), 2500);
    } catch (err: any) {
      console.error('Error submitting hotel:', err);
      if (err.name === 'AbortError') {
        setAddError('Submission timed out. Please check your internet connection and try again.');
      } else {
        setAddError(err.message || 'Network error occurred while submitting. Please try again.');
      }
    } finally {
      setAddLoading(false);
    }
  }

  async function handleAddRoom(e: React.FormEvent) {
    e.preventDefault();
    const numSingle = parseInt(roomForm.priceSingle) || 0;
    const numDouble = parseInt(roomForm.priceDouble) || 0;
    const numTriple = parseInt(roomForm.priceTriple) || 0;
    const dynamicMaxGuests = numTriple > 0 ? 3 : (numDouble > 0 ? 2 : (numSingle > 0 ? 1 : 2));
    const dynamicBedType = dynamicMaxGuests === 1 ? 'Single' : (roomForm.bedType || 'Double');

    const isUserAdmin = Boolean((session?.user as any)?.role === 'admin' || session?.user?.email?.toLowerCase().includes('staybuddy'));

    const res = await fetch('/api/rooms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        ...roomForm, 
        hotelId: addRoomModal, 
        priceSingle: numSingle, 
        priceDouble: numDouble, 
        priceTriple: numTriple, 
        b2bPrice: numDouble || numSingle || 0, 
        maxGuests: dynamicMaxGuests,
        bedType: dynamicBedType, 
        totalRooms: roomForm.totalRooms !== '' ? Math.max(0, parseInt(roomForm.totalRooms) || 0) : 0, 
        staybuddyAllocation: roomForm.staybuddyAllocation !== '' ? Math.max(0, parseInt(roomForm.staybuddyAllocation) || 0) : 0,
        size: roomForm.size ? parseInt(roomForm.size) : undefined,
        images: roomForm.images.split('\n').filter(i => i.trim() !== ''),
        isAdmin: isUserAdmin
      }),
    });
    if (res.ok) { setAddRoomModal(null); setRoomForm({ type: 'Standard', description: '', priceSingle: '', priceDouble: '', priceTriple: '', b2bPrice: '', ratePlan: 'EP', maxGuests: '3', bedType: 'Double', size: '', totalRooms: '0', staybuddyAllocation: '0', images: '' }); }
  }

  async function openInventory(hotel: any, dateToFetch?: string) {
    const targetDate = dateToFetch || inventoryDate;
    setInventoryModal(hotel);
    setLoadingRooms(true);
    setExpandedRoomBookings(null);
    try {
      const res = await fetch(`/api/rooms?hotelId=${hotel._id}&date=${targetDate}`);
      const data = await res.json();
      setHotelRooms(data.rooms || []);
      setInventoryMeta({
        isToday: data.isToday !== false,
        todayStr: data.todayStr || targetDate,
        targetDate: data.targetDate || targetDate
      });
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingRooms(false);
    }
  }

  async function handleInventoryDateChange(newDate: string) {
    setInventoryDate(newDate);
    if (inventoryModal) {
      setLoadingRooms(true);
      try {
        const res = await fetch(`/api/rooms?hotelId=${inventoryModal._id}&date=${newDate}`);
        const data = await res.json();
        setHotelRooms(data.rooms || []);
        setInventoryMeta({
          isToday: data.isToday !== false,
          todayStr: data.todayStr || newDate,
          targetDate: data.targetDate || newDate
        });
      } catch (e) {
        console.error(e);
      } finally {
        setLoadingRooms(false);
      }
    }
  }

  async function saveRoomInventory(roomIndex: number, field: string, value: any) {
    const room = hotelRooms[roomIndex];
    const newRooms = [...hotelRooms];
    const updates: any = { [field]: value };
    if (field === 'priceDouble') {
      updates.b2bPrice = Number(value) || Number(room.priceSingle) || 0;
    } else if (field === 'priceSingle' && !room.priceDouble) {
      updates.b2bPrice = Number(value) || 0;
    }
    newRooms[roomIndex] = { ...room, ...updates };
    setHotelRooms(newRooms);
    
    try {
      const isUserAdmin = Boolean((session?.user as any)?.role === 'admin' || session?.user?.email?.toLowerCase().includes('staybuddy'));
      await fetch('/api/rooms', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomId: room._id, ...updates, isAdmin: isUserAdmin })
      });
      // Refresh with current date view to keep smart availability in exact sync
      if (inventoryModal) {
        const refRes = await fetch(`/api/rooms?hotelId=${inventoryModal._id}&date=${inventoryDate}`);
        const refData = await refRes.json();
        if (refData.rooms) setHotelRooms(refData.rooms);
      }
    } catch (e) {
      console.error(e);
    }
  }

  async function updateHotelStatus(id: string, updates: any) {
    setApproveLoading(id);
    const isUserAdmin = Boolean((session?.user as any)?.role === 'admin' || session?.user?.email?.toLowerCase().includes('staybuddy'));
    const isUserOnboarder = Boolean((session?.user as any)?.role === 'onboarder' || (session?.user as any)?.isOnboarder);
    const payload = {
      ...updates,
      isAdmin: isUserAdmin,
      isAdminAction: isUserAdmin,
      isOnboarder: !isUserAdmin && isUserOnboarder,
      updatedBy: session?.user?.name || session?.user?.email || (isUserAdmin ? 'Admin' : 'Onboarder')
    };
    const res = await fetch(`/api/hotels/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const data = await res.json().catch(() => ({}));
    try {
      localStorage.setItem('staybuddy_hotels_sync', String(Date.now()));
    } catch (_) {}
    setApproveLoading(null);
    fetchData(false);
    return { ok: res.ok, data };
  }

  async function openExtranetModal(hotel: any) {
    setExtranetModal(hotel);
    setExtranetModalTab('property');
    try {
      const res = await fetch(`/api/hotels/${hotel._id}`, { cache: 'no-store' });
      const data = await res.json();
      if (data.hotel) {
        const fetchedRooms = data.rooms || [];
        const roomPhotos = fetchedRooms.flatMap((r: any) => Array.isArray(r.images) ? r.images : []).filter(Boolean);
        let propertyPhotos = Array.isArray(data.hotel.images) ? [...data.hotel.images] : [];
        if (propertyPhotos.length === 0 && roomPhotos.length > 0) {
          propertyPhotos = Array.from(new Set(roomPhotos));
        }
        setExtranetModal({
          ...data.hotel,
          images: propertyPhotos,
          rooms: fetchedRooms
        });
      }
    } catch (e) {
      console.error('Error fetching extranet hotel data:', e);
    }
  }

  function getExtranetLocation() {
    if (!navigator.geolocation) {
      alert("Geolocation is not supported by your browser");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const lat = position.coords.latitude.toFixed(6);
        const lng = position.coords.longitude.toFixed(6);
        setExtranetModal((p: any) => ({ ...p, lat, lng }));
      },
      (err) => {
        alert("Could not access location: " + err.message);
      }
    );
  }

  async function generateExtranetAIDescription() {
    if (!extranetModal) return;
    setExtranetAiLoading(true);
    try {
      const res = await fetch('/api/partner/ai-description', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: extranetModal.name,
          propertyType: extranetModal.propertyType,
          starRating: extranetModal.starRating,
          category: extranetModal.category,
          totalPropertyRooms: extranetModal.totalPropertyRooms,
          city: extranetModal.city,
          area: extranetModal.area,
          address: extranetModal.address,
          lat: extranetModal.lat,
          lng: extranetModal.lng
        })
      });
      const data = await res.json();
      if (data.description) {
        setExtranetModal((p: any) => ({
          ...p,
          description: data.description,
          transitHubs: data.transitHubs || p.transitHubs
        }));
      }
    } catch (e) {
      console.error('Error generating AI description:', e);
    } finally {
      setExtranetAiLoading(false);
    }
  }

  // ===== SMART INVENTORY BLOCKING LOGIC =====
  function getTodayStr() {
    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function getTomorrowStr() {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function getWeekendRange() {
    const now = new Date();
    const currentDay = now.getDay();
    const daysUntilSaturday = (6 - currentDay + 7) % 7 || 7;
    const saturday = new Date(now);
    saturday.setDate(now.getDate() + (daysUntilSaturday === 0 ? 0 : daysUntilSaturday));
    const sunday = new Date(saturday);
    sunday.setDate(saturday.getDate() + 1);
    return {
      start: saturday.toISOString().split('T')[0],
      end: sunday.toISOString().split('T')[0],
    };
  }

  function get7DaysRange() {
    const now = new Date();
    const start = now.toISOString().split('T')[0];
    const endD = new Date(now);
    endD.setDate(now.getDate() + 7);
    return {
      start,
      end: endD.toISOString().split('T')[0],
    };
  }

  async function openBlockModal(hotel: any) {
    setBlockModalHotel(hotel);
    const today = getTodayStr();
    setShowBlockDatePicker(false);
    setBlockActiveDateSelection('checkIn');
    setBlockForm({
      blockScope: 'property',
      roomId: 'all',
      roomType: 'Entire Property',
      roomsCount: 1,
      startDate: today,
      endDate: today,
      isEntireDay: true,
      reason: 'Walk-in / Offline Booking',
      customReason: '',
    });

    try {
      const res = await fetch(`/api/rooms?hotelId=${hotel._id}`);
      const data = await res.json();
      setBlockHotelRooms(data.rooms || []);
    } catch (e) {
      console.error('Error fetching rooms for block modal:', e);
      setBlockHotelRooms([]);
    }

    setLoadingBlocks(true);
    try {
      const res = await fetch(`/api/hotels/block?hotelId=${hotel._id}`);
      const data = await res.json();
      setExistingBlocks(data.blocks || []);
    } catch (e) {
      console.error('Error fetching blocks:', e);
      setExistingBlocks([]);
    } finally {
      setLoadingBlocks(false);
    }
  }

  async function handleCreateBlock(e: React.FormEvent) {
    e.preventDefault();
    if (!blockModalHotel) return;

    if (!blockForm.startDate || !blockForm.endDate) {
      alert('Please select both Start Date and End Date');
      return;
    }
    if (blockForm.endDate < blockForm.startDate) {
      alert('End Date cannot be earlier than Start Date');
      return;
    }

    setBlockLoading(true);
    try {
      let resolvedRoomId = 'all';
      let resolvedRoomType = 'Entire Property';
      let resolvedRoomsCount: string | number = 'all';

      if (blockForm.blockScope === 'room') {
        resolvedRoomId = blockForm.roomId;
        const targetRoom = blockHotelRooms.find((r: any) => r._id === blockForm.roomId);
        resolvedRoomType = targetRoom?.type || 'Selected Room';
        resolvedRoomsCount = Math.max(1, Number(blockForm.roomsCount) || 1);
      }

      const finalReason = blockForm.reason === 'Other'
        ? (blockForm.customReason.trim() || 'Manual Extranet Block')
        : blockForm.reason;

      const payload = {
        hotelId: blockModalHotel._id,
        roomId: resolvedRoomId,
        roomType: resolvedRoomType,
        roomsCount: resolvedRoomsCount,
        startDate: blockForm.startDate,
        endDate: blockForm.endDate,
        isEntireDay: blockForm.isEntireDay,
        reason: finalReason,
        blockType: blockForm.blockScope,
      };

      const res = await fetch('/api/hotels/block', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to create block');
      }

      const blocksRes = await fetch(`/api/hotels/block?hotelId=${blockModalHotel._id}`);
      const blocksData = await blocksRes.json();
      setExistingBlocks(blocksData.blocks || []);

      fetchData(false);
      fetchAllPartnerBlocks();
      alert('Inventory block successfully activated!');
    } catch (err: any) {
      console.error('Block creation error:', err);
      alert(err.message || 'Failed to create block');
    } finally {
      setBlockLoading(false);
    }
  }

  async function handleDeleteBlock(blockId: string) {
    if (!blockModalHotel) return;
    if (!confirm('Are you sure you want to release this inventory block and make these dates bookable?')) return;

    try {
      const res = await fetch(`/api/hotels/block?blockId=${blockId}&hotelId=${blockModalHotel._id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to delete block');
      }

      setExistingBlocks(prev => prev.filter(b => b._id !== blockId));
      fetchData(false);
      fetchAllPartnerBlocks();
    } catch (err: any) {
      console.error('Block delete error:', err);
      alert(err.message || 'Failed to unblock inventory');
    }
  }

  async function fetchAllPartnerBlocks() {
    if (!hotels || hotels.length === 0) return;
    setLoadingAllBlocks(true);
    try {
      const res = await fetch(`/api/hotels/block?hotelId=all`);
      const data = await res.json();
      if (data.blocks) {
        const hotelNameMap = new Map(hotels.map(h => [h._id, { name: h.name, city: h.city }]));
        const enriched = data.blocks.map((b: any) => {
          const info = hotelNameMap.get(b.hotelId);
          return { ...b, hotelName: info?.name || b.hotelName || 'Property', hotelCity: info?.city || '' };
        });
        setAllPartnerBlocks(enriched);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingAllBlocks(false);
    }
  }

  const toggleAmenity = (a: string) => setHotelForm(p => ({ ...p, amenities: p.amenities.includes(a) ? p.amenities.filter(x => x !== a) : [...p.amenities, a] }));

  const [uploadingImage, setUploadingImage] = useState(false);

  async function handleMultipleImageUpload(e: React.ChangeEvent<HTMLInputElement>, callback: (urls: string[]) => void) {
    const rawFiles = Array.from(e.target.files || []);
    if (!rawFiles.length) return;
    setUploadingImage(true);
    try {
      // Downsample large camera photos client-side to ~80-120KB web images in milliseconds
      const compressedFiles = await Promise.all(rawFiles.map(f => compressImage(f)));
      const formData = new FormData();
      compressedFiles.forEach(f => formData.append('files', f));

      const res = await fetch('/api/upload', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (data.urls && data.urls.length > 0) {
        callback(data.urls);
      } else if (data.url) {
        callback([data.url]);
      } else {
        alert(data.error || 'Failed to upload images');
      }
    } catch (err) {
      console.error('Image upload error:', err);
      alert('Failed to upload images. Please check your connection and try again.');
    } finally {
      setUploadingImage(false);
      e.target.value = ''; // Reset input
    }
  }

  async function handleDeleteHotel(hotelId: string) {
    if (!hotelId) return;
    setDeleteLoading(true);
    try {
      const res = await fetch(`/api/hotels/${hotelId}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || 'Failed to delete property');
        return;
      }
      setDeleteHotelModal(null);
      if (extranetModal?._id === hotelId) {
        setExtranetModal(null);
      }
      await fetchData();
    } catch (err: any) {
      console.error('Delete hotel error:', err);
      alert('Error deleting property. Please check your connection.');
    } finally {
      setDeleteLoading(false);
    }
  }

  if (status === 'authenticated' && (session.user as any)?.role === 'partner' && (session.user as any)?.partnerStatus !== 'approved') {
    return (
      <div style={{ 
        minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        background: 'linear-gradient(135deg, #fff7ed, white)', position: 'fixed', inset: 0, zIndex: 9999
      }}>
        <div className="card fade-in" style={{ padding: '32px', maxWidth: '600px', width: '90%', boxShadow: '0 20px 40px rgba(0,0,0,0.1)', borderTop: '4px solid var(--brand-600)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '24px' }}>
            <Logo size="lg" />
          </div>
          <h2 style={{ color: '#0f172a', margin: '0 0 16px 0', fontSize: '1.6rem', fontWeight: 800, textAlign: 'center' }}>StayBuddy Partner Agreement</h2>
          
          <div style={{ background: '#f8fafc', padding: '20px', borderRadius: '12px', marginBottom: '24px', border: '1px solid #e2e8f0', maxHeight: '300px', overflowY: 'auto' }}>
            <h4 style={{ fontSize: '1rem', color: '#1e293b', marginBottom: '12px' }}>Terms & Conditions</h4>
            <div style={{ color: '#475569', fontSize: '0.9rem', lineHeight: 1.6 }}>
              <p style={{ marginBottom: '8px' }}><strong>1. B2B Inventory Model:</strong> You can add inventory on a daily basis (available rooms). If missed, the system will automatically roll over and continue the inventory provided during onboarding.</p>
              <p style={{ marginBottom: '8px' }}><strong>2. Commission Charge:</strong> StayBuddy will not charge any commission from the owner currently. Properties can be listed free of cost.</p>
              <p style={{ marginBottom: '8px' }}><strong>3. B2B Price:</strong> When defining B2B prices, partners must provide the best available market price for Business-to-Business.</p>
              <p style={{ marginBottom: '8px' }}><strong>4. Cancellation Policy:</strong> Before 48 hours: No cancellation fee. Before 24 hours: StayBuddy will charge 50% of the booking price. Same Day: No refund will be given.</p>
              <p style={{ marginBottom: '8px' }}><strong>5. Pay Out Policy:</strong> For bookings made a week in advance, payout will be done at the time of check-in or earlier. Same-day bookings will be cleared 48 hours after the booking is made.</p>
              <p style={{ marginBottom: '8px' }}><strong>6. Room Confirmation:</strong> When a room is confirmed via StayBuddy, the hotel must block the room immediately.</p>
              <p style={{ marginBottom: '8px' }}><strong>7. Room Blocking:</strong> A room blocking option is provided in the dashboard to avoid overflow and double bookings.</p>
            </div>
          </div>

          <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem', lineHeight: 1.5, textAlign: 'center', marginBottom: '24px' }}>
            By clicking "I Agree", you accept the StayBuddy Partner Terms & Conditions and will instantly unlock your Extranet Dashboard to list your properties.
            <br/><br/>
            <a href="/partner-agreement" target="_blank" style={{ color: 'var(--brand-600)', fontWeight: 600, textDecoration: 'underline' }}>📄 View Printable Agreement / PDF</a>
          </p>

          <button 
            type="button" 
            className="btn btn-primary" 
            style={{ width: '100%', padding: '14px', fontSize: '1.1rem', fontWeight: 700 }}
            onClick={async (e) => {
              const btn = e.currentTarget;
              btn.disabled = true;
              btn.innerHTML = 'Approving...';
              try {
                await fetch('/api/partner/agree', { method: 'POST' });
                // Instantly update the session state visually to reveal dashboard
                if (session && session.user) (session.user as any).partnerStatus = 'approved';
                fetchData();
              } catch (err) {
                console.error(err);
                btn.disabled = false;
                btn.innerHTML = 'I Agree & Continue';
              }
            }}
          >
            I Agree & Continue
          </button>
        </div>
      </div>
    );
  }

  // Only show the full-screen branded splash ONCE on the opening of the website/extranet session
  if (!hasShownSplash && (status === 'loading' || loading)) return (
    <div style={{ 
      minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      background: 'linear-gradient(135deg, #fff7ed, white)', position: 'fixed', inset: 0, zIndex: 9999
    }}>
      <div style={{ animation: 'pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <div style={{ transform: 'scale(1.2)', marginBottom: 'var(--space-4)' }}>
          <Logo size="lg" />
        </div>
        <h2 style={{ color: 'var(--brand-600)', margin: '0 0 12px 0', fontSize: '1.8rem', fontWeight: 800, letterSpacing: '-0.02em' }}>Welcome to StayBuddy Extranet</h2>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div className="spinner" style={{ width: 20, height: 20, borderColor: 'var(--brand-200)', borderTopColor: 'var(--brand-500)' }} />
          <span style={{ color: 'var(--text-secondary)', fontSize: '1rem' }}>Loading your dashboard...</span>
        </div>
      </div>
    </div>
  );

  const currentRole = (session?.user as any)?.role;
  const isAuthorizedPartnerRole =
    status === 'authenticated' &&
    (currentRole === 'partner' || currentRole === 'admin' || currentRole === 'onboarder' || currentRole === 'agent');

  if (status === 'unauthenticated' || (status === 'authenticated' && !isAuthorizedPartnerRole)) {
    return <HotelPartnerRegistration />;
  }

  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: 'var(--bg-secondary)', position: 'relative' }}>
      {/* Background sync indicator (subtle top line, never interrupts user) */}
      {loading && hasShownSplash && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          height: '3px',
          background: 'linear-gradient(90deg, #ea580c, #f59e0b, #ea580c)',
          backgroundSize: '200% 100%',
          animation: 'pulse 1.2s infinite',
          zIndex: 99999
        }} />
      )}
      {/* Sidebar Overlay for Mobile */}
      <div 
        className="admin-overlay" 
        style={{ display: isMobileMenuOpen ? 'block' : 'none' }}
        onClick={() => setIsMobileMenuOpen(false)}
      />

      {/* Sidebar */}
      <aside className={`sidebar admin-sidebar ${isMobileMenuOpen ? 'open' : ''}`} style={{ position: 'sticky', top: 0, height: '100vh', flexShrink: 0, background: 'var(--surface)', borderRight: '1px solid var(--border)', display: 'flex', flexDirection: 'column' }}>
        <div style={{ padding: 'var(--space-6)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <Logo size="md" />
          </div>
          <button 
            type="button"
            onClick={() => setIsMobileMenuOpen(false)}
            style={{ display: isMobileMenuOpen ? 'block' : 'none', background: 'none', border: 'none', fontSize: '1.4rem', cursor: 'pointer', padding: '4px 8px', color: 'var(--text-muted)' }}
            aria-label="Close menu"
          >
            ✕
          </button>
        </div>
        <nav className="sidebar-nav">
          <div className="sidebar-section-label">Management</div>
          {NAV_ITEMS.map(item => (
            <button key={item.id} className={`sidebar-link ${activeTab === item.id ? 'active' : ''}`} style={{ width: '100%', background: 'none', border: 'none' }}
              onClick={() => {
                setActiveTab(item.id);
                setIsMobileMenuOpen(false);
              }}>
              <span>{item.icon}</span> {item.label}
            </button>
          ))}
          <div className="sidebar-section-label" style={{ marginTop: 'var(--space-4)' }}>Account</div>
          <Link href="/profile" className="sidebar-link" onClick={() => setIsMobileMenuOpen(false)}>👤 Profile</Link>
          <Link href={hotels[0]?._id ? `/partner-agreement?hotelId=${hotels[0]._id}` : '/partner-agreement'} className="sidebar-link" target="_blank" onClick={() => setIsMobileMenuOpen(false)}>📜 Partner Agreement</Link>
          <Link href="/" className="sidebar-link" onClick={() => setIsMobileMenuOpen(false)}>🌐 View Site</Link>
        </nav>
        <div style={{ padding: 'var(--space-4)', borderTop: '1px solid var(--border)' }}>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 4 }}>Signed in as</div>
          <div style={{ fontWeight: 600, fontSize: '0.875rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{session?.user?.name}</div>
          <span className="badge badge-primary" style={{ marginTop: 4 }}>{((session?.user as any)?.role === 'admin') ? 'Admin' : 'Partner'}</span>
        </div>
      </aside>

      {/* Main Content */}
      <main className="admin-main" style={{ flex: 1, overflow: 'auto' }}>
        {/* Mobile Header Bar */}
        <div className="partner-mobile-bar" style={{ padding: '12px 16px', background: 'white', borderBottom: '1px solid var(--border)', alignItems: 'center', justifyContent: 'space-between', position: 'sticky', top: 0, zIndex: 100 }}>
          <button 
            type="button" 
            className="admin-menu-btn" 
            style={{ margin: 0, padding: '6px 14px', display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.9rem', fontWeight: 600 }}
            onClick={() => setIsMobileMenuOpen(true)}
          >
            ☰ Menu
          </button>
          <div style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--brand-600)' }}>
            {NAV_ITEMS.find(n => n.id === activeTab)?.label || 'Extranet'}
          </div>
          <Logo size="sm" />
        </div>
        <div style={{ padding: '20px 28px 48px' }}>

          {/* ===== STAYBUDDY HOTEL ONBOARDING SPECIALIST ANIMATED CARD ===== */}
          <OnboardingExecutiveCard
            user={session?.user || null}
            hotelsCount={hotels.length}
            onStartOnboarding={() => setActiveTab('add-hotel')}
            onViewHotels={() => setActiveTab('hotels')}
          />

          {/* ===== MY HOTELS ===== */}
          {activeTab === 'hotels' && (
            <div className="fade-in">
              {isServingCache && (
                <div style={{ background: '#fffbeb', border: '1px solid #fef3c7', padding: '10px 14px', borderRadius: 12, marginBottom: 16, fontSize: '0.8rem', color: '#92400e', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span>⚡</span>
                  <span><b>Cached Inventory Active:</b> Displaying verified properties &amp; bookings from local cache while cloud database refreshes.</span>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                <h1 style={{ margin: 0, fontSize: '1.85rem' }}>My Hotels</h1>
                <button className="btn btn-primary" onClick={() => setActiveTab('add-hotel')}>+ Add New Hotel</button>
              </div>

              {hotels.length === 0 ? (
                <div className="card" style={{ textAlign: 'center', padding: '80px 40px' }}>
                  <div style={{ fontSize: '3rem', marginBottom: 16 }}>🏨</div>
                  <h3>No Hotels Yet</h3>
                  <p style={{ color: 'var(--text-muted)', marginTop: 8 }}>Add your first hotel to start accepting bookings.</p>
                  <button className="btn btn-primary" style={{ marginTop: 20 }} onClick={() => setActiveTab('add-hotel')}>Add Your Hotel</button>
                </div>
              ) : hotels.length === 1 ? (
                /* Smart, Compact & Crystal Clear Property Card */
                <div className="card partner-hotel-spotlight-card" style={{
                  borderRadius: 16,
                  border: '1px solid #e2e8f0',
                  boxShadow: '0 4px 18px rgba(0,0,0,0.05)',
                  background: '#ffffff',
                  display: 'flex',
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 18,
                  padding: 16,
                  width: '100%',
                  marginBottom: 20,
                  flexWrap: 'wrap',
                }}>
                  {/* Left: Smart Compact Photo */}
                  <div style={{ position: 'relative', width: 190, height: 130, borderRadius: 12, overflow: 'hidden', background: '#0f172a', flexShrink: 0 }}>
                    {hotels[0].images?.[0] ? (
                      <img src={hotels[0].images[0]} alt={hotels[0].name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '2.5rem' }}>🏨</div>
                    )}
                    <div style={{ position: 'absolute', top: 8, right: 8 }}>
                      <span className={`badge ${hotels[0].status === 'approved' ? 'badge-success' : hotels[0].status === 'rejected' ? 'badge-danger' : 'badge-warning'}`} style={{ fontSize: '0.7rem', padding: '2px 8px', fontWeight: 800, textTransform: 'uppercase' }}>
                        {hotels[0].status}
                      </span>
                    </div>
                  </div>

                  {/* Center: Crystal Clear Details & Metrics */}
                  <div style={{ flex: '1 1 320px', minWidth: 240, display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <h2 style={{ fontSize: '1.25rem', fontWeight: 800, margin: 0, color: '#0f172a', lineHeight: 1.2 }}>{hotels[0].name}</h2>
                      <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#2563eb', background: '#eff6ff', padding: '2px 8px', borderRadius: 6, border: '1px solid #dbeafe' }}>
                        ID: {hotels[0].hotelId || hotels[0]._id?.slice(-8)}
                      </span>
                      {hotels[0].starRating > 0 && (
                        <span style={{ fontSize: '0.75rem', color: '#f59e0b', fontWeight: 700 }}>
                          {'★'.repeat(hotels[0].starRating)}
                        </span>
                      )}
                    </div>
                    <p style={{ color: '#64748b', fontSize: '0.82rem', margin: 0, display: 'flex', alignItems: 'center', gap: 4 }}>
                      <span>📍</span>
                      <span>{hotels[0].area ? `${hotels[0].area}, ` : ''}{hotels[0].city}, {hotels[0].country}</span>
                    </p>

                    {hotels[0].status === 'rejected' && hotels[0].rejectionReason && (
                      <div className="alert alert-error" style={{ fontSize: '0.75rem', padding: '6px 10px', margin: 0 }}>⚠️ Rejection Reason: {hotels[0].rejectionReason}</div>
                    )}
                    {hotels[0].status === 'pending' && (
                      <div className="alert alert-warning" style={{ fontSize: '0.75rem', padding: '6px 10px', margin: 0 }}>⏳ Property is currently under review by admin.</div>
                    )}

                    {/* Compact Metrics Row */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', padding: '6px 12px', background: '#f8fafc', borderRadius: 8, border: '1px solid #f1f5f9', fontSize: '0.78rem' }}>
                      <div>
                        <span style={{ color: '#047857', fontWeight: 600 }}>B2B Rate: </span>
                        <strong style={{ color: '#047857', fontSize: '0.88rem' }}>{hotels[0].startingB2BPrice ? `₹${hotels[0].startingB2BPrice}` : (hotels[0].startingPrice ? `₹${hotels[0].startingPrice}` : 'N/A')}</strong>
                        <span style={{ color: '#94a3b8', fontSize: '0.7rem' }}> /night</span>
                      </div>
                      <div style={{ width: 1, height: 14, background: '#cbd5e1' }} />
                      <div>
                        <span style={{ color: '#64748b' }}>Rooms: </span>
                        <strong style={{ color: '#0f172a' }}>{hotels[0].rooms?.length || 0} Listed</strong>
                      </div>
                      <div style={{ width: 1, height: 14, background: '#cbd5e1' }} />
                      <div>
                        <span style={{ color: '#64748b' }}>Status: </span>
                        <strong style={{ color: hotels[0].isBlocked ? '#dc2626' : '#16a34a' }}>
                          {hotels[0].isBlocked ? '🚫 Blocked' : '🟢 Live & Bookable'}
                        </strong>
                      </div>
                    </div>

                    {/* Footer Links */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 2 }}>
                      <Link
                        href={`/partner-agreement?hotelId=${hotels[0]._id}`}
                        target="_blank"
                        style={{
                          fontSize: '0.76rem',
                          color: '#2563eb',
                          textDecoration: 'none',
                          fontWeight: 600,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4
                        }}
                      >
                        📜 View Partner Agreement →
                      </Link>
                      <button
                        type="button"
                        onClick={() => setDeleteHotelModal(hotels[0])}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: '#e11d48',
                          fontSize: '0.76rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                          padding: 0,
                          textDecoration: 'underline'
                        }}
                      >
                        🗑️ Delete Property
                      </button>
                    </div>
                  </div>

                  {/* Right: Smart 2x2 Action Grid */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, width: 270, flexShrink: 0 }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ padding: '9px 8px', fontSize: '0.82rem', fontWeight: 700, justifyContent: 'center', display: 'flex', alignItems: 'center', gap: 5, borderRadius: 10, whiteSpace: 'nowrap' }}
                      onClick={() => openInventory(hotels[0])}
                    >
                      <span>📅</span>
                      <span>Inventory</span>
                    </button>

                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ padding: '9px 8px', fontSize: '0.82rem', fontWeight: 700, justifyContent: 'center', background: 'white', border: '1px solid #cbd5e1', display: 'flex', alignItems: 'center', gap: 5, borderRadius: 10, whiteSpace: 'nowrap' }}
                      onClick={() => setAddRoomModal(hotels[0]._id)}
                    >
                      <span>➕</span>
                      <span>Add Room</span>
                    </button>

                    <button
                      type="button"
                      className="btn btn-outline"
                      style={{ padding: '9px 8px', fontSize: '0.82rem', fontWeight: 700, justifyContent: 'center', border: '1px solid var(--brand-500)', color: 'var(--brand-600)', background: 'white', display: 'flex', alignItems: 'center', gap: 5, borderRadius: 10, whiteSpace: 'nowrap' }}
                      onClick={() => setExtranetIntroTarget(hotels[0])}
                    >
                      <span>⚙️</span>
                      <span>Extranet CRM</span>
                    </button>

                    <button
                      type="button"
                      style={{
                        padding: '9px 8px',
                        fontSize: '0.82rem',
                        fontWeight: 700,
                        background: hotels[0].isBlocked ? '#fef2f2' : '#fff7ed',
                        color: hotels[0].isBlocked ? '#dc2626' : '#ea580c',
                        border: hotels[0].isBlocked ? '1px solid #fca5a5' : '1px solid #fdba74',
                        borderRadius: 10,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 5,
                        whiteSpace: 'nowrap'
                      }}
                      onClick={() => openBlockModal(hotels[0])}
                    >
                      <span>{hotels[0].isBlocked ? '🚫' : '🔒'}</span>
                      <span>{hotels[0].isBlocked ? 'Blocked' : 'Smart Block'}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 'var(--space-6)', width: '100%' }}>
                  {hotels.map(hotel => (
                    <div key={hotel._id} className="card" style={{ overflow: 'hidden', display: 'flex', flexDirection: 'column', border: 'none', boxShadow: 'var(--shadow-md)' }}>
                      <div style={{ position: 'relative' }}>
                        {hotel.images?.[0] ? (
                          <img src={hotel.images[0]} alt={hotel.name} style={{ width: '100%', height: 200, objectFit: 'cover' }} />
                        ) : (
                          <div style={{ width: '100%', height: 200, background: 'linear-gradient(135deg, var(--brand-100), var(--brand-200))', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '3rem' }}>🏨</div>
                        )}
                        <div style={{ position: 'absolute', top: 12, right: 12, display: 'flex', gap: 6, alignItems: 'center' }}>
                          <span className={`badge ${hotel.status === 'approved' ? 'badge-success' : hotel.status === 'rejected' ? 'badge-danger' : 'badge-warning'}`} style={{ boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>{hotel.status}</span>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeleteHotelModal(hotel);
                          }}
                          title="Delete entire property"
                          style={{
                            position: 'absolute',
                            top: 12,
                            left: 12,
                            background: 'rgba(255, 255, 255, 0.95)',
                            border: '1px solid #fecdd3',
                            borderRadius: '8px',
                            padding: '4px 10px',
                            fontSize: '0.78rem',
                            fontWeight: 700,
                            color: '#e11d48',
                            cursor: 'pointer',
                            boxShadow: '0 2px 8px rgba(0,0,0,0.12)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 4
                          }}
                        >
                          🗑️ Delete
                        </button>
                      </div>
                      <div className="card-body" style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
                        <div style={{ marginBottom: 16 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
                            {(() => {
                              const ptCfg = getPropertyTypeConfig(hotel.propertyType);
                              return (
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '2px 9px', borderRadius: 999, background: ptCfg.badgeBg, color: ptCfg.badgeColor, fontSize: '0.72rem', fontWeight: 700 }}>
                                  <span>{ptCfg.icon}</span>
                                  <span>{ptCfg.label}</span>
                                </span>
                              );
                            })()}
                            {hotel.propertyType === 'Resort' && hotel.resortTheme && (
                              <span style={{ padding: '2px 8px', borderRadius: 999, background: '#f0fdfa', color: '#0f766e', border: '1px solid #99f6e4', fontSize: '0.7rem', fontWeight: 700 }}>
                                {hotel.resortTheme}
                              </span>
                            )}
                          </div>
                          <h3 style={{ fontSize: '1.1rem', margin: '0 0 4px 0' }}>{hotel.name}</h3>
                          <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', margin: 0 }}>📍 {hotel.city}, {hotel.country}</p>
                          <div style={{ fontSize: '0.8rem', color: 'var(--brand-600)', fontWeight: 600, marginTop: 4 }}>Hotel ID: {hotel.hotelId || hotel._id?.slice(-8)}</div>
                        </div>
                        
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 16, padding: '12px 0', borderTop: '1px solid var(--border)', borderBottom: '1px solid var(--border)' }}>
                          <div>
                            <div style={{ fontSize: '0.75rem', color: '#047857', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 700 }}>Contracted B2B Net</div>
                            <div style={{ fontWeight: 800, color: '#047857', fontSize: '1.15rem' }}>
                              {(() => {
                                if (Number(hotel.startingB2BPrice) > 0) return `₹${hotel.startingB2BPrice}`;
                                if (Number(hotel.startingPrice) > 0) return `₹${hotel.startingPrice}`;
                                const roomPrices = (Array.isArray(hotel.rooms) ? hotel.rooms : []).flatMap((r: any) => [
                                  Number(r.b2bPriceSingle),
                                  Number(r.b2bPriceDouble),
                                  Number(r.b2bPrice),
                                  Number(r.b2bPriceTriple),
                                  Number(r.priceSingle),
                                  Number(r.priceDouble),
                                  Number(r.priceTriple),
                                  Number(r.price),
                                  Number(r.clientPrice),
                                ]).filter((n: number) => !isNaN(n) && n > 0);
                                return roomPrices.length > 0 ? `₹${Math.min(...roomPrices)}` : 'N/A';
                              })()}
                            </div>
                          </div>
                          <div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Inventory</div>
                            <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>Manage Rooms</div>
                          </div>
                        </div>

                        {hotel.status === 'rejected' && hotel.rejectionReason && (
                          <div className="alert alert-error" style={{ fontSize: '0.8rem', marginBottom: 12 }}>⚠️ {hotel.rejectionReason}</div>
                        )}
                        {hotel.status === 'pending' && (
                          <div className="alert alert-warning" style={{ fontSize: '0.8rem', marginBottom: 12 }}>⏳ Under review by admin</div>
                        )}

                        <div style={{ display: 'flex', gap: 8, marginTop: 'auto' }}>
                          <button className="btn btn-secondary" style={{ flex: 1, justifyContent: 'center', padding: '10px 0', fontSize: '0.85rem', background: 'white', border: '1px solid var(--border)' }} onClick={() => setAddRoomModal(hotel._id)}>+ Add Room</button>
                          <button className="btn btn-primary" style={{ flex: 1, justifyContent: 'center', padding: '10px 0', fontSize: '0.85rem' }} onClick={() => openInventory(hotel)}>Manage Inventory</button>
                        </div>
                        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                          <button 
                            type="button" 
                            className="btn btn-outline" 
                            style={{ flex: 1, padding: '10px 0', fontSize: '0.85rem', border: '1px solid var(--brand-500)', color: 'var(--brand-600)', fontWeight: 600 }} 
                            onClick={() => setExtranetIntroTarget(hotel)}
                          >
                            ⚙️ Extranet CRM
                          </button>
                          <button 
                            type="button" 
                            className="btn" 
                            style={{ 
                              flex: 1, 
                              padding: '10px 0', 
                              fontSize: '0.85rem', 
                              fontWeight: 700, 
                              background: hotel.isBlocked ? '#fef2f2' : '#fff7ed', 
                              color: hotel.isBlocked ? '#dc2626' : '#ea580c', 
                              border: hotel.isBlocked ? '1px solid #fca5a5' : '1px solid #fdba74', 
                              borderRadius: 'var(--radius-md)', 
                              cursor: 'pointer', 
                              transition: 'all 0.2s', 
                              display: 'flex', 
                              alignItems: 'center', 
                              justifyContent: 'center',
                              gap: 6
                            }} 
                            onClick={() => openBlockModal(hotel)}
                          >
                            {hotel.isBlocked ? '🚫 Blocked (Manage)' : '🔒 Smart Block'}
                          </button>
                        </div>
                        <Link
                          href={`/partner-agreement?hotelId=${hotel._id}`}
                          target="_blank"
                          className="btn"
                          style={{
                            width: '100%',
                            marginTop: 8,
                            padding: '9px 0',
                            fontSize: '0.82rem',
                            fontWeight: 600,
                            background: '#eff6ff',
                            color: '#1d4ed8',
                            border: '1px solid #bfdbfe',
                            borderRadius: 'var(--radius-md)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 6,
                            textDecoration: 'none',
                            transition: 'all 0.2s'
                          }}
                        >
                          📜 View Partner Agreement & Tariffs
                        </Link>
                        <button
                          type="button"
                          className="btn"
                          style={{
                            width: '100%',
                            marginTop: 8,
                            padding: '9px 0',
                            fontSize: '0.82rem',
                            fontWeight: 700,
                            background: '#fff1f2',
                            color: '#e11d48',
                            border: '1px solid #fecdd3',
                            borderRadius: 'var(--radius-md)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 6,
                            cursor: 'pointer',
                            transition: 'all 0.2s'
                          }}
                          onClick={() => setDeleteHotelModal(hotel)}
                        >
                          🗑️ Delete Entire Property
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ===== AVAILABILITY & SMART ROOM BLOCKING CRM ===== */}
          {activeTab === 'availability' && (
            <div className="fade-in">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--space-6)', flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <h1 style={{ margin: 0 }}>Availability & Inventory Control</h1>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', margin: '4px 0 0' }}>
                    Control live stop-sells, offline walk-ins, maintenance, and entire-day blocks across your properties.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={fetchAllPartnerBlocks}
                  className="btn btn-secondary"
                  style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.85rem' }}
                >
                  🔄 Refresh Status
                </button>
              </div>

              {/* Quick Property Selector & Smart Blocking Launcher */}
              <div className="card" style={{ padding: 'var(--space-6)', marginBottom: 'var(--space-6)' }}>
                <h3 style={{ fontSize: '1.05rem', margin: '0 0 12px 0', fontWeight: 800 }}>
                  ⚡ Quick Action: Block Property / Rooms
                </h3>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem', marginBottom: 16 }}>
                  Select one of your connected properties to launch the Smart Room Blocking Card with date ranges and entire-day lockdown options.
                </p>

                <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                  <select
                    className="form-input form-select"
                    value={selectedAvailHotelId}
                    onChange={(e) => setSelectedAvailHotelId(e.target.value)}
                    style={{ minWidth: 260, flex: '1 1 260px', height: 46 }}
                  >
                    <option value="">-- Choose Connected Property --</option>
                    {hotels.map(h => (
                      <option key={h._id} value={h._id}>
                        {h.name} ({h.city}) {h.isBlocked ? '🚫 Blocked' : '🟢 Live'}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={!selectedAvailHotelId}
                    onClick={() => {
                      const h = hotels.find(x => x._id === selectedAvailHotelId);
                      if (h) openBlockModal(h);
                    }}
                    style={{
                      height: 46,
                      padding: '0 24px',
                      fontSize: '0.9rem',
                      fontWeight: 700,
                      opacity: selectedAvailHotelId ? 1 : 0.6,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8
                    }}
                  >
                    🔒 Open Smart Blocking Card
                  </button>
                </div>
              </div>

              {/* All Active Blocks Across Connected Properties */}
              <div className="card" style={{ padding: 'var(--space-6)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                  <div>
                    <h3 style={{ fontSize: '1.05rem', margin: 0, fontWeight: 800 }}>
                      📋 Live Inventory Blocks Across All Properties ({allPartnerBlocks.length})
                    </h3>
                    <p style={{ color: 'var(--text-secondary)', fontSize: '0.82rem', margin: '4px 0 0' }}>
                      These rooms and dates are blocked from receiving customer bookings on StayBuddy.
                    </p>
                  </div>
                  {loadingAllBlocks && (
                    <div className="spinner" style={{ width: 16, height: 16, borderWidth: 2, borderColor: 'rgba(234, 88, 12, 0.3)', borderTopColor: '#ea580c' }} />
                  )}
                </div>

                {allPartnerBlocks.length === 0 ? (
                  <div style={{ padding: '36px', background: 'var(--bg-secondary)', border: '1px dashed var(--border)', borderRadius: 'var(--radius-lg)', textAlign: 'center' }}>
                    <div style={{ fontSize: '2.5rem', marginBottom: 10 }}>🟢</div>
                    <h4 style={{ margin: '0 0 6px 0', fontSize: '1rem', fontWeight: 700 }}>100% Inventory Available</h4>
                    <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', margin: 0 }}>
                      None of your properties currently have date or room stop-sells. All connected rooms are live for booking!
                    </p>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {allPartnerBlocks.map((b: any) => (
                      <div
                        key={b._id}
                        style={{
                          padding: '16px',
                          borderRadius: 12,
                          background: '#fff1f2',
                          border: '1px solid #fecdd3',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 16,
                          flexWrap: 'wrap'
                        }}
                      >
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
                            <span style={{ fontWeight: 800, color: '#0f172a', fontSize: '0.95rem' }}>
                              🏨 {b.hotelName || 'Property'}
                            </span>
                            <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
                              📍 {b.hotelCity || ''}
                            </span>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <span style={{ fontWeight: 700, fontSize: '0.85rem', color: '#991b1b' }}>
                              {b.roomId === 'all' ? '🏢 Entire Property Blocked' : `🛏️ ${b.roomType} (${b.roomsCount} rooms)`}
                            </span>
                            {b.isEntireDay && (
                              <span style={{ background: '#fecdd3', color: '#991b1b', fontSize: '0.72rem', fontWeight: 700, padding: '2px 6px', borderRadius: 4 }}>
                                24h Entire Day
                              </span>
                            )}
                            <span style={{ background: '#ffffff', color: '#475569', fontSize: '0.75rem', fontWeight: 600, padding: '2px 8px', borderRadius: 999, border: '1px solid #e2e8f0' }}>
                              {b.reason}
                            </span>
                          </div>
                          <div style={{ fontSize: '0.82rem', color: '#64748b', marginTop: 4 }}>
                            📅 <strong>{b.startDate}</strong> to <strong>{b.endDate}</strong>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={async () => {
                            if (!confirm('Are you sure you want to unblock these dates and restore live sales?')) return;
                            try {
                              const res = await fetch(`/api/hotels/block?blockId=${b._id}&hotelId=${b.hotelId}`, { method: 'DELETE' });
                              if (res.ok) {
                                setAllPartnerBlocks(p => p.filter(x => x._id !== b._id));
                                fetchData(false);
                              }
                            } catch (e) {
                              console.error(e);
                            }
                          }}
                          className="btn"
                          style={{
                            padding: '8px 16px',
                            fontSize: '0.82rem',
                            fontWeight: 700,
                            background: 'white',
                            color: '#dc2626',
                            border: '1px solid #f87171',
                            borderRadius: 8,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 4
                          }}
                        >
                          Unblock 🔓
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ===== BOOKINGS ===== */}
          {activeTab === 'bookings' && (
            <div className="fade-in">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--space-6)' }}>
                <h1 style={{ margin: 0 }}>All Bookings</h1>
                <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                  {((session?.user as any)?.role === 'onboarder' || (session?.user as any)?.isOnboarder || (session?.user as any)?.role === 'admin') && (
                    <button
                      type="button"
                      onClick={() => {
                        const firstHotel = hotels.find((h: any) => h.status === 'approved') || hotels[0];
                        const firstRoom = Array.isArray(firstHotel?.rooms) ? firstHotel.rooms[0] : null;
                        let initialTotal = 0;
                        if (firstRoom) {
                          const margined = applyMarginToRoom(firstRoom, Number(firstHotel?.marginPercentage) || 0);
                          initialTotal = calculateBookingPricing(margined, 2, 1, 1).totalAmount || 0;
                        } else {
                          const base = Number(firstHotel?.startingPrice || 0);
                          initialTotal = base + Math.round(base * 0.05);
                        }
                        setOfflineBookingError('');
                        setOfflineBookingForm({
                          hotelId: firstHotel?._id || '',
                          roomId: firstRoom?._id || firstRoom?.id || '',
                          roomType: firstRoom?.type || 'Standard Room',
                          guestName: '',
                          guestPhone: '',
                          guestEmail: '',
                          guestEmail2: '',
                          checkIn: getOfflineTodayStr(),
                          checkOut: getOfflineTomorrowStr(),
                          rooms: 1,
                          guests: 2,
                          totalPrice: initialTotal > 0 ? String(Math.round(initialTotal)) : '',
                          totalPartnerPrice: '',
                          paymentMethod: 'StayBuddy Admin Offline',
                          specialRequests: '',
                          couponCode: '',
                          couponDiscount: 0,
                          couponMessage: '',
                          couponError: '',
                          showGstDetails: false,
                          gstRegistrationNo: '',
                          gstCompanyName: '',
                          gstCompanyAddress: '',
                        });
                        setShowOfflineBookingModal(true);
                      }}
                      style={{
                        padding: '10px 16px',
                        borderRadius: 10,
                        border: 'none',
                        cursor: 'pointer',
                        fontWeight: 800,
                        fontSize: '0.85rem',
                        background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
                        color: 'white',
                        boxShadow: '0 4px 10px rgba(37,99,235,0.25)',
                      }}
                    >
                      ＋ Create Offline Booking
                    </button>
                  )}
                  <input 
                    type="text" 
                    placeholder="Search by Guest Name or ID..." 
                    className="form-input"
                    style={{ width: 250 }}
                    value={bookingSearch}
                    onChange={e => setBookingSearch(e.target.value)}
                  />
                </div>
              </div>

              {/* Filters */}
              <div style={{ display: 'flex', gap: 8, marginBottom: 'var(--space-6)' }}>
                {['All', 'Upcoming', 'Confirmed', 'Completed', 'Cancelled'].map(filter => (
                  <button 
                    key={filter} 
                    className={`btn ${bookingFilter === filter ? 'btn-primary' : 'btn-secondary'}`}
                    style={{ background: bookingFilter !== filter ? 'white' : undefined }}
                    onClick={() => setBookingFilter(filter)}
                  >
                    {filter}
                  </button>
                ))}
              </div>

              {bookings.length === 0 ? (
                <div className="card" style={{ textAlign: 'center', padding: '80px 40px', color: 'var(--text-muted)' }}>
                  <div style={{ fontSize: '3rem', marginBottom: 12 }}>📋</div>
                  <h3>No bookings yet</h3>
                  <p style={{ marginTop: 8 }}>Bookings will appear here once guests start booking your hotels.</p>
                </div>
              ) : (
                <div className="card" style={{ border: 'none', boxShadow: 'var(--shadow-md)' }}>
                  <div className="table-wrapper" style={{ background: 'white' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                      <thead>
                        <tr style={{ background: 'var(--bg-secondary)', textAlign: 'left', fontSize: '0.8rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                          <th style={{ padding: '16px 24px', fontWeight: 600 }}>Booking ID</th>
                          <th style={{ padding: '16px 24px', fontWeight: 600 }}>Guest Info</th>
                          <th style={{ padding: '16px 24px', fontWeight: 600 }}>Hotel & Room</th>
                          <th style={{ padding: '16px 24px', fontWeight: 600 }}>Stay Dates</th>
                          <th style={{ padding: '16px 24px', fontWeight: 600, textAlign: 'center' }}>Nights</th>
                          <th style={{ padding: '16px 24px', fontWeight: 600 }}>Payout (B2B)</th>
                          <th style={{ padding: '16px 24px', fontWeight: 600 }}>Status</th>
                          <th style={{ padding: '16px 24px', fontWeight: 600, textAlign: 'center' }}>Voucher</th>
                        </tr>
                      </thead>
                      <tbody>
                        {bookings.filter(b => {
                          if (bookingFilter === 'Upcoming') {
                            if (b.status !== 'confirmed') return false;
                            const isFuture = new Date(b.checkIn).getTime() > Date.now();
                            if (!isFuture) return false;
                          } else if (bookingFilter !== 'All' && b.status.toLowerCase() !== bookingFilter.toLowerCase()) {
                            return false;
                          }
                          if (bookingSearch) {
                            const searchLower = bookingSearch.toLowerCase();
                            if (!b.guestName?.toLowerCase().includes(searchLower) && !b._id.toLowerCase().includes(searchLower)) return false;
                          }
                          return true;
                        }).map(b => {
                          const nightsCount = Number(b.nights) || Number(b.noOfNights) || 1;
                          const roomsCount = Number(b.rooms) || Number(b.noOfRooms) || 1;
                          const b2bPayout = Number(b.totalPartnerPrice) > 0 
                            ? Number(b.totalPartnerPrice) 
                            : (Number(b.partnerPricePerNight) > 0 
                                ? Number(b.partnerPricePerNight) * nightsCount * roomsCount 
                                : Math.round(Number(b.totalPrice || 0) / 1.15));

                          return (
                          <tr key={b._id} style={{ borderBottom: '1px solid var(--border)', transition: 'background var(--transition-fast)' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-secondary)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                            <td style={{ padding: '16px 24px', fontSize: '0.75rem', color: 'var(--brand-600)', fontWeight: 600, fontFamily: 'monospace' }}>{b.bookingId || b._id.slice(-8)}</td>
                            <td style={{ padding: '16px 24px' }}>
                              <div style={{ fontWeight: 600, fontSize: '0.875rem' }}>{b.guestName}</div>
                              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{b.guestEmail}</div>
                            </td>
                            <td style={{ padding: '16px 24px' }}>
                              <div style={{ fontWeight: 600, fontSize: '0.875rem' }}>{b.hotelId?.name}</div>
                              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{b.roomId?.type}</div>
                              <div style={{ fontSize: '0.7rem', color: 'var(--brand-500)', fontWeight: 600, marginTop: 4 }}>Hotel ID: {b.hotelId?.hotelId || b.hotelId?._id?.slice(-8)}</div>
                            </td>
                            <td style={{ padding: '16px 24px', fontSize: '0.85rem' }}>
                              {new Date(b.checkIn).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })} <br/>
                              <span style={{ color: 'var(--text-muted)' }}>to</span> {new Date(b.checkOut).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })}
                            </td>
                            <td style={{ padding: '16px 24px', textAlign: 'center', fontSize: '0.875rem' }}>{b.nights}</td>
                            <td style={{ padding: '16px 24px', fontWeight: 700, color: '#059669' }}>₹{b2bPayout.toLocaleString()}</td>
                            <td style={{ padding: '16px 24px' }}>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                                <span className={`badge ${b.status === 'confirmed' ? 'badge-success' : b.status === 'cancelled' ? 'badge-danger' : b.status === 'completed' ? 'badge-info' : 'badge-warning'}`} style={{ padding: '4px 8px', fontSize: '0.7rem' }}>{b.status}</span>
                                <span className={`badge ${b.paymentStatus === 'paid' ? 'badge-success' : b.paymentStatus === 'refunded' ? 'badge-info' : 'badge-warning'}`} style={{ padding: '4px 8px', fontSize: '0.7rem' }}>{b.paymentStatus}</span>
                              </div>
                            </td>
                            <td style={{ padding: '16px 24px', textAlign: 'center' }}>
                              <button
                                type="button"
                                onClick={() => setSelectedBookingModal(b)}
                                style={{
                                  background: '#fff7ed',
                                  color: '#ea580c',
                                  border: '1.5px solid #fdba74',
                                  padding: '6px 12px',
                                  borderRadius: '8px',
                                  fontSize: '0.76rem',
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 5,
                                  boxShadow: '0 1px 3px rgba(234,88,12,0.1)'
                                }}
                              >
                                <span>📄</span> View Voucher
                              </button>
                            </td>
                          </tr>
                        );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ===== ADD PROPERTY WIZARD ===== */}
          {activeTab === 'add-hotel' && (
            <div style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'var(--bg-secondary)', display: 'flex', flexDirection: 'column', width: '100%', maxWidth: '100vw', overflowX: 'hidden', boxSizing: 'border-box' }}>
              {/* Header */}
              <div style={{ background: 'var(--brand-500)', color: 'white', padding: '14px 18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', boxSizing: 'border-box' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                  <div style={{ background: 'rgba(255,255,255,0.2)', padding: '8px 10px', borderRadius: 'var(--radius-lg)', display: 'flex', fontSize: '1.3rem', flexShrink: 0 }}>🏨</div>
                  <div style={{ minWidth: 0 }}>
                    <h2 style={{ margin: '0 0 2px 0', fontSize: '1.15rem', fontWeight: 800, letterSpacing: '-0.01em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Add New Property — Extranet Onboarding</h2>
                    <div style={{ fontSize: '0.8rem', opacity: 0.9, fontWeight: 500 }}>Step {formStep} of 6 — {
                      ['Property Info', 'Location & Map', 'Amenities', 'Room Types & Inventory', 'Photos & Gallery (Up to 30 Photos)', 'Policies & Agreement'][formStep - 1] || 'Details'
                    }</div>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <button 
                    type="button"
                    onClick={() => setIsTrainingVideoOpen(true)}
                    style={{
                      background: 'rgba(255,255,255,0.22)',
                      border: '1px solid rgba(255,255,255,0.4)',
                      color: 'white',
                      padding: '6px 14px',
                      borderRadius: 'var(--radius-md)',
                      cursor: 'pointer',
                      fontSize: '0.8rem',
                      fontWeight: 700,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6
                    }}
                  >
                    <span>🎬</span>
                    <span>4-Step Video Guide</span>
                  </button>
                  <button onClick={() => setActiveTab('overview')} style={{ background: 'rgba(255,255,255,0.2)', border: 'none', color: 'white', width: 36, height: 36, borderRadius: 'var(--radius-md)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, transition: 'background 0.2s' }} onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.3)'} onMouseLeave={e => e.currentTarget.style.background = 'rgba(255,255,255,0.2)'}>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
                  </button>
                </div>
              </div>

              {/* Progress Bar Segmented - Responsive with scroll protection */}
              <div style={{ 
                display: 'flex', 
                background: 'white', 
                borderBottom: '1px solid var(--border)', 
                padding: '0 8px',
                overflowX: 'auto',
                WebkitOverflowScrolling: 'touch',
                scrollbarWidth: 'none',
                width: '100%',
                maxWidth: '100vw',
                boxSizing: 'border-box'
              }}>
                {[
                  { step: 1, label: 'Property' },
                  { step: 2, label: 'Location' },
                  { step: 3, label: 'Amenities' },
                  { step: 4, label: 'Rooms' },
                  { step: 5, label: 'Photos' },
                  { step: 6, label: 'Policies' }
                ].map(s => (
                  <div key={s.step} onClick={() => setFormStep(s.step)} style={{ flex: '1 0 auto', minWidth: '55px', padding: '12px 6px', display: 'flex', flexDirection: 'column', gap: 8, cursor: 'pointer' }}>
                    <div style={{ height: 4, borderRadius: 2, background: formStep >= s.step ? 'var(--brand-500)' : 'var(--border)', transition: 'background 0.3s ease' }} />
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, color: formStep >= s.step ? 'var(--brand-600)' : 'var(--text-muted)', textAlign: 'center', textTransform: 'uppercase', letterSpacing: '0.03em', whiteSpace: 'nowrap' }}>
                      {s.label}
                    </div>
                  </div>
                ))}
              </div>

              {/* Form Content Area - Edge Safe with clean padding */}
              <div style={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', padding: '16px', width: '100%', maxWidth: '100vw', boxSizing: 'border-box' }}>
                <div style={{ maxWidth: 900, width: '100%', margin: '0 auto', paddingBottom: 80, boxSizing: 'border-box' }}>
                  {addError && <div className="alert alert-error" style={{ marginBottom: 'var(--space-5)' }}><span>⚠️</span> {addError}</div>}
                  {addSuccess && <div className="alert alert-success" style={{ marginBottom: 'var(--space-5)' }}><span>✅</span> {addSuccess}</div>}

              <form onSubmit={e => {
                e.preventDefault();
                if (formStep < 6) setFormStep(formStep + 1);
                else handleAddHotel(e);
              }} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' }}>
                
                {/* STEP 1: Basic Info */}
                {formStep === 1 && (
                  <>
                  <div className="card fade-in">
                    <div className="card-header"><h3 style={{ fontSize: '1rem' }}>📝 Basic Information</h3></div>
                    <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
                      <div className="form-group">
                        <label className="form-label">Property Type <span className="required">*</span></label>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 'var(--space-3)' }}>
                          {[
                            { type: 'Hotel', icon: '🏨' },
                            { type: 'Resort', icon: '🏖️' },
                            { type: 'Villa', icon: '🏡' },
                            { type: 'Homestay', icon: '🏠' },
                            { type: 'Serviced Apartment', icon: '🏢' },
                            { type: 'Hostel / Backpacker', icon: '🛏️' }
                          ].map(t => (
                            <div key={t.type} onClick={() => setHotelForm(p => ({ ...p, propertyType: t.type }))} 
                              style={{ border: `2px solid ${hotelForm.propertyType === t.type ? 'var(--brand-500)' : 'var(--border)'}`, borderRadius: 'var(--radius-md)', padding: 'var(--space-3)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, cursor: 'pointer', background: hotelForm.propertyType === t.type ? 'var(--brand-50)' : 'transparent', transition: 'all var(--transition-fast)' }}>
                              <span style={{ fontSize: '1.25rem' }}>{t.icon}</span>
                              <span style={{ fontSize: '0.875rem', fontWeight: hotelForm.propertyType === t.type ? 600 : 500 }}>{t.type}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                      <div className="form-group">
                        <label className="form-label" style={{ textTransform: 'uppercase', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
                          {getPropertyTypeConfig(hotelForm.propertyType).nameLabel} <span className="required">*</span>
                        </label>
                        <input
                          className="form-input"
                          type="text"
                          placeholder={getPropertyTypeConfig(hotelForm.propertyType).namePlaceholder}
                          value={hotelForm.name}
                          onChange={e => setHotelForm(p => ({ ...p, name: e.target.value }))}
                          required
                        />
                      </div>
                      {hotelForm.propertyType === 'Resort' && (
                        <div style={{ background: 'linear-gradient(135deg, #f0fdfa 0%, #fff7ed 100%)', border: '1.5px solid #99f6e4', borderRadius: 'var(--radius-md)', padding: 'var(--space-4)', display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
                          <div style={{ fontSize: '0.8rem', fontWeight: 800, color: '#0f766e', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                            🌴 Resort Experience &amp; Grounds
                          </div>
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 'var(--space-3)' }}>
                            <div className="form-group" style={{ marginBottom: 0 }}>
                              <label className="form-label" style={{ fontSize: '0.75rem', fontWeight: 700, color: '#115e59' }}>Resort Theme</label>
                              <select
                                className="form-input form-select"
                                value={hotelForm.resortTheme}
                                onChange={e => setHotelForm(p => ({ ...p, resortTheme: e.target.value }))}
                              >
                                <option value="Beachfront Resort">🏖️ Beachfront Resort</option>
                                <option value="Hill Station Retreat">⛰️ Hill Station Retreat</option>
                                <option value="Jungle & Wildlife">🌿 Jungle &amp; Wildlife</option>
                                <option value="Pool & Spa Resort">💆 Pool &amp; Spa Resort</option>
                                <option value="Backwater / Lakefront">🚤 Backwater / Lakefront</option>
                                <option value="Heritage / Palace Resort">🏰 Heritage / Palace Resort</option>
                              </select>
                            </div>
                            <div className="form-group" style={{ marginBottom: 0 }}>
                              <label className="form-label" style={{ fontSize: '0.75rem', fontWeight: 700, color: '#115e59' }}>Grounds / Acreage</label>
                              <input
                                className="form-input"
                                type="text"
                                placeholder="e.g. 12 Acres Lush Gardens"
                                value={hotelForm.resortAcreage}
                                onChange={e => setHotelForm(p => ({ ...p, resortAcreage: e.target.value }))}
                              />
                            </div>
                            <div className="form-group" style={{ marginBottom: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                              <label className="form-label" style={{ fontSize: '0.75rem', fontWeight: 700, color: '#115e59' }}>Day Outing / Day Pass</label>
                              <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', padding: '9px 12px', background: 'white', borderRadius: 'var(--radius-md)', border: '1px solid #cbd5e1', fontSize: '0.85rem', fontWeight: 600 }}>
                                <input
                                  type="checkbox"
                                  checked={hotelForm.dayOutingAvailable}
                                  onChange={e => setHotelForm(p => ({ ...p, dayOutingAvailable: e.target.checked }))}
                                  style={{ accentColor: '#0f766e' }}
                                />
                                <span>Day Pass Available</span>
                              </label>
                            </div>
                          </div>
                        </div>
                      )}
                      <div className="form-group">
                        <label className="form-label" style={{ textTransform: 'uppercase', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>Star Category</label>
                        <select className="form-input form-select" value={hotelForm.starRating} onChange={e => {
                          const star = parseInt(e.target.value);
                          let category = 'budget';
                          if (star === 3) category = 'standard';
                          if (star === 4) category = 'premium';
                          if (star === 5) category = 'luxury';
                          setHotelForm(p => ({ ...p, starRating: e.target.value, category }));
                        }}>
                          <option value="1">⭐ 1-Star Budget</option>
                          <option value="2">⭐⭐ 2-Star Economy</option>
                          <option value="3">⭐⭐⭐ 3-Star Standard</option>
                          <option value="4">⭐⭐⭐⭐ 4-Star Premium</option>
                          <option value="5">⭐⭐⭐⭐⭐ 5-Star Luxury</option>
                        </select>
                        <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span>ℹ️</span>
                          <span>Guest numerical rating (1.0 – 5.0) is automatically calculated and updated from verified guest reviews after checkout.</span>
                        </div>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 'var(--space-4)' }}>
                        <div className="form-group">
                          <label className="form-label" style={{ textTransform: 'uppercase', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
                            {getPropertyTypeConfig(hotelForm.propertyType).unitsLabel}
                          </label>
                          <input className="form-input" type="number" min="1" placeholder={getPropertyTypeConfig(hotelForm.propertyType).unitsPlaceholder} value={hotelForm.totalPropertyRooms} onChange={e => {
                            const val = e.target.value;
                            setHotelForm(p => ({ ...p, totalPropertyRooms: val, staybuddyAllocation: val }));
                          }} />
                        </div>
                        <div className="form-group">
                          <label className="form-label" style={{ textTransform: 'uppercase', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>SB Allocation</label>
                          <input className="form-input" type="number" min="1" placeholder="20" value={hotelForm.staybuddyAllocation || ''} onChange={e => setHotelForm(p => ({ ...p, staybuddyAllocation: e.target.value }))} />
                        </div>
                        <div className="form-group">
                          <label className="form-label" style={{ textTransform: 'uppercase', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
                            {getPropertyTypeConfig(hotelForm.propertyType).floorsLabel}
                          </label>
                          <input className="form-input" type="number" min="1" placeholder={getPropertyTypeConfig(hotelForm.propertyType).floorsPlaceholder} value={hotelForm.totalFloors} onChange={e => setHotelForm(p => ({ ...p, totalFloors: e.target.value }))} />
                        </div>
                      </div>
                      <div className="form-group">
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                          <label className="form-label" style={{ textTransform: 'uppercase', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)', margin: 0 }}>Description <span className="required">*</span></label>
                          <button
                            type="button"
                            onClick={() => generateAiDescriptionAndDistances('property')}
                            disabled={isGeneratingAi}
                            style={{
                              background: 'linear-gradient(135deg, #fff7ed, #ffedd5)',
                              border: '1px solid #fdba74',
                              color: '#ea580c',
                              fontSize: '0.76rem',
                              fontWeight: 700,
                              borderRadius: 6,
                              padding: '3px 10px',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4
                            }}
                          >
                            {isGeneratingAi ? '⏳ Generating...' : '✨ Auto-Generate with AI'}
                          </button>
                        </div>
                        <textarea className="form-input form-textarea" rows={4} placeholder={getPropertyTypeConfig(hotelForm.propertyType).descriptionPlaceholder} value={hotelForm.description} onChange={e => setHotelForm(p => ({ ...p, description: e.target.value }))} required />

                        {/* Dedicated 2x2 Transit Distances Card (Shown below Description) */}
                        {aiTransitBadges && (
                          <div style={{
                            marginTop: 14,
                            padding: '16px 18px',
                            background: '#ffffff',
                            borderRadius: '14px',
                            border: '1.5px solid #fed7aa',
                            boxShadow: '0 4px 14px rgba(254, 215, 170, 0.18)'
                          }}>
                            <div style={{ fontSize: '0.75rem', fontWeight: 800, color: '#c2410c', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
                              <span>📍</span> Nearby Transit & Key Landmarks (Rendered in dedicated visual card below description)
                            </div>
                            <div style={{
                              display: 'grid',
                              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                              gap: '16px 14px'
                            }}>
                              {aiTransitBadges.railway && (
                                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                  <div style={{ width: 40, height: 40, minWidth: 40, borderRadius: 10, background: '#fff7ed', border: '1px solid #ffedd5', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.5rem' }}>
                                    🚆
                                  </div>
                                  <div style={{ minWidth: 0, flex: 1 }}>
                                    <div style={{ fontWeight: 800, color: '#0f172a', fontSize: '1.05rem', lineHeight: 1.2 }}>{aiTransitBadges.railway.distanceKm} km</div>
                                    <div style={{ color: '#475569', fontSize: '0.8rem', fontWeight: 600, marginTop: 2, lineHeight: 1.3 }}>{aiTransitBadges.railway.name}</div>
                                  </div>
                                </div>
                              )}
                              {aiTransitBadges.bus && (
                                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                  <div style={{ width: 40, height: 40, minWidth: 40, borderRadius: 10, background: '#fff7ed', border: '1px solid #ffedd5', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.5rem' }}>
                                    🚌
                                  </div>
                                  <div style={{ minWidth: 0, flex: 1 }}>
                                    <div style={{ fontWeight: 800, color: '#0f172a', fontSize: '1.05rem', lineHeight: 1.2 }}>{aiTransitBadges.bus.distanceKm} km</div>
                                    <div style={{ color: '#475569', fontSize: '0.8rem', fontWeight: 600, marginTop: 2, lineHeight: 1.3 }}>{aiTransitBadges.bus.name}</div>
                                  </div>
                                </div>
                              )}
                              {aiTransitBadges.airport && (
                                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                  <div style={{ width: 40, height: 40, minWidth: 40, borderRadius: 10, background: '#fff7ed', border: '1px solid #ffedd5', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.5rem' }}>
                                    ✈️
                                  </div>
                                  <div style={{ minWidth: 0, flex: 1 }}>
                                    <div style={{ fontWeight: 800, color: '#0f172a', fontSize: '1.05rem', lineHeight: 1.2 }}>{aiTransitBadges.airport.distanceKm} km</div>
                                    <div style={{ color: '#475569', fontSize: '0.8rem', fontWeight: 600, marginTop: 2, lineHeight: 1.3 }}>{aiTransitBadges.airport.name}</div>
                                  </div>
                                </div>
                              )}
                              {aiTransitBadges.metroOrLandmark && (
                                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                  <div style={{ width: 40, height: 40, minWidth: 40, borderRadius: 10, background: '#fff7ed', border: '1px solid #ffedd5', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.5rem' }}>
                                    🚇
                                  </div>
                                  <div style={{ minWidth: 0, flex: 1 }}>
                                    <div style={{ fontWeight: 800, color: '#0f172a', fontSize: '1.05rem', lineHeight: 1.2 }}>{aiTransitBadges.metroOrLandmark.distanceKm} km</div>
                                    <div style={{ color: '#475569', fontSize: '0.8rem', fontWeight: 600, marginTop: 2, lineHeight: 1.3 }}>{aiTransitBadges.metroOrLandmark.name}</div>
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="card fade-in" style={{ marginTop: 'var(--space-4)' }}>
                    <div className="card-header"><h3 style={{ fontSize: '1rem' }}>📞 Hotel Partner Contact Info</h3></div>
                    <div className="card-body">
                      {/* STRICT PARTNER ISOLATION NOTICE */}
                      <div style={{
                        background: '#f0fdf4',
                        border: '1px solid #bbf7d0',
                        borderRadius: 10,
                        padding: '10px 14px',
                        marginBottom: 16,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        fontSize: '0.82rem',
                        color: '#166534',
                        lineHeight: 1.45
                      }}>
                        <span style={{ fontSize: '1.2rem' }}>🔒</span>
                        <div>
                          <strong>Partner Credential Isolation:</strong> Enter the official hotel owner/general manager's mobile and email.
                          All reservation alerts, booking vouchers, and the Partner Agreement will be sent <strong>strictly to this partner email only</strong> — never to the onboarding staff's email.
                        </div>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-4)' }}>
                        <div className="form-group">
                          <label className="form-label" style={{ textTransform: 'uppercase', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>Name</label>
                          <input className="form-input" type="text" placeholder="Mr. Rahul Sharma" value={hotelForm.contactName} onChange={e => setHotelForm(p => ({ ...p, contactName: e.target.value }))} />
                        </div>
                        <div className="form-group">
                          <label className="form-label" style={{ textTransform: 'uppercase', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>Designation</label>
                          <input className="form-input" type="text" placeholder="General Manager" value={hotelForm.contactDesignation} onChange={e => setHotelForm(p => ({ ...p, contactDesignation: e.target.value }))} />
                        </div>
                        <div className="form-group">
                          <label className="form-label" style={{ textTransform: 'uppercase', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>Phone</label>
                          <input className="form-input" type="tel" placeholder="+91 98765 43210" value={hotelForm.contactPhone} onChange={e => setHotelForm(p => ({ ...p, contactPhone: e.target.value }))} />
                        </div>
                        <div className="form-group">
                          <label className="form-label" style={{ textTransform: 'uppercase', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>Email</label>
                          <input className="form-input" type="email" placeholder="gm@hotel.com" value={hotelForm.contactEmail} onChange={e => setHotelForm(p => ({ ...p, contactEmail: e.target.value }))} />
                        </div>
                      </div>
                    </div>
                  </div>
                  </>
                )}

                {/* STEP 2: Location */}
                {formStep === 2 && (
                  <div className="card fade-in">
                    <div className="card-header"><h3 style={{ fontSize: '1rem' }}>📍 Location</h3></div>
                    <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
                      <div className="form-group">
                        <label className="form-label">Full Address <span className="required">*</span></label>
                        <input className="form-input" type="text" placeholder="123 Main Street, Area" value={hotelForm.address} onChange={e => setHotelForm(p => ({ ...p, address: e.target.value }))} required />
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 'var(--space-4)' }}>
                        <div className="form-group">
                          <label className="form-label">City <span className="required">*</span></label>
                          <input className="form-input" type="text" placeholder="e.g., Mumbai" value={hotelForm.city} onChange={e => setHotelForm(p => ({ ...p, city: e.target.value }))} required />
                        </div>
                        <div className="form-group">
                          <label className="form-label">Area / Locality</label>
                          <input className="form-input" type="text" placeholder="e.g., Ameerpet" value={hotelForm.area} onChange={e => setHotelForm(p => ({ ...p, area: e.target.value }))} />
                        </div>
                        <div className="form-group">
                          <label className="form-label">Country</label>
                          <input className="form-input" type="text" value={hotelForm.country} onChange={e => setHotelForm(p => ({ ...p, country: e.target.value }))} />
                        </div>
                      </div>
                      
                      {/* One-Line Coordinates Input with Direct Google Maps Paste & GPS Button */}
                      <div className="form-group" style={{ marginBottom: 'var(--space-4)' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6, flexWrap: 'wrap', gap: 6 }}>
                          <label className="form-label" style={{ margin: 0, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span>📍 Coordinates (Latitude & Longitude)</span>
                            <span style={{ fontSize: '0.74rem', fontWeight: 500, color: '#64748b' }}>
                              (Paste directly from Google Maps in 1 line)
                            </span>
                          </label>
                          {hotelForm.lat && hotelForm.lng && (
                            <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#059669', background: '#ecfdf5', padding: '2px 8px', borderRadius: 6, border: '1px solid #a7f3d0', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              <span>✓</span> Lat: {hotelForm.lat} • Lng: {hotelForm.lng}
                            </span>
                          )}
                        </div>

                        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                          <div style={{ position: 'relative', flex: 1 }}>
                            <input 
                              className="form-input" 
                              type="text" 
                              placeholder="e.g. 19.0760, 72.8777 (Paste from Google Maps)" 
                              value={coordsInput} 
                              onChange={e => {
                                setCoordsInput(e.target.value);
                                handleCoordinateInput(e.target.value);
                              }}
                              onPaste={e => {
                                const pasted = e.clipboardData.getData('text');
                                if (pasted) {
                                  setTimeout(() => handleCoordinateInput(pasted), 10);
                                }
                              }}
                              style={{ 
                                width: '100%', 
                                paddingLeft: '38px', 
                                paddingRight: '80px',
                                fontFamily: 'monospace',
                                fontSize: '0.92rem',
                                fontWeight: 600,
                                height: '42px'
                              }} 
                            />
                            <span style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', fontSize: '1rem', pointerEvents: 'none', opacity: 0.7 }}>
                              🗺️
                            </span>
                            <button
                              type="button"
                              onClick={handleQuickPasteCoordinates}
                              title="Paste coordinates from clipboard"
                              style={{
                                position: 'absolute',
                                right: 8,
                                top: '50%',
                                transform: 'translateY(-50%)',
                                background: '#f1f5f9',
                                border: '1px solid #cbd5e1',
                                borderRadius: 6,
                                padding: '4px 10px',
                                fontSize: '0.75rem',
                                fontWeight: 700,
                                color: '#334155',
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                gap: 4
                              }}
                            >
                              <span>📋</span>
                              <span>Paste</span>
                            </button>
                          </div>

                          <button 
                            type="button" 
                            className="btn btn-secondary" 
                            style={{ padding: '10px 16px', display: 'flex', alignItems: 'center', gap: 8, height: '42px', whiteSpace: 'nowrap', flexShrink: 0 }}
                            onClick={getCurrentLocation}
                            disabled={isLocating}
                          >
                            {isLocating ? '⏳ Locating...' : '📍 Use Current Location'}
                          </button>
                        </div>

                        <div style={{ marginTop: 6, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                          <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
                            💡 Copy coordinates from Google Maps (e.g. <strong>19.0760, 72.8777</strong>) and paste here.
                          </span>
                          <button
                            type="button"
                            onClick={() => setShowDetailedCoords(!showDetailedCoords)}
                            style={{ background: 'none', border: 'none', color: 'var(--brand-600)', fontSize: '0.74rem', fontWeight: 600, cursor: 'pointer', textDecoration: 'underline' }}
                          >
                            {showDetailedCoords ? 'Hide separate Lat & Lng' : 'Edit Lat & Lng separately'}
                          </button>
                        </div>

                        {showDetailedCoords && (
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-4)', marginTop: 8, padding: '10px 12px', background: '#f8fafc', borderRadius: 8, border: '1px dashed #cbd5e1' }}>
                            <div>
                              <label style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', display: 'block', marginBottom: 2 }}>Latitude</label>
                              <input 
                                className="form-input" 
                                type="text" 
                                placeholder="19.0760" 
                                value={hotelForm.lat} 
                                onChange={e => {
                                  const val = e.target.value;
                                  const parsed = parseCoordinates(val);
                                  if (parsed) {
                                    setHotelForm(p => ({ ...p, lat: parsed.lat, lng: parsed.lng }));
                                  } else {
                                    setHotelForm(p => ({ ...p, lat: val }));
                                  }
                                }} 
                                style={{ height: '36px', fontSize: '0.85rem' }}
                              />
                            </div>
                            <div>
                              <label style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', display: 'block', marginBottom: 2 }}>Longitude</label>
                              <input 
                                className="form-input" 
                                type="text" 
                                placeholder="72.8777" 
                                value={hotelForm.lng} 
                                onChange={e => {
                                  const val = e.target.value;
                                  const parsed = parseCoordinates(val);
                                  if (parsed) {
                                    setHotelForm(p => ({ ...p, lat: parsed.lat, lng: parsed.lng }));
                                  } else {
                                    setHotelForm(p => ({ ...p, lng: val }));
                                  }
                                }} 
                                style={{ height: '36px', fontSize: '0.85rem' }}
                              />
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="form-group">
                        <label className="form-label">Location / Area Description</label>
                        <textarea 
                          className="form-input form-textarea" 
                          rows={3} 
                          placeholder="e.g., • 3.5 km from Railway Station&#10;• 2 km from Central Bus Stand&#10;• 15 km from Airport" 
                          value={hotelForm.location} 
                          onChange={e => setHotelForm(p => ({ ...p, location: e.target.value }))} 
                        />
                      </div>

                      {/* AI Transit Distances & Location Generator (Coordinates / Google Based) */}
                      <div style={{
                        background: 'linear-gradient(135deg, #fff7ed 0%, #ffffff 100%)',
                        border: '1.5px solid #fdba74',
                        borderRadius: 'var(--radius-lg)',
                        padding: '16px',
                        boxShadow: '0 4px 15px rgba(234, 88, 12, 0.06)'
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <div style={{
                              width: 38,
                              height: 38,
                              borderRadius: 10,
                              background: 'linear-gradient(135deg, #ea580c, #f97316)',
                              color: 'white',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: '1.2rem',
                              boxShadow: '0 3px 10px rgba(234, 88, 12, 0.3)'
                            }}>
                              ✨
                            </div>
                            <div>
                              <h4 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 800, color: '#0f172a' }}>
                                AI Transit Distances & Property Description
                              </h4>
                              <p style={{ margin: '2px 0 0', fontSize: '0.8rem', color: '#64748b' }}>
                                Auto-calculates distances to Railway Station, Bus Stand, Airport & fills location & hotel description tailored to hotel standard.
                              </p>
                            </div>
                          </div>

                          <button
                            type="button"
                            className="btn btn-primary"
                            style={{
                              padding: '10px 18px',
                              fontSize: '0.86rem',
                              fontWeight: 800,
                              borderRadius: '10px',
                              boxShadow: '0 4px 14px rgba(234, 88, 12, 0.35)',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 8,
                              cursor: isGeneratingAi ? 'not-allowed' : 'pointer',
                              opacity: isGeneratingAi ? 0.7 : 1
                            }}
                            onClick={() => generateAiDescriptionAndDistances('location')}
                            disabled={isGeneratingAi}
                          >
                            {isGeneratingAi ? (
                              <>
                                <div className="spinner" style={{ width: 16, height: 16, borderColor: 'white', borderTopColor: 'transparent' }} />
                                <span>Calculating Distances...</span>
                              </>
                            ) : (
                              <>
                                <span>✨</span>
                                <span>Auto-Detect Distances & Fill AI Copy</span>
                              </>
                            )}
                          </button>
                        </div>

                        {/* Real-time Transit Badges Display */}
                        {aiTransitBadges && (
                          <div style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                            gap: 10,
                            marginTop: 12,
                            padding: '12px',
                            background: 'white',
                            borderRadius: '10px',
                            border: '1px solid #fed7aa'
                          }}>
                            {aiTransitBadges.railway && (
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.82rem' }}>
                                <span style={{ fontSize: '1.25rem' }}>🚆</span>
                                <div>
                                  <div style={{ fontWeight: 700, color: '#0f172a' }}>{aiTransitBadges.railway.distanceKm} km</div>
                                  <div style={{ color: '#64748b', fontSize: '0.74rem' }}>{aiTransitBadges.railway.name}</div>
                                </div>
                              </div>
                            )}
                            {aiTransitBadges.bus && (
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.82rem' }}>
                                <span style={{ fontSize: '1.25rem' }}>🚌</span>
                                <div>
                                  <div style={{ fontWeight: 700, color: '#0f172a' }}>{aiTransitBadges.bus.distanceKm} km</div>
                                  <div style={{ color: '#64748b', fontSize: '0.74rem' }}>{aiTransitBadges.bus.name}</div>
                                </div>
                              </div>
                            )}
                            {aiTransitBadges.airport && (
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.82rem' }}>
                                <span style={{ fontSize: '1.25rem' }}>✈️</span>
                                <div>
                                  <div style={{ fontWeight: 700, color: '#0f172a' }}>{aiTransitBadges.airport.distanceKm} km</div>
                                  <div style={{ color: '#64748b', fontSize: '0.74rem' }}>{aiTransitBadges.airport.name}</div>
                                </div>
                              </div>
                            )}
                            {aiTransitBadges.metroOrLandmark && (
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.82rem' }}>
                                <span style={{ fontSize: '1.25rem' }}>🚇</span>
                                <div>
                                  <div style={{ fontWeight: 700, color: '#0f172a' }}>{aiTransitBadges.metroOrLandmark.distanceKm} km</div>
                                  <div style={{ color: '#64748b', fontSize: '0.74rem' }}>{aiTransitBadges.metroOrLandmark.name}</div>
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        {aiSuccessMsg && (
                          <div style={{
                            marginTop: 10,
                            padding: '8px 12px',
                            background: '#dcfce7',
                            border: '1px solid #86efac',
                            borderRadius: '8px',
                            color: '#166534',
                            fontSize: '0.82rem',
                            fontWeight: 600,
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6
                          }}>
                            <span>✓</span>
                            <span>{aiSuccessMsg}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* STEP 3: Amenities & Policies */}
                {formStep === 3 && (
                  <>
                    <div className="card fade-in">
                      <div className="card-header"><h3 style={{ fontSize: '1rem' }}>🛎️ Amenities</h3></div>
                      <div className="card-body">
                        <h4 style={{ fontSize: '0.9rem', marginBottom: 'var(--space-3)', color: 'var(--text-secondary)' }}>
                          {getPropertyTypeConfig(hotelForm.propertyType).amenitiesTitle}
                        </h4>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 10, marginBottom: 'var(--space-5)' }}>
                          {getPropertyTypeConfig(hotelForm.propertyType).amenities.map(a => (
                            <label key={a} style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', padding: '8px 12px', borderRadius: 'var(--radius-md)', border: `2px solid ${hotelForm.amenities.includes(a) ? 'var(--brand-500)' : 'var(--border)'}`, background: hotelForm.amenities.includes(a) ? 'var(--brand-50)' : 'transparent', transition: 'all var(--transition-fast)', fontSize: '0.875rem' }}>
                              <input type="checkbox" checked={hotelForm.amenities.includes(a)} onChange={() => toggleAmenity(a)} style={{ accentColor: 'var(--brand-500)' }} />
                              {a}
                            </label>
                          ))}
                        </div>

                        <div className="form-group">
                          <label className="form-label" style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>Extra Amenities (Optional)</label>
                          <textarea className="form-input form-textarea" placeholder="Describe any unique or extra amenities not listed above..." value={hotelForm.extraAmenities} onChange={e => setHotelForm(p => ({ ...p, extraAmenities: e.target.value }))} />
                        </div>
                      </div>
                    </div>
                    <div className="card fade-in" style={{ marginTop: 'var(--space-4)' }}>
                      <div className="card-header"><h3 style={{ fontSize: '1rem' }}>⏰ Check-in / Check-out & Policies</h3></div>
                      <div className="card-body">
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-4)' }}>
                          <div className="form-group">
                            <label className="form-label">Check-in Time</label>
                            <input className="form-input" type="time" value={hotelForm.checkInTime} onChange={e => setHotelForm(p => ({ ...p, checkInTime: e.target.value }))} />
                          </div>
                          <div className="form-group">
                            <label className="form-label">Check-out Time</label>
                            <input className="form-input" type="time" value={hotelForm.checkOutTime} onChange={e => setHotelForm(p => ({ ...p, checkOutTime: e.target.value }))} />
                          </div>
                        </div>
                        <div className="form-group" style={{ marginTop: 'var(--space-4)' }}>
                          <label className="form-label">Property Policies</label>
                          <textarea className="form-input form-textarea" placeholder="No smoking, No pets, ID required at check-in..." value={hotelForm.policies} onChange={e => setHotelForm(p => ({ ...p, policies: e.target.value }))} />
                        </div>
                      </div>
                    </div>
                  </>
                )}

                {/* STEP 4: Rooms */}
                {formStep === 4 && (
                  <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' }}>
                    
                    {hotelForm.rooms.map((room, index) => (
                      <div key={room.id} className="card" style={{ border: '1px solid var(--brand-200)', boxShadow: 'var(--shadow-md)' }}>
                        <div className="card-header" style={{ background: 'var(--brand-50)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <h3 style={{ fontSize: '1.1rem', margin: 0, color: 'var(--brand-700)' }}>
                            {hotelForm.propertyType === 'Resort' ? `🏡 Villa / Cottage / Suite Type ${index + 1}` : `🛏️ Room Type ${index + 1}`}
                          </h3>
                          {hotelForm.rooms.length > 1 && (
                            <button type="button" className="btn btn-ghost btn-sm" style={{ color: 'var(--danger)' }} onClick={() => setHotelForm(p => ({ ...p, rooms: p.rooms.filter(r => r.id !== room.id) }))}>Remove Room</button>
                          )}
                        </div>
                        <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' }}>
                          
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 'var(--space-4)' }}>
                            <div className="form-group">
                              <label className="form-label">
                                {getPropertyTypeConfig(hotelForm.propertyType).stayCategoryLabel} <span className="required">*</span>
                              </label>
                              <input className="form-input" type="text" placeholder={getPropertyTypeConfig(hotelForm.propertyType).stayPlaceholder} value={room.type} onChange={e => {
                                const newRooms = [...hotelForm.rooms];
                                newRooms[index].type = e.target.value;
                                setHotelForm({ ...hotelForm, rooms: newRooms });
                              }} required />
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                                {getPropertyTypeConfig(hotelForm.propertyType).stayChips.map((rt) => (
                                  <button
                                    key={rt}
                                    type="button"
                                    onClick={() => {
                                      const newRooms = [...hotelForm.rooms];
                                      newRooms[index].type = rt;
                                      setHotelForm({ ...hotelForm, rooms: newRooms });
                                    }}
                                    style={{
                                      padding: '3px 9px',
                                      borderRadius: 999,
                                      border: room.type === rt ? '1px solid #0f766e' : '1px solid #cbd5e1',
                                      background: room.type === rt ? '#ccfbf1' : '#f8fafc',
                                      color: room.type === rt ? '#115e59' : '#475569',
                                      fontSize: '0.72rem',
                                      fontWeight: 700,
                                      cursor: 'pointer',
                                    }}
                                  >
                                    {rt}
                                  </button>
                                ))}
                              </div>
                            </div>
                            <div className="form-group">
                              <label className="form-label">Total Rooms <span className="required">*</span></label>
                              <input 
                                className="form-input" 
                                type="number" 
                                min="0" 
                                placeholder="0"
                                value={room.totalRooms ?? 0} 
                                onChange={e => {
                                  const raw = e.target.value;
                                  const val = raw === '' ? 0 : Math.max(0, parseInt(raw, 10) || 0);
                                  const newRooms = [...hotelForm.rooms];
                                  newRooms[index].totalRooms = val;
                                  setHotelForm({ ...hotelForm, rooms: newRooms });
                                }} 
                                required 
                              />
                              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Any number starting from 0</span>
                            </div>
                          </div>

                          <div>
                            {(() => {
                              const hasSingle = Number(room.priceSingle) > 0;
                              const hasDouble = Number(room.priceDouble) > 0;
                              const isTripleActive = (room as any).hasTriple !== undefined 
                                ? Boolean((room as any).hasTriple) 
                                : Boolean(room.priceTriple && Number(room.priceTriple) > 0);

                              return (
                                <>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--space-2)', flexWrap: 'wrap', gap: 8 }}>
                                    <h4 style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em', margin: 0 }}>
                                      Pricing Configuration
                                    </h4>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                      <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b' }}>Allowed Occupancy:</span>
                                      {hasSingle ? (
                                        <span style={{ background: '#ecfdf5', color: '#059669', border: '1px solid #a7f3d0', padding: '2px 8px', borderRadius: 10, fontSize: '0.72rem', fontWeight: 700 }}>
                                          ✓ 1 Guest (Single)
                                        </span>
                                      ) : (
                                        <span style={{ background: '#f1f5f9', color: '#94a3b8', padding: '2px 8px', borderRadius: 10, fontSize: '0.72rem', fontWeight: 600 }}>
                                          1 Guest
                                        </span>
                                      )}
                                      {hasDouble ? (
                                        <span style={{ background: '#ecfdf5', color: '#059669', border: '1px solid #a7f3d0', padding: '2px 8px', borderRadius: 10, fontSize: '0.72rem', fontWeight: 700 }}>
                                          ✓ 2 Guests (Double)
                                        </span>
                                      ) : (
                                        <span style={{ background: '#fef2f2', color: '#dc2626', border: '1px solid #fecaca', padding: '2px 8px', borderRadius: 10, fontSize: '0.72rem', fontWeight: 700 }} title="Double price not entered. Guests cannot book double occupancy in this room.">
                                          ✕ Double Not Added (No 2-Occupancy)
                                        </span>
                                      )}
                                      {isTripleActive ? (
                                        <span style={{ background: '#ecfdf5', color: '#059669', border: '1px solid #a7f3d0', padding: '2px 8px', borderRadius: 10, fontSize: '0.72rem', fontWeight: 700 }}>
                                          ✓ 3 Guests (Triple Active)
                                        </span>
                                      ) : (
                                        <span style={{ background: '#fef2f2', color: '#991b1b', border: '1px solid #fecaca', padding: '2px 8px', borderRadius: 10, fontSize: '0.72rem', fontWeight: 700 }} title="Guests cannot book 3 adults for this room">
                                          ✕ 3-Occupancy Not Added (Max {hasDouble ? 2 : 1} Guests)
                                        </span>
                                      )}
                                    </div>
                                  </div>

                                  <div className="partner-pricing-grid">
                                    <div className="form-group">
                                      <div className="pricing-header-row">
                                        <label className="form-label">Single Price (₹)<span className="required">*</span></label>
                                      </div>
                                      <input className="form-input" type="number" min="0" placeholder="e.g. 1500" value={room.priceSingle} onChange={e => {
                                        const newRooms = [...hotelForm.rooms];
                                        newRooms[index].priceSingle = e.target.value;
                                        if (!newRooms[index].priceDouble) {
                                          newRooms[index].b2bPrice = e.target.value;
                                        }
                                        setHotelForm({ ...hotelForm, rooms: newRooms });
                                      }} required />
                                    </div>

                                    <div className="form-group">
                                      <div className="pricing-header-row">
                                        <label className="form-label">Double Price (₹)</label>
                                      </div>
                                      <input className="form-input" type="number" min="0" placeholder="e.g. 2000" value={room.priceDouble} onChange={e => {
                                        const newRooms = [...hotelForm.rooms];
                                        const numDbl = Number(e.target.value) || 0;
                                        newRooms[index].priceDouble = e.target.value;
                                        newRooms[index].b2bPrice = e.target.value || newRooms[index].priceSingle || '';
                                        const numTrp = Number(newRooms[index].priceTriple) || 0;
                                        newRooms[index].maxGuests = numTrp > 0 ? 3 : (numDbl > 0 ? 2 : 1);
                                        setHotelForm({ ...hotelForm, rooms: newRooms });
                                      }} />
                                    </div>
                                    
                                    {isTripleActive ? (
                                      <div className="form-group">
                                        <div className="pricing-header-row">
                                          <label className="form-label">Triple Price (₹)<span className="required">*</span></label>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              const newRooms = [...hotelForm.rooms];
                                              (newRooms[index] as any).hasTriple = false;
                                              newRooms[index].priceTriple = '';
                                              newRooms[index].maxGuests = 2;
                                              setHotelForm({ ...hotelForm, rooms: newRooms });
                                            }}
                                            style={{
                                              background: '#fee2e2',
                                              border: '1px solid #fecaca',
                                              color: '#dc2626',
                                              borderRadius: 4,
                                              padding: '2px 6px',
                                              fontSize: '0.65rem',
                                              fontWeight: 700,
                                              cursor: 'pointer',
                                              display: 'inline-flex',
                                              alignItems: 'center',
                                              gap: 2,
                                              lineHeight: 1,
                                              whiteSpace: 'nowrap',
                                              flexShrink: 0
                                            }}
                                            title="Delete 3-Occupancy: Room will be restricted to max 2 guests"
                                          >
                                            ✕ Remove
                                          </button>
                                        </div>
                                        <input className="form-input" type="number" min="0" placeholder="e.g. 2500" value={room.priceTriple} onChange={e => {
                                          const newRooms = [...hotelForm.rooms];
                                          newRooms[index].priceTriple = e.target.value;
                                          if (Number(e.target.value) > 0) {
                                            newRooms[index].maxGuests = 3;
                                          }
                                          setHotelForm({ ...hotelForm, rooms: newRooms });
                                        }} required />
                                      </div>
                                    ) : (
                                      <div className="form-group">
                                        <div className="pricing-header-row">
                                          <label className="form-label" style={{ color: 'var(--text-muted)' }}>Triple (3 Guests)</label>
                                        </div>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const newRooms = [...hotelForm.rooms];
                                            (newRooms[index] as any).hasTriple = true;
                                            newRooms[index].maxGuests = 3;
                                            setHotelForm({ ...hotelForm, rooms: newRooms });
                                          }}
                                          className="pricing-action-btn"
                                          style={{
                                            width: '100%',
                                            background: '#fff7ed',
                                            border: '1px dashed #f97316',
                                            color: '#c2410c',
                                            padding: '0 8px',
                                            borderRadius: 'var(--radius-md)',
                                            fontSize: '0.75rem',
                                            fontWeight: 700,
                                            cursor: 'pointer',
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            gap: 4,
                                            transition: 'all 0.2s',
                                            whiteSpace: 'nowrap'
                                          }}
                                          title="Add 3-Occupancy if this room accommodates 3 people"
                                        >
                                          <span>➕</span> Add 3-Occupancy
                                        </button>
                                      </div>
                                    )}

                                    <div className="form-group pricing-col-span-mobile">
                                      <div className="pricing-header-row">
                                        <label className="form-label">Rate Plan</label>
                                      </div>
                                      <select className="form-input form-select" value={room.ratePlan} onChange={e => {
                                        const newRooms = [...hotelForm.rooms];
                                        newRooms[index].ratePlan = e.target.value;
                                        setHotelForm({ ...hotelForm, rooms: newRooms });
                                      }}>
                                        <option value="EP">EP (Room Only)</option>
                                        <option value="CP">CP (Breakfast)</option>
                                        <option value="MAP">MAP (Half Board)</option>
                                        <option value="AP">AP (Full Board)</option>
                                      </select>
                                    </div>
                                  </div>

                                  {!hasDouble && !isTripleActive ? (
                                    <div style={{ fontSize: '0.75rem', color: '#c2410c', marginTop: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
                                      <span>ℹ️</span>
                                      <span>This room accommodates <strong>1 guest only (Single occupancy)</strong>. If guests search for 2 or 3 adults in 1 room, this room cannot be booked. Enter Double Price or click &quot;Add 3-Occupancy&quot; to allow more guests.</span>
                                    </div>
                                  ) : !isTripleActive ? (
                                    <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
                                      <span>ℹ️</span>
                                      <span>This room accommodates <strong>up to 2 guests only</strong>. If guests search for 3 adults in 1 room, this room cannot be booked. Click &quot;Add 3-Occupancy&quot; to allow 3 guests.</span>
                                    </div>
                                  ) : (
                                    <div style={{ fontSize: '0.75rem', color: '#059669', marginTop: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
                                      <span>✓</span>
                                      <span>This room accommodates <strong>up to 3 guests</strong> (Single, Double &amp; Triple occupancies are all active).</span>
                                    </div>
                                  )}
                                </>
                              );
                            })()}
                          </div>

                          <div>
                            <h4 style={{ fontSize: '0.9rem', marginBottom: 'var(--space-3)', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Room Amenities</h4>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 8 }}>
                              {ROOM_AMENITY_LIST.map(a => {
                                const hasAmenity = (room.amenities || []).includes(a);
                                return (
                                <label key={a} style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', padding: '6px 10px', borderRadius: 'var(--radius-md)', border: `1px solid ${hasAmenity ? 'var(--brand-500)' : 'var(--border)'}`, background: hasAmenity ? 'var(--brand-50)' : 'transparent', transition: 'all var(--transition-fast)', fontSize: '0.8rem' }}>
                                  <input type="checkbox" checked={hasAmenity} onChange={() => {
                                    const newRooms = [...hotelForm.rooms];
                                    const currentAmenities = newRooms[index].amenities || [];
                                    if (currentAmenities.includes(a)) {
                                      newRooms[index].amenities = currentAmenities.filter((item: string) => item !== a);
                                    } else {
                                      newRooms[index].amenities = [...currentAmenities, a];
                                    }
                                    setHotelForm({ ...hotelForm, rooms: newRooms });
                                  }} style={{ accentColor: 'var(--brand-500)' }} />
                                  {a}
                                </label>
                              )})}
                            </div>
                          </div>

                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-6)' }}>
                            <div className="form-group">
                              <label className="form-label">Room Description</label>
                              <textarea className="form-input form-textarea" style={{ height: 100 }} placeholder="Spacious room with a king bed and ocean views..." value={room.description} onChange={e => {
                                const newRooms = [...hotelForm.rooms];
                                newRooms[index].description = e.target.value;
                                setHotelForm({ ...hotelForm, rooms: newRooms });
                              }} />
                            </div>
                            <div className="form-group">
                              <label className="form-label" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <span>Room Images</span>
                                {uploadingImage && <span style={{ fontSize: '0.8rem', color: 'var(--brand-600)', fontWeight: 600 }}>Uploading...</span>}
                              </label>
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', padding: '12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', background: 'var(--bg-primary)', minHeight: '100px' }}>
                                {Array.isArray(room.images) && room.images.map((url: string, i: number) => (
                                  <div key={i} style={{ position: 'relative', width: '70px', height: '70px', flexShrink: 0 }}>
                                    <img src={url} alt="Room" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '6px', border: '1px solid var(--border)' }} />
                                    <button 
                                      type="button" 
                                      onClick={() => {
                                        const newRooms = [...hotelForm.rooms];
                                        newRooms[index].images = newRooms[index].images.filter((_: any, imgIndex: number) => imgIndex !== i);
                                        setHotelForm({ ...hotelForm, rooms: newRooms });
                                      }}
                                      style={{ position: 'absolute', top: '-6px', right: '-6px', background: 'var(--danger)', color: 'white', borderRadius: '50%', width: '18px', height: '18px', border: 'none', cursor: 'pointer', fontSize: '14px', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0, lineHeight: 1 }}
                                    >
                                      &times;
                                    </button>
                                  </div>
                                ))}
                                <label style={{ width: '70px', height: '70px', border: '2px dashed var(--border-dark)', borderRadius: '6px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', background: 'var(--bg-secondary)', color: 'var(--text-secondary)', flexShrink: 0 }}>
                                  <span style={{ fontSize: '24px', lineHeight: 1 }}>+</span>
                                  <span style={{ fontSize: '10px', marginTop: '2px', fontWeight: 600 }}>Upload</span>
                                  <input type="file" multiple accept="image/*" style={{ display: 'none' }} disabled={uploadingImage} onChange={(e) => handleMultipleImageUpload(e, (urls) => {
                                    const newRooms = [...hotelForm.rooms];
                                    newRooms[index].images = [...(newRooms[index].images || []), ...urls];
                                    // Room photos stay strictly with this room only — not merged into hotel hero gallery
                                    setHotelForm({ ...hotelForm, rooms: newRooms });
                                  })} />
                                </label>
                              </div>
                            </div>
                          </div>

                        </div>
                      </div>
                    ))}

                    <button type="button" className="btn btn-secondary" style={{ alignSelf: 'center', padding: '12px 24px', borderStyle: 'dashed', borderWidth: 2 }} onClick={() => {
                      setHotelForm(p => ({
                        ...p,
                        rooms: [...p.rooms, { id: Date.now().toString(), type: 'Standard Room', priceSingle: '', priceDouble: '', priceTriple: '', b2bPrice: '', amenities: [], images: [], size: '', bedType: 'Double', maxGuests: 3, totalRooms: 0, ratePlan: 'EP', description: '' }]
                      }))
                    }}>
                      + Add Another Room Type
                    </button>
                  </div>
                )}

                {/* STEP 5: Photos & Hero Landing Spaces (Up to 30 Photos) */}
                {formStep === 5 && (
                  <div className="card fade-in" style={{ width: '100%', maxWidth: '100%', boxSizing: 'border-box' }}>
                    <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, padding: '14px 18px' }}>
                      <div>
                        <h3 style={{ fontSize: '1.1rem', margin: '0 0 4px 0', display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span>📸 Property Photos</span>
                          <span style={{ 
                            background: (hotelForm.images || []).length >= 10 ? '#dcfce7' : '#eff6ff', 
                            color: (hotelForm.images || []).length >= 10 ? '#166534' : '#1e40af', 
                            padding: '2px 10px', 
                            borderRadius: 16, 
                            fontSize: '0.78rem', 
                            fontWeight: 700 
                          }}>
                            {(hotelForm.images || []).length} / 30 Photos Added
                          </span>
                        </h3>
                        <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                          Add up to 30 high-quality photos (Exterior, Lobby, Rooms, Bathrooms, Dining, Amenities). First 3 photos form your Live Hero Gallery.
                        </p>
                      </div>
                      {uploadingImage && <span style={{ fontSize: '0.8rem', color: 'var(--brand-600)', fontWeight: 700 }}>⏳ Uploading Photos...</span>}
                    </div>
                    <div className="card-body" style={{ padding: '16px', boxSizing: 'border-box' }}>
                      {/* Hero Spaces Layout Preview */}
                      <div style={{ marginBottom: 16 }}>
                        <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                          ⚡ Live Hero Gallery Spaces (Top of Hotel Page)
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12, borderRadius: 12, overflow: 'hidden', background: '#f8fafc', border: '2px dashed #cbd5e1', padding: 10 }}>
                          {/* Space 1: Main Cover */}
                          <div style={{ position: 'relative', minHeight: 180, borderRadius: 8, overflow: 'hidden', background: '#e2e8f0', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                            {hotelForm.images?.[0] ? (
                              <>
                                <img src={hotelForm.images[0]} alt="Space 1" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                <div style={{ position: 'absolute', top: 6, left: 6, background: 'rgba(15,23,42,0.85)', color: 'white', padding: '3px 8px', borderRadius: 6, fontSize: '0.7rem', fontWeight: 700 }}>
                                  ⭐ Space 1 (Main Cover & Card)
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setHotelForm(p => ({ ...p, images: p.images.filter((_, idx) => idx !== 0) }))}
                                  style={{ position: 'absolute', top: 6, right: 6, background: '#ef4444', color: 'white', border: 'none', borderRadius: '50%', width: 22, height: 22, cursor: 'pointer', fontWeight: 700 }}
                                  title="Remove Space 1 photo"
                                >
                                  ✕
                                </button>
                              </>
                            ) : (
                              <label style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', width: '100%', height: '100%', padding: 12 }}>
                                <span style={{ fontSize: '2rem' }}>🏨</span>
                                <span style={{ fontWeight: 700, color: '#2563eb', fontSize: '0.85rem', marginTop: 4 }}>+ Add Space 1 (Main Cover)</span>
                                <span style={{ fontSize: '0.7rem', color: '#64748b' }}>Main Large Hero Photo & Search Card</span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  style={{ display: 'none' }}
                                  disabled={uploadingImage}
                                  onChange={e => handleMultipleImageUpload(e, (urls) => {
                                    setHotelForm(p => ({ ...p, images: [...urls, ...(p.images || [])] }));
                                  })}
                                />
                              </label>
                            )}
                          </div>

                          {/* Space 2 & 3 */}
                          <div style={{ display: 'grid', gridTemplateRows: '1fr 1fr', gap: 10 }}>
                            {/* Space 2 */}
                            <div style={{ position: 'relative', minHeight: 85, borderRadius: 8, overflow: 'hidden', background: '#e2e8f0', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                              {hotelForm.images?.[1] ? (
                                <>
                                  <img src={hotelForm.images[1]} alt="Space 2" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                  <div style={{ position: 'absolute', top: 4, left: 4, background: 'rgba(15,23,42,0.85)', color: 'white', padding: '2px 6px', borderRadius: 4, fontSize: '0.65rem', fontWeight: 700 }}>
                                    📷 Space 2 (Top Right)
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => setHotelForm(p => ({ ...p, images: p.images.filter((_, idx) => idx !== 1) }))}
                                    style={{ position: 'absolute', top: 4, right: 4, background: '#ef4444', color: 'white', border: 'none', borderRadius: '50%', width: 20, height: 20, cursor: 'pointer', fontSize: '0.7rem' }}
                                    title="Remove Space 2 photo"
                                  >
                                    ✕
                                  </button>
                                </>
                              ) : (
                                <label style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', width: '100%', height: '100%', padding: 4 }}>
                                  <span style={{ fontSize: '1.2rem' }}>📷</span>
                                  <span style={{ fontWeight: 600, color: '#2563eb', fontSize: '0.75rem' }}>+ Space 2 (Top Right)</span>
                                  <input
                                    type="file"
                                    accept="image/*"
                                    style={{ display: 'none' }}
                                    disabled={uploadingImage}
                                    onChange={e => handleMultipleImageUpload(e, (urls) => {
                                      setHotelForm(p => ({ ...p, images: [...(p.images || []), ...urls] }));
                                    })}
                                  />
                                </label>
                              )}
                            </div>

                            {/* Space 3 */}
                            <div style={{ position: 'relative', minHeight: 85, borderRadius: 8, overflow: 'hidden', background: '#e2e8f0', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                              {hotelForm.images?.[2] ? (
                                <>
                                  <img src={hotelForm.images[2]} alt="Space 3" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                  <div style={{ position: 'absolute', top: 4, left: 4, background: 'rgba(15,23,42,0.85)', color: 'white', padding: '2px 6px', borderRadius: 4, fontSize: '0.65rem', fontWeight: 700 }}>
                                    📷 Space 3 (Btm Right)
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => setHotelForm(p => ({ ...p, images: p.images.filter((_, idx) => idx !== 2) }))}
                                    style={{ position: 'absolute', top: 4, right: 4, background: '#ef4444', color: 'white', border: 'none', borderRadius: '50%', width: 20, height: 20, cursor: 'pointer', fontSize: '0.7rem' }}
                                    title="Remove Space 3 photo"
                                  >
                                    ✕
                                  </button>
                                </>
                              ) : (
                                <label style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', width: '100%', height: '100%', padding: 4 }}>
                                  <span style={{ fontSize: '1.2rem' }}>📷</span>
                                  <span style={{ fontWeight: 600, color: '#2563eb', fontSize: '0.75rem' }}>+ Space 3 (Btm Right)</span>
                                  <input
                                    type="file"
                                    accept="image/*"
                                    style={{ display: 'none' }}
                                    disabled={uploadingImage}
                                    onChange={e => handleMultipleImageUpload(e, (urls) => {
                                      setHotelForm(p => ({ ...p, images: [...(p.images || []), ...urls] }));
                                    })}
                                  />
                                </label>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Multi-File Upload & Bulk URL Paste Bar */}
                      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 16 }}>
                        <label className="btn btn-primary" style={{ padding: '10px 20px', cursor: uploadingImage ? 'not-allowed' : 'pointer', display: 'inline-flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                          <span>{uploadingImage ? '⏳ Uploading...' : '📤 Upload Multiple Photos (Up to 30)'}</span>
                          <input
                            type="file"
                            multiple
                            accept="image/*"
                            style={{ display: 'none' }}
                            disabled={uploadingImage}
                            onChange={e => handleMultipleImageUpload(e, (urls) => {
                              setHotelForm(p => ({ ...p, images: [...(p.images || []), ...urls] }));
                            })}
                          />
                        </label>

                        <div style={{ display: 'flex', gap: 6, flex: 1, minWidth: 220 }}>
                          <input
                            type="text"
                            placeholder="Or paste photo URL(s) (comma or enter separated)"
                            id="onboardingPhotoPaste"
                            onKeyDown={e => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                const val = e.currentTarget.value.trim();
                                if (val) {
                                  const urls = val.split(/[,\s\n]+/).map(u => u.trim()).filter(Boolean);
                                  setHotelForm(p => ({ ...p, images: [...(p.images || []), ...urls] }));
                                  e.currentTarget.value = '';
                                }
                              }
                            }}
                            className="form-input"
                            style={{ height: 42, fontSize: '0.85rem' }}
                          />
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => {
                              const input = document.getElementById('onboardingPhotoPaste') as HTMLInputElement;
                              if (input && input.value.trim()) {
                                const urls = input.value.trim().split(/[,\s\n]+/).map(u => u.trim()).filter(Boolean);
                                setHotelForm(p => ({ ...p, images: [...(p.images || []), ...urls] }));
                                input.value = '';
                              }
                            }}
                          >
                            Add
                          </button>
                        </div>
                      </div>

                      {/* Comprehensive Gallery of all Photos (Up to 30 Photos) */}
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                          <span style={{ fontSize: '0.82rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                            🖼️ All Hotel Photos ({(hotelForm.images || []).length} of 30 Photos):
                          </span>
                          <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                            Drag or click "+ Upload" to add more photos (Max 30)
                          </span>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))', gap: 10 }}>
                          {(hotelForm.images || []).map((url, idx) => {
                            const isSpace1 = idx === 0;
                            const isSpace2 = idx === 1;
                            const isSpace3 = idx === 2;
                            const label = isSpace1 ? '⭐ Space 1' : isSpace2 ? '📷 Space 2' : isSpace3 ? '📷 Space 3' : `#${idx + 1}`;
                            return (
                              <div key={idx} style={{ position: 'relative', height: 90, borderRadius: 8, overflow: 'hidden', border: `1.5px solid ${isSpace1 ? '#f59e0b' : '#cbd5e1'}`, background: '#f1f5f9' }}>
                                <img src={url} alt={`Hotel Photo ${idx + 1}`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                <div style={{ position: 'absolute', top: 3, left: 3, background: 'rgba(15,23,42,0.85)', color: 'white', padding: '1px 5px', borderRadius: 4, fontSize: '0.62rem', fontWeight: 700 }}>
                                  {label}
                                </div>
                                {!isSpace1 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const arr = [...hotelForm.images];
                                      const [chosen] = arr.splice(idx, 1);
                                      arr.unshift(chosen);
                                      setHotelForm(p => ({ ...p, images: arr }));
                                    }}
                                    style={{ position: 'absolute', bottom: 3, left: 3, background: 'rgba(0,0,0,0.7)', color: 'white', border: 'none', borderRadius: 4, padding: '2px 4px', fontSize: '0.62rem', cursor: 'pointer', fontWeight: 600 }}
                                    title="Make this the Cover Photo (Space 1)"
                                  >
                                    Cover ⭐
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setHotelForm(p => ({ ...p, images: p.images.filter((_, i) => i !== idx) }))}
                                  style={{ position: 'absolute', top: 3, right: 3, background: '#ef4444', color: 'white', border: 'none', borderRadius: '50%', width: 18, height: 18, cursor: 'pointer', fontSize: '0.7rem', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700 }}
                                  title="Delete photo"
                                >
                                  ✕
                                </button>
                              </div>
                            );
                          })}

                          {/* Quick Add Photo Tile inside Grid */}
                          <label style={{ 
                            height: 90, 
                            borderRadius: 8, 
                            border: '2px dashed #94a3b8', 
                            display: 'flex', 
                            flexDirection: 'column', 
                            alignItems: 'center', 
                            justifyContent: 'center', 
                            cursor: uploadingImage ? 'not-allowed' : 'pointer', 
                            background: '#f8fafc',
                            transition: 'all 0.2s',
                            padding: 6
                          }}>
                            <span style={{ fontSize: '1.4rem', lineHeight: 1 }}>+</span>
                            <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#2563eb', marginTop: 2, textAlign: 'center' }}>
                              Add Photo #{(hotelForm.images || []).length + 1}
                            </span>
                            <span style={{ fontSize: '0.6rem', color: '#64748b' }}>Up to 30</span>
                            <input
                              type="file"
                              multiple
                              accept="image/*"
                              style={{ display: 'none' }}
                              disabled={uploadingImage}
                              onChange={e => handleMultipleImageUpload(e, (urls) => {
                                setHotelForm(p => ({ ...p, images: [...(p.images || []), ...urls] }));
                              })}
                            />
                          </label>
                        </div>
                      </div>

                    </div>
                  </div>
                )}

                {/* STEP 6: Partner Agreement & Policies */}
                {formStep === 6 && (
                  <div className="card fade-in" style={{ width: '100%', maxWidth: '100%', boxSizing: 'border-box', overflow: 'hidden' }}>
                    <div className="card-header" style={{ padding: '14px 18px' }}>
                      <h3 style={{ fontSize: '1.05rem', margin: 0 }}>📜 Partner Agreement & Policies</h3>
                    </div>
                    <div className="card-body" style={{ padding: '16px', boxSizing: 'border-box' }}>
                      <div style={{ 
                        background: '#f8fafc', 
                        padding: '16px', 
                        borderRadius: '8px', 
                        border: '1px solid #e2e8f0', 
                        fontSize: '0.88rem', 
                        color: '#334155', 
                        maxHeight: '320px', 
                        overflowY: 'auto', 
                        marginBottom: '16px', 
                        lineHeight: '1.6',
                        width: '100%',
                        maxWidth: '100%',
                        boxSizing: 'border-box',
                        wordBreak: 'break-word',
                        overflowWrap: 'break-word'
                      }}>
                        <h4 style={{ color: '#0f172a', marginBottom: '12px' }}>StayBuddy Partner Program Agreement</h4>
                        <p style={{ marginBottom: '8px' }}><strong>1. B2B Inventory Model:</strong> You can add inventory on a daily basis (available rooms). If missed, the system will automatically roll over and continue the inventory provided during onboarding.</p>
                        <p style={{ marginBottom: '8px' }}><strong>2. Commission Charge:</strong> StayBuddy will not charge any commission from the owner currently. Properties can be listed free of cost.</p>
                        <p style={{ marginBottom: '8px' }}><strong>3. B2B Price:</strong> When defining B2B prices, partners must provide the best available market price for Business-to-Business.</p>
                        <p style={{ marginBottom: '8px' }}><strong>4. Cancellation Policy:</strong> Before 48 hours: No cancellation fee. Before 24 hours: StayBuddy will charge 50% of the booking price. Same Day: No refund will be given.</p>
                        <p style={{ marginBottom: '8px' }}><strong>5. Pay Out Policy:</strong> For bookings made a week in advance, payout will be done at the time of check-in or earlier. Same-day bookings will be cleared 48 hours after the booking is made.</p>
                        <p style={{ marginBottom: '8px' }}><strong>6. Room Confirmation:</strong> When a room is confirmed via StayBuddy, the hotel must block the room immediately.</p>
                        <p style={{ marginBottom: '8px' }}><strong>7. Room Blocking:</strong> A room blocking option is provided in the dashboard to avoid overflow and double bookings.</p>
                      </div>
                      <label style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', cursor: 'pointer', maxWidth: '100%', boxSizing: 'border-box', wordBreak: 'break-word' }}>
                        <input type="checkbox" checked={agreedToTerms} onChange={e => setAgreedToTerms(e.target.checked)} style={{ width: '20px', height: '20px', marginTop: '2px', flexShrink: 0, accentColor: 'var(--brand-500)' }} />
                        <span style={{ fontWeight: 600, color: '#0f172a', fontSize: '0.9rem', lineHeight: '1.4' }}>
                          I have read and agree to the StayBuddy Partner Policies and Terms & Conditions
                        </span>
                      </label>
                      {addError && (
                        <div className="alert alert-error" style={{ marginTop: '16px', fontSize: '0.88rem' }}>
                          <span>⚠️</span> {addError}
                        </div>
                      )}
                      {addSuccess && (
                        <div className="alert alert-success" style={{ marginTop: '16px', fontSize: '0.88rem' }}>
                          <span>✅</span> {addSuccess}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                </form>
                </div>
              </div>

              {/* Sticky Footer - Responsive & Edge Safe */}
              <div style={{ 
                background: 'white', 
                padding: '12px 16px', 
                borderTop: '1px solid var(--border)', 
                display: 'flex', 
                justifyContent: 'space-between', 
                alignItems: 'center', 
                gap: '8px',
                boxShadow: '0 -4px 12px rgba(0,0,0,0.05)',
                boxSizing: 'border-box',
                width: '100%',
                maxWidth: '100vw'
              }}>
                {formStep > 1 ? (
                  <button type="button" className="btn btn-secondary" style={{ padding: '8px 16px', borderRadius: 'var(--radius-lg)', background: 'white', border: '1px solid var(--border)', fontWeight: 600, fontSize: '0.9rem', flexShrink: 0 }} onClick={() => setFormStep(formStep - 1)}>
                    ← Previous
                  </button>
                ) : <div style={{ width: 80 }}></div>}
                
                <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', fontWeight: 700, whiteSpace: 'nowrap' }}>
                  Step {formStep} / 6
                </div>

                <button type="submit" className="btn btn-primary" style={{ padding: '10px 20px', borderRadius: 'var(--radius-lg)', fontWeight: 700, fontSize: '0.95rem', boxShadow: '0 4px 12px rgba(234, 88, 12, 0.25)', flexShrink: 0 }} disabled={addLoading || (formStep === 6 && !agreedToTerms)} onClick={e => {
                  const form = e.currentTarget.closest('form');
                  if (form && !form.checkValidity()) {
                    return; // Let browser show native validation tooltip
                  }
                  e.preventDefault();
                  if (formStep < 6) setFormStep(formStep + 1);
                  else handleAddHotel(e as any);
                }}>
                  {addLoading ? <><div className="spinner" style={{ width: 16, height: 16, borderColor: 'rgba(255,255,255,0.3)', borderTopColor: 'white' }} /> Submitting...</> : formStep < 6 ? 'Next Step →' : '🚀 Submit for Approval'}
                </button>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Add Room Modal */}
      {addRoomModal && (
        <div className="modal-overlay" onClick={() => setAddRoomModal(null)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Add Room</h3>
              <button onClick={() => setAddRoomModal(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '1.2rem', color: 'var(--text-muted)' }}>✕</button>
            </div>
            <form onSubmit={handleAddRoom}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
                <div className="form-group">
                  <label className="form-label">Room Type <span className="required">*</span></label>
                  <input className="form-input" placeholder="e.g., Deluxe Double, Suite, Standard Single" value={roomForm.type} onChange={e => setRoomForm(p => ({ ...p, type: e.target.value }))} required />
                </div>
                <div className="form-group">
                  <label className="form-label">Description</label>
                  <textarea className="form-input form-textarea" style={{ minHeight: 80 }} placeholder="Room features and highlights..." value={roomForm.description} onChange={e => setRoomForm(p => ({ ...p, description: e.target.value }))} />
                </div>
                {(() => {
                  const isModalTripleActive = (roomForm as any).hasTriple !== undefined 
                    ? Boolean((roomForm as any).hasTriple) 
                    : Boolean(roomForm.priceTriple && Number(roomForm.priceTriple) > 0);

                  return (
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, flexWrap: 'wrap', gap: 8 }}>
                        <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#475569' }}>Occupancy Pricing:</span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ background: '#f1f5f9', color: '#0f172a', padding: '2px 8px', borderRadius: 10, fontSize: '0.72rem', fontWeight: 600 }}>1-2 Guests (Standard)</span>
                          {isModalTripleActive ? (
                            <span style={{ background: '#ecfdf5', color: '#059669', border: '1px solid #a7f3d0', padding: '2px 8px', borderRadius: 10, fontSize: '0.72rem', fontWeight: 700 }}>✓ 3 Guests (Active)</span>
                          ) : (
                            <span style={{ background: '#fef2f2', color: '#991b1b', border: '1px solid #fecaca', padding: '2px 8px', borderRadius: 10, fontSize: '0.72rem', fontWeight: 700 }}>✕ 3-Occupancy Disabled (Max 2 Guests)</span>
                          )}
                        </div>
                      </div>

                      <div className="partner-pricing-grid-4" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 'var(--space-4)' }}>
                        <div className="form-group">
                          <div className="pricing-header-row">
                            <label className="form-label">Single Price (₹)<span className="required">*</span></label>
                          </div>
                          <input className="form-input" type="number" min="0" placeholder="e.g. 1500" value={roomForm.priceSingle} onChange={e => setRoomForm(p => ({ ...p, priceSingle: e.target.value }))} required />
                        </div>

                        <div className="form-group">
                          <div className="pricing-header-row">
                            <label className="form-label">Double Price (₹)<span className="required">*</span></label>
                          </div>
                          <input className="form-input" type="number" min="0" placeholder="e.g. 2000" value={roomForm.priceDouble} onChange={e => setRoomForm(p => ({ ...p, priceDouble: e.target.value }))} required />
                        </div>
                        
                        {isModalTripleActive ? (
                          <div className="form-group">
                            <div className="pricing-header-row" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                              <label className="form-label" style={{ whiteSpace: 'nowrap' }}>Triple Price (₹)<span className="required">*</span></label>
                              <button
                                type="button"
                                onClick={() => setRoomForm(p => ({ ...p, priceTriple: '', hasTriple: false, maxGuests: '2' }))}
                                style={{
                                  background: '#fee2e2',
                                  border: '1px solid #fecaca',
                                  color: '#dc2626',
                                  borderRadius: 4,
                                  padding: '2px 8px',
                                  fontSize: '0.68rem',
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 2,
                                  lineHeight: 1.2,
                                  whiteSpace: 'nowrap',
                                  flexShrink: 0
                                }}
                                title="Delete 3-Occupancy: Guests cannot book 3 people in this room"
                              >
                                ✕ Remove
                              </button>
                            </div>
                            <input className="form-input" type="number" min="0" placeholder="e.g. 2500" value={roomForm.priceTriple} onChange={e => setRoomForm(p => ({ ...p, priceTriple: e.target.value, maxGuests: Number(e.target.value) > 0 ? '3' : '2' }))} required />
                          </div>
                        ) : (
                          <div className="form-group">
                            <div className="pricing-header-row">
                              <label className="form-label" style={{ color: 'var(--text-muted)' }}>Triple (3 Guests)</label>
                            </div>
                            <button
                              type="button"
                              onClick={() => setRoomForm(p => ({ ...p, hasTriple: true, maxGuests: '3' }))}
                              className="pricing-action-btn"
                              style={{
                                width: '100%',
                                background: '#fff7ed',
                                border: '1px dashed #f97316',
                                color: '#c2410c',
                                padding: '0 8px',
                                borderRadius: 'var(--radius-md)',
                                fontSize: '0.75rem',
                                fontWeight: 700,
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: 4,
                                transition: 'all 0.2s',
                                whiteSpace: 'nowrap'
                              }}
                              title="Add 3-Occupancy price to allow 3 guests in this room"
                            >
                              <span>➕</span> Add 3-Occupancy
                            </button>
                          </div>
                        )}
                      </div>

                      {!isModalTripleActive && (
                        <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 4 }}>
                          ℹ️ Max 2 guests allowed. If customer books for 3 adults, this room won&apos;t be bookable unless 3-Occupancy is added.
                        </div>
                      )}
                    </div>
                  );
                })()}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 'var(--space-4)', alignItems: 'center' }}>
                  <div className="form-group">
                    <label htmlFor="ratePlan" className="form-label">Rate Plan</label>
                    <select id="ratePlan" className="form-input form-select" value={roomForm.ratePlan} onChange={e => setRoomForm(p => ({ ...p, ratePlan: e.target.value }))}>
                      <option value="EP">EP (Room Only)</option>
                      <option value="CP">CP (Breakfast)</option>
                      <option value="MAP">MAP (Half Board)</option>
                      <option value="AP">AP (Full Board)</option>
                    </select>
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-4)' }}>
                  <div className="form-group">
                    <label className="form-label">Bed Type</label>
                    <select className="form-input form-select" value={roomForm.bedType} onChange={e => setRoomForm(p => ({ ...p, bedType: e.target.value }))}>
                      {['Single', 'Double', 'Queen', 'King', 'Twin', 'Bunk'].map(b => <option key={b} value={b}>{b}</option>)}
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Size (m²)</label>
                    <input className="form-input" type="number" min="0" placeholder="25" value={roomForm.size} onChange={e => setRoomForm(p => ({ ...p, size: e.target.value }))} />
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-4)' }}>
                  <div className="form-group">
                    <label className="form-label">Total Rooms in Property</label>
                    <input className="form-input" type="number" min="0" placeholder="0" value={roomForm.totalRooms} onChange={e => {
                      const val = e.target.value;
                      setRoomForm(p => ({ ...p, totalRooms: val, staybuddyAllocation: val }));
                    }} />
                    <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Any number starting from 0</span>
                  </div>
                  <div className="form-group">
                    <label className="form-label">StayBuddy Allocation</label>
                    <input className="form-input" type="number" min="0" placeholder="0" max={roomForm.totalRooms} value={roomForm.staybuddyAllocation} onChange={e => setRoomForm(p => ({ ...p, staybuddyAllocation: e.target.value }))} />
                    <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Rooms available on StayBuddy (defaults to total rooms)</span>
                  </div>
                </div>
                <div className="form-group">
                  <label className="form-label">Room Images (URLs, one per line)</label>
                  <textarea className="form-input form-textarea" style={{ minHeight: 60 }} placeholder="https://example.com/room1.jpg&#10;https://example.com/room2.jpg" value={roomForm.images} onChange={e => setRoomForm(p => ({ ...p, images: e.target.value }))} />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setAddRoomModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Add Room</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Inventory Panel Modal */}
      {/* Inventory Panel Modal */}
      {inventoryModal && (() => {
        const dToday = new Date();
        const tStr = `${dToday.getFullYear()}-${String(dToday.getMonth() + 1).padStart(2, '0')}-${String(dToday.getDate()).padStart(2, '0')}`;
        const dTomorrow = new Date(dToday);
        dTomorrow.setDate(dTomorrow.getDate() + 1);
        const tmrStr = `${dTomorrow.getFullYear()}-${String(dTomorrow.getMonth() + 1).padStart(2, '0')}-${String(dTomorrow.getDate()).padStart(2, '0')}`;
        const dDayAfter = new Date(dToday);
        dDayAfter.setDate(dDayAfter.getDate() + 2);
        const daStr = `${dDayAfter.getFullYear()}-${String(dDayAfter.getMonth() + 1).padStart(2, '0')}-${String(dDayAfter.getDate()).padStart(2, '0')}`;

        const isViewingToday = inventoryDate === tStr;
        const isViewingTomorrow = inventoryDate === tmrStr;

        const totalBaseAlloc = hotelRooms.reduce((sum, r) => sum + Number(r.staybuddyAllocation !== undefined ? r.staybuddyAllocation : (r.totalRooms || 0)), 0);
        const totalBooked = hotelRooms.reduce((sum, r) => sum + Number(r.bookedRooms || 0), 0);
        const totalAvailable = hotelRooms.reduce((sum, r) => sum + Number(r.availableRooms || 0), 0);
        const totalExtraToday = hotelRooms.reduce((sum, r) => sum + Number(r.extraInventoryToday || 0), 0);

        return (
          <div className="modal-overlay" onClick={() => setInventoryModal(null)}>
            <div className="modal" style={{ maxWidth: '1080px', width: '95%', maxHeight: '92vh', overflowY: 'auto' }} onClick={e => e.stopPropagation()}>
              <div className="modal-header" style={{ borderBottom: '1px solid var(--border-color)', paddingBottom: '16px' }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.25rem', display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span>🏨 {inventoryModal.name}</span>
                    <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--brand-600)', background: 'rgba(37,99,235,0.1)', padding: '2px 8px', borderRadius: '12px' }}>
                      ID: {inventoryModal.hotelId || inventoryModal._id?.slice(-8)}
                    </span>
                  </h3>
                  <p style={{ margin: '4px 0 0 0', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                    Smart B2B Inventory & Pricing Management with 12:00 PM Daily Rollover
                  </p>
                </div>
                <button onClick={() => setInventoryModal(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '1.4rem', color: 'var(--text-muted)' }}>✕</button>
              </div>

              <div className="modal-body" style={{ padding: '20px 24px' }}>
                {/* Smart Rollover Explanation Card */}
                <div style={{ background: 'linear-gradient(135deg, #eff6ff 0%, #f0fdf4 100%)', border: '1px solid #bfdbfe', borderRadius: '12px', padding: '16px 20px', marginBottom: '20px' }}>
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                    <div style={{ fontSize: '1.6rem', lineHeight: 1 }}>⚡</div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 700, fontSize: '0.95rem', color: '#1e3a8a', display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span>Smart 12:00 PM Daily Inventory Rollover Engine</span>
                        <span style={{ fontSize: '0.7rem', background: '#10b981', color: 'white', padding: '2px 8px', borderRadius: 99, fontWeight: 700 }}>ACTIVE</span>
                      </div>
                      <div style={{ fontSize: '0.82rem', color: '#334155', marginTop: 6, lineHeight: 1.5 }}>
                        • <strong>Daily 12:00 PM Auto-Rollover:</strong> Your onboarding base allocation (e.g. 10 rooms) automatically carries over every day by 12:00 PM checkout.<br />
                        • <strong>Date-Aware Smart Inventory:</strong> If 2 rooms are booked today, 8 rooms are available today. When guests check out tomorrow (11:00 AM/12:00 PM), their rooms are automatically released back, giving you full 10 rooms available tomorrow!<br />
                        • <strong>Extra Inventory:</strong> Extra rooms added for today apply specifically to today and reset back to base at 12:00 PM next day.
                      </div>
                    </div>
                  </div>
                </div>

                {/* Date Selection Filter Bar */}
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: '20px', background: 'var(--bg-secondary)', padding: '12px 16px', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Select Inventory Date:</span>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button 
                        type="button" 
                        onClick={() => handleInventoryDateChange(tStr)}
                        className={`btn ${isViewingToday ? 'btn-primary' : 'btn-secondary'}`}
                        style={{ fontSize: '0.8rem', padding: '6px 14px', borderRadius: '8px' }}
                      >
                        ⚡ Today ({new Date(tStr).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })})
                      </button>
                      <button 
                        type="button" 
                        onClick={() => handleInventoryDateChange(tmrStr)}
                        className={`btn ${isViewingTomorrow ? 'btn-primary' : 'btn-secondary'}`}
                        style={{ fontSize: '0.8rem', padding: '6px 14px', borderRadius: '8px' }}
                      >
                        🌅 Tomorrow ({new Date(tmrStr).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })})
                      </button>
                      <button 
                        type="button" 
                        onClick={() => handleInventoryDateChange(daStr)}
                        className={`btn ${inventoryDate === daStr ? 'btn-primary' : 'btn-secondary'}`}
                        style={{ fontSize: '0.8rem', padding: '6px 14px', borderRadius: '8px' }}
                      >
                        📅 Day After ({new Date(daStr).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })})
                      </button>
                    </div>
                  </div>

                  <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 10 }}>
                    <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Custom Date:</label>
                    <button
                      type="button"
                      onClick={() => setShowInventoryCustomDatePicker(prev => !prev)}
                      className="btn btn-secondary"
                      style={{
                        height: 36,
                        fontSize: '0.82rem',
                        padding: '4px 12px',
                        borderRadius: '8px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        background: showInventoryCustomDatePicker ? '#fff7ed' : 'white',
                        border: showInventoryCustomDatePicker ? '1.5px solid #ea580c' : '1px solid #cbd5e1',
                        color: showInventoryCustomDatePicker ? '#ea580c' : '#1e293b',
                        fontWeight: 700,
                        cursor: 'pointer'
                      }}
                    >
                      <span>📅</span>
                      <span>{inventoryDate ? formatBlockDisplayDate(inventoryDate) : 'Pick Date'}</span>
                    </button>

                    {showInventoryCustomDatePicker && (
                      <div
                        style={{
                          position: 'absolute',
                          top: 42,
                          right: 0,
                          zIndex: 100,
                          background: 'white',
                          borderRadius: 16,
                          padding: 16,
                          border: '2px solid #fdba74',
                          boxShadow: '0 12px 28px -6px rgba(234, 88, 12, 0.22)',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          animation: 'fadeIn 0.2s ease',
                        }}
                      >
                        <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, paddingBottom: 8, borderBottom: '1px solid #f1f5f9' }}>
                          <span style={{ fontSize: '0.82rem', fontWeight: 800, color: '#ea580c', display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span>📅</span> Select Extranet Inventory Date
                          </span>
                          <button
                            type="button"
                            onClick={() => setShowInventoryCustomDatePicker(false)}
                            style={{ background: '#f1f5f9', border: 'none', borderRadius: 6, padding: '3px 10px', fontSize: '0.78rem', fontWeight: 700, color: '#475569', cursor: 'pointer' }}
                          >
                            Done ✓
                          </button>
                        </div>
                        <DateRangePicker
                          checkIn={inventoryDate}
                          checkOut={inventoryDate}
                          onChange={(inDate) => {
                            if (inDate) {
                              handleInventoryDateChange(inDate);
                              setShowInventoryCustomDatePicker(false);
                            }
                          }}
                          onClose={() => setShowInventoryCustomDatePicker(false)}
                          activeSelection="checkIn"
                          setActiveSelection={() => {}}
                        />
                      </div>
                    )}
                  </div>
                </div>

                {/* Quick Summary Metric Strip */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginBottom: '20px' }}>
                  <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '12px 16px' }}>
                    <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>Daily Base Allocation</div>
                    <div style={{ fontSize: '1.4rem', fontWeight: 800, color: '#1e293b', marginTop: 4 }}>{totalBaseAlloc} <span style={{ fontSize: '0.75rem', fontWeight: 500, color: '#64748b' }}>Rooms</span></div>
                    <div style={{ fontSize: '0.7rem', color: '#059669', marginTop: 2 }}>Auto-renews 12:00 PM daily</div>
                  </div>

                  {isViewingToday && (
                    <div style={{ background: '#fefce8', border: '1px solid #fef08a', borderRadius: '10px', padding: '12px 16px' }}>
                      <div style={{ fontSize: '0.75rem', color: '#854d0e', fontWeight: 600 }}>Extra Added (Today Only)</div>
                      <div style={{ fontSize: '1.4rem', fontWeight: 800, color: '#a16207', marginTop: 4 }}>+{totalExtraToday} <span style={{ fontSize: '0.75rem', fontWeight: 500 }}>Rooms</span></div>
                      <div style={{ fontSize: '0.7rem', color: '#a16207', marginTop: 2 }}>Resets 12:00 PM tomorrow</div>
                    </div>
                  )}

                  <div style={{ background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: '10px', padding: '12px 16px' }}>
                    <div style={{ fontSize: '0.75rem', color: '#9a3412', fontWeight: 600 }}>Booked on {new Date(inventoryDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</div>
                    <div style={{ fontSize: '1.4rem', fontWeight: 800, color: '#c2410c', marginTop: 4 }}>{totalBooked} <span style={{ fontSize: '0.75rem', fontWeight: 500 }}>Rooms</span></div>
                    <div style={{ fontSize: '0.7rem', color: '#ea580c', marginTop: 2 }}>From active reservations</div>
                  </div>

                  <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '10px', padding: '12px 16px' }}>
                    <div style={{ fontSize: '0.75rem', color: '#166534', fontWeight: 600 }}>Smart Available on {new Date(inventoryDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</div>
                    <div style={{ fontSize: '1.4rem', fontWeight: 800, color: '#15803d', marginTop: 4 }}>{totalAvailable} <span style={{ fontSize: '0.75rem', fontWeight: 500 }}>Rooms</span></div>
                    <div style={{ fontSize: '0.7rem', color: '#16a34a', marginTop: 2 }}>{isViewingTomorrow ? '⚡ Base restored for tomorrow' : 'Live instant confirmation'}</div>
                  </div>
                </div>

                {loadingRooms ? (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '40px' }}>
                    <div className="spinner" style={{ width: 40, height: 40, marginBottom: 12 }} />
                    <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Calculating smart date-based inventory...</span>
                  </div>
                ) : hotelRooms.length === 0 ? (
                  <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)' }}>
                    No rooms added for this hotel yet.
                  </div>
                ) : (
                  <div style={{ overflowX: 'auto', border: '1px solid var(--border-color)', borderRadius: '10px' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                      <thead>
                        <tr style={{ background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border-color)', textAlign: 'left' }}>
                          <th style={{ padding: '12px 10px' }}>Room Type</th>
                          <th style={{ padding: '12px 10px' }}>Sgl (₹)</th>
                          <th style={{ padding: '12px 10px' }}>Dbl (₹)</th>
                          <th style={{ padding: '12px 10px' }}>Trp (₹)</th>
                          <th style={{ padding: '12px 10px', textAlign: 'center' }}>Total</th>
                          <th style={{ padding: '12px 10px', textAlign: 'center' }}>Daily Base (Alloc)</th>
                          {isViewingToday && <th style={{ padding: '12px 10px', textAlign: 'center' }}>Extra (Today)</th>}
                          <th style={{ padding: '12px 10px', textAlign: 'center' }}>Booked ({new Date(inventoryDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })})</th>
                          <th style={{ padding: '12px 10px', textAlign: 'center' }}>Smart Available</th>
                          <th style={{ padding: '12px 10px' }}>Plan</th>
                          <th style={{ padding: '12px 10px' }}>Images</th>
                        </tr>
                      </thead>
                      <tbody>
                        {hotelRooms.map((room, i) => (
                          <Fragment key={room._id}>
                            <tr style={{ borderBottom: '1px solid var(--border-color)', background: i % 2 === 0 ? 'white' : '#fcfcfc' }}>
                              <td style={{ padding: '12px 10px', fontWeight: 600 }}>{room.type}</td>
                              <td style={{ padding: '12px 10px' }}><input type="number" style={{ width: 60, padding: '4px 6px', borderRadius: 4, border: '1px solid #cbd5e1' }} value={room.priceSingle || ''} onChange={e => saveRoomInventory(i, 'priceSingle', Number(e.target.value))} /></td>
                              <td style={{ padding: '12px 10px' }}><input type="number" style={{ width: 60, padding: '4px 6px', borderRadius: 4, border: '1px solid #cbd5e1' }} value={room.priceDouble || ''} onChange={e => saveRoomInventory(i, 'priceDouble', Number(e.target.value))} /></td>
                              <td style={{ padding: '12px 10px' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                                  <input 
                                    type="number" 
                                    style={{ width: 55, padding: '4px 6px', borderRadius: 4, border: '1px solid #cbd5e1' }} 
                                    value={room.priceTriple || ''} 
                                    placeholder="—"
                                    onChange={e => saveRoomInventory(i, 'priceTriple', Number(e.target.value))} 
                                    title="Triple occupancy price. If blank or 0, max capacity is 2 guests."
                                  />
                                  {Number(room.priceTriple) > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => saveRoomInventory(i, 'priceTriple', 0)}
                                      style={{
                                        background: '#fee2e2',
                                        border: 'none',
                                        color: '#dc2626',
                                        borderRadius: 3,
                                        padding: '2px 4px',
                                        fontSize: '0.65rem',
                                        fontWeight: 800,
                                        cursor: 'pointer',
                                      }}
                                      title="Delete 3-occupancy (restricts room to max 2 guests)"
                                    >
                                      ✕
                                    </button>
                                  )}
                                </div>
                              </td>
                              <td style={{ padding: '12px 10px', textAlign: 'center', color: 'var(--text-muted)' }}>{room.totalRooms}</td>
                              <td style={{ padding: '12px 10px', textAlign: 'center' }}>
                                <input 
                                  type="number" 
                                  style={{ width: 55, padding: '4px 6px', textAlign: 'center', borderRadius: 4, border: '1px solid #94a3b8', fontWeight: 600 }} 
                                  value={room.staybuddyAllocation || ''} 
                                  onChange={e => saveRoomInventory(i, 'staybuddyAllocation', Number(e.target.value))} 
                                  title="Onboarding Base Allocation — Rolls over every day at 12:00 PM"
                                />
                              </td>
                              {isViewingToday && (
                                <td style={{ padding: '12px 10px', textAlign: 'center' }}>
                                  <input 
                                    type="number" 
                                    style={{ width: 55, padding: '4px 6px', textAlign: 'center', background: '#fef9c3', border: '1px solid #fde047', borderRadius: 4, fontWeight: 700, color: '#854d0e' }} 
                                    value={room.extraInventoryToday || ''} 
                                    onChange={e => saveRoomInventory(i, 'extraInventoryToday', Number(e.target.value))} 
                                    placeholder="+0" 
                                    title="Extra inventory added specifically for today. Resets at 12:00 PM tomorrow."
                                  />
                                </td>
                              )}
                              <td style={{ padding: '12px 10px', textAlign: 'center' }}>
                                {room.bookedRooms > 0 ? (
                                  <button 
                                    type="button" 
                                    onClick={() => setExpandedRoomBookings(expandedRoomBookings === room._id ? null : room._id)}
                                    style={{ background: '#ffedd5', border: '1px solid #fdba74', color: '#c2410c', padding: '3px 8px', borderRadius: '12px', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer' }}
                                    title="Click to view guest bookings for this date"
                                  >
                                    {room.bookedRooms} Booked ▾
                                  </button>
                                ) : (
                                  <span style={{ color: '#94a3b8', fontSize: '0.8rem' }}>0 Booked</span>
                                )}
                              </td>
                              <td style={{ padding: '12px 10px', textAlign: 'center' }}>
                                <span style={{ background: '#dcfce7', border: '1px solid #86efac', color: '#15803d', padding: '4px 10px', borderRadius: '12px', fontWeight: 800, fontSize: '0.85rem' }}>
                                  {room.availableRooms !== undefined ? room.availableRooms : (room.staybuddyAllocation || room.totalRooms)} Left
                                </span>
                              </td>
                              <td style={{ padding: '12px 10px' }}>
                                <select className="form-input form-select" value={room.ratePlan || 'EP'} onChange={e => saveRoomInventory(i, 'ratePlan', e.target.value)} style={{ padding: '4px 8px', fontSize: '0.8rem', height: 32 }}>
                                  <option value="EP">EP</option>
                                  <option value="CP">CP</option>
                                  <option value="MAP">MAP</option>
                                  <option value="AP">AP</option>
                                </select>
                              </td>
                              <td style={{ padding: '12px 10px' }}>
                                <input 
                                  type="text" 
                                  style={{ width: 110, padding: '4px 6px', fontSize: '0.75rem', borderRadius: 4, border: '1px solid #cbd5e1' }} 
                                  placeholder="url1,url2" 
                                  value={(room.images || []).join(',')} 
                                  onChange={e => saveRoomInventory(i, 'images', e.target.value.split(',').map((s: string) => s.trim()).filter(Boolean))} 
                                />
                              </td>
                            </tr>
                            {/* Expandable Guest Booking Details */}
                            {expandedRoomBookings === room._id && (room.activeBookings || []).length > 0 && (
                              <tr style={{ background: '#fffbeb' }}>
                                <td colSpan={isViewingToday ? 12 : 11} style={{ padding: '10px 16px', borderBottom: '1px solid #fde68a' }}>
                                  <div style={{ fontSize: '0.78rem', color: '#92400e', fontWeight: 700, marginBottom: 6 }}>
                                    Active Reservations Occupying Rooms on {new Date(inventoryDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}:
                                  </div>
                                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                                    {(room.activeBookings || []).map((b: any, bIdx: number) => (
                                      <div key={bIdx} style={{ background: 'white', border: '1px solid #fcd34d', borderRadius: 6, padding: '6px 10px', fontSize: '0.75rem', color: '#78350f' }}>
                                        <strong>👤 {b.guestName}</strong> ({b.rooms} room{b.rooms > 1 ? 's' : ''}) • Stay: {new Date(b.checkIn).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} → {new Date(b.checkOut).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} • #{b.bookingId}
                                      </div>
                                    ))}
                                  </div>
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '16px' }}>
                  <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', margin: 0 }}>
                    * Base allocation changes apply automatically to future rollover cycles. Extra inventory added is day-specific.
                  </p>
                  <div style={{ fontSize: '0.75rem', color: '#059669', fontWeight: 600 }}>
                    ✓ 12:00 PM Daily Check-out & Inventory Release Scheduled
                  </div>
                </div>
              </div>

              <div className="modal-footer" style={{ borderTop: '1px solid var(--border-color)', padding: '14px 24px', display: 'flex', justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setInventoryModal(null)}>Close</button>
              </div>
            </div>
          </div>
        );
      })()}
      
      {/* Impressive Bottom Slide-Up Graphic Intro Modal */}
      <PartnerExtranetIntroModal
        isOpen={!!extranetIntroTarget}
        onClose={() => setExtranetIntroTarget(null)}
        onOpenExtranet={() => {
          const target = extranetIntroTarget;
          setExtranetIntroTarget(null);
          if (target) openExtranetModal(target);
        }}
        hotelName={extranetIntroTarget?.name}
        hotelCity={extranetIntroTarget?.city}
      />
      
      {extranetModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'var(--bg-secondary, #f8fafc)', display: 'flex', flexDirection: 'column', width: '100%', maxWidth: '100vw', height: '100dvh', overflow: 'hidden', boxSizing: 'border-box' }}>
            {/* Modal Header */}
            <div style={{ background: 'var(--brand-500, #f97316)', color: 'white', padding: '14px 18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', boxSizing: 'border-box', flexWrap: 'wrap', gap: 12, flexShrink: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                <div style={{ background: 'rgba(255,255,255,0.2)', padding: '8px 10px', borderRadius: 'var(--radius-lg, 12px)', display: 'flex', fontSize: '1.3rem', flexShrink: 0 }}>
                  🏨
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <h2 style={{ fontSize: '1.15rem', fontWeight: 800, color: 'white', margin: 0, letterSpacing: '-0.01em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      Extranet Manager — {extranetModal.name}
                    </h2>
                    <span style={{ fontSize: '0.72rem', background: 'rgba(255,255,255,0.22)', color: 'white', fontWeight: 700, padding: '2px 8px', borderRadius: 12 }}>
                      {extranetModal.city || 'Partner Property'}
                    </span>
                  </div>
                  <p style={{ color: 'rgba(255,255,255,0.9)', fontSize: '0.8rem', margin: '2px 0 0', fontWeight: 500 }}>
                    Complete CRM, onboarding and inventory control • {
                      extranetModalTab === 'property' ? 'Tab 1 of 6 — Property Info' :
                      extranetModalTab === 'location' ? 'Tab 2 of 6 — Location & Transit' :
                      extranetModalTab === 'amenities' ? 'Tab 3 of 6 — Amenities & Meal Plans' :
                      extranetModalTab === 'rooms' ? 'Tab 4 of 6 — Rooms & Pricing' :
                      extranetModalTab === 'photos' ? 'Tab 5 of 6 — Photos & 30-Photo Gallery' :
                      'Tab 6 of 6 — Policies & Smart Block'
                    }
                  </p>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => setExtranetIntroTarget(extranetModal)}
                  style={{
                    padding: '6px 12px',
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    background: 'rgba(255,255,255,0.2)',
                    color: 'white',
                    border: '1px solid rgba(255,255,255,0.38)',
                    borderRadius: 8,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6
                  }}
                >
                  <span>✨ Tour Graphic</span>
                </button>
                <button
                  type="button"
                  onClick={() => openBlockModal(extranetModal)}
                  style={{
                    padding: '6px 14px',
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    background: 'white',
                    color: '#ea580c',
                    border: '1px solid white',
                    borderRadius: 8,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6
                  }}
                >
                  <span>🔒 Smart Block</span>
                </button>
                <button 
                  type="button"
                  onClick={() => setExtranetModal(null)} 
                  style={{ 
                    background: 'rgba(255,255,255,0.2)', 
                    border: 'none', 
                    width: 36, 
                    height: 36, 
                    borderRadius: 10, 
                    cursor: 'pointer', 
                    fontSize: '1.1rem', 
                    color: 'white',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Segmented Nav Tabs (Matching Photo 1 & 5) */}
            <div style={{
              display: 'flex',
              background: 'white',
              borderBottom: '1px solid #e2e8f0',
              padding: '0 8px',
              overflowX: 'auto',
              WebkitOverflowScrolling: 'touch',
              scrollbarWidth: 'none',
              width: '100%',
              boxSizing: 'border-box',
              flexShrink: 0
            }}>
              {[
                { id: 'property', label: 'PROPERTY', step: 1 },
                { id: 'location', label: 'LOCATION', step: 2 },
                { id: 'amenities', label: 'AMENITIES', step: 3 },
                { id: 'rooms', label: 'ROOMS', step: 4 },
                { id: 'photos', label: 'PHOTOS', step: 5 },
                { id: 'policies', label: 'POLICIES', step: 6 },
              ].map(t => {
                const isActive = extranetModalTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setExtranetModalTab(t.id as any)}
                    style={{
                      flex: '1 0 auto',
                      minWidth: 75,
                      padding: '12px 12px',
                      background: 'none',
                      border: 'none',
                      borderBottom: isActive ? '3px solid var(--brand-500, #f97316)' : '3px solid transparent',
                      color: isActive ? 'var(--brand-600, #ea580c)' : '#64748b',
                      fontWeight: isActive ? 800 : 600,
                      fontSize: '0.78rem',
                      letterSpacing: '0.04em',
                      cursor: 'pointer',
                      textAlign: 'center',
                      transition: 'all 0.2s ease',
                      whiteSpace: 'nowrap'
                    }}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>

            {/* Modal Body / Tab Contents */}
            <div className="hide-scrollbar" style={{ flex: 1, overflowY: 'auto', padding: '24px 18px' }}>
              <form id="extranet-edit-form" onSubmit={async (e) => {
                e.preventDefault();
                const sanitizedRooms = (extranetModal.rooms || []).map((r: any) => {
                  const bSingle = Number(r.b2bPriceSingle) || Number(r.priceSingle) || 0;
                  const bDouble = Number(r.b2bPriceDouble) || Number(r.priceDouble) || 0;
                  const bTriple = Number(r.b2bPriceTriple) || Number(r.priceTriple) || 0;
                  const margin = Number(extranetModal.marginPercentage) || 15;
                  const mult = 1 + margin / 100;
                  const pSingle = Number(r.priceSingle) > 0 ? Number(r.priceSingle) : Math.round(bSingle * mult);
                  const pDouble = Number(r.priceDouble) > 0 ? Number(r.priceDouble) : Math.round(bDouble * mult);
                  const pTriple = Number(r.priceTriple) > 0 ? Number(r.priceTriple) : (bTriple > 0 ? Math.round(bTriple * mult) : 0);
                  const maxGuests = bTriple > 0 ? 3 : (bDouble > 0 ? 2 : (bSingle > 0 ? 1 : 2));
                  const bedType = maxGuests === 1 ? 'Single' : (r.bedType || 'Double');
                  return {
                    ...r,
                    b2bPriceSingle: bSingle,
                    b2bPriceDouble: bDouble,
                    b2bPriceTriple: bTriple,
                    b2bPrice: bDouble || bSingle || 0,
                    priceSingle: pSingle,
                    priceDouble: pDouble,
                    priceTriple: pTriple,
                    price: pDouble || pSingle || 0,
                    clientPrice: pDouble || pSingle || 0,
                    maxGuests,
                    bedType,
                  };
                });
                const updatedPayload = { 
                  ...extranetModal, 
                  rooms: sanitizedRooms,
                  images: extranetModal.images || [] 
                };
                const isUserAdmin = Boolean((session?.user as any)?.role === 'admin' || session?.user?.email?.toLowerCase().includes('staybuddy'));
                const result = await updateHotelStatus(extranetModal._id, updatedPayload);
                setExtranetModal(null);
                if (!result?.ok) {
                  alert(result?.data?.error || 'Failed to save changes. Please try again.');
                } else if (isUserAdmin || !result?.data?.pendingApproval) {
                  alert('Property & photos saved successfully! Changes are live on the website immediately.');
                } else {
                  alert(result?.data?.message || 'Photos & property details saved! Room pricing/inventory changes sent to Admin for approval.');
                }
              }} style={{ display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 960, margin: '0 auto', width: '100%', paddingBottom: 24 }}>
                
                {/* TAB 1: PROPERTY */}
                {extranetModalTab === 'property' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                    {/* Basic Info */}
                    <div style={{ background: 'white', padding: 22, borderRadius: 16, border: '1px solid #e2e8f0' }}>
                      <h3 style={{ fontSize: '1.05rem', fontWeight: 800, marginBottom: 14, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span>📝 Property Information</span>
                      </h3>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>
                            {getPropertyTypeConfig(extranetModal.propertyType).nameLabel} *
                          </label>
                          <input type="text" value={extranetModal.name || ''} onChange={e => setExtranetModal({...extranetModal, name: e.target.value})} style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.9rem' }} required />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>Property Type</label>
                          <select value={extranetModal.propertyType || 'Hotel'} onChange={e => setExtranetModal({...extranetModal, propertyType: e.target.value})} style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.9rem' }}>
                            <option value="Hotel">🏨 Hotel</option>
                            <option value="Resort">🏖️ Resort</option>
                            <option value="Villa">🏡 Villa</option>
                            <option value="Homestay">🏠 Homestay</option>
                            <option value="Serviced Apartment">🏢 Serviced Apartment</option>
                            <option value="Hostel / Backpacker">🛏️ Hostel / Backpacker</option>
                            <option value="Boutique Hotel">✨ Boutique Hotel</option>
                          </select>
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>Star Rating (1 - 5)</label>
                          <select value={extranetModal.starRating || 3} onChange={e => setExtranetModal({...extranetModal, starRating: Number(e.target.value)})} style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.9rem', fontWeight: 700, color: '#b45309' }}>
                            <option value={1}>★ 1 Star</option>
                            <option value={2}>★★ 2 Star</option>
                            <option value={3}>★★★ 3 Star</option>
                            <option value={4}>★★★★ 4 Star</option>
                            <option value={5}>★★★★★ 5 Star</option>
                          </select>
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>Category</label>
                          <select value={extranetModal.category || 'Standard'} onChange={e => setExtranetModal({...extranetModal, category: e.target.value})} style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.9rem' }}>
                            <option value="Budget">Budget</option>
                            <option value="Standard">Standard</option>
                            <option value="Premium">Premium</option>
                            <option value="Luxury">Luxury</option>
                          </select>
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>
                            {getPropertyTypeConfig(extranetModal.propertyType).unitsLabel}
                          </label>
                          <input type="number" value={extranetModal.totalPropertyRooms || 10} onChange={e => setExtranetModal({...extranetModal, totalPropertyRooms: Number(e.target.value)})} style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.9rem' }} />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>StayBuddy Allocation</label>
                          <input type="number" value={extranetModal.staybuddyAllocation || 5} onChange={e => setExtranetModal({...extranetModal, staybuddyAllocation: Number(e.target.value)})} style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1.5px solid #fed7aa', background: '#fff7ed', fontSize: '0.9rem', fontWeight: 700, color: '#c2410c' }} />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>
                            {getPropertyTypeConfig(extranetModal.propertyType).floorsLabel}
                          </label>
                          <input type="number" value={extranetModal.totalFloors || 4} onChange={e => setExtranetModal({...extranetModal, totalFloors: Number(e.target.value)})} style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.9rem' }} />
                        </div>
                      </div>

                      {extranetModal.propertyType === 'Resort' && (
                        <div style={{ marginTop: 14, background: 'linear-gradient(135deg, #f0fdfa 0%, #fff7ed 100%)', border: '1.5px solid #99f6e4', borderRadius: 12, padding: 14 }}>
                          <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f766e', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 10 }}>
                            🌴 Resort Experience &amp; Grounds
                          </div>
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
                            <div>
                              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#115e59', marginBottom: 4 }}>Resort Theme</label>
                              <select
                                value={extranetModal.resortTheme || 'Beachfront Resort'}
                                onChange={e => setExtranetModal({ ...extranetModal, resortTheme: e.target.value })}
                                style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.88rem', background: 'white' }}
                              >
                                <option value="Beachfront Resort">🏖️ Beachfront Resort</option>
                                <option value="Hill Station Retreat">⛰️ Hill Station Retreat</option>
                                <option value="Jungle & Wildlife">🌿 Jungle &amp; Wildlife</option>
                                <option value="Pool & Spa Resort">💆 Pool &amp; Spa Resort</option>
                                <option value="Backwater / Lakefront">🚤 Backwater / Lakefront</option>
                                <option value="Heritage / Palace Resort">🏰 Heritage / Palace Resort</option>
                              </select>
                            </div>
                            <div>
                              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#115e59', marginBottom: 4 }}>Grounds / Acreage</label>
                              <input
                                type="text"
                                placeholder="e.g. 12 Acres Lush Gardens"
                                value={extranetModal.resortAcreage || ''}
                                onChange={e => setExtranetModal({ ...extranetModal, resortAcreage: e.target.value })}
                                style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.88rem' }}
                              />
                            </div>
                            <div>
                              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#115e59', marginBottom: 4 }}>Day Outing / Day Pass</label>
                              <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', padding: '9px 12px', background: 'white', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.85rem', fontWeight: 600 }}>
                                <input
                                  type="checkbox"
                                  checked={Boolean(extranetModal.dayOutingAvailable)}
                                  onChange={e => setExtranetModal({ ...extranetModal, dayOutingAvailable: e.target.checked })}
                                  style={{ accentColor: '#0f766e' }}
                                />
                                <span>Day Pass Available</span>
                              </label>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Description with AI Assistant */}
                      <div style={{ marginTop: 14 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                          <label style={{ fontSize: '0.78rem', fontWeight: 700, color: '#64748b' }}>Property Description *</label>
                          <button
                            type="button"
                            onClick={generateExtranetAIDescription}
                            disabled={extranetAiLoading}
                            style={{
                              padding: '4px 10px',
                              fontSize: '0.75rem',
                              fontWeight: 700,
                              background: '#eff6ff',
                              color: '#2563eb',
                              border: '1px solid #bfdbfe',
                              borderRadius: 6,
                              cursor: extranetAiLoading ? 'wait' : 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: 4
                            }}
                          >
                            <span>{extranetAiLoading ? '⏳ Generating...' : '✨ AI Enhance Description'}</span>
                          </button>
                        </div>
                        <textarea 
                          value={extranetModal.description || ''} 
                          onChange={e => setExtranetModal({...extranetModal, description: e.target.value})} 
                          rows={4} 
                          placeholder="Describe your property, its unique features, and what guests can expect..."
                          style={{ width: '100%', padding: '10px 14px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.88rem', lineHeight: 1.5 }} 
                        />
                      </div>
                    </div>

                    {/* Contact Person Card */}
                    <div style={{ background: 'white', padding: 22, borderRadius: 16, border: '1px solid #e2e8f0' }}>
                      <h3 style={{ fontSize: '1.05rem', fontWeight: 800, marginBottom: 14, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span>📞 Contact Person</span>
                      </h3>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>Contact Name</label>
                          <input type="text" value={extranetModal.contactName || ''} onChange={e => setExtranetModal({...extranetModal, contactName: e.target.value})} placeholder="e.g. Rahul Sharma" style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.9rem' }} />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>Designation</label>
                          <input type="text" value={extranetModal.contactDesignation || 'General Manager'} onChange={e => setExtranetModal({...extranetModal, contactDesignation: e.target.value})} placeholder="e.g. General Manager" style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.9rem' }} />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>Contact Phone</label>
                          <input type="text" value={extranetModal.contactPhone || ''} onChange={e => setExtranetModal({...extranetModal, contactPhone: e.target.value})} placeholder="+91 98765 43210" style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.9rem' }} />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>Partner Email (Isolated for this hotel)</label>
                          <input type="email" value={extranetModal.partnerEmail || extranetModal.contactEmail || ''} onChange={e => setExtranetModal({...extranetModal, partnerEmail: e.target.value, contactEmail: e.target.value})} placeholder="partner@hotel.com" style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1.5px solid #bbf7d0', background: '#f0fdf4', fontSize: '0.9rem', fontWeight: 600, color: '#166534' }} />
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 2: LOCATION */}
                {extranetModalTab === 'location' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                    <div style={{ background: 'white', padding: 22, borderRadius: 16, border: '1px solid #e2e8f0' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 8 }}>
                        <h3 style={{ fontSize: '1.05rem', fontWeight: 800, margin: 0, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span>📍 Location & Transit Details</span>
                        </h3>
                        <button
                          type="button"
                          onClick={getExtranetLocation}
                          style={{
                            padding: '6px 12px',
                            fontSize: '0.8rem',
                            fontWeight: 700,
                            background: '#eff6ff',
                            color: '#2563eb',
                            border: '1px solid #bfdbfe',
                            borderRadius: 8,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6
                          }}
                        >
                          <span>📍 Auto-Detect Current GPS</span>
                        </button>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>City *</label>
                          <input type="text" value={extranetModal.city || ''} onChange={e => setExtranetModal({...extranetModal, city: e.target.value})} placeholder="e.g. Hyderabad" style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.9rem' }} required />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>Area / Locality</label>
                          <input type="text" value={extranetModal.area || ''} onChange={e => setExtranetModal({...extranetModal, area: e.target.value})} placeholder="e.g. Shamshabad / Hitec City" style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.9rem' }} />
                        </div>
                        <div style={{ gridColumn: '1 / -1' }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4, flexWrap: 'wrap', gap: 6 }}>
                            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.78rem', fontWeight: 700, color: '#64748b', margin: 0 }}>
                              <span>📍 Coordinates (Latitude & Longitude in 1 line)</span>
                              <span style={{ fontSize: '0.72rem', fontWeight: 500, color: '#94a3b8' }}>(Paste from Google Maps)</span>
                            </label>
                            {extranetModal.lat && extranetModal.lng && (
                              <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#059669', background: '#ecfdf5', padding: '1px 6px', borderRadius: 4, border: '1px solid #a7f3d0' }}>
                                ✓ {extranetModal.lat}, {extranetModal.lng}
                              </span>
                            )}
                          </div>
                          <div style={{ position: 'relative' }}>
                            <input 
                              type="text" 
                              value={extranetModal.lat && extranetModal.lng ? `${extranetModal.lat}, ${extranetModal.lng}` : (extranetModal.lat || extranetModal.lng || '')} 
                              onChange={e => {
                                const val = e.target.value;
                                const parsed = parseCoordinates(val);
                                if (parsed) {
                                  setExtranetModal((p: any) => ({ ...p, lat: parsed.lat, lng: parsed.lng }));
                                } else {
                                  const parts = val.split(/[,\s;/|]+/).map(s => s.trim()).filter(Boolean);
                                  if (parts.length >= 2) {
                                    setExtranetModal((p: any) => ({ ...p, lat: parts[0], lng: parts[1] }));
                                  } else if (parts.length === 1) {
                                    setExtranetModal((p: any) => ({ ...p, lat: parts[0] }));
                                  } else {
                                    setExtranetModal((p: any) => ({ ...p, lat: '', lng: '' }));
                                  }
                                }
                              }} 
                              placeholder="e.g. 17.385044, 78.486671 (Paste from Google Maps)" 
                              style={{ width: '100%', padding: '9px 12px', paddingRight: '75px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.9rem', fontFamily: 'monospace', fontWeight: 600 }} 
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.readText) {
                                    const text = await navigator.clipboard.readText();
                                    if (text) {
                                      const parsed = parseCoordinates(text);
                                      if (parsed) setExtranetModal((p: any) => ({ ...p, lat: parsed.lat, lng: parsed.lng }));
                                    }
                                  }
                                } catch (e) {}
                              }}
                              style={{ position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)', background: '#f1f5f9', border: '1px solid #cbd5e1', borderRadius: 4, padding: '3px 8px', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}
                            >
                              <span>📋</span>
                              <span>Paste</span>
                            </button>
                          </div>
                        </div>
                        <div style={{ gridColumn: '1 / -1' }}>
                          <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>Full Property Address</label>
                          <input type="text" value={extranetModal.address || ''} onChange={e => setExtranetModal({...extranetModal, address: e.target.value})} placeholder="Plot 12, Main Road..." style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.9rem' }} />
                        </div>
                        <div style={{ gridColumn: '1 / -1' }}>
                          <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>Search String / Landmark Display</label>
                          <input type="text" value={extranetModal.location || ''} onChange={e => setExtranetModal({...extranetModal, location: e.target.value})} placeholder="Near Rajiv Gandhi Airport, Hyderabad" style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.9rem' }} />
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 3: AMENITIES */}
                {extranetModalTab === 'amenities' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                    <div style={{ background: 'white', padding: 22, borderRadius: 16, border: '1px solid #e2e8f0' }}>
                      <h3 style={{ fontSize: '1.05rem', fontWeight: 800, marginBottom: 14, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span>✨ Property Amenities</span>
                      </h3>
                      <p style={{ margin: '0 0 14px', fontSize: '0.82rem', color: '#64748b' }}>Select all amenities available at this property to showcase on search cards and hotel detail pages.</p>
                      
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        {getPropertyTypeConfig(extranetModal.propertyType).amenities.map(am => {
                          const has = (extranetModal.amenities || []).includes(am);
                          return (
                            <div 
                              key={am} 
                              onClick={() => {
                                const newAm = has 
                                  ? extranetModal.amenities.filter((a: string) => a !== am) 
                                  : [...(extranetModal.amenities || []), am];
                                setExtranetModal({...extranetModal, amenities: newAm});
                              }} 
                              style={{ 
                                padding: '8px 14px', 
                                borderRadius: 10, 
                                border: `1.5px solid ${has ? '#2563eb' : '#cbd5e1'}`, 
                                background: has ? '#eff6ff' : 'white', 
                                color: has ? '#1d4ed8' : '#64748b', 
                                cursor: 'pointer', 
                                fontSize: '0.84rem', 
                                fontWeight: has ? 700 : 500,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 6,
                                transition: 'all 0.15s ease'
                              }}
                            >
                              <span>{has ? '✓' : '+'}</span>
                              <span>{am}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div style={{ background: 'white', padding: 22, borderRadius: 16, border: '1px solid #e2e8f0' }}>
                      <h3 style={{ fontSize: '1.05rem', fontWeight: 800, marginBottom: 14, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span>🍽️ Food Plans & Timings</span>
                      </h3>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14 }}>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>Standard Check-in Time</label>
                          <input type="text" value={extranetModal.checkInTime || '12:00 PM'} onChange={e => setExtranetModal({...extranetModal, checkInTime: e.target.value})} style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.9rem' }} />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>Standard Check-out Time</label>
                          <input type="text" value={extranetModal.checkOutTime || '11:00 AM'} onChange={e => setExtranetModal({...extranetModal, checkOutTime: e.target.value})} style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.9rem' }} />
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 4: ROOMS (Matching Photo 1) */}
                {extranetModalTab === 'rooms' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                      <div>
                        <h3 style={{ fontSize: '1.1rem', fontWeight: 800, color: '#0f172a', margin: 0 }}>
                          {getPropertyTypeConfig(extranetModal.propertyType).staySectionTitle}
                        </h3>
                        <p style={{ margin: '2px 0 0', fontSize: '0.8rem', color: '#64748b' }}>
                          {getPropertyTypeConfig(extranetModal.propertyType).staySectionSubtitle}
                        </p>
                      </div>
                      <button 
                        type="button" 
                        onClick={() => {
                          const cfg = getPropertyTypeConfig(extranetModal.propertyType);
                          const newRoom = { 
                            id: 'new_' + Date.now().toString(), 
                            type: cfg.stayChips[0] || 'Deluxe Room', 
                            priceSingle: 1500, 
                            priceDouble: 2000, 
                            priceTriple: 0, 
                            b2bPrice: 1200, 
                            maxGuests: 2, 
                            totalRooms: 10, 
                            staybuddyAllocation: 5, 
                            ratePlan: 'EP',
                            amenities: ['AC', 'Free WiFi', 'Room Service'],
                            description: 'Spacious modern room with premium bedding and amenities.',
                            images: []
                          };
                          setExtranetModal({...extranetModal, rooms: [...(extranetModal.rooms || []), newRoom]});
                        }} 
                        style={{ background: 'var(--brand-500, #f97316)', color: 'white', border: 'none', padding: '8px 16px', borderRadius: 8, cursor: 'pointer', fontWeight: 700, fontSize: '0.82rem', display: 'flex', alignItems: 'center', gap: 6 }}
                      >
                        {getPropertyTypeConfig(extranetModal.propertyType).addStayButtonLabel}
                      </button>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                      {(extranetModal.rooms || []).map((room: any, rIdx: number) => (
                        <div key={room.id || room._id || rIdx} style={{ padding: 20, border: '1.5px solid #e2e8f0', borderRadius: 16, background: 'white', boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, borderBottom: '1px solid #f1f5f9', paddingBottom: 10 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <span style={{ background: '#f97316', color: 'white', fontSize: '0.75rem', fontWeight: 800, padding: '2px 8px', borderRadius: 6 }}>
                                Room {rIdx + 1}
                              </span>
                              <input 
                                type="text" 
                                value={room.type || 'Standard Room'} 
                                onChange={e => {
                                  const updatedRooms = [...extranetModal.rooms];
                                  updatedRooms[rIdx].type = e.target.value;
                                  setExtranetModal({...extranetModal, rooms: updatedRooms});
                                }} 
                                style={{ fontSize: '1rem', fontWeight: 800, color: '#0f172a', border: 'none', borderBottom: '1.5px dashed #cbd5e1', padding: '2px 6px', background: 'transparent' }} 
                              />
                            </div>
                            <button 
                              type="button" 
                              onClick={() => {
                                const roomToDelete = extranetModal.rooms[rIdx];
                                if (confirm(`Are you sure you want to remove "${roomToDelete.type || 'this room'}"?`)) {
                                  const updatedRooms = extranetModal.rooms.filter((_: any, idx: number) => idx !== rIdx);
                                  setExtranetModal({...extranetModal, rooms: updatedRooms});
                                }
                              }} 
                              style={{ color: '#ef4444', background: '#fee2e2', border: 'none', borderRadius: 6, padding: '4px 10px', cursor: 'pointer', fontSize: '0.78rem', fontWeight: 700 }}
                            >
                              ✕ Remove Room
                            </button>
                          </div>

                          {/* Pricing & Allowed Occupancy Summary Badge */}
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, flexWrap: 'wrap', gap: 6 }}>
                            <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b' }}>Allowed Occupancy:</span>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              {Number(room.priceSingle) > 0 ? (
                                <span style={{ background: '#ecfdf5', color: '#059669', border: '1px solid #a7f3d0', padding: '2px 8px', borderRadius: 10, fontSize: '0.7rem', fontWeight: 700 }}>
                                  ✓ 1 Guest (Single)
                                </span>
                              ) : (
                                <span style={{ background: '#f1f5f9', color: '#94a3b8', padding: '2px 8px', borderRadius: 10, fontSize: '0.7rem', fontWeight: 600 }}>
                                  1 Guest
                                </span>
                              )}
                              {Number(room.priceDouble) > 0 ? (
                                <span style={{ background: '#ecfdf5', color: '#059669', border: '1px solid #a7f3d0', padding: '2px 8px', borderRadius: 10, fontSize: '0.7rem', fontWeight: 700 }}>
                                  ✓ 2 Guests (Double)
                                </span>
                              ) : (
                                <span style={{ background: '#fef2f2', color: '#dc2626', border: '1px solid #fecaca', padding: '2px 8px', borderRadius: 10, fontSize: '0.7rem', fontWeight: 700 }} title="Double price not entered. Guests cannot book double occupancy in this room.">
                                  ✕ Double Not Added (No 2-Occupancy)
                                </span>
                              )}
                              {Number(room.priceTriple) > 0 ? (
                                <span style={{ background: '#ecfdf5', color: '#059669', border: '1px solid #a7f3d0', padding: '2px 8px', borderRadius: 10, fontSize: '0.7rem', fontWeight: 700 }}>
                                  ✓ 3 Guests (Triple Active)
                                </span>
                              ) : (
                                <span style={{ background: '#fef2f2', color: '#991b1b', border: '1px solid #fecaca', padding: '2px 8px', borderRadius: 10, fontSize: '0.7rem', fontWeight: 700 }} title="Guests cannot book 3 adults for this room">
                                  ✕ 3-Occupancy Not Added (Max {Number(room.priceDouble) > 0 ? 2 : 1} Guests)
                                </span>
                              )}
                            </div>
                          </div>

                          {/* 5-Column Pricing & Rate Plan Row (Matching Photo 1) */}
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))', gap: 12, marginBottom: 14 }}>
                            <div>
                              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 800, color: '#c2410c', marginBottom: 4 }}>Single Price (₹) *</label>
                              <input 
                                type="number" 
                                placeholder="e.g. 1500" 
                                value={room.b2bPriceSingle !== undefined && room.b2bPriceSingle !== null && Number(room.b2bPriceSingle) > 0 ? room.b2bPriceSingle : (room.priceSingle || '')} 
                                onChange={e => {
                                  const updatedRooms = [...extranetModal.rooms];
                                  const valSgl = Number(e.target.value) || 0;
                                  const margin = Number(extranetModal.marginPercentage) || 15;
                                  updatedRooms[rIdx].b2bPriceSingle = valSgl;
                                  updatedRooms[rIdx].priceSingle = valSgl > 0 ? Math.round(valSgl * (1 + margin / 100)) : 0;
                                  if (!updatedRooms[rIdx].b2bPriceDouble && !updatedRooms[rIdx].priceDouble) {
                                    updatedRooms[rIdx].b2bPrice = valSgl;
                                    updatedRooms[rIdx].b2bPriceDouble = valSgl;
                                    updatedRooms[rIdx].priceDouble = valSgl > 0 ? Math.round(valSgl * (1 + margin / 100)) : 0;
                                  }
                                  setExtranetModal({...extranetModal, rooms: updatedRooms});
                                }} 
                                style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1.5px solid #fed7aa', background: '#fff7ed', fontSize: '0.9rem', fontWeight: 700 }} 
                                required 
                              />
                            </div>
                            <div>
                              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 800, color: '#15803d', marginBottom: 4 }}>Double Price (₹) *</label>
                              <input 
                                type="number" 
                                placeholder="e.g. 2000" 
                                value={room.b2bPriceDouble !== undefined && room.b2bPriceDouble !== null && Number(room.b2bPriceDouble) > 0 ? room.b2bPriceDouble : (room.priceDouble || '')} 
                                onChange={e => {
                                  const updatedRooms = [...extranetModal.rooms];
                                  const valDbl = Number(e.target.value) || 0;
                                  const margin = Number(extranetModal.marginPercentage) || 15;
                                  updatedRooms[rIdx].b2bPriceDouble = valDbl;
                                  updatedRooms[rIdx].priceDouble = valDbl > 0 ? Math.round(valDbl * (1 + margin / 100)) : 0;
                                  updatedRooms[rIdx].b2bPrice = valDbl || updatedRooms[rIdx].b2bPriceSingle || 0;
                                  const numTrp = Number(updatedRooms[rIdx].b2bPriceTriple) || Number(updatedRooms[rIdx].priceTriple) || 0;
                                  updatedRooms[rIdx].maxGuests = numTrp > 0 ? 3 : (valDbl > 0 ? 2 : 1);
                                  setExtranetModal({...extranetModal, rooms: updatedRooms});
                                }} 
                                style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1.5px solid #bbf7d0', background: '#f0fdf4', fontSize: '0.9rem', fontWeight: 700 }} 
                                required
                              />
                            </div>
                            <div>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                                <label style={{ fontSize: '0.75rem', fontWeight: 700, color: '#1e40af' }}>Triple (3 Guests)</label>
                              </div>
                              <input 
                                type="number" 
                                placeholder={(room.b2bPriceTriple || room.priceTriple) ? "e.g. 2500" : "+ Add 3-Occupancy"} 
                                value={room.b2bPriceTriple !== undefined && room.b2bPriceTriple !== null && Number(room.b2bPriceTriple) > 0 ? room.b2bPriceTriple : (room.priceTriple || '')} 
                                onChange={e => {
                                  const updatedRooms = [...extranetModal.rooms];
                                  const numTrp = Number(e.target.value) || 0;
                                  const margin = Number(extranetModal.marginPercentage) || 15;
                                  updatedRooms[rIdx].b2bPriceTriple = numTrp;
                                  updatedRooms[rIdx].priceTriple = numTrp > 0 ? Math.round(numTrp * (1 + margin / 100)) : 0;
                                  const valDbl = Number(updatedRooms[rIdx].b2bPriceDouble) || Number(updatedRooms[rIdx].priceDouble) || 0;
                                  updatedRooms[rIdx].maxGuests = numTrp > 0 ? 3 : (valDbl > 0 ? 2 : 1);
                                  setExtranetModal({...extranetModal, rooms: updatedRooms});
                                }} 
                                style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: (room.b2bPriceTriple || room.priceTriple) ? '1.5px solid #bfdbfe' : '1.5px dashed #fdba74', background: (room.b2bPriceTriple || room.priceTriple) ? '#eff6ff' : 'white', fontSize: '0.9rem', fontWeight: 700, color: '#1e40af' }} 
                              />
                            </div>
                            <div>
                              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>Rate Plan</label>
                              <select 
                                value={room.ratePlan || 'EP'} 
                                onChange={e => {
                                  const updatedRooms = [...extranetModal.rooms];
                                  updatedRooms[rIdx].ratePlan = e.target.value;
                                  setExtranetModal({...extranetModal, rooms: updatedRooms});
                                }} 
                                style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.9rem', fontWeight: 600 }}
                              >
                                <option value="EP">EP (Room Only)</option>
                                <option value="CP">CP (Room + Breakfast)</option>
                                <option value="MAP">MAP (Room + 2 Meals)</option>
                                <option value="AP">AP (Room + All Meals)</option>
                              </select>
                            </div>
                          </div>

                          <div style={{ fontSize: '0.75rem', color: '#64748b', background: '#f8fafc', padding: '6px 10px', borderRadius: 6, marginBottom: 14, border: '1px solid #f1f5f9' }}>
                            ℹ️ {room.priceTriple ? 'This room accommodates up to 3 guests.' : 'This room accommodates up to 2 guests only. If guests search for 3 adults in 1 room, this room cannot be booked. Enter Triple price to allow 3 guests.'}
                          </div>

                          {/* Room Amenities Checkboxes (Matching Photo 1) */}
                          <div style={{ marginBottom: 14 }}>
                            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 8 }}>
                              Room Amenities
                            </label>
                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                              {['AC', 'Free WiFi', 'Room Service', 'Mini Bar', 'TV', 'Balcony', 'Bathtub', 'Coffee Maker', 'Safe'].map(am => {
                                const roomAms = Array.isArray(room.amenities) ? room.amenities : ['AC', 'Free WiFi'];
                                const hasAm = roomAms.includes(am);
                                return (
                                  <label 
                                    key={am} 
                                    style={{ 
                                      display: 'inline-flex', 
                                      alignItems: 'center', 
                                      gap: 6, 
                                      padding: '6px 12px', 
                                      borderRadius: 8, 
                                      border: `1px solid ${hasAm ? '#f97316' : '#cbd5e1'}`, 
                                      background: hasAm ? '#fff7ed' : '#ffffff', 
                                      color: hasAm ? '#ea580c' : '#64748b', 
                                      fontSize: '0.8rem', 
                                      fontWeight: hasAm ? 700 : 500,
                                      cursor: 'pointer' 
                                    }}
                                  >
                                    <input 
                                      type="checkbox" 
                                      checked={hasAm} 
                                      onChange={e => {
                                        const updatedRooms = [...extranetModal.rooms];
                                        const newAms = e.target.checked 
                                          ? [...roomAms, am] 
                                          : roomAms.filter((a: string) => a !== am);
                                        updatedRooms[rIdx].amenities = newAms;
                                        setExtranetModal({...extranetModal, rooms: updatedRooms});
                                      }} 
                                      style={{ accentColor: '#f97316' }} 
                                    />
                                    <span>{am}</span>
                                  </label>
                                );
                              })}
                            </div>
                          </div>

                          {/* Room Description & Room Images (Matching Photo 1) */}
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 14 }}>
                            <div>
                              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 800, color: '#475569', marginBottom: 6 }}>
                                Room Description
                              </label>
                              <textarea 
                                value={room.description || ''} 
                                onChange={e => {
                                  const updatedRooms = [...extranetModal.rooms];
                                  updatedRooms[rIdx].description = e.target.value;
                                  setExtranetModal({...extranetModal, rooms: updatedRooms});
                                }} 
                                rows={3} 
                                placeholder="Spacious room with a king bed and ocean views..." 
                                style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.85rem' }} 
                              />
                            </div>

                            <div>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                                <label style={{ fontSize: '0.75rem', fontWeight: 800, color: '#475569' }}>
                                  Room Images (Room Photos Only)
                                </label>
                                <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
                                  {(room.images || []).length} photos
                                </span>
                              </div>

                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, padding: 10, border: '1px solid #cbd5e1', borderRadius: 8, background: '#f8fafc', minHeight: 74 }}>
                                {Array.isArray(room.images) && room.images.map((url: string, pIdx: number) => (
                                  <div key={pIdx} style={{ position: 'relative', width: 70, height: 56, borderRadius: 6, overflow: 'hidden', border: '1px solid #cbd5e1', flexShrink: 0 }}>
                                    <img src={url} alt={`Room ${rIdx} Photo ${pIdx}`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const updatedRooms = [...extranetModal.rooms];
                                        updatedRooms[rIdx].images = updatedRooms[rIdx].images.filter((_: any, idx: number) => idx !== pIdx);
                                        setExtranetModal({ ...extranetModal, rooms: updatedRooms });
                                      }}
                                      style={{
                                        position: 'absolute',
                                        top: 2,
                                        right: 2,
                                        background: 'rgba(239, 68, 68, 0.85)',
                                        color: 'white',
                                        border: 'none',
                                        borderRadius: '50%',
                                        width: 18,
                                        height: 18,
                                        cursor: 'pointer',
                                        fontSize: '0.7rem',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center'
                                      }}
                                      title="Delete Photo"
                                    >
                                      ×
                                    </button>
                                  </div>
                                ))}

                                <label style={{
                                  width: 70,
                                  height: 56,
                                  border: '2px dashed #f97316',
                                  borderRadius: 6,
                                  display: 'flex',
                                  flexDirection: 'column',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  cursor: 'pointer',
                                  background: '#fff7ed',
                                  color: '#ea580c',
                                  flexShrink: 0
                                }}>
                                  <span style={{ fontSize: '18px', lineHeight: 1 }}>+</span>
                                  <span style={{ fontSize: '9px', marginTop: 2, fontWeight: 700 }}>Upload</span>
                                  <input
                                    type="file"
                                    multiple
                                    accept="image/*"
                                    style={{ display: 'none' }}
                                    disabled={uploadingImage}
                                    onChange={e => handleMultipleImageUpload(e, (urls) => {
                                      const updatedRooms = [...extranetModal.rooms];
                                      const currRoomImgs = updatedRooms[rIdx].images || [];
                                      updatedRooms[rIdx].images = [...currRoomImgs, ...urls];
                                      setExtranetModal({
                                        ...extranetModal,
                                        rooms: updatedRooms
                                      });
                                    })}
                                  />
                                </label>
                              </div>
                            </div>
                          </div>
                        </div>
                      ))}

                      {(!extranetModal.rooms || extranetModal.rooms.length === 0) && (
                        <p style={{ color: '#64748b', fontSize: '0.9rem', textAlign: 'center', margin: '20px 0' }}>No rooms added yet. Click "+ Add Another Room Type" to create one.</p>
                      )}
                    </div>
                  </div>
                )}

                {/* TAB 5: PHOTOS (Up to 30 Photos) */}
                {extranetModalTab === 'photos' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                    <div style={{ background: 'white', padding: 22, borderRadius: 16, border: '1px solid #e2e8f0' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
                        <div>
                          <h3 style={{ fontSize: '1.1rem', margin: '0 0 4px 0', color: '#0f172a', display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span>📸 Property Photos & Hero Landing Spaces</span>
                            <span style={{ fontSize: '0.75rem', background: '#dbeafe', color: '#1d4ed8', padding: '2px 8px', borderRadius: 12, fontWeight: 700 }}>
                              {(extranetModal.images || []).length} / 30 Photos
                            </span>
                          </h3>
                          <p style={{ margin: 0, fontSize: '0.82rem', color: '#64748b' }}>
                            Photos added here land directly into the Hero Gallery Spaces on your hotel page and search card. Up to 30 photos supported.
                          </p>
                        </div>

                        <label className="btn btn-primary" style={{ padding: '8px 16px', fontSize: '0.82rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <span>{uploadingImage ? 'Uploading...' : '+ Upload Photos (Up to 30)'}</span>
                          <input
                            type="file"
                            multiple
                            accept="image/*"
                            style={{ display: 'none' }}
                            disabled={uploadingImage}
                            onChange={e => handleMultipleImageUpload(e, (urls) => {
                              const current = [...(extranetModal.images || [])];
                              const combined = [...current, ...urls].slice(0, 30);
                              setExtranetModal({ ...extranetModal, images: combined });
                            })}
                          />
                        </label>
                      </div>

                      {/* 3 Main Hero Landing Spaces */}
                      <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 12, marginBottom: 16 }}>
                        {/* Space 1: Main Cover */}
                        <div style={{ position: 'relative', minHeight: 220, borderRadius: 12, overflow: 'hidden', background: '#e2e8f0', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                          {extranetModal.images?.[0] ? (
                            <>
                              <img src={extranetModal.images[0]} alt="Space 1" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                              <div style={{ position: 'absolute', top: 8, left: 8, background: 'rgba(15,23,42,0.85)', color: 'white', padding: '4px 10px', borderRadius: 8, fontSize: '0.75rem', fontWeight: 700, backdropFilter: 'blur(4px)' }}>
                                ⭐ Space 1 (Main Cover & Card Thumbnail)
                              </div>
                              <button
                                type="button"
                                onClick={() => setExtranetModal({ ...extranetModal, images: extranetModal.images.filter((_: any, idx: number) => idx !== 0) })}
                                style={{ position: 'absolute', top: 8, right: 8, background: '#ef4444', color: 'white', border: 'none', borderRadius: '50%', width: 26, height: 26, cursor: 'pointer', fontWeight: 700 }}
                                title="Remove photo"
                              >
                                ✕
                              </button>
                            </>
                          ) : (
                            <label style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', width: '100%', height: '100%', padding: 16 }}>
                              <span style={{ fontSize: '2.5rem' }}>🏨</span>
                              <span style={{ fontWeight: 700, color: '#2563eb', fontSize: '0.9rem', marginTop: 6 }}>+ Add Space 1 (Main Cover)</span>
                              <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Lands on Large Left Hero Spot & Card</span>
                              <input
                                type="file"
                                accept="image/*"
                                style={{ display: 'none' }}
                                onChange={e => handleMultipleImageUpload(e, (urls) => {
                                  const current = [...(extranetModal.images || [])];
                                  current[0] = urls[0];
                                  setExtranetModal({ ...extranetModal, images: current.filter(Boolean) });
                                })}
                              />
                            </label>
                          )}
                        </div>

                        {/* Right Column: Space 2 & Space 3 */}
                        <div style={{ display: 'grid', gridTemplateRows: '1fr 1fr', gap: 12 }}>
                          {/* Space 2 */}
                          <div style={{ position: 'relative', minHeight: 104, borderRadius: 12, overflow: 'hidden', background: '#e2e8f0', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                            {extranetModal.images?.[1] ? (
                              <>
                                <img src={extranetModal.images[1]} alt="Space 2" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                <div style={{ position: 'absolute', top: 6, left: 6, background: 'rgba(15,23,42,0.85)', color: 'white', padding: '3px 8px', borderRadius: 6, fontSize: '0.7rem', fontWeight: 700 }}>
                                  📷 Space 2 (Top Right)
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setExtranetModal({ ...extranetModal, images: extranetModal.images.filter((_: any, idx: number) => idx !== 1) })}
                                  style={{ position: 'absolute', top: 6, right: 6, background: '#ef4444', color: 'white', border: 'none', borderRadius: '50%', width: 22, height: 22, cursor: 'pointer', fontSize: '0.75rem', fontWeight: 700 }}
                                >
                                  ✕
                                </button>
                              </>
                            ) : (
                              <label style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', width: '100%', height: '100%', padding: 8 }}>
                                <span style={{ fontSize: '1.4rem' }}>📷</span>
                                <span style={{ fontWeight: 600, color: '#2563eb', fontSize: '0.75rem' }}>+ Space 2 (Top Right)</span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  style={{ display: 'none' }}
                                  onChange={e => handleMultipleImageUpload(e, (urls) => {
                                    const current = [...(extranetModal.images || [])];
                                    if (current.length === 0) current[0] = urls[0];
                                    else current[1] = urls[0];
                                    setExtranetModal({ ...extranetModal, images: current.filter(Boolean) });
                                  })}
                                />
                              </label>
                            )}
                          </div>

                          {/* Space 3 */}
                          <div style={{ position: 'relative', minHeight: 104, borderRadius: 12, overflow: 'hidden', background: '#e2e8f0', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                            {extranetModal.images?.[2] ? (
                              <>
                                <img src={extranetModal.images[2]} alt="Space 3" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                <div style={{ position: 'absolute', top: 6, left: 6, background: 'rgba(15,23,42,0.85)', color: 'white', padding: '3px 8px', borderRadius: 6, fontSize: '0.7rem', fontWeight: 700 }}>
                                  📷 Space 3 (Bottom Right)
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setExtranetModal({ ...extranetModal, images: extranetModal.images.filter((_: any, idx: number) => idx !== 2) })}
                                  style={{ position: 'absolute', top: 6, right: 6, background: '#ef4444', color: 'white', border: 'none', borderRadius: '50%', width: 22, height: 22, cursor: 'pointer', fontSize: '0.75rem', fontWeight: 700 }}
                                >
                                  ✕
                                </button>
                              </>
                            ) : (
                              <label style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', width: '100%', height: '100%', padding: 8 }}>
                                <span style={{ fontSize: '1.4rem' }}>📷</span>
                                <span style={{ fontWeight: 600, color: '#2563eb', fontSize: '0.75rem' }}>+ Space 3 (Bottom Right)</span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  style={{ display: 'none' }}
                                  onChange={e => handleMultipleImageUpload(e, (urls) => {
                                    const current = [...(extranetModal.images || [])];
                                    if (current.length < 2) {
                                      current.push(...urls);
                                    } else {
                                      current[2] = urls[0];
                                    }
                                    setExtranetModal({ ...extranetModal, images: current.filter(Boolean).slice(0, 30) });
                                  })}
                                />
                              </label>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Additional Photos List */}
                      {(extranetModal.images || []).length > 3 && (
                        <div style={{ marginBottom: 14 }}>
                          <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#334155', marginBottom: 8 }}>
                            🖼️ Additional Gallery Photos:
                          </div>
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                            {(extranetModal.images || []).slice(3).map((img: string, subIdx: number) => {
                              const actualIdx = subIdx + 3;
                              return (
                                <div key={actualIdx} style={{ position: 'relative', width: 100, height: 80, borderRadius: 8, overflow: 'hidden', border: '1px solid #cbd5e1' }}>
                                  <img src={img} alt={`Gallery ${actualIdx + 1}`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const arr = [...extranetModal.images];
                                      const temp = arr[0];
                                      arr[0] = arr[actualIdx];
                                      arr[actualIdx] = temp;
                                      setExtranetModal({ ...extranetModal, images: arr });
                                    }}
                                    style={{ position: 'absolute', bottom: 4, left: 4, background: 'rgba(0,0,0,0.7)', color: 'white', border: 'none', borderRadius: 4, padding: '2px 4px', fontSize: '0.62rem', cursor: 'pointer', fontWeight: 600 }}
                                  >
                                    Set Cover ⭐
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setExtranetModal({ ...extranetModal, images: extranetModal.images.filter((_: any, idx: number) => idx !== actualIdx) })}
                                    style={{ position: 'absolute', top: 4, right: 4, background: '#ef4444', color: 'white', border: 'none', borderRadius: '50%', width: 20, height: 20, cursor: 'pointer', fontSize: '0.7rem', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                                  >
                                    ✕
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* URL Paste Option */}
                      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                        <input
                          type="text"
                          placeholder="Or paste photo URL(s) (comma or enter separated)"
                          id="extranetImagePasteInput"
                          onKeyDown={e => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              const val = e.currentTarget.value.trim();
                              if (val) {
                                const urls = val.split(/[,\s\n]+/).map((u: string) => u.trim()).filter(Boolean);
                                setExtranetModal({ ...extranetModal, images: [...(extranetModal.images || []), ...urls].slice(0, 30) });
                                e.currentTarget.value = '';
                              }
                            }
                          }}
                          style={{ flex: 1, padding: '8px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
                        />
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ padding: '8px 16px', fontSize: '0.85rem', whiteSpace: 'nowrap' }}
                          onClick={() => {
                            const input = document.getElementById('extranetImagePasteInput') as HTMLInputElement;
                            if (input && input.value.trim()) {
                              const urls = input.value.trim().split(/[,\s\n]+/).map((u: string) => u.trim()).filter(Boolean);
                              setExtranetModal({ ...extranetModal, images: [...(extranetModal.images || []), ...urls].slice(0, 30) });
                              input.value = '';
                            }
                          }}
                        >
                          + Add URL
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 6: POLICIES & SMART BLOCK */}
                {extranetModalTab === 'policies' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                    <div style={{ background: 'white', padding: 22, borderRadius: 16, border: '1px solid #e2e8f0' }}>
                      <h3 style={{ fontSize: '1.05rem', fontWeight: 800, marginBottom: 14, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span>📜 Property Policies & Guest Rules</span>
                      </h3>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>Cancellation Policy</label>
                          <select 
                            value={extranetModal.cancellationPolicy || 'free_24h'} 
                            onChange={e => setExtranetModal({...extranetModal, cancellationPolicy: e.target.value})} 
                            style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.9rem' }}
                          >
                            <option value="free_24h">Free Cancellation before 24 hours</option>
                            <option value="non_refundable">Non-Refundable (100% Charge)</option>
                            <option value="flexible_same_day">Flexible (Cancel anytime until 2 PM)</option>
                          </select>
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>Couple Friendly</label>
                          <select 
                            value={extranetModal.coupleFriendly !== false ? 'yes' : 'no'} 
                            onChange={e => setExtranetModal({...extranetModal, coupleFriendly: e.target.value === 'yes'})} 
                            style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.9rem' }}
                          >
                            <option value="yes">Yes (Couples & Unmarried Couples Welcome)</option>
                            <option value="no">Families Only</option>
                          </select>
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>Local IDs Accepted</label>
                          <select 
                            value={extranetModal.localIdsAccepted !== false ? 'yes' : 'no'} 
                            onChange={e => setExtranetModal({...extranetModal, localIdsAccepted: e.target.value === 'yes'})} 
                            style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.9rem' }}
                          >
                            <option value="yes">Yes (Local City IDs Allowed)</option>
                            <option value="no">Outstation Guests Only</option>
                          </select>
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>Pets Policy</label>
                          <select 
                            value={extranetModal.petsAllowed ? 'yes' : 'no'} 
                            onChange={e => setExtranetModal({...extranetModal, petsAllowed: e.target.value === 'yes'})} 
                            style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.9rem' }}
                          >
                            <option value="no">Pets Not Allowed</option>
                            <option value="yes">Pets Allowed</option>
                          </select>
                        </div>
                      </div>
                    </div>

                    {/* Instant Smart Room Blocking CRM */}
                    <div style={{ background: '#fff7ed', padding: 22, borderRadius: 16, border: '1.5px solid #fdba74' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
                        <div>
                          <h3 style={{ fontSize: '1.05rem', fontWeight: 800, margin: 0, color: '#9a3412', display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span>🔒 Smart Room Blocking & Stop-Sell Control</span>
                          </h3>
                          <p style={{ margin: '2px 0 0', fontSize: '0.8rem', color: '#c2410c' }}>
                            Instantly pause online sales on StayBuddy during offline rush, walk-ins, or group events.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => openBlockModal(extranetModal)}
                          style={{
                            padding: '8px 16px',
                            background: '#ea580c',
                            color: 'white',
                            border: 'none',
                            borderRadius: 8,
                            fontWeight: 700,
                            fontSize: '0.82rem',
                            cursor: 'pointer'
                          }}
                        >
                          Manage Date Blocks →
                        </button>
                      </div>

                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          onClick={() => {
                            setBlockModalHotel(extranetModal);
                            setBlockForm(p => ({ ...p, startDate: getTodayStr(), endDate: getTodayStr(), reason: 'Sold Out Offline' }));
                            openBlockModal(extranetModal);
                          }}
                          style={{ padding: '6px 12px', background: 'white', border: '1px solid #f97316', color: '#c2410c', borderRadius: 6, fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer' }}
                        >
                          ⚡ Quick Block Tonight
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setBlockModalHotel(extranetModal);
                            setBlockForm(p => ({ ...p, startDate: getTomorrowStr(), endDate: getTomorrowStr(), reason: 'Sold Out Offline' }));
                            openBlockModal(extranetModal);
                          }}
                          style={{ padding: '6px 12px', background: 'white', border: '1px solid #f97316', color: '#c2410c', borderRadius: 6, fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer' }}
                        >
                          ⚡ Quick Block Tomorrow
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const [wStart, wEnd] = getWeekendRange();
                            setBlockModalHotel(extranetModal);
                            setBlockForm(p => ({ ...p, startDate: wStart, endDate: wEnd, reason: 'Peak Weekend Offline Rush' }));
                            openBlockModal(extranetModal);
                          }}
                          style={{ padding: '6px 12px', background: 'white', border: '1px solid #f97316', color: '#c2410c', borderRadius: 6, fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer' }}
                        >
                          ⚡ Quick Block Weekend
                        </button>
                      </div>
                    </div>
                  </div>
                )}

              </form>
            </div>

            {/* Sticky Footer with Step Navigation & Actions */}
            <div style={{ flexShrink: 0, background: 'white', padding: '12px 24px', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', width: '100%', boxSizing: 'border-box' }}>
              <button 
                type="button" 
                onClick={() => setDeleteHotelModal(extranetModal)} 
                className="btn" 
                style={{ background: '#fff1f2', color: '#e11d48', border: '1px solid #fecdd3', fontWeight: 700, fontSize: '0.82rem', padding: '8px 14px' }}
              >
                🗑️ Delete Property
              </button>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                {/* Previous Tab button */}
                {extranetModalTab !== 'property' && (
                  <button 
                    type="button" 
                    onClick={() => {
                      const tabOrder = ['property', 'location', 'amenities', 'rooms', 'photos', 'policies'];
                      const currIdx = tabOrder.indexOf(extranetModalTab);
                      if (currIdx > 0) setExtranetModalTab(tabOrder[currIdx - 1] as any);
                    }} 
                    className="btn btn-outline" 
                    style={{ background: 'white', fontSize: '0.82rem', padding: '8px 14px' }}
                  >
                    ← Prev Tab
                  </button>
                )}

                {/* Next Tab button */}
                {extranetModalTab !== 'policies' && (
                  <button 
                    type="button" 
                    onClick={() => {
                      const tabOrder = ['property', 'location', 'amenities', 'rooms', 'photos', 'policies'];
                      const currIdx = tabOrder.indexOf(extranetModalTab);
                      if (currIdx < tabOrder.length - 1) setExtranetModalTab(tabOrder[currIdx + 1] as any);
                    }} 
                    className="btn" 
                    style={{ background: '#f1f5f9', color: '#334155', border: '1px solid #cbd5e1', fontWeight: 700, fontSize: '0.82rem', padding: '8px 14px' }}
                  >
                    Next Tab →
                  </button>
                )}

                <button type="button" onClick={() => setExtranetModal(null)} className="btn btn-outline" style={{ background: 'white', fontSize: '0.82rem', padding: '8px 16px' }}>Cancel</button>
                <button type="submit" form="extranet-edit-form" className="btn btn-primary" style={{ padding: '10px 24px', fontSize: '0.88rem', fontWeight: 800 }}>Save Changes</button>
              </div>
            </div>
        </div>
      )}


      {deleteHotelModal && (
        <div className="modal-overlay" onClick={() => !deleteLoading && setDeleteHotelModal(null)} style={{ zIndex: 10000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div 
            className="modal-content fade-in" 
            onClick={e => e.stopPropagation()} 
            style={{ 
              maxWidth: 480, 
              width: '100%', 
              background: 'white', 
              borderRadius: '16px', 
              padding: '28px', 
              boxShadow: '0 20px 50px rgba(0,0,0,0.2)',
              border: '1px solid #fee2e2'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 16 }}>
              <div style={{ width: 48, height: 48, borderRadius: '50%', background: '#fee2e2', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.5rem', flexShrink: 0 }}>
                ⚠️
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.25rem', color: '#991b1b', fontWeight: 800 }}>Delete Entire Property?</h3>
                <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: '#64748b' }}>This action cannot be undone.</p>
              </div>
            </div>

            <div style={{ background: '#f8fafc', padding: '14px 16px', borderRadius: '10px', border: '1px solid #e2e8f0', marginBottom: 20 }}>
              <div style={{ fontWeight: 700, color: '#0f172a', fontSize: '1rem', marginBottom: 4 }}>
                {deleteHotelModal.name}
              </div>
              <div style={{ fontSize: '0.85rem', color: '#64748b' }}>
                📍 {deleteHotelModal.city}, {deleteHotelModal.country}
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--brand-600)', marginTop: 4, fontWeight: 600 }}>
                Hotel ID: {deleteHotelModal.hotelId || deleteHotelModal._id?.slice(-8)}
              </div>
            </div>

            <p style={{ fontSize: '0.88rem', color: '#475569', lineHeight: 1.5, marginBottom: 24 }}>
              Are you sure you want to permanently delete this property? All rooms, daily allocations, inventory settings, and photo galleries for this property will be completely removed from StayBuddy.
            </p>

            <div style={{ display: 'flex', gap: 12, justifyContent: 'flex-end' }}>
              <button 
                type="button" 
                className="btn btn-secondary" 
                disabled={deleteLoading}
                onClick={() => setDeleteHotelModal(null)}
                style={{ padding: '10px 20px', fontWeight: 600 }}
              >
                Cancel
              </button>
              <button 
                type="button" 
                className="btn" 
                disabled={deleteLoading}
                onClick={() => handleDeleteHotel(deleteHotelModal._id)}
                style={{ 
                  padding: '10px 22px', 
                  fontWeight: 700, 
                  background: '#dc2626', 
                  color: 'white', 
                  border: 'none', 
                  borderRadius: 'var(--radius-md)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  cursor: deleteLoading ? 'not-allowed' : 'pointer'
                }}
              >
                {deleteLoading ? (
                  <>
                    <div className="spinner" style={{ width: 16, height: 16, borderWidth: 2, borderColor: 'rgba(255,255,255,0.3)', borderTopColor: 'white' }} />
                    <span>Deleting...</span>
                  </>
                ) : (
                  <>🗑️ Yes, Delete Property</>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===== SMART INVENTORY & PROPERTY BLOCKING MODAL / CARD ===== */}
      {blockModalHotel && (
        <div 
          className="modal-overlay" 
          onClick={() => !blockLoading && setBlockModalHotel(null)} 
          style={{ 
            zIndex: 10001, 
            display: 'flex', 
            alignItems: 'center', 
            justifyContent: 'center', 
            padding: '16px',
            background: 'rgba(15, 23, 42, 0.75)',
            backdropFilter: 'blur(5px)'
          }}
        >
          <div 
            className="modal-content fade-in" 
            onClick={e => e.stopPropagation()} 
            style={{ 
              maxWidth: 780, 
              width: '100%', 
              background: 'white', 
              borderRadius: '24px', 
              boxShadow: '0 25px 60px -15px rgba(0,0,0,0.4)',
              border: '1px solid #e2e8f0',
              maxHeight: '92vh',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden'
            }}
          >
            {/* Modal Header */}
            <div style={{ padding: '24px 28px', borderBottom: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', background: '#fafafa' }}>
              <div>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '3px 10px', borderRadius: '999px', background: '#fff7ed', border: '1px solid #fdba74', color: '#c2410c', fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 8 }}>
                  🔒 Partner Extranet Inventory CRM
                </div>
                <h2 style={{ margin: 0, fontSize: '1.4rem', fontWeight: 800, color: '#0f172a' }}>
                  Smart Inventory & Room Blocking
                </h2>
                <div style={{ fontSize: '0.88rem', color: '#64748b', marginTop: 4, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontWeight: 600, color: '#0f172a' }}>{blockModalHotel.name}</span>
                  <span>•</span>
                  <span>📍 {blockModalHotel.city}, {blockModalHotel.country}</span>
                  <span>•</span>
                  <span style={{ color: 'var(--brand-600)', fontWeight: 600 }}>ID: {blockModalHotel.hotelId || blockModalHotel._id?.slice(-8)}</span>
                </div>
              </div>
              <button 
                type="button" 
                onClick={() => setBlockModalHotel(null)} 
                style={{ background: '#f1f5f9', border: 'none', width: 36, height: 36, borderRadius: '50%', cursor: 'pointer', fontSize: '1.1rem', color: '#64748b', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                ✕
              </button>
            </div>

            {/* Modal Body */}
            <div className="hide-scrollbar" style={{ flex: 1, overflowY: 'auto', padding: '24px 28px' }}>
              <form onSubmit={handleCreateBlock}>
                
                {/* 1. Block Option / Scope Selector */}
                <div style={{ marginBottom: 20 }}>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, color: '#334155', marginBottom: 8 }}>
                    1. Select Block Scope
                  </label>
                  <div className="offline-grid-2">
                    <button
                      type="button"
                      onClick={() => setBlockForm(p => ({ ...p, blockScope: 'property', roomId: 'all', roomType: 'Entire Property' }))}
                      style={{
                        padding: '14px 16px',
                        borderRadius: 12,
                        border: blockForm.blockScope === 'property' ? '2px solid #ea580c' : '1px solid #e2e8f0',
                        background: blockForm.blockScope === 'property' ? '#fff7ed' : 'white',
                        textAlign: 'left',
                        cursor: 'pointer',
                        transition: 'all 0.2s',
                      }}
                    >
                      <div style={{ fontWeight: 800, color: blockForm.blockScope === 'property' ? '#9a3412' : '#1e293b', fontSize: '0.95rem', display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span>🏢</span> Block Entire Property
                      </div>
                      <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: 4 }}>
                        Stops 100% of room sales & bookings across all categories for chosen dates
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const firstRoom = blockHotelRooms[0];
                        setBlockForm(p => ({
                          ...p,
                          blockScope: 'room',
                          roomId: firstRoom ? firstRoom._id : 'all',
                          roomType: firstRoom ? firstRoom.type : 'Selected Room',
                          roomsCount: 1,
                        }));
                      }}
                      style={{
                        padding: '14px 16px',
                        borderRadius: 12,
                        border: blockForm.blockScope === 'room' ? '2px solid #ea580c' : '1px solid #e2e8f0',
                        background: blockForm.blockScope === 'room' ? '#fff7ed' : 'white',
                        textAlign: 'left',
                        cursor: 'pointer',
                        transition: 'all 0.2s',
                      }}
                    >
                      <div style={{ fontWeight: 800, color: blockForm.blockScope === 'room' ? '#9a3412' : '#1e293b', fontSize: '0.95rem', display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span>🛏️</span> Block Specific Rooms
                      </div>
                      <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: 4 }}>
                        Block a specific number of rooms in Deluxe, Standard, Suite, etc.
                      </div>
                    </button>
                  </div>
                </div>

                {/* 2. Below Block Option: Smart Side-by-Side Grid (Room Count & Beside It Date Calendar) */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 20, marginBottom: 20, padding: 18, background: '#f8fafc', borderRadius: 16, border: '1px solid #e2e8f0' }}>
                  
                  {/* Left Column: How many rooms to block */}
                  <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                        <label style={{ fontSize: '0.85rem', fontWeight: 700, color: '#1e293b' }}>
                          How Many Rooms to Block
                        </label>
                        {blockForm.blockScope === 'room' && (
                          <span style={{ fontSize: '0.75rem', color: '#ea580c', fontWeight: 600 }}>
                            Category Specific
                          </span>
                        )}
                      </div>

                      {blockForm.blockScope === 'property' ? (
                        <div style={{ padding: '20px 16px', background: 'white', borderRadius: 10, border: '1px solid #cbd5e1', textAlign: 'center' }}>
                          <div style={{ fontSize: '1.6rem', marginBottom: 6 }}>🔒</div>
                          <div style={{ fontWeight: 700, color: '#0f172a', fontSize: '0.95rem' }}>All Rooms Locked</div>
                          <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: 2 }}>
                            Total property inventory will be held offline
                          </div>
                        </div>
                      ) : (
                        <div>
                          {/* Room Category Dropdown */}
                          <select
                            className="form-input form-select"
                            value={blockForm.roomId}
                            onChange={(e) => {
                              const rId = e.target.value;
                              const target = blockHotelRooms.find((r: any) => r._id === rId);
                              setBlockForm(p => ({
                                ...p,
                                roomId: rId,
                                roomType: target?.type || 'Room',
                                roomsCount: 1,
                              }));
                            }}
                            style={{ height: 42, fontSize: '0.88rem', marginBottom: 12, width: '100%' }}
                          >
                            {blockHotelRooms.length === 0 ? (
                              <option value="all">No specific room types found (All rooms)</option>
                            ) : (
                              blockHotelRooms.map((r: any) => (
                                <option key={r._id} value={r._id}>
                                  {r.type} (StayBuddy Alloc: {r.staybuddyAllocation || r.totalRooms || 5} rooms)
                                </option>
                              ))
                            )}
                          </select>

                          {/* Room Count Stepper */}
                          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10 }}>
                            <button
                              type="button"
                              onClick={() => setBlockForm(p => ({ ...p, roomsCount: Math.max(1, p.roomsCount - 1) }))}
                              style={{ width: 40, height: 40, borderRadius: 8, border: '1px solid #cbd5e1', background: 'white', fontWeight: 800, fontSize: '1.2rem', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                            >
                              -
                            </button>
                            <input
                              type="number"
                              min={1}
                              max={50}
                              value={blockForm.roomsCount}
                              onChange={(e) => setBlockForm(p => ({ ...p, roomsCount: Math.max(1, parseInt(e.target.value) || 1) }))}
                              style={{ width: 64, height: 40, textAlign: 'center', fontWeight: 800, fontSize: '1.2rem', borderRadius: 8, border: '1px solid #cbd5e1', color: '#0f172a' }}
                            />
                            <button
                              type="button"
                              onClick={() => setBlockForm(p => ({ ...p, roomsCount: p.roomsCount + 1 }))}
                              style={{ width: 40, height: 40, borderRadius: 8, border: '1px solid #cbd5e1', background: 'white', fontWeight: 800, fontSize: '1.2rem', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                            >
                              +
                            </button>
                            <span style={{ fontSize: '0.82rem', color: '#475569', fontWeight: 600 }}>
                              rooms to hold
                            </span>
                          </div>

                          {/* Quick Count Preset Chips */}
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {[1, 2, 3, 5].map(cnt => (
                              <button
                                key={cnt}
                                type="button"
                                onClick={() => setBlockForm(p => ({ ...p, roomsCount: cnt }))}
                                style={{
                                  padding: '4px 10px',
                                  borderRadius: 6,
                                  fontSize: '0.75rem',
                                  fontWeight: 600,
                                  background: blockForm.roomsCount === cnt ? '#ea580c' : 'white',
                                  color: blockForm.roomsCount === cnt ? 'white' : '#475569',
                                  border: '1px solid #cbd5e1',
                                  cursor: 'pointer'
                                }}
                              >
                                {cnt} {cnt === 1 ? 'Room' : 'Rooms'}
                              </button>
                            ))}
                            {(() => {
                              const currRoom = blockHotelRooms.find((r: any) => r._id === blockForm.roomId);
                              const maxAlloc = Number(currRoom?.staybuddyAllocation) || Number(currRoom?.totalRooms) || 10;
                              return (
                                <button
                                  type="button"
                                  onClick={() => setBlockForm(p => ({ ...p, roomsCount: maxAlloc }))}
                                  style={{
                                    padding: '4px 10px',
                                    borderRadius: 6,
                                    fontSize: '0.75rem',
                                    fontWeight: 600,
                                    background: blockForm.roomsCount === maxAlloc ? '#ea580c' : '#f1f5f9',
                                    color: blockForm.roomsCount === maxAlloc ? 'white' : '#0f172a',
                                    border: '1px solid #cbd5e1',
                                    cursor: 'pointer'
                                  }}
                                >
                                  All ({maxAlloc})
                                </button>
                              );
                            })()}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right Column (Beside It): Smart Date Calendar Selector */}
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                      <label style={{ fontSize: '0.85rem', fontWeight: 700, color: '#1e293b' }}>
                        📅 On What Date (Range)
                      </label>
                      <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                        Live Synchronized
                      </span>
                    </div>

                    {/* StayBuddy Branded Interactive Date Selector Buttons */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
                      <div>
                        <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 700, marginBottom: 4, textTransform: 'uppercase', letterSpacing: '0.04em' }}>START DATE</div>
                        <button
                          type="button"
                          onClick={() => {
                            setBlockActiveDateSelection('checkIn');
                            setShowBlockDatePicker(true);
                          }}
                          style={{
                            width: '100%',
                            textAlign: 'left',
                            padding: '10px 12px',
                            borderRadius: 10,
                            border: (showBlockDatePicker && blockActiveDateSelection === 'checkIn') ? '2px solid #ea580c' : '1px solid #cbd5e1',
                            background: (showBlockDatePicker && blockActiveDateSelection === 'checkIn') ? '#fff7ed' : 'white',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            transition: 'all 0.2s',
                          }}
                        >
                          <div>
                            <div style={{ fontWeight: 800, color: '#0f172a', fontSize: '0.92rem' }}>
                              {formatBlockDisplayDate(blockForm.startDate)}
                            </div>
                          </div>
                          <span style={{ fontSize: '1.1rem' }}>📅</span>
                        </button>
                      </div>

                      <div>
                        <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 700, marginBottom: 4, textTransform: 'uppercase', letterSpacing: '0.04em' }}>END DATE</div>
                        <button
                          type="button"
                          onClick={() => {
                            setBlockActiveDateSelection('checkOut');
                            setShowBlockDatePicker(true);
                          }}
                          style={{
                            width: '100%',
                            textAlign: 'left',
                            padding: '10px 12px',
                            borderRadius: 10,
                            border: (showBlockDatePicker && blockActiveDateSelection === 'checkOut') ? '2px solid #ea580c' : '1px solid #cbd5e1',
                            background: (showBlockDatePicker && blockActiveDateSelection === 'checkOut') ? '#fff7ed' : 'white',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            transition: 'all 0.2s',
                          }}
                        >
                          <div>
                            <div style={{ fontWeight: 800, color: '#0f172a', fontSize: '0.92rem' }}>
                              {formatBlockDisplayDate(blockForm.endDate)}
                            </div>
                          </div>
                          <span style={{ fontSize: '1.1rem' }}>📅</span>
                        </button>
                      </div>
                    </div>

                    {/* StayBuddy Branded DateRangePicker Popover / Inline Box */}
                    {showBlockDatePicker && (
                      <div 
                        style={{ 
                          marginBottom: 14, 
                          padding: '14px 16px', 
                          background: 'white', 
                          borderRadius: 16, 
                          border: '2px solid #fdba74', 
                          boxShadow: '0 12px 28px -6px rgba(234, 88, 12, 0.18)', 
                          display: 'flex', 
                          flexDirection: 'column', 
                          alignItems: 'center',
                          animation: 'fadeIn 0.2s ease'
                        }}
                      >
                        <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, paddingBottom: 8, borderBottom: '1px solid #f1f5f9' }}>
                          <span style={{ fontSize: '0.82rem', fontWeight: 800, color: '#ea580c', display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span>📅</span>
                            {blockActiveDateSelection === 'checkIn' ? 'Select Start Date' : 'Select End Date'}
                          </span>
                          <button
                            type="button"
                            onClick={() => setShowBlockDatePicker(false)}
                            style={{ background: '#f1f5f9', border: 'none', borderRadius: 6, padding: '3px 10px', fontSize: '0.78rem', fontWeight: 700, color: '#475569', cursor: 'pointer' }}
                          >
                            Done ✓
                          </button>
                        </div>
                        <DateRangePicker
                          checkIn={blockForm.startDate}
                          checkOut={blockForm.endDate}
                          onChange={(inDate, outDate) => {
                            setBlockForm(p => ({
                              ...p,
                              startDate: inDate,
                              endDate: outDate || inDate,
                            }));
                          }}
                          onClose={() => setShowBlockDatePicker(false)}
                          activeSelection={blockActiveDateSelection}
                          setActiveSelection={setBlockActiveDateSelection}
                        />
                      </div>
                    )}

                    {/* Quick Date Range Preset Pills */}
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
                      <button
                        type="button"
                        onClick={() => {
                          const today = getTodayStr();
                          setBlockForm(p => ({ ...p, startDate: today, endDate: today }));
                        }}
                        style={{ padding: '4px 8px', fontSize: '0.73rem', borderRadius: 6, border: '1px solid #cbd5e1', background: 'white', cursor: 'pointer', fontWeight: 600 }}
                      >
                        Today
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const tmr = getTomorrowStr();
                          setBlockForm(p => ({ ...p, startDate: tmr, endDate: tmr }));
                        }}
                        style={{ padding: '4px 8px', fontSize: '0.73rem', borderRadius: 6, border: '1px solid #cbd5e1', background: 'white', cursor: 'pointer', fontWeight: 600 }}
                      >
                        Tomorrow
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const rng = getWeekendRange();
                          setBlockForm(p => ({ ...p, startDate: rng.start, endDate: rng.end }));
                        }}
                        style={{ padding: '4px 8px', fontSize: '0.73rem', borderRadius: 6, border: '1px solid #cbd5e1', background: 'white', cursor: 'pointer', fontWeight: 600 }}
                      >
                        This Weekend
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const rng = get7DaysRange();
                          setBlockForm(p => ({ ...p, startDate: rng.start, endDate: rng.end }));
                        }}
                        style={{ padding: '4px 8px', fontSize: '0.73rem', borderRadius: 6, border: '1px solid #cbd5e1', background: 'white', cursor: 'pointer', fontWeight: 600 }}
                      >
                        Next 7 Days
                      </button>
                    </div>

                    {/* Beside/Below It: Block on Entire Day Option */}
                    <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: '8px 10px', background: 'white', borderRadius: 8, border: '1px solid #cbd5e1', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={blockForm.isEntireDay}
                        onChange={(e) => setBlockForm(p => ({ ...p, isEntireDay: e.target.checked }))}
                        style={{ width: 16, height: 16, marginTop: 2, accentColor: '#ea580c' }}
                      />
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '0.8rem', color: '#0f172a' }}>
                          Block on Entire Day (24-Hour Lockdown)
                        </div>
                        <div style={{ fontSize: '0.7rem', color: '#64748b' }}>
                          Closes all daytime and overnight slots for chosen dates
                        </div>
                      </div>
                    </label>

                  </div>
                </div>

                {/* 3. Reason for Block (CRM Intelligence) */}
                <div style={{ marginBottom: 20 }}>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, color: '#334155', marginBottom: 8 }}>
                    Reason for Inventory Block (CRM Note)
                  </label>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                    {['Walk-in / Offline Booking', 'Maintenance & Repairs', 'Private Event / Wedding', 'Renovations', 'Other'].map(r => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setBlockForm(p => ({ ...p, reason: r }))}
                        style={{
                          padding: '6px 12px',
                          borderRadius: 8,
                          fontSize: '0.8rem',
                          fontWeight: 600,
                          background: blockForm.reason === r ? '#0f172a' : 'white',
                          color: blockForm.reason === r ? 'white' : '#475569',
                          border: blockForm.reason === r ? '1px solid #0f172a' : '1px solid #cbd5e1',
                          cursor: 'pointer',
                          transition: 'all 0.15s'
                        }}
                      >
                        {r}
                      </button>
                    ))}
                  </div>

                  {blockForm.reason === 'Other' && (
                    <input
                      type="text"
                      placeholder="Specify reason (e.g. VIP guest hold, deep sanitation)..."
                      className="form-input"
                      value={blockForm.customReason}
                      onChange={(e) => setBlockForm(p => ({ ...p, customReason: e.target.value }))}
                      style={{ height: 40, fontSize: '0.85rem', width: '100%', marginTop: 6 }}
                    />
                  )}
                </div>

                {/* Submit Action */}
                <button
                  type="submit"
                  disabled={blockLoading}
                  className="btn"
                  style={{
                    width: '100%',
                    padding: '14px',
                    fontSize: '1rem',
                    fontWeight: 700,
                    background: '#ea580c',
                    color: 'white',
                    border: 'none',
                    borderRadius: 12,
                    cursor: blockLoading ? 'not-allowed' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    boxShadow: '0 4px 12px rgba(234, 88, 12, 0.25)',
                    transition: 'all 0.2s',
                  }}
                >
                  {blockLoading ? (
                    <>
                      <div className="spinner" style={{ width: 18, height: 18, borderWidth: 2, borderColor: 'rgba(255,255,255,0.3)', borderTopColor: 'white' }} />
                      <span>Applying Inventory Block...</span>
                    </>
                  ) : (
                    <>🔒 Confirm & Apply Smart Block to Live Inventory</>
                  )}
                </button>
              </form>

              {/* Active Blocks List */}
              <div style={{ marginTop: 28, paddingTop: 24, borderTop: '1px solid #e2e8f0' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                  <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: '#0f172a' }}>
                    Active Inventory Blocks on this Property ({existingBlocks.length})
                  </h3>
                  {loadingBlocks && (
                    <div className="spinner" style={{ width: 16, height: 16, borderWidth: 2, borderColor: 'rgba(234, 88, 12, 0.3)', borderTopColor: '#ea580c' }} />
                  )}
                </div>

                {existingBlocks.length === 0 ? (
                  <div style={{ padding: '24px', background: '#f8fafc', borderRadius: 12, border: '1px dashed #cbd5e1', textAlign: 'center' }}>
                    <div style={{ fontSize: '1.5rem', marginBottom: 6 }}>✅</div>
                    <div style={{ fontWeight: 700, color: '#0f172a', fontSize: '0.9rem' }}>All Rooms Fully Open & Bookable</div>
                    <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: 2 }}>
                      No stop-sells or date blocks are currently active on this property.
                    </div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {existingBlocks.map((b: any) => (
                      <div
                        key={b._id}
                        style={{
                          padding: '12px 16px',
                          borderRadius: 12,
                          background: '#fff1f2',
                          border: '1px solid #fecdd3',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 12,
                          flexWrap: 'wrap'
                        }}
                      >
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <span style={{ fontWeight: 800, fontSize: '0.88rem', color: '#991b1b' }}>
                              {b.roomId === 'all' ? '🏢 Entire Property Blocked' : `🛏️ ${b.roomType} (${b.roomsCount} rooms)`}
                            </span>
                            {b.isEntireDay && (
                              <span style={{ background: '#fecdd3', color: '#991b1b', fontSize: '0.7rem', fontWeight: 700, padding: '2px 6px', borderRadius: 4 }}>
                                24h Entire Day
                              </span>
                            )}
                            <span style={{ background: '#ffffff', color: '#475569', fontSize: '0.72rem', fontWeight: 600, padding: '2px 8px', borderRadius: 999, border: '1px solid #e2e8f0' }}>
                              {b.reason}
                            </span>
                          </div>
                          <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: 4 }}>
                            📅 <strong>{b.startDate}</strong> to <strong>{b.endDate}</strong>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleDeleteBlock(b._id)}
                          className="btn"
                          style={{
                            padding: '6px 14px',
                            fontSize: '0.8rem',
                            fontWeight: 700,
                            background: 'white',
                            color: '#dc2626',
                            border: '1px solid #f87171',
                            borderRadius: 8,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 4
                          }}
                        >
                          Unblock 🔓
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

            </div>

            {/* Modal Footer */}
            <div style={{ padding: '14px 28px', borderTop: '1px solid #f1f5f9', background: '#fafafa', display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setBlockModalHotel(null)}
                style={{ padding: '8px 20px', fontSize: '0.88rem' }}
              >
                Close
              </button>
            </div>

          </div>
        </div>
      )}

      {/* ===== STAYBUDDY THEMED PARTNER BOOKING VOUCHER & PAYOUT MODAL ===== */}
      {selectedBookingModal && (() => {
        const b = selectedBookingModal;
        const nights = Number(b.nights) || Number(b.noOfNights) || 1;
        const rooms = Number(b.rooms) || Number(b.noOfRooms) || 1;
        const hotelName = b.hotelId?.name || 'StayBuddy Partner Hotel';
        const hotelCity = b.hotelId?.city || '';
        const roomType = b.roomSummary || b.roomId?.type || 'Standard Room';
        const bookingIdDisplay = b.bookingId || (typeof b._id === 'string' ? b._id.slice(-8).toUpperCase() : 'N/A');
        
        const b2bPayout = Number(b.totalPartnerPrice) > 0 
          ? Number(b.totalPartnerPrice) 
          : (Number(b.partnerPricePerNight) > 0 
              ? Number(b.partnerPricePerNight) * nights * rooms 
              : Math.round(Number(b.totalPrice || 0) / 1.15));
        
        const nightlyPayout = Number(b.partnerPricePerNight) > 0 
          ? Number(b.partnerPricePerNight) 
          : (nights > 0 && b2bPayout > 0 ? Math.round(b2bPayout / (nights * rooms)) : 0);

        const occDisplay = b.partnerOccupancySummary || (nightlyPayout > 0 ? `Rate @ ₹${nightlyPayout.toLocaleString()} / night` : '');

        return (
          <div
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 99999,
              background: 'rgba(15, 23, 42, 0.75)',
              backdropFilter: 'blur(6px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '20px'
            }}
            onClick={(e) => { if (e.target === e.currentTarget) setSelectedBookingModal(null); }}
          >
            <div
              style={{
                background: '#ffffff',
                borderRadius: 16,
                maxWidth: 600,
                width: '100%',
                maxHeight: '92vh',
                overflowY: 'auto',
                boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
                border: '1px solid #e2e8f0',
                display: 'flex',
                flexDirection: 'column'
              }}
            >
              {/* Header in StayBuddy Brand Orange */}
              <div
                style={{
                  background: 'linear-gradient(135deg, #ea580c 0%, #c2410c 100%)',
                  padding: '22px 24px',
                  color: 'white',
                  borderTopLeftRadius: 16,
                  borderTopRightRadius: 16,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center'
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: '1.3rem' }}>🏨</span>
                    <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800, letterSpacing: '-0.02em' }}>StayBuddy</h2>
                  </div>
                  <div style={{ fontSize: '0.78rem', opacity: 0.95, fontWeight: 600, marginTop: 4, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    Partner Extranet • Booking Voucher & Net Payout
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedBookingModal(null)}
                  style={{
                    background: 'rgba(255, 255, 255, 0.2)',
                    border: 'none',
                    color: 'white',
                    width: 32,
                    height: 32,
                    borderRadius: '50%',
                    cursor: 'pointer',
                    fontSize: '1.1rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                >
                  ✕
                </button>
              </div>

              {/* Body */}
              <div style={{ padding: '22px', display: 'flex', flexDirection: 'column', gap: 16 }}>
                {/* Status & Booking ID Overview */}
                <div style={{ display: 'flex', gap: 12 }}>
                  <div style={{ flex: 1, background: '#fff7ed', padding: '12px 16px', borderRadius: 10, border: '1px solid #ffedd5' }}>
                    <div style={{ fontSize: '0.72rem', color: '#c2410c', fontWeight: 800, textTransform: 'uppercase' }}>Booking ID</div>
                    <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#1f2937', fontFamily: 'monospace', marginTop: 2 }}>{bookingIdDisplay}</div>
                  </div>
                  <div style={{ flex: 1, background: '#f8fafc', padding: '12px 16px', borderRadius: 10, border: '1px solid #e2e8f0' }}>
                    <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 800, textTransform: 'uppercase' }}>Status</div>
                    <div style={{ fontSize: '0.92rem', fontWeight: 800, color: '#047857', marginTop: 4, display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#10b981' }}></span>
                      {b.status === 'confirmed' ? 'Confirmed & Secured' : b.status}
                    </div>
                  </div>
                </div>

                {/* Details Card */}
                <div style={{ border: '1px solid #e2e8f0', borderRadius: 12, overflow: 'hidden' }}>
                  <div style={{ background: '#f8fafc', padding: '10px 16px', borderBottom: '1px solid #e2e8f0', fontWeight: 700, fontSize: '0.8rem', color: '#475569', textTransform: 'uppercase' }}>
                    Reservation Information
                  </div>
                  <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10, fontSize: '0.86rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Hotel:</span>
                      <span style={{ fontWeight: 700, color: '#0f172a' }}>{hotelName}{hotelCity ? `, ${hotelCity}` : ''}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Guest Name:</span>
                      <span style={{ fontWeight: 700, color: '#0f172a' }}>{b.guestName || 'Guest'}</span>
                    </div>
                    {b.guestPhone && (
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: '#64748b' }}>Guest Phone:</span>
                        <span style={{ fontWeight: 600, color: '#0f172a' }}>{b.guestPhone}</span>
                      </div>
                    )}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ color: '#64748b' }}>Room Category:</span>
                      <span style={{ background: '#eff6ff', color: '#1e40af', padding: '3px 8px', borderRadius: 6, fontWeight: 700, fontSize: '0.78rem' }}>{roomType}</span>
                    </div>
                    {occDisplay && (
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: '#64748b' }}>Occupancy Rate:</span>
                        <span style={{ color: '#047857', fontWeight: 700 }}>{occDisplay}</span>
                      </div>
                    )}
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Stay Dates:</span>
                      <span style={{ fontWeight: 600 }}>{new Date(b.checkIn).toLocaleDateString('en-IN', { month: 'short', day: 'numeric', year: 'numeric' })} to {new Date(b.checkOut).toLocaleDateString('en-IN', { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Duration:</span>
                      <span style={{ fontWeight: 700 }}>{nights} Night(s) • {rooms} Room(s)</span>
                    </div>
                  </div>
                </div>

                {/* B2B Partner Payout Card in StayBuddy Theme */}
                <div style={{ background: 'linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%)', border: '2px solid #f59e0b', borderRadius: 14, padding: '16px 18px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <span style={{ fontSize: '0.72rem', textTransform: 'uppercase', fontWeight: 800, color: '#92400e', letterSpacing: '0.05em' }}>
                      🏨 Net Hotel Payout (Pure B2B Contract Rate)
                    </span>
                    <span style={{ background: '#fde68a', color: '#78350f', fontSize: '0.7rem', fontWeight: 800, padding: '2px 8px', borderRadius: 6 }}>
                      B2B CONTRACT
                    </span>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                    <div>
                      <div style={{ fontSize: '1.65rem', fontWeight: 900, color: '#065f46' }}>₹{b2bPayout.toLocaleString()}</div>
                      {nightlyPayout > 0 && (
                        <div style={{ fontSize: '0.78rem', color: '#78350f', fontWeight: 600, marginTop: 2 }}>
                          Rate: ₹{nightlyPayout.toLocaleString()} / night × {nights} night(s)
                        </div>
                      )}
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <span style={{ background: '#ecfdf5', border: '1.5px solid #10b981', color: '#047857', padding: '4px 10px', borderRadius: 8, fontWeight: 800, fontSize: '0.78rem' }}>
                        100% Guaranteed Payout
                      </span>
                    </div>
                  </div>

                  <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px dashed #fcd34d', fontSize: '0.74rem', color: '#92400e', lineHeight: 1.45 }}>
                    ℹ️ <strong>Settlement Policy:</strong> For standard advance bookings, payout is initiated at guest check-in or earlier. Same-day bookings are settled within 48 hours following arrival.
                  </div>
                </div>
              </div>

              {/* Footer */}
              <div style={{ padding: '14px 22px', borderTop: '1px solid #f1f5f9', background: '#f8fafc', display: 'flex', justifyContent: 'flex-end', borderBottomLeftRadius: 16, borderBottomRightRadius: 16 }}>
                <button
                  type="button"
                  onClick={() => setSelectedBookingModal(null)}
                  style={{
                    padding: '8px 22px',
                    borderRadius: 8,
                    fontWeight: 700,
                    fontSize: '0.85rem',
                    background: '#ea580c',
                    color: 'white',
                    border: 'none',
                    cursor: 'pointer',
                    boxShadow: '0 2px 6px rgba(234,88,12,0.25)'
                  }}
                >
                  Close Voucher
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* 4-STEP ONBOARDING TRAINING VIDEO MODAL */}
      <OnboardingTrainingVideoModal
        isOpen={isTrainingVideoOpen}
        onClose={() => setIsTrainingVideoOpen(false)}
        onCompleteAndProceed={() => {
          setIsTrainingVideoOpen(false);
          setActiveTab('add-hotel');
        }}
        userEmail={session?.user?.email || null}
      />

      {/* CREATE OFFLINE BOOKING MODAL (ONBOARDER / ADMIN) */}
      {showOfflineBookingModal && (() => {
        const selectedHotel = hotels.find((h: any) => h._id === offlineBookingForm.hotelId);
        const hotelRoomsList = Array.isArray(selectedHotel?.rooms) ? selectedHotel.rooms : [];
        const d1 = new Date(offlineBookingForm.checkIn);
        const d2 = new Date(offlineBookingForm.checkOut);
        const nights = (!isNaN(d1.getTime()) && !isNaN(d2.getTime()) && d2 > d1)
          ? Math.max(1, Math.round((d2.getTime() - d1.getTime()) / (1000 * 60 * 60 * 24)))
          : 1;
        const roomsCount = Math.max(1, Number(offlineBookingForm.rooms) || 1);
        const recalc = (hId: string, rId: string, cIn: string, cOut: string, rmCount: number | string, gCount: number | string = 2) => {
          const h = hotels.find((x: any) => x._id === hId);
          if (!h) return { roomId: '', roomType: '', totalPrice: '', totalPartnerPrice: '' };
          const rms = Array.isArray(h.rooms) ? h.rooms : [];
          const rm = rms.find((r: any) => (r._id || r.id) === rId) || rms[0];
          const dt1 = new Date(cIn);
          const dt2 = new Date(cOut);
          const nts = (!isNaN(dt1.getTime()) && !isNaN(dt2.getTime()) && dt2 > dt1)
            ? Math.max(1, Math.round((dt2.getTime() - dt1.getTime()) / (1000 * 60 * 60 * 24)))
            : 1;
          const cnt = Math.max(1, Number(rmCount) || 1);
          const safeG = Math.max(1, Number(gCount) || 1);
          const margin = Number(h.marginPercentage) || 0;
          let totalWithGst = 0;
          if (rm) {
            const marginedRoom = applyMarginToRoom(rm, margin);
            const pricing = calculateBookingPricing(marginedRoom, safeG, cnt, nts);
            totalWithGst = pricing.totalAmount || 0;
          } else {
            const base = Number(h.startingPrice || 0) * nts * cnt;
            totalWithGst = base + Math.round(base * 0.05);
          }
          return {
            roomId: rm ? (rm._id || rm.id || '') : '',
            roomType: rm?.type || 'Standard Room',
            totalPrice: totalWithGst > 0 ? String(Math.round(totalWithGst)) : '',
            totalPartnerPrice: '',
          };
        };

        return (
          <div
            className="offline-modal-backdrop"
            style={{ position: 'fixed', inset: 0, zIndex: 99999, background: 'rgba(15,23,42,0.72)', backdropFilter: 'blur(6px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}
            onClick={() => !offlineBookingSaving && setShowOfflineBookingModal(false)}
          >
            <style dangerouslySetInnerHTML={{
              __html: `
                .offline-modal-card { box-sizing: border-box; }
                .offline-modal-card * { box-sizing: border-box; min-width: 0; }
                .offline-grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
                .offline-grid-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
                .offline-grid-4 { display: grid; grid-template-columns: minmax(0,1fr) minmax(0,1fr) 80px 80px; gap: 10px; }
                .offline-coupon-row { display: flex; gap: 8px; }
                @media (max-width: 639px) {
                  .offline-modal-backdrop { padding: 10px !important; align-items: flex-end !important; }
                  .offline-modal-card { border-radius: 16px !important; max-height: 92vh !important; }
                  .offline-modal-header { padding: 16px !important; border-top-left-radius: 16px !important; border-top-right-radius: 16px !important; }
                  .offline-modal-body { padding: 16px !important; gap: 12px !important; }
                  .offline-grid-2 { grid-template-columns: 1fr !important; gap: 10px !important; }
                  .offline-grid-3 { grid-template-columns: 1fr !important; gap: 10px !important; }
                  .offline-grid-4 { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; gap: 10px !important; }
                  .offline-coupon-row { flex-direction: column !important; }
                  .offline-modal-actions { flex-direction: column-reverse !important; }
                  .offline-modal-actions button { width: 100% !important; }
                }
              `
            }} />
            <div className="offline-modal-card" onClick={(e) => e.stopPropagation()} style={{ background: 'white', borderRadius: 20, width: '100%', maxWidth: 640, maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)' }}>
              <div className="offline-modal-header" style={{ padding: '20px 24px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, background: '#f8fafc', borderTopLeftRadius: 20, borderTopRightRadius: 20 }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800 }}>Create Offline Booking</h2>
                  <p style={{ margin: '4px 0 0', fontSize: '0.8rem', color: '#64748b' }}>Payment option: StayBuddy Admin Offline (updates Admin Revenue &amp; Profit)</p>
                </div>
                <button type="button" onClick={() => setShowOfflineBookingModal(false)} style={{ flexShrink: 0, background: '#e2e8f0', border: 'none', width: 32, height: 32, borderRadius: '50%', cursor: 'pointer', fontWeight: 800 }}>✕</button>
              </div>
              <form
                className="offline-modal-body"
                onSubmit={async (e) => {
                  e.preventDefault();
                  setOfflineBookingError('');
                  setOfflineBookingSaving(true);
                  try {
                    const res = await fetch('/api/admin/bookings', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify(offlineBookingForm),
                    });
                    const data = await res.json();
                    if (!res.ok) {
                      setOfflineBookingError(data.error || 'Failed to create offline booking');
                      setOfflineBookingSaving(false);
                      return;
                    }
                    setShowOfflineBookingModal(false);
                    fetchData(false);
                    alert(`✅ Offline booking ${data.booking?.bookingId || ''} created!`);
                  } catch (err: any) {
                    setOfflineBookingError(err.message || 'Network error');
                  } finally {
                    setOfflineBookingSaving(false);
                  }
                }}
                style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 14 }}
              >
                {offlineBookingError && (
                  <div style={{ padding: '10px 14px', borderRadius: 10, background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626', fontSize: '0.84rem', fontWeight: 600 }}>
                    ⚠️ {offlineBookingError}
                  </div>
                )}
                <div className="offline-grid-2">
                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: 4 }}>Select Hotel *</label>
                    <select
                      required
                      value={offlineBookingForm.hotelId}
                      onChange={(e) => {
                        const p = recalc(e.target.value, '', offlineBookingForm.checkIn, offlineBookingForm.checkOut, offlineBookingForm.rooms, offlineBookingForm.guests);
                        setOfflineBookingForm((prev) => ({ ...prev, hotelId: e.target.value, roomId: p.roomId, roomType: p.roomType, totalPrice: p.totalPrice || prev.totalPrice, totalPartnerPrice: p.totalPartnerPrice || prev.totalPartnerPrice }));
                      }}
                      className="form-input"
                    >
                      <option value="">-- Choose Property --</option>
                      {hotels.map((h: any) => (
                        <option key={h._id} value={h._id}>{h.name} ({h.city})</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: 4 }}>Room Category</label>
                    {hotelRoomsList.length > 0 ? (
                      <select
                        value={offlineBookingForm.roomId}
                        onChange={(e) => {
                          const p = recalc(offlineBookingForm.hotelId, e.target.value, offlineBookingForm.checkIn, offlineBookingForm.checkOut, offlineBookingForm.rooms, offlineBookingForm.guests);
                          setOfflineBookingForm((prev) => ({ ...prev, roomId: e.target.value, roomType: p.roomType, totalPrice: p.totalPrice || prev.totalPrice, totalPartnerPrice: p.totalPartnerPrice || prev.totalPartnerPrice }));
                        }}
                        className="form-input"
                      >
                        {hotelRoomsList.map((r: any) => {
                          const margined = applyMarginToRoom(r, Number(selectedHotel?.marginPercentage) || 0);
                          const nightRate = Number(margined?.priceDouble || margined?.priceSingle || r.priceDouble || r.priceSingle || 0);
                          return (
                            <option key={r._id || r.id} value={r._id || r.id}>{r.type} (₹{nightRate}/night + GST)</option>
                          );
                        })}
                      </select>
                    ) : (
                      <input type="text" placeholder="Deluxe Room" value={offlineBookingForm.roomType} onChange={(e) => setOfflineBookingForm((prev) => ({ ...prev, roomType: e.target.value }))} className="form-input" />
                    )}
                  </div>
                </div>
                <div className="offline-grid-4">
                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: 4 }}>Check-In *</label>
                    <input type="date" required value={offlineBookingForm.checkIn} onChange={(e) => {
                      const p = recalc(offlineBookingForm.hotelId, offlineBookingForm.roomId, e.target.value, offlineBookingForm.checkOut, offlineBookingForm.rooms, offlineBookingForm.guests);
                      setOfflineBookingForm((prev) => ({ ...prev, checkIn: e.target.value, totalPrice: p.totalPrice || prev.totalPrice, totalPartnerPrice: p.totalPartnerPrice || prev.totalPartnerPrice }));
                    }} className="form-input" />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: 4 }}>Check-Out *</label>
                    <input type="date" required value={offlineBookingForm.checkOut} onChange={(e) => {
                      const p = recalc(offlineBookingForm.hotelId, offlineBookingForm.roomId, offlineBookingForm.checkIn, e.target.value, offlineBookingForm.rooms, offlineBookingForm.guests);
                      setOfflineBookingForm((prev) => ({ ...prev, checkOut: e.target.value, totalPrice: p.totalPrice || prev.totalPrice, totalPartnerPrice: p.totalPartnerPrice || prev.totalPartnerPrice }));
                    }} className="form-input" />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: 4 }}>Rooms</label>
                    <input type="number" min={1} required value={offlineBookingForm.rooms} onChange={(e) => {
                      const raw = e.target.value;
                      if (raw === '') {
                        setOfflineBookingForm((prev) => ({ ...prev, rooms: '' }));
                        return;
                      }
                      const num = Math.max(1, Number(raw) || 1);
                      const p = recalc(offlineBookingForm.hotelId, offlineBookingForm.roomId, offlineBookingForm.checkIn, offlineBookingForm.checkOut, num, offlineBookingForm.guests);
                      setOfflineBookingForm((prev) => ({ ...prev, rooms: raw, totalPrice: p.totalPrice || prev.totalPrice, totalPartnerPrice: p.totalPartnerPrice || prev.totalPartnerPrice }));
                    }} className="form-input" />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: 4 }}>Guests</label>
                    <input type="number" min={1} required value={offlineBookingForm.guests} onChange={(e) => {
                      const raw = e.target.value;
                      if (raw === '') {
                        setOfflineBookingForm((prev) => ({ ...prev, guests: '' }));
                        return;
                      }
                      const num = Math.max(1, Number(raw) || 1);
                      const p = recalc(offlineBookingForm.hotelId, offlineBookingForm.roomId, offlineBookingForm.checkIn, offlineBookingForm.checkOut, offlineBookingForm.rooms, num);
                      setOfflineBookingForm((prev) => ({ ...prev, guests: raw, totalPrice: p.totalPrice || prev.totalPrice }));
                    }} className="form-input" />
                  </div>
                </div>
                <div className="offline-grid-2">
                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: 4 }}>Guest Name *</label>
                    <input type="text" required value={offlineBookingForm.guestName} onChange={(e) => setOfflineBookingForm((prev) => ({ ...prev, guestName: e.target.value }))} className="form-input" />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: 4 }}>Guest Phone *</label>
                    <input type="tel" required value={offlineBookingForm.guestPhone} onChange={(e) => setOfflineBookingForm((prev) => ({ ...prev, guestPhone: e.target.value }))} className="form-input" />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: 4 }}>Guest Email 1 (Optional)</label>
                    <input type="email" placeholder="guest@email.com" value={offlineBookingForm.guestEmail} onChange={(e) => setOfflineBookingForm((prev) => ({ ...prev, guestEmail: e.target.value }))} className="form-input" />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: 4 }}>Guest Email 2 (Optional)</label>
                    <input type="email" placeholder="second.guest@email.com" value={offlineBookingForm.guestEmail2} onChange={(e) => setOfflineBookingForm((prev) => ({ ...prev, guestEmail2: e.target.value }))} className="form-input" />
                  </div>
                </div>
                <div className="offline-grid-2">
                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: 4 }}>Guest Paid Total (B2C ₹) *</label>
                    <input type="number" required min={1} value={offlineBookingForm.totalPrice} onChange={(e) => setOfflineBookingForm((prev) => ({ ...prev, totalPrice: e.target.value }))} className="form-input" />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: 4 }}>Payment Option</label>
                    <select value={offlineBookingForm.paymentMethod} onChange={(e) => setOfflineBookingForm((prev) => ({ ...prev, paymentMethod: e.target.value }))} className="form-input" style={{ background: '#ecfdf5', color: '#065f46', fontWeight: 700 }}>
                      <option value="StayBuddy Admin Offline">StayBuddy Admin Offline</option>
                    </select>
                  </div>
                </div>
                <div style={{ fontSize: '0.82rem', color: '#475569', background: '#f8fafc', padding: '10px 14px', borderRadius: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>Duration: <strong>{nights} night(s), {roomsCount} room(s)</strong></span>
                  <span style={{ fontWeight: 700, color: '#1d4ed8' }}>
                    Final B2C Total: ₹{Math.max(0, (Number(offlineBookingForm.totalPrice) || 0) - (Number(offlineBookingForm.couponDiscount) || 0)).toLocaleString()}
                    {offlineBookingForm.couponDiscount > 0 && (
                      <span style={{ color: '#059669', marginLeft: 6 }}>(Saved ₹{offlineBookingForm.couponDiscount})</span>
                    )}
                  </span>
                </div>

                <div style={{ border: '1px solid #fcd34d', borderRadius: 10, padding: '10px 12px', background: '#fffbeb' }}>
                  <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 700, color: '#92400e', marginBottom: 4 }}>First-Booking Coupon Code (Checked against Guest Email)</label>
                  <div className="offline-coupon-row">
                    <input
                      type="text"
                      placeholder="e.g. FIRST150 or STAYBUDDY20"
                      value={offlineBookingForm.couponCode}
                      onChange={(e) => setOfflineBookingForm((prev) => ({ ...prev, couponCode: e.target.value.toUpperCase(), couponDiscount: 0, couponMessage: '', couponError: '' }))}
                      className="form-input"
                      style={{ flex: 1, textTransform: 'uppercase' }}
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        if (!offlineBookingForm.couponCode.trim()) return;
                        try {
                          const res = await fetch('/api/coupons/validate', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                              code: offlineBookingForm.couponCode,
                              email: offlineBookingForm.guestEmail,
                              basePrice: Number(offlineBookingForm.totalPrice) || 0,
                            }),
                          });
                          const data = await res.json();
                          if (data.valid) {
                            setOfflineBookingForm((prev) => ({ ...prev, couponCode: data.code, couponDiscount: data.discountAmount || 0, couponMessage: data.message || 'Coupon applied!', couponError: '' }));
                          } else {
                            setOfflineBookingForm((prev) => ({ ...prev, couponDiscount: 0, couponMessage: '', couponError: data.error || 'Invalid coupon' }));
                          }
                        } catch (_) {
                          setOfflineBookingForm((prev) => ({ ...prev, couponDiscount: 0, couponMessage: '', couponError: 'Failed to validate coupon' }));
                        }
                      }}
                      className="btn btn-secondary"
                      style={{ background: '#d97706', color: 'white', border: 'none' }}
                    >
                      Apply
                    </button>
                  </div>
                  {offlineBookingForm.couponMessage && <div style={{ marginTop: 4, fontSize: '0.76rem', fontWeight: 700, color: '#059669' }}>{offlineBookingForm.couponMessage}</div>}
                  {offlineBookingForm.couponError && <div style={{ marginTop: 4, fontSize: '0.76rem', fontWeight: 700, color: '#dc2626' }}>⚠️ {offlineBookingForm.couponError}</div>}
                </div>

                <div style={{ border: '1px solid #e2e8f0', borderRadius: 10, padding: '10px 12px', background: '#f8fafc' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '0.8rem', fontWeight: 700 }}>
                    <input
                      type="checkbox"
                      checked={offlineBookingForm.showGstDetails}
                      onChange={(e) => setOfflineBookingForm((prev) => ({ ...prev, showGstDetails: e.target.checked }))}
                    />
                    <span>Add Client Corporate GST Details (for Client Invoice &amp; Email)</span>
                  </label>
                  {offlineBookingForm.showGstDetails && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 10 }}>
                      <input type="text" placeholder="GSTIN No." value={offlineBookingForm.gstRegistrationNo} onChange={(e) => setOfflineBookingForm((prev) => ({ ...prev, gstRegistrationNo: e.target.value.toUpperCase() }))} className="form-input" style={{ textTransform: 'uppercase' }} />
                      <input type="text" placeholder="Company Name" value={offlineBookingForm.gstCompanyName} onChange={(e) => setOfflineBookingForm((prev) => ({ ...prev, gstCompanyName: e.target.value }))} className="form-input" />
                      <input type="text" placeholder="Company Address" value={offlineBookingForm.gstCompanyAddress} onChange={(e) => setOfflineBookingForm((prev) => ({ ...prev, gstCompanyAddress: e.target.value }))} className="form-input" style={{ gridColumn: '1 / -1' }} />
                    </div>
                  )}
                </div>
                <div className="offline-modal-actions" style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, paddingTop: 4 }}>
                  <button type="button" onClick={() => setShowOfflineBookingModal(false)} className="btn btn-secondary">Cancel</button>
                  <button type="submit" disabled={offlineBookingSaving} className="btn btn-primary">{offlineBookingSaving ? 'Creating...' : 'Confirm Offline Booking'}</button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
