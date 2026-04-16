export function computeScore(m) {
  let s = 40
  if (m.bodyFat <= 8) s += 18; else if (m.bodyFat <= 13) s += 14; else if (m.bodyFat <= 20) s += 10; else if (m.bodyFat <= 25) s += 5; else s -= 5
  if (m.muscleMass >= 42) s += 18; else if (m.muscleMass >= 38) s += 14; else if (m.muscleMass >= 34) s += 10; else if (m.muscleMass >= 28) s += 5; else s -= 5
  if (m.visceralFat <= 4) s += 10; else if (m.visceralFat <= 9) s += 6; else s -= 8
  if (m.bodyWater >= 60) s += 7; else if (m.bodyWater >= 50) s += 4; else s -= 3
  if (m.bmi >= 18.5 && m.bmi <= 24) s += 5; else if (m.bmi <= 25) s += 3; else s -= 5
  if (m.bmr >= 1800) s += 5; else if (m.bmr >= 1600) s += 3; else s -= 2
  return Math.max(0, Math.min(100, s))
}

export function getStatus(key, val) {
  switch (key) {
    case 'fat': return val <= 13 ? 'GOOD' : val <= 20 ? 'AVG' : 'HIGH'
    case 'muscle': return val >= 36 ? 'GOOD' : val >= 30 ? 'AVG' : 'LOW'
    case 'visceral': return val <= 4 ? 'GOOD' : val <= 9 ? 'AVG' : 'HIGH'
    case 'water': return val >= 55 ? 'GOOD' : val >= 45 ? 'AVG' : 'LOW'
    default: return 'AVG'
  }
}
