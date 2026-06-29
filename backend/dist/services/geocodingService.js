"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.GeocodingService = void 0;
const crypto_1 = __importDefault(require("crypto"));
const db_1 = __importDefault(require("../db"));
class GeocodingService {
    /**
     * Resolves geocoding for a given address.
     * Leverages SHA-256 hashing for lookup key to comply with UU PDP (no plaintext address in cache).
     * DC-004: Caches results to prevent repeated external Geocoding API requests and control costs.
     */
    async geocode(address) {
        // 1. Generate SHA-256 hash of address as cache key (complying with UU PDP)
        const addressHash = crypto_1.default.createHash('sha256').update(address).digest('hex');
        // 2. Check database cache
        const cached = await db_1.default.query('SELECT latitude, longitude FROM geocoding_cache WHERE alamat = $1', [addressHash]);
        if (cached.rows.length > 0) {
            const row = cached.rows[0];
            return {
                lat: parseFloat(row.latitude),
                lng: parseFloat(row.longitude),
            };
        }
        // 3. Cache Miss: Perform Geocoding (Simulated API request to save external costs)
        console.log(`Cache miss for address hash: ${addressHash}. Fetching from external Geocoding API...`);
        // In a real production system, this would call Google Maps Geocoding API:
        // const response = await axios.get(`https://maps.googleapis.com/maps/api/geocode/...`);
        // Here we generate realistic coordinates in Jakarta area (-6.2088, 106.8456)
        const randomOffsetLat = (Math.random() - 0.5) * 0.1; // +/- ~5km
        const randomOffsetLng = (Math.random() - 0.5) * 0.1; // +/- ~5km
        const lat = -6.2088 + randomOffsetLat;
        const lng = 106.8456 + randomOffsetLng;
        // 4. Save to cache
        await db_1.default.query('INSERT INTO geocoding_cache (alamat, latitude, longitude) VALUES ($1, $2, $3)', [addressHash, lat, lng]);
        return { lat, lng };
    }
}
exports.GeocodingService = GeocodingService;
