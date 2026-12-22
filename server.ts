import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type UnitStatus = 'offline' | 'available' | 'busy';
type RideStatus =
  | 'searching'
  | 'en_route'
  | 'arrived'
  | 'in_progress'
  | 'completed'
  | 'cancelled';

interface PlaceLocation {
  address: string;
  lat: number;
  lng: number;
}

interface DriverLocation {
  lat: number;
  lng: number;
  heading?: number | null;
  accuracy?: number | null;
  updatedAt: number;
}

interface TaxiUnit {
  unitNumber: number;
  driverName: string;
  driverPhone: string;
  plate: string;
  status: UnitStatus;
  location: DriverLocation | null;
  activeRideId: string | null;
  updatedAt: number;
}

interface Ride {
  id: string;
  passengerId: string;
  passengerName: string;
  passengerPhone: string;
  origin: PlaceLocation;
  destination: PlaceLocation;
  distanceKm: number;
  durationMin: number;
  estimatedFare: number;
  status: RideStatus;
  assignedUnitNumber: number | null;
  driverName: string | null;
  driverPhone: string | null;
  rejectedByUnits: number[];
  createdAt: number;
  acceptedAt: number | null;
  arrivedAt: number | null;
  startedAt: number | null;
  completedAt: number | null;
  cancelledAt: number | null;
}

interface DispatchState {
  units: TaxiUnit[];
  rides: Ride[];
}

const DATA_DIR = path.resolve(__dirname, 'data');
const STATE_FILE = path.join(DATA_DIR, 'taxis-unidos-state.json');

const DEFAULT_PLATES = ['TU-101', 'TU-202', 'TU-303', 'TU-404', 'TU-505', 'TU-606'];

function createInitialState(): DispatchState {
  const now = Date.now();
  const units: TaxiUnit[] = [1, 2, 3, 4, 5, 6].map((unitNumber, index) => ({
    unitNumber,
    driverName: '',
    driverPhone: '5216567926915',
    plate: DEFAULT_PLATES[index],
    status: 'offline',
    location: null,
    activeRideId: null,
    updatedAt: now,
  }));

  return { units, rides: [] };
}

function loadState(): DispatchState {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const raw = fs.readFileSync(STATE_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<DispatchState>;
      if (Array.isArray(parsed.units) && parsed.units.length === 6 && Array.isArray(parsed.rides)) {
        return {
          units: parsed.units,
          rides: parsed.rides,
        };
      }
    }
  } catch (err) {
    console.warn('Could not load saved state, initializing fresh state:', err);
  }
  return createInitialState();
}

let state: DispatchState = loadState();
let persistTimer: NodeJS.Timeout | null = null;

function schedulePersist() {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), 'utf-8');
    } catch (err) {
      console.error('Failed to persist dispatch state:', err);
    }
  }, 400);
}

function isValidCoord(lat: unknown, lng: unknown): lat is number {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

function sanitizeText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function isValidUnitNumber(num: unknown): num is number {
  return typeof num === 'number' && Number.isInteger(num) && num >= 1 && num <= 6;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));
  app.use((_req, res, next) => {
    res.setHeader('Permissions-Policy', 'geolocation=*');
    next();
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({
    noServer: true,
    handleProtocols: (protocols) => {
      // Accept requested subprotocols (e.g. 'vite-hmr') cleanly
      for (const p of protocols) {
        return p;
      }
      return false;
    },
  });

  server.on('upgrade', (request, socket, head) => {
    try {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } catch {
      socket.destroy();
    }
  });

  function broadcastState() {
    const payload = JSON.stringify({ type: 'state:sync', data: state });
    wss.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload);
      }
    });
  }

  wss.on('connection', (ws) => {
    ws.send(JSON.stringify({ type: 'state:sync', data: state }));
  });

  // Health & full state
  app.get('/api/state', (_req, res) => {
    res.json(state);
  });

  // Register/login driver to Unit 1..6 and optionally update status
  app.post('/api/units/:unitNumber/session', (req, res) => {
    const unitNumber = Number(req.params.unitNumber);
    if (!isValidUnitNumber(unitNumber)) {
      res.status(400).json({ error: 'Número de unidad inválido (1 a 6).' });
      return;
    }

    const driverName = sanitizeText(req.body?.driverName, 80);
    const driverPhone = sanitizeText(req.body?.driverPhone, 25) || '5216567926915';
    const requestedStatus = req.body?.status as UnitStatus | undefined;

    if (!driverName) {
      res.status(400).json({ error: 'El nombre del chofer es obligatorio.' });
      return;
    }

    const unit = state.units.find((u) => u.unitNumber === unitNumber);
    if (!unit) {
      res.status(404).json({ error: 'Unidad no encontrada.' });
      return;
    }

    unit.driverName = driverName;
    unit.driverPhone = driverPhone;
    if (requestedStatus === 'available' || requestedStatus === 'busy' || requestedStatus === 'offline') {
      unit.status = unit.activeRideId ? 'busy' : requestedStatus;
    } else if (unit.status === 'offline') {
      unit.status = unit.activeRideId ? 'busy' : 'available';
    }
    unit.updatedAt = Date.now();

    schedulePersist();
    broadcastState();
    res.json({ unit, state });
  });

  // Update driver availability (Disponible / Ocupado / Desconectado)
  app.patch('/api/units/:unitNumber/status', (req, res) => {
    const unitNumber = Number(req.params.unitNumber);
    if (!isValidUnitNumber(unitNumber)) {
      res.status(400).json({ error: 'Número de unidad inválido.' });
      return;
    }

    const nextStatus = req.body?.status;
    if (nextStatus !== 'available' && nextStatus !== 'busy' && nextStatus !== 'offline') {
      res.status(400).json({ error: 'Estado de unidad inválido.' });
      return;
    }

    const unit = state.units.find((u) => u.unitNumber === unitNumber);
    if (!unit) {
      res.status(404).json({ error: 'Unidad no encontrada.' });
      return;
    }

    if (unit.activeRideId && nextStatus === 'available') {
      res.status(409).json({ error: 'Finaliza tu viaje activo antes de volver a Disponible.' });
      return;
    }

    unit.status = nextStatus;
    unit.updatedAt = Date.now();

    schedulePersist();
    broadcastState();
    res.json({ unit });
  });

  // Update real-time driver GPS location
  app.patch('/api/units/:unitNumber/location', (req, res) => {
    const unitNumber = Number(req.params.unitNumber);
    if (!isValidUnitNumber(unitNumber)) {
      res.status(400).json({ error: 'Número de unidad inválido.' });
      return;
    }

    const { lat, lng, heading, accuracy } = req.body ?? {};
    if (!isValidCoord(lat, lng)) {
      res.status(400).json({ error: 'Coordenadas GPS inválidas.' });
      return;
    }

    const unit = state.units.find((u) => u.unitNumber === unitNumber);
    if (!unit) {
      res.status(404).json({ error: 'Unidad no encontrada.' });
      return;
    }

    unit.location = {
      lat,
      lng,
      heading: typeof heading === 'number' && Number.isFinite(heading) ? heading : null,
      accuracy: typeof accuracy === 'number' && Number.isFinite(accuracy) ? accuracy : null,
      updatedAt: Date.now(),
    };
    unit.updatedAt = Date.now();

    schedulePersist();
    broadcastState();
    res.json({ ok: true, location: unit.location });
  });

  // Passenger creates a new ride request
  app.post('/api/rides', (req, res) => {
    const {
      passengerId,
      passengerName,
      passengerPhone,
      origin,
      destination,
      distanceKm,
      durationMin,
      estimatedFare,
    } = req.body ?? {};

    const cleanPassengerId = sanitizeText(passengerId, 64);
    const cleanName = sanitizeText(passengerName, 80);
    const cleanPhone = sanitizeText(passengerPhone, 25);
    const originAddress = sanitizeText(origin?.address, 220);
    const destAddress = sanitizeText(destination?.address, 220);

    if (!cleanPassengerId || !cleanName || !cleanPhone) {
      res.status(400).json({ error: 'Nombre y teléfono del pasajero son obligatorios.' });
      return;
    }

    if (!originAddress || !destAddress || !isValidCoord(origin?.lat, origin?.lng) || !isValidCoord(destination?.lat, destination?.lng)) {
      res.status(400).json({ error: 'Origen y destino con coordenadas válidas son obligatorios.' });
      return;
    }

    // Check if passenger already has an active ride
    const existingActive = state.rides.find(
      (r) =>
        r.passengerId === cleanPassengerId &&
        ['searching', 'en_route', 'arrived', 'in_progress'].includes(r.status)
    );
    if (existingActive) {
      res.status(409).json({ error: 'Ya tienes un viaje activo en curso.', ride: existingActive });
      return;
    }

    const safeDistance =
      typeof distanceKm === 'number' && Number.isFinite(distanceKm) && distanceKm >= 0
        ? Math.round(distanceKm * 100) / 100
        : 0;
    const safeDuration =
      typeof durationMin === 'number' && Number.isFinite(durationMin) && durationMin >= 0
        ? Math.round(durationMin)
        : 0;
    const computedFare = Math.max(45, Math.round(35 + safeDistance * 12 + safeDuration * 2.5));
    const safeFare =
      typeof estimatedFare === 'number' && Number.isFinite(estimatedFare) && estimatedFare >= 45
        ? Math.round(estimatedFare)
        : computedFare;

    const ride: Ride = {
      id: `ride_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      passengerId: cleanPassengerId,
      passengerName: cleanName,
      passengerPhone: cleanPhone,
      origin: {
        address: originAddress,
        lat: origin.lat,
        lng: origin.lng,
      },
      destination: {
        address: destAddress,
        lat: destination.lat,
        lng: destination.lng,
      },
      distanceKm: safeDistance,
      durationMin: safeDuration,
      estimatedFare: safeFare,
      status: 'searching',
      assignedUnitNumber: null,
      driverName: null,
      driverPhone: null,
      rejectedByUnits: [],
      createdAt: Date.now(),
      acceptedAt: null,
      arrivedAt: null,
      startedAt: null,
      completedAt: null,
      cancelledAt: null,
    };

    state.rides = [ride, ...state.rides].slice(0, 120);
    schedulePersist();
    broadcastState();
    res.status(201).json({ ride });
  });

  // Driver accepts a searching ride
  app.post('/api/rides/:rideId/accept', (req, res) => {
    const unitNumber = Number(req.body?.unitNumber);
    const driverName = sanitizeText(req.body?.driverName, 80);
    const driverPhone = sanitizeText(req.body?.driverPhone, 25) || '5216567926915';

    if (!isValidUnitNumber(unitNumber) || !driverName) {
      res.status(400).json({ error: 'Datos de unidad y chofer inválidos.' });
      return;
    }

    const ride = state.rides.find((r) => r.id === req.params.rideId);
    if (!ride) {
      res.status(404).json({ error: 'Viaje no encontrado.' });
      return;
    }
    if (ride.status !== 'searching') {
      res.status(409).json({ error: 'Este viaje ya fue tomado o cancelado.' });
      return;
    }

    const unit = state.units.find((u) => u.unitNumber === unitNumber);
    if (!unit) {
      res.status(404).json({ error: 'Unidad no encontrada.' });
      return;
    }
    if (unit.activeRideId && unit.activeRideId !== ride.id) {
      res.status(409).json({ error: 'Tu unidad ya tiene un viaje activo.' });
      return;
    }

    ride.status = 'en_route';
    ride.assignedUnitNumber = unitNumber;
    ride.driverName = driverName;
    ride.driverPhone = driverPhone;
    ride.acceptedAt = Date.now();

    unit.driverName = driverName;
    unit.driverPhone = driverPhone;
    unit.status = 'busy';
    unit.activeRideId = ride.id;
    unit.updatedAt = Date.now();

    schedulePersist();
    broadcastState();
    res.json({ ride, unit });
  });

  // Driver rejects a searching ride (hides it from this unit)
  app.post('/api/rides/:rideId/reject', (req, res) => {
    const unitNumber = Number(req.body?.unitNumber);
    if (!isValidUnitNumber(unitNumber)) {
      res.status(400).json({ error: 'Número de unidad inválido.' });
      return;
    }

    const ride = state.rides.find((r) => r.id === req.params.rideId);
    if (!ride) {
      res.status(404).json({ error: 'Viaje no encontrado.' });
      return;
    }

    if (ride.status === 'searching' && !ride.rejectedByUnits.includes(unitNumber)) {
      ride.rejectedByUnits.push(unitNumber);
      schedulePersist();
      broadcastState();
    }
    res.json({ ok: true, ride });
  });

  // Driver step-by-step ride progression: arrived -> in_progress -> completed
  app.patch('/api/rides/:rideId/status', (req, res) => {
    const nextStatus = req.body?.status as RideStatus;
    const unitNumber = Number(req.body?.unitNumber);

    const ride = state.rides.find((r) => r.id === req.params.rideId);
    if (!ride) {
      res.status(404).json({ error: 'Viaje no encontrado.' });
      return;
    }

    if (ride.assignedUnitNumber !== unitNumber) {
      res.status(403).json({ error: 'Solo la unidad asignada puede actualizar este viaje.' });
      return;
    }

    const validTransitions: Record<RideStatus, RideStatus[]> = {
      searching: [],
      en_route: ['arrived'],
      arrived: ['in_progress'],
      in_progress: ['completed'],
      completed: [],
      cancelled: [],
    };

    if (!validTransitions[ride.status].includes(nextStatus)) {
      res.status(409).json({ error: `Transición de estado inválida (${ride.status} → ${nextStatus}).` });
      return;
    }

    const now = Date.now();
    ride.status = nextStatus;
    if (nextStatus === 'arrived') ride.arrivedAt = now;
    if (nextStatus === 'in_progress') ride.startedAt = now;
    if (nextStatus === 'completed') {
      ride.completedAt = now;
      const unit = state.units.find((u) => u.unitNumber === unitNumber);
      if (unit && unit.activeRideId === ride.id) {
        unit.activeRideId = null;
        unit.status = 'available';
        unit.updatedAt = now;
      }
    }

    schedulePersist();
    broadcastState();
    res.json({ ride });
  });

  // Passenger pays cash for ride and notifies driver
  app.post('/api/rides/:rideId/pay', (req, res) => {
    broadcastState();
    res.json({ success: true });
  });

  // Passenger cancels ride before boarding (searching, en_route, arrived)
  app.post('/api/rides/:rideId/cancel', (req, res) => {
    const ride = state.rides.find((r) => r.id === req.params.rideId);
    if (!ride) {
      res.status(404).json({ error: 'Viaje no encontrado.' });
      return;
    }

    if (!['searching', 'en_route', 'arrived'].includes(ride.status)) {
      res.status(409).json({ error: 'No es posible cancelar un viaje que ya inició o finalizó.' });
      return;
    }

    const now = Date.now();
    const prevUnitNumber = ride.assignedUnitNumber;
    ride.status = 'cancelled';
    ride.cancelledAt = now;

    if (prevUnitNumber) {
      const unit = state.units.find((u) => u.unitNumber === prevUnitNumber);
      if (unit && unit.activeRideId === ride.id) {
        unit.activeRideId = null;
        unit.status = 'available';
        unit.updatedAt = now;
      }
    }

    schedulePersist();
    broadcastState();
    res.json({ ride });
  });

  // Server-side Reverse Geocoding proxy (avoids CORS CF1 and protects REST calls)
  app.get('/api/reverse-geocode', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);

    if (!isValidCoord(lat, lng)) {
      res.status(400).json({ error: 'Coordenadas inválidas.' });
      return;
    }

    const apiKey = process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY;
    if (!apiKey) {
      res.json({
        address: `Ubicación GPS (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
      });
      return;
    }

    try {
      const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
      url.searchParams.set('latlng', `${lat},${lng}`);
      url.searchParams.set('language', 'es');
      url.searchParams.set('key', apiKey);

      const response = await fetch(url.toString());
      if (response.status === 429) {
        res.status(429).json({
          error: 'OVER_QUERY_LIMIT',
          address: `Ubicación GPS (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
        });
        return;
      }

      const data = (await response.json()) as {
        status?: string;
        results?: { formatted_address?: string }[];
      };

      if (data.status === 'OVER_QUERY_LIMIT' || data.status === 'OVER_DAILY_LIMIT') {
        res.status(429).json({
          error: 'OVER_QUERY_LIMIT',
          address: `Ubicación GPS (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
        });
        return;
      }

      const formatted = data.results?.[0]?.formatted_address;
      res.json({
        address: formatted || `Mi ubicación actual (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
      });
    } catch (err) {
      console.error('Reverse geocoding error:', err);
      res.json({
        address: `Mi ubicación actual (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
      });
    }
  });

  // Server-side Geolocation fallback (avoids stalled desktop GPS or denied browser prompts)
  app.get('/api/ip-location', async (req, res) => {
    const apiKey = process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY;
    if (apiKey) {
      try {
        const gRes = await fetch(
          `https://www.googleapis.com/geolocation/v1/geolocate?key=${apiKey}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ considerIp: true }),
          }
        );
        if (gRes.ok) {
          const gData = (await gRes.json()) as {
            location?: { lat: number; lng: number };
            accuracy?: number;
          };
          if (gData.location?.lat && gData.location?.lng) {
            res.json({
              lat: gData.location.lat,
              lng: gData.location.lng,
              accuracy: gData.accuracy || 1000,
            });
            return;
          }
        }
      } catch {
        // continue
      }
    }

    // Public IP geolocation fallback
    try {
      const clientIp =
        (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || '';
      const ipUrl = clientIp ? `https://ipapi.co/${clientIp}/json/` : 'https://ipapi.co/json/';
      const ipRes = await fetch(ipUrl, { signal: AbortSignal.timeout(2500) });
      if (ipRes.ok) {
        const ipData = (await ipRes.json()) as {
          latitude?: number;
          longitude?: number;
        };
        if (typeof ipData.latitude === 'number' && typeof ipData.longitude === 'number') {
          res.json({
            lat: ipData.latitude,
            lng: ipData.longitude,
            accuracy: 3000,
          });
          return;
        }
      }
    } catch {
      // ignore
    }

    // Default Ciudad Camargo center
    res.json({ lat: 27.6784, lng: -105.1714, accuracy: 3000 });
  });

  // Vite dev middleware or static production serving
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);

  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Taxis Unidos server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Taxis Unidos server:', err);
  process.exit(1);
});
