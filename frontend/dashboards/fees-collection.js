(function(){
  const safeText = (v) => (v === null || v === undefined ? '—' : String(v));

  const requireAdmin = () => {
    if(window.DashUI && window.DashUI.ensureRole) window.DashUI.ensureRole('admin');
  };

  const init = async () => {
    requireAdmin();

    const mount = document.getElementById('feesCollectionMount');
    if(!mount) return;

    // NOTE: Backend fees module is not yet implemented.
    // This file provides the UI wiring scaffolding and will be upgraded once backend APIs exist.

    mount.innerHTML = `
      <div class="card-glass-light p-3">
        <div class="d-flex align-items-center justify-content-between flex-wrap gap-2 mb-3">
          <div>
            <div class="fw-bold">Fee Collection</div>
            <div class="text-muted" style="color:rgba(27,42,74,.65)!important; font-weight:800;">UI ready • Waiting for backend fees APIs</div>
          </div>
          <div class="d-flex gap-2">
            <button class="btn btn-soft rounded-pill btn-sm" onclick="window.location.reload()"><i class="fa-solid fa-rotate me-2"></i>Refresh</button>
          </div>
        </div>

        <div class="row g-2">
          <div class="col-12 col-md-4">
            <input class="form-control" id="fee_search_name" placeholder="Student Name" />
          </div>
          <div class="col-12 col-md-3">
            <input class="form-control" id="fee_search_adm" placeholder="Admission Number" />
          </div>
          <div class="col-12 col-md-3">
            <input class="form-control" id="fee_search_roll" placeholder="Roll Number" />
          </div>
          <div class="col-12 col-md-2">
            <input class="form-control" id="fee_search_studentId" placeholder="Student ID" />
          </div>
          <div class="col-12 col-md-2">
            <input class="form-control" id="fee_search_mobile" placeholder="Mobile Number" />
          </div>
        </div>

        <div class="d-flex gap-2 mt-3 flex-wrap">
          <button class="btn btn-accent rounded-pill" id="fee_search_btn"><i class="fa-solid fa-magnifying-glass me-2"></i>Search</button>
          <button class="btn btn-soft rounded-pill" id="fee_reset_btn"><i class="fa-solid fa-eraser me-2"></i>Reset</button>
        </div>
      </div>

      <div class="mt-3" id="fee_studentPanel"></div>
      <div class="mt-3" id="fee_summaryPanel"></div>
      <div class="mt-3" id="fee_historyPanel"></div>
    `;

    const doSearch = async () => {
      const panel = document.getElementById('fee_studentPanel');
      const summary = document.getElementById('fee_summaryPanel');
      const history = document.getElementById('fee_historyPanel');

      if(panel) panel.innerHTML = '';
      if(summary) summary.innerHTML = '';
      if(history) history.innerHTML = '';

      panel.innerHTML = `
        <div class="card-glass-light p-3">
          <div class="fw-bold">Searching...</div>
          <div class="text-muted" style="color:rgba(27,42,74,.65)!important; font-weight:800;">No backend fee search APIs yet.</div>
        </div>
      `;

      // Placeholder: backend integration will replace this.
      alert('Fees backend APIs not implemented yet in this repo. Only navigation scaffolding is done.');
    };

    const reset = () => {
      ['fee_search_name','fee_search_adm','fee_search_roll','fee_search_studentId','fee_search_mobile'].forEach(id => {
        const el = document.getElementById(id);
        if(el) el.value = '';
      });
      const ids = ['fee_studentPanel','fee_summaryPanel','fee_historyPanel'];
      ids.forEach(id => {
        const el = document.getElementById(id);
        if(el) el.innerHTML = '';
      });
    };

    const searchBtn = document.getElementById('fee_search_btn');
    const resetBtn = document.getElementById('fee_reset_btn');
    if(searchBtn) searchBtn.addEventListener('click', doSearch);
    if(resetBtn) resetBtn.addEventListener('click', reset);
  };

  document.addEventListener('DOMContentLoaded', init);

})();

