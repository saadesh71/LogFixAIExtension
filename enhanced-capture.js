// Enhanced error capture - inject this as early as possible
// This script should be injected before any other scripts run

(function() {
  'use strict';
  
  // Store all captured errors
  window.errorScraper = window.errorScraper || {
    errors: [],
    warnings: [],
    logs: []
  };
  
  // Method 1: Intercept all console methods more thoroughly
  const originalConsole = {};
  ['error', 'warn', 'log', 'info', 'debug', 'trace', 'assert', 'dir', 'dirxml', 'group', 'groupEnd', 'time', 'timeEnd'].forEach(method => {
    if (console[method]) {
      originalConsole[method] = console[method].bind(console);
      
      console[method] = function(...args) {
        const errorData = {
          type: `console-${method}`,
          message: args.map(arg => {
            if (typeof arg === 'object') {
              try {
                return JSON.stringify(arg, null, 2);
              } catch (e) {
                return arg.toString();
              }
            }
            return String(arg);
          }).join(' '),
          timestamp: new Date().toISOString(),
          url: window.location.href,
          stack: new Error().stack
        };
        
        // Categorize the error
        if (method === 'error' || method === 'assert') {
          window.errorScraper.errors.push(errorData);
        } else if (method === 'warn') {
          window.errorScraper.warnings.push(errorData);
        } else {
          window.errorScraper.logs.push(errorData);
        }
        
        // Send to extension
        if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
          chrome.runtime.sendMessage({
            action: method === 'error' || method === 'assert' ? 'logError' : method === 'warn' ? 'logWarning' : 'logMessage',
            data: errorData
          }).catch(() => {});
        }
        
        // Call original method
        return originalConsole[method].apply(this, arguments);
      };
    }
  });
  
  // Method 2: Global error handler
  window.addEventListener('error', function(event) {
    const errorData = {
      type: 'javascript-error',
      message: event.message || 'Unknown JavaScript error',
      filename: event.filename || window.location.href,
      lineno: event.lineno || 0,
      colno: event.colno || 0,
      error: event.error ? event.error.name + ': ' + event.error.message : 'Unknown error',
      stack: event.error ? event.error.stack : 'No stack trace available',
      timestamp: new Date().toISOString(),
      url: window.location.href
    };
    
    window.errorScraper.errors.push(errorData);
    
    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
      chrome.runtime.sendMessage({
        action: 'logError',
        data: errorData
      }).catch(() => {});
    }
  }, true); // Use capture phase
  
  // Method 3: Unhandled promise rejection handler  
  window.addEventListener('unhandledrejection', function(event) {
    const errorData = {
      type: 'unhandled-promise-rejection',
      message: event.reason ? (typeof event.reason === 'object' ? JSON.stringify(event.reason) : event.reason.toString()) : 'Promise rejected',
      reason: event.reason,
      timestamp: new Date().toISOString(),
      url: window.location.href,
      stack: event.reason && event.reason.stack ? event.reason.stack : 'No stack trace available'
    };
    
    window.errorScraper.errors.push(errorData);
    
    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
      chrome.runtime.sendMessage({
        action: 'logError',
        data: errorData
      }).catch(() => {});
    }
  });
  
  // Method 4: Try to capture DevTools console messages by monitoring console methods
  // This is a workaround for framework errors that might not trigger our handlers
  
  // Method 5: Network error monitoring
  const originalFetch = window.fetch;
  window.fetch = function(...args) {
    return originalFetch.apply(this, args).catch(error => {
      const errorData = {
        type: 'fetch-error',
        message: `Fetch failed: ${error.message}`,
        url: args[0] || 'Unknown URL',
        error: error.toString(),
        stack: error.stack,
        timestamp: new Date().toISOString(),
        pageUrl: window.location.href
      };
      
      window.errorScraper.errors.push(errorData);
      
      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
        chrome.runtime.sendMessage({
          action: 'logError',
          data: errorData
        }).catch(() => {});
      }
      
      throw error; // Re-throw the error
    });
  };
  
  // Method 6: XMLHttpRequest error monitoring
  const originalXHROpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function(...args) {
    this.addEventListener('error', function(event) {
      const errorData = {
        type: 'xhr-error',
        message: `XHR request failed: ${args[1] || 'Unknown URL'}`,
        method: args[0],
        url: args[1],
        timestamp: new Date().toISOString(),
        pageUrl: window.location.href
      };
      
      window.errorScraper.errors.push(errorData);
      
      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
        chrome.runtime.sendMessage({
          action: 'logError',
          data: errorData
        }).catch(() => {});
      }
    });
    
    return originalXHROpen.apply(this, args);
  };
  
  // Method 7: Monitor for resource loading errors
  window.addEventListener('error', function(event) {
    if (event.target !== window) {
      // This is a resource loading error (img, script, etc.)
      const errorData = {
        type: 'resource-error',
        message: `Failed to load resource: ${event.target.src || event.target.href || 'Unknown resource'}`,
        element: event.target.tagName,
        source: event.target.src || event.target.href,
        timestamp: new Date().toISOString(),
        url: window.location.href
      };
      
      window.errorScraper.errors.push(errorData);
      
      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
        chrome.runtime.sendMessage({
          action: 'logError',
          data: errorData
        }).catch(() => {});
      }
    }
  }, true);
  
  // Expose methods for the extension popup to access
  window.errorScraper.getErrors = function() {
    return {
      errors: window.errorScraper.errors,
      warnings: window.errorScraper.warnings,
      logs: window.errorScraper.logs.slice(-50)
    };
  };
  
  window.errorScraper.clearErrors = function() {
    window.errorScraper.errors.length = 0;
    window.errorScraper.warnings.length = 0;
    window.errorScraper.logs.length = 0;
  };
  
})();