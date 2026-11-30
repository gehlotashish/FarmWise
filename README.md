# FarmWise - Agricultural SaaS Platform

FarmWise is a comprehensive agricultural SaaS platform designed for Indian farmers to manage their fields, crops, weather monitoring, market prices, and profit planning with AI-powered assistance.

## Features

### Core Features
- **Dashboard (Home)** - Real-time weather, crop overview, field summary, and farming advice
- **My Crops** - Track active crops with sowing dates, field mapping, and growth stages
- **My Fields** - Manage fields with soil type, irrigation source, area, and location
- **Crop Calendar** - View crop growth stages, upcoming activities, and overdue tasks
- **Profit Plan** - Dynamic profit calculation based on real crop data (yield, price, cost per acre)
- **Mandi Prices** - Live market prices from data.gov.in AGMARKNET with 5-min caching
- **AI Assistant** - Interactive chat for farming queries with suggestion prompts
- **Settings** - Profile management, notification preferences, and farm settings

### Technical Highlights
- **Authentication**: OTP-based login with JWT tokens (1h expiry), rate limiting, and cooldown
- **Farmer Data Isolation**: All queries filtered by authenticated farmer ID
- **Responsive Design**: Mobile-first CSS Grid/Flexbox layouts with Hindi/English support
- **Lazy-loaded Routes**: Code splitting via React.lazy + Suspense
- **Caching**: Mandi API (5-min TTL), Weather geocoding, in-memory OTP store

## Tech Stack

### Frontend
- **React 19** + **Vite 8.3.5** (JavaScript, no TypeScript)
- **React Router DOM v7** for routing with protected routes
- **Tailwind CSS 4.3.3** + custom CSS design system
- **Lucide React** icons
- **localStorage** for token/user persistence

### Backend
- **Node.js** + **Express.js**
- **MongoDB** with **Mongoose** ODM
- **JWT** for authentication (HS256)
- **HMAC-SHA256** for OTP with timing-safe comparison
- **Open-Meteo** weather API (no key required)
- **data.gov.in** AGMARKNET Mandi API (requires API key)

## Project Structure

```
FarmWise/
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── components/      # Reusable UI components (Header, ProtectedRoute)
│   │   ├── pages/           # Page components (Home, MyCrops, MyFields, etc.)
│   │   ├── services/        # API services (api.js, weatherService.js, mandiService.js)
│   │   ├── utils/           # Utilities (userData, cropConfig, taskConfig, dashboardInfo)
│   │   ├── App.jsx          # Main app with routing
│   │   ├── main.jsx         # Entry point
│   │   └── index.css        # Design system & global styles
│   ├── package.json
│   └── vite.config.js
├── backend/
│   ├── src/
│   │   ├── config/          # Database configuration
│   │   ├── controllers/     # Request handlers (auth, farmer, field, crop, mandi)
│   │   ├── middleware/      # Auth protection middleware
│   │   ├── models/          # Mongoose models (Farmer, Field, Crop)
│   │   ├── routes/          # Express routers
│   │   ├── services/        # Business logic (auth, OTP, mandi)
│   │   ├── app.js           # Express app setup
│   │   └── server.js        # Entry point
│   ├── tests/               # Node.js native test suite
│   ├── package.json
│   └── .env                 # Environment variables (not committed)
├── FARMWISE_PROGRESS.md     # Development progress tracking
└── README.md
```

## Environment Variables

### Backend (`backend/.env`)
```env
# Required
JWT_SECRET=your_jwt_secret_here
OTP_SECRET=your_otp_secret_here
MONGODB_URI=mongodb://localhost:27017/farmwise
MANDI_API_KEY=your_data_gov_in_api_key

# Optional
NODE_ENV=development
ENABLE_DEV_OTP=true
FRONTEND_URL=http://localhost:5173
MANDI_API_BASE_URL=https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070
```

### Frontend
No environment variables required. API base URL defaults to `http://localhost:3000/api`.

## Getting Started

### Prerequisites
- Node.js 18+
- MongoDB 6+
- data.gov.in API key for Mandi prices (optional, but required for live prices)

### Installation

```bash
# Backend
cd backend
npm install
cp .env.example .env  # Configure environment variables
npm run dev           # Starts on port 3000

# Frontend (in separate terminal)
cd frontend
npm install
npm run dev           # Starts on port 5173
```

### Development OTP
In development mode with `ENABLE_DEV_OTP=true`, the `/api/auth/request-otp` endpoint returns `devOtp` in response for testing without SMS provider.

```bash
# Request OTP (development)
curl -X POST http://localhost:3000/api/auth/request-otp \
  -H "Content-Type: application/json" \
  -d '{"mobile": "9876543210"}'

# Response includes devOtp for testing
# {"success":true,"message":"Development OTP generated","devOtp":"123456"}

# Verify OTP
curl -X POST http://localhost:3000/api/auth/verify-otp \
  -H "Content-Type: application/json" \
  -d '{"mobile": "9876543210", "otp": "123456"}'

# Response includes JWT token
# {"success":true,"token":"eyJhbGciOiJIUzI1NiIs..."}
```

## API Endpoints

### Authentication
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/auth/request-otp` | Request OTP for mobile number |
| POST | `/api/auth/verify-otp` | Verify OTP and get JWT token |

### Farmer Profile
| Method | Endpoint | Description |
|--------|----------|-------------|
| PUT | `/api/farmer` | Create/update farmer profile |
| GET | `/api/farmer/:id` | Get farmer profile |

### Fields
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/fields` | Create new field |
| GET | `/api/fields/farmer/:farmerId` | List fields for farmer |
| GET | `/api/fields/:id` | Get single field |
| PUT | `/api/fields/:id` | Update field |
| DELETE | `/api/fields/:id` | Delete field |

### Crops
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/crops` | Create new crop |
| GET | `/api/crops/farmer/:farmerId` | List crops for farmer |
| GET | `/api/crops/field/:fieldId` | List crops for field |
| GET | `/api/crops/:id` | Get single crop |
| PUT | `/api/crops/:id` | Update crop |
| DELETE | `/api/crops/:id` | Delete crop |

### Mandi Prices
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/mandi/prices` | Get mandi prices (with filters) |
| GET | `/api/mandi/states` | Get available states |
| GET | `/api/mandi/commodities` | Get available commodities |
| POST | `/api/mandi/cache/refresh` | Clear mandi cache |

## Data Models

### Farmer
```javascript
{
  mobile: String (unique, required, Indian format),
  name: String,
  state: String,
  district: String,
  village: String,
  crops: [String],
  landArea: Number,
  numberOfFields: Number,
  currentCrop: String,
  profileCompleted: Boolean,
  timestamps: true
}
```

### Field
```javascript
{
  name: String (required),
  area: Number (required, min 0.01),
  location: String,
  soilType: String,
  irrigationSource: String,
  farmerId: ObjectId (ref: Farmer, required),
  timestamps: true
}
```

### Crop
```javascript
{
  crop: String (required),
  area: Number (required, > 0),
  sowingDate: Date (required),
  status: String (enum: 'active', 'completed'),
  fieldId: ObjectId (ref: Field, required),
  farmerId: ObjectId (ref: Farmer, required),
  timestamps: true
}
```

## Testing

```bash
# Backend tests
cd backend
npm test

# Frontend build verification
cd frontend
npm run build
```

## Security

- **No hardcoded secrets**: All credentials via environment variables
- **JWT validation**: Frontend checks expiration without signature verification
- **OTP security**: HMAC-SHA256 with timing-safe comparison, rate limiting (5/15min), cooldown (60s), max attempts (5)
- **Farmer isolation**: All queries filtered by authenticated user ID
- **Input validation**: ObjectId validation, required fields, enum checks, type coercion
- **HTTPS ready**: CORS configured for production frontend URL

## Deployment Notes

1. Set `NODE_ENV=production` and `ENABLE_DEV_OTP=false`
2. Configure production `FRONTEND_URL` for CORS
3. Use Redis or persistent store for OTP in production (current in-memory Map is dev/test only)
4. Ensure `MANDI_API_KEY` is configured for live market prices
5. Use MongoDB connection string with authentication
6. Run frontend build: `npm run build` → serves from `dist/`

## License

MIT License - Built for Indian farmers to improve agricultural decision-making.

## Contributing

1. Fork the repository
2. Create feature branch
3. Make changes with tests
4. Ensure `npm test` (backend) and `npm run build` (frontend) pass
5. Submit pull request

## Acknowledgments

- **Open-Meteo** for free weather API
- **data.gov.in / Ministry of Agriculture** for AGMARKNET mandi data
- **Nominatim / OpenStreetMap** for free geocoding
- **Lucide React** for beautiful icons