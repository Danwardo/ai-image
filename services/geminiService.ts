
import { GoogleGenAI } from "@google/genai";
import { PerformanceSpeed, SupportedAspectRatio } from '../types';

export const MODEL_NAME = 'gemini-3.1-flash-image';

export type { SupportedAspectRatio };

function getGenAIClient(): GoogleGenAI {
  const apiKey = (typeof process !== 'undefined' && (process.env?.API_KEY || process.env?.GEMINI_API_KEY)) ||
                 (window as any).process?.env?.API_KEY ||
                 (window as any).process?.env?.GEMINI_API_KEY;
  return new GoogleGenAI({ apiKey });
}

export async function generateEmptyScene(
  description: string,
  speed: PerformanceSpeed,
  reference?: { source: string; viewpoint: string }
) {
  const imageSize = { turbo: '1K', studio: '2K', ultra: '4K' }[speed];
  const plateInstructions = `Show a broad, clear section of level ground across the lower half of the frame with enough room for a chair or dining set. Use a natural camera height, straight verticals and realistic, soft light. Keep the central area empty. The scene must contain no furniture, people, product shadows, lettering or placeholders.`;
  const contents = reference
    ? { parts: [
      { inlineData: {
        data: reference.source.split(',')[1],
        mimeType: reference.source.slice(5, reference.source.indexOf(';')),
      } },
      { text: `Create an empty background photograph of this exact place from a slightly different camera position. Camera direction: ${reference.viewpoint}. Keep the same architecture, terrace, floor materials, plants, landmarks, weather and time of day. Preserve recognizable details and their positions. Move the camera only slightly, with modest perspective change and similar framing. ${plateInstructions}` },
    ] }
    : `Generate one photorealistic, empty background plate for furniture catalogue photography.
Environment: ${description}. ${plateInstructions}`;
  try {
    const response = await getGenAIClient().models.generateContent({
      model: MODEL_NAME,
      contents,
      config: { imageConfig: { aspectRatio: '4:3', imageSize } },
    });
    const image = response.candidates?.[0]?.content?.parts?.find(part => part.inlineData?.data)?.inlineData;
    if (!image) throw new Error('No background was returned. Try generating the scene again.');
    return `data:${image.mimeType || 'image/png'};base64,${image.data}`;
  } catch (error: any) {
    if (error.message?.includes('Requested entity was not found') || error.status === 401 || error.status === 403) {
      throw new Error('API_KEY_EXPIRED');
    }
    throw error;
  }
}

export async function generateSeoKeywords(imageContent: string, prompt: string): Promise<string> {
  const ai = getGenAIClient();
  
  const systemInstruction = `You are an SEO Marketing Expert specialized in product photography.
  Your task is to identify the main subject of an image and pair it with the context of a new background environment.
  
  RULES:
  1. Generate exactly 10 descriptive words or short phrases.
  2. Join them with hyphens (kebab-case).
  3. FOCUS on the subject first, then the setting, then the mood.
  4. Ensure it's optimized for search (e.g. "modern-picnic-table-oak-wood-sunny-park-outdoor-lifestyle-high-res-furniture").
  5. RETURN ONLY the kebab-case string. No preamble or explanation.`;

  try {
    const result = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: [
        {
          inlineData: {
            data: imageContent.split(',')[1],
            mimeType: imageContent.slice(5, imageContent.indexOf(';'))
          }
        },
        `MAIN SUBJECT: Identify the object/person in this image.
         NEW CONTEXT: "${prompt}".
         TASK: Combine the Subject and Context into 10 SEO-optimized keywords.`
      ],
      config: {
        systemInstruction,
      }
    });
    
    // Clean up response if it has spaces or extra punctuation
    const text = result.text || '';
    return text.trim()
      .replace(/\s+/g, '-')
      .replace(/[^\w-]/g, '')
      .toLowerCase()
      .split('-')
      .slice(0, 10)
      .join('-');
  } catch (error) {
    console.error("SEO keyword generation failed:", error);
    return ""; // Fallback
  }
}

export async function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = (error) => reject(error);
  });
}

export function getClosestAspectRatio(width: number, height: number): SupportedAspectRatio {
  const ratio = width / height;
  const supported = {
    "1:1": 1,
    "3:4": 3/4,
    "4:3": 4/3,
    "9:16": 9/16,
    "16:9": 16/9
  };
  
  let closest: SupportedAspectRatio = "1:1";
  let minDiff = Infinity;
  
  for (const [key, value] of Object.entries(supported)) {
    const diff = Math.abs(ratio - value);
    if (diff < minDiff) {
      minDiff = diff;
      closest = key as SupportedAspectRatio;
    }
  }
  
  return closest;
}
