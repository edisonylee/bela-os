import { z } from 'zod/v4'

// InBody CSV column mappings (InBody 570/770 export format)
// Columns vary by model — these cover the most common fields
const COLUMN_MAP = {
  // Core metrics
  'Weight(kg)':           'weight',
  'Weight (kg)':          'weight',
  'Weight(lb)':           'weight_lb',
  'Weight (lb)':          'weight_lb',
  'PBF(%)':               'body_fat_pct',
  'Percent Body Fat(%)':  'body_fat_pct',
  'PBF (%)':              'body_fat_pct',
  'SMM(kg)':              'skeletal_muscle_mass',
  'SMM (kg)':             'skeletal_muscle_mass',
  'SMM(lb)':              'skeletal_muscle_mass_lb',
  'BMI(kg/m²)':           'bmi',
  'BMI':                  'bmi',
  'BMR(kcal)':            'bmr',
  'BMR (kcal)':           'bmr',

  // Water
  'TBW(L)':               'total_body_water_l',
  'ICW(L)':               'intracellular_water',
  'ECW(L)':               'extracellular_water',
  'ECW/TBW':              'ecw_ratio',

  // Body composition
  'FFM(kg)':              'fat_free_mass',
  'Protein(kg)':          'protein_mass',
  'Mineral(kg)':          'bone_mineral_content',
  'BFM(kg)':              'body_fat_mass',

  // Visceral fat
  'VFL':                  'visceral_fat_level',
  'Visceral Fat Level':   'visceral_fat_level',

  // Segmental lean (% of ideal)
  'RA(%)':                'seg_right_arm',
  'LA(%)':                'seg_left_arm',
  'TR(%)':                'seg_trunk',
  'RL(%)':                'seg_right_leg',
  'LL(%)':                'seg_left_leg',

  // Segmental fat (%)
  'RA Fat(%)':            'seg_fat_right_arm',
  'LA Fat(%)':            'seg_fat_left_arm',
  'TR Fat(%)':            'seg_fat_trunk',
  'RL Fat(%)':            'seg_fat_right_leg',
  'LL Fat(%)':            'seg_fat_left_leg',

  // Test date
  'Test Date/Time':       'test_date',
  'Test Date':            'test_date',
  'Date':                 'test_date',
}

// Physiological validation ranges
const ScanSchema = z.object({
  weight: z.number().min(20).max(300),
  body_fat_pct: z.number().min(3).max(60),
  skeletal_muscle_mass: z.number().min(10).max(80),
  visceral_fat_level: z.number().min(1).max(30).optional(),
  total_body_water_pct: z.number().min(30).max(80).optional(),
  bmi: z.number().min(10).max(60).optional(),
  bmr: z.number().min(800).max(4000).optional(),
  seg_right_arm: z.number().min(50).max(200).optional(),
  seg_left_arm: z.number().min(50).max(200).optional(),
  seg_trunk: z.number().min(50).max(200).optional(),
  seg_right_leg: z.number().min(50).max(200).optional(),
  seg_left_leg: z.number().min(50).max(200).optional(),
  intracellular_water: z.number().min(5).max(50).optional(),
  extracellular_water: z.number().min(5).max(30).optional(),
  ecw_ratio: z.number().min(0.3).max(0.5).optional(),
  fat_free_mass: z.number().min(20).max(120).optional(),
  protein_mass: z.number().min(3).max(25).optional(),
  bone_mineral_content: z.number().min(1).max(8).optional(),
  seg_fat_right_arm: z.number().min(0).max(80).optional(),
  seg_fat_left_arm: z.number().min(0).max(80).optional(),
  seg_fat_trunk: z.number().min(0).max(80).optional(),
  seg_fat_right_leg: z.number().min(0).max(80).optional(),
  seg_fat_left_leg: z.number().min(0).max(80).optional(),
  scanned_at: z.string().optional(),
})

const LB_TO_KG = 0.453592

function parseCSVLine(line) {
  const fields = []
  let current = ''
  let inQuotes = false
  for (const ch of line) {
    if (ch === '"') { inQuotes = !inQuotes; continue }
    if (ch === ',' && !inQuotes) { fields.push(current.trim()); current = ''; continue }
    current += ch
  }
  fields.push(current.trim())
  return fields
}

export function parseInBodyCSV(csvText) {
  const lines = csvText.split(/\r?\n/).filter(l => l.trim())
  if (lines.length < 2) {
    throw Object.assign(new Error('CSV must have a header row and at least one data row'), { status: 400 })
  }

  const headers = parseCSVLine(lines[0])
  const scans = []

  for (let i = 1; i < lines.length; i++) {
    const values = parseCSVLine(lines[i])
    if (values.length < 3) continue // skip empty/malformed rows

    const raw = {}
    for (let j = 0; j < headers.length; j++) {
      const mapped = COLUMN_MAP[headers[j]]
      if (mapped && values[j] !== undefined && values[j] !== '') {
        raw[mapped] = values[j]
      }
    }

    // Convert numeric fields
    const scan = {}
    for (const [key, val] of Object.entries(raw)) {
      if (key === 'test_date' || key === 'scanned_at') {
        scan.scanned_at = val
      } else if (key === 'weight_lb') {
        scan.weight = +(parseFloat(val) * LB_TO_KG).toFixed(2)
      } else if (key === 'skeletal_muscle_mass_lb') {
        scan.skeletal_muscle_mass = +(parseFloat(val) * LB_TO_KG).toFixed(2)
      } else if (key === 'total_body_water_l') {
        // Convert liters to % of body weight if weight is available
        const liters = parseFloat(val)
        if (scan.weight) {
          scan.total_body_water_pct = +((liters / scan.weight) * 100).toFixed(1)
        }
      } else {
        const num = parseFloat(val)
        if (!isNaN(num)) scan[key] = num
      }
    }

    // Default scan date to today if not present
    if (!scan.scanned_at) {
      scan.scanned_at = new Date().toISOString().slice(0, 10)
    }

    // Validate against physiological ranges
    const result = ScanSchema.safeParse(scan)
    if (!result.success) {
      throw Object.assign(
        new Error(`Row ${i}: validation failed — ${result.error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`),
        { status: 400 }
      )
    }

    scans.push(result.data)
  }

  if (scans.length === 0) {
    throw Object.assign(new Error('No valid scan rows found in CSV'), { status: 400 })
  }

  return scans
}
