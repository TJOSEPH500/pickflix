import OpenAI from "openai";

const openai = new OpenAI({
  apiKey: "YOUR_API_KEY_HERE",
  dangerouslyAllowBrowser: true
});

export const interpretGenreMood = async (genrePrompt, moodPrompt) => {
  const messages = [
    {
      role: "user",
      content: `
A user wants to watch a movie or TV show with:
- Genre: "${genrePrompt}"
- Mood: "${moodPrompt}"

Return the most accurate TMDb genre ID that matches this intent.
Also return 3–5 keywords to help filter matching horror/thriller/scary content — NO unrelated genres like anime, kids, comedy, or cartoons.

Respond ONLY in JSON format like:
{ "genre_id": 27, "keywords": ["haunted", "ghost", "murder", "killer", "dark"] }
`.trim()
    }
  ];

  const response = await openai.chat.completions.create({
    model: "gpt-3.5-turbo",
    messages,
    temperature: 0.4
  });

  try {
    return JSON.parse(response.choices[0].message.content);
  } catch (e) {
    console.error("GPT returned invalid JSON:", e);
    return { genre_id: null, keywords: [] };
  }
};
