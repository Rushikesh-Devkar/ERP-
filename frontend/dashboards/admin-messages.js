(function () {
  'use strict';

  DashUI.ensureRole('admin');
  // nav highlight handled by notices.js

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function formatDateTime(value) {
    if (!value) return '—';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  function getUser() {
    try { return JSON.parse(localStorage.getItem('user') || '{}'); } catch (e) { return {}; }
  }

  const state = {
    currentAudience: 'all_staff',
    selectedRecipientIds: new Set(),
    allPeople: [],
    currentTab: 'received',
    receivedMessages: [],
    sentMessages: [],
    currentMessage: null,
    currentOtherPartyId: null,
  };

  // ============================================================
  // INIT
  // ============================================================

  async function init() {
    await loadDirectory();
    await loadTab('received');
    document.getElementById('composeForm').addEventListener('submit', submitCompose);
    document.getElementById('msgReplyForm').addEventListener('submit', submitReply);
  }

  // ============================================================
  // AUDIENCE TOGGLE (admin has no "Admin Only" option - that's for staff)
  // ============================================================

  function setAudience(mode) {
    state.currentAudience = mode;
    ['all_staff', 'specific'].forEach((m) => {
      document.getElementById('mpill_' + m).classList.toggle('active', m === mode);
    });
    document.getElementById('recipientPickerWrap').classList.toggle('d-none', mode !== 'specific');
  }

  // ============================================================
  // RECIPIENT DIRECTORY
  // ============================================================

  async function loadDirectory() {
    try {
      const data = await DashAPI.apiCall('/messages/directory');
      state.allPeople = data.people || [];
      renderRecipients(state.allPeople);
    } catch (err) {
      document.getElementById('recipientPickerBox').innerHTML =
        `<div class="text-center text-danger py-2 small">Failed to load staff list</div>`;
    }
  }

  function renderRecipients(list) {
    const box = document.getElementById('recipientPickerBox');
    if (!list.length) {
      box.innerHTML = '<div class="text-center text-muted small py-2">No staff found.</div>';
      return;
    }
    box.innerHTML = list.map((p) => {
      const checked = state.selectedRecipientIds.has(p.userId) ? 'checked' : '';
      return `
        <label class="recipient-row" for="rcpt_${p.userId}">
          <input type="checkbox" id="rcpt_${p.userId}" class="form-check-input m-0" value="${p.userId}"
                 ${checked} onchange="Messages.toggleRecipient('${p.userId}', this.checked)" />
          <div>
            <div class="r-name">${escapeHtml(p.name)}</div>
            <div class="r-meta">${escapeHtml(p.meta || '')}</div>
          </div>
        </label>
      `;
    }).join('');
  }

  function filterRecipients() {
    const q = document.getElementById('recipientSearchInput').value.trim().toLowerCase();
    if (!q) { renderRecipients(state.allPeople); return; }
    renderRecipients(state.allPeople.filter((p) => p.name.toLowerCase().includes(q)));
  }

  function toggleRecipient(id, isChecked) {
    if (isChecked) state.selectedRecipientIds.add(id);
    else state.selectedRecipientIds.delete(id);
    document.getElementById('recipientSelectedCount').textContent = `${state.selectedRecipientIds.size} selected`;
  }

  // ============================================================
  // COMPOSE
  // ============================================================

  async function submitCompose(e) {
    e.preventDefault();
    const btn = document.getElementById('composeSendBtn');
    const original = btn.innerHTML;

    const subject = document.getElementById('msg_subject').value.trim();
    const content = document.getElementById('msg_content').value.trim();
    const audienceType = state.currentAudience;

    if (!content) { alert('Please write a message'); return; }

    let targetUserIds = [];
    if (audienceType === 'specific') {
      targetUserIds = Array.from(state.selectedRecipientIds);
      if (!targetUserIds.length) { alert('Select at least one recipient'); return; }
    }

    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Sending...';

    try {
      const result = await DashAPI.apiCall('/messages', {
        method: 'POST',
        body: JSON.stringify({ subject, content, audienceType, targetUserIds }),
      });

      alert(`Message sent to ${result.notifiedCount ?? 0} recipient(s).`);

      document.getElementById('msg_subject').value = '';
      document.getElementById('msg_content').value = '';
      state.selectedRecipientIds.clear();
      document.getElementById('recipientSelectedCount').textContent = '0 selected';
      renderRecipients(state.allPeople);
      setAudience('all_staff');

      await loadTab('sent');
      setTab('sent');

    } catch (err) {
      alert('Failed to send: ' + err.message);
    } finally {
      btn.disabled = false;
      btn.innerHTML = original;
    }
  }

  // ============================================================
  // INBOX / SENT LISTS
  // ============================================================

  function setTab(tab, btnEl) {
    state.currentTab = tab;
    document.querySelectorAll('#msgTabs .nav-link').forEach((el) => el.classList.remove('active'));
    if (btnEl) btnEl.classList.add('active');
    else {
      const idx = tab === 'received' ? 0 : 1;
      document.querySelectorAll('#msgTabs .nav-link')[idx]?.classList.add('active');
    }
    renderList();
  }

  function reloadCurrentTab() {
    loadTab(state.currentTab);
  }

  async function loadTab(tab) {
    const list = document.getElementById('messagesList');
    list.innerHTML = '<div class="text-center text-muted py-4"><i class="fa-solid fa-spinner fa-spin me-2"></i>Loading...</div>';
    try {
      const data = await DashAPI.apiCall(`/messages/${tab}`);
      if (tab === 'received') state.receivedMessages = data.messages || [];
      else state.sentMessages = data.messages || [];
      renderList();
    } catch (err) {
      list.innerHTML = `<div class="text-center text-danger py-4">Failed to load: ${escapeHtml(err.message)}</div>`;
    }
  }

  function renderList() {
    const list = document.getElementById('messagesList');
    const items = state.currentTab === 'received' ? state.receivedMessages : state.sentMessages;

    if (!items.length) {
      list.innerHTML = `<div class="text-center text-muted py-4"><i class="fa-solid fa-inbox fs-3 mb-2 d-block"></i>No messages ${state.currentTab === 'received' ? 'received' : 'sent'} yet.</div>`;
      return;
    }

    const audienceLabel = { all_staff: 'All Staff', admin: 'Admin', specific: 'Specific' };

    list.innerHTML = items.map((m) => `
      <div class="msg-item" onclick="Messages.openMessage('${m.id}')">
        <div class="d-flex align-items-start justify-content-between gap-2">
          <div class="msg-subject">${escapeHtml(m.subject || '(No subject)')}</div>
          <span class="badge badge-soft rounded-pill">${audienceLabel[m.audienceType] || m.audienceType}</span>
        </div>
        <div class="msg-preview mt-1">${escapeHtml((m.content || '').slice(0, 100))}${m.content?.length > 100 ? '...' : ''}</div>
        <div class="msg-meta mt-1">${state.currentTab === 'received' ? 'From ' + escapeHtml(m.senderName) : 'You'} • ${formatDateTime(m.createdAt)}</div>
      </div>
    `).join('');
  }

  // ============================================================
  // THREAD MODAL
  // ============================================================

  async function openMessage(id) {
    const message = [...state.receivedMessages, ...state.sentMessages].find((m) => m.id === id);
    if (!message) return;

    state.currentMessage = message;
    state.currentOtherPartyId = null;

    const modal = bootstrap.Modal.getOrCreateInstance(document.getElementById('msgThreadModal'));
    document.getElementById('msgThreadTitle').innerHTML =
      `<i class="fa-solid fa-comment-dots me-2"></i>${escapeHtml(message.subject || '(No subject)')}`;
    document.getElementById('msgOriginalContent').innerHTML = `
      <div class="small mb-1" style="color:rgba(234,240,255,.5);">${escapeHtml(message.senderName)} • ${formatDateTime(message.createdAt)}</div>
      <div>${escapeHtml(message.content)}</div>
    `;
    document.getElementById('msgConversation').innerHTML = '';
    document.getElementById('msgThreadPickerCol').classList.add('d-none');
    document.getElementById('msgThreadMainCol').className = 'col-12';

    const me = getUser();
    const isSender = me && me.id === message.senderId;

    modal.show();

    if (isSender && message.audienceType !== 'admin') {
      document.getElementById('msgThreadPickerCol').classList.remove('d-none');
      document.getElementById('msgThreadMainCol').className = 'col-8';
      await loadThreadPicker(message.id);
    } else {
      await loadConversation(message.id, isSender ? null : undefined);
    }
  }

  async function loadThreadPicker(messageId) {
    const picker = document.getElementById('msgThreadPicker');
    picker.innerHTML = '<div class="text-center text-muted small py-3"><i class="fa-solid fa-spinner fa-spin"></i></div>';
    try {
      const data = await DashAPI.apiCall(`/messages/${messageId}/threads`);
      const threads = data.threads || [];
      if (!threads.length) {
        picker.innerHTML = '<div class="text-center text-muted small py-3">No recipients found.</div>';
        return;
      }
      picker.innerHTML = threads.map((t) => `
        <div class="recipient-row" onclick="Messages.selectThread('${t.userId}', '${escapeHtml(t.name).replace(/'/g, "\\'")}')">
          <div class="flex-grow-1">
            <div class="r-name">${escapeHtml(t.name)}</div>
            <div class="r-meta text-truncate" style="max-width:200px;">${escapeHtml(t.lastMessage)}</div>
          </div>
          ${t.messageCount ? `<span class="badge badge-soft rounded-pill">${t.messageCount}</span>` : ''}
        </div>
      `).join('');
      selectThread(threads[0].userId, threads[0].name);
    } catch (err) {
      picker.innerHTML = `<div class="text-center text-danger small py-2">${escapeHtml(err.message)}</div>`;
    }
  }

  async function selectThread(userId) {
    state.currentOtherPartyId = userId;
    await loadConversation(state.currentMessage.id, userId);
  }

  async function loadConversation(messageId, otherPartyUserId) {
    const box = document.getElementById('msgConversation');
    box.innerHTML = '<div class="text-center text-muted py-3"><i class="fa-solid fa-spinner fa-spin"></i></div>';
    try {
      const q = otherPartyUserId ? `?otherPartyUserId=${otherPartyUserId}` : '';
      const data = await DashAPI.apiCall(`/messages/${messageId}/thread${q}`);
      renderConversation(data.replies || []);
    } catch (err) {
      box.innerHTML = `<div class="text-center text-danger small py-2">${escapeHtml(err.message)}</div>`;
    }
  }

  function renderConversation(replies) {
    const box = document.getElementById('msgConversation');
    const me = getUser();

    if (!replies.length) {
      box.innerHTML = '<div class="text-center text-muted small py-2">No replies yet. Say something below.</div>';
      return;
    }
    box.innerHTML = replies.map((r) => {
      const mine = me && r.senderUserId === me.id;
      return `
        <div class="reply-bubble ${mine ? 'mine' : 'theirs'}">
          <div>${escapeHtml(r.message)}</div>
          <div class="reply-meta">${mine ? 'You' : escapeHtml(r.senderName)} • ${formatDateTime(r.createdAt)}</div>
        </div>
      `;
    }).join('');
    box.scrollTop = box.scrollHeight;
  }

  async function submitReply(e) {
    e.preventDefault();
    const input = document.getElementById('msgReplyInput');
    const message = input.value.trim();
    if (!message || !state.currentMessage) return;

    const btn = document.getElementById('msgReplySendBtn');
    btn.disabled = true;

    try {
      const body = { message };
      if (state.currentOtherPartyId) body.otherPartyUserId = state.currentOtherPartyId;

      await DashAPI.apiCall(`/messages/${state.currentMessage.id}/thread`, {
        method: 'POST',
        body: JSON.stringify(body),
      });

      input.value = '';
      await loadConversation(state.currentMessage.id, state.currentOtherPartyId);
    } catch (err) {
      alert('Failed to send reply: ' + err.message);
    } finally {
      btn.disabled = false;
    }
  }

  // ============================================================
  // EXPORT
  // ============================================================

  window.Messages = {
    setAudience,
    filterRecipients,
    toggleRecipient,
    setTab,
    reloadCurrentTab,
    openMessage,
    selectThread,
  };

  document.addEventListener('DOMContentLoaded', init);

})();