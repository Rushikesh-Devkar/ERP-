/**
 * Staff Dashboard - Centralized API Service Layer
 * 
 * Every future module must use this service.
 * Do not call fetch() directly from multiple places.
 * 
 * Features:
 * - Centralized authentication (JWT token management)
 * - Unified error handling
 * - Automatic token expiry detection
 * - Graceful degradation
 */

(function () {
  'use strict';

  const API_BASE = 'http://localhost:5000/api';

  /**
   * Get the stored JWT token
   */
  function getToken() {
    return localStorage.getItem('token');
  }

  /**
   * Get the stored user data
   */
  function getUser() {
    try {
      return JSON.parse(localStorage.getItem('user'));
    } catch {
      return null;
    }
  }

  /**
   * Logout and redirect to login
   */
  function forceLogout() {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    window.location.href = '../index.html';
  }

  /**
   * Centralized API call function
   * 
   * @param {string} endpoint - API endpoint (e.g., '/staff/dashboard')
   * @param {object} options - Fetch options (method, body, headers, etc.)
   * @returns {Promise<any>} - Parsed JSON response
   * @throws {Error} - On network failure or non-OK response
   */
  async function apiCall(endpoint, options = {}) {
    const token = getToken();

    if (!token) {
      console.warn('[StaffAPI] No token found. Redirecting to login.');
      forceLogout();
      return;
    }

    const config = {
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      ...options,
    };

    // If body is FormData, remove Content-Type to let browser set it
    if (options.body instanceof FormData) {
      delete config.headers['Content-Type'];
    }

    try {
      const res = await fetch(`${API_BASE}${endpoint}`, config);

      if (!res.ok) {
        if (res.status === 401) {
          console.error('[StaffAPI] Token expired or invalid. Logging out.');
          forceLogout();
          return;
        }
        const text = await res.text().catch(() => 'Unknown error');
        throw new Error(text || `Request failed (${res.status})`);
      }

      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        return res.json();
      }
      return res.text();
    } catch (err) {
      if (err.name === 'TypeError' && err.message === 'Failed to fetch') {
        throw new Error('Network error: Unable to reach the server. Please check your connection.');
      }
      throw err;
    }
  }

  /**
   * Fetch staff profile (logged-in user only)
   */
  async function getProfile() {
    return apiCall('/staff/profile');
  }

  /**
   * Fetch dashboard summary
   */
  async function getDashboard() {
    return apiCall('/staff/dashboard');
  }

  /**
   * Fetch class/subject assignments
   */
  async function getAssignments() {
    return apiCall('/staff/assignments');
  }

  /**
   * Fetch timetable
   */
  async function getTimetable() {
    return apiCall('/staff/timetable');
  }

  /**
   * Fetch notifications
   */
  async function getNotifications() {
    return apiCall('/staff/notifications');
  }

  /**
   * Fetch students for a class/section
   */
  async function getStudents(params) {
    const q = new URLSearchParams(params || {}).toString();
    return apiCall(`/staff/students${q ? '?' + q : ''}`);
  }

  /**
   * Fetch staff attendance log
   */
  async function getStaffAttendance(params) {
    const q = new URLSearchParams(params || {}).toString();
    return apiCall(`/staff/staff-attendance${q ? '?' + q : ''}`);
  }

/**
   * Fetch leave requests for current staff
   */
  async function getLeaveRequests(params) {
    const q = new URLSearchParams(params || {}).toString();
    return apiCall(`/staff/leaves${q ? '?' + q : ''}`);
  }

  /**
   * Apply for leave
   */
  async function applyLeave(data) {
    return apiCall('/staff/leaves', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  /**
   * Get leave statistics
   */
  async function getLeaveStats() {
    return apiCall('/staff/leaves/stats');
  }

  /**
   * Get leave analytics
   */
  async function getLeaveAnalytics() {
    return apiCall('/staff/leaves/analytics');
  }

  /**
   * Cancel a leave request
   */
  async function cancelLeave(id) {
    return apiCall(`/staff/leaves/cancel/${id}`, {
      method: 'POST',
    });
  }

  /**
   * Update profile
   */
  async function updateProfile(data) {
    return apiCall('/staff/profile', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  /**
   * Change password
   */
  async function changePassword(data) {
    return apiCall('/staff/change-password', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  /**
   * Upload profile photo (FormData)
   */
  async function uploadProfilePhoto(formData) {
    return apiCall('/staff/upload-photo', {
      method: 'POST',
      body: formData,
    });
  }

  /**
   * Get login history
   */
  async function getLoginHistory() {
    return apiCall('/staff/login-history');
  }

  /**
   * Get school info
   */
  async function getSchoolInfo() {
    return apiCall('/staff/school');
  }

  /**
   * Mark notification as read
   */
  async function markNotificationRead(id) {
    return apiCall(`/staff/notifications/${id}/read`, {
      method: 'PATCH',
    });
  }

  /**
   * Mark all notifications as read
   */
  async function markAllNotificationsRead() {
    return apiCall('/staff/notifications/read-all', {
      method: 'POST',
    });
  }

/**
   * Fetch student attendance records
   */
  async function getStudentAttendance(params) {
    const q = new URLSearchParams(params || {}).toString();
    return apiCall(`/staff/student-attendance${q ? '?' + q : ''}`);
  }

  /**
   * Mark student attendance
   */
  async function markStudentAttendance(data) {
    return apiCall('/staff/student-attendance', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  /**
   * Update student attendance
   */
  async function updateStudentAttendance(id, data) {
    return apiCall(`/staff/student-attendance/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  // Expose globally
  window.StaffAPI = {
    apiCall,
    getProfile,
    getDashboard,
    getAssignments,
    getTimetable,
    getNotifications,
    getStudents,
    getStaffAttendance,
    getLeaveRequests,
    applyLeave,
    getLeaveStats,
    getLeaveAnalytics,
    cancelLeave,
    updateProfile,
    changePassword,
    uploadProfilePhoto,
    getLoginHistory,
    getSchoolInfo,
    markNotificationRead,
    markAllNotificationsRead,
    getToken,
    getUser,
    logout: forceLogout,
  };

  console.log('[StaffAPI] Service layer initialized.');
})();

