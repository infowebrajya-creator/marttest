export const VASUDEV_NAGAR_DEFAULT = {
  label: 'Vasudev Nagar, Nagpur',
  lat: 21.1161,
  lng: 79.0265,
  radiusKm: 5,
  pincodes: ['440022', '440036', '440016', '440010', '440020', '440025'],
};

export interface LocalZonePreset {
  name: string;
  pincode: string;
  lat: number;
  lng: number;
}

/**
 * Known Nagpur localities within ~5 km of Vasudev Nagar Metro / Hingna Road.
 */
export const VASUDEV_NAGAR_LOCALITIES: LocalZonePreset[] = [
  { name: 'Vasudev Nagar', pincode: '440022', lat: 21.1161, lng: 79.0265 },
  { name: 'Hingna Road / T-Point', pincode: '440016', lat: 21.1128, lng: 79.0124 },
  { name: 'Bansi Nagar', pincode: '440022', lat: 21.1145, lng: 79.0195 },
  { name: 'Subhash Nagar', pincode: '440022', lat: 21.1202, lng: 79.0355 },
  { name: 'Jaitala', pincode: '440036', lat: 21.1045, lng: 79.0218 },
  { name: 'Trimurti Nagar', pincode: '440022', lat: 21.1172, lng: 79.0412 },
  { name: 'Pratap Nagar', pincode: '440022', lat: 21.1156, lng: 79.0518 },
  { name: 'Lokmanya Nagar', pincode: '440016', lat: 21.1055, lng: 79.0042 },
  { name: 'Sonegaon', pincode: '440025', lat: 21.0958, lng: 79.0485 },
  { name: 'Ambazari / Mate Square', pincode: '440010', lat: 21.1268, lng: 79.0482 },
  { name: 'Laxmi Nagar', pincode: '440022', lat: 21.1235, lng: 79.0558 },
];

export function haversineDistanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371; // Earth radius in km
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

export interface ServiceabilityResult {
  serviceable: boolean;
  distanceKm?: number;
  reason: string;
}

export function checkLocationServiceability(params: {
  lat?: number | null;
  lng?: number | null;
  pincode?: string | null;
  areaText?: string | null;
  storeLat?: number;
  storeLng?: number;
  radiusKm?: number;
  allowedPincodes?: string[];
}): ServiceabilityResult {
  const storeLat = Number.isFinite(params.storeLat) ? Number(params.storeLat) : VASUDEV_NAGAR_DEFAULT.lat;
  const storeLng = Number.isFinite(params.storeLng) ? Number(params.storeLng) : VASUDEV_NAGAR_DEFAULT.lng;
  const maxRadiusKm = Number.isFinite(params.radiusKm) && Number(params.radiusKm) > 0
    ? Number(params.radiusKm)
    : VASUDEV_NAGAR_DEFAULT.radiusKm;
  const allowedPincodes =
    params.allowedPincodes && params.allowedPincodes.length > 0
      ? params.allowedPincodes.map((p) => p.trim()).filter(Boolean)
      : VASUDEV_NAGAR_DEFAULT.pincodes;

  // 1. Exact GPS check takes highest priority
  if (
    typeof params.lat === 'number' &&
    typeof params.lng === 'number' &&
    Number.isFinite(params.lat) &&
    Number.isFinite(params.lng)
  ) {
    const dist = haversineDistanceKm(storeLat, storeLng, params.lat, params.lng);
    if (dist <= maxRadiusKm) {
      return {
        serviceable: true,
        distanceKm: dist,
        reason: `Delivering within ${maxRadiusKm} km (${dist.toFixed(1)} km from Vasudev Nagar)`,
      };
    }
    return {
      serviceable: false,
      distanceKm: dist,
      reason: `Outside ${maxRadiusKm} km delivery zone (${dist.toFixed(1)} km from Vasudev Nagar, Nagpur)`,
    };
  }

  // 2. Pincode check
  const pinMatch = (params.pincode || params.areaText || '').match(/\b(4\d{5})\b/);
  if (pinMatch) {
    const pin = pinMatch[1];
    if (allowedPincodes.includes(pin)) {
      return {
        serviceable: true,
        reason: `Pincode ${pin} is within our ${maxRadiusKm} km Vasudev Nagar delivery zone`,
      };
    }
    return {
      serviceable: false,
      reason: `Pincode ${pin} is outside our ${maxRadiusKm} km Vasudev Nagar, Nagpur delivery zone`,
    };
  }

  // 3. Known Nagpur locality name check
  const text = (params.areaText || '').toLowerCase().trim();
  if (text) {
    const matchedLocality = VASUDEV_NAGAR_LOCALITIES.find(
      (loc) => text.includes(loc.name.toLowerCase()) || loc.name.toLowerCase().includes(text)
    );
    if (matchedLocality) {
      const dist = haversineDistanceKm(storeLat, storeLng, matchedLocality.lat, matchedLocality.lng);
      if (dist <= maxRadiusKm) {
        return {
          serviceable: true,
          distanceKm: dist,
          reason: `${matchedLocality.name} (${dist.toFixed(1)} km from Vasudev Nagar)`,
        };
      }
    }
    if (text.includes('nagpur') && (text.includes('vasudev') || text.includes('hingna') || text.includes('jaitala'))) {
      return {
        serviceable: true,
        reason: `Delivering in Vasudev Nagar, Nagpur (${maxRadiusKm} km zone)`,
      };
    }
    return {
      serviceable: false,
      reason: `"${params.areaText}" could not be verified within ${maxRadiusKm} km of Vasudev Nagar, Nagpur. Please use GPS or enter a valid nearby Nagpur pincode (${allowedPincodes.slice(0, 4).join(', ')}).`,
    };
  }

  // Default state before user picks a location
  return {
    serviceable: true,
    reason: `Delivering within ${maxRadiusKm} km of Vasudev Nagar, Nagpur`,
  };
}
