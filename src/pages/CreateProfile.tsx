import React, { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { Phone, MapPin, Briefcase, Calendar, CheckCircle, AlertCircle, User } from 'lucide-react'
import Logo from '../assets/Logo.png'
import { PhoneInput } from '../components/ui/PhoneInput'

interface ExistingCandidate {
  id: string
  name: string
  role: string
  status: string
  phone: string
}

interface QualificationState {
  qualified: boolean
  status: string
  reasons: string[]
}

export function CreateProfile() {
  // === STEP 0: Phone Check ===
  const [phoneCheck, setPhoneCheck] = useState('')
  const [existingCandidate, setExistingCandidate] = useState<ExistingCandidate | null>(null)

  // === QUALIFICATION STEPS (1-4) ===
  const [currentStep, setCurrentStep] = useState(0)
  const [loading, setLoading] = useState(false)
  
  const [dateOfBirth, setDateOfBirth] = useState('')
  const [workExperience, setWorkExperience] = useState({
    employer_name: '',
    location: '',
    start_date: '',
    end_date: '',
    still_working: false
  })
  const [referee1, setReferee1] = useState({ name: '', phone: '' })
  const [referee2, setReferee2] = useState({ name: '', phone: '' })

  // === QUALIFICATION RESULT (STEP 5) ===
  const [qualificationResult, setQualificationResult] = useState<QualificationState | null>(null)
  const [showContinueConfirm, setShowContinueConfirm] = useState(false)

  // === FULL PROFILE FORM (STEP 6+) ===
  const [profileSubmitted, setProfileSubmitted] = useState(false)
  const [fullFormData, setFullFormData] = useState({
    id_number: '',
    role: '',
    source: '',
    town: '',
    email: '',
    live_arrangement: '',
    work_schedule: '',
    employment_type: '',
    estate: '',
    address: '',
    apartment: '',
    marital_status: '',
    has_kids: null,
    kids_count: '',
    has_parents: '',
    expected_salary: '',
    off_day: '',
    next_of_kin_1_name: '',
    next_of_kin_1_phone: '',
    next_of_kin_1_location: '',
    next_of_kin_1_relationship: '',
    next_of_kin_2_name: '',
    next_of_kin_2_phone: '',
    next_of_kin_2_location: '',
    next_of_kin_2_relationship: '',
    has_siblings: null,
    dependent_siblings: '',
    education_level: '',
    notes: '',
    preferred_interview_date: ''
  })

  const roleOptions = ['Nanny', 'House Manager', 'Chef', 'Driver', 'Night Nurse', 'Caregiver', 'Housekeeper']
  const maritalOptions = ['Single', 'Married', 'Divorced', 'Widowed']
  const parentOptions = ['Both Parents', 'Single Parent', 'No Parents']
  const educationOptions = ['Primary', 'Secondary', 'College', 'University']
  const sourceOptions = ['TikTok', 'Facebook', 'Instagram', 'Google Search', 'Website', 'Referral', 'LinkedIn', 'Walk-in poster', 'Youtube', 'Referred By Church']

  const normalizePhone = (phone: string): string => {
    const cleaned = phone.replace(/\D/g, '')
    if (cleaned.startsWith('254')) return `+${cleaned}`
    if (cleaned.startsWith('07') || cleaned.startsWith('01')) return `+254${cleaned.substring(1)}`
    return phone
  }

  const calculateAge = (birthDateStr: string): number => {
    const birthDate = new Date(birthDateStr)
    const today = new Date()
    let age = today.getFullYear() - birthDate.getFullYear()
    const monthDiff = today.getMonth() - birthDate.getMonth()
    
    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
      age--
    }
    return age
  }

  const calculateKenyaYears = (): number => {
    if (!workExperience.employer_name || !workExperience.start_date) return 0
    
    const startYear = parseInt(workExperience.start_date.split('-')[0])
    const endYear = workExperience.still_working 
      ? new Date().getFullYear() 
      : parseInt(workExperience.end_date.split('-')[0] || new Date().getFullYear().toString())
    
    return Math.max(0, endYear - startYear)
  }

  const checkQualification = (): QualificationState => {
    const age = calculateAge(dateOfBirth)
    const kenyaYears = calculateKenyaYears()
    const hasReferee1 = !!(referee1.name && referee1.phone)
    const hasReferee2 = !!(referee2.name && referee2.phone)
    const totalReferees = (hasReferee1 ? 1 : 0) + (hasReferee2 ? 1 : 0)
    
    const excludedLocations = ['githurai', 'kibera', 'slums']
    const hasExcludedLocation = excludedLocations.some(excluded => 
      workExperience.location?.toLowerCase().includes(excluded)
    )
    
    const reasons: string[] = []
    let qualified = true

    // === AGE CHECK ===
    const ageOk24_46 = age >= 24 && age <= 46
    const ageOk24_48_with1ref = age >= 24 && age <= 48 && totalReferees === 1 && kenyaYears >= 1
    
    if (!ageOk24_46 && !ageOk24_48_with1ref) {
      reasons.push('Age must be 24-46 years (or 24-48 with 1 referee and 1+ year Kenya experience)')
      qualified = false
    }

    // === EXPERIENCE CHECK ===
    const exp2plus_noExcluded = kenyaYears > 2 && !hasExcludedLocation
    const exp1plus_noExcluded_with1ref = kenyaYears >= 1 && !hasExcludedLocation && totalReferees === 1
    
    if (!exp2plus_noExcluded && !exp1plus_noExcluded_with1ref) {
      if (kenyaYears <= 2) {
        reasons.push('Need more than 2 years Kenya experience (or 1+ year with 1 referee)')
      }
      if (hasExcludedLocation) {
        reasons.push('Experience location not acceptable (Githurai, Kibera, slums excluded)')
      }
      qualified = false
    }

    // === REFEREE CHECK ===
    const refereesOk2 = totalReferees === 2
    const refereesOk1_with_good_exp = totalReferees === 1 && exp1plus_noExcluded_with1ref
    
    if (!refereesOk2 && !refereesOk1_with_good_exp) {
      if (totalReferees === 0) {
        reasons.push('At least 1 referee required')
      } else if (totalReferees === 1) {
        reasons.push('Need either 2 referees OR 1 referee with 1+ year Kenya experience')
      }
      qualified = false
    }

    // === DETERMINE STATUS ===
    let status = 'Qualified'
    if (!qualified) {
      if (!ageOk24_46 && !ageOk24_48_with1ref) {
        status = 'Lost - Age'
      } else if ((!exp2plus_noExcluded && !exp1plus_noExcluded_with1ref) || hasExcludedLocation) {
        status = 'Lost - Experience'
      } else if (!refereesOk2 && !refereesOk1_with_good_exp) {
        status = 'Lost - No References'
      }
    }

    return { qualified, status, reasons }
  }

  const handlePhoneCheck = async () => {
    if (!phoneCheck.trim()) return
    
    setLoading(true)
    try {
      const normalizedPhone = normalizePhone(phoneCheck)
      const { data } = await supabase
        .from('niche_candidates')
        .select('id, name, role, status, phone')
        .eq('phone', normalizedPhone)
      
      if (data && data.length > 0) {
        setExistingCandidate(data[0])
      } else {
        setExistingCandidate(null)
        setCurrentStep(1)
      }
    } catch (error) {
      console.error('Error checking phone:', error)
      setExistingCandidate(null)
      setCurrentStep(1)
    } finally {
      setLoading(false)
    }
  }

  const handleQualificationNext = () => {
    if (currentStep < 4) {
      setCurrentStep(currentStep + 1)
    } else if (currentStep === 4) {
      // Final qualification check
      const result = checkQualification()
      setQualificationResult(result)
      setCurrentStep(5)
    }
  }

  const handleSaveCandidate = async (qualified: boolean) => {
    setLoading(true)
    try {
      const normalizedPhone = normalizePhone(phoneCheck)
      
      // Check if already exists
      const { data: existing } = await supabase
        .from('niche_candidates')
        .select('id')
        .eq('phone', normalizedPhone)
        .single()
      
      const candidateData = {
        name: fullFormData.next_of_kin_1_name || 'Unnamed',
        phone: normalizedPhone,
        role: fullFormData.role,
        town: fullFormData.town,
        source: fullFormData.source,
        status: qualificationResult?.status || 'Lost - Age',
        inquiry_date: new Date().toISOString().split('T')[0],
        qualification_notes: qualificationResult?.reasons.join(', ') || '',
        category: '2-Week Flagship',
        added_by: 'self',
        // Store qualification data
        date_of_birth: dateOfBirth,
        kenya_years_experience: calculateKenyaYears(),
        referee_1_name: referee1.name,
        referee_1_phone: referee1.phone,
        referee_2_name: referee2.name,
        referee_2_phone: referee2.phone,
        work_location: workExperience.location
      }

      if (existing) {
        await supabase
          .from('niche_candidates')
          .update(candidateData)
          .eq('id', existing.id)
      } else {
        await supabase
          .from('niche_candidates')
          .insert(candidateData)
      }

      if (qualified && currentStep >= 6) {
        // Also save full profile details if qualified
        const fullData = {
          ...candidateData,
          ...fullFormData,
          id_number: fullFormData.id_number,
          email: fullFormData.email,
          marital_status: fullFormData.marital_status,
          education_level: fullFormData.education_level
        }

        if (existing) {
          await supabase
            .from('niche_candidates')
            .update(fullData)
            .eq('phone', normalizedPhone)
        }
      }

      setProfileSubmitted(true)
    } catch (error: any) {
      console.error('Error saving candidate:', error)
      alert(error?.message || 'Error saving profile. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  // === RENDER: EXISTING CANDIDATE ===
  if (existingCandidate) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-xl p-8 max-w-md w-full">
          <div className="text-center mb-6">
            <img src={Logo} alt="Nestara Logo" className="w-16 h-16 mx-auto mb-4" />
            <h2 className="text-2xl font-bold text-gray-900 mb-2">Profile Found</h2>
          </div>
          
          <div className="space-y-4">
            <div className="bg-gray-50 p-4 rounded-lg">
              <div className="text-sm text-gray-600">Name</div>
              <div className="font-semibold">{existingCandidate.name}</div>
            </div>
            
            <div className="bg-gray-50 p-4 rounded-lg">
              <div className="text-sm text-gray-600">Role</div>
              <div className="font-semibold">{existingCandidate.role}</div>
            </div>

            <div className="bg-gray-50 p-4 rounded-lg">
              <div className="text-sm text-gray-600">Status</div>
              <div className="font-semibold">{existingCandidate.status}</div>
            </div>
          </div>
          
          <a
            href="https://linktr.ee/nestaralimited"
            target="_blank"
            rel="noopener noreferrer"
            className="w-full mt-6 text-white py-3 rounded-lg font-medium hover:opacity-90 transition-colors text-center block"
            style={{ backgroundColor: '#ae491e' }}
          >
            Be Part of Our Team
          </a>
        </div>
      </div>
    )
  }

  // === RENDER: NOT QUALIFIED ===
  if (qualificationResult && !qualificationResult.qualified && currentStep === 5) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-red-50 to-orange-100 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-xl p-8 max-w-md w-full text-center">
          <img src={Logo} alt="Nestara Logo" className="w-16 h-16 mx-auto mb-4" />
          <h2 className="text-2xl font-bold text-gray-900 mb-4">Not a Good Fit Right Now</h2>
          <p className="text-gray-600 mb-4">Sorry, you don't currently meet our requirements:</p>
          
          <div className="bg-red-50 p-4 rounded-lg mb-6">
            <ul className="text-left text-sm text-red-700 space-y-2">
              {qualificationResult.reasons.map((reason, i) => (
                <li key={i} className="flex items-start">
                  <span className="text-red-500 mr-2">•</span>
                  <span>{reason}</span>
                </li>
              ))}
            </ul>
          </div>
          
          <div className="bg-blue-50 p-4 rounded-lg mb-6">
            <p className="text-sm text-blue-700">
              <strong>Don't give up!</strong> You can reapply once you meet our requirements.
            </p>
          </div>

          <button
            onClick={() => handleSaveCandidate(false)}
            disabled={loading}
            className="w-full bg-gray-600 text-white py-3 rounded-lg font-medium hover:bg-gray-700 disabled:opacity-50 mb-3"
          >
            {loading ? 'Saving...' : 'Save & Exit'}
          </button>
          
          <a
            href="https://linktr.ee/nestaralimited"
            target="_blank"
            rel="noopener noreferrer"
            className="w-full text-white py-3 rounded-lg font-medium hover:opacity-90 transition-colors text-center block"
            style={{ backgroundColor: '#ae491e' }}
          >
            Be Part of Our Team
          </a>
        </div>
      </div>
    )
  }

  // === RENDER: QUALIFIED - CONGRATULATIONS ===
  if (qualificationResult && qualificationResult.qualified && currentStep === 5) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-green-50 to-blue-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-xl p-8 max-w-md w-full text-center">
          <div className="w-20 h-20 mx-auto mb-6 rounded-full flex items-center justify-center animate-pulse" style={{ backgroundColor: '#ae491e' }}>
            <CheckCircle className="w-12 h-12 text-white" />
          </div>
          <h2 className="text-3xl font-bold text-gray-900 mb-4">Congratulations!</h2>
          <div className="bg-white p-4 rounded-lg mb-6 shadow-sm border-2 border-green-200">
            <p className="text-green-700 font-medium text-lg mb-2">You qualify to become a Nestara Professional!</p>
            <p className="text-gray-600">Complete your full profile to move forward with the interview process.</p>
          </div>
          
          <button
            onClick={() => setShowContinueConfirm(true)}
            className="w-full py-4 text-white rounded-lg font-bold text-lg hover:opacity-90 transition-all transform hover:scale-105 shadow-lg"
            style={{ backgroundColor: '#ae491e' }}
          >
            Continue to Complete Profile
          </button>
          <p className="text-sm text-gray-500 mt-4 bg-yellow-50 p-2 rounded">This will take about 3-4 minutes to complete</p>
          
          {showContinueConfirm && (
            <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
              <div className="bg-white rounded-lg p-6 max-w-sm w-full">
                <h3 className="text-lg font-semibold mb-4">Continue to Full Application?</h3>
                <p className="text-gray-600 mb-6">You'll need to complete your full profile with personal and work details. This takes about 3-4 minutes.</p>
                <div className="flex gap-3">
                  <button
                    onClick={() => setShowContinueConfirm(false)}
                    className="flex-1 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50"
                  >
                    Stay Here
                  </button>
                  <button
                    onClick={() => {
                      setShowContinueConfirm(false)
                      setCurrentStep(6)
                    }}
                    className="flex-1 px-4 py-2 text-white rounded-lg hover:opacity-90"
                    style={{ backgroundColor: '#ae491e' }}
                  >
                    Continue
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    )
  }

  // === RENDER: PROFILE SUBMITTED ===
  if (profileSubmitted) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-xl p-8 max-w-md w-full text-center">
          <img src={Logo} alt="Nestara Logo" className="w-16 h-16 mx-auto mb-4" />
          <h2 className="text-2xl font-bold text-gray-900 mb-4">Welcome to Nestara Family!</h2>
          <p className="text-gray-600 mb-6">We'll call you after we review your application. Thank you for your patience.</p>
          
          <a
            href="https://linktr.ee/nestaralimited"
            target="_blank"
            rel="noopener noreferrer"
            className="w-full text-white py-3 rounded-lg font-medium hover:opacity-90 transition-colors block text-center"
            style={{ backgroundColor: '#ae491e' }}
          >
            Be Part of Our Team
          </a>
        </div>
      </div>
    )
  }

  // === RENDER: PHONE CHECK SCREEN (STEP 0) ===
  if (currentStep === 0) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-xl p-8 max-w-md w-full">
          <div className="text-center mb-8">
            <img src={Logo} alt="Nestara Logo" className="w-20 h-20 mx-auto mb-4" />
            <h1 className="text-3xl font-bold text-gray-900 mb-2">Join Our Team</h1>
            <p className="text-gray-600">Enter your phone number to get started</p>
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Phone Number</label>
              <PhoneInput
                value={phoneCheck}
                onChange={setPhoneCheck}
                placeholder="700123456"
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>
            
            <button
              onClick={handlePhoneCheck}
              disabled={loading || !phoneCheck.trim()}
              className="w-full text-white py-3 rounded-lg font-medium hover:opacity-90 disabled:opacity-50 transition-colors"
              style={{ backgroundColor: '#ae491e' }}
            >
              {loading ? 'Checking...' : 'Continue'}
            </button>
          </div>
        </div>
      </div>
    )
  }

  // === RENDER: QUALIFICATION CARDS (STEPS 1-4) ===
  if (currentStep >= 1 && currentStep <= 4) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-xl p-8 max-w-md w-full">
          {/* Progress indicator */}
          <div className="text-right mb-6 text-sm font-semibold text-gray-600">
            {currentStep}/4
          </div>

          <div className="text-center mb-8">
            <img src={Logo} alt="Nestara Logo" className="w-16 h-16 mx-auto mb-2" />
            <p className="text-gray-600 text-sm">Quick Qualification Screening</p>
          </div>

          {/* CARD 1: DATE OF BIRTH */}
          {currentStep === 1 && (
            <div className="space-y-6">
              <div>
                <h2 className="text-2xl font-bold text-gray-900 mb-2">When were you born?</h2>
                <p className="text-gray-600 text-sm">We require candidates between 24-46 years old</p>
              </div>
              
              <div>
                <input
                  type="date"
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {dateOfBirth && (
                <div className="bg-blue-50 p-4 rounded-lg">
                  <p className="text-sm text-gray-700">
                    <strong>Your Age:</strong> {calculateAge(dateOfBirth)} years
                  </p>
                </div>
              )}

              <button
                onClick={handleQualificationNext}
                disabled={!dateOfBirth}
                className="w-full px-4 py-3 text-white rounded-lg hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed"
                style={{ backgroundColor: '#ae491e' }}
              >
                Next
              </button>
            </div>
          )}

          {/* CARD 2: WORK EXPERIENCE */}
          {currentStep === 2 && (
            <div className="space-y-6">
              <div>
                <h2 className="text-2xl font-bold text-gray-900 mb-2">Your Kenya work experience</h2>
                <p className="text-gray-600 text-sm">We need more than 2 years from acceptable locations</p>
              </div>
              
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Employer Name *</label>
                  <input
                    type="text"
                    value={workExperience.employer_name}
                    onChange={(e) => setWorkExperience({ ...workExperience, employer_name: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                    placeholder="e.g., Nairobi Family Care"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Location/County *</label>
                  <input
                    type="text"
                    value={workExperience.location}
                    onChange={(e) => setWorkExperience({ ...workExperience, location: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                    placeholder="e.g., Westlands, Kilimani"
                  />
                  <p className="text-xs text-red-600 mt-1">Not: Githurai, Kibera, slums</p>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Start Date (Year-Month) *</label>
                  <input
                    type="month"
                    value={workExperience.start_date}
                    onChange={(e) => setWorkExperience({ ...workExperience, start_date: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <label className="flex items-center">
                  <input
                    type="checkbox"
                    checked={workExperience.still_working}
                    onChange={(e) => {
                      setWorkExperience({
                        ...workExperience,
                        still_working: e.target.checked,
                        end_date: e.target.checked ? '' : workExperience.end_date
                      })
                    }}
                    className="mr-2"
                  />
                  <span className="text-sm text-gray-700">I still work here</span>
                </label>

                {!workExperience.still_working && (
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">End Date (Year-Month) *</label>
                    <input
                      type="month"
                      value={workExperience.end_date}
                      onChange={(e) => setWorkExperience({ ...workExperience, end_date: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                )}
              </div>

              <div className="flex gap-3">
                <button
                  onClick={() => setCurrentStep(1)}
                  className="flex-1 px-4 py-3 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50"
                >
                  Back
                </button>
                <button
                  onClick={handleQualificationNext}
                  disabled={
                    !workExperience.employer_name ||
                    !workExperience.location ||
                    !workExperience.start_date ||
                    (!workExperience.still_working && !workExperience.end_date)
                  }
                  className="flex-1 px-4 py-3 text-white rounded-lg hover:opacity-90 disabled:opacity-50"
                  style={{ backgroundColor: '#ae491e' }}
                >
                  Next
                </button>
              </div>
            </div>
          )}

          {/* CARD 3: REFEREE 1 */}
          {currentStep === 3 && (
            <div className="space-y-6">
              <div>
                <h2 className="text-2xl font-bold text-gray-900 mb-2">Your first referee</h2>
                <p className="text-gray-600 text-sm">Provide a professional reference (at least 1 required)</p>
              </div>
              
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Referee Name *</label>
                  <input
                    type="text"
                    placeholder="Full Name"
                    value={referee1.name}
                    onChange={(e) => setReferee1({ ...referee1, name: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Referee Phone *</label>
                  <PhoneInput
                    value={referee1.phone}
                    onChange={(value) => setReferee1({ ...referee1, phone: value })}
                    placeholder="700123456"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div className="flex gap-3">
                <button
                  onClick={() => setCurrentStep(2)}
                  className="flex-1 px-4 py-3 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50"
                >
                  Back
                </button>
                <button
                  onClick={handleQualificationNext}
                  disabled={!referee1.name || !referee1.phone}
                  className="flex-1 px-4 py-3 text-white rounded-lg hover:opacity-90 disabled:opacity-50"
                  style={{ backgroundColor: '#ae491e' }}
                >
                  Next
                </button>
              </div>
            </div>
          )}

          {/* CARD 4: REFEREE 2 (Optional) */}
          {currentStep === 4 && (
            <div className="space-y-6">
              <div>
                <h2 className="text-2xl font-bold text-gray-900 mb-2">Your second referee</h2>
                <p className="text-gray-600 text-sm">Optional if you have 1+ year Kenya experience</p>
              </div>
              
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Referee Name</label>
                  <input
                    type="text"
                    placeholder="Full Name"
                    value={referee2.name}
                    onChange={(e) => setReferee2({ ...referee2, name: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Referee Phone</label>
                  <PhoneInput
                    value={referee2.phone}
                    onChange={(value) => setReferee2({ ...referee2, phone: value })}
                    placeholder="700123456"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div className="flex gap-3">
                <button
                  onClick={() => setCurrentStep(3)}
                  className="flex-1 px-4 py-3 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50"
                >
                  Back
                </button>
                <button
                  onClick={handleQualificationNext}
                  className="flex-1 px-4 py-3 text-white rounded-lg hover:opacity-90"
                  style={{ backgroundColor: '#ae491e' }}
                >
                  Check Results
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    )
  }

  // === RENDER: FULL PROFILE FORM (STEP 6+) ===
  if (currentStep >= 6) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 p-4">
        <div className="max-w-2xl mx-auto">
          <div className="bg-white rounded-2xl shadow-xl overflow-hidden">
            {/* Header */}
            <div className="text-white p-6" style={{ backgroundColor: '#ae491e' }}>
              <h1 className="text-2xl font-bold">Complete Your Profile</h1>
              <p className="text-orange-100">Step 2 of 2 - Full Details</p>
            </div>

            {/* Form Content */}
            <div className="p-8">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Personal Information */}
                <div>
                  <h3 className="text-lg font-semibold text-gray-900 mb-4 pb-2 border-b" style={{ borderColor: '#ae491e' }}>Personal Information</h3>
                  
                  <div className="space-y-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">ID Number *</label>
                      <input
                        type="text"
                        value={fullFormData.id_number}
                        onChange={(e) => setFullFormData({ ...fullFormData, id_number: e.target.value })}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                        placeholder="Your ID number"
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Role *</label>
                      <select
                        value={fullFormData.role}
                        onChange={(e) => setFullFormData({ ...fullFormData, role: e.target.value })}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="">Select Role</option>
                        {roleOptions.map(role => (
                          <option key={role} value={role}>{role}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Town/City *</label>
                      <input
                        type="text"
                        value={fullFormData.town}
                        onChange={(e) => setFullFormData({ ...fullFormData, town: e.target.value })}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                        placeholder="Your town/city"
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
                      <input
                        type="email"
                        value={fullFormData.email}
                        onChange={(e) => setFullFormData({ ...fullFormData, email: e.target.value })}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                        placeholder="your@email.com"
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Source</label>
                      <select
                        value={fullFormData.source}
                        onChange={(e) => setFullFormData({ ...fullFormData, source: e.target.value })}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="">How did you hear about us?</option>
                        {sourceOptions.map(source => (
                          <option key={source} value={source}>{source}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* Family Information */}
                <div>
                  <h3 className="text-lg font-semibold text-gray-900 mb-4 pb-2 border-b" style={{ borderColor: '#ae491e' }}>Family & Background</h3>
                  
                  <div className="space-y-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Marital Status</label>
                      <select
                        value={fullFormData.marital_status}
                        onChange={(e) => setFullFormData({ ...fullFormData, marital_status: e.target.value })}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="">Select</option>
                        {maritalOptions.map(option => (
                          <option key={option} value={option}>{option}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Do you have kids?</label>
                      <select
                        value={fullFormData.has_kids === null ? '' : fullFormData.has_kids ? 'yes' : 'no'}
                        onChange={(e) => setFullFormData({ ...fullFormData, has_kids: e.target.value === 'yes' ? true : e.target.value === 'no' ? false : null })}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="">Select</option>
                        <option value="yes">Yes</option>
                        <option value="no">No</option>
                      </select>
                    </div>

                    {fullFormData.has_kids && (
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Number of kids</label>
                        <input
                          type="number"
                          value={fullFormData.kids_count}
                          onChange={(e) => setFullFormData({ ...fullFormData, kids_count: e.target.value })}
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                          min="1"
                        />
                      </div>
                    )}

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Education Level</label>
                      <select
                        value={fullFormData.education_level}
                        onChange={(e) => setFullFormData({ ...fullFormData, education_level: e.target.value })}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="">Select</option>
                        {educationOptions.map(option => (
                          <option key={option} value={option}>{option}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Expected Salary</label>
                      <input
                        type="number"
                        value={fullFormData.expected_salary}
                        onChange={(e) => setFullFormData({ ...fullFormData, expected_salary: e.target.value })}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                        placeholder="Monthly salary in KES"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Next of Kin */}
              <div className="mt-8">
                <h3 className="text-lg font-semibold text-gray-900 mb-4 pb-2 border-b" style={{ borderColor: '#ae491e' }}>Next of Kin</h3>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <h4 className="font-medium text-gray-900 mb-3">First Next of Kin</h4>
                    <div className="space-y-3">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Name *</label>
                        <input
                          type="text"
                          value={fullFormData.next_of_kin_1_name}
                          onChange={(e) => setFullFormData({ ...fullFormData, next_of_kin_1_name: e.target.value })}
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Phone</label>
                        <PhoneInput
                          value={fullFormData.next_of_kin_1_phone}
                          onChange={(value) => setFullFormData({ ...fullFormData, next_of_kin_1_phone: value })}
                          placeholder="700123456"
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Relationship</label>
                        <input
                          type="text"
                          value={fullFormData.next_of_kin_1_relationship}
                          onChange={(e) => setFullFormData({ ...fullFormData, next_of_kin_1_relationship: e.target.value })}
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                          placeholder="e.g., Mother, Sister"
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <h4 className="font-medium text-gray-900 mb-3">Second Next of Kin</h4>
                    <div className="space-y-3">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Name</label>
                        <input
                          type="text"
                          value={fullFormData.next_of_kin_2_name}
                          onChange={(e) => setFullFormData({ ...fullFormData, next_of_kin_2_name: e.target.value })}
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Phone</label>
                        <PhoneInput
                          value={fullFormData.next_of_kin_2_phone}
                          onChange={(value) => setFullFormData({ ...fullFormData, next_of_kin_2_phone: value })}
                          placeholder="700123456"
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Relationship</label>
                        <input
                          type="text"
                          value={fullFormData.next_of_kin_2_relationship}
                          onChange={(e) => setFullFormData({ ...fullFormData, next_of_kin_2_relationship: e.target.value })}
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                          placeholder="e.g., Father, Brother"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Additional Info */}
              <div className="mt-8">
                <h3 className="text-lg font-semibold text-gray-900 mb-4 pb-2 border-b" style={{ borderColor: '#ae491e' }}>Additional Information</h3>
                
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Work Schedule Preference</label>
                    <input
                      type="text"
                      value={fullFormData.work_schedule}
                      onChange={(e) => setFullFormData({ ...fullFormData, work_schedule: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                      placeholder="e.g., Full-time, Part-time"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Preferred Interview Date</label>
                    <input
                      type="date"
                      value={fullFormData.preferred_interview_date}
                      onChange={(e) => setFullFormData({ ...fullFormData, preferred_interview_date: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Additional Notes</label>
                    <textarea
                      value={fullFormData.notes}
                      onChange={(e) => setFullFormData({ ...fullFormData, notes: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                      rows={3}
                      placeholder="Anything else you'd like us to know?"
                    />
                  </div>
                </div>
              </div>

              {/* Submit Buttons */}
              <div className="flex gap-3 mt-8">
                <button
                  onClick={() => setCurrentStep(5)}
                  className="flex-1 px-4 py-3 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50"
                >
                  Back
                </button>
                <button
                  onClick={() => handleSaveCandidate(true)}
                  disabled={loading || !fullFormData.id_number || !fullFormData.role || !fullFormData.town || !fullFormData.next_of_kin_1_name}
                  className="flex-1 px-4 py-3 text-white rounded-lg hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed"
                  style={{ backgroundColor: '#ae491e' }}
                >
                  {loading ? 'Submitting...' : 'Submit Profile'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return null
}
