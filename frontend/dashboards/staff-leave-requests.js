/**
 * Staff Leave Requests - Complete Module
 * Handles: Leave Dashboard, Application Form, History, Analytics
 */
(function () {
  'use strict';

  // ── State ──────────────────────────────────────────────────────────
  const state = {
    stats: null,
    leaves: [],
    analytics: null,
    leaveChart: null,
    filters: { year: '', status: '', search: '' },
  };

  const $ = (id) => document.getElementById(id);

  // ── Initialize ─────────────────────────────────────────────────────
  async function init() {
    try {
      await Promise.all([
        loadStats(),
        loadLeaves(),
        loadAnalytics(),
      ]);
      wireEventListeners();
    } catch (err) {
      console.error('[LeaveModule] Init error:', err);
      StaffCommon.showToast('Failed to load leave module: ' + err.message, 'error');
    }
  }

  // ── Load Statistics ────────────────────────────────────────────────
  async function loadStats() {
    try {
      state.stats = await StaffAPI.getLeaveStats();
      if (!state.stats) return;
      renderStats();
    } catch (err) {
      console.warn('[LeaveModule] Stats load error:', err);
    }
  }

  function renderStats() {
    const s = state.stats || {};
    StaffCommon.setText('statTotalLeaves', s.totalLeaves ?? 0);
    StaffCommon.setText('statLeaveBalance', s.leaveBalance ?? 0);
    StaffCommon.setText('statApprovedLeaves', s.approvedLeaves ?? 0);
    StaffCommon.setText('statRejectedLeaves', s.rejectedLeaves ?? 0);
    StaffCommon.setText('statPendingRequests', s.pendingRequests ?? 0);
    StaffCommon.setText('statLeavesThisMonth', s.leavesThisMonth ?? 0);
    StaffCommon.setText('statLeavesThisYear', s.leavesThisYear ?? 0);
    StaffCommon.setText('statLeavesUsed', s.leavesUsed ?? 0);
  }

  // ── Load Leave History ─────────────────────────────────────────────
  async function loadLeaves() {
    try {
      const params = {};
      if (state.filters.year) params.year = state.filters.year;
      if (state.filters.status) params.status = state.filters.status;
      if (state.filters.search) params.search = state.filters.search;

      const data = await StaffAPI.getLeaveRequests(params);
      state.leaves = Array.isArray(data) ? data : [];
      renderLeavesTable();
    } catch (err) {
      console.warn('[LeaveModule] Leaves load error:', err);
      const tbody = $('leaveHistoryBody');
      if (tbody) tbody.innerHTML = '<tr><td colspan="10" class="text-center text-danger">Failed to load leave history</td></tr>';
    }
  }

  function renderLeavesTable() {
    const tbody = $('leaveHistoryBody');
    if (!tbody) return;

    if (!state.leaves.length) {
      tbody.innerHTML = '<tr><td colspan="10" class="text-center text-muted">No leave requests found</td></tr>';
      return;
    }

    tbody.innerHTML = state.leaves.map(l => {
      const statusBadge = getStatusBadge(l.status);
      const canCancel = l.status === 'pending' || l.status === 'pending_teacher' || l.status === 'submitted';
      const docLink = l.supportingDocument
        ? `<a href="${StaffCommon.esc(l.supportingDocument)}" target="_blank" class="btn btn-sm btn-soft rounded-pill"><i class="fa-solid fa-download"></i></a>`
        : '<span class="text-muted">—</span>';

      return `
        <tr>
          <td>${l.createdAt ? StaffCommon.formatDate(l.createdAt) : '—'}</td>
          <td><span class="badge badge-soft rounded-pill">${StaffCommon.esc(l.leaveType)}</span></td>
          <td>${StaffCommon.esc(l.reason || '—')}</td>
          <td>${l.fromDate ? StaffCommon.formatDate(l.fromDate) : '—'} - ${l.toDate ? StaffCommon.formatDate(l.toDate) : '—'}</td>
          <td>${l.numberOfDays || l.totalDays || '—'}</td>
          <td>${statusBadge}</td>
          <td>${StaffCommon.esc(l.approvedByName || '—')}</td>
          <td>${l.approvedAt ? StaffCommon.formatDate(l.approvedAt) : '—'}</td>
          <td>${StaffCommon.esc(l.adminRemarks || '—')}</td>
          <td>${docLink}</td>
        </tr>
      `;
    }).join('');
  }

  function getStatusBadge(status) {
    const map = {
      'pending': '<span class="badge badge-amber rounded-pill"><i class="fa-solid fa-hourglass-half me-1"></i>Pending</span>',
      'pending_teacher': '<span class="badge badge-amber rounded-pill"><i class="fa-solid fa-hourglass-half me-1"></i>Pending (Teacher)</span>',
      'submitted': '<span class="badge badge-amber rounded-pill"><i class="fa-solid fa-hourglass-half me-1"></i>Submitted</span>',
      'approved': '<span class="badge badge-green rounded-pill"><i class="fa-solid fa-check me-1"></i>Approved</span>',
      'rejected': '<span class="badge badge-red rounded-pill"><i class="fa-solid fa-xmark me-1"></i>Rejected</span>',
      'cancelled': '<span class="badge badge-soft rounded-pill"><i class="fa-solid fa-ban me-1"></i>Cancelled</span>',
    };
    return map[status] || `<span class="badge badge-soft rounded-pill">${StaffCommon.esc(status)}</span>`;
  }

  // ── Load Analytics ─────────────────────────────────────────────────
  async function loadAnalytics() {
    try {
      state.analytics = await StaffAPI.getLeaveAnalytics();
      if (!state.analytics) return;
      renderAnalyticsChart();
      renderYearlyStats();
      renderLeaveTypeBreakdown();
    } catch (err) {
      console.warn('[LeaveModule] Analytics load error:', err);
    }
  }

  function renderAnalyticsChart() {
    const canvas = $('leaveChart');
    if (!canvas || !state.analytics?.monthlyChart) return;

    const ctx = canvas.getContext('2d');
    const data = state.analytics.monthlyChart;
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    if (state.leaveChart) {
      state.leaveChart.destroy();
    }

    state.leaveChart = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: months,
        datasets: [
          {
            label: 'Approved',
            data: data.map(d => d.approved),
            backgroundColor: 'rgba(34, 197, 94, 0.7)',
            borderColor: '#16a34a',
            borderWidth: 1,
          },
          {
            label: 'Rejected',
            data: data.map(d => d.rejected),
            backgroundColor: 'rgba(239, 68, 68, 0.7)',
            borderColor: '#dc2626',
            borderWidth: 1,
          },
          {
            label: 'Pending',
            data: data.map(d => d.pending),
            backgroundColor: 'rgba(245, 158, 11, 0.7)',
            borderColor: '#b45309',
            borderWidth: 1,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'top',
            labels: { font: { weight: 'bold' }, color: '#1b2a4a' },
          },
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: '#64748b', font: { weight: 'bold' } } },
          y: { beginAtZero: true, ticks: { stepSize: 1, color: '#64748b' }, grid: { color: 'rgba(27,42,74,0.06)' } },
        },
      },
    });
  }

  function renderYearlyStats() {
    const container = $('yearlyStatsContainer');
    if (!container || !state.analytics?.yearlyStats?.length) {
      if (container) container.innerHTML = '<div class="text-muted text-center py-3">No yearly data</div>';
      return;
    }
    container.innerHTML = state.analytics.yearlyStats.map(y => `
      <div class="d-flex align-items-center justify-content-between p-2" style="border-bottom:1px solid rgba(27,42,74,0.06);">
        <div class="fw-bold">${StaffCommon.esc(y._id)}</div>
        <div>
          <span class="badge badge-green rounded-pill me-1">${y.approved} Approved</span>
          <span class="badge badge-red rounded-pill me-1">${y.rejected} Rejected</span>
          <span class="badge badge-amber rounded-pill">${y.pending} Pending</span>
        </div>
      </div>
    `).join('');
  }

  function renderLeaveTypeBreakdown() {
    const container = $('leaveTypeBreakdown');
    if (!container || !state.analytics?.leaveTypeBreakdown?.length) {
      if (container) container.innerHTML = '<div class="text-muted text-center py-3">No data</div>';
      return;
    }
    container.innerHTML = state.analytics.leaveTypeBreakdown.map(t => `
      <div class="d-flex align-items-center justify-content-between p-2" style="border-bottom:1px solid rgba(27,42,74,0.06);">
        <div class="fw-bold">${StaffCommon.esc(t._id)}</div>
        <div>
          <span class="badge badge-soft rounded-pill me-1">${t.count} Total</span>
          <span class="badge badge-green rounded-pill">${t.approved} Approved</span>
        </div>
      </div>
    `).join('');
  }

  // ── Leave Application Form ─────────────────────────────────────────
  function calculateDays() {
    const from = $('leaveFromDate')?.value;
    const to = $('leaveToDate')?.value;
    const daysEl = $('leaveNumberOfDays');
    if (!from || !to || !daysEl) return;

    const f = new Date(from);
    const t = new Date(to);
    if (t < f) {
      daysEl.value = 0;
      return;
    }
    const diff = Math.floor((t - f) / (1000 * 60 * 60 * 24)) + 1;
    daysEl.value = Math.max(0, diff);
  }

  function validateLeaveForm() {
    const leaveType = $('leaveType')?.value;
    const fromDate = $('leaveFromDate')?.value;
    const toDate = $('leaveToDate')?.value;
    const reason = $('leaveReason')?.value?.trim();
    const emergencyContact = $('leaveEmergencyContact')?.value?.trim();
    const priority = $('leavePriority')?.value;

    // Reset errors
    document.querySelectorAll('.leave-form-error').forEach(el => el.remove());
    document.querySelectorAll('.is-invalid').forEach(el => el.classList.remove('is-invalid'));

    let isValid = true;
    const showError = (id, msg) => {
      const el = $(id);
      if (!el) return;
      el.classList.add('is-invalid');
      const error = document.createElement('div');
      error.className = 'leave-form-error text-danger small mt-1';
      error.style.fontWeight = '600';
      error.textContent = msg;
      el.parentNode.appendChild(error);
      isValid = false;
    };

    if (!leaveType) showError('leaveType', 'Please select a leave type');
    if (!fromDate) showError('leaveFromDate', 'Please select from date');
    if (!toDate) showError('leaveToDate', 'Please select to date');

    if (fromDate && toDate) {
      const f = new Date(fromDate);
      const t = new Date(toDate);
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      if (f < today) showError('leaveFromDate', 'From date cannot be in the past');
      if (t < f) showError('leaveToDate', 'To date must be after from date');
    }

    if (!reason) showError('leaveReason', 'Please provide a reason for leave');
    else if (reason.length < 10) showError('leaveReason', 'Reason must be at least 10 characters');

    if (!emergencyContact) showError('leaveEmergencyContact', 'Emergency contact is required');
    else if (!/^[+]?[\d\s()-]{7,20}$/.test(emergencyContact)) showError('leaveEmergencyContact', 'Please enter a valid phone number');

    if (!priority) showError('leavePriority', 'Please select priority');

    return isValid;
  }

  async function submitLeaveForm(e) {
    e.preventDefault();
    if (!validateLeaveForm()) return;

    const data = {
      leaveType: $('leaveType').value,
      fromDate: $('leaveFromDate').value,
      toDate: $('leaveToDate').value,
      numberOfDays: parseInt($('leaveNumberOfDays').value) || 1,
      reason: $('leaveReason').value.trim(),
      emergencyContact: $('leaveEmergencyContact').value.trim(),
      priority: $('leavePriority').value,
      remarks: $('leaveRemarks')?.value?.trim() || '',
    };

    try {
      const submitBtn = $('submitLeaveBtn');
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin me-2"></i>Submitting...';
      }

      const result = await StaffAPI.applyLeave(data);
      StaffCommon.showToast('Leave request submitted successfully!', 'success');

      // Reset form
      resetLeaveForm();

      // Reload data
      await Promise.all([
        loadStats(),
        loadLeaves(),
        loadAnalytics(),
      ]);

      // Switch to history tab
      const historyTab = document.querySelector('[data-leave-tab="history"]');
      if (historyTab) historyTab.click();
    } catch (err) {
      StaffCommon.showToast('Failed to submit leave: ' + err.message, 'error');
    } finally {
      const submitBtn = $('submitLeaveBtn');
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = '<i class="fa-solid fa-paper-plane me-2"></i>Submit Leave';
      }
    }
  }

  function resetLeaveForm() {
    ['leaveType', 'leaveFromDate', 'leaveToDate', 'leaveReason', 'leaveEmergencyContact', 'leaveRemarks'].forEach(id => {
      const el = $(id);
      if (el) el.value = '';
    });
    $('leaveNumberOfDays').value = '0';
    $('leavePriority').value = '';
    document.querySelectorAll('.leave-form-error').forEach(el => el.remove());
    document.querySelectorAll('.is-invalid').forEach(el => el.classList.remove('is-invalid'));
  }

  // ── Tab Switching ──────────────────────────────────────────────────
  function switchTab(tabName) {
    document.querySelectorAll('.leave-tab-pane').forEach(el => el.classList.add('d-none'));
    document.querySelectorAll('[data-leave-tab]').forEach(el => el.classList.remove('active'));

    const pane = $(`leaveTab${tabName.charAt(0).toUpperCase() + tabName.slice(1)}`);
    if (pane) pane.classList.remove('d-none');

    const tabBtn = document.querySelector(`[data-leave-tab="${tabName}"]`);
    if (tabBtn) tabBtn.classList.add('active');

    // If analytics tab, re-render chart
    if (tabName === 'analytics' && state.leaveChart) {
      state.leaveChart.resize();
    }
  }

  // ── Filter Handlers ────────────────────────────────────────────────
  function applyFilters() {
    state.filters.year = $('filterYear')?.value || '';
    state.filters.status = $('filterStatus')?.value || '';
    state.filters.search = $('filterSearch')?.value || '';
    loadLeaves();
  }

  function resetFilters() {
    state.filters = { year: '', status: '', search: '' };
    if ($('filterYear')) $('filterYear').value = '';
    if ($('filterStatus')) $('filterStatus').value = '';
    if ($('filterSearch')) $('filterSearch').value = '';
    loadLeaves();
  }

  // ── Export Leave History ───────────────────────────────────────────
  function exportLeaves(format) {
    if (!state.leaves.length) {
      StaffCommon.showToast('No leave data to export', 'warning');
      return;
    }

    const headers = ['Applied Date', 'Leave Type', 'Reason', 'Duration', 'Days', 'Status', 'Approved By', 'Approval Date', 'Remarks'];
    const rows = state.leaves.map(l => [
      l.createdAt ? new Date(l.createdAt).toLocaleDateString() : '',
      l.leaveType || '',
      l.reason || '',
      (l.fromDate ? new Date(l.fromDate).toLocaleDateString() : '') + ' - ' + (l.toDate ? new Date(l.toDate).toLocaleDateString() : ''),
      l.numberOfDays || l.totalDays || '',
      l.status || '',
      l.approvedByName || '',
      l.approvedAt ? new Date(l.approvedAt).toLocaleDateString() : '',
      l.adminRemarks || '',
    ]);

    if (format === 'csv') {
      const csv = [headers, ...rows].map(row => row.map(cell => `"${String(cell || '').replace(/"/g, '""')}"`).join(',')).join('\n');
      const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'leave-history.csv';
      a.click();
      URL.revokeObjectURL(a.href);
    } else {
      StaffCommon.showToast('Export ' + format + ' coming soon', 'info');
    }
  }

  // ── Wire Events ────────────────────────────────────────────────────
  function wireEventListeners() {
    // Date calculation
    $('leaveFromDate')?.addEventListener('change', calculateDays);
    $('leaveToDate')?.addEventListener('change', calculateDays);

    // Form submit
    $('leaveForm')?.addEventListener('submit', submitLeaveForm);

    // Reset button
    $('resetLeaveBtn')?.addEventListener('click', resetLeaveForm);

    // Cancel button
    $('cancelLeaveBtn')?.addEventListener('click', () => {
      if (confirm('Cancel this leave request? All entered data will be lost.')) {
        resetLeaveForm();
        StaffCommon.showToast('Form cleared', 'info');
      }
    });

    // Tab switching
    document.querySelectorAll('[data-leave-tab]').forEach(el => {
      el.addEventListener('click', () => switchTab(el.dataset.leaveTab));
    });

    // Filter buttons
    $('applyFiltersBtn')?.addEventListener('click', applyFilters);
    $('resetFiltersBtn')?.addEventListener('click', resetFilters);

    // Export buttons
    $('exportCsvBtn')?.addEventListener('click', () => exportLeaves('csv'));
    $('exportExcelBtn')?.addEventListener('click', () => exportLeaves('excel'));

    // Search input - debounced
    $('filterSearch')?.addEventListener('input', debounce(() => applyFilters(), 500));
  }

  function debounce(fn, delay) {
    let timer;
    return function (...args) {
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(this, args), delay);
    };
  }

  // ── Expose ─────────────────────────────────────────────────────────
  window.LeaveModule = {
    init,
    loadStats,
    loadLeaves,
    loadAnalytics,
    resetLeaveForm,
    applyFilters,
    resetFilters,
    switchTab,
  };

  // Auto-init on DOM ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  console.log('[StaffLeaveRequests] Module loaded.');
})();
