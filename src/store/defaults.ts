import type {Category, LauncherState, Settings} from '../types';
import {nowPlayingWidget} from '../widgetTemplates/nowPlaying';

export const STATE_VERSION = 3;

export const defaultSettings: Settings = {
  theme: 'system',
  accent: 'wallpaper',
  glass: true,
  blurWallpaper: true,
  font: 'system',
  iconShape: 'squircle',
  iconPack: '',
  iconSize: 54,
  showLabels: true,
  homeColumns: 4,
  homeRows: 2,
  dockCount: 5,
  drawerColumns: 4,
  clockStyle: 'big',
  clock24h: true,
  showSeconds: false,
  showGreeting: true,
  showBattery: true,
  showAlarm: true,
  showDate: true,
  showCalendar: true,
  weather: {enabled: false, city: '', lat: null, lon: null, unit: 'c'},
  drawerSort: 'az',
  showSuggestions: true,
  smartCategories: true,
  hiddenLock: true,
  badges: 'dot',
  menuNotifications: true,
  gestures: {
    doubleTap: {type: 'lock'},
    swipeDown: {type: 'notifications'},
    swipeLeft: {type: 'panel'},
    swipeRight: {type: 'search'},
  },
  searchContacts: false,
  webEngine: 'google',
  bridge: {enabled: false, token: ''},
  updates: {autoCheck: true, lastCheck: 0, notified: 0, lastRunBuild: 0},
  onboarded: false,
};

const c = (
  id: string,
  name: string,
  emoji: string,
  color: string,
  keywords: string[],
  sys: string[] = [],
): Category => ({id, name, emoji, color, keywords, sys});

/** Starting categories. Everything here can be renamed, edited or deleted. */
export const defaultCategories: Category[] = [
  c('social', 'Social', '💬', '#4f8cff', [
    'whatsapp', 'telegram', 'instagram', 'facebook', 'messenger', 'snapchat', 'tiktok',
    'twitter', 'threads', 'discord', 'reddit', 'linkedin', 'signal', 'viber', 'pinterest',
    'tumblr', 'bereal', 'wechat', 'imo', 'botim', 'messages', 'messaging', 'mms',
  ], ['social']),
  c('shopping', 'Shopping', '🛍️', '#ff6fa8', [
    'amazon', 'shein', 'temu', 'aliexpress', 'alibaba', 'ebay', 'noon', 'zara', 'ikea',
    'etsy', 'wish', 'walmart', 'shop', 'shopping', 'mall', 'souq', 'jumia', 'nike',
    'adidas', 'asos', 'namshi', 'ounass', 'sephora', 'hm', 'bershka', 'pullandbear',
    'carrefour', 'spinneys', 'vinted', 'depop', 'olx', 'dubizzle', 'marketplace',
  ]),
  c('food', 'Food & Delivery', '🍔', '#ff8a3d', [
    'talabat', 'toters', 'ubereats', 'doordash', 'deliveroo', 'zomato', 'mcdonalds', 'kfc',
    'starbucks', 'pizza', 'food', 'eats', 'burger', 'glovo', 'grubhub', 'instacart',
    'careemfood', 'restaurant', 'recipe', 'cookpad', 'dominos', 'kitchen',
  ]),
  c('finance', 'Finance', '💳', '#2fbf71', [
    'bank', 'banking', 'pay', 'wallet', 'paypal', 'revolut', 'wise', 'binance', 'crypto',
    'coinbase', 'whish', 'omt', 'cash', 'money', 'invest', 'trading', 'stocks', 'visa',
    'mastercard', 'finance', 'budget', 'expense', 'bob', 'bankmed', 'blom', 'byblos',
  ]),
  c('games', 'Games', '🎮', '#a46bff', ['game', 'puzzle', 'chess', 'pubg', 'roblox', 'minecraft', 'clash'], ['game']),
  c('music', 'Music & Audio', '🎵', '#1ed760', [
    'spotify', 'anghami', 'soundcloud', 'deezer', 'music', 'podcast', 'podcasts', 'audible',
    'shazam', 'tidal', 'radio', 'audiobook',
  ], ['audio']),
  c('video', 'Video & TV', '🎬', '#ff4d4d', [
    'youtube', 'netflix', 'shahid', 'osn', 'disney', 'primevideo', 'hbo', 'vlc', 'mxtech',
    'twitch', 'tv', 'video', 'videos', 'movies', 'stream', 'crunchyroll', 'starzplay',
  ], ['video']),
  c('photos', 'Photo & Camera', '📷', '#ffc23d', [
    'camera', 'gallery', 'photos', 'photo', 'lightroom', 'snapseed', 'picsart', 'vsco',
    'capcut', 'inshot', 'canva', 'editor', 'screenshot',
  ], ['image']),
  c('travel', 'Maps & Travel', '🗺️', '#20c7b5', [
    'maps', 'waze', 'uber', 'careem', 'bolt', 'airbnb', 'booking', 'expedia', 'skyscanner',
    'tripadvisor', 'flight', 'flights', 'airline', 'airways', 'mea', 'emirates', 'qatar',
    'taxi', 'transit', 'navigation', 'gps', 'hotel',
  ], ['maps']),
  c('work', 'Work & Productivity', '📋', '#5b8def', [
    'docs', 'sheets', 'slides', 'drive', 'office', 'word', 'excel', 'powerpoint', 'notion',
    'todo', 'tasks', 'calendar', 'gmail', 'outlook', 'mail', 'email', 'keep', 'evernote',
    'trello', 'slack', 'teams', 'zoom', 'meet', 'scanner', 'pdf', 'acrobat', 'claude',
    'chatgpt', 'gemini', 'copilot', 'notes', 'onedrive', 'dropbox',
  ], ['productivity']),
  c('news', 'News & Reading', '📰', '#9aa4b2', [
    'news', 'bbc', 'cnn', 'aljazeera', 'reuters', 'medium', 'kindle', 'books', 'reader',
    'magazine', 'wattpad', 'quran',
  ], ['news']),
  c('health', 'Health & Fitness', '💪', '#ff5c8a', [
    'fit', 'fitness', 'health', 'workout', 'steps', 'sleep', 'calm', 'headspace', 'strava',
    'myfitnesspal', 'gym', 'yoga', 'run', 'running', 'diet', 'water', 'period',
  ]),
  c('learn', 'Education', '📚', '#ffb020', [
    'duolingo', 'khan', 'coursera', 'udemy', 'quizlet', 'edu', 'learn', 'school',
    'classroom', 'study', 'dictionary', 'translate', 'language', 'brainly', 'photomath',
  ]),
  c('tools', 'Tools', '🧰', '#8899aa', [
    'calculator', 'clock', 'files', 'file', 'settings', 'chrome', 'browser', 'firefox',
    'brave', 'opera', 'vpn', 'cleaner', 'flashlight', 'compass', 'recorder', 'weather',
    'contacts', 'dialer', 'phone', 'keyboard', 'launcher', 'termux', 'authenticator',
    'backup', 'wifi', 'bluetooth', 'remote', 'qr', 'barcode',
  ], ['accessibility']),
];

export function createDefaultState(): LauncherState {
  const s = defaultSettings;
  return {
    version: STATE_VERSION,
    settings: JSON.parse(JSON.stringify(s)),
    home: new Array(s.homeColumns * s.homeRows).fill(null),
    dock: new Array(s.dockCount).fill(null),
    folders: {},
    categories: JSON.parse(JSON.stringify(defaultCategories)),
    appCategories: {},
    hidden: [],
    renames: {},
    customIcons: {},
    usage: {},
    widgets: [],
    customWidgets: [nowPlayingWidget()],
    panelOrder: [],
  };
}
