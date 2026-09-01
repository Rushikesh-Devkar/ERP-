(function () {
  'use strict';

  const MessagesModule = {
    state: {
      currentAudience: 'all_staff',
      selectedRecipientIds: new Set(),
      allPeople: [],
      currentTab: 'received',
      receivedMessages: [],
      sentMessages: [],
      currentMessage: null,     // the message currently open in the modal
      currentOtherPartyId: null, // which thread we're viewing (when sender)
    },

    async init() {
      if (typeof DashUI !== 'undefined' && DashUI.ensureRole) DashUI.ensureRole('staff');
      StaffCommon.setActiveNav ? StaffCommon.setActiveNav('messages') : null;
      StaffCommon.hydrateSidebarCollapse();
      StaffHeader.init();

      await this.loadDirectory();
      await this.loadTab('received');

      document.getElementById('composeForm').addEventListener('submit', (e) => this.submitCompose(e));
      document.getElementById('msgReplyForm').addEventListener('submit', (e) => this.submitReply(e));
    },

    // ============================================================
    // AUDIENCE TOGGLE
    // ============================================================

    setAudience(mode) {
      this.state.currentAudience = mode;
      ['all_staff', 'admin', 'specific'].forEach((m) => {
        document.getElementById('pill_' + m).classList.toggle('active', m === mode);
      });
      document.getElementById('recipientPickerWrap').classList.toggle('d-none', mode !== 'specific');
    },

    // ============================================================
    // RECIPIENT DIRECTORY
    // ============================================================

    async loadDirectory() {
      try {
        const data = await StaffAPI.apiCall('/messages/directory');
        this.state.allPeople = data.people || [];
        this.renderRecipients(this.state.allPeople);
      } catch (err) {
        document.getElementById('recipientPickerBox').innerHTML =
          `<div class="text-center text-danger py-2 small">Failed to load staff list</div>`;
      }
    },

    renderRecipients(list) {
      const box = document.getElementById('recipientPickerBox');
      if (!list.length) {
        box.innerHTML = '<div class="text-center text-muted small py-2">No staff found.</div>';
        return;
      }
      box.innerHTML = list.map((p) => {
        const checked = this.state.selectedRecipientIds.has(p.userId) ? 'checked' : '';
        return `
          <label class="recipient-row" for="rcpt_${p.userId}">
            <input type="checkbox" id="rcpt_${p.userId}" class="form-check-input m-0" value="${p.userId}"
                   ${checked} onchange="Messages.toggleRecipient('${p.userId}', this.checked)" />
            <div>
              <div class="r-name">${StaffCommon.esc(p.name)}</div>
              <div class="r-meta">${StaffCommon.esc(p.meta || '')}</div>
            </div>
          </label>
        `;
      }).join('');
    },

    filterRecipients() {
      const q = document.getElementById('recipientSearchInput').value.trim().toLowerCase();
      if (!q) { this.renderRecipients(this.state.allPeople); return; }
      const filtered = this.state.allPeople.filter((p) => p.name.toLowerCase().includes(q));
      this.renderRecipients(filtered);
    },

    toggleRecipient(id, isChecked) {
      if (isChecked) this.state.selectedRecipientIds.add(id);
      else this.state.selectedRecipientIds.delete(id);
      document.getElementById('recipientSelectedCount').textContent = `${this.state.selectedRecipientIds.size} selected`;
    },

    // ============================================================
    // COMPOSE
    // ============================================================

    async submitCompose(e) {
      e.preventDefault();
      const btn = document.getElementById('composeSendBtn');
      const original = btn.innerHTML;

      const subject = document.getElementById('msg_subject').value.trim();
      const content = document.getElementById('msg_content').value.trim();
      const audienceType = this.state.currentAudience;

      if (!content) {
        StaffCommon.showToast('Please write a message', 'error');
        return;
      }

      let targetUserIds = [];
      if (audienceType === 'specific') {
        targetUserIds = Array.from(this.state.selectedRecipientIds);
        if (!targetUserIds.length) {
          StaffCommon.showToast('Select at least one recipient', 'error');
          return;
        }
      }

      btn.disabled = true;
      btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Sending...';

      try {
        const result = await StaffAPI.apiCall('/messages', {
          method: 'POST',
          body: JSON.stringify({ subject, content, audienceType, targetUserIds }),
        });

        StaffCommon.showToast(`Message sent to ${result.notifiedCount ?? 0} recipient(s)`, 'success');

        document.getElementById('msg_subject').value = '';
        document.getElementById('msg_content').value = '';
        this.state.selectedRecipientIds.clear();
        document.getElementById('recipientSelectedCount').textContent = '0 selected';
        this.renderRecipients(this.state.allPeople);
        this.setAudience('all_staff');

        await this.loadTab('sent');
        this.setTab('sent');

      } catch (err) {
        StaffCommon.showToast('Failed to send: ' + err.message, 'error');
      } finally {
        btn.disabled = false;
        btn.innerHTML = original;
      }
    },

    // ============================================================
    // INBOX / SENT LISTS
    // ============================================================

    setTab(tab, btnEl) {
      this.state.currentTab = tab;
      document.querySelectorAll('#msgTabs .nav-link').forEach((el) => el.classList.remove('active'));
      if (btnEl) btnEl.classList.add('active');
      else {
        // called programmatically - find the matching button
        const idx = tab === 'received' ? 0 : 1;
        document.querySelectorAll('#msgTabs .nav-link')[idx]?.classList.add('active');
      }
      this.renderList();
    },

    reloadCurrentTab() {
      this.loadTab(this.state.currentTab);
    },

    async loadTab(tab) {
      const list = document.getElementById('messagesList');
      list.innerHTML = '<div class="text-center text-muted py-4"><i class="fa-solid fa-spinner fa-spin me-2"></i>Loading...</div>';
      try {
        const data = await StaffAPI.apiCall(`/messages/${tab}`);
        if (tab === 'received') this.state.receivedMessages = data.messages || [];
        else this.state.sentMessages = data.messages || [];
        this.renderList();
      } catch (err) {
        list.innerHTML = `<div class="text-center text-danger py-4">Failed to load: ${StaffCommon.esc(err.message)}</div>`;
      }
    },

    renderList() {
      const list = document.getElementById('messagesList');
      const items = this.state.currentTab === 'received' ? this.state.receivedMessages : this.state.sentMessages;

      if (!items.length) {
        list.innerHTML = `<div class="text-center text-muted py-4"><i class="fa-solid fa-inbox fs-3 mb-2 d-block"></i>No messages ${this.state.currentTab === 'received' ? 'received' : 'sent'} yet.</div>`;
        return;
      }

      const audienceLabel = { all_staff: 'All Staff', admin: 'Admin', specific: 'Specific' };

      list.innerHTML = items.map((m) => `
        <div class="msg-item" onclick="Messages.openMessage('${m.id}')">
          <div class="d-flex align-items-start justify-content-between gap-2">
            <div class="msg-subject">${StaffCommon.esc(m.subject || '(No subject)')}</div>
            <span class="badge badge-soft rounded-pill">${audienceLabel[m.audienceType] || m.audienceType}</span>
          </div>
          <div class="msg-preview mt-1">${StaffCommon.esc((m.content || '').slice(0, 100))}${m.content?.length > 100 ? '...' : ''}</div>
          <div class="msg-meta mt-1">${this.state.currentTab === 'received' ? 'From ' + StaffCommon.esc(m.senderName) : 'You'} • ${StaffCommon.formatDateTime(m.createdAt)}</div>
        </div>
      `).join('');
    },

    // ============================================================
    // THREAD MODAL
    // ============================================================

    async openMessage(id) {
      const message = [...this.state.receivedMessages, ...this.state.sentMessages].find((m) => m.id === id);
      if (!message) return;

      this.state.currentMessage = message;
      this.state.currentOtherPartyId = null;

      const modal = bootstrap.Modal.getOrCreateInstance(document.getElementById('msgThreadModal'));
      document.getElementById('msgThreadTitle').innerHTML =
        `<i class="fa-solid fa-comment-dots me-2"></i>${StaffCommon.esc(message.subject || '(No subject)')}`;
      document.getElementById('msgOriginalContent').innerHTML = `
        <div class="small mb-1" style="color:rgba(234,240,255,.5);">${StaffCommon.esc(message.senderName)} • ${StaffCommon.formatDateTime(message.createdAt)}</div>
        <div>${StaffCommon.esc(message.content)}</div>
      `;
      document.getElementById('msgConversation').innerHTML = '';
      document.getElementById('msgThreadPickerCol').classList.add('d-none');
      document.getElementById('msgThreadMainCol').className = 'col-12';

      const me = StaffAPI.getUser ? StaffAPI.getUser() : JSON.parse(localStorage.getItem('user') || '{}');
      const isSender = me && me.id === message.senderId;

      modal.show();

      if (isSender && message.audienceType !== 'admin') {
        // Show a picker of recipients on the left.
        document.getElementById('msgThreadPickerCol').classList.remove('d-none');
        document.getElementById('msgThreadMainCol').className = 'col-8';
        await this.loadThreadPicker(message.id);
      } else {
        // Recipient view, or the shared "admin" thread - straight to conversation.
        await this.loadConversation(message.id, isSender ? null : undefined);
      }
    },

    async loadThreadPicker(messageId) {
      const picker = document.getElementById('msgThreadPicker');
      picker.innerHTML = '<div class="text-center text-muted small py-3"><i class="fa-solid fa-spinner fa-spin"></i></div>';
      try {
        const data = await StaffAPI.apiCall(`/messages/${messageId}/threads`);
        const threads = data.threads || [];
        if (!threads.length) {
          picker.innerHTML = '<div class="text-center text-muted small py-3">No recipients found.</div>';
          return;
        }
        picker.innerHTML = threads.map((t) => `
          <div class="recipient-row" onclick="Messages.selectThread('${t.userId}', '${StaffCommon.esc(t.name).replace(/'/g, "\\'")}')">
            <div class="flex-grow-1">
              <div class="r-name">${StaffCommon.esc(t.name)}</div>
              <div class="r-meta text-truncate" style="max-width:200px;">${StaffCommon.esc(t.lastMessage)}</div>
            </div>
            ${t.messageCount ? `<span class="badge badge-soft rounded-pill">${t.messageCount}</span>` : ''}
          </div>
        `).join('');
        // Auto-select the first thread.
        this.selectThread(threads[0].userId, threads[0].name);
      } catch (err) {
        picker.innerHTML = `<div class="text-center text-danger small py-2">${StaffCommon.esc(err.message)}</div>`;
      }
    },

    async selectThread(userId, name) {
      this.state.currentOtherPartyId = userId;
      await this.loadConversation(this.state.currentMessage.id, userId);
    },

    async loadConversation(messageId, otherPartyUserId) {
      const box = document.getElementById('msgConversation');
      box.innerHTML = '<div class="text-center text-muted py-3"><i class="fa-solid fa-spinner fa-spin"></i></div>';
      try {
        const q = otherPartyUserId ? `?otherPartyUserId=${otherPartyUserId}` : '';
        const data = await StaffAPI.apiCall(`/messages/${messageId}/thread${q}`);
        this.renderConversation(data.replies || []);
      } catch (err) {
        box.innerHTML = `<div class="text-center text-danger small py-2">${StaffCommon.esc(err.message)}</div>`;
      }
    },

    renderConversation(replies) {
      const box = document.getElementById('msgConversation');
      const me = StaffAPI.getUser ? StaffAPI.getUser() : JSON.parse(localStorage.getItem('user') || '{}');

      if (!replies.length) {
        box.innerHTML = '<div class="text-center text-muted small py-2">No replies yet. Say something below.</div>';
        return;
      }
      box.innerHTML = replies.map((r) => {
        const mine = me && r.senderUserId === me.id;
        return `
          <div class="reply-bubble ${mine ? 'mine' : 'theirs'}">
            <div>${StaffCommon.esc(r.message)}</div>
            <div class="reply-meta">${mine ? 'You' : StaffCommon.esc(r.senderName)} • ${StaffCommon.formatDateTime(r.createdAt)}</div>
          </div>
        `;
      }).join('');
      box.scrollTop = box.scrollHeight;
    },

    async submitReply(e) {
      e.preventDefault();
      const input = document.getElementById('msgReplyInput');
      const message = input.value.trim();
      if (!message || !this.state.currentMessage) return;

      const btn = document.getElementById('msgReplySendBtn');
      btn.disabled = true;

      try {
        const body = { message };
        if (this.state.currentOtherPartyId) body.otherPartyUserId = this.state.currentOtherPartyId;

        await StaffAPI.apiCall(`/messages/${this.state.currentMessage.id}/thread`, {
          method: 'POST',
          body: JSON.stringify(body),
        });

        input.value = '';
        await this.loadConversation(this.state.currentMessage.id, this.state.currentOtherPartyId);
      } catch (err) {
        StaffCommon.showToast('Failed to send reply: ' + err.message, 'error');
      } finally {
        btn.disabled = false;
      }
    },
  };

  window.Messages = MessagesModule;
  MessagesModule.init();
})();