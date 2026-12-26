// একটি আমলের পয়েন্ট। সার্ভার, ব্রাউজার আর ডেমো একই নিয়ম ব্যবহার করে।
//   levels : count হলো ধাপের ক্রম (নামাজ: ১ একা, ২ জামাতে, ৩ কাজা)
//   goal   : লক্ষ্য পূর্ণ হলে একবার পয়েন্ট (যিকির)
//   per    : প্রতি এতটায় পয়েন্ট, দিনে সর্বোচ্চ cap (কুরআন, পড়াশোনা)
export const pointsFor = (item, count) => {
  if (!count) return 0;
  if (item.levels) return item.levels[count - 1].points;
  if (item.goal) return count >= item.goal ? item.points : 0;
  if (item.per) return Math.min(item.cap, Math.floor(count / item.per) * item.points);
  return count * item.points;
};

// দিনে সর্বোচ্চ কত পয়েন্ট পাওয়া যায়
export const mostFor = (item) =>
  item.levels ? Math.max(...item.levels.map((l) => l.points)) : pointsFor(item, item.max);
