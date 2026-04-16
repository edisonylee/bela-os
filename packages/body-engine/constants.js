// ═══════════════════════════════════════════════════════
//  ANTHROPOMETRIC REFERENCE DATA
//  Source: CDC NHANES, CAESAR 3D scanning, ANSUR studies
//  Reference male: 178cm, 72kg, 11% BF, 36.7kg SMM
//  1 model unit = ~100cm (model height 1.785 = 178.5cm)
//  All values are semi-axes (half-diameter) in model units
// ═══════════════════════════════════════════════════════

// Muscle sensitivity: how much each zone responds to muscleMass changes
// 0.0 = bony (no change), 0.8 = very responsive (arms, thighs)
export const MSENS = {
  crotch: 0.0, pelvis: 0.3, waist: 0.2, ribs: 0.4,
  chest: 0.6, shoulder: 0.7, neck: 0.4,
  upperArm: 0.8, forearm: 0.5, elbow: 0.1, wrist: 0.0,
  thigh: 0.7, calf: 0.5, knee: 0.0, ankle: 0.0,
}

// Female multipliers per section (applied to male base)
// Based on US national average: female 163cm, 77kg, ~32% BF
// vs male reference 178cm, 72kg, 11% BF
// [rx multiplier, rz multiplier]
export const FMOD = {
  crotch:      [1.08, 1.02],
  lowerPelvis: [1.20, 1.12],  // wider female pelvis
  midPelvis:   [1.25, 1.15],  // pronounced hip breadth
  waist:       [0.92, 0.92],  // narrower waist (hourglass)
  lowerRibs:   [0.93, 0.94],
  midRibs:     [0.94, 0.95],
  nippleLine:  [0.90, 1.25],  // narrower but DEEPER (breast tissue)
  upperChest:  [0.88, 1.15],  // breast depth continues
  shoulder:    [0.82, 0.92],  // narrower shoulders
  neckBase:    [0.85, 0.88],
  neck:        [0.80, 0.83],  // thinner neck
  upperArm:    [0.82, 0.82],
  forearm:     [0.78, 0.78],
  thighUpper:  [1.18, 1.10],  // wider thighs (fat distribution)
  thighMid:    [1.12, 1.08],
  thighLower:  [1.05, 1.02],
  calf:        [0.93, 0.93],
}

// Fat max additions per torso section: [fatZoneKey, maxRxAdd, maxRzAdd]
// At fatN=1.0 (40% BF), these amounts are added to the base radius
export const FAT_TORSO = {
  crotch:      [null, 0, null, 0],
  lowerPelvis: ['gf', 0.015, 'gf', 0.020],
  midPelvis:   ['gf', 0.020, 'gf', 0.025],
  waist:       ['lh', 0.045, 'bel', 0.065],
  lowerRibs:   ['lh', 0.025, 'bel', 0.040],
  midRibs:     ['lh', 0.015, 'bel', 0.020],
  nippleLine:  ['cf', 0.010, 'cf', 0.015],
  upperChest:  ['cf', 0.008, 'cf', 0.010],
  shoulder:    ['cf', 0.005, 'bkf', 0.008],
  neckBase:    ['nkf', 0.008, 'nkf', 0.006],
}

// Bone hierarchy (26 joints)
// Each bone: { p: parentName, off: (G) => [x,y,z] }
// World positions resolve from root outward by accumulating offsets
export const BONES = {
  root:        { p: null,           off: ()  => [0, 0.02, 0] },
  spine_lower: { p: 'root',        off: ()  => [0, 0.14, -0.01] },
  spine_mid:   { p: 'spine_lower', off: ()  => [0, 0.16, 0.01] },
  spine_upper: { p: 'spine_mid',   off: ()  => [0, 0.18, 0] },
  neck:        { p: 'spine_upper', off: ()  => [0, 0.18, 0] },
  head:        { p: 'neck',        off: ()  => [0, 0.16, 0] },
  clavicle_L:  { p: 'spine_upper', off: (G) => [-0.08 * G.sh, 0.02, 0] },
  shoulder_L:  { p: 'clavicle_L',  off: (G) => [-0.13 * G.sh, 0, 0] },
  elbow_L:     { p: 'shoulder_L',  off: ()  => [-0.03, -0.22, 0] },
  wrist_L:     { p: 'elbow_L',     off: ()  => [-0.015, -0.20, 0] },
  hand_L:      { p: 'wrist_L',     off: ()  => [-0.015, -0.05, 0.01] },
  clavicle_R:  { p: 'spine_upper', off: (G) => [0.08 * G.sh, 0.02, 0] },
  shoulder_R:  { p: 'clavicle_R',  off: (G) => [0.13 * G.sh, 0, 0] },
  elbow_R:     { p: 'shoulder_R',  off: ()  => [0.03, -0.22, 0] },
  wrist_R:     { p: 'elbow_R',     off: ()  => [0.015, -0.20, 0] },
  hand_R:      { p: 'wrist_R',     off: ()  => [0.015, -0.05, 0.01] },
  hip_L:       { p: 'root',        off: (G) => [-0.075 * G.hp, -0.04, 0] },
  knee_L:      { p: 'hip_L',       off: ()  => [-0.025, -0.45, 0] },
  ankle_L:     { p: 'knee_L',      off: ()  => [0, -0.35, 0] },
  foot_L:      { p: 'ankle_L',     off: ()  => [0, -0.05, 0.03] },
  hip_R:       { p: 'root',        off: (G) => [0.075 * G.hp, -0.04, 0] },
  knee_R:      { p: 'hip_R',       off: ()  => [0.025, -0.45, 0] },
  ankle_R:     { p: 'knee_R',      off: ()  => [0, -0.35, 0] },
  foot_R:      { p: 'ankle_R',     off: ()  => [0, -0.05, 0.03] },
}

// Skin padding — just enough to cover muscles
export const P = 0.004
