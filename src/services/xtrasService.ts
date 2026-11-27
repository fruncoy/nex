import { supabase } from '../lib/supabase'
import type { 
  XtrasClient, 
  XtrasRateCard,
  XtrasBooking,
  XtrasPackage,
  XtrasBookingStatusHistory,
  SchedulingConflict,
  StaffMember,
  ClientSource,
  ServiceCategory,
  HomeSize,
  PackageFrequency,
  BookingStatus
} from '../types/xtras'

// Type for creating a new client (excludes auto-generated fields)
export type CreateClientData = {
  name: string
  phone: string
  location?: string | null
  notes?: string | null
  source: ClientSource
}

// Type for updating a client (all fields optional except id)
export type UpdateClientData = Partial<Omit<XtrasClient, 'id' | 'created_at' | 'updated_at'>>

// Result types for operations
export type ClientResult = {
  success: boolean
  data?: XtrasClient
  error?: string
}

export type ClientsResult = {
  success: boolean
  data?: XtrasClient[]
  error?: string
}

// Result types for rate card operations
export type RateCardResult = {
  success: boolean
  data?: XtrasRateCard
  error?: string
}

export type RateCardsResult = {
  success: boolean
  data?: XtrasRateCard[]
  error?: string
}

export type PriceResult = {
  success: boolean
  price?: number
  error?: string
}

// Type for creating a new booking (excludes auto-generated fields)
export type CreateBookingData = {
  client_id?: string | null
  package_id?: string | null
  service_category: ServiceCategory
  home_size?: HomeSize | null
  package_frequency: PackageFrequency
  price: number
  booking_date: string
  start_time: string
  end_time: string
  staff_ids: string[]
  notes?: string | null
  created_by?: string | null
}

// Type for updating a booking (all fields optional except id)
export type UpdateBookingData = Partial<Omit<XtrasBooking, 'id' | 'created_at' | 'updated_at'>>

// Type for booking filters
export type BookingFilters = {
  status?: BookingStatus
  date_from?: string
  date_to?: string
  client_id?: string
  package_id?: string
  service_category?: ServiceCategory
}

// Result types for booking operations
export type BookingResult = {
  success: boolean
  data?: XtrasBooking
  error?: string
}

export type BookingsResult = {
  success: boolean
  data?: XtrasBooking[]
  error?: string
}

// Result type for status history operations
export type StatusHistoryResult = {
  success: boolean
  data?: XtrasBookingStatusHistory[]
  error?: string
}

// Result type for conflict detection operations
export type ConflictResult = {
  success: boolean
  data?: SchedulingConflict[]
  error?: string
}

// Result type for staff roster operations
export type StaffResult = {
  success: boolean
  data?: StaffMember[]
  error?: string
}

// Type for creating a new package (excludes auto-generated fields)
export type CreatePackageData = {
  client_id: string
  service_category: ServiceCategory
  home_size?: HomeSize | null
  package_frequency: PackageFrequency
  price_paid: number
}

// Type for updating a package (all fields optional except id)
export type UpdatePackageData = Partial<Omit<XtrasPackage, 'id' | 'created_at' | 'completed_at'>>

// Type for package filters
export type PackageFilters = {
  status?: 'active' | 'completed' | 'cancelled'
  client_id?: string
  service_category?: ServiceCategory
}

// Result types for package operations
export type PackageResult = {
  success: boolean
  data?: XtrasPackage
  error?: string
}

export type PackagesResult = {
  success: boolean
  data?: XtrasPackage[]
  error?: string
}

class XtrasService {
  // ============================================
  // CLIENT CRUD OPERATIONS
  // ============================================

  /**
   * Get a single client by ID
   */
  async getClient(id: string): Promise<ClientResult> {
    try {
      const { data, error } = await supabase
        .from('xtras_clients')
        .select('*')
        .eq('id', id)
        .single()

      if (error) {
        return {
          success: false,
          error: error.message
        }
      }

      return {
        success: true,
        data: data as XtrasClient
      }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error fetching client'
      }
    }
  }

  /**
   * Get a client by phone number (for repeat client detection)
   */
  async getClientByPhone(phone: string): Promise<ClientResult> {
    try {
      const { data, error } = await supabase
        .from('xtras_clients')
        .select('*')
        .eq('phone', phone)
        .single()

      if (error) {
        // No client found with this phone is not an error for repeat detection
        if (error.code === 'PGRST116') {
          return {
            success: true,
            data: undefined
          }
        }
        return {
          success: false,
          error: error.message
        }
      }

      return {
        success: true,
        data: data as XtrasClient
      }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error fetching client by phone'
      }
    }
  }

  /**
   * Get all clients
   */
  async getClients(): Promise<ClientsResult> {
    try {
      const { data, error } = await supabase
        .from('xtras_clients')
        .select('*')
        .order('created_at', { ascending: false })

      if (error) {
        return {
          success: false,
          error: error.message
        }
      }

      return {
        success: true,
        data: data as XtrasClient[]
      }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error fetching clients'
      }
    }
  }

  /**
   * Create a new client
   */
  async createClient(clientData: CreateClientData): Promise<ClientResult> {
    try {
      // Check if client with this phone already exists (repeat detection)
      const existingClient = await this.getClientByPhone(clientData.phone)
      
      const insertData = {
        ...clientData,
        is_repeat: existingClient.success && existingClient.data !== undefined,
        total_bookings: 0
      }

      const { data, error } = await supabase
        .from('xtras_clients')
        .insert(insertData)
        .select()
        .single()

      if (error) {
        return {
          success: false,
          error: error.message
        }
      }

      return {
        success: true,
        data: data as XtrasClient
      }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error creating client'
      }
    }
  }

  /**
   * Update an existing client
   */
  async updateClient(id: string, clientData: UpdateClientData): Promise<ClientResult> {
    try {
      const { data, error } = await supabase
        .from('xtras_clients')
        .update({
          ...clientData,
          updated_at: new Date().toISOString()
        })
        .eq('id', id)
        .select()
        .single()

      if (error) {
        return {
          success: false,
          error: error.message
        }
      }

      return {
        success: true,
        data: data as XtrasClient
      }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error updating client'
      }
    }
  }

  /**
   * Search clients by name or phone
   */
  async searchClients(query: string): Promise<ClientsResult> {
    try {
      const { data, error } = await supabase
        .from('xtras_clients')
        .select('*')
        .or(`name.ilike.%${query}%,phone.ilike.%${query}%`)
        .order('created_at', { ascending: false })

      if (error) {
        return {
          success: false,
          error: error.message
        }
      }

      return {
        success: true,
        data: data as XtrasClient[]
      }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error searching clients'
      }
    }
  }

  // ============================================
  // RATE CARD OPERATIONS
  // ============================================

  /**
   * Get all active rate cards
   */
  async getRateCards(): Promise<RateCardsResult> {
    try {
      const { data, error } = await supabase
        .from('xtras_rate_cards')
        .select('*')
        .eq('is_active', true)
        .order('service_category', { ascending: true })
        .order('home_size', { ascending: true })
        .order('package_frequency', { ascending: true })

      if (error) {
        return {
          success: false,
          error: error.message
        }
      }

      return {
        success: true,
        data: data as XtrasRateCard[]
      }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error fetching rate cards'
      }
    }
  }

  /**
   * Get a specific rate card by service category, home size, and frequency
   * homeSize can be null for specialized services (babysitting_session, meal_prep_session)
   */
  async getRateCard(
    serviceCategory: ServiceCategory,
    homeSize: HomeSize | null,
    frequency: PackageFrequency
  ): Promise<RateCardResult> {
    try {
      let query = supabase
        .from('xtras_rate_cards')
        .select('*')
        .eq('service_category', serviceCategory)
        .eq('package_frequency', frequency)
        .eq('is_active', true)

      // Handle null home_size for specialized services
      if (homeSize === null) {
        query = query.is('home_size', null)
      } else {
        query = query.eq('home_size', homeSize)
      }

      const { data, error } = await query.single()

      if (error) {
        return {
          success: false,
          error: error.message
        }
      }

      return {
        success: true,
        data: data as XtrasRateCard
      }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error fetching rate card'
      }
    }
  }

  /**
   * Calculate price for a booking based on service category, home size, and frequency
   * Returns 0 if no rate card is found
   */
  async calculatePrice(
    serviceCategory: ServiceCategory,
    homeSize: HomeSize | null,
    frequency: PackageFrequency
  ): Promise<PriceResult> {
    try {
      let query = supabase
        .from('xtras_rate_cards')
        .select('price')
        .eq('service_category', serviceCategory)
        .eq('package_frequency', frequency)
        .eq('is_active', true)

      // Handle null home_size for specialized services
      if (homeSize === null) {
        query = query.is('home_size', null)
      } else {
        query = query.eq('home_size', homeSize)
      }

      const { data, error } = await query.single()

      if (error) {
        // No rate card found - return 0 price but indicate the lookup was attempted
        return {
          success: true,
          price: 0
        }
      }

      return {
        success: true,
        price: data.price || 0
      }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error calculating price'
      }
    }
  }

  // ============================================
  // BOOKING CRUD OPERATIONS
  // ============================================

  /**
   * Get a single booking by ID with client and package relations
   */
  async getBooking(id: string): Promise<BookingResult> {
    try {
      const { data, error } = await supabase
        .from('xtras_bookings')
        .select(`
          *,
          client:xtras_clients(*),
          package:xtras_packages(*)
        `)
        .eq('id', id)
        .single()

      if (error) {
        return {
          success: false,
          error: error.message
        }
      }

      return {
        success: true,
        data: data as XtrasBooking
      }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error fetching booking'
      }
    }
  }

  /**
   * Get all bookings with optional filters
   */
  async getBookings(filters?: BookingFilters): Promise<BookingsResult> {
    try {
      let query = supabase
        .from('xtras_bookings')
        .select(`
          *,
          client:xtras_clients(*),
          package:xtras_packages(*)
        `)

      // Apply filters
      if (filters?.status) {
        query = query.eq('status', filters.status)
      }
      if (filters?.date_from) {
        query = query.gte('booking_date', filters.date_from)
      }
      if (filters?.date_to) {
        query = query.lte('booking_date', filters.date_to)
      }
      if (filters?.client_id) {
        query = query.eq('client_id', filters.client_id)
      }
      if (filters?.package_id) {
        query = query.eq('package_id', filters.package_id)
      }
      if (filters?.service_category) {
        query = query.eq('service_category', filters.service_category)
      }

      // Order by booking date (most recent first), then by start time
      query = query
        .order('booking_date', { ascending: false })
        .order('start_time', { ascending: true })

      const { data, error } = await query

      if (error) {
        return {
          success: false,
          error: error.message
        }
      }

      return {
        success: true,
        data: data as XtrasBooking[]
      }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error fetching bookings'
      }
    }
  }

  /**
   * Get all bookings for a specific date
   */
  async getBookingsByDate(date: string): Promise<BookingsResult> {
    try {
      const { data, error } = await supabase
        .from('xtras_bookings')
        .select(`
          *,
          client:xtras_clients(*),
          package:xtras_packages(*)
        `)
        .eq('booking_date', date)
        .order('start_time', { ascending: true })

      if (error) {
        return {
          success: false,
          error: error.message
        }
      }

      return {
        success: true,
        data: data as XtrasBooking[]
      }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error fetching bookings by date'
      }
    }
  }

  /**
   * Create a new booking
   */
  async createBooking(bookingData: CreateBookingData): Promise<BookingResult> {
    try {
      const insertData = {
        ...bookingData,
        status: 'pending' as BookingStatus,
        confirmed_at: null,
        completed_at: null
      }

      const { data, error } = await supabase
        .from('xtras_bookings')
        .insert(insertData)
        .select(`
          *,
          client:xtras_clients(*),
          package:xtras_packages(*)
        `)
        .single()

      if (error) {
        return {
          success: false,
          error: error.message
        }
      }

      return {
        success: true,
        data: data as XtrasBooking
      }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error creating booking'
      }
    }
  }

  /**
   * Update an existing booking
   */
  async updateBooking(id: string, bookingData: UpdateBookingData): Promise<BookingResult> {
    try {
      // Prepare update data with timestamps based on status changes
      const updateData: Record<string, unknown> = { ...bookingData }
      
      if (bookingData.status === 'confirmed' && !bookingData.confirmed_at) {
        updateData.confirmed_at = new Date().toISOString()
      }
      if (bookingData.status === 'completed' && !bookingData.completed_at) {
        updateData.completed_at = new Date().toISOString()
      }

      const { data, error } = await supabase
        .from('xtras_bookings')
        .update(updateData)
        .eq('id', id)
        .select(`
          *,
          client:xtras_clients(*),
          package:xtras_packages(*)
        `)
        .single()

      if (error) {
        return {
          success: false,
          error: error.message
        }
      }

      return {
        success: true,
        data: data as XtrasBooking
      }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error updating booking'
      }
    }
  }

  /**
   * Delete a booking
   */
  async deleteBooking(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const { error } = await supabase
        .from('xtras_bookings')
        .delete()
        .eq('id', id)

      if (error) {
        return {
          success: false,
          error: error.message
        }
      }

      return {
        success: true
      }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error deleting booking'
      }
    }
  }

  // ============================================
  // BOOKING STATUS MANAGEMENT
  // ============================================

  /**
   * Update booking status and record history
   * Status transitions: pending â†’ confirmed â†’ completed (or cancelled at any point)
   */
  async updateBookingRating(
    bookingId: string,
    rating: number,
    notes?: string | null
  ): Promise<BookingResult> {
    try {
      const { data, error } = await supabase
        .from('xtras_bookings')
        .update({ client_rating: rating, rating_notes: notes ?? null })
        .eq('id', bookingId)
        .select(`*, client:xtras_clients(*), package:xtras_packages(*)`)
        .single()
      if (error) return { success: false, error: error.message }
      return { success: true, data: data as XtrasBooking }
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : 'Unknown error' }
    }
  }

  async updateBookingStatus(
    bookingId: string,
    newStatus: BookingStatus,
    notes?: string | null,
    changedBy?: string | null
  ): Promise<BookingResult> {
    try {
      // First, get the current booking to capture the old status
      const { data: currentBooking, error: fetchError } = await supabase
        .from('xtras_bookings')
        .select('status')
        .eq('id', bookingId)
        .single()

      if (fetchError) {
        return {
          success: false,
          error: fetchError.message
        }
      }

      const oldStatus = currentBooking?.status as BookingStatus

      // Prepare update data with timestamp based on new status
      const updateData: Record<string, unknown> = { status: newStatus }
      
      if (newStatus === 'confirmed') {
        updateData.confirmed_at = new Date().toISOString()
      } else if (newStatus === 'completed') {
        updateData.completed_at = new Date().toISOString()
      }

      // Update the booking status
      const { data: updatedBooking, error: updateError } = await supabase
        .from('xtras_bookings')
        .update(updateData)
        .eq('id', bookingId)
        .select(`
          *,
          client:xtras_clients(*),
          package:xtras_packages(*)
        `)
        .single()

      if (updateError) {
        return {
          success: false,
          error: updateError.message
        }
      }

      // Record the status change in history
      const { error: historyError } = await supabase
        .from('xtras_booking_status_history')
        .insert({
          booking_id: bookingId,
          old_status: oldStatus,
          new_status: newStatus,
          changed_by: changedBy || null,
          notes: notes || null
        })

      if (historyError) {
        console.error('Failed to record status history:', historyError.message)
        // Don't fail the whole operation, just log the error
      }

      return {
        success: true,
        data: updatedBooking as XtrasBooking
      }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error updating booking status'
      }
    }
  }

  /**
   * Get status change history for a booking
   */
  async getBookingStatusHistory(bookingId: string): Promise<StatusHistoryResult> {
    try {
      const { data, error } = await supabase
        .from('xtras_booking_status_history')
        .select('*')
        .eq('booking_id', bookingId)
        .order('changed_at', { ascending: false })

      if (error) {
        return {
          success: false,
          error: error.message
        }
      }

      return {
        success: true,
        data: data as XtrasBookingStatusHistory[]
      }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error fetching status history'
      }
    }
  }

  // ============================================
  // PACKAGE CRUD OPERATIONS
  // ============================================

  /**
   * Calculate total visits based on package frequency
   * Weekly = 4 visits, Twice a week = 8 visits, Single = 1 visit
   */
  private calculateTotalVisits(frequency: PackageFrequency): number {
    switch (frequency) {
      case 'weekly':
        return 4
      case 'twice_a_week':
        return 8
      case 'single':
        return 1
      default:
        return 1
    }
  }

  /**
   * Get a single package by ID with client relation
   */
  async getPackage(id: string): Promise<PackageResult> {
    try {
      const { data, error } = await supabase
        .from('xtras_packages')
        .select(`
          *,
          client:xtras_clients(*)
        `)
        .eq('id', id)
        .single()

      if (error) {
        return {
          success: false,
          error: error.message
        }
      }

      return {
        success: true,
        data: data as XtrasPackage
      }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error fetching package'
      }
    }
  }

  /**
   * Get all packages with optional filters
   */
  async getPackages(filters?: PackageFilters): Promise<PackagesResult> {
    try {
      let query = supabase
        .from('xtras_packages')
        .select(`
          *,
          client:xtras_clients(*)
        `)

      // Apply filters
      if (filters?.status) {
        query = query.eq('status', filters.status)
      }
      if (filters?.client_id) {
        query = query.eq('client_id', filters.client_id)
      }
      if (filters?.service_category) {
        query = query.eq('service_category', filters.service_category)
      }

      // Order by created_at descending (most recent first)
      query = query.order('created_at', { ascending: false })

      const { data, error } = await query

      if (error) {
        return {
          success: false,
          error: error.message
        }
      }

      return {
        success: true,
        data: data as XtrasPackage[]
      }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error fetching packages'
      }
    }
  }

  /**
   * Get all active packages (for tracking)
   */
  async getActivePackages(): Promise<PackagesResult> {
    try {
      const { data, error } = await supabase
        .from('xtras_packages')
        .select(`
          *,
          client:xtras_clients(*)
        `)
        .eq('status', 'active')
        .order('created_at', { ascending: false })

      if (error) {
        return {
          success: false,
          error: error.message
        }
      }

      return {
        success: true,
        data: data as XtrasPackage[]
      }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error fetching active packages'
      }
    }
  }

  /**
   * Create a new package
   * Total visits is auto-calculated based on frequency (weekly=4, twice_a_week=8, single=1)
   */
  async createPackage(packageData: CreatePackageData): Promise<PackageResult> {
    try {
      const totalVisits = this.calculateTotalVisits(packageData.package_frequency)

      const insertData = {
        ...packageData,
        total_visits: totalVisits,
        visits_used: 0,
        status: 'active' as const,
        completed_at: null
      }

      const { data, error } = await supabase
        .from('xtras_packages')
        .insert(insertData)
        .select(`
          *,
          client:xtras_clients(*)
        `)
        .single()

      if (error) {
        return {
          success: false,
          error: error.message
        }
      }

      return {
        success: true,
        data: data as XtrasPackage
      }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error creating package'
      }
    }
  }

  /**
   * Update an existing package
   */
  async updatePackage(id: string, packageData: UpdatePackageData): Promise<PackageResult> {
    try {
      const { data, error } = await supabase
        .from('xtras_packages')
        .update(packageData)
        .eq('id', id)
        .select(`
          *,
          client:xtras_clients(*)
        `)
        .single()

      if (error) {
        return {
          success: false,
          error: error.message
        }
      }

      return {
        success: true,
        data: data as XtrasPackage
      }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error updating package'
      }
    }
  }

  /**
   * Increment visits_used when a booking is completed
   * Returns the updated package with new visits_used count
   */
  async incrementPackageVisits(packageId: string): Promise<PackageResult> {
    try {
      // First get the current package to get visits_used
      const { data: currentPackage, error: fetchError } = await supabase
        .from('xtras_packages')
        .select('visits_used, total_visits')
        .eq('id', packageId)
        .single()

      if (fetchError) {
        return {
          success: false,
          error: fetchError.message
        }
      }

      const currentVisits = (currentPackage as { visits_used: number; total_visits: number }).visits_used
      const totalVisits = (currentPackage as { visits_used: number; total_visits: number }).total_visits
      const newVisits = currentVisits + 1

      // Prepare update data
      const updateData: Record<string, unknown> = { visits_used: newVisits }

      // Auto-complete the package if all visits are used
      if (newVisits >= totalVisits) {
        updateData.status = 'completed'
        updateData.completed_at = new Date().toISOString()
      }

      // Update the package
      const { data, error } = await supabase
        .from('xtras_packages')
        .update(updateData)
        .eq('id', packageId)
        .select(`
          *,
          client:xtras_clients(*)
        `)
        .single()

      if (error) {
        return {
          success: false,
          error: error.message
        }
      }

      return {
        success: true,
        data: data as XtrasPackage
      }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error incrementing package visits'
      }
    }
  }

  /**
   * Mark a package as completed
   * Sets status to 'completed' and records completion timestamp
   */
  async completePackage(id: string): Promise<PackageResult> {
    try {
      const { data, error } = await supabase
        .from('xtras_packages')
        .update({
          status: 'completed',
          completed_at: new Date().toISOString()
        })
        .eq('id', id)
        .select(`
          *,
          client:xtras_clients(*)
        `)
        .single()

      if (error) {
        return {
          success: false,
          error: error.message
        }
      }

      return {
        success: true,
        data: data as XtrasPackage
      }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error completing package'
      }
    }
  }

  // ============================================
  // STAFF CONFLICT DETECTION
  // ============================================

  /**
   * Get all available staff for assignment dropdowns
   * Queries the existing staff table, excluding blacklisted members
   * Returns id, name, and phone for display
   */
  async getAvailableStaff(): Promise<StaffResult> {
    try {
      const { data, error } = await supabase
        .from('newstaff_members')
        .select('id, name, phone, cohort_label')
        .neq('employment_status', 'Blacklisted')
        .order('name')

      if (error) {
        return {
          success: false,
          error: error.message
        }
      }

      return {
        success: true,
        data: data as StaffMember[]
      }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error fetching available staff'
      }
    }
  }

  /**
   * Search staff by name for filtered dropdown
   * Queries the existing staff table, excluding blacklisted members
   * Returns matching staff ordered by name
   */
  async searchStaff(query: string): Promise<StaffResult> {
    try {
      const { data, error } = await supabase
        .from('newstaff_members')
        .select('id, name, phone')
        .neq('employment_status', 'Blacklisted')
        .ilike('name', `%${query}%`)
        .order('name')

      if (error) {
        return {
          success: false,
          error: error.message
        }
      }

      return {
        success: true,
        data: data as StaffMember[]
      }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error searching staff'
      }
    }
  }

  /**
   * Detect scheduling conflicts for a single staff member
   * Two time ranges overlap if: start1 < end2 AND end1 > start2
   * Excludes cancelled bookings from conflict check
   */
  async detectStaffConflicts(
    staffId: string,
    date: string,
    startTime: string,
    endTime: string
  ): Promise<ConflictResult> {
    try {
      // Query bookings where:
      // 1. The staff member is in staff_ids array
      // 2. The booking is on the same date
      // 3. The booking is not cancelled
      // 4. The time ranges overlap (start_time < endTime AND end_time > startTime)
      const { data: conflicts, error } = await supabase
        .from('xtras_bookings')
        .select(`
          id,
          start_time,
          end_time,
          client:xtras_clients(name)
        `)
        .contains('staff_ids', [staffId])
        .eq('booking_date', date)
        .neq('status', 'cancelled')
        .lt('start_time', endTime)
        .gt('end_time', startTime)

      if (error) {
        return {
          success: false,
          error: error.message
        }
      }

      // Get staff name for conflict details
      const staffName = await this.getStaffName(staffId)

      // Map conflicts to SchedulingConflict format
      const schedulingConflicts: SchedulingConflict[] = (conflicts || []).map(c => {
        // Handle Supabase relation - can be array or object
        const clientData = c.client as unknown
        const clientName = Array.isArray(clientData) 
          ? (clientData[0] as { name: string } | undefined)?.name || 'Unknown'
          : (clientData as { name: string } | null)?.name || 'Unknown'
        
        return {
          staffId,
          staffName,
          conflictingBooking: {
            id: c.id,
            clientName,
            startTime: c.start_time,
            endTime: c.end_time
          }
        }
      })

      return {
        success: true,
        data: schedulingConflicts
      }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error detecting staff conflicts'
      }
    }
  }

  /**
   * Detect scheduling conflicts for multiple staff members
   * Returns all conflicts found across all specified staff
   */
  async detectAllConflicts(
    staffIds: string[],
    date: string,
    startTime: string,
    endTime: string
  ): Promise<ConflictResult> {
    try {
      const allConflicts: SchedulingConflict[] = []

      // Check conflicts for each staff member
      for (const staffId of staffIds) {
        const result = await this.detectStaffConflicts(staffId, date, startTime, endTime)
        
        if (!result.success) {
          return {
            success: false,
            error: result.error
          }
        }

        if (result.data) {
          allConflicts.push(...result.data)
        }
      }

      return {
        success: true,
        data: allConflicts
      }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error detecting all conflicts'
      }
    }
  }

  /**
   * Helper method to get staff name from staff ID
   * This assumes staff data exists in the staff table or similar
   */
  private async getStaffName(staffId: string): Promise<string> {
    try {
      // Try to get staff name from the staff table
      const { data, error } = await supabase
        .from('newstaff_members')
        .select('name')
        .eq('id', staffId)
        .single()

      if (error || !data) {
        // Fallback: return the ID if staff name cannot be found
        return staffId
      }

      return (data as { name: string }).name || staffId
    } catch {
      // Fallback: return the ID if any error occurs
      return staffId
    }
  }

  // ============================================
  // STAFF AVAILABILITY CHECKS
  // ============================================

  /**
   * Check if a specific staff member is available for a given time slot.
   * A staff member is available if they have no booking conflicts for the time slot.
   * Reuses the existing detectStaffConflicts function.
   * 
   * @param staffId - The ID of the staff member to check
   * @param date - The date in YYYY-MM-DD format
   * @param startTime - The start time in HH:mm format
   * @param endTime - The end time in HH:mm format
   * @returns Object with isAvailable boolean and optionally conflicting bookings
   */
  async checkStaffAvailability(
    staffId: string,
    date: string,
    startTime: string,
    endTime: string
  ): Promise<{
    success: boolean
    isAvailable?: boolean
    conflicts?: SchedulingConflict[]
    error?: string
  }> {
    try {
      const result = await this.detectStaffConflicts(staffId, date, startTime, endTime)

      if (!result.success) {
        return {
          success: false,
          error: result.error
        }
      }

      const conflicts = result.data || []
      return {
        success: true,
        isAvailable: conflicts.length === 0,
        conflicts: conflicts.length > 0 ? conflicts : undefined
      }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error checking staff availability'
      }
    }
  }

  /**
   * Get all staff members who are available for a given time slot.
   * Filters out staff members who have booking conflicts.
   * 
   * @param date - The date in YYYY-MM-DD format
   * @param startTime - The start time in HH:mm format
   * @param endTime - The end time in HH:mm format
   * @returns List of available staff members
   */
  async getAvailableStaffForSlot(
    date: string,
    startTime: string,
    endTime: string
  ): Promise<StaffResult & { availableStaff?: StaffMember[] }> {
    try {
      // First get all available staff (excluding blacklisted)
      const staffResult = await this.getAvailableStaff()

      if (!staffResult.success || !staffResult.data) {
        return {
          success: false,
          error: staffResult.error
        }
      }

      const allStaff = staffResult.data
      const availableStaff: StaffMember[] = []

      // Check each staff member for conflicts
      for (const staff of allStaff) {
        const availabilityResult = await this.checkStaffAvailability(
          staff.id,
          date,
          startTime,
          endTime
        )

        if (!availabilityResult.success) {
          // Log error but continue checking other staff
          console.error(`Error checking availability for staff ${staff.id}:`, availabilityResult.error)
          continue
        }

        if (availabilityResult.isAvailable) {
          availableStaff.push(staff)
        }
      }

      return {
        success: true,
        data: availableStaff,
        availableStaff
      }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error getting available staff for slot'
      }
    }
  }
}

export const xtrasService = new XtrasService()

// ============================================
// VALIDATION HELPERS
// ============================================

/**
 * Determines if a booking requires 2 staff members based on service and home size.
 * Business rule: 3-Bedroom and 4-Bedroom houses with Housekeeping + Laundry require 2 staff.
 * 
 * @param serviceCategory - The type of service being booked
 * @param homeSize - The size of the home (can be null for specialized services)
 * @returns true if the booking requires 2 staff members
 */
export function requiresSecondStaff(
  serviceCategory: ServiceCategory,
  homeSize: HomeSize | null
): boolean {
  return (
    serviceCategory === 'housekeeping_laundry' &&
    (homeSize === '3_bedroom' || homeSize === '4_bedroom')
  )
}


