import type { PaymentMethod, TaskCategory } from './types';
import heroBannerImg from '../assets/images/taskwinner_hero_banner_1798489865400.jpg';
import categoryAppImg from '../assets/images/task_category_app_1798489864951.jpg';
import categorySocialImg from '../assets/images/task_category_social_1798489866502.jpg';
import categorySurveyImg from '../assets/images/task_category_survey_1798489866500.jpg';

const BASE = import.meta.env.BASE_URL || './';

export const BRAND_LOGO_IMAGE = `${BASE}assets/aistudio/WhatsApp_Image_2026-12-29_at_3.47.49_AM_5d1b6f25.jpeg`;

export const HERO_BANNER_IMAGE = heroBannerImg;

export const CATEGORY_IMAGES: Record<TaskCategory, string> = {
  app_test: categoryAppImg,
  social: categorySocialImg,
  survey: categorySurveyImg,
  website: categoryAppImg,
  other: categorySurveyImg,
};

export const PAYMENT_METHOD_LOGOS: Record<PaymentMethod, string> = {
  binance: `${BASE}assets/aistudio/WhatsApp_Image_2026-12-29_at_3.26.21_AM_0f239a37.jpeg`,
  nagad: `${BASE}assets/aistudio/image_3c548380.png`,
  bkash: `${BASE}assets/aistudio/image_a200e5ca.png`,
};
