// content.js - Ultimate error capture script
(function() {
  'use strict';
  
  const errors = [];
  const warnings = [];
  const logs = [];
  
  // Method 1: Comprehensive console override
  const originalConsole = {};
  const consoleMethods = ['error', 'warn', 'log', 'info', 'debug', 'trace', 'assert', 'dir', 'dirxml', 'table', 'group', 'groupCollapsed', 'groupEnd'];
  
  consoleMethods.forEach(method => {
    if (console[method]) {
      originalConsole[method] = console[method].bind(console);
    }
  });
  
  // Create a new console object to fully override
  const newConsole = {};
  
  consoleMethods.forEach(method => {
    newConsole[method] = function(...args) {
      const errorData = {
        type: `console-${method}`,
        method: method,
        message: args.map(arg => {
          if (arg === null) return 'null';
          if (arg === undefined) return 'undefined';
          if (typeof arg === 'object') {
            try {
              // Handle special objects like Error instances
              if (arg instanceof Error) {
                return `${arg.name}: ${arg.message}`;
              }
              return JSON.stringify(arg, (key, value) => {
                if (value instanceof Error) {
                  return `${value.name}: ${value.message}`;
                }
                return value;
              }, 2);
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
      
      // Categorize the message
      if (method === 'error' || method === 'assert') {
        errors.push(errorData);
        chrome.runtime.sendMessage({ action: 'logError', data: errorData }).catch(() => {});
      } else if (method === 'warn') {
        warnings.push(errorData);
        chrome.runtime.sendMessage({ action: 'logWarning', data: errorData }).catch(() => {});
      } else {
        logs.push(errorData);
        chrome.runtime.sendMessage({ action: 'logMessage', data: errorData }).catch(() => {});
      }
      
      // Call original method
      if (originalConsole[method]) {
        return originalConsole[method].apply(console, arguments);
      }
    };
  });
  
  // Replace the entire console object
  Object.defineProperty(window, 'console', {
    value: newConsole,
    writable: false,
    configurable: false
  });
  
  // Method 2: Override console in all possible contexts
  try {
    // Override in worker context if available
    if (typeof WorkerGlobalScope !== 'undefined') {
      Object.defineProperty(WorkerGlobalScope.prototype, 'console', {
        value: newConsole,
        writable: false
      });
    }
  } catch (e) {}
  
  // Method 3: Intercept console calls via monkey patching the prototype
  ['error', 'warn', 'log', 'info'].forEach(method => {
    const original = Console.prototype[method];
    Console.prototype[method] = function(...args) {
      // Our capture logic
      newConsole[method].apply(this, args);
      // Call original
      return original.apply(this, args);
    };
  });
  
  // Method 4: Global error handlers (enhanced)
  window.addEventListener('error', function(event) {
    const errorData = {
      type: 'javascript-error',
      message: event.message || 'Unknown JavaScript error',
      filename: event.filename || window.location.href,
      lineno: event.lineno || 0,
      colno: event.colno || 0,
      error: event.error ? `${event.error.name}: ${event.error.message}` : 'Unknown error',
      stack: event.error ? event.error.stack : 'No stack trace available',
      timestamp: new Date().toISOString(),
      url: window.location.href
    };
    
    errors.push(errorData);
    chrome.runtime.sendMessage({ action: 'logError', data: errorData }).catch(() => {});
  }, true);
  
  // Method 5: Promise rejection handler
  window.addEventListener('unhandledrejection', function(event) {
    const errorData = {
      type: 'unhandled-promise-rejection',
      message: event.reason ? (typeof event.reason === 'object' ? JSON.stringify(event.reason) : event.reason.toString()) : 'Promise rejected',
      reason: event.reason,
      timestamp: new Date().toISOString(),
      url: window.location.href,
      stack: event.reason && event.reason.stack ? event.reason.stack : 'No stack trace available'
    };
    
    errors.push(errorData);
    chrome.runtime.sendMessage({ action: 'logError', data: errorData }).catch(() => {});
  });
  
  // Method 6: Try to intercept logging at a lower level
  const originalLog = Function.prototype.call;
  Function.prototype.call = function(thisArg, ...args) {
    // Check if this is a console method being called
    if (thisArg && typeof thisArg === 'object' && thisArg.constructor && thisArg.constructor.name === 'Console') {
      // This might be a console call, let's capture it
      const methodName = this.name;
      if (['error', 'warn', 'log', 'info'].includes(methodName)) {
        newConsole[methodName](...args);
      }
    }
    return originalLog.apply(this, [thisArg, ...args]);
  };
  
  // Method 7: Specific capture for ASP.NET Core logging patterns
  const logLevelPatterns = [
    /^▶?\s*(crit|critical):/i,
    /^▶?\s*(error|err):/i, 
    /^▶?\s*(warn|warning):/i,
    /^▶?\s*(info|information):/i,
    /^▶?\s*(debug|dbug):/i,
    /^▶?\s*(trace|trce):/i,
    /Unchecked runtime\.lastError/i,
    /NullReferenceException/i,
    /Microsoft\.AspNetCore/i,
    /System\.\w+Exception/i,
    /Unhandled exception/i
  ];
  
  // Override console methods with pattern detection
  ['error', 'warn', 'log', 'info', 'debug'].forEach(method => {
    const originalMethod = originalConsole[method];
    newConsole[method] = function(...args) {
      const message = args.map(arg => {
        if (arg === null) return 'null';
        if (arg === undefined) return 'undefined';
        if (typeof arg === 'object') {
          try {
            if (arg instanceof Error) {
              return `${arg.name}: ${arg.message}`;
            }
            return JSON.stringify(arg, (key, value) => {
              if (value instanceof Error) {
                return `${value.name}: ${value.message}`;
              }
              return value;
            }, 2);
          } catch (e) {
            return arg.toString();
          }
        }
        return String(arg);
      }).join(' ');
      
      // Check if this matches ASP.NET Core logging patterns
      let logLevel = method;
      let messageType = `console-${method}`;
      
      for (const pattern of logLevelPatterns) {
        if (pattern.test(message)) {
          if (pattern.source.includes('crit')) {
            logLevel = 'error';
            messageType = 'aspnet-critical';
          } else if (pattern.source.includes('error') || pattern.source.includes('Exception')) {
            logLevel = 'error'; 
            messageType = 'aspnet-error';
          } else if (pattern.source.includes('warn')) {
            logLevel = 'warn';
            messageType = 'aspnet-warning';
          }
          break;
        }
      }
      
      const errorData = {
        type: messageType,
        method: method,
        logLevel: logLevel,
        message: message,
        timestamp: new Date().toISOString(),
        url: window.location.href,
        stack: new Error().stack,
        originalArgs: args.length
      };
      
      // Store based on detected log level
      if (logLevel === 'error' || messageType.includes('critical') || messageType.includes('error')) {
        errors.push(errorData);
        chrome.runtime.sendMessage({ action: 'logError', data: errorData }).catch(() => {});
      } else if (logLevel === 'warn' || messageType.includes('warning')) {
        warnings.push(errorData);
        chrome.runtime.sendMessage({ action: 'logWarning', data: errorData }).catch(() => {});
      } else {
        logs.push(errorData);
        chrome.runtime.sendMessage({ action: 'logMessage', data: errorData }).catch(() => {});
      }
      
      // Call original method
      if (originalMethod) {
        return originalMethod.apply(console, arguments);
      }
    };
  });
  
  // Method 8: Monitor for Blazor-specific error patterns in DOM mutations
  const observer = new MutationObserver(function(mutations) {
    mutations.forEach(function(mutation) {
      if (mutation.type === 'childList') {
        mutation.addedNodes.forEach(function(node) {
          if (node.nodeType === Node.TEXT_NODE && node.textContent) {
            const text = node.textContent;
            // Look for error patterns in DOM changes
            if (text.includes('NullReferenceException') || 
                text.includes('Unchecked runtime.lastError') ||
                text.includes('Unhandled exception') ||
                text.includes('crit:') ||
                text.includes('Microsoft.AspNetCore')) {
              
              const errorData = {
                type: 'dom-text-error',
                message: text.trim(),
                timestamp: new Date().toISOString(),
                url: window.location.href,
                source: 'DOM mutation'
              };
              
              errors.push(errorData);
              chrome.runtime.sendMessage({ action: 'logError', data: errorData }).catch(() => {});
            }
          }
        });
      }
    });
  });
  
  observer.observe(document.body || document.documentElement, {
    childList: true,
    subtree: true,
    characterData: true
  });
  
  // Method 8: Listen for extension messages
  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'getErrors') {
      sendResponse({
        errors: errors,
        warnings: warnings,
        logs: logs.slice(-50)
      });
    } else if (request.action === 'clearErrors') {
      errors.length = 0;
      warnings.length = 0;
      logs.length = 0;
      sendResponse({ success: true });
    }
  });
  
  // Method 9: Periodic check for new console messages (fallback)
  let lastConsoleCheck = 0;
  setInterval(() => {
    // This is a fallback method - check if console has new methods or properties
    try {
      const consoleProps = Object.getOwnPropertyNames(console);
      if (consoleProps.length !== lastConsoleCheck) {
        lastConsoleCheck = consoleProps.length;
        console.log('Console object changed, may have missed some errors');
      }
    } catch (e) {}
  }, 1000);
  
  console.log('Console Error Scraper: Enhanced capture loaded');
  
})();