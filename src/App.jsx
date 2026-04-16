import { useState, useRef, useEffect, useCallback } from 'react'
import * as THREE from 'three'
import { buildBody } from './bodyBuilder'
import { computeScore, getStatus } from '@bela/body-engine'
import './App.css'

const ACCENT = '#1c69d4'
const ACCENT2 = '#262626'
const WARN = '#c4001a'

const DEFAULT_METRICS = {
  date: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
  weight: 72.2,
  bodyFat: 11.2,
  muscleMass: 36.7,
  visceralFat: 2,
  bodyWater: 65.1,
  bmi: 22.8,
  bmr: 1755,
  segRightArm: 113.7,
  segLeftArm: 111.0,
  segTrunk: 107.7,
  segRightLeg: 106.9,
  segLeftLeg: 106.5,
}

const INITIAL_HISTORY = []

// Convert API scan (snake_case) to frontend metrics (camelCase)
function scanToMetrics(scan) {
  return {
    id: scan.id,
    date: new Date(scan.scanned_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
    weight: scan.weight,
    bodyFat: scan.body_fat_pct,
    muscleMass: scan.skeletal_muscle_mass,
    visceralFat: scan.visceral_fat_level ?? 5,
    bodyWater: scan.total_body_water_pct ?? 55,
    bmi: scan.bmi ?? 22,
    bmr: scan.bmr ?? 1700,
    segRightArm: scan.seg_right_arm ?? 100,
    segLeftArm: scan.seg_left_arm ?? 100,
    segTrunk: scan.seg_trunk ?? 100,
    segRightLeg: scan.seg_right_leg ?? 100,
    segLeftLeg: scan.seg_left_leg ?? 100,
  }
}

// Convert frontend metrics (camelCase) to API scan (snake_case)
function metricsToScan(m) {
  return {
    scanned_at: new Date().toISOString().slice(0, 10),
    weight: m.weight,
    body_fat_pct: m.bodyFat,
    skeletal_muscle_mass: m.muscleMass,
    visceral_fat_level: m.visceralFat,
    total_body_water_pct: m.bodyWater,
    bmi: m.bmi,
    bmr: m.bmr,
    seg_right_arm: m.segRightArm,
    seg_left_arm: m.segLeftArm,
    seg_trunk: m.segTrunk,
    seg_right_leg: m.segRightLeg,
    seg_left_leg: m.segLeftLeg,
  }
}

const METRIC_KEYS = ['weight', 'bodyFat', 'muscleMass', 'visceralFat', 'bodyWater', 'bmi', 'bmr',
  'segRightArm', 'segLeftArm', 'segTrunk', 'segRightLeg', 'segLeftLeg']

function lerpMetrics(a, b, t) {
  const out = { ...a }
  for (const k of METRIC_KEYS) {
    if (typeof a[k] === 'number' && typeof b[k] === 'number') {
      out[k] = a[k] + (b[k] - a[k]) * t
    }
  }
  return out
}

// ── Sparkline component ──
function Sparkline({ data, width = 80, height = 24, color = ACCENT }) {
  if (!data || data.length < 2) return null
  const min = Math.min(...data), max = Math.max(...data)
  const range = max - min || 1
  const points = data.map((v, i) => {
    const x = (i / (data.length - 1)) * width
    const y = height - ((v - min) / range) * (height - 4) - 2
    return `${x},${y}`
  }).join(' ')
  return (
    <svg width={width} height={height} style={{ display: 'block' }}>
      <polyline points={points} fill="none" stroke={color} strokeWidth="1.5" />
    </svg>
  )
}

// ── Camera presets ──
const VIEWS = {
  front: 0,
  right: -Math.PI / 2,
  back: Math.PI,
  left: Math.PI / 2,
}

function initScene(canvas) {
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(38, canvas.clientWidth / canvas.clientHeight, 0.1, 100)
  camera.position.set(0, 0.05, 3.6)

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true })
  renderer.setSize(canvas.clientWidth, canvas.clientHeight)
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.setClearColor(0x000000, 0)
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.1

  // ── Lighting ──
  const hemi = new THREE.HemisphereLight(0xddeeff, 0x333322, 0.6)
  scene.add(hemi)

  scene.add(new THREE.AmbientLight(0x252030, 0.8))

  const key = new THREE.DirectionalLight(0xffeedd, 1.8)
  key.position.set(3, 4, 4)
  scene.add(key)

  const fill = new THREE.DirectionalLight(0x8090cc, 0.7)
  fill.position.set(-4, 2, 2)
  scene.add(fill)

  const rim = new THREE.DirectionalLight(0xcc6644, 0.5)
  rim.position.set(0, 3, -4)
  scene.add(rim)

  const bounce = new THREE.DirectionalLight(0x443333, 0.3)
  bounce.position.set(0, -3, 2)
  scene.add(bounce)

  const bodyGroup = new THREE.Group()
  scene.add(bodyGroup)

  const grid = new THREE.GridHelper(4, 16, 0x222222, 0x1a1a1a)
  grid.position.y = -0.92
  scene.add(grid)

  return { scene, camera, renderer, bodyGroup }
}

function App() {
  const [metrics, setMetrics] = useState(DEFAULT_METRICS)
  const [history, setHistory] = useState(INITIAL_HISTORY)
  const [activeIdx, setActiveIdx] = useState(0)
  const [isAdding, setIsAdding] = useState(false)
  const [gender, setGender] = useState('male')
  const [skinOpacity, setSkinOpacity] = useState(1.0)
  const [autoRotate, setAutoRotate] = useState(true)
  const [morphT, setMorphT] = useState(0) // 0 = current, 1..N = lerping between history
  const canvasRef = useRef(null)
  const sceneRef = useRef(null)
  const dragRef = useRef({ active: false, x: 0, rotY: 0 })
  const autoRotateRef = useRef(autoRotate)
  autoRotateRef.current = autoRotate
  const targetRotRef = useRef(null) // null = free, number = lerp target
  const csvInputRef = useRef(null)

  // Fetch scan history from API on mount
  useEffect(() => {
    fetch('/api/scans')
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (!data?.scans?.length) return
        const converted = data.scans.map(scanToMetrics)
        setMetrics(converted[0])
        setHistory(converted.slice(1))
      })
      .catch(() => {}) // API unavailable — use defaults
  }, [])

  // Morph: compute effective metrics from timeline position
  const allScans = [{ ...metrics }, ...history]
  const morphIdx = Math.min(Math.floor(morphT), allScans.length - 2)
  const morphFrac = morphT - morphIdx
  const effectiveMetrics = morphT === 0
    ? metrics
    : lerpMetrics(allScans[morphIdx], allScans[Math.min(morphIdx + 1, allScans.length - 1)], morphFrac)

  const score = computeScore(effectiveMetrics)
  const prev = history.length > 0 ? history[0] : null
  const fatStatus = getStatus('fat', effectiveMetrics.bodyFat)
  const muscleStatus = getStatus('muscle', effectiveMetrics.muscleMass)
  const visceralStatus = getStatus('visceral', effectiveMetrics.visceralFat)
  const waterStatus = getStatus('water', effectiveMetrics.bodyWater)

  const handleMetricChange = useCallback((key, value) => {
    setMetrics(prev => ({ ...prev, [key]: parseFloat(value) }))
    setMorphT(0)
  }, [])

  const selectEntry = useCallback((i) => {
    setActiveIdx(i)
    setMetrics(m => ({ ...history[i], date: m.date }))
    setMorphT(0)
  }, [history])

  const addEntry = useCallback(async () => {
    try {
      const res = await fetch('/api/scans', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(metricsToScan(metrics)),
      })
      if (res.ok) {
        const scan = await res.json()
        setHistory(h => [scanToMetrics(scan), ...h])
      }
    } catch {
      // Fallback to local-only if API unavailable
      setHistory(h => [{ ...metrics }, ...h])
    }
    setIsAdding(false)
  }, [metrics])

  const handleCsvImport = useCallback(async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    const csv = await file.text()
    try {
      const res = await fetch('/api/scans/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ csv }),
      })
      if (res.ok) {
        const data = await res.json()
        if (data.scans?.length) {
          const converted = data.scans.map(scanToMetrics)
          setHistory(h => [...converted, ...h])
        }
      }
    } catch {
      // API unavailable
    }
    e.target.value = '' // reset file input
  }, [])

  const setView = useCallback((angle) => {
    targetRotRef.current = angle
    setAutoRotate(false)
  }, [])

  const takeScreenshot = useCallback(() => {
    if (!sceneRef.current) return
    const { renderer, scene, camera } = sceneRef.current
    renderer.render(scene, camera)
    const link = document.createElement('a')
    link.download = `bela-scan-${new Date().toISOString().slice(0, 10)}.png`
    link.href = renderer.domElement.toDataURL('image/png')
    link.click()
  }, [])

  // Build sparkline data from history (oldest → newest, reversed)
  const sparkData = useCallback((key) => {
    const pts = [...history].reverse().map(h => h[key])
    pts.push(metrics[key])
    return pts
  }, [history, metrics])

  // Three.js setup
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const { scene, camera, renderer, bodyGroup } = initScene(canvas)
    sceneRef.current = { scene, camera, renderer, bodyGroup }

    const body = buildBody(metrics.bodyFat, metrics.muscleMass, gender, skinOpacity)
    bodyGroup.add(body)

    let animId
    const animate = () => {
      animId = requestAnimationFrame(animate)

      // Camera preset lerp
      if (targetRotRef.current !== null) {
        const diff = targetRotRef.current - bodyGroup.rotation.y
        // Normalize to [-PI, PI]
        const wrapped = ((diff + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI
        if (Math.abs(wrapped) < 0.005) {
          bodyGroup.rotation.y = targetRotRef.current
          targetRotRef.current = null
        } else {
          bodyGroup.rotation.y += wrapped * 0.08
        }
      } else if (autoRotateRef.current) {
        bodyGroup.rotation.y += 0.003
      }

      renderer.render(scene, camera)
    }
    animate()

    const onResize = () => {
      const w = canvas.clientWidth
      const h = canvas.clientHeight
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h)
    }

    const ro = new ResizeObserver(onResize)
    ro.observe(canvas.parentElement)

    const onDown = (e) => {
      targetRotRef.current = null
      dragRef.current = { active: true, x: e.clientX || e.touches?.[0]?.clientX || 0, rotY: bodyGroup.rotation.y }
    }
    const onMove = (e) => {
      if (!dragRef.current.active) return
      const x = e.clientX || e.touches?.[0]?.clientX || 0
      bodyGroup.rotation.y = dragRef.current.rotY + (x - dragRef.current.x) * 0.01
    }
    const onUp = () => { dragRef.current.active = false }

    canvas.addEventListener('mousedown', onDown)
    canvas.addEventListener('touchstart', onDown)
    window.addEventListener('mousemove', onMove)
    window.addEventListener('touchmove', onMove)
    window.addEventListener('mouseup', onUp)
    window.addEventListener('touchend', onUp)

    return () => {
      cancelAnimationFrame(animId)
      ro.disconnect()
      renderer.dispose()
      canvas.removeEventListener('mousedown', onDown)
      canvas.removeEventListener('touchstart', onDown)
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('touchmove', onMove)
      window.removeEventListener('mouseup', onUp)
      window.removeEventListener('touchend', onUp)
    }
  }, [])

  // Rebuild body when composition metrics or gender change
  useEffect(() => {
    if (!sceneRef.current) return
    const { bodyGroup } = sceneRef.current
    bodyGroup.clear()
    const body = buildBody(effectiveMetrics.bodyFat, effectiveMetrics.muscleMass, gender, skinOpacity)
    bodyGroup.add(body)
  }, [effectiveMetrics.bodyFat, effectiveMetrics.muscleMass, gender, skinOpacity,
    effectiveMetrics.segRightArm, effectiveMetrics.segLeftArm, effectiveMetrics.segTrunk,
    effectiveMetrics.segRightLeg, effectiveMetrics.segLeftLeg])

  return (
    <>
      <div className="app-shell">
        {/* ── HEADER ── */}
        <header className="header">
          <div className="logo">
            <div className="logo-mark" />
            <div className="logo-text">BELA<span>OS</span></div>
          </div>
          <div className="header-status">
            <div className="status-pill">
              <div className="status-dot" />
              BODY SCAN ACTIVE
            </div>
            <div className="header-date">
              {new Date().toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" })}
            </div>
          </div>
        </header>

        {/* ── LEFT PANEL — INPUT ── */}
        <aside className="panel-left">
          <div>
            <div className="section-label">Body Type</div>
            <div className="gender-toggle">
              <button className={`gender-btn${gender === 'male' ? ' active' : ''}`} onClick={() => setGender('male')}>MALE</button>
              <button className={`gender-btn${gender === 'female' ? ' active' : ''}`} onClick={() => setGender('female')}>FEMALE</button>
            </div>
          </div>

          <div className="divider" />

          <div>
            <div className="section-label">Skin</div>
            <div className="input-group">
              <div className="input-row">
                <div className="input-label">
                  <span className="input-name">Opacity</span>
                  <span className="input-value">{Math.round(skinOpacity * 100)}%</span>
                </div>
                <input type="range" min={0} max={1} step={0.01} value={skinOpacity}
                  onChange={(e) => setSkinOpacity(parseFloat(e.target.value))} />
              </div>
            </div>
          </div>

          <div className="divider" />

          <div>
            <div className="section-label">Body Composition</div>
            <div className="input-group">
              {[
                { key: "bodyFat", label: "Body Fat", unit: "%", min: 3, max: 45, step: 0.1 },
                { key: "muscleMass", label: "SMM", unit: "kg", min: 15, max: 70, step: 0.1 },
              ].map(({ key, label, unit, min, max, step }) => (
                <div className="input-row" key={key}>
                  <div className="input-label">
                    <span className="input-name">{label}</span>
                    <span className="input-value">{effectiveMetrics[key].toFixed(1)}{unit}</span>
                  </div>
                  <input type="range" min={min} max={max} step={step} value={metrics[key]}
                    onChange={(e) => handleMetricChange(key, e.target.value)} />
                </div>
              ))}
            </div>
          </div>

          <div className="divider" />

          <details className="advanced-section">
            <summary className="section-label" style={{ cursor: 'pointer', userSelect: 'none' }}>Segmental Lean ▸</summary>
            <div className="input-group" style={{ marginTop: 10 }}>
              {[
                { key: "segRightArm", label: "R. Arm", unit: "%", min: 55, max: 140, step: 0.1 },
                { key: "segLeftArm", label: "L. Arm", unit: "%", min: 55, max: 140, step: 0.1 },
                { key: "segTrunk", label: "Trunk", unit: "%", min: 55, max: 140, step: 0.1 },
                { key: "segRightLeg", label: "R. Leg", unit: "%", min: 55, max: 140, step: 0.1 },
                { key: "segLeftLeg", label: "L. Leg", unit: "%", min: 55, max: 140, step: 0.1 },
              ].map(({ key, label, unit, min, max, step }) => (
                <div className="input-row" key={key}>
                  <div className="input-label">
                    <span className="input-name">{label}</span>
                    <span className="input-value">{effectiveMetrics[key].toFixed(1)}{unit}</span>
                  </div>
                  <input type="range" min={min} max={max} step={step} value={metrics[key]}
                    onChange={(e) => handleMetricChange(key, e.target.value)} />
                </div>
              ))}
            </div>
          </details>

          <div className="divider" />

          {/* ── Progress Morph Timeline ── */}
          {history.length > 0 && (
            <div>
              <div className="section-label">Timeline</div>
              <div className="input-row">
                <div className="input-label">
                  <span className="input-name">{morphT === 0 ? 'Current' : allScans[Math.min(Math.ceil(morphT), allScans.length - 1)]?.date || ''}</span>
                  <span className="input-value" style={{ fontSize: 10 }}>
                    {morphT === 0 ? 'NOW' : `SCAN ${Math.ceil(morphT)}`}
                  </span>
                </div>
                <input type="range" min={0} max={allScans.length - 1} step={0.01} value={morphT}
                  onChange={(e) => setMorphT(parseFloat(e.target.value))} />
              </div>
              <div className="divider" />
            </div>
          )}

          <div>
            <div className="section-label">History</div>
            <div className="history-list">
              {history.map((h, i) => (
                <div key={i} className={`history-item${i === activeIdx ? " active" : ""}`}
                  onClick={() => selectEntry(i)}>
                  <div className="history-date">{h.date}</div>
                  <div className="history-fat">{h.bodyFat}% fat</div>
                </div>
              ))}
            </div>
            <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
              {isAdding ? (
                <button className="add-entry-btn" onClick={addEntry}>SAVE CURRENT ENTRY</button>
              ) : (
                <button className="add-entry-btn" onClick={() => setIsAdding(true)}>+ ADD TODAY'S SCAN</button>
              )}
              <input ref={csvInputRef} type="file" accept=".csv" style={{ display: 'none' }}
                onChange={handleCsvImport} />
              <button className="add-entry-btn" style={{ background: 'transparent', border: '1px solid var(--border)' }}
                onClick={() => csvInputRef.current?.click()}>IMPORT INBODY CSV</button>
            </div>
          </div>
        </aside>

        {/* ── CENTER — 3D VIEWPORT ── */}
        <main className="viewport">
          <canvas ref={canvasRef} />
          <div className="viewport-overlay">
            <div className="corner-tl" />
            <div className="corner-tr" />
            <div className="corner-bl" />
            <div className="corner-br" />
            <div className="viewport-label">BODY COMPOSITION RENDER — {effectiveMetrics.date || metrics.date}</div>
            <div className="score-badge">
              <div className="score-value">{score}</div>
              <div className="score-label">Health Score</div>
            </div>
            <div className="rotation-hint">DRAG TO ROTATE</div>

            {/* View presets */}
            <div className="view-presets" style={{ pointerEvents: 'auto' }}>
              {Object.keys(VIEWS).map(v => (
                <button key={v} className="view-btn" onClick={() => setView(VIEWS[v])}>
                  {v.charAt(0).toUpperCase()}
                </button>
              ))}
            </div>

            {/* Bottom controls */}
            <div className="viewport-controls" style={{ pointerEvents: 'auto' }}>
              <button className="pause-btn" onClick={() => setAutoRotate(r => !r)}>
                {autoRotate ? 'PAUSE' : 'PLAY'}
              </button>
              <button className="pause-btn" onClick={takeScreenshot}>
                CAPTURE
              </button>
            </div>
          </div>
        </main>

        {/* ── RIGHT PANEL — METRICS ── */}
        <aside className="panel-right">
          <div className="section-label">Composition Analysis</div>

          {/* Body Fat */}
          <div className="metric-card">
            <div className="metric-header">
              <div className="metric-name">PBF</div>
              <div className={`metric-status status-${fatStatus === "GOOD" ? "good" : "warn"}`}>{fatStatus}</div>
            </div>
            <div className="metric-row">
              <div className="metric-value">
                {effectiveMetrics.bodyFat.toFixed(1)}<span className="metric-unit">%</span>
              </div>
              <Sparkline data={sparkData('bodyFat')} color={fatStatus === 'GOOD' ? ACCENT : WARN} />
            </div>
            {prev && (
              <div className={`change-indicator change-${effectiveMetrics.bodyFat < prev.bodyFat ? "down" : effectiveMetrics.bodyFat > prev.bodyFat ? "up" : "neutral"}`}>
                {effectiveMetrics.bodyFat < prev.bodyFat ? "▼" : effectiveMetrics.bodyFat > prev.bodyFat ? "▲" : "—"} {Math.abs(effectiveMetrics.bodyFat - prev.bodyFat).toFixed(1)}% since last scan
              </div>
            )}
            <div className="metric-bar-bg">
              <div className={`metric-bar-fill ${fatStatus === "GOOD" ? "bar-good" : "bar-warn"}`}
                style={{ width: `${Math.min(100, (effectiveMetrics.bodyFat / 35) * 100)}%` }} />
            </div>
          </div>

          {/* Muscle Mass */}
          <div className="metric-card">
            <div className="metric-header">
              <div className="metric-name">SMM</div>
              <div className={`metric-status status-${muscleStatus === "GOOD" ? "good" : "avg"}`}>{muscleStatus}</div>
            </div>
            <div className="metric-row">
              <div className="metric-value">
                {effectiveMetrics.muscleMass.toFixed(1)}<span className="metric-unit">kg</span>
              </div>
              <Sparkline data={sparkData('muscleMass')} />
            </div>
            {prev && (
              <div className={`change-indicator change-${effectiveMetrics.muscleMass > prev.muscleMass ? "down" : effectiveMetrics.muscleMass < prev.muscleMass ? "up" : "neutral"}`}>
                {effectiveMetrics.muscleMass > prev.muscleMass ? "▲" : effectiveMetrics.muscleMass < prev.muscleMass ? "▼" : "—"} {Math.abs(effectiveMetrics.muscleMass - prev.muscleMass).toFixed(1)}kg since last scan
              </div>
            )}
            <div className="metric-bar-bg">
              <div className="metric-bar-fill bar-good"
                style={{ width: `${Math.min(100, (effectiveMetrics.muscleMass / 60) * 100)}%` }} />
            </div>
          </div>

          {/* Visceral Fat */}
          <div className="metric-card">
            <div className="metric-header">
              <div className="metric-name">Visceral Fat</div>
              <div className={`metric-status status-${visceralStatus === "GOOD" ? "good" : "warn"}`}>{visceralStatus}</div>
            </div>
            <div className="metric-row">
              <div className="metric-value">
                {effectiveMetrics.visceralFat.toFixed(0)}<span className="metric-unit"> lvl</span>
              </div>
              <Sparkline data={sparkData('visceralFat')} color={visceralStatus === 'GOOD' ? ACCENT : WARN} />
            </div>
            <div className="metric-bar-bg">
              <div className={`metric-bar-fill ${visceralStatus === "GOOD" ? "bar-good" : "bar-warn"}`}
                style={{ width: `${Math.min(100, (effectiveMetrics.visceralFat / 20) * 100)}%` }} />
            </div>
          </div>

          {/* Body Water */}
          <div className="metric-card">
            <div className="metric-header">
              <div className="metric-name">TBW</div>
              <div className={`metric-status status-${waterStatus === "GOOD" ? "good" : "avg"}`}>{waterStatus}</div>
            </div>
            <div className="metric-row">
              <div className="metric-value">
                {effectiveMetrics.bodyWater.toFixed(1)}<span className="metric-unit">%</span>
              </div>
              <Sparkline data={sparkData('bodyWater')} />
            </div>
            <div className="metric-bar-bg">
              <div className="metric-bar-fill bar-avg"
                style={{ width: `${Math.min(100, (effectiveMetrics.bodyWater / 75) * 100)}%` }} />
            </div>
          </div>

          <div className="divider" />
          <div className="section-label">Quick Stats</div>

          <div className="body-comp-grid">
            <div className="mini-stat">
              <div className="mini-stat-value" style={{ color: ACCENT }}>{effectiveMetrics.weight.toFixed(1)}</div>
              <div className="mini-stat-label">Weight kg</div>
            </div>
            <div className="mini-stat">
              <div className="mini-stat-value" style={{ color: ACCENT2 }}>{effectiveMetrics.bmi.toFixed(1)}</div>
              <div className="mini-stat-label">BMI</div>
            </div>
            <div className="mini-stat">
              <div className="mini-stat-value" style={{ color: ACCENT2 }}>{Math.round(effectiveMetrics.bmr)}</div>
              <div className="mini-stat-label">BMR kcal</div>
            </div>
            <div className="mini-stat">
              <div className="mini-stat-value" style={{ color: ACCENT }}>{score}</div>
              <div className="mini-stat-label">Score</div>
            </div>
          </div>

          {/* Fat-Free Mass */}
          <div className="metric-card" style={{ marginTop: 4 }}>
            <div className="metric-name" style={{ marginBottom: 6 }}>Fat-Free Mass</div>
            <div className="metric-value" style={{ fontSize: 20 }}>
              {(effectiveMetrics.weight * (1 - effectiveMetrics.bodyFat / 100)).toFixed(1)}
              <span className="metric-unit">kg</span>
            </div>
            <div style={{ fontSize: 10, color: "var(--muted)", marginTop: 4 }}>
              {(100 - effectiveMetrics.bodyFat).toFixed(1)}% of total body weight
            </div>
          </div>
        </aside>
      </div>
    </>
  )
}

export default App
