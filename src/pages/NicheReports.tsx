import React, { useEffect, useState, useCallback, useRef, useMemo } from 'react'
import { supabase } from '../lib/supabase'
import { useToast } from '../contexts/ToastContext'
import { ChevronDown, X } from 'lucide-react'

// ─── Types ────────────────────────────────────────────────────────────────────

interface DateRange {
  from: string
  to: string
}

interface VolumeMetrics {
  totalTrainees: number
  graduated: number
  completed: number
  active: number
  expelled: number
  blacklisted: number
}

interface FunnelMetrics {
  totalInquiries: number
  joinedTraining: number
  graduationRate: number
  totalLost: number
  sourceBreakdown: { source: string; count: number }[]
}

interface MonthRow {
  month: string
  enrolled: number
  graduated: number
}

interface BadDebtSummary {
  totalOwed: number
  count: number
}

interface CohortInfo {
  id: string
  cohort_number: number
  start_date: string
  end_date: string
  status: string
}

interface TraineeRec {
  id: string
  name: string
  phone: string | null
  status: string
  cohort_id: string | null
}

interface FinalGrade {
  trainee_id: string
  final_score?: number | null
  tier?: string | null
  pillar1_score?: number | null
  pillar2_score?: number | null
  pillar3_score?: number | null
  pillar4_score?: number | null
}

interface DailyAssessmentRec {
  trainee_id: string
  assessment_day: number
  total_score: number | null
}

interface PracticalRec {
  trainee_id: string
  assessment_week: number
  overall_score: number | null
}

interface RankRow {
  trainee: TraineeRec
  grade: FinalGrade | null
  dailyAvg: number | null
  blacklisted: boolean
  rank: number | null
  cohortNumber: number | null
}

interface TrajectoryData {
  daily: DailyAssessmentRec[]
  practicals: PracticalRec[]
  grade: FinalGrade | null
  rank: number | null
  cohortAverage: number | null
  blacklisted: boolean
  cohortTrainees: { id: string; finalScore: number | null }[]
}

interface CohortTransformRow {
  cohortNumber: number
  day1Avg: number | null
  day3Avg: number | null
  day5Avg: number | null
  day10Avg: number | null
  finalGradeAvg: number | null
  strongestPillar: number | null
  finalGradeRank: number | null   // rank among cohorts by finalGradeAvg
  totalRankedCohorts: number      // how many cohorts have a finalGradeAvg
}

// ─── Pillar definitions (all graded trainees are house_manager) ───────────────

export const PILLARS = [
  { key: 'pillar1', label: 'Professional Conduct',    short: 'Prof. Conduct'  },
  { key: 'pillar2', label: 'Housekeeping & Systems',  short: 'Housekeeping'   },
  { key: 'pillar3', label: 'Cooking & Kitchen',       short: 'Cooking'        },
  { key: 'pillar4', label: 'Childcare Literacy',      short: 'Childcare'      },
] as const

// ─── Helpers ──────────────────────────────────────────────────────────────────

export const getRomanNumeral = (num: number) => {
  const vals = [1000, 900, 500, 400, 100, 90, 50, 40, 10, 9, 5, 4, 1]
  const syms = ['M', 'CM', 'D', 'CD', 'C', 'XC', 'L', 'XL', 'X', 'IX', 'V', 'IV', 'I']
  let r = ''
  for (let i = 0; i < vals.length; i++) while (num >= vals[i]) { r += syms[i]; num -= vals[i] }
  return r
}

const pct = (num: number, den: number) =>
  den > 0 ? Math.round((num / den) * 100) : 0

const normalizePhone = (p: string | null | undefined) =>
  p ? String(p).replace(/\D/g, '').slice(-9) : ''

// Convert a pillar raw score (out of 25) to a percentage. If the value is
// already on a 0–100 scale, use it directly.
const pillarToPct = (score: number | null | undefined) => {
  if (score === null || score === undefined) return null
  if (score <= 25) return Math.round((score / 25) * 100)
  return Math.round(Math.min(100, score))
}

const tierColor = (tier: string | null | undefined) => {
  switch (tier) {
    case 'MASTER': return 'bg-purple-100 text-purple-700'
    case 'DISTINGUISHED': return 'bg-blue-100 text-blue-700'
    case 'EXCEPTIONAL': return 'bg-green-100 text-green-700'
    case 'EXCELLENT': return 'bg-emerald-100 text-emerald-700'
    default: return 'bg-gray-100 text-gray-600'
  }
}

const avg = (nums: (number | null)[]) => {
  const valid = nums.filter((n): n is number => n !== null)
  return valid.length > 0 ? valid.reduce((s, v) => s + v, 0) / valid.length : null
}

// ─── Main Data Hook ───────────────────────────────────────────────────────────

function useNicheReportsData(dateRange: DateRange) {
  const [loading, setLoading] = useState(true)
  const [volume, setVolume] = useState<VolumeMetrics | null>(null)
  const [funnel, setFunnel] = useState<FunnelMetrics | null>(null)
  const [monthRows, setMonthRows] = useState<MonthRow[]>([])
  const [badDebt, setBadDebt] = useState<BadDebtSummary | null>(null)
  const [cohorts, setCohorts] = useState<CohortInfo[]>([])
  const [blacklistedPhones, setBlacklistedPhones] = useState<Set<string>>(new Set())
  const [allDailies, setAllDailies] = useState<DailyAssessmentRec[]>([])
  const { showToast } = useToast()

  const load = useCallback(async () => {
    setLoading(true)
    try {
      // ── Cohorts ──
      const { data: cohortsData } = await supabase
        .from('niche_cohorts')
        .select('id, cohort_number, start_date, end_date, status')
        .order('cohort_number')
      setCohorts((cohortsData || []) as CohortInfo[])

      // ── Trainees ──
      const { data: trainees } = await supabase
        .from('niche_training')
        .select('id, name, phone, status, cohort_id, date_started, created_at')

      const filteredTrainees = (trainees || []).filter((t: any) => {
        if (!dateRange.from && !dateRange.to) return true
        const traineeDate = t.date_started || t.created_at?.split('T')[0]
        if (!traineeDate) return false
        if (dateRange.from && traineeDate < dateRange.from) return false
        if (dateRange.to && traineeDate > dateRange.to) return false
        return true
      })

      // ── Blacklisted phones (fetch once into a Set) ──
      const { data: blacklistedCandidates } = await supabase
        .from('niche_candidates')
        .select('phone')
        .eq('status', 'BLACKLISTED')
      const blacklistSet = new Set<string>()
      ;(blacklistedCandidates || []).forEach((c: any) => {
        const norm = normalizePhone(c.phone)
        if (norm) blacklistSet.add(norm)
      })
      setBlacklistedPhones(blacklistSet)

      // ── Bad debt ──
      const { data: badDebtRows } = await supabase
        .from('bad_debt_contacts')
        .select('total_fee, amount_paid')
      let totalOwed = 0
      let bdCount = 0
      ;(badDebtRows || []).forEach((r: any) => {
        const owed = Math.max(0, (r.total_fee || 0) - (r.amount_paid || 0))
        if (owed > 0) { totalOwed += owed; bdCount++ }
      })
      setBadDebt({ totalOwed, count: bdCount })

      // ── Niche candidates (funnel) ──
      // Fetch all, filter client-side so null inquiry_dates fall back to created_at
      const { data: nicheCandidatesRaw } = await supabase
        .from('niche_candidates')
        .select('id, status, inquiry_date, source, role, phone, created_at')

      const { data: mainCandidatesRaw } = await supabase
        .from('candidates')
        .select('id, status, inquiry_date, source, role, phone, created_at')
        .not('status', 'is', null)

      const filterByDate = (rows: any[]) => {
        if (!dateRange.from && !dateRange.to) return rows
        return rows.filter((c: any) => {
          const d = c.inquiry_date || c.created_at?.split('T')[0]
          if (!d) return false
          if (dateRange.from && d < dateRange.from) return false
          if (dateRange.to && d > dateRange.to) return false
          return true
        })
      }

      const nicheCandidates = filterByDate(nicheCandidatesRaw || [])
      const mainCandidates = filterByDate(mainCandidatesRaw || [])

      // ── Volume ──
      const graduated = filteredTrainees.filter((t: any) => t.status === 'Graduated').length
      const completed = filteredTrainees.filter((t: any) => t.status === 'Completed').length
      const active = filteredTrainees.filter((t: any) => t.status === 'Active').length
      const expelled = filteredTrainees.filter((t: any) => t.status === 'Expelled').length

      setVolume({
        totalTrainees: filteredTrainees.length,
        graduated,
        completed,
        active,
        expelled,
        blacklisted: blacklistSet.size
      })

      // ── Funnel ──
      const allNiche = nicheCandidates || []
      const allMain = mainCandidates || []
      const combinedIds = new Set<string>()
      const combinedPhone = new Set<string>()
      const combined: any[] = []
      ;[...allNiche, ...allMain].forEach(c => {
        if (c.id && !combinedIds.has(c.id)) {
          combinedIds.add(c.id)
          combined.push(c)
          const norm = normalizePhone(c.phone)
          if (norm) combinedPhone.add(norm)
        }
      })
      filteredTrainees.forEach((t: any) => {
        if (t.candidate_id && combinedIds.has(t.candidate_id)) return
        const norm = normalizePhone(t.phone)
        if (norm && combinedPhone.has(norm)) return
        combined.push({ id: t.id, status: t.status, phone: t.phone })
        combinedIds.add(t.id)
        if (norm) combinedPhone.add(norm)
      })

      const totalInquiries = combined.length
      const totalLost = combined.filter(c => c.status && c.status.toLowerCase().includes('lost')).length

      const EXCLUDED_SOURCES = ['NICHE Training', 'Staff Management', 'niche training', 'staff management']
      const sourceMap: Record<string, number> = {}
      ;[...allNiche, ...allMain].forEach(c => {
        const source = c.source || 'Unknown'
        if (EXCLUDED_SOURCES.some(ex => ex.toLowerCase() === source.toLowerCase())) return
        sourceMap[source] = (sourceMap[source] || 0) + 1
      })
      const sourceBreakdown = Object.entries(sourceMap)
        .map(([source, count]) => ({ source, count }))
        .sort((a, b) => b.count - a.count)

      setFunnel({
        totalInquiries,
        joinedTraining: filteredTrainees.length,
        graduationRate: pct(graduated + completed, filteredTrainees.length),
        totalLost,
        sourceBreakdown
      })

      // ── Month rows ──
      const monthMap: Record<string, MonthRow> = {}
      filteredTrainees.forEach((t: any) => {
        const d = t.date_started || t.created_at
        if (!d) return
        const key = d.substring(0, 7)
        if (!monthMap[key]) monthMap[key] = { month: key, enrolled: 0, graduated: 0 }
        monthMap[key].enrolled++
        if (t.status === 'Graduated' || t.status === 'Completed') monthMap[key].graduated++
      })
      setMonthRows(Object.values(monthMap).sort((a, b) => a.month.localeCompare(b.month)))

      // ── All daily assessments (for Cohort Transformation) ──
      const { data: dailiesData } = await supabase
        .from('niche_progress_assessments')
        .select('trainee_id, assessment_day, total_score')
      setAllDailies((dailiesData || []) as DailyAssessmentRec[])

    } catch (err) {
      console.error(err)
      showToast('Failed to load report data', 'error')
    } finally {
      setLoading(false)
    }
  }, [dateRange.from, dateRange.to])

  useEffect(() => { load() }, [load])

  return { loading, volume, funnel, monthRows, badDebt, cohorts, blacklistedPhones, allDailies, reload: load }
}

// ─── Global Ranking Hook (all cohorts, Graduated + Graded) ────────────────────

function useAllRanking(blacklistedPhones: Set<string>) {
  const [rows, setRows] = useState<RankRow[]>([])
  const [loading, setLoading] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      // All Graduated trainees across all cohorts
      const { data: trainees } = await supabase
        .from('niche_training')
        .select('id, name, phone, status, cohort_id')
        .eq('status', 'Graduated')
      const list = (trainees || []) as TraineeRec[]
      const ids = list.map(t => t.id)

      if (ids.length === 0) { setRows([]); return }

      // Final grades (inner join — only trainees WITH a trainee_grades row)
      const { data: grades } = await supabase
        .from('trainee_grades')
        .select('trainee_id, final_score, tier, pillar1_score, pillar2_score, pillar3_score, pillar4_score')
        .in('trainee_id', ids)
      const gradeMap = new Map<string, FinalGrade>()
      ;(grades || []).forEach((g: FinalGrade) => gradeMap.set(g.trainee_id, g))

      // Cohort info for cohort labels
      const { data: cohortData } = await supabase
        .from('niche_cohorts')
        .select('id, cohort_number')
      const cohortMap = new Map<string, number>()
      ;(cohortData || []).forEach((c: any) => cohortMap.set(c.id, c.cohort_number))

      // Keep only Graduated AND graded (with a non-null final score)
      const ranked: RankRow[] = list
        .filter(t => {
          const g = gradeMap.get(t.id)
          return g && g.final_score !== null && g.final_score !== undefined
        })
        .map(t => ({
          trainee: t,
          grade: gradeMap.get(t.id) || null,
          dailyAvg: null,
          blacklisted: blacklistSetHas(blacklistedPhones, t.phone),
          rank: null,
          cohortNumber: t.cohort_id ? (cohortMap.get(t.cohort_id) ?? null) : null
        }))
        .sort((a, b) => (b.grade!.final_score as number) - (a.grade!.final_score as number))

      // Global ranks: rank 1 is the best across ALL cohorts
      ranked.forEach((r, i) => { r.rank = i + 1 })

      setRows(ranked)
    } catch (err) {
      console.error(err)
      setRows([])
    } finally {
      setLoading(false)
    }
  }, [blacklistedPhones])

  useEffect(() => { load() }, [load])

  return { rows, loading }
}

const blacklistSetHas = (set: Set<string>, phone: string | null | undefined) => {
  const norm = normalizePhone(phone)
  return norm ? set.has(norm) : false
}

// ─── Trajectory Modal ──────────────────────────────────────────────────────────

function TrajectoryModal({ trainee, rankRows, blacklistedPhones, onClose }: {
  trainee: TraineeRec
  rankRows: RankRow[]
  blacklistedPhones: Set<string>
  onClose: () => void
}) {
  const [data, setData] = useState<TrajectoryData | null>(null)
  const [loading, setLoading] = useState(true)
  const { showToast } = useToast()

  useEffect(() => {
    let cancelled = false
    const fetchAll = async () => {
      setLoading(true)
      try {
        const [dailyRes, practicalRes, gradeRes] = await Promise.all([
          supabase
            .from('niche_progress_assessments')
            .select('trainee_id, assessment_day, total_score')
            .eq('trainee_id', trainee.id)
            .order('assessment_day'),
          supabase
            .from('niche_practical_assessments')
            .select('trainee_id, assessment_week, overall_score')
            .eq('trainee_id', trainee.id)
            .order('assessment_week'),
          supabase
            .from('trainee_grades')
            .select('trainee_id, final_score, tier, pillar1_score, pillar2_score, pillar3_score, pillar4_score')
            .eq('trainee_id', trainee.id)
            .limit(1)
        ])

        if (cancelled) return

        const daily = (dailyRes.data || []) as DailyAssessmentRec[]
        const practicals = (practicalRes.data || []) as PracticalRec[]
        const grade = (Array.isArray(gradeRes.data) ? gradeRes.data[0] : gradeRes.data) as FinalGrade | null

        // Rank within cohort
        const myScore = grade?.final_score ?? null
        const others = rankRows.map(r => r.grade?.final_score ?? null)
        const rank = myScore !== null
          ? others.filter(s => s !== null && s > myScore).length + 1
          : null

        const gradedScores = others.filter((s): s is number => s !== null)
        const cohortAverage = gradedScores.length > 0
          ? gradedScores.reduce((s, v) => s + v, 0) / gradedScores.length
          : null

        setData({
          daily,
          practicals,
          grade,
          rank,
          cohortAverage,
          blacklisted: blacklistSetHas(blacklistedPhones, trainee.phone),
          cohortTrainees: rankRows.map(r => ({ id: r.trainee.id, finalScore: r.grade?.final_score ?? null }))
        })
      } catch (err) {
        console.error(err)
        showToast('Failed to load trajectory data', 'error')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    fetchAll()
    return () => { cancelled = true }
  }, [trainee.id])

  // Escape closes modal
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const dailyTrend = useMemo(() => {
    if (!data || data.daily.length < 2) return null
    const first = data.daily[0].total_score
    const last = data.daily[data.daily.length - 1].total_score
    if (first === null || last === null) return null
    if (last > first) return { dir: 'up' as const, text: 'Improving ↑' }
    if (last < first) return { dir: 'down' as const, text: 'Declining ↓' }
    return { dir: 'flat' as const, text: 'Steady →' }
  }, [data])

  const whyThisRank = useMemo(() => {
    if (!data) return []
    const notes: string[] = []
    const g = data.grade
    if (g) {
      // Highest / lowest pillar
      const pillars = [
        { n: 1, s: g.pillar1_score }, { n: 2, s: g.pillar2_score },
        { n: 3, s: g.pillar3_score }, { n: 4, s: g.pillar4_score }
      ].filter(p => p.s !== null && p.s !== undefined) as { n: number; s: number }[]
      if (pillars.length > 0) {
        const hi = pillars.reduce((a, b) => (b.s > a.s ? b : a))
        const lo = pillars.reduce((a, b) => (b.s < a.s ? b : a))
        notes.push(`Strongest pillar: ${PILLARS[hi.n - 1].short} (${pillarToPct(hi.s)}%). Weakest pillar: ${PILLARS[lo.n - 1].short} (${pillarToPct(lo.s)}%).`)
      }
      if (data.cohortAverage !== null && g.final_score != null) {
        const diff = g.final_score - data.cohortAverage
        if (Math.abs(diff) < 0.5) {
          notes.push(`Final score ${g.final_score.toFixed(1)} is in line with the overall average (${data.cohortAverage.toFixed(1)}).`)
        } else if (diff > 0) {
          notes.push(`Final score ${g.final_score.toFixed(1)} is ${diff.toFixed(1)} points above the overall average (${data.cohortAverage.toFixed(1)}).`)
        } else {
          notes.push(`Final score ${g.final_score.toFixed(1)} is ${Math.abs(diff).toFixed(1)} points below the overall average (${data.cohortAverage.toFixed(1)}).`)
        }
      }
    } else {
      notes.push('No final grading recorded yet — trainee is unranked ("Not Graded").')
    }
    if (data.blacklisted) {
      notes.push('Graduated but later blacklisted — grade stands as historical record.')
    }
    if (dailyTrend) {
      if (dailyTrend.dir === 'up') notes.push('Daily progress trend shows improvement over the training period.')
      else if (dailyTrend.dir === 'down') notes.push('Daily progress trend shows decline over the training period.')
    }
    return notes
  }, [data, dailyTrend])

  const week1 = data?.practicals.find(p => p.assessment_week === 1)?.overall_score ?? null
  const week2 = data?.practicals.find(p => p.assessment_week === 2)?.overall_score ?? null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50" onClick={onClose}>
      <div
        className="bg-white rounded-xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold text-gray-900">{trainee.name}</h3>
            <p className="text-xs text-gray-500">
              Training trajectory{data?.rank ? ` — Global Rank #${data.rank}` : ''}
              {trainee.phone ? ` · ${trainee.phone}` : ''}
            </p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5">
          {loading && <div className="text-center py-10 text-sm text-gray-400">Loading…</div>}

          {!loading && data && (
            <div className="space-y-5">

              {/* Row 1: Daily + Practicals side by side */}
              <div className="grid grid-cols-2 gap-4">
                {/* Daily Progress */}
                <div className="bg-gray-50 rounded-lg p-3">
                  <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Daily Progress</div>
                  {data.daily.length === 0 ? (
                    <p className="text-xs text-gray-400">No data</p>
                  ) : (
                    <div className="grid grid-cols-2 gap-1.5">
                      {data.daily.map((d, i) => (
                        <div key={i} className="bg-white border border-gray-200 rounded px-2 py-1.5 text-center">
                          <div className="text-[9px] text-gray-400">Day {d.assessment_day}</div>
                          <div className="text-sm font-bold text-gray-900">{d.total_score !== null ? `${d.total_score.toFixed(1)}/5` : '—'}</div>
                        </div>
                      ))}
                    </div>
                  )}
                  {dailyTrend && (
                    <div className={`text-xs font-semibold mt-2 ${dailyTrend.dir === 'up' ? 'text-green-700' : dailyTrend.dir === 'down' ? 'text-red-600' : 'text-gray-500'}`}>
                      {dailyTrend.text}
                    </div>
                  )}
                </div>

                {/* Practicals + Final Score */}
                <div className="space-y-2">
                  <div className="bg-gray-50 rounded-lg p-3">
                    <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Practicals</div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="text-center">
                        <div className="text-[9px] text-gray-400">Week 1</div>
                        <div className="text-sm font-bold text-gray-900">{week1 !== null ? `${week1}/5` : '—'}</div>
                      </div>
                      <div className="text-center">
                        <div className="text-[9px] text-gray-400">Week 2</div>
                        <div className="text-sm font-bold text-gray-900">{week2 !== null ? `${week2}/5` : '—'}</div>
                      </div>
                    </div>
                  </div>
                  {data.grade && (
                    <div className="bg-gray-50 rounded-lg p-3">
                      <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Final Grade</div>
                      <div className="flex items-center gap-3">
                        <div className="text-2xl font-bold text-gray-900">{data.grade.final_score?.toFixed(1)}</div>
                        {data.grade.tier && (
                          <span className={`text-xs px-2 py-0.5 rounded-full font-bold ${tierColor(data.grade.tier)}`}>{data.grade.tier}</span>
                        )}
                        {data.rank && <span className="text-xs text-gray-500">#{data.rank} globally</span>}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Row 2: Pillar scores */}
              {data.grade && (
                <div className="grid grid-cols-4 gap-2">
                  {[
                    { n: 1, s: data.grade.pillar1_score },
                    { n: 2, s: data.grade.pillar2_score },
                    { n: 3, s: data.grade.pillar3_score },
                    { n: 4, s: data.grade.pillar4_score },
                  ].map(p => (
                    <div key={p.n} className="bg-gray-50 border border-gray-200 rounded p-2 text-center">
                      <div className="text-[9px] text-gray-400 mb-0.5">{PILLARS[p.n - 1].short}</div>
                      <div className="text-sm font-bold text-gray-900">{pillarToPct(p.s as number | null) !== null ? `${pillarToPct(p.s as number | null)}%` : '—'}</div>
                    </div>
                  ))}
                </div>
              )}

              {/* Row 3: Key notes */}
              <div className="bg-white border border-gray-100 rounded-lg p-3">
                <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Summary</div>
                <ul className="space-y-1">
                  {whyThisRank.map((note, i) => (
                    <li key={i} className="text-xs text-gray-700 flex gap-2">
                      <span className="text-gray-300 shrink-0">•</span>
                      <span>{note}</span>
                    </li>
                  ))}
                </ul>
                {data.blacklisted && (
                  <div className="mt-2 inline-block text-xs bg-red-100 text-red-700 px-2 py-0.5 rounded-full font-medium">
                    Graduated but later blacklisted
                  </div>
                )}
              </div>

            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ─── Small UI pieces ──────────────────────────────────────────────────────────

function MiniCard({ label, value, valueClass = 'text-gray-900', sub }: {
  label: string; value: string | number; valueClass?: string; sub?: React.ReactNode
}) {
  return (
    <div className="bg-white border border-gray-200 rounded p-3">
      <div className="text-xs text-gray-500">{label}</div>
      <div className={`text-xl font-bold mt-0.5 ${valueClass}`}>{value}</div>
      {sub}
    </div>
  )
}

function SectionHeader({ title }: { title: string }) {
  return (
    <div className="border-b border-gray-300 pb-2 mb-4">
      <h2 className="text-sm font-bold text-gray-700 uppercase tracking-widest">{title}</h2>
    </div>
  )
}

// ─── Month Selector ───────────────────────────────────────────────────────────

type PeriodOption = { label: string; from: string; to: string }

function buildPeriodOptions(monthRows: MonthRow[]): PeriodOption[] {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')

  const last3From = new Date(now.getFullYear(), now.getMonth() - 2, 1)
  const last6From = new Date(now.getFullYear(), now.getMonth() - 5, 1)
  const todayStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
  const last3Str = `${last3From.getFullYear()}-${pad(last3From.getMonth() + 1)}-01`
  const last6Str = `${last6From.getFullYear()}-${pad(last6From.getMonth() + 1)}-01`

  const fixed: PeriodOption[] = [
    { label: 'All Time', from: '', to: '' },
    { label: 'Last 3 Months', from: last3Str, to: todayStr },
    { label: 'Last 6 Months', from: last6Str, to: todayStr },
  ]

  const individualMonths: PeriodOption[] = [...monthRows]
    .sort((a, b) => b.month.localeCompare(a.month))
    .map(m => {
      const d = new Date(m.month + '-01')
      const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
      return {
        label: d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }),
        from: m.month + '-01',
        to: `${m.month}-${pad(lastDay)}`
      }
    })

  return [...fixed, ...individualMonths]
}

// ─── Main Component ───────────────────────────────────────────────────────────

export function NicheReports() {
  const [dateRange, setDateRange] = useState<DateRange>({ from: '', to: '' })
  const [selectedPeriodLabel, setSelectedPeriodLabel] = useState('All Time')
  const [defaultApplied, setDefaultApplied] = useState(false)
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const [rankCohortFilter, setRankCohortFilter] = useState<string>('')
  const [rankSearch, setRankSearch] = useState('')
  const [trajectoryTrainee, setTrajectoryTrainee] = useState<TraineeRec | null>(null)
  const [showAllRanksModal, setShowAllRanksModal] = useState(false)
  const [showAllCohortsModal, setShowAllCohortsModal] = useState(false)

  const dropdownRef = useRef<HTMLDivElement>(null)

  const { loading, volume, funnel, monthRows, badDebt, cohorts, blacklistedPhones, allDailies } =
    useNicheReportsData(dateRange)

  const { rows: rankRows, loading: rankLoading } =
    useAllRanking(blacklistedPhones)

  const periodOptions = buildPeriodOptions(monthRows)

  // Once monthRows loads, default to the most recent month that has data
  useEffect(() => {
    if (defaultApplied || monthRows.length === 0) return
    const pad = (n: number) => String(n).padStart(2, '0')
    const latest = [...monthRows].sort((a, b) => b.month.localeCompare(a.month))[0]
    const d = new Date(latest.month + '-01')
    const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
    const label = d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
    setSelectedPeriodLabel(label)
    setDateRange({ from: latest.month + '-01', to: `${latest.month}-${pad(lastDay)}` })
    setDefaultApplied(true)
  }, [monthRows, defaultApplied])

  const handlePeriodSelect = (opt: PeriodOption) => {
    setSelectedPeriodLabel(opt.label)
    setDateRange({ from: opt.from, to: opt.to })
    setDropdownOpen(false)
  }

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  // Secondary filters: cohort (keeps GLOBAL rank numbers) + name search
  const filteredRankRows = useMemo(() => {
    const q = rankSearch.trim().toLowerCase()
    return rankRows.filter(r => {
      if (rankCohortFilter) {
        const traineeCohortId = r.trainee.cohort_id
        if (traineeCohortId !== rankCohortFilter) return false
      }
      if (q && !r.trainee.name.toLowerCase().includes(q)) return false
      return true
    })
  }, [rankRows, rankCohortFilter, rankSearch])

  const displayedRows = filteredRankRows.slice(0, 5)

  // ── Cohort Transformation data ──
  // Build a map: cohortId → traineeIds (from rankRows, all graded/graduated)
  // ── Cohort Transformation data ──
  // Build traineeId → cohortNumber from ALL trainees (graded or not)
  // so that daily assessment scores aren't dropped for ungraded trainees.
  const [allTraineesCohortMap, setAllTraineesCohortMap] = useState<Map<string, number>>(new Map())

  useEffect(() => {
    supabase
      .from('niche_training')
      .select('id, cohort_id, niche_cohorts!cohort_id(cohort_number)')
      .then(({ data }) => {
        const map = new Map<string, number>()
        ;(data || []).forEach((t: any) => {
          const cn = t.niche_cohorts?.cohort_number
          if (cn !== null && cn !== undefined) map.set(t.id, cn)
        })
        setAllTraineesCohortMap(map)
      })
  }, [])

  const cohortTransformRows = useMemo((): CohortTransformRow[] => {
    // Group rankRows by cohortNumber (for final grade averages)
    const byNumber = new Map<number, RankRow[]>()
    rankRows.forEach(r => {
      if (r.cohortNumber === null) return
      const existing = byNumber.get(r.cohortNumber) || []
      existing.push(r)
      byNumber.set(r.cohortNumber, existing)
    })

    // Group dailies by cohortNumber using the full trainee map (all trainees, not just graded)
    const dailyByCohort = new Map<number, Map<number, number[]>>()
    allDailies.forEach(d => {
      const cn = allTraineesCohortMap.get(d.trainee_id)
      if (cn === undefined) return
      if (!dailyByCohort.has(cn)) dailyByCohort.set(cn, new Map())
      const dayMap = dailyByCohort.get(cn)!
      const existing = dayMap.get(d.assessment_day) || []
      if (d.total_score !== null) existing.push(d.total_score)
      dayMap.set(d.assessment_day, existing)
    })

    // Collect all cohort numbers that appear in either daily data or ranked rows
    const allCohortNumbers = new Set<number>([
      ...Array.from(byNumber.keys()),
      ...Array.from(dailyByCohort.keys()),
    ])

    const avgNums = (vals: number[]): number | null =>
      vals.length > 0 ? vals.reduce((s, v) => s + v, 0) / vals.length : null

    const rows: CohortTransformRow[] = []
    allCohortNumbers.forEach(cohortNumber => {
      const cohortRows = byNumber.get(cohortNumber) || []
      const dayMap = dailyByCohort.get(cohortNumber)

      const finalScores = cohortRows
        .map(r => r.grade?.final_score)
        .filter((s): s is number => s !== null && s !== undefined)

      const avgP1 = avg(cohortRows.map(r => pillarToPct(r.grade?.pillar1_score)))
      const avgP2 = avg(cohortRows.map(r => pillarToPct(r.grade?.pillar2_score)))
      const avgP3 = avg(cohortRows.map(r => pillarToPct(r.grade?.pillar3_score)))
      const avgP4 = avg(cohortRows.map(r => pillarToPct(r.grade?.pillar4_score)))
      const pillarAvgs = [
        { n: 1, v: avgP1 }, { n: 2, v: avgP2 }, { n: 3, v: avgP3 }, { n: 4, v: avgP4 }
      ].filter((p): p is { n: number; v: number } => p.v !== null)
      const strongestPillar = pillarAvgs.length > 0
        ? pillarAvgs.reduce((a, b) => b.v > a.v ? b : a).n
        : null

      rows.push({
        cohortNumber,
        day1Avg: dayMap ? avgNums(dayMap.get(1) || []) : null,
        day3Avg: dayMap ? avgNums(dayMap.get(3) || []) : null,
        day5Avg: dayMap ? avgNums(dayMap.get(5) || []) : null,
        day10Avg: dayMap ? avgNums(dayMap.get(10) || []) : null,
        finalGradeAvg: avgNums(finalScores),
        strongestPillar,
        finalGradeRank: null,
        totalRankedCohorts: 0,
      })
    })

    const sorted = rows.sort((a, b) => a.cohortNumber - b.cohortNumber)

    // Rank cohorts by finalGradeAvg (1 = best)
    const withGrade = sorted.filter(r => r.finalGradeAvg !== null)
      .sort((a, b) => (b.finalGradeAvg as number) - (a.finalGradeAvg as number))
    const total = withGrade.length
    withGrade.forEach((r, i) => { r.finalGradeRank = i + 1; r.totalRankedCohorts = total })

    return sorted
  }, [rankRows, allDailies, allTraineesCohortMap])

  const displayedCohortRows = cohortTransformRows.slice(-5)

  // ── Blacklist Analysis ──
  const blacklistRows = useMemo(
    () => rankRows.filter(r => r.blacklisted && r.rank !== null),
    [rankRows]
  )
  const top10BL = blacklistRows.filter(r => r.rank! <= 10).length
  const top50BL = blacklistRows.filter(r => r.rank! <= 50).length
  const top100BL = blacklistRows.filter(r => r.rank! <= 100).length

  return (
    <>
      {/* Print styles */}
      <style>{`
        @media print {
          body * { visibility: hidden; }
          .niche-report-printable, .niche-report-printable * { visibility: visible; }
          .niche-report-printable { position: absolute; left: 0; top: 0; width: 210mm; padding: 10mm; box-sizing: border-box; }
          .no-print { display: none !important; }
          .niche-report-modal { display: none !important; }
        }
        @page { size: A4 portrait; margin: 0; }
      `}</style>

    <div className="p-6 max-w-[210mm] mx-auto niche-report-printable">
      {/* Header */}
      <div className="flex items-start justify-between mb-6 flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">NICHE Reports</h1>
          <p className="text-sm text-gray-500">Live analytics for NICHE training programme</p>
        </div>

        <div className="flex items-center gap-2 no-print">
          {/* Print button */}
          <button
            onClick={() => window.print()}
            className="flex items-center gap-2 px-4 py-2 bg-gray-800 text-white rounded-lg hover:bg-gray-700 transition-colors text-sm font-medium"
          >
            Export A4
          </button>

        {/* Period Dropdown */}
        <div className="relative" ref={dropdownRef}>
          <button
            onClick={() => setDropdownOpen(!dropdownOpen)}
            className="flex items-center gap-2 px-4 py-2 bg-white border border-gray-300 rounded-lg hover:border-nestalk-primary transition-colors text-sm font-medium text-gray-700"
          >
            <span>{selectedPeriodLabel}</span>
            <ChevronDown className={`w-4 h-4 transition-transform ${dropdownOpen ? 'rotate-180' : ''}`} />
          </button>

          {dropdownOpen && (
            <div className="absolute right-0 mt-2 w-56 bg-white border border-gray-200 rounded-lg shadow-lg z-50 max-h-96 overflow-y-auto">
              <div className="py-1">
                {periodOptions.map((opt, i) => (
                  <React.Fragment key={opt.label}>
                    {i === 3 && <div className="border-t border-gray-100 my-1" />}
                    <button
                      onClick={() => handlePeriodSelect(opt)}
                      className={`w-full text-left px-4 py-2 text-sm transition-colors ${
                        selectedPeriodLabel === opt.label
                          ? 'bg-nestalk-primary/10 text-nestalk-primary font-semibold'
                          : 'text-gray-700 hover:bg-gray-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  </React.Fragment>
                ))}
              </div>
            </div>
          )}
        </div>
        </div> {/* end no-print flex wrapper */}
      </div>

      {/* Loading */}
      {loading && (
        <div className="animate-pulse space-y-6">
          <div className="grid grid-cols-6 gap-3">
            {[...Array(6)].map((_, i) => <div key={i} className="h-20 bg-gray-200 rounded-lg" />)}
          </div>
          <div className="h-48 bg-gray-200 rounded-lg" />
        </div>
      )}

      {!loading && volume && funnel && (
        <div className="space-y-8">

          {/* ── SECTION 1: OVERVIEW CARDS ── */}
          <section>
            <SectionHeader title="Overview" />
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 mb-6">
              <MiniCard label="Total Trainees" value={volume.totalTrainees} />
              <MiniCard
                label="Graduated"
                value={volume.graduated}
                valueClass="text-emerald-700"
                sub={<p className="text-xs text-gray-400 mt-0.5">Excl. Karen Cohort</p>}
              />
              <MiniCard label="Active" value={volume.active} valueClass="text-blue-700" />
              <MiniCard label="Blacklist" value={volume.blacklisted} valueClass="text-red-600" />
              <MiniCard label="Completed" value={volume.completed} valueClass="text-purple-700" />
              <MiniCard
                label="Total Lost"
                value={funnel.totalLost}
                valueClass="text-red-600"
                sub={<p className="text-xs text-gray-400 mt-0.5">{pct(funnel.totalLost, funnel.totalInquiries)}% of inquiries</p>}
              />
              <MiniCard
                label="Bad Debt Outstanding (KES)"
                value={badDebt ? `KES ${badDebt.totalOwed.toLocaleString()}` : '—'}
                valueClass="text-red-600"
              />
              <MiniCard
                label="Bad Debt Contacts"
                value={badDebt ? badDebt.count : '—'}
                valueClass="text-red-600"
              />
            </div>
          </section>

          {/* ── SECTION 2: FUNNEL (all MiniCards in a grid) ── */}
          <section>
            <SectionHeader title="Funnel" />
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
              <MiniCard label="Total Inquiries" value={funnel.totalInquiries} />
              <MiniCard label="Joined Training" value={funnel.joinedTraining} valueClass="text-blue-700" />
              <MiniCard label="Graduation Rate" value={`${funnel.graduationRate}%`} valueClass="text-emerald-700" />
              {/* Source breakdown — one compact tile */}
              <div className="bg-white border border-gray-200 rounded p-3 col-span-1 sm:col-span-1">
                <div className="text-xs text-gray-500 mb-1.5">Lead Sources</div>
                <div className="space-y-0.5">
                  {funnel.sourceBreakdown.map((s, i) => (
                    <div key={i} className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-gray-600 truncate">{s.source}</span>
                      <span className="text-[11px] font-bold text-gray-900 shrink-0">{s.count}</span>
                    </div>
                  ))}
                  {funnel.sourceBreakdown.length === 0 && (
                    <span className="text-xs text-gray-400">No data</span>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* ── SECTION 3: COHORT TRANSFORMATION ── */}
          <section>
            <div className="border-b border-gray-300 pb-2 mb-4 flex items-center justify-between">
              <h2 className="text-sm font-bold text-gray-700 uppercase tracking-widest">Cohort Transformation</h2>
              <details className="relative group">
                <summary className="cursor-pointer text-xs text-gray-400 hover:text-gray-600 list-none select-none flex items-center gap-1">
                  <span className="w-4 h-4 rounded-full border border-gray-400 inline-flex items-center justify-center text-[10px] font-bold">?</span>
                  How to read this
                </summary>
                <div className="absolute right-0 top-6 z-30 w-80 bg-white border border-gray-200 rounded-xl shadow-xl p-4 text-xs text-gray-700 space-y-2">
                  <p className="font-semibold text-gray-900 text-sm">What this table shows</p>
                  <p>Each row is one cohort of trainees. The columns track where the cohort started, how they were officially graded, and how they compare to every other cohort.</p>
                  <div className="space-y-1.5 pt-1">
                    <div><span className="font-semibold">Day 1 Avg</span> The cohort's average score on their very first assessment. This is their baseline, how they walked in on day one before any training took effect.</div>
                    <div><span className="font-semibold">Change</span> The % difference between Day 1 and the Final Grade. A <span className="text-emerald-600 font-semibold">+24%</span> means the cohort's official grade was 24% higher than where they started. This is the clearest measure of how much training moved them.</div>
                    <div><span className="font-semibold">Final Grade Avg</span> The cohort's average score from the formal grading after training. Weighted across all 4 pillars and scored out of 100.</div>
                    <div><span className="font-semibold">Cohort Rank</span> Where this cohort sits among all cohorts that have been fully graded, ranked by Final Grade Avg. Rank 1 is the strongest cohort overall.</div>
                    <div><span className="font-semibold">Strongest Pillar</span> The pillar where this cohort scored highest on average in their final grades.</div>
                  </div>
                  <p className="text-gray-400 pt-1">Day 1 scores are out of 5. Final Grade is out of 100, so the Change % is a relative comparison within each scale, not a direct subtraction.</p>
                </div>
              </details>
            </div>
            <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
              {cohortTransformRows.length === 0 ? (
                <p className="text-sm text-gray-400 text-center py-8">No cohort data available.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50 border-b border-gray-200">
                      <tr>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600">Cohort</th>
                        <th className="text-center px-3 py-3 text-xs font-semibold text-gray-600">Day 1 Avg</th>
                        <th className="text-center px-3 py-3 text-xs font-semibold text-gray-600">Change</th>
                        <th className="text-center px-3 py-3 text-xs font-semibold text-gray-600">Final Grade Avg</th>
                        <th className="text-center px-3 py-3 text-xs font-semibold text-gray-600">Cohort Rank</th>
                        <th className="text-center px-3 py-3 text-xs font-semibold text-gray-600">Strongest Pillar</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {displayedCohortRows.map(row => {
                        const d1 = row.day1Avg
                        const fg = row.finalGradeAvg

                        // % change: Day 1 (out of 5, convert to %) vs Final Grade (out of 100)
                        let changeBadge: React.ReactNode = <span className="text-gray-400">N/A</span>
                        if (d1 !== null && fg !== null && d1 > 0) {
                          const d1Pct = (d1 / 5) * 100
                          const delta = fg - d1Pct
                          const sign = delta >= 0 ? '+' : ''
                          changeBadge = (
                            <span className={`font-semibold ${delta > 0 ? 'text-emerald-600' : delta < 0 ? 'text-red-500' : 'text-gray-500'}`}>
                              {sign}{delta.toFixed(1)}pp
                            </span>
                          )
                        }

                        const strongestLabel = row.strongestPillar !== null
                          ? PILLARS[row.strongestPillar - 1]?.short ?? `P${row.strongestPillar}`
                          : 'N/A'

                        return (
                          <tr key={row.cohortNumber} className="hover:bg-gray-50">
                            <td className="px-4 py-3 font-medium text-gray-900">C{row.cohortNumber}</td>
                            <td className="text-center px-3 py-3 text-gray-700">{d1 !== null ? `${((d1 / 5) * 100).toFixed(1)}%` : 'N/A'}</td>
                            <td className="text-center px-3 py-3">{changeBadge}</td>
                            <td className="text-center px-3 py-3 font-bold text-gray-900">{fg !== null ? `${fg.toFixed(1)}%` : 'N/A'}</td>
                            <td className="text-center px-3 py-3">
                              {row.finalGradeRank !== null
                                ? <span className="font-semibold text-gray-900">#{row.finalGradeRank}<span className="text-gray-400 font-normal">/{row.totalRankedCohorts}</span></span>
                                : <span className="text-gray-400 text-xs">N/A</span>}
                            </td>
                            <td className="text-center px-3 py-3 text-gray-700 text-xs">{strongestLabel}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            {cohortTransformRows.length > 5 && (
              <div className="mt-3 text-center">
                <button
                  onClick={() => setShowAllCohortsModal(true)}
                  className="text-sm px-4 py-2 rounded-lg border border-gray-300 text-gray-600 hover:bg-gray-50 transition-colors"
                >
                  View all {cohortTransformRows.length} cohorts
                </button>
              </div>
            )}
          </section>

          {/* ── SECTION 5: RANKING BOARD (last section) ── */}
          <section>
            <SectionHeader title="Ranking Board" />

            {/* Secondary filters */}
            <div className="flex flex-wrap gap-3 mb-4 items-center">
              <select
                value={rankCohortFilter}
                onChange={e => setRankCohortFilter(e.target.value)}
                className="px-3 py-2 border border-gray-300 rounded-lg bg-white text-sm text-gray-700 focus:ring-2 focus:ring-nestalk-primary focus:border-transparent"
              >
                <option value="">All Cohorts</option>
                {cohorts.map(c => (
                  <option key={c.id} value={c.id}>
                    Cohort {getRomanNumeral(c.cohort_number)}
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Search by name…"
                value={rankSearch}
                onChange={e => setRankSearch(e.target.value)}
                className="px-3 py-2 border border-gray-300 rounded-lg bg-white text-sm text-gray-700 focus:ring-2 focus:ring-nestalk-primary focus:border-transparent w-56"
              />
              <span className="text-xs text-gray-400 ml-auto">
                {filteredRankRows.length} of {rankRows.length} ranked trainees
              </span>
            </div>

            {/* Ranked table */}
            <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
              {rankLoading ? (
                <div className="text-center py-10 text-sm text-gray-400">Loading rankings…</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50 border-b border-gray-200">
                      <tr>
                        <th className="text-left px-3 py-2 text-xs font-semibold text-gray-600">Rank</th>
                        <th className="text-left px-3 py-2 text-xs font-semibold text-gray-600">Name</th>
                        <th className="text-left px-3 py-2 text-xs font-semibold text-gray-600">Cohort</th>
                        <th className="text-center px-3 py-2 text-xs font-semibold text-gray-600">Final Score</th>
                        <th className="text-center px-3 py-2 text-xs font-semibold text-gray-600">Tier</th>
                        <th className="text-center px-3 py-2 text-xs font-semibold text-gray-600">P1: Prof. Conduct</th>
                        <th className="text-center px-3 py-2 text-xs font-semibold text-gray-600">P2: Housekeeping</th>
                        <th className="text-center px-3 py-2 text-xs font-semibold text-gray-600">P3: Cooking</th>
                        <th className="text-center px-3 py-2 text-xs font-semibold text-gray-600">P4: Childcare</th>
                        <th className="text-center px-3 py-2 text-xs font-semibold text-gray-600">Status</th>
                        <th className="text-right px-3 py-2 text-xs font-semibold text-gray-600">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {displayedRows.map(row => {
                        const g = row.grade
                        return (
                          <tr key={row.trainee.id} className={`hover:bg-gray-50 ${row.blacklisted ? 'bg-red-50/40' : ''}`}>
                            <td className="px-3 py-2 font-bold text-gray-900">
                              {row.rank ? `#${row.rank}` : '—'}
                            </td>
                            <td className="px-3 py-2 text-gray-900 font-medium">
                              {row.trainee.name}
                            </td>
                            <td className="px-3 py-2 text-gray-700">
                              {row.cohortNumber !== null
                                ? `Cohort ${getRomanNumeral(row.cohortNumber)}`
                                : '—'}
                            </td>
                            <td className="px-3 py-2 text-center font-bold text-gray-900">
                              {g?.final_score != null ? g.final_score.toFixed(1) : <span className="text-gray-400">Not Graded</span>}
                            </td>
                            <td className="px-3 py-2 text-center">
                              {g?.tier ? (
                                <span className={`inline-block text-[10px] px-2 py-0.5 rounded-full font-bold ${tierColor(g.tier)}`}>
                                  {g.tier}
                                </span>
                              ) : <span className="text-gray-400 text-xs">—</span>}
                            </td>
                            {[g?.pillar1_score, g?.pillar2_score, g?.pillar3_score, g?.pillar4_score].map((s, i) => {
                              const p = pillarToPct(s as number | null)
                              return (
                                <td key={i} className="px-3 py-2 text-center text-gray-700">
                                  {p !== null ? `${p}%` : '—'}
                                </td>
                              )
                            })}
                            <td className="px-3 py-2 text-center">
                              {row.blacklisted ? (
                                <span className="inline-block text-[10px] px-2 py-0.5 rounded-full font-bold bg-red-600 text-white">
                                  Blacklisted
                                </span>
                              ) : (
                                <span className="text-xs font-semibold text-emerald-700">
                                  Graduated
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2 text-right">
                              <button
                                onClick={() => setTrajectoryTrainee(row.trainee)}
                                className="text-xs px-2.5 py-1 rounded-lg bg-nestalk-primary/10 text-nestalk-primary font-semibold hover:bg-nestalk-primary/20 transition-colors"
                              >
                                View Trajectory
                              </button>
                            </td>
                          </tr>
                        )
                      })}
                      {filteredRankRows.length === 0 && (
                        <tr><td colSpan={11} className="text-center py-8 text-gray-400 text-sm">No ranked trainees found</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* View More button */}
            {!rankLoading && filteredRankRows.length > 5 && (
              <div className="mt-3 text-center">
                <button
                  onClick={() => setShowAllRanksModal(true)}
                  className="text-sm px-4 py-2 rounded-lg border border-gray-300 text-gray-600 hover:bg-gray-50 transition-colors"
                >
                  View all {filteredRankRows.length} trainees
                </button>
              </div>
            )}

            {/* ── BLACKLIST ANALYSIS ── */}
            <div className="mt-8">
              <div className="border-b border-gray-200 pb-2 mb-4">
                <h3 className="text-xs font-bold text-gray-600 uppercase tracking-widest">Blacklist Analysis</h3>
              </div>

              {/* Summary cards */}
              <div className="grid grid-cols-3 gap-3 mb-5">
                <MiniCard label="Blacklisted in Top 10" value={top10BL} valueClass={top10BL > 0 ? 'text-red-600' : 'text-gray-900'} />
                <MiniCard label="Blacklisted in Top 50" value={top50BL} valueClass={top50BL > 0 ? 'text-red-600' : 'text-gray-900'} />
                <MiniCard label="Blacklisted in Top 100" value={top100BL} valueClass={top100BL > 0 ? 'text-red-600' : 'text-gray-900'} />
              </div>

              {/* Notes */}
              <div className="bg-gray-50 rounded-lg p-4 space-y-2 text-sm text-gray-700">
                {/* Cohort-level note */}
                {(() => {
                  // Find top 10 cohorts by finalGradeAvg rank
                  const top10CohortNumbers = new Set(
                    cohortTransformRows
                      .filter(r => r.finalGradeRank !== null && r.finalGradeRank <= 10)
                      .map(r => r.cohortNumber)
                  )
                  const blInTop10Cohorts = rankRows.filter(r =>
                    r.blacklisted && r.cohortNumber !== null && top10CohortNumbers.has(r.cohortNumber)
                  ).length
                  return (
                    <p>
                      In the top 10 cohorts by final grade average,{' '}
                      <span className={blInTop10Cohorts > 0 ? 'font-semibold text-red-600' : 'font-semibold'}>
                        {blInTop10Cohorts} {blInTop10Cohorts === 1 ? 'graduate was' : 'graduates were'} later blacklisted
                      </span>.
                    </p>
                  )
                })()}

                {/* Individual high-rank note */}
                {blacklistRows.length === 0 ? (
                  <p className="text-gray-400">No blacklisted trainees in the ranked list.</p>
                ) : (
                  <>
                    <p>
                      {blacklistRows.length} ranked {blacklistRows.length === 1 ? 'graduate has' : 'graduates have'} been blacklisted.
                      {top10BL > 0 && (
                        <span className="text-red-600 font-semibold"> {top10BL} of them ranked in the top 10.</span>
                      )}
                    </p>
                    {blacklistRows.filter(r => r.rank! <= 20).length > 0 && (
                      <div className="pt-1 space-y-1">
                        <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Top 20 blacklisted</p>
                        {blacklistRows.filter(r => r.rank! <= 20).map((r, i) => (
                          <p key={i} className="text-xs text-gray-600">
                            <span className="font-semibold text-gray-900">#{r.rank} {r.trainee.name}</span>
                            {r.cohortNumber !== null && <span className="text-gray-400"> · Cohort {getRomanNumeral(r.cohortNumber)}</span>}
                            {r.grade?.final_score != null && <span className="text-gray-400"> · {r.grade.final_score.toFixed(1)} final score</span>}
                          </p>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </section>

          {/* ── TRAJECTORY MODAL ── */}
          {trajectoryTrainee && (
            <TrajectoryModal
              trainee={trajectoryTrainee}
              rankRows={rankRows}
              blacklistedPhones={blacklistedPhones}
              onClose={() => setTrajectoryTrainee(null)}
            />
          )}

        </div>
      )}

      {/* Trajectory modal (outside the conditional, keeps working during load) */}
      {trajectoryTrainee && !volume && (
        <TrajectoryModal
          trainee={trajectoryTrainee}
          rankRows={rankRows}
          blacklistedPhones={blacklistedPhones}
          onClose={() => setTrajectoryTrainee(null)}
        />
      )}

      {/* ── ALL COHORTS MODAL ── */}
      {showAllCohortsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 no-print niche-report-modal" onClick={() => setShowAllCohortsModal(false)}>
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-3xl max-h-[85vh] flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="sticky top-0 bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between rounded-t-xl">
              <h3 className="text-sm font-bold text-gray-700 uppercase tracking-widest">Cohort Transformation — All Cohorts</h3>
              <button onClick={() => setShowAllCohortsModal(false)} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500"><X className="w-5 h-5" /></button>
            </div>
            <div className="overflow-y-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 border-b border-gray-200 sticky top-0">
                  <tr>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600">Cohort</th>
                    <th className="text-center px-3 py-3 text-xs font-semibold text-gray-600">Day 1 Avg</th>
                    <th className="text-center px-3 py-3 text-xs font-semibold text-gray-600">Change</th>
                    <th className="text-center px-3 py-3 text-xs font-semibold text-gray-600">Final Grade Avg</th>
                    <th className="text-center px-3 py-3 text-xs font-semibold text-gray-600">Cohort Rank</th>
                    <th className="text-center px-3 py-3 text-xs font-semibold text-gray-600">Strongest Pillar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {cohortTransformRows.map(row => {
                    const d1 = row.day1Avg
                    const fg = row.finalGradeAvg
                    let changeBadge: React.ReactNode = <span className="text-gray-400">N/A</span>
                    if (d1 !== null && fg !== null && d1 > 0) {
                      const d1Pct = (d1 / 5) * 100
                      const delta = fg - d1Pct
                      const sign = delta >= 0 ? '+' : ''
                      changeBadge = (
                        <span className={`font-semibold ${delta > 0 ? 'text-emerald-600' : delta < 0 ? 'text-red-500' : 'text-gray-500'}`}>
                          {sign}{delta.toFixed(1)}pp
                        </span>
                      )
                    }
                    const strongestLabel = row.strongestPillar !== null
                      ? PILLARS[row.strongestPillar - 1]?.short ?? `P${row.strongestPillar}`
                      : 'N/A'
                    return (
                      <tr key={row.cohortNumber} className="hover:bg-gray-50">
                        <td className="px-4 py-3 font-medium text-gray-900">C{row.cohortNumber}</td>
                        <td className="text-center px-3 py-3 text-gray-700">{d1 !== null ? `${((d1 / 5) * 100).toFixed(1)}%` : 'N/A'}</td>
                        <td className="text-center px-3 py-3">{changeBadge}</td>
                        <td className="text-center px-3 py-3 font-bold text-gray-900">{fg !== null ? `${fg.toFixed(1)}%` : 'N/A'}</td>
                        <td className="text-center px-3 py-3">
                          {row.finalGradeRank !== null
                            ? <span className="font-semibold text-gray-900">#{row.finalGradeRank}<span className="text-gray-400 font-normal">/{row.totalRankedCohorts}</span></span>
                            : <span className="text-gray-400 text-xs">N/A</span>}
                        </td>
                        <td className="text-center px-3 py-3 text-gray-700 text-xs">{strongestLabel}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ── ALL RANKINGS MODAL ── */}
      {showAllRanksModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 no-print niche-report-modal" onClick={() => setShowAllRanksModal(false)}>
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-5xl max-h-[85vh] flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="sticky top-0 bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between rounded-t-xl">
              <h3 className="text-sm font-bold text-gray-700 uppercase tracking-widest">Ranking Board — All Trainees</h3>
              <button onClick={() => setShowAllRanksModal(false)} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500"><X className="w-5 h-5" /></button>
            </div>
            {/* Filters inside modal */}
            <div className="px-6 py-3 border-b border-gray-100 flex flex-wrap gap-3 items-center bg-gray-50">
              <select
                value={rankCohortFilter}
                onChange={e => setRankCohortFilter(e.target.value)}
                className="px-3 py-2 border border-gray-300 rounded-lg bg-white text-sm text-gray-700 focus:ring-2 focus:ring-nestalk-primary focus:border-transparent"
              >
                <option value="">All Cohorts</option>
                {cohorts.map(c => (
                  <option key={c.id} value={c.id}>Cohort {getRomanNumeral(c.cohort_number)}</option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Search by name…"
                value={rankSearch}
                onChange={e => setRankSearch(e.target.value)}
                className="px-3 py-2 border border-gray-300 rounded-lg bg-white text-sm text-gray-700 focus:ring-2 focus:ring-nestalk-primary focus:border-transparent w-56"
              />
              <span className="text-xs text-gray-400 ml-auto">{filteredRankRows.length} of {rankRows.length} ranked trainees</span>
            </div>
            <div className="overflow-y-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 border-b border-gray-200 sticky top-0">
                  <tr>
                    <th className="text-left px-3 py-2 text-xs font-semibold text-gray-600">Rank</th>
                    <th className="text-left px-3 py-2 text-xs font-semibold text-gray-600">Name</th>
                    <th className="text-left px-3 py-2 text-xs font-semibold text-gray-600">Cohort</th>
                    <th className="text-center px-3 py-2 text-xs font-semibold text-gray-600">Final Score</th>
                    <th className="text-center px-3 py-2 text-xs font-semibold text-gray-600">Tier</th>
                    <th className="text-center px-3 py-2 text-xs font-semibold text-gray-600">P1: Prof. Conduct</th>
                    <th className="text-center px-3 py-2 text-xs font-semibold text-gray-600">P2: Housekeeping</th>
                    <th className="text-center px-3 py-2 text-xs font-semibold text-gray-600">P3: Cooking</th>
                    <th className="text-center px-3 py-2 text-xs font-semibold text-gray-600">P4: Childcare</th>
                    <th className="text-center px-3 py-2 text-xs font-semibold text-gray-600">Status</th>
                    <th className="text-right px-3 py-2 text-xs font-semibold text-gray-600">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredRankRows.map(row => {
                    const g = row.grade
                    return (
                      <tr key={row.trainee.id} className={`hover:bg-gray-50 ${row.blacklisted ? 'bg-red-50/40' : ''}`}>
                        <td className="px-3 py-2 font-bold text-gray-900">{row.rank ? `#${row.rank}` : '—'}</td>
                        <td className="px-3 py-2 text-gray-900 font-medium">{row.trainee.name}</td>
                        <td className="px-3 py-2 text-gray-700">{row.cohortNumber !== null ? `Cohort ${getRomanNumeral(row.cohortNumber)}` : '—'}</td>
                        <td className="px-3 py-2 text-center font-bold text-gray-900">
                          {g?.final_score != null ? g.final_score.toFixed(1) : <span className="text-gray-400">Not Graded</span>}
                        </td>
                        <td className="px-3 py-2 text-center">
                          {g?.tier ? (
                            <span className={`inline-block text-[10px] px-2 py-0.5 rounded-full font-bold ${tierColor(g.tier)}`}>{g.tier}</span>
                          ) : <span className="text-gray-400 text-xs">—</span>}
                        </td>
                        {[g?.pillar1_score, g?.pillar2_score, g?.pillar3_score, g?.pillar4_score].map((s, i) => {
                          const p = pillarToPct(s as number | null)
                          return <td key={i} className="px-3 py-2 text-center text-gray-700">{p !== null ? `${p}%` : '—'}</td>
                        })}
                        <td className="px-3 py-2 text-center">
                          {row.blacklisted
                            ? <span className="inline-block text-[10px] px-2 py-0.5 rounded-full font-bold bg-red-600 text-white">Blacklisted</span>
                            : <span className="text-xs font-semibold text-emerald-700">Graduated</span>}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <button
                            onClick={() => { setShowAllRanksModal(false); setTrajectoryTrainee(row.trainee) }}
                            className="text-xs px-2.5 py-1 rounded-lg bg-nestalk-primary/10 text-nestalk-primary font-semibold hover:bg-nestalk-primary/20 transition-colors"
                          >
                            View Trajectory
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                  {filteredRankRows.length === 0 && (
                    <tr><td colSpan={11} className="text-center py-8 text-gray-400 text-sm">No ranked trainees found</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
    </>
  )
}
