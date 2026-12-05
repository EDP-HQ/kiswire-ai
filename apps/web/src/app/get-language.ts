import { cookies } from 'next/headers';
import { languageCookie, type Language } from './language';

export function getLanguage(): Language {
  return cookies().get(languageCookie)?.value === 'ms' ? 'ms' : 'en';
}
