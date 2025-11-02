// video-narrator.js
// Captures video frames every 30 seconds and narrates what's happening

class VideoNarrator {
  constructor(audioFeedback) {
    this.audioFeedback = audioFeedback;
    this.enabled = false;
    this.videoElements = [];
    this.activeNarrations = new Map(); // Map of video -> narration state
    
    console.log('🎬 VideoNarrator initialized');
  }

  setVideoElements(elements) {
    this.videoElements = elements.filter(el => el && el.tagName);
    console.log(`📹 Found ${this.videoElements.length} video elements`);
  }

  toggle() {
    this.enabled = !this.enabled;
    
    if (this.enabled) {
      this.startNarrating();
    } else {
      this.stopNarrating();
    }
    
    console.log(`🎬 Video narration ${this.enabled ? 'enabled' : 'disabled'}`);
  }

  startNarrating() {
    if (this.videoElements.length === 0) {
      this.audioFeedback.speak('No videos found on this page.', { priority: 'high' });
      this.enabled = false;
      return;
    }

    // Start narration for each video
    this.videoElements.forEach((video, index) => {
      if (video.tagName === 'VIDEO') {
        this.startVideoNarration(video, index);
      } else if (video.tagName === 'IFRAME') {
        // For YouTube/Vimeo iframes, we can't capture frames
        // But we've already provided transcript in the analysis
        console.log(`⚠️ Cannot narrate embedded video (iframe)`);
      }
    });
  }

  stopNarrating() {
    // Clear all active narrations
    this.activeNarrations.forEach((state, video) => {
      clearInterval(state.captureInterval);
      clearTimeout(state.pauseTimeout);
      
      // Resume video if paused by us
      if (state.pausedByNarrator && !video.paused) {
        // Video is already playing, do nothing
      }
    });
    
    this.activeNarrations.clear();
    console.log('⏹️ All video narrations stopped');
  }

  startVideoNarration(video, videoIndex) {
    const state = {
      video,
      videoIndex,
      frameBuffer: [],
      captureInterval: null,
      pauseTimeout: null,
      pausedByNarrator: false,
      lastNarrationTime: 0
    };

    // Capture frame every second
    state.captureInterval = setInterval(() => {
      if (!video.paused && !video.ended) {
        const frame = this.captureFrame(video);
        if (frame) {
          state.frameBuffer.push(frame);
          
          // Keep only last 30 frames
          if (state.frameBuffer.length > 30) {
            state.frameBuffer.shift();
          }
        }
      }
    }, 1000);

    // Set up 30-second pause cycle
    const setupPauseCycle = () => {
      state.pauseTimeout = setTimeout(async () => {
        if (!this.enabled) return;
        
        // Check if video is still playing
        if (!video.paused && !video.ended && state.frameBuffer.length > 0) {
          await this.analyzeAndNarrate(state);
        }
        
        // Schedule next cycle
        if (this.enabled) {
          setupPauseCycle();
        }
      }, 30000); // 30 seconds
    };

    // Start first cycle
    setupPauseCycle();

    this.activeNarrations.set(video, state);
    console.log(`✅ Started narration for video ${videoIndex + 1}`);
  }

  captureFrame(video) {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth || 640;
      canvas.height = video.videoHeight || 360;
      
      const ctx = canvas.getContext('2d');
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      
      // Convert to base64
      return canvas.toDataURL('image/jpeg', 0.7);
    } catch (error) {
      console.error('❌ Frame capture error:', error);
      return null;
    }
  }

  async analyzeAndNarrate(state) {
    const { video, frameBuffer, videoIndex } = state;

    console.log(`🎬 Analyzing last 30 seconds of video ${videoIndex + 1}...`);
    
    // Pause video
    const wasPlaying = !video.paused;
    if (wasPlaying) {
      video.pause();
      state.pausedByNarrator = true;
    }

    // Sample every 3rd frame (10 frames total)
    const sampledFrames = frameBuffer.filter((_, i) => i % 3 === 0);
    
    console.log(`📤 Sending ${sampledFrames.length} frames for analysis...`);

    try {
      // Send frames to backend
      const response = await fetch("http://127.0.0.1:8000/analyze-video-segment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ frames: sampledFrames }),
      });

      if (!response.ok) {
        throw new Error(`Backend returned ${response.status}`);
      }

      const data = await response.json();
      
      // Announce summary
      if (data.summary) {
        const announcement = `In the last 30 seconds: ${data.summary}`;
        this.audioFeedback.speak(announcement, { priority: 'high' });
        
        // Wait for speech to finish, then resume video
        this.waitForSpeechAndResume(state, wasPlaying);
      } else {
        // Resume immediately if no summary
        if (wasPlaying) {
          video.play();
          state.pausedByNarrator = false;
        }
      }

      // Clear frame buffer
      state.frameBuffer = [];
      
    } catch (error) {
      console.error('❌ Video analysis error:', error);
      this.audioFeedback.speak(`Error analyzing video: ${error.message}`, { priority: 'high' });
      
      // Resume video even on error
      if (wasPlaying) {
        video.play();
        state.pausedByNarrator = false;
      }
    }
  }

  waitForSpeechAndResume(state, shouldResume) {
    // Wait for speech to finish
    const checkSpeech = setInterval(() => {
      if (!this.audioFeedback.isSpeaking()) {
        clearInterval(checkSpeech);
        
        // Resume video
        if (shouldResume && this.enabled) {
          state.video.play();
          state.pausedByNarrator = false;
          console.log('▶️ Video resumed after narration');
        }
      }
    }, 500);

    // Timeout after 30 seconds (in case speech gets stuck)
    setTimeout(() => {
      clearInterval(checkSpeech);
      if (shouldResume && state.pausedByNarrator) {
        state.video.play();
        state.pausedByNarrator = false;
        console.log('▶️ Video resumed (timeout)');
      }
    }, 30000);
  }
}

// Export for use in content.js
if (typeof module !== 'undefined' && module.exports) {
  module.exports = VideoNarrator;
}