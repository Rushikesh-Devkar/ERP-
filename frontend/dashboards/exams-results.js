/* Exams & Results - Admin/Teacher/Principal management UI entry */

(function(){
  const rootId = 'examsResultsMount';
  const API = '/api/admin';

  function safeText(v){
    if(v === null || v === undefined) return '—';
    return String(v);
  }

  async function apiCall(endpoint, options = {}){
    return DashAPI.apiCall(endpoint, options);
  }

  function showMount(html){
    const mount = document.getElementById(rootId);
    if(!mount) return;
    mount.innerHTML = html;
  }

  function showLoading(title='Loading'){ 
    showMount(`
      <div class="card-glass-light p-3">
        <div class="fw-bold">${safeText(title)}</div>
        <div class="text-muted" style="color:rgba(27,42,74,.65)!important; font-weight:700;">Loading...</div>
      </div>
    `);
  }

  async function loadDashboardStats(){
    try{
      showMount(`
        <div class="row g-3">
          <div class="col-12 col-lg-4">
            <div class="card-glass-light p-3">
              <div class="fw-bold">Upcoming / Ongoing / Completed</div>
              <div class="small text-muted" style="color:rgba(27,42,74,.65)!important; font-weight:800;">Computing (best-effort)</div>
              <div class="mt-2" id="exr_stat_examBuckets">—</div>
            </div>
          </div>
          <div class="col-12 col-lg-8">
            <div class="card-glass p-3">
              <div class="d-flex align-items-center justify-content-between mb-2">
                <h5 class="glass-title m-0"><i class="fa-solid fa-award me-2"></i>Exams (latest)</h5>
                <button class="btn btn-sm btn-soft rounded-pill" onclick="ExamsResultsUI.loadExams()"><i class="fa-solid fa-rotate me-1"></i>Reload</button>
              </div>
              <div id="exr_examsBox">Loading...</div>
            </div>
          </div>
        </div>
      `);

      await loadExams();

      // best-effort: existing API list exams
      const exams = await apiCall('/admin/exams').catch(()=>[]);
      const statEl = document.getElementById('exr_stat_examBuckets');
      if(statEl){
        statEl.textContent = `${Array.isArray(exams)?exams.length:0} exams loaded`;
      }
    }catch(e){
      showMount(`<div class="text-danger">Failed to load stats: ${safeText(e.message)}</div>`);
    }
  }

  async function loadExams(){
    try{
      const box = document.getElementById('exr_examsBox');
      if(!box) return;
      box.innerHTML = 'Loading...';

      const exams = await apiCall('/admin/exams');
      const list = Array.isArray(exams) ? exams : [];

      box.innerHTML = `
        <div class="table-responsive">
          <table class="table table-modern mb-0" style="color:var(--lightText)">
            <thead>
              <tr>
                <th>Name</th>
                <th>Exam Date</th>
                <th>Class</th>
                <th>Section</th>
                <th>Subject</th>
              </tr>
            </thead>
            <tbody>
              ${list.length ? list.slice(0,20).map(ex=>`
                <tr>
                  <td>${safeText(ex.name)}</td>
                  <td>${ex.examDate ? new Date(ex.examDate).toLocaleDateString() : '—'}</td>
                  <td>${safeText(ex.classId?.name || ex.classId)}</td>
                  <td>${safeText(ex.sectionId?.name || ex.sectionId)}</td>
                  <td>${safeText(ex.subjectId?.name || ex.subjectId)}</td>
                </tr>
              `).join('') : '<tr><td colspan="5">No exams found</td></tr>'}
            </tbody>
          </table>
        </div>
      `;
    }catch(e){
      const box = document.getElementById('exr_examsBox');
      if(box) box.innerHTML = `<div class="text-danger">Failed to load exams: ${safeText(e.message)}</div>`;
    }
  }

  // Expose minimal methods first (full module will be completed in backend/frontend phases)
  window.ExamsResultsUI = {
    loadDashboardStats,
    loadExams
  };

  // Auto-init
  window.addEventListener('load', () => {
    if(window.ExamsResultsUI?.loadDashboardStats){
      window.ExamsResultsUI.loadDashboardStats();
    }
  });
})();

