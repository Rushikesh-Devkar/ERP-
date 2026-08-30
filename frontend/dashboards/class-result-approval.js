/* Class Result Declaration - Admin Review Page
   Talks to the /api/admin/class-results/* endpoints (classResultAdminController.js)
*/

(function () {

  DashUI.ensureRole('admin');
  DashUI.setActiveNav('class_result_approval');

  let currentResultId = null;
  let currentResultStatus = null;

  const STATUS_META = {
    DRAFT: { label: 'Draft', cls: 'badge-soft' },
    SUBMITTED: { label: 'Submitted', cls: 'badge-amber' },
    UNDER_REVIEW: { label: 'Under Review', cls: 'badge-amber' },
    SENT_BACK: { label: 'Sent Back', cls: 'badge-red' },
    DECLARED: { label: 'Declared', cls: 'badge-green' },
  };

  function statusBadge(status) {
    const meta = STATUS_META[status] || { label: status, cls: 'badge-soft' };
    return `<span class="badge rounded-pill status-pill ${meta.cls}">${meta.label}</span>`;
  }

  function formatDate(value) {
    if (!value) return '—';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  // ============================================================
  // INIT
  // ============================================================

  async function init() {
    await Promise.all([loadStats(), loadResults()]);
  }

  // ============================================================
  // STATS (KPI cards)
  // ============================================================

  async function loadStats() {
    try {
      const stats = await DashAPI.apiCall('/admin/class-results/stats');
      document.getElementById('stat_submitted').textContent = stats.submitted ?? 0;
      document.getElementById('stat_underReview').textContent = stats.underReview ?? 0;
      document.getElementById('stat_sentBack').textContent = stats.sentBack ?? 0;
      document.getElementById('stat_declared').textContent = stats.declared ?? 0;
      document.getElementById('stat_total').textContent = stats.total ?? 0;
    } catch (err) {
      console.error('Failed to load stats:', err);
    }
  }

  // ============================================================
  // RESULTS LIST
  // ============================================================

  async function loadResults() {
    const tbody = document.getElementById('resultsTbody');
    tbody.innerHTML = '<tr><td colspan="8" class="text-center text-muted py-4">Loading...</td></tr>';

    try {
      const status = document.getElementById('filterStatus').value;
      const academicYear = document.getElementById('filterAcademicYear').value.trim();
      const examName = document.getElementById('filterExamName').value.trim();

      const params = new URLSearchParams();
      if (status) params.set('status', status);
      if (academicYear) params.set('academicYear', academicYear);
      if (examName) params.set('examName', examName);

      const query = params.toString();
      const data = await DashAPI.apiCall('/admin/class-results' + (query ? `?${query}` : ''));

      const results = data.results || [];
      document.getElementById('resultsCountLabel').textContent = `${results.length} result${results.length === 1 ? '' : 's'} found`;

      if (results.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" class="text-center text-muted py-4"><i class="fa-solid fa-inbox fs-3 mb-2 d-block"></i>No results found for the selected filters.</td></tr>';
        return;
      }

      tbody.innerHTML = results.map((r) => `
        <tr>
          <td class="fw-bold">${escapeHtml(r.className)}${r.sectionName ? ' - ' + escapeHtml(r.sectionName) : ''}</td>
          <td>${escapeHtml(r.examName)}<br><span class="text-muted small">${escapeHtml(r.academicYear)}</span></td>
          <td>${escapeHtml(r.teacherName) || '—'}</td>
          <td>${r.enteredCount}/${r.studentCount}</td>
          <td>${r.classAveragePercentage ? r.classAveragePercentage + '%' : '—'}</td>
          <td>${statusBadge(r.status)}</td>
          <td class="small text-muted">${formatDate(r.submittedAt)}</td>
          <td class="text-end">
            <button class="btn btn-sm btn-soft rounded-pill" onclick="ClassResultApproval.viewResult('${r.id}')">
              <i class="fa-solid fa-eye me-1"></i>View
            </button>
          </td>
        </tr>
      `).join('');

    } catch (err) {
      tbody.innerHTML = `<tr><td colspan="8" class="text-center text-danger py-4">Failed to load: ${escapeHtml(err.message)}</td></tr>`;
    }
  }

  // ============================================================
  // VIEW / REVIEW MODAL
  // ============================================================

  async function viewResult(id) {
    currentResultId = id;
    currentResultStatus = null;

    const modalEl = document.getElementById('viewResultModal');
    const modal = bootstrap.Modal.getOrCreateInstance(modalEl);
    const body = document.getElementById('viewModalBody');
    const footer = document.getElementById('viewModalFooter');

    body.innerHTML = '<div class="text-center text-muted py-5"><i class="fa-solid fa-spinner fa-spin fs-3"></i></div>';
    footer.innerHTML = '';
    modal.show();

    try {
      const data = await DashAPI.apiCall(`/admin/class-results/${id}`);
      const result = data.result;
      currentResultStatus = result.status;

      document.getElementById('viewModalTitle').innerHTML =
        `<i class="fa-solid fa-file-lines me-2"></i>${escapeHtml(result.classId?.name || '')} - ${escapeHtml(result.sectionId?.name || '')} · ${escapeHtml(result.examName)}`;

      const students = result.students || [];
      const subjectNames = students[0]?.subjects?.map((s) => s.subjectName) || [];

      const infoRow = `
        <div class="row g-3 mb-3">
          <div class="col-6 col-md-3"><div class="text-muted small">Academic Year</div><div class="fw-bold">${escapeHtml(result.academicYear)}</div></div>
          <div class="col-6 col-md-3"><div class="text-muted small">Teacher</div><div class="fw-bold">${escapeHtml(result.teacherId?.fullName || '—')}</div></div>
          <div class="col-6 col-md-3"><div class="text-muted small">Submitted On</div><div class="fw-bold">${formatDate(result.submittedAt)}</div></div>
          <div class="col-6 col-md-3"><div class="text-muted small">Status</div><div>${statusBadge(result.status)}</div></div>
        </div>
        ${result.status === 'SENT_BACK' && result.sendBackReason ? `
          <div class="alert alert-danger py-2 small mb-3"><i class="fa-solid fa-triangle-exclamation me-2"></i><strong>Sent back reason:</strong> ${escapeHtml(result.sendBackReason)}</div>
        ` : ''}
      `;

      const tableHead = `
        <tr>
          <th>Roll</th>
          <th>Student</th>
          ${subjectNames.map((s) => `<th>${escapeHtml(s)}</th>`).join('')}
          <th>Total</th>
          <th>%</th>
          <th>Grade</th>
          <th>Result</th>
        </tr>
      `;

      const tableRows = students.map((st) => `
        <tr>
          <td>${escapeHtml(st.rollNo)}</td>
          <td class="fw-bold">${escapeHtml(st.studentName)}</td>
          ${(st.subjects || []).map((sub) => `<td>${sub.marksObtained ?? '—'}/${sub.maxMarks}</td>`).join('')}
          <td class="fw-bold">${st.totalMarks ?? 0}/${st.totalMaxMarks ?? 0}</td>
          <td>${st.percentage ?? 0}%</td>
          <td>${escapeHtml(st.grade) || '—'}</td>
          <td><span class="badge rounded-pill ${st.resultStatus === 'FAIL' ? 'badge-red' : 'badge-green'}">${st.resultStatus || 'PENDING'}</span></td>
        </tr>
      `).join('');

      body.innerHTML = `
        ${infoRow}
        <div class="table-responsive">
          <table class="table table-modern table-sm marks-table align-middle">
            <thead>${tableHead}</thead>
            <tbody>${tableRows}</tbody>
          </table>
        </div>
        <div class="row g-3 mt-1">
          <div class="col-6 col-md-3"><div class="text-muted small">Class Average</div><div class="fw-bold">${result.classAveragePercentage ?? 0}%</div></div>
          <div class="col-6 col-md-3"><div class="text-muted small">Passed</div><div class="fw-bold text-success">${result.passedStudents ?? 0}</div></div>
          <div class="col-6 col-md-3"><div class="text-muted small">Failed</div><div class="fw-bold text-danger">${result.failedStudents ?? 0}</div></div>
          <div class="col-6 col-md-3"><div class="text-muted small">Total Students</div><div class="fw-bold">${result.totalStudents ?? students.length}</div></div>
        </div>
      `;

      renderFooterActions(result.status);

    } catch (err) {
      body.innerHTML = `<div class="alert alert-danger">${escapeHtml(err.message)}</div>`;
    }
  }

  function renderFooterActions(status) {
    const footer = document.getElementById('viewModalFooter');

    if (status === 'SUBMITTED') {
      footer.innerHTML = `
        <button type="button" class="btn btn-soft rounded-pill" data-bs-dismiss="modal">Close</button>
        <button type="button" class="btn btn-accent rounded-pill px-4" onclick="ClassResultApproval.startReview()">
          <i class="fa-solid fa-magnifying-glass me-2"></i>Start Review
        </button>
      `;
    } else if (status === 'UNDER_REVIEW') {
      footer.innerHTML = `
        <button type="button" class="btn btn-soft rounded-pill" data-bs-dismiss="modal">Close</button>
        <button type="button" class="btn btn-danger rounded-pill px-4" onclick="ClassResultApproval.openSendBack()">
          <i class="fa-solid fa-rotate-left me-2"></i>Send Back
        </button>
        <button type="button" class="btn btn-success rounded-pill px-4" onclick="ClassResultApproval.openDeclare()">
          <i class="fa-solid fa-bullhorn me-2"></i>Declare Result
        </button>
      `;
    } else {
      // DRAFT, SENT_BACK, DECLARED -> admin can only view, no action here
      footer.innerHTML = `
        <button type="button" class="btn btn-soft rounded-pill" data-bs-dismiss="modal">Close</button>
      `;
    }
  }

  // ============================================================
  // START REVIEW
  // ============================================================

  async function startReview() {
    if (!currentResultId) return;
    try {
      await DashAPI.apiCall(`/admin/class-results/${currentResultId}/review`, { method: 'POST' });
      await viewResult(currentResultId); // reload modal with new status
      await Promise.all([loadStats(), loadResults()]);
    } catch (err) {
      alert('Failed to start review: ' + err.message);
    }
  }

  // ============================================================
  // SEND BACK
  // ============================================================

  function openSendBack() {
    document.getElementById('sendBackReasonInput').value = '';
    bootstrap.Modal.getOrCreateInstance(document.getElementById('sendBackModal')).show();
  }

  async function confirmSendBack() {
    const reason = document.getElementById('sendBackReasonInput').value.trim();
    if (!reason) {
      alert('Please enter a reason for sending the result back.');
      return;
    }
    try {
      await DashAPI.apiCall(`/admin/class-results/${currentResultId}/send-back`, {
        method: 'POST',
        body: JSON.stringify({ reason })
      });
      bootstrap.Modal.getInstance(document.getElementById('sendBackModal')).hide();
      bootstrap.Modal.getInstance(document.getElementById('viewResultModal'))?.hide();
      await Promise.all([loadStats(), loadResults()]);
    } catch (err) {
      alert('Failed to send back: ' + err.message);
    }
  }

  // ============================================================
  // DECLARE
  // ============================================================

  function openDeclare() {
    bootstrap.Modal.getOrCreateInstance(document.getElementById('declareModal')).show();
  }

  async function confirmDeclare() {
    try {
      await DashAPI.apiCall(`/admin/class-results/${currentResultId}/declare`, { method: 'POST' });
      bootstrap.Modal.getInstance(document.getElementById('declareModal')).hide();
      bootstrap.Modal.getInstance(document.getElementById('viewResultModal'))?.hide();
      await Promise.all([loadStats(), loadResults()]);
    } catch (err) {
      alert('Failed to declare result: ' + err.message);
    }
  }

  // ============================================================
  // EXPORT
  // ============================================================

  window.ClassResultApproval = {
    init,
    loadStats,
    loadResults,
    viewResult,
    startReview,
    openSendBack,
    confirmSendBack,
    openDeclare,
    confirmDeclare,
  };

  document.addEventListener('DOMContentLoaded', init);

})();