// Settings read from environment variables when the app is built.
export const IS_MOCK = process.env.NEXT_PUBLIC_MOCK === 'true';
export const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';
