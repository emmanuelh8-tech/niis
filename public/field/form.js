// NIIS Field app: the questions. Built by fieldform/app/build.js from fieldform/data.js; do not edit by hand.
const FORM_VERSION = "2026120601";
const COUNTIES = ["Bomi","Bong","Gbarpolu","Grand Bassa","Grand Cape Mount","Grand Gedeh","Grand Kru","Lofa","Margibi","Maryland","Montserrado","Nimba","River Cess","River Gee","Sinoe"];
const IND = {"cost_of_1gb_mobile_data":"Cost of 1GB mobile data","device_affordability":"Device affordability","broadband_basket_price":"Fixed-broadband basket","ict_expenditure_as_pct_of_household_income":"ICT expenditure as % of household income","mobile_basket_price":"Mobile data-and-voice basket","smartphone_ownership":"Smartphone ownership","digital_agricultural_extension":"Digital agricultural extension","digital_agricultural_payments":"Digital agricultural payments","digital_market_price_services":"Digital market-price services","farmers_using_internet_services":"Farmers using Internet services","farmers_using_mobile_technology":"Farmers using mobile technology","businesses_accepting_digital_payments":"Businesses accepting digital payments","businesses_selling_online":"Businesses selling online","businesses_using_ai":"Businesses using AI","businesses_using_cloud_services":"Businesses using cloud services","businesses_using_data_analytics":"Businesses using data analytics","businesses_using_digital_marketing":"Businesses using digital marketing","businesses_using_social_media":"Businesses using social media","businesses_with_internet":"Businesses with Internet","businesses_with_websites":"Businesses with websites","average_download_speed":"Average download speed","average_upload_speed":"Average upload speed","internet_penetration":"Internet penetration","network_latency":"Network latency","rural_connectivity":"Rural connectivity","urban_connectivity":"Urban connectivity","school_connectivity":"Schools connected to the internet","schools_with_broadband":"Schools with broadband","schools_with_computers":"Schools with computers","student_device_ratio":"Students per learning device","teachers_using_digital_learning_tools":"Teachers using digital learning tools","teachers_with_digital_skills":"Teachers with digital skills","digital_financial_inclusion":"Digital financial inclusion","digital_payment_adoption":"Digital payment adoption","electronic_medical_record_adoption":"Electronic medical record adoption","health_facilities_with_computers":"Health facilities with computers","health_facilities_with_internet":"Health facilities with Internet","citizens_using_digital_government":"Citizens using digital government","farmers_reached_through_digital_agriculture":"Farmers reached through digital agriculture","low_income_access":"Access, lowest income band","digital_disability_inclusion":"Digital disability inclusion","female_internet_usage":"Female Internet usage","ict_access_by_county":"ICT access by county","male_internet_usage":"Male Internet usage","youth_access":"Youth access (15-24)","ai_adoption":"AI adoption","cloud_adoption":"Cloud adoption","digital_analytics_adoption":"Digital analytics adoption","iot_adoption":"IoT adoption","advanced_digital_skills":"Advanced digital skills","basic_digital_literacy":"Basic digital literacy","computer_literacy_rate":"Computer literacy rate","cybersecurity_awareness":"Cybersecurity awareness","digital_financial_literacy":"Digital financial literacy","intermediate_digital_skills":"Intermediate digital skills","digital_id_coverage":"Digital ID coverage","multi_factor_authentication_adoption":"Multi-factor authentication adoption","organizations_with_cybersecurity_policies":"Organizations with cybersecurity policies","digital_entrepreneurs":"Digital entrepreneurs","freelancers_digital_workers":"Freelancers/digital workers","ict_employment_by_county":"ICT employment by county","ict_employment_by_gender":"ICT employment by gender","ict_unemployment":"ICT unemployment","remote_workers":"Remote workers"};
const ICON = {"home":"<path d=\"M3 11l9-8 9 8\"/><path d=\"M5 9.5V21h5v-6h4v6h5V9.5\"/>","logout":"<path d=\"M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4\"/><polyline points=\"16 17 21 12 16 7\"/><line x1=\"21\" y1=\"12\" x2=\"9\" y2=\"12\"/>","sliders":"<line x1=\"4\" y1=\"21\" x2=\"4\" y2=\"14\"/><line x1=\"4\" y1=\"10\" x2=\"4\" y2=\"3\"/><line x1=\"12\" y1=\"21\" x2=\"12\" y2=\"12\"/><line x1=\"12\" y1=\"8\" x2=\"12\" y2=\"3\"/><line x1=\"20\" y1=\"21\" x2=\"20\" y2=\"16\"/><line x1=\"20\" y1=\"12\" x2=\"20\" y2=\"3\"/><line x1=\"1\" y1=\"14\" x2=\"7\" y2=\"14\"/><line x1=\"9\" y1=\"8\" x2=\"15\" y2=\"8\"/><line x1=\"17\" y1=\"16\" x2=\"23\" y2=\"16\"/>","doc":"<path d=\"M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z\"/><polyline points=\"14 2 14 8 20 8\"/>","inbox":"<path d=\"M22 12h-6l-2 3h-4l-2-3H2\"/><path d=\"M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z\"/>","cloudup":"<path d=\"M12 13v8\"/><path d=\"M8 17l4-4 4 4\"/><path d=\"M20 16.6A5 5 0 0017 8h-1.3A8 8 0 104 15.9\"/>","check":"<polyline points=\"4.5 12.5 9.5 17.5 19.5 7\"/>","pin":"<path d=\"M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z\"/><circle cx=\"12\" cy=\"10\" r=\"3\"/>","camera":"<path d=\"M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z\"/><circle cx=\"12\" cy=\"13\" r=\"4\"/>","rotate":"<path d=\"M21 12a9 9 0 1 1-3-6.7\"/><path d=\"M21 3v6h-6\"/>","shield":"<path d=\"M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z\"/>","calendar":"<rect x=\"3\" y=\"4\" width=\"18\" height=\"18\" rx=\"2\"/><line x1=\"16\" y1=\"2\" x2=\"16\" y2=\"6\"/><line x1=\"8\" y1=\"2\" x2=\"8\" y2=\"6\"/><line x1=\"3\" y1=\"10\" x2=\"21\" y2=\"10\"/>"};
// NIIS Field Interview Form: question bank, indicator rules and routing (draft for the statistician to confirm).
// Questions never name an indicator. Each question carries the indicator codes it feeds ("feeds"), the ones NIIS
// works out from it later ("calc") and, for the signal check, the portal figures it cross-checks ("checks").
const FORM = {};

FORM.visits = [
  { id: 'home', name: 'Home', who: 'An adult who lives here', note: '10 about the home, then 15 for each person aged 15 or older', vault: true },
  { id: 'school', name: 'School', who: 'The head teacher or deputy', note: 'Pupils, teachers, devices and internet' },
  { id: 'health', name: 'Health facility', who: 'The officer in charge', note: 'Computers, internet and patient records' },
  { id: 'business', name: 'Business', who: 'The owner or manager', note: 'How the business goes online and gets paid' },
  { id: 'prices', name: 'Shop or agent', who: 'Prices on display', note: 'Data bundles, home internet and phones' }
];

const YN = ['Yes', 'No'];

// Checks on the tablet. "min", "hi" and "max" are hard limits: the officer cannot go on until the answer fits, and
// the ODK form has the same constraints (fieldform/xlsform/build_xlsform.py reads them from here). "limit" is what
// the officer is told. "warn" is a soft check: an unusual answer the officer confirms with the respondent before
// going on (the NIIS Field app only; ODK has no soft checks). Supervisors see the same warnings on the visit.
// A warn function gets (answers, this answer, person number) and returns the message, or '' when all is well.
const num = (x) => (x && !x.na && x.v !== '' ? Number(x.v) : null);
const priceCheck = (range) => (a, v) => {
  const n = num(v); if (n == null) return '';
  if (n === 0) return 'A price of 0: if it is not sold here, tap Not sold here.';
  const [lo, hi] = range[v.cur] || [0, Infinity];
  return n < lo ? 'This price looks too low for ' + v.cur + '. Check the price and the currency (L$ or US$).'
    : n > hi ? 'This price looks too high for ' + v.cur + '. Check the price and the currency (L$ or US$).' : '';
};
const YND = ['Yes', 'No', "Don't know"];

FORM.questions = [
  // Signal check: the first three questions at every visit
  { id: 'N1', v: 'sig', type: 'choice', q: 'What network does the tablet show here right now?', help: 'Look at the signal icon at the top of the tablet screen.',
    opts: ['No signal', '2G', '3G', '4G', '5G'], checks: ['mobile_network_coverage', '5g_population_coverage'],
    role: 'A cross-check. Coverage figures come from the operators through the portal; this shows where they differ from what people find on the ground.' },
  { id: 'N2', v: 'sig', type: 'numbers', q: 'Run the speed test app, then type its three results.', help: 'Stand outside if you can, and wait for the test to finish.',
    fields: [['Download', 'Mbit/s'], ['Upload', 'Mbit/s'], ['Latency', 'ms']],
    warn: (a) => { const v = a.N2 || []; return Number(v[0]) > 1000 || Number(v[1]) > 1000 ? 'A speed above 1000 Mbit/s is very unusual here. Copy the results in Mbit/s, as the speed test app shows them.' : Number(v[2]) > 3000 ? 'A latency above 3000 ms is very unusual. Check the result.' : ''; },
    feeds: ['average_download_speed', 'average_upload_speed', 'network_latency'], showIf: (a) => a.N1 !== undefined && a.N1 !== 0 },
  { id: 'N3', v: 'sig', type: 'photo', q: 'Take a screenshot of the speed test result.', help: 'The screenshot is the evidence for the three numbers.',
    role: 'Evidence. It stays with the entry, and NIIS records its fingerprint (SHA-256) when it arrives.', showIf: (a) => a.N1 !== undefined && a.N1 !== 0 },

  // Home: the household
  { id: 'H1', v: 'home', part: 'The home', type: 'count', q: 'How many people live in this home, including children?',
    min: 1, hi: 50, limit: 'A home has at least 1 person. More than 50 is probably a typing slip: check with them.',
    warn: (a) => (a.H1 > 20 ? 'More than 20 people in one home is unusual. Check the number with them.' : ''),
    role: 'Used with the sample weights to turn answers into county and national figures.' },
  { id: 'H2', v: 'home', part: 'The home', type: 'count', q: 'How many of them are aged 15 or older?',
    role: 'Sets how many times the person questions repeat.', max: (a) => a.H1,
    min: 1, limit: 'The person answering is 15 or older, so this is at least 1. It cannot be more than the number of people in the home.' },
  { id: 'H3', v: 'home', part: 'The home', type: 'number', cur: true, na: "Don't know",
    q: 'Last month, about how much did this home spend on phone credit, data and internet?', help: 'An estimate is fine.',
    feeds: ['ict_expenditure_as_pct_of_household_income'] },
  { id: 'H4', v: 'home', part: 'The home', type: 'number', cur: true, na: 'Prefer not to say',
    q: 'Last month, about how much money came into this home from all work, sales and support?', help: 'An estimate is fine. If they would rather not say, tap Prefer not to say.',
    feeds: ['ict_expenditure_as_pct_of_household_income', 'low_income_access'], calc: ['device_affordability_gap'],
    warn: (a) => { const s = num(a.H3), i = num(a.H4); return s != null && i > 0 && a.H3.cur === a.H4.cur && s > i ? 'The phone spending (H3) is more than all the money that came in (H4). Check both answers.' : ''; } },
  { id: 'H5', v: 'home', part: 'Farming', type: 'choice', q: 'Does anyone in this home farm, fish or keep animals?', opts: YN,
    role: 'Marks a farming home. The farming questions follow only if the answer is Yes.' },
  { id: 'H6', v: 'home', part: 'Farming', type: 'choice', opts: YND, showIf: (a) => a.H5 === 0,
    q: 'In the last 12 months, did anyone here use a mobile phone for farming?', help: 'For example, to call buyers or to get advice.',
    feeds: ['farmers_using_mobile_technology'] },
  { id: 'H7', v: 'home', part: 'Farming', type: 'choice', opts: YND, showIf: (a) => a.H5 === 0,
    q: 'In the last 12 months, did anyone here use the internet for farming?', help: 'For example, a WhatsApp farmer group or a farming app.',
    feeds: ['farmers_using_internet_services'] },
  { id: 'H8', v: 'home', part: 'Farming', type: 'choice', opts: YND, showIf: (a) => a.H5 === 0,
    q: 'In the last 12 months, did anyone here get farming advice by phone call, SMS or an app?',
    feeds: ['digital_agricultural_extension', 'farmers_reached_through_digital_agriculture'] },
  { id: 'H9', v: 'home', part: 'Farming', type: 'choice', opts: YND, showIf: (a) => a.H5 === 0,
    q: 'In the last 12 months, did anyone here check crop or market prices on a phone?',
    feeds: ['digital_market_price_services', 'farmers_reached_through_digital_agriculture'] },
  { id: 'H10', v: 'home', part: 'Farming', type: 'choice', showIf: (a) => a.H5 === 0,
    q: 'The last time this home sold farm produce, how were they paid?', opts: ['Cash', 'Mobile money', 'Bank transfer', 'Has not sold in the last 12 months'],
    feeds: ['digital_agricultural_payments'] },

  // Home: each person aged 15 or older (repeats H2 times)
  { id: 'P1', v: 'home', loop: true, type: 'text', q: "What is this person's first name?",
    help: 'Only used on this tablet to ask the questions. It is removed in the Field Vault and never reaches NIIS Core.',
    role: 'Not counted. The name only makes the next questions easier to ask.' },
  { id: 'P2', v: 'home', loop: true, type: 'choice', q: 'Is {name} female or male?', opts: ['Female', 'Male'],
    feeds: ['female_internet_usage', 'male_internet_usage', 'ict_employment_by_gender'], calc: ['gender_access_gap'] },
  { id: 'P3', v: 'home', loop: true, type: 'number', unit: 'years', na: "Don't know", range: [15, 110], q: 'How old is {name}?', feeds: ['youth_access'],
    warn: (a, v) => (num(v) > 100 ? 'Over 100 years old. Check the age.' : '') },
  { id: 'P4', v: 'home', loop: true, type: 'choice', q: 'Does {name} have difficulty seeing, hearing, walking, remembering, washing or dressing, or communicating?',
    help: 'On the full form these are the six Washington Group questions, one per screen.',
    opts: ['No difficulty', 'Some difficulty', 'A lot of difficulty', 'Cannot do at all'], feeds: ['digital_disability_inclusion'] },
  { id: 'P5', v: 'home', loop: true, type: 'choice', q: 'Does {name} have a mobile phone of their own?',
    opts: ['Yes, a smartphone', 'Yes, a basic phone', 'No phone'], feeds: ['smartphone_ownership'], calc: ['digital_poverty'] },
  { id: 'P6', v: 'home', loop: true, type: 'choice', q: 'When did {name} last use the internet, on any device, in any place?',
    opts: ['In the last 3 months', '3 to 12 months ago', 'More than 12 months ago', 'Never'],
    feeds: ['internet_penetration', 'rural_connectivity', 'urban_connectivity', 'female_internet_usage', 'male_internet_usage', 'youth_access',
      'ict_access_by_county', 'low_income_access', 'digital_disability_inclusion'],
    calc: ['gender_access_gap', 'rural_urban_digital_divide', 'population_without_internet_access', 'digital_poverty', 'digital_inclusion_rate'] },
  { id: 'P7', v: 'home', loop: true, type: 'multi', q: 'In the last 3 months, which of these has {name} done on a phone, tablet or computer?',
    opts: ['Sent a photo or file in a message', 'Copied and pasted text', 'Moved a file to another folder or device', 'Installed an app',
      'Used a formula in a spreadsheet', 'Made a slide presentation', 'Wrote computer code', 'Used a computer or laptop', 'None of these'], none: 8,
    feeds: ['basic_digital_literacy', 'intermediate_digital_skills', 'advanced_digital_skills', 'computer_literacy_rate'], calc: ['digital_inclusion_rate'] },
  { id: 'P8', v: 'home', loop: true, type: 'multi', q: 'Which of these does {name} do to stay safe?',
    opts: ['Locks the phone with a PIN or pattern', 'Never shares a mobile money PIN', 'Ignores messages from strangers asking for money or codes', 'None of these'], none: 3,
    feeds: ['cybersecurity_awareness'] },
  { id: 'P9', v: 'home', loop: true, type: 'choice', q: 'Someone calls {name}, says they won a prize and asks for the mobile money PIN. What should {name} do?',
    help: 'Read all the choices aloud. Do not hint at the answer.',
    opts: ['Give the PIN', 'Refuse and end the call', 'Send a small amount first', "Don't know"], feeds: ['digital_financial_literacy'] },
  { id: 'P10', v: 'home', loop: true, type: 'choice', q: 'Does {name} have a mobile money account or a bank app?',
    opts: ['Mobile money', 'A bank app or internet banking', 'Both', 'Neither'], feeds: ['digital_financial_inclusion'] },
  { id: 'P11', v: 'home', loop: true, type: 'choice', q: 'In the last 12 months, did {name} send, receive or pay money by phone, card or bank app?',
    opts: YN, feeds: ['digital_payment_adoption'] },
  { id: 'P12', v: 'home', loop: true, type: 'choice', q: 'Does {name} have a national ID card?', help: 'The card issued by the National Identification Registry.',
    opts: ['Yes', 'Applied, not received yet', 'No'], feeds: ['digital_id_coverage'] },
  { id: 'P13', v: 'home', loop: true, type: 'choice', q: 'In the last 12 months, did {name} use a government service online or through a phone app?',
    help: 'For example, paying a fee or applying for a document.', opts: YN, feeds: ['citizens_using_digital_government'] },
  { id: 'P14', v: 'home', loop: true, type: 'choice', q: "What is {name}'s main work?",
    opts: ['Works for someone in phones, computers, internet or software', 'Runs their own business in phones, computers, internet or software',
      'Works in another field', 'Looking for work in phones, computers, internet or software', 'Not working'],
    feeds: ['ict_employment_by_county', 'ict_employment_by_gender', 'ict_unemployment', 'digital_entrepreneurs'] },
  { id: 'P15', v: 'home', loop: true, type: 'choice', q: 'Does {name} earn money from online work?',
    opts: ['Yes, freelancing on online platforms', 'Yes, working remotely for an employer elsewhere', 'Both', 'No'],
    feeds: ['freelancers_digital_workers', 'remote_workers'] },

  // School
  { id: 'S1', v: 'school', type: 'photo', q: 'Take a photo of the school sign.', role: 'Evidence that the visit took place. NIIS records its fingerprint (SHA-256) when it arrives.' },
  { id: 'S2', v: 'school', type: 'count', q: 'How many pupils are enrolled this year?', feeds: ['student_device_ratio'],
    warn: (a) => (a.S2 === 0 ? 'No pupils enrolled. Check that the school is open this year.' : '') },
  { id: 'S3', v: 'school', type: 'count', q: 'How many teachers teach here?', feeds: ['teachers_using_digital_learning_tools', 'teachers_with_digital_skills'],
    min: 1, limit: 'A school has at least 1 teacher.',
    warn: (a) => (a.S2 > 0 && a.S3 > 0 && a.S2 / a.S3 > 150 ? 'More than 150 pupils for each teacher. Check the pupils (S2) and the teachers (S3).' : '') },
  { id: 'S4', v: 'school', type: 'count', q: 'How many working computers, laptops or tablets can pupils use for learning?',
    feeds: ['schools_with_computers', 'student_device_ratio'],
    warn: (a) => (a.S4 > 0 && a.S2 > 0 && a.S4 > a.S2 ? 'More devices for pupils than pupils. Check the pupils (S2) and the devices (S4).' : '') },
  { id: 'S5', v: 'school', type: 'choice', q: 'Does the school have internet that is used for teaching or school work?',
    opts: ['Yes, a fixed line or Wi-Fi box', 'Yes, mobile data only', 'No'], feeds: ['school_connectivity', 'schools_with_broadband'] },
  { id: 'S6', v: 'school', type: 'count', q: 'How many teachers used a computer, tablet, projector or phone app to teach in the last month?',
    feeds: ['teachers_using_digital_learning_tools'], max: (a) => a.S3, limit: 'This cannot be more than the number of teachers.' },
  { id: 'S7', v: 'school', type: 'count', q: 'How many teachers have been trained to use computers in teaching?', feeds: ['teachers_with_digital_skills'], max: (a) => a.S3, limit: 'This cannot be more than the number of teachers.' },
  { id: 'S8', v: 'school', type: 'photo', q: "Take a photo of the computers or the ICT room. Keep children's faces out of it.", showIf: (a) => a.S4 > 0,
    role: 'Evidence for the device count.' },

  // Health facility
  { id: 'F1', v: 'health', type: 'photo', q: 'Take a photo of the facility sign.', help: 'Never photograph a patient or a patient record.',
    role: 'Evidence that the visit took place.' },
  { id: 'F2', v: 'health', type: 'choice', q: 'Does the facility have a working computer?', opts: YN, feeds: ['health_facilities_with_computers'] },
  { id: 'F3', v: 'health', type: 'choice', q: 'Does the facility have internet that staff use for work?', opts: YN, feeds: ['health_facilities_with_internet'] },
  { id: 'F4', v: 'health', type: 'choice', q: 'How are patient records kept?',
    opts: ['On a computer or tablet system', 'Partly on computer, partly on paper', 'On paper only'], feeds: ['electronic_medical_record_adoption'] },

  // Business
  { id: 'B1', v: 'business', type: 'photo', q: 'Take a photo of the business sign.', role: 'Evidence that the visit took place.' },
  { id: 'B2', v: 'business', type: 'choice', q: 'What kind of business is this?', opts: ['Shop or trader', 'Services', 'Workshop or manufacturing', 'Farm business', 'Other'],
    role: 'Used to weight the business answers so they represent each kind of business.' },
  { id: 'B3', v: 'business', type: 'count', q: 'How many people work here, including the owner?', role: 'Used to weight the answers by business size.',
    min: 1, limit: 'Count the owner too, so this is at least 1.' },
  { id: 'B4', v: 'business', type: 'multi', q: 'Which of these does the business use?',
    opts: ['The internet', 'Its own website', 'Social media pages', 'Paid online adverts', 'None of these'], none: 4,
    feeds: ['businesses_with_internet', 'businesses_with_websites', 'businesses_using_social_media', 'businesses_using_digital_marketing'] },
  { id: 'B5', v: 'business', type: 'multi', q: 'How does the business sell and get paid?',
    opts: ['Takes orders online, on WhatsApp or Facebook', 'Accepts mobile money', 'Accepts card payments', 'Cash only'], none: 3,
    feeds: ['businesses_selling_online', 'businesses_accepting_digital_payments'] },
  { id: 'B6', v: 'business', type: 'multi', q: 'Which of these tools does the business use?',
    opts: ['Files or software online, such as Google Drive or online accounting', 'AI tools, such as ChatGPT', 'A computer to study its sales or customers',
      'Connected devices, such as GPS trackers, smart meters or sensors', 'None of these'], none: 4,
    feeds: ['businesses_using_cloud_services', 'cloud_adoption', 'businesses_using_ai', 'ai_adoption', 'businesses_using_data_analytics',
      'digital_analytics_adoption', 'iot_adoption'] },
  { id: 'B7', v: 'business', type: 'multi', q: 'Which of these security steps does the business take?',
    opts: ['Written rules on passwords and data', 'A code sent to the phone when logging in, as well as a password', 'None of these'], none: 2,
    feeds: ['organizations_with_cybersecurity_policies', 'multi_factor_authentication_adoption'] },

  // Shop or agent: prices
  { id: 'M1', v: 'prices', type: 'choice', q: 'Whose prices are you checking?', opts: ['Orange', 'Lonestar Cell MTN', 'A home internet provider', 'A phone shop'],
    role: 'Groups the prices by seller.' },
  { id: 'M2', v: 'prices', type: 'number', cur: true, na: 'Not sold here', q: 'Price of the cheapest bundle with at least 1 GB of data',
    help: 'Write the price as shown, with its currency.', feeds: ['cost_of_1gb_mobile_data'], showIf: (a) => a.M1 === 0 || a.M1 === 1,
    warn: priceCheck({ 'L$': [0, 20000], 'US$': [0, 100] }) },
  { id: 'M3', v: 'prices', type: 'number', cur: true, na: 'Not sold here', q: 'Price of the cheapest monthly bundle with at least 70 minutes, 20 SMS and 500 MB of data',
    help: "This is ITU's low-use basket. Check that the bundle lasts 30 days.", feeds: ['mobile_basket_price'], showIf: (a) => a.M1 === 0 || a.M1 === 1,
    warn: priceCheck({ 'L$': [0, 20000], 'US$': [0, 100] }) },
  { id: 'M4', v: 'prices', type: 'number', cur: true, na: 'Not sold here', q: 'Price of the cheapest home internet plan with at least 5 GB a month',
    feeds: ['broadband_basket_price'], showIf: (a) => a.M1 === 2,
    warn: priceCheck({ 'L$': [0, 200000], 'US$': [0, 1000] }) },
  { id: 'M5', v: 'prices', type: 'number', cur: true, na: 'Not sold here', q: 'Price of the cheapest new smartphone on sale',
    feeds: ['device_affordability'], calc: ['device_affordability_gap'], showIf: (a) => a.M1 === 3 || a.M1 === 0 || a.M1 === 1,
    warn: priceCheck({ 'L$': [1000, 1000000], 'US$': [10, 5000] }) },
  { id: 'M6', v: 'prices', type: 'photo', q: 'Take a photo of the price list or price tags.', role: 'Evidence for the prices.' }
];

// How NIIS turns answers into each indicator. Field rules are weighted with the sample design.
FORM.rules = {
  average_download_speed: 'Average of the download results from every signal check, by county and network.',
  average_upload_speed: 'Average of the upload results from every signal check, by county and network.',
  network_latency: 'Average of the latency results from every signal check, in milliseconds.',
  ict_expenditure_as_pct_of_household_income: 'Spending (H3) ÷ income (H4) for each home, averaged with the sample weights. Homes that preferred not to say are left out.',
  low_income_access: 'People aged 15+ in the poorest fifth of homes (by H4) who used the internet in the last 3 months (P6 = A) ÷ all people aged 15+ in those homes.',
  farmers_using_mobile_technology: 'Farming homes (H5 = Yes) answering Yes to H6 ÷ all farming homes.',
  farmers_using_internet_services: 'Farming homes answering Yes to H7 ÷ all farming homes.',
  digital_agricultural_extension: 'Farming homes answering Yes to H8 ÷ all farming homes.',
  digital_market_price_services: 'Farming homes answering Yes to H9 ÷ all farming homes.',
  farmers_reached_through_digital_agriculture: 'Farming homes answering Yes to H8 or H9, weighted up to a national count.',
  digital_agricultural_payments: 'Homes paid by mobile money or bank transfer at their last sale (H10 = B or C) ÷ homes that sold produce.',
  internet_penetration: 'People aged 15+ who used the internet in the last 3 months (P6 = A) ÷ all people aged 15+.',
  rural_connectivity: 'The same as internet penetration, for homes in rural areas. The tablet knows the area from the assignment.',
  urban_connectivity: 'The same as internet penetration, for homes in urban areas.',
  ict_access_by_county: 'The same as internet penetration, for each county.',
  female_internet_usage: 'Women aged 15+ with P6 = A ÷ all women aged 15+ (P2 = Female).',
  male_internet_usage: 'Men aged 15+ with P6 = A ÷ all men aged 15+ (P2 = Male).',
  youth_access: 'People aged 15 to 24 (P3) with P6 = A ÷ all people aged 15 to 24.',
  digital_disability_inclusion: 'People with a lot of difficulty, or who cannot do an activity at all (P4 = C or D), with P6 = A ÷ all such people.',
  smartphone_ownership: 'People aged 15+ with their own smartphone (P5 = A) ÷ all people aged 15+.',
  basic_digital_literacy: 'People aged 15+ who did at least one of P7 A, B or C ÷ all people aged 15+.',
  intermediate_digital_skills: 'People aged 15+ who did at least one of P7 D, E or F ÷ all people aged 15+.',
  advanced_digital_skills: 'People aged 15+ who wrote computer code (P7 G) ÷ all people aged 15+.',
  computer_literacy_rate: 'People aged 15+ who used a computer or laptop (P7 H) ÷ all people aged 15+.',
  cybersecurity_awareness: 'People aged 15+ who keep at least two of the three safe habits in P8 ÷ all people aged 15+.',
  digital_financial_literacy: 'People aged 15+ who chose "Refuse and end the call" (P9 = B) ÷ all people aged 15+.',
  digital_financial_inclusion: 'People aged 15+ with mobile money, a bank app or both (P10 = A, B or C) ÷ all people aged 15+.',
  digital_payment_adoption: 'People aged 15+ who paid or received money digitally in the last 12 months (P11 = Yes) ÷ all people aged 15+.',
  digital_id_coverage: 'People aged 15+ with a national ID card (P12 = Yes) ÷ all people aged 15+.',
  citizens_using_digital_government: 'People aged 15+ who used a government service online in the last 12 months (P13 = Yes) ÷ all people aged 15+.',
  ict_employment_by_county: 'People working in phones, computers, internet or software (P14 = A or B), weighted up to a count for each county.',
  ict_employment_by_gender: 'Women\'s share of the people working in ICT (P14 = A or B).',
  ict_unemployment: 'People looking for ICT work (P14 = D) ÷ everyone working in or looking for ICT work (P14 = A, B or D).',
  digital_entrepreneurs: 'People running their own ICT business (P14 = B), weighted up to a national count.',
  freelancers_digital_workers: 'People freelancing online (P15 = A or C), weighted up to a national count.',
  remote_workers: 'People working remotely for an employer elsewhere (P15 = B or C), weighted up to a national count.',
  schools_with_computers: 'Schools with at least one learning device (S4 > 0) ÷ schools visited.',
  school_connectivity: 'Schools with internet of either kind (S5 = A or B) ÷ schools visited.',
  schools_with_broadband: 'Schools with a fixed line or Wi-Fi box (S5 = A) ÷ schools visited. The speed threshold is for the statistician to set.',
  student_device_ratio: 'All pupils (S2) ÷ all learning devices (S4) across the schools visited.',
  teachers_using_digital_learning_tools: 'Teachers who used digital tools (S6) ÷ all teachers (S3).',
  teachers_with_digital_skills: 'Teachers trained to use computers (S7) ÷ all teachers (S3).',
  health_facilities_with_computers: 'Facilities with a working computer (F2 = Yes) ÷ facilities visited.',
  health_facilities_with_internet: 'Facilities with internet for work (F3 = Yes) ÷ facilities visited.',
  electronic_medical_record_adoption: 'Facilities keeping records on a computer or tablet system (F4 = A) ÷ facilities visited. Partly digital (B) is shown beside it.',
  businesses_with_internet: 'Businesses that use the internet (B4 A) ÷ businesses visited, weighted by kind and size (B2, B3).',
  businesses_with_websites: 'Businesses with their own website (B4 B) ÷ businesses visited.',
  businesses_using_social_media: 'Businesses with social media pages (B4 C) ÷ businesses visited.',
  businesses_using_digital_marketing: 'Businesses paying for online adverts (B4 D) ÷ businesses visited.',
  businesses_selling_online: 'Businesses taking orders online (B5 A) ÷ businesses visited.',
  businesses_accepting_digital_payments: 'Businesses accepting mobile money or cards (B5 B or C) ÷ businesses visited.',
  businesses_using_cloud_services: 'Businesses keeping files or software online (B6 A) ÷ businesses visited.',
  cloud_adoption: 'The same answer as businesses using cloud services (B6 A). The catalogue lists both; one question fills both.',
  businesses_using_ai: 'Businesses using AI tools (B6 B) ÷ businesses visited.',
  ai_adoption: 'The same answer as businesses using AI (B6 B).',
  businesses_using_data_analytics: 'Businesses using a computer to study sales or customers (B6 C) ÷ businesses visited.',
  digital_analytics_adoption: 'The same answer as businesses using data analytics (B6 C).',
  iot_adoption: 'Businesses using connected devices (B6 D) ÷ businesses visited.',
  organizations_with_cybersecurity_policies: 'Businesses with written password and data rules (B7 A) ÷ businesses visited.',
  multi_factor_authentication_adoption: 'Businesses using a phone code as well as a password (B7 B) ÷ businesses visited.',
  cost_of_1gb_mobile_data: 'The lowest 1 GB price found for each network (M2), converted to US$ at the official rate.',
  mobile_basket_price: 'The cheapest basket price (M3) × 12 ÷ GNI per capita × 100. GNI per capita is the World Bank\'s published figure.',
  broadband_basket_price: 'The cheapest home internet price (M4) × 12 ÷ GNI per capita × 100.',
  device_affordability: 'The cheapest smartphone price (M5) ÷ GNI per capita × 100.',

  // Worked out by NIIS from other results
  gender_access_gap: 'Male internet usage minus female internet usage, in percentage points.',
  rural_urban_digital_divide: 'Urban connectivity minus rural connectivity, in percentage points.',
  population_without_internet_access: 'The LISGIS population × (100 − internet penetration) ÷ 100.',
  digital_poverty: 'People with no phone of their own (P5 = C) who have not used the internet in the last 12 months (P6 = C or D), as a share of the population. Definition to confirm.',
  digital_inclusion_rate: 'An index of access, skills and use from the person questions. Method to set.',
  device_affordability_gap: 'Smartphone price as a share of income in the poorest fifth of homes, minus the same for all homes, in percentage points.',
  ict_development_score: "An index built from NIIS indicators, in the style of ITU's ICT Development Index. Method to set.",
  egov_services_index: 'Scored from the government services the ministries report through the portal. Method to set.',
  cybersecurity_readiness: 'Scored from the incident response, policy and trained-staff figures. Method to set.',
  data_protection_index: "Scored from Liberia's data protection law and its regulator. Method to set.",
  data_governance_maturity: 'Scored 0 to 5 against a data governance maturity model. Method to set.'
};

FORM.computed = ['gender_access_gap', 'rural_urban_digital_divide', 'population_without_internet_access', 'digital_poverty', 'digital_inclusion_rate',
  'device_affordability_gap', 'ict_development_score', 'egov_services_index', 'cybersecurity_readiness', 'data_protection_index', 'data_governance_maturity'];

