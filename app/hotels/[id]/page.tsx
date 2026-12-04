"use client";
import { useState, useEffect, useRef, useMemo } from "react";
import { createPortal } from "react-dom";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useSession, signIn } from "next-auth/react";
import Navbar from "@/components/Navbar";
import { getPropertyTypeConfig } from "@/lib/propertyTypes";
import DateRangePicker from "@/components/DateRangePicker";
import Image from "next/image";
import {
  calculateBookingPricing,
  calculateMultiRoomPricing,
  adjustRoomsAndAdults,
  getRoomPriceForOccupancy,
  isOccupancySupportedForRoom,
  isSingleOccupancyAvailable,
  isDoubleOccupancyAvailable,
  isTripleOccupancyAvailable,
  getRoomMaxOccupancy,
  getRoomBedLabel,
  MAX_ADULTS_PER_ROOM,
} from "@/lib/occupancyPricing";
import { getTransitDistancesForHotel, TransitItem } from "@/lib/transitHubs";

const formatDate = (dateString: string | null) => {
  if (!dateString) return "Select date";
  return new Date(dateString).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

const AMENITY_ICONS: Record<string, string> = {
  "Free WiFi": "📶",
  Pool: "🏊",
  Spa: "💆",
  Gym: "💪",
  Restaurant: "🍽️",
  Parking: "🅿️",
  AC: "❄️",
  Bar: "🍸",
  Breakfast: "🍳",
  "Pet Friendly": "🐾",
  Laundry: "👕",
  "Room Service": "🛎️",
};

export default function HotelDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data: session } = useSession();

  const [hotel, setHotel] = useState<any>(null);
  const [rooms, setRooms] = useState<any[]>([]);
  const [reviews, setReviews] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeImg, setActiveImg] = useState(0);
  const [activeHeroIndex, setActiveHeroIndex] = useState(0);
  const [showGalleryModal, setShowGalleryModal] = useState(false);
  const [galleryViewMode, setGalleryViewMode] = useState<'grid' | 'single'>('grid');
  const [galleryCategoryFilter, setGalleryCategoryFilter] = useState<'all' | 'rooms' | 'property'>('all');
  const [customGalleryPhotos, setCustomGalleryPhotos] = useState<Array<{ url: string; label: string }> | null>(null);
  const [galleryActiveIndex, setGalleryActiveIndex] = useState(0);
  const [isAutoPlaying, setIsAutoPlaying] = useState(false);
  const [galleryFitMode, setGalleryFitMode] = useState<"contain" | "cover">("contain");
  const [showFilmstrip, setShowFilmstrip] = useState(true);
  const [selectedRoom, setSelectedRoom] = useState<any>(null);
  const [selectedRoomsMap, setSelectedRoomsMap] = useState<Record<string, number>>({});
  
  // Prioritize URL searchParams, fallback to active search session in localStorage, default to 1 adult (single occupancy)
  const getStoredAdults = () => {
    const fromUrl = searchParams.get("adults");
    if (fromUrl) {
      const n = parseInt(fromUrl, 10);
      if (!isNaN(n) && n > 0) return n;
    }
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem("staybuddy_last_search");
        if (saved) {
          const p = JSON.parse(saved);
          if (p && p.adults) {
            const n = parseInt(p.adults, 10);
            if (!isNaN(n) && n > 0) return n;
          }
        }
      } catch (_) {}
    }
    return 1;
  };

  const getStoredRooms = (adultsCount: number) => {
    const fromUrl = searchParams.get("rooms");
    if (fromUrl) {
      const n = parseInt(fromUrl, 10);
      if (!isNaN(n) && n > 0) return Math.min(n, adultsCount);
    }
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem("staybuddy_last_search");
        if (saved) {
          const p = JSON.parse(saved);
          if (p && p.rooms) {
            const n = parseInt(p.rooms, 10);
            if (!isNaN(n) && n > 0) return Math.min(n, adultsCount);
          }
        }
      } catch (_) {}
    }
    return 1;
  };

  const getStoredDate = (field: 'checkIn' | 'checkOut') => {
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const tom = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const tomStr = `${tom.getFullYear()}-${String(tom.getMonth() + 1).padStart(2, '0')}-${String(tom.getDate()).padStart(2, '0')}`;

    let fromUrl = searchParams.get(field);
    if (typeof window !== "undefined") {
      try {
        const sp = new URLSearchParams(window.location.search);
        const winVal = sp.get(field);
        if (winVal) fromUrl = winVal;
      } catch (_) {}
    }

    let fromStorage = "";
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem("staybuddy_last_search");
        if (saved) {
          const p = JSON.parse(saved);
          if (p && p[field]) fromStorage = p[field];
        }
      } catch (_) {}
    }

    // Prioritize future dates selected by the user in the search segment
    if (fromStorage && fromStorage >= todayStr) {
      if (!fromUrl || fromUrl < todayStr || (fromUrl === todayStr && fromStorage > todayStr)) {
        return fromStorage;
      }
    }

    if (fromUrl) {
      if (field === 'checkIn' && fromUrl < todayStr) return todayStr;
      return fromUrl;
    }

    if (fromStorage) {
      if (field === 'checkIn' && fromStorage < todayStr) return todayStr;
      return fromStorage;
    }

    return field === 'checkIn' ? todayStr : tomStr;
  };

  const initialAdults = getStoredAdults();
  const initialRooms = getStoredRooms(initialAdults);
  const rawCheckIn = getStoredDate('checkIn');
  let rawCheckOut = getStoredDate('checkOut');
  if (rawCheckIn && rawCheckOut && rawCheckIn >= rawCheckOut) {
    const parts = rawCheckIn.split('-').map(Number);
    if (parts.length === 3) {
      const d = new Date(parts[0], parts[1] - 1, parts[2] + 1);
      rawCheckOut = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
  }
  const [bookingData, setBookingData] = useState({
    checkIn: rawCheckIn,
    checkOut: rawCheckOut,
    guests: "1",
    rooms: initialRooms,
    adults: initialAdults,
    children: parseInt(searchParams.get("children") || "0", 10),
    guestFirstName: "",
    guestLastName: "",
    guestEmail: "",
    guestPhone: "",
    specialRequests: "",
  });
  const [isWishlisted, setIsWishlisted] = useState(false);
  const [wishlistLoading, setWishlistLoading] = useState(false);
  const [bookingStep, setBookingStep] = useState(0); // 0 = view, 1 = booking form, 2 = success
  const [bookingLoading, setBookingLoading] = useState(false);
  const [bookingError, setBookingError] = useState("");
  const [attemptedCheckout, setAttemptedCheckout] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  const [activeDateSelection, setActiveDateSelection] = useState<
    "checkIn" | "checkOut"
  >("checkIn");
  const [showGuestPicker, setShowGuestPicker] = useState(false);
  const [showGst, setShowGst] = useState(false);
  const [roomDetailsModal, setRoomDetailsModal] = useState<any>(null);
  const [modalImageIndex, setModalImageIndex] = useState(0);

  const [occupancy, setOccupancy] = useState<"single" | "double" | "triple">(
    initialAdults === 1 ? "single" : initialAdults === 3 ? "triple" : "double",
  );
  const [confirmedBookingId, setConfirmedBookingId] = useState<string>("");

  // Coupon state
  const [couponCodeInput, setCouponCodeInput] = useState<string>("");
  const [appliedCoupon, setAppliedCoupon] = useState<string>("");
  const [couponDiscount, setCouponDiscount] = useState<number>(0);
  const [couponLoading, setCouponLoading] = useState<boolean>(false);
  const [couponError, setCouponError] = useState<string>("");
  const [couponSuccess, setCouponSuccess] = useState<string>("");

  // Smart Occupancy notification toast
  const [tripleToast, setTripleToast] = useState<{
    show: boolean;
    roomName: string;
    message?: string;
    occupancyType?: 'single' | 'double' | 'triple';
  } | null>(null);

  // Direct Guest Pay Link (5-second hold on Price Breakup & Smart Share Modal)
  const [showShareModal, setShowShareModal] = useState(false);
  const [isHoldingCard, setIsHoldingCard] = useState(false);
  const [holdProgress, setHoldProgress] = useState(0);
  const [includeGuestDetailsInShare, setIncludeGuestDetailsInShare] = useState(true);
  const [shareCopiedToast, setShareCopiedToast] = useState(false);
  const holdIntervalRef = useRef<any>(null);
  const holdStartTimeRef = useRef<number>(0);

  const startHoldCard = () => {
    if (holdIntervalRef.current) clearInterval(holdIntervalRef.current);
    holdStartTimeRef.current = Date.now();
    setIsHoldingCard(true);
    setHoldProgress(0);

    holdIntervalRef.current = setInterval(() => {
      const elapsed = Date.now() - holdStartTimeRef.current;
      const pct = Math.min(100, (elapsed / 5000) * 100);
      setHoldProgress(pct);

      if (elapsed >= 5000) {
        clearInterval(holdIntervalRef.current);
        holdIntervalRef.current = null;
        setIsHoldingCard(false);
        setHoldProgress(100);
        if (typeof navigator !== 'undefined' && navigator.vibrate) {
          try { navigator.vibrate([40, 60, 40]); } catch (_) {}
        }
        setShowShareModal(true);
      }
    }, 40);
  };

  const cancelHoldCard = () => {
    if (holdIntervalRef.current) {
      clearInterval(holdIntervalRef.current);
      holdIntervalRef.current = null;
    }
    setIsHoldingCard(false);
    setHoldProgress(0);
  };

  const getDirectPayUrl = () => {
    const origin = typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://www.staybuddy.in';
    const hotelIdVal = Array.isArray(id) ? id[0] : id;
    const url = new URL(`/hotels/${encodeURIComponent(hotelIdVal)}`, origin);

    url.searchParams.set('step', '1');
    url.searchParams.set('action', 'pay');
    if (selectedRoom?._id || selectedRoom?.id) {
      url.searchParams.set('roomId', String(selectedRoom._id || selectedRoom.id));
    }
    if (bookingData.checkIn) url.searchParams.set('checkIn', bookingData.checkIn);
    if (bookingData.checkOut) url.searchParams.set('checkOut', bookingData.checkOut);
    url.searchParams.set('adults', String(bookingData.adults || 1));
    url.searchParams.set('rooms', String(bookingData.rooms || 1));
    if (bookingData.children) {
      url.searchParams.set('children', String(bookingData.children));
    }
    if (occupancy) url.searchParams.set('occupancy', occupancy);
    if (appliedCoupon) url.searchParams.set('coupon', appliedCoupon);

    if (includeGuestDetailsInShare) {
      if (bookingData.guestFirstName) url.searchParams.set('firstName', bookingData.guestFirstName);
      if (bookingData.guestLastName) url.searchParams.set('lastName', bookingData.guestLastName);
      if (bookingData.guestPhone) url.searchParams.set('phone', bookingData.guestPhone);
      if (bookingData.guestEmail) url.searchParams.set('email', bookingData.guestEmail);
    }

    if (Object.keys(selectedRoomsMap).length > 0) {
      url.searchParams.set('multiRooms', encodeURIComponent(JSON.stringify(selectedRoomsMap)));
    }

    return url.toString();
  };

  const getWhatsAppShareText = () => {
    const payUrl = getDirectPayUrl();
    const hotelName = hotel?.name || 'StayBuddy Hotel';
    const hotelCity = hotel?.city ? `, ${hotel?.city}` : '';
    const roomName = selectedRoom?.type || 'Standard Room';
    const nightsCount = nights || 1;
    const totalAmount = Math.max(0, currentPricing.totalAmount - couponDiscount).toLocaleString('en-IN');
    const occText = currentPricing.summaryText || `${bookingData.rooms} Room(s), ${bookingData.adults} Adult(s)`;

    return `🏨 *StayBuddy Reservation & Direct Payment Link*\n\n` +
      `Dear Guest, your reservation at *${hotelName}${hotelCity}* is ready.\n\n` +
      `📅 *Dates:* ${bookingData.checkIn} to ${bookingData.checkOut} (${nightsCount} Night${nightsCount > 1 ? 's' : ''})\n` +
      `🛏️ *Room:* ${roomName}\n` +
      `👥 *Guests:* ${occText}\n` +
      `💰 *Total to Pay:* ₹${totalAmount}\n\n` +
      `👉 *Click here to review & complete your payment directly:*\n${payUrl}\n\n` +
      `_Safe & Secure Checkout powered by StayBuddy & Razorpay._`;
  };

  const handleCopyShareLink = async () => {
    try {
      const url = getDirectPayUrl();
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(url);
      } else {
        const ta = document.createElement('textarea');
        ta.value = url;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setShareCopiedToast(true);
      setTimeout(() => setShareCopiedToast(false), 2500);
    } catch (err) {
      console.error('Failed to copy share link:', err);
    }
  };

  const handleNativeShare = async () => {
    const url = getDirectPayUrl();
    const hotelName = hotel?.name || 'StayBuddy Hotel';
    const totalAmount = Math.max(0, currentPricing.totalAmount - couponDiscount).toLocaleString('en-IN');
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: `Book & Pay: ${hotelName}`,
          text: `Here is your reservation at ${hotelName}. Total: ₹${totalAmount}. Click to pay directly:`,
          url: url,
        });
      } catch (_) {}
    } else {
      handleCopyShareLink();
    }
  };

  const showTripleNotification = (roomName?: string, customMsg?: string, occType: 'single' | 'double' | 'triple' = 'triple') => {
    setTripleToast({
      show: true,
      roomName: roomName || selectedRoom?.type || "This room",
      message: customMsg,
      occupancyType: occType,
    });
  };

  const closeTripleNotification = () => {
    setTripleToast(null);
  };

  const switchToDoubleOccupancy = () => {
    setTripleToast(null);
    setOccupancy("double");
    setBookingData((prev) => {
      const safeRooms = Math.min(prev.rooms, 2);
      updateUrlParams({ adults: 2, rooms: safeRooms });
      return { ...prev, adults: 2, rooms: safeRooms };
    });
  };

  const switchToSingleOccupancy = () => {
    setTripleToast(null);
    setOccupancy("single");
    setBookingData((prev) => ({ ...prev, adults: 1, rooms: 1 }));
    updateUrlParams({ adults: 1, rooms: 1 });
  };

  useEffect(() => {
    if (!tripleToast?.show) return;
    const timer = setTimeout(() => {
      setTripleToast(null);
    }, 6000);
    return () => clearTimeout(timer);
  }, [tripleToast]);

  const searchParamsInitialized = useRef(false);

  const updateUrlParams = (updates: { adults?: number; rooms?: number; checkIn?: string; checkOut?: string; children?: number }) => {
    try {
      if (typeof window === "undefined") return;
      const url = new URL(window.location.href);
      if (updates.adults !== undefined) url.searchParams.set("adults", String(updates.adults));
      if (updates.rooms !== undefined) url.searchParams.set("rooms", String(updates.rooms));
      if (updates.checkIn !== undefined) url.searchParams.set("checkIn", updates.checkIn);
      if (updates.checkOut !== undefined) url.searchParams.set("checkOut", updates.checkOut);
      if (updates.children !== undefined) url.searchParams.set("children", String(updates.children));
      window.history.replaceState(null, "", url.pathname + url.search + (url.hash || ""));
    } catch (e) {}
  };

  useEffect(() => {
    if (id) fetchHotelData();
  }, [id, bookingData.checkIn, bookingData.checkOut]);

  // Synchronize occupancy pill with bookingData.adults when 1 room is selected
  useEffect(() => {
    if (bookingData.rooms === 1) {
      const nextOcc: "single" | "double" | "triple" =
        bookingData.adults === 1 ? "single" : bookingData.adults === 3 ? "triple" : "double";
      if (occupancy !== nextOcc) {
        setOccupancy(nextOcc);
      }
    }
  }, [bookingData.adults, bookingData.rooms, occupancy]);

  const isHydratedRef = useRef(false);

  useEffect(() => {
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const tom = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const tomStr = `${tom.getFullYear()}-${String(tom.getMonth() + 1).padStart(2, '0')}-${String(tom.getDate()).padStart(2, '0')}`;

    let parsedSaved: any = null;
    try {
      const saved = localStorage.getItem('staybuddy_last_search');
      if (saved) parsedSaved = JSON.parse(saved);
    } catch (_) {}

    let checkInParam = searchParams.get("checkIn");
    let checkOutParam = searchParams.get("checkOut");
    if (typeof window !== "undefined") {
      try {
        const sp = new URLSearchParams(window.location.search);
        const winIn = sp.get("checkIn");
        const winOut = sp.get("checkOut");
        if (winIn) checkInParam = winIn;
        if (winOut) checkOutParam = winOut;
      } catch (_) {}
    }

    // If user explicitly selected future dates in search segment (e.g. Dec dates), carry them forward!
    if (parsedSaved?.checkIn && parsedSaved.checkIn >= todayStr) {
      if (!checkInParam || checkInParam < todayStr || (checkInParam === todayStr && parsedSaved.checkIn > todayStr)) {
        checkInParam = parsedSaved.checkIn;
        if (parsedSaved.checkOut && parsedSaved.checkOut > parsedSaved.checkIn) {
          checkOutParam = parsedSaved.checkOut;
        }
      }
    }
    if (checkInParam && checkInParam < todayStr) checkInParam = todayStr;

    if (!checkOutParam && parsedSaved?.checkOut) {
      checkOutParam = parsedSaved.checkOut;
    }
    if (checkInParam && (!checkOutParam || checkInParam >= checkOutParam)) {
      const parts = checkInParam.split('-').map(Number);
      if (parts.length === 3) {
        const d = new Date(parts[0], parts[1] - 1, parts[2] + 1);
        checkOutParam = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      }
    }

    const rawA = searchParams.has("adults")
      ? parseInt(searchParams.get("adults") as string, 10)
      : (parsedSaved?.adults ? Number(parsedSaved.adults) : getStoredAdults());
    const rawR = searchParams.has("rooms")
      ? parseInt(searchParams.get("rooms") as string, 10)
      : (parsedSaved?.rooms ? Number(parsedSaved.rooms) : getStoredRooms(rawA));
    const safeA = Math.max(1, isNaN(rawA) ? 1 : rawA);
    const safeR = Math.min(safeA, Math.max(1, isNaN(rawR) ? 1 : rawR));

    const finalCheckIn = checkInParam || (parsedSaved?.checkIn && parsedSaved.checkIn >= todayStr ? parsedSaved.checkIn : todayStr);
    const finalCheckOut = checkOutParam || (parsedSaved?.checkOut && (!finalCheckIn || parsedSaved.checkOut > finalCheckIn) ? parsedSaved.checkOut : tomStr);

    setBookingData(p => ({
      ...p,
      checkIn: finalCheckIn,
      checkOut: finalCheckOut,
      adults: safeA,
      rooms: safeR,
      children: searchParams.has("children")
        ? parseInt(searchParams.get("children") as string, 10)
        : (parsedSaved?.children !== undefined ? Number(parsedSaved.children) : p.children),
    }));
    setOccupancy(safeA === 1 ? "single" : safeA === 3 ? "triple" : "double");
    isHydratedRef.current = true;
  }, [searchParams]);

  useEffect(() => {
    if (!isHydratedRef.current || !bookingData.checkIn) return;
    try {
      localStorage.setItem('staybuddy_last_search', JSON.stringify({
        checkIn: bookingData.checkIn,
        checkOut: bookingData.checkOut,
        adults: bookingData.adults,
        rooms: bookingData.rooms,
        children: bookingData.children,
      }));
    } catch (_) {}
  }, [bookingData.checkIn, bookingData.checkOut, bookingData.adults, bookingData.rooms, bookingData.children]);

  useEffect(() => {
    if (session?.user) {
      const nameParts = (session.user?.name || "").split(" ");
      const userEmail = (session.user?.email || "").trim().toLowerCase();
      let initialPhone = (session.user as any)?.phone || "";
      if (!initialPhone && userEmail) {
        try {
          const cached = localStorage.getItem(`staybuddy_phone_${userEmail}`);
          if (cached) initialPhone = cached;
        } catch (e) {}
      }

      setBookingData((p) => ({
        ...p,
        guestFirstName: p.guestFirstName || nameParts[0] || "",
        guestLastName: p.guestLastName || nameParts.slice(1).join(" ") || "",
        guestEmail: p.guestEmail || userEmail,
        guestPhone: p.guestPhone || initialPhone,
      }));

      if (userEmail) {
        fetch(`/api/user/profile?email=${encodeURIComponent(userEmail)}`)
          .then((res) => res.json())
          .then((data) => {
            if (data?.phone) {
              setBookingData((p) => ({ ...p, guestPhone: data.phone }));
              try {
                localStorage.setItem(`staybuddy_phone_${userEmail}`, data.phone);
              } catch (e) {}
            }
          })
          .catch(() => {});
      }
    }
  }, [session]);

  // Automatically restore in-progress booking if returning from Google login/sign-in
  useEffect(() => {
    try {
      const raw = localStorage.getItem('staybuddy_pending_checkout') || sessionStorage.getItem('staybuddy_pending_checkout');
      if (raw) {
        const saved = JSON.parse(raw);
        const isRecent = saved && saved.timestamp && (Date.now() - saved.timestamp < 15 * 60 * 1000);
        if (saved && (saved.hotelId === id || !saved.hotelId) && isRecent) {
          if (saved.bookingData) {
            setBookingData(prev => {
              const now = new Date();
              const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
              // Keep fresh future search dates if already selected
              const preserveIn = (prev.checkIn && prev.checkIn > todayStr) ? prev.checkIn : saved.bookingData.checkIn;
              const preserveOut = (prev.checkOut && preserveIn && prev.checkOut > preserveIn) ? prev.checkOut : saved.bookingData.checkOut;
              return {
                ...prev,
                ...saved.bookingData,
                checkIn: preserveIn,
                checkOut: preserveOut,
                guestFirstName: session?.user ? ((session.user.name || '').split(' ')[0] || prev.guestFirstName) : (saved.bookingData.guestFirstName || prev.guestFirstName),
                guestLastName: session?.user ? ((session.user.name || '').split(' ').slice(1).join(' ') || prev.guestLastName) : (saved.bookingData.guestLastName || prev.guestLastName),
                guestEmail: session?.user?.email || saved.bookingData.guestEmail || prev.guestEmail,
                guestPhone: (session?.user as any)?.phone || saved.bookingData.guestPhone || prev.guestPhone,
              };
            });
          }
          if (saved.occupancy) setOccupancy(saved.occupancy);
          if (saved.selectedRoom) setSelectedRoom(saved.selectedRoom);
          if (saved.selectedRoomsList && saved.selectedRoomsList.length > 0) {
            const restoredMap: Record<string, number> = {};
            saved.selectedRoomsList.forEach((item: any) => {
              if (item.room?._id) restoredMap[item.room._id] = item.quantity || 1;
            });
            if (Object.keys(restoredMap).length > 0) setSelectedRoomsMap(restoredMap);
          }
          setBookingStep(1);
          localStorage.removeItem('staybuddy_pending_checkout');
          sessionStorage.removeItem('staybuddy_pending_checkout');
        } else if (raw && !isRecent) {
          // Prune stale pending checkout from previous days
          localStorage.removeItem('staybuddy_pending_checkout');
          sessionStorage.removeItem('staybuddy_pending_checkout');
        }
      } else if (typeof window !== 'undefined' && window.location.hash === '#review') {
        setBookingStep(1);
      }
    } catch (e) {
      console.error('Failed to restore pending checkout:', e);
    }
  }, [id, session]);

  // Handle direct guest pay share link (e.g. ?step=1&action=pay&roomId=...)
  useEffect(() => {
    if (rooms.length === 0) return;
    const stepParam = searchParams.get("step");
    const actionParam = searchParams.get("action");
    const roomIdParam = searchParams.get("roomId");

    if ((stepParam === "1" || actionParam === "pay") && roomIdParam) {
      const match = rooms.find((r: any) => r._id === roomIdParam || r.id === roomIdParam);
      if (match) {
        setSelectedRoom(match);
        const occ = searchParams.get("occupancy");
        if (occ === "single" || occ === "double" || occ === "triple") {
          setOccupancy(occ);
        }

        const multiRoomsRaw = searchParams.get("multiRooms");
        if (multiRoomsRaw) {
          try {
            const parsedMap = JSON.parse(decodeURIComponent(multiRoomsRaw));
            if (parsedMap && typeof parsedMap === 'object') {
              setSelectedRoomsMap(parsedMap);
            }
          } catch (_) {}
        }

        const fName = searchParams.get("firstName");
        const lName = searchParams.get("lastName");
        const pEmail = searchParams.get("email");
        const pPhone = searchParams.get("phone");
        if (fName || lName || pEmail || pPhone) {
          setBookingData(prev => ({
            ...prev,
            guestFirstName: fName || prev.guestFirstName,
            guestLastName: lName || prev.guestLastName,
            guestEmail: pEmail || prev.guestEmail,
            guestPhone: pPhone || prev.guestPhone,
          }));
        }

        const couponParam = searchParams.get("coupon");
        if (couponParam) {
          applyCouponCode(couponParam);
        }

        setBookingStep(1);

        setTimeout(() => {
          const el = document.getElementById("review-section") || document.querySelector(".price-breakup-card");
          if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
        }, 350);
      }
    }
  }, [rooms, searchParams]);

  const handlePhoneUpdate = (newPhone: string) => {
    setBookingData((p) => ({ ...p, guestPhone: newPhone }));
    const userEmail = (bookingData.guestEmail || session?.user?.email || "").trim().toLowerCase();
    if (userEmail && newPhone.trim().length >= 10) {
      try {
        localStorage.setItem(`staybuddy_phone_${userEmail}`, newPhone.trim());
      } catch (e) {}
      fetch("/api/user/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: userEmail, phone: newPhone.trim() }),
      }).catch(() => {});
    }
  };

  // Check for claimed coupon from homepage or query params
  useEffect(() => {
    if (typeof window !== "undefined") {
      const urlCoupon = searchParams.get("coupon");
      const savedCoupon = localStorage.getItem("staybuddy_coupon") || localStorage.getItem("staybuddy_claimed_coupon");
      const targetCoupon = (urlCoupon || savedCoupon || "").trim().toUpperCase();
      if (targetCoupon) {
        setCouponCodeInput(targetCoupon);
      }
    }
  }, [searchParams]);

  const applyCouponCode = async (codeToApply?: string) => {
    const code = (codeToApply || couponCodeInput || "").trim().toUpperCase();
    if (!code) {
      setCouponError("Please enter a coupon code");
      return;
    }
    setCouponLoading(true);
    setCouponError("");
    setCouponSuccess("");

    try {
      const userEmail = (bookingData.guestEmail || session?.user?.email || "").trim().toLowerCase();
      const basePrice = currentPricing.basePricePerNight;
      const res = await fetch("/api/coupons/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code,
          email: userEmail,
          basePrice,
        }),
      });
      const data = await res.json();
      if (data.valid) {
        setAppliedCoupon(data.code);
        setCouponDiscount(Number(data.discountAmount) || 150);
        setCouponSuccess(data.message || `🎉 Flat ₹150 Off Discount Applied!`);
        try {
          localStorage.setItem("staybuddy_claimed_coupon", data.code);
          localStorage.setItem("staybuddy_coupon", data.code);
        } catch (e) {}
      } else {
        setAppliedCoupon("");
        setCouponDiscount(0);
        setCouponError(data.error || "Invalid coupon code");
      }
    } catch (e) {
      setCouponError("Failed to validate coupon");
    } finally {
      setCouponLoading(false);
    }
  };

  const removeCoupon = () => {
    setAppliedCoupon("");
    setCouponDiscount(0);
    setCouponCodeInput("");
    setCouponSuccess("");
    setCouponError("");
    try {
      localStorage.removeItem("staybuddy_claimed_coupon");
      localStorage.removeItem("staybuddy_coupon");
    } catch (e) {}
  };

  // Auto-apply FIRST150 when user enters review step if coupon was claimed
  useEffect(() => {
    if (bookingStep === 1 && !appliedCoupon) {
      const urlCoupon = searchParams.get("coupon");
      const savedCoupon = typeof window !== 'undefined' ? (localStorage.getItem("staybuddy_coupon") || localStorage.getItem("staybuddy_claimed_coupon")) : null;
      const target = (urlCoupon || savedCoupon || couponCodeInput || "").trim().toUpperCase();
      if (target === "FIRST150" || target === "FIRST5" || target === "STAYBUDDY150" || target === "STAYBUDDY5") {
        applyCouponCode(target);
      }
    }
  }, [bookingStep, searchParams]);

  async function fetchHotelData(cIn?: string, cOut?: string) {
    try {
      const inDate = cIn !== undefined ? cIn : bookingData.checkIn;
      const outDate = cOut !== undefined ? cOut : bookingData.checkOut;
      const query = (inDate && outDate) 
        ? `?checkIn=${encodeURIComponent(inDate)}&checkOut=${encodeURIComponent(outDate)}` 
        : '';
      const hotelId = Array.isArray(id) ? id[0] : id;
      if (!hotelId) return;
      const res = await fetch(`/api/hotels/${encodeURIComponent(hotelId)}${query}`, { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data?.hotel) {
        setHotel(data.hotel);
        try {
          const raw = localStorage.getItem('staybuddy_recent_searches');
          const list = raw ? JSON.parse(raw) : [];
          const h = data.hotel;
          const filtered = Array.isArray(list) ? list.filter((x: any) => x.id !== h._id && x.name?.toLowerCase() !== h.name?.toLowerCase()) : [];
          filtered.unshift({
            type: 'hotel',
            id: h._id,
            name: h.name,
            city: h.city || '',
            subtitle: `${h.city || 'India'} • ${h.starRating ? `${h.starRating}★ Hotel` : 'Verified Stay'}`,
            image: h.images?.[0] || '',
            price: h.startingPrice || h.price || 0,
            timestamp: Date.now(),
          });
          localStorage.setItem('staybuddy_recent_searches', JSON.stringify(filtered.slice(0, 10)));
        } catch (_) {}
      } else if (query) {
        // Fallback retry without date query parameters if dates were constrained
        const retryRes = await fetch(`/api/hotels/${encodeURIComponent(hotelId)}`, { cache: 'no-store' });
        if (retryRes.ok) {
          const retryData = await retryRes.json();
          if (retryData?.hotel) {
            setHotel(retryData.hotel);
            data.rooms = retryData.rooms || data.rooms || [];
            data.reviews = retryData.reviews || data.reviews || [];
          }
        }
      }
      const incomingRooms = data.rooms || [];
      const seenIds = new Set<string>();
      const uniqueIncomingRooms = incomingRooms.map((r: any, idx: number) => {
        let uid = r._id || r.id;
        if (!uid || seenIds.has(uid)) {
          uid = `${r._id || r.id || 'room'}_${r.ratePlan || 'plan'}_${idx}`;
        }
        seenIds.add(uid);
        return { ...r, _id: uid, id: uid };
      });
      // Always sort rooms by price ascending for active occupancy (lowest occupancy rate / cheapest room first)
      const sortedRooms = [...uniqueIncomingRooms].sort((a: any, b: any) => {
        const pA = getRoomPriceForOccupancy(a, bookingData.adults) || a.priceSingle || a.priceDouble || a.price || 999999;
        const pB = getRoomPriceForOccupancy(b, bookingData.adults) || b.priceSingle || b.priceDouble || b.price || 999999;
        return Number(pA) - Number(pB);
      });
      setRooms(sortedRooms);
      setReviews(data.reviews || []);
      // Customer must choose: do not auto-select any room on load or occupancy change!
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }

  const allPhotos = useMemo(() => {
    const list: Array<{ url: string; label: string }> = [
      ...(Array.isArray(hotel?.images) ? hotel.images.map((url: string) => ({ url, label: 'Hotel & Exterior' })) : []),
      ...rooms.flatMap((r: any) => 
        Array.isArray(r.images) 
          ? r.images.map((url: string) => ({ url, label: r.type || 'Room' }))
          : []
      )
    ].filter((p: any) => typeof p.url === 'string' && p.url.trim().length > 0);

    const map = new Map<string, { url: string; label: string }>();
    list.forEach(p => {
      if (!map.has(p.url)) map.set(p.url, p);
    });
    return Array.from(map.values());
  }, [hotel?.images, rooms]);

  const roomPhotos = useMemo(() => {
    return allPhotos.filter(p => p.label && p.label !== 'Hotel & Exterior' && p.label !== 'Property Hero Photo' && p.label !== 'Hotel Photo');
  }, [allPhotos]);

  const propertyPhotos = useMemo(() => {
    return allPhotos.filter(p => !p.label || p.label === 'Hotel & Exterior' || p.label === 'Property Hero Photo' || p.label === 'Hotel Photo');
  }, [allPhotos]);

  // Filter & sort rooms based on requested occupancy per room
  const sortedRoomsList = useMemo(() => {
    let list = [...rooms];
    const occPerRoom = Math.ceil(bookingData.adults / Math.max(1, bookingData.rooms));

    // STRICT USER REQUIREMENT:
    // If user chooses 3 occupancy in adults, show ONLY rooms that offer 3 occupancy!
    // Do NOT list double occupancy rooms! Show ONLY 3 occupancy rooms when 3 is selected!
    if (occPerRoom === 3) {
      list = list.filter((r: any) => isTripleOccupancyAvailable(r) || getRoomMaxOccupancy(r) >= 3);
    } else if (bookingData.rooms === 1 && bookingData.adults === 2) {
      // For 2 adults in 1 room, do not list single-only rooms that cannot accommodate 2 adults
      list = list.filter((r: any) => isDoubleOccupancyAvailable(r) || isTripleOccupancyAvailable(r));
    }

    return list.sort((a: any, b: any) => {
      const pA = getRoomPriceForOccupancy(a, bookingData.adults) || a.priceSingle || a.priceDouble || a.price || 999999;
      const pB = getRoomPriceForOccupancy(b, bookingData.adults) || b.priceSingle || b.priceDouble || b.price || 999999;
      return Number(pA) - Number(pB);
    });
  }, [rooms, bookingData.adults, bookingData.rooms]);

  // When occupancy changes or rooms update: if current selected room is invalid for the occupancy, reset it.
  // Never auto-select: our job is only to show the rooms, customer explicitly chooses their preferred room!
  useEffect(() => {
    if (selectedRoom) {
      const isCurrentValid = sortedRoomsList.some((r) => r._id === selectedRoom._id) &&
        isOccupancySupportedForRoom(selectedRoom, bookingData.adults);
      if (!isCurrentValid) {
        setSelectedRoom(null);
        setSelectedRoomsMap({});
      }
    }
  }, [sortedRoomsList, bookingData.adults, bookingData.rooms]);

  // Clean description removing any raw bullet distances (distances are rendered in their own dedicated visual card)
  const cleanDescription = useMemo(() => {
    if (!hotel?.description) {
      return "Experience a wonderful stay at our property, offering premium amenities and excellent service. Perfectly located for both business and leisure travelers.";
    }
    const lines = hotel.description.split('\n');
    const filtered = lines.filter((l: string) => {
      const trimmed = l.trim();
      if (trimmed.startsWith('•') && (trimmed.includes('km from') || trimmed.includes('Railway') || trimmed.includes('Airport') || trimmed.includes('Bus Station') || trimmed.includes('Metro'))) {
        return false;
      }
      return true;
    });
    const cleaned = filtered.join('\n')
      .replace(/Strategically positioned for effortless transit[^\.\n]*\./gi, '')
      .replace(/The property enjoys prime connectivity to central transit networks[^\.\n]*\./gi, '')
      .trim();
    return cleaned || hotel.description;
  }, [hotel?.description]);

  // Dedicated Nearby Transit & Key Landmarks Distances
  const transitPoints = useMemo<TransitItem[]>(() => {
    return hotel ? getTransitDistancesForHotel(hotel) : [];
  }, [hotel]);

  const activePhotosList = useMemo(() => {
    return (customGalleryPhotos && customGalleryPhotos.length > 0) ? customGalleryPhotos : allPhotos;
  }, [customGalleryPhotos, allPhotos]);

  const displayedGalleryPhotos = useMemo(() => {
    if (customGalleryPhotos && customGalleryPhotos.length > 0) return customGalleryPhotos;
    if (galleryCategoryFilter === 'rooms') return roomPhotos;
    if (galleryCategoryFilter === 'property') return propertyPhotos;
    return allPhotos;
  }, [customGalleryPhotos, galleryCategoryFilter, allPhotos, roomPhotos, propertyPhotos]);

  const openPhotoViewer = (index: number = 0, customList?: Array<{ url: string; label: string }>, mode: 'grid' | 'single' = 'grid') => {
    const list = customList && customList.length > 0 ? customList : allPhotos;
    if (list.length === 0) return;
    setCustomGalleryPhotos(customList || null);
    setGalleryActiveIndex(Math.max(0, Math.min(index, list.length - 1)));
    setGalleryViewMode(mode);
    setShowGalleryModal(true);
  };

  const closePhotoViewer = () => {
    setShowGalleryModal(false);
    setCustomGalleryPhotos(null);
  };

  // Lock body scroll when photo modal or room details is open
  useEffect(() => {
    if (showGalleryModal || roomDetailsModal) {
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = prevOverflow;
      };
    }
  }, [showGalleryModal, roomDetailsModal]);

  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const [touchEndX, setTouchEndX] = useState<number | null>(null);

  const handleTouchStart = (e: React.TouchEvent) => {
    setTouchStartX(e.targetTouches[0].clientX);
    setTouchEndX(null);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    setTouchEndX(e.targetTouches[0].clientX);
  };

  const handleTouchEnd = () => {
    if (!touchStartX || !touchEndX) return;
    const distance = touchStartX - touchEndX;
    const minSwipeDistance = 45;
    if (distance > minSwipeDistance) {
      // Swiped left -> next photo
      setGalleryActiveIndex((prev) => (prev + 1) % (activePhotosList.length || 1));
    } else if (distance < -minSwipeDistance) {
      // Swiped right -> previous photo
      setGalleryActiveIndex((prev) => (prev - 1 + activePhotosList.length) % (activePhotosList.length || 1));
    }
    setTouchStartX(null);
    setTouchEndX(null);
  };

  useEffect(() => {
    if (!showGalleryModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closePhotoViewer();
      if (e.key === "ArrowRight") {
        setGalleryActiveIndex((prev) => (prev + 1) % (activePhotosList.length || 1));
      }
      if (e.key === "ArrowLeft") {
        setGalleryActiveIndex((prev) => (prev - 1 + activePhotosList.length) % (activePhotosList.length || 1));
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showGalleryModal, activePhotosList.length]);

  useEffect(() => {
    if (!showGalleryModal || !isAutoPlaying || activePhotosList.length <= 1) return;
    const timer = setInterval(() => {
      setGalleryActiveIndex((prev) => (prev + 1) % activePhotosList.length);
    }, 3000);
    return () => clearInterval(timer);
  }, [showGalleryModal, isAutoPlaying, activePhotosList.length]);

  const totalSelectedRoomsCount = useMemo(() => {
    return Object.values(selectedRoomsMap).reduce((sum, count) => sum + (count || 0), 0);
  }, [selectedRoomsMap]);

  const selectedRoomsList = useMemo(() => {
    if (bookingData.rooms === 1) {
      if (!selectedRoom) return [];
      return [{
        room: selectedRoom,
        quantity: 1,
        pricePerNight: getRoomPriceForOccupancy(selectedRoom, bookingData.adults),
      }];
    }
    return rooms
      .filter((r) => (selectedRoomsMap[r._id] || 0) > 0)
      .map((r) => ({
        room: r,
        quantity: selectedRoomsMap[r._id] || 0,
        pricePerNight: getRoomPriceForOccupancy(
          r,
          Math.min(3, Math.max(1, Math.round(bookingData.adults / Math.max(1, bookingData.rooms))))
        ),
      }));
  }, [rooms, selectedRoomsMap, bookingData.adults, bookingData.rooms, selectedRoom]);

  // Enforce single room constraint or cap total rooms
  useEffect(() => {
    if (bookingData.rooms === 1) {
      if (selectedRoom) {
        setSelectedRoomsMap({ [selectedRoom._id]: 1 });
      }
      return;
    }
    setSelectedRoomsMap((prev) => {
      const total = Object.values(prev).reduce((a, b) => a + (b || 0), 0);
      if (total <= bookingData.rooms) return prev;
      const next: Record<string, number> = {};
      let remaining = bookingData.rooms;
      for (const [rId, qty] of Object.entries(prev)) {
        if (remaining <= 0) break;
        const keep = Math.min(qty, remaining);
        if (keep > 0) next[rId] = keep;
        remaining -= keep;
      }
      return next;
    });
  }, [bookingData.rooms, selectedRoom]);

  const handleAddRoom = (room: any) => {
    if (!room) return;
    if (bookingData.rooms === 1 && !isOccupancySupportedForRoom(room, bookingData.adults)) {
      const occType = bookingData.adults === 3 ? 'triple' : bookingData.adults === 2 ? 'double' : 'single';
      showTripleNotification(room.type, undefined, occType);
      return;
    }
    if (bookingData.rooms === 1) {
      setSelectedRoomsMap({ [room._id]: 1 });
      setSelectedRoom(room);
      return;
    }

    if (totalSelectedRoomsCount >= bookingData.rooms) return;

    setSelectedRoomsMap((prev) => ({
      ...prev,
      [room._id]: (prev[room._id] || 0) + 1,
    }));
    if (!selectedRoom) setSelectedRoom(room);
  };

  const handleRemoveRoom = (room: any) => {
    if (!room) return;
    setSelectedRoomsMap((prev) => {
      const cur = prev[room._id] || 0;
      if (cur <= 1) {
        const next = { ...prev };
        delete next[room._id];
        return next;
      }
      return { ...prev, [room._id]: cur - 1 };
    });
  };

  const handleSelectAllOfRoom = (room: any) => {
    if (!room) return;
    if (bookingData.rooms === 1 && !isOccupancySupportedForRoom(room, bookingData.adults)) {
      const occType = bookingData.adults === 3 ? 'triple' : bookingData.adults === 2 ? 'double' : 'single';
      showTripleNotification(room.type, undefined, occType);
      return;
    }
    setSelectedRoomsMap({ [room._id]: bookingData.rooms });
    setSelectedRoom(room);
  };

  const getRoomPrice = (room: any) => {
    if (!room) return 0;
    const occPerRoom = Math.min(3, Math.max(1, Math.round(bookingData.adults / Math.max(1, bookingData.rooms))));
    return getRoomPriceForOccupancy(room, occPerRoom);
  };

  const savePendingBookingState = () => {
    try {
      const state = {
        hotelId: id,
        selectedRoomId: selectedRoom?.id || selectedRoom?._id,
        selectedRoom,
        selectedRoomsList,
        bookingData,
        occupancy,
        step: 1,
        timestamp: Date.now()
      };
      localStorage.setItem('staybuddy_pending_checkout', JSON.stringify(state));
      sessionStorage.setItem('staybuddy_pending_checkout', JSON.stringify(state));
    } catch (e) {
      console.error('Error saving pending checkout:', e);
    }
  };

  const handleQuickGoogleSignIn = () => {
    savePendingBookingState();
    const returnUrl = window.location.pathname + window.location.search + (window.location.hash || '#review');
    signIn('google', { callbackUrl: returnUrl });
  };

  async function handleBooking() {
    if (!session) {
      savePendingBookingState();
      const returnUrl = window.location.pathname + window.location.search + (window.location.hash || '#review');
      router.push(`/login?callbackUrl=${encodeURIComponent(returnUrl)}`);
      return;
    }
    setAttemptedCheckout(true);
    setBookingError("");
    setBookingLoading(true);

    const nights = Math.ceil(
      (new Date(bookingData.checkOut).getTime() -
        new Date(bookingData.checkIn).getTime()) /
        86400000,
    );
    if (nights < 1) {
      setBookingError("Check-out must be after check-in");
      setBookingLoading(false);
      return;
    }

    if (
      !bookingData.guestFirstName ||
      !bookingData.guestLastName ||
      !bookingData.guestEmail ||
      !bookingData.guestPhone
    ) {
      setBookingError(
        "Please fill in all required Guest Details (First Name, Last Name, Email, and Mobile Number).",
      );
      setBookingLoading(false);
      return;
    }

    // Persist contact number and email for this user/email so it is never asked again
    const userEmail = (bookingData.guestEmail || session?.user?.email || "").trim().toLowerCase();
    if (userEmail) {
      try {
        localStorage.setItem("staybuddy_guest_email", userEmail);
        if (bookingData.guestPhone) {
          localStorage.setItem(`staybuddy_phone_${userEmail}`, bookingData.guestPhone.trim());
        }
      } catch (e) {}
      if (bookingData.guestPhone) {
        fetch("/api/user/profile", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: userEmail, phone: bookingData.guestPhone.trim() }),
        }).catch(() => {});
      }
    }

    const calculatedPricing = selectedRoomsList.length > 0
      ? calculateMultiRoomPricing(selectedRoomsList, bookingData.adults, nights)
      : calculateBookingPricing(
          selectedRoom,
          bookingData.adults,
          bookingData.rooms,
          nights
        );

    if (!calculatedPricing.canBook) {
      setBookingError(
        calculatedPricing.validationError ||
        "The selected room configuration cannot accommodate the requested number of guests. Please adjust your room selection."
      );
      setBookingLoading(false);
      return;
    }

    const primaryRoom = selectedRoomsList[0]?.room || selectedRoom;
    const selectedRoomsPayload = selectedRoomsList.length > 0
      ? selectedRoomsList.map((sr) => ({
          roomId: sr.room._id,
          roomType: sr.room.type,
          quantity: sr.quantity,
        }))
      : [{
          roomId: primaryRoom?._id,
          roomType: primaryRoom?.type,
          quantity: bookingData.rooms,
        }];

    const effectiveAdults = bookingData.rooms === 1
      ? (occupancy === 'single' ? 1 : (occupancy === 'triple' ? 3 : Math.max(1, bookingData.adults)))
      : Math.max(1, bookingData.adults);
    const effectiveOccupancy = effectiveAdults === 1 ? 'single' : (effectiveAdults === 3 ? 'triple' : 'double');

    const res = await fetch("/api/bookings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customerId: (session.user as any).id,
        hotelId: id,
        roomId: primaryRoom._id,
        rooms: bookingData.rooms,
        adults: effectiveAdults,
        guests: effectiveAdults + (bookingData.children || 0),
        occupancy: effectiveOccupancy,
        selectedRooms: selectedRoomsPayload,
        roomBreakdowns: calculatedPricing.roomBreakdowns,
        occupancySummary: calculatedPricing.summaryText,
        checkIn: bookingData.checkIn,
        checkOut: bookingData.checkOut,
        guestName: `${bookingData.guestFirstName} ${bookingData.guestLastName}`.trim(),
        guestEmail: bookingData.guestEmail,
        guestPhone: bookingData.guestPhone,
        specialRequests: bookingData.specialRequests,
        status: 'pending',
        paymentStatus: 'pending',
        gstRegistrationNo: (bookingData as any).gstRegistrationNo,
        gstCompanyName: (bookingData as any).gstCompanyName,
        gstCompanyAddress: (bookingData as any).gstCompanyAddress,
        couponCode: appliedCoupon || null,
        referralCode: typeof window !== 'undefined'
          ? (localStorage.getItem('staybuddy_ref') || document.cookie.split('; ').find(r => r.startsWith('staybuddy_ref='))?.split('=')[1] || '')
          : '',
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      setBookingError(data.error || "Booking failed");
      setBookingLoading(false);
      return;
    }

    const orderRes = await fetch("/api/payments/create-order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bookingId: data.booking._id }),
    });
    
    const orderData = await orderRes.json();
    if (!orderRes.ok) {
      setBookingError(orderData.error || "Failed to initiate payment");
      setBookingLoading(false);
      return;
    }

    const actualOrder = orderData.order || orderData;

    const hotelIdDisplay = orderData.hotelId || hotel.hotelId || hotel._id?.slice(-8) || hotel._id;
    const bookingCode = orderData.bookingCode || data.booking?.bookingId || data.booking?._id;
    const formattedAmount = orderData.formattedAmount || `₹${Math.round(actualOrder.amount / 100).toLocaleString('en-IN')}`;
    const auditDescription = orderData.auditDescription || `Hotel ID: ${hotelIdDisplay} | Booking: ${bookingCode} | ${formattedAmount}`;

    const options = {
      key: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || 'rzp_live_Tjoj98t74vGXMx', 
      amount: actualOrder.amount,
      currency: "INR",
      name: "StayBuddy",
      description: auditDescription,
      order_id: actualOrder.id,
      notes: orderData.notes || {
        "Hotel ID": String(hotelIdDisplay),
        "Booking ID": String(bookingCode),
        "Amount": formattedAmount,
        "Hotel Name": String(hotel.name || '').slice(0, 50),
        "Audit Note": auditDescription,
        bookingId: String(data.booking._id),
        hotelId: String(hotel._id)
      },
      handler: async function (response: any) {
        const verifyRes = await fetch('/api/payments/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            razorpay_order_id: response.razorpay_order_id || actualOrder.id,
            razorpay_payment_id: response.razorpay_payment_id,
            razorpay_signature: response.razorpay_signature || '',
            bookingId: data.booking._id
          })
        });
        const verifyData = await verifyRes.json();
        if(verifyRes.ok) {
           setConfirmedBookingId(data.booking._id);
           setBookingStep(2);
        } else {
           setBookingError(verifyData.error || "Payment verification failed");
        }
        setBookingLoading(false);
      },
      prefill: {
        name: `${bookingData.guestFirstName} ${bookingData.guestLastName}`.trim(),
        email: bookingData.guestEmail,
        contact: bookingData.guestPhone
      },
      modal: {
        ondismiss: async function () {
          // If customer paid on PhonePe/UPI and pressed back or closed modal,
          // immediately recheck with Razorpay API in the background!
          try {
            const recheckRes = await fetch('/api/payments/recheck', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ bookingId: data.booking._id })
            });
            const recheckData = await recheckRes.json();
            if (recheckData.verified) {
              setConfirmedBookingId(data.booking._id);
              setBookingStep(2);
              return;
            }
          } catch (e) {
            console.warn('Auto-recheck on modal dismiss:', e);
          }
          setBookingLoading(false);
        }
      },
      theme: { color: "#2563eb" }
    };

    const rzp = new (window as any).Razorpay(options);
    rzp.on('payment.failed', function (response: any){
      setBookingError(response.error.description);
      setBookingLoading(false);
    });
    rzp.open();
  }



  useEffect(() => {
    const handlePopState = () => {
      if (window.location.hash !== "#review") {
        setBookingStep(0);
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const openReview = (room?: any) => {
    if (hotel?.isBlockedForSelectedDates) {
      alert(hotel.blockReason || "This property is blocked/unavailable for the selected dates. Please choose different dates.");
      return;
    }
    const targetRoom = room || selectedRoomsList[0]?.room || selectedRoom || (rooms && rooms.length > 0 ? rooms[0] : null);
    if (!targetRoom) {
      const roomSection = document.getElementById("rooms-section");
      if (roomSection) roomSection.scrollIntoView({ behavior: "smooth" });
      return;
    }

    // CRITICAL: Synchronize dates with search segment before opening review
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    let effectiveIn = bookingData.checkIn;
    let effectiveOut = bookingData.checkOut;
    if (typeof window !== "undefined") {
      try {
        const sp = new URLSearchParams(window.location.search);
        const urlIn = sp.get("checkIn");
        const urlOut = sp.get("checkOut");
        if (urlIn && urlIn >= todayStr && urlOut && urlOut > urlIn) {
          effectiveIn = urlIn;
          effectiveOut = urlOut;
        } else {
          const rawLast = localStorage.getItem("staybuddy_last_search");
          if (rawLast) {
            const ls = JSON.parse(rawLast);
            if (ls.checkIn && ls.checkIn >= todayStr && ls.checkOut && ls.checkOut > ls.checkIn) {
              effectiveIn = ls.checkIn;
              effectiveOut = ls.checkOut;
            }
          }
        }
      } catch (_) {}
    }
    if (effectiveIn !== bookingData.checkIn || effectiveOut !== bookingData.checkOut) {
      setBookingData(p => ({ ...p, checkIn: effectiveIn, checkOut: effectiveOut }));
      bookingData.checkIn = effectiveIn;
      bookingData.checkOut = effectiveOut;
    }
    if (targetRoom && targetRoom.availableRooms !== undefined && targetRoom.availableRooms <= 0) {
      alert("No rooms are available for the selected dates. Please choose different dates.");
      return;
    }
    // Strict Occupancy Validation: Client can only book occupancies configured by the partner
    if (bookingData.rooms === 1 && !isOccupancySupportedForRoom(targetRoom, bookingData.adults)) {
      const occType = bookingData.adults === 3 ? 'triple' : bookingData.adults === 2 ? 'double' : 'single';
      showTripleNotification(targetRoom?.type, undefined, occType);
      const roomSection = document.getElementById("rooms-section");
      if (roomSection) roomSection.scrollIntoView({ behavior: "smooth" });
      return;
    }
    if (!bookingData.checkIn || !bookingData.checkOut) {
      const bar = document.getElementById("availability-bar");
      if (bar) {
        bar.scrollIntoView({ behavior: "smooth", block: "center" });
        setTimeout(() => setShowDatePicker(true), 500);
      }
      return;
    }
    const effectiveRoom = room || targetRoom;
    if (bookingData.rooms === 1 && effectiveRoom) {
      setSelectedRoomsMap({ [effectiveRoom._id]: 1 });
      setSelectedRoom(effectiveRoom);
      if (isTripleOccupancyAvailable(effectiveRoom) && !isDoubleOccupancyAvailable(effectiveRoom)) {
        setOccupancy("triple");
        setBookingData((p) => ({ ...p, adults: 3, rooms: 1 }));
        updateUrlParams({ adults: 3, rooms: 1 });
      } else if (isSingleOccupancyAvailable(effectiveRoom) && !isDoubleOccupancyAvailable(effectiveRoom)) {
        setOccupancy("single");
        setBookingData((p) => ({ ...p, adults: 1, rooms: 1 }));
        updateUrlParams({ adults: 1, rooms: 1 });
      }
    } else if (room && totalSelectedRoomsCount === 0) {
      setSelectedRoomsMap({ [room._id]: bookingData.rooms });
      setSelectedRoom(room);
    }
    if (bookingData.rooms > 1 && totalSelectedRoomsCount < bookingData.rooms && !room) {
      const roomSection = document.getElementById("rooms-section");
      if (roomSection) roomSection.scrollIntoView({ behavior: "smooth" });
      return;
    }
    const userEmail = (bookingData.guestEmail || session?.user?.email || "").trim().toLowerCase();
    if (userEmail && !bookingData.guestPhone) {
      try {
        const cached = localStorage.getItem(`staybuddy_phone_${userEmail}`);
        if (cached) {
          setBookingData((p) => ({ ...p, guestPhone: cached }));
        }
      } catch (e) {}
    }
    if (bookingData.rooms === 1) {
      setOccupancy(bookingData.adults === 1 ? "single" : bookingData.adults === 3 ? "triple" : "double");
    }
    setBookingStep(1);
    setTimeout(() => window.scrollTo(0, 0), 10);
    try {
      if (window.location.hash !== "#review") {
        window.history.pushState(
          { ...(window.history.state || {}), staybuddyReview: true },
          "",
          window.location.pathname + window.location.search + "#review",
        );
      }
    } catch (e) {}
  };

  const closeReview = () => {
    setBookingStep(0);
    try {
      if (window.location.hash === "#review") {
        window.history.replaceState(
          window.history.state,
          "",
          window.location.pathname + window.location.search,
        );
      }
    } catch (e) {}
  };

  const today = new Date().toISOString().split("T")[0];
  const nights = useMemo(() => {
    if (bookingData.checkIn && bookingData.checkOut) {
      const pIn = bookingData.checkIn.split('-').map(Number);
      const pOut = bookingData.checkOut.split('-').map(Number);
      if (pIn.length === 3 && pOut.length === 3) {
        const dIn = new Date(pIn[0], pIn[1] - 1, pIn[2]);
        const dOut = new Date(pOut[0], pOut[1] - 1, pOut[2]);
        const diffDays = Math.round((dOut.getTime() - dIn.getTime()) / 86400000);
        return Math.max(1, diffDays);
      }
      return Math.max(
        1,
        Math.ceil(
          (new Date(bookingData.checkOut).getTime() -
            new Date(bookingData.checkIn).getTime()) /
            86400000,
        ),
      );
    }
    return 1;
  }, [bookingData.checkIn, bookingData.checkOut]);

  const currentPricing = useMemo(() => {
    if (bookingData.rooms === 1) {
      const activeRoom = selectedRoom || sortedRoomsList[0] || rooms[0];
      return calculateBookingPricing(
        activeRoom,
        bookingData.adults,
        1,
        nights
      );
    }
    if (selectedRoomsList.length > 0) {
      return calculateMultiRoomPricing(
        selectedRoomsList,
        bookingData.adults,
        nights
      );
    }
    return calculateBookingPricing(
      selectedRoom,
      bookingData.adults,
      bookingData.rooms,
      nights
    );
  }, [selectedRoomsList, selectedRoom, sortedRoomsList, rooms, bookingData.adults, bookingData.rooms, nights]);

  // Sync wishlist status
  useEffect(() => {
    if (session && id) {
      fetch("/api/wishlist")
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data && Array.isArray(data.wishlist)) {
            setIsWishlisted(
              data.wishlist.some(
                (item: any) => (item._id || item.id || item) === id
              )
            );
          }
        })
        .catch(() => {});
    }
  }, [session, id]);

  const handleToggleWishlist = async (e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (!session) {
      alert("Please login to save this hotel to your wishlist.");
      return;
    }
    setWishlistLoading(true);
    const nextStatus = !isWishlisted;
    setIsWishlisted(nextStatus);
    try {
      const res = await fetch("/api/wishlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          hotelId: id,
          action: nextStatus ? "add" : "remove",
        }),
      });
      if (!res.ok) throw new Error("Failed to update wishlist");
    } catch (err) {
      console.error("Wishlist error:", err);
      setIsWishlisted(!nextStatus);
    } finally {
      setWishlistLoading(false);
    }
  };

  const lowestRoomPrice = useMemo(() => {
    if (rooms && rooms.length > 0) {
      const prices = rooms
        .map((r) => r.priceDouble || r.priceSingle || r.basePrice || 0)
        .filter((p) => p > 0);
      if (prices.length > 0) return Math.min(...prices);
    }
    return Number(hotel?.startingPrice) || 2499;
  }, [rooms, hotel]);

  const bottomBarPrice = useMemo(() => {
    if (bookingStep === 1) {
      const rawTotal = currentPricing.totalAmount || lowestRoomPrice * nights;
      return Math.max(0, rawTotal - couponDiscount);
    }
    if (bookingData.rooms === 1) {
      return currentPricing.basePricePerNight || lowestRoomPrice;
    }
    if (totalSelectedRoomsCount > 0 || selectedRoom) {
      return currentPricing.basePricePerNight || lowestRoomPrice;
    }
    return lowestRoomPrice;
  }, [
    bookingStep,
    currentPricing,
    lowestRoomPrice,
    totalSelectedRoomsCount,
    selectedRoom,
    bookingData.rooms,
    nights,
    couponDiscount,
  ]);

  const bottomBarTax = useMemo(() => {
    if (bookingStep === 1) {
      return currentPricing.gstAmount || Math.round(bottomBarPrice * 0.12);
    }
    if (
      currentPricing?.gstAmount &&
      (totalSelectedRoomsCount > 0 || selectedRoom)
    ) {
      return currentPricing.gstAmount;
    }
    return Math.round(bottomBarPrice * 0.12);
  }, [
    bookingStep,
    currentPricing,
    bottomBarPrice,
    totalSelectedRoomsCount,
    selectedRoom,
  ]);

  const handleBottomBarAction = () => {
    if (bookingStep === 1) {
      handleBooking();
      return;
    }
    const hasChosenRoom = bookingData.rooms === 1 ? Boolean(selectedRoom) : (totalSelectedRoomsCount >= bookingData.rooms);
    if (!hasChosenRoom) {
      const roomsEl = document.getElementById("rooms-section");
      if (roomsEl) {
        roomsEl.scrollIntoView({ behavior: "smooth", block: "start" });
        const cards = document.querySelectorAll(".room-card-grid, .room-card");
        cards.forEach((c) => {
          c.classList.add("room-focus-pulse");
          setTimeout(() => c.classList.remove("room-focus-pulse"), 1600);
        });
      }
      return;
    }
    const displayRoom = selectedRoomsList[0]?.room || selectedRoom;
    if (bookingStep === 0 && bookingData.rooms === 1 && !isOccupancySupportedForRoom(displayRoom, bookingData.adults)) {
      const occType = bookingData.adults === 3 ? 'triple' : bookingData.adults === 2 ? 'double' : 'single';
      showTripleNotification(displayRoom?.type, undefined, occType);
      const roomsEl = document.getElementById("rooms-section");
      if (roomsEl) roomsEl.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (displayRoom) {
      openReview(displayRoom);
      return;
    }
  };

  const bottomBarButtonLabel = useMemo(() => {
    if (bookingStep === 1) {
      const payAmount = bottomBarPrice;
      return bookingLoading ? "PROCESSING..." : `PROCEED TO PAY ₹${payAmount.toLocaleString('en-IN')}`;
    }
    const hasChosenRoom = bookingData.rooms === 1 ? Boolean(selectedRoom) : (totalSelectedRoomsCount >= bookingData.rooms);
    if (!hasChosenRoom) {
      return bookingData.rooms > 1
        ? `SELECT ROOMS (${totalSelectedRoomsCount}/${bookingData.rooms})`
        : "SELECT A ROOM →";
    }
    return "CONTINUE TO BOOK →";
  }, [
    bookingStep,
    bookingLoading,
    bookingData.rooms,
    totalSelectedRoomsCount,
    selectedRoom,
    bottomBarPrice,
  ]);

  if (loading)
    return (
      <div>
        <Navbar />
        <div
          style={{
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            minHeight: "60vh",
          }}
        >
          <div className="spinner" style={{ width: 48, height: 48 }} />
        </div>
      </div>
    );

  if (!hotel)
    return (
      <div>
        <Navbar />
        <div style={{ textAlign: "center", padding: "80px 20px" }}>
          <h2>Hotel not found</h2>
          <Link
            href="/hotels"
            className="btn btn-primary"
            style={{ marginTop: 16, display: "inline-flex" }}
          >
            Browse Hotels
          </Link>
        </div>
      </div>
    );

  return (
    <div className="hotel-detail-page-container">
      <Navbar />

      <div style={{ display: bookingStep === 0 ? "block" : "none" }}>
        {/* Breadcrumb */}
        <div className="container" style={{ paddingTop: "var(--space-3)" }}>
          <div
            className="breadcrumb"
            style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}
          >
            <Link
              href="/"
              style={{ color: "var(--brand-600)", textDecoration: "none" }}
            >
              Home
            </Link>
            <span style={{ margin: "0 6px" }}>/</span>
            <Link
              href="/hotels"
              style={{ color: "var(--brand-600)", textDecoration: "none" }}
            >
              Hotels
            </Link>
            <span style={{ margin: "0 6px" }}>/</span>
            <span style={{ color: "var(--text-primary)", fontWeight: 500 }}>
              {hotel.name}
            </span>
          </div>
        </div>

        {/* NEW Top Title Bar */}
        <div
          className="container"
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            paddingTop: "var(--space-4)",
            paddingBottom: "var(--space-4)",
            flexWrap: "wrap",
            gap: 10,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            {(() => {
              const ptCfg = getPropertyTypeConfig(hotel.propertyType);
              return (
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5, background: ptCfg.badgeBg, color: ptCfg.badgeColor, padding: "4px 11px", borderRadius: "999px", fontSize: "0.78rem", fontWeight: 800 }}>
                  <span>{ptCfg.icon}</span>
                  <span>{ptCfg.label}</span>
                </span>
              );
            })()}
            <h1 style={{ fontSize: "1.8rem", fontWeight: 900, color: "#0f172a", margin: 0 }}>
              {hotel.name}
            </h1>
            {hotel.propertyType === "Resort" && hotel.resortTheme && (
              <span style={{ background: "#f0fdfa", color: "#0f766e", border: "1px solid #99f6e4", padding: "4px 10px", borderRadius: "999px", fontSize: "0.76rem", fontWeight: 700 }}>
                {hotel.resortTheme}
              </span>
            )}
            {hotel.propertyType === "Resort" && hotel.resortAcreage && (
              <span style={{ background: "#f8fafc", color: "#334155", border: "1px solid #cbd5e1", padding: "4px 10px", borderRadius: "999px", fontSize: "0.76rem", fontWeight: 700 }}>
                🌿 {hotel.resortAcreage}
              </span>
            )}
            {hotel.propertyType === "Resort" && hotel.dayOutingAvailable && (
              <span style={{ background: "#fef3c7", color: "#92400e", border: "1px solid #fde68a", padding: "4px 10px", borderRadius: "999px", fontSize: "0.76rem", fontWeight: 800 }}>
                ☀️ Day Pass Available
              </span>
            )}
            <div style={{ color: "#f59e0b", fontSize: "1rem" }}>
              {"⭐".repeat(hotel.starRating || 4)}
            </div>
            {hotel.avgRating > 0 ? (
              <div style={{ display: "flex", alignItems: "center", gap: 6, background: "var(--brand-50)", color: "var(--brand-700)", padding: "4px 10px", borderRadius: "12px", border: "1px solid var(--brand-200)", fontSize: "0.85rem", fontWeight: 700 }}>
                <span>★ {hotel.avgRating.toFixed(1)}</span>
                <span style={{ fontSize: "0.75rem", color: "var(--text-muted)", fontWeight: 500 }}>({hotel.totalReviews || reviews.length} {((hotel.totalReviews || reviews.length) === 1 ? 'review' : 'reviews')})</span>
              </div>
            ) : (
              <span style={{ fontSize: "0.75rem", color: "var(--text-muted)", background: "#f8fafc", padding: "4px 8px", borderRadius: "12px", border: "1px solid #e2e8f0", fontWeight: 600 }}>
                ⭐ New Property
              </span>
            )}
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <button
              onClick={handleToggleWishlist}
              disabled={wishlistLoading}
              style={{
                padding: "8px 16px",
                background: isWishlisted ? "#fef2f2" : "white",
                border: isWishlisted ? "1.5px solid #ef4444" : "1px solid #cbd5e1",
                borderRadius: 24,
                fontSize: "0.85rem",
                fontWeight: 700,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: 6,
                color: isWishlisted ? "#dc2626" : "#0f172a",
                transition: "all 0.2s",
              }}
              onMouseEnter={(e) =>
                (e.currentTarget.style.background = isWishlisted ? "#fee2e2" : "#f8fafc")
              }
              onMouseLeave={(e) => (e.currentTarget.style.background = isWishlisted ? "#fef2f2" : "white")}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill={isWishlisted ? "#ef4444" : "none"}
                stroke={isWishlisted ? "#ef4444" : "currentColor"}
                strokeWidth="2"
              >
                <path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z" />
              </svg>
              {isWishlisted ? "Wishlisted ❤️" : "Add to Wishlist"}
            </button>
          </div>
        </div>

        {/* Main Grid Wrapper */}
        <div
          className="container hotel-details-grid"
          style={{
            gap: 20,
            alignItems: "flex-start",
            paddingBottom: "var(--space-8)",
            width: "100%",
            maxWidth: "100%",
            boxSizing: "border-box",
          }}
        >
          {/* Left Column */}
          <div style={{ minWidth: 0, width: "100%", maxWidth: "100%", boxSizing: "border-box" }}>
            {/* Hero Images Gallery */}
            <div style={{ marginBottom: 16 }}>
              {(() => {
                const displayPhotos = Array.from(new Set([
                  ...(Array.isArray(hotel.images) ? hotel.images : []),
                  ...rooms.flatMap((r: any) => Array.isArray(r.images) ? r.images : [])
                ].filter((url: any) => typeof url === 'string' && url.trim().length > 0)));

                const currentHeroPhoto = displayPhotos[activeHeroIndex % (displayPhotos.length || 1)] || displayPhotos[0] || null;
                const photo1 = displayPhotos[1] || displayPhotos[0] || null;
                const photo2 = displayPhotos[2] || displayPhotos[1] || displayPhotos[0] || null;

                return (
                  <div
                    className="hotel-gallery-grid"
                    style={{
                      gap: "16px",
                      borderRadius: "24px",
                      overflow: "hidden",
                      height: 400,
                      position: "relative",
                    }}
                  >
                    {/* Space 1: Main Hero Photo with Click to View & Live Carousel Arrows */}
                    <div
                      style={{
                        position: "relative",
                        overflow: "hidden",
                        cursor: "pointer",
                      }}
                      onClick={() => openPhotoViewer(activeHeroIndex % (displayPhotos.length || 1))}
                    >
                      {currentHeroPhoto ? (
                        <>
                          <Image
                            src={currentHeroPhoto}
                            alt={hotel.name}
                            fill
                            sizes="(max-width: 768px) 100vw, 66vw"
                            style={{ objectFit: "cover" }}
                            unoptimized
                            priority
                          />
                          {displayPhotos.length > 1 && (
                            <>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setActiveHeroIndex((prev) => (prev - 1 + displayPhotos.length) % displayPhotos.length);
                                }}
                                style={{
                                  position: "absolute",
                                  left: 12,
                                  top: "50%",
                                  transform: "translateY(-50%)",
                                  background: "rgba(15, 23, 42, 0.75)",
                                  backdropFilter: "blur(6px)",
                                  color: "white",
                                  border: "1px solid rgba(255,255,255,0.2)",
                                  borderRadius: "50%",
                                  width: 40,
                                  height: 40,
                                  cursor: "pointer",
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  fontSize: "1.4rem",
                                  zIndex: 4,
                                  transition: "all 0.2s",
                                }}
                                title="Previous Photo"
                              >
                                ‹
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setActiveHeroIndex((prev) => (prev + 1) % displayPhotos.length);
                                }}
                                style={{
                                  position: "absolute",
                                  right: 12,
                                  top: "50%",
                                  transform: "translateY(-50%)",
                                  background: "rgba(15, 23, 42, 0.75)",
                                  backdropFilter: "blur(6px)",
                                  color: "white",
                                  border: "1px solid rgba(255,255,255,0.2)",
                                  borderRadius: "50%",
                                  width: 40,
                                  height: 40,
                                  cursor: "pointer",
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  fontSize: "1.4rem",
                                  zIndex: 4,
                                  transition: "all 0.2s",
                                }}
                                title="Next Photo"
                              >
                                ›
                              </button>
                              <div
                                style={{
                                  position: "absolute",
                                  bottom: 12,
                                  left: 12,
                                  background: "rgba(15, 23, 42, 0.75)",
                                  backdropFilter: "blur(6px)",
                                  color: "white",
                                  padding: "4px 10px",
                                  borderRadius: 20,
                                  fontSize: "0.75rem",
                                  fontWeight: 700,
                                  zIndex: 3,
                                }}
                              >
                                📷 {(activeHeroIndex % displayPhotos.length) + 1} / {displayPhotos.length}
                              </div>
                            </>
                          )}
                        </>
                      ) : (
                        <div style={{ background: "linear-gradient(135deg, #f8fafc 0%, #e2e8f0 100%)", width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 10 }}>
                          <span style={{ fontSize: "3.5rem" }}>🏨</span>
                          <span style={{ color: "#64748b", fontWeight: 700, fontSize: "0.95rem" }}>{hotel.name}</span>
                          <span style={{ color: "#94a3b8", fontSize: "0.8rem" }}>Hero Main Photo Space</span>
                        </div>
                      )}
                    </div>

                    {/* Right Column: Space 2 & 3 */}
                    <div
                      style={{
                        display: "grid",
                        gridTemplateRows: "1fr 1fr",
                        gap: "16px",
                      }}
                    >
                      {[photo1, photo2].map((imgSrc, idx) => (
                        <div
                          key={idx}
                          style={{ position: "relative", overflow: "hidden", cursor: "pointer" }}
                          onClick={() => openPhotoViewer(idx + 1)}
                        >
                          {imgSrc ? (
                            <Image
                              src={imgSrc}
                              alt={`${hotel.name} ${idx + 2}`}
                              fill
                              sizes="(max-width: 768px) 100vw, 33vw"
                              style={{ objectFit: "cover" }}
                              unoptimized
                            />
                          ) : (
                            <div style={{ background: "linear-gradient(135deg, #f8fafc 0%, #e2e8f0 100%)", width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 6 }}>
                              <span style={{ fontSize: "2rem" }}>📷</span>
                              <span style={{ color: "#94a3b8", fontSize: "0.75rem" }}>Photo Space {idx + 2}</span>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>

                    {displayPhotos.length > 0 && (
                      <button
                        type="button"
                        className="hotel-gallery-view-btn"
                        onClick={() => openPhotoViewer(0)}
                        style={{
                          position: "absolute",
                          bottom: 16,
                          right: 16,
                          background: "rgba(15, 23, 42, 0.8)",
                          backdropFilter: "blur(8px)",
                          color: "white",
                          border: "1px solid rgba(255,255,255,0.2)",
                          borderRadius: "12px",
                          padding: "8px 16px",
                          fontSize: "0.85rem",
                          fontWeight: 700,
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                          boxShadow: "0 4px 12px rgba(0,0,0,0.2)",
                          zIndex: 5,
                        }}
                      >
                        📷 View All Photos ({displayPhotos.length})
                      </button>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* Description */}
            <div className="card" style={{ marginBottom: 16 }}>
              <div className="card-header">
                <h3 style={{ fontSize: "1.15rem", fontWeight: 800 }}>About Property</h3>
              </div>
              <div className="card-body">
                <p style={{ color: "var(--text-secondary)", lineHeight: 1.6, fontSize: "0.95rem", margin: 0 }}>
                  {cleanDescription}
                </p>
              </div>
            </div>

            {/* Transit Distances Feature Card (Shown directly below Description, above Amenities) */}
            {transitPoints && transitPoints.length > 0 && (
              <div
                className="card transit-distance-card"
                style={{
                  marginBottom: 16,
                  padding: "22px 24px",
                  borderRadius: "16px",
                  border: "1.5px solid #fed7aa",
                  background: "#ffffff",
                  boxShadow: "0 4px 18px rgba(254, 215, 170, 0.16)",
                }}
              >
                <div
                  className="transit-distance-grid"
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                    gap: "22px 20px",
                  }}
                >
                  {transitPoints.map((item, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 14,
                        minWidth: 0,
                      }}
                    >
                      <div
                        className="transit-distance-icon"
                        style={{
                          width: 48,
                          height: 48,
                          minWidth: 48,
                          borderRadius: 14,
                          background: "#fff7ed",
                          border: "1px solid #ffedd5",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontSize: "1.75rem",
                          flexShrink: 0,
                        }}
                      >
                        {item.icon}
                      </div>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div
                          className="transit-distance-km"
                          style={{
                            fontSize: "1.2rem",
                            fontWeight: 800,
                            color: "#0f172a",
                            lineHeight: 1.15,
                            letterSpacing: "-0.01em",
                          }}
                        >
                          {item.distanceKm} km
                        </div>
                        <div
                          className="transit-distance-name"
                          style={{
                            fontSize: "0.9rem",
                            color: "#475569",
                            fontWeight: 600,
                            marginTop: 3,
                            lineHeight: 1.3,
                            wordBreak: "break-word",
                          }}
                        >
                          {item.name}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Amenities */}
            <div className="card" style={{ marginBottom: 16 }}>
              <div className="card-header">
                <h3 style={{ fontSize: "1.15rem", fontWeight: 800 }}>Amenities</h3>
              </div>
              <div className="card-body">
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                  {hotel.amenities?.map((amenity: string, idx: number) => (
                    <div key={idx} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span style={{ fontSize: "1.2rem" }}>{AMENITY_ICONS[amenity] || "✨"}</span>
                      <span style={{ fontSize: "0.95rem", color: "var(--text-primary)", fontWeight: 500 }}>{amenity}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* House Rules */}
            <div className="card" style={{ marginBottom: 16 }}>
              <div className="card-header">
                <h3 style={{ fontSize: "1.15rem", fontWeight: 800 }}>House Rules</h3>
              </div>
              <div className="card-body" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ display: "flex", justifyContent: "space-between", paddingBottom: 10, borderBottom: "1px solid var(--border)" }}>
                  <span style={{ fontWeight: 600, color: "var(--text-primary)", fontSize: "0.95rem" }}>Check-in</span>
                  <span style={{ color: "var(--text-secondary)", fontSize: "0.95rem" }}>From 12:00 PM</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", paddingBottom: 10, borderBottom: "1px solid var(--border)" }}>
                  <span style={{ fontWeight: 600, color: "var(--text-primary)", fontSize: "0.95rem" }}>Check-out</span>
                  <span style={{ color: "var(--text-secondary)", fontSize: "0.95rem" }}>Until 11:00 AM</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ fontWeight: 600, color: "var(--text-primary)", fontSize: "0.95rem" }}>Cancellation</span>
                  <span style={{ color: "var(--text-secondary)", fontSize: "0.95rem" }}>Free before 24 hours</span>
                </div>
              </div>
            </div>

            {/* Date & Guest Selection Bar */}
            <div
              className="card availability-selection-bar"
              id="availability-bar"
              style={{
                marginBottom: 16,
                padding: "14px 16px",
                display: "flex",
                gap: 12,
                alignItems: "center",
                background: "#f8fafc",
                border: "1px solid #e2e8f0",
              }}
            >
              <div
                style={{
                  flex: 1,
                  background: "white",
                  borderRadius: "var(--radius-md)",
                  padding: "12px 16px",
                  cursor: "pointer",
                  border: "1px solid var(--border)",
                  position: "relative",
                }}
              >
                <div
                  onClick={() => {
                    setShowDatePicker(!showDatePicker);
                    setActiveDateSelection("checkIn");
                  }}
                >
                  <div
                    style={{
                      fontSize: "0.75rem",
                      fontWeight: 700,
                      color: "var(--text-secondary)",
                      textTransform: "uppercase",
                    }}
                  >
                    Dates
                  </div>
                  <div
                    style={{
                      fontSize: "1rem",
                      fontWeight: 600,
                      color:
                        bookingData.checkIn || bookingData.checkOut
                          ? "var(--text-primary)"
                          : "var(--text-muted)",
                    }}
                  >
                    {bookingData.checkIn
                      ? formatDate(bookingData.checkIn)
                      : "Check In"}{" "}
                    -{" "}
                    {bookingData.checkOut
                      ? formatDate(bookingData.checkOut)
                      : "Check Out"}
                  </div>
                </div>

                {/* Portaled Date Picker Modal */}
                {mounted && showDatePicker && createPortal(
                  <div
                    style={{
                      position: "fixed",
                      inset: 0,
                      zIndex: 10000,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      padding: "16px",
                    }}
                  >
                    <div
                      style={{
                        position: "absolute",
                        inset: 0,
                        background: "rgba(15, 23, 42, 0.6)",
                        backdropFilter: "blur(4px)",
                        WebkitBackdropFilter: "blur(4px)",
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowDatePicker(false);
                      }}
                    />
                    <div
                      className="responsive-popup"
                      onClick={(e) => e.stopPropagation()}
                      style={{
                        position: "relative",
                        background: "#ffffff",
                        borderRadius: "24px",
                        boxShadow: "0 25px 60px -12px rgba(0, 0, 0, 0.5), 0 0 0 1px rgba(0, 0, 0, 0.08)",
                        maxWidth: "100%",
                        maxHeight: "92vh",
                        overflowY: "auto",
                        padding: "22px 24px",
                        border: "1px solid #e2e8f0",
                        animation: "slideUp 0.25s cubic-bezier(0.16, 1, 0.3, 1) forwards",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          marginBottom: 16,
                          paddingBottom: 12,
                          borderBottom: "1px solid #f1f5f9",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          <span style={{ fontSize: "1.35rem" }}>📅</span>
                          <div>
                            <div style={{ fontWeight: 800, fontSize: "1.05rem", color: "#0f172a" }}>Select Dates</div>
                            <div style={{ fontSize: "0.78rem", color: "#64748b" }}>Check-in & Check-out</div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowDatePicker(false)}
                          aria-label="Close date picker"
                          style={{
                            background: "#f1f5f9",
                            border: "none",
                            borderRadius: "50%",
                            width: 34,
                            height: 34,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            cursor: "pointer",
                            fontSize: "1rem",
                            color: "#64748b",
                            fontWeight: 700,
                            transition: "all 0.15s ease",
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.background = "#e2e8f0";
                            e.currentTarget.style.color = "#0f172a";
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.background = "#f1f5f9";
                            e.currentTarget.style.color = "#64748b";
                          }}
                        >
                          ✕
                        </button>
                      </div>

                      <DateRangePicker
                        checkIn={bookingData.checkIn}
                        checkOut={bookingData.checkOut}
                        onChange={(inDate, outDate) => {
                          setBookingData((p) => ({
                            ...p,
                            checkIn: inDate,
                            checkOut: outDate,
                          }));
                          updateUrlParams({ checkIn: inDate, checkOut: outDate });
                        }}
                        onClose={() => setShowDatePicker(false)}
                        activeSelection={activeDateSelection}
                        setActiveSelection={setActiveDateSelection}
                      />
                    </div>
                  </div>,
                  document.body
                )}
              </div>

              <div
                style={{
                  flex: 1,
                  background: "white",
                  borderRadius: "var(--radius-md)",
                  padding: "12px 16px",
                  cursor: "pointer",
                  border: "1px solid var(--border)",
                  position: "relative",
                  transition: "all 0.2s ease",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = "var(--brand-300, #fdba74)";
                  e.currentTarget.style.boxShadow = "0 4px 12px rgba(0,0,0,0.06)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = "var(--border)";
                  e.currentTarget.style.boxShadow = "none";
                }}
              >
                <div
                  style={{
                    fontSize: "0.75rem",
                    fontWeight: 700,
                    color: "var(--text-secondary)",
                    textTransform: "uppercase",
                  }}
                >
                  Guests
                </div>
                <div
                  style={{
                    fontSize: "1rem",
                    fontWeight: 600,
                    color: "var(--text-primary)",
                  }}
                  onClick={() => setShowGuestPicker(!showGuestPicker)}
                >
                  {bookingData.rooms} Room, {bookingData.adults} Adults
                </div>

                {/* Portaled Guest Picker Modal */}
                {mounted && showGuestPicker && createPortal(
                  <div
                    style={{
                      position: "fixed",
                      inset: 0,
                      zIndex: 10000,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      padding: "16px",
                    }}
                  >
                    <div
                      style={{
                        position: "absolute",
                        inset: 0,
                        background: "rgba(15, 23, 42, 0.6)",
                        backdropFilter: "blur(4px)",
                        WebkitBackdropFilter: "blur(4px)",
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowGuestPicker(false);
                      }}
                    />
                    <div
                      className="responsive-popup"
                      onClick={(e) => e.stopPropagation()}
                      style={{
                        position: "relative",
                        background: "#ffffff",
                        borderRadius: "24px",
                        boxShadow: "0 25px 60px -12px rgba(0, 0, 0, 0.5), 0 0 0 1px rgba(0, 0, 0, 0.08)",
                        width: 360,
                        maxWidth: "100%",
                        maxHeight: "92vh",
                        overflowY: "auto",
                        padding: "24px",
                        border: "1px solid #e2e8f0",
                        animation: "slideUp 0.25s cubic-bezier(0.16, 1, 0.3, 1) forwards",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          marginBottom: 18,
                          paddingBottom: 12,
                          borderBottom: "1px solid #f1f5f9",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          <span style={{ fontSize: "1.35rem" }}>👥</span>
                          <div>
                            <div style={{ fontWeight: 800, fontSize: "1.05rem", color: "#0f172a" }}>Rooms & Guests</div>
                            <div style={{ fontSize: "0.78rem", color: "#64748b" }}>Configure your stay</div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowGuestPicker(false)}
                          aria-label="Close guests picker"
                          style={{
                            background: "#f1f5f9",
                            border: "none",
                            borderRadius: "50%",
                            width: 34,
                            height: 34,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            cursor: "pointer",
                            fontSize: "1rem",
                            color: "#64748b",
                            fontWeight: 700,
                            transition: "all 0.15s ease",
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.background = "#e2e8f0";
                            e.currentTarget.style.color = "#0f172a";
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.background = "#f1f5f9";
                            e.currentTarget.style.color = "#64748b";
                          }}
                        >
                          ✕
                        </button>
                      </div>

                      <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <div>
                            <div style={{ fontWeight: 700, color: "var(--text-primary)", fontSize: "0.95rem" }}>Rooms</div>
                            <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>Max 3 adults / room</div>
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: 12, border: "1px solid var(--border)", borderRadius: "var(--radius-md)", padding: "4px 8px" }}>
                            <button
                              className="btn-ghost"
                              style={{ padding: "4px 8px", fontSize: "1.2rem", lineHeight: 1 }}
                              onClick={() => {
                                const adj = adjustRoomsAndAdults(bookingData.rooms, bookingData.adults, 'rooms', bookingData.rooms - 1);
                                const safeA = Math.max(1, adj.adults);
                                const safeR = safeA === 1 ? 1 : Math.min(safeA, adj.rooms);
                                setBookingData((p) => ({ ...p, rooms: safeR, adults: safeA }));
                                updateUrlParams({ rooms: safeR, adults: safeA });
                                if (safeR === 1) {
                                  setOccupancy(safeA === 1 ? "single" : safeA === 3 ? "triple" : "double");
                                }
                              }}
                            >
                              −
                            </button>
                            <span style={{ fontWeight: 700, width: 20, textAlign: "center" }}>{bookingData.rooms}</span>
                            <button
                              className="btn-ghost"
                              style={{ padding: "4px 8px", fontSize: "1.2rem", lineHeight: 1 }}
                              onClick={() => {
                                const adj = adjustRoomsAndAdults(bookingData.rooms, bookingData.adults, 'rooms', Math.min(10, bookingData.rooms + 1));
                                const safeA = Math.max(adj.adults, adj.rooms);
                                const safeR = safeA === 1 ? 1 : Math.min(safeA, adj.rooms);
                                setBookingData((p) => ({ ...p, rooms: safeR, adults: safeA }));
                                updateUrlParams({ rooms: safeR, adults: safeA });
                                if (safeR === 1) {
                                  setOccupancy(safeA === 1 ? "single" : safeA === 3 ? "triple" : "double");
                                }
                              }}
                            >
                              +
                            </button>
                          </div>
                        </div>

                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <div>
                            <div style={{ fontWeight: 700, color: "var(--text-primary)", fontSize: "0.95rem" }}>Adults</div>
                            <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                              Max {bookingData.rooms * MAX_ADULTS_PER_ROOM} for {bookingData.rooms} room{bookingData.rooms > 1 ? "s" : ""}
                            </div>
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: 12, border: "1px solid var(--border)", borderRadius: "var(--radius-md)", padding: "4px 8px" }}>
                            <button
                              className="btn-ghost"
                              style={{ padding: "4px 8px", fontSize: "1.2rem", lineHeight: 1 }}
                              onClick={() => {
                                const adj = adjustRoomsAndAdults(bookingData.rooms, bookingData.adults, 'adults', Math.max(1, bookingData.adults - 1));
                                const safeA = Math.max(1, adj.adults);
                                const safeR = safeA === 1 ? 1 : Math.min(safeA, adj.rooms);
                                setBookingData((p) => ({ ...p, rooms: safeR, adults: safeA }));
                                updateUrlParams({ rooms: safeR, adults: safeA });
                                if (safeR === 1) {
                                  setOccupancy(safeA === 1 ? "single" : safeA === 3 ? "triple" : "double");
                                }
                              }}
                            >
                              −
                            </button>
                            <span style={{ fontWeight: 700, width: 20, textAlign: "center" }}>{bookingData.adults}</span>
                            <button
                              className="btn-ghost"
                              style={{ padding: "4px 8px", fontSize: "1.2rem", lineHeight: 1 }}
                              onClick={() => {
                                const adj = adjustRoomsAndAdults(bookingData.rooms, bookingData.adults, 'adults', Math.min(30, bookingData.adults + 1));
                                const safeA = Math.max(1, adj.adults);
                                const safeR = safeA === 1 ? 1 : Math.min(safeA, adj.rooms);
                                setBookingData((p) => ({ ...p, rooms: safeR, adults: safeA }));
                                updateUrlParams({ rooms: safeR, adults: safeA });
                                if (safeR === 1) {
                                  setOccupancy(safeA === 1 ? "single" : safeA === 3 ? "triple" : "double");
                                }
                              }}
                            >
                              +
                            </button>
                          </div>
                        </div>

                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <div>
                            <div style={{ fontWeight: 700, color: "var(--text-primary)", fontSize: "0.95rem" }}>Children</div>
                            <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>0 - 17 Years Old</div>
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: 12, border: "1px solid var(--border)", borderRadius: "var(--radius-md)", padding: "4px 8px" }}>
                            <button
                              className="btn-ghost"
                              style={{ padding: "4px 8px", fontSize: "1.2rem", lineHeight: 1 }}
                              onClick={() => {
                                const nextChildren = Math.max(0, bookingData.children - 1);
                                setBookingData((p) => ({ ...p, children: nextChildren }));
                                updateUrlParams({ children: nextChildren });
                              }}
                            >
                              −
                            </button>
                            <span style={{ fontWeight: 700, width: 20, textAlign: "center" }}>{bookingData.children}</span>
                            <button
                              className="btn-ghost"
                              style={{ padding: "4px 8px", fontSize: "1.2rem", lineHeight: 1 }}
                              onClick={() => {
                                const nextChildren = Math.min(10, bookingData.children + 1);
                                setBookingData((p) => ({ ...p, children: nextChildren }));
                                updateUrlParams({ children: nextChildren });
                              }}
                            >
                              +
                            </button>
                          </div>
                        </div>

                        <div
                          style={{
                            padding: "10px 12px",
                            borderRadius: "10px",
                            background: "#eff6ff",
                            border: "1px solid #bfdbfe",
                            color: "#1e40af",
                            fontSize: "0.76rem",
                            lineHeight: 1.35,
                          }}
                        >
                          💡 <strong>Max 3 adults per room.</strong> Adding 4 or more adults automatically calculates rooms and occupancy pricing.
                        </div>

                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => setShowGuestPicker(false)}
                          style={{
                            marginTop: 6,
                            width: "100%",
                            borderRadius: "12px",
                            padding: "12px",
                            fontWeight: 800,
                            fontSize: "0.95rem",
                          }}
                        >
                          Apply Changes
                        </button>
                      </div>
                    </div>
                  </div>,
                  document.body
                )}
              </div>
            </div>

            {/* Rooms */}
            <div
              className="card"
              id="rooms-section"
              style={{ marginBottom: 16 }}
            >
              <div className="card-header">
                <h3 style={{ fontSize: "1rem" }}>Available Rooms</h3>
              </div>
              <div
                className="card-body"
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "var(--space-4)",
                }}
              >
                {hotel?.isBlockedForSelectedDates && (
                  <div
                    style={{
                      background: "#fef2f2",
                      border: "1.5px solid #fca5a5",
                      borderRadius: "var(--radius-md)",
                      padding: "14px 16px",
                      color: "#991b1b",
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                      fontWeight: 700,
                      fontSize: "0.9rem",
                    }}
                  >
                    <span style={{ fontSize: "1.2rem" }}>🚫</span>
                    <div>
                      <div>Property Unavailable for Selected Dates</div>
                      <div style={{ fontSize: "0.8rem", fontWeight: 500, color: "#b91c1c", marginTop: 2 }}>
                        {hotel.blockReason || "The partner has blocked bookings for these dates. Please select different check-in / check-out dates."}
                      </div>
                    </div>
                  </div>
                )}
                {bookingData.rooms > 1 && (
                  <div
                    style={{
                      background: totalSelectedRoomsCount === bookingData.rooms ? "#ecfdf5" : "#eff6ff",
                      border: `1px solid ${totalSelectedRoomsCount === bookingData.rooms ? "#a7f3d0" : "#bfdbfe"}`,
                      borderRadius: "var(--radius-md)",
                      padding: "14px 16px",
                      display: "flex",
                      flexDirection: "column",
                      gap: 6,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        flexWrap: "wrap",
                        gap: 8,
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ fontSize: "1.2rem" }}>
                          {totalSelectedRoomsCount === bookingData.rooms ? "🎉" : "🛏️"}
                        </span>
                        <span
                          style={{
                            fontWeight: 800,
                            fontSize: "0.95rem",
                            color: totalSelectedRoomsCount === bookingData.rooms ? "#065f46" : "#1e40af",
                          }}
                        >
                          {totalSelectedRoomsCount === bookingData.rooms
                            ? `All ${bookingData.rooms} Rooms Selected (${currentPricing.roomSummaryText})`
                            : `Select ${bookingData.rooms} Rooms: ${totalSelectedRoomsCount} of ${bookingData.rooms} Selected`}
                        </span>
                      </div>

                      <div
                        style={{
                          background: totalSelectedRoomsCount === bookingData.rooms ? "#059669" : "#2563eb",
                          color: "white",
                          padding: "3px 10px",
                          borderRadius: "var(--radius-full)",
                          fontWeight: 700,
                          fontSize: "0.8rem",
                        }}
                      >
                        {totalSelectedRoomsCount} / {bookingData.rooms} Chosen
                      </div>
                    </div>

                    <div
                      style={{
                        fontSize: "0.82rem",
                        color: totalSelectedRoomsCount === bookingData.rooms ? "#047857" : "#3b82f6",
                      }}
                    >
                      {totalSelectedRoomsCount === bookingData.rooms ? (
                        <span>
                          ✓ Perfect! You can proceed to booking with this room combination, or modify below.
                        </span>
                      ) : (
                        <span>
                          You can choose mixed room types (e.g., 1 Standard + 1 Deluxe) or choose both in the same room category.
                          {" "}
                          <strong>({bookingData.rooms - totalSelectedRoomsCount} more room{bookingData.rooms - totalSelectedRoomsCount > 1 ? "s" : ""} needed)</strong>
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {sortedRoomsList.length === 0 ? (
                  <div
                    style={{
                      background: "#fff7ed",
                      border: "1.5px solid #fed7aa",
                      borderRadius: "var(--radius-lg)",
                      padding: "24px 20px",
                      textAlign: "center",
                      margin: "16px 0",
                    }}
                  >
                    <div style={{ fontSize: "2rem", marginBottom: 8 }}>🏨</div>
                    <h4 style={{ fontSize: "1.1rem", fontWeight: 800, color: "#9a3412", marginBottom: 6 }}>
                      {bookingData.adults === 3 ? "No 3-Occupancy Rooms Available" : "No Rooms Available"}
                    </h4>
                    <p style={{ color: "#7c2d12", fontSize: "0.88rem", maxWidth: 440, margin: "0 auto 16px", lineHeight: 1.5 }}>
                      {bookingData.adults === 3
                        ? "Rooms at this property accommodate a maximum of 2 guests per room. To stay here with 3 adults, please book 2 rooms or change your search to 2 guests."
                        : "No rooms match your selected occupancy and dates. Please adjust dates or guest count."}
                    </p>
                    {bookingData.adults === 3 && (
                      <div style={{ display: "flex", justifyContent: "center", gap: 10, flexWrap: "wrap" }}>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => {
                            setBookingData((p) => ({ ...p, rooms: 2, adults: 3 }));
                            updateUrlParams({ rooms: 2, adults: 3 });
                          }}
                        >
                          Book 2 Rooms for 3 Adults →
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => {
                            setBookingData((p) => ({ ...p, rooms: 1, adults: 2 }));
                            updateUrlParams({ rooms: 1, adults: 2 });
                          }}
                        >
                          Switch to 2 Adults (1 Room)
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  sortedRoomsList.map((room) => {
                    const allocatedCount = bookingData.rooms === 1
                      ? (selectedRoom?._id === room._id ? 1 : 0)
                      : (selectedRoomsMap[room._id] || 0);
                    const unitPrice = getRoomPrice(room);
                    const isCardSelected = allocatedCount > 0 || (bookingData.rooms === 1 && selectedRoom?._id === room._id);

                    return (
                      <div
                        key={room._id}
                        className="room-card"
                        style={{
                          border: `2px solid ${isCardSelected ? "var(--brand-500)" : "rgba(226, 232, 240, 0.85)"}`,
                          borderRadius: "16px",
                          padding: "16px",
                          boxShadow: isCardSelected
                            ? "0 10px 25px -5px rgba(234, 88, 12, 0.18), 0 0 0 1px rgba(234, 88, 12, 0.2)"
                            : "0 2px 10px rgba(0, 0, 0, 0.04)",
                          transition: "all 0.25s cubic-bezier(0.16, 1, 0.3, 1)",
                          cursor: "pointer",
                          display: "flex",
                          flexDirection: "column",
                          gap: "var(--space-4)",
                          background: isCardSelected
                            ? "linear-gradient(180deg, #fffaf5 0%, #ffffff 100%)"
                            : "#ffffff",
                        }}
                        onClick={() => {
                          setRoomDetailsModal(room);
                          setModalImageIndex(0);
                        }}
                      >
                        <div className="room-card-grid">
                          {room.images?.[0] ? (
                            <div
                              className="room-card-thumbnail"
                              onClick={(e) => {
                                e.stopPropagation();
                                const roomPhotosList = (room.images || []).map((url: string, i: number) => ({
                                  url,
                                  label: `${room.type} • Photo ${i + 1} of ${room.images.length}`,
                                }));
                                openPhotoViewer(0, roomPhotosList, 'single');
                              }}
                              title="Click to view full photo gallery"
                            >
                              <Image
                                src={room.images[0]}
                                alt={room.type}
                                fill
                                style={{
                                  objectFit: "cover",
                                  objectPosition: "center",
                                  width: "100%",
                                  height: "100%",
                                  position: "absolute",
                                  inset: 0,
                                }}
                                unoptimized
                              />
                              {/* Top-left smart badge */}
                              {room.ratePlan === 'CP' ? (
                                <div
                                  style={{
                                    position: "absolute",
                                    top: 8,
                                    left: 8,
                                    background: "rgba(16, 185, 129, 0.9)",
                                    color: "white",
                                    fontSize: "0.7rem",
                                    fontWeight: 700,
                                    padding: "3px 8px",
                                    borderRadius: 6,
                                    backdropFilter: "blur(4px)",
                                    boxShadow: "0 2px 6px rgba(0,0,0,0.25)",
                                    zIndex: 2,
                                  }}
                                >
                                  🍳 Breakfast Included
                                </div>
                              ) : isTripleOccupancyAvailable(room) ? (
                                <div
                                  style={{
                                    position: "absolute",
                                    top: 8,
                                    left: 8,
                                    background: "rgba(15, 23, 42, 0.75)",
                                    color: "white",
                                    fontSize: "0.7rem",
                                    fontWeight: 700,
                                    padding: "3px 8px",
                                    borderRadius: 6,
                                    backdropFilter: "blur(4px)",
                                    boxShadow: "0 2px 6px rgba(0,0,0,0.25)",
                                    zIndex: 2,
                                  }}
                                >
                                  👥 Max 3 Guests
                                </div>
                              ) : null}
                              {room.images.length > 1 && (
                                <div
                                  style={{
                                    position: "absolute",
                                    bottom: 8,
                                    right: 8,
                                    background: "rgba(15, 23, 42, 0.85)",
                                    color: "white",
                                    fontSize: "0.72rem",
                                    fontWeight: 700,
                                    padding: "3px 8px",
                                    borderRadius: 6,
                                    backdropFilter: "blur(4px)",
                                    boxShadow: "0 2px 8px rgba(0,0,0,0.3)",
                                    zIndex: 2,
                                  }}
                                >
                                  📷 {room.images.length} Photos
                                </div>
                              )}
                            </div>
                          ) : null}
                          <div className="room-card-info" style={{ minWidth: 0 }}>
                            {allocatedCount > 0 && (
                              <div
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 6,
                                  background: "#eff6ff",
                                  color: "#1d4ed8",
                                  border: "1px solid #bfdbfe",
                                  padding: "2px 8px",
                                  borderRadius: 4,
                                  fontWeight: 700,
                                  fontSize: "0.75rem",
                                  marginBottom: 6,
                                  width: "fit-content",
                                }}
                              >
                                <span>✓</span> {allocatedCount} {allocatedCount > 1 ? "Rooms" : "Room"} Selected
                              </div>
                            )}
                            <h4 style={{ marginBottom: 4 }}>{room.type}</h4>
                            <p
                              style={{
                                color: "var(--text-muted)",
                                fontSize: "0.875rem",
                                marginBottom: 8,
                              }}
                            >
                              {room.description}
                            </p>
                            <div
                              style={{
                                display: "flex",
                                gap: 8,
                                flexWrap: "wrap",
                                fontSize: "0.8rem",
                                color: "var(--text-secondary)",
                              }}
                            >
                              <span>🛏️ {getRoomBedLabel(room)}</span>
                              {(() => {
                                const maxCap = getRoomMaxOccupancy(room);
                                const hasTriple = isTripleOccupancyAvailable(room);
                                return (
                                  <span style={{ fontWeight: 600 }}>
                                    👥 Max {maxCap} {maxCap === 1 ? 'Guest (Single Only)' : hasTriple ? 'Guests (1-3 Guests)' : 'Guests (1-2 Guests)'}
                                  </span>
                                );
                              })()}
                              {room.size && <span>📐 {room.size} m²</span>}
                              {Boolean(bookingData.rooms === 1 && bookingData.adults === 3 && !isTripleOccupancyAvailable(room)) && (
                                <span style={{ backgroundColor: '#fee2e2', color: '#b91c1c', padding: '2px 8px', borderRadius: 4, fontWeight: 700, fontSize: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                  ⚠️ 3-Occupancy Not Offered (Max {getRoomMaxOccupancy(room)} Guests)
                                </span>
                              )}
                              {Boolean(bookingData.rooms === 1 && bookingData.adults === 2 && !isDoubleOccupancyAvailable(room)) && (
                                <span style={{ backgroundColor: '#fee2e2', color: '#b91c1c', padding: '2px 8px', borderRadius: 4, fontWeight: 700, fontSize: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                  ⚠️ Single Occupancy Only (Max 1 Guest)
                                </span>
                              )}
                              {room.ratePlan === 'CP' ? (
                                <span style={{ backgroundColor: '#ecfdf5', color: '#059669', padding: '2px 8px', borderRadius: 4, fontWeight: 700, fontSize: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                  🍳 Free Breakfast Included
                                </span>
                              ) : room.ratePlan === 'MAP' ? (
                                <span style={{ backgroundColor: '#ecfdf5', color: '#059669', padding: '2px 8px', borderRadius: 4, fontWeight: 700, fontSize: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                  🍽️ Breakfast & Dinner Included
                                </span>
                              ) : room.ratePlan === 'AP' ? (
                                <span style={{ backgroundColor: '#ecfdf5', color: '#059669', padding: '2px 8px', borderRadius: 4, fontWeight: 700, fontSize: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                  🍴 All Meals Included
                                </span>
                              ) : (
                                <span style={{ backgroundColor: '#f1f5f9', color: '#64748b', padding: '2px 8px', borderRadius: 4, fontWeight: 600, fontSize: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                  ☕ Room Only (No Breakfast)
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="room-card-action" style={{ textAlign: "right", flexShrink: 0 }}>
                            {Boolean(bookingData.rooms === 1 && !isOccupancySupportedForRoom(room, bookingData.adults)) ? (
                              <div>
                                <div
                                  style={{
                                    fontSize: "1.05rem",
                                    fontWeight: 800,
                                    color: "#dc2626",
                                  }}
                                >
                                  {bookingData.adults === 3 ? "No Triple Rate" : bookingData.adults === 2 ? "No Double Rate" : "Rate Unavailable"}
                                </div>
                                <div
                                  style={{
                                    fontSize: "0.74rem",
                                    color: "#64748b",
                                    fontWeight: 600,
                                  }}
                                >
                                  {bookingData.adults === 3
                                    ? `Max ${getRoomMaxOccupancy(room)} Guests Only`
                                    : bookingData.adults === 2
                                    ? `Single Rate: ₹${(Number(room.priceSingle) || unitPrice || 0).toLocaleString()}`
                                    : "Not Configured"}
                                </div>
                              </div>
                            ) : (
                              <div>
                                <div
                                  style={{
                                    fontSize: "1.3rem",
                                    fontWeight: 800,
                                    color: "var(--brand-600)",
                                  }}
                                >
                                  ₹{unitPrice.toLocaleString()}
                                </div>
                                <div
                                  style={{
                                    fontSize: "0.75rem",
                                    color: "var(--text-muted)",
                                  }}
                                >
                                  {bookingData.rooms > 1
                                    ? allocatedCount > 1
                                      ? `₹${(unitPrice * allocatedCount).toLocaleString()} for ${allocatedCount} rooms`
                                      : "per room / night"
                                    : bookingData.adults === 1
                                      ? "per night (1 Adult)"
                                      : bookingData.adults === 3
                                        ? "per night (3 Adults)"
                                        : "per night (2 Adults)"}
                                </div>
                              </div>
                            )}

                            {bookingData.rooms === 1 ? (
                              <>
                                {Boolean(!isOccupancySupportedForRoom(room, bookingData.adults)) ? (
                                  bookingData.adults === 2 && getRoomMaxOccupancy(room) === 1 ? (
                                    <button
                                      type="button"
                                      className="btn btn-sm"
                                      style={{
                                        marginTop: 8,
                                        background: "linear-gradient(135deg, #fb923c, #ea580c)",
                                        color: "#ffffff",
                                        border: "none",
                                        fontWeight: 800,
                                        cursor: "pointer",
                                        borderRadius: 8,
                                        padding: "7px 12px",
                                        fontSize: "0.78rem",
                                        boxShadow: "0 2px 8px rgba(234, 88, 12, 0.35)",
                                        display: "inline-flex",
                                        alignItems: "center",
                                        gap: 4,
                                      }}
                                      title="Switch booking to 1 guest and select this single-occupancy room"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        switchToSingleOccupancy();
                                        setSelectedRoom(room);
                                        setSelectedRoomsMap({ [room._id]: 1 });
                                      }}
                                    >
                                      <span>👥</span> Switch to 1 Guest
                                    </button>
                                  ) : bookingData.adults === 3 && getRoomMaxOccupancy(room) === 2 ? (
                                    <button
                                      type="button"
                                      className="btn btn-sm"
                                      style={{
                                        marginTop: 8,
                                        background: "linear-gradient(135deg, #fb923c, #ea580c)",
                                        color: "#ffffff",
                                        border: "none",
                                        fontWeight: 800,
                                        cursor: "pointer",
                                        borderRadius: 8,
                                        padding: "7px 12px",
                                        fontSize: "0.78rem",
                                        boxShadow: "0 2px 8px rgba(234, 88, 12, 0.35)",
                                        display: "inline-flex",
                                        alignItems: "center",
                                        gap: 4,
                                      }}
                                      title="Switch booking to 2 guests and select this double-occupancy room"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        switchToDoubleOccupancy();
                                        setSelectedRoom(room);
                                        setSelectedRoomsMap({ [room._id]: 1 });
                                      }}
                                    >
                                      <span>👥</span> Switch to 2 Guests
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      className="btn btn-sm"
                                      style={{
                                        marginTop: 8,
                                        background: "#fee2e2",
                                        color: "#991b1b",
                                        border: "1px solid #fca5a5",
                                        fontWeight: 800,
                                        cursor: "pointer",
                                        borderRadius: 8,
                                        padding: "6px 12px",
                                        fontSize: "0.78rem",
                                      }}
                                      title="Requested occupancy not available in this room. Click for info."
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        const occType = bookingData.adults === 3 ? 'triple' : bookingData.adults === 2 ? 'double' : 'single';
                                        showTripleNotification(room.type, undefined, occType);
                                      }}
                                    >
                                      {bookingData.adults === 3 ? "🚫 No Space for 3 Guests" : bookingData.adults === 2 ? "🚫 1 Guest Max (No Double Rate)" : "🚫 Rate Unavailable"}
                                    </button>
                                  )
                                ) : (
                                  <button
                                    className="btn btn-primary btn-sm"
                                    style={{ marginTop: 8 }}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedRoom(room);
                                      setSelectedRoomsMap({ [room._id]: 1 });
                                      if (bookingData.rooms === 1) {
                                        if (isTripleOccupancyAvailable(room) && !isDoubleOccupancyAvailable(room)) {
                                          setOccupancy("triple");
                                          setBookingData((prev) => ({ ...prev, adults: 3, rooms: 1 }));
                                          updateUrlParams({ adults: 3, rooms: 1 });
                                        } else if (isSingleOccupancyAvailable(room) && !isDoubleOccupancyAvailable(room)) {
                                          setOccupancy("single");
                                          setBookingData((prev) => ({ ...prev, adults: 1, rooms: 1 }));
                                          updateUrlParams({ adults: 1, rooms: 1 });
                                        }
                                      }
                                    }}
                                  >
                                    {selectedRoom?._id === room._id ? "Selected ✓" : "Select"}
                                  </button>
                                )}
                              </>
                            ) : (
                              <div style={{ marginTop: 8, display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
                                {allocatedCount > 0 ? (
                                  <div
                                    style={{
                                      display: "flex",
                                      alignItems: "center",
                                      gap: 6,
                                      background: "white",
                                      border: "2px solid var(--brand-500)",
                                      borderRadius: "var(--radius-md)",
                                      padding: "2px 4px",
                                    }}
                                  >
                                    <button
                                      type="button"
                                      className="btn-ghost"
                                      style={{
                                        width: 28,
                                        height: 28,
                                        padding: 0,
                                        fontSize: "1.1rem",
                                        fontWeight: 800,
                                        color: "var(--brand-600)",
                                        cursor: "pointer",
                                      }}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleRemoveRoom(room);
                                      }}
                                      title="Remove 1 room"
                                    >
                                      −
                                    </button>
                                    <span
                                      style={{
                                        fontWeight: 800,
                                        fontSize: "0.9rem",
                                        minWidth: 20,
                                        textAlign: "center",
                                        color: "var(--brand-700)",
                                      }}
                                    >
                                      {allocatedCount}
                                    </span>
                                    <button
                                      type="button"
                                      className="btn-ghost"
                                      style={{
                                        width: 28,
                                        height: 28,
                                        padding: 0,
                                        fontSize: "1.1rem",
                                        fontWeight: 800,
                                        color:
                                          totalSelectedRoomsCount >= bookingData.rooms
                                            ? "#94a3b8"
                                            : "var(--brand-600)",
                                        cursor:
                                          totalSelectedRoomsCount >= bookingData.rooms
                                            ? "not-allowed"
                                            : "pointer",
                                      }}
                                      disabled={totalSelectedRoomsCount >= bookingData.rooms}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleAddRoom(room);
                                      }}
                                      title={
                                        totalSelectedRoomsCount >= bookingData.rooms
                                          ? `All ${bookingData.rooms} rooms selected`
                                          : "Add 1 room"
                                      }
                                    >
                                      +
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    className="btn btn-primary btn-sm"
                                    disabled={totalSelectedRoomsCount >= bookingData.rooms}
                                    style={{
                                      opacity: totalSelectedRoomsCount >= bookingData.rooms ? 0.6 : 1,
                                      cursor:
                                        totalSelectedRoomsCount >= bookingData.rooms
                                          ? "not-allowed"
                                          : "pointer",
                                    }}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleAddRoom(room);
                                    }}
                                    title={
                                      totalSelectedRoomsCount >= bookingData.rooms
                                        ? `All ${bookingData.rooms} rooms already selected`
                                        : "Select this room"
                                    }
                                  >
                                    + Add Room
                                  </button>
                                )}

                                {bookingData.rooms > 1 &&
                                  allocatedCount < bookingData.rooms &&
                                  totalSelectedRoomsCount < bookingData.rooms && (
                                    <button
                                      type="button"
                                      style={{
                                        background: "none",
                                        border: "none",
                                        padding: 0,
                                        color: "var(--brand-600)",
                                        fontSize: "0.72rem",
                                        fontWeight: 700,
                                        textDecoration: "underline",
                                        cursor: "pointer",
                                      }}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleSelectAllOfRoom(room);
                                      }}
                                    >
                                      Select all {bookingData.rooms} here
                                    </button>
                                  )}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Reviews */}
            <div className="card" id="reviews-section" style={{ marginTop: 24 }}>
              <div
                className="card-header"
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 12,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <h3 style={{ fontSize: "1.1rem", margin: 0, fontWeight: 800 }}>Guest Reviews</h3>
                  {hotel.avgRating > 0 ? (
                    <span
                      style={{
                        background: "var(--brand-500)",
                        color: "white",
                        fontWeight: 700,
                        padding: "3px 10px",
                        borderRadius: "var(--radius-sm)",
                        fontSize: "0.85rem",
                      }}
                    >
                      ★ {hotel.avgRating.toFixed(1)} / 5 ({reviews.length} {reviews.length === 1 ? 'review' : 'reviews'})
                    </span>
                  ) : (
                    <span
                      style={{
                        fontSize: "0.8rem",
                        color: "var(--text-muted)",
                        background: "#f1f5f9",
                        padding: "3px 8px",
                        borderRadius: "6px",
                        fontWeight: 600,
                      }}
                    >
                      ⭐ New Property (0 reviews)
                    </span>
                  )}
                </div>
              </div>

              <div
                className="card-body"
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "var(--space-5)",
                }}
              >
                {reviews.length === 0 ? (
                  <div
                    style={{
                      textAlign: "center",
                      padding: "32px 16px",
                      color: "var(--text-secondary)",
                    }}
                  >
                    <div style={{ fontSize: "2rem", marginBottom: 8 }}>📝</div>
                    <div style={{ fontWeight: 700, fontSize: "1rem", color: "#0f172a" }}>
                      No reviews yet for {hotel.name}
                    </div>
                    <div style={{ fontSize: "0.85rem", color: "var(--text-muted)", marginTop: 6, maxWidth: 450, margin: "6px auto 0 auto" }}>
                      StayBuddy calculates property ratings strictly from verified guest reviews. Guests can share their genuine feedback after check-in or checkout!
                    </div>
                  </div>
                ) : (
                  reviews.map((review) => (
                    <div
                      key={review._id}
                      style={{
                        paddingBottom: "var(--space-5)",
                        borderBottom: "1px solid var(--border-light)",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          marginBottom: 8,
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 10,
                          }}
                        >
                          <div
                            style={{
                              width: 36,
                              height: 36,
                              borderRadius: "50%",
                              background:
                                "linear-gradient(135deg, var(--brand-400), var(--brand-600))",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              color: "white",
                              fontWeight: 700,
                              fontSize: "0.875rem",
                            }}
                          >
                            {(review.customerId?.name || "G")[0]}
                          </div>
                          <div>
                            <div
                              style={{ fontWeight: 600, fontSize: "0.9rem" }}
                            >
                              {review.customerId?.name || "Guest"}
                            </div>
                            <div
                              style={{
                                fontSize: "0.75rem",
                                color: "var(--text-muted)",
                              }}
                            >
                              {new Date(review.createdAt).toLocaleDateString(
                                "en-IN",
                                { month: "long", year: "numeric" },
                              )}
                            </div>
                          </div>
                        </div>
                        <div
                          style={{
                            background: "var(--brand-500)",
                            color: "white",
                            fontWeight: 700,
                            padding: "2px 10px",
                            borderRadius: "var(--radius-sm)",
                            fontSize: "0.875rem",
                            height: "fit-content",
                          }}
                        >
                          {"⭐".repeat(review.rating)}
                        </div>
                      </div>
                      <p
                        style={{
                          fontWeight: 600,
                          marginBottom: 4,
                          fontSize: "0.9rem",
                        }}
                      >
                        {review.title}
                      </p>
                      <p
                        style={{
                          color: "var(--text-secondary)",
                          fontSize: "0.875rem",
                          lineHeight: 1.6,
                        }}
                      >
                        {review.comment}
                      </p>
                      {review.reply && (
                        <div
                          style={{
                            marginTop: 10,
                            padding: "10px 14px",
                            background: "var(--bg-secondary)",
                            borderRadius: "var(--radius-md)",
                            borderLeft: "3px solid var(--brand-400)",
                          }}
                        >
                          <div
                            style={{
                              fontWeight: 600,
                              fontSize: "0.8rem",
                              color: "var(--brand-700)",
                              marginBottom: 4,
                            }}
                          >
                            🏨 Management Response
                          </div>
                          <p
                            style={{
                              fontSize: "0.85rem",
                              color: "var(--text-secondary)",
                            }}
                          >
                            {review.reply}
                          </p>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>


          {/* Right: Booking Panel */}
          <div style={{ position: "sticky", top: 80 }}>
            {bookingStep === 0 &&
              (() => {
                const isRoomSelected = totalSelectedRoomsCount > 0 || !!selectedRoom;
                const displayRoom = selectedRoomsList[0]?.room || selectedRoom || (rooms && rooms.length > 0 ? rooms[0] : null);

                const isTripleCapIssue = Boolean(
                  bookingData.rooms === 1 &&
                  bookingData.adults === 3 &&
                  !(Number(displayRoom?.priceTriple) > 0)
                );

                // Pricing calculation (Live synced)
                const fallbackPrice = displayRoom ? (
                  occupancy === "single"
                    ? (displayRoom.priceSingle || displayRoom.priceDouble || displayRoom.price || hotel?.price || 1999)
                    : occupancy === "triple"
                    ? (isTripleCapIssue ? 0 : (displayRoom.priceTriple || 0))
                    : (displayRoom.priceDouble || displayRoom.priceSingle || displayRoom.price || hotel?.price || 1999)
                ) : (hotel?.price || 1999);

                const finalBasePrice = isRoomSelected ? currentPricing.basePricePerNight : fallbackPrice;
                const finalGst = isRoomSelected ? currentPricing.gstAmount : Math.round(fallbackPrice * 0.12);
                const strikePrice = Math.round(finalBasePrice * 1.45);
                const roomTitle = isRoomSelected
                  ? (bookingData.rooms > 1 ? `${bookingData.rooms} Rooms Selected` : displayRoom?.type || "Selected Room")
                  : (displayRoom?.type || "Studio / Deluxe Room");
                const fitsAdults = isRoomSelected
                  ? bookingData.adults
                  : (displayRoom?.maxGuests || displayRoom?.maxOccupancy || 2);

                return (
                  <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                    {/* PRIMARY HERO BOOKING CARD (MakeMyTrip Style) */}
                    <div
                      className="card desktop-hero-booking-card"
                      style={{
                        padding: "22px 20px",
                        borderRadius: "16px",
                        border: isRoomSelected ? "2px solid #ff6b35" : "1px solid #e2e8f0",
                        background: "#ffffff",
                        boxShadow: "0 10px 25px -5px rgba(0, 0, 0, 0.08), 0 8px 10px -6px rgba(0, 0, 0, 0.04)",
                        transition: "all 0.3s ease",
                      }}
                    >
                      {/* Room Title & Selection Badge */}
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "flex-start",
                          marginBottom: 8,
                          gap: 8,
                        }}
                      >
                        <div>
                          <h3
                            style={{
                              fontSize: "1.3rem",
                              fontWeight: 800,
                              margin: 0,
                              color: "#0f172a",
                              lineHeight: 1.25,
                            }}
                          >
                            {roomTitle}
                          </h3>
                          <div
                            style={{
                              fontSize: "0.85rem",
                              color: "#64748b",
                              fontWeight: 600,
                              marginTop: 4,
                            }}
                          >
                            Fits {fitsAdults} Adults {bookingData.rooms === 1 && (bookingData.adults === 3 ? "• Triple Occupancy" : bookingData.adults === 1 ? "• Single Occupancy" : "• Double Occupancy")}
                          </div>
                        </div>
                        {isRoomSelected ? (
                          <span
                            style={{
                              background: "#ecfdf5",
                              color: "#059669",
                              border: "1px solid #a7f3d0",
                              fontSize: "0.72rem",
                              fontWeight: 800,
                              padding: "3px 8px",
                              borderRadius: "6px",
                              whiteSpace: "nowrap",
                            }}
                          >
                            ✓ Selected
                          </span>
                        ) : (
                          <span
                            style={{
                              background: "#eff6ff",
                              color: "#2563eb",
                              border: "1px solid #bfdbfe",
                              fontSize: "0.72rem",
                              fontWeight: 800,
                              padding: "3px 8px",
                              borderRadius: "6px",
                              whiteSpace: "nowrap",
                            }}
                          >
                            ⭐ Featured
                          </span>
                        )}
                      </div>

                      {/* Live API Confirmation & Guarantee Badge */}
                      {(hotel?.isBlockedForSelectedDates || (displayRoom?.availableRooms !== undefined && displayRoom.availableRooms <= 0)) ? (
                        <div
                          style={{
                            color: "#b91c1c",
                            fontWeight: 700,
                            fontSize: "0.8rem",
                            marginBottom: 14,
                            display: "flex",
                            alignItems: "center",
                            gap: 6,
                            background: "#fef2f2",
                            padding: "6px 10px",
                            borderRadius: "8px",
                            border: "1px solid #fecaca",
                          }}
                        >
                          <span>🚫</span>
                          <span>
                            {hotel?.isBlockedForSelectedDates
                              ? "Property Blocked / Unavailable for Selected Dates"
                              : "0 Rooms Available for Selected Dates"}
                          </span>
                        </div>
                      ) : (
                        <div
                          style={{
                            color: "#15803d",
                            fontWeight: 700,
                            fontSize: "0.8rem",
                            marginBottom: 14,
                            display: "flex",
                            alignItems: "center",
                            gap: 6,
                            background: "#f0fdf4",
                            padding: "6px 10px",
                            borderRadius: "8px",
                            border: "1px solid #bbf7d0",
                          }}
                        >
                          <span
                            style={{
                              width: 7,
                              height: 7,
                              borderRadius: "50%",
                              background: "#22c55e",
                              display: "inline-block",
                              boxShadow: "0 0 0 3px rgba(34, 197, 94, 0.2)",
                            }}
                          />
                          {displayRoom?.availableRooms !== undefined
                            ? displayRoom.availableRooms
                            : displayRoom?.staybuddyAllocation || 1}{" "}
                          Rooms Available • Live Instant Confirmation
                        </div>
                      )}

                      {/* Key Perks Bullets (MMT Style) */}
                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: 6,
                          marginBottom: 16,
                          fontSize: "0.82rem",
                          color: "#334155",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <span style={{ fontSize: "0.95rem" }}>🕒</span>
                          <span>Guaranteed Instant API Confirmation</span>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <span style={{ color: "#059669", fontWeight: 900, fontSize: "1rem" }}>•</span>
                          <span>Free Cancellation till 24 hrs before check in</span>
                        </div>
                      </div>

                      {/* Multi-Room Breakdown (When multiple rooms selected) */}
                      {isRoomSelected && bookingData.rooms > 1 && (
                        <div
                          style={{
                            background: "#eff6ff",
                            border: "1px solid #bfdbfe",
                            borderRadius: "var(--radius-md)",
                            padding: "12px 14px",
                            marginBottom: 16,
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              marginBottom: 8,
                            }}
                          >
                            <div style={{ fontSize: "0.85rem", fontWeight: 700, color: "#1d4ed8" }}>
                              {bookingData.rooms} Rooms for {bookingData.adults} Adults
                            </div>
                            <button
                              type="button"
                              onClick={() => setShowGuestPicker(true)}
                              style={{
                                background: "white",
                                border: "1px solid #93c5fd",
                                color: "#2563eb",
                                padding: "3px 10px",
                                borderRadius: "var(--radius-sm)",
                                fontSize: "0.75rem",
                                fontWeight: 700,
                                cursor: "pointer",
                              }}
                            >
                              ✏️ Edit
                            </button>
                          </div>

                          {selectedRoomsList.length > 0 && (
                            <div
                              style={{
                                borderBottom: "1px dashed #bfdbfe",
                                paddingBottom: 8,
                                marginBottom: 8,
                                display: "flex",
                                flexDirection: "column",
                                gap: 6,
                              }}
                            >
                              {selectedRoomsList.map((item, idx) => {
                                const roomTypeTotal =
                                  currentPricing.roomBreakdowns
                                    ?.filter((rb) => rb.roomId === item.room._id)
                                    .reduce((sum, rb) => sum + rb.pricePerNight, 0) ||
                                  item.pricePerNight * item.quantity;
                                return (
                                  <div
                                    key={idx}
                                    style={{
                                      display: "flex",
                                      justifyContent: "space-between",
                                      fontSize: "0.82rem",
                                      fontWeight: 600,
                                      color: "#1e293b",
                                    }}
                                  >
                                    <span>
                                      {item.quantity} × {item.room.type}
                                    </span>
                                    <span style={{ color: "var(--brand-600)", fontWeight: 700 }}>
                                      ₹{roomTypeTotal.toLocaleString()}/night
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          <div
                            style={{
                              fontSize: "0.8rem",
                              color: "#1e40af",
                              fontWeight: 600,
                            }}
                          >
                            Allocation: {currentPricing.summaryText || `${bookingData.rooms} Rooms`}
                          </div>

                          {totalSelectedRoomsCount < bookingData.rooms && (
                            <div
                              style={{
                                fontSize: "0.75rem",
                                color: "#b45309",
                                background: "#fef3c7",
                                padding: "5px 8px",
                                borderRadius: 4,
                                fontWeight: 700,
                                marginTop: 6,
                              }}
                            >
                              ⚠️ Pick {bookingData.rooms - totalSelectedRoomsCount} more room(s) below.
                            </div>
                          )}
                        </div>
                      )}

                      {/* Single Room Occupancy Selector (Single / Double / Triple) */}
                      {bookingData.rooms === 1 && displayRoom && (
                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns: [
                              displayRoom.priceSingle && "1fr",
                              displayRoom.priceDouble && "1fr",
                              displayRoom.priceTriple && "1fr"
                            ].filter(Boolean).join(" ") || "1fr",
                            gap: 6,
                            marginBottom: 16,
                          }}
                        >
                          {["single", "double", "triple"].map((occ) => {
                            const p =
                              occ === "single"
                                ? displayRoom.priceSingle
                                : occ === "triple"
                                ? displayRoom.priceTriple
                                : displayRoom.priceDouble;
                            if (!p) return null;
                            const isAct = occupancy === occ || (occ === "triple" && bookingData.adults === 3) || (occ === "single" && bookingData.adults === 1);
                            return (
                              <div
                                key={occ}
                                onClick={() => {
                                  setOccupancy(occ as any);
                                  const adultCount = occ === "single" ? 1 : occ === "triple" ? 3 : 2;
                                  setBookingData((prev) => {
                                    const safeRooms = Math.min(prev.rooms, adultCount);
                                    updateUrlParams({ adults: adultCount, rooms: safeRooms });
                                    return { ...prev, adults: adultCount, rooms: safeRooms };
                                  });
                                }}
                                style={{
                                  border: isAct ? "2px solid #ea580c" : "1px solid #e2e8f0",
                                  borderRadius: "10px",
                                  padding: "6px 4px",
                                  textAlign: "center",
                                  cursor: "pointer",
                                  background: isAct ? "#fff7ed" : "white",
                                  transition: "all 0.2s",
                                }}
                              >
                                <div
                                  style={{
                                    fontSize: "0.72rem",
                                    fontWeight: 700,
                                    color: isAct ? "#c2410c" : "#475569",
                                    textTransform: "capitalize",
                                  }}
                                >
                                  {occ === "triple" ? "Triple (3 Guests)" : occ === "double" ? "Double (2 Guests)" : "Single (1 Guest)"}
                                </div>
                                <div
                                  style={{
                                    fontSize: "0.82rem",
                                    fontWeight: 800,
                                    color: isAct ? "#ea580c" : "#0f172a",
                                    marginTop: 2,
                                  }}
                                >
                                  ₹{Number(p).toLocaleString()}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Price Section with Strike-through & Taxes & Fees (MMT Style) */}
                      {isTripleCapIssue ? (
                        <div style={{ background: "#fef2f2", border: "1.5px solid #fecaca", borderRadius: 12, padding: "12px 14px", marginBottom: 14 }}>
                          <div style={{ color: "#991b1b", fontWeight: 800, fontSize: "1.02rem", display: "flex", alignItems: "center", gap: 6 }}>
                            <span>🚫</span> No Space for Triple Occupancy
                          </div>
                          <div style={{ fontSize: "0.8rem", color: "#7f1d1d", marginTop: 4, lineHeight: 1.4 }}>
                            {displayRoom?.type || "This room"} only accommodates up to 2 guests. Triple occupancy was not configured by the hotel partner.
                          </div>
                          <button
                            type="button"
                            onClick={switchToDoubleOccupancy}
                            style={{
                              marginTop: 10,
                              background: "#ea580c",
                              color: "#ffffff",
                              border: "none",
                              padding: "6px 14px",
                              borderRadius: 6,
                              fontSize: "0.78rem",
                              fontWeight: 700,
                              cursor: "pointer",
                            }}
                          >
                            Switch to 2 Guests (₹{((displayRoom?.priceDouble || displayRoom?.price || 1999)).toLocaleString('en-IN')}/night)
                          </button>
                        </div>
                      ) : (
                        <div style={{ marginBottom: 16 }}>
                          <div
                            style={{
                              display: "flex",
                              alignItems: "baseline",
                              gap: 6,
                              marginBottom: 2,
                            }}
                          >
                            <span
                              style={{
                                textDecoration: "line-through",
                                color: "#94a3b8",
                                fontSize: "0.88rem",
                                fontWeight: 600,
                              }}
                            >
                              ₹{strikePrice.toLocaleString("en-IN")}
                            </span>
                            <span style={{ color: "#64748b", fontSize: "0.78rem", fontWeight: 600 }}>
                              Per Night:
                            </span>
                          </div>
                          <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
                            <span
                              style={{
                                fontSize: "2.3rem",
                                fontWeight: 900,
                                color: "#0f172a",
                                lineHeight: 1,
                                letterSpacing: "-0.02em",
                              }}
                            >
                              ₹{finalBasePrice.toLocaleString("en-IN")}
                            </span>
                            <span
                              style={{
                                fontSize: "0.88rem",
                                color: "#64748b",
                                fontWeight: 600,
                              }}
                            >
                              + ₹{finalGst.toLocaleString("en-IN")} taxes & fees
                            </span>
                          </div>
                          <div
                            style={{
                              fontSize: "0.76rem",
                              color: "#059669",
                              fontWeight: 700,
                              marginTop: 4,
                            }}
                          >
                            ✓ Verified Live B2B Guaranteed Rate
                            {hotel?.marginPercentage ? ` (${hotel.marginPercentage}% Margin Applied)` : ""}
                          </div>
                        </div>
                      )}

                      {/* Capacity Exceeded Validation Warning */}
                      {isRoomSelected && !currentPricing.canBook && !isTripleCapIssue && (
                        <div
                          style={{
                            background: "#fef2f2",
                            border: "1px solid #fecaca",
                            color: "#991b1b",
                            padding: "8px 12px",
                            borderRadius: "10px",
                            fontSize: "0.82rem",
                            fontWeight: 700,
                            marginBottom: 14,
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                          }}
                        >
                          <span>⚠️</span>
                          <span>{currentPricing.validationError || "Room capacity exceeded for requested guests."}</span>
                        </div>
                      )}

                      {/* Main Action Button (MMT BOOK THIS NOW with StayBuddy Fluid Glass Animation) */}
                      {(hotel?.isBlockedForSelectedDates || (displayRoom?.availableRooms !== undefined && displayRoom.availableRooms <= 0)) ? (
                        <button
                          type="button"
                          className="btn"
                          disabled={true}
                          style={{
                            width: "100%",
                            fontSize: "0.95rem",
                            padding: "14px",
                            background: "#fee2e2",
                            color: "#991b1b",
                            border: "1px solid #fecaca",
                            marginBottom: 12,
                            fontWeight: 800,
                            cursor: "not-allowed",
                            borderRadius: "12px",
                          }}
                        >
                          🚫 Unavailable for Selected Dates
                        </button>
                      ) : bookingData.rooms > 1 && totalSelectedRoomsCount < bookingData.rooms ? (
                        <button
                          type="button"
                          className="btn fluid-glass-btn"
                          style={{
                            width: "100%",
                            fontSize: "0.98rem",
                            padding: "14px",
                            background: "#94a3b8",
                            color: "white",
                            border: "none",
                            marginBottom: 12,
                            textTransform: "uppercase",
                            fontWeight: 800,
                            cursor: "pointer",
                            borderRadius: "12px",
                          }}
                          onClick={() => {
                            const el = document.getElementById("rooms-section");
                            if (el) el.scrollIntoView({ behavior: "smooth" });
                          }}
                        >
                          Select {bookingData.rooms - totalSelectedRoomsCount} More Room{bookingData.rooms - totalSelectedRoomsCount > 1 ? "s" : ""}
                        </button>
                      ) : isTripleCapIssue || (isRoomSelected && !currentPricing.canBook) ? (
                        <button
                          type="button"
                          className="btn"
                          onClick={() => showTripleNotification(displayRoom?.type)}
                          style={{
                            width: "100%",
                            fontSize: "0.92rem",
                            padding: "14px",
                            background: "#fee2e2",
                            color: "#991b1b",
                            border: "1.5px solid #fca5a5",
                            marginBottom: 12,
                            fontWeight: 800,
                            cursor: "pointer",
                            borderRadius: "12px",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: 8,
                          }}
                        >
                          <span>🚫</span> No Space for Triple Occupancy
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn fluid-glass-btn"
                          style={{
                            width: "100%",
                            fontSize: "1.1rem",
                            padding: "15px",
                            background: "linear-gradient(135deg, #ff6b35 0%, #ea580c 50%, #f97316 100%)",
                            color: "white",
                            border: "none",
                            marginBottom: 12,
                            textTransform: "uppercase",
                            fontWeight: 900,
                            letterSpacing: "0.05em",
                            cursor: "pointer",
                            borderRadius: "12px",
                            boxShadow: "0 8px 24px -4px rgba(234, 88, 12, 0.45)",
                            position: "relative",
                            overflow: "hidden",
                          }}
                          onClick={() => {
                            openReview(displayRoom);
                          }}
                        >
                          <span className="fluid-glass-shimmer" />
                          <span style={{ position: "relative", zIndex: 2 }}>
                            BOOK THIS NOW
                          </span>
                        </button>
                      )}

                      {/* More options available with [ VIEW ALL (X) ] (MMT Photo 1) */}
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          paddingTop: 12,
                          borderTop: "1px solid #f1f5f9",
                        }}
                      >
                        <span style={{ fontSize: "0.82rem", color: "#475569", fontWeight: 600 }}>
                          More options available with
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const el = document.getElementById("rooms-section");
                            if (el) el.scrollIntoView({ behavior: "smooth" });
                          }}
                          style={{
                            background: "white",
                            border: "1.5px solid #2563eb",
                            color: "#2563eb",
                            padding: "5px 12px",
                            borderRadius: "8px",
                            fontSize: "0.78rem",
                            fontWeight: 800,
                            cursor: "pointer",
                            letterSpacing: "0.02em",
                          }}
                        >
                          VIEW ALL ({rooms?.length || 0})
                        </button>
                      </div>
                    </div>

                    {/* RATING SUMMARY CARD (MMT Photo 1) */}
                    <div
                      className="card rating-summary-card"
                      style={{
                        padding: "14px 18px",
                        borderRadius: "14px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        border: "1px solid #e2e8f0",
                        background: "#ffffff",
                        boxShadow: "0 2px 8px rgba(0, 0, 0, 0.04)",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                        <div
                          style={{
                            background: "#2563eb",
                            color: "white",
                            fontWeight: 800,
                            fontSize: "1.1rem",
                            padding: "6px 12px",
                            borderRadius: "10px",
                            lineHeight: 1.2,
                          }}
                        >
                          {hotel.avgRating ? Number(hotel.avgRating).toFixed(1) : "4.5"}
                        </div>
                        <div>
                          <div style={{ fontWeight: 800, fontSize: "0.92rem", color: "#0f172a" }}>
                            {(hotel.avgRating || 4.5) >= 4.5 ? "Very Good" : (hotel.avgRating || 4.5) >= 4 ? "Good" : "Pleasant"}
                          </div>
                          <div style={{ fontSize: "0.78rem", color: "var(--text-secondary)" }}>
                            ({hotel.totalReviews || reviews?.length || 184} ratings)
                          </div>
                        </div>
                      </div>
                      <a
                        href="#reviews-section"
                        onClick={(e) => {
                          e.preventDefault();
                          document.getElementById("reviews-section")?.scrollIntoView({ behavior: "smooth" });
                        }}
                        style={{
                          fontSize: "0.82rem",
                          fontWeight: 700,
                          color: "#2563eb",
                          textDecoration: "none",
                        }}
                      >
                        All Reviews →
                      </a>
                    </div>

                    {/* LOCATION SUMMARY CARD (MMT Photo 1) */}
                    <div
                      className="card location-summary-card"
                      style={{
                        padding: "14px 18px",
                        borderRadius: "14px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        border: "1px solid #e2e8f0",
                        background: "#ffffff",
                        boxShadow: "0 2px 8px rgba(0, 0, 0, 0.04)",
                        cursor: "pointer",
                        transition: "all 0.2s ease",
                      }}
                      onClick={() => {
                        const destinationQuery = encodeURIComponent(
                          `${hotel.name}, ${hotel.landmark || hotel.address || ""}, ${hotel.city || ""}`.trim()
                        );
                        window.open(`https://www.google.com/maps/dir/?api=1&destination=${destinationQuery}`, "_blank");
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = "#eff6ff";
                        e.currentTarget.style.borderColor = "#bfdbfe";
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = "#ffffff";
                        e.currentTarget.style.borderColor = "#e2e8f0";
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0, flex: 1, paddingRight: 8 }}>
                        <div
                          style={{
                            width: 40,
                            height: 40,
                            borderRadius: "10px",
                            background: "#eff6ff",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontSize: "1.25rem",
                            flexShrink: 0,
                          }}
                        >
                          📍
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div
                            style={{
                              fontWeight: 800,
                              fontSize: "0.92rem",
                              color: "#0f172a",
                              whiteSpace: "nowrap",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                            }}
                          >
                            {hotel.area ? `${hotel.area}, ` : ""}{hotel.city || "Prime Location"}
                          </div>
                          <div
                            style={{
                              fontSize: "0.78rem",
                              color: "var(--text-secondary)",
                              whiteSpace: "nowrap",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                            }}
                          >
                            {hotel.landmark ? `${hotel.landmark}` : (hotel.address || "Centrally located with easy transit")}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const destinationQuery = encodeURIComponent(
                            `${hotel.name}, ${hotel.landmark || hotel.address || ""}, ${hotel.city || ""}`.trim()
                          );
                          window.open(`https://www.google.com/maps/dir/?api=1&destination=${destinationQuery}`, "_blank");
                        }}
                        style={{
                          background: "#eff6ff",
                          border: "1px solid #bfdbfe",
                          borderRadius: "8px",
                          fontSize: "0.82rem",
                          fontWeight: 700,
                          color: "#1d4ed8",
                          cursor: "pointer",
                          padding: "6px 12px",
                          whiteSpace: "nowrap",
                          flexShrink: 0,
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 4,
                          boxShadow: "0 1px 3px rgba(37,99,235,0.1)",
                        }}
                      >
                        <span>📍 Get Directions</span>
                        <span>→</span>
                      </button>
                    </div>

                    {/* TRAIN + STAY PROMOTIONAL OFFER STRIP (MMT Photo 1) */}
                    <div
                      style={{
                        padding: "12px 16px",
                        borderRadius: "12px",
                        background: "linear-gradient(135deg, #f0fdf4, #dcfce7)",
                        border: "1px solid #bbf7d0",
                        display: "flex",
                        alignItems: "center",
                        gap: 10,
                      }}
                    >
                      <span style={{ fontSize: "1.2rem" }}>🚆</span>
                      <div style={{ fontSize: "0.8rem", color: "#166534", lineHeight: 1.4 }}>
                        <span style={{ fontWeight: 800 }}>First Stay Offer:</span> Save flat ₹150 on 1st booking with coupon{" "}
                        <span
                          style={{
                            fontWeight: 800,
                            color: "#15803d",
                            background: "rgba(255,255,255,0.7)",
                            padding: "1px 6px",
                            borderRadius: "4px",
                          }}
                        >
                          FIRST150
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })()}
          </div>
        </div>
      </div>
    {bookingStep === 1 && selectedRoom && (
      <div
              id="review-section"
              style={{
                background: "#f1f5f9",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                position: "fixed",
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                zIndex: 9999,
                width: "100%",
                height: "100%",
                overflowY: "auto",
                overflowX: "hidden",
              }}
            >
              {/* HEADER */}
              <div
                style={{
                  width: "100%",
                  background: "white",
                  borderBottom: "1px solid var(--border)",
                  display: "flex",
                  justifyContent: "center",
                  position: "sticky",
                  top: 0,
                  zIndex: 10,
                  boxShadow: "0 4px 6px -1px rgba(0, 0, 0, 0.05)",
                }}
              >
                <div
                  className="review-header-inner container"
                  style={{
                    width: "100%",
                    maxWidth: "1100px",
                  }}
                >
                  <div
                    style={{ display: "flex", alignItems: "center", gap: 16 }}
                  >
                    <button
                      onClick={closeReview}
                      className="btn btn-outline"
                      style={{
                        padding: "6px 16px",
                        fontSize: "0.9rem",
                        borderRadius: "var(--radius-md)",
                        background: "#f8fafc",
                        border: "1px solid var(--border)",
                      }}
                    >
                      ← Back
                    </button>
                    <h2
                      style={{ fontSize: "1.4rem", margin: 0, fontWeight: 800 }}
                    >
                      Review your Booking
                    </h2>
                  </div>
                  <div
                    style={{ display: "flex", alignItems: "center", gap: 16 }}
                  >
                    <div
                      style={{
                        background: "#ecfdf5",
                        color: "var(--success)",
                        padding: "6px 16px",
                        borderRadius: "var(--radius-full)",
                        fontSize: "0.85rem",
                        fontWeight: 700,
                        border: "1px solid #a7f3d0",
                      }}
                    >
                      ✓ 100% Refundable & Secure StayBuddy Guarantee
                    </div>
                  </div>
                </div>
              </div>

              {/* BODY CONTAINER */}
              <div
                className="review-booking-grid container"
                style={{
                  width: "100%",
                  maxWidth: "1100px",
                }}
              >
                {/* LEFT COLUMN */}
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "16px",
                  }}
                >
                  <div
                    className="card"
                    style={{
                      padding: "20px",
                      display: "flex",
                      justifyContent: "space-between",
                      borderRadius: "var(--radius-lg)",
                    }}
                  >
                    <div>
                      <h3
                        style={{
                          fontSize: "1.5rem",
                          marginBottom: 4,
                          fontWeight: 800,
                        }}
                      >
                        {hotel.name}
                      </h3>
                      <div
                        style={{
                          color: "var(--brand-500)",
                          fontSize: "0.9rem",
                          marginBottom: 8,
                        }}
                      >
                        {"⭐".repeat(hotel.starRating)}
                      </div>
                      <div
                        style={{
                          color: "var(--text-muted)",
                          fontSize: "0.85rem",
                          textTransform: "uppercase",
                          letterSpacing: "0.05em",
                          fontWeight: 600,
                        }}
                      >
                        {hotel.city}
                      </div>
                    </div>
                    {hotel.images?.[0] && (
                      <Image
                        src={hotel.images[0]}
                        alt={hotel.name}
                        width={140}
                        height={90}
                        style={{
                          objectFit: "cover",
                          borderRadius: "var(--radius-md)",
                          border: "1px solid var(--border)",
                        }}
                      />
                    )}
                  </div>

                  <div
                    className="card review-booking-dates-card"
                    style={{
                      padding: "12px 16px",
                      borderRadius: "var(--radius-lg)",
                    }}
                  >
                    <div
                      style={{
                        flex: 1,
                        display: "flex",
                        flexDirection: "column",
                        gap: 8,
                        justifyContent: "center",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                        }}
                      >
                        <div
                          onClick={() => {
                            closeReview();
                            setShowDatePicker(true);
                          }}
                          style={{ cursor: "pointer" }}
                        >
                          <div
                            style={{
                              fontSize: "0.68rem",
                              fontWeight: 800,
                              color: "var(--brand-600)",
                              textTransform: "uppercase",
                              letterSpacing: "0.04em",
                            }}
                          >
                            CHECK IN ✏️
                          </div>
                          <div
                            style={{
                              fontSize: "1.02rem",
                              fontWeight: 800,
                              color: "var(--text-primary)",
                              lineHeight: 1.25,
                              marginTop: 2,
                            }}
                          >
                            {bookingData.checkIn
                              ? (() => {
                                  const parts = bookingData.checkIn.split('-').map(Number);
                                  const d = parts.length === 3 ? new Date(parts[0], parts[1] - 1, parts[2]) : new Date(bookingData.checkIn);
                                  return d.toLocaleDateString("en-GB", {
                                    weekday: "short",
                                    day: "numeric",
                                    month: "short",
                                    year: "numeric",
                                  });
                                })()
                              : "-"}
                          </div>
                          <div
                            style={{
                              fontSize: "0.78rem",
                              color: "var(--text-secondary)",
                              fontWeight: 600,
                            }}
                          >
                            {hotel.checkInTime || "12:00 PM"}
                          </div>
                        </div>

                        <div
                          style={{
                            background: "#eff6ff",
                            border: "1px solid #bfdbfe",
                            padding: "3px 12px",
                            borderRadius: "var(--radius-full)",
                            fontSize: "0.74rem",
                            fontWeight: 800,
                            color: "#1e40af",
                            alignSelf: "center",
                          }}
                        >
                          {nights} NIGHT{nights > 1 ? "S" : ""}
                        </div>

                        <div
                          onClick={() => {
                            closeReview();
                            setShowDatePicker(true);
                          }}
                          style={{ textAlign: "right", cursor: "pointer" }}
                        >
                          <div
                            style={{
                              fontSize: "0.68rem",
                              fontWeight: 800,
                              color: "var(--brand-600)",
                              textTransform: "uppercase",
                              letterSpacing: "0.04em",
                            }}
                          >
                            CHECK OUT ✏️
                          </div>
                          <div
                            style={{
                              fontSize: "1.02rem",
                              fontWeight: 800,
                              color: "var(--text-primary)",
                              lineHeight: 1.25,
                              marginTop: 2,
                            }}
                          >
                            {bookingData.checkOut
                              ? (() => {
                                  const parts = bookingData.checkOut.split('-').map(Number);
                                  const d = parts.length === 3 ? new Date(parts[0], parts[1] - 1, parts[2]) : new Date(bookingData.checkOut);
                                  return d.toLocaleDateString("en-GB", {
                                    weekday: "short",
                                    day: "numeric",
                                    month: "short",
                                    year: "numeric",
                                  });
                                })()
                              : "-"}
                          </div>
                          <div
                            style={{
                              fontSize: "0.78rem",
                              color: "var(--text-secondary)",
                              fontWeight: 600,
                            }}
                          >
                            {hotel.checkOutTime || "11:00 AM"}
                          </div>
                        </div>
                      </div>

                      <hr
                        style={{
                          border: "none",
                          borderTop: "1px dashed var(--border)",
                          margin: "2px 0",
                        }}
                      />

                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          flexWrap: "wrap",
                          gap: 6,
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <span style={{ fontSize: "0.82rem", fontWeight: 700, color: "#1e293b" }}>
                            {nights} Night{nights > 1 ? "s" : ""} • {bookingData.rooms} Room{bookingData.rooms > 1 ? "s" : ""} • {bookingData.adults} Guest{bookingData.adults > 1 ? "s" : ""}
                          </span>

                          {bookingData.rooms === 1 && (
                            <div style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
                              <button
                                type="button"
                                onClick={() => {
                                  setOccupancy("single");
                                  setBookingData(prev => ({ ...prev, adults: 1, rooms: 1 }));
                                  updateUrlParams({ adults: 1, rooms: 1 });
                                }}
                                style={{
                                  padding: "2px 8px",
                                  borderRadius: 14,
                                  fontSize: "0.72rem",
                                  fontWeight: 700,
                                  cursor: "pointer",
                                  border: bookingData.adults === 1 ? "1.5px solid #ea580c" : "1px solid #cbd5e1",
                                  background: bookingData.adults === 1 ? "#fff7ed" : "#ffffff",
                                  color: bookingData.adults === 1 ? "#c2410c" : "#64748b",
                                  transition: "all 0.15s ease",
                                }}
                              >
                                👤 1 Adult
                              </button>
                              {isDoubleOccupancyAvailable(selectedRoom) ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOccupancy("double");
                                    setBookingData(prev => {
                                      const safeRooms = Math.min(prev.rooms, 2);
                                      updateUrlParams({ adults: 2, rooms: safeRooms });
                                      return { ...prev, adults: 2, rooms: safeRooms };
                                    });
                                  }}
                                  style={{
                                    padding: "2px 8px",
                                    borderRadius: 14,
                                    fontSize: "0.72rem",
                                    fontWeight: 700,
                                    cursor: "pointer",
                                    border: bookingData.adults === 2 ? "1.5px solid #ea580c" : "1px solid #cbd5e1",
                                    background: bookingData.adults === 2 ? "#fff7ed" : "#ffffff",
                                    color: bookingData.adults === 2 ? "#c2410c" : "#64748b",
                                    transition: "all 0.15s ease",
                                  }}
                                >
                                  👥 2 Adults
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    showTripleNotification(selectedRoom?.type, undefined, 'double');
                                  }}
                                  style={{
                                    padding: "2px 8px",
                                    borderRadius: 14,
                                    fontSize: "0.72rem",
                                    fontWeight: 700,
                                    cursor: "pointer",
                                    border: "1px dashed #fca5a5",
                                    background: "#fef2f2",
                                    color: "#991b1b",
                                    opacity: 0.85,
                                  }}
                                  title="Double occupancy not offered for this room"
                                >
                                  🚫 2 Adults (Unavailable)
                                </button>
                              )}
                              {isTripleOccupancyAvailable(selectedRoom) ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOccupancy("triple");
                                    setBookingData(prev => {
                                      const safeRooms = Math.min(prev.rooms, 3);
                                      updateUrlParams({ adults: 3, rooms: safeRooms });
                                      return { ...prev, adults: 3, rooms: safeRooms };
                                    });
                                  }}
                                  style={{
                                    padding: "2px 8px",
                                    borderRadius: 14,
                                    fontSize: "0.72rem",
                                    fontWeight: 700,
                                    cursor: "pointer",
                                    border: bookingData.adults === 3 ? "1.5px solid #ea580c" : "1px solid #cbd5e1",
                                    background: bookingData.adults === 3 ? "#fff7ed" : "#ffffff",
                                    color: bookingData.adults === 3 ? "#c2410c" : "#64748b",
                                    transition: "all 0.15s ease",
                                  }}
                                >
                                  👨‍👩‍👦 3 Adults
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    showTripleNotification(selectedRoom?.type, undefined, 'triple');
                                  }}
                                  style={{
                                    padding: "2px 8px",
                                    borderRadius: 14,
                                    fontSize: "0.72rem",
                                    fontWeight: 700,
                                    cursor: "pointer",
                                    border: "1px dashed #fca5a5",
                                    background: "#fef2f2",
                                    color: "#991b1b",
                                    opacity: 0.85,
                                  }}
                                  title="No space for triple occupancy in this room"
                                >
                                  🚫 3 Adults (Unavailable)
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        <div style={{ display: "flex", gap: 6 }}>
                          <button
                            onClick={() => {
                              closeReview();
                              setShowDatePicker(true);
                            }}
                            style={{
                              background: "#ecfdf5",
                              border: "1px solid #a7f3d0",
                              color: "var(--success)",
                              padding: "2px 10px",
                              borderRadius: "var(--radius-full)",
                              fontSize: "0.75rem",
                              fontWeight: 600,
                              cursor: "pointer",
                            }}
                          >
                            ✏️ Edit Dates
                          </button>
                          <button
                            onClick={() => {
                              closeReview();
                              setShowGuestPicker(true);
                            }}
                            style={{
                              background: "#eff6ff",
                              border: "1px solid #bfdbfe",
                              color: "var(--brand-600)",
                              padding: "2px 10px",
                              borderRadius: "var(--radius-full)",
                              fontSize: "0.75rem",
                              fontWeight: 600,
                              cursor: "pointer",
                            }}
                          >
                            ✏️ Edit Guests
                          </button>
                        </div>
                      </div>
                    </div>

                    <div
                      className="review-booking-dates-addon"
                      style={{
                        background: "#eff6ff",
                        borderRadius: "var(--radius-md)",
                        padding: "10px 12px",
                        border: "1px solid #bfdbfe",
                        display: "flex",
                        flexDirection: "column",
                        justifyContent: "center",
                      }}
                    >
                      <h4
                        style={{
                          color: "var(--brand-700)",
                          fontSize: "0.82rem",
                          fontWeight: 800,
                          margin: 0,
                          lineHeight: 1.25,
                        }}
                      >
                        Guaranteed Early Check-in/Late Check-out
                      </h4>
                      <p
                        style={{
                          fontSize: "0.72rem",
                          color: "var(--brand-600)",
                          margin: 0,
                          marginTop: 3,
                          lineHeight: 1.3,
                        }}
                      >
                        Opt for guaranteed early check-in/late check-out at an
                        extra cost
                      </p>
                      <button
                        style={{
                          marginTop: 6,
                          background: "white",
                          border: "1px solid var(--brand-400)",
                          color: "var(--brand-600)",
                          padding: "4px 8px",
                          borderRadius: "var(--radius-md)",
                          fontSize: "0.76rem",
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        Add Time Slot
                      </button>
                    </div>
                  </div>

                  <div
                    className="card"
                    style={{
                      padding: "20px",
                      borderRadius: "var(--radius-lg)",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "flex-start",
                        marginBottom: 12,
                      }}
                    >
                      <div>
                        <h3
                          style={{
                            fontSize: "1.25rem",
                            fontWeight: 800,
                            marginBottom: 4,
                          }}
                        >
                          {currentPricing.roomSummaryText || selectedRoom?.type || "Rooms"} {bookingData.rooms > 1 && !currentPricing.roomSummaryText ? `(${bookingData.rooms} Rooms)` : ""}
                        </h3>
                        <div
                          style={{
                            fontSize: "0.85rem",
                            color: "var(--text-muted)",
                          }}
                        >
                          {bookingData.adults} Adult{bookingData.adults > 1 ? "s" : ""}
                          {bookingData.rooms > 1 && currentPricing.summaryText
                            ? ` • ${currentPricing.summaryText}`
                            : ` • ${occupancy.toUpperCase()} OCCUPANCY`}
                        </div>
                      </div>
                      <a
                        href="#"
                        style={{
                          color: "var(--brand-600)",
                          fontSize: "0.85rem",
                          fontWeight: 700,
                          textDecoration: "none",
                        }}
                      >
                        See Inclusions
                      </a>
                    </div>

                    {selectedRoomsList.length > 1 && (
                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: 6,
                          padding: "10px 14px",
                          background: "#f8fafc",
                          borderRadius: "var(--radius-md)",
                          border: "1px solid var(--border)",
                          marginBottom: 14,
                        }}
                      >
                        <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--text-muted)", textTransform: "uppercase" }}>
                          Room Breakdown:
                        </div>
                        {selectedRoomsList.map((item, idx) => {
                          const roomTypeTotal = currentPricing.roomBreakdowns
                            ?.filter((rb) => rb.roomId === item.room._id)
                            .reduce((sum, rb) => sum + rb.pricePerNight, 0) || (item.pricePerNight * item.quantity);
                          return (
                            <div
                              key={idx}
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                fontSize: "0.88rem",
                              }}
                            >
                              <span style={{ fontWeight: 700 }}>
                                {item.quantity} × {item.room.type}
                              </span>
                              <span style={{ color: "var(--brand-600)", fontWeight: 700 }}>
                                ₹{roomTypeTotal.toLocaleString()}/night
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                    <ul
                      style={{
                        listStyle: "none",
                        padding: 0,
                        margin: 0,
                        fontSize: "0.9rem",
                        color: "var(--text-secondary)",
                        display: "flex",
                        flexDirection: "column",
                        gap: 8,
                      }}
                    >
                      <li
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <span>•</span> Room With Free Cancellation |{" "}
                        <strong style={{ color: "var(--text-primary)" }}>
                          {selectedRoom.ratePlan || "EP"}
                        </strong>
                      </li>
                      <li
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <span>⏱️</span> Early Check-In upto 2 hours (subject to
                        availability)
                      </li>
                      <li
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <span>☕</span> 5% off on Food & Beverages with
                        a-la-carte selection
                      </li>
                    </ul>
                  </div>

                  {/* REFUND TIMELINE */}
                  <div
                    className="card"
                    style={{
                      padding: "20px",
                      borderRadius: "var(--radius-lg)",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        fontSize: "0.85rem",
                        fontWeight: 700,
                        marginBottom: 8,
                      }}
                    >
                      <span style={{ color: "var(--success)" }}>
                        100% Refund
                      </span>
                      <span style={{ color: "#d97706" }}>Non Refundable</span>
                    </div>
                    <div
                      style={{
                        display: "flex",
                        height: "8px",
                        borderRadius: "4px",
                        overflow: "hidden",
                        marginBottom: 16,
                      }}
                    >
                      <div
                        style={{ flex: 1, background: "var(--success)" }}
                      ></div>
                      <div
                        style={{ width: "40px", background: "#fef08a" }}
                      ></div>
                    </div>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        fontSize: "0.75rem",
                        color: "var(--text-muted)",
                      }}
                    >
                      <div>
                        <strong style={{ color: "var(--text-primary)" }}>
                          NOW
                        </strong>
                        <br />
                        Pay ₹0
                      </div>
                      <div style={{ textAlign: "center" }}>
                        <strong style={{ color: "var(--text-primary)" }}>
                          {bookingData.checkIn
                            ? new Date(
                                new Date(bookingData.checkIn).getTime() -
                                  2 * 24 * 60 * 60 * 1000,
                              ).toLocaleDateString("en-GB", {
                                day: "numeric",
                                month: "short",
                              })
                            : "21 Jul"}
                        </strong>
                        <br />
                        11:59 PM (Pay remaining amount)
                      </div>
                      <div style={{ textAlign: "center" }}>
                        <strong style={{ color: "var(--text-primary)" }}>
                          {bookingData.checkIn
                            ? new Date(
                                new Date(bookingData.checkIn).getTime() -
                                  24 * 60 * 60 * 1000,
                              ).toLocaleDateString("en-GB", {
                                day: "numeric",
                                month: "short",
                              })
                            : "22 Jul"}
                        </strong>
                        <br />
                        12:59 PM
                      </div>
                      <div style={{ textAlign: "right" }}>
                        <strong style={{ color: "var(--text-primary)" }}>
                          {bookingData.checkIn
                            ? new Date(bookingData.checkIn).toLocaleDateString(
                                "en-GB",
                                { day: "numeric", month: "short" },
                              )
                            : "23 Jul"}
                        </strong>
                        <br />
                        12:59 PM Check-in
                      </div>
                    </div>
                  </div>

                  {/* GUEST DETAILS CARD */}
                  <div
                    className="card"
                    style={{
                      padding: "24px",
                      borderRadius: "var(--radius-lg)",
                    }}
                  >
                    <h3
                      style={{
                        fontSize: "1.5rem",
                        fontWeight: 800,
                        color: "#1e293b",
                        marginBottom: 20,
                      }}
                    >
                      Guest Details
                    </h3>

                    {!session && (
                      <div style={{
                        background: 'linear-gradient(135deg, #fff7ed 0%, #ffffff 100%)',
                        border: '1.5px solid #fdba74',
                        borderRadius: 'var(--radius-lg)',
                        padding: '16px 20px',
                        marginBottom: '22px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: 14,
                        boxShadow: '0 4px 15px rgba(234, 88, 12, 0.08)'
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                          <div style={{
                            width: 44,
                            height: 44,
                            borderRadius: 12,
                            background: 'white',
                            border: '1px solid #e2e8f0',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            boxShadow: '0 2px 6px rgba(0,0,0,0.06)',
                            flexShrink: 0
                          }}>
                            <svg width="22" height="22" viewBox="0 0 24 24">
                              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                            </svg>
                          </div>
                          <div>
                            <h4 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 800, color: '#0f172a' }}>
                              Sign in with Google to Auto-Fill & Proceed
                            </h4>
                            <p style={{ margin: '3px 0 0', fontSize: '0.82rem', color: '#64748b' }}>
                              Auto-fills your name, email & keeps your room selection without starting over.
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={handleQuickGoogleSignIn}
                          className="btn"
                          style={{
                            background: 'white',
                            border: '1.5px solid #cbd5e1',
                            borderRadius: 12,
                            padding: '10px 18px',
                            fontWeight: 800,
                            fontSize: '0.88rem',
                            color: '#0f172a',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 8,
                            cursor: 'pointer',
                            boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
                            whiteSpace: 'nowrap'
                          }}
                        >
                          <span>Continue with Google →</span>
                        </button>
                      </div>
                    )}

                    <div className="guest-form-row" style={{ marginBottom: 20 }}>
                      <div style={{ width: "90px" }}>
                        <label
                          style={{
                            display: "block",
                            fontSize: "0.8rem",
                            fontWeight: 700,
                            color: "#94a3b8",
                            textTransform: "uppercase",
                            marginBottom: 8,
                          }}
                        >
                          Title
                        </label>
                        <select
                          style={{
                            width: "100%",
                            padding: "12px 10px",
                            borderRadius: 8,
                            border: "1px solid #cbd5e1",
                            fontSize: "1rem",
                            color: "#334155",
                            backgroundColor: "#fff",
                            outline: "none",
                            appearance: "none",
                            backgroundImage:
                              "url('data:image/svg+xml;charset=US-ASCII,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2224%22%20height%3D%2224%22%20viewBox%3D%220%200%2024%2024%22%20fill%3D%22none%22%20stroke%3D%22%23334155%22%20stroke-width%3D%222%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%3Cpolyline%20points%3D%226%209%2012%2015%2018%209%22%3E%3C%2Fpolyline%3E%3C%2Fsvg%3E')",
                            backgroundRepeat: "no-repeat",
                            backgroundPosition: "right 8px center",
                            backgroundSize: "16px",
                          }}
                        >
                          <option>Mr</option>
                          <option>Mrs</option>
                          <option>Ms</option>
                        </select>
                      </div>
                      <div style={{ flex: 1 }}>
                        <label
                          style={{
                            display: "block",
                            fontSize: "0.8rem",
                            fontWeight: 700,
                            color: "#94a3b8",
                            textTransform: "uppercase",
                            marginBottom: 8,
                          }}
                        >
                          First Name <span style={{ color: "#ef4444" }}>*</span>
                        </label>
                        <input
                          type="text"
                          placeholder="First Name"
                          style={{
                            width: "100%",
                            padding: "12px 16px",
                            borderRadius: 8,
                            border: "1px solid #cbd5e1",
                            fontSize: "1rem",
                            color: "#334155",
                            outline: "none",
                            borderColor:
                              attemptedCheckout && !bookingData.guestFirstName
                                ? "#ef4444"
                                : "#cbd5e1",
                          }}
                          value={bookingData.guestFirstName}
                          onChange={(e) =>
                            setBookingData((p) => ({
                              ...p,
                              guestFirstName: e.target.value,
                            }))
                          }
                        />
                      </div>
                      <div style={{ flex: 1 }}>
                        <label
                          style={{
                            display: "block",
                            fontSize: "0.8rem",
                            fontWeight: 700,
                            color: "#94a3b8",
                            textTransform: "uppercase",
                            marginBottom: 8,
                          }}
                        >
                          Last Name <span style={{ color: "#ef4444" }}>*</span>
                        </label>
                        <input
                          type="text"
                          placeholder="Last Name"
                          style={{
                            width: "100%",
                            padding: "12px 16px",
                            borderRadius: 8,
                            border: "1px solid #cbd5e1",
                            fontSize: "1rem",
                            color: "#334155",
                            outline: "none",
                            borderColor:
                              attemptedCheckout && !bookingData.guestLastName
                                ? "#ef4444"
                                : "#cbd5e1",
                          }}
                          value={bookingData.guestLastName}
                          onChange={(e) =>
                            setBookingData((p) => ({
                              ...p,
                              guestLastName: e.target.value,
                            }))
                          }
                        />
                      </div>
                    </div>

                    <div className="guest-form-row" style={{ marginBottom: 24 }}>
                      <div style={{ flex: 1.1 }}>
                        <label
                          style={{
                            display: "block",
                            fontSize: "0.8rem",
                            fontWeight: 700,
                            color: "#94a3b8",
                            textTransform: "uppercase",
                            marginBottom: 8,
                          }}
                        >
                          Email Address{" "}
                          <span style={{ color: "#ef4444" }}>*</span>{" "}
                          <span
                            style={{
                              textTransform: "none",
                              fontSize: "0.75rem",
                              fontWeight: 500,
                              color: "#64748b",
                            }}
                          >
                            (Booking voucher will be sent to this email ID)
                          </span>
                        </label>
                        <input
                          type="email"
                          placeholder="Email"
                          style={{
                            width: "100%",
                            padding: "12px 16px",
                            borderRadius: 8,
                            border: "1px solid #cbd5e1",
                            fontSize: "1rem",
                            color: "#334155",
                            outline: "none",
                            borderColor:
                              attemptedCheckout && !bookingData.guestEmail
                                ? "#ef4444"
                                : "#cbd5e1",
                          }}
                          value={
                            bookingData.guestEmail || session?.user?.email || ""
                          }
                          onChange={(e) => {
                            const val = e.target.value;
                            setBookingData((p) => ({
                              ...p,
                              guestEmail: val,
                            }));
                            if (val && val.includes("@")) {
                              try {
                                localStorage.setItem("staybuddy_guest_email", val.trim().toLowerCase());
                              } catch (err) {}
                            }
                          }}
                        />
                      </div>
                      <div style={{ flex: 0.9 }}>
                        <label
                          style={{
                            display: "block",
                            fontSize: "0.8rem",
                            fontWeight: 700,
                            color: "#94a3b8",
                            textTransform: "uppercase",
                            marginBottom: 8,
                          }}
                        >
                          Mobile Number{" "}
                          <span style={{ color: "#ef4444" }}>*</span>
                        </label>
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            borderRadius: 8,
                            border: `1px solid ${
                              attemptedCheckout && !bookingData.guestPhone
                                ? "#ef4444"
                                : "#cbd5e1"
                            }`,
                            backgroundColor: "#fff",
                            overflow: "hidden",
                          }}
                        >
                          <select
                            style={{
                              width: "70px",
                              padding: "12px 8px 12px 12px",
                              border: "none",
                              borderRight: "1px solid #cbd5e1",
                              fontSize: "1rem",
                              color: "#334155",
                              backgroundColor: "transparent",
                              outline: "none",
                              appearance: "none",
                              backgroundImage:
                                "url('data:image/svg+xml;charset=US-ASCII,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2224%22%20height%3D%2224%22%20viewBox%3D%220%200%2024%2024%22%20fill%3D%22none%22%20stroke%3D%22%23334155%22%20stroke-width%3D%222%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%3Cpolyline%20points%3D%226%209%2012%2015%2018%209%22%3E%3C%2Fpolyline%3E%3C%2Fsvg%3E')",
                              backgroundRepeat: "no-repeat",
                              backgroundPosition: "right 4px center",
                              backgroundSize: "14px",
                            }}
                          >
                            <option>+91</option>
                          </select>
                          <input
                            type="tel"
                            placeholder="Contact Number"
                            style={{
                              flex: 1,
                              padding: "12px 16px",
                              border: "none",
                              fontSize: "1rem",
                              color: "#334155",
                              outline: "none",
                              backgroundColor: "transparent",
                            }}
                            value={bookingData.guestPhone}
                            onChange={(e) => handlePhoneUpdate(e.target.value)}
                            onBlur={(e) => {
                              const val = e.target.value.trim();
                              const userEmail = (bookingData.guestEmail || session?.user?.email || "").trim().toLowerCase();
                              if (userEmail && val) {
                                try {
                                  localStorage.setItem(`staybuddy_phone_${userEmail}`, val);
                                } catch (err) {}
                                fetch("/api/user/profile", {
                                  method: "POST",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({ email: userEmail, phone: val }),
                                }).catch(() => {});
                              }
                            }}
                          />
                        </div>
                      </div>
                    </div>

                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                        marginBottom: showGst ? 16 : 24,
                      }}
                    >
                      <input
                        type="checkbox"
                        id="gst-checkbox"
                        checked={showGst}
                        onChange={(e) => setShowGst(e.target.checked)}
                        style={{
                          width: 20,
                          height: 20,
                          borderRadius: 4,
                          accentColor: "#0284c7",
                          cursor: "pointer",
                        }}
                      />
                      <label
                        htmlFor="gst-checkbox"
                        style={{
                          fontSize: "1rem",
                          fontWeight: 700,
                          color: "#1e293b",
                          cursor: "pointer",
                          userSelect: "none",
                        }}
                      >
                        Enter GST Details{" "}
                        <span
                          style={{
                            color: "#94a3b8",
                            fontWeight: 500,
                          }}
                        >
                          (Optional)
                        </span>
                      </label>
                    </div>

                    {showGst && (
                      <div className="guest-form-row" style={{ marginBottom: 24 }}>
                        <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
                          <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, color: "#64748b", textTransform: "uppercase", marginBottom: 8 }}>
                            REGISTRATION NUMBER
                          </label>
                          <input
                            type="text"
                            placeholder="Enter Registration No."
                            style={{
                              width: "100%", padding: "12px 16px", borderRadius: 4, border: "1px solid #cbd5e1", fontSize: "1rem", color: "#334155", outline: "none",
                            }}
                            value={(bookingData as any).gstRegistrationNo || ""}
                            onChange={(e) => setBookingData(p => ({ ...p, gstRegistrationNo: e.target.value }))}
                          />
                        </div>
                        <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
                          <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, color: "#64748b", textTransform: "uppercase", marginBottom: 8 }}>
                            REGISTERED COMPANY NAME
                          </label>
                          <input
                            type="text"
                            placeholder="Enter Company Name"
                            style={{
                              width: "100%", padding: "12px 16px", borderRadius: 4, border: "1px solid #cbd5e1", fontSize: "1rem", color: "#334155", outline: "none",
                            }}
                            value={(bookingData as any).gstCompanyName || ""}
                            onChange={(e) => setBookingData(p => ({ ...p, gstCompanyName: e.target.value }))}
                          />
                        </div>
                        <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
                          <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, color: "#64748b", textTransform: "uppercase", marginBottom: 8 }}>
                            REGISTERED COMPANY ADDRESS
                          </label>
                          <input
                            type="text"
                            placeholder="Enter Company Address"
                            style={{
                              width: "100%", padding: "12px 16px", borderRadius: 4, border: "1px solid #cbd5e1", fontSize: "1rem", color: "#334155", outline: "none",
                            }}
                            value={(bookingData as any).gstCompanyAddress || ""}
                            onChange={(e) => setBookingData(p => ({ ...p, gstCompanyAddress: e.target.value }))}
                          />
                        </div>
                      </div>
                    )}

                    <button
                      style={{
                        color: "#0284c7",
                        background: "none",
                        border: "none",
                        fontWeight: 700,
                        fontSize: "1.05rem",
                        cursor: "pointer",
                        padding: 0,
                        marginBottom: 24,
                      }}
                    >
                      + Add Guest
                    </button>

                    {session && (
                      <div
                        style={{
                          background: "#ecfdf5",
                          color: "#065f46",
                          padding: "12px 16px",
                          borderRadius: "var(--radius-md)",
                          fontSize: "0.9rem",
                          fontWeight: 600,
                          display: "flex",
                          alignItems: "flex-start",
                          gap: 8,
                          wordBreak: "break-word",
                        }}
                      >
                        <span style={{ flexShrink: 0 }}>✅</span> 
                        <div style={{ minWidth: 0 }}>
                          Logged in as {session?.user?.email || (session?.user as any)?.phone || session?.user?.name}.
                          Traveller details prefilled & secret deals active!
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* RIGHT COLUMN */}
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "16px",
                  }}
                >
                  <div
                    className={`card price-breakup-card ${isHoldingCard ? 'card-holding-active' : ''}`}
                    style={{
                      borderRadius: "var(--radius-lg)",
                      maxWidth: "100%",
                      overflow: "hidden",
                      position: "relative",
                      transition: "all 0.2s ease",
                      border: isHoldingCard ? "2.5px solid #ea580c" : "1px solid var(--border)",
                      boxShadow: isHoldingCard 
                        ? "0 0 25px rgba(234, 88, 12, 0.4), 0 8px 20px -4px rgba(234, 88, 12, 0.25)" 
                        : "0 4px 6px -1px rgba(0,0,0,0.05)",
                      transform: isHoldingCard ? "scale(1.01)" : "none",
                      cursor: "pointer",
                      userSelect: "none",
                      WebkitUserSelect: "none",
                    }}
                    onMouseDown={startHoldCard}
                    onMouseUp={cancelHoldCard}
                    onMouseLeave={cancelHoldCard}
                    onTouchStart={startHoldCard}
                    onTouchEnd={cancelHoldCard}
                    onTouchCancel={cancelHoldCard}
                    onTouchMove={cancelHoldCard}
                  >
                    {/* Glowing Top Progress Bar during 5s hold */}
                    {isHoldingCard && (
                      <div
                        style={{
                          position: "absolute",
                          top: 0,
                          left: 0,
                          right: 0,
                          height: 6,
                          background: "rgba(241, 245, 249, 0.8)",
                          zIndex: 20,
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            height: "100%",
                            width: `${holdProgress}%`,
                            background: "linear-gradient(90deg, #f59e0b, #ea580c, #dc2626)",
                            transition: "width 0.04s linear",
                            boxShadow: "0 0 12px rgba(234, 88, 12, 0.8)",
                          }}
                        />
                      </div>
                    )}

                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        marginBottom: 20,
                        gap: 10,
                      }}
                    >
                      <div>
                        <h3
                          style={{
                            fontSize: "1.3rem",
                            margin: 0,
                            fontWeight: 800,
                            color: "#0f172a",
                          }}
                        >
                          Price Breakup
                        </h3>
                        {isHoldingCard ? (
                          <div
                            style={{
                              fontSize: "0.74rem",
                              color: "#c2410c",
                              fontWeight: 800,
                              marginTop: 4,
                              display: "flex",
                              alignItems: "center",
                              gap: 6,
                            }}
                          >
                            <span style={{ display: "inline-block" }}>⚡</span>
                            <span>Hold {Math.max(1, Math.ceil((5000 - (holdProgress / 100 * 5000)) / 1000))}s to generate Direct Pay Link...</span>
                          </div>
                        ) : (
                          <div
                            style={{
                              fontSize: "0.72rem",
                              color: "#64748b",
                              fontWeight: 600,
                              marginTop: 2,
                            }}
                          >
                            Tap & hold 5s to share direct pay link
                          </div>
                        )}
                      </div>

                      {/* Quick 1-Click Share Button (also opens modal immediately) */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setShowShareModal(true);
                        }}
                        style={{
                          background: "linear-gradient(135deg, #fff7ed 0%, #ffedd5 100%)",
                          border: "1.5px solid #fdba74",
                          color: "#c2410c",
                          padding: "6px 14px",
                          borderRadius: "20px",
                          fontSize: "0.78rem",
                          fontWeight: 800,
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                          cursor: "pointer",
                          boxShadow: "0 2px 6px rgba(234, 88, 12, 0.12)",
                          whiteSpace: "nowrap",
                          flexShrink: 0,
                          transition: "transform 0.15s ease",
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.transform = "scale(1.04)")}
                        onMouseLeave={(e) => (e.currentTarget.style.transform = "scale(1)")}
                        title="Share Direct Pay Link with Guest (or hold card 5s)"
                      >
                        <span>🔗 Share Pay Link</span>
                      </button>
                    </div>

                    <div
                      className="price-breakup-rows"
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: 16,
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "flex-start",
                        }}
                      >
                        <div>
                          <div
                            style={{
                              fontSize: "0.95rem",
                              color: "var(--text-primary)",
                              display: "flex",
                              alignItems: "center",
                              gap: 8,
                              fontWeight: 700,
                            }}
                          >
                            Base Price
                          </div>
                          <div
                            style={{
                              fontSize: "0.8rem",
                              color: "var(--text-muted)",
                              marginTop: 4,
                            }}
                          >
                            {bookingData.rooms} Room{bookingData.rooms > 1 ? "s" : ""} x {nights} Night
                            {nights > 1 ? "s" : ""}
                            {currentPricing.summaryText && (
                              <div
                                style={{
                                  color: "#2563eb",
                                  marginTop: 3,
                                  fontSize: "0.75rem",
                                  fontWeight: 600,
                                }}
                              >
                                {currentPricing.summaryText}
                              </div>
                            )}
                          </div>
                        </div>
                        <div style={{ fontSize: "1.1rem", fontWeight: 700 }}>
                          ₹{currentPricing.priceAfterDiscount.toLocaleString()}
                        </div>
                      </div>

                      {currentPricing.discountAmount > 0 && (
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            color: "var(--success)",
                            fontWeight: 700,
                            fontSize: "0.95rem",
                          }}
                        >
                          <div>Discount</div>
                          <div>
                            - ₹{currentPricing.discountAmount.toLocaleString()}
                          </div>
                        </div>
                      )}

                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          color: "var(--text-muted)",
                          fontSize: "0.9rem",
                        }}
                      >
                        <div>Taxes & Service Fees (5% GST) ℹ️</div>
                        <div>
                          ₹{currentPricing.gstAmount.toLocaleString()}
                        </div>
                      </div>

                      {couponDiscount > 0 && (
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            color: "#16a34a",
                            fontWeight: 700,
                            fontSize: "0.95rem",
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                            <span>⚡ 1st Booking Discount (Flat ₹150 Off)</span>
                            <span style={{ fontSize: "0.7rem", background: "#dcfce7", color: "#15803d", padding: "2px 6px", borderRadius: 4, fontWeight: 800 }}>
                              {appliedCoupon}
                            </span>
                          </div>
                          <div>
                            - ₹{couponDiscount.toLocaleString("en-IN")}
                          </div>
                        </div>
                      )}

                      <hr
                        style={{
                          border: "none",
                          borderTop: "1px solid var(--border)",
                          margin: "4px 0",
                        }}
                      />

                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                        }}
                      >
                        <div style={{ fontSize: "1.25rem", fontWeight: 800 }}>
                          Total Amount to be paid
                        </div>
                        <div
                          style={{
                            fontSize: "1.5rem",
                            fontWeight: 800,
                            color: "var(--text-primary)",
                          }}
                        >
                          ₹{Math.max(0, currentPricing.totalAmount - couponDiscount).toLocaleString("en-IN")}
                        </div>
                      </div>
                    </div>

                    {currentPricing.savingsAmount > 0 && (
                      <div
                        style={{
                          background: "#ecfdf5",
                          color: "var(--success)",
                          padding: "12px",
                          borderRadius: "var(--radius-md)",
                          textAlign: "center",
                          fontWeight: 700,
                          fontSize: "0.95rem",
                          marginTop: 16,
                          border: "1px solid #a7f3d0",
                        }}
                      >
                        🎉 You save ₹{currentPricing.savingsAmount.toLocaleString()}{" "}
                        on this booking!
                      </div>
                    )}

                    {bookingError && (
                      <div
                        className="alert alert-error"
                        style={{ marginTop: 16 }}
                      >
                        <span>⚠️</span> {bookingError}
                      </div>
                    )}
                  </div>

                  {/* COUPON CODES CARD */}
                  <div
                    className="card price-breakup-card"
                    style={{
                      borderRadius: "var(--radius-lg)",
                      maxWidth: "100%",
                      overflow: "hidden",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        marginBottom: 14,
                      }}
                    >
                      <h3
                        style={{
                          fontSize: "1.05rem",
                          fontWeight: 800,
                          margin: 0,
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                        }}
                      >
                        <span>🎟️</span> Coupon Codes
                      </h3>
                      {!appliedCoupon && (
                        <button
                          type="button"
                          onClick={() => {
                            setCouponCodeInput("FIRST150");
                            applyCouponCode("FIRST150");
                          }}
                          style={{
                            fontSize: "0.78rem",
                            color: "var(--brand-600)",
                            fontWeight: 700,
                            background: "none",
                            border: "none",
                            cursor: "pointer",
                            textDecoration: "underline",
                          }}
                        >
                          Apply FIRST150
                        </button>
                      )}
                    </div>

                    {appliedCoupon ? (
                      <div
                        style={{
                          background: "#f0fdf4",
                          border: "1.5px solid #86efac",
                          borderRadius: "10px",
                          padding: "12px 14px",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 10,
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          <span style={{ fontSize: "1.3rem" }}>🎉</span>
                          <div>
                            <div style={{ fontWeight: 800, color: "#166534", fontSize: "0.88rem" }}>
                              Coupon {appliedCoupon} Applied!
                            </div>
                            <div style={{ fontSize: "0.75rem", color: "#15803d", marginTop: 2 }}>
                              Flat ₹150 Off (-₹{couponDiscount.toLocaleString("en-IN")}) • Funded by StayBuddy Margin
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={removeCoupon}
                          style={{
                            background: "none",
                            border: "none",
                            color: "#dc2626",
                            fontWeight: 700,
                            fontSize: "0.82rem",
                            cursor: "pointer",
                            padding: "4px 8px",
                          }}
                        >
                          Remove
                        </button>
                      </div>
                    ) : (
                      <>
                        <div style={{ display: "flex", gap: 8 }}>
                          <input
                            type="text"
                            className="form-input"
                            value={couponCodeInput}
                            onChange={(e) => {
                              setCouponCodeInput(e.target.value.toUpperCase());
                              setCouponError("");
                            }}
                            placeholder="HAVE A COUPON CODE? (e.g. FIRST150)"
                            style={{
                              flex: 1,
                              minWidth: 0,
                              textTransform: "uppercase",
                              fontSize: "0.85rem",
                              fontWeight: 700,
                              letterSpacing: "0.04em",
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => applyCouponCode()}
                            disabled={couponLoading}
                            className="btn"
                            style={{
                              background: "linear-gradient(135deg, #ff6b35 0%, #ea580c 100%)",
                              color: "white",
                              fontWeight: 800,
                              border: "none",
                              padding: "0 20px",
                              borderRadius: "8px",
                              cursor: couponLoading ? "wait" : "pointer",
                            }}
                          >
                            {couponLoading ? "Checking..." : "APPLY"}
                          </button>
                        </div>

                        {couponError && (
                          <div style={{ fontSize: "0.78rem", color: "#dc2626", fontWeight: 600, marginTop: 8, display: "flex", alignItems: "center", gap: 4 }}>
                            <span>⚠️</span> {couponError}
                          </div>
                        )}

                        {/* Quick 1st booking prompt */}
                        <div
                          onClick={() => {
                            setCouponCodeInput("FIRST150");
                            applyCouponCode("FIRST150");
                          }}
                          style={{
                            marginTop: 10,
                            padding: "8px 12px",
                            background: "#fff7ed",
                            border: "1px dashed #fdba74",
                            borderRadius: "8px",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            cursor: "pointer",
                            fontSize: "0.78rem",
                          }}
                        >
                          <span style={{ color: "#c2410c", fontWeight: 700 }}>
                            ⚡ First time on StayBuddy? Tap to apply <strong>FIRST150</strong> for flat ₹150 off!
                          </span>
                          <span style={{ color: "#ea580c", fontWeight: 800 }}>APPLY ›</span>
                        </div>
                      </>
                    )}
                  </div>

                  <div
                    style={{
                      background: "#fef2f2",
                      border: "1px solid #fecaca",
                      borderRadius: "var(--radius-lg)",
                      padding: "20px",
                    }}
                  >
                    <h4
                      style={{
                        color: "#b91c1c",
                        fontSize: "1.1rem",
                        fontWeight: 800,
                        marginBottom: 12,
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                      }}
                    >
                      <svg
                        width="20"
                        height="20"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.5"
                      >
                        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                        <path d="m9 12 2 2 4-4" />
                      </svg>
                      Cancellation & Refund Policy
                    </h4>
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: 12,
                        fontSize: "0.85rem",
                        color: "#991b1b",
                        lineHeight: 1.5,
                      }}
                    >
                      <div>
                        <strong style={{ fontWeight: 800 }}>
                          100% Refund:
                        </strong>{" "}
                        If cancelled at least <strong>48 hours</strong> prior to
                        check-in.
                      </div>
                      <div>
                        <strong style={{ fontWeight: 800 }}>50% Refund:</strong>{" "}
                        If cancelled between <strong>24 to 48 hours</strong>{" "}
                        prior to check-in.
                      </div>
                      <div>
                        <strong style={{ fontWeight: 800 }}>
                          Non-Refundable:
                        </strong>{" "}
                        If cancelled within <strong>24 hours</strong> of
                        check-in time.
                      </div>
                    </div>
                  </div>

                  {/* PROCEED TO PAY BUTTON (Desktop Only - on Mobile, the bottom sticky bar handles payment) */}
                  <div
                    className="hide-mobile"
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 8,
                      marginTop: 8,
                    }}
                  >
                    <button
                      className="btn btn-primary btn-lg"
                      style={{
                        width: "100%",
                        padding: "16px",
                        fontSize: "1.2rem",
                        borderRadius: "var(--radius-lg)",
                        background: "#2563eb",
                        border: "none",
                        boxShadow: "0 8px 16px rgba(37,99,235,0.3)",
                        display: "flex",
                        justifyContent: "center",
                        alignItems: "center",
                        gap: 8,
                      }}
                      onClick={handleBooking}
                      disabled={bookingLoading}
                    >
                      {bookingLoading ? (
                        <>
                          <div
                            className="spinner"
                            style={{
                              width: 18,
                              height: 18,
                              borderColor: "rgba(255,255,255,0.3)",
                              borderTopColor: "white",
                            }}
                          />{" "}
                          Processing...
                        </>
                      ) : (
                        <>
                          🚀 PROCEED TO PAY{" "}
                          <span
                            style={{
                              background: "rgba(255,255,255,0.2)",
                              padding: "2px 8px",
                              borderRadius: "var(--radius-sm)",
                            }}
                          >
                            ₹{bottomBarPrice.toLocaleString('en-IN')}
                          </span>
                        </>
                      )}
                    </button>
                    <div
                      style={{
                        fontSize: "0.75rem",
                        color: "var(--text-muted)",
                        textAlign: "center",
                        display: "flex",
                        justifyContent: "center",
                        alignItems: "center",
                        gap: 4,
                      }}
                    >
                      <span>🔒</span> Safe & Secure Checkout • End-to-End
                      Encrypted
                    </div>
                    {!session && (
                      <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'center', width: '100%' }}>
                        <button
                          type="button"
                          onClick={handleQuickGoogleSignIn}
                          className="btn"
                          style={{
                            width: "100%",
                            padding: "12px",
                            fontSize: "0.92rem",
                            borderRadius: "var(--radius-lg)",
                            background: "white",
                            border: "1.5px solid #cbd5e1",
                            color: "#0f172a",
                            fontWeight: 700,
                            display: "flex",
                            justifyContent: "center",
                            alignItems: "center",
                            gap: 8,
                            boxShadow: "0 2px 6px rgba(0,0,0,0.06)",
                            cursor: "pointer"
                          }}
                        >
                          <svg width="18" height="18" viewBox="0 0 24 24">
                            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                          </svg>
                          <span>Sign in with Google to Book Faster</span>
                        </button>
                        <span style={{ fontSize: "0.75rem", color: "var(--text-muted)", textAlign: "center" }}>
                          Keeps your selected room and dates intact without starting over.
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {bookingStep === 2 && (
            <div className="card fade-in" style={{ textAlign: "center" }}>
              <div className="card-body">
                <div style={{ fontSize: "4rem", marginBottom: 16 }}>🎉</div>
                <h3 style={{ color: "var(--success)", marginBottom: 8 }}>
                  Booking Confirmed!
                </h3>
                <p style={{ color: "var(--text-secondary)", marginBottom: 20 }}>
                  Your reservation at <strong>{hotel.name}</strong> is
                  confirmed. A confirmation email will be sent shortly.
                </p>
                <div style={{ display: "flex", gap: "10px", justifyContent: "center" }}>
                  <Link
                    href="/my-bookings"
                    className="btn btn-primary"
                  >
                    View My Bookings →
                  </Link>
                  {confirmedBookingId && (
                    <Link
                      href={`/invoice/${confirmedBookingId}`}
                      className="btn btn-secondary"
                      style={{ backgroundColor: 'var(--brand-500)', color: 'white', borderColor: 'var(--brand-500)' }}
                    >
                      📄 Tax Invoice
                    </Link>
                  )}
                </div>
              </div>
            </div>
          )}
      {/* Room Details Modal */}
      {roomDetailsModal && (
        <>
          <div
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(0,0,0,0.7)",
              backdropFilter: "blur(6px)",
              zIndex: 20000,
            }}
            onClick={() => setRoomDetailsModal(null)}
          />
          <div
            className="fade-in"
            style={{
              position: "fixed",
              top: "50%",
              left: "50%",
              transform: "translate(-50%, -50%)",
              background: "#ffffff",
              borderRadius: "24px",
              width: "92%",
              maxWidth: 720,
              maxHeight: "90vh",
              overflowY: "auto",
              overflowX: "hidden",
              zIndex: 20001,
              boxShadow: "0 30px 80px rgba(0,0,0,0.55)",
              padding: 0,
            }}
          >
            {/* End-to-End Room Photo Hero (Edge-to-Edge with Zero Gaps) */}
            {roomDetailsModal.images && roomDetailsModal.images.length > 0 ? (
              <div
                className="room-details-hero"
                style={{
                  position: "relative",
                  width: "100%",
                  aspectRatio: "16 / 10",
                  maxHeight: 380,
                  background: "#f1f5f9",
                  overflow: "hidden",
                }}
              >
                <Image
                  src={roomDetailsModal.images[modalImageIndex]}
                  alt={roomDetailsModal.type}
                  fill
                  priority
                  sizes="(max-width: 768px) 100vw, 820px"
                  style={{
                    objectFit: "cover",
                    objectPosition: "center",
                    width: "100%",
                    height: "100%",
                    position: "absolute",
                    inset: 0,
                  }}
                  unoptimized
                />

                {/* Floating Glass Close Button */}
                <button
                  type="button"
                  onClick={() => setRoomDetailsModal(null)}
                  aria-label="Close"
                  style={{
                    position: "absolute",
                    top: 14,
                    right: 14,
                    background: "rgba(15, 23, 42, 0.7)",
                    backdropFilter: "blur(8px)",
                    WebkitBackdropFilter: "blur(8px)",
                    border: "1px solid rgba(255, 255, 255, 0.3)",
                    borderRadius: "50%",
                    width: 36,
                    height: 36,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: "pointer",
                    color: "#ffffff",
                    fontSize: "1rem",
                    fontWeight: 800,
                    zIndex: 10,
                    boxShadow: "0 4px 12px rgba(0,0,0,0.35)",
                  }}
                >
                  ✕
                </button>

                {/* Scoped Full Screen Button (Shows ONLY this room's photos) */}
                <div
                  style={{
                    position: "absolute",
                    bottom: 14,
                    right: 14,
                    background: "rgba(15, 23, 42, 0.75)",
                    backdropFilter: "blur(8px)",
                    color: "#ffffff",
                    padding: "6px 14px",
                    borderRadius: 20,
                    fontSize: "0.8rem",
                    fontWeight: 700,
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    border: "1px solid rgba(255,255,255,0.25)",
                    boxShadow: "0 4px 12px rgba(0,0,0,0.3)",
                    cursor: "pointer",
                    zIndex: 5,
                  }}
                  onClick={() => {
                    const roomPhotosList = (roomDetailsModal.images || []).map((url: string, i: number) => ({
                      url,
                      label: `${roomDetailsModal.type} • Photo ${i + 1} of ${roomDetailsModal.images.length}`,
                    }));
                    setRoomDetailsModal(null);
                    openPhotoViewer(modalImageIndex, roomPhotosList, 'single');
                  }}
                >
                  <span>⤢ View Full Screen</span>
                </div>

                {roomDetailsModal.images.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setModalImageIndex((prev) =>
                          prev === 0 ? roomDetailsModal.images.length - 1 : prev - 1
                        );
                      }}
                      style={{
                        position: "absolute",
                        left: 12,
                        top: "50%",
                        transform: "translateY(-50%)",
                        background: "rgba(15, 23, 42, 0.65)",
                        backdropFilter: "blur(6px)",
                        border: "1px solid rgba(255,255,255,0.25)",
                        borderRadius: "50%",
                        width: 38,
                        height: 38,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        cursor: "pointer",
                        color: "#ffffff",
                        fontSize: "1.2rem",
                        zIndex: 5,
                      }}
                    >
                      ←
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setModalImageIndex((prev) =>
                          prev === roomDetailsModal.images.length - 1 ? 0 : prev + 1
                        );
                      }}
                      style={{
                        position: "absolute",
                        right: 12,
                        top: "50%",
                        transform: "translateY(-50%)",
                        background: "rgba(15, 23, 42, 0.65)",
                        backdropFilter: "blur(6px)",
                        border: "1px solid rgba(255,255,255,0.25)",
                        borderRadius: "50%",
                        width: 38,
                        height: 38,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        cursor: "pointer",
                        color: "#ffffff",
                        fontSize: "1.2rem",
                        zIndex: 5,
                      }}
                    >
                      →
                    </button>
                    <div
                      style={{
                        position: "absolute",
                        bottom: 14,
                        left: 14,
                        background: "rgba(15, 23, 42, 0.75)",
                        backdropFilter: "blur(8px)",
                        color: "#ffffff",
                        padding: "4px 12px",
                        borderRadius: 20,
                        fontSize: "0.78rem",
                        fontWeight: 700,
                        border: "1px solid rgba(255,255,255,0.2)",
                        zIndex: 5,
                      }}
                    >
                      {modalImageIndex + 1} / {roomDetailsModal.images.length} Photos
                    </div>
                  </>
                )}
              </div>
            ) : (
              <div
                style={{
                  position: "relative",
                  width: "100%",
                  height: 160,
                  background: "linear-gradient(135deg, #fed7aa 0%, #ea580c 100%)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: "3rem",
                }}
              >
                🏨
                <button
                  type="button"
                  onClick={() => setRoomDetailsModal(null)}
                  style={{
                    position: "absolute",
                    top: 14,
                    right: 14,
                    background: "rgba(0,0,0,0.5)",
                    color: "#ffffff",
                    border: "none",
                    borderRadius: "50%",
                    width: 34,
                    height: 34,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: "pointer",
                    fontSize: "0.95rem",
                    fontWeight: 700,
                  }}
                >
                  ✕
                </button>
              </div>
            )}

            {/* Modal Body Container with Clean Padding */}
            <div style={{ padding: "22px 24px", paddingBottom: "max(24px, env(safe-area-inset-bottom))" }}>

            <h2 style={{ fontSize: "1.5rem", marginBottom: 8 }}>
              {roomDetailsModal.type}
            </h2>
            <p style={{ color: "var(--text-muted)", marginBottom: 20 }}>
              {roomDetailsModal.description}
            </p>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))",
                gap: 12,
                marginBottom: 24,
                padding: "16px",
                background: "var(--bg-secondary)",
                borderRadius: "var(--radius-lg)",
              }}
            >
              <div>
                <span
                  style={{
                    fontSize: "0.8rem",
                    color: "var(--text-muted)",
                    display: "block",
                    marginBottom: 4,
                  }}
                >
                  BED TYPE
                </span>
                <span style={{ fontWeight: 600 }}>
                  🛏️ {getRoomBedLabel(roomDetailsModal)}
                </span>
              </div>
              <div>
                <span
                  style={{
                    fontSize: "0.8rem",
                    color: "var(--text-muted)",
                    display: "block",
                    marginBottom: 4,
                  }}
                >
                  CAPACITY
                </span>
                <span style={{ fontWeight: 600 }}>
                  👥 Max {getRoomMaxOccupancy(roomDetailsModal)} {getRoomMaxOccupancy(roomDetailsModal) === 1 ? 'Guest (Single Only)' : isTripleOccupancyAvailable(roomDetailsModal) ? 'Guests (1-3 Guests)' : 'Guests (1-2 Guests)'}
                </span>
              </div>
              {roomDetailsModal.size && (
                <div>
                  <span
                    style={{
                      fontSize: "0.8rem",
                      color: "var(--text-muted)",
                      display: "block",
                      marginBottom: 4,
                    }}
                  >
                    ROOM SIZE
                  </span>
                  <span style={{ fontWeight: 600 }}>
                    📐 {roomDetailsModal.size} m²
                  </span>
                </div>
              )}
              {roomDetailsModal.ratePlan && (
                <div>
                  <span
                    style={{
                      fontSize: "0.8rem",
                      color: "var(--text-muted)",
                      display: "block",
                      marginBottom: 4,
                    }}
                  >
                    MEAL PLAN
                  </span>
                  <span style={{ fontWeight: 600, color: roomDetailsModal.ratePlan === 'EP' ? 'var(--text-secondary)' : 'var(--success)' }}>
                    {roomDetailsModal.ratePlan === 'CP' ? '🍳 Free Breakfast Included (CP)' : roomDetailsModal.ratePlan === 'MAP' ? '🍽️ Breakfast & Dinner Included (MAP)' : roomDetailsModal.ratePlan === 'AP' ? '🍴 All Meals Included (AP)' : '☕ Room Only - No Breakfast (EP)'}
                  </span>
                </div>
              )}
            </div>

            <h3 style={{ fontSize: "1.1rem", marginBottom: 12 }}>
              Room Amenities
            </h3>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: 8,
                marginBottom: 32,
              }}
            >
              {roomDetailsModal.amenities &&
                roomDetailsModal.amenities.map((am: string) => (
                  <span
                    key={am}
                    style={{
                      border: "1px solid var(--border)",
                      padding: "6px 12px",
                      borderRadius: "var(--radius-full)",
                      fontSize: "0.85rem",
                      fontWeight: 500,
                    }}
                  >
                    ✓ {am}
                  </span>
                ))}
            </div>

            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                borderTop: "1px solid var(--border)",
                paddingTop: 20,
                marginTop: "auto",
              }}
            >
              <div>
                <span
                  style={{ fontSize: "0.85rem", color: "var(--text-muted)" }}
                >
                  Price per night {bookingData.rooms > 1 ? `(${bookingData.rooms} Rooms, ${bookingData.adults} Adults)` : ""}
                </span>
                {bookingData.rooms === 1 && !isOccupancySupportedForRoom(roomDetailsModal, bookingData.adults) ? (
                  <div>
                    <div
                      style={{
                        fontSize: "1.2rem",
                        fontWeight: 800,
                        color: "#dc2626",
                      }}
                    >
                      {bookingData.adults === 3 ? "No Triple Rate" : bookingData.adults === 2 ? "No Double Rate" : "Rate Unavailable"}
                    </div>
                    <div style={{ fontSize: "0.78rem", color: "#64748b" }}>
                      {bookingData.adults === 3
                        ? `Max ${getRoomMaxOccupancy(roomDetailsModal)} guests allowed`
                        : bookingData.adults === 2
                        ? "Single Occupancy Only"
                        : "Rate not configured"}
                    </div>
                  </div>
                ) : (
                  <div
                    style={{
                      fontSize: "1.5rem",
                      fontWeight: 800,
                      color: "var(--brand-600)",
                    }}
                  >
                    ₹{getRoomPrice(roomDetailsModal).toLocaleString()}
                  </div>
                )}
              </div>
              <div style={{ display: "flex", gap: 12 }}>
                <button
                  className="btn btn-outline"
                  onClick={() => setRoomDetailsModal(null)}
                >
                  Close
                </button>
                {bookingData.rooms === 1 && !isOccupancySupportedForRoom(roomDetailsModal, bookingData.adults) ? (
                  bookingData.adults === 2 && getRoomMaxOccupancy(roomDetailsModal) === 1 ? (
                    <button
                      type="button"
                      className="btn"
                      style={{
                        background: "linear-gradient(135deg, #fb923c, #ea580c)",
                        color: "#ffffff",
                        border: "none",
                        fontWeight: 800,
                        cursor: "pointer",
                        boxShadow: "0 2px 8px rgba(234, 88, 12, 0.35)",
                      }}
                      onClick={() => {
                        const room = roomDetailsModal;
                        setRoomDetailsModal(null);
                        switchToSingleOccupancy();
                        setSelectedRoom(room);
                        setSelectedRoomsMap({ [room._id]: 1 });
                        setTimeout(() => openReview(room), 100);
                      }}
                    >
                      👥 Switch to 1 Guest & Select
                    </button>
                  ) : bookingData.adults === 3 && getRoomMaxOccupancy(roomDetailsModal) === 2 ? (
                    <button
                      type="button"
                      className="btn"
                      style={{
                        background: "linear-gradient(135deg, #fb923c, #ea580c)",
                        color: "#ffffff",
                        border: "none",
                        fontWeight: 800,
                        cursor: "pointer",
                        boxShadow: "0 2px 8px rgba(234, 88, 12, 0.35)",
                      }}
                      onClick={() => {
                        const room = roomDetailsModal;
                        setRoomDetailsModal(null);
                        switchToDoubleOccupancy();
                        setSelectedRoom(room);
                        setSelectedRoomsMap({ [room._id]: 1 });
                        setTimeout(() => openReview(room), 100);
                      }}
                    >
                      👥 Switch to 2 Guests & Select
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn"
                      style={{
                        background: "#fee2e2",
                        color: "#991b1b",
                        border: "1px solid #fca5a5",
                        fontWeight: 800,
                      }}
                      onClick={() => {
                        const roomType = roomDetailsModal.type;
                        const occType = bookingData.adults === 3 ? 'triple' : bookingData.adults === 2 ? 'double' : 'single';
                        setRoomDetailsModal(null);
                        showTripleNotification(roomType, undefined, occType);
                      }}
                    >
                      {bookingData.adults === 3 ? "🚫 No Space for 3 Guests" : bookingData.adults === 2 ? "🚫 1 Guest Max (No Double Rate)" : "🚫 Rate Unavailable"}
                    </button>
                  )
                ) : (
                  <button
                    className="btn btn-primary"
                    onClick={() => {
                      const room = roomDetailsModal;
                      setRoomDetailsModal(null);
                      if (bookingData.rooms === 1) {
                        setTimeout(() => openReview(room), 100);
                      } else {
                        handleAddRoom(room);
                      }
                    }}
                  >
                    {bookingData.rooms > 1 ? "+ Add this Room" : "Select this Room"}
                  </button>
                )}
              </div>
            </div>
            </div>
          </div>
        </>
      )}

      {/* DIRECT GUEST PAY LINK SHARE MODAL */}
      {showShareModal && (
        <>
          <div
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(15, 23, 42, 0.75)",
              backdropFilter: "blur(6px)",
              WebkitBackdropFilter: "blur(6px)",
              zIndex: 30000,
              animation: "fadeIn 0.2s ease-out",
            }}
            onClick={() => setShowShareModal(false)}
          />
          <div
            className="fade-in"
            style={{
              position: "fixed",
              top: "50%",
              left: "50%",
              transform: "translate(-50%, -50%)",
              background: "#ffffff",
              borderRadius: "24px",
              width: "92%",
              maxWidth: 540,
              maxHeight: "92vh",
              overflowY: "auto",
              overflowX: "hidden",
              zIndex: 30001,
              boxShadow: "0 25px 60px -15px rgba(0, 0, 0, 0.35), 0 0 0 1px rgba(255, 255, 255, 0.15)",
              boxSizing: "border-box",
            }}
          >
            {/* Header with StayBuddy Orange Gradient */}
            <div
              style={{
                background: "linear-gradient(135deg, #ea580c 0%, #c2410c 100%)",
                padding: "24px 26px",
                color: "white",
                position: "relative",
              }}
            >
              <button
                type="button"
                onClick={() => setShowShareModal(false)}
                style={{
                  position: "absolute",
                  top: 18,
                  right: 18,
                  background: "rgba(255, 255, 255, 0.2)",
                  border: "none",
                  color: "white",
                  width: 32,
                  height: 32,
                  borderRadius: "50%",
                  cursor: "pointer",
                  fontSize: "1.2rem",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  transition: "background 0.15s ease",
                }}
                onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(255, 255, 255, 0.35)")}
                onMouseLeave={(e) => (e.currentTarget.style.background = "rgba(255, 255, 255, 0.2)")}
              >
                ✕
              </button>
              <div style={{ display: "inline-flex", alignItems: "center", gap: 8, background: "rgba(255,255,255,0.18)", padding: "4px 10px", borderRadius: 20, fontSize: "0.72rem", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 8 }}>
                <span>⚡ Instant Checkout</span>
              </div>
              <h2 style={{ fontSize: "1.45rem", fontWeight: 900, margin: 0, letterSpacing: "-0.02em" }}>
                Direct Guest Pay Link
              </h2>
              <p style={{ margin: "6px 0 0 0", fontSize: "0.85rem", opacity: 0.92, lineHeight: 1.4 }}>
                Send this link to any guest. They land straight on checkout to review and pay with 1 click.
              </p>
            </div>

            {/* Modal Body */}
            <div style={{ padding: "24px 26px" }}>
              {/* Reservation Snapshot Card */}
              <div
                style={{
                  background: "#f8fafc",
                  border: "1px solid #e2e8f0",
                  borderRadius: 16,
                  padding: "16px 18px",
                  marginBottom: 20,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 8 }}>
                  <div>
                    <div style={{ fontSize: "1.05rem", fontWeight: 800, color: "#0f172a" }}>
                      {hotel?.name || "StayBuddy Hotel"}
                    </div>
                    <div style={{ fontSize: "0.8rem", color: "#64748b", marginTop: 2 }}>
                      📍 {hotel?.city || "India"} • {nights} Night{nights > 1 ? "s" : ""}
                    </div>
                  </div>
                  <span style={{ background: "#ecfdf5", color: "#047857", border: "1px solid #a7f3d0", fontSize: "0.72rem", fontWeight: 800, padding: "3px 8px", borderRadius: 6 }}>
                    ✓ Ready to Pay
                  </span>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 12, paddingTop: 12, borderTop: "1px dashed #cbd5e1", fontSize: "0.82rem" }}>
                  <div>
                    <span style={{ color: "#64748b" }}>Room:</span>{" "}
                    <strong style={{ color: "#0f172a" }}>{selectedRoom?.type || "Standard Room"}</strong>
                  </div>
                  <div>
                    <span style={{ color: "#64748b" }}>Occupancy:</span>{" "}
                    <strong style={{ color: "#0f172a" }}>{currentPricing.summaryText || `${bookingData.rooms} Room(s)`}</strong>
                  </div>
                  <div>
                    <span style={{ color: "#64748b" }}>Check-In:</span>{" "}
                    <strong style={{ color: "#0f172a" }}>{bookingData.checkIn}</strong>
                  </div>
                  <div>
                    <span style={{ color: "#64748b" }}>Check-Out:</span>{" "}
                    <strong style={{ color: "#0f172a" }}>{bookingData.checkOut}</strong>
                  </div>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 14, paddingTop: 12, borderTop: "1px solid #e2e8f0" }}>
                  <span style={{ fontSize: "0.85rem", fontWeight: 700, color: "#475569" }}>
                    Payable Amount:
                  </span>
                  <span style={{ fontSize: "1.4rem", fontWeight: 900, color: "#ea580c" }}>
                    ₹{Math.max(0, currentPricing.totalAmount - couponDiscount).toLocaleString("en-IN")}
                  </span>
                </div>
              </div>

              {/* Guest Details Toggle Checkbox */}
              {(bookingData.guestFirstName || bookingData.guestPhone || bookingData.guestEmail) && (
                <label
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    marginBottom: 20,
                    cursor: "pointer",
                    background: "#fff7ed",
                    border: "1px solid #ffedd5",
                    padding: "10px 14px",
                    borderRadius: 12,
                    fontSize: "0.84rem",
                    color: "#9a3412",
                    fontWeight: 600,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={includeGuestDetailsInShare}
                    onChange={(e) => setIncludeGuestDetailsInShare(e.target.checked)}
                    style={{ width: 16, height: 16, accentColor: "#ea580c", cursor: "pointer" }}
                  />
                  <span>
                    Include pre-filled guest details ({bookingData.guestFirstName || "Guest"}{bookingData.guestPhone ? ` • ${bookingData.guestPhone}` : ""})
                  </span>
                </label>
              )}

              {/* Primary Sharing Action Buttons */}
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {/* 1. Share on WhatsApp */}
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(getWhatsAppShareText())}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    background: "#25D366",
                    color: "#ffffff",
                    borderRadius: 14,
                    padding: "14px 20px",
                    textDecoration: "none",
                    fontWeight: 800,
                    fontSize: "1rem",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 10,
                    boxShadow: "0 4px 12px rgba(37, 211, 102, 0.3)",
                    transition: "transform 0.15s ease",
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.transform = "translateY(-1px)")}
                  onMouseLeave={(e) => (e.currentTarget.style.transform = "translateY(0)")}
                >
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12.031 6.172c-3.181 0-5.767 2.586-5.768 5.766-.001 1.298.38 2.27 1.019 3.287l-.711 2.598 2.669-.699c.969.528 1.897.808 2.791.808 3.181 0 5.767-2.586 5.768-5.766.001-3.18-2.585-5.794-5.768-5.794zm3.376 8.21c-.141.396-.718.73-1.011.758-.292.029-.628.141-2.022-.442-1.688-.705-2.766-2.428-2.85-2.54-.085-.113-.679-.904-.679-1.724 0-.82.425-1.229.576-1.399.151-.17.33-.212.443-.212.113 0 .226.002.325.006.104.005.245-.039.382.292.141.34.481 1.173.523 1.258.042.085.071.184.014.297-.057.113-.085.184-.17.283-.085.099-.178.221-.255.297-.085.085-.174.177-.075.347.099.17.441.728.948 1.179.652.58 1.201.76 1.371.845.17.085.269.071.368-.042.099-.113.425-.495.538-.665.113-.17.226-.142.382-.085.156.057.991.467 1.161.552.17.085.283.127.325.198.042.071.042.41-.099.806z" />
                    <path d="M12 2C6.477 2 2 6.477 2 12c0 1.89.525 3.66 1.438 5.168L2 22l4.98-1.306A9.957 9.957 0 0 0 12 22c5.523 0 10-4.477 10-10S17.523 2 12 2zm0 18.062c-1.614 0-3.13-.483-4.409-1.314l-.316-.206-2.964.777.791-2.89-.226-.36A7.994 7.994 0 0 1 4 12c0-4.411 3.589-8 8-8s8 3.589 8 8-3.589 8.062-8 8.062z" />
                  </svg>
                  <span>Share on WhatsApp</span>
                </a>

                {/* 2. Copy Link Button */}
                <button
                  type="button"
                  onClick={handleCopyShareLink}
                  style={{
                    background: shareCopiedToast ? "#ecfdf5" : "#ffffff",
                    color: shareCopiedToast ? "#047857" : "#0f172a",
                    border: shareCopiedToast ? "2px solid #10b981" : "1.5px solid #cbd5e1",
                    borderRadius: 14,
                    padding: "13px 20px",
                    fontWeight: 800,
                    fontSize: "0.95rem",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 8,
                    cursor: "pointer",
                    transition: "all 0.15s ease",
                  }}
                >
                  <span>{shareCopiedToast ? "✓ Link Copied to Clipboard!" : "📋 Copy Direct Pay Link"}</span>
                </button>

                {/* 3. Native Share (SMS, Telegram, Email, etc.) */}
                {typeof navigator !== "undefined" && typeof navigator.share === "function" && (
                  <button
                    type="button"
                    onClick={handleNativeShare}
                    style={{
                      background: "#f1f5f9",
                      color: "#334155",
                      border: "1px solid #e2e8f0",
                      borderRadius: 14,
                      padding: "11px 18px",
                      fontWeight: 700,
                      fontSize: "0.88rem",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 8,
                      cursor: "pointer",
                    }}
                  >
                    <span>📱 More Apps (SMS, Telegram, AirDrop, etc.)</span>
                  </button>
                )}
              </div>

              {/* Direct URL Input Box */}
              <div style={{ marginTop: 20 }}>
                <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: 6 }}>
                  Direct Pay URL:
                </div>
                <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <input
                    type="text"
                    readOnly
                    value={getDirectPayUrl()}
                    onClick={(e) => (e.target as HTMLInputElement).select()}
                    style={{
                      flex: 1,
                      padding: "8px 12px",
                      borderRadius: 8,
                      border: "1px solid #cbd5e1",
                      fontSize: "0.8rem",
                      background: "#f8fafc",
                      color: "#334155",
                      fontFamily: "monospace",
                    }}
                  />
                  <button
                    type="button"
                    onClick={handleCopyShareLink}
                    style={{
                      padding: "8px 14px",
                      borderRadius: 8,
                      background: "#ea580c",
                      color: "white",
                      border: "none",
                      fontSize: "0.8rem",
                      fontWeight: 700,
                      cursor: "pointer",
                      whiteSpace: "nowrap",
                    }}
                  >
                    Copy
                  </button>
                </div>
              </div>

              <div style={{ marginTop: 18, fontSize: "0.75rem", color: "#64748b", textAlign: "center", lineHeight: 1.4 }}>
                ℹ️ When the guest opens this link, their checkout page opens with all room & date details preloaded so they can pay securely via UPI, Cards, or NetBanking.
              </div>
            </div>
          </div>
        </>
      )}

      {/* Full-Screen Client Photo Viewer / Lightbox ("All photos appear one by one") */}
      {showGalleryModal && activePhotosList.length > 0 && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            width: "100vw",
            height: "100dvh",
            zIndex: 99999,
            background: "#080c16",
            overflow: "hidden",
            display: "flex",
            flexDirection: "column",
            userSelect: "none",
            touchAction: "pan-y",
          }}
          onClick={closePhotoViewer}
        >
          {galleryViewMode === 'grid' ? (
            <div
              style={{
                width: "100%",
                height: "100%",
                display: "flex",
                flexDirection: "column",
                overflow: "hidden",
                background: "#ffffff",
              }}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Clean White Top Header */}
              <div
                style={{
                  position: "sticky",
                  top: 0,
                  zIndex: 60,
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "16px 24px",
                  background: "#ffffff",
                  borderBottom: "1px solid #e2e8f0",
                  boxShadow: "0 1px 3px rgba(0,0,0,0.03)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 14, minWidth: 0 }}>
                  <button
                    type="button"
                    onClick={closePhotoViewer}
                    style={{
                      background: "#f1f5f9",
                      border: "none",
                      color: "#0f172a",
                      width: 40,
                      height: 40,
                      borderRadius: "50%",
                      cursor: "pointer",
                      fontSize: "1.25rem",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      transition: "all 0.2s",
                    }}
                    aria-label="Back"
                  >
                    ←
                  </button>
                  <div style={{ minWidth: 0 }}>
                    <h3 style={{ margin: 0, fontSize: "1.15rem", fontWeight: 800, color: "#0f172a", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {customGalleryPhotos && customGalleryPhotos.length > 0 && customGalleryPhotos[0]?.label
                        ? `${hotel?.name} — ${customGalleryPhotos[0].label.split(' • ')[0]}`
                        : hotel?.name}
                    </h3>
                    <div style={{ fontSize: "0.8rem", color: "#64748b", marginTop: 2 }}>
                      {(customGalleryPhotos && customGalleryPhotos.length > 0 ? customGalleryPhotos.length : allPhotos.length)} Verified Photos • Tap any photo to view full size
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={closePhotoViewer}
                  style={{
                    background: "#f1f5f9",
                    border: "none",
                    color: "#64748b",
                    width: 38,
                    height: 38,
                    borderRadius: "50%",
                    cursor: "pointer",
                    fontSize: "1.15rem",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    transition: "all 0.2s",
                  }}
                  aria-label="Close"
                >
                  ✕
                </button>
              </div>

              {/* Clean Category Filter Chips */}
              {(!customGalleryPhotos || customGalleryPhotos.length === 0) && (
                <div style={{
                  display: "flex",
                  gap: 10,
                  padding: "12px 24px",
                  overflowX: "auto",
                  background: "#fafafa",
                  borderBottom: "1px solid #e2e8f0",
                  WebkitOverflowScrolling: "touch",
                  scrollbarWidth: "none",
                }}>
                  {[
                    { id: "all", label: `All Photos (${allPhotos.length})` },
                    ...(propertyPhotos.length > 0 ? [{ id: "property", label: `Views & Exterior (${propertyPhotos.length})` }] : []),
                    ...(roomPhotos.length > 0 ? [{ id: "rooms", label: `Rooms & Suites (${roomPhotos.length})` }] : [])
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setGalleryCategoryFilter(tab.id as any)}
                      style={{
                        padding: "7px 18px",
                        borderRadius: 24,
                        border: galleryCategoryFilter === tab.id ? "1.5px solid #0f172a" : "1px solid #cbd5e1",
                        background: galleryCategoryFilter === tab.id ? "#0f172a" : "#ffffff",
                        color: galleryCategoryFilter === tab.id ? "#ffffff" : "#475569",
                        fontWeight: 700,
                        fontSize: "0.84rem",
                        cursor: "pointer",
                        whiteSpace: "nowrap",
                        transition: "all 0.2s ease",
                        boxShadow: galleryCategoryFilter === tab.id ? "0 2px 6px rgba(15,23,42,0.2)" : "none",
                      }}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              )}

              {/* Clean Responsive Multi-Column Photo Grid (Matching Photo 3) */}
              <div
                style={{
                  flex: 1,
                  overflowY: "auto",
                  padding: "24px 20px 60px 20px",
                  maxWidth: 1120,
                  width: "100%",
                  margin: "0 auto",
                  boxSizing: "border-box",
                  WebkitOverflowScrolling: "touch",
                }}
              >
                {/* Mode 1: All Photos - Grouped by Views & Rooms (Only when no custom room filter is active) */}
                {(!customGalleryPhotos || customGalleryPhotos.length === 0) && galleryCategoryFilter === "all" && propertyPhotos.length > 0 && roomPhotos.length > 0 ? (
                  <>
                    {/* Section 1: Views / Exterior */}
                    <div style={{ marginBottom: 36 }}>
                      <h3 style={{ fontSize: "1.25rem", fontWeight: 800, color: "#0f172a", margin: "0 0 16px 0", letterSpacing: "-0.3px" }}>
                        Views
                      </h3>
                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))",
                          gap: "16px",
                        }}
                      >
                        {propertyPhotos.map((p, pIdx) => {
                          const fullIdx = allPhotos.findIndex((item) => item.url === p.url);
                          return (
                            <div
                              key={`gallery-prop-${pIdx}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setGalleryActiveIndex(fullIdx >= 0 ? fullIdx : pIdx);
                                setGalleryViewMode("single");
                              }}
                              style={{
                                position: "relative",
                                width: "100%",
                                aspectRatio: "16 / 10",
                                borderRadius: 14,
                                overflow: "hidden",
                                cursor: "pointer",
                                background: "#0f172a",
                                border: "1px solid #e2e8f0",
                                boxShadow: "0 2px 8px rgba(0,0,0,0.05)",
                                transition: "transform 0.25s ease, box-shadow 0.25s ease",
                              }}
                              onMouseEnter={(e) => {
                                e.currentTarget.style.transform = "translateY(-3px)";
                                e.currentTarget.style.boxShadow = "0 8px 20px rgba(0,0,0,0.12)";
                              }}
                              onMouseLeave={(e) => {
                                e.currentTarget.style.transform = "none";
                                e.currentTarget.style.boxShadow = "0 2px 8px rgba(0,0,0,0.05)";
                              }}
                            >
                              <img
                                src={p.url}
                                alt={`${hotel?.name} view ${pIdx + 1}`}
                                loading="lazy"
                                style={{
                                  position: "absolute",
                                  inset: 0,
                                  width: "100%",
                                  height: "100%",
                                  objectFit: "cover",
                                  display: "block",
                                }}
                              />
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Section 2: Rooms & Suites */}
                    <div>
                      <h3 style={{ fontSize: "1.25rem", fontWeight: 800, color: "#0f172a", margin: "0 0 16px 0", letterSpacing: "-0.3px" }}>
                        Rooms & Suites
                      </h3>
                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))",
                          gap: "16px",
                        }}
                      >
                        {roomPhotos.map((p, pIdx) => {
                          const fullIdx = allPhotos.findIndex((item) => item.url === p.url);
                          return (
                            <div
                              key={`gallery-room-${pIdx}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setGalleryActiveIndex(fullIdx >= 0 ? fullIdx : pIdx);
                                setGalleryViewMode("single");
                              }}
                              style={{
                                position: "relative",
                                width: "100%",
                                aspectRatio: "16 / 10",
                                borderRadius: 14,
                                overflow: "hidden",
                                cursor: "pointer",
                                background: "#0f172a",
                                border: "1px solid #e2e8f0",
                                boxShadow: "0 2px 8px rgba(0,0,0,0.05)",
                                transition: "transform 0.25s ease, box-shadow 0.25s ease",
                              }}
                              onMouseEnter={(e) => {
                                e.currentTarget.style.transform = "translateY(-3px)";
                                e.currentTarget.style.boxShadow = "0 8px 20px rgba(0,0,0,0.12)";
                              }}
                              onMouseLeave={(e) => {
                                e.currentTarget.style.transform = "none";
                                e.currentTarget.style.boxShadow = "0 2px 8px rgba(0,0,0,0.05)";
                              }}
                            >
                              <img
                                src={p.url}
                                alt={`${hotel?.name} room ${pIdx + 1}`}
                                loading="lazy"
                                style={{
                                  position: "absolute",
                                  inset: 0,
                                  width: "100%",
                                  height: "100%",
                                  objectFit: "cover",
                                  display: "block",
                                }}
                              />
                              {p.label && (
                                <div
                                  style={{
                                    position: "absolute",
                                    bottom: 10,
                                    left: 10,
                                    background: "rgba(15, 23, 42, 0.8)",
                                    backdropFilter: "blur(4px)",
                                    color: "white",
                                    padding: "3px 10px",
                                    borderRadius: 6,
                                    fontSize: "0.74rem",
                                    fontWeight: 700,
                                  }}
                                >
                                  🛏️ {p.label}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </>
                ) : (
                  /* Single Filter or Scoped Room Photos Mode */
                  <div>
                    <h3 style={{ fontSize: "1.25rem", fontWeight: 800, color: "#0f172a", margin: "0 0 16px 0", letterSpacing: "-0.3px" }}>
                      {customGalleryPhotos && customGalleryPhotos.length > 0
                        ? `${customGalleryPhotos[0]?.label?.split(' • ')[0] || "Room"} Photos (${customGalleryPhotos.length})`
                        : galleryCategoryFilter === "rooms"
                        ? "Rooms & Suites"
                        : galleryCategoryFilter === "property"
                        ? "Views"
                        : "All Photos"}
                    </h3>
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))",
                        gap: "16px",
                      }}
                    >
                      {displayedGalleryPhotos.map((p, pIdx) => {
                        const fullIdx = activePhotosList.findIndex((item) => item.url === p.url);
                        return (
                          <div
                            key={`gallery-filter-${pIdx}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setGalleryActiveIndex(fullIdx >= 0 ? fullIdx : pIdx);
                              setGalleryViewMode("single");
                            }}
                            style={{
                              position: "relative",
                              width: "100%",
                              aspectRatio: "16 / 10",
                              borderRadius: 14,
                              overflow: "hidden",
                              cursor: "pointer",
                              background: "#0f172a",
                              border: "1px solid #e2e8f0",
                              boxShadow: "0 2px 8px rgba(0,0,0,0.05)",
                              transition: "transform 0.25s ease, box-shadow 0.25s ease",
                            }}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.transform = "translateY(-3px)";
                              e.currentTarget.style.boxShadow = "0 8px 20px rgba(0,0,0,0.12)";
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.transform = "none";
                              e.currentTarget.style.boxShadow = "0 2px 8px rgba(0,0,0,0.05)";
                            }}
                          >
                            <img
                              src={p.url}
                              alt={`${hotel?.name} photo ${pIdx + 1}`}
                              loading="lazy"
                              style={{
                                position: "absolute",
                                inset: 0,
                                width: "100%",
                                height: "100%",
                                objectFit: "cover",
                                display: "block",
                              }}
                            />
                            {p.label && p.label !== "Hotel & Exterior" && p.label !== "Property Hero Photo" && (
                              <div
                                style={{
                                  position: "absolute",
                                  bottom: 10,
                                  left: 10,
                                  background: "rgba(15, 23, 42, 0.8)",
                                  backdropFilter: "blur(4px)",
                                  color: "white",
                                  padding: "3px 10px",
                                  borderRadius: 6,
                                  fontSize: "0.74rem",
                                  fontWeight: 700,
                                }}
                              >
                                🛏️ {p.label}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div
              style={{
                width: "100%",
                height: "100%",
                display: "flex",
                flexDirection: "column",
                overflow: "hidden",
                position: "relative",
              }}
              onClick={(e) => e.stopPropagation()}
            >
          {/* Floating Top Bar Overlay */}
          <div
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              zIndex: 50,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              padding: "12px 16px",
              background: "linear-gradient(180deg, rgba(8, 12, 22, 0.95) 0%, rgba(8, 12, 22, 0.7) 60%, rgba(8, 12, 22, 0) 100%)",
              pointerEvents: "none",
            }}
          >
            <div style={{ pointerEvents: "auto", display: "flex", flexDirection: "column", gap: 3, maxWidth: "60%" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setGalleryViewMode('grid');
                  }}
                  style={{
                    background: "rgba(255,255,255,0.22)",
                    border: "none",
                    color: "white",
                    borderRadius: 20,
                    padding: "4px 10px",
                    fontSize: "0.78rem",
                    fontWeight: 700,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: 4,
                  }}
                >
                  ← Grid View
                </button>
                <h3 style={{ margin: 0, fontSize: "0.95rem", fontWeight: 800, color: "white", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  🏨 {hotel?.name}
                </h3>
                <span style={{ fontSize: "0.7rem", background: "rgba(255,255,255,0.18)", color: "#f1f5f9", padding: "2px 8px", borderRadius: 12, fontWeight: 700 }}>
                  {activePhotosList[galleryActiveIndex]?.label}
                </span>
              </div>
              <div style={{ fontSize: "0.75rem", color: "#94a3b8", fontWeight: 600 }}>
                Photo {galleryActiveIndex + 1} of {activePhotosList.length} • Swipe or tap arrows
              </div>
            </div>

            <div style={{ pointerEvents: "auto", display: "flex", alignItems: "center", gap: 8 }}>
              {/* Fill Screen vs Fit Photo Toggle */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setGalleryFitMode((prev) => (prev === "contain" ? "cover" : "contain"));
                }}
                style={{
                  background: galleryFitMode === "cover" ? "var(--brand-600)" : "rgba(255,255,255,0.18)",
                  backdropFilter: "blur(8px)",
                  color: "white",
                  border: "1px solid rgba(255,255,255,0.25)",
                  borderRadius: 20,
                  padding: "6px 14px",
                  fontSize: "0.8rem",
                  fontWeight: 700,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  transition: "all 0.2s",
                }}
                title={galleryFitMode === "contain" ? "Fill Screen (Edge-to-Edge)" : "Fit Entire Photo"}
              >
                <span>{galleryFitMode === "cover" ? "⤡ Fit Photo" : "⤢ Fill Screen"}</span>
              </button>

              {/* Toggle Thumbnails (Desktop/Tablet) */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowFilmstrip((prev) => !prev);
                }}
                className="desktop-only-btn"
                style={{
                  background: showFilmstrip ? "rgba(255,255,255,0.15)" : "var(--brand-600)",
                  backdropFilter: "blur(8px)",
                  color: "white",
                  border: "1px solid rgba(255,255,255,0.25)",
                  borderRadius: 20,
                  padding: "6px 14px",
                  fontSize: "0.8rem",
                  fontWeight: 600,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  transition: "all 0.2s",
                }}
                title="Toggle Thumbnails"
              >
                <span>🖼️ {showFilmstrip ? "Hide Thumbnails" : "Show Thumbnails"}</span>
              </button>

              {/* Fullscreen Button (Desktop/Tablet) */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (!document.fullscreenElement) {
                    document.documentElement.requestFullscreen().catch(() => {});
                  } else {
                    document.exitFullscreen().catch(() => {});
                  }
                }}
                className="desktop-only-btn"
                style={{
                  background: "rgba(255,255,255,0.15)",
                  backdropFilter: "blur(8px)",
                  color: "white",
                  border: "1px solid rgba(255,255,255,0.25)",
                  borderRadius: 20,
                  padding: "6px 12px",
                  fontSize: "0.8rem",
                  fontWeight: 600,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  transition: "all 0.2s",
                }}
                title="Fullscreen"
              >
                <span>⛶ Fullscreen</span>
              </button>

              {/* Close Button */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  closePhotoViewer();
                }}
                style={{
                  background: "rgba(255,255,255,0.25)",
                  backdropFilter: "blur(8px)",
                  border: "1px solid rgba(255,255,255,0.3)",
                  color: "white",
                  width: 38,
                  height: 38,
                  borderRadius: "50%",
                  cursor: "pointer",
                  fontSize: "1.3rem",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  transition: "all 0.2s",
                }}
                title="Close (Esc)"
              >
                ✕
              </button>
            </div>
          </div>

          {/* Main Photo Display Canvas (Full-Screen, Zero Restraints) */}
          <div
            style={{
              position: "relative",
              width: "100%",
              height: "100%",
              flex: 1,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: galleryFitMode === "cover" ? 0 : (showFilmstrip ? "64px 8px 84px 8px" : "64px 8px 16px 8px"),
              overflow: "hidden",
              boxSizing: "border-box",
            }}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Previous Arrow Button */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setGalleryActiveIndex((prev) => (prev - 1 + activePhotosList.length) % activePhotosList.length);
              }}
              style={{
                position: "absolute",
                left: 12,
                top: "50%",
                transform: "translateY(-50%)",
                background: "rgba(8, 12, 22, 0.75)",
                backdropFilter: "blur(12px)",
                border: "1px solid rgba(255, 255, 255, 0.35)",
                color: "white",
                width: 48,
                height: 48,
                borderRadius: "50%",
                cursor: "pointer",
                fontSize: "2rem",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                zIndex: 35,
                boxShadow: "0 10px 25px rgba(0,0,0,0.6)",
                transition: "all 0.2s",
              }}
              aria-label="Previous Photo"
            >
              ‹
            </button>

            {/* Active Main Image Container */}
            <div
              style={{
                position: "relative",
                width: "100%",
                height: "100%",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
              onClick={() => setGalleryFitMode((prev) => (prev === "contain" ? "cover" : "contain"))}
              title="Click photo to toggle Fit / Fill Screen"
            >
              <img
                src={activePhotosList[galleryActiveIndex]?.url}
                alt={`${hotel?.name} photo ${galleryActiveIndex + 1}`}
                style={{
                  width: galleryFitMode === "cover" ? "100%" : "auto",
                  height: galleryFitMode === "cover" ? "100%" : "auto",
                  maxWidth: galleryFitMode === "cover" ? "100%" : "100%",
                  maxHeight: galleryFitMode === "cover" ? "100%" : "100%",
                  objectFit: galleryFitMode === "cover" ? "cover" : "contain",
                  borderRadius: galleryFitMode === "cover" ? 0 : 12,
                  boxShadow: galleryFitMode === "cover" ? "none" : "0 25px 60px rgba(0,0,0,0.9)",
                  transition: "all 0.25s ease-out",
                  cursor: galleryFitMode === "cover" ? "zoom-out" : "zoom-in",
                }}
              />
            </div>

            {/* Next Arrow Button */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setGalleryActiveIndex((prev) => (prev + 1) % activePhotosList.length);
              }}
              style={{
                position: "absolute",
                right: 12,
                top: "50%",
                transform: "translateY(-50%)",
                background: "rgba(8, 12, 22, 0.75)",
                backdropFilter: "blur(12px)",
                border: "1px solid rgba(255, 255, 255, 0.35)",
                color: "white",
                width: 48,
                height: 48,
                borderRadius: "50%",
                cursor: "pointer",
                fontSize: "2rem",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                zIndex: 35,
                boxShadow: "0 10px 25px rgba(0,0,0,0.6)",
                transition: "all 0.2s",
              }}
              aria-label="Next Photo"
            >
              ›
            </button>
          </div>

          {/* Floating Bottom Thumbnails Filmstrip */}
          {showFilmstrip && (
            <div
              style={{
                position: "absolute",
                bottom: 0,
                left: 0,
                right: 0,
                zIndex: 50,
                background: "linear-gradient(0deg, rgba(8, 12, 22, 0.95) 0%, rgba(8, 12, 22, 0.65) 70%, rgba(8, 12, 22, 0) 100%)",
                padding: "16px 16px 14px 16px",
                display: "flex",
                gap: 10,
                overflowX: "auto",
                alignItems: "center",
                justifyContent: activePhotosList.length > 8 ? "flex-start" : "center",
                pointerEvents: "auto",
              }}
              onClick={(e) => e.stopPropagation()}
            >
              {activePhotosList.map((photo: any, pIdx: number) => {
                const isActive = pIdx === galleryActiveIndex;
                return (
                  <div
                    key={pIdx}
                    onClick={() => setGalleryActiveIndex(pIdx)}
                    style={{
                      position: "relative",
                      flexShrink: 0,
                      width: 68,
                      height: 46,
                      borderRadius: 8,
                      overflow: "hidden",
                      cursor: "pointer",
                      border: isActive ? "2.5px solid var(--brand-500)" : "1.5px solid rgba(255,255,255,0.25)",
                      transform: isActive ? "scale(1.12)" : "scale(1)",
                      opacity: isActive ? 1 : 0.65,
                      transition: "all 0.2s",
                      boxShadow: isActive ? "0 0 14px rgba(249, 115, 22, 0.6)" : "none",
                    }}
                    title={photo.label}
                  >
                    <img
                      src={photo.url}
                      alt={`Thumbnail ${pIdx + 1}`}
                      style={{ width: "100%", height: "100%", objectFit: "cover" }}
                    />
                    <span
                      style={{
                        position: "absolute",
                        bottom: 2,
                        right: 2,
                        background: "rgba(0,0,0,0.75)",
                        color: "white",
                        fontSize: "0.6rem",
                        fontWeight: 700,
                        padding: "1px 4px",
                        borderRadius: 3,
                      }}
                    >
                      {pIdx + 1}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
          </div>
        )}
        </div>
      )}

      {/* MOBILE STICKY BOTTOM BAR ("DOWN SCREEN HEAD BUTTON" - MAKEMYTRIP STYLE) */}
      {!roomDetailsModal && (
        <div className="mobile-down-bar">
        {/* Left Column: Price, Tax & Occupancy */}
        <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1, paddingRight: 10 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
            <span style={{ fontSize: '1.45rem', fontWeight: 900, color: '#ff6b35', lineHeight: 1.1, letterSpacing: '-0.02em' }}>
              {(selectedRoom || totalSelectedRoomsCount > 0 || bookingStep === 1) ? `₹${bottomBarPrice.toLocaleString('en-IN')}` : `From ₹${lowestRoomPrice.toLocaleString('en-IN')}`}
            </span>
          </div>
          <div style={{ fontSize: '0.73rem', color: bookingStep === 1 ? '#86efac' : 'rgba(255, 255, 255, 0.72)', fontWeight: bookingStep === 1 ? 700 : 500, marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {bookingStep === 1
              ? '✓ Total Amount to be paid (incl. taxes)'
              : `+ ₹${bottomBarTax.toLocaleString('en-IN')} taxes & fees`}
          </div>
          <div style={{ fontSize: '0.67rem', color: 'rgba(255, 255, 255, 0.58)', marginTop: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {bookingStep === 1
              ? `${nights} Night${nights > 1 ? 's' : ''} • ${bookingData.rooms} Room${bookingData.rooms > 1 ? 's' : ''} (${bookingData.adults} Adults)`
              : `Per night for ${bookingData.rooms} Room${bookingData.rooms > 1 ? 's' : ''} (${bookingData.adults} Adults)`}
          </div>
        </div>

        {/* Right Column: Wishlist Button + Action CTA Button */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
          {/* Wishlist Square Button (Only on details view, hidden on checkout for cleaner focus) */}
          {bookingStep === 0 && (
            <button
              type="button"
              onClick={handleToggleWishlist}
              disabled={wishlistLoading}
              aria-label="Wishlist"
              style={{
                width: 44,
                height: 44,
                borderRadius: 10,
                background: 'rgba(255, 255, 255, 0.08)',
                border: isWishlisted ? '1px solid #ef4444' : '1px solid rgba(255, 255, 255, 0.22)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
                backdropFilter: 'blur(8px)',
                WebkitBackdropFilter: 'blur(8px)',
              }}
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill={isWishlisted ? '#ef4444' : 'none'}
                stroke={isWishlisted ? '#ef4444' : '#ffffff'}
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
              </svg>
            </button>
          )}

          {/* Main Action CTA Button (White button with brand color text) */}
          <button
            type="button"
            className="mobile-down-cta-btn"
            onClick={handleBottomBarAction}
            disabled={bookingLoading}
            style={{
              height: 46,
              padding: bookingStep === 1 ? '0 22px' : '0 20px',
              borderRadius: 10,
              fontWeight: 900,
              fontSize: bookingStep === 1 ? '0.92rem' : '0.88rem',
              letterSpacing: '0.04em',
              textTransform: 'uppercase',
              color: bookingStep === 1 ? '#1d4ed8' : '#ea580c',
              background: '#ffffff',
              border: '1.5px solid #ffffff',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              position: 'relative',
              overflow: 'hidden',
              boxShadow: '0 4px 18px rgba(0, 0, 0, 0.35)',
              whiteSpace: 'nowrap',
            }}
          >
            {/* Fluid Glass Animated Shimmer Sheen */}
            <span className="mobile-cta-shimmer" />
            <span style={{ position: 'relative', zIndex: 2, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              {bottomBarButtonLabel}
            </span>
          </button>
        </div>
      </div>
      )}

      {/* Smart Bottom Notification Toast: Triple Occupancy Restriction */}
      {mounted && tripleToast?.show && createPortal(
        <div
          className="triple-occupancy-bottom-toast"
          role="alert"
          style={{
            position: "fixed",
            bottom: 24,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 999999,
            maxWidth: 540,
            width: "calc(100% - 32px)",
            background: "#0f172a",
            color: "#ffffff",
            borderRadius: "16px",
            boxShadow: "0 20px 45px -8px rgba(0, 0, 0, 0.55), 0 0 0 1.5px rgba(234, 88, 12, 0.45)",
            padding: "14px 18px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 14,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0, flex: 1 }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: "50%",
                background: "rgba(234, 88, 12, 0.2)",
                border: "1.5px solid #ea580c",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "1.15rem",
                flexShrink: 0,
              }}
            >
              🚫
            </div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontWeight: 800, fontSize: "0.92rem", color: "#ffffff", lineHeight: 1.25 }}>
                {tripleToast.occupancyType === 'double'
                  ? 'Double occupancy not available in this room'
                  : tripleToast.occupancyType === 'single'
                  ? 'Single rate not configured for this room'
                  : 'No space for triple occupancy in this room'}
              </div>
              <div style={{ fontSize: "0.78rem", color: "#94a3b8", marginTop: 2, lineHeight: 1.35 }}>
                {tripleToast.message || (
                  tripleToast.occupancyType === 'double'
                    ? `${tripleToast.roomName} accommodates max 1 guest only. Hotel configured single occupancy only for this room.`
                    : `${tripleToast.roomName} accommodates max 2 guests. Partner has not configured 3-guest occupancy for this room.`
                )}
              </div>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
            {tripleToast.occupancyType === 'double' ? (
              <button
                type="button"
                onClick={switchToSingleOccupancy}
                style={{
                  background: "linear-gradient(135deg, #fb923c, #ea580c)",
                  color: "#ffffff",
                  border: "none",
                  padding: "8px 14px",
                  borderRadius: "10px",
                  fontSize: "0.78rem",
                  fontWeight: 800,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                  boxShadow: "0 2px 8px rgba(234, 88, 12, 0.4)",
                }}
              >
                Switch to 1 Guest
              </button>
            ) : (
              <button
                type="button"
                onClick={switchToDoubleOccupancy}
                style={{
                  background: "linear-gradient(135deg, #fb923c, #ea580c)",
                  color: "#ffffff",
                  border: "none",
                  padding: "8px 14px",
                  borderRadius: "10px",
                  fontSize: "0.78rem",
                  fontWeight: 800,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                  boxShadow: "0 2px 8px rgba(234, 88, 12, 0.4)",
                }}
              >
                Switch to 2 Guests
              </button>
            )}
            <button
              type="button"
              onClick={closeTripleNotification}
              style={{
                background: "rgba(255, 255, 255, 0.12)",
                border: "none",
                color: "#94a3b8",
                width: 28,
                height: 28,
                borderRadius: "50%",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
                fontSize: "0.85rem",
                fontWeight: 700,
              }}
              aria-label="Close notification"
            >
              ✕
            </button>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
