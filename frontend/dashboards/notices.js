/* Notices - Admin Page
   Talks to /api/admin/notices (create + list) and /api/admin/staff (picker)
   -- adminControllerExtended.js + adminController.js
*/

(function () {

  DashUI.ensureRole('admin');
  DashUI.setActiveNav('notices');

  let allStaff = [];
  let selectedStaffIds = new Set();
  let currentAudience = 'all'; // 'all' | 'specific'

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

  const TYPE_COLOR = {
    Notice: 'badge-soft',
    Event: 'badge-green',
    Meeting: 'badge-amber',
    Exam: 'badge-red'
  };

  // ============================================================
  // INIT
  // ============================================================

  async function init() {
    await Promise.all([loadStaffList(), loadPastNotices()]);
    document.getElementById('noticeForm').addEventListener('submit', submitNotice);
    document.getElementById('repliesReplyForm').addEventListener('submit', sendAdminReply);
  }

  // ============================================================
  // AUDIENCE TOGGLE (All Staff vs Specific Staff)
  // ============================================================

  function setAudience(mode) {
    currentAudience = mode;
    document.getElementById('pill_all').classList.toggle('active', mode === 'all');
    document.getElementById('pill_specific').classList.toggle('active', mode === 'specific');
    document.getElementById('staffPickerWrap').classList.toggle('d-none', mode !== 'specific');
  }

  // ============================================================
  // STAFF PICKER
  // ============================================================

  async function loadStaffList() {
    try {
      const data = await DashAPI.apiCall('/admin/staff');
      allStaff = Array.isArray(data) ? data : (data.staff || data.data || []);
      renderStaffList(allStaff);
    } catch (err) {
      document.getElementById('staffPickerBox').innerHTML =
        `<div class="text-center text-danger py-3">Failed to load staff: ${escapeHtml(err.message)}</div>`;
    }
  }

  function renderStaffList(list) {
    const box = document.getElementById('staffPickerBox');

    if (!list.length) {
      box.innerHTML = '<div class="text-center text-muted py-3">No staff found.</div>';
      return;
    }

    box.innerHTML = list.map((s) => {
      const id = s._id;
      const name = s.fullName || s.userId?.name || 'Unnamed';
      const meta = [s.designation, s.department].filter(Boolean).join(' • ') || s.employeeId || '';
      const checked = selectedStaffIds.has(id) ? 'checked' : '';

      return `
        <label class="staff-pick-row" for="staff_${id}">
          <input type="checkbox" id="staff_${id}" class="form-check-input m-0" value="${id}"
                 ${checked} onchange="Notices.toggleStaff('${id}', this.checked)" />
          <div>
            <div class="staff-name">${escapeHtml(name)}</div>
            <div class="staff-meta">${escapeHtml(meta)}</div>
          </div>
        </label>
      `;
    }).join('');
  }

  function filterStaffList() {
    const q = document.getElementById('staffSearchInput').value.trim().toLowerCase();
    if (!q) {
      renderStaffList(allStaff);
      return;
    }
    const filtered = allStaff.filter((s) => {
      const name = (s.fullName || s.userId?.name || '').toLowerCase();
      const emp = (s.employeeId || '').toLowerCase();
      return name.includes(q) || emp.includes(q);
    });
    renderStaffList(filtered);
  }

  function toggleStaff(id, isChecked) {
    if (isChecked) {
      selectedStaffIds.add(id);
    } else {
      selectedStaffIds.delete(id);
    }
    document.getElementById('staffSelectedCount').textContent = `${selectedStaffIds.size} selected`;
  }

  // ============================================================
  // SUBMIT NOTICE
  // ============================================================

  async function submitNotice(e) {
    e.preventDefault();

    const btn = document.getElementById('noticeSubmitBtn');
    const originalHtml = btn.innerHTML;

    const title = document.getElementById('notice_title').value.trim();
    const content = document.getElementById('notice_content').value.trim();
    const type = document.getElementById('notice_type').value;

    if (!title || !content) {
      alert('Please fill in both the title and the message.');
      return;
    }

    let targetStaffIds = [];
    if (currentAudience === 'specific') {
      targetStaffIds = Array.from(selectedStaffIds);
      if (!targetStaffIds.length) {
        alert('Please select at least one staff member, or switch to "All Staff".');
        return;
      }
    }

    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Sending...';

    try {
      const result = await DashAPI.apiCall('/admin/notices', {
        method: 'POST',
        body: JSON.stringify({
          title,
          content,
          type,
          audienceRole: 'staff',
          targetStaffIds
        })
      });

      showSentToast(`Notice sent to ${result.notifiedCount ?? 0} staff member${result.notifiedCount === 1 ? '' : 's'}.`);

      // Reset the form for the next notice.
      document.getElementById('notice_title').value = '';
      document.getElementById('notice_content').value = '';
      selectedStaffIds.clear();
      document.getElementById('staffSelectedCount').textContent = '0 selected';
      renderStaffList(allStaff);
      setAudience('all');

      await loadPastNotices();

    } catch (err) {
      alert('Failed to send notice: ' + err.message);
    } finally {
      btn.disabled = false;
      btn.innerHTML = originalHtml;
    }
  }

  function showSentToast(message) {
    document.getElementById('sentToastMsg').innerHTML = `<i class="fa-solid fa-circle-check me-2"></i>${escapeHtml(message)}`;
    const toastEl = document.getElementById('sentToast');
    bootstrap.Toast.getOrCreateInstance(toastEl, { delay: 3500 }).show();
  }

  // ============================================================
  // PAST NOTICES
  // ============================================================

  async function loadPastNotices() {
    const list = document.getElementById('pastNoticesList');
    list.innerHTML = '<div class="text-center text-muted py-4"><i class="fa-solid fa-spinner fa-spin me-2"></i>Loading...</div>';

    try {
      const items = await DashAPI.apiCall('/admin/notices?audienceRole=staff');
      const arr = Array.isArray(items) ? items : [];

      if (!arr.length) {
        list.innerHTML = '<div class="text-center text-muted py-4"><i class="fa-solid fa-inbox fs-3 mb-2 d-block"></i>No notices sent yet.</div>';
        return;
      }

      list.innerHTML = arr.map((n) => `
        <div class="notice-card">
          <div class="d-flex align-items-start justify-content-between gap-2">
            <div class="fw-bold">${escapeHtml(n.title)}</div>
            <span class="badge rounded-pill notice-type-badge ${TYPE_COLOR[n.type] || 'badge-soft'}">${escapeHtml(n.type || 'Notice')}</span>
          </div>
          <div class="notice-body mt-2">${escapeHtml(n.content)}</div>
          <div class="d-flex align-items-center justify-content-between mt-2">
            <div class="notice-meta"><i class="fa-regular fa-clock me-1"></i>${formatDate(n.createdAt)}</div>
            <button class="btn btn-sm btn-soft rounded-pill" onclick="Notices.openReplies('${n._id}', '${escapeHtml(n.title).replace(/'/g, "\\'")}')">
              <i class="fa-solid fa-comments me-1"></i>View Replies
            </button>
          </div>
        </div>
      `).join('');

    } catch (err) {
      list.innerHTML = `<div class="text-center text-danger py-4">Failed to load: ${escapeHtml(err.message)}</div>`;
    }
  }

  // ============================================================
  // REPLIES (admin side: pick a staff thread, view + reply)
  // ============================================================

  let currentRepliesAnnouncementId = null;
  let currentRepliesStaffUserId = null;

  async function openReplies(announcementId, title) {
    currentRepliesAnnouncementId = announcementId;
    currentRepliesStaffUserId = null;

    document.getElementById('repliesModalTitle').textContent = title;
    document.getElementById('repliesThreadPicker').innerHTML =
      '<div class="text-center text-muted py-3"><i class="fa-solid fa-spinner fa-spin me-2"></i>Loading...</div>';
    document.getElementById('repliesConversation').innerHTML = '';
    document.getElementById('repliesReplyForm').classList.add('d-none');

    bootstrap.Modal.getOrCreateInstance(document.getElementById('repliesModal')).show();

    try {
      const data = await DashAPI.apiCall(`/admin/notices/${announcementId}/threads`);
      const threads = data.threads || [];

      if (!threads.length) {
        document.getElementById('repliesThreadPicker').innerHTML =
          '<div class="text-center text-muted py-3">No one has replied to this notice yet.</div>';
        return;
      }

      document.getElementById('repliesThreadPicker').innerHTML = threads.map((t) => `
        <div class="staff-pick-row" onclick="Notices.selectStaffThread('${t.staffUserId}', '${escapeHtml(t.staffName).replace(/'/g, "\\'")}')">
          <div class="flex-grow-1">
            <div class="staff-name">${escapeHtml(t.staffName)}</div>
            <div class="staff-meta text-truncate" style="max-width:260px;">${escapeHtml(t.lastMessage)}</div>
          </div>
          <span class="badge badge-soft rounded-pill">${t.messageCount}</span>
        </div>
      `).join('');

      // Auto-open the first (most recently active) thread.
      selectStaffThread(threads[0].staffUserId, threads[0].staffName);

    } catch (err) {
      document.getElementById('repliesThreadPicker').innerHTML =
        `<div class="text-center text-danger py-3">Failed to load: ${escapeHtml(err.message)}</div>`;
    }
  }

  async function selectStaffThread(staffUserId, staffName) {
    currentRepliesStaffUserId = staffUserId;
    document.getElementById('repliesConversationLabel').textContent = `Conversation with ${staffName}`;
    document.getElementById('repliesReplyForm').classList.remove('d-none');

    const box = document.getElementById('repliesConversation');
    box.innerHTML = '<div class="text-center text-muted py-3"><i class="fa-solid fa-spinner fa-spin"></i></div>';

    try {
      const data = await DashAPI.apiCall(`/admin/notices/${currentRepliesAnnouncementId}/thread?staffUserId=${staffUserId}`);
      renderConversation(data.replies || []);
    } catch (err) {
      box.innerHTML = `<div class="text-center text-danger py-2">${escapeHtml(err.message)}</div>`;
    }
  }

  function renderConversation(replies) {
    const box = document.getElementById('repliesConversation');
    if (!replies.length) {
      box.innerHTML = '<div class="text-center text-muted small py-2">No messages yet.</div>';
      return;
    }
    box.innerHTML = replies.map((r) => `
      <div class="reply-bubble ${r.senderRole === 'admin' ? 'from-admin-sent' : 'from-staff-recv'}">
        <div>${escapeHtml(r.message)}</div>
        <div class="reply-meta">${r.senderRole === 'admin' ? 'You' : escapeHtml(r.senderName)} • ${formatDate(r.createdAt)}</div>
      </div>
    `).join('');
    box.scrollTop = box.scrollHeight;
  }

  async function sendAdminReply(e) {
    e.preventDefault();
    const input = document.getElementById('repliesReplyInput');
    const message = input.value.trim();
    if (!message || !currentRepliesStaffUserId) return;

    const btn = document.getElementById('repliesSendBtn');
    btn.disabled = true;

    try {
      await DashAPI.apiCall(`/admin/notices/${currentRepliesAnnouncementId}/thread`, {
        method: 'POST',
        body: JSON.stringify({ staffUserId: currentRepliesStaffUserId, message })
      });
      input.value = '';
      const data = await DashAPI.apiCall(`/admin/notices/${currentRepliesAnnouncementId}/thread?staffUserId=${currentRepliesStaffUserId}`);
      renderConversation(data.replies || []);
    } catch (err) {
      alert('Failed to send: ' + err.message);
    } finally {
      btn.disabled = false;
    }
  }

  // ============================================================
  // EXPORT
  // ============================================================

  window.Notices = {
    init,
    setAudience,
    toggleStaff,
    filterStaffList,
    loadPastNotices,
    openReplies,
    selectStaffThread,
    sendAdminReply
  };

  document.addEventListener('DOMContentLoaded', init);

})();