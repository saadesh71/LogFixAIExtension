// popup.js - Popup interface logic
document.addEventListener('DOMContentLoaded', function() {
  let currentTab = 'errors';
  let globalData = { errors: [], warnings: [], currentErrors: [], currentWarnings: [] };
  
  // Tab switching
  document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', function() {
      document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
      this.classList.add('active');
      currentTab = this.dataset.tab;
      renderContent();
    });
  });
  
  // Refresh button
  document.getElementById('refreshBtn').addEventListener('click', loadData);
  
  // Clear button
  document.getElementById('clearBtn').addEventListener('click', function() {
    if (confirm('Clear all errors and warnings?')) {
      // Clear global data
      chrome.runtime.sendMessage({ action: 'clearGlobalErrors' });
      
      // Clear current tab data
      chrome.tabs.query({ active: true, currentWindow: true }, function(tabs) {
        chrome.tabs.sendMessage(tabs[0].id, { action: 'clearErrors' }, function(response) {
          loadData();
        });
      });
    }
  });
  
  // Export button
  document.getElementById('exportBtn').addEventListener('click', function() {
    const exportData = {
      timestamp: new Date().toISOString(),
      globalErrors: globalData.errors,
      globalWarnings: globalData.warnings,
      currentPageErrors: globalData.currentErrors,
      currentPageWarnings: globalData.currentWarnings
    };
    
    // Use chrome.downloads API instead of URL.createObjectURL for service worker compatibility
    const dataStr = JSON.stringify(exportData, null, 2);
    const dataUri = 'data:application/json;charset=utf-8,'+ encodeURIComponent(dataStr);
    
    const fileName = `console-errors-${new Date().toISOString().split('T')[0]}.json`;
    
    // Create download using chrome.downloads API
    chrome.downloads.download({
      url: dataUri,
      filename: fileName
    }, function(downloadId) {
      if (chrome.runtime.lastError) {
        // Fallback: copy to clipboard
        navigator.clipboard.writeText(dataStr).then(() => {
          alert('Export data copied to clipboard (download failed)');
        }).catch(() => {
          alert('Export failed. Check console for data.');
          console.log('Export Data:', dataStr);
        });
      }
    });
  });
  
  function loadData() {
    // Get global errors from background script
    chrome.runtime.sendMessage({ action: 'getGlobalErrors' }, function(response) {
      if (response) {
        globalData.errors = response.errors || [];
        globalData.warnings = response.warnings || [];
      }
      
      // Get current tab errors
      chrome.tabs.query({ active: true, currentWindow: true }, function(tabs) {
        // Try both methods to get current tab errors
        chrome.tabs.sendMessage(tabs[0].id, { action: 'getErrors' }, function(response) {
          if (response) {
            globalData.currentErrors = response.errors || [];
            globalData.currentWarnings = response.warnings || [];
          }
          
          // Also try to get errors from the enhanced capture method
          chrome.scripting.executeScript({
            target: { tabId: tabs[0].id },
            func: function() {
              if (window.errorScraper && window.errorScraper.getErrors) {
                return window.errorScraper.getErrors();
              }
              return null;
            }
          }, function(results) {
            if (results && results[0] && results[0].result) {
              const enhancedData = results[0].result;
              // Merge with existing data
              globalData.currentErrors = [...(globalData.currentErrors || []), ...(enhancedData.errors || [])];
              globalData.currentWarnings = [...(globalData.currentWarnings || []), ...(enhancedData.warnings || [])];
            }
            
            updateStats();
            renderContent();
          });
        });
      });
    });
  }
  
  function updateStats() {
    document.getElementById('errorCount').textContent = globalData.errors.length;
    document.getElementById('warningCount').textContent = globalData.warnings.length;
  }
  
  function renderContent() {
    const content = document.getElementById('content');
    let items = [];
    
    switch (currentTab) {
      case 'errors':
        items = globalData.errors.slice().reverse(); // Show newest first
        break;
      case 'warnings':
        items = globalData.warnings.slice().reverse();
        break;
      case 'current':
        items = [...globalData.currentErrors, ...globalData.currentWarnings].sort((a, b) => 
          new Date(b.timestamp) - new Date(a.timestamp)
        );
        break;
    }
    
    if (items.length === 0) {
      content.innerHTML = `<div class="empty-state">No ${currentTab === 'current' ? 'console messages' : currentTab} found</div>`;
      return;
    }
    
    content.innerHTML = items.map(item => {
      // Determine item class based on type and content
      let itemClass = 'log-item';
      if (item.type && (item.type.includes('error') || item.type.includes('critical') || item.type.includes('crit'))) {
        itemClass = 'error-item';
      } else if (item.type && item.type.includes('warn')) {
        itemClass = 'warning-item';
      }
      
      const time = new Date(item.timestamp).toLocaleTimeString();
      const shortUrl = item.tabUrl ? new URL(item.tabUrl).hostname : (item.url ? new URL(item.url).hostname : 'Unknown');
      
      // Add type indicator for ASP.NET Core logs
      const typeIndicator = item.type && item.type.includes('aspnet') ? 
        `<span style="background: #ff6b6b; color: white; padding: 2px 4px; border-radius: 2px; font-size: 9px; margin-right: 4px;">${item.type.replace('aspnet-', '').toUpperCase()}</span>` : '';
      
      return `
        <div class="${itemClass}">
          <div class="error-message">
            ${typeIndicator}${escapeHtml(item.message)}
          </div>
          <div class="error-details">
            ${time} • ${escapeHtml(shortUrl)} ${item.filename ? `• ${escapeHtml(item.filename)}:${item.lineno}` : ''}
            ${item.logLevel && item.logLevel !== item.method ? `• Level: ${item.logLevel}` : ''}
          </div>
          ${item.stack ? `<div class="error-stack">${escapeHtml(item.stack.split('\n').slice(0, 5).join('\n'))}</div>` : ''}
        </div>
      `;
    }).join('');
  }
  
  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }
  
  // Initial load
  loadData();
  
  // Auto-refresh every 5 seconds
  setInterval(loadData, 5000);
});