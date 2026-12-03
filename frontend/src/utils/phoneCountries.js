export const COUNTRY_CODE_OPTIONS = [
  { value: "+86", label: "🇨🇳 中国 +86", minLength: 11, maxLength: 11 },
  { value: "+49", label: "🇩🇪 德国 +49", minLength: 10, maxLength: 12 },
  { value: "+43", label: "🇦🇹 奥地利 +43", minLength: 7, maxLength: 14 },
  { value: "+41", label: "🇨🇭 瑞士 +41", minLength: 9, maxLength: 10 },
  { value: "+852", label: "🇭🇰 中国香港 +852", minLength: 8, maxLength: 8 },
  { value: "+853", label: "🇲🇴 中国澳门 +853", minLength: 8, maxLength: 8 },
  { value: "+886", label: "中国台湾 +886", minLength: 9, maxLength: 10 },
  { value: "+65", label: "🇸🇬 新加坡 +65", minLength: 8, maxLength: 8 },
  { value: "+81", label: "🇯🇵 日本 +81", minLength: 10, maxLength: 11 },
  { value: "+82", label: "🇰🇷 韩国 +82", minLength: 9, maxLength: 11 },
  { value: "+44", label: "🇬🇧 英国 +44", minLength: 10, maxLength: 11 },
  { value: "+33", label: "🇫🇷 法国 +33", minLength: 9, maxLength: 10 },
  { value: "+1", label: "🇺🇸 美国 +1", minLength: 10, maxLength: 11 },
  { value: "+55", label: "🇧🇷 巴西 +55", minLength: 10, maxLength: 12 },
  { value: "+61", label: "🇦🇺 澳大利亚 +61", minLength: 9, maxLength: 10 },
];

export function getPhoneLengthRule(countryCode) {
  const option =
    COUNTRY_CODE_OPTIONS.find((candidate) => candidate.value === countryCode) ||
    COUNTRY_CODE_OPTIONS[0];
  return { minLength: option.minLength, maxLength: option.maxLength };
}

export function isValidPhoneLength(phone, countryCode) {
  const { minLength, maxLength } = getPhoneLengthRule(countryCode);
  return /^\d+$/.test(phone) && phone.length >= minLength && phone.length <= maxLength;
}
