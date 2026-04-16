CREATE TABLE IF NOT EXISTS scans (
  id TEXT PRIMARY KEY,
  scanned_at TEXT NOT NULL,
  source TEXT CHECK(source IN ('inbody','manual','csv_import')) DEFAULT 'manual',

  -- Core metrics
  weight REAL NOT NULL,
  body_fat_pct REAL NOT NULL,
  skeletal_muscle_mass REAL NOT NULL,
  visceral_fat_level REAL,
  total_body_water_pct REAL,
  bmi REAL,
  bmr REAL,

  -- Segmental lean analysis (% of ideal)
  seg_right_arm REAL,
  seg_left_arm REAL,
  seg_trunk REAL,
  seg_right_leg REAL,
  seg_left_leg REAL,

  -- Extended InBody fields
  intracellular_water REAL,
  extracellular_water REAL,
  ecw_ratio REAL,
  fat_free_mass REAL,
  protein_mass REAL,
  bone_mineral_content REAL,

  -- Segmental fat analysis (%)
  seg_fat_right_arm REAL,
  seg_fat_left_arm REAL,
  seg_fat_trunk REAL,
  seg_fat_right_leg REAL,
  seg_fat_left_leg REAL,

  -- Raw impedance measurements (JSON blob for 30 freq×segment values)
  impedance_json TEXT,

  -- Computed
  health_score INTEGER,

  created_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_scans_date ON scans(scanned_at DESC);
