// একটি আমলের পয়েন্ট। সার্ভার, ব্রাউজার আর ডেমো একই নিয়ম ব্যবহার করে।
//   levels : count হলো ধাপের ক্রম (নামাজ: ১ একা, ২ জামাতে)
//   goal   : লক্ষ্য পূর্ণ হলে একবার পয়েন্ট (যিকির)
export const pointsFor = (item, count) => {
  if (!count) return 0;
  if (item.levels) return item.levels[count - 1].points;
  if (item.goal) return count >= item.goal ? item.points : 0;
  return count * item.points;
};
