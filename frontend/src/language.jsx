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
  // ---- current app (added for landing page, caregiver flow, dashboards) ----
  'Log out': ['लॉग आउट', 'ಲಾಗ್ ಔಟ್'],
  'Switch to night mode': ['नाइट मोड चालू करें', 'ರಾತ್ರಿ ಮೋಡ್ ಆನ್ ಮಾಡಿ'],
  'Switch to day mode': ['डे मोड चालू करें', 'ಹಗಲು ಮೋಡ್ ಆನ್ ಮಾಡಿ'],
  'Switch language': ['भाषा बदलें', 'ಭಾಷೆ ಬದಲಿಸಿ'],
  'Today': ['आज', 'ಇಂದು'],
  'Dashboard': ['डैशबोर्ड', 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್'],
  'Alerts': ['अलर्ट', 'ಎಚ್ಚರಿಕೆಗಳು'],
  'Medicines': ['दवाएँ', 'ಔಷಧಿಗಳು'],
  'Home': ['होम', 'ಮುಖಪುಟ'],
  'Prescribe': ['दवा लिखें', 'ಔಷಧಿ ಸೂಚಿಸಿ'],
  'Loading…': ['लोड हो रहा है…', 'ಲೋಡ್ ಆಗುತ್ತಿದೆ…'],
  'Refresh': ['ताज़ा करें', 'ರಿಫ್ರೆಶ್ ಮಾಡಿ'],
  'Sign in to MedCare': ['MedCare में साइन इन करें', 'MedCare ಗೆ ಸೈನ್ ಇನ್ ಮಾಡಿ'],
  'For managers, doctors and caregivers of the home.': ['घर के प्रबंधकों, डॉक्टरों और देखभालकर्ताओं के लिए।', 'ಮನೆಯ ವ್ಯವಸ್ಥಾಪಕರು, ವೈದ್ಯರು ಮತ್ತು ಆರೈಕೆದಾರರಿಗಾಗಿ.'],
  'Your password': ['आपका पासवर्ड', 'ನಿಮ್ಮ ಪಾಸ್‌ವರ್ಡ್'],
  'Dev shortcuts (password: Password@123)': ['डेवलप शॉर्टकट (पासवर्ड: Password@123)', 'ಡೆವ್ ಶಾರ್ಟ್‌ಕಟ್‌ಗಳು (ಪಾಸ್‌ವರ್ಡ್: Password@123)'],
  'Medicine management for old-age homes': ['वृद्धाश्रमों के लिए दवा प्रबंधन', 'ವೃದ್ಧಾಶ್ರಮಗಳಿಗಾಗಿ ಔಷಧಿ ನಿರ್ವಹಣೆ'],
  'Every dose on time. Every resident cared for.': ['हर खुराक समय पर। हर निवासी की देखभाल।', 'ಪ್ರತಿ ಡೋಸ್ ಸಮಯಕ್ಕೆ. ಪ್ರತಿ ನಿವಾಸಿಯ ಆರೈಕೆ.'],
  'MedCare organises the daily medicine round — schedules, caregiver reminders on WhatsApp, stock levels and missed-dose tracking — so nothing depends on memory or paper registers.': ['MedCare दैनिक दवा राउंड को व्यवस्थित करता है — शेड्यूल, WhatsApp पर देखभालकर्ता रिमाइंडर, स्टॉक स्तर और छूटी खुराकों की निगरानी — ताकि कुछ भी याददाश्त या कागज़ी रजिस्टर पर निर्भर न रहे।', 'MedCare ದೈನಂದಿನ ಔಷಧಿ ಸುತ್ತನ್ನು ವ್ಯವಸ್ಥೆಗೊಳಿಸುತ್ತದೆ — ವೇಳಾಪಟ್ಟಿಗಳು, WhatsApp ನಲ್ಲಿ ಆರೈಕೆದಾರರ ಜ್ಞಾಪನೆಗಳು, ದಾಸ್ತಾನು ಮಟ್ಟಗಳು ಮತ್ತು ತಪ್ಪಿದ ಡೋಸ್‌ಗಳ ಪತ್ತೆ — ಯಾವುದೂ ನೆನಪು ಅಥವಾ ಕಾಗದದ ದಾಖಲೆಗಳ ಮೇಲೆ ಅವಲಂಬಿಸದಂತೆ.'],
  'WhatsApp dose reminders to caregivers': ['देखभालकर्ताओं को WhatsApp पर खुराक रिमाइंडर', 'ಆರೈಕೆದಾರರಿಗೆ WhatsApp ಡೋಸ್ ಜ್ಞಾಪನೆಗಳು'],
  'Missed doses flagged automatically': ['छूटी खुराकें स्वयं चिह्नित', 'ತಪ್ಪಿದ ಡೋಸ್‌ಗಳು ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಗುರುತಾಗುತ್ತವೆ'],
  'Low-stock and expiry warnings': ['कम स्टॉक और समाप्ति की चेतावनी', 'ಕಡಿಮೆ ದಾಸ್ತಾನು ಮತ್ತು ಅವಧಿ ಮುಗಿಯುವ ಎಚ್ಚರಿಕೆಗಳು'],
  'See how it helps': ['यह कैसे मदद करता है', 'ಇದು ಹೇಗೆ ಸಹಾಯ ಮಾಡುತ್ತದೆ'],
  'Features': ['विशेषताएँ', 'ವೈಶಿಷ್ಟ್ಯಗಳು'],
  'How it works': ['यह कैसे काम करता है', 'ಇದು ಹೇಗೆ ಕೆಲಸ ಮಾಡುತ್ತದೆ'],
  'Why MedCare': ['MedCare क्यों', 'MedCare ಏಕೆ'],
  'Built for the daily medicine round': ['दैनिक दवा राउंड के लिए बनाया गया', 'ದೈನಂದಿನ ಔಷಧಿ ಸುತ್ತಿಗಾಗಿ ನಿರ್ಮಿಸಲಾಗಿದೆ'],
  'On-time dose rounds': ['समय पर खुराक राउंड', 'ಸಮಯಕ್ಕೆ ಡೋಸ್ ಸುತ್ತುಗಳು'],
  'Every resident’s schedule for the day in one list — mark doses given or not given in seconds, right from the phone.': ['एक सूची में हर निवासी का दिन भर का कार्यक्रम — फोन से ही सेकंडों में खुराक दी गई या नहीं दी गई दर्ज करें।', 'ಒಂದು ಪಟ್ಟಿಯಲ್ಲಿ ಪ್ರತಿ ನಿವಾಸಿಯ ದಿನದ ವೇಳಾಪಟ್ಟಿ — ಫೋನ್‌ನಿಂದಲೇ ಸೆಕೆಂಡುಗಳಲ್ಲಿ ಡೋಸ್ ನೀಡಲಾಗಿದೆ ಅಥವಾ ನೀಡಿಲ್ಲ ಎಂದು ದಾಖಲಿಸಿ.'],
  'WhatsApp reminders': ['WhatsApp रिमाइंडर', 'WhatsApp ಜ್ಞಾಪನೆಗಳು'],
  'When a dose falls due, the assigned caregiver gets a WhatsApp reminder with the medicine, dosage and care notes.': ['जब खुराक का समय होता है, तो नियुक्त देखभालकर्ता को दवा, खुराक और देखभाल नोट्स के साथ WhatsApp रिमाइंडर मिलता है।', 'ಡೋಸ್ ಸಮಯ ಬಂದಾಗ, ನೇಮಕಗೊಂಡ ಆರೈಕೆದಾರರಿಗೆ ಔಷಧಿ, ಡೋಸೇಜ್ ಮತ್ತು ಆರೈಕೆ ಸೂಚನೆಗಳೊಂದಿಗೆ WhatsApp ಜ್ಞಾಪನೆ ಸಿಗುತ್ತದೆ.'],
  'Missed-dose log': ['छूटी खुराक लॉग', 'ತಪ್ಪಿದ ಡೋಸ್ ದಾಖಲೆ'],
  'Anything not given within 30 minutes is flagged automatically, so managers and doctors can follow up the same day.': ['30 मिनट के भीतर न दी गई खुराक स्वतः चिह्नित हो जाती है, ताकि प्रबंधक और डॉक्टर उसी दिन आगे की कार्रवाई कर सकें।', '30 ನಿಮಿಷಗಳೊಳಗೆ ನೀಡದ ಡೋಸ್ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಗುರುತಾಗುತ್ತದೆ, ಇದರಿಂದ ವ್ಯವಸ್ಥಾಪಕರು ಮತ್ತು ವೈದ್ಯರು ಅದೇ ದಿನ ಮುಂದುವರಿಯಬಹುದು.'],
  'Stock & expiry watch': ['स्टॉक और समाप्ति निगरानी', 'ದಾಸ್ತಾನು ಮತ್ತು ಅವಧಿ ಮೇಲ್ವಿಚಾರಣೆ'],
  'Medicine stock is tracked in units. Low stock and near-expiry items surface before they become emergencies.': ['दवा स्टॉक इकाइयों में दर्ज किया जाता है। कम स्टॉक और समाप्ति के करीब दवाएँ आपात स्थिति बनने से पहले सामने आ जाती हैं।', 'ಔಷಧಿ ದಾಸ್ತಾನನ್ನು ಯೂನಿಟ್‌ಗಳಲ್ಲಿ ದಾಖಲಿಸಲಾಗುತ್ತದೆ. ಕಡಿಮೆ ದಾಸ್ತಾನು ಮತ್ತು ಅವಧಿ ಸಮೀಪದ ವಸ್ತುಗಳು ತುರ್ತು ಪರಿಸ್ಥಿತಿಯಾಗುವ ಮೊದಲೇ ಗೋಚರಿಸುತ್ತವೆ.'],
  'One round, three roles, no gaps': ['एक राउंड, तीन भूमिकाएँ, कोई अंतर नहीं', 'ಒಂದು ಸುತ್ತು, ಮೂರು ಪಾತ್ರಗಳು, ಯಾವುದೇ ಅಂತರವಿಲ್ಲ'],
  'Doctor prescribes': ['डॉक्टर दवा लिखता है', 'ವೈದ್ಯರು ಔಷಧಿ ಸೂಚಿಸುತ್ತಾರೆ'],
  'The doctor sets the medicine, dosage and times for each resident.': ['डॉक्टर प्रत्येक निवासी के लिए दवा, खुराक और समय तय करता है।', 'ವೈದ್ಯರು ಪ್ರತಿ ನಿವಾಸಿಗಾಗಿ ಔಷಧಿ, ಡೋಸೇಜ್ ಮತ್ತು ಸಮಯವನ್ನು ನಿಗದಿಪಡಿಸುತ್ತಾರೆ.'],
  'Caregiver confirms': ['देखभालकर्ता पुष्टि करता है', 'ಆರೈಕೆದಾರರು ಖಚಿತಪಡಿಸುತ್ತಾರೆ'],
  'Caregivers see today’s doses, get WhatsApp reminders, and record given / not given.': ['देखभालकर्ता आज की खुराकें देखते हैं, WhatsApp रिमाइंडर पाते हैं, और दी गई / नहीं दी गई दर्ज करते हैं।', 'ಆರೈಕೆದಾರರು ಇಂದಿನ ಡೋಸ್‌ಗಳನ್ನು ನೋಡುತ್ತಾರೆ, WhatsApp ಜ್ಞಾಪನೆ ಪಡೆಯುತ್ತಾರೆ, ಮತ್ತು ನೀಡಲಾಗಿದೆ / ನೀಡಿಲ್ಲ ಎಂದು ದಾಖಲಿಸುತ್ತಾರೆ.'],
  'Manager oversees': ['प्रबंधक देखरेख करता है', 'ವ್ಯವಸ್ಥಾಪಕರು ಮೇಲ್ವಿಚಾರಣೆ ಮಾಡುತ್ತಾರೆ'],
  'The manager watches the day unfold — pending, missed, stock and alert delivery — all in one dashboard.': ['प्रबंधक पूरे दिन की गतिविधि देखता है — लंबित, छूटी, स्टॉक और अलर्ट डिलीवरी — सब एक डैशबोर्ड में।', 'ವ್ಯವಸ್ಥಾಪಕರು ದಿನದ ಚಟುವಟಿಕೆಯನ್ನು ವೀಕ್ಷಿಸುತ್ತಾರೆ — ಬಾಕಿ, ತಪ್ಪಿದ, ದಾಸ್ತಾನು ಮತ್ತು ಎಚ್ಚರಿಕೆ ವಿತರಣೆ — ಎಲ್ಲವೂ ಒಂದು ಡ್ಯಾಶ್‌ಬೋರ್ಡ್‌ನಲ್ಲಿ.'],
  'Less paperwork, more care': ['कम कागज़ी काम, अधिक देखभाल', 'ಕಡಿಮೆ ಕಾಗದದ ಕೆಲಸ, ಹೆಚ್ಚು ಆರೈಕೆ'],
  'Time saved at the desk is time spent with residents': ['डेस्क पर बचा समय निवासियों के साथ बिताया समय है', 'ಮೇಜಿನ ಬಳಿ ಉಳಿಸಿದ ಸಮಯ ನಿವಾಸಿಗಳೊಂದಿಗೆ ಕಳೆದ ಸಮಯ'],
  'Registers, memory and end-of-day reconciliation are where doses get missed. MedCare keeps one shared, always-current record of the round — who was given what, when, and what still needs attention — so staff can spend their time on care, not paperwork.': ['रजिस्टर, याददाश्त और दिन के अंत का मिलान वहीं है जहाँ खुराकें छूट जाती हैं। MedCare राउंड का एक साझा, हमेशा अद्यतित रिकॉर्ड रखता है — किसे क्या दिया गया, कब दिया गया, और किस पर अभी ध्यान देना है — ताकि कर्मचारी कागज़ी काम के बजाय देखभाल पर समय दे सकें।', 'ರಿಜಿಸ್ಟರ್‌ಗಳು, ನೆನಪು ಮತ್ತು ದಿನದ ಕೊನೆಯ ಹೊಂದಾಣಿಕೆಯಲ್ಲಿಯೇ ಡೋಸ್‌ಗಳು ತಪ್ಪುತ್ತವೆ. MedCare ಸುತ್ತಿನ ಒಂದು ಹಂಚಿಕೆಯ, ಯಾವಾಗಲೂ ನವೀಕೃತ ದಾಖಲೆಯನ್ನು ಇಡುತ್ತದೆ — ಯಾರಿಗೆ ಏನು ನೀಡಲಾಯಿತು, ಯಾವಾಗ, ಮತ್ತು ಇನ್ನೇನು ಗಮನ ಬೇಕು — ಇದರಿಂದ ಸಿಬ್ಬಂದಿ ಕಾಗದದ ಕೆಲಸದ ಬದಲು ಆರೈಕೆಯಲ್ಲಿ ಸಮಯ ಕಳೆಯಬಹುದು.'],
  'WhatsApp reminder sent': ['WhatsApp रिमाइंडर भेजा गया', 'WhatsApp ಜ್ಞಾಪನೆ ಕಳುಹಿಸಲಾಗಿದೆ'],
  'To caregiver · just now': ['देखभालकर्ता को · अभी अभी', 'ಆರೈಕೆದಾರರಿಗೆ · ಈಗಷ್ಟೇ'],
  '8:00 AM dose given': ['सुबह 8:00 बजे खुराक दी गई', 'ಬೆಳಿಗ್ಗೆ 8:00 ಕ್ಕೆ ಡೋಸ್ ನೀಡಲಾಗಿದೆ'],
  'A nurse caring for an elderly resident': ['एक वरिष्ठ निवासी की देखभाल करती नर्स', 'ಹಿರಿಯ ನಿವಾಸಿಯನ್ನು ಆರೈಕೆ ಮಾಡುವ ದಾದಿ'],
  'A doctor reviewing medication with an elderly resident': ['एक वरिष्ठ निवासी के साथ दवा की समीक्षा करता डॉक्टर', 'ಹಿರಿಯ ನಿವಾಸಿಯೊಂದಿಗೆ ಔಷಧಿಯನ್ನು ಪರಿಶೀಲಿಸುವ ವೈದ್ಯರು'],
  'Hands clasped together in comfort and care': ['आराम और देखभाल में जुड़े हाथ', 'ಆರೈಕೆ ಮತ್ತು ಸಾಂತ್ವನದಲ್ಲಿ ಜೋಡಿಸಿದ ಕೈಗಳು'],
  'Medicine management for old-age homes.': ['वृद्धाश्रमों के लिए दवा प्रबंधन।', 'ವೃದ್ಧಾಶ್ರಮಗಳಿಗಾಗಿ ಔಷಧಿ ನಿರ್ವಹಣೆ.'],
  '© 2026 MedCare · Photography via Unsplash': ['© 2026 MedCare · तस्वीरें Unsplash से', '© 2026 MedCare · ಛಾಯಾಚಿತ್ರಗಳು Unsplash ಮೂಲಕ'],
  "Today's medicines": ['आज की दवाएँ', 'ಇಂದಿನ ಔಷಧಿಗಳು'],
  'No doses to show.': ['दिखाने के लिए कोई खुराक नहीं।', 'ತೋರಿಸಲು ಯಾವುದೇ ಡೋಸ್‌ಗಳಿಲ್ಲ.'],
  'Given at {time}': ['{time} पर दी गई', '{time} ಕ್ಕೆ ನೀಡಲಾಗಿದೆ'],
  'Note: {note}': ['नोट: {note}', 'ಸೂಚನೆ: {note}'],
  'Due in {minutes} min': ['{minutes} मिनट में देय', '{minutes} ನಿಮಿಷಗಳಲ್ಲಿ ನೀಡಬೇಕು'],
  'Scheduled': ['निर्धारित', 'ನಿಗದಿಯಾಗಿದೆ'],
  '{minutes} min late': ['{minutes} मिनट देर', '{minutes} ನಿಮಿಷ ತಡ'],
  'Why was it not given?': ['यह क्यों नहीं दी गई?', 'ಇದನ್ನು ಏಕೆ ನೀಡಲಿಲ್ಲ?'],
  'Resident refused': ['निवासी ने मना किया', 'ನಿವಾಸಿ ನಿರಾಕರಿಸಿದರು'],
  'Resident asleep': ['निवासी सो रहा था', 'ನಿವಾಸಿ ಮಲಗಿದ್ದರು'],
  'Resident unwell': ['निवासी अस्वस्थ है', 'ನಿವಾಸಿ ಅಸ್ವಸ್ಥರಾಗಿದ್ದಾರೆ'],
  'Medicine unavailable': ['दवा उपलब्ध नहीं', 'ಔಷಧಿ ಲಭ್ಯವಿಲ್ಲ'],
  'Other': ['अन्य', 'ಇತರೆ'],
  'Extra note (optional)': ['अतिरिक्त नोट (वैकल्पिक)', 'ಹೆಚ್ಚುವರಿ ಸೂಚನೆ (ಐಚ್ಛಿಕ)'],
  'Type the reason': ['कारण लिखें', 'ಕಾರಣವನ್ನು ಬರೆಯಿರಿ'],
  'Confirm not given': ['नहीं दी गई की पुष्टि करें', 'ನೀಡಿಲ್ಲ ಎಂದು ಖಚಿತಪಡಿಸಿ'],
  'Please type a reason': ['कृपया कारण लिखें', 'ದಯವಿಟ್ಟು ಕಾರಣವನ್ನು ಬರೆಯಿರಿ'],
  'Given: {medicine} to {resident}': ['दिया गया: {resident} को {medicine}', 'ನೀಡಲಾಗಿದೆ: {resident} ಗೆ {medicine}'],
  'Low stock: only {stock} of {name} left': ['कम स्टॉक: {name} के केवल {stock} बचे हैं', 'ಕಡಿಮೆ ದಾಸ್ತಾನು: {name} ನಲ್ಲಿ ಕೇವಲ {stock} ಉಳಿದಿವೆ'],
  'Recorded as not given: {resident}': ['{resident} के लिए नहीं दी गई दर्ज की गई', '{resident} ಗೆ ನೀಡಿಲ್ಲ ಎಂದು ದಾಖಲಾಗಿದೆ'],
  'Allergy: {allergies}': ['एलर्जी: {allergies}', 'ಅಲರ್ಜಿ: {allergies}'],
  "Today's doses": ['आज की खुराकें', 'ಇಂದಿನ ಡೋಸ್‌ಗಳು'],
  'Total': ['कुल', 'ಒಟ್ಟು'],
  'View the missed-dose log →': ['छूटी खुराक लॉग देखें →', 'ತಪ್ಪಿದ ಡೋಸ್ ದಾಖಲೆ ನೋಡಿ →'],
  'Caregivers': ['देखभालकर्ता', 'ಆರೈಕೆದಾರರು'],
  'Low stock': ['कम स्टॉक', 'ಕಡಿಮೆ ದಾಸ್ತಾನು'],
  'Expiring soon': ['जल्द समाप्त होने वाली', 'ಶೀಘ್ರದಲ್ಲೇ ಅವಧಿ ಮುಗಿಯಲಿದೆ'],
  'WhatsApp alerts': ['WhatsApp अलर्ट', 'WhatsApp ಎಚ್ಚರಿಕೆಗಳು'],
  'Medication reminders sent to opted-in caregivers.': ['चुने गए देखभालकर्ताओं को भेजे गए दवा रिमाइंडर।', 'ಆಯ್ಕೆ ಮಾಡಿಕೊಂಡ ಆರೈಕೆದಾರರಿಗೆ ಕಳುಹಿಸಿದ ಔಷಧಿ ಜ್ಞಾಪನೆಗಳು.'],
  'No WhatsApp alerts yet.': ['अभी कोई WhatsApp अलर्ट नहीं।', 'ಇನ್ನೂ WhatsApp ಎಚ್ಚರಿಕೆಗಳಿಲ್ಲ.'],
  'Queued': ['कतार में', 'ಸರದಿಯಲ್ಲಿದೆ'],
  'Sent': ['भेजा गया', 'ಕಳುಹಿಸಲಾಗಿದೆ'],
  'Delivered': ['पहुँचाया गया', 'ತಲುಪಿಸಲಾಗಿದೆ'],
  'Failed': ['विफल', 'ವಿಫಲವಾಗಿದೆ'],
  'Caregiver:': ['देखभालकर्ता:', 'ಆರೈಕೆದಾರರು:'],
  'Number:': ['नंबर:', 'ಸಂಖ್ಯೆ:'],
  'Attempts: {attempts}': ['प्रयास: {attempts}', 'ಪ್ರಯತ್ನಗಳು: {attempts}'],
  'Search by name': ['नाम से खोजें', 'ಹೆಸರಿನಿಂದ ಹುಡುಕಿ'],
  'No residents yet.': ['अभी कोई निवासी नहीं।', 'ಇನ್ನೂ ನಿವಾಸಿಗಳಿಲ್ಲ.'],
  'No residents match your search.': ['आपकी खोज से कोई निवासी मेल नहीं खाता।', 'ನಿಮ್ಮ ಹುಡುಕಾಟಕ್ಕೆ ಯಾವುದೇ ನಿವಾಸಿ ಹೊಂದಿಕೆಯಾಗುವುದಿಲ್ಲ.'],
  'Add': ['जोड़ें', 'ಸೇರಿಸಿ'],
  'Every dose on time.': ['हर खुराक समय पर।', 'ಪ್ರತಿ ಡೋಸ್ ಸಮಯಕ್ಕೆ.'],
  'Every resident cared for.': ['हर निवासी की देखभाल।', 'ಪ್ರತಿ ನಿವಾಸಿಯ ಆರೈಕೆ.'],
  'No caregiver': ['कोई देखभालकर्ता नहीं', 'ಯಾವುದೇ ಆರೈಕೆದಾರರಿಲ್ಲ'],
  'Age {age}': ['आयु {age}', 'ವಯಸ್ಸು {age}'],
  'Latest missed doses': ['हाल की छूटी खुराकें', 'ಇತ್ತೀಚಿನ ತಪ್ಪಿದ ಡೋಸ್‌ಗಳು'],
  'Prescribe for {name}': ['{name} के लिए दवा लिखें', '{name} ಗಾಗಿ ಔಷಧಿ ಸೂಚಿಸಿ'],
  'Edit medicine': ['दवा संपादित करें', 'ಔಷಧಿಯನ್ನು ತಿದ್ದುಪಡಿಸಿ'],
  'Add medicine': ['दवा जोड़ें', 'ಔಷಧಿ ಸೇರಿಸಿ'],
  'Search medicines': ['दवाएँ खोजें', 'ಔಷಧಿಗಳನ್ನು ಹುಡುಕಿ'],
  'Add staff member': ['कर्मचारी जोड़ें', 'ಸಿಬ್ಬಂದಿಯನ್ನು ಸೇರಿಸಿ'],
  'Dose history': ['खुराक इतिहास', 'ಡೋಸ್ ಇತಿಹಾಸ'],
  'By medicine': ['दवा अनुसार', 'ಔಷಧಿಯ ಪ್ರಕಾರ'],
  'Change caregiver': ['देखभालकर्ता बदलें', 'ಆರೈಕೆದಾರರನ್ನು ಬದಲಿಸಿ'],
  'Current medicines': ['वर्तमान दवाएँ', 'ಪ್ರಸ್ತುತ ಔಷಧಿಗಳು'],
  'Edit resident': ['निवासी संपादित करें', 'ನಿವಾಸಿಯನ್ನು ತಿದ್ದುಪಡಿಸಿ'],
  'Add resident': ['निवासी जोड़ें', 'ನಿವಾಸಿಯನ್ನು ಸೇರಿಸಿ'],
  'Doctors': ['डॉक्टर', 'ವೈದ್ಯರು'],
  'No staff to show.': ['दिखाने के लिए कोई कर्मचारी नहीं।', 'ತೋರಿಸಲು ಯಾವುದೇ ಸಿಬ್ಬಂದಿಯಿಲ್ಲ.'],
  'Main menu': ['मुख्य मेनू', 'ಮುಖ್ಯ ಮೆನು'],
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
  // t('English key') or t('Given: {medicine} to {resident}', { medicine, resident }).
  // Untranslated strings fall back to the English key itself.
  const t = (text, vars) => {
    const translated = translations[text]?.[['hi', 'kn'].indexOf(language)] ?? text;
    if (!vars) return translated;
    return Object.entries(vars).reduce((acc, [k, v]) => acc.replaceAll(`{${k}}`, v), translated);
  };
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
