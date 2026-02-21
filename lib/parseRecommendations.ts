export type RecCard = { id: string; name: string; price?: string; tags?: string[]; description?: string };

/** Returns the message content without the RECOMMENDATIONS block (for display in the bubble). */
export function contentWithoutRecommendations(text: string): string {
  const marker = "RECOMMENDATIONS:";
  const idx = text.indexOf(marker);
  if (idx === -1) return text;
  return text.slice(0, idx).trim();
}

export function extractRecommendations(text: string): RecCard[] {
  const marker = "RECOMMENDATIONS:";
  const idx = text.indexOf(marker);
  if (idx === -1) return [];

  const block = text.slice(idx + marker.length).trim();
  const lines = block.split("\n").map((l) => l.trim());

  const cards: RecCard[] = [];
  let current: Partial<RecCard> | null = null;

  const flushCurrent = () => {
    if (current?.name) {
      cards.push({
        id: current.name,
        name: current.name,
        price: current.price,
        tags: current.tags,
        description: current.description
      });
      current = null;
    }
  };

  for (const line of lines) {
    // "- Name: Dish" or "Name: Dish"
    const nameMatch = line.match(/^[-]?\s*Name:\s*(.+)$/i) ?? line.match(/^\*\*(.+?)\*\*[\s:]*(.*)$/);
    if (nameMatch) {
      flushCurrent();
      const name = (nameMatch[1] ?? "").trim();
      const rest = (nameMatch[2] ?? "").trim();
      current = { name };
      // Same line may have "Price: X, Tags: A, B, Description: Y"
      if (rest) {
        const priceM = rest.match(/Price:\s*([^,]+)/i);
        const tagsM = rest.match(/Tags:\s*([^,]+(?:\s*,[^,]+)*)/i);
        const descM = rest.match(/Description:\s*(.+)/i);
        if (priceM) current.price = priceM[1].trim();
        if (tagsM) current.tags = tagsM[1].split(",").map((x) => x.trim()).filter(Boolean);
        if (descM) current.description = descM[1].trim();
      }
      continue;
    }
    if (!current) continue;
    if (line.startsWith("Price:")) current.price = line.replace(/^Price:\s*/i, "").trim();
    else if (line.startsWith("Tags:")) {
      const raw = line.replace(/^Tags:\s*/i, "").trim();
      current.tags = raw ? raw.split(",").map((x) => x.trim()).filter(Boolean) : [];
    } else if (line.startsWith("Description:")) current.description = line.replace(/^Description:\s*/i, "").trim();
  }
  flushCurrent();

  // Fallback: lines like "JiaoziVerde: Price: 4,50, Tags: A, B, Description: C" (name before first "Price:")
  if (cards.length === 0 && block.includes("Price:")) {
    const parts = block.split(/\s+Price:\s+/i);
    for (let i = 1; i < parts.length; i++) {
      const namePart = parts[i - 1].trim();
      const name = namePart.split(/[\n,]/).pop()?.replace(/^\*\*|\*\*:?\s*|:\s*$/g, "").trim() ?? "";
      const rest = "Price: " + parts[i];
      const priceM = rest.match(/Price:\s*([^,]+)/i);
      const tagsM = rest.match(/Tags:\s*([^,]+(?:\s*,[^,]+)*?)(?=\s*Description:|\s*$)/i);
      const descM = rest.match(/Description:\s*(.+?)(?=\s*Price:|\s*$)/is);
      if (name && name.length < 80) {
        cards.push({
          id: name,
          name,
          price: priceM?.[1].trim(),
          tags: tagsM ? tagsM[1].split(",").map((x) => x.trim()).filter(Boolean) : undefined,
          description: descM?.[1].trim()
        });
      }
    }
  }

  return cards.slice(0, 10);
}
