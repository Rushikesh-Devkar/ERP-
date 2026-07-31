/**
 * Staff Dashboard - Common Shared Utilities
 * 
 * Functions shared across all Staff Dashboard pages.
 * Includes: text escaping, date formatting, toast notifications, sidebar management.
 */

(function () {
  'use strict';

  // ── Text Utilities ──────────────────────────────────────────────────
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => 
    ({ '&': '&amp;', '<': '<', '>': '>', '"': '"', "'": '&#39;' }[c])
  );

  const setText = (id, value) => {
    const el = document.getElementById(id);
    if (el) el.textContent = String(value ?? '—');
  };

  const setHtml = (id, html) => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = html;
  };

  // ── Date/Time Formatting ────────────────────────────────────────────
  const formatDate = (d) => {
    if (!d) return '—';
    try {
      return new Date(d).toLocaleDateString('en-IN', {
        day: 'numeric', month: 'short', year: 'numeric',
      });
    } catch {
      return '—';
    }
  };

  const formatTime = (d) => {
    if (!d) return '—';
    try {
      return new Date(d).toLocaleTimeString('en-IN', {
        hour: '2-digit', minute: '2-digit',
      });
    } catch {
      return '—';
    }
  };

  const formatDateTime = (d) => {
    if (!d) return '—';
    try {
      return new Date(d).toLocaleString('en-IN', {
        day: 'numeric', month: 'short', year: 'numeric',
        hour: '2-digit', minute: '2-digit',
      });
    } catch {
      return '—';
    }
  };

  const getTodayDateString = () => {
    return new Date().toLocaleDateString('en-IN', {
      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
    });
  };

  const getGreeting = () => {
    const h = new Date().getHours();
    if (h < 12) return 'Good Morning ☀️';
    if (h < 17) return 'Good Afternoon 🌤️';
    if (h < 21) return 'Good Evening 🌆';
    return 'Good Night 🌙';
  };

  // ── Number Formatting ───────────────────────────────────────────────
  const formatNumber = (num) => {
    const n = Number(num || 0);
    try {
      return n.toLocaleString('en-IN');
    } catch {
      return String(n);
    }
  };

  // ── Toast Notification ──────────────────────────────────────────────
  let toastContainer = null;

  function ensureToastContainer() {
    if (!toastContainer) {
      toastContainer = document.createElement('div');
      toastContainer.className = 'staff-toast-container';
      toastContainer.style.cssText = `
        position: fixed; top: 20px; right: 20px; z-index: 99999;
        display: flex; flex-direction: column; gap: 10px;
        pointer-events: none;
      `;
      document.body.appendChild(toastContainer);
    }
    return toastContainer;
  }

  function showToast(message, type) {
    const container = ensureToastContainer();
    const toast = document.createElement('div');
    const bgColor = type === 'error' ? 'rgba(220,38,38,.92)' :
                    type === 'success' ? 'rgba(22,163,74,.92)' :
                    type === 'warning' ? 'rgba(217,119,6,.92)' :
                    'rgba(17,24,39,.92)';
    const icon = type === 'error' ? 'fa-circle-exclamation' :
                 type === 'success' ? 'fa-circle-check' :
                 type === 'warning' ? 'fa-triangle-exclamation' :
                 'fa-circle-info';

    toast.style.cssText = `
      pointer-events: auto; padding: 14px 20px; border-radius: 12px;
      background: ${bgColor}; color: #fff; font-weight: 600;
      backdrop-filter: blur(10px); border: 1px solid rgba(255,255,255,.12);
      display: flex; align-items: center; gap: 10px;
      box-shadow: 0 16px 40px rgba(0,0,0,.2);
      animation: staffToastIn 0.3s ease;
      font-size: 14px; min-width: 280px;
    `;
    toast.innerHTML = `<i class="fa-solid ${icon}"></i> ${esc(message)}`;
    container.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateX(30px)';
      toast.style.transition = 'all 0.3s ease';
      setTimeout(() => toast.remove(), 300);
    }, 3500);
  }

  // Inject toast animation
  if (!document.getElementById('staff-toast-style')) {
    const style = document.createElement('style');
    style.id = 'staff-toast-style';
    style.textContent = `
      @keyframes staffToastIn {
        from { opacity: 0; transform: translateX(30px); }
        to { opacity: 1; transform: translateX(0); }
      }
    `;
    document.head.appendChild(style);
  }

  // ── Sidebar Toggle ─────────────────────────────────────────────────
  function sidebarToggle() {
    const sidebar = document.getElementById('sidebar');
    if (!sidebar) return;
    sidebar.classList.toggle('sidebar-collapsed');
    const collapsed = sidebar.classList.contains('sidebar-collapsed');
    try {
      localStorage.setItem('sidebar-collapsed', String(collapsed));
    } catch { /* ignore */ }
  }

  function hydrateSidebarCollapse() {
    const sidebar = document.getElementById('sidebar');
    if (!sidebar) return;
    try {
      const val = localStorage.getItem('sidebar-collapsed');
      if (val === 'true') sidebar.classList.add('sidebar-collapsed');
      else sidebar.classList.remove('sidebar-collapsed');
    } catch { /* ignore */ }
  }

  // ── Active Nav Highlighting ─────────────────────────────────────────
  function setActiveNav(pageName) {
    document.querySelectorAll('[data-staff-nav]').forEach((el) => {
      const nav = el.getAttribute('data-staff-nav');
      el.classList.toggle('active', nav === pageName);
    });
  }

  // ── Logout ──────────────────────────────────────────────────────────
  function logout() {
    if (typeof StaffAPI !== 'undefined') {
      StaffAPI.logout();
    } else {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      window.location.href = '../index.html';
    }
  }

  // ── Expose Globally ────────────────────────────────────────────────
  window.StaffCommon = {
    esc,
    setText,
    setHtml,
    formatDate,
    formatTime,
    formatDateTime,
    formatNumber,
    getTodayDateString,
    getGreeting,
    showToast,
    sidebarToggle,
    hydrateSidebarCollapse,
    setActiveNav,
    logout,
  };

  console.log('[StaffCommon] Utilities loaded.');
})();

