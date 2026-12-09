// analytics.js
let analyticsData = [];
let scheduledData = [];
let activeChart = null;

// Re-render chart if theme changes
window.addEventListener('themeChanged', () => {
  if (activeChart) {
    const groupName = activeChart.canvas.dataset.group;
    const make = activeChart.canvas.dataset.make;
    const model = activeChart.canvas.dataset.model;
    if (groupName && make && model) {
      renderAnalyticsDetailChart(groupName, make, model);
    }
  }
});

async function loadAnalytics() {
  const container = document.getElementById('analytics-content');
  if (!container) return;

  container.innerHTML = `
    <div class="analytics-grid">
      <div class="card" style="height: 120px;"><div class="skeleton" style="height: 15px; width: 40%; margin-bottom: 15px;"></div><div class="skeleton" style="height: 30px; width: 60%; margin-bottom: 10px;"></div></div>
      <div class="card" style="height: 120px;"><div class="skeleton" style="height: 15px; width: 40%; margin-bottom: 15px;"></div><div class="skeleton" style="height: 30px; width: 60%; margin-bottom: 10px;"></div></div>
    </div>
  `;

  try {
    const res = await fetch('/api/analytics/metrics');
    if (!res.ok) throw new Error('Fetch failed');
    const json = await res.json();
    analyticsData = json.metrics || [];
    scheduledData = json.scheduled || [];
    renderCampaignGroups();
  } catch (err) {
    console.error("Failed to fetch metrics", err);
    container.innerHTML = `<div class="empty-state"><p class="text-danger">Failed to connect to backend.</p></div>`;
  }
}

function getGroupName(name) {
  return name ? name : "Legacy Campaigns";
}

window.renderCampaignGroups = function () {
  const container = document.getElementById('analytics-content');
  if (!container) return;

  document.getElementById('current-page-title').innerText = "Analytics Overview";

  if (analyticsData.length === 0 && scheduledData.length === 0) {
    container.innerHTML = `
      <div class="empty-state" style="padding: 60px 20px; background: var(--bg-card); border-radius: 16px; border: 1px dashed var(--border-color); display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 400px; text-align: center; margin-top: 20px;">
        <div style="background: rgba(94, 106, 210, 0.1); border-radius: 50%; padding: 24px; margin-bottom: 24px; box-shadow: 0 0 0 10px rgba(94, 106, 210, 0.05);">
          <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#5e6ad2" stroke-width="1.5"><circle cx="12" cy="12" r="10"></circle><path d="M8 14s1.5 2 4 2 4-2 4-2"></path><line x1="9" y1="9" x2="9.01" y2="9"></line><line x1="15" y1="9" x2="15.01" y2="9"></line></svg>
        </div>
        <h2 class="text-primary font-medium" style="font-size: 24px; margin-bottom: 12px;">No campaigns yet!</h2>
        <p class="text-muted" style="font-size: 16px; max-width: 400px; margin-bottom: 32px; line-height: 1.5;">Looks like you haven't created any campaigns. Click below to get started and launch your first AI-driven marketing sequence.</p>
        <button class="primary-btn" style="font-size: 16px; padding: 12px 28px; border-radius: 8px; display: flex; align-items: center; gap: 8px; transition: transform 0.2s, box-shadow 0.2s;" onmouseover="this.style.transform='translateY(-2px)'; this.style.boxShadow='0 10px 20px -10px var(--accent-color)'" onmouseout="this.style.transform='translateY(0)'; this.style.boxShadow='none'" onclick="window.location.href='../campaigns/index.html'">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
          Create Campaign
        </button>
      </div>
    `;
    return;
  }

  // Group everything by campaign_group_name
  const groups = new Set();
  analyticsData.forEach(c => groups.add(getGroupName(c.campaign_group_name)));
  scheduledData.forEach(s => groups.add(getGroupName(s.campaign_group_name)));

  const gridHtml = `
    <div class="analytics-grid">
      ${Array.from(groups).map(group => `
        <div class="card metric-card" style="cursor: pointer; transition: transform 0.2s;" onmouseover="this.style.transform='scale(1.02)'" onmouseout="this.style.transform='scale(1)'" onclick="renderVehicleGroup('${window.escapeHtml(group.replace(/'/g, "\\'"))}')">
          <div class="flex-1">
            <h3 class="text-primary text-xl" style="margin-bottom: 8px;">${window.escapeHtml(group)}</h3>
            <p class="text-muted text-sm mt-2 flex align-center" style="gap: 6px;">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
              Click to view vehicles
            </p>
          </div>
        </div>
      `).join('')}
    </div>
  `;
  container.innerHTML = gridHtml;
}

window.renderVehicleGroup = function (groupName) {
  const container = document.getElementById('analytics-content');

  // Update breadcrumb
  document.getElementById('current-page-title').innerHTML = `<span style="cursor:pointer; color:var(--text-secondary);" onclick="renderCampaignGroups()">Analytics Overview</span> <span class="separator">/</span> <span class="text-primary">${window.escapeHtml(groupName)}</span>`;

  // Find all distinct vehicles in this group
  const vehiclesMap = new Map(); // key: "Make Model", value: object

  const processItem = (item, isScheduled) => {
    const gName = getGroupName(item.campaign_group_name);
    if (gName !== groupName) return;

    const key = `${item.make} ${item.model}`;
    if (!vehiclesMap.has(key)) {
      vehiclesMap.set(key, { make: item.make, model: item.model, nextPost: null, hasPublished: false, deletedCount: 0 });
    }

    const v = vehiclesMap.get(key);
    if (isScheduled) {
      const d = new Date(item.scheduled_date);
      if (!v.nextPost || d < v.nextPost) {
        v.nextPost = d;
      }
    } else {
      v.hasPublished = true;
      if (item.is_deleted) v.deletedCount++;
    }
  };

  analyticsData.forEach(c => processItem(c, false));
  scheduledData.forEach(s => processItem(s, true));

  const vehicles = Array.from(vehiclesMap.values());

  const gridHtml = `
    <div class="analytics-grid">
      ${vehicles.map(v => `
        <div class="card metric-card">
          <div class="flex-1">
            <h3 class="text-primary" style="font-size: 18px; margin-bottom: 12px;">${window.escapeHtml(v.make)} ${window.escapeHtml(v.model)}</h3>
            ${v.nextPost ? `<div class="mt-2 text-sm" style="color: #4ade80; display:flex; align-items:center; gap:6px; background: rgba(74, 222, 128, 0.1); padding: 6px 12px; border-radius: 6px; border: 1px solid rgba(74, 222, 128, 0.2);"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg> Next Post: ${v.nextPost.toLocaleString()}</div>` : '<div class="mt-2 text-sm text-muted" style="display:flex; align-items:center; gap:6px;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg> No upcoming posts scheduled</div>'}
            ${v.deletedCount > 0 ? `<div class="deleted-badge mt-2">${v.deletedCount} post(s) deleted on Bluesky</div>` : ''}
          </div>
          ${v.hasPublished ? `<button class="secondary-btn w-full mt-4" onclick="renderAnalyticsDetailChart('${window.escapeHtml(groupName.replace(/'/g, "\\'"))}', '${window.escapeHtml(v.make.replace(/'/g, "\\'"))}', '${window.escapeHtml(v.model.replace(/'/g, "\\'"))}')">View Insights</button>` : `<button class="secondary-btn w-full mt-4" disabled style="opacity:0.5; cursor:not-allowed;">No Data Yet</button>`}
        </div>
      `).join('')}
    </div>
  `;
  container.innerHTML = `
    <div class="mb-4">
        <button class="secondary-btn" onclick="renderCampaignGroups()">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right:6px;"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>
          Back to Campaign Groups
        </button>
    </div>
    ${gridHtml}
  `;
}

window.renderAnalyticsDetailChart = function (groupName, make, model) {
  const container = document.getElementById('analytics-content');
  if (!container) return;

  document.getElementById('current-page-title').innerHTML = `<span style="cursor:pointer; color:var(--text-secondary);" onclick="renderCampaignGroups()">Analytics Overview</span> <span class="separator">/</span> <span style="cursor:pointer; color:var(--text-secondary);" onclick="renderVehicleGroup('${window.escapeHtml(groupName.replace(/'/g, "\\'"))}')">${window.escapeHtml(groupName)}</span> <span class="separator">/</span> <span class="text-primary">${window.escapeHtml(make)} ${window.escapeHtml(model)}</span>`;


  const theme = document.documentElement.getAttribute('data-theme');
  const textColor = theme === 'dark' ? '#8a8f98' : '#64748b';
  const gridColor = theme === 'dark' ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)';

  container.innerHTML = `
    <div class="card">
      <div class="card-header flex-between">
        <div>
          <h3>${window.escapeHtml(make)} ${window.escapeHtml(model)}</h3>
          <p class="text-muted text-sm">Engagement Insights Timeline</p>
        </div>
        <button class="secondary-btn" onclick="renderVehicleGroup('${window.escapeHtml(groupName.replace(/'/g, "\\'"))}')">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right:6px;"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>
          Back to Vehicles
        </button>
      </div>
      <div class="card-body">
        <div class="chart-container" style="height: 400px;">
          <canvas id="analyticsChart" data-group="${window.escapeHtml(groupName)}" data-make="${window.escapeHtml(make)}" data-model="${window.escapeHtml(model)}"></canvas>
        </div>
      </div>
    </div>
  `;

  // Get all published posts for this specific vehicle in this group, sorted chronologically
  const posts = analyticsData
    .filter(c => getGroupName(c.campaign_group_name) === groupName && c.make === make && c.model === model)
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at));

  const labels = posts.map((p, i) => `Post ${i + 1} (${new Date(p.created_at).toLocaleDateString()})${p.is_deleted ? ' (Deleted)' : ''}`);
  const likesData = posts.map(p => p.likes || 0);
  const repostsData = posts.map(p => p.reposts || 0);
  const repliesData = posts.map(p => p.replies || 0);

  const ctx = document.getElementById('analyticsChart').getContext('2d');
  if (activeChart) activeChart.destroy();

  // Use a line chart to show the timeline progression
  activeChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels: labels,
      datasets: [
        { label: 'Likes', data: likesData, borderColor: '#e25858', backgroundColor: 'rgba(226, 88, 88, 0.1)', fill: true, tension: 0.3, pointRadius: 5 },
        { label: 'Reposts', data: repostsData, borderColor: '#5e6ad2', backgroundColor: 'rgba(94, 106, 210, 0.1)', fill: true, tension: 0.3, pointRadius: 5 },
        { label: 'Replies', data: repliesData, borderColor: '#3fb950', backgroundColor: 'rgba(63, 185, 80, 0.1)', fill: true, tension: 0.3, pointRadius: 5 }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { labels: { color: textColor, font: { family: 'Inter' } }, position: 'top' },
        tooltip: {
          mode: 'index',
          intersect: false,
        }
      },
      interaction: {
        mode: 'nearest',
        axis: 'x',
        intersect: false
      },
      scales: {
        y: { beginAtZero: true, ticks: { color: textColor, precision: 0 }, grid: { color: gridColor, drawBorder: false } },
        x: { ticks: { color: textColor }, grid: { display: false, drawBorder: false } }
      }
    }
  });
}

// Load analytics immediately
loadAnalytics();
