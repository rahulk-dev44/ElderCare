import React, { createContext, useContext, useEffect, useState } from 'react';

const translations = {
  'Language': ['भाषा', 'ಭಾಷೆ'],
  'Night mode': ['रात्रि मोड', 'ರಾತ್ರಿ ಮೋಡ್'],
  'Sign out': ['साइन आउट', 'ಸೈನ್ ಔಟ್'],
  'Welcome back': ['फिर से स्वागत है', 'ಮತ್ತೆ ಸ್ವಾಗತ'],
  'Sign in to your care home workspace.': ['अपने देखभाल केंद्र के कार्यक्षेत्र में साइन इन करें।', 'ನಿಮ್ಮ ಆರೈಕೆ ಕೇಂದ್ರದ ಕಾರ್ಯಕ್ಷೇತ್ರಕ್ಕೆ ಸೈನ್ ಇನ್ ಮಾಡಿ.'],
  'Email': ['ईमेल', 'ಇಮೇಲ್'],
  'Password': ['पासवर्ड', 'ಪಾಸ್‌ವರ್ಡ್'],
  'Sign in': ['साइन इन', 'ಸೈನ್ ಇನ್'],
  'Signing in…': ['साइन इन हो रहा है…', 'ಸೈನ್ ಇನ್ ಆಗುತ್ತಿದೆ…'],
  'Explore the demo': ['डेमो देखें', 'ಡೆಮೊ ನೋಡಿ'],
  'Sample records shared across all three roles.': ['तीनों भूमिकाओं में समान नमूना रिकॉर्ड हैं।', 'ಮೂರೂ ಪಾತ್ರಗಳು ಒಂದೇ ಮಾದರಿ ದಾಖಲೆಗಳನ್ನು ಬಳಸುತ್ತವೆ.'],
  'Preview role': ['भूमिका का पूर्वावलोकन', 'ಪಾತ್ರದ ಮುನ್ನೋಟ'],
  'Manager': ['प्रबंधक', 'ವ್ಯವಸ್ಥಾಪಕ'],
  'Doctor': ['डॉक्टर', 'ವೈದ್ಯ'],
  'Caregiver': ['देखभालकर्ता', 'ಆರೈಕೆದಾರ'],
  'Manager reports': ['प्रबंधक रिपोर्ट', 'ವ್ಯವಸ್ಥಾಪಕರ ವರದಿಗಳು'],
  'Overview': ['अवलोकन', 'ಅವಲೋಕನ'],
  'Staff': ['कर्मचारी', 'ಸಿಬ್ಬಂದಿ'],
  'Inventory': ['दवा भंडार', 'ಔಷಧ ದಾಸ್ತಾನು'],
  'Residents': ['निवासी', 'ನಿವಾಸಿಗಳು'],
  'Today’s doses': ['आज की खुराकें', 'ಇಂದಿನ ಡೋಸ್‌ಗಳು'],
  'Overdue': ['समय बीत गया', 'ಸಮಯ ಮೀರಿದೆ'],
  'Due now': ['अभी देय', 'ಈಗ ನೀಡಬೇಕಿದೆ'],
  'Upcoming': ['आगामी', 'ಮುಂಬರುವ'],
  'Recorded': ['दर्ज की गईं', 'ದಾಖಲಿಸಿದವು'],
  'All': ['सभी', 'ಎಲ್ಲಾ'],
  'Pending': ['लंबित', 'ಬಾಕಿ'],
  'Given': ['दी गई', 'ನೀಡಲಾಗಿದೆ'],
  'Missed': ['छूट गई', 'ತಪ್ಪಿಹೋಗಿದೆ'],
  'Mark as given': ['दी गई के रूप में दर्ज करें', 'ನೀಡಲಾಗಿದೆ ಎಂದು ದಾಖಲಿಸಿ'],
  'Not given': ['नहीं दी गई', 'ನೀಡಿಲ್ಲ'],
  'Cancel': ['रद्द करें', 'ರದ್ದುಮಾಡಿ'],
  'Confirm': ['पुष्टि करें', 'ದೃಢೀಕರಿಸಿ'],
  'Save': ['सहेजें', 'ಉಳಿಸಿ'],
  'Search residents': ['निवासी खोजें', 'ನಿವಾಸಿಗಳನ್ನು ಹುಡುಕಿ'],
  'Resident information': ['निवासी की जानकारी', 'ನಿವಾಸಿಯ ಮಾಹಿತಿ'],
  'Allergies': ['एलर्जी', 'ಅಲರ್ಜಿಗಳು'],
  'Current prescriptions': ['वर्तमान नुस्खे', 'ಪ್ರಸ್ತುತ ಔಷಧ ಚೀಟಿಗಳು'],
  'Prescriptions': ['नुस्खे', 'ಔಷಧ ಚೀಟಿಗಳು'],
  'Health reports': ['स्वास्थ्य रिपोर्ट', 'ಆರೋಗ್ಯ ವರದಿಗಳು'],
  'Missed doses': ['छूटी हुई खुराकें', 'ತಪ್ಪಿದ ಡೋಸ್‌ಗಳು'],
  'Resident reports': ['निवासी रिपोर्ट', 'ನಿವಾಸಿಗಳ ವರದಿಗಳು'],
  'Doctor workspace': ['डॉक्टर का कार्यक्षेत्र', 'ವೈದ್ಯರ ಕಾರ್ಯಕ್ಷೇತ್ರ'],
  'Restock': ['स्टॉक बढ़ाएँ', 'ದಾಸ್ತಾನು ಹೆಚ್ಚಿಸಿ'],
  'Needs attention': ['ध्यान देने की ज़रूरत', 'ಗಮನ ಅಗತ್ಯ'],
  'Confirm dose given': ['खुराक दिए जाने की पुष्टि करें', 'ಡೋಸ್ ನೀಡಿರುವುದನ್ನು ದೃಢೀಕರಿಸಿ'],
  'Record a missed dose': ['छूटी हुई खुराक दर्ज करें', 'ತಪ್ಪಿದ ಡೋಸ್ ದಾಖಲಿಸಿ'],
  'Reason': ['कारण', 'ಕಾರಣ'],
  'No matching doses today.': ['आज कोई मिलती-जुलती खुराक नहीं है।', 'ಇಂದು ಹೊಂದಿಕೆಯಾಗುವ ಡೋಸ್‌ಗಳಿಲ್ಲ.'],
  'Dose saved as given.': ['खुराक दी गई के रूप में दर्ज हुई।', 'ಡೋಸ್ ನೀಡಲಾಗಿದೆ ಎಂದು ದಾಖಲಿಸಲಾಗಿದೆ.'],
  'Dose saved as not given.': ['खुराक नहीं दी गई के रूप में दर्ज हुई।', 'ಡೋಸ್ ನೀಡಿಲ್ಲ ಎಂದು ದಾಖಲಿಸಲಾಗಿದೆ.'],
};

const Language = createContext(null);
export const useLanguage = () => useContext(Language);

export function LanguageProvider({ children }) {
  const [language, setLanguage] = useState(() => {
    try {
      const saved = localStorage.getItem('medicare-language');
      return ['hi', 'kn'].includes(saved) ? saved : 'en';
    } catch { return 'en'; }
  });
  useEffect(() => {
    document.documentElement.lang = language;
    try { localStorage.setItem('medicare-language', language); } catch {}
  }, [language]);
  const t = text => translations[text]?.[['hi', 'kn'].indexOf(language)] ?? text;
  return <Language.Provider value={{ language, setLanguage, t }}>{children}</Language.Provider>;
}

export function LanguageSelect() {
  const { language, setLanguage, t } = useLanguage();
  return <label className="language-select">{t('Language')}
    <select value={language} onChange={event => setLanguage(event.target.value)}>
      <option value="en" lang="en">English</option>
      <option value="hi" lang="hi">हिन्दी</option>
      <option value="kn" lang="kn">ಕನ್ನಡ</option>
    </select>
  </label>;
}
