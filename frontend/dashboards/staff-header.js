/**
 * Staff Dashboard - Common Header Component
 * 
 * Displays in every staff page:
 * - Logged-in Staff Name & Profile Picture
 * - Notifications Icon
 * - Current Live Time
 * - Logout Button
 */

(function () {
  'use strict';

  /**
   * Initialize the header with staff data.
   * Call this on every staff page after DOM is ready.
   */
  function initHeader() {
    populateHeaderFromStorage();
    startClock();
    bindLogout();
  }

  /**
   * Populate header fields from localStorage user data
   */
  function populateHeaderFromStorage() {
    const user = getStoredUser();
    if (!user) return;

    const displayName = user.name || user.fullName || 'Staff';
    const firstName = displayName.split(' ')[0];

    setText('headerStaffName', displayName);
    setText('headerGreetingName', firstName);
    setText('headerDropdownLabel', firstName);

    // Profile photo
    const photoEl = document.getElementById('headerProfilePhoto');
    if (photoEl && user.profilePhoto) {
      photoEl.src = user.profilePhoto;
      photoEl.onerror = () => { photoEl.style.display = 'none'; };
    }

    // Staff role/subtitle
    const roleEl = document.getElementById('headerStaffRole');
    if (roleEl) {
      roleEl.textContent = user.designation || user.subject || 'Staff Member';
    }
  }

  /**
   * Update header with live API data (more complete than localStorage)
   */
  function updateHeaderFromAPI(profileData) {
    if (!profileData) return;

    const fullName = profileData.fullName || profileData.firstName || 'Staff';
    setText('headerStaffName', fullName);
    setText('headerGreetingName', fullName.split(' ')[0]);
    setText('headerDropdownLabel', fullName.split(' ')[0]);

    const roleEl = document.getElementById('headerStaffRole');
    if (roleEl) {
      roleEl.textContent = profileData.designation || profileData.subject || 'Staff Member';
    }

    const photoEl = document.getElementById('headerProfilePhoto');
    if (photoEl && profileData.profilePhoto) {
      photoEl.src = profileData.profilePhoto;
      photoEl.onerror = () => { photoEl.style.display = 'none'; };
    }
  }

  /**
   * Start the live clock in the header
   */
  function startClock() {
    const clockEl = document.getElementById('headerClock');
    if (!clockEl) return;

    function update() {
      const now = new Date();
      clockEl.textContent = now.toLocaleTimeString('en-IN', {
        hour: '2-digit', minute: '2-digit', second: '2-digit',
        hour12: true,
      });
    }
    update();
    setInterval(update, 1000);
  }

  /**
   * Bind logout button(s) in the header
   */
  function bindLogout() {
    document.querySelectorAll('[data-staff-logout]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        if (typeof StaffCommon !== 'undefined') {
          StaffCommon.logout();
        } else {
          localStorage.removeItem('token');
          localStorage.removeItem('user');
          window.location.href = '../index.html';
        }
      });
    });
  }

  // ── Helpers ─────────────────────────────────────────────────────────
  function getStoredUser() {
    try {
      return JSON.parse(localStorage.getItem('user'));
    } catch {
      return null;
    }
  }

  function setText(id, value) {
    const el = document.getElementById(id);
    if (el) el.textContent = String(value ?? '—');
  }

  // ── Expose Globally ────────────────────────────────────────────────
  window.StaffHeader = {
    init: initHeader,
    updateFromAPI: updateHeaderFromAPI,
  };

  console.log('[StaffHeader] Component loaded.');
})();

