// accessibility-controller.js
// Main accessibility coordinator for blind-user-first experience

class AccessibilityController {
  constructor(audioFeedback, videoNarrator) {
    this.audioFeedback = audioFeedback;
    this.videoNarrator = videoNarrator;
    this.enabled = false;
    this.pageLoadAnnouncementMade = false;
    
    console.log('♿ AccessibilityController initialized');
  }

  initialize() {
    // Set up keyboard shortcuts
    this.setupKeyboardShortcuts();
    
    // Announce on page load (after 2 seconds for page to settle)
    setTimeout(() => {
      this.announcePageReady();
    }, 2000);
    
    // Monitor for major content changes
    this.setupContentChangeDetection();
  }

  setupKeyboardShortcuts() {
    document.addEventListener('keydown', (e) => {
      // Ignore if typing in input fields
      if (e.target.matches('input, textarea, select')) {
        return;
      }

      const key = e.key.toLowerCase();
      
      // Handle shortcuts
      let handled = false;

      switch (key) {
        case 'a':
          // Analyze entire page
          this.handleAnalyzePage();
          handled = true;
          break;
          
        case 'v':
          // Toggle video narration
          this.handleToggleVideoNarration();
          handled = true;
          break;
          
        case 's':
          // Stop all speech
          this.handleStopSpeech();
          handled = true;
          break;
          
        case 'h':
          // Help - read all shortcuts
          this.handleHelp();
          handled = true;
          break;
      }

      if (handled) {
        e.preventDefault();
        e.stopPropagation();
      }
    }, true);

    console.log('✅ Keyboard shortcuts registered: A (analyze), V (video), S (stop), H (help)');
  }

  announcePageReady() {
    if (this.pageLoadAnnouncementMade) return;
    
    const pageTitle = document.title || 'Untitled page';
    const message = `ReadBuddy ready. Page loaded: ${pageTitle}. Press A to analyze this page, or H for help.`;
    
    this.audioFeedback.speak(message, { priority: 'high' });
    this.pageLoadAnnouncementMade = true;
    
    console.log('🔊 Page ready announcement made');
  }

  setupContentChangeDetection() {
    // Monitor for significant DOM changes
    let changeTimeout;
    const observer = new MutationObserver((mutations) => {
      // Debounce - only announce after 3 seconds of no changes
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
          console.log('🔄 Content change detected and announced');
        }
      }, 3000);
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true
    });

    console.log('👁️ Content change detection enabled');
  }

  async handleAnalyzePage() {
    console.log('🤖 User pressed A - analyzing page...');
    this.audioFeedback.speak('Analyzing page, please wait...', { priority: 'high', interrupt: true });

    try {
      // Extract content
      const text = document.body.innerText.slice(0, 4000);
      
      const images = Array.from(document.images)
        .filter(img => {
          const src = img.src || "";
          const isValidSize = img.width > 100 && img.height > 100;
          const isHttp = src.startsWith("http");
          return isValidSize && isHttp;
        })
        .map(img => img.src)
        .slice(0, 10);
      
      const videos = [];
      
      // HTML5 videos
      document.querySelectorAll('video').forEach(v => {
        if (v.src || v.currentSrc) {
          videos.push({
            url: v.src || v.currentSrc,
            element: v
          });
        }
      });
      
      // Embedded videos (YouTube, Vimeo)
      document.querySelectorAll('iframe').forEach(iframe => {
        const src = iframe.src || '';
        if (src.includes('youtube.com') || src.includes('youtu.be') || src.includes('vimeo.com')) {
          videos.push({
            url: src,
            element: iframe
          });
        }
      });

      console.log(`📊 Extracted: ${text.length} chars text, ${images.length} images, ${videos.length} videos`);

      // Send to backend
      const response = await fetch("http://127.0.0.1:8000/analyze-page", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          text, 
          images, 
          videos: videos.slice(0, 5).map(v => v.url) 
        }),
      });

      if (!response.ok) {
        throw new Error(`Backend returned ${response.status}`);
      }

      const data = await response.json();
      
      // Announce results
      this.announceAnalysisResults(data, videos);
      
      // Store video elements for narrator
      if (videos.length > 0) {
        this.videoNarrator.setVideoElements(videos.map(v => v.element));
      }
      
    } catch (error) {
      console.error('❌ Analysis error:', error);
      this.audioFeedback.speak(`Error analyzing page: ${error.message}`, { priority: 'high' });
    }
  }

  announceAnalysisResults(data, videoElements) {
    let announcements = [];
    
    // Summary
    if (data.summaries && data.summaries.length > 0) {
      announcements.push({
        text: `Page summary: ${data.summaries.join(". ")}`,
        priority: 'high'
      });
    }
    
    // Images
    if (data.image_descriptions && data.image_descriptions.length > 0) {
      const validImages = data.image_descriptions.filter(item => 
        item.caption && !item.caption.includes("No valid")
      );
      
      if (validImages.length > 0) {
        announcements.push({
          text: `Found ${validImages.length} images on this page.`,
          priority: 'medium'
        });
        
        validImages.forEach((item, i) => {
          announcements.push({
            text: `Image ${i + 1}: ${item.caption}`,
            priority: 'medium'
          });
        });
      }
    }
    
    // Videos
    if (data.video_descriptions && data.video_descriptions.length > 0) {
      const validVideos = data.video_descriptions.filter(v => v.type !== 'none');
      
      if (validVideos.length > 0) {
        announcements.push({
          text: `Found ${validVideos.length} videos on this page.`,
          priority: 'medium'
        });
        
        validVideos.forEach((item, i) => {
          if (item.description) {
            announcements.push({
              text: `Video ${i + 1}: ${item.description}. Press V to enable video narration.`,
              priority: 'medium'
            });
          }
        });
      }
    }
    
    if (announcements.length === 0) {
      announcements.push({
        text: 'Analysis complete, but no content was found on this page.',
        priority: 'high'
      });
    }

    // Queue all announcements
    announcements.forEach(announcement => {
      this.audioFeedback.speak(announcement.text, { priority: announcement.priority });
    });

    console.log(`✅ Queued ${announcements.length} announcements`);
  }

  handleToggleVideoNarration() {
    const wasEnabled = this.videoNarrator.enabled;
    this.videoNarrator.toggle();
    
    const status = this.videoNarrator.enabled ? 'enabled' : 'disabled';
    this.audioFeedback.speak(`Video narration ${status}.`, { priority: 'high', interrupt: true });
    
    console.log(`🎬 Video narration ${status}`);
  }

  handleStopSpeech() {
    this.audioFeedback.stopAll();
    console.log('⏹️ All speech stopped by user');
  }

  handleHelp() {
    const helpText = `
      ReadBuddy keyboard shortcuts: 
      Press A to analyze the current page. 
      Press V to toggle video narration on or off. 
      Press S to stop all speech immediately. 
      Press H to hear this help message again.
    `;
    
    this.audioFeedback.speak(helpText, { priority: 'high', interrupt: true });
    console.log('❓ Help requested');
  }
}

// Export for use in content.js
if (typeof module !== 'undefined' && module.exports) {
  module.exports = AccessibilityController;
}