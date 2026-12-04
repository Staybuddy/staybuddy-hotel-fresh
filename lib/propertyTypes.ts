export type PropertyTypeConfig = {
  icon: string;
  label: string;
  badgeBg: string;
  badgeColor: string;
  nameLabel: string;
  namePlaceholder: string;
  unitsLabel: string;
  unitsPlaceholder: string;
  floorsLabel: string;
  floorsPlaceholder: string;
  descriptionPlaceholder: string;
  amenitiesTitle: string;
  amenities: string[];
  staySectionTitle: string;
  staySectionSubtitle: string;
  stayCategoryLabel: string;
  stayPlaceholder: string;
  addStayButtonLabel: string;
  stayChips: string[];
};

const BASE_HOTEL_AMENITIES = [
  'Free WiFi', 'AC', '24-hour Front Desk', 'Restaurant', 'Swimming Pool',
  'Parking', 'Elevator', 'Power Backup', 'Gym', 'Spa', 'Bar',
  'Room Service', 'CCTV Security', 'Banquet Hall', 'Pet Friendly',
  'Daily Housekeeping', 'Conference Room', 'Laundry', 'Business Center',
];

const configs: Record<string, PropertyTypeConfig> = {
  hotel: {
    icon: '🏨',
    label: 'Hotel',
    badgeBg: 'rgba(15, 23, 42, 0.72)',
    badgeColor: '#ffffff',
    nameLabel: 'Hotel / Property Name',
    namePlaceholder: 'e.g. Taj Falaknuma Palace',
    unitsLabel: 'Total Rooms',
    unitsPlaceholder: '120',
    floorsLabel: 'Total Floors',
    floorsPlaceholder: '8',
    descriptionPlaceholder: 'Describe your hotel, room comfort, dining, and nearby attractions...',
    amenitiesTitle: '🏨 Hotel / Property Amenities',
    amenities: BASE_HOTEL_AMENITIES,
    staySectionTitle: 'Room Types & Pricing',
    staySectionSubtitle: 'Configure single, double, triple pricing and room-specific photos for each room type.',
    stayCategoryLabel: 'Room Category',
    stayPlaceholder: 'e.g. Standard Room, Deluxe Room, Executive Suite',
    addStayButtonLabel: '+ Add Another Room Type',
    stayChips: ['Standard Room', 'Deluxe Room', 'Super Deluxe', 'Executive Suite', 'Family Room'],
  },
  resort: {
    icon: '🏖️',
    label: 'Resort',
    badgeBg: '#0f766e',
    badgeColor: '#ffffff',
    nameLabel: 'Resort / Retreat Name',
    namePlaceholder: 'e.g. Taj Exotica Resort & Spa',
    unitsLabel: 'Total Villas / Cottages / Rooms',
    unitsPlaceholder: '40',
    floorsLabel: 'Blocks / Zones',
    floorsPlaceholder: '2',
    descriptionPlaceholder: 'Describe your resort, scenic views, pool/spa facilities, outdoor activities, and guest experience...',
    amenitiesTitle: '🏖️ Resort & Leisure Amenities',
    amenities: [
      'Swimming Pool', 'Private Beach / Waterfront', 'Spa & Wellness', 'Bonfire / Campfire',
      'Kids Play Area', 'Indoor & Outdoor Games', 'Rain Dance', 'Nature Trails',
      'Bar / Lounge', 'Banquet / Lawn', 'Water Sports', 'Yoga & Meditation',
      ...BASE_HOTEL_AMENITIES,
    ],
    staySectionTitle: 'Villas, Cottages & Resort Stays',
    staySectionSubtitle: 'Configure villas, cottages, luxury tents, and meal-inclusive resort stays.',
    stayCategoryLabel: 'Villa / Cottage / Stay Category',
    stayPlaceholder: 'e.g. Pool Villa, Garden Cottage, Luxury Tent',
    addStayButtonLabel: '+ Add Villa / Cottage Type',
    stayChips: ['Pool Villa', 'Garden Cottage', 'Luxury Tent', 'Beachfront Suite', 'Family Bungalow', 'Deluxe Resort Room'],
  },
  villa: {
    icon: '🏡',
    label: 'Villa',
    badgeBg: '#b45309',
    badgeColor: '#ffffff',
    nameLabel: 'Villa / Estate Name',
    namePlaceholder: 'e.g. Sunset Palm Private Pool Villa',
    unitsLabel: 'Total Bedrooms / Suites',
    unitsPlaceholder: '4',
    floorsLabel: 'Levels / Floors',
    floorsPlaceholder: '2',
    descriptionPlaceholder: 'Describe your private villa, pool/lawn access, kitchen facilities, and caretaker support...',
    amenitiesTitle: '🏡 Private Villa Amenities',
    amenities: [
      'Private Swimming Pool', 'Full Kitchen', 'Lawn / Private Garden', 'Caretaker On-Site',
      'BBQ Grill', 'Free WiFi', 'AC', 'Parking', 'Power Backup', 'Pet Friendly',
      'CCTV Security', 'Daily Housekeeping', 'Balcony / Terrace',
    ],
    staySectionTitle: 'Villa Units & Room Configurations',
    staySectionSubtitle: 'Configure entire-villa bookings or individual bedroom suites.',
    stayCategoryLabel: 'Villa / Suite Category',
    stayPlaceholder: 'e.g. Entire 3BHK Pool Villa, Master Suite',
    addStayButtonLabel: '+ Add Villa / Suite Option',
    stayChips: ['Entire 3BHK Villa', 'Entire 4BHK Pool Villa', 'Poolside Suite', 'Master Bedroom', 'Garden Cottage'],
  },
  homestay: {
    icon: '🏠',
    label: 'Homestay',
    badgeBg: '#7c2d12',
    badgeColor: '#ffffff',
    nameLabel: 'Homestay Name',
    namePlaceholder: 'e.g. Coorg Coffee Estate Homestay',
    unitsLabel: 'Total Guest Rooms',
    unitsPlaceholder: '6',
    floorsLabel: 'Floors / Wings',
    floorsPlaceholder: '2',
    descriptionPlaceholder: 'Describe your homestay, local hospitality, home-cooked meals, and surroundings...',
    amenitiesTitle: '🏠 Homestay & Host Amenities',
    amenities: [
      'Home-Cooked Meals', 'Local Host On-Site', 'Kitchen Access', 'Garden / Sit-Out',
      'Bonfire', 'Free WiFi', 'Parking', 'Power Backup', 'Pet Friendly',
      'AC', 'Daily Housekeeping', 'Hot Water',
    ],
    staySectionTitle: 'Homestay Rooms & Family Stays',
    staySectionSubtitle: 'Configure private guest rooms or whole-floor family stays.',
    stayCategoryLabel: 'Homestay Room Category',
    stayPlaceholder: 'e.g. Private Family Room, Garden View Room',
    addStayButtonLabel: '+ Add Homestay Room',
    stayChips: ['Private Family Room', 'Garden View Room', 'Couple Room', 'Entire Floor', 'Attic Suite'],
  },
  'serviced apartment': {
    icon: '🏢',
    label: 'Serviced Apartment',
    badgeBg: '#1d4ed8',
    badgeColor: '#ffffff',
    nameLabel: 'Serviced Apartment Name',
    namePlaceholder: 'e.g. Oakwood Executive Suites',
    unitsLabel: 'Total Apartments / Studios',
    unitsPlaceholder: '30',
    floorsLabel: 'Total Floors',
    floorsPlaceholder: '5',
    descriptionPlaceholder: 'Describe your serviced apartments, kitchenette, workspace, and long-stay comforts...',
    amenitiesTitle: '🏢 Apartment & Long-Stay Amenities',
    amenities: [
      'Kitchenette / Full Kitchen', 'Washing Machine', 'Dedicated Workspace', 'Free WiFi',
      'AC', 'Parking', 'Elevator', 'Power Backup', 'Gym', 'CCTV Security',
      'Daily Housekeeping', '24-hour Front Desk', 'Laundry',
    ],
    staySectionTitle: 'Studios & Apartment Suites',
    staySectionSubtitle: 'Configure studio, 1BHK, and 2BHK serviced apartments.',
    stayCategoryLabel: 'Apartment Category',
    stayPlaceholder: 'e.g. Studio Apartment, 1BHK Executive Suite',
    addStayButtonLabel: '+ Add Apartment Type',
    stayChips: ['Studio Apartment', '1BHK Executive Suite', '2BHK Family Apartment', '3BHK Penthouse'],
  },
  'hostel / backpacker': {
    icon: '🛏️',
    label: 'Hostel / Backpacker',
    badgeBg: '#6d28d9',
    badgeColor: '#ffffff',
    nameLabel: 'Hostel Name',
    namePlaceholder: 'e.g. Nomad Social Backpackers Hostel',
    unitsLabel: 'Total Dorms / Beds',
    unitsPlaceholder: '50',
    floorsLabel: 'Total Floors',
    floorsPlaceholder: '3',
    descriptionPlaceholder: 'Describe your hostel vibe, common lounge, co-working space, and social events...',
    amenitiesTitle: '🛏️ Hostel & Community Amenities',
    amenities: [
      'Personal Lockers', 'Common Lounge', 'Co-Working Space', 'Community Events',
      'Shared Kitchen', 'Free WiFi', 'AC', 'Laundry', '24-hour Front Desk',
      'CCTV Security', 'Power Backup', 'Cafe',
    ],
    staySectionTitle: 'Dorms, Beds & Private Rooms',
    staySectionSubtitle: 'Configure dorm beds, female-only dorms, and private backpacker rooms.',
    stayCategoryLabel: 'Dorm / Room Category',
    stayPlaceholder: 'e.g. 6-Bed Mixed Dorm, 4-Bed Female Dorm',
    addStayButtonLabel: '+ Add Dorm / Room Type',
    stayChips: ['6-Bed Mixed Dorm', '4-Bed Female Dorm', '8-Bed AC Dorm', 'Private Pod', 'Private Room'],
  },
};

export function getPropertyTypeConfig(propertyType?: string): PropertyTypeConfig {
  const key = (propertyType || 'Hotel').trim().toLowerCase();
  if (key === 'service apartment' || key === 'serviced apartment') {
    return configs['serviced apartment'];
  }
  if (key === 'boutique hotel') {
    return { ...configs.hotel, label: 'Boutique Hotel', icon: '✨' };
  }
  return configs[key] || configs.hotel;
}
