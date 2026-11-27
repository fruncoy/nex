// Type definitions for the Xtras module

export type ServiceCategory = 
  | 'housekeeping_only'
  | 'housekeeping_laundry'
  | 'home_cook_daily'
  | 'meal_prep_session'
  | 'babysitting_session';

export type HomeSize = 
  | 'studio'
  | '1_bedroom'
  | '2_bedroom'
  | '3_bedroom'
  | '4_bedroom';

export type PackageFrequency = 
  | 'single'
  | 'weekly'
  | 'twice_a_week';

export type BookingStatus = 
  | 'pending'
  | 'confirmed'
  | 'completed'
  | 'cancelled';

export type ClientSource = 
  | 'instagram'
  | 'tiktok'
  | 'referral'
  | 'word_of_mouth'
  | 'sms_campaign';

export interface XtrasClient {
  id: string;
  name: string;
  phone: string;
  location: string | null;
  notes: string | null;
  source: ClientSource;
  is_repeat: boolean;
  first_booking_date: string | null;
  total_bookings: number;
  created_at: string;
  updated_at: string;
}

export interface XtrasRateCard {
  id: string;
  service_category: ServiceCategory;
  home_size: HomeSize | null;
  package_frequency: PackageFrequency;
  price: number;
  is_active: boolean;
  effective_from: string;
  created_at: string;
  updated_at: string;
  updated_by: string | null;
}

export interface XtrasPackage {
  id: string;
  client_id: string;
  service_category: ServiceCategory;
  home_size: HomeSize | null;
  package_frequency: PackageFrequency;
  total_visits: number;
  visits_used: number;
  price_paid: number;
  status: 'active' | 'completed' | 'cancelled';
  created_at: string;
  completed_at: string | null;
  client?: XtrasClient;
}

export interface XtrasBooking {
  id: string;
  client_id: string | null;
  package_id: string | null;
  service_category: ServiceCategory;
  home_size: HomeSize | null;
  package_frequency: PackageFrequency;
  price: number;
  booking_date: string;
  start_time: string;
  end_time: string;
  staff_ids: string[];
  status: BookingStatus;
  created_at: string;
  confirmed_at: string | null;
  completed_at: string | null;
  notes: string | null;
  created_by: string | null;
  client_rating: number | null;
  rating_notes: string | null;
  client?: XtrasClient;
  package?: XtrasPackage;
}

export interface XtrasBookingStatusHistory {
  id: string;
  booking_id: string;
  old_status: BookingStatus | null;
  new_status: BookingStatus;
  changed_at: string;
  changed_by: string | null;
  notes: string | null;
}

export interface SchedulingConflict {
  staffId: string;
  staffName: string;
  conflictingBooking: {
    id: string;
    clientName: string;
    startTime: string;
    endTime: string;
  };
}

// Staff member for Xtras assignment dropdowns
// References existing staff table (read-only)
export interface StaffMember {
  id: string;
  name: string;
  phone: string;
  cohort_label?: string | null;
}

export interface BookingFormData {
  // Step 1: Client Info
  clientId: string | null;
  clientName: string;
  clientPhone: string;
  clientLocation: string;
  clientSource: ClientSource;
  isRepeatClient: boolean;

  // Step 2: Service Details
  serviceCategory: ServiceCategory | '';
  homeSize: HomeSize | '';
  packageFrequency: PackageFrequency;

  // Step 3: Schedule
  bookingDate: string;
  startTime: string;
  endTime: string;

  // Step 4: Staff Assignment
  staffIds: string[];

  // Calculated
  price: number;
  requiresSecondStaff: boolean;

  // Optional metadata
  notes?: string | null;
}

