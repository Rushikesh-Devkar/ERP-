/**
 * Exams & Results Management - Admin Console
 */
(function () {
  'use strict';

  let submissionsList = [];
  let currentReviewData = null;
  let activeActionId = null;

  let reviewModal = null;
  let rejectModal = null;
  let declareModal = null;
  let reopenModal = null;
  let createExamModal = null;

  function esc(v) {
    if (v === null || v === undefined) return '—';
    return String(v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  async function apiCall(endpoint, options = {}) {
    return DashAPI.apiCall(endpoint, options);
  }

  function getStatusBadge(status) {
    const s = String(status || 'DRAFT').toUpperCase();
    if (s === 'DECLARED' || s === 'PUBLISHED') {
      return '<span class="badge rounded-pill bg-success"><i class="fa-solid fa-circle-check me-1"></i>Declared</span>';
    }
    if (s === 'APPROVED') {
      return '<span class="badge rounded-pill bg-primary"><i class="fa-solid fa-check me-1"></i>Approved</span>';
    }
    if (s === 'UNDER_REVIEW') {
      return '<span class="badge rounded-pill bg-info text-dark"><i class="fa-solid fa-magnifying-glass me-1"></i>Under Review</span>';
    }
    if (s === 'SUBMITTED' || s === 'PENDING_APPROVAL') {
      return '<span class="badge rounded-pill bg-warning text-dark"><i class="fa-solid fa-clock me-1"></i>Pending Review</span>';
    }
    if (s === 'REJECTED' || s === 'SENT_BACK') {
      return '<span class="badge rounded-pill bg-danger"><i class="fa-solid fa-circle-xmark me-1"></i>Rejected</span>';
    }
    return '<span class="badge rounded-pill bg-secondary"><i class="fa-solid fa-pen me-1"></i>Draft</span>';
  }

  // Initialize page
  async function init() {
    await loadStats();
    await loadSubmissions();
    await loadExams();
  }

  // Load KPI Stats
  async function loadStats() {
    try {
      const stats = await apiCall('/admin/results/stats');
      const totalEl = document.getElementById('stat_total');
      const pendingEl = document.getElementById('stat_pending');
      const approvedEl = document.getElementById('stat_approved');
      const declaredEl = document.getElementById('stat_declared');

      if (totalEl) totalEl.textContent = stats.totalSubmissions || 0;
      if (pendingEl) pendingEl.textContent = stats.pendingReview || 0;
      if (approvedEl) approvedEl.textContent = stats.approved || 0;
      if (declaredEl) declaredEl.textContent = stats.declared || 0;
    } catch (err) {
      console.warn('Failed to load stats:', err.message);
    }
  }

  // Load submissions based on selected filter
  async function loadSubmissions() {
    const tbody = document.getElementById('submissionsTbody');
    const statusFilter = document.getElementById('filterStatus')?.value || '';
    if (!tbody) return;

    tbody.innerHTML = '<tr><td colspan="8" class="text-center text-muted py-4"><i class="fa-solid fa-spinner fa-spin me-2"></i>Loading result submissions...</td></tr>';

    try {
      const url = statusFilter ? `/admin/results?status=${encodeURIComponent(statusFilter)}` : '/admin/results';
      const data = await apiCall(url);
      submissionsList = Array.isArray(data) ? data : [];

      renderSubmissionsTable(submissionsList);
    } catch (err) {
      tbody.innerHTML = `<tr><td colspan="8" class="text-danger text-center py-4">Failed to load result submissions: ${esc(err.message)}</td></tr>`;
    }
  }

  // Filter submissions by search keyword locally
  function filterLocal() {
    const q = document.getElementById('searchKeyword')?.value.toLowerCase().trim() || '';
    if (!q) {
      renderSubmissionsTable(submissionsList);
      return;
    }

    const filtered = submissionsList.filter((r) => {
      const exam = (r.examId?.name || '').toLowerCase();
      const cls = (r.classId?.name || '').toLowerCase();
      const sec = (r.sectionId?.name || '').toLowerCase();
      const sub = (r.subjectId?.name || '').toLowerCase();
      const teacher = (r.teacherId?.fullName || r.submittedBy?.name || '').toLowerCase();
      return exam.includes(q) || cls.includes(q) || sec.includes(q) || sub.includes(q) || teacher.includes(q);
    });

    renderSubmissionsTable(filtered);
  }

  // Render Submissions Table
  function renderSubmissionsTable(list) {
    const tbody = document.getElementById('submissionsTbody');
    const countLabel = document.getElementById('submissionsCountLabel');
    if (countLabel) countLabel.textContent = `${list.length} submission${list.length === 1 ? '' : 's'} found`;
    if (!tbody) return;

    if (!list || list.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8" class="text-center text-muted py-4">No result submissions found matching the criteria.</td></tr>';
      return;
    }

    tbody.innerHTML = list.map((r) => {
      const status = r.status || 'DRAFT';
      const teacherName = r.teacherId?.fullName || r.submittedBy?.name || 'Assigned Teacher';
      const className = `${r.classId?.name || '—'} - ${r.sectionId?.name || '—'}`;
      const examName = r.examId?.name || '—';
      const subjectName = r.subjectId?.name || '—';
      const totalStuds = r.totalStudents || r.entries?.length || 0;
      const passed = r.passedStudents || 0;
      const avg = r.averagePercentage || 0;

      let actionBtns = `
        <button class="btn btn-sm btn-soft rounded-pill px-3 me-1" onclick="ExamsResultsUI.openReviewModal('${r._id}')">
          <i class="fa-solid fa-magnifying-glass me-1"></i>Review
        </button>
      `;

      if (status === 'SUBMITTED' || status === 'PENDING_APPROVAL' || status === 'UNDER_REVIEW') {
        actionBtns += `
          <button class="btn btn-sm btn-primary rounded-pill px-2 me-1" title="Approve Result" onclick="ExamsResultsUI.approveQuick('${r._id}')">
            <i class="fa-solid fa-check"></i>
          </button>
          <button class="btn btn-sm btn-success rounded-pill px-2 me-1" title="Declare Directly" onclick="ExamsResultsUI.openDeclareModal('${r._id}')">
            <i class="fa-solid fa-bullhorn"></i>
          </button>
          <button class="btn btn-sm btn-outline-danger rounded-pill px-2" title="Reject / Send Back" onclick="ExamsResultsUI.openRejectModal('${r._id}')">
            <i class="fa-solid fa-xmark"></i>
          </button>
        `;
      } else if (status === 'APPROVED') {
        actionBtns += `
          <button class="btn btn-sm btn-success rounded-pill px-3 me-1" onclick="ExamsResultsUI.openDeclareModal('${r._id}')">
            <i class="fa-solid fa-bullhorn me-1"></i>Declare Result
          </button>
          <button class="btn btn-sm btn-outline-danger rounded-pill px-2" title="Send Back" onclick="ExamsResultsUI.openRejectModal('${r._id}')">
            <i class="fa-solid fa-xmark"></i>
          </button>
        `;
      } else if (status === 'DECLARED' || status === 'PUBLISHED') {
        actionBtns += `
          <button class="btn btn-sm btn-soft rounded-pill px-2 me-1" title="Print Result Sheet" onclick="ExamsResultsUI.printClassSheet('${r._id}')">
            <i class="fa-solid fa-print"></i>
          </button>
          <button class="btn btn-sm btn-outline-warning rounded-pill px-2" title="Reopen for Correction" onclick="ExamsResultsUI.openReopenModal('${r._id}')">
            <i class="fa-solid fa-unlock"></i>
          </button>
        `;
      }

      return `
        <tr>
          <td><strong>${esc(r.academicYear)}</strong></td>
          <td><div class="fw-bold">${esc(examName)}</div></td>
          <td>${esc(className)}</td>
          <td>${esc(subjectName)}</td>
          <td>
            <div class="small fw-bold">${esc(teacherName)}</div>
            ${r.submittedAt ? `<div class="small text-muted">${new Date(r.submittedAt).toLocaleDateString('en-IN')}</div>` : ''}
          </td>
          <td>
            <div class="small">
              <strong>${totalStuds}</strong> Students | <span class="text-success">${passed} Passed</span>
            </div>
            <div class="small text-muted">Avg: <strong>${avg}%</strong></div>
          </td>
          <td>${getStatusBadge(status)}</td>
          <td><div class="d-flex align-items-center">${actionBtns}</div></td>
        </tr>`;
    }).join('');
  }

  // Open Full Review Modal
  async function openReviewModal(id) {
    activeActionId = id;
    if (!reviewModal) {
      reviewModal = new bootstrap.Modal(document.getElementById('reviewResultModal'));
    }

    const body = document.getElementById('reviewModalBody');
    const footer = document.getElementById('reviewModalFooter');
    body.innerHTML = '<div class="text-center py-5"><i class="fa-solid fa-spinner fa-spin fs-3"></i><div class="mt-2 text-muted">Loading submission details...</div></div>';
    footer.innerHTML = '<button type="button" class="btn btn-soft rounded-pill" data-bs-dismiss="modal">Close</button>';

    reviewModal.show();

    try {
      const data = await apiCall('/admin/results/' + id);
      currentReviewData = data;

      const examName = esc(data.examId?.name || 'Exam');
      const maxMarks = data.examId?.maxMarks || 100;
      const status = data.status || 'DRAFT';
      const teacherName = esc(data.teacherId?.fullName || data.submittedBy?.name || 'Teacher');

      const rows = (data.entries || []).map((e) => `
        <tr>
          <td><strong>${esc(e.rollNo)}</strong></td>
          <td>
            <div class="fw-bold text-white">${esc(e.studentName)}</div>
            ${e.admissionNumber ? `<small class="text-muted">Adm: ${esc(e.admissionNumber)}</small>` : ''}
          </td>
          <td><span class="badge badge-soft rounded-pill">${e.marksObtained} / ${e.maximumMarks || maxMarks}</span></td>
          <td><strong>${e.percentage}%</strong></td>
          <td><span class="badge ${e.grade === 'F' ? 'bg-danger' : 'bg-success'} rounded-pill">${esc(e.grade)}</span></td>
          <td><span class="badge ${e.resultStatus === 'PASS' ? 'badge-green' : 'badge-red'} rounded-pill">${esc(e.resultStatus)}</span></td>
          <td class="small text-muted">${esc(e.remarks || '—')}</td>
        </tr>`).join('');

      body.innerHTML = `
        <div class="d-flex align-items-center justify-content-between flex-wrap gap-2 pb-3 mb-3 border-bottom" style="border-color:rgba(255,255,255,.1)!important;">
          <div>
            <h5 class="text-white m-0">${examName} — ${esc(data.subjectId?.name || '')}</h5>
            <div class="text-muted small">Class: <strong>${esc(data.classId?.name || '')} - Section ${esc(data.sectionId?.name || '')}</strong> • Teacher: <strong>${teacherName}</strong> • Academic Year: <strong>${esc(data.academicYear)}</strong></div>
          </div>
          <div>${getStatusBadge(status)}</div>
        </div>

        ${data.rejectionReason || data.sendBackReason ? `
          <div class="alert alert-danger rounded-4 mb-3">
            <strong>Rejection / Feedback History:</strong> ${esc(data.rejectionReason || data.sendBackReason)}
          </div>` : ''}

        <div class="row g-2 mb-3">
          <div class="col-6 col-md-2">
            <div class="p-2 text-center card-glass rounded-3">
              <div class="small text-muted">Total Students</div>
              <div class="fw-bold fs-5 text-white">${data.totalStudents || data.entries?.length || 0}</div>
            </div>
          </div>
          <div class="col-6 col-md-2">
            <div class="p-2 text-center card-glass rounded-3">
              <div class="small text-muted">Passed</div>
              <div class="fw-bold fs-5 text-success">${data.passedStudents || 0}</div>
            </div>
          </div>
          <div class="col-6 col-md-2">
            <div class="p-2 text-center card-glass rounded-3">
              <div class="small text-muted">Failed</div>
              <div class="fw-bold fs-5 text-danger">${data.failedStudents || 0}</div>
            </div>
          </div>
          <div class="col-6 col-md-2">
            <div class="p-2 text-center card-glass rounded-3">
              <div class="small text-muted">Class Average</div>
              <div class="fw-bold fs-5 text-info">${data.averagePercentage || 0}%</div>
            </div>
          </div>
          <div class="col-6 col-md-2">
            <div class="p-2 text-center card-glass rounded-3">
              <div class="small text-muted">Highest Marks</div>
              <div class="fw-bold fs-5 text-warning">${data.highestMarks ?? '—'}</div>
            </div>
          </div>
          <div class="col-6 col-md-2">
            <div class="p-2 text-center card-glass rounded-3">
              <div class="small text-muted">Lowest Marks</div>
              <div class="fw-bold fs-5 text-muted">${data.lowestMarks ?? '—'}</div>
            </div>
          </div>
        </div>

        <div class="table-responsive" style="max-height:360px;">
          <table class="table table-modern align-middle mb-0" style="color:#f8fafc;">
            <thead>
              <tr>
                <th>Roll</th>
                <th>Student Name</th>
                <th>Marks Obtained</th>
                <th>Percentage</th>
                <th>Grade</th>
                <th>Result</th>
                <th>Remarks</th>
              </tr>
            </thead>
            <tbody>
              ${rows}
            </tbody>
          </table>
        </div>`;

      // Render Modal Action Footer
      let footerHtml = '<button type="button" class="btn btn-soft rounded-pill" data-bs-dismiss="modal">Close</button>';
      footerHtml += `
        <button type="button" class="btn btn-soft rounded-pill me-auto" onclick="ExamsResultsUI.printClassSheet('${data._id}')">
          <i class="fa-solid fa-print me-1"></i>Print BroadSheet
        </button>
      `;

      if (status === 'SUBMITTED' || status === 'PENDING_APPROVAL' || status === 'UNDER_REVIEW') {
        footerHtml += `
          <button type="button" class="btn btn-outline-danger rounded-pill px-3" onclick="ExamsResultsUI.openRejectModal('${data._id}')">
            <i class="fa-solid fa-xmark me-1"></i>Reject &amp; Send Back
          </button>
          <button type="button" class="btn btn-primary rounded-pill px-3" onclick="ExamsResultsUI.approveInModal('${data._id}')">
            <i class="fa-solid fa-check me-1"></i>Approve Result
          </button>
          <button type="button" class="btn btn-success rounded-pill px-4" onclick="ExamsResultsUI.openDeclareModal('${data._id}')">
            <i class="fa-solid fa-bullhorn me-1"></i>Declare &amp; Publish
          </button>
        `;
      } else if (status === 'APPROVED') {
        footerHtml += `
          <button type="button" class="btn btn-outline-danger rounded-pill px-3" onclick="ExamsResultsUI.openRejectModal('${data._id}')">
            <i class="fa-solid fa-xmark me-1"></i>Send Back
          </button>
          <button type="button" class="btn btn-success rounded-pill px-4" onclick="ExamsResultsUI.openDeclareModal('${data._id}')">
            <i class="fa-solid fa-bullhorn me-1"></i>Officially Declare Result
          </button>
        `;
      } else if (status === 'DECLARED' || status === 'PUBLISHED') {
        footerHtml += `
          <button type="button" class="btn btn-outline-warning rounded-pill px-3" onclick="ExamsResultsUI.openReopenModal('${data._id}')">
            <i class="fa-solid fa-unlock me-1"></i>Reopen for Correction
          </button>
        `;
      }

      footer.innerHTML = footerHtml;

      // Update KPI counter because viewing transitioned status to UNDER_REVIEW
      loadStats();
    } catch (err) {
      body.innerHTML = `<div class="alert alert-danger">Failed to load details: ${esc(err.message)}</div>`;
    }
  }

  // Quick Approve from Table
  async function approveQuick(id) {
    if (!confirm('Approve this result? Status will change to Approved (awaiting final declaration).')) return;
    try {
      await apiCall(`/admin/results/${id}/approve`, { method: 'POST' });
      DashUI.showToast('✅ Result approved successfully.', 'success');
      await loadStats();
      await loadSubmissions();
    } catch (err) {
      alert('Approval failed: ' + err.message);
    }
  }

  // Approve from within Review Modal
  async function approveInModal(id) {
    try {
      await apiCall(`/admin/results/${id}/approve`, { method: 'POST' });
      DashUI.showToast('✅ Result approved successfully.', 'success');
      if (reviewModal) reviewModal.hide();
      await loadStats();
      await loadSubmissions();
    } catch (err) {
      alert('Approval failed: ' + err.message);
    }
  }

  // Open Reject Modal
  function openRejectModal(id) {
    activeActionId = id;
    const input = document.getElementById('rejectReasonInput');
    if (input) input.value = '';
    if (!rejectModal) {
      rejectModal = new bootstrap.Modal(document.getElementById('rejectResultModal'));
    }
    rejectModal.show();
  }

  // Confirm Rejection
  async function confirmReject() {
    const reason = document.getElementById('rejectReasonInput')?.value.trim();
    if (!reason) {
      return alert('Please enter a reason for rejecting this result.');
    }

    try {
      await apiCall(`/admin/results/${activeActionId}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      });

      DashUI.showToast('Result rejected and sent back to teacher.', 'info');
      if (rejectModal) rejectModal.hide();
      if (reviewModal) reviewModal.hide();
      await loadStats();
      await loadSubmissions();
    } catch (err) {
      alert('Rejection failed: ' + err.message);
    }
  }

  // Open Declare Result Modal
  function openDeclareModal(id) {
    activeActionId = id;
    const detailsEl = document.getElementById('declareModalDetailsText');
    if (detailsEl) {
      detailsEl.textContent = 'This action will finalize the marks and immediately publish them to students and parents.';
    }
    if (!declareModal) {
      declareModal = new bootstrap.Modal(document.getElementById('declareResultModal'));
    }
    declareModal.show();
  }

  // Confirm Declaration
  async function confirmDeclare() {
    try {
      await apiCall(`/admin/results/${activeActionId}/declare`, { method: 'POST' });
      DashUI.showToast('🎉 Result officially declared and published!', 'success');
      if (declareModal) declareModal.hide();
      if (reviewModal) reviewModal.hide();
      await loadStats();
      await loadSubmissions();
    } catch (err) {
      alert('Declaration failed: ' + err.message);
    }
  }

  // Open Reopen Modal
  function openReopenModal(id) {
    activeActionId = id;
    const input = document.getElementById('reopenReasonInput');
    if (input) input.value = '';
    if (!reopenModal) {
      reopenModal = new bootstrap.Modal(document.getElementById('reopenResultModal'));
    }
    reopenModal.show();
  }

  // Confirm Reopen
  async function confirmReopen() {
    const reason = document.getElementById('reopenReasonInput')?.value.trim();
    if (!reason) {
      return alert('Please enter a reason for reopening this result.');
    }

    try {
      await apiCall(`/admin/results/${activeActionId}/reopen`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      });

      DashUI.showToast('Result reopened for teacher correction.', 'info');
      if (reopenModal) reopenModal.hide();
      if (reviewModal) reviewModal.hide();
      await loadStats();
      await loadSubmissions();
    } catch (err) {
      alert('Reopen failed: ' + err.message);
    }
  }

  // Print BroadSheet View
  async function printClassSheet(id) {
    try {
      let data = currentReviewData;
      if (!data || String(data._id) !== String(id)) {
        data = await apiCall('/admin/results/' + id);
      }

      const printable = document.getElementById('printableClassSheet');
      if (!printable) return;

      const examName = esc(data.examId?.name || 'Examination');
      const maxMarks = data.examId?.maxMarks || 100;
      const schoolName = esc(data.schoolName || 'School ERP');

      const rows = (data.entries || []).map((e) => `
        <tr>
          <td>${esc(e.rollNo)}</td>
          <td>${esc(e.studentName)}</td>
          <td>${e.marksObtained}</td>
          <td>${e.maximumMarks || maxMarks}</td>
          <td>${e.percentage}%</td>
          <td>${esc(e.grade)}</td>
          <td>${esc(e.resultStatus)}</td>
          <td>${esc(e.remarks || '')}</td>
        </tr>`).join('');

      printable.innerHTML = `
        <div class="p-4" style="background:#fff; color:#000; font-family:sans-serif;">
          <div class="text-center pb-3 border-bottom">
            <h2>${schoolName}</h2>
            <h4>Class BroadSheet &amp; Result Summary</h4>
            <p><strong>${examName}</strong> | Class: ${esc(data.classId?.name || '')} - Section ${esc(data.sectionId?.name || '')} | Subject: ${esc(data.subjectId?.name || '')} | Academic Year: ${esc(data.academicYear)}</p>
          </div>
          <div class="row my-3">
            <div class="col-4"><strong>Total Students:</strong> ${data.totalStudents || data.entries?.length || 0}</div>
            <div class="col-4"><strong>Passed:</strong> ${data.passedStudents || 0} (${data.averagePercentage || 0}% avg)</div>
            <div class="col-4"><strong>Status:</strong> ${data.status}</div>
          </div>
          <table class="table table-bordered table-sm" style="color:#000;">
            <thead>
              <tr style="background:#eee;">
                <th>Roll No</th>
                <th>Student Name</th>
                <th>Marks</th>
                <th>Max</th>
                <th>Percentage</th>
                <th>Grade</th>
                <th>Result</th>
                <th>Remarks</th>
              </tr>
            </thead>
            <tbody>
              ${rows}
            </tbody>
          </table>
          <div class="row pt-5 mt-5">
            <div class="col-4 text-center">___________________<br>Subject Teacher</div>
            <div class="col-4 text-center">___________________<br>Class Teacher</div>
            <div class="col-4 text-center">___________________<br>Principal / Controller</div>
          </div>
        </div>`;

      printable.classList.remove('d-none');
      window.print();
      printable.classList.add('d-none');
    } catch (err) {
      alert('Print failed: ' + err.message);
    }
  }

  // Load Exams list for Tab 2
  async function loadExams() {
    const tbody = document.getElementById('examsTbody');
    if (!tbody) return;

    try {
      const exams = await apiCall('/admin/exams');
      const list = Array.isArray(exams) ? exams : [];

      if (list.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" class="text-center text-muted py-4">No exams created yet.</td></tr>';
        return;
      }

      tbody.innerHTML = list.map((ex) => `
        <tr>
          <td><strong>${esc(ex.name)}</strong></td>
          <td>${ex.examDate ? new Date(ex.examDate).toLocaleDateString('en-IN') : '—'}</td>
          <td>${esc(ex.classId?.name || ex.classId)}</td>
          <td>${esc(ex.sectionId?.name || ex.sectionId)}</td>
          <td>${esc(ex.subjectId?.name || ex.subjectId)}</td>
          <td><span class="badge badge-soft rounded-pill">${ex.maxMarks || 100}</span></td>
        </tr>`).join('');
    } catch (err) {
      tbody.innerHTML = `<tr><td colspan="6" class="text-danger text-center py-4">Failed to load exams: ${esc(err.message)}</td></tr>`;
    }
  }

  // Open Create Exam Modal
  async function openCreateExamModal() {
    if (!createExamModal) {
      createExamModal = new bootstrap.Modal(document.getElementById('createExamModal'));
    }

    // Populate classes
    try {
      const classes = await apiCall('/admin/classes');
      const classSelect = document.getElementById('ex_class');
      if (classSelect) {
        classSelect.innerHTML = '<option value="">Select Class</option>' +
          (classes || []).map((c) => `<option value="${c._id}">${esc(c.name)}</option>`).join('');
      }

      // Populate subjects
      const subjects = await apiCall('/admin/subjects');
      const subSelect = document.getElementById('ex_subject');
      if (subSelect) {
        subSelect.innerHTML = '<option value="">Select Subject</option>' +
          (subjects || []).map((s) => `<option value="${s._id}">${esc(s.name)}</option>`).join('');
      }
    } catch (err) {
      console.warn('Load form data err:', err);
    }

    createExamModal.show();
  }

  // Handle Class change in Create Exam
  async function onExamClassChange() {
    const classId = document.getElementById('ex_class')?.value;
    const secSelect = document.getElementById('ex_section');
    if (!secSelect) return;

    secSelect.innerHTML = '<option value="">Loading sections...</option>';
    if (!classId) return;

    try {
      const sections = await apiCall('/admin/sections');
      const filtered = (sections || []).filter((s) => String(s.classId?._id || s.classId) === String(classId));
      secSelect.innerHTML = '<option value="">Select Section</option>' +
        filtered.map((s) => `<option value="${s._id}">${esc(s.name)}</option>`).join('');
    } catch (err) {
      secSelect.innerHTML = '<option value="">No sections found</option>';
    }
  }

  // Submit Create Exam
  async function submitCreateExam() {
    const academicYear = document.getElementById('ex_academicYear')?.value.trim();
    const name = document.getElementById('ex_name')?.value.trim();
    const classId = document.getElementById('ex_class')?.value;
    const sectionId = document.getElementById('ex_section')?.value;
    const subjectId = document.getElementById('ex_subject')?.value;
    const maxMarks = Number(document.getElementById('ex_maxMarks')?.value || 100);
    const examDate = document.getElementById('ex_date')?.value;

    if (!academicYear || !name || !classId || !sectionId || !subjectId || !examDate) {
      return alert('Please fill in all required fields');
    }

    try {
      await apiCall('/admin/exams', {
        method: 'POST',
        body: JSON.stringify({ academicYear, name, classId, sectionId, subjectId, maxMarks, examDate }),
      });

      DashUI.showToast('Exam created successfully!', 'success');
      if (createExamModal) createExamModal.hide();
      await loadExams();
    } catch (err) {
      alert('Failed to create exam: ' + err.message);
    }
  }

  // Global exports
  window.ExamsResultsUI = {
    init,
    loadStats,
    loadSubmissions,
    filterLocal,
    openReviewModal,
    approveQuick,
    approveInModal,
    openRejectModal,
    confirmReject,
    openDeclareModal,
    confirmDeclare,
    openReopenModal,
    confirmReopen,
    printClassSheet,
    loadExams,
    openCreateExamModal,
    onExamClassChange,
    submitCreateExam,
  };

  // Auto-init on load
  window.addEventListener('DOMContentLoaded', () => {
    init();
  });
})();
