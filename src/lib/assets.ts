import type { PaymentMethod, TaskCategory } from './types';

export const BRAND_LOGO_IMAGE = '/assets/aistudio/WhatsApp_Image_2026-12-29_at_3.47.49_AM_5d1b6f25.jpeg';

export const HERO_BANNER_IMAGE = '/src/assets/images/taskwinner_hero_banner_1798489865400.jpg';

export const CATEGORY_IMAGES: Record<TaskCategory, string> = {
  app_test: '/src/assets/images/task_category_app_1798489864951.jpg',
  social: '/src/assets/images/task_category_social_1798489866502.jpg',
  survey: '/src/assets/images/task_category_survey_1798489866500.jpg',
  website: '/src/assets/images/task_category_app_1798489864951.jpg',
  other: '/src/assets/images/task_category_survey_1798489866500.jpg',
};

export const PAYMENT_METHOD_LOGOS: Record<PaymentMethod, string> = {
  binance: '/assets/aistudio/WhatsApp_Image_2026-12-29_at_3.26.21_AM_0f239a37.jpeg',
  nagad: '/assets/aistudio/image_3c548380.png',
  bkash: '/assets/aistudio/image_a200e5ca.png',
};
