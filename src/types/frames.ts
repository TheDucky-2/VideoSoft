export interface ExtractedFrame {
  id: string;
  imageDataUrl: string;
  timestamp: number; // seconds
  duration?: number; // seconds
  label?: string;
}