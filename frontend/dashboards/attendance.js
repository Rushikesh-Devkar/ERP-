(function(){
  // Shared API helper (same base as backend served pages)
  const token = localStorage.getItem('token');

  const apiCall = async (endpoint, options = {}) => {
    if(!window.DashAPI || !window.DashAPI.apiCall){
      // Script.js is required on this page; fail fast.
      throw new Error('DashAPI is not available. Ensure ../script.js is loaded.');
    }
    return window.DashAPI.apiCall(endpoint, options);
  };

  const safeText = (v) => (v === null || v === undefined ? '—' : String(v));

  function studentQueryParams(){
    const params = new URLSearchParams();
    const name = document.getElementById('stu_search_name')?.value;
    const adm = document.getElementById('stu_search_adm')?.value;
    const roll = document.getElementById('stu_search_roll')?.value;
    const classId = document.getElementById('stu_filter_class')?.value;
    const sectionId = document.getElementById('stu_filter_section')?.value;
    const date = document.getElementById('stu_filter_date')?.value;
    const month = document.getElementById('stu_filter_month')?.value;
    const year = document.getElementById('stu_filter_year')?.value;
    const academicYear = document.getElementById('stu_filter_academic_year')?.value;

    if(name) params.set('studentName', name);
    if(adm) params.set('admissionNo', adm);
    if(roll) params.set('rollNo', roll);
    if(classId) params.set('classId', classId);
    if(sectionId) params.set('sectionId', sectionId);
    if(date) params.set('from', date), params.set('to', date);
    if(month) params.set('month', month);
    if(year) params.set('year', year);
    if(academicYear) params.set('academicYear', academicYear);
    return params;
  }

  function staffQueryParams(){
    const params = new URLSearchParams();
    const q = document.getElementById('staff_search')?.value;
    const date = document.getElementById('staff_filter_date')?.value;
    const month = document.getElementById('staff_filter_month')?.value;
    const year = document.getElementById('staff_filter_year')?.value;

    if(q) params.set('q', q);
    if(date) params.set('from', date), params.set('to', date);
    if(month) params.set('month', month);
    if(year) params.set('year', year);
    return params;
  }

  function showBoxLoading(boxId, title){
    const box = document.getElementById(boxId);
    if(!box) return;
    box.innerHTML = `<div class="card-glass-light p-3"><div class="fw-bold">${title}</div><div class="text-muted" style="color:rgba(27,42,74,.65)!important; font-weight:700;">Loading...</div></div>`;
  }

  async function loadStudentAttendance(){
    showBoxLoading('stuAttendanceBox', 'Student Attendance');
    try{
      const params = studentQueryParams();
      const data = await apiCall('/admin/attendance/students?' + params.toString());
      const items = data?.items || [];

      document.getElementById('stuAttendanceBox').innerHTML = `
        <div class="d-flex align-items-center justify-content-between mb-2 flex-wrap gap-2">
          <div class="small" style="color:rgba(27,42,74,.65)!important; font-weight:800;">Total: ${items.length}</div>
        </div>
        <div class="table-responsive">
          <table class="table table-modern mb-0" style="color:var(--lightText)">
            <thead>
              <tr>
                <th>Student</th>
                <th>Class</th>
                <th>Section</th>
                <th>Date</th>
                <th>Status</th>
                <th>Marked By</th>
                <th>Attendance Time</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${items.length ? items.slice(0,150).map(row => `
                <tr>
                  <td>
                    <div class="d-flex align-items-center gap-2">
                      <img src="${row.student?.photo || 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='}" style="width:32px;height:32px;border-radius:50%;object-fit:cover;background:rgba(255,255,255,.05);" />
                      <div>
                        <div class="fw-bold">${safeText(row.student?.name)}</div>
                        <div class="small">Adm: ${safeText(row.student?.admissionNumber)} • Roll: ${safeText(row.student?.rollNo)}</div>
                      </div>
                    </div>
                  </td>
                  <td>${safeText(row.class)}</td>
                  <td>${safeText(row.section)}</td>
                  <td>${row.date ? new Date(row.date).toLocaleDateString() : '—'}</td>
                  <td><span class="badge badge-soft rounded-pill">${safeText(row.status)}</span></td>
                  <td>${row.markedByTeacherId || '—'}</td>
                  <td>${row.attendanceTime ? new Date(row.attendanceTime).toLocaleTimeString() : '—'}</td>
                  <td>
                    <div class="d-flex gap-2 flex-wrap">
                      <button class="btn btn-sm btn-soft rounded-pill" onclick="promptEditStudentAttendance('${row._id}')"><i class="fa-solid fa-pen me-1"></i>Edit</button>
                      <button class="btn btn-sm btn-soft rounded-pill" onclick="promptCorrectStudentAttendance('${row._id}')"><i class="fa-solid fa-check-double me-1"></i>Correct</button>
                      <button class="btn btn-sm btn-soft rounded-pill" onclick="deleteStudentAttendance('${row._id}')"><i class="fa-solid fa-trash me-1"></i>Delete</button>
                    </div>
                  </td>
                </tr>
              `).join('') : '<tr><td colspan="8">No attendance found</td></tr>'}
            </tbody>
          </table>
        </div>
      `;

    }catch(err){
      document.getElementById('stuAttendanceBox').innerHTML = `<div class="text-danger">Failed to load student attendance: ${safeText(err.message)}</div>`;
    }
  }

  function resetStudentFilters(){
    [
      'stu_search_name','stu_search_adm','stu_search_roll','stu_filter_date','stu_filter_month','stu_filter_year','stu_filter_academic_year'
    ].forEach(id => {
      const el = document.getElementById(id);
      if(el) el.value = '';
    });

    const selC = document.getElementById('stu_filter_class');
    const selS = document.getElementById('stu_filter_section');
    if(selC) selC.value = '';
    if(selS) selS.innerHTML = '<option value="">All Sections</option>';

    loadStudentAttendance();
  }

  async function loadStaffAttendance(){
    showBoxLoading('staffAttendanceBox', 'Staff Attendance');
    try{
      const params = staffQueryParams();
      const data = await apiCall('/admin/attendance/staff?' + params.toString());
      const items = data?.items || [];

      document.getElementById('staffAttendanceBox').innerHTML = `
        <div class="small" style="color:rgba(27,42,74,.65)!important; font-weight:800;">Total: ${items.length}</div>
        <div class="table-responsive mt-2">
          <table class="table table-modern mb-0" style="color:var(--lightText)">
            <thead>
              <tr>
                <th>Staff</th>
                <th>Department</th>
                <th>Designation</th>
                <th>Punch In</th>
                <th>Punch Out</th>
                <th>Working Hours</th>
                <th>Status</th>
                <th>Device</th>
              </tr>
            </thead>
            <tbody>
              ${items.length ? items.slice(0,150).map(row => `
                <tr>
                  <td>
                    <div class="d-flex align-items-center gap-2">
                      <img src="${row.staffId?.profilePhoto || 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='}" style="width:32px;height:32px;border-radius:50%;object-fit:cover;background:rgba(255,255,255,.05);" />
                      <div>
                        <div class="fw-bold">${safeText(row.staffId?.fullName)}</div>
                        <div class="small">${safeText(row.employeeId)} • ${safeText(row.staffId?.employeeId)}</div>
                      </div>
                    </div>
                  </td>
                  <td>${safeText(row.staffId?.department)}</td>
                  <td>${safeText(row.staffId?.designation)}</td>
                  <td>${row.punchIn ? new Date(row.punchIn).toLocaleTimeString() : '—'}</td>
                  <td>${row.punchOut ? new Date(row.punchOut).toLocaleTimeString() : '—'}</td>
                  <td>${row.workingHours ?? 0} hrs</td>
                  <td><span class="badge badge-soft rounded-pill">${safeText(row.status)}</span></td>
                  <td>${safeText(row.deviceName)}</td>
                </tr>
              `).join('') : '<tr><td colspan="8">No staff attendance found</td></tr>'}
            </tbody>
          </table>
        </div>
      `;

    }catch(err){
      document.getElementById('staffAttendanceBox').innerHTML = `<div class="text-danger">Failed to load staff attendance: ${safeText(err.message)}</div>`;
    }
  }

  function resetStaffFilters(){
    ['staff_search','staff_filter_date','staff_filter_month','staff_filter_year'].forEach(id => {
      const el = document.getElementById(id);
      if(el) el.value = '';
    });
    loadStaffAttendance();
  }

  function getActiveAttendanceTab(){
    const active = document.querySelector('#attendanceTabs .nav-link.active');
    if(!active) return 'students';
    return active.id === 'tab-staff' ? 'staff' : 'students';
  }

  function reloadAttendanceTab(){
    const tab = getActiveAttendanceTab();
    if(tab === 'staff') loadStaffAttendance();
    else loadStudentAttendance();
  }

  async function promptEditStudentAttendance(attendanceId){
    try{
      const current = prompt('Enter new status for this entry (Present/Absent/Late/Half Day/Medical Leave/Approved Leave/Holiday):', 'Present');
      if(!current) return;

      const studentId = prompt('Enter studentId (StudentAttendance entry studentId).');
      if(!studentId) return;

      await apiCall(`/admin/attendance/students/${attendanceId}?_=${Date.now()}` , {
        method: 'PUT',
        body: JSON.stringify({ studentId, status: current })
      });
      alert('Attendance updated');
      loadStudentAttendance();
    }catch(e){
      alert('Edit failed: ' + safeText(e.message));
    }
  }

  async function promptCorrectStudentAttendance(attendanceId){
    try{
      const studentId = prompt('Enter studentId (StudentAttendance entry studentId) to correct.');
      if(!studentId) return;

      const status = prompt('Enter corrected status:', 'Present');
      if(!status) return;

      const note = prompt('Optional correction note:', '');

      await apiCall(`/admin/attendance/students/${attendanceId}/correct?x=${Date.now()}` , {
        method: 'POST',
        body: JSON.stringify({ studentId, status, note })
      });

      alert('Correction applied');
      loadStudentAttendance();
    }catch(e){
      alert('Correction failed: ' + safeText(e.message));
    }
  }

  async function deleteStudentAttendance(attendanceId){
    try{
      const studentId = prompt('Enter studentId (entry) to delete.');
      if(!studentId) return;
      if(!confirm('Delete this attendance entry?')) return;

      await apiCall(`/admin/attendance/students/${attendanceId}?d=${Date.now()}`, {
        method: 'DELETE',
        body: JSON.stringify({ studentId })
      });

      alert('Deleted');
      loadStudentAttendance();
    }catch(e){
      alert('Delete failed: ' + safeText(e.message));
    }
  }

  function printAttendanceReport(){
    const activePane = document.querySelector('#attendanceTabs .nav-link.active');
    const paneId = activePane?.getAttribute('data-bs-target');
    const pane = paneId ? document.querySelector(paneId) : document.getElementById('pane-students');

    const html = `
      <html>
        <head>
          <title>Attendance Report</title>
          <style>
            body{font-family:Arial,Helvetica,sans-serif; padding:16px;}
            table{width:100%; border-collapse:collapse;}
            th,td{border:1px solid #ddd; padding:8px; font-size:12px;}
            th{background:#f5f5f5;}
            img{width:32px; height:32px; border-radius:50%; object-fit:cover;}
          </style>
        </head>
        <body>
          <h2 style="margin-bottom:10px;">Attendance Management Report</h2>
          <div style="margin-bottom:16px; color:#555;">${new Date().toLocaleString()}</div>
          ${pane ? pane.innerHTML : ''}
        </body>
      </html>
    `;

    const w = window.open('', '_blank');
    if(!w) return alert('Popup blocked. Allow popups to print.');
    w.document.open();
    w.document.write(html);
    w.document.close();
    w.focus();
    w.print();
  }

  function exportStudentAttendance(format){
    const box = document.getElementById('stuAttendanceBox');
    if(!box) return alert('No student attendance table to export.');

    if(format === 'csv' || format === 'excel'){
      const rows = Array.from(box.querySelectorAll('tbody tr'));
      if(!rows.length) return alert('No data to export.');

      const header = ['Student','Class','Section','Date','Status','Marked By','Attendance Time'];
      const csvLines = [header.join(',')];

      rows.forEach(tr => {
        const tds = Array.from(tr.querySelectorAll('td'));
        const safe = (v)=>'"' + String(v||'').replace(/"/g,'""').trim() + '"';
        const line = tds.slice(0,7).map(td => safe(td.innerText)).join(',');
        if(line) csvLines.push(line);
      });

      const blob = new Blob([csvLines.join('\n')], {type:'text/csv;charset=utf-8;'});
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `student-attendance-${format}-${Date.now()}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      return;
    }

    if(format === 'pdf'){
      printAttendanceReport();
      return;
    }

    alert('Unsupported export format');
  }

  function exportStaffAttendance(format){
    const box = document.getElementById('staffAttendanceBox');
    if(!box) return alert('No staff attendance table to export.');

    if(format === 'excel' || format === 'csv'){
      const rows = Array.from(box.querySelectorAll('tbody tr'));
      if(!rows.length) return alert('No data to export.');

      const header = ['Staff','Department','Designation','Punch In','Punch Out','Working Hours','Status','Device'];
      const csvLines = [header.join(',')];

      rows.forEach(tr => {
        const tds = Array.from(tr.querySelectorAll('td'));
        const safe = (v)=>'"' + String(v||'').replace(/"/g,'""').trim() + '"';
        const line = tds.slice(0,8).map(td => safe(td.innerText)).join(',');
        if(line) csvLines.push(line);
      });

      const blob = new Blob([csvLines.join('\n')], {type:'text/csv;charset=utf-8;'});
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `staff-attendance-${format}-${Date.now()}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      return;
    }

    if(format === 'pdf'){
      printAttendanceReport();
      return;
    }

    alert('Unsupported export format');
  }


  async function initClassSectionDropdowns(){
    try{
      const classes = await apiCall('/admin/classes');
      const selC = document.getElementById('stu_filter_class');
      if(selC && Array.isArray(classes)){
        selC.innerHTML = '<option value="">All Classes</option>' + classes.map(c => `<option value="${c._id}">${safeText(c.name)}</option>`).join('');
      }

      if(selC){
        selC.addEventListener('change', async () => {
          try{
            const sections = await apiCall('/admin/sections' + (selC.value ? `?classId=${selC.value}` : ''));
            const selS = document.getElementById('stu_filter_section');
            if(selS && Array.isArray(sections)){
              selS.innerHTML = '<option value="">All Sections</option>' + sections.map(s => `<option value="${s._id}">${safeText(s.name)}</option>`).join('');
            }
          }catch(e){}
        });
      }
    }catch(e){}
  }

  // Bind globals for inline onclick handlers
  window.loadStudentAttendance = loadStudentAttendance;
  window.loadStaffAttendance = loadStaffAttendance;
  window.resetStudentFilters = resetStudentFilters;
  window.resetStaffFilters = resetStaffFilters;
  window.reloadAttendanceTab = reloadAttendanceTab;
  window.promptEditStudentAttendance = promptEditStudentAttendance;
  window.promptCorrectStudentAttendance = promptCorrectStudentAttendance;
  window.deleteStudentAttendance = deleteStudentAttendance;
  window.printAttendanceReport = printAttendanceReport;
  window.exportStudentAttendance = exportStudentAttendance;
  window.exportStaffAttendance = exportStaffAttendance;

  // Init
  document.addEventListener('DOMContentLoaded', async () => {
    if(window.DashUI && window.DashUI.ensureRole) window.DashUI.ensureRole('admin');
    if(window.DashUI && window.DashUI.hydrateSidebarCollapse) window.DashUI.hydrateSidebarCollapse();

    await initClassSectionDropdowns();
    loadStudentAttendance();
    // Staff tab will be loaded on demand or by default? Keep same as Admin page behavior: student first.
  });
})();

