// content.js - UPDATED with Accessibility Features for Blind Users
// Version 4.1 - Blind-User-First Design

// Import accessibility modules (these will be loaded via manifest)
// For now, we'll include them inline since Chrome extensions need special loading

// ===== AUDIO FEEDBACK MODULE =====
class AudioFeedback {
  constructor() {
    this.queue = [];
    this.speaking = false;
    this.currentUtterance = null;
    this.speechRate = 1.0;
    console.log('🔊 AudioFeedback initialized');
  }

  speak(text, options = {}) {
    const { priority = 'medium', interrupt = false } = options;
    if (interrupt) this.stopAll();
    
    this.queue.push({ text, priority, timestamp: Date.now() });
    this.queue.sort((a, b) => {
      const priorityMap = { high: 3, medium: 2, low: 1 };
      return priorityMap[b.priority] - priorityMap[a.priority];
    });
    
    if (!this.speaking) this.processQueue();
  }

  processQueue() {
    if (this.queue.length === 0) {
      this.speaking = false;
      return;
    }
    
    this.speaking = true;
    const item = this.queue.shift();
    
    const utterance = new SpeechSynthesisUtterance(item.text);
    utterance.rate = this.speechRate;
    utterance.pitch = 1.0;
    utterance.volume = 1.0;
    
    utterance.onend = () => {
      this.currentUtterance = null;
      setTimeout(() => this.processQueue(), 300);
    };
    
    utterance.onerror = () => {
      this.currentUtterance = null;
      this.processQueue();
    };
    
    window.speechSynthesis.speak(utterance);
  }

  stopAll() {
    window.speechSynthesis.cancel();
    this.queue = [];
    this.speaking = false;
    this.currentUtterance = null;
  }

  isSpeaking() {
    return this.speaking || window.speechSynthesis.speaking;
  }
}

// ===== VIDEO NARRATOR MODULE =====
class VideoNarrator {
  constructor(audioFeedback) {
    this.audioFeedback = audioFeedback;
    this.enabled = false;
    this.videoElements = [];
    this.activeNarrations = new Map();
    console.log('🎬 VideoNarrator initialized');
  }

  setVideoElements(elements) {
    this.videoElements = elements.filter(el => el && el.tagName);
  }

  toggle() {
    this.enabled = !this.enabled;
    this.enabled ? this.startNarrating() : this.stopNarrating();
  }

  startNarrating() {
    if (this.videoElements.length === 0) {
      this.audioFeedback.speak('No videos found on this page.', { priority: 'high' });
      this.enabled = false;
      return;
    }
    
    this.videoElements.forEach((video, index) => {
      if (video.tagName === 'VIDEO') {
        this.startVideoNarration(video, index);
      }
    });
  }

  stopNarrating() {
    this.activeNarrations.forEach((state) => {
      clearInterval(state.captureInterval);
      clearTimeout(state.pauseTimeout);
    });
    this.activeNarrations.clear();
  }

  startVideoNarration(video, videoIndex) {
    const state = {
      video,
      videoIndex,
      frameBuffer: [],
      captureInterval: null,
      pauseTimeout: null,
      pausedByNarrator: false
    };

    state.captureInterval = setInterval(() => {
      if (!video.paused && !video.ended) {
        const frame = this.captureFrame(video);
        if (frame) {
          state.frameBuffer.push(frame);
          if (state.frameBuffer.length > 30) state.frameBuffer.shift();
        }
      }
    }, 1000);

    const setupPauseCycle = () => {
      state.pauseTimeout = setTimeout(async () => {
        if (!this.enabled) return;
        if (!video.paused && !video.ended && state.frameBuffer.length > 0) {
          await this.analyzeAndNarrate(state);
        }
        if (this.enabled) setupPauseCycle();
      }, 30000);
    };

    setupPauseCycle();
    this.activeNarrations.set(video, state);
  }

  captureFrame(video) {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth || 640;
      canvas.height = video.videoHeight || 360;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', 0.7);
    } catch (error) {
      return null;
    }
  }

  async analyzeAndNarrate(state) {
    const { video, frameBuffer } = state;
    const wasPlaying = !video.paused;
    if (wasPlaying) video.pause();

    const sampledFrames = frameBuffer.filter((_, i) => i % 3 === 0);

    try {
      const response = await fetch("http://127.0.0.1:8000/analyze-video-segment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ frames: sampledFrames }),
      });

      const data = await response.json();
      
      if (data.summary) {
        this.audioFeedback.speak(`In the last 30 seconds: ${data.summary}`, { priority: 'high' });
        this.waitForSpeechAndResume(state, wasPlaying);
      } else {
        if (wasPlaying) video.play();
      }

      state.frameBuffer = [];
    } catch (error) {
      if (wasPlaying) video.play();
    }
  }

  waitForSpeechAndResume(state, shouldResume) {
    const checkSpeech = setInterval(() => {
      if (!this.audioFeedback.isSpeaking()) {
        clearInterval(checkSpeech);
        if (shouldResume && this.enabled) state.video.play();
      }
    }, 500);

    setTimeout(() => clearInterval(checkSpeech), 30000);
  }
}

// ===== ACCESSIBILITY CONTROLLER =====
class AccessibilityController {
  constructor(audioFeedback, videoNarrator) {
    this.audioFeedback = audioFeedback;
    this.videoNarrator = videoNarrator;
    this.pageLoadAnnouncementMade = false;
  }

  initialize() {
    this.setupKeyboardShortcuts();
    setTimeout(() => this.announcePageReady(), 2000);
    this.setupContentChangeDetection();
  }

  setupKeyboardShortcuts() {
    document.addEventListener('keydown', (e) => {
      if (e.target.matches('input, textarea, select')) return;
      
      const key = e.key.toLowerCase();
      let handled = false;

      switch (key) {
        case 'a':
          this.handleAnalyzePage();
          handled = true;
          break;
        case 'v':
          this.handleToggleVideoNarration();
          handled = true;
          break;
        case 's':
          this.handleStopSpeech();
          handled = true;
          break;
        case 'h':
          this.handleHelp();
          handled = true;
          break;
      }

      if (handled) {
        e.preventDefault();
        e.stopPropagation();
      }
    }, true);
  }

  announcePageReady() {
    if (this.pageLoadAnnouncementMade) return;
    const pageTitle = document.title || 'Untitled page';
    this.audioFeedback.speak(`ReadBuddy ready. Page loaded: ${pageTitle}. Press A to analyze this page, or H for help.`, { priority: 'high' });
    this.pageLoadAnnouncementMade = true;
  }

  setupContentChangeDetection() {
    let changeTimeout;
    const observer = new MutationObserver((mutations) => {
      clearTimeout(changeTimeout);
      changeTimeout = setTimeout(() => {
        const significantChange = mutations.some(m => 
          m.addedNodes.length > 5 || 
          (m.addedNodes.length > 0 && Array.from(m.addedNodes).some(n => 
            n.nodeType === 1 && (n.textContent?.length || 0) > 500
          ))
        );
        if (significantChange) {
          this.audioFeedback.speak('Page content updated. Press A to analyze new content.', { priority: 'low' });
        }
      }, 3000);
    });

    observer.observe(document.body, { childList: true, subtree: true });
  }

  async handleAnalyzePage() {
    this.audioFeedback.speak('Analyzing page, please wait...', { priority: 'high', interrupt: true });

    try {
      const text = document.body.innerText.slice(0, 4000);
      const images = Array.from(document.images)
        .filter(img => {
          const src = img.src || "";
          return img.width > 100 && img.height > 100 && src.startsWith("http");
        })
        .map(img => img.src)
        .slice(0, 10);
      
      const videos = [];
      document.querySelectorAll('video').forEach(v => {
        if (v.src || v.currentSrc) videos.push({ url: v.src || v.currentSrc, element: v });
      });
      document.querySelectorAll('iframe').forEach(iframe => {
        const src = iframe.src || '';
        if (src.includes('youtube.com') || src.includes('youtu.be') || src.includes('vimeo.com')) {
          videos.push({ url: src, element: iframe });
        }
      });

      const response = await fetch("http://127.0.0.1:8000/analyze-page", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, images, videos: videos.slice(0, 5).map(v => v.url) }),
      });

      const data = await response.json();
      this.announceAnalysisResults(data, videos);
      
      if (videos.length > 0) {
        this.videoNarrator.setVideoElements(videos.map(v => v.element));
      }
    } catch (error) {
      this.audioFeedback.speak(`Error analyzing page: ${error.message}`, { priority: 'high' });
    }
  }

  announceAnalysisResults(data, videoElements) {
    let announcements = [];
    
    if (data.summaries && data.summaries.length > 0) {
      announcements.push({ text: `Page summary: ${data.summaries.join(". ")}`, priority: 'high' });
    }
    
    if (data.image_descriptions && data.image_descriptions.length > 0) {
      const validImages = data.image_descriptions.filter(item => item.caption && !item.caption.includes("No valid"));
      if (validImages.length > 0) {
        announcements.push({ text: `Found ${validImages.length} images on this page.`, priority: 'medium' });
        validImages.forEach((item, i) => {
          announcements.push({ text: `Image ${i + 1}: ${item.caption}`, priority: 'medium' });
        });
      }
    }
    
    if (data.video_descriptions && data.video_descriptions.length > 0) {
      const validVideos = data.video_descriptions.filter(v => v.type !== 'none');
      if (validVideos.length > 0) {
        announcements.push({ text: `Found ${validVideos.length} videos. Press V to enable video narration.`, priority: 'medium' });
      }
    }
    
    if (announcements.length === 0) {
      announcements.push({ text: 'Analysis complete, but no content was found.', priority: 'high' });
    }

    announcements.forEach(a => this.audioFeedback.speak(a.text, { priority: a.priority }));
  }

  handleToggleVideoNarration() {
    this.videoNarrator.toggle();
    const status = this.videoNarrator.enabled ? 'enabled' : 'disabled';
    this.audioFeedback.speak(`Video narration ${status}.`, { priority: 'high', interrupt: true });
  }

  handleStopSpeech() {
    this.audioFeedback.stopAll();
  }

  handleHelp() {
    const helpText = `ReadBuddy keyboard shortcuts: Press A to analyze the current page. Press V to toggle video narration. Press S to stop all speech. Press H to hear this help message again.`;
    this.audioFeedback.speak(helpText, { priority: 'high', interrupt: true });
  }
}

// ===== ORIGINAL SCREEN READER (PRESERVED) =====
class ReadBuddyScreenReader {
  constructor() {
    this.enabled = false;
    this.currentElement = null;
    this.elementIndex = 0;
    this.navigableElements = [];
    this.speechRate = 1.0;
    this.speaking = false;
    
    this.initKeyboardShortcuts();
    this.createBubbleButton();
  }

  // [Rest of original screen reader code - keeping bubble button and Ctrl+Alt+R navigation]
  
  createBubbleButton() {
    const bubble = document.createElement('div');
    bubble.id = 'readbuddy-bubble';
    bubble.innerHTML = `
      <div class="rb-bubble-main" id="rb-bubble-toggle">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M12 5v14M5 12h14"/>
        </svg>
      </div>
      <div class="rb-bubble-menu" id="rb-bubble-menu" style="display: none;">
        <button class="rb-menu-item" id="rb-analyze">
          <span>🤖</span>
          <span>Analyze Page</span>
        </button>
        <button class="rb-menu-item" id="rb-toggle-reader">
          <span>⌨️</span>
          <span>Screen Reader</span>
        </button>
        <button class="rb-menu-item" id="rb-stop-speech">
          <span>⏹️</span>
          <span>Stop Speech</span>
        </button>
        <button class="rb-menu-item" id="rb-settings">
          <span>⚙️</span>
          <span>Settings</span>
        </button>
      </div>
    `;

    const style = document.createElement('style');
    style.textContent = `
      #readbuddy-bubble { position: fixed; bottom: 20px; right: 20px; z-index: 999999; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; }
      .rb-bubble-main { width: 56px; height: 56px; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); border-radius: 50%; display: flex; align-items: center; justify-content: center; cursor: pointer; box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15); transition: all 0.3s ease; color: white; }
      .rb-bubble-main:hover { transform: scale(1.1); box-shadow: 0 6px 20px rgba(102, 126, 234, 0.4); }
      .rb-bubble-main.active { background: linear-gradient(135deg, #764ba2 0%, #667eea 100%); transform: rotate(45deg); }
      .rb-bubble-menu { position: absolute; bottom: 70px; right: 0; background: white; border-radius: 12px; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.2); padding: 8px; min-width: 200px; animation: slideUp 0.3s ease; }
      @keyframes slideUp { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }
      .rb-menu-item { width: 100%; display: flex; align-items: center; gap: 12px; padding: 12px 16px; border: none; background: transparent; border-radius: 8px; cursor: pointer; font-size: 14px; color: #374151; transition: background 0.2s ease; text-align: left; }
      .rb-menu-item:hover { background: #f3f4f6; }
      .rb-menu-item span:first-child { font-size: 18px; }
      .rb-status-badge { position: absolute; top: -4px; right: -4px; width: 16px; height: 16px; background: #10b981; border: 2px solid white; border-radius: 50%; animation: pulse 2s infinite; }
      @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.5; } }
      .rb-dragging { cursor: move !important; opacity: 0.8; }
    `;

    document.head.appendChild(style);
    document.body.appendChild(bubble);

    this.makeDraggable(bubble.querySelector('.rb-bubble-main'));

    const bubbleToggle = document.getElementById('rb-bubble-toggle');
    const bubbleMenu = document.getElementById('rb-bubble-menu');
    let menuOpen = false;

    bubbleToggle.addEventListener('click', (e) => {
      if (e.target.closest('.rb-bubble-main').classList.contains('rb-dragging')) return;
      menuOpen = !menuOpen;
      bubbleMenu.style.display = menuOpen ? 'block' : 'none';
      bubbleToggle.classList.toggle('active', menuOpen);
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('#readbuddy-bubble')) {
        menuOpen = false;
        bubbleMenu.style.display = 'none';
        bubbleToggle.classList.remove('active');
      }
    });

    document.getElementById('rb-analyze').addEventListener('click', () => {
      accessibilityController.handleAnalyzePage();
      menuOpen = false;
      bubbleMenu.style.display = 'none';
      bubbleToggle.classList.remove('active');
    });

    document.getElementById('rb-toggle-reader').addEventListener('click', () => {
      this.toggle();
      this.updateBubbleStatus();
      menuOpen = false;
      bubbleMenu.style.display = 'none';
      bubbleToggle.classList.remove('active');
    });

    document.getElementById('rb-stop-speech').addEventListener('click', () => {
      accessibilityController.handleStopSpeech();
      menuOpen = false;
      bubbleMenu.style.display = 'none';
      bubbleToggle.classList.remove('active');
    });

    document.getElementById('rb-settings').addEventListener('click', () => {
      chrome.runtime.sendMessage({ action: 'openPopup' });
      menuOpen = false;
      bubbleMenu.style.display = 'none';
      bubbleToggle.classList.remove('active');
    });
  }

  makeDraggable(element) {
    let isDragging = false;
    let startX, startY, startLeft, startTop;

    element.addEventListener('mousedown', (e) => {
      isDragging = true;
      startX = e.clientX;
      startY = e.clientY;
      const bubble = document.getElementById('readbuddy-bubble');
      const rect = bubble.getBoundingClientRect();
      startLeft = rect.left;
      startTop = rect.top;
      element.classList.add('rb-dragging');
      e.preventDefault();
    });

    document.addEventListener('mousemove', (e) => {
      if (!isDragging) return;
      const bubble = document.getElementById('readbuddy-bubble');
      const deltaX = e.clientX - startX;
      const deltaY = e.clientY - startY;
      bubble.style.left = (startLeft + deltaX) + 'px';
      bubble.style.top = (startTop + deltaY) + 'px';
      bubble.style.right = 'auto';
      bubble.style.bottom = 'auto';
    });

    document.addEventListener('mouseup', () => {
      if (isDragging) {
        setTimeout(() => element.classList.remove('rb-dragging'), 100);
      }
      isDragging = false;
    });
  }

  updateBubbleStatus() {
    const bubble = document.getElementById('rb-bubble-toggle');
    const existingBadge = bubble.querySelector('.rb-status-badge');
    if (this.enabled) {
      if (!existingBadge) {
        const badge = document.createElement('div');
        badge.className = 'rb-status-badge';
        bubble.appendChild(badge);
      }
    } else {
      if (existingBadge) existingBadge.remove();
    }
  }

  initKeyboardShortcuts() {
    document.addEventListener('keydown', (e) => {
      if (!this.enabled) {
        if (e.ctrlKey && e.altKey && e.key.toLowerCase() === 'r') {
          e.preventDefault();
          this.toggle();
        }
        return;
      }
      const handled = this.handleKeyPress(e);
      if (handled) {
        e.preventDefault();
        e.stopPropagation();
      }
    }, true);
  }

  handleKeyPress(e) {
    const key = e.key.toLowerCase();
    const ctrl = e.ctrlKey;
    const alt = e.altKey;

    if (ctrl && alt && key === 'r') {
      this.toggle();
      return true;
    }

    switch (key) {
      case 'j': this.navigateNext(); return true;
      case 'k': this.navigatePrevious(); return true;
      case 'h': this.navigateToNext('h1, h2, h3, h4, h5, h6'); return true;
      case 'l': this.navigateToNext('a[href]'); return true;
      case 'b': this.navigateToNext('button, input[type="button"], input[type="submit"]'); return true;
      case 'g': this.navigateToNext('img'); return true;
      case 'f': this.navigateToNext('input:not([type="button"]):not([type="submit"]), select, textarea'); return true;
      case 'r': this.announceCurrentElement(); return true;
      case 'escape': this.stopSpeaking(); return true;
      case 'enter':
        if (this.currentElement && !this.currentElement.matches('input, textarea, select')) {
          this.currentElement.click();
        }
        return false;
    }
    return false;
  }

  toggle() {
    this.enabled = !this.enabled;
    if (this.enabled) {
      this.speak("ReadBuddy screen reader enabled. Press J to navigate forward, K backward, H for headings, L for links. Press Control Alt R to disable.");
      this.updateNavigableElements();
      const startElement = document.querySelector('h1, h2, main, article') || document.body;
      this.currentElement = startElement;
      this.highlightElement(startElement);
    } else {
      this.speak("ReadBuddy screen reader disabled");
      this.clearHighlight();
      this.stopSpeaking();
    }
    this.updateBubbleStatus();
  }

  updateNavigableElements() {
    this.navigableElements = Array.from(
      document.querySelectorAll('h1, h2, h3, h4, h5, h6, p, a, button, input, select, textarea, img[alt], [role="button"], [role="link"], [tabindex]:not([tabindex="-1"])')
    ).filter(el => {
      const style = window.getComputedStyle(el);
      return style.display !== 'none' && style.visibility !== 'hidden' && el.offsetParent !== null && el.offsetWidth > 0 && el.offsetHeight > 0;
    });
    this.elementIndex = 0;
  }

  navigateNext() {
    if (this.navigableElements.length === 0) this.updateNavigableElements();
    this.elementIndex = (this.elementIndex + 1) % this.navigableElements.length;
    this.currentElement = this.navigableElements[this.elementIndex];
    this.announceCurrentElement();
  }

  navigatePrevious() {
    if (this.navigableElements.length === 0) this.updateNavigableElements();
    this.elementIndex = (this.elementIndex - 1 + this.navigableElements.length) % this.navigableElements.length;
    this.currentElement = this.navigableElements[this.elementIndex];
    this.announceCurrentElement();
  }

  navigateToNext(selector) {
    const elements = Array.from(document.querySelectorAll(selector)).filter(el => {
      const style = window.getComputedStyle(el);
      return style.display !== 'none' && style.visibility !== 'hidden' && el.offsetParent !== null;
    });
    const currentIndex = this.currentElement ? elements.indexOf(this.currentElement) : -1;
    const nextElement = elements[currentIndex + 1] || elements[0];
    if (nextElement) {
      this.currentElement = nextElement;
      this.elementIndex = this.navigableElements.indexOf(nextElement);
      this.announceCurrentElement();
    } else {
      const elementType = selector.includes('h') ? 'heading' : selector.includes('a') ? 'link' : selector.includes('button') ? 'button' : selector.includes('img') ? 'image' : 'element';
      this.speak(`No more ${elementType}s found`);
    }
  }

  announceCurrentElement() {
    if (!this.currentElement) return;
    this.highlightElement(this.currentElement);
    this.scrollIntoView(this.currentElement);
    const announcement = this.getElementDescription(this.currentElement);
    this.speak(announcement);
  }

  getElementDescription(element) {
    const tag = element.tagName.toLowerCase();
    let description = '';
    if (tag.match(/h[1-6]/)) description = `Heading level ${tag.charAt(1)}, `;
    else if (tag === 'a') description = 'Link, ';
    else if (tag === 'button' || element.role === 'button') description = 'Button, ';
    else if (tag === 'input') description = `${element.type || 'text'} input, `;
    else if (tag === 'select') description = 'Dropdown menu, ';
    else if (tag === 'textarea') description = 'Text area, ';
    else if (tag === 'img') description = 'Image, ';

    if (tag === 'img') description += element.alt || element.title || 'no description available';
    else if (element.ariaLabel) description += element.ariaLabel;
    else if (element.title) description += element.title;
    else if (tag === 'input' && element.placeholder) description += element.placeholder;
    else {
      const text = (element.innerText || element.textContent || '').trim();
      if (text) description += text.substring(0, 200);
      else description += 'empty';
    }

    if (element.disabled) description += ', disabled';
    if (element.required) description += ', required';
    if (element.checked !== undefined) description += element.checked ? ', checked' : ', not checked';
    return description;
  }

  highlightElement(element) {
    this.clearHighlight();
    if (!element) return;
    element.style.outline = '3px solid #ff6b35';
    element.style.outlineOffset = '2px';
    element.setAttribute('data-readbuddy-highlight', 'true');
  }

  clearHighlight() {
    const highlighted = document.querySelector('[data-readbuddy-highlight]');
    if (highlighted) {
      highlighted.style.outline = '';
      highlighted.style.outlineOffset = '';
      highlighted.removeAttribute('data-readbuddy-highlight');
    }
  }

  scrollIntoView(element) {
    element.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
  }

  speak(text, interrupt = true) {
    if (interrupt) this.stopSpeaking();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = this.speechRate;
    utterance.pitch = 1.0;
    utterance.volume = 1.0;
    utterance.onstart = () => { this.speaking = true; };
    utterance.onend = () => { this.speaking = false; };
    window.speechSynthesis.speak(utterance);
  }

  stopSpeaking() {
    window.speechSynthesis.cancel();
    this.speaking = false;
  }
}

// ===== INITIALIZE EVERYTHING =====
const audioFeedback = new AudioFeedback();
const videoNarrator = new VideoNarrator(audioFeedback);
const accessibilityController = new AccessibilityController(audioFeedback, videoNarrator);
const readBuddy = new ReadBuddyScreenReader();

// Initialize accessibility features
accessibilityController.initialize();

// Listen for messages
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'toggle') {
    readBuddy.toggle();
    sendResponse({ enabled: readBuddy.enabled });
  } else if (request.action === 'updateRate') {
    readBuddy.speechRate = request.rate;
    audioFeedback.speechRate = request.rate;
    sendResponse({ success: true });
  }
  return true;
});

console.log('✅ ReadBuddy v4.1 loaded! Press A to analyze page, V for video narration, S to stop, H for help.');