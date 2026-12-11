import { describe, expect, it } from 'vitest';
import { adviceEnglish, ageLabel, dash, deUnderscore, displayName, niceCase, referralParts, referralText } from './format-display';

describe('adviceEnglish (L1)', () => {
  it('shows only the English part of bilingual advice', () => {
    expect(adviceEnglish('Drink plenty of water - भरपूर पाणी प्या')).toBe('Drink plenty of water');
    expect(adviceEnglish('EAT GREEN VEGETABLES - हिरव्या भाज्या खा')).toBe('EAT GREEN VEGETABLES');
  });
  it('keeps English advice whole, including its own hyphens', () => {
    expect(adviceEnglish('Rest - 2 days')).toBe('Rest - 2 days');
    expect(adviceEnglish('Avoid oily food')).toBe('Avoid oily food');
  });
  it('keeps Marathi-only text (nothing English to show) and handles empty input', () => {
    expect(adviceEnglish('पाणी प्या')).toBe('पाणी प्या');
    expect(adviceEnglish(null)).toBe('');
  });
});

describe('format-display (G2)', () => {
  it('shows empty-ish values as a dash', () => {
    for (const v of ['Na', 'NA', 'n/a', '', '  ', '-', null, undefined, 'null', 'Remark:null']) expect(dash(v)).toBe('—');
    // recorded negative answers are not missing data
    for (const v of ['None', 'Nil', 'No']) expect(dash(v)).toBe(v);
    expect(dash('Nausea')).toBe('Nausea');
  });
  it('strips underscores', () => {
    expect(deUnderscore('Namco_Dermatology')).toBe('Namco Dermatology');
  });
  it('turns ALL-CAPS names into sentence case but keeps short acronyms', () => {
    expect(niceCase('TINEA CORPORIS')).toBe('Tinea corporis');
    expect(niceCase('INSECT BITE')).toBe('Insect bite');
    expect(niceCase('URINE R/M')).toBe('Urine R/M');
    expect(niceCase('Mixed CASE stays')).toBe('Mixed CASE stays');
    expect(niceCase('HBA1C, TSH')).toBe('HbA1c, TSH');
    expect(niceCase('EAT PLENTY OF GREEN LEAF VEGETABLES AND FRUITS')).toBe('Eat plenty of green leaf vegetables and fruits');
    expect(niceCase('CBC: HB/WBC/RBC PLATELET')).toBe('CBC: HB/WBC/RBC platelet');
    expect(niceCase('CBC')).toBe('CBC');
    expect(niceCase('Acute rhinitis')).toBe('Acute rhinitis');
    expect(niceCase('acute gastritis')).toBe('Acute gastritis');
    expect(displayName('SCABIES')).toBe('Scabies');
  });
  it('splits a referral into labelled parts', () => {
    expect(referralParts('General Physician:PHC:Elective:If fever persist')).toEqual({ specialist: 'General Physician', facility: 'PHC', urgency: 'Elective', reason: 'If fever persist' });
    expect(referralParts('Orthopedic Specialist::Elective:')).toEqual({ specialist: 'Orthopedic Specialist', facility: '', urgency: 'Elective', reason: '' });
    expect(referralText('Namco_Dermatology:NA:Urgent:rash: spreading')).toBe('Namco Dermatology · Urgent · rash: spreading');
  });
});

describe('ageLabel (#42)', () => {
  it('never shows an infant as 0', () => {
    expect(ageLabel(0)).toBe('Under 1 year');
    expect(ageLabel(0, null, true)).toBe('<1y');
  });
  it('uses months when the API sends them', () => {
    expect(ageLabel(0, 4)).toBe('4 months');
    expect(ageLabel(0, 1)).toBe('1 month');
    expect(ageLabel(2, 27)).toBe('2 y 3 m');
    expect(ageLabel(0, 4, true)).toBe('4m');
    expect(ageLabel(2, 27, true)).toBe('2y 3m');
  });
  it('keeps whole years for everyone else', () => {
    expect(ageLabel(34)).toBe('34');
    expect(ageLabel(34, null, true)).toBe('34y');
    expect(ageLabel(null)).toBeNull();
  });
});

describe('orderName', () => {
  it('sentence-cases a lowercase key and keeps acronyms', async () => {
    const { orderName } = await import('./format-display');
    expect(orderName('ps for mp')).toBe('PS for MP');
    expect(orderName('cbc')).toBe('CBC');
    expect(orderName('urine routine microscopy')).toBe('Urine routine microscopy');
    expect(orderName('usg abdomen')).toBe('USG abdomen');
    expect(orderName('upt negative')).toBe('UPT negative');
    expect(orderName('Dentist · PHC')).toBe('Dentist · PHC');
    expect(orderName('')).toBe('—');
  });
});
