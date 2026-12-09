// common.js

// --- Authentication & Session Management ---
// Since we now use server-side cookies, we don't manually check localStorage.
// The backend route will enforce authentication.

// Global Fetch Override to handle 401s globally
const originalFetch = window.fetch;
window.fetch = async function() {
    let [resource, config] = arguments;
    
    const response = await originalFetch(resource, config);
    // Only intercept 401s for our own backend API
    const url = typeof resource === 'string' ? resource : (resource instanceof Request ? resource.url : '');
    if(response.status === 401 && url.includes('/api/')) {
        sessionStorage.removeItem('firebaseToken');
        localStorage.removeItem('firebaseToken');
        window.location.href = '/login/index.html';
    }
    return response;
};

// --- Logout Functionality ---
window.logout = function() {
    sessionStorage.removeItem('firebaseToken');
    localStorage.removeItem('firebaseToken');
    localStorage.setItem('action_logout', 'true');
    window.location.href = '../login/index.html';
};
// Theme Management
const themeToggle = document.getElementById('theme-toggle');
const rootElement = document.documentElement;

// Initialize Theme
const savedTheme = localStorage.getItem('theme') || 'dark';
rootElement.setAttribute('data-theme', savedTheme);

if (themeToggle) {
  themeToggle.addEventListener('click', () => {
    const currentTheme = rootElement.getAttribute('data-theme');
    const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
    rootElement.setAttribute('data-theme', newTheme);
    localStorage.setItem('theme', newTheme);
    
    // Dispatch custom event so other scripts can re-render if needed
    window.dispatchEvent(new CustomEvent('themeChanged', { detail: newTheme }));
  });
}

// Modal States Helpers
window.setModalState = function(state, message = '') {
  const overlayProgress = document.getElementById('overlay-progress');
  if (overlayProgress) {
    overlayProgress.classList.remove('hidden');
    document.querySelectorAll('.modal-state').forEach(el => el.classList.add('hidden'));
    document.getElementById(`state-${state}`).classList.remove('hidden');
    
    if (state === 'error' && message) {
      document.getElementById('error-message').textContent = message;
    }
  }
};

window.updateProgress = function(title, percent) {
  const progressTitle = document.getElementById('progress-title');
  const progressBar = document.getElementById('progress-bar');
  const progressText = document.getElementById('progress-text');
  
  if (progressTitle) progressTitle.textContent = title;
  if (progressBar) progressBar.style.width = `${percent}%`;
  if (progressText) progressText.textContent = `${Math.round(percent)}% Complete`;
};

// Global Escaper
window.escapeHtml = function(unsafe) {
  if (!unsafe) return '';
  return unsafe
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
};

// Mobile Navigation Toggle
document.addEventListener('DOMContentLoaded', () => {
  const navToggle = document.getElementById('mobile-nav-toggle');
  const sidebar = document.querySelector('.sidebar');
  
  if (navToggle && sidebar) {
    navToggle.addEventListener('click', (e) => {
      e.stopPropagation();
      sidebar.classList.toggle('mobile-open');
    });

    // Close sidebar when clicking outside on mobile
    document.addEventListener('click', (e) => {
      if (window.innerWidth <= 768) {
        if (!sidebar.contains(e.target) && !navToggle.contains(e.target)) {
          sidebar.classList.remove('mobile-open');
        }
      }
    });
  }
});
