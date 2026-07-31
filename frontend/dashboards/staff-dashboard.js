/**
 * Staff Dashboard - Minimal Init Script
 * 
 * This file handles only:
 * - Auth guard (redirect to login if not authenticated)
 * - Sidebar collapse hydration
 * - Bootstrap component re-initialization
 * 
 * All page-specific logic lives in dedicated page files.
 * All shared utilities live in staff-api.js, staff-common.js, staff-header.js
 */

(function () {
  'use strict';

  /**
   * Re-initialize Bootstrap components after page load
   * (useful when navigating between pages)
   */
  function initBootstrapComponents() {
    // Re-init dropdowns
    if (typeof bootstrap !== 'undefined') {
      document.querySelectorAll('[data-bs-toggle="dropdown"]').forEach((el) => {
        try {
          new bootstrap.Dropdown(el);
        } catch (e) {
          // ignore duplicates
        }
      });
    }
  }

  /**
   * Initialize the dashboard on every page load
   */
  function init() {
    // Auth guard
    if (typeof DashUI !== 'undefined' && DashUI.ensureRole) {
      DashUI.ensureRole('staff');
    }

    // Sidebar collapse state
    StaffCommon.hydrateSidebarCollapse();

    // Header
    StaffHeader.init();

    // Bootstrap components
    initBootstrapComponents();

    console.log('[StaffDashboard] Init complete.');
  }

  // Run on DOM ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  // Expose reinit for use after dynamic content changes
  window.StaffDashboard = {
    reinit: initBootstrapComponents,
  };
})();

