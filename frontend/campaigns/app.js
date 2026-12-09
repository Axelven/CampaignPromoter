// app.js
let campaigns = [];
let activeCampaignId = null;

// Helper UUID
function generateUUID() {
  return crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2, 15);
}

// Format Date
function formatScheduledDate(dateString) {
  if (!dateString) return 'None';
  const d = new Date(dateString);
  const now = new Date();
  const diff = d - now;

  if (diff < 0) return 'Published';

  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));

  const formatted = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  return `${formatted} <span class="text-xs text-muted">(in ${days}d ${hours}h)</span>`;
}

async function fetchCampaigns() {
  try {
    const response = await fetch('/api/vehicles/all');
    if (!response.ok) {
      if (response.status === 401) return; // Handled by interceptor
      throw new Error('Failed to fetch campaigns');
    }
    const data = await response.json();
    if (data.status === 'success') {
      campaigns = data.campaigns || [];
      renderCampaigns();
      renderKPIs();
      renderChart();
      renderActivityFeed();
    }
  } catch (error) {
    console.error("Error loading campaigns:", error);
    campaigns = [];
    renderCampaigns();
  }
}

// Calculate total traction for a single campaign
function getCampaignTraction(campaign) {
  let total = 0;
  campaign.posts.forEach(post => {
    total += post.traction.views + post.traction.likes + post.traction.replies + post.traction.shares;
  });
  return total;
}

// Calculate next scheduled post
function getNextPostScheduled(campaign) {
  const futurePosts = campaign.posts.filter(p => !p.isPublished && p.date > Date.now());
  if (futurePosts.length === 0) return 'None';
  futurePosts.sort((a, b) => a.date - b.date);
  return formatScheduledDate(futurePosts[0].date);
}

// Render Campaigns Table
function renderCampaigns() {
  const stack = document.getElementById('campaigns-stack');
  if (!stack) return;

  stack.innerHTML = '';

  if (campaigns.length === 0) {
    stack.innerHTML = '<tr><td colspan="5" class="text-center text-muted py-4">No campaigns found. Click "+ ADD CAMPAIGN" to create one.</td></tr>';
    return;
  }

  campaigns.forEach((camp) => {
    const row = document.createElement('tr');
    row.className = 'vehicle-row';
    row.dataset.id = camp.id;
    row.addEventListener('click', () => openCampaignForm(camp.id));

    const totalTraction = getCampaignTraction(camp).toLocaleString();
    const nextPost = getNextPostScheduled(camp);

    row.innerHTML = `
      <td>
        <div class="font-medium">${camp.name}</div>
        <div class="text-muted text-sm monospaced mt-1">${camp.vehicle.year} ${camp.vehicle.make} ${camp.vehicle.model}</div>
      </td>
      <td class="text-accent font-medium">${totalTraction}</td>
      <td class="monospaced">${camp.posts.length} Total</td>
      <td class="monospaced">${nextPost}</td>
      <td>
        <span class="status-badge ${camp.status === 'ACTIVE' ? 'active' : camp.status === 'AUCTION' ? 'sold' : 'campaign'}">${camp.status}</span>
      </td>
    `;
    stack.appendChild(row);
  });

  renderCampaignSideList();
}

function renderCampaignSideList() {
  const sideList = document.getElementById('campaign-side-list');
  if (!sideList) return;

  sideList.innerHTML = '';

  const visibleCampaigns = campaigns.filter(c => c.status !== 'DRAFT');

  if (visibleCampaigns.length === 0) {
    sideList.innerHTML = '<div class="text-muted text-sm text-center">No campaigns yet.</div>';
    return;
  }

  visibleCampaigns.forEach(camp => {
    const item = document.createElement('div');
    item.className = `side-list-item ${camp.id === activeCampaignId ? 'active' : ''}`;
    // Change to navigate to Media view instead of editing form
    item.addEventListener('click', () => {
      switchView('media');
      // Delay slightly to allow DOM to render before toggling accordion
      setTimeout(() => {
        const accordionBody = document.getElementById(`accordion-body-${camp.id}`);
        if (accordionBody && accordionBody.classList.contains('hidden')) {
          toggleAccordion(camp.id);
        }
        // Scroll to it
        if (accordionBody) {
          accordionBody.previousElementSibling.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 50);
    });

    item.innerHTML = `
      <div class="flex-between">
        <div>
          <div class="font-medium text-sm mb-1">${window.escapeHtml(camp.name || 'Unnamed')}</div>
          <div class="text-xs text-muted monospaced">${window.escapeHtml(camp.vehicle.year)} ${window.escapeHtml(camp.vehicle.make)}</div>
        </div>
        <div>
          <span class="status-badge ${camp.status === 'ACTIVE' ? 'active' : camp.status === 'AUCTION' ? 'sold' : 'campaign'}" style="font-size: 10px; padding: 2px 6px;">${camp.status}</span>
        </div>
      </div>
    `;
    sideList.appendChild(item);
  });
}

// Render KPI Cards
function renderKPIs() {
  let currentViews = 0, currentLikes = 0, currentReplies = 0, currentShares = 0;
  let prevViews = 0, prevLikes = 0, prevReplies = 0, prevShares = 0;

  const now = Date.now();
  const thirtyDays = 30 * 24 * 60 * 60 * 1000;

  campaigns.forEach(camp => {
    if (camp.status !== 'DRAFT') {
      camp.posts.forEach(post => {
        const postTime = new Date(post.date).getTime();
        const diff = now - postTime;

        if (diff >= 0 && diff <= thirtyDays) {
          currentViews += post.traction.views;
          currentLikes += post.traction.likes;
          currentReplies += post.traction.replies;
          currentShares += post.traction.shares;
        } else if (diff > thirtyDays && diff <= thirtyDays * 2) {
          prevViews += post.traction.views;
          prevLikes += post.traction.likes;
          prevReplies += post.traction.replies;
          prevShares += post.traction.shares;
        }
      });
    }
  });

  document.getElementById('kpi-views').innerText = currentViews.toLocaleString();
  document.getElementById('kpi-likes').innerText = currentLikes.toLocaleString();
  document.getElementById('kpi-replies').innerText = currentReplies.toLocaleString();
  document.getElementById('kpi-shares').innerText = currentShares.toLocaleString();

  const updatePct = (id, current, prev) => {
    const el = document.getElementById(id);
    if (!el) return;
    if (prev === 0) {
      el.innerText = current > 0 ? '+100.0%' : '+0.0%';
      el.className = current > 0 ? 'text-success text-xs font-medium' : 'text-muted text-xs font-medium';
    } else {
      const pct = ((current - prev) / prev) * 100;
      const sign = pct > 0 ? '+' : '';
      el.innerText = `${sign}${pct.toFixed(1)}%`;
      el.className = pct > 0 ? 'text-success text-xs font-medium' : (pct < 0 ? 'text-danger text-xs font-medium' : 'text-muted text-xs font-medium');
    }
  };

  updatePct('kpi-views-pct', currentViews, prevViews);
  updatePct('kpi-likes-pct', currentLikes, prevLikes);
  updatePct('kpi-replies-pct', currentReplies, prevReplies);
  updatePct('kpi-shares-pct', currentShares, prevShares);
}

// View Switching Logic
function switchView(viewId, pushState = true) {
  if (pushState && (viewId === 'dashboard' || viewId === 'campaigns' || viewId === 'media')) {
    window.history.pushState({ view: viewId }, '', `/${viewId}`);
  }

  document.getElementById('view-dashboard').classList.add('hidden');
  document.getElementById('view-dashboard').classList.remove('active');
  document.getElementById('view-campaign-form').classList.add('hidden');
  document.getElementById('view-campaign-form').classList.remove('active');

  const viewMedia = document.getElementById('view-media');
  if (viewMedia) {
    viewMedia.classList.add('hidden');
    viewMedia.classList.remove('active');
  }

  document.getElementById('nav-dashboard').classList.remove('active');
  document.getElementById('nav-campaigns').classList.remove('active');

  const navMedia = document.getElementById('nav-media');
  if (navMedia) navMedia.classList.remove('active');

  if (viewId === 'dashboard') {
    document.getElementById('view-dashboard').classList.remove('hidden');
    document.getElementById('view-dashboard').classList.add('active');
    document.getElementById('nav-dashboard').classList.add('active');
    renderChart(); // Re-render chart to ensure sizing is correct after unhiding
  } else if (viewId === 'campaigns') {
    document.getElementById('view-campaign-form').classList.remove('hidden');
    document.getElementById('view-campaign-form').classList.add('active');
    document.getElementById('nav-campaigns').classList.add('active');
  } else if (viewId === 'media') {
    if (viewMedia) {
      viewMedia.classList.remove('hidden');
      viewMedia.classList.add('active');
    }
    if (navMedia) navMedia.classList.add('active');
    renderMediaView();
  }
}

// Campaign Form Logic
let vehicleGroupCount = 1;

window.addVehicleGroup = function () {
  vehicleGroupCount++;

  // Find the first vehicle card to clone
  const formColumn = document.querySelector('.campaign-form-column');
  const originalCard = formColumn.querySelector('.figma-card'); // The Lot Assignment card

  const newCard = originalCard.cloneNode(true);

  // Update the title
  const title = newCard.querySelector('h2');
  if (title) title.innerText = `Lot ${vehicleGroupCount} Assignment`;

  // Add a trash icon to the flex-between container
  const headerRow = newCard.querySelector('.flex-between');
  if (headerRow) {
    const trashIconHTML = `
      <svg class="delete-lot-btn" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#ff4d4f" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="cursor: pointer;">
        <polyline points="3 6 5 6 21 6"></polyline>
        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
        <line x1="10" y1="11" x2="10" y2="17"></line>
        <line x1="14" y1="11" x2="14" y2="17"></line>
      </svg>
    `;
    headerRow.insertAdjacentHTML('beforeend', trashIconHTML);

    const trashIcon = headerRow.querySelector('.delete-lot-btn');
    trashIcon.addEventListener('click', () => {
      newCard.remove();
      updateVehicleGroupCounts();
    });
  }

  // Clear the inputs
  newCard.querySelectorAll('input, textarea').forEach(input => {
    input.value = '';
  });

  // Insert it before the Add Vehicle button wrapper
  const btnWrapper = document.getElementById('add-vehicle-wrapper');
  formColumn.insertBefore(newCard, btnWrapper);

  // Scroll to the new card
  newCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
};

function updateVehicleGroupCounts() {
  const formColumn = document.querySelector('.campaign-form-column');
  // Get all cards except the Strategy Card
  const lotCards = Array.from(formColumn.querySelectorAll('.figma-card')).filter(card => {
    const h2 = card.querySelector('h2');
    return h2 && h2.innerText.includes('Lot');
  });

  vehicleGroupCount = lotCards.length;

  lotCards.forEach((card, index) => {
    const h2 = card.querySelector('h2');
    if (h2) h2.innerText = `Lot ${index + 1} Assignment`;
  });
}

function openCampaignForm(campaignId) {
  activeCampaignId = campaignId;
  const camp = campaigns.find(c => c.id === campaignId);
  if (!camp) return;

  switchView('campaigns');

  // Bind existing data
  document.getElementById('cf-name').value = camp.name || '';
  document.getElementById('cf-year').value = camp.vehicle.year || '';
  document.getElementById('cf-make').value = camp.vehicle.make || '';
  document.getElementById('cf-model').value = camp.vehicle.model || '';
  document.getElementById('cf-goals').value = camp.vehicle.campaignGoals || '';

  // Update side list UI
  renderCampaignSideList();

  // Render images if any
  renderFilesContainer(camp);

  // Remove old listeners by cloning (quick hack for single-page app)
  const generateBtn = document.getElementById('btn-generate-campaign');
  const newGenerateBtn = generateBtn.cloneNode(true);
  generateBtn.parentNode.replaceChild(newGenerateBtn, generateBtn);

  newGenerateBtn.addEventListener('click', async () => {
    // Save data back to object locally
    camp.name = document.getElementById('cf-name').value || 'New Campaign';
    camp.vehicle.year = document.getElementById('cf-year').value;
    camp.vehicle.make = document.getElementById('cf-make').value;
    camp.vehicle.model = document.getElementById('cf-model').value;
    camp.vehicle.campaignGoals = document.getElementById('cf-goals').value;

    const campaignType = document.getElementById('cf-type').value;
    const startDate = document.getElementById('cf-start-date').value;
    const endDate = document.getElementById('cf-end-date').value;
    const dripTime = document.getElementById('cf-time').value;
    const frequency = parseInt(document.getElementById('cf-frequency').value) || 1;

    let manualDatesArray = [];

    if (campaignType === 'auto_drip') {
      if (!startDate || !endDate) return alert("⚠️ Please select a Start Date and End Date.");
    } else if (campaignType === 'manual_drip') {
      const dateRows = document.querySelectorAll('.manual-date-row');
      for (const row of dateRows) {
        const d = row.querySelector('.manual-date').value;
        const t = row.querySelector('.manual-time').value;
        if (!d || !t) return alert("⚠️ Please fill out all selected dates and times.");

        const dt = new Date(`${d}T${t}`);
        if (dt < new Date()) return alert("⚠️ Dates cannot be in the past.");

        manualDatesArray.push(`${d}T${t}`);
      }
      if (manualDatesArray.length === 0) return alert("⚠️ Please add at least one date.");
    }

    window.setModalState('loading');
    window.updateProgress('Uploading images...', 10);
    document.getElementById('overlay-progress').classList.remove('hidden');

    try {
      let localImageUrls = [];
      let rawImages = [];
      if (camp.vehicle.images.length > 0) {
        rawImages = camp.vehicle.images;
        localImageUrls = rawImages.map(file => URL.createObjectURL(file));
      }

      window.updateProgress(`Crafting AI campaign for ${camp.vehicle.make}...`, 50);

      const dataFormData = new FormData();
      dataFormData.append('client_vehicle_id', camp.id);
      dataFormData.append('year', camp.vehicle.year);
      dataFormData.append('make', camp.vehicle.make);
      dataFormData.append('model', camp.vehicle.model);
      dataFormData.append('campaign_goals', camp.vehicle.campaignGoals);
      dataFormData.append('campaign_type', campaignType);

      if (campaignType === 'auto_drip') {
        dataFormData.append('start_date', startDate);
        dataFormData.append('end_date', endDate);
        dataFormData.append('frequency', frequency);
        dataFormData.append('drip_time', dripTime);
      } else if (campaignType === 'manual_drip') {
        dataFormData.append('manual_dates', JSON.stringify(manualDatesArray));
      }

      const copyRes = await fetch('/api/vehicles/generate_copy', { method: 'POST', body: dataFormData });

      if (!copyRes.ok) {
        const errText = await copyRes.text();
        window.setModalState('error', `Server error (${copyRes.status}): ${errText}`);
        return;
      }

      const copyData = await copyRes.json();

      if (copyData.status === 'error') {
        window.setModalState('error', copyData.message);
        return;
      }

      let parsed_drip_sequence = null;
      if (campaignType !== 'single') {
        try {
          let cleaned = copyData.received_data.generated_copy.trim();
          if (cleaned.startsWith("```json")) cleaned = cleaned.substring(7);
          if (cleaned.endsWith("```")) cleaned = cleaned.substring(0, cleaned.length - 3);
          parsed_drip_sequence = JSON.parse(cleaned.trim());
        } catch (e) {
          console.error("Failed to parse JSON", e);
        }
      }

      currentReviewData = {
        campaign_id: camp.id,
        year: camp.vehicle.year,
        make: camp.vehicle.make,
        model: camp.vehicle.model,
        campaignGoals: camp.vehicle.campaignGoals,
        campaign_type: campaignType,
        campaign_group_name: camp.name,
        marketing_copy: copyData.received_data.generated_copy,
        parsed_drip_sequence: parsed_drip_sequence,
        image_urls: localImageUrls,
        raw_images: rawImages,
        calendar_dates: copyData.received_data.calendar_dates
      };

      window.updateProgress('Success!', 100);
      setTimeout(() => {
        document.getElementById('overlay-progress').classList.add('hidden');
        renderReviewModal();
      }, 800);

    } catch (err) {
      console.error(err);
      window.setModalState('error', `JS Error: ${err.message || err.toString()}`);
    }
  });

  // Drag and drop setup for the form
  const dropZones = document.querySelectorAll('.drag-drop-zone');

  dropZones.forEach(dz => {
    const newDz = dz.cloneNode(true);
    dz.parentNode.replaceChild(newDz, dz);

    const newFileInput = newDz.querySelector('input[type="file"]');

    newDz.addEventListener('click', () => newFileInput.click());
    newDz.addEventListener('dragover', (e) => { e.preventDefault(); newDz.style.background = 'rgba(255, 255, 255, 0.05)'; });
    newDz.addEventListener('dragleave', () => { newDz.style.background = 'transparent'; });
    newDz.addEventListener('drop', (e) => {
      e.preventDefault();
      newDz.style.background = 'transparent';
      if (e.dataTransfer.files.length) {
        handleFiles(camp.id, e.dataTransfer.files);
        renderFilesContainer(camp);
      }
    });

    newFileInput.addEventListener('change', (e) => {
      if (e.target.files.length) {
        handleFiles(camp.id, e.target.files);
        renderFilesContainer(camp);
      }
    });
  });
}

function renderFilesContainer(camp) {
  const filesContainer = document.getElementById('cf-files-container');
  if (camp.vehicle.images.length > 0) {
    filesContainer.innerHTML = camp.vehicle.images.map(f => `<span class="file-badge" style="border-radius: 0;">${f.name}</span>`).join('');
    filesContainer.classList.remove('hidden');
  } else {
    filesContainer.innerHTML = '';
    filesContainer.classList.add('hidden');
  }
}

function handleFiles(id, filesList) {
  const validFiles = Array.from(filesList).filter(f => f.type.match('image/(jpeg|png|webp)'));
  if (validFiles.length > 0) {
    const camp = campaigns.find(c => c.id === id);
    if (camp) {
      camp.vehicle.images = [...camp.vehicle.images, ...validFiles];
    }
  }
}

function removeCampaign(id) {
  campaigns = campaigns.filter(c => c.id !== id);
  renderCampaigns();
  renderKPIs();
}

// Chart.js rendering
let chartInstance = null;
function renderChart() {
  const ctx = document.getElementById('tractionChart');
  if (!ctx) return;

  const now = new Date();
  const thirtyDaysAgo = new Date(now.getTime() - (30 * 24 * 60 * 60 * 1000));

  // Initialize labels and empty data array for last 30 days
  const labels = [];
  const dailyTractions = new Array(30).fill(0);

  for (let i = 29; i >= 0; i--) {
    const d = new Date(now.getTime() - (i * 24 * 60 * 60 * 1000));
    labels.push(`${d.toLocaleString('default', { month: 'short' })} ${d.getDate()}`);
  }

  // Aggregate tractions
  campaigns.forEach(camp => {
    if (camp.status !== 'DRAFT') {
      camp.posts.forEach(post => {
        const postDate = new Date(post.date);

        if (postDate >= thirtyDaysAgo && postDate <= now) {
          // Calculate which day index it belongs to (0 to 29)
          const diffTime = Math.abs(now.getTime() - postDate.getTime());
          const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
          const index = 29 - diffDays;
          if (index >= 0 && index < 30) {
            const traction = post.traction.views + post.traction.likes + post.traction.replies + post.traction.shares;
            dailyTractions[index] += traction;
          }
        }
      });
    }
  });

  const dataPoints = [...dailyTractions];

  if (chartInstance) chartInstance.destroy();

  Chart.defaults.color = '#6E7681';

  chartInstance = new Chart(ctx, {
    type: 'line',
    data: {
      labels: labels,
      datasets: [{
        label: 'Total Tractions',
        data: dataPoints,
        borderColor: '#E8B831',
        borderWidth: 2,
        tension: 0,
        pointRadius: 4,
        pointBackgroundColor: '#E8B831',
        pointHoverRadius: 6,
        fill: true,
        backgroundColor: (context) => {
          const ctx = context.chart.ctx;
          const gradient = ctx.createLinearGradient(0, 0, 0, 300);
          gradient.addColorStop(0, 'rgba(232, 184, 49, 0.4)');
          gradient.addColorStop(1, 'rgba(232, 184, 49, 0)');
          return gradient;
        }
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: {
        mode: 'index',
        intersect: false
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          position: 'nearest',
          callbacks: {
            label: function(context) {
              return ' Traction: ' + context.parsed.y;
            }
          }
        }
      },
      scales: {
        x: {
          grid: { display: false, drawBorder: false },
          ticks: { maxTicksLimit: 2 }
        },
        y: { display: false, min: 0 }
      }
    },
    plugins: [{
      id: 'forceExactCoordinates',
      beforeEvent: (chart, args) => {
        const evt = args.event;
        if (evt.type === 'mousemove' || evt.type === 'mouseout' || evt.type === 'click') {
          const rect = chart.canvas.getBoundingClientRect();
          const physicalX = evt.native.clientX - rect.left;
          const physicalY = evt.native.clientY - rect.top;
          evt.x = physicalX * (chart.width / rect.width);
          evt.y = physicalY * (chart.height / rect.height);
        }
      }
    }]
  });
}

// Activity Feed Rendering
function renderActivityFeed() {
  const list = document.getElementById('activity-list');
  if (!list) return;

  const activities = [];
  const now = Date.now();

  campaigns.forEach(camp => {
    if (camp.status !== 'DRAFT') {
      if (camp.posts.length > 0) {
        // Sort posts chronologically to determine their order (1 of Y)
        const sortedPosts = [...camp.posts].sort((a, b) => a.date - b.date);

        const earliest = sortedPosts[0].date;

        activities.push({
          type: 'blue',
          title: 'Campaign launched',
          desc: camp.name,
          time: earliest, // Store raw timestamp, format later
          timestamp: earliest
        });

        let latestDeleted = 0;

        sortedPosts.forEach((p, idx) => {
          if (p.isPublished) {
            activities.push({
              type: 'green',
              title: `Post published (${idx + 1}/${sortedPosts.length})`,
              desc: camp.name,
              time: p.date,
              timestamp: p.date
            });
          }

          if (p.isDeletedOnSocial && p.deletedAt) {
            activities.push({
              type: 'red',
              title: `Post removed from social media`,
              desc: camp.name,
              time: p.deletedAt,
              timestamp: p.deletedAt
            });
            if (p.deletedAt > latestDeleted) latestDeleted = p.deletedAt;
          }
        });

        if (camp.status === 'INACTIVE' && latestDeleted > 0) {
          activities.push({
            type: 'red',
            title: 'Campaign marked inactive',
            desc: camp.name,
            time: latestDeleted + 1000, // Just slightly after the last delete
            timestamp: latestDeleted + 1000
          });
        }
      }
    }
  });

  // Format times and sort
  activities.forEach(act => {
    const timeDiff = Math.abs(now - act.timestamp);
    let timeStr = 'Just now';
    if (timeDiff > 86400000) timeStr = Math.floor(timeDiff / 86400000) + 'd ago';
    else if (timeDiff > 3600000) timeStr = Math.floor(timeDiff / 3600000) + 'h ago';
    else if (timeDiff > 60000) timeStr = Math.floor(timeDiff / 60000) + 'm ago';
    act.timeStr = timeStr;
  });

  // Sort by newest
  activities.sort((a, b) => b.timestamp - a.timestamp);

  if (activities.length === 0) {
    list.innerHTML = '<div class="text-muted p-4">No recent activity</div>';
    return;
  }

  list.innerHTML = activities.slice(0, 5).map(act => `
    <div class="activity-item">
      <div class="activity-dot ${act.type || 'blue'}"></div>
      <div class="activity-content">
        <div class="activity-header">
          <span class="activity-title">${act.title}</span>
          <span class="activity-time">${act.timeStr}</span>
        </div>
        <div class="activity-desc">${act.desc}</div>
      </div>
    </div>
  `).join('');
}

// Initialization Listeners
document.addEventListener('DOMContentLoaded', async () => {
  // Profile Dropdown Logic
  const profileAvatar = document.getElementById('profile-avatar');
  const profileDropdown = document.getElementById('profile-dropdown');
  const btnSignOut = document.getElementById('btn-sign-out');

  if (profileAvatar && profileDropdown) {
    profileAvatar.addEventListener('click', (e) => {
      e.stopPropagation();
      profileDropdown.classList.toggle('hidden');
    });

    // Close dropdown when clicking outside
    document.addEventListener('click', (e) => {
      if (!profileDropdown.contains(e.target) && e.target !== profileAvatar) {
        profileDropdown.classList.add('hidden');
      }
    });
  }

  // Campaign Type Toggle Logic
  const cfType = document.getElementById('cf-type');

  // Set min date for all date inputs to today in local timezone
  const today = new Date();
  const todayStr = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
  document.getElementById('cf-start-date').min = todayStr;
  document.getElementById('cf-end-date').min = todayStr;
  const initialManualDate = document.querySelector('.manual-date');
  if (initialManualDate) initialManualDate.min = todayStr;

  if (cfType) {
    cfType.addEventListener('change', (e) => {
      const autoFields = document.getElementById('auto-drip-fields');
      const manualFields = document.getElementById('manual-drip-fields');

      if (e.target.value === 'auto_drip') {
        if (autoFields) autoFields.classList.remove('hidden');
        if (manualFields) manualFields.classList.add('hidden');
      } else if (e.target.value === 'manual_drip') {
        if (autoFields) autoFields.classList.add('hidden');
        if (manualFields) manualFields.classList.remove('hidden');
      } else {
        // Single Blast
        if (autoFields) autoFields.classList.add('hidden');
        if (manualFields) manualFields.classList.add('hidden');
      }
    });
  }

  // Add Manual Date Logic
  const btnAddManualDate = document.getElementById('btn-add-manual-date');
  if (btnAddManualDate) {
    btnAddManualDate.addEventListener('click', () => {
      const container = document.getElementById('manual-dates-container');
      const rows = container.querySelectorAll('.manual-date-row');
      const firstRow = rows[0];
      const newRow = firstRow.cloneNode(true);
      const dateInput = newRow.querySelector('.manual-date');
      dateInput.value = '';
      dateInput.min = new Date().toISOString().split('T')[0];
      newRow.querySelector('.manual-time').value = '10:00';

      const removeBtn = newRow.querySelector('.btn-remove-date');
      removeBtn.style.display = 'block';
      removeBtn.addEventListener('click', () => newRow.remove());

      container.appendChild(newRow);
    });
  }

  if (btnSignOut) {
    btnSignOut.addEventListener('click', async () => {
      try {
        // Send logout request to backend to clear session cookie
        await fetch("/api/auth/sessionLogout", { method: "POST" });
        // Set flag so login page signs out of Firebase JS SDK
        localStorage.setItem('action_logout', 'true');
        // Redirect to login page
        window.location.href = "/login/index.html";
      } catch (err) {
        console.error("Logout failed:", err);
        localStorage.setItem('action_logout', 'true');
        window.location.href = "/login/index.html";
      }
    });
  }

  await fetchCampaigns();

  // History API listener for back/forward buttons
  window.addEventListener('popstate', (e) => {
    if (e.state && e.state.view) {
      switchView(e.state.view, false);
    } else {
      // Default to dashboard
      switchView('dashboard', false);
    }
  });

  // Helper to ensure an active campaign exists when viewing the form
  function ensureActiveCampaign() {
    if (!activeCampaignId) {
      const newCamp = {
        id: generateUUID(),
        name: '',
        status: 'DRAFT',
        vehicle: {
          year: '2024',
          make: 'Porsche',
          model: '911',
          campaignGoals: 'I want to sell this vehicle as soon as possible, please make the promotion description as catchy as possible so we can reel in a lot of customers.',
          images: []
        },
        posts: []
      };
      campaigns.push(newCamp);
      openCampaignForm(newCamp.id);
    }
  }

  // Initial Route Load
  const path = window.location.pathname.toLowerCase();
  if (path.includes('/campaigns')) {
    switchView('campaigns', false);
    ensureActiveCampaign();
  } else if (path.includes('/media')) {
    switchView('media', false);
  } else {
    // Default or /dashboard
    switchView('dashboard', false);
  }

  // Navigation Links
  const navDashboard = document.getElementById('nav-dashboard');
  if (navDashboard) {
    navDashboard.addEventListener('click', (e) => {
      e.preventDefault();
      switchView('dashboard');
    });
  }

  const navMedia = document.getElementById('nav-media');
  if (navMedia) {
    navMedia.addEventListener('click', (e) => {
      e.preventDefault();
      switchView('media');
    });
  }

  const navCampaigns = document.getElementById('nav-campaigns');
  if (navCampaigns) {
    navCampaigns.addEventListener('click', (e) => {
      e.preventDefault();
      switchView('campaigns');
      ensureActiveCampaign();
    });
  }

  const addBtn = document.getElementById('btn-add-campaign');
  if (addBtn) {
    addBtn.addEventListener('click', () => {
      const newCamp = {
        id: generateUUID(),
        name: '',
        status: 'DRAFT',
        vehicle: {
          year: '2024',
          make: 'Porsche',
          model: '911',
          campaignGoals: 'I want to sell this vehicle as soon as possible, please make the promotion description as catchy as possible so we can reel in a lot of customers.',
          images: []
        },
        posts: []
      };
      campaigns.push(newCamp);
      openCampaignForm(newCamp.id);
    });
  }
});

// ==========================================
// REVIEW MODAL & PUBLISH LOGIC
// ==========================================
let currentReviewData = null;

function renderReviewModal() {
  const overlay = document.getElementById('overlay-review');
  const reviewList = document.getElementById('review-list');
  reviewList.innerHTML = '';

  const data = currentReviewData;
  if (!data) return;

  const isSingle = data.campaign_type === 'single';
  let contentHtml = '';

  if (isSingle) {
    contentHtml = `
      <div class="editable-content mt-4" style="position: relative;">
        <div class="flex-between mb-2">
          <span class="text-xs text-muted font-medium uppercase tracking-wider">Post Copy</span>
          <button class="ghost-btn" style="color: var(--accent); font-size: 12px; padding: 6px 12px; border: 1px solid var(--accent); border-radius: 4px; background: transparent; cursor: pointer; transition: all 0.2s;" onmouseover="this.style.background='rgba(250, 196, 20, 0.1)'" onmouseout="this.style.background='transparent'" onclick="toggleEditSingle(this)">Edit</button>
        </div>
        <div class="editable-text figma-card" style="padding: 16px; border: 1px solid var(--border-light); font-family: 'Space Mono', monospace; font-size: 14px; line-height: 1.6; min-height: 100px; outline: none; transition: border-color 0.2s;" id="review-single-text" contenteditable="false">${window.escapeHtml(data.marketing_copy)}</div>
      </div>
    `;
  } else {
    if (data.parsed_drip_sequence) {
      contentHtml = data.parsed_drip_sequence.map((post, pIndex) => `
        <div class="mt-6 pb-6 border-b border-light">
          <strong class="text-sm font-medium">Post ${pIndex + 1} &middot; <span class="text-muted">${window.escapeHtml(post.date || 'No Date')}</span></strong>
          <div class="editable-content mt-4" style="position: relative;">
            <div class="flex-between mb-2">
              <span class="text-xs text-muted font-medium uppercase tracking-wider">Post Copy</span>
              <button class="ghost-btn" style="color: var(--accent); font-size: 12px; padding: 6px 12px; border: 1px solid var(--accent); border-radius: 4px; background: transparent; cursor: pointer; transition: all 0.2s;" onmouseover="this.style.background='rgba(250, 196, 20, 0.1)'" onmouseout="this.style.background='transparent'" onclick="toggleEditDrip(${pIndex}, this)">Edit</button>
            </div>
            <div class="editable-text figma-card drip-post-text" style="padding: 16px; border: 1px solid var(--border-light); font-family: 'Space Mono', monospace; font-size: 14px; line-height: 1.6; min-height: 100px; outline: none; transition: border-color 0.2s;" data-pindex="${pIndex}" contenteditable="false">${window.escapeHtml(post.copy)}</div>
          </div>
        </div>
      `).join('');
    } else {
      contentHtml = `<p class="text-danger mt-2 text-sm">Error parsing AI response sequence.</p>`;
    }
  }

  const imagesHtml = data.image_urls.map(url => `<img src="${url}" style="max-height: 150px; border-radius: 4px;" alt="Vehicle" />`).join('');

  reviewList.innerHTML = `
    <div class="mb-4">
      <h3 class="font-medium text-lg text-primary">${window.escapeHtml(data.make)} ${window.escapeHtml(data.model)}</h3>
      <p class="text-muted text-sm mb-3">
        ${isSingle ? 'Single Post' : 'Drip Campaign'} &middot; ${data.calendar_dates ? data.calendar_dates.length : 1} Posts
      </p>
      <div class="review-images" style="display: flex; gap: 8px; flex-wrap: wrap;">
        ${imagesHtml}
      </div>
      <div class="mt-6">
        <h4 class="text-sm font-medium mb-2" style="color: var(--accent);">AI Generated Copy</h4>
        ${contentHtml}
      </div>
    </div>
  `;

  overlay.classList.remove('hidden');
}

window.toggleEditSingle = function (btn) {
  const div = document.getElementById('review-single-text');
  const isEditing = div.getAttribute('contenteditable') === 'true';
  if (isEditing) {
    div.setAttribute('contenteditable', 'false');
    btn.innerText = 'Edit';
    currentReviewData.marketing_copy = div.innerText;
  } else {
    div.setAttribute('contenteditable', 'true');
    div.focus();
    btn.innerText = 'Save';
  }
};

window.toggleEditDrip = function (pIndex, btn) {
  const div = document.querySelector(`.drip-post-text[data-pindex="${pIndex}"]`);
  const isEditing = div.getAttribute('contenteditable') === 'true';
  if (isEditing) {
    div.setAttribute('contenteditable', 'false');
    btn.innerText = 'Edit';
    currentReviewData.parsed_drip_sequence[pIndex].copy = div.innerText;
  } else {
    div.setAttribute('contenteditable', 'true');
    div.focus();
    btn.innerText = 'Save';
  }
};

const btnCancelReview = document.getElementById('btn-cancel-review');
if (btnCancelReview) btnCancelReview.addEventListener('click', () => document.getElementById('overlay-review').classList.add('hidden'));

const btnCancelReviewBottom = document.getElementById('btn-cancel-review-bottom');
if (btnCancelReviewBottom) btnCancelReviewBottom.addEventListener('click', () => document.getElementById('overlay-review').classList.add('hidden'));

const btnConfirmPublish = document.getElementById('btn-confirm-publish');
if (btnConfirmPublish) {
  btnConfirmPublish.addEventListener('click', async () => {
    document.getElementById('overlay-review').classList.add('hidden');
    window.setModalState('loading');
    window.updateProgress('Publishing campaign...', 50);
    document.getElementById('overlay-progress').classList.remove('hidden');

    try {
      const confirmData = new FormData();
      confirmData.append('year', currentReviewData.year || '2024');
      confirmData.append('make', currentReviewData.make);
      confirmData.append('model', currentReviewData.model);
      confirmData.append('campaign_type', currentReviewData.campaign_type);
      confirmData.append('campaign_group_name', currentReviewData.campaign_group_name);
      confirmData.append('campaign_goals', currentReviewData.campaignGoals || 'Default goals');
      confirmData.append('marketing_copy', currentReviewData.campaign_type === 'single' ? currentReviewData.marketing_copy : JSON.stringify(currentReviewData.parsed_drip_sequence || []));
      
      if (currentReviewData.raw_images && currentReviewData.raw_images.length > 0) {
        currentReviewData.raw_images.forEach(img => confirmData.append('images', img));
      }

      const response = await fetch('/api/vehicles/confirm', {
        method: 'POST',
        body: confirmData
      });
      const result = await response.json();

      if (result.status === 'error') {
        window.setModalState('error', `Failed to publish: ${result.message}`);
        return;
      }

      // Update UI state with the new posts!
      const camp = campaigns.find(c => c.id === currentReviewData.campaign_id);
      if (camp) {
        camp.status = 'ACTIVE';
        if (currentReviewData.calendar_dates) {
          camp.posts = currentReviewData.calendar_dates.map(dateStr => {
            return {
              isPublished: false,
              date: new Date(dateStr).getTime(),
              traction: { views: 0, likes: 0, replies: 0, shares: 0 }
            }
          });
        }
      }

      window.setModalState('success', 'Campaign Published successfully!');
      setTimeout(() => {
        document.getElementById('overlay-progress').classList.add('hidden');
        renderCampaigns();
        renderKPIs();
        switchView('dashboard');
      }, 1500);

    } catch (error) {
      console.error(error);
      window.setModalState('error', 'Network error confirming publish');
    }
  });
}

// ==========================================
// MEDIA VIEW LOGIC
// ==========================================
let mediaCharts = {}; // Store instances to destroy them when re-rendering

function renderMediaView() {
  const container = document.getElementById('media-accordion-container');
  if (!container) return;

  container.innerHTML = '';

  const activeCampaigns = campaigns.filter(c => c.status !== 'DRAFT');

  if (activeCampaigns.length === 0) {
    container.innerHTML = '<div class="text-center text-muted py-8">No active campaigns found. Head to the Campaigns tab to create one.</div>';
    return;
  }

  activeCampaigns.forEach((camp, index) => {
    const totalTraction = getCampaignTraction(camp).toLocaleString();
    const isExpanded = false; // default to closed so it only opens when clicked

    // Generate Post Cards HTML
    const postsHtml = camp.posts.length > 0 ? camp.posts.map((post, pIndex) => {
      const isPublished = post.isPublished;
      const isDeleted = post.isDeletedOnSocial;

      let badge = '';
      if (isDeleted) {
        badge = `<span class="status-badge sold" style="font-size: 10px; padding: 2px 6px;">DELETED ON SOCIAL</span>`;
      } else if (isPublished) {
        badge = `<span class="status-badge active" style="font-size: 10px; padding: 2px 6px;">PUBLISHED</span>`;
      } else {
        badge = `<span class="status-badge campaign" style="font-size: 10px; padding: 2px 6px;">SCHEDULED</span>`;
      }

      const dateText = new Date(post.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

      const metricsHtml = isPublished ? `
        <div class="post-metrics flex-between mt-4" style="border-top: 1px solid var(--border-light); padding-top: 12px;">
          <div class="metric text-center"><div class="text-muted text-xs mb-1">Views</div><div class="font-medium text-sm text-accent">${post.traction.views.toLocaleString()}</div></div>
          <div class="metric text-center"><div class="text-muted text-xs mb-1">Likes</div><div class="font-medium text-sm">${post.traction.likes.toLocaleString()}</div></div>
          <div class="metric text-center"><div class="text-muted text-xs mb-1">Replies</div><div class="font-medium text-sm">${post.traction.replies.toLocaleString()}</div></div>
          <div class="metric text-center"><div class="text-muted text-xs mb-1">Shares</div><div class="font-medium text-sm">${post.traction.shares.toLocaleString()}</div></div>
        </div>
      ` : `<div class="mt-4 text-xs text-muted text-center" style="border-top: 1px solid var(--border-light); padding-top: 12px;">Pending Publication</div>`;

      return `
        <div class="figma-card post-card" style="padding: 16px; display: flex; flex-direction: column; justify-content: space-between;">
          <div>
            <div class="flex-between mb-3">
              ${badge}
              <span class="text-xs text-muted monospaced">${dateText}</span>
            </div>
            <p class="text-sm" style="line-height: 1.5;">${window.escapeHtml(post.copy || 'No marketing copy available.')}</p>
          </div>
          ${metricsHtml}
        </div>
      `;
    }).join('') : '<div class="text-muted text-sm">No posts in this campaign yet.</div>';

    // Build the accordion item
    const item = document.createElement('div');
    item.className = 'accordion-item figma-card mb-4';
    item.innerHTML = `
      <div class="accordion-header flex-between" style="padding: 20px 24px; cursor: pointer; transition: background 0.2s;" onclick="toggleAccordion('${camp.id}')">
        <div>
          <h3 class="font-medium text-lg">${window.escapeHtml(camp.name)}</h3>
          <div class="text-sm text-muted monospaced mt-1">${window.escapeHtml(camp.vehicle.year)} ${window.escapeHtml(camp.vehicle.make)} ${window.escapeHtml(camp.vehicle.model)}</div>
        </div>
        <div class="flex-end" style="gap: 32px; align-items: center;">
          <div class="text-right">
            <div class="text-xs text-muted monospaced">TOTAL POSTS</div>
            <div class="font-medium text-md">${camp.posts.length}</div>
          </div>
          <div class="text-right">
            <div class="text-xs text-muted monospaced">TOTAL TRACTION</div>
            <div class="font-medium text-md text-accent">${totalTraction}</div>
          </div>
          <div class="accordion-icon" style="transform: ${isExpanded ? 'rotate(180deg)' : 'rotate(0)'}; transition: transform 0.3s;">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </div>
        </div>
      </div>
      <div class="accordion-body ${isExpanded ? '' : 'hidden'}" id="accordion-body-${camp.id}" style="border-top: 1px solid var(--border-light); padding: 24px;">
        <!-- Analytics Chart for this Campaign -->
        <div class="campaign-chart-container mb-6" style="position: relative; height: 200px; width: 100%;">
          <canvas id="chart-${camp.id}"></canvas>
        </div>
        
        <h4 class="text-sm font-medium mb-4" style="color: var(--accent);">Campaign Posts</h4>
        <div class="posts-grid" style="display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 16px;">
          ${postsHtml}
        </div>
      </div>
    `;

    container.appendChild(item);

    // Render chart if expanded
    if (isExpanded) {
      renderCampaignMediaChart(camp.id, camp.posts);
    }
  });
}

window.toggleAccordion = function (campaignId) {
  const body = document.getElementById(`accordion-body-${campaignId}`);
  const icon = body.previousElementSibling.querySelector('.accordion-icon');

  if (body.classList.contains('hidden')) {
    // Close all other open accordions first
    document.querySelectorAll('.accordion-body:not(.hidden)').forEach(openBody => {
      openBody.classList.add('hidden');
      const openIcon = openBody.previousElementSibling.querySelector('.accordion-icon');
      if (openIcon) openIcon.style.transform = 'rotate(0)';
    });

    body.classList.remove('hidden');
    icon.style.transform = 'rotate(180deg)';
    const camp = campaigns.find(c => c.id === campaignId);
    if (camp) renderCampaignMediaChart(campaignId, camp.posts);
  } else {
    body.classList.add('hidden');
    icon.style.transform = 'rotate(0)';
  }
};

function renderCampaignMediaChart(campaignId, posts) {
  const canvasId = `chart-${campaignId}`;
  const ctx = document.getElementById(canvasId);
  if (!ctx) return;

  if (mediaCharts[canvasId]) {
    mediaCharts[canvasId].destroy();
  }

  const publishedPosts = posts.filter(p => p.isPublished).sort((a, b) => a.date - b.date);

  let labels = [];
  let dataPoints = [];

  if (publishedPosts.length === 0) {
    labels = Array.from({ length: 7 }, (_, i) => `Day ${i + 1}`);
    dataPoints = Array.from({ length: 7 }, () => 0);
  } else {
    labels = publishedPosts.map((p, i) => {
      const d = new Date(p.date);
      return `Post ${i + 1} (${d.getMonth() + 1}/${d.getDate()})`;
    });
    dataPoints = publishedPosts.map(p => p.traction.views + p.traction.likes + p.traction.replies + p.traction.shares);

    // If only 1 post, pad it so it looks like a line chart instead of a single dot
    if (publishedPosts.length === 1) {
      labels.unshift('Start');
      dataPoints.unshift(0);
    }
  }

  Chart.defaults.color = '#6E7681';
  Chart.defaults.font.family = "'JetBrains Mono', monospace";

  mediaCharts[canvasId] = new Chart(ctx, {
    type: 'line',
    data: {
      labels: labels,
      datasets: [{
        label: 'Traction',
        data: dataPoints,
        borderColor: '#E8B831',
        borderWidth: 2,
        tension: 0.4,
        pointRadius: 2,
        pointBackgroundColor: '#E8B831',
        fill: true,
        backgroundColor: (context) => {
          const chartCtx = context.chart.ctx;
          const gradient = chartCtx.createLinearGradient(0, 0, 0, 200);
          gradient.addColorStop(0, 'rgba(232, 184, 49, 0.4)');
          gradient.addColorStop(1, 'rgba(232, 184, 49, 0)');
          return gradient;
        }
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false }
      },
      scales: {
        x: { grid: { display: false, drawBorder: false } },
        y: { display: true, grid: { color: 'rgba(255,255,255,0.05)' }, min: 0 }
      }
    }
  });
}
