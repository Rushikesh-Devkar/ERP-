(function(){
  const sbModalEl = document.getElementById('sbModal');
  const sbModal = sbModalEl ? new bootstrap.Modal(sbModalEl) : null;

  const $ = (id) => document.getElementById(id);
  function safeText(v){
    if(v === null || v === undefined) return '—';
    return String(v);
  }

  window.SubjectsUI = {
    resetFilters(){
      if($('sb_search')) $('sb_search').value = '';
      if($('sb_academicYear')) $('sb_academicYear').value = '';
      if($('sb_sort')) $('sb_sort').value = 'createdAt_desc';
      return window.SubjectsUI.load();
    },

    openCreate(){
      $('sbModalTitle').textContent = 'Add Subject';
      $('sb_editId').value = '';
      $('sb_name').value = '';
      $('sb_code').value = '';
      $('sb_type').value = 'Compulsory';
      $('sb_year').value = '';
      $('sb_teacher').value = '';
      $('sb_classId').value = '';
      $('sb_sectionId').value = '';
      $('sb_maxCapacity').value = '';
      $('sb_active').value = 'true';
      $('sb_archived').value = 'false';
      if(sbModal) sbModal.show();
    },

    openEdit(doc){
      $('sbModalTitle').textContent = 'Edit Subject';
      $('sb_editId').value = doc._id;
      $('sb_name').value = safeText(doc.name);
      $('sb_code').value = safeText(doc.subjectCode || doc.code);
      $('sb_type').value = safeText(doc.subjectType || doc.type || 'Compulsory');
      $('sb_year').value = safeText(doc.academicYear || doc.year || '');
      $('sb_teacher').value = safeText(doc.assignedTeacherStaffId || doc.teacherId || '');
      $('sb_classId').value = safeText(doc.classId || '');
      $('sb_sectionId').value = safeText(doc.sectionId || '');
      $('sb_maxCapacity').value = doc.maxCapacity ?? '';
      $('sb_active').value = String(!!doc.active);
      $('sb_archived').value = String(!!doc.archived);
      if(sbModal) sbModal.show();
    },

    async load(){
      const tbody = $('sbTbody');
      const totalEl = $('sbTotal');
      if(tbody) tbody.innerHTML = '<tr><td colspan="10">Loading...</td></tr>';

      const params = new URLSearchParams();
      const q = $('sb_search')?.value;
      const yr = $('sb_academicYear')?.value;
      const sort = $('sb_sort')?.value;
      if(q) params.set('q', q);
      if(yr) params.set('academicYear', yr);
      if(sort) params.set('sort', sort);

      try{
        const data = await DashAPI.apiCall('/admin/subjects' + (params.toString() ? ('?' + params.toString()) : ''));
        const arr = Array.isArray(data) ? data : [];
        if(totalEl) totalEl.textContent = `${arr.length} records`;

        if(tbody){
          tbody.innerHTML = (arr.length ? arr.slice(0,300).map(doc => `
            <tr>
              <td><button class="btn btn-link p-0" style="color:rgba(33,212,253,.95)" onclick="SubjectsUI.openEdit(${JSON.stringify(doc)})">${safeText(doc.name)}</button></td>
              <td>${safeText(doc.subjectCode || doc.code)}</td>
              <td>${safeText(doc.subjectType || doc.type)}</td>
              <td>${safeText(doc.assignedTeacherName || doc.assignedTeacher || doc.teacherId)}</td>
              <td>${safeText(doc.className || doc.classId)}</td>
              <td>${safeText(doc.sectionName || doc.sectionId)}</td>
              <td>${safeText(doc.studentCount || doc.totalStudents)}</td>
              <td>${safeText(doc.availableSeats)}</td>
              <td>${doc.active === false || doc.archived === true ? 'No' : 'Yes'}</td>
              <td>
                <div class="d-flex gap-2 flex-wrap">
                  <button class="btn btn-sm btn-soft rounded-pill" onclick="SubjectsUI.openEdit(${JSON.stringify(doc)})"><i class="fa-solid fa-pen me-1"></i>Edit</button>
                  <button class="btn btn-sm btn-soft rounded-pill" onclick="SubjectsUI.toggleArchive(${JSON.stringify(doc)})"><i class="fa-solid fa-box-archive me-1"></i>${doc.archived ? 'Unarchive' : 'Archive'}</button>
                  <button class="btn btn-sm btn-soft rounded-pill" onclick="SubjectsUI.remove(${JSON.stringify(doc)})"><i class="fa-solid fa-trash me-1"></i>Delete</button>
                </div>
              </td>
            </tr>
          `).join('') : '<tr><td colspan="10">No subjects found</td></tr>');
        }
      }catch(err){
        if(tbody) tbody.innerHTML = `<tr><td colspan="10" class="text-danger">Failed to load subjects: ${safeText(err.message)}</td></tr>`;
        if(totalEl) totalEl.textContent = '—';
      }
    },

    async submitForm(){
      const id = $('sb_editId')?.value;
      const payload = {
        name: $('sb_name')?.value?.trim(),
        subjectCode: $('sb_code')?.value?.trim(),
        subjectType: $('sb_type')?.value,
        academicYear: $('sb_year')?.value?.trim(),
        assignedTeacherStaffId: $('sb_teacher')?.value?.trim() || undefined,
        classId: $('sb_classId')?.value?.trim() || undefined,
        sectionId: $('sb_sectionId')?.value?.trim() || undefined,
        maxCapacity: $('sb_maxCapacity')?.value !== '' ? Number($('sb_maxCapacity').value) : undefined,
        active: $('sb_active')?.value === 'true',
        archived: $('sb_archived')?.value === 'true',
      };

      if(!payload.name || !payload.subjectCode || !payload.academicYear){
        alert('Subject name, subject code and academic year are required.');
        return;
      }

      try{
        if(id){
          await DashAPI.apiCall(`/admin/subjects/${id}`, { method:'PUT', body: JSON.stringify(payload) });
          alert('Subject updated');
        } else {
          await DashAPI.apiCall('/admin/subjects', { method:'POST', body: JSON.stringify(payload) });
          alert('Subject created');
        }
        if(sbModal) sbModal.hide();
        await window.SubjectsUI.load();
      }catch(err){
        alert('Save failed: ' + safeText(err.message));
      }
    },

    async toggleArchive(doc){
      if(!doc?._id) return;
      if(!confirm(`Archive/unarchive subject "${safeText(doc.name)}" ?`)) return;
      try{
        await DashAPI.apiCall(`/admin/subjects/${doc._id}/archive`, {
          method:'POST',
          body: JSON.stringify({ archived: !doc.archived })
        });
        await window.SubjectsUI.load();
      }catch(err){
        alert('Archive failed: ' + safeText(err.message));
      }
    },

    async remove(doc){
      if(!doc?._id) return;
      if(!confirm(`Delete subject "${safeText(doc.name)}" permanently?`)) return;
      try{
        await DashAPI.apiCall(`/admin/subjects/${doc._id}`, { method:'DELETE' });
        await window.SubjectsUI.load();
      }catch(err){
        alert('Delete failed: ' + safeText(err.message));
      }
    },
  };

  window.addEventListener('load', async ()=>{
    try{
      DashUI.ensureRole('admin');
      DashUI.hydrateSidebarCollapse();
    }catch{}
    try{ await window.SubjectsUI.load(); }catch{}
  });
})();

