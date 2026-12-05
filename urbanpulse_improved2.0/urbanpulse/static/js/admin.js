// UrbanPulse — admin console
(function () {
  const $ = (id) => document.getElementById(id);
  const filters = { status: '', category: '', q: '' };
  const STATUS_COLORS = { Reported: '#E0912B', Claimed: '#2C8C8C', 'In Progress': '#2E56C7', Resolved: '#3C7A58' };
  const money = (n) => '₹' + Math.round(n).toLocaleString('en-IN');
  const empty = (text) => `<p style="font-size:13px;color:var(--text-muted);">${text}</p>`;

  // ------------------------------------------------------------- overview
  async function loadStats() {
    const s = await fetchJSON('/api/stats');
    $('a-total').textContent = s.total;
    $('a-open').textContent = s.total - s.resolved;
    $('a-high').textContent = s.high_priority_open;
    $('a-rate').textContent = s.resolution_rate + '%';
  }

  // Plain CSS bars: three simple distributions don't justify a chart library.
  function barRows(data, colorOf) {
    const max = Math.max(1, ...Object.values(data));
    return Object.entries(data).map(([label, n]) => `
      <div class="bar-row">
        <span class="bar-row__label">${escapeHTML(label)}</span>
        <div class="bar-row__track"><div style="width:${n / max * 100}%;background:${colorOf(label)};"></div></div>
        <span class="bar-row__n mono">${n}</span>
      </div>`).join('');
  }

  function trendColumns(trend) {
    const max = Math.max(1, ...trend.map(t => t.count));
    return `<div class="trend">${trend.map(t => `
      <div class="trend__col" title="${t.date}: ${t.count} new">
        <span class="trend__n mono">${t.count || ''}</span>
        <div class="trend__bar" style="height:${t.count / max * 100}%;"></div>
        <span class="trend__d mono">${t.date.slice(8)}</span>
      </div>`).join('')}</div>`;
  }

  async function loadAnalytics() {
    const a = await fetchJSON('/api/analytics');
    $('chart-category').innerHTML = barRows(a.by_category, () => 'var(--blue)');
    $('chart-status').innerHTML = barRows(a.by_status, (s) => STATUS_COLORS[s] || '#999');
    $('chart-trend').innerHTML = trendColumns(a.trend);
  }

  async function loadHotspots() {
    const clusters = await fetchJSON('/api/hotspots');
    $('hotspot-list').innerHTML = clusters.length ? clusters.slice(0, 6).map(c => `
      <div class="hotspot-row">
        <div>
          <div class="cat">${escapeHTML(c.area)}</div>
          <div class="coords">${Object.entries(c.categories).map(([k, n]) => `${escapeHTML(k)} ×${n}`).join(' · ')}</div>
        </div>
        <span class="count">${c.count} open</span>
      </div>`).join('')
      : empty('No hotspots — open issues are not clustered anywhere.');
  }

  // --------------------------------------------------------- review queue
  async function loadReviewQueue() {
    const rows = await fetchJSON('/api/reviews');
    $('review-queue-panel').style.display = rows.length ? 'block' : 'none';
    const photoBox = (url, label, fallback) => `
      <div class="review-card__photo-box">
        ${url ? `<img src="${url}" data-zoom="${url}">` : `<div class="review-card__nophoto">${fallback}</div>`}
        <div class="lbl">${label}</div>
      </div>`;

    $('review-queue-list').innerHTML = rows.map(issue => `
      <div class="review-card">
        <div class="review-card__head">
          <div><div class="review-card__title">${escapeHTML(issue.title)}</div>
            <div class="review-card__meta">${escapeHTML(issue.category)} · by <strong>${escapeHTML(issue.resolved_by_name)}</strong>
              (${escapeHTML(issue.resolved_by_skill || '')}) · ${timeAgo(issue.updated_at)} · ₹${issue.reward_amount.toFixed(0)} on hold</div></div>
          <span class="badge" style="background:#fff;color:#8a5b0f;border:1px solid var(--amber);">Score ${issue.verification_score}/100</span>
        </div>
        <div class="review-card__photos">
          ${photoBox(issue.photo_url, 'Original report', 'No original photo')}
          ${photoBox(issue.completion_photo_url, "Worker's proof", 'Missing')}
        </div>
        <div class="review-card__reasons"><strong>Why it was flagged:</strong> ${escapeHTML(issue.verification_notes || 'Unspecified')}</div>
        <div class="review-card__actions">
          <button class="btn btn-ghost btn-sm" data-reject="${issue.id}">Reject — worker must redo</button>
          <button class="btn btn-primary btn-sm" data-approve="${issue.id}">Approve &amp; pay</button>
        </div>
      </div>`).join('');

    const list = $('review-queue-list');
    list.querySelectorAll('[data-zoom]').forEach(img => img.addEventListener('click', () => window.open(img.dataset.zoom, '_blank')));
    list.querySelectorAll('[data-approve]').forEach(btn => btn.addEventListener('click', () =>
      act(btn, `/api/issues/${btn.dataset.approve}/approve-reward`, {}, 'Approved — reward paid to the worker.')));
    list.querySelectorAll('[data-reject]').forEach(btn => btn.addEventListener('click', () => {
      const note = prompt('Tell the worker what to fix (optional):');
      if (note === null) return;                       // cancelled
      act(btn, `/api/issues/${btn.dataset.reject}/reject-reward`, { note }, 'Sent back to the worker.');
    }));
  }

  async function act(btn, url, body, okMessage) {
    btn.disabled = true;
    try {
      await fetchJSON(url, { method: 'POST', body: JSON.stringify(body) });
      showToast(okMessage);
      refreshAll();
    } catch (err) {
      showToast(err.message);
      btn.disabled = false;
    }
  }

  // -------------------------------------------------------------- rewards
  async function loadRewards() {
    const r = await fetchJSON('/api/rewards-summary');
    $('r-paid').textContent = money(r.paid);
    $('r-reserved').textContent = money(r.reserved);
    $('r-available').textContent = money(r.available);
    $('r-jobs').textContent = r.jobs_done;
    $('worker-leaderboard').innerHTML = r.leaderboard.length ? r.leaderboard.map((w, i) => `
      <div class="hotspot-row">
        <div><div class="cat">#${i + 1} ${escapeHTML(w.name)}</div>
          <div class="coords" style="font-family:var(--font-body);">${escapeHTML(w.skill || '')} · ${w.jobs} job${w.jobs === 1 ? '' : 's'}</div></div>
        <span class="count" style="background:var(--green-soft);color:var(--green);">${money(w.earned)}</span>
      </div>`).join('') : empty('No reward has been paid yet.');
  }

  async function loadSponsors() {
    const sponsors = await fetchJSON('/api/sponsors');
    const list = $('sponsor-list');
    list.innerHTML = sponsors.map(sp => {
      const pct = Math.max(0, Math.min(100, sp.budget_remaining / sp.budget_total * 100));
      return `
        <div class="sponsor-row ${sp.active ? '' : 'inactive'}">
          <div><div class="sp-name">${escapeHTML(sp.name)}</div>
            <div class="sp-meta">${escapeHTML(sp.category)} · ${money(sp.reward_per_issue)}/job · ${money(sp.budget_remaining)} of ${money(sp.budget_total)} free</div></div>
          <div style="display:flex;align-items:center;gap:10px;">
            <div class="sponsor-budget-bar"><div class="sponsor-budget-bar__fill" style="width:${pct}%;"></div></div>
            <button class="btn btn-ghost btn-sm" data-topup="${sp.id}">+ Top up</button>
            <button class="btn btn-ghost btn-sm" data-toggle="${sp.id}">${sp.active ? 'Pause' : 'Resume'}</button>
          </div>
        </div>`;
    }).join('');

    list.querySelectorAll('[data-toggle]').forEach(btn => btn.addEventListener('click', async () => {
      await fetchJSON(`/api/sponsors/${btn.dataset.toggle}/toggle`, { method: 'POST' });
      refreshAll();
    }));
    list.querySelectorAll('[data-topup]').forEach(btn => btn.addEventListener('click', async () => {
      const amount = Number(prompt("Top up this sponsor's budget by how many ₹?"));
      if (!amount || amount <= 0) return;
      try {
        await fetchJSON(`/api/sponsors/${btn.dataset.topup}/topup`, { method: 'POST', body: JSON.stringify({ amount }) });
        showToast('Budget topped up.');
        refreshAll();
      } catch (err) { showToast(err.message); }
    }));
  }

  $('form-add-sponsor').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await fetchJSON('/api/sponsors', { method: 'POST', body: JSON.stringify({
        name: $('sp-name').value.trim(), category: $('sp-category').value,
        reward_per_issue: $('sp-reward').value, budget_total: $('sp-budget').value }) });
      showToast('Sponsor added.');
      e.target.reset();
      refreshAll();
    } catch (err) { showToast(err.message); }
  });

  // --------------------------------------------------------- issues table
  function workerCell(i) {
    if (i.status === 'Resolved' && i.resolved_by_name) {
      const state = i.verification_status === 'pending_review'
        ? '<br><span style="color:var(--amber);">⚠️ payout awaiting review</span>'
        : i.reward_paid ? `<br>${money(i.reward_amount)} paid` : '';
      return `Resolved by <strong>${escapeHTML(i.resolved_by_name)}</strong>${state}`;
    }
    if (i.status === 'Claimed')
      return `Held by <strong>${escapeHTML(i.claimed_by_name)}</strong><br>${money(i.reward_amount)} reserved`;
    if (i.status === 'Reported')
      return i.estimated_reward > 0
        ? `<span style="color:var(--text-muted);">Open · ${money(i.estimated_reward)} reward</span>`
        : '<span style="color:var(--red);">No sponsor funding</span>';
    return '<span style="color:var(--text-muted);">—</span>';
  }

  // What an admin may do depends on the job: a worker-held job can only be taken back, and a
  // resolved one is final. This mirrors the rules the server enforces.
  function statusSelect(i) {
    if (i.status === 'Resolved') return `<select class="status-select" disabled><option>Resolved</option></select>`;
    const options = i.status === 'Claimed'
      ? [['Claimed', 'Claimed (worker)'], ['Reported', 'Take back → Reported']]
      : ADMIN_STATUSES.map(s => [s, s]);
    return `<select class="status-select" data-issue="${i.id}">${options.map(([v, l]) =>
      `<option value="${v}" ${v === i.status ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  }

  async function loadTable() {
    const params = new URLSearchParams();
    for (const k in filters) if (filters[k]) params.set(k, filters[k]);
    const issues = await fetchJSON('/api/issues?' + params);
    const tbody = $('issues-tbody');
    if (!issues.length) {
      tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;color:var(--text-muted);padding:24px;">No issues match these filters.</td></tr>';
      return;
    }
    tbody.innerHTML = issues.map(i => `
      <tr>
        <td><strong>${escapeHTML(i.title)}</strong><br><span style="font-size:11px;color:var(--text-muted);">${escapeHTML(i.address || '')}</span></td>
        <td>${escapeHTML(i.category)}</td>
        <td><span class="badge badge-priority-${i.priority}">${i.priority}</span></td>
        <td class="mono">${i.impact_score < 0 ? '—' : i.impact_score}</td>
        <td class="mono">${i.upvotes}</td>
        <td>${timeAgo(i.created_at)}</td>
        <td style="font-size:11.5px;">${workerCell(i)}</td>
        <td>${statusSelect(i)}</td>
      </tr>`).join('');

    tbody.querySelectorAll('select[data-issue]').forEach(sel => sel.addEventListener('change', async () => {
      try {
        await fetchJSON(`/api/issues/${sel.dataset.issue}/status`, { method: 'POST', body: JSON.stringify({ status: sel.value }) });
        showToast('Status updated.');
      } catch (err) { showToast(err.message); }
      refreshAll();                                    // also resets the dropdown if the server refused
    }));
  }

  const refreshAll = () => Promise.all([loadStats(), loadAnalytics(), loadHotspots(), loadReviewQueue(),
                                        loadRewards(), loadSponsors(), loadTable()]);

  document.addEventListener('DOMContentLoaded', () => {
    $('t-status').addEventListener('change', (e) => { filters.status = e.target.value; loadTable(); });
    $('t-category').addEventListener('change', (e) => { filters.category = e.target.value; loadTable(); });
    $('t-search').addEventListener('input', debounce((e) => { filters.q = e.target.value.trim(); loadTable(); }, 300));
    refreshAll();
    connectLive(refreshAll);
  });
})();
