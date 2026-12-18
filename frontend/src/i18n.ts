import { createContext, useContext } from 'react'

export type Lang = 'en' | 'hi'

const STRINGS = {
  // reporter
  report_title: { en: 'Report someone who needs warmth tonight', hi: 'आज रात जिन्हें मदद चाहिए, उनकी जानकारी दें' },
  report_sub: {
    en: 'Speak or type in Hindi, Hinglish or English. Say where, how many people, and what they need.',
    hi: 'हिंदी, हिंग्लिश या अंग्रेज़ी में बोलें या लिखें — कहाँ, कितने लोग, और क्या चाहिए।',
  },
  placeholder: {
    en: 'e.g. "Kashmere Gate flyover ke neeche 6 log hain, 2 bachche, kambal nahi hai"',
    hi: 'जैसे: "कश्मीरी गेट फ्लाईओवर के नीचे 6 लोग हैं, 2 बच्चे, कंबल नहीं है"',
  },
  try_example: { en: 'Try an example', hi: 'उदाहरण आज़माएँ' },
  understand: { en: 'Understand with AI', hi: 'AI से समझें' },
  understanding: { en: 'Understanding…', hi: 'समझ रहे हैं…' },
  speak: { en: 'Speak', hi: 'बोलें' },
  listening: { en: 'Listening… tap to stop', hi: 'सुन रहे हैं… रोकने के लिए दबाएँ' },
  people: { en: 'People', hi: 'लोग' },
  children: { en: 'Children', hi: 'बच्चे' },
  elderly: { en: 'Elderly', hi: 'बुज़ुर्ग' },
  items_needed: { en: 'Items needed', hi: 'ज़रूरी सामान' },
  urgency: { en: 'Urgency', hi: 'तत्कालता' },
  where: { en: 'Where exactly?', hi: 'ठीक कहाँ?' },
  drag_pin: { en: 'Drag the pin to the exact spot. Only coordinators see exact pins.', hi: 'पिन को सही जगह पर खींचें। सटीक जगह केवल समन्वयक देखते हैं।' },
  location_words: { en: 'Landmark / location words', hi: 'पहचान का स्थान' },
  contact: { en: 'Your phone (optional, stored masked)', hi: 'आपका फ़ोन (वैकल्पिक, छिपाकर रखा जाएगा)' },
  submit: { en: 'Send request', hi: 'अनुरोध भेजें' },
  call112: { en: 'Medical emergency — call 112 now. Then send this request.', hi: 'मेडिकल इमरजेंसी — अभी 112 पर कॉल करें। फिर यह अनुरोध भेजें।' },
  sent_title: { en: 'Request received. Thank you.', hi: 'अनुरोध मिल गया। धन्यवाद।' },
  next_steps: { en: 'What happens next', hi: 'आगे क्या होगा' },
  step_alloc: { en: 'A coordinator matches it with the nearest hub stock, by priority.', hi: 'समन्वयक प्राथमिकता के अनुसार नज़दीकी हब से सामान तय करेंगे।' },
  step_vol: { en: 'A volunteer picks up the items and brings them to the spot.', hi: 'स्वयंसेवक सामान लेकर उस जगह पहुँचेंगे।' },
  step_done: { en: 'Delivery is recorded — donors see where their help went.', hi: 'डिलीवरी दर्ज होगी — दानदाता देख पाएँगे कि मदद कहाँ पहुँची।' },
  another: { en: 'Report another', hi: 'एक और अनुरोध' },
  privacy_note: { en: 'Never share names, faces or phone numbers of the people in need.', hi: 'ज़रूरतमंद लोगों के नाम, चेहरे या फ़ोन नंबर कभी साझा न करें।' },
  // volunteer
  vol_title: { en: 'Volunteer missions', hi: 'स्वयंसेवक मिशन' },
  you_are: { en: 'You are', hi: 'आप हैं' },
  switch: { en: 'Switch', hi: 'बदलें' },
  my_missions: { en: 'My missions', hi: 'मेरे मिशन' },
  no_missions: { en: 'No missions yet. Coordinators dispatch missions in the evening — you will get an email.', hi: 'अभी कोई मिशन नहीं। शाम को मिशन भेजे जाते हैं — आपको ईमेल मिलेगा।' },
  pick_up: { en: 'Pick up at', hi: 'यहाँ से सामान लें' },
  stops: { en: 'stops', hi: 'पड़ाव' },
  accept: { en: 'Accept mission', hi: 'मिशन स्वीकार करें' },
  navigate: { en: 'Navigate', hi: 'रास्ता' },
  delivered: { en: 'Delivered', hi: 'पहुँचा दिया' },
  couldnt: { en: "Couldn't deliver", hi: 'नहीं पहुँचा सके' },
  complete: { en: 'Complete mission', hi: 'मिशन पूरा करें' },
  checklist: { en: 'Pickup checklist', hi: 'सामान की सूची' },
  brief: { en: 'AI mission briefing', hi: 'AI मिशन ब्रीफ़िंग' },
  get_brief: { en: 'Get briefing', hi: 'ब्रीफ़िंग देखें' },
  photo_warning: { en: 'Photograph only the items or the handover place. Never people’s faces.', hi: 'केवल सामान या जगह की फ़ोटो लें। कभी किसी का चेहरा नहीं।' },
  confirm_delivery: { en: 'Confirm delivery', hi: 'डिलीवरी की पुष्टि करें' },
  note: { en: 'Note (optional)', hi: 'टिप्पणी (वैकल्पिक)' },
  reason: { en: 'What happened?', hi: 'क्या हुआ?' },
  cancel: { en: 'Cancel', hi: 'रद्द करें' },
} as const

export type StringKey = keyof typeof STRINGS

export const LangContext = createContext<{ lang: Lang; setLang: (l: Lang) => void }>({ lang: 'en', setLang: () => {} })

export function useT() {
  const { lang } = useContext(LangContext)
  return (k: StringKey) => STRINGS[k][lang]
}

export const useLang = () => useContext(LangContext)
