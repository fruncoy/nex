import React, { useState, useEffect } from 'react'
import { Loader2 } from 'lucide-react'
import { useToast } from '../contexts/ToastContext'
import { xtrasService } from '../services/xtrasService'
import PackageProgress from '../components/xtras/PackageProgress'
import type { XtrasPackage } from '../types/xtras'

type FilterTab = 'all' | 'active' | 'completed'

const TAB_LABELS: Record<FilterTab, string> = {
  all: 'All',
  active: 'Active',
  completed: 'Completed',
}

export function XtrasPackages() {
  const [packages, setPackages] = useState<XtrasPackage[]>([])
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState<FilterTab>('active')
  const [markingVisit, setMarkingVisit] = useState<string | null>(null)

  const { showToast } = useToast()

  useEffect(() => {
    loadPackages()
  }, [])

  const loadPackages = async () => {
    setLoading(true)
    try {
      const result = await xtrasService.getActivePackages()
      if (!result.success) {
        // Fall back to fetching all packages if active-only fails
        const allResult = await xtrasService.getPackages()
        if (allResult.success && allResult.data) {
          setPackages(allResult.data)
        }
        return
      }
      // getActivePackages only returns active ones, so we also need completed for the "All" tab.
      // Fetch all to allow filtering client-side.
      const allResult = await xtrasService.getPackages()
      if (allResult.success && allResult.data) {
        setPackages(allResult.data)
      }
    } catch (error: any) {
      console.error('Error loading packages:', error)
      showToast('Failed to load packages', 'error')
    } finally {
      setLoading(false)
    }
  }

  const handleMarkVisitComplete = async (packageId: string) => {
    setMarkingVisit(packageId)
    try {
      const result = await xtrasService.incrementPackageVisits(packageId)
      if (!result.success) {
        showToast(result.error ?? 'Failed to mark visit', 'error')
        return
      }
      const pkg = result.data
      if (pkg?.status === 'completed') {
        showToast('All visits used — package completed!', 'success')
      } else {
        showToast('Visit marked as complete', 'success')
      }
      loadPackages()
    } catch (error: any) {
      showToast(error?.message ?? 'Failed to mark visit', 'error')
    } finally {
      setMarkingVisit(null)
    }
  }

  const filtered = packages.filter(pkg => {
    if (activeTab === 'all') return true
    if (activeTab === 'active') return pkg.status === 'active'
    if (activeTab === 'completed') return pkg.status === 'completed'
    return true
  })

  return (
    <div className="p-4 sm:p-6 space-y-6">
      {/* Page header */}
      <div className="flex items-center justify-between">
        <p className="text-sm text-gray-500">{packages.filter(p => p.status === 'active').length} active packages</p>
        <button onClick={loadPackages} disabled={loading} className="text-sm text-gray-500 hover:text-gray-700 disabled:opacity-50">Refresh</button>
      </div>

      {/* Filter tabs */}
      <div className="border-b border-gray-200">
        <nav className="flex space-x-6">
          {(Object.keys(TAB_LABELS) as FilterTab[]).map(tab => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`pb-3 text-sm font-medium border-b-2 transition-colors ${
                activeTab === tab
                  ? 'border-green-600 text-green-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
              }`}
            >
              {TAB_LABELS[tab]}
              {!loading && (
                <span className="ml-2 text-xs px-1.5 py-0.5 rounded-full bg-gray-100 text-gray-600">
                  {tab === 'all'
                    ? packages.length
                    : packages.filter(p =>
                        tab === 'active' ? p.status === 'active' : p.status === 'completed'
                      ).length}
                </span>
              )}
            </button>
          ))}
        </nav>
      </div>

      {/* Content */}
      {loading ? (
        <div className="flex items-center justify-center gap-2 text-sm text-gray-500 py-16">
          <Loader2 className="w-5 h-5 animate-spin" />
          Loading packages…
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16 text-gray-400">
          <p className="text-sm">No {activeTab === 'all' ? '' : activeTab} packages found.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map(pkg => (
            <div key={pkg.id} className="bg-white rounded-lg shadow p-4">
              {/* Client name */}
              <p className="font-semibold text-gray-900 mb-3">
                {(pkg as any).client?.name ?? 'Unknown Client'}
              </p>
              <PackageProgress
                package={pkg}
                onCompleteVisit={
                  pkg.status === 'active'
                    ? () => handleMarkVisitComplete(pkg.id)
                    : undefined
                }
              />
              {markingVisit === pkg.id && (
                <div className="mt-2 flex items-center gap-1 text-xs text-gray-400">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  Saving…
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
