"""
video_segment_analysis.py
Analyzes 30 seconds of video frames using BLIP-2 and generates narrative summary
"""

import torch
import base64
import io
from PIL import Image
from transformers import Blip2Processor, Blip2ForConditionalGeneration
from typing import List, Dict
import numpy as np

class VideoSegmentAnalyzer:
    def __init__(self, device="cuda" if torch.cuda.is_available() else "cpu"):
        self.device = device
        self.processor = None
        self.model = None
        self.loaded = False
        
        print(f"🎬 VideoSegmentAnalyzer initializing on {device}...")
    
    def load_models(self):
        """Load BLIP-2 model for video frame captioning"""
        if self.loaded:
            return
        
        try:
            print("📦 Loading BLIP-2 model for video analysis...")
            
            self.processor = Blip2Processor.from_pretrained(
                "Salesforce/blip2-opt-2.7b"
            )
            
            self.model = Blip2ForConditionalGeneration.from_pretrained(
                "Salesforce/blip2-opt-2.7b",
                torch_dtype=torch.float16 if self.device == "cuda" else torch.float32
            ).to(self.device)
            
            self.loaded = True
            print(f"✅ BLIP-2 model loaded successfully on {self.device}!")
            
        except Exception as e:
            print(f"❌ Failed to load BLIP-2: {e}")
            print("⚠️ Falling back to basic BLIP model...")
            
            # Fallback to regular BLIP
            from transformers import BlipProcessor, BlipForConditionalGeneration
            
            self.processor = BlipProcessor.from_pretrained(
                "Salesforce/blip-image-captioning-large"
            )
            
            self.model = BlipForConditionalGeneration.from_pretrained(
                "Salesforce/blip-image-captioning-large"
            ).to(self.device)
            
            self.loaded = True
            print(f"✅ BLIP (fallback) model loaded on {self.device}!")
    
    def decode_base64_image(self, base64_str: str) -> Image.Image:
        """Convert base64 string to PIL Image"""
        try:
            # Remove data URL prefix if present
            if 'base64,' in base64_str:
                base64_str = base64_str.split('base64,')[1]
            
            image_data = base64.b64decode(base64_str)
            img = Image.open(io.BytesIO(image_data))
            
            # Convert to RGB
            if img.mode != 'RGB':
                img = img.convert('RGB')
            
            return img
        except Exception as e:
            print(f"❌ Error decoding image: {e}")
            return None
    
    def generate_caption(self, image: Image.Image) -> str:
        """Generate caption for a single frame"""
        try:
            # Process image
            inputs = self.processor(
                images=image,
                return_tensors="pt",
                padding=True
            ).to(self.device)
            
            # Generate caption
            with torch.no_grad():
                generated_ids = self.model.generate(
                    **inputs,
                    max_length=50,
                    num_beams=3,
                    early_stopping=True
                )
            
            # Decode caption
            caption = self.processor.decode(generated_ids[0], skip_special_tokens=True)
            caption = caption.strip()
            
            return caption if caption else None
            
        except Exception as e:
            print(f"❌ Caption generation error: {e}")
            return None
    
    def detect_scene_changes(self, captions: List[str]) -> List[Dict]:
        """
        Group similar consecutive captions into scenes
        Returns list of scenes with start/end indices
        """
        if not captions:
            return []
        
        scenes = []
        current_scene = {
            'caption': captions[0],
            'start': 0,
            'end': 0,
            'variations': [captions[0]]
        }
        
        for i in range(1, len(captions)):
            caption = captions[i]
            
            # Check similarity (simple word overlap check)
            current_words = set(current_scene['caption'].lower().split())
            new_words = set(caption.lower().split())
            
            # Calculate Jaccard similarity
            intersection = len(current_words & new_words)
            union = len(current_words | new_words)
            similarity = intersection / union if union > 0 else 0
            
            # If similar enough (>50% word overlap), same scene
            if similarity > 0.5:
                current_scene['end'] = i
                current_scene['variations'].append(caption)
            else:
                # New scene detected
                scenes.append(current_scene)
                current_scene = {
                    'caption': caption,
                    'start': i,
                    'end': i,
                    'variations': [caption]
                }
        
        # Add last scene
        scenes.append(current_scene)
        
        return scenes
    
    def create_narrative(self, scenes: List[Dict]) -> str:
        """
        Create a natural narrative from scene descriptions
        """
        if not scenes:
            return "No clear scenes detected in the video segment."
        
        # For single scene, just return the caption
        if len(scenes) == 1:
            return scenes[0]['caption'] + "."
        
        # For multiple scenes, create a flowing narrative
        narrative_parts = []
        
        for i, scene in enumerate(scenes):
            caption = scene['caption']
            
            # Add connectors for flow
            if i == 0:
                narrative_parts.append(caption)
            elif i == len(scenes) - 1:
                narrative_parts.append(f"and then {caption}")
            else:
                narrative_parts.append(f"then {caption}")
        
        narrative = ", ".join(narrative_parts) + "."
        
        # Capitalize first letter
        if narrative:
            narrative = narrative[0].upper() + narrative[1:]
        
        return narrative
    
    async def analyze_segment(self, frames: List[str]) -> Dict:
        """
        Main analysis function
        
        Args:
            frames: List of base64-encoded image strings
        
        Returns:
            Dict with summary and metadata
        """
        if not self.loaded:
            self.load_models()
        
        if not frames:
            return {
                "summary": "No frames to analyze.",
                "frame_count": 0,
                "scene_count": 0
            }
        
        print(f"🎬 Analyzing {len(frames)} video frames...")
        
        # Decode and caption each frame
        captions = []
        valid_frames = 0
        
        for i, frame_b64 in enumerate(frames):
            img = self.decode_base64_image(frame_b64)
            
            if img is None:
                continue
            
            caption = self.generate_caption(img)
            
            if caption:
                captions.append(caption)
                valid_frames += 1
                print(f"  Frame {i+1}/{len(frames)}: {caption}")
        
        if not captions:
            return {
                "summary": "Could not generate captions for video frames.",
                "frame_count": len(frames),
                "scene_count": 0
            }
        
        # Detect scene changes
        scenes = self.detect_scene_changes(captions)
        print(f"🎞️ Detected {len(scenes)} scenes")
        
        # Create narrative summary
        summary = self.create_narrative(scenes)
        print(f"📝 Summary: {summary}")
        
        return {
            "summary": summary,
            "frame_count": len(frames),
            "valid_frames": valid_frames,
            "scene_count": len(scenes),
            "scenes": [
                {
                    "description": scene['caption'],
                    "duration": f"{scene['end'] - scene['start'] + 1} frames"
                }
                for scene in scenes
            ]
        }

# Global instance
_analyzer = None

def get_analyzer(device="cuda" if torch.cuda.is_available() else "cpu"):
    """Get or create global VideoSegmentAnalyzer instance"""
    global _analyzer
    if _analyzer is None:
        _analyzer = VideoSegmentAnalyzer(device=device)
    return _analyzer