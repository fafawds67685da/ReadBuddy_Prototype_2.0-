// audio-feedback.js
// Manages text-to-speech queue to prevent overlapping speech

class AudioFeedback {
  constructor() {
    this.queue = [];
    this.speaking = false;
    this.currentUtterance = null;
    this.speechRate = 1.0;
    
    console.log('🔊 AudioFeedback initialized');
  }

  /**
   * Add text to speech queue
   * @param {string} text - Text to speak
   * @param {Object} options - { priority: 'high'|'medium'|'low', interrupt: boolean }
   */
  speak(text, options = {}) {
    const {
      priority = 'medium',
      interrupt = false
    } = options;

    // If interrupt requested, stop current speech
    if (interrupt) {
      this.stopAll();
    }

    // Add to queue with priority
    this.queue.push({
      text,
      priority,
      timestamp: Date.now()
    });

    // Sort queue by priority (high > medium > low)
    this.queue.sort((a, b) => {
      const priorityMap = { high: 3, medium: 2, low: 1 };
      return priorityMap[b.priority] - priorityMap[a.priority];
    });

    console.log(`📝 Queued: "${text.slice(0, 50)}..." (priority: ${priority})`);

    // Process queue if not currently speaking
    if (!this.speaking) {
      this.processQueue();
    }
  }

  processQueue() {
    if (this.queue.length === 0) {
      this.speaking = false;
      console.log('✅ Speech queue empty');
      return;
    }

    this.speaking = true;
    const item = this.queue.shift();

    console.log(`🔊 Speaking: "${item.text.slice(0, 50)}..."`);

    const utterance = new SpeechSynthesisUtterance(item.text);
    utterance.rate = this.speechRate;
    utterance.pitch = 1.0;
    utterance.volume = 1.0;
    
    utterance.onstart = () => {
      this.currentUtterance = utterance;
    };
    
    utterance.onend = () => {
      console.log('✅ Finished speaking');
      this.currentUtterance = null;
      
      // Small delay before next item to prevent rushing
      setTimeout(() => {
        this.processQueue();
      }, 300);
    };

    utterance.onerror = (event) => {
      console.error('❌ Speech error:', event);
      this.currentUtterance = null;
      this.processQueue();
    };

    window.speechSynthesis.speak(utterance);
  }

  /**
   * Stop all speech immediately
   */
  stopAll() {
    window.speechSynthesis.cancel();
    this.queue = [];
    this.speaking = false;
    this.currentUtterance = null;
    console.log('⏹️ All speech stopped, queue cleared');
  }

  /**
   * Set speech rate
   * @param {number} rate - Speech rate (0.5 - 2.0)
   */
  setSpeechRate(rate) {
    this.speechRate = Math.max(0.5, Math.min(2.0, rate));
    console.log(`⚙️ Speech rate set to ${this.speechRate}x`);
  }

  /**
   * Check if currently speaking
   * @returns {boolean}
   */
  isSpeaking() {
    return this.speaking || window.speechSynthesis.speaking;
  }

  /**
   * Get queue length
   * @returns {number}
   */
  getQueueLength() {
    return this.queue.length;
  }
}

// Export for use in content.js
if (typeof module !== 'undefined' && module.exports) {
  module.exports = AudioFeedback;
}