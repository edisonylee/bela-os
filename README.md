# Bela OS

A full-stack body composition platform that turns InBody scan data into an interactive 3D anatomical model. Built with React, Three.js, Express, and SQLite.

## What it does

Bela OS ingests clinical body composition data — weight, body fat percentage, skeletal muscle mass, segmental lean analysis, visceral fat levels, and more — and renders a real-time 3D human body that reflects your actual proportions. Each limb scales independently based on InBody segmental lean percentages, so the model isn't a generic mannequin — it's *your* body.

### Core features

- **3D body composition renderer** — Procedural anatomical model built from 50+ individual muscle groups with a skeleton-driven joint system. Skin material uses physical-based rendering with subsurface scattering approximation (MeshPhysicalMaterial sheen). Displacement maps create visible muscle definition (abs, pecs, spine groove, serratus) that scales with body fat percentage.

- **InBody CSV import** — Parses exported CSV files from InBody 570/770/770+ scanners. Handles unit conversion (lb/kg), maps 40+ InBody column variants to normalized schema fields, and bulk-imports scan history.

- **Segmental lean mapping** — The 5-segment InBody lean analysis (right arm, left arm, trunk, right leg, left leg) drives per-limb scaling on the 3D model. Left and right sides render independently — if your right arm is at 113.7% of ideal and left is at 111%, the model shows that asymmetry.

- **Skin opacity control** — Slide from fully opaque skin to transparent, revealing the muscle anatomy underneath. Material automatically switches render mode (depthWrite, transparency) for correct visual layering.

- **Progress morph timeline** — Scrub a slider across your scan history and watch the body interpolate between dates. All metrics (body fat, muscle mass, segmental data) lerp smoothly, rebuilding the 3D model in real-time.

- **Camera presets** — Front, right, back, left view buttons with smooth rotational lerp animation. Manual drag-to-rotate with auto-rotation toggle.

- **Screenshot export** — Captures the current viewport render as a PNG with preserveDrawingBuffer for reliable canvas capture.

- **Trend sparklines** — Each metric card shows an inline SVG sparkline plotting the value across scan history.

## Architecture

```
bela-os/
├── src/                    # React frontend
│   ├── App.jsx             # Main UI — 3D viewport, controls, metrics panels
│   ├── bodyBuilder.js      # Three.js body construction (skeleton, muscles, skin, displacement)
│   ├── App.css             # BMW-inspired design system (zero border-radius, weight extremes)
│   └── index.css           # Global tokens and range slider styling
├── server/                 # Express API
│   ├── index.js            # App factory, DB init, middleware, route mounting
│   ├── routes/
│   │   ├── scans.js        # CRUD for body composition scans (Zod validation)
│   │   ├── analytics.js    # Time-series trend data endpoint
│   │   ├── body.js         # 3D model parameter computation
│   │   └── import.js       # InBody CSV import endpoint
│   ├── services/
│   │   ├── inbodyParser.js # CSV parser with 40+ column mappings for InBody models
│   │   └── scanProcessor.js # Derived field computation (FFM, health score)
│   └── db/
│       ├── index.js        # better-sqlite3 connection + migration runner
│       ├── migrations/     # SQL schema (scans table with 30+ fields)
│       └── seed.js         # Development seed data
├── packages/
│   └── body-engine/        # Shared computation module (npm workspace)
│       ├── scoring.js      # Health score algorithm calibrated to InBody ranges
│       ├── anthropometry.js # Muscle scale factors, skin radii, fat distribution
│       └── constants.js    # Bone hierarchy, material sensitivity, gender modifiers
├── Dockerfile              # Production container
├── docker-compose.yml      # Local development with volume-mounted SQLite
└── fly.toml                # Fly.io deployment config
```

## Backend

### API routes

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/scans` | List scans, paginated, newest first |
| `POST` | `/api/scans` | Create a new scan (Zod-validated) |
| `GET` | `/api/scans/:id` | Get a single scan by ID |
| `DELETE` | `/api/scans/:id` | Delete a scan |
| `POST` | `/api/scans/import` | Bulk import from InBody CSV text |
| `GET` | `/api/analytics/trends` | Time-series data for all metrics |

### Database

SQLite via better-sqlite3. Single `scans` table with 30+ columns covering:
- Core metrics (weight, PBF, SMM, visceral fat, TBW, BMI, BMR)
- Segmental lean analysis (5 segments, % of ideal)
- Segmental fat analysis (5 segments, %)
- Extended InBody fields (ICW, ECW, ECW/TBW ratio, protein mass, bone mineral content)
- Raw impedance measurements (JSON blob)
- Computed health score

### InBody CSV parser

The parser handles column name variations across InBody scanner models (570, 770, 770+). It maps 40+ possible column headers to normalized field names, handles lb-to-kg conversion, and validates ranges before insert. Source field tracks data provenance (`inbody`, `manual`, `csv_import`).

### Health scoring

Custom algorithm calibrated against actual InBody score ranges:
- Body fat: <8% athletic tier, 8-13% fit, 13-20% normal, 20-25% over
- SMM: tiered from 28kg to 42kg+
- Visceral fat: 1-4 optimal, 5-9 normal, 10+ elevated
- Additional factors: body water %, BMI range, BMR

## 3D rendering

The body model is constructed from a 26-joint skeleton hierarchy. Muscles are defined as origin-insertion pairs attached to joints, with cross-section radii and fiber bundle counts. A `placeBilateral` system mirrors left-side definitions to the right, with X-axis offset negation and joint name swapping.

Skin is a series of lofted tubes (torso, arms, legs) built from elliptical cross-sections that are subdivided and interpolated. Anatomical displacement functions create muscle definition on the skin surface — the intensity scales inversely with body fat percentage, so a leaner body shows more definition.

## Running locally

```bash
npm install
npm run dev:full    # starts both Vite (frontend) and Express (backend)
```

Frontend: http://localhost:5173  
API: http://localhost:3000

## Tech stack

- **Frontend**: React 19, Three.js, Vite
- **Backend**: Express 5, better-sqlite3, Zod validation
- **Infra**: Docker, Fly.io
- **Design**: BMW CI2020-inspired — zero border-radius, Helvetica stack, weight 300/400/700/900 extremes, tight line-heights
