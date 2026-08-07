import { NextResponse } from 'next/server';

async function generateOrthographicSpriteSheet(prompt: string): Promise<{
  sheetUrl: string;
  description: string;
}> {
  const apiKey = process.env.OPENROUTER_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('OPENROUTER_API_KEY is not set in apps/web/.env');
  }

  const model = process.env.OPENROUTER_IMAGE_MODEL || 'google/gemini-3.1-flash-image';

  const promptText = `An orthographic 3D modeling blueprint sprite sheet of ${prompt}.
Format: Single 16:9 horizontal image containing 3 distinct orthographic views from left to right on solid plain white background (#FFFFFF):

1. Left (0-33%): FRONT ELEVATION VIEW (facing directly forward)
2. Middle (33-66%): RIGHT SIDE PROFILE VIEW (facing 90-degrees right)
3. Right (66-100%): 90-DEGREE DIRECT OVERHEAD PLAN VIEW (viewed 100% vertically straight down from sky)

STRICT MANDATORY RULES FOR GENERATION:
- Maintain EXACT SAME IDLE POSE, COLORS, AND APPAREL across all 3 views.
- DO NOT ADD UNREQUESTED WEAPONS, ITEMS, OR EXTRA HELD OBJECTS unless explicitly specified in prompt.
- Leave generous clear white margins around each view (ZERO clipping of edges).
- ABSOLUTELY NO TEXT, NO LABELS, NO CAPTIONS, NO GRID LINES, NO BORDERS.
- Clean 16-bit retro pixel art game sprite asset style.`;

  const chatRes = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'http://localhost:3000',
      'X-Title': 'Voxel Lab',
    },
    body: JSON.stringify({
      model,
      modalities: ['image', 'text'],
      messages: [
        {
          role: 'user',
          content: promptText,
        },
      ],
    }),
  });

  if (!chatRes.ok) {
    const errText = await chatRes.text();
    throw new Error(`OpenRouter API failed (${chatRes.status}): ${errText}`);
  }

  const chatData = await chatRes.json();
  const message = chatData.choices?.[0]?.message;
  let imageUrl = '';

  if (message?.images && Array.isArray(message.images) && message.images.length > 0) {
    imageUrl = message.images[0]?.image_url?.url || message.images[0]?.url || '';
  }

  if (!imageUrl && message?.content) {
    const contentText = typeof message.content === 'string' ? message.content : JSON.stringify(message.content);
    const dataUriMatch = contentText.match(/data:image\/[a-zA-Z]+;base64,[^\s"'\)]+/);
    if (dataUriMatch) {
      imageUrl = dataUriMatch[0];
    } else {
      const httpUrlMatch = contentText.match(/https?:\/\/[^\s"'\)]+\.(png|jpg|jpeg|webp)/i);
      if (httpUrlMatch) {
        imageUrl = httpUrlMatch[0];
      }
    }
  }

  if (!imageUrl) {
    throw new Error(`google/gemini-3.1-flash-image did not return a valid image output.`);
  }

  return {
    sheetUrl: imageUrl,
    description: prompt,
  };
}

export async function POST(request: Request) {
  try {
    const { prompt } = await request.json();
    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      return NextResponse.json({ error: 'Prompt is required' }, { status: 400 });
    }

    const result = await generateOrthographicSpriteSheet(prompt);
    return NextResponse.json({
      sheetUrl: result.sheetUrl,
      description: result.description,
      gridSize: 64,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
