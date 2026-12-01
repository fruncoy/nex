import React, { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { Plus, Users } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'

interface Cohort {
  id: string
  cohort_number: number
  status: 'upcoming' | 'active' | 'completed'
}

interface StaffMember {
  id: string
  name: string
  phone?: string
  email?: string
  role?: string
  niche_training_id?: string
  employment_status?: string
  salary?: number
  availability?: string
  signed_coc: boolean
  created_at: string
  updated_at: string
  created_by?: string
  updated_by?: string
  cohort_label?: string
  niche_training?: {
    cohort_id?: string
    status?: string
    niche_cohorts?: {
      id: string
      cohort_number: number
      status: string
    }
  }
  meetingsAttended?: number
  referrals?: number
}

const meetingTypes = ['General Meeting', 'Online Webinar', 'Training Session', 'Welfare Meeting']
const employmentStatuses = ['Employed', 'Blacklisted']

export function StaffManagement() {
  const [activeTab, setActiveTab] = useState<'directory' | 'reports'>('directory')
  const [staffMembers, setStaffMembers] = useState<StaffMember[]>([])
  const [filteredStaffMembers, setFilteredStaffMembers] = useState<StaffMember[]>([])
  const [cohorts, setCohorts] = useState<Cohort[]>([])
  const [loading, setLoading] = useState(true)
  const [showAddStaffModal, setShowAddStaffModal] = useState(false)
  const [showAddMeetingModal, setShowAddMeetingModal] = useState(false)
  const [selectedStaff, setSelectedStaff] = useState<StaffMember | null>(null)
  const [showEditModal, setShowEditModal] = useState(false)
  const [formData, setFormData] = useState<any>({})
  const [selectedStaffIds, setSelectedStaffIds] = useState<string[]>([])
  const [cohortFilter, setCohortFilter] = useState<string>('all')
  const [directorySearch, setDirectorySearch] = useState('')
  const [bulkEmploymentStatus, setBulkEmploymentStatus] = useState<string>('')
  const [bulkCocStatus, setBulkCocStatus] = useState<'yes' | 'no' | ''>('')

  const { user, staff } = useAuth()
  const { showToast } = useToast()

  useEffect(() => {
    loadData()
    // Auto-sync graduates on page load
    autoSyncGraduates()
  }, [])

  useEffect(() => {
    if (cohortFilter === 'all') {
      setFilteredStaffMembers(staffMembers)
    } else if (cohortFilter.startsWith('label:')) {
      const label = cohortFilter.slice(6)
      setFilteredStaffMembers(staffMembers.filter(m => m.cohort_label === label))
    } else {
      setFilteredStaffMembers(
        staffMembers.filter(member => member.niche_training?.niche_cohorts?.id === cohortFilter)
      )
    }
  }, [cohortFilter, staffMembers])

  const handleToggleStaffSelection = (staffId: string) => {
    setSelectedStaffIds(prev =>
      prev.includes(staffId)
        ? prev.filter(id => id !== staffId)
        : [...prev, staffId]
    )
  }

  const handleSelectAllStaff = () => {
    if (selectedStaffIds.length === filteredStaffMembers.length) {
      setSelectedStaffIds([])
    } else {
      setSelectedStaffIds(filteredStaffMembers.map(m => m.id))
    }
  }

  const handleBulkUpdateCoc = async () => {
    if (selectedStaffIds.length === 0) {
      showToast('Please select at least one staff member', 'error')
      return
    }
    if (!bulkCocStatus) {
      showToast('Please select a status (Yes/No)', 'error')
      return
    }

    try {
      const promises = selectedStaffIds.map(id =>
        supabase.from('newstaff_members')
          .update({ signed_coc: bulkCocStatus === 'yes' })
          .eq('id', id)
      )

      await Promise.all(promises)
      showToast(`Successfully updated ${selectedStaffIds.length} staff CoC status to ${bulkCocStatus}`, 'success')
      setSelectedStaffIds([])
      setBulkCocStatus('')
      loadData()
    } catch (error) {
      console.error('Error in bulk update CoC:', error)
      showToast('Failed to update staff', 'error')
    }
  }

  const handleBulkUpdateEmployment = async () => {
    if (selectedStaffIds.length === 0) {
      showToast('Please select at least one staff member', 'error')
      return
    }
    if (!bulkEmploymentStatus) {
      showToast('Please select an employment status', 'error')
      return
    }

    try {
      const promises = selectedStaffIds.map(id =>
        supabase.from('newstaff_members')
          .update({ employment_status: bulkEmploymentStatus })
          .eq('id', id)
      )

      await Promise.all(promises)
      showToast(`Successfully updated employment status for ${selectedStaffIds.length} staff`, 'success')
      setSelectedStaffIds([])
      setBulkEmploymentStatus('')
      loadData()
    } catch (error) {
      console.error('Error in bulk update employment:', error)
      showToast('Failed to update staff', 'error')
    }
  }

  const loadData = async () => {
    setLoading(true)
    try {
      const [staffRes, cohortsRes] = await Promise.all([
        supabase.from('newstaff_members').select(`
          *,
          niche_training: niche_training_id (
            cohort_id,
            status,
            niche_cohorts: cohort_id (
              id,
              cohort_number,
              status
            )
          )
        `).order('name', { ascending: true }),
        supabase.from('niche_cohorts').select('*').order('cohort_number', { ascending: true }),
      ])

      if (staffRes.data) {
        const sorted = [...staffRes.data].sort((a, b) => a.name.localeCompare(b.name))
        setStaffMembers(sorted as StaffMember[])
        setFilteredStaffMembers(sorted as StaffMember[])
      }

      if (cohortsRes.data) {
        setCohorts(cohortsRes.data as Cohort[])
      }
    } catch (error) {
      console.error('Error loading data:', error)
      showToast('Failed to load data', 'error')
    } finally {
      setLoading(false)
    }
  }

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      const { error } = await supabase.from('newstaff_members').insert({
        ...formData,
        created_by: staff?.name || user?.email || 'System',
        updated_by: staff?.name || user?.email || 'System'
      })
      if (error) throw error
      showToast('Staff member added successfully', 'success')
      setShowAddStaffModal(false)
      setFormData({})
      loadData()
    } catch (error: any) {
      console.error('Error adding staff:', error)
      showToast(error?.message || 'Failed to add staff', 'error')
    }
  }

  const handleEditStaff = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedStaff) return

    try {
      await supabase
        .from('newstaff_members')
        .update({
          name: formData.name,
          phone: formData.phone,
          email: formData.email,
          role: formData.role,
          employment_status: formData.employment_status,
          salary: formData.salary,
          availability: formData.availability,
          signed_coc: formData.signed_coc
        })
        .eq('id', selectedStaff.id)

      showToast('Staff member updated successfully', 'success')
      setShowEditModal(false)
      loadData()
    } catch (error) {
      console.error('Error updating staff', error)
      showToast('Failed to update staff member', 'error')
    }
  }

  const autoSyncGraduates = async () => {
    try {
      const { error } = await supabase.rpc('sync_graduates_to_staff')
      if (error) throw error
      loadData()
    } catch (error: any) {
      console.error('Error auto-syncing graduates:', error)
    }
  }

  const handleImportGraduates = async () => {
    try {
      const { data, error } = await supabase.rpc('sync_graduates_to_staff')
      if (error) throw error
      showToast(`Sync complete: ${data.imported} new, ${data.updated} updated, ${data.total} total`, 'success')
      loadData()
    } catch (error: any) {
      console.error('Error importing graduates:', error)
      showToast(error?.message || 'Failed to import graduates', 'error')
    }
  }

  if (loading) {
    return (
      <div className="p-6">
        <div className="animate-pulse">
          <div className="h-8 bg-gray-200 rounded w-1/4 mb-6"></div>
          <div className="space-y-4">
            {[...Array(5)].map((_, i) => (
              <div key={i} className="bg-white p-6 rounded-lg shadow h-32"></div>
            ))}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="p-4 sm:p-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-6 gap-4">
        <h1 className="text-xl sm:text-2xl font-bold text-gray-900">Staff Management</h1>
        {activeTab === 'directory' && (
          <div className="flex flex-col sm:flex-row w-full sm:w-auto gap-2">
            <button
              onClick={handleImportGraduates}
              className="flex items-center justify-center px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors w-full sm:w-auto"
            >
              <Users className="w-4 h-4 mr-2" />
              Sync Graduates
            </button>
            <button
              onClick={() => setShowAddStaffModal(true)}
              className="flex items-center justify-center px-4 py-2 bg-nestalk-primary text-white rounded-lg hover:bg-nestalk-primary/90 transition-colors w-full sm:w-auto"
            >
              <Plus className="w-4 h-4 mr-2" />
              Add Staff
            </button>
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="border-b border-gray-200 mb-6">
        <nav className="flex overflow-x-auto space-x-2 sm:space-x-8 pb-1">
          {['Staff Directory', 'Reports'].map((name, i) => {
            const id = ['directory', 'reports'][i]
            return (
              <button
                key={id}
                onClick={() => setActiveTab(id as any)}
                className={`py-2 px-3 sm:px-1 border-b-2 font-medium text-sm whitespace-nowrap transition-colors ${
                  activeTab === id
                    ? 'border-nestalk-primary text-nestalk-primary'
                    : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                }`}
              >
                {name}
              </button>
            )
          })}
        </nav>
      </div>

      {/* Tab Content */}
      <div>
        {activeTab === 'directory' && (
          <div className="space-y-4">
            {/* Filter Section */}
            <div className="bg-white rounded-lg shadow p-4">
              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 sm:gap-4">
                <label className="text-sm font-medium text-gray-700">Filter by Cohort:</label>
                <input
                  type="text"
                  placeholder="Search staff..."
                  value={directorySearch}
                  onChange={e => setDirectorySearch(e.target.value)}
                  className="flex-1 px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-nestalk-primary"
                />
                <select
                  value={cohortFilter}
                  onChange={(e) => setCohortFilter(e.target.value)}
                  className="w-full sm:w-auto px-4 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-nestalk-primary"
                >
                  <option value="all">All Cohorts</option>
                  {cohorts
                    .filter(cohort => cohort.status !== 'upcoming')
                    .map(cohort => (
                      <option key={cohort.id} value={cohort.id}>
                        Cohort {cohort.cohort_number} {cohort.status === 'active' ? '(Active)' : cohort.status === 'completed' ? '(Completed)' : ''}
                      </option>
                    ))}
                  {[...new Set(staffMembers.map(m => m.cohort_label).filter(Boolean))].map(label => (
                    <option key={`label:${label}`} value={`label:${label}`}>{label}</option>
                  ))}
                </select>
                <span className="text-sm text-gray-500">{filteredStaffMembers.length}/{staffMembers.length} members</span>
              </div>
            </div>

            {/* Bulk Actions Section */}
            {selectedStaffIds.length > 0 && (
              <div className="bg-blue-50 rounded-lg shadow p-4 border border-blue-200">
                <div className="flex flex-col gap-3">
                  <span className="text-sm font-medium text-blue-800">
                    {selectedStaffIds.length} staff selected
                  </span>
                  <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
                    <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
                      <select
                        value={bulkCocStatus}
                        onChange={(e) => setBulkCocStatus(e.target.value as 'yes' | 'no')}
                        className="px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-green-500 w-full sm:w-auto"
                      >
                        <option value="">Select CoC Status</option>
                        <option value="yes">Yes</option>
                        <option value="no">No</option>
                      </select>
                      <button
                        onClick={handleBulkUpdateCoc}
                        className="px-4 py-2 bg-green-600 text-white rounded-md hover:bg-green-700 transition-colors w-full sm:w-auto"
                      >
                        Update CoC Status
                      </button>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
                      <select
                        value={bulkEmploymentStatus}
                        onChange={(e) => setBulkEmploymentStatus(e.target.value)}
                        className="px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 w-full sm:w-auto"
                      >
                        <option value="">Select Employment Status</option>
                        {employmentStatuses.map(status => (
                          <option key={status} value={status}>{status}</option>
                        ))}
                      </select>
                      <button
                        onClick={handleBulkUpdateEmployment}
                        className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors w-full sm:w-auto"
                      >
                        Update Employment
                      </button>
                    </div>
                    <button
                      onClick={() => setSelectedStaffIds([])}
                      className="px-4 py-2 text-gray-600 hover:text-gray-800 w-full sm:w-auto"
                    >
                      Clear Selection
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Staff Table */}
            <div className="bg-white rounded-lg shadow overflow-hidden">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-200">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider w-12">
                        <input
                          type="checkbox"
                          checked={selectedStaffIds.length === filteredStaffMembers.length && filteredStaffMembers.length > 0}
                          onChange={handleSelectAllStaff}
                          className="h-4 w-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
                        />
                      </th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Name</th>
                      <th className="px-3 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
                      <th className="px-3 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider w-32">Signed CoC</th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-gray-200">
                    {filteredStaffMembers
                      .filter(m => m.name.toLowerCase().includes(directorySearch.toLowerCase()))
                      .map((member) => (
                        <tr key={member.id} className={selectedStaffIds.includes(member.id) ? 'bg-blue-50' : 'hover:bg-gray-50'}>
                          <td className="px-4 py-4 whitespace-nowrap">
                            <input
                              type="checkbox"
                              checked={selectedStaffIds.includes(member.id)}
                              onChange={() => handleToggleStaffSelection(member.id)}
                              className="h-4 w-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
                            />
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="text-sm font-medium text-gray-900">
                              {member.niche_training?.niche_cohorts ? (
                                <>
                                  {member.name} <span className="text-xs text-orange-600 italic">Cohort {member.niche_training.niche_cohorts.cohort_number}</span>
                                </>
                              ) : member.cohort_label ? (
                                <>
                                  {member.name} <span className="text-xs text-orange-600 italic">{member.cohort_label}</span>
                                </>
                              ) : (
                                member.name
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-4 whitespace-nowrap">
                            <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${
                              member.employment_status === 'Employed' ? 'bg-green-100 text-green-800' :
                              member.employment_status === 'Blacklisted' ? 'bg-red-100 text-red-800' :
                              'bg-yellow-100 text-yellow-800'
                            }`}>
                              {member.employment_status || '—'}
                            </span>
                          </td>
                          <td className="px-3 py-4 whitespace-nowrap text-center w-32">
                            <span className={`text-sm font-medium ${
                              member.signed_coc ? 'text-green-800' : 'text-gray-600'
                            }`}>
                              {member.signed_coc ? 'Yes' : 'No'}
                            </span>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'reports' && (() => {
          const employed = staffMembers.filter(m => m.employment_status === 'Employed').length
          const blacklisted = staffMembers.filter(m => m.employment_status === 'Blacklisted').length
          const total = staffMembers.length
          const empRate = total > 0 ? ((employed / total) * 100).toFixed(1) : '0'

          const cohortBreakdown = (() => {
            const groups: { label: string; cohortNum: number; count: number; employed: number; blacklisted: number }[] = []
            const seen = new Map<string, number>()
            staffMembers.forEach(m => {
              if (m.niche_training?.status === 'Completed') return
              const cohortNum = m.niche_training?.niche_cohorts?.cohort_number
              const label = cohortNum ? `Cohort ${cohortNum}` : (m.cohort_label || 'No Cohort')
              if (!seen.has(label)) { seen.set(label, groups.length); groups.push({ label, cohortNum: cohortNum || 9999, count: 0, employed: 0, blacklisted: 0 }) }
              const g = groups[seen.get(label)!]
              g.count++
              if (m.employment_status === 'Employed') g.employed++
              if (m.employment_status === 'Blacklisted') g.blacklisted++
            })
            return groups.sort((a, b) => a.cohortNum - b.cohortNum)
          })()

          const totals = cohortBreakdown.reduce((acc, g) => ({
            count: acc.count + g.count,
            employed: acc.employed + g.employed,
            blacklisted: acc.blacklisted + g.blacklisted,
          }), { count: 0, employed: 0, blacklisted: 0 })

          const highestBlacklist = [...cohortBreakdown].sort((a, b) => (b.blacklisted / b.count) - (a.blacklisted / a.count))[0]
          const highestEmployed = [...cohortBreakdown].sort((a, b) => (b.employed / b.count) - (a.employed / a.count))[0]
          const over50Blacklist = cohortBreakdown.filter(g => g.count > 0 && (g.blacklisted / g.count) > 0.5)

          return (
            <div className="p-4">
              <style>{`
                @media print {
                  .no-print { display: none !important; }
                  body * { visibility: hidden; }
                  .printable, .printable * { visibility: visible; }
                  .printable {
                    position: absolute;
                    left: 0; top: 0;
                    width: 210mm;
                    padding: 12mm;
                    box-sizing: border-box;
                  }
                }
                @page { size: A4 portrait; margin: 0; }
              `}</style>

              <div className="no-print flex justify-end mb-4">
                <button
                  onClick={() => window.print()}
                  className="px-4 py-2 bg-nestalk-primary text-white text-sm rounded-lg hover:opacity-90"
                >
                  Print
                </button>
              </div>

              <div className="printable bg-white mx-auto shadow-lg"
                style={{ width: '210mm', minHeight: 'auto', padding: '12mm', boxSizing: 'border-box' }}>

                <div className="mb-3">
                  <h1 style={{ fontSize: '16px', fontWeight: 700, textAlign: 'center', letterSpacing: '3px', textTransform: 'uppercase', marginBottom: '6px' }}>
                    NESTARA STAFF MANAGEMENT
                  </h1>
                  <div style={{ borderTop: '2px solid #111', borderBottom: '1px solid #ccc', padding: '4px 0', display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: '#666' }}>
                    <span>Staff Report</span>
                    <span>{new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</span>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '6px', marginBottom: '12px' }}>
                  {[
                    { label: 'Total Staff', value: String(total) },
                    { label: 'Employed', value: String(employed) },
                    { label: 'Blacklisted', value: String(blacklisted) },
                    { label: 'Employment Rate', value: `${empRate}%` },
                    { label: 'Blacklist Rate', value: `${total > 0 ? ((blacklisted / total) * 100).toFixed(1) : 0}%` },
                    { label: 'Cohorts', value: String(cohortBreakdown.length) },
                  ].map(t => (
                    <div key={t.label} style={{ border: '1px solid #ccc', padding: '7px' }}>
                      <div style={{ fontSize: '10px', color: '#888', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '4px' }}>{t.label}</div>
                      <div style={{ fontSize: '18px', fontWeight: 700, color: '#111' }}>{t.value}</div>
                    </div>
                  ))}
                </div>

                <div style={{ marginBottom: '12px' }}>
                  <div style={{ fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '2px', color: '#666', marginBottom: '4px' }}>Cohort Breakdown</div>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px' }}>
                    <thead>
                      <tr style={{ borderTop: '2px solid #111', borderBottom: '1px solid #111' }}>
                        <th style={{ textAlign: 'left', padding: '4px 8px 4px 0', fontWeight: 600 }}>Cohort</th>
                        <th style={{ textAlign: 'right', padding: '4px 4px', fontWeight: 600 }}>Total</th>
                        <th style={{ textAlign: 'right', padding: '4px 4px', fontWeight: 600 }}>Employed</th>
                        <th style={{ textAlign: 'right', padding: '4px 4px', fontWeight: 600 }}>Blacklisted</th>
                        <th style={{ textAlign: 'right', padding: '4px 4px', fontWeight: 600 }}>Emp %</th>
                        <th style={{ textAlign: 'right', padding: '4px 0 4px 4px', fontWeight: 600 }}>Blacklist %</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cohortBreakdown.map((g, i) => (
                        <tr key={g.label} style={{ borderBottom: '1px solid #eee', backgroundColor: i % 2 === 0 ? '#fff' : '#f9fafb' }}>
                          <td style={{ padding: '3px 8px 3px 0' }}>{g.label}</td>
                          <td style={{ textAlign: 'right', padding: '3px 4px' }}>{g.count}</td>
                          <td style={{ textAlign: 'right', padding: '3px 4px' }}>{g.employed}</td>
                          <td style={{ textAlign: 'right', padding: '3px 4px' }}>{g.blacklisted}</td>
                          <td style={{ textAlign: 'right', padding: '3px 4px' }}>{g.count > 0 ? Math.round((g.employed/g.count)*100) : 0}%</td>
                          <td style={{ textAlign: 'right', padding: '3px 0 3px 4px' }}>{g.count > 0 ? Math.round((g.blacklisted/g.count)*100) : 0}%</td>
                        </tr>
                      ))}
                      <tr style={{ borderTop: '2px solid #111', fontWeight: 700 }}>
                        <td style={{ padding: '4px 8px 4px 0' }}>TOTAL</td>
                        <td style={{ textAlign: 'right', padding: '4px 4px' }}>{totals.count}</td>
                        <td style={{ textAlign: 'right', padding: '4px 4px' }}>{totals.employed}</td>
                        <td style={{ textAlign: 'right', padding: '4px 4px' }}>{totals.blacklisted}</td>
                        <td style={{ textAlign: 'right', padding: '4px 4px' }}>{totals.count > 0 ? Math.round((totals.employed/totals.count)*100) : 0}%</td>
                        <td style={{ textAlign: 'right', padding: '4px 0 4px 4px' }}>{totals.count > 0 ? Math.round((totals.blacklisted/totals.count)*100) : 0}%</td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                <div>
                  <div style={{ fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '2px', color: '#666', marginBottom: '4px' }}>Observations</div>
                  <ul style={{ fontSize: '11px', color: '#333', lineHeight: '1.5', listStyle: 'none', padding: 0, margin: 0 }}>
                    {highestBlacklist && (
                      <li>— <strong>{highestBlacklist.label}</strong> has the highest blacklist rate at {Math.round((highestBlacklist.blacklisted/highestBlacklist.count)*100)}% ({highestBlacklist.blacklisted} of {highestBlacklist.count}).</li>
                    )}
                    {highestEmployed && (
                      <li>— <strong>{highestEmployed.label}</strong> has the highest employment rate at {Math.round((highestEmployed.employed/highestEmployed.count)*100)}% ({highestEmployed.employed} of {highestEmployed.count}).</li>
                    )}
                    <li>— <strong>{cohortBreakdown.length}</strong> cohorts represented in the staff directory.</li>
                    {over50Blacklist.length > 0 ? (
                      <li>— Cohorts with blacklist rate above 50%: <strong>{over50Blacklist.map(g => g.label).join(', ')}</strong>.</li>
                    ) : (
                      <li>— No cohort has a blacklist rate exceeding 50%.</li>
                    )}
                    <li>— Overall employment rate is <strong>{empRate}%</strong> ({employed} of {total} staff employed).</li>
                  </ul>
                </div>

              </div>
            </div>
          )
        })()}
      </div>

      {/* Add Staff Modal */}
      {showAddStaffModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-lg max-w-md w-full max-h-[90vh] overflow-y-auto">
            <div className="p-6">
              <h2 className="text-xl font-bold mb-4">Add Staff Member</h2>
              <form onSubmit={handleAddStaff} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Name *</label>
                  <input
                    type="text"
                    required
                    value={formData.name || ''}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-nestalk-primary"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Phone</label>
                  <input
                    type="text"
                    value={formData.phone || ''}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-nestalk-primary"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
                  <input
                    type="email"
                    value={formData.email || ''}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-nestalk-primary"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Role</label>
                  <input
                    type="text"
                    value={formData.role || ''}
                    onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-nestalk-primary"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Employment Status</label>
                  <select
                    value={formData.employment_status || ''}
                    onChange={(e) => setFormData({ ...formData, employment_status: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-nestalk-primary"
                  >
                    <option value="">Select...</option>
                    {employmentStatuses.map(status => (
                      <option key={status} value={status}>{status}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Salary</label>
                  <input
                    type="number"
                    value={formData.salary || ''}
                    onChange={(e) => setFormData({ ...formData, salary: e.target.value ? Number(e.target.value) : null })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-nestalk-primary"
                  />
                </div>
                <div className="flex items-center">
                  <input
                    type="checkbox"
                    id="signed_coc"
                    checked={formData.signed_coc || false}
                    onChange={(e) => setFormData({ ...formData, signed_coc: e.target.checked })}
                    className="h-4 w-4 text-nestalk-primary focus:ring-nestalk-primary border-gray-300 rounded"
                  />
                  <label htmlFor="signed_coc" className="ml-2 block text-sm text-gray-700">Signed CoC</label>
                </div>
                <div className="flex justify-end space-x-3 pt-4">
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddStaffModal(false)
                      setFormData({})
                    }}
                    className="px-4 py-2 text-gray-600 hover:text-gray-800"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-nestalk-primary text-white rounded-lg hover:bg-nestalk-primary/90"
                  >
                    Add Staff
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Edit Staff Modal */}
      {showEditModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-lg max-w-md w-full max-h-[90vh] overflow-y-auto">
            <div className="p-6">
              <h2 className="text-xl font-bold mb-4">Edit Staff Member</h2>
              <form onSubmit={handleEditStaff} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Name *</label>
                  <input
                    type="text"
                    required
                    value={formData.name || ''}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-nestalk-primary"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Phone</label>
                  <input
                    type="text"
                    value={formData.phone || ''}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-nestalk-primary"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
                  <input
                    type="email"
                    value={formData.email || ''}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-nestalk-primary"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Role</label>
                  <input
                    type="text"
                    value={formData.role || ''}
                    onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-nestalk-primary"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Employment Status</label>
                  <select
                    value={formData.employment_status || ''}
                    onChange={(e) => setFormData({ ...formData, employment_status: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-nestalk-primary"
                  >
                    <option value="">Select...</option>
                    {employmentStatuses.map(status => (
                      <option key={status} value={status}>{status}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Salary</label>
                  <input
                    type="number"
                    value={formData.salary || ''}
                    onChange={(e) => setFormData({ ...formData, salary: e.target.value ? Number(e.target.value) : null })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-nestalk-primary"
                  />
                </div>
                <div className="flex items-center">
                  <input
                    type="checkbox"
                    id="edit_signed_coc"
                    checked={formData.signed_coc || false}
                    onChange={(e) => setFormData({ ...formData, signed_coc: e.target.checked })}
                    className="h-4 w-4 text-nestalk-primary focus:ring-nestalk-primary border-gray-300 rounded"
                  />
                  <label htmlFor="edit_signed_coc" className="ml-2 block text-sm text-gray-700">Signed CoC</label>
                </div>
                <div className="flex justify-end space-x-3 pt-4">
                  <button
                    type="button"
                    onClick={() => {
                      setShowEditModal(false)
                      setSelectedStaff(null)
                      setFormData({})
                    }}
                    className="px-4 py-2 text-gray-600 hover:text-gray-800"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-nestalk-primary text-white rounded-lg hover:bg-nestalk-primary/90"
                  >
                    Save Changes
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Add Meeting Modal */}
      {showAddMeetingModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-lg max-w-md w-full">
            <div className="p-6">
              <h2 className="text-xl font-bold mb-4">Create Event</h2>
              <form onSubmit={(e) => { e.preventDefault(); setShowAddMeetingModal(false); setFormData({}) }} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Date *</label>
                  <input
                    type="date"
                    required
                    value={formData.date_time || ''}
                    onChange={(e) => setFormData({ ...formData, date_time: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-nestalk-primary"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Type</label>
                  <select
                    value={formData.meeting_type || ''}
                    onChange={(e) => setFormData({ ...formData, meeting_type: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-nestalk-primary"
                  >
                    <option value="">Select type...</option>
                    {meetingTypes.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Notes</label>
                  <textarea
                    value={formData.notes || ''}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                    rows={3}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-nestalk-primary"
                  />
                </div>
                <div className="flex justify-end space-x-3 pt-4">
                  <button type="button" onClick={() => { setShowAddMeetingModal(false); setFormData({}) }} className="px-4 py-2 text-gray-600 hover:text-gray-800">
                    Cancel
                  </button>
                  <button type="submit" className="px-4 py-2 bg-nestalk-primary text-white rounded-lg hover:bg-nestalk-primary/90">
                    Save Changes
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

