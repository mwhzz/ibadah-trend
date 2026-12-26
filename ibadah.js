// পয়েন্টের তালিকা। পয়েন্ট বদলাতে বা নতুন ইবাদত যোগ করতে শুধু এই ফাইল বদলান।
//   points  : প্রতিবারে কত পয়েন্ট
//   max     : এক দিনে সর্বোচ্চ কতবার
//   yearly  : true হলে বছরে একবারই যোগ করা যাবে
//   levels  : একেক ধাপে একেক পয়েন্ট (নামাজে একা বা জামাতে)
//   goal    : এতবার পূর্ণ হলে পয়েন্ট, দিনে একবার (যিকির)
//   group   : 'salah' নামাজের ঘরে, 'zikr' যিকিরের ঘরে বসে
// আগে জমা হওয়া পয়েন্ট বদলায় না; নতুন হিসাব নতুন এন্ট্রি থেকে শুরু হয়।
// নামাজের দুই ধাপ; count 1 মানে একা, 2 মানে জামাতে
const SALAH = [{ name: 'একা', points: 1 }, { name: 'জামাতে', points: 2 }];

export const IBADAH = [
  { key: 'fajr', name: 'ফজর', levels: SALAH, max: 2, group: 'salah' },
  { key: 'zuhr', name: 'যোহর', levels: SALAH, max: 2, group: 'salah' },
  { key: 'asr', name: 'আসর', levels: SALAH, max: 2, group: 'salah' },
  { key: 'maghrib', name: 'মাগরিব', levels: SALAH, max: 2, group: 'salah' },
  { key: 'isha', name: 'এশা', levels: SALAH, max: 2, group: 'salah' },
  { key: 'tahajjud', name: 'তাহাজ্জুদ', note: 'রাতের শেষ ভাগের নামাজ', points: 5, max: 1 },
  { key: 'roja', name: 'রোজা', note: 'ফরজ বা নফল, দিনে একবার', points: 2, max: 1 },
  { key: 'dan', name: 'দান', note: 'পরিমাণ লিখতে হবে না', points: 1, max: 1 },
  { key: 'sotkaj', name: 'সৎ কাজ', note: 'দিনে পাঁচটি পর্যন্ত', points: 1, max: 5 },
  { key: 'subhanallah', name: 'সুবহানাল্লাহ', goal: 33, points: 1, max: 9999, group: 'zikr' },
  { key: 'alhamdulillah', name: 'আলহামদুলিল্লাহ', goal: 33, points: 1, max: 9999, group: 'zikr' },
  { key: 'allahuakbar', name: 'আল্লাহু আকবার', goal: 34, points: 1, max: 9999, group: 'zikr' },
  { key: 'istighfar', name: 'আস্তাগফিরুল্লাহ', goal: 100, points: 1, max: 9999, group: 'zikr' },
  { key: 'durud', name: 'দরুদ শরিফ', goal: 100, points: 1, max: 9999, group: 'zikr' },
  { key: 'hajj', name: 'হজ', note: 'বছরে একবার', points: 100, max: 1, yearly: true },
];

// আজসহ কত দিন পেছনের হিসাব লেখা যাবে
export const BACKFILL_DAYS = 7;

// সাপ্তাহিক চ্যালেঞ্জ। প্রতি শনিবার তালিকার পরেরটা আসে, শেষ হলে আবার প্রথম থেকে।
//   keys : দিনে এই সবগুলো আদায় হলে একটি দিন গোনা হবে
//   days : সপ্তাহে কত দিন করতে হবে (সর্বোচ্চ ৭)
export const CHALLENGES = [
  { title: 'পাঁচ দিন পাঁচ ওয়াক্ত নামাজ', keys: ['fajr', 'zuhr', 'asr', 'maghrib', 'isha'], days: 5 },
  { title: 'তিন রাত তাহাজ্জুদ', keys: ['tahajjud'], days: 3 },
  { title: 'সাত দিনই ফজর', keys: ['fajr'], days: 7 },
  { title: 'পাঁচ দিন অন্তত একটি সৎ কাজ', keys: ['sotkaj'], days: 5 },
  { title: 'দুই দিন রোজা', keys: ['roja'], days: 2 },
  { title: 'চার দিন দান', keys: ['dan'], days: 4 },
];
