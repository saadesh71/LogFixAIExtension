// background.js - Service worker for Chrome extension
chrome.runtime.onInstalled.addListener(() => {
  console.log('Console Error Scraper extension installed');
});

// Handle extension icon click to open popup
chrome.action.onClicked.addListener((tab) => {
  // This will open the popup (handled automatically by manifest)
});

// Store errors globally across tabs
let globalErrors = [];
let globalWarnings = [];

// Listen for messages from content scripts
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'logError') {
    // Add tab information
    request.data.tabId = sender.tab ? sender.tab.id : 'unknown';
    request.data.tabUrl = sender.tab ? sender.tab.url : request.data.url;
    
    globalErrors.push(request.data);
    
    // Keep only last 500 errors to prevent memory issues
    if (globalErrors.length > 500) {
      globalErrors = globalErrors.slice(-500);
    }
    
    // Update badge with error count
    updateBadge();
    
    // Store in chrome.storage for persistence
    chrome.storage.local.set({
      errors: globalErrors.slice(-100) // Store last 100 errors
    });
    
  } else if (request.action === 'logWarning') {
    request.data.tabId = sender.tab ? sender.tab.id : 'unknown';
    request.data.tabUrl = sender.tab ? sender.tab.url : request.data.url;
    
    globalWarnings.push(request.data);
    
    if (globalWarnings.length > 200) {
      globalWarnings = globalWarnings.slice(-200);
    }
    
    chrome.storage.local.set({
      warnings: globalWarnings.slice(-50)
    });
    
  } else if (request.action === 'getGlobalErrors') {
    sendResponse({
      errors: globalErrors,
      warnings: globalWarnings
    });
  } else if (request.action === 'clearGlobalErrors') {
    globalErrors = [];
    globalWarnings = [];
    updateBadge();
    chrome.storage.local.clear();
    sendResponse({ success: true });
  }
});

function updateBadge() {
  const errorCount = globalErrors.length;
  chrome.action.setBadgeText({
    text: errorCount > 0 ? errorCount.toString() : ''
  });
  chrome.action.setBadgeBackgroundColor({
    color: errorCount > 0 ? '#ff0000' : '#00ff00'
  });
}

// Load stored errors on startup
chrome.storage.local.get(['errors', 'warnings'], (result) => {
  if (result.errors) {
    globalErrors = result.errors;
  }
  if (result.warnings) {
    globalWarnings = result.warnings;
  }
  updateBadge();
});

// Clean up when tabs are closed
chrome.tabs.onRemoved.addListener((tabId) => {
  // Remove errors from closed tabs (optional - you might want to keep them)
  // globalErrors = globalErrors.filter(error => error.tabId !== tabId);
  // globalWarnings = globalWarnings.filter(warning => warning.tabId !== tabId);
  // updateBadge();
});