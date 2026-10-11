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

  const API_BASE = (typeof window !== 'undefined' && window.location && window.location.protocol.startsWith('http') && window.location.port && window.location.port !== '5000' && (window.location.port === '5500' || window.location.port === '3000' || window.location.port === '8080')) 
    ? 'http://localhost:5000/api' 
    : '/api';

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

  // A 401 can also mean that an individual action was rejected (for example,
  // an incorrect current password). Only discard the session when the server
  // says the bearer token itself is missing, invalid, or expired.
  function isInvalidSession(message) {
    return /no token|invalid token|token is not valid|token is not active|session has expired|jwt malformed|jwt expired/i.test(message || '');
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
        const text = await res.text().catch(() => 'Unknown error');
        let message = text;
        try {
          const parsed = JSON.parse(text);
          if (parsed?.message) message = parsed.message;
        } catch { /* Keep the response text. */ }
        if (res.status === 401 && isInvalidSession(message)) {
          console.warn('[StaffAPI] Session token is invalid or expired. Logging out.');
          forceLogout();
          return;
        }
        throw new Error(message || `Request failed (${res.status})`);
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
   * Fetch full notice content (title + full message, not truncated)
   */
  async function getNotice(id) {
    return apiCall(`/staff/notices/${id}`);
  }

  /**
   * Fetch this staff member's reply thread for a notice
   */
  async function getNoticeThread(id) {
    return apiCall(`/staff/notices/${id}/thread`);
  }

  /**
   * Reply to a notice
   */
  async function postNoticeReply(id, message) {
    return apiCall(`/staff/notices/${id}/thread`, {
      method: 'POST',
      body: JSON.stringify({ message }),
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

  // ═══════════════════════════════════════════════════════════════════
  // TEACHER CLASSROOM & STUDENT ATTENDANCE MODULE
  // All endpoints below are backed by backend/routes/staffClassroomRoutes.js
  // ═══════════════════════════════════════════════════════════════════

  /**
   * Fetch My Classes (assigned + teaching classes)
   * GET /staff/classroom/my-classes
   */
  async function getClassroomClasses() {
    return apiCall('/staff/classroom/my-classes');
  }

  /**
   * Create a teaching class
   * POST /staff/classroom/classes
   */
  async function createClassroomClass(data) {
    return apiCall('/staff/classroom/classes', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  /**
   * Update a teaching class
   * PUT /staff/classroom/classes/:id
   */
  async function updateClassroomClass(id, data) {
    return apiCall(`/staff/classroom/classes/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  /**
   * Archive a teaching class
   * DELETE /staff/classroom/classes/:id
   */
  async function archiveClassroomClass(id) {
    return apiCall(`/staff/classroom/classes/${id}`, {
      method: 'DELETE',
    });
  }

  /**
   * Get class detail + recent attendance
   * GET /staff/classroom/classes/:id
   */
  async function getClassroomClassDetail(id) {
    return apiCall(`/staff/classroom/classes/${id}`);
  }

  /**
   * Get students of a teaching class
   * GET /staff/classroom/classes/:id/students
   */
  async function getClassroomClassStudents(id) {
    return apiCall(`/staff/classroom/classes/${id}/students`);
  }

  /**
   * Search ERP students (already admitted by admin)
   * GET /staff/classroom/search-students?q=&admissionNumber=&rollNo=&email=&name=
   */
  async function searchClassroomStudents(params) {
    const q = new URLSearchParams(params || {}).toString();
    return apiCall(`/staff/classroom/search-students${q ? '?' + q : ''}`);
  }

  /**
   * Add students to a teaching class
   * POST /staff/classroom/classes/:id/students
   */
  async function addClassroomStudents(id, studentIds) {
    return apiCall(`/staff/classroom/classes/${id}/students`, {
      method: 'POST',
      body: JSON.stringify({ studentIds }),
    });
  }

  /**
   * Remove a student from a teaching class
   * DELETE /staff/classroom/classes/:id/students/:studentId
   */
  async function removeClassroomStudent(id, studentId) {
    return apiCall(`/staff/classroom/classes/${id}/students/${studentId}`, {
      method: 'DELETE',
    });
  }

  /**
   * Move a student to another teaching class (same teacher)
   * POST /staff/classroom/classes/:id/students/:studentId/move
   */
  async function moveClassroomStudent(id, studentId, targetClassId) {
    return apiCall(`/staff/classroom/classes/${id}/students/${studentId}/move`, {
      method: 'POST',
      body: JSON.stringify({ targetClassId }),
    });
  }

  /**
   * Get existing attendance for a date (or check if marked)
   * GET /staff/classroom/classes/:id/attendance?date=YYYY-MM-DD
   */
  async function getClassroomAttendanceForDate(id, params) {
    const q = new URLSearchParams(params || {}).toString();
    return apiCall(`/staff/classroom/classes/${id}/attendance${q ? '?' + q : ''}`);
  }

  /**
   * Save / Update attendance
   * POST /staff/classroom/classes/:id/attendance
   */
  async function saveClassroomAttendance(id, data) {
    return apiCall(`/staff/classroom/classes/${id}/attendance`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  /**
   * Attendance history (teacher scope)
   * GET /staff/classroom/attendance/history
   */
  async function getClassroomAttendanceHistory(params) {
    const q = new URLSearchParams(params || {}).toString();
    return apiCall(`/staff/classroom/attendance/history${q ? '?' + q : ''}`);
  }

  /**
   * Attendance statistics / monthly summary
   * GET /staff/classroom/attendance/stats
   */
  async function getClassroomAttendanceStats(params) {
    const q = new URLSearchParams(params || {}).toString();
    return apiCall(`/staff/classroom/attendance/stats${q ? '?' + q : ''}`);
  }

  /**
   * Get full student profile for teacher view
   * GET /staff/classroom/students/:studentId
   */
  async function getClassroomStudentProfile(studentId) {
    return apiCall(`/staff/classroom/students/${studentId}`);
  }

  // ── Admin monitoring endpoints ────────────────────────────────────
  /**
   * GET /admin/classroom/overview
   */
  async function getAdminClassroomOverview() {
    return apiCall('/admin/classroom/overview');
  }

  /**
   * GET /admin/classroom/classes
   */
  async function getAdminClassroomClasses(params) {
    const q = new URLSearchParams(params || {}).toString();
    return apiCall(`/admin/classroom/classes${q ? '?' + q : ''}`);
  }

  /**
   * GET /admin/classroom/attendance
   */
  async function getAdminClassroomAttendance(params) {
    const q = new URLSearchParams(params || {}).toString();
    return apiCall(`/admin/classroom/attendance${q ? '?' + q : ''}`);
  }

  /**
   * GET /admin/classroom/attendance/export (CSV)
   */
  async function exportAdminClassroomAttendance(params) {
    const q = new URLSearchParams(params || {}).toString();
    const token = getToken();
    const res = await fetch(`${API_BASE}/admin/classroom/attendance/export${q ? '?' + q : ''}`, {
      headers: { 'Authorization': `Bearer ${token}` },
    });
    if (!res.ok) {
      const text = await res.text().catch(() => 'Export failed');
      throw new Error(text);
    }
    return res.text();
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
    getNotice,
    getNoticeThread,
    postNoticeReply,
    // Classroom & attendance module
    getClassroomClasses,
    createClassroomClass,
    updateClassroomClass,
    archiveClassroomClass,
    getClassroomClassDetail,
    getClassroomClassStudents,
    searchClassroomStudents,
    addClassroomStudents,
    removeClassroomStudent,
    moveClassroomStudent,
    getClassroomAttendanceForDate,
    saveClassroomAttendance,
    getClassroomAttendanceHistory,
    getClassroomAttendanceStats,
    getClassroomStudentProfile,
    getAdminClassroomOverview,
    getAdminClassroomClasses,
    getAdminClassroomAttendance,
    exportAdminClassroomAttendance,
    // Core
    getToken,
    getUser,
    logout: forceLogout,
  };

  console.log('[StaffAPI] Service layer initialized.');
})();
