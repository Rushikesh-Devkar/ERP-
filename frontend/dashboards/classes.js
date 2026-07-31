(function(){
  const clsModalEl = document.getElementById('clsModal');
  const clsModal = clsModalEl ? new bootstrap.Modal(clsModalEl) : null;

  const $ = (id) => document.getElementById(id);

  function safeText(v){
    if(v === null || v === undefined) return '—';
    return String(v);
  }

  const state = {
    details: null,
  };

  window.ClassesUI = {
    resetFilters(){
      const search = $('cls_search');
      const year = $('cls_academicYear');
      const sort = $('cls_sort');
      if(search) search.value = '';
      if(year) year.value = '';
      if(sort) sort.value = 'createdAt_desc';
      return window.ClassesUI.load();
    },

    openCreate(){
      $('clsModalTitle').textContent = 'Add Class';
      $('cls_editId').value = '';
      $('cls_name').value = '';
      $('cls_year').value = '';
      $('cls_teacher').value = '';
      $('cls_active').value = 'true';
      $('cls_sortOrder').value = '0';
      $('cls_archived').value = 'false';
      if(clsModal) clsModal.show();
    },

    openEdit(doc){
      $('clsModalTitle').textContent = 'Edit Class';
      $('cls_editId').value = doc._id;
      $('cls_name').value = safeText(doc.name);
      $('cls_year').value = safeText(doc.academicYear || doc.year || '');
      $('cls_teacher').value = safeText(doc.classTeacherStaffId || doc.classTeacherId || '');
      $('cls_active').value = String(!!doc.active);
      $('cls_sortOrder').value = safeText(doc.sortOrder ?? 0);
      $('cls_archived').value = String(!!doc.archived);
      if(clsModal) clsModal.show();
    },

    hideDetails(){
      const wrap = $('clsDetailsWrap');
      if(wrap) wrap.style.display = 'none';
      state.details = null;
    },

    showDetails(doc){
      const wrap = $('clsDetailsWrap');
      if(wrap) wrap.style.display = 'block';
      state.details = doc;

      // Best-effort stats: backend may return these fields.
      $('clsStatTotal').textContent = safeText(doc.totalSubjects);
      $('clsStatCompulsory').textContent = safeText(doc.compulsorySubjects);
      $('clsStatOptional').textContent = safeText(doc.optionalSubjects);
      $('clsStatCoCurricular').textContent = safeText(doc.coCurricularSubjects);

      const tbody = $('clsSectionsTbody');
      if(tbody){
        const sections = doc.sections || [];
        tbody.innerHTML = (sections.length ? sections.map(s => `
          <tr>
            <td>${safeText(s.name)}</td>
            <td>${safeText(s.studentCapacity)}</td>
            <td>${safeText(s.studentCount)}</td>
          </tr>
        `).join('') : '<tr><td colspan="3">No sections data</td></tr>');
      }
    },

    async load(){
      const tbody = $('clsTbody');
      const totalEl = $('clsTotal');
      if(tbody) tbody.innerHTML = '<tr><td colspan="8">Loading...</td></tr>';

      const params = new URLSearchParams();
      const q = $('cls_search')?.value;
      const yr = $('cls_academicYear')?.value;
      const sort = $('cls_sort')?.value;
      if(q) params.set('q', q);
      if(yr) params.set('academicYear', yr);
      if(sort) params.set('sort', sort);

      try{
        const data = await DashAPI.apiCall('/admin/classes' + (params.toString() ? ('?' + params.toString()) : ''));
        const arr = Array.isArray(data) ? data : [];
        if(totalEl) totalEl.textContent = `${arr.length} records`;

        if(tbody){
          tbody.innerHTML = (arr.length ? arr.slice(0,200).map(doc => `
            <tr>
              <td><a href="#" onclick="event.preventDefault(); ClassesUI.showDetails(${JSON.stringify(doc)});">${safeText(doc.name)}</a></td>
              <td>${safeText(doc.academicYear || doc.year || '—')}</td>
              <td>${safeText(doc.classTeacherStaffName || doc.classTeacher || '—')}</td>
              <td>${safeText(doc.totalStudents)}</td>
              <td>${safeText(doc.totalSections)}</td>
              <td>${safeText(doc.totalSubjects)}</td>
              <td>${doc.active === false || doc.archived === true ? 'No' : 'Yes'}</td>
              <td>
                <div class="d-flex gap-2 flex-wrap">
                  <button class="btn btn-sm btn-soft rounded-pill" onclick="ClassesUI.openEdit(${JSON.stringify(doc)})"><i class="fa-solid fa-pen me-1"></i>Edit</button>
                  <button class="btn btn-sm btn-soft rounded-pill" onclick="ClassesUI.toggleArchive(${JSON.stringify(doc)})"><i class="fa-solid fa-box-archive me-1"></i>${doc.archived ? 'Unarchive' : 'Archive'}</button>
                  <button class="btn btn-sm btn-soft rounded-pill" onclick="ClassesUI.remove(${JSON.stringify(doc)})"><i class="fa-solid fa-trash me-1"></i>Delete</button>
                </div>
              </td>
            </tr>
          `).join('') : '<tr><td colspan="8">No classes found</td></tr>');
        }
      }catch(err){
        if(tbody) tbody.innerHTML = `<tr><td colspan="8" class="text-danger">Failed to load classes: ${safeText(err.message)}</td></tr>`;
        if(totalEl) totalEl.textContent = '—';
      }
    },

    async submitForm(){
      const id = $('cls_editId')?.value;
      const payload = {
        name: $('cls_name')?.value?.trim(),
        academicYear: $('cls_year')?.value?.trim(),
        classTeacherStaffId: $('cls_teacher')?.value?.trim() || undefined,
        sortOrder: Number($('cls_sortOrder')?.value ?? 0),
        active: $('cls_active')?.value === 'true',
        archived: $('cls_archived')?.value === 'true',
      };

      if(!payload.name || !payload.academicYear){
        alert('Class name and academic year are required.');
        return;
      }

      try{
        if(id){
          await DashAPI.apiCall(`/admin/classes/${id}`, { method:'PUT', body: JSON.stringify(payload) });
          alert('Class updated');
        } else {
          await DashAPI.apiCall('/admin/classes', { method:'POST', body: JSON.stringify(payload) });
          alert('Class created');
        }
        if(clsModal) clsModal.hide();
        await window.ClassesUI.load();
      }catch(err){
        alert('Save failed: ' + safeText(err.message));
      }
    },

    async toggleArchive(doc){
      if(!doc?._id) return;
      if(!confirm(`Archive/unarchive class "${safeText(doc.name)}" ?`)) return;
      try{
        await DashAPI.apiCall(`/admin/classes/${doc._id}/archive`, {
          method:'POST',
          body: JSON.stringify({ archived: !doc.archived })
        });
        await window.ClassesUI.load();
      }catch(err){
        alert('Archive failed: ' + safeText(err.message));
      }
    },

    async remove(doc){
      if(!doc?._id) return;
      if(!confirm(`Delete class "${safeText(doc.name)}" permanently?`)) return;
      try{
        await DashAPI.apiCall(`/admin/classes/${doc._id}`, { method:'DELETE' });
        await window.ClassesUI.load();
      }catch(err){
        alert('Delete failed: ' + safeText(err.message));
      }
    },
  };

  // boot
  window.addEventListener('load', async ()=>{
    try{
      DashUI.ensureRole('admin');
      DashUI.hydrateSidebarCollapse();
    }catch{}

    try{ await window.ClassesUI.load(); }catch{}
  });
})();

