import { GoogleGenAI, Type } from "@google/genai";
import { Song } from "../types";

// Initialize the Gemini AI client
const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

export const generatePlaylist = async (mood: string): Promise<Song[]> => {
  try {
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: `Generate a "Spotify Wrapped" style top 5 song list for a user with the vibe/mood: "${mood}". 
      The list should feel like a receipt or a yearly summary.
      Also provide a simple musical key for each song.`,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              artist: { type: Type.STRING },
              key: { type: Type.STRING, description: "Musical key, e.g., C Major" },
              notes: { type: Type.STRING, description: "Optional short string of notes" }
            },
            required: ["title", "artist"]
          }
        }
      }
    });

    if (response.text) {
      return JSON.parse(response.text) as Song[];
    }
    return [];
  } catch (error) {
    console.error("Failed to generate playlist:", error);
    throw error;
  }
};
