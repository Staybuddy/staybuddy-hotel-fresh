'use client';
import { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import Navbar from '@/components/Navbar';
import Logo from '@/components/Logo';
import DateRangePicker from '@/components/DateRangePicker';
import LocationSearch from '@/components/LocationSearch';
import PartnerGraphicCard from '@/components/PartnerGraphicCard';
import HomeReferralSection from '@/components/HomeReferralSection';
import HomeStatsSection from '@/components/HomeStatsSection';
import CityDestinationCard from '@/components/CityDestinationCard';
import { resolveParentCity } from '@/lib/cityPhotos';
import Image from 'next/image';
import WishlistButton from '@/components/WishlistButton';
import { adjustRoomsAndAdults, MAX_ADULTS_PER_ROOM } from '@/lib/occupancyPricing';
import FlagshipHotelStores from '@/components/FlagshipHotelStores';

const DESTINATIONS = [
  { city: 'Vijayawada', country: 'India', hotels: 10 },
  { city: 'Hyderabad', country: 'India', hotels: 10 },
  { city: 'Chennai', country: 'India', hotels: 4 },
  { city: 'Kerala', country: 'India', hotels: 3 },
];

const AMENITY_ICONS: Record<string, string> = {
  'Free WiFi': '📶', 'Pool': '🏊', 'Spa': '💆', 'Gym': '💪',
  'Restaurant': '🍽️', 'Parking': '🅿️', 'AC': '❄️', 'Bar': '🍸',
};

export default function HomeClient({ initialHotels, recentReviews = [] }: { initialHotels: any[], recentReviews?: any[] }) {
  const router = useRouter();
  const [searchData, setSearchData] = useState({ propertyType: '', location: '', checkIn: '', checkOut: '', rooms: 1, adults: 1, children: 0 });
  const [hotels, setHotels] = useState<any[]>(initialHotels);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [validationErrorField, setValidationErrorField] = useState<'location' | 'dates' | 'adults' | null>(null);
  const [userWishlistIds, setUserWishlistIds] = useState<string[]>([]);
  const [recentItems, setRecentItems] = useState<any[]>([]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem('staybuddy_recent_searches');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setRecentItems(parsed.slice(0, 8));
        }
      }
    } catch (_) {}
  }, []);

  // Active real-time synchronization with latest hotel prices and inventory
  useEffect(() => {
    let isSubscribed = true;

    async function syncLiveHotels() {
      try {
        const res = await fetch('/api/hotels?limit=25', { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (isSubscribed && Array.isArray(data?.hotels) && data.hotels.length > 0) {
          setHotels(data.hotels);
        }
      } catch (_) {}
    }

    const handleFocus = () => {
      syncLiveHotels();
    };

    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'staybuddy_hotels_sync') {
        syncLiveHotels();
      }
    };

    window.addEventListener('focus', handleFocus);
    window.addEventListener('storage', handleStorage);
    const handleVis = () => {
      if (document.visibilityState === 'visible') syncLiveHotels();
    };
    document.addEventListener('visibilitychange', handleVis);

    return () => {
      isSubscribed = false;
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('storage', handleStorage);
      document.removeEventListener('visibilitychange', handleVis);
    };
  }, []);

  // Synchronize search criteria with localStorage so choices (e.g. 1 adult, custom dates) persist across page transitions
  useEffect(() => {
    try {
      const now = new Date();
      const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const tom = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      const tomStr = `${tom.getFullYear()}-${String(tom.getMonth() + 1).padStart(2, '0')}-${String(tom.getDate()).padStart(2, '0')}`;

      const saved = localStorage.getItem('staybuddy_last_search');
      if (saved) {
        const p = JSON.parse(saved);
        if (p && typeof p === 'object') {
          const safeA = Math.max(1, Number(p.adults) || 1);
          const safeR = Math.min(safeA, Math.max(1, Number(p.rooms) || 1));
          
          // Strict check: if saved checkIn is in the past, reset strictly to today & tomorrow
          const validCheckIn = (p.checkIn && p.checkIn >= todayStr) ? p.checkIn : todayStr;
          let validCheckOut = (p.checkOut && p.checkOut > validCheckIn) ? p.checkOut : '';
          if (!validCheckOut) {
            const [y, m, d] = validCheckIn.split('-').map(Number);
            const nextD = new Date(y, m - 1, d + 1);
            validCheckOut = `${nextD.getFullYear()}-${String(nextD.getMonth() + 1).padStart(2, '0')}-${String(nextD.getDate()).padStart(2, '0')}`;
          }

          setSearchData(prev => ({
            ...prev,
            propertyType: p.propertyType || prev.propertyType,
            location: p.location || prev.location,
            checkIn: validCheckIn,
            checkOut: validCheckOut,
            adults: safeA,
            rooms: safeR,
            children: Number(p.children) || 0,
          }));
          return;
        }
      }
      // If no saved search, default checkIn to today and checkOut to tomorrow
      setSearchData(prev => ({
        ...prev,
        checkIn: prev.checkIn && prev.checkIn >= todayStr ? prev.checkIn : todayStr,
        checkOut: prev.checkOut && prev.checkOut > todayStr ? prev.checkOut : tomStr,
      }));
    } catch (_) {}
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('staybuddy_last_search', JSON.stringify(searchData));
    } catch (_) {}
  }, [searchData]);
  
  // Dynamic Real Property First Photos for Newly Added Hotels Slideshow
  const newlyAddedSlides = useMemo(() => {
    const list = (hotels || [])
      .map((h: any) => ({
        id: h._id || h.hotelId,
        name: h.name,
        city: h.city || h.area || '',
        photo: (Array.isArray(h.images) && h.images.length > 0 && typeof h.images[0] === 'string' && (h.images[0].startsWith('http') || h.images[0].startsWith('/api/images')))
          ? h.images[0]
          : null
      }))
      .filter((item: any) => Boolean(item.photo));

    if (list.length === 0) {
      list.push(
        { id: 'f1', name: 'Luxury Palace & Suites', city: 'Goa', photo: 'https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?ixlib=rb-4.0.3&auto=format&fit=crop&w=1400&q=85' },
        { id: 'f2', name: 'Grand Horizon Resort', city: 'Udaipur', photo: 'https://images.unsplash.com/photo-1566073771259-6a8506099945?ixlib=rb-4.0.3&auto=format&fit=crop&w=1400&q=85' },
        { id: 'f3', name: 'Elite Skyline Suites', city: 'Hyderabad', photo: 'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?ixlib=rb-4.0.3&auto=format&fit=crop&w=1400&q=85' }
      );
    }
    return list;
  }, [hotels]);

  const [activeNewHotelIndex, setActiveNewHotelIndex] = useState(0);

  useEffect(() => {
    if (newlyAddedSlides.length <= 1) return;
    let timer: any = null;
    const startTimer = () => {
      if (timer) clearInterval(timer);
      timer = setInterval(() => {
        if (typeof document !== 'undefined' && !document.hidden) {
          setActiveNewHotelIndex(prev => (prev + 1) % newlyAddedSlides.length);
        }
      }, 3400); // Smooth, lightweight auto-slide transition
    };
    startTimer();
    const handleVisibility = () => {
      if (document.hidden) {
        if (timer) clearInterval(timer);
      } else {
        startTimer();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      if (timer) clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [newlyAddedSlides.length]);

  const corporateRealPhoto = useMemo(() => {
    const found = hotels?.find((h: any) => (h.category === 'business' || h.propertyType === 'Hotel') && h.images && h.images.length > 1 && typeof h.images[1] === 'string');
    return found?.images?.[1] || "https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?ixlib=rb-4.0.3&auto=format&fit=crop&w=1400&q=85";
  }, [hotels]);
  
  // Smart Dynamic Destinations: Consolidates localities (e.g. Shamshabad -> Hyderabad) without duplicate cards
  const allDestinations = useMemo(() => {
    const map = new Map<string, { city: string; country: string; hotels: number }>();
    
    // Seed with curated major hubs
    DESTINATIONS.forEach(d => {
      const canonical = resolveParentCity(d.city);
      map.set(canonical.toLowerCase(), { ...d, city: canonical });
    });

    // Smartly consolidate database hotels under their parent metropolitan cities
    (hotels || []).forEach((h: any) => {
      const raw = h.city || h.area || h.location || '';
      if (raw && typeof raw === 'string') {
        const canonical = resolveParentCity(raw);
        if (canonical) {
          const key = canonical.toLowerCase();
          if (map.has(key)) {
            const item = map.get(key)!;
            item.hotels = (item.hotels || 0) + 1;
          } else {
            map.set(key, {
              city: canonical,
              country: h.country || 'India',
              hotels: 1,
            });
          }
        }
      }
    });

    return Array.from(map.values());
  }, [hotels]);
  
  // Fetch Wishlist on load
  useEffect(() => {
    fetch('/api/wishlist')
      .then(res => res.json())
      .then(data => {
        if (data.wishlistIds) {
          setUserWishlistIds(data.wishlistIds);
        }
      })
      .catch(e => console.error('Wishlist fetch error', e));
  }, []);
  
  // Date Picker State
  const [showStickySearch, setShowStickySearch] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [activeDateSelection, setActiveDateSelection] = useState<'checkIn' | 'checkOut'>('checkIn');

  // Guest Picker State
  const [showGuestPicker, setShowGuestPicker] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  useEffect(() => {
    const onScroll = () => {
      if (window.scrollY < 80) {
        setShowStickySearch(false);
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const formatDate = (dateString: string) => {
    if (!dateString) return 'Select Date';
    const date = new Date(dateString);
    return `${date.getDate()} ${date.toLocaleString('default', { month: 'short' })} '${String(date.getFullYear()).slice(2)}`;
  };



  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!searchData.location.trim()) {
      setValidationErrorField('location');
      setSearchError('Destination is mandatory. Please enter or select a city or hotel.');
      setTimeout(() => setSearchError(''), 4500);
      document.getElementById('location-search-trigger')?.click();
      return;
    }
    if (!searchData.checkIn || !searchData.checkOut) {
      setValidationErrorField('dates');
      setSearchError('Dates are mandatory. Please select check-in and check-out dates.');
      setTimeout(() => setSearchError(''), 4500);
      setActiveDateSelection(!searchData.checkIn ? 'checkIn' : 'checkOut');
      setShowDatePicker(true);
      return;
    }
    // Prevent same-day or invalid checkout: hotel stay requires minimum 1 night
    let safeCheckOut = searchData.checkOut;
    if (searchData.checkIn >= safeCheckOut) {
      const parts = searchData.checkIn.split('-').map(Number);
      if (parts.length === 3) {
        const nextD = new Date(parts[0], parts[1] - 1, parts[2] + 1);
        safeCheckOut = `${nextD.getFullYear()}-${String(nextD.getMonth() + 1).padStart(2, '0')}-${String(nextD.getDate()).padStart(2, '0')}`;
        setSearchData(p => ({ ...p, checkOut: safeCheckOut }));
      }
    }
    if (!searchData.adults || searchData.adults < 1) {
      setValidationErrorField('adults');
      setSearchError('Guests are mandatory. Please select at least 1 adult.');
      setTimeout(() => setSearchError(''), 4500);
      setShowGuestPicker(true);
      return;
    }
    
    setValidationErrorField(null);
    setSearchError('');
    const params = new URLSearchParams({
      ...(searchData.propertyType && searchData.propertyType !== 'All' && { propertyType: searchData.propertyType }),
      city: searchData.location.trim(),
      checkIn: searchData.checkIn,
      checkOut: searchData.checkOut,
      rooms: searchData.rooms.toString(),
      adults: searchData.adults.toString(),
      children: searchData.children.toString(),
    });
    router.push(`/hotels?${params.toString()}`);
  }

  const today = new Date().toISOString().split('T')[0];

    const renderSearchBar = () => (
      <>
        <style>{`
          @keyframes slideDownFade {
            0% { opacity: 0; transform: translateY(-20px) scale(0.98); }
            100% { opacity: 1; transform: none; }
          }
        `}</style>
        <div className="fade-in hero-search-wrapper" style={{
              animation: 'slideDownFade 0.3s cubic-bezier(0.16, 1, 0.3, 1) forwards',
              transformOrigin: 'top center',
              position: 'relative',
              marginTop: '16px',
              gap: 12,
              alignItems: 'stretch',
              background: 'white',
              borderRadius: '16px',
              boxShadow: '0 8px 32px rgba(0,0,0,0.08)',
              padding: '12px',
              width: '100%',
              maxWidth: '100%',
              boxSizing: 'border-box',
              zIndex: 50
            }}>
              
              {/* Location Block */}
              <div className="hero-search-item" style={{ minWidth: 0 }}>
                <LocationSearch 
                  city={searchData.location} 
                  hasError={validationErrorField === 'location' && !searchData.location.trim()}
                  checkIn={searchData.checkIn}
                  checkOut={searchData.checkOut}
                  adults={searchData.adults}
                  rooms={searchData.rooms}
                  children={searchData.children}
                  onChange={c => {
                    setSearchData(p => ({ ...p, location: c }));
                    if (c && c.trim()) {
                      setValidationErrorField(null);
                      setSearchError('');
                    }
                  }} 
                />
              </div>
              
              {/* Check-in Block */}
              <div className="hero-search-item"
                onClick={() => { 
                  setValidationErrorField(null);
                  setSearchError('');
                  setShowDatePicker(true); 
                  setActiveDateSelection('checkIn'); 
                }}
                style={{ 
                  background: validationErrorField === 'dates' && !searchData.checkIn ? '#fef2f2' : '#f8fafc', 
                  borderRadius: '12px', 
                  padding: '12px 16px', 
                  minWidth: 0, 
                  display: 'flex', 
                  flexDirection: 'column', 
                  gap: 4, 
                  cursor: 'pointer', 
                  border: validationErrorField === 'dates' && !searchData.checkIn ? '2px solid #ef4444' : '1px solid transparent', 
                  transition: 'all 0.2s' 
                }}
                onMouseEnter={e => {
                  if (validationErrorField !== 'dates' || searchData.checkIn) e.currentTarget.style.borderColor = 'var(--brand-200)';
                }}
                onMouseLeave={e => {
                  if (validationErrorField !== 'dates' || searchData.checkIn) e.currentTarget.style.borderColor = 'transparent';
                }}
              >
                <label style={{ fontSize: '0.7rem', fontWeight: 800, color: validationErrorField === 'dates' && !searchData.checkIn ? '#dc2626' : '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em', cursor: 'pointer' }}>
                  CHECK-IN <span style={{ color: '#ef4444', fontWeight: 900 }}>*</span>
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--brand-600)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div suppressHydrationWarning style={{ fontSize: '1rem', fontWeight: 800, color: 'var(--text-primary)', lineHeight: 1.2 }}>{searchData.checkIn ? new Date(searchData.checkIn).getDate() + ' ' + new Date(searchData.checkIn).toLocaleString('default', { month: 'short' }) : 'Add Date'}</div>
                    <div suppressHydrationWarning style={{ fontSize: '0.7rem', color: '#64748b', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{searchData.checkIn ? new Date(searchData.checkIn).toLocaleDateString('default', { weekday: 'short', year: 'numeric' }) : 'Select Check-in'}</div>
                  </div>
                </div>
              </div>

              {/* Check-out Block */}
              <div className="hero-search-item"
                onClick={() => { 
                  setValidationErrorField(null);
                  setSearchError('');
                  setShowDatePicker(true); 
                  setActiveDateSelection('checkOut'); 
                }}
                style={{ 
                  background: validationErrorField === 'dates' && !searchData.checkOut ? '#fef2f2' : '#f8fafc', 
                  borderRadius: '12px', 
                  padding: '12px 16px', 
                  minWidth: 0, 
                  display: 'flex', 
                  flexDirection: 'column', 
                  gap: 4, 
                  cursor: 'pointer', 
                  border: validationErrorField === 'dates' && !searchData.checkOut ? '2px solid #ef4444' : '1px solid transparent', 
                  transition: 'all 0.2s' 
                }}
                onMouseEnter={e => {
                  if (validationErrorField !== 'dates' || searchData.checkOut) e.currentTarget.style.borderColor = 'var(--brand-200)';
                }}
                onMouseLeave={e => {
                  if (validationErrorField !== 'dates' || searchData.checkOut) e.currentTarget.style.borderColor = 'transparent';
                }}
              >
                <label style={{ fontSize: '0.7rem', fontWeight: 800, color: validationErrorField === 'dates' && !searchData.checkOut ? '#dc2626' : '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em', cursor: 'pointer' }}>
                  CHECK-OUT <span style={{ color: '#ef4444', fontWeight: 900 }}>*</span>
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--brand-600)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div suppressHydrationWarning style={{ fontSize: '1rem', fontWeight: 800, color: 'var(--text-primary)', lineHeight: 1.2 }}>{searchData.checkOut ? new Date(searchData.checkOut).getDate() + ' ' + new Date(searchData.checkOut).toLocaleString('default', { month: 'short' }) : 'Add Date'}</div>
                    <div suppressHydrationWarning style={{ fontSize: '0.7rem', color: '#64748b', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{searchData.checkOut ? new Date(searchData.checkOut).toLocaleDateString('default', { weekday: 'short', year: 'numeric' }) : 'Select Check-out'}</div>
                  </div>
                </div>
              </div>

              {mounted && showDatePicker && createPortal(
                <div style={{ position: 'fixed', inset: 0, zIndex: 10000, display: 'flex', justifyContent: 'center', alignItems: 'center', padding: '16px' }}>
                  <div
                    style={{ position: 'absolute', inset: 0, background: 'rgba(15, 23, 42, 0.6)', backdropFilter: 'blur(4px)', touchAction: 'manipulation' }}
                    onClick={(e) => { e.stopPropagation(); setShowDatePicker(false); }}
                  />
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="responsive-popup"
                    style={{ position: 'relative', background: 'white', borderRadius: '24px', boxShadow: '0 25px 50px -12px rgba(0,0,0,0.5)', maxWidth: '100%', maxHeight: '90vh', overflowY: 'auto', touchAction: 'manipulation' }}
                  >
                     <DateRangePicker 
                       checkIn={searchData.checkIn} 
                       checkOut={searchData.checkOut}
                       onChange={(inDate, outDate) => {
                         setSearchData(p => ({ ...p, checkIn: inDate, checkOut: outDate }));
                         if (inDate && outDate) {
                           setValidationErrorField(null);
                           setSearchError('');
                           try {
                             localStorage.setItem('staybuddy_last_search', JSON.stringify({
                               ...searchData,
                               checkIn: inDate,
                               checkOut: outDate
                             }));
                           } catch (_) {}
                         }
                       }}
                       onClose={() => setShowDatePicker(false)}
                       activeSelection={activeDateSelection}
                       setActiveSelection={setActiveDateSelection}
                     />
                  </div>
                </div>,
                document.body
              )}

              {/* Guests Block */}
              <div className="hero-search-item"
                onClick={() => {
                  setValidationErrorField(null);
                  setSearchError('');
                  setShowGuestPicker(!showGuestPicker);
                }}
                style={{ 
                  background: validationErrorField === 'adults' && (!searchData.adults || searchData.adults < 1) ? '#fef2f2' : '#f8fafc', 
                  borderRadius: '12px', 
                  padding: '12px 16px', 
                  minWidth: 0, 
                  display: 'flex', 
                  flexDirection: 'column', 
                  gap: 4, 
                  cursor: 'pointer', 
                  border: validationErrorField === 'adults' && (!searchData.adults || searchData.adults < 1) ? '2px solid #ef4444' : '1px solid transparent', 
                  transition: 'all 0.2s', 
                  position: 'relative' 
                }}
                onMouseEnter={e => {
                  if (validationErrorField !== 'adults' || (searchData.adults && searchData.adults >= 1)) e.currentTarget.style.borderColor = 'var(--brand-200)';
                }}
                onMouseLeave={e => {
                  if (validationErrorField !== 'adults' || (searchData.adults && searchData.adults >= 1)) e.currentTarget.style.borderColor = 'transparent';
                }}
              >
                <label style={{ fontSize: '0.7rem', fontWeight: 800, color: validationErrorField === 'adults' && (!searchData.adults || searchData.adults < 1) ? '#dc2626' : '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em', cursor: 'pointer' }}>
                  ROOMS & GUESTS <span style={{ color: '#ef4444', fontWeight: 900 }}>*</span>
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--brand-600)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-primary)', lineHeight: 1.2 }}>{searchData.rooms} Room, {searchData.adults} Adult</div>
                    <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: 2 }}>{searchData.children} Children</div>
                  </div>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#64748b" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
                </div>

                {mounted && showGuestPicker && createPortal(
                  <div style={{ position: 'fixed', inset: 0, zIndex: 10000, display: 'flex', justifyContent: 'center', alignItems: 'center', padding: '16px' }}>
                    <div
                      style={{ position: 'absolute', inset: 0, background: 'rgba(15, 23, 42, 0.6)', backdropFilter: 'blur(4px)', touchAction: 'manipulation' }}
                      onClick={(e) => { e.stopPropagation(); setShowGuestPicker(false); }}
                    />
                    <div
                      className="responsive-popup"
                      onClick={e => e.stopPropagation()}
                      style={{ position: 'relative', background: 'white', borderRadius: '24px', boxShadow: '0 25px 50px -12px rgba(0,0,0,0.5)', padding: 'var(--space-5)', width: 320, maxWidth: '100%', cursor: 'default', touchAction: 'manipulation' }}
                    >
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div>
                            <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>Rooms</div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Max 3 adults / room</div>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 12, border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', padding: '4px 8px' }}>
                            <button className="btn-ghost" style={{ padding: '4px 8px', fontSize: '1.2rem', lineHeight: 1 }} onClick={() => setSearchData(p => {
                              const adj = adjustRoomsAndAdults(p.rooms, p.adults, 'rooms', p.rooms - 1);
                              const safeA = Math.max(1, adj.adults);
                              const safeR = safeA === 1 ? 1 : Math.min(safeA, adj.rooms);
                              return { ...p, rooms: safeR, adults: safeA };
                            })}>−</button>
                            <span style={{ fontWeight: 700, width: 20, textAlign: 'center' }}>{searchData.rooms}</span>
                            <button className="btn-ghost" style={{ padding: '4px 8px', fontSize: '1.2rem', lineHeight: 1 }} onClick={() => setSearchData(p => {
                              const adj = adjustRoomsAndAdults(p.rooms, p.adults, 'rooms', Math.min(10, p.rooms + 1));
                              const safeA = Math.max(adj.adults, adj.rooms);
                              const safeR = safeA === 1 ? 1 : Math.min(safeA, adj.rooms);
                              return { ...p, rooms: safeR, adults: safeA };
                            })}>+</button>
                          </div>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div>
                            <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>Adults</div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Max {searchData.rooms * MAX_ADULTS_PER_ROOM} for {searchData.rooms} room{searchData.rooms > 1 ? 's' : ''}</div>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 12, border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', padding: '4px 8px' }}>
                            <button className="btn-ghost" style={{ padding: '4px 8px', fontSize: '1.2rem', lineHeight: 1 }} onClick={() => setSearchData(p => {
                              const adj = adjustRoomsAndAdults(p.rooms, p.adults, 'adults', p.adults - 1);
                              const safeA = Math.max(1, adj.adults);
                              const safeR = safeA === 1 ? 1 : Math.min(safeA, adj.rooms);
                              return { ...p, rooms: safeR, adults: safeA };
                            })}>−</button>
                            <span style={{ fontWeight: 700, width: 20, textAlign: 'center' }}>{searchData.adults}</span>
                            <button className="btn-ghost" style={{ padding: '4px 8px', fontSize: '1.2rem', lineHeight: 1 }} onClick={() => setSearchData(p => {
                              const adj = adjustRoomsAndAdults(p.rooms, p.adults, 'adults', Math.min(30, p.adults + 1));
                              const safeA = Math.max(1, adj.adults);
                              const safeR = safeA === 1 ? 1 : Math.min(safeA, adj.rooms);
                              return { ...p, rooms: safeR, adults: safeA };
                            })}>+</button>
                          </div>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div>
                            <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>Children</div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>0 - 17 Years Old</div>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 12, border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', padding: '4px 8px' }}>
                            <button className="btn-ghost" style={{ padding: '4px 8px', fontSize: '1.2rem', lineHeight: 1 }} onClick={() => setSearchData(p => ({ ...p, children: Math.max(0, p.children - 1) }))}>−</button>
                            <span style={{ fontWeight: 700, width: 20, textAlign: 'center' }}>{searchData.children}</span>
                            <button className="btn-ghost" style={{ padding: '4px 8px', fontSize: '1.2rem', lineHeight: 1 }} onClick={() => setSearchData(p => ({ ...p, children: Math.min(10, p.children + 1) }))}>+</button>
                          </div>
                        </div>

                        <div style={{
                          padding: '8px 10px',
                          borderRadius: '8px',
                          background: '#eff6ff',
                          border: '1px solid #bfdbfe',
                          color: '#1e40af',
                          fontSize: '0.75rem',
                          lineHeight: 1.3
                        }}>
                          💡 <strong>Max 3 adults per room.</strong> Adding 4 or more adults automatically calculates rooms and occupancy pricing.
                        </div>
                      </div>
                    </div>
                  </div>,
                  document.body
                )}
              </div>

              {/* Validation Error Alert Banner */}
              {searchError && (
                <div style={{
                  width: '100%',
                  background: '#fef2f2',
                  border: '1.5px solid #ef4444',
                  color: '#b91c1c',
                  padding: '9px 14px',
                  borderRadius: '10px',
                  fontSize: '0.86rem',
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  textAlign: 'center',
                  animation: 'fadeIn 0.25s ease-in-out',
                  boxShadow: '0 2px 8px rgba(239, 68, 68, 0.15)',
                  marginTop: 2,
                  marginBottom: 2,
                }}>
                  <span style={{ fontSize: '1.1rem' }}>⚠️</span>
                  <span>{searchError}</span>
                </div>
              )}

              {/* Search Button */}
              <button className="hero-search-btn"
                onClick={handleSearch}
                style={{ 
                  background: 'linear-gradient(135deg, #f0643b, #de532b)', 
                  color: 'white', 
                  border: 'none', 
                  borderRadius: '30px', 
                  padding: '14px 32px', 
                  fontSize: '1.1rem', 
                  fontWeight: 800, 
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  boxShadow: '0 4px 16px rgba(240, 100, 59, 0.3)',
                  flexShrink: 0,
                  alignSelf: 'center',
                  marginTop: 4,
                }}
              >
                🔍 SEARCH
              </button>
            </div>
      </>
  );

  return (
    <div>
      <style>{`
        @media (max-width: 1024px) {
          /* MASTER FIX: prevent ANY element from causing horizontal scroll */
          * { box-sizing: border-box !important; }
          
          /* Hero section full width */
          .hero-section-container { padding: 0 12px !important; }
          
          /* Search wrapper: column on mobile */
          .hero-search-wrapper {
            display: flex !important;
            flex-direction: column !important;
            width: 100% !important;
            max-width: 100% !important;
            padding: 10px !important;
            gap: 8px !important;
          }
          
          /* All search items: full width */
          .hero-search-item {
            width: 100% !important;
            flex: none !important;
            min-width: 0 !important;
            box-sizing: border-box !important;
          }
          
          /* Search button: full width */
          .hero-search-btn {
            width: 100% !important;
            flex: none !important;
            margin: 0 !important;
            border-radius: 12px !important;
            padding: 14px !important;
          }
          
          /* Hotel cards in scroll rows: smaller on mobile */
          .hotel-scroll-card { width: 260px !important; }
          
          /* Destination cards scroll: ensure doesn't overflow */
          .dest-scroll-row { padding-bottom: 8px !important; }
        }
        
        @media (max-width: 390px) {
          .hero-search-wrapper { padding: 8px !important; }
          .hotel-scroll-card { width: 220px !important; }
        }
      `}</style>
      
      {/* Helper to render property selector */}
      {(() => {
        const renderPropertySelector = (isCompact = false) => (
          <div 
            className="hide-scrollbar property-type-tabs"
            style={{ 
              display: 'flex', 
              flexDirection: 'row',
              flexWrap: 'nowrap',
              gap: isCompact ? 8 : 0, 
              overflowX: 'auto', 
              borderRadius: isCompact ? '0' : 'var(--radius-xl)', 
              boxShadow: isCompact ? 'none' : '0 4px 20px rgba(0,0,0,0.08)',
              width: 'fit-content',
              maxWidth: '100%',
              background: isCompact ? 'transparent' : 'white',
              WebkitOverflowScrolling: 'touch',
              border: 'none',
              userSelect: 'none',
              WebkitUserSelect: 'none',
              MozUserSelect: 'none',
              msUserSelect: 'none',
            }}>
            {[
              { id: 'Hotel', label: 'Hotels', icon: '🏨' },
              { id: 'Resort', label: 'Resorts', icon: '🌴' },
              { id: 'Villa', label: 'Villas', icon: '🏡' },
              { id: 'Homestay', label: 'Homestays', icon: '🏘️' },
              { id: 'HolidayPackage', label: 'Packages', icon: '🎒' }
            ].map((card, index, array) => {
              const isLast = index === array.length - 1;
              const isActive = searchData.propertyType === card.id;
              return (
                <div
                  key={card.id}
                  onClick={() => {
                    const isOpening = searchData.propertyType !== card.id;
                    setSearchData(p => ({ ...p, propertyType: isOpening ? card.id : '' }));
                    if (isOpening) {
                      if (window.scrollY > 80) {
                        setShowStickySearch(true);
                      }
                    } else {
                      setShowStickySearch(false);
                    }
                  }}
                  style={{
                    position: 'relative',
                    background: isActive ? (isCompact ? 'transparent' : 'var(--brand-50, #fff7ed)') : (isCompact ? 'transparent' : 'white'),
                    borderRight: isCompact ? 'none' : (isLast ? 'none' : '1px solid var(--border)'),
                    borderRadius: isCompact ? '8px' : 0,
                    padding: isCompact ? '4px 16px 8px 16px' : '12px 24px',
                    cursor: 'pointer',
                    minWidth: 0,
                    flex: '0 0 auto',
                    transition: 'all 0.2s ease',
                    textAlign: 'center',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexDirection: 'column',
                    gap: isCompact ? 2 : 8,
                    overflow: 'visible',
                    userSelect: 'none',
                    WebkitUserSelect: 'none',
                    MozUserSelect: 'none',
                    msUserSelect: 'none',
                  }}
                  onMouseEnter={e => {
                    if (!isActive) {
                      e.currentTarget.style.background = isCompact ? 'rgba(0,0,0,0.03)' : 'var(--brand-50, #fff7ed)';
                      e.currentTarget.style.transform = isCompact ? 'none' : 'translateY(-2px)';
                    }
                  }}
                  onMouseLeave={e => {
                    if (!isActive) {
                      e.currentTarget.style.background = 'transparent';
                      e.currentTarget.style.transform = 'translateY(0)';
                    }
                  }}
                >
                  <div style={{
                    fontSize: isCompact ? '1.3rem' : '1.6rem',
                    lineHeight: 1,
                    transition: 'transform 0.25s ease',
                    transform: isActive ? (isCompact ? 'scale(1.1)' : 'translateY(-2px) scale(1.15)') : 'scale(1)',
                    filter: isActive ? 'drop-shadow(0 2px 4px rgba(255, 107, 53, 0.3))' : 'none',
                    userSelect: 'none',
                    WebkitUserSelect: 'none'
                  }}>
                    {card.icon}
                  </div>
                  <div style={{
                    color: isActive ? 'var(--brand-700, #c2410c)' : (isCompact ? '#475569' : 'var(--text-primary)'),
                    fontWeight: 800,
                    fontSize: isCompact ? '0.74rem' : '0.85rem',
                    letterSpacing: '0.02em',
                    whiteSpace: 'nowrap',
                    transition: 'color 0.2s ease',
                    userSelect: 'none',
                    WebkitUserSelect: 'none'
                  }}>
                    {card.label}
                  </div>

                  {/* Active Indicator Underline Glow */}
                  {isActive && (
                    <div
                      style={{
                        position: 'absolute',
                        bottom: 0,
                        left: isCompact ? 8 : '12%',
                        right: isCompact ? 8 : '12%',
                        height: 3,
                        background: 'linear-gradient(90deg, #f0643b, #de532b)',
                        borderRadius: '3px 3px 0 0',
                        boxShadow: '0 -1px 6px rgba(240, 100, 59, 0.35)',
                        animation: 'fadeIn 0.2s ease'
                      }}
                    />
                  )}
                </div>
              );
            })}
          </div>
        );

        return (
          <>
            {/* Property Selector for Hero and Navbar (MakeMyTrip style) */}
            <Navbar 
              middleContent={renderPropertySelector(true)}
              extendedContent={showStickySearch ? renderSearchBar() : null}
            />

            {/* HERO BANNER SECTION (MakeMyTrip Style) */}
            <div 
              className="hero-banner-container"
              style={{ 
                position: 'relative',
                background: `linear-gradient(180deg, rgba(15, 23, 42, 0.36) 0%, rgba(15, 23, 42, 0.64) 100%), url('/images/hero-banner.jpg') center 35% / cover no-repeat`,
                padding: searchData.propertyType ? '32px 0 40px 0' : '44px 0 48px 0',
                marginTop: '-8px',
                transition: 'padding 0.3s ease',
                overflow: 'hidden',
                boxShadow: 'inset 0 -20px 30px -10px rgba(0,0,0,0.18)'
              }}
            >
              <div className="container hero-section-container" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '0 16px', position: 'relative', zIndex: 10 }}>
                {/* Floating Property Selector */}
                {renderPropertySelector(false)}

                {/* SEARCH BAR SECTION - OPENS ON SELECTION */}
                <div style={{
                  width: '100%',
                  maxHeight: searchData.propertyType ? '1000px' : '0px',
                  opacity: searchData.propertyType ? 1 : 0,
                  overflow: searchData.propertyType ? 'visible' : 'hidden',
                  transition: 'max-height 0.35s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.25s ease-in-out',
                  position: 'relative',
                  zIndex: 50
                }}>
                  {searchData.propertyType && renderSearchBar()}
                  {searchError && (
                    <div style={{ marginTop: 12, color: 'white', background: '#ef4444', padding: '6px 16px', borderRadius: 'var(--radius-full)', fontSize: '0.9rem', fontWeight: 600, animation: 'fadeIn 0.3s ease', textAlign: 'center', width: 'fit-content', margin: '12px auto 0' }}>
                      {searchError}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </>
        );
      })()}

      {/* ===== RECENT SEARCHES & VIEWED PROPERTIES ===== */}
      {recentItems.length > 0 && (
        <section style={{ padding: '20px 0 10px', background: '#ffffff', borderBottom: '1px solid #f1f5f9' }}>
          <div className="container">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 8 }}>
              <div>
                <div style={{ display: 'inline-block', background: '#fff7ed', color: '#ea580c', padding: '3px 12px', borderRadius: 'var(--radius-full)', fontSize: '0.72rem', fontWeight: 800, marginBottom: 4, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  🕒 Pick Up Where You Left Off
                </div>
                <h2 style={{ fontSize: '1.5rem', margin: 0, fontWeight: 900, color: '#0f172a' }}>
                  Recent <span style={{ color: 'var(--brand-600)' }}>Searches</span>
                </h2>
                <p style={{ color: '#64748b', fontSize: '0.85rem', margin: '2px 0 0' }}>
                  Quickly jump back into hotels or destinations you recently explored
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  try {
                    localStorage.removeItem('staybuddy_recent_searches');
                    setRecentItems([]);
                  } catch (_) {}
                }}
                style={{ background: 'none', border: 'none', color: '#94a3b8', fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer', padding: '6px 12px', borderRadius: 8 }}
                title="Clear your recent search history"
              >
                Clear History ✕
              </button>
            </div>

            <div
              className="no-scrollbar"
              style={{
                display: 'flex', gap: 14, overflowX: 'auto',
                padding: '4px 2px 14px', scrollSnapType: 'x mandatory',
                WebkitOverflowScrolling: 'touch',
                margin: '0 -4px'
              }}
            >
              {recentItems.map((item, idx) => (
                <div
                  key={`home-recent-${item.id || item.name}-${idx}`}
                  onClick={() => {
                    if (item.type === 'hotel' && item.id) {
                      router.push(`/hotels/${item.id}`);
                    } else {
                      router.push(`/hotels?city=${encodeURIComponent(item.name)}`);
                    }
                  }}
                  style={{
                    background: '#ffffff',
                    borderRadius: 18,
                    border: '1.5px solid #fed7aa',
                    padding: 12,
                    minWidth: 260,
                    maxWidth: 290,
                    flexShrink: 0,
                    cursor: 'pointer',
                    boxShadow: '0 4px 14px rgba(234, 88, 12, 0.08)',
                    transition: 'all 0.2s ease',
                    display: 'flex',
                    gap: 12,
                    alignItems: 'center',
                    scrollSnapAlign: 'start'
                  }}
                  onMouseEnter={e => {
                    e.currentTarget.style.transform = 'translateY(-2px)';
                    e.currentTarget.style.boxShadow = '0 8px 22px rgba(234, 88, 12, 0.16)';
                  }}
                  onMouseLeave={e => {
                    e.currentTarget.style.transform = 'none';
                    e.currentTarget.style.boxShadow = '0 4px 14px rgba(234, 88, 12, 0.08)';
                  }}
                >
                  {item.image ? (
                    <img
                      src={item.image}
                      alt={item.name}
                      style={{ width: 68, height: 68, borderRadius: 12, objectFit: 'cover', flexShrink: 0 }}
                    />
                  ) : (
                    <div style={{ width: 68, height: 68, borderRadius: 12, background: '#fff7ed', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.8rem', flexShrink: 0 }}>
                      {item.type === 'hotel' ? '🏨' : '📍'}
                    </div>
                  )}
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: '0.68rem', color: '#ea580c', fontWeight: 800, textTransform: 'uppercase' }}>
                      {item.type === 'hotel' ? '🏨 Viewed Stay' : '📍 Destination'}
                    </div>
                    <div style={{ fontWeight: 800, fontSize: '0.92rem', color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginTop: 2 }}>
                      {item.name}
                    </div>
                    <div style={{ fontSize: '0.74rem', color: '#64748b', marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {item.city ? `${item.city}, India` : 'Tap to continue'}
                    </div>
                    {Number(item.price) > 0 && (
                      <div style={{ fontSize: '0.85rem', fontWeight: 900, color: '#16a34a', marginTop: 4 }}>
                        ₹{Number(item.price).toLocaleString('en-IN')} <span style={{ fontSize: '0.68rem', color: '#64748b', fontWeight: 500 }}>/ night</span>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ===== TRENDING DESTINATIONS ===== */}
      <section style={{ padding: '24px 0 10px', background: 'var(--bg-secondary)', userSelect: 'none', WebkitUserSelect: 'none' }}>
        <div className="container" style={{ userSelect: 'none', WebkitUserSelect: 'none' }}>
          <div style={{ textAlign: 'left', marginBottom: 18, userSelect: 'none', WebkitUserSelect: 'none' }}>
            <div style={{ display: 'inline-block', background: 'var(--brand-50)', color: 'var(--brand-700)', padding: '3px 12px', borderRadius: 'var(--radius-full)', fontSize: '0.75rem', fontWeight: 700, marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.05em', userSelect: 'none', WebkitUserSelect: 'none' }}>Popular Destinations</div>
            <h2 style={{ fontSize: '1.8rem', margin: 0, userSelect: 'none', WebkitUserSelect: 'none' }}>Trending <span style={{ color: 'var(--brand-600)' }}>Right Now</span></h2>
            <p style={{ color: 'var(--text-secondary)', marginTop: 4, fontSize: '0.9rem', userSelect: 'none', WebkitUserSelect: 'none' }}>Top-rated destinations loved by millions of travelers</p>
          </div>
          <div
            className="no-scrollbar"
            style={{
              display: 'flex', gap: 14, overflowX: 'auto',
              padding: '6px 4px 12px', scrollSnapType: 'x mandatory',
              WebkitOverflowScrolling: 'touch',
              margin: '0 -4px'
            }}
          >
            {allDestinations.map((dest, index) => (
              <CityDestinationCard
                key={dest.city}
                city={dest.city}
                country={dest.country}
                hotels={dest.hotels}
                index={index}
                isLast={index === allDestinations.length - 1}
              />
            ))}
          </div>
        </div>
      </section>

      {/* ===== LIMITED TIME OFFER / FIRST BOOKING ₹150 DISCOUNT BANNER ===== */}
      <section className="container" style={{ margin: '20px auto' }}>
        <div 
          onClick={() => {
            try {
              localStorage.setItem('staybuddy_claimed_coupon', 'FIRST150');
              localStorage.setItem('staybuddy_coupon', 'FIRST150');
            } catch (e) {}
            router.push('/hotels?coupon=FIRST150');
          }}
          style={{
            background: 'linear-gradient(135deg, #f59e0b 0%, #ea580c 50%, #d97706 100%)',
            borderRadius: 'var(--radius-xl)',
            padding: 'var(--space-6) var(--space-8)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 'var(--space-4)',
            boxShadow: '0 16px 36px -8px rgba(234, 88, 12, 0.35)',
            position: 'relative',
            overflow: 'hidden',
            cursor: 'pointer',
            transition: 'transform 0.3s ease, box-shadow 0.3s ease'
          }}
          onMouseEnter={e => {
            (e.currentTarget as HTMLElement).style.transform = 'translateY(-3px)';
            (e.currentTarget as HTMLElement).style.boxShadow = '0 20px 40px -8px rgba(234, 88, 12, 0.45)';
          }}
          onMouseLeave={e => {
            (e.currentTarget as HTMLElement).style.transform = 'translateY(0)';
            (e.currentTarget as HTMLElement).style.boxShadow = '0 16px 36px -8px rgba(234, 88, 12, 0.35)';
          }}>
            {/* Floating celebratory decorative graphics */}
            <div style={{ position: 'absolute', right: '-3%', top: '-20%', fontSize: '9rem', opacity: 0.14, pointerEvents: 'none', animation: 'floatGentle 4s ease-in-out infinite' }}>🎉</div>
            <div style={{ position: 'absolute', left: '42%', bottom: '-15%', fontSize: '5rem', opacity: 0.08, pointerEvents: 'none', animation: 'floatGentle 3.5s ease-in-out infinite' }}>✨</div>
            
            <div style={{ position: 'relative', zIndex: 1, flex: '1 1 400px' }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: 'rgba(255,255,255,0.22)', backdropFilter: 'blur(4px)', color: 'white', padding: '4px 12px', borderRadius: 'var(--radius-full)', fontSize: '0.78rem', fontWeight: 800, marginBottom: 12, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                <span>⚡</span> Limited Time Offer
              </div>
              <h2 style={{ color: 'white', marginBottom: 8, fontSize: '1.8rem', fontWeight: 900, textShadow: '0 2px 4px rgba(0,0,0,0.1)' }}>Flat ₹150 Off On Your 1st Booking!</h2>
              <p style={{ color: 'rgba(255,255,255,0.95)', fontSize: '1.02rem', margin: 0, lineHeight: 1.5 }}>
                Use coupon <span style={{ background: 'rgba(255,255,255,0.25)', border: '1px dashed rgba(255,255,255,0.7)', padding: '2px 8px', borderRadius: 6, fontWeight: 900, letterSpacing: '0.04em' }}>FIRST150</span> — automatically applied at checkout from StayBuddy margin!
              </p>
            </div>
            
            <div style={{ position: 'relative', zIndex: 1 }}>
              <span style={{
                background: 'white', color: '#ea580c', fontWeight: 800, padding: '14px 28px', 
                borderRadius: 'var(--radius-lg)', display: 'inline-flex',
                alignItems: 'center', gap: 6,
                boxShadow: '0 8px 20px -4px rgba(0,0,0,0.2)'
              }}>
                Claim Discount →
              </span>
            </div>
          </div>
      </section>

      {/* ===== BUDGET STAYS CARD ===== */}
      <section className="container" style={{ marginBottom: '22px' }}>
        <Link 
          href="/hotels?maxPrice=1199" 
          style={{ textDecoration: 'none' }}
          onClick={() => {
            try {
              const saved = localStorage.getItem('staybuddy_last_search');
              if (saved) {
                const p = JSON.parse(saved);
                localStorage.setItem('staybuddy_last_search', JSON.stringify({ ...p, location: '' }));
              }
            } catch (e) {}
          }}
        >
          <div style={{
            position: 'relative',
            borderRadius: 'var(--radius-xl)',
            padding: 'var(--space-6) var(--space-8)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            boxShadow: 'var(--shadow-md)',
            transition: 'all 0.3s ease',
            cursor: 'pointer',
            overflow: 'hidden',
            minHeight: '200px'
          }}
          onMouseEnter={e => { (e.currentTarget as HTMLElement).style.boxShadow = '0 20px 40px rgba(0,0,0,0.2)'; (e.currentTarget as HTMLElement).style.transform = 'translateY(-4px)'; }}
          onMouseLeave={e => { (e.currentTarget as HTMLElement).style.boxShadow = 'var(--shadow-md)'; (e.currentTarget as HTMLElement).style.transform = 'translateY(0)'; }}>
            
            {/* Background Image & Overlay */}
            <div style={{
              position: 'absolute', inset: 0, zIndex: 0,
              backgroundImage: 'url("https://images.unsplash.com/photo-1566073771259-6a8506099945?ixlib=rb-4.0.3&auto=format&fit=crop&w=1200&q=80")',
              backgroundSize: 'cover', backgroundPosition: 'center'
            }} />
            <div style={{
              position: 'absolute', inset: 0, zIndex: 1,
              background: 'linear-gradient(to right, rgba(15, 23, 42, 0.9) 0%, rgba(15, 23, 42, 0.6) 50%, rgba(15, 23, 42, 0.2) 100%)'
            }} />

            <div style={{ position: 'relative', zIndex: 2, display: 'flex', alignItems: 'center', gap: 24 }}>
              <div style={{ 
                background: 'var(--brand-500)', color: 'white', width: 64, height: 64, 
                borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', 
                fontSize: '2rem', boxShadow: '0 8px 16px rgba(249, 115, 22, 0.4)' 
              }}>
                💸
              </div>
              <div>
                <div style={{ display: 'inline-block', background: 'rgba(255,255,255,0.2)', backdropFilter: 'blur(4px)', color: 'white', padding: '4px 12px', borderRadius: 'var(--radius-full)', fontSize: '0.75rem', fontWeight: 700, marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Pocket Friendly
                </div>
                <h3 style={{ margin: 0, color: 'white', fontSize: '1.8rem', fontWeight: 800, textShadow: '0 2px 10px rgba(0,0,0,0.3)' }}>Hotels under ₹1,199</h3>
                <p style={{ margin: 0, color: 'rgba(255,255,255,0.9)', fontSize: '1rem', marginTop: 4, textShadow: '0 1px 4px rgba(0,0,0,0.3)' }}>Affordable stays without compromising on comfort.</p>
              </div>
            </div>
            <div style={{ 
              position: 'relative', zIndex: 2, background: 'white', color: 'var(--brand-600)', 
              width: 48, height: 48, borderRadius: '50%', display: 'flex', alignItems: 'center', 
              justifyContent: 'center', fontSize: '1.5rem', fontWeight: 800, boxShadow: '0 4px 12px rgba(0,0,0,0.1)' 
            }}>
              →
            </div>
          </div>
        </Link>
      </section>


      {/* ===== SPOTLIGHT DUO: NEW ON STAYBUDDY & HOTELS FOR CORPORATE (Separate Above Section) ===== */}
      <section className="container" style={{ marginBottom: '24px' }}>
        <style>{`
          .spotlight-duo-grid {
            display: grid;
            grid-template-columns: repeat(2, 1fr);
            gap: 18px;
          }
          @media (max-width: 768px) {
            .spotlight-duo-grid {
              display: flex !important;
              flex-direction: row !important;
              flex-wrap: nowrap !important;
              overflow-x: auto !important;
              scroll-snap-type: x mandatory;
              gap: 12px;
              padding: 2px 16px 12px !important;
              margin-left: -16px;
              margin-right: -16px;
              scrollbar-width: none;
              -ms-overflow-style: none;
              -webkit-overflow-scrolling: touch;
            }
            .spotlight-duo-grid::-webkit-scrollbar {
              display: none;
            }
            .spotlight-duo-card {
              flex: 0 0 295px !important;
              width: 295px !important;
              min-width: 295px !important;
              scroll-snap-align: start;
            }
          }

          @keyframes liveRadarPulse {
            0% { transform: scale(0.9); box-shadow: 0 0 0 0 rgba(234, 88, 12, 0.65); }
            70% { transform: scale(1.1); box-shadow: 0 0 0 5px rgba(234, 88, 12, 0); }
            100% { transform: scale(0.9); box-shadow: 0 0 0 0 rgba(234, 88, 12, 0); }
          }
          @keyframes liveCorporatePulse {
            0% { transform: scale(0.9); box-shadow: 0 0 0 0 rgba(14, 165, 233, 0.65); }
            70% { transform: scale(1.1); box-shadow: 0 0 0 5px rgba(14, 165, 233, 0); }
            100% { transform: scale(0.9); box-shadow: 0 0 0 0 rgba(14, 165, 233, 0); }
          }
          @keyframes ambientOrangeBreath {
            0%, 100% {
              box-shadow: 0 4px 18px -2px rgba(234, 88, 12, 0.16), 0 0 0 1px rgba(249, 115, 22, 0.32);
            }
            50% {
              box-shadow: 0 8px 24px -2px rgba(234, 88, 12, 0.32), 0 0 0 1px rgba(249, 115, 22, 0.55);
            }
          }
          @keyframes ambientCorporateBreath {
            0%, 100% {
              box-shadow: 0 4px 18px -2px rgba(14, 165, 233, 0.14), 0 0 0 1px rgba(56, 189, 248, 0.28);
            }
            50% {
              box-shadow: 0 8px 22px -2px rgba(14, 165, 233, 0.28), 0 0 0 1px rgba(56, 189, 248, 0.52);
            }
          }
          @keyframes shineRaySweep {
            0% { transform: translateX(-160%) skewX(-20deg); }
            25%, 100% { transform: translateX(260%) skewX(-20deg); }
          }
          @keyframes kenBurnsPhotoZoom {
            0% { transform: scale(1) translate(0, 0); }
            50% { transform: scale(1.06) translate(-0.8%, -0.8%); }
            100% { transform: scale(1) translate(0, 0); }
          }
          .spotlight-card-inner {
            border: 1.5px solid transparent;
            border-radius: 18px;
            padding: 14px 18px;
            position: relative;
            overflow: hidden;
            display: flex;
            flex-direction: column;
            justify-content: space-between;
            width: 100%;
            height: 220px;
            min-height: 220px;
            cursor: pointer;
            transition: transform 0.22s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.22s ease, border-color 0.2s ease, filter 0.2s ease;
            user-select: none;
            -webkit-tap-highlight-color: transparent;
            touch-action: manipulation;
            will-change: transform, box-shadow, border-color;
            transform: translateZ(0);
            backface-visibility: hidden;
            box-shadow: 0 4px 16px rgba(15, 23, 42, 0.08);
          }
          @media (max-width: 768px) {
            .spotlight-card-inner {
              height: 198px;
              min-height: 198px;
              padding: 12px 14px;
              border-radius: 16px;
            }
          }
          .spotlight-duo-card:hover .spotlight-card-inner,
          .spotlight-card-inner:hover {
            transform: translateY(-4px);
            filter: brightness(1.03);
            border: 1.5px solid #ea580c !important;
            box-shadow: 0 12px 28px rgba(234, 88, 12, 0.3) !important;
          }
          .spotlight-duo-card:active .spotlight-card-inner,
          .spotlight-card-inner:active {
            transform: translateY(1px) scale(0.985) !important;
            border: 1.5px solid #ea580c !important;
            box-shadow: 0 6px 18px rgba(234, 88, 12, 0.25) !important;
            transition: transform 0.06s ease-out !important;
          }
          .spotlight-full-photo {
            position: absolute;
            inset: 0;
            width: 100%;
            height: 100%;
            object-fit: cover;
            animation: kenBurnsPhotoZoom 12s ease-in-out infinite alternate;
            transition: opacity 0.8s cubic-bezier(0.4, 0, 0.2, 1);
            display: block;
            z-index: 1;
            will-change: opacity, transform;
            transform: translateZ(0);
          }
          .spotlight-photo-overlay-new {
            position: absolute;
            inset: 0;
            background: linear-gradient(180deg, rgba(15, 23, 42, 0.15) 0%, rgba(30, 27, 75, 0.4) 30%, rgba(15, 23, 42, 0.92) 100%);
            z-index: 2;
            pointer-events: none;
          }
          .spotlight-photo-overlay-corp {
            position: absolute;
            inset: 0;
            background: linear-gradient(180deg, rgba(15, 23, 42, 0.15) 0%, rgba(8, 47, 73, 0.4) 30%, rgba(15, 23, 42, 0.92) 100%);
            z-index: 2;
            pointer-events: none;
          }
          .spotlight-card-inner .shine-ray {
            position: absolute;
            top: 0;
            left: 0;
            width: 50%;
            height: 100%;
            background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.35), transparent);
            pointer-events: none;
            animation: shineRaySweep 4.5s infinite ease-in-out;
            z-index: 4;
            will-change: transform;
          }
          .spotlight-card-inner:hover .shine-ray {
            animation: shineRaySweep 1.5s infinite ease-in-out;
          }
          .spotlight-card-inner .cta-arrow {
            transition: transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1);
            display: inline-block;
          }
          .spotlight-card-inner:hover .cta-arrow {
            transform: translateX(4px);
          }
        `}</style>
        <div className="spotlight-duo-grid">
          
          {/* Card 1 - Newly Added Hotels (Edge-to-Edge Real Hotel Photos Auto-Slideshow with Crisp Light Orange Border) */}
          <Link 
            href="/hotels?sort=newest" 
            prefetch={true} 
            className="spotlight-duo-card" 
            style={{ textDecoration: 'none', color: 'inherit', display: 'flex' }}
          >
            <div 
              className="spotlight-card-inner"
            >
              {/* Full Background Real Photos Auto-Slideshow: First photo of each property */}
              {newlyAddedSlides.map((slide: any, idx: number) => {
                const isActive = idx === activeNewHotelIndex;
                return (
                  <img 
                    key={slide.id || idx}
                    src={slide.photo} 
                    alt={slide.name} 
                    decoding="async"
                    loading={idx === 0 ? "eager" : "lazy"}
                    className="spotlight-full-photo" 
                    style={{
                      opacity: isActive ? 1 : 0,
                      zIndex: 1
                    }}
                  />
                );
              })}
              <div className="spotlight-photo-overlay-new" />
              <div className="shine-ray" />
              
              {/* Top Row: Floating Glass Badges */}
              <div style={{
                position: 'relative',
                zIndex: 3,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                width: '100%',
                gap: 6
              }}>
                <div style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  background: 'rgba(255, 255, 255, 0.94)',
                  backdropFilter: 'blur(8px)',
                  color: '#c2410c',
                  padding: '3px 10px',
                  borderRadius: 9999,
                  fontSize: '0.7rem',
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  border: '1px solid rgba(254, 215, 170, 0.8)',
                  boxShadow: '0 2px 8px rgba(234, 88, 12, 0.2)'
                }}>
                  <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#ea580c', display: 'inline-block', animation: 'liveRadarPulse 1.8s infinite' }} />
                  <span>Newly Added</span>
                </div>

                <div style={{
                  background: 'rgba(15, 23, 42, 0.8)',
                  backdropFilter: 'blur(6px)',
                  color: '#ffedd5',
                  padding: '3px 10px',
                  borderRadius: 20,
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  border: '1px solid rgba(251, 146, 60, 0.3)',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.2)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                  maxWidth: '58%',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap'
                }}>
                  <span style={{ color: '#fb923c' }}>🏨</span>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {newlyAddedSlides[activeNewHotelIndex]?.name || 'Fresh Stays'}
                    {newlyAddedSlides[activeNewHotelIndex]?.city ? ` • ${newlyAddedSlides[activeNewHotelIndex].city}` : ''}
                  </span>
                </div>
              </div>

              {/* Bottom Transparent Overlay Content */}
              <div style={{ position: 'relative', zIndex: 3 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginBottom: 6 }}>
                  {newlyAddedSlides.map((_, dotIdx) => (
                    <span 
                      key={dotIdx}
                      style={{
                        height: 3,
                        width: dotIdx === activeNewHotelIndex ? 18 : 5,
                        borderRadius: 3,
                        background: dotIdx === activeNewHotelIndex ? '#ea580c' : 'rgba(255, 255, 255, 0.45)',
                        transition: 'all 0.3s ease'
                      }}
                    />
                  ))}
                </div>

                <h3 style={{ 
                  color: '#ffffff', 
                  marginBottom: 3, 
                  fontSize: '1.24rem', 
                  fontWeight: 800,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  textShadow: '0 2px 8px rgba(0,0,0,0.7)'
                }}>
                  <span>Newly Added Hotels</span>
                  <span style={{ color: '#fb923c', fontSize: '1rem' }}>✨</span>
                </h3>
                <p style={{ 
                  color: 'rgba(255, 255, 255, 0.9)', 
                  fontSize: '0.8rem', 
                  margin: '0 0 8px 0', 
                  lineHeight: 1.35,
                  textShadow: '0 1px 4px rgba(0,0,0,0.7)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  display: '-webkit-box',
                  WebkitLineClamp: 1,
                  WebkitBoxOrient: 'vertical'
                }}>
                  Discover freshly onboarded boutique stays & verified hotels with special launch offers.
                </p>

                <div style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  background: 'linear-gradient(135deg, #ea580c 0%, #f97316 100%)',
                  color: '#ffffff',
                  padding: '5px 14px',
                  borderRadius: 20,
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  boxShadow: '0 3px 12px rgba(234, 88, 12, 0.4)',
                  border: '1px solid rgba(255, 255, 255, 0.25)'
                }}>
                  <span>Explore Newly Added</span>
                  <span className="cta-arrow">→</span>
                </div>
              </div>
            </div>
          </Link>

          {/* Card 2 - Hotels for Corporate (Edge-to-Edge Corporate Photo with Crisp Light Blue Border) */}
          <Link 
            href="/hotels?category=business" 
            prefetch={true} 
            className="spotlight-duo-card" 
            style={{ textDecoration: 'none', color: 'inherit', display: 'flex' }}
          >
            <div 
              className="spotlight-card-inner"
            >
              {/* Full Background Real Corporate Photo */}
              <img 
                src={corporateRealPhoto} 
                alt="Hotels for Corporate" 
                decoding="async"
                loading="lazy"
                className="spotlight-full-photo" 
                style={{ animationDelay: '1.5s' }}
              />
              <div className="spotlight-photo-overlay-corp" />
              <div className="shine-ray" />
              
              {/* Top Row: Floating Glass Badges */}
              <div style={{
                position: 'relative',
                zIndex: 3,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                width: '100%',
                gap: 6
              }}>
                <div style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  background: 'rgba(255, 255, 255, 0.94)',
                  backdropFilter: 'blur(8px)',
                  color: '#0284c7',
                  padding: '3px 10px',
                  borderRadius: 9999,
                  fontSize: '0.7rem',
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  border: '1px solid rgba(186, 230, 253, 0.8)',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.15)'
                }}>
                  <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#0284c7', display: 'inline-block', animation: 'liveCorporatePulse 1.8s infinite' }} />
                  <span>Corporate & B2B</span>
                </div>

                <div style={{
                  background: 'rgba(15, 23, 42, 0.8)',
                  backdropFilter: 'blur(6px)',
                  color: '#38bdf8',
                  padding: '3px 10px',
                  borderRadius: 20,
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  border: '1px solid rgba(56, 189, 248, 0.3)',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.2)'
                }}>
                  🧾 GST Invoices Ready
                </div>
              </div>

              {/* Bottom Transparent Overlay Content */}
              <div style={{ position: 'relative', zIndex: 3 }}>
                <h3 style={{ 
                  color: '#ffffff', 
                  marginBottom: 3, 
                  fontSize: '1.24rem', 
                  fontWeight: 800,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  textShadow: '0 2px 8px rgba(0,0,0,0.7)'
                }}>
                  <span>Hotels for Corporate</span>
                  <span style={{ fontSize: '1rem' }}>🏢</span>
                </h3>
                <p style={{ 
                  color: 'rgba(255, 255, 255, 0.9)', 
                  fontSize: '0.8rem', 
                  margin: '0 0 8px 0', 
                  lineHeight: 1.35,
                  textShadow: '0 1px 4px rgba(0,0,0,0.7)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  display: '-webkit-box',
                  WebkitLineClamp: 1,
                  WebkitBoxOrient: 'vertical'
                }}>
                  Seamless corporate stays with express check-in, high-speed WiFi, work desks & GST invoices.
                </p>

                <div style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  background: 'linear-gradient(135deg, #0284c7 0%, #0ea5e9 100%)',
                  color: '#ffffff',
                  padding: '5px 14px',
                  borderRadius: 20,
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  boxShadow: '0 3px 12px rgba(2, 132, 199, 0.4)',
                  border: '1px solid rgba(255, 255, 255, 0.25)'
                }}>
                  <span>Explore Corporate</span>
                  <span className="cta-arrow">→</span>
                </div>
              </div>
            </div>
          </Link>

        </div>
      </section>

      {/* ===== FLAGSHIP HOTEL STORES (4★ & 5★ Premier Luxury Brands with Interactive Stays Showcase) ===== */}
      <FlagshipHotelStores
        dbHotels={hotels}
        checkIn={searchData.checkIn}
        checkOut={searchData.checkOut}
        adults={searchData.adults}
        rooms={searchData.rooms}
      />


      {/* ===== HOTEL COLLECTIONS CARDS (Premier 4 & 5 Star, Luxury Chains, Resorts & Heritage) ===== */}
      <section className="container" style={{ marginBottom: '26px' }}>
        <style>{`
          .home-collections-grid {
            display: grid;
            grid-template-columns: repeat(4, 1fr);
            gap: 18px;
          }
          @media (max-width: 1100px) {
            .home-collections-grid {
              grid-template-columns: repeat(2, 1fr);
              gap: 16px;
            }
          }
          @media (max-width: 768px) {
            .home-collections-grid {
              display: flex !important;
              flex-direction: row !important;
              flex-wrap: nowrap !important;
              overflow-x: auto !important;
              scroll-snap-type: x mandatory;
              gap: 14px;
              padding: 4px 16px 14px !important;
              margin-left: -16px;
              margin-right: -16px;
              scrollbar-width: none;
              -ms-overflow-style: none;
              -webkit-overflow-scrolling: touch;
            }
            .home-collections-grid::-webkit-scrollbar {
              display: none;
            }
            .home-collections-card {
              flex: 0 0 280px !important;
              width: 280px !important;
              min-width: 280px !important;
              scroll-snap-align: start;
            }
          }
        `}</style>
        <div className="home-collections-grid">
          
          {/* Card 1 - Curated Collections: Premium Hotel Groups */}
          <Link href="/hotels?category=premium" className="home-collections-card" style={{ textDecoration: 'none', color: 'inherit', display: 'flex' }}>
            <div style={{
              background: 'linear-gradient(135deg, var(--brand-50), var(--brand-100))',
              borderRadius: 'var(--radius-xl)', padding: 'var(--space-6)',
              border: '1px solid var(--brand-200)', position: 'relative', overflow: 'hidden',
              display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
              width: '100%', cursor: 'pointer',
              transition: 'transform 0.25s ease, box-shadow 0.25s ease'
            }}
            onMouseEnter={e => {
              (e.currentTarget as HTMLElement).style.transform = 'translateY(-4px)';
              (e.currentTarget as HTMLElement).style.boxShadow = '0 16px 32px rgba(234, 88, 12, 0.15)';
            }}
            onMouseLeave={e => {
              (e.currentTarget as HTMLElement).style.transform = 'translateY(0)';
              (e.currentTarget as HTMLElement).style.boxShadow = 'none';
            }}>
              <div style={{ position: 'absolute', right: '5%', bottom: '-10%', fontSize: '6rem', opacity: 0.1, pointerEvents: 'none' }}>🏨</div>
              <div style={{ position: 'relative', zIndex: 1, marginBottom: 24 }}>
                <div style={{ display: 'inline-block', background: 'white', color: 'var(--brand-700)', padding: '4px 10px', borderRadius: 'var(--radius-full)', fontSize: '0.75rem', fontWeight: 700, marginBottom: 12, textTransform: 'uppercase', border: '1px solid var(--brand-200)' }}>Curated Collections</div>
                <h3 style={{ color: 'var(--brand-900)', marginBottom: 8, fontSize: '1.4rem' }}>Premium Hotel Groups</h3>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem', margin: 0 }}>Discover luxury heritage chains and exclusive beachfront resorts.</p>
              </div>
              <div style={{ color: 'var(--brand-600)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4, position: 'relative', zIndex: 1 }}>
                View Collection →
              </div>
            </div>
          </Link>

          {/* Card 2 - Premier Luxury: 4 & 5 Star Hotels */}
          <Link href="/hotels?starRating=4,5" className="home-collections-card" style={{ textDecoration: 'none', color: 'inherit', display: 'flex' }}>
            <div style={{
              background: 'linear-gradient(135deg, #fff7ed, #ffedd5)',
              borderRadius: 'var(--radius-xl)', padding: 'var(--space-6)',
              border: '1.5px solid #fed7aa', position: 'relative', overflow: 'hidden',
              display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
              width: '100%', cursor: 'pointer',
              transition: 'transform 0.25s ease, box-shadow 0.25s ease'
            }}
            onMouseEnter={e => {
              (e.currentTarget as HTMLElement).style.transform = 'translateY(-4px)';
              (e.currentTarget as HTMLElement).style.boxShadow = '0 16px 32px rgba(240, 100, 59, 0.18)';
            }}
            onMouseLeave={e => {
              (e.currentTarget as HTMLElement).style.transform = 'translateY(0)';
              (e.currentTarget as HTMLElement).style.boxShadow = 'none';
            }}>
              <div style={{ position: 'absolute', right: '5%', bottom: '-10%', fontSize: '6rem', opacity: 0.1, pointerEvents: 'none' }}>⭐</div>
              <div style={{ position: 'relative', zIndex: 1, marginBottom: 24 }}>
                <div style={{ display: 'inline-block', background: 'white', color: '#c2410c', padding: '4px 10px', borderRadius: 'var(--radius-full)', fontSize: '0.75rem', fontWeight: 800, marginBottom: 12, textTransform: 'uppercase', border: '1px solid #fed7aa', boxShadow: '0 2px 6px rgba(234, 88, 12, 0.1)' }}>Premier Luxury</div>
                <h3 style={{ color: '#7c2d12', marginBottom: 8, fontSize: '1.4rem' }}>4 & 5 Star Hotels</h3>
                <p style={{ color: '#9a3412', fontSize: '0.95rem', margin: 0, opacity: 0.9 }}>Book elite 4-star and 5-star premier stays with world-class hospitality.</p>
              </div>
              <div style={{ color: '#ea580c', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4, position: 'relative', zIndex: 1 }}>
                Explore 4★ & 5★ Stays →
              </div>
            </div>
          </Link>

          {/* Card 3 - Trending: Beachfront Resorts */}
          <Link href="/hotels?propertyType=Resort" className="home-collections-card" style={{ textDecoration: 'none', color: 'inherit', display: 'flex' }}>
            <div style={{
              background: 'linear-gradient(135deg, #f0fdfa, #ccfbf1)',
              borderRadius: 'var(--radius-xl)', padding: 'var(--space-6)',
              border: '1px solid #99f6e4', position: 'relative', overflow: 'hidden',
              display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
              width: '100%', cursor: 'pointer',
              transition: 'transform 0.25s ease, box-shadow 0.25s ease'
            }}
            onMouseEnter={e => {
              (e.currentTarget as HTMLElement).style.transform = 'translateY(-4px)';
              (e.currentTarget as HTMLElement).style.boxShadow = '0 16px 32px rgba(15, 118, 110, 0.15)';
            }}
            onMouseLeave={e => {
              (e.currentTarget as HTMLElement).style.transform = 'translateY(0)';
              (e.currentTarget as HTMLElement).style.boxShadow = 'none';
            }}>
              <div style={{ position: 'absolute', right: '5%', bottom: '-10%', fontSize: '6rem', opacity: 0.1, pointerEvents: 'none' }}>🌴</div>
              <div style={{ position: 'relative', zIndex: 1, marginBottom: 24 }}>
                <div style={{ display: 'inline-block', background: 'white', color: '#0f766e', padding: '4px 10px', borderRadius: 'var(--radius-full)', fontSize: '0.75rem', fontWeight: 700, marginBottom: 12, textTransform: 'uppercase', border: '1px solid #99f6e4' }}>Trending</div>
                <h3 style={{ color: '#134e4a', marginBottom: 8, fontSize: '1.4rem' }}>Beachfront Resorts</h3>
                <p style={{ color: '#0f766e', fontSize: '0.95rem', margin: 0, opacity: 0.8 }}>Escape to top-rated seaside getaways with private beaches.</p>
              </div>
              <div style={{ color: '#0d9488', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4, position: 'relative', zIndex: 1 }}>
                Explore Resorts →
              </div>
            </div>
          </Link>

          {/* Card 4 - Experiences: Heritage Stays */}
          <Link href="/hotels?minRating=5" className="home-collections-card" style={{ textDecoration: 'none', color: 'inherit', display: 'flex' }}>
            <div style={{
              background: 'linear-gradient(135deg, #fef3c7, #fde68a)',
              borderRadius: 'var(--radius-xl)', padding: 'var(--space-6)',
              border: '1px solid #fcd34d', position: 'relative', overflow: 'hidden',
              display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
              width: '100%', cursor: 'pointer',
              transition: 'transform 0.25s ease, box-shadow 0.25s ease'
            }}
            onMouseEnter={e => {
              (e.currentTarget as HTMLElement).style.transform = 'translateY(-4px)';
              (e.currentTarget as HTMLElement).style.boxShadow = '0 16px 32px rgba(180, 83, 9, 0.15)';
            }}
            onMouseLeave={e => {
              (e.currentTarget as HTMLElement).style.transform = 'translateY(0)';
              (e.currentTarget as HTMLElement).style.boxShadow = 'none';
            }}>
              <div style={{ position: 'absolute', right: '5%', bottom: '-10%', fontSize: '6rem', opacity: 0.1, pointerEvents: 'none' }}>🏰</div>
              <div style={{ position: 'relative', zIndex: 1, marginBottom: 24 }}>
                <div style={{ display: 'inline-block', background: 'white', color: '#b45309', padding: '4px 10px', borderRadius: 'var(--radius-full)', fontSize: '0.75rem', fontWeight: 700, marginBottom: 12, textTransform: 'uppercase', border: '1px solid #fcd34d' }}>Experiences</div>
                <h3 style={{ color: '#78350f', marginBottom: 8, fontSize: '1.4rem' }}>Heritage Stays</h3>
                <p style={{ color: '#b45309', fontSize: '0.95rem', margin: 0, opacity: 0.8 }}>Experience royal treatment at historical palaces and forts.</p>
              </div>
              <div style={{ color: '#d97706', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4, position: 'relative', zIndex: 1 }}>
                See Heritage Stays →
              </div>
            </div>
          </Link>

        </div>
      </section>

      {/* ===== PARTNER GRAPHIC CARD ===== */}
      <PartnerGraphicCard />
      <HomeStatsSection />
      <HomeReferralSection />

      {/* ===== WHY STAYBUDDY & GUEST REVIEWS (Smart Unified Section) ===== */}
      <section style={{ padding: '36px 0 40px', background: 'var(--bg-secondary)', borderTop: '1px solid var(--border)' }}>
        <div className="container">
          <style>{`
            .why-staybuddy-grid {
              display: grid;
              grid-template-columns: repeat(3, 1fr);
              gap: 16px;
              margin-bottom: 28px;
            }
            .why-staybuddy-card {
              padding: 24px 20px;
              background: #ffffff;
              border-radius: 18px;
              border: 1.5px solid var(--border);
              display: flex;
              flex-direction: column;
              align-items: center;
              text-align: center;
              gap: 12px;
              box-shadow: 0 2px 10px rgba(0, 0, 0, 0.03);
              transition: all 0.25s ease;
            }
            .why-staybuddy-indicator {
              display: none;
            }
            .home-reviews-grid {
              display: grid;
              grid-template-columns: repeat(auto-fit, minmax(290px, 1fr));
              gap: 16px;
            }
            @media (max-width: 900px) {
              .why-staybuddy-grid {
                grid-template-columns: repeat(2, 1fr);
              }
            }
            @media (max-width: 768px) {
              .why-staybuddy-grid {
                display: flex !important;
                flex-direction: row !important;
                flex-wrap: nowrap !important;
                overflow-x: auto !important;
                scroll-snap-type: x mandatory;
                gap: 12px;
                padding: 4px 16px 14px !important;
                margin-left: -16px;
                margin-right: -16px;
                margin-bottom: 12px !important;
                scrollbar-width: none;
                -ms-overflow-style: none;
                -webkit-overflow-scrolling: touch;
              }
              .why-staybuddy-grid::-webkit-scrollbar {
                display: none;
              }
              .why-staybuddy-card {
                flex: 0 0 240px !important;
                width: 240px !important;
                min-width: 240px !important;
                max-width: 240px !important;
                scroll-snap-align: start;
                padding: 22px 18px;
              }
              .why-staybuddy-indicator {
                display: block;
                width: 70px;
                height: 4px;
                background: linear-gradient(90deg, #f0643b, #de532b);
                border-radius: 4px;
                margin: 0 auto 28px;
              }
              .home-reviews-grid {
                display: flex !important;
                flex-direction: row !important;
                flex-wrap: nowrap !important;
                overflow-x: auto !important;
                scroll-snap-type: x mandatory;
                gap: 14px;
                padding: 4px 16px 16px !important;
                margin-left: -16px;
                margin-right: -16px;
                scrollbar-width: none;
                -ms-overflow-style: none;
                -webkit-overflow-scrolling: touch;
              }
              .home-reviews-grid::-webkit-scrollbar {
                display: none;
              }
              .home-review-card {
                flex: 0 0 280px !important;
                width: 280px !important;
                min-width: 280px !important;
                max-width: 280px !important;
                scroll-snap-align: start;
              }
            }
          `}</style>

          {/* 1. WHY STAYBUDDY HEADER */}
          <div style={{ textAlign: 'center', marginBottom: 20 }}>
            <h2 style={{ fontSize: '1.85rem', fontWeight: 900, margin: 0, letterSpacing: '-0.02em' }}>
              Why <span style={{ color: 'var(--brand-600)' }}>StayBuddy?</span>
            </h2>
            <p style={{ color: 'var(--text-secondary)', marginTop: 4, fontSize: '0.92rem' }}>
              We make booking effortless and transparent
            </p>
          </div>

          {/* 6-CARD HORIZONTAL ROW ON MOBILE, 3x2 GRID ON DESKTOP */}
          <div className="why-staybuddy-grid">
            {[
              { icon: '🔒', title: 'Secure Booking', desc: 'Your payments are protected with bank-grade security and Razorpay encryption.' },
              { icon: '💸', title: 'Best Price Guarantee', desc: 'Find a cheaper rate elsewhere? We\'ll match it — no questions asked.' },
              { icon: '⚡', title: 'Instant Confirmation', desc: 'Book in under 2 minutes. Get your confirmation email immediately.' },
              { icon: '📞', title: '24/7 Support', desc: 'Our team is always here to help with any booking or hotel issues.' },
              { icon: '🌟', title: '100% Verified Reviews', desc: 'Real reviews from genuine guests who completed their stay.' },
              { icon: '🏨', title: 'Curated Properties', desc: 'Every hotel is verified for hygiene, comfort, and service quality before going live.' },
            ].map(item => (
              <div
                key={item.title}
                className="why-staybuddy-card"
                onMouseEnter={e => {
                  (e.currentTarget as HTMLElement).style.transform = 'translateY(-3px)';
                  (e.currentTarget as HTMLElement).style.borderColor = 'var(--brand-300)';
                  (e.currentTarget as HTMLElement).style.boxShadow = '0 8px 24px rgba(234, 88, 12, 0.08)';
                }}
                onMouseLeave={e => {
                  (e.currentTarget as HTMLElement).style.transform = 'translateY(0)';
                  (e.currentTarget as HTMLElement).style.borderColor = 'var(--border)';
                  (e.currentTarget as HTMLElement).style.boxShadow = '0 2px 10px rgba(0, 0, 0, 0.03)';
                }}
              >
                <div style={{
                  width: 48,
                  height: 48,
                  borderRadius: 14,
                  background: 'linear-gradient(135deg, var(--brand-50), #fff7ed)',
                  border: '1px solid var(--brand-200)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '1.5rem',
                  flexShrink: 0,
                  boxShadow: '0 2px 8px rgba(249, 115, 22, 0.1)'
                }}>
                  {item.icon}
                </div>
                <div>
                  <h3 style={{ fontSize: '1.02rem', fontWeight: 800, margin: '0 0 6px', color: 'var(--text-primary)' }}>
                    {item.title}
                  </h3>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.84rem', margin: 0, lineHeight: 1.45 }}>
                    {item.desc}
                  </p>
                </div>
              </div>
            ))}
          </div>

          {/* ORANGE INDICATOR BAR ON MOBILE (Matches user screenshot) */}
          <div className="why-staybuddy-indicator" />

          {/* 2. WHAT OUR GUESTS SAY (Seamless, rhythmic flow with elegant divider) */}
          {recentReviews && recentReviews.length > 0 && (
            <div>
              <div style={{ height: '1px', background: 'var(--border)', margin: '0 auto 28px', maxWidth: '85%' }} />

              <div style={{ marginBottom: 20, textAlign: 'center' }}>
                <h2 style={{ fontSize: '1.85rem', fontWeight: 900, margin: 0, letterSpacing: '-0.02em' }}>
                  What Our <span style={{ color: 'var(--brand-600)' }}>Guests</span> Say
                </h2>
                <p style={{ color: 'var(--text-secondary)', marginTop: 4, fontSize: '0.92rem' }}>
                  Real reviews from verified bookings
                </p>
              </div>
              
              <div className="home-reviews-grid">
                {recentReviews.map(review => (
                  <div
                    key={review._id}
                    className="card home-review-card"
                    style={{
                      padding: '18px 20px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 12,
                      border: '1.5px solid var(--border)',
                      borderRadius: '16px',
                      background: 'var(--surface)',
                      boxShadow: '0 2px 12px rgba(0,0,0,0.03)',
                      transition: 'transform 0.25s ease',
                    }}
                    onMouseEnter={e => (e.currentTarget as HTMLElement).style.transform = 'translateY(-2px)'}
                    onMouseLeave={e => (e.currentTarget as HTMLElement).style.transform = 'translateY(0)'}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                      <div style={{ fontWeight: 800, fontSize: '1.02rem', color: 'var(--text-primary)' }}>{review.title}</div>
                      <div style={{ background: '#ea580c', color: 'white', padding: '3px 8px', borderRadius: 'var(--radius-full)', fontWeight: 800, fontSize: '0.78rem' }}>
                        {typeof review.rating === 'number' ? review.rating.toFixed(1) : '5.0'} ⭐
                      </div>
                    </div>
                    
                    <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem', flex: 1, margin: 0, fontStyle: 'italic', lineHeight: 1.5 }}>
                      &quot;{review.comment}&quot;
                    </p>
                    
                    <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10, marginTop: 4 }}>
                      <div style={{ fontWeight: 700, fontSize: '0.84rem' }}>{review.customerName}</div>
                      <div style={{ color: 'var(--text-muted)', fontSize: '0.74rem', marginTop: 2 }}>
                        Stayed at <span style={{ color: '#ea580c', fontWeight: 600 }}>{review.hotelName}</span>
                      </div>
                      <div suppressHydrationWarning style={{ color: 'var(--text-muted)', fontSize: '0.68rem', marginTop: 3 }}>
                        {new Date(review.createdAt).toLocaleDateString()}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* ===== FOOTER ===== */}
      <footer style={{ background: '#0f172a', color: '#94a3b8', padding: '48px 0 28px' }}>
        <div className="container">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 32, marginBottom: 32 }}>
            <div>
              <div style={{ marginBottom: 12 }}>
                <Logo size="md" light={true} />
              </div>
              <p style={{ fontSize: '0.875rem', lineHeight: 1.7, color: '#64748b' }}>India&apos;s trusted OTA platform for hotel bookings — from budget to luxury.</p>
            </div>
            {[
              { title: 'Explore', links: ['Hotels', 'Destinations', 'Deals'] },
              { title: 'Partners', links: ['List Your Hotel', 'Partner Login', 'Partner Resources', 'Success Stories'] },
              { title: 'Support', links: ['Help Center', 'Contact Us', 'Privacy Policy', 'Terms of Service'] },
            ].map(col => (
              <div key={col.title}>
                <div style={{ fontWeight: 700, color: 'white', marginBottom: 12, fontSize: '0.9rem' }}>{col.title}</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {col.links.map(link => {
                    const isPartnerAction = link === 'Partner Login' || link === 'List Your Hotel';
                    if (isPartnerAction) {
                      return (
                        <button
                          key={link}
                          type="button"
                          onClick={() => {
                            if (typeof window !== 'undefined') {
                              window.dispatchEvent(new CustomEvent('open-partner-door'));
                              const cardEl = document.getElementById('partner-extranet-card');
                              if (cardEl) {
                                cardEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
                              }
                            }
                          }}
                          style={{
                            background: 'none',
                            border: 'none',
                            padding: 0,
                            textAlign: 'left',
                            fontSize: '0.875rem',
                            color: link === 'Partner Login' ? '#f97316' : '#94a3b8',
                            fontWeight: link === 'Partner Login' ? 700 : 500,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                            transition: 'color var(--transition-fast)',
                          }}
                          onMouseEnter={e => (e.currentTarget.style.color = '#ffedd5')}
                          onMouseLeave={e => (e.currentTarget.style.color = link === 'Partner Login' ? '#f97316' : '#94a3b8')}
                        >
                          {link === 'Partner Login' && <span>🚪</span>}
                          {link}
                        </button>
                      );
                    }
                    return (
                      <Link
                        key={link}
                        href={link === 'Hotels' ? '/hotels' : link === 'Destinations' ? '/hotels' : link === 'Deals' ? '/hotels?sort=price_asc' : link === 'Hotel Onboarding' ? '/partner' : (link === 'Help Center' || link === 'Contact Us') ? '/support' : '#'}
                        style={{ fontSize: '0.875rem', color: link === 'Hotel Onboarding' ? '#f97316' : '#64748b', fontWeight: link === 'Hotel Onboarding' ? 700 : 500, transition: 'color var(--transition-fast)', textDecoration: 'none' }}
                        onMouseEnter={e => (e.currentTarget.style.color = 'var(--brand-400)')}
                        onMouseLeave={e => (e.currentTarget.style.color = link === 'Hotel Onboarding' ? '#f97316' : '#64748b')}
                      >
                        {link === 'Hotel Onboarding' ? '🚀 Hotel Onboarding' : link}
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
          <div style={{ borderTop: '1px solid #1e293b', paddingTop: 24, display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, fontSize: '0.8rem', color: '#64748b' }}>
            <span>© 2026 StayBuddy. All rights reserved.</span>
            <span>Made with ❤️ in India</span>
          </div>
        </div>
      </footer>

    </div>
  );
}

function buildHotelLinkWithSearch(hotelId: string): string {
  if (typeof window === 'undefined') return `/hotels/${hotelId}`;
  try {
    const raw = localStorage.getItem('staybuddy_last_search');
    if (raw) {
      const s = JSON.parse(raw);
      const params = new URLSearchParams();
      if (s.checkIn) params.set('checkIn', s.checkIn);
      if (s.checkOut) params.set('checkOut', s.checkOut);
      if (s.adults) params.set('adults', String(s.adults));
      if (s.rooms) params.set('rooms', String(s.rooms));
      if (s.children !== undefined && s.children !== null) params.set('children', String(s.children));
      const qs = params.toString();
      if (qs) return `/hotels/${hotelId}?${qs}`;
    }
  } catch (_) {}
  return `/hotels/${hotelId}`;
}

function FeaturedSpotlightHotel({ hotel, isWishlisted }: { hotel: any, isWishlisted?: boolean }) {
  const [imgIndex, setImgIndex] = useState(0);
  const images: string[] = Array.isArray(hotel.images) && hotel.images.length > 0 ? hotel.images : [];

  const handleNext = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (images.length > 1) {
      setImgIndex(prev => (prev + 1) % images.length);
    }
  };

  const handlePrev = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (images.length > 1) {
      setImgIndex(prev => (prev === 0 ? images.length - 1 : prev - 1));
    }
  };

  return (
    <Link
      href={buildHotelLinkWithSearch(hotel._id)}
      prefetch={false}
      style={{ textDecoration: 'none', color: 'inherit', display: 'block', width: '100%' }}
    >
      <div className="card featured-spotlight-card" style={{ cursor: 'pointer' }}>
        {/* Left: Gallery (responsive) */}
        <div className="featured-spotlight-gallery">
          {images[imgIndex] ? (
            <Image
              src={images[imgIndex]}
              alt={hotel.name}
              fill
              className="hotel-card-img"
              style={{ objectFit: 'cover' }}
              sizes="(max-width: 900px) 100vw, 50vw"
              priority
            />
          ) : (
            <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '4rem', color: '#64748b' }}>
              🏨
            </div>
          )}

          {/* Wishlist Button */}
          <div style={{ position: 'absolute', top: 16, right: 16, zIndex: 5 }}>
            <WishlistButton hotelId={hotel._id} initialIsWishlisted={isWishlisted} />
          </div>

          {/* Top Badges */}
          <div style={{ position: 'absolute', top: 16, left: 16, display: 'flex', gap: 8, zIndex: 5 }}>
            <span className="badge" style={{ background: 'linear-gradient(135deg, #ff6b35, #ea580c)', color: 'white', fontWeight: 800, padding: '4px 12px', fontSize: '0.78rem' }}>
              ⭐ FEATURED STAY
            </span>
            <span className="badge" style={{ background: 'rgba(15, 23, 42, 0.75)', color: 'white', backdropFilter: 'blur(4px)', padding: '4px 10px', fontSize: '0.75rem' }}>
              {hotel.category || 'Luxury'}
            </span>
          </div>

          {/* Carousel controls */}
          {images.length > 1 && (
            <>
              <button
                type="button"
                onClick={handlePrev}
                aria-label="Previous photo"
                style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', background: 'rgba(255,255,255,0.85)', border: 'none', borderRadius: '50%', width: 36, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', zIndex: 6, boxShadow: '0 4px 12px rgba(0,0,0,0.2)' }}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="black" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6"/></svg>
              </button>
              <button
                type="button"
                onClick={handleNext}
                aria-label="Next photo"
                style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', background: 'rgba(255,255,255,0.85)', border: 'none', borderRadius: '50%', width: 36, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', zIndex: 6, boxShadow: '0 4px 12px rgba(0,0,0,0.2)' }}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="black" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18l6-6-6-6"/></svg>
              </button>
              <div style={{ position: 'absolute', bottom: 14, left: '50%', transform: 'translateX(-50%)', display: 'flex', gap: 6, zIndex: 6 }}>
                {images.slice(0, 6).map((_: any, i: number) => (
                  <div key={i} style={{ width: 8, height: 8, borderRadius: '50%', background: i === imgIndex ? '#ff6b35' : 'rgba(255,255,255,0.6)', transition: 'all 0.2s' }} />
                ))}
              </div>
            </>
          )}
        </div>

        {/* Right: Details & Pricing */}
        <div className="featured-spotlight-body">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ background: '#fef3c7', color: '#92400e', fontWeight: 800, fontSize: '0.85rem', padding: '3px 10px', borderRadius: '6px' }}>
                  ★ {Number(hotel.avgRating || 4.5).toFixed(1)} / 5.0
                </span>
                <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
                  ({hotel.totalReviews || 184} verified reviews)
                </span>
              </div>
              <span style={{ fontSize: '0.8rem', color: '#16a34a', fontWeight: 700, background: '#f0fdf4', border: '1px solid #bbf7d0', padding: '3px 10px', borderRadius: '6px' }}>
                ✓ Verified Partner Stay
              </span>
            </div>

            <h3 style={{ fontSize: '1.65rem', fontWeight: 800, color: '#0f172a', marginBottom: 8, lineHeight: 1.25 }}>
              {hotel.name}
            </h3>

            <p style={{ color: '#64748b', fontSize: '0.92rem', marginBottom: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
              <span>📍</span>
              <span>{hotel.area ? `${hotel.area}, ` : ''}{hotel.city || 'Hyderabad'}</span>
              <span style={{ color: '#cbd5e1' }}>•</span>
              <span style={{ color: '#2563eb', fontWeight: 600 }}>Prime Transit Location</span>
            </p>

            <p style={{ color: '#475569', fontSize: '0.92rem', lineHeight: 1.55, marginBottom: 18 }}>
              {hotel.description || 'Experience exceptional comfort and hospitality with spacious air-conditioned rooms, 24/7 power backup, high-speed WiFi, and round-the-clock front desk assistance.'}
            </p>

            {/* Amenities Grid */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 18 }}>
              {(hotel.amenities || ['Free WiFi', 'Parking', '24-hour Front Desk', 'AC', 'Room Service']).slice(0, 5).map((a: string) => (
                <span key={a} style={{ fontSize: '0.78rem', background: '#f1f5f9', color: '#334155', padding: '6px 12px', borderRadius: '8px', fontWeight: 600 }}>
                  {a}
                </span>
              ))}
            </div>

            {/* Urgency tag */}
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#fff7ed', border: '1px solid #fed7aa', color: '#c2410c', fontSize: '0.82rem', fontWeight: 700, padding: '5px 12px', borderRadius: '8px', marginBottom: 20 }}>
              <span>🔥</span>
              <span>Special Offer: Save flat ₹150 on your 1st booking with coupon FIRST150</span>
            </div>
          </div>

          {/* Pricing & CTA Row */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 18, borderTop: '1px solid #f1f5f9', flexWrap: 'wrap', gap: 16 }}>
            <div>
              <div style={{ fontSize: '0.78rem', color: '#64748b' }}>Starting from</div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                <span style={{ fontSize: '1.8rem', fontWeight: 900, color: 'var(--brand-700, #c2410c)' }}>
                  ₹{Number(hotel.startingPrice || 1265).toLocaleString('en-IN')}
                </span>
                <span style={{ fontSize: '0.85rem', color: '#64748b' }}>/ night</span>
              </div>
              <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>+ taxes & fees</div>
            </div>

            <div
              className="btn btn-primary"
              style={{
                padding: '14px 34px',
                borderRadius: '12px',
                fontSize: '1rem',
                fontWeight: 800,
                boxShadow: '0 4px 16px rgba(255, 107, 53, 0.35)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <span>Book Now</span>
              <span style={{ fontSize: '1.1rem' }}>→</span>
            </div>
          </div>
        </div>
      </div>
    </Link>
  );
}

function HotelCard({ hotel, isWishlisted }: { hotel: any, isWishlisted?: boolean }) {
  const [imgIndex, setImgIndex] = useState(0);

  const handleNext = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (hotel.images?.length > 1) {
      setImgIndex(prev => (prev + 1) % hotel.images.length);
    }
  };

  const handlePrev = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (hotel.images?.length > 1) {
      setImgIndex(prev => (prev === 0 ? hotel.images.length - 1 : prev - 1));
    }
  };

  return (
    <Link href={buildHotelLinkWithSearch(hotel._id)} prefetch={false} style={{ textDecoration: 'none' }}>
      <div className="card card-hover hotel-card" style={{ height: '100%' }}>
        <div className="hotel-card-img-wrapper" style={{ position: 'relative', width: '100%', height: '220px' }}>
          {hotel.images?.[imgIndex] ? (
            <Image src={hotel.images[imgIndex]} alt={hotel.name} fill className="hotel-card-img" style={{ objectFit: 'cover' }} sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw" />
          ) : (
            <div className="hotel-card-img" style={{ background: 'linear-gradient(135deg, var(--brand-100), var(--brand-200))', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '3rem' }}>🏨</div>
          )}
          
          <div style={{ position: 'absolute', top: 12, left: 12, zIndex: 5 }}>
            <span className={`badge badge-${hotel.category === 'luxury' ? 'warning' : hotel.category === 'premium' ? 'primary' : 'gray'}`} style={{ backdropFilter: 'blur(4px)' }}>
              {'⭐'.repeat(hotel.starRating)}
            </span>
          </div>

          <WishlistButton hotelId={hotel._id} initialIsWishlisted={isWishlisted} />

          {/* Slider Controls */}
          {hotel.images?.length > 1 && (
            <>
              <button 
                onClick={handlePrev}
                style={{ position: 'absolute', left: 8, top: '50%', transform: 'translateY(-50%)', background: 'rgba(255,255,255,0.8)', border: 'none', borderRadius: '50%', width: 28, height: 28, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', boxShadow: '0 2px 8px rgba(0,0,0,0.2)', transition: 'background 0.2s', zIndex: 2 }}
                onMouseEnter={e => e.currentTarget.style.background = 'white'}
                onMouseLeave={e => e.currentTarget.style.background = 'rgba(255,255,255,0.8)'}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="black" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6"/></svg>
              </button>
              <button 
                onClick={handleNext}
                style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', background: 'rgba(255,255,255,0.8)', border: 'none', borderRadius: '50%', width: 28, height: 28, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', boxShadow: '0 2px 8px rgba(0,0,0,0.2)', transition: 'background 0.2s', zIndex: 2 }}
                onMouseEnter={e => e.currentTarget.style.background = 'white'}
                onMouseLeave={e => e.currentTarget.style.background = 'rgba(255,255,255,0.8)'}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="black" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18l6-6-6-6"/></svg>
              </button>

              {/* Dots */}
              <div style={{ position: 'absolute', bottom: 12, left: '50%', transform: 'translateX(-50%)', display: 'flex', gap: 4, zIndex: 2 }}>
                {hotel.images.map((_: any, idx: number) => (
                  <div key={idx} style={{ width: 6, height: 6, borderRadius: '50%', background: idx === imgIndex ? 'white' : 'rgba(255,255,255,0.5)', transition: 'background 0.2s' }} />
                ))}
              </div>
            </>
          )}
        </div>
        <div className="card-body">
          <h3 style={{ fontSize: '1rem', marginBottom: 4 }}>{hotel.name}</h3>
          <div style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 4 }}>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z"/><circle cx="12" cy="10" r="3"/></svg>
            {hotel.city}, {hotel.country}
          </div>
          {hotel.avgRating > 0 ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginBottom: 8 }}>
              <div style={{ background: 'var(--brand-500)', color: 'white', fontWeight: 700, fontSize: '0.8rem', padding: '2px 8px', borderRadius: 'var(--radius-sm)' }}>★ {hotel.avgRating.toFixed(1)}</div>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>({hotel.totalReviews} {hotel.totalReviews === 1 ? 'review' : 'reviews'})</span>
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginBottom: 8 }}>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', background: '#f8fafc', padding: '2px 6px', borderRadius: '4px', border: '1px solid #f1f5f9' }}>⭐ New on StayBuddy</span>
            </div>
          )}
          {typeof hotel.roomsLeft === 'number' && (
            <div style={{ fontSize: '0.75rem', color: '#d97706', fontWeight: 600, marginTop: hotel.avgRating > 0 ? 0 : 8, marginBottom: 8 }}>
              {hotel.roomsLeft} {hotel.roomsLeft === 1 ? 'room' : 'rooms'} left!
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 }}>
            <div>
              {hotel.startingPrice && Number(hotel.startingPrice) > 0 ? (
                <>
                  <span className="price" style={{ fontSize: '1.25rem', fontWeight: 800 }}>
                    ₹{Number(hotel.startingPrice).toLocaleString('en-IN')}
                  </span>
                  <span className="price-suffix" style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}> /night</span>
                </>
              ) : (
                <span className="price" style={{ fontSize: '1.05rem', color: 'var(--text-muted)' }}>
                  Check rates
                </span>
              )}
            </div>
            <span style={{ fontSize: '0.8rem', background: 'var(--brand-50)', color: 'var(--brand-700)', padding: '4px 10px', borderRadius: 'var(--radius-full)', fontWeight: 600 }}>Book Now →</span>
          </div>
        </div>
      </div>
    </Link>
  );
}
