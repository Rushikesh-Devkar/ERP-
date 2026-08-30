/* Class Requests - Admin Approval Page
   Talks to /api/admin/class-requests/* (adminClassRequestController.js)
*/

(function () {

  DashUI.ensureRole('admin');
  DashUI.setActiveNav('class_requests');

  let currentFilter = 'PENDING';
  let currentRejectId = null;

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function formatDate(value) {
    if (!value) return '—';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  // ============================================================
  // INIT
  // ============================================================

  async function init() {
    await Promise.all([loadStats(), loadRequests()]);
  }

  async function loadStats() {
    try {
      const stats = await DashAPI.apiCall('/admin/class-requests/stats');
      document.getElementById('stat_pending').textContent = stats.pending ?? 0;
      document.getElementById('stat_approved').textContent = stats.approved ?? 0;
      document.getElementById('stat_rejected').textContent = stats.rejected ?? 0;

      const badge = document.getElementById('sidebarPendingBadge');
      if (badge) {
        if (stats.pending > 0) {
          badge.textContent = stats.pending;
          badge.classList.remove('d-none');
        } else {
          badge.classList.add('d-none');
        }
      }
    } catch (err) {
      console.error('Failed to load stats:', err);
    }
  }

  function setFilter(status, btn) {
    currentFilter = status;
    document.querySelectorAll('#requestTabs .nav-link').forEach((el) => el.classList.remove('active'));
    if (btn) btn.classList.add('active');
    loadRequests();
  }

  async function loadRequests() {
    const tbody = document.getElementById('requestsTbody');
    tbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted py-4">Loading...</td></tr>';

    try {
      const data = await DashAPI.apiCall(`/admin/class-requests?status=${currentFilter}`);
      const requests = data.requests || [];

      if (requests.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted py-4"><i class="fa-solid fa-inbox fs-3 mb-2 d-block"></i>No requests found.</td></tr>';
        return;
      }

      tbody.innerHTML = requests.map((r) => `
        <tr>
          <td class="fw-bold">${escapeHtml(r.teacherName) || '—'}</td>
          <td>${escapeHtml(r.className)} - ${escapeHtml(r.section)}</td>
          <td>${escapeHtml(r.subject) || '—'}</td>
          <td>${escapeHtml(r.academicYear)}</td>
          <td class="small text-muted">${formatDate(r.requestedAt)}</td>
          <td>${statusBadge(r)}</td>
          <td class="text-end">
            ${actionButtons(r)}
          </td>
        </tr>
      `).join('');

    } catch (err) {
      tbody.innerHTML = `<tr><td colspan="7" class="text-center text-danger py-4">Failed to load: ${escapeHtml(err.message)}</td></tr>`;
    }
  }

  function statusBadge(r) {
    if (r.approvalStatus === 'APPROVED') return '<span class="badge rounded-pill status-pill badge-green">Approved</span>';
    if (r.approvalStatus === 'REJECTED') return '<span class="badge rounded-pill status-pill badge-red">Rejected</span>';
    return '<span class="badge rounded-pill status-pill badge-amber">Pending</span>';
  }

  function actionButtons(r) {
    if (r.approvalStatus === 'PENDING') {
      return `
        <button class="btn btn-sm btn-success rounded-pill me-1" onclick="ClassRequests.approve('${r.id}')">
          <i class="fa-solid fa-check me-1"></i>Approve
        </button>
        <button class="btn btn-sm btn-danger rounded-pill" onclick="ClassRequests.openReject('${r.id}')">
          <i class="fa-solid fa-xmark me-1"></i>Reject
        </button>
      `;
    }
    if (r.approvalStatus === 'REJECTED' && r.rejectionReason) {
      return `<span class="text-muted small">${escapeHtml(r.rejectionReason)}</span>`;
    }
    return `<span class="text-muted small">Approved on ${formatDate(r.approvedAt)}</span>`;
  }

  // ============================================================
  // APPROVE
  // ============================================================

  async function approve(id) {
    if (!confirm('Approve this class? The teacher will get full access immediately.')) return;
    try {
      await DashAPI.apiCall(`/admin/class-requests/${id}/approve`, { method: 'POST' });
      await Promise.all([loadStats(), loadRequests()]);
    } catch (err) {
      alert('Failed to approve: ' + err.message);
    }
  }

  // ============================================================
  // REJECT
  // ============================================================

  function openReject(id) {
    currentRejectId = id;
    document.getElementById('rejectReasonInput').value = '';
    bootstrap.Modal.getOrCreateInstance(document.getElementById('rejectModal')).show();
  }

  async function confirmReject() {
    const reason = document.getElementById('rejectReasonInput').value.trim();
    if (!reason) {
      alert('Please enter a reason for rejecting this request.');
      return;
    }
    try {
      await DashAPI.apiCall(`/admin/class-requests/${currentRejectId}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason })
      });
      bootstrap.Modal.getInstance(document.getElementById('rejectModal')).hide();
      await Promise.all([loadStats(), loadRequests()]);
    } catch (err) {
      alert('Failed to reject: ' + err.message);
    }
  }

  // ============================================================
  // EXPORT
  // ============================================================

  window.ClassRequests = {
    init,
    loadStats,
    loadRequests,
    setFilter,
    approve,
    openReject,
    confirmReject
  };

  document.addEventListener('DOMContentLoaded', init);

})();