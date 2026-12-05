import { cookies } from 'next/headers';
import { isLanguage, languageCookie, type Language } from './language';

export function getLanguage(): Language {
  const preference = cookies().get(languageCookie)?.value;
  return isLanguage(preference) ? preference : 'en';
}
